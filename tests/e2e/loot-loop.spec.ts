// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The loot loop in the browser (Phase 24), in two journeys.
 *
 * The first goes from the launch with a pod of cargo through the jettison and
 * the scoop to the station's manifest (CBT-11, LAW-06, D-01, D-04, D-07). It
 * boots with traffic on, because the pod model that a jettison and
 * `spawnTestPods` need loads only then, and without `ai=1`, so no NPC collects
 * the pods. The manual clock steps the flight, so nothing here waits on wall
 * time. The hook taints the session and nothing is saved.
 *
 * The second uses no test hook, so the game really saves: the held pods, rotated
 * out of their launch order, keep that order for the rest of the flight and the
 * rotation writes nothing (SAVE-11, D-01). The slot holds the last docked state
 * (the launch save), so a reload in flight and a Continue put the player docked
 * at Lave with the cargo back in the station manifest and no held pods. The
 * rotation lives only in the flight; its order is pinned in Node
 * (`tests/sim/combat/rotate.test.ts`). F5 merges the pods per commodity, so the
 * order is read from the probe's `economy.pods`.
 *
 * The docked F5 panel stays in the DOM in flight, so a flight read is scoped to
 * `#flight-status` and a docked one to `#docked`. The evidence is the DOM text
 * and the probe, never a pixel (D-08).
 */

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import {
  add,
  axisAngle,
  mul,
  normalize,
  normalizeVec,
  quatFromUnitVectors,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { systemByName } from "./helpers/chart.js";
import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  press,
  START_WAIT_MS,
  waitForReady,
} from "./helpers/probe.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import { readRaw, writeRaw } from "./helpers/save-store.js";

const SCOOP_URL = "/?test=1&traffic=1&clock=manual";

/** A correctness bound for a probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;

/**
 * The ticks the throttle is held from rest: 0.25 s at 160 m/s^2 is 40 m/s, at
 * which the scoop takes the pod 200 m ahead within about 5 s.
 */
const THROTTLE_TICKS = 30;
/** Shorter than the 4.5 s (540 ticks) the scoop line stays on the HUD. */
const SCOOP_CHUNK_TICKS = 120;
/** A bound for the approach and the tow, never a time that is asserted. */
const SCOOP_BOUND_TICKS = 2_400;

/** Far enough that nothing thrown out meets the station during the test. */
const CLEAR_SPACE_M = 20_000;

/** The authored Coriolis dock subentity offset (`shipdata.plist`). */
const DOCK_OFFSET = 500.2561;
/** The committed Cobra's forward-most local Z (min.z). */
const COBRA_NOSE_Z = -43.4655;
/** How far outside the dock mouth the nose starts, and the speed it enters at. */
const ENTRY_OUTSIDE = 15;
const ENTRY_SPEED = 30;
/** Ticks per entry step, before each of which the station's roll is zeroed. */
const ENTRY_CHUNK_TICKS = 4;
const ENTRY_BOUND_TICKS = 1_200;

/** The station the second journey launches from and returns to. */
const LAVE_ID = systemByName("Lave").id;
/** Frames the second journey lets the flight run on after the rotation. */
const FLIGHT_ON_FRAMES = 200;
/**
 * The flight-on wait is frame-bound: software WebGL beside a second worker can
 * draw this scene at a few frames a second, or below two on a slow CI runner,
 * where 200 frames took more than two minutes (run 50997784875): six minutes.
 */
const FLIGHT_ON_WAIT_MS = 360_000;

// The traffic dock of docking-traffic.spec.ts, which is most of this journey,
// has the same budget for the CI runners. 780 s since Phase 33: about 375 s on
// the slowest CI runner measured (run 50980185513), 78 % of the former 480 s.
test.setTimeout(780_000);

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

