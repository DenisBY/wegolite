// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The rescue loop in the browser (LAW-05, D-11, D-12, plan 32-12): scoop three
 * test capsules, dock, read the docking report and the credits.
 *
 * The journey continues a docked save at Lave with Fuel Scoops, launches with
 * traffic on (the capsule model loads only then) and without `ai=1`, so no NPC
 * collects the capsules, and steps the flight on the manual clock: every wait
 * is bounded by ticks or frames. `spawnTestCapsules(3, "scoop")` places the
 * three crews of `TEST_CAPSULE_CREWS` at rest on the scoop line: one insured
 * for 125 credits, one with a legal status of 40, one with neither.
 *
 * Docking settles them as Oolite's `processEscapePods` does
 * (`PlayerEntityContracts.m:61-140`), with these formulas in decicredits:
 * insurance only pays `10 x 125` = 1250 ("For rescuing ..."), a legal status
 * only pays `(5 + government) x 40` ("For capturing ..."), and neither adds one
 * tonne of Slaves and no line. The government is the docking system's, taken
 * from the committed galaxy data (`systemByName`), never from the probe. The
 * evidence is the DOM text by `data-field` and the probe, never a pixel (D-08).
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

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
import { getProbe, START_WAIT_MS, waitForReady } from "./helpers/probe.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

const RESCUE_URL = "/?test=1&traffic=1&clock=manual";

/** A correctness bound for a probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;
/** The ticks the throttle is held from rest: 0.25 s at 160 m/s^2 is 40 m/s. */
const THROTTLE_TICKS = 30;
const SCOOP_CHUNK_TICKS = 120;
/** A bound for the approach and the three tows, never a time that is asserted. */
const SCOOP_BOUND_TICKS = 4_800;
/** Far enough that nothing meets the station during the scoop. */
const CLEAR_SPACE_M = 20_000;

/** The authored Coriolis dock subentity offset (`shipdata.plist`). */
const DOCK_OFFSET = 500.2561;
/** The committed Cobra's forward-most local Z (min.z). */
const COBRA_NOSE_Z = -43.4655;
const ENTRY_OUTSIDE = 15;
const ENTRY_SPEED = 30;
const ENTRY_CHUNK_TICKS = 4;
const ENTRY_BOUND_TICKS = 1_200;

/** The capsules `spawnTestCapsules` places, with `TEST_CAPSULE_CREWS`. */
const CAPSULES = 3;
const INSURANCE_CREDITS = 125;
const LEGAL_STATUS = 40;
const START_CREDITS = 10_000;

// 78 s on the remote, 336 s on CI run 50989898808 (56 % of the former 600 s) and
// about 375 s on the slowest runner measured: 48 %.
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
async function waitForFrames(page: Page, count: number): Promise<void> {
  const start = await page.evaluate(() => window.__wegolite?.frames ?? 0);
  await page.waitForFunction(
    (target) => (window.__wegolite?.frames ?? 0) >= target,
    start + count,
    { timeout: SLOW },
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

async function heldPods(page: Page): Promise<number> {
  return (await getProbe(page)).economy?.pods.length ?? 0;
}

/** The station's centre and its dock axis, as in loot-loop.spec.ts. */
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

/** Decicredits as the texts show them: the integer, a point, the tenth. */
function amountText(decicredits: number): string {
  return `${String(Math.trunc(decicredits / 10))}.${String(decicredits % 10)}`;
}

test("three scooped capsules dock into a rescue, a capture and a slave on the Docking Report", async ({
  page,
}) => {
  const errors = collectErrors(page);
  const government = systemByName("Lave").government;
  const insurance = 10 * INSURANCE_CREDITS;
  const bounty = (5 + government) * LEGAL_STATUS;

  await page.goto(RESCUE_URL);
  await waitForReady(page);
  await writeRaw(
    page,
    dockedSaveAt("Lave", {
      equipment: ["EQ_FUEL_SCOOPS"],
      credits: START_CREDITS,
    }),
  );
  await page.reload();
  await waitForReady(page);
  await page.click("#title-continue");
  await expect(page.locator("#docked")).toBeVisible({ timeout: START_WAIT_MS });

  await page.click('button[data-action="launch"]');
  await waitForFrames(page, 1);
  await advance(page, 1);
  await advance(page, LAUNCH_TICKS);
  expect((await getProbe(page)).mode).toBe("inFlight");

  // Three capsules at rest ahead on the scoop line; fly into them.
  await stopInClearSpace(page);
  expect(
    await page.evaluate(() =>
      window.__wegolite?.test?.spawnTestCapsules(3, "scoop"),
    ),
    "the hook placed the capsules",
  ).toBe(true);
  await page.keyboard.down("KeyW");
  await advance(page, THROTTLE_TICKS);
  await page.keyboard.up("KeyW");
  for (
    let ticks = 0;
    ticks < SCOOP_BOUND_TICKS && (await heldPods(page)) < CAPSULES;
    ticks += SCOOP_CHUNK_TICKS
  ) {
    await advance(page, SCOOP_CHUNK_TICKS);
  }
  const inFlight = (await getProbe(page)).economy;
  expect(inFlight?.pods).toEqual(
    Array.from({ length: CAPSULES }, () => ({
      commodity: "slaves",
      amount: 1,
    })),
  );
  expect(inFlight?.credits).toBe(START_CREDITS);

  await flyIntoDock(page);

  // The settlement: two lines, the slave in the manifest, the two payments.
  const report = page.locator('#docked [data-field="home-report"]');
  await expect(report).toBeVisible({ timeout: SLOW });
  await expect(report.locator(".home-card-header > span").first()).toHaveText(
    "Docking Report",
  );
  await expect(report.locator('[data-field="home-report-tag"]')).toBeHidden();
  // No fine, so the card keeps the plain green look (owner, 2026-12-21).
  await expect(report).toHaveCSS("border-top-color", "rgb(47, 138, 71)");
  await expect(report).toHaveCSS("background-color", "rgba(0, 10, 4, 0.78)");
  const lines = await report
    .locator('[data-field="home-report-lines"] p')
    .allTextContents();
  expect(lines).toHaveLength(2);
  const rescued = lines.filter((line) => line.startsWith("For rescuing "));
  const captured = lines.filter((line) => line.startsWith("For capturing "));
  expect(rescued).toHaveLength(1);
  expect(captured).toHaveLength(1);
  expect(rescued[0]).toMatch(
    new RegExp(
      `^For rescuing [^,]+, an? [^,]+ from [^,]+, their insurance pays ${amountText(insurance).replace(".", "\\.")}\u00A0₢\\.$`,
      "u",
    ),
  );
  expect(captured[0]).toMatch(
    new RegExp(
      `^For capturing [^,]+, an? [^,]+ from [^,]+, you’re paid a bounty of ${amountText(bounty).replace(".", "\\.")} ₢\\.$`,
      "u",
    ),
  );
  for (const line of lines) {
    expect(line.split("₢")).toHaveLength(2);
  }
  const docked = (await getProbe(page)).economy;
  expect(docked?.credits).toBe(START_CREDITS + insurance + bounty);
  expect(docked?.cargo).toEqual({ slaves: 1 });
  expect(docked?.pods).toEqual([]);
  expect(errors).toEqual([]);
});