/** Wait until the session loop has run at least `count` more frames. */
async function waitForFrames(
  page: Page,
  count: number,
  timeout = SLOW,
): Promise<void> {
  const start = await page.evaluate(() => window.__wegolite?.frames ?? 0);
  await page.waitForFunction(
    (target) => (window.__wegolite?.frames ?? 0) >= target,
    start + count,
    { timeout },
  );
}

/** Step `n` manual ticks, then let a frame publish the probe. */
async function advance(page: Page, n: number): Promise<void> {
  await page.evaluate(
    (count) => window.__wegolite?.test?.advanceTicks(count),
    n,
  );
  await waitForFrames(page, 2);
}

/** Continue `save` through the title screen into the station. */
async function continueDocked(
  page: Page,
  url: string,
  save: string,
): Promise<void> {
  await page.goto(url);
  await waitForReady(page);
  await writeRaw(page, save);
  await page.reload();
  await waitForReady(page);
  await page.click("#title-continue");
  await expect(page.locator("#docked")).toBeVisible({ timeout: START_WAIT_MS });
}

/** The held pods in order, the next one to be jettisoned first. */
async function heldPods(page: Page): Promise<unknown> {
  return (await getProbe(page)).economy?.pods;
}

async function messageRows(page: Page): Promise<readonly string[]> {
  return (await getProbe(page)).hud.messageRows;
}

/** The pods and plates on the scanner. */
async function cargoContacts(page: Page): Promise<number> {
  return (await getProbe(page)).hud.contacts.filter(
    (contact) => contact === "cargo",
  ).length;
}

/**
 * Open F5 on its manifest page, check the goods it lists, and close it again
 * with Escape: the cargo keys are bound in the flight context only.
 */
async function expectFlightManifest(
  page: Page,
  goods: readonly string[],
): Promise<void> {
  const overlay = page.locator("#flight-status");
  await press(page, "F5");
  await expect(overlay.locator('[data-status-page="1"]')).toBeVisible();
  await press(page, "F5");
  await expectManifest(overlay, goods);
  await press(page, "Escape");
  await expect(overlay).toBeHidden();
}

/** The manifest page in `mount` lists exactly `goods`. */
async function expectManifest(
  mount: Locator,
  goods: readonly string[],
): Promise<void> {
  await expect(mount.locator('[data-status-page="2"]')).toBeVisible();
  await expect(mount.locator("[data-manifest-rows] li")).toHaveText(goods);
  await expect(mount.locator('[data-field="manifest-empty"]')).toHaveText(
    goods.length === 0 ? "No cargo carried." : "",
  );
}

/** One press of Shift+D, held for one tick and seen released on the next. */
async function pressJettison(page: Page): Promise<void> {
  await page.keyboard.down("Shift");
  await page.keyboard.down("KeyD");
  await advance(page, 1);
  await page.keyboard.up("KeyD");
  await page.keyboard.up("Shift");
  await advance(page, 1);
}

/**
 * The station's centre and its dock axis, which points to the planet, from the
 * published positions, as in docking.spec.ts.
 */
async function stationFrame(
  page: Page,
): Promise<{ readonly station: Vec3; readonly outward: Vec3 }> {
  const { world } = await getProbe(page);
  if (world === undefined) {
    throw new Error("the probe has no station and planet positions");
  }
  const station = vec(...world.station);
  return {
    station,
    outward: normalizeVec(sub(vec(...world.planet), station)),
  };
}

/** Stop the ship `CLEAR_SPACE_M` from the station, on the side without the dock. */
async function stopInClearSpace(page: Page): Promise<void> {
  const { station, outward } = await stationFrame(page);
  await page.evaluate(
    (position) => {
      const hook = window.__wegolite?.test;
      if (hook === undefined) throw new Error("the ?test=1 hook is missing");
      hook.setPosition(position.x, position.y, position.z);
      hook.setSpeed(0);
    },
    sub(station, scale(outward, CLEAR_SPACE_M)),
  );
  await advance(page, 1);
}

/** Place the ship outside the dock mouth, matched to the slot, and fly it in. */
async function flyIntoDock(page: Page): Promise<void> {
  const { station, outward } = await stationFrame(page);
  const orientation = normalize(
    mul(
      quatFromUnitVectors(vec(0, 0, -1), outward),
      normalize(axisAngle(1, 1, 0, Math.PI)),
    ),
  );
  const position = add(
    station,
    scale(outward, DOCK_OFFSET - COBRA_NOSE_Z + ENTRY_OUTSIDE),
  );
  await page.evaluate(
    ({ position: p, orientation: q, speed }) => {
      const hook = window.__wegolite?.test;
      if (hook === undefined) throw new Error("the ?test=1 hook is missing");
      hook.setOrientation(q.w, q.x, q.y, q.z);
      hook.setPosition(p.x, p.y, p.z);
      hook.setSpeed(speed);
    },
    { position, orientation, speed: ENTRY_SPEED },
  );
  for (let ticks = 0; ticks < ENTRY_BOUND_TICKS; ticks += ENTRY_CHUNK_TICKS) {
    await page.evaluate((count) => {
      window.__wegolite?.test?.setStationAngle(0);
      window.__wegolite?.test?.advanceTicks(count);
    }, ENTRY_CHUNK_TICKS);
    await waitForFrames(page, 2);
    if ((await getProbe(page)).mode === "docked") return;
  }
  throw new Error(`no dock within ${String(ENTRY_BOUND_TICKS)} ticks`);
}

test("a pod is jettisoned, another is scooped, and the station's manifest shows it after docking", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const food = { commodity: "food", amount: 1 };
  await continueDocked(
    page,
    SCOOP_URL,
    dockedSaveAt("Lave", {
      equipment: ["EQ_FUEL_SCOOPS"],
      cargo: [{ key: "food", quantity: 1 }],
    }),
  );

  await page.click('button[data-action="launch"]');
  await waitForFrames(page, 1);
  await advance(page, 1);
  await advance(page, LAUNCH_TICKS);
  expect((await getProbe(page)).mode).toBe("inFlight");
  expect(await heldPods(page)).toEqual([food]);
  await expectFlightManifest(page, ["1 t × Food"]);

  // The first Shift+D asks, the second throws the pod out (D-04). It leaves
  // backwards, so just after the launch it would fly into the station.
  await stopInClearSpace(page);
  const cargoBefore = await cargoContacts(page);
  await pressJettison(page);
  expect(await messageRows(page)).toContain(
    "Press Shift+D again to jettison Food.",
  );
  expect(await heldPods(page)).toEqual([food]);
  await pressJettison(page);
  expect(await messageRows(page)).toContain("Food ejected.");
  expect(await heldPods(page)).toEqual([]);
  expect(await cargoContacts(page)).toBe(cargoBefore + 1);
  await expectFlightManifest(page, []);

  // Fly on to a pod ahead, and the scoop takes it.
  expect(
    await page.evaluate(() => window.__wegolite?.test?.spawnTestPods(1)),
    "the hook placed the pod",
  ).toBe(true);
  await page.keyboard.down("KeyW");
  await advance(page, THROTTLE_TICKS);
  await page.keyboard.up("KeyW");
  expect(await cargoContacts(page)).toBe(cargoBefore + 2);
  for (
    let ticks = 0;
    ticks < SCOOP_BOUND_TICKS &&
    !(await messageRows(page)).includes("1 ton Food");
    ticks += SCOOP_CHUNK_TICKS
  ) {
    await advance(page, SCOOP_CHUNK_TICKS);
  }
  expect(await messageRows(page)).toContain("1 ton Food");
  expect(await heldPods(page)).toEqual([food]);
  // The scooped pod left space, the jettisoned one is still out there.
  expect(await cargoContacts(page)).toBe(cargoBefore + 1);
  await expectFlightManifest(page, ["1 t × Food"]);

  // Docking merges the pod into the station's manifest (D-01).
  await flyIntoDock(page);
  const docked = page.locator('#docked [data-station-panel="status"]');
  await press(page, "F5");
  await expect(docked.locator('[data-status-page="1"]')).toBeVisible();
  await press(page, "F5");
  await expectManifest(docked, ["1 t × Food"]);
  expect(await heldPods(page)).toEqual([]);
  expect(errors).toEqual([]);
});

/** Wait until exactly `count` saves of this page are durable. */
async function waitForCommitted(page: Page, count: number): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__wegolite?.save?.committed === expected,
    count,
    { timeout: SLOW },
  );
}

test("held pods keep their rotated order in flight, and a reload returns to the station with the cargo", async ({
  page,
}) => {
  // The budget is the sum of the step bounds (code review WR-T07): the launch
  // (FIRST_LAUNCH_WAIT_MS), the flight that runs on (FLIGHT_ON_WAIT_MS), and
  // ten SLOW for the rest. Six of them cover the three navigations (which have
  // no bound of their own), the commit, the HUD message and the docked screen
  // after the Continue; four cover the three 20 s ready waits and the seven
  // 5 s expectations (95 s together).
  test.setTimeout(FIRST_LAUNCH_WAIT_MS + FLIGHT_ON_WAIT_MS + 10 * SLOW);
  const errors = collectErrors(page);
  const food = { commodity: "food", amount: 1 };
  const computers = { commodity: "computers", amount: 1 };
  // Oolite's rotateCargo on the sorted hold (PlayerEntity.m:5944-5980): the three
  // Food pods go to the back one by one until the Computers are in front.
  const rotated = [computers, food, food, food];

  await continueDocked(
    page,
    "/",
    dockedSaveAt("Lave", {
      cargo: [
        { key: "food", quantity: 3 },
        { key: "computers", quantity: 1 },
      ],
    }),
  );
  await page.click('button[data-action="launch"]');
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
  await waitForCommitted(page, 1);
  await expect
    .poll(() => heldPods(page))
    .toEqual([food, food, food, computers]);
  // The launch save is the slot's last docked state, and the only save so far.
  const launchBlob = await readRaw(page);

  await press(page, "Shift+KeyR");
  await page.waitForFunction(
    (line) => (window.__wegolite?.hud.messageRows ?? []).includes(line),
    "Ready to eject Computers.",
    { timeout: SLOW },
  );
  await expect.poll(() => heldPods(page)).toEqual(rotated);

  // The flight runs on: the pods keep the rotated order, and neither the
  // rotation nor the flight wrote the slot.
  await waitForFrames(page, FLIGHT_ON_FRAMES, FLIGHT_ON_WAIT_MS);
  expect(await heldPods(page), "the pods after the flight ran on").toEqual(
    rotated,
  );
  expect(await readRaw(page), "the slot after the rotation").toBe(launchBlob);

  // A reload in flight and a Continue return to the station: docked at Lave,
  // the cargo back in the station's manifest, no pod held.
  await page.reload();
  await waitForReady(page);
  await page.click("#title-continue");
  await expect(page.locator("#docked")).toBeVisible({ timeout: SLOW });
  const continued = await getProbe(page);
  expect({
    mode: continued.mode,
    market: continued.economy?.marketSystemId,
    pods: continued.economy?.pods,
  }).toEqual({ mode: "docked", market: LAVE_ID, pods: [] });
  const docked = page.locator('#docked [data-station-panel="status"]');
  await press(page, "F5");
  await expect(docked.locator('[data-status-page="1"]')).toBeVisible();
  await press(page, "F5");
  await expectManifest(docked, ["3 t × Food", "1 t × Computers"]);
  expect(await readRaw(page), "the slot after the Continue").toBe(launchBlob);
  expect(errors).toEqual([]);
});
