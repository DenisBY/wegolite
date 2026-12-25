// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The end-to-end navigation tracer (NAV-01..06, SAVE-05, D-01/D-02/D-06/D-09).
 *
 * One continuous browser path: F6 opens the chart (in flight the simulation
 * keeps running behind it), a click selects and Enter commits, H starts the fixed-step countdown, a second H
 * aborts it at no cost, the refusal names the exact reason, and the arrival
 * swaps the scene and market. The arrival writes nothing (Phase 26.1, D-01):
 * the slot keeps the launch anchor byte for byte, so a reload and Continue after
 * the jump return the player docked at Lave, at the anchor's clock, with the
 * committed target.
 *
 * Every wait is on `window.__wegolite`; there is no screenshot and no pixel
 * diff (D-08). Headless Chromium runs on SwiftShader, so the waits carry a
 * generous bound.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  waitForReady,
} from "./helpers/probe.js";
import { chartScreenPoint, systemByName } from "./helpers/chart.js";
import { readRaw } from "./helpers/save-store.js";
import { startNewGame } from "./helpers/title.js";
import { SAVE_VERSION } from "../../src/persistence/save.js";

// The sim advances at roughly 0.15 to 0.3 of wall-clock time under headless
// SwiftShader with two workers (measured: 10.5 sim seconds in 44 wall seconds),
// so the throttle fly-away and the 15 s countdowns need a wider budget than 360 s.
test.setTimeout(600_000);

const DISO = systemByName("Diso");
const LAVE = systemByName("Lave");
const REORTE = systemByName("Reorte");
const ZAONCE = systemByName("Zaonce");
/** 9 integer chart units at 0.4 LY: 576 * 9^2 seconds of jump time. */
const DISO_JUMP_SECONDS = 576 * 9 * 9;
const DISO_FUEL_COST = 4 * 9;
const DISO_DISTANCE_LY = "3.6 LY";

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

async function waitForMode(page: Page, mode: string): Promise<void> {
  await page.waitForFunction(
    (expected) => {
      const probe = window.__wegolite;
      return (
        probe !== undefined && probe.ready === true && probe.mode === expected
      );
    },
    mode,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
}

/** Await `count` real animation frames, so the freeze proof is frame-based. */
async function waitFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (total) =>
      new Promise<void>((resolve) => {
        let seen = 0;
        const tick = (): void => {
          seen += 1;
          if (seen >= total) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function paintCount(page: Page): Promise<number> {
  const value = await page.locator("#chart-canvas").getAttribute("data-paints");
  return Number(value ?? "0");
}

/**
 * The page-pixel point the painter draws `systemId` at: the canvas box plus the
 * CSS-pixel point the pure view model places for that marker.
 */
async function markerPoint(
  page: Page,
  systemId: string,
): Promise<{ readonly x: number; readonly y: number }> {
  const probe = await getProbe(page);
  const box = await page.locator("#chart-canvas").boundingBox();
  if (box === null) throw new Error("the chart canvas has no bounding box");
  const point = chartScreenPoint(systemId, {
    currentId: probe.systemId ?? "",
    targetId: probe.chart?.targetId,
    camera: probe.chart?.camera ?? { centre: { x: 128, y: 128 }, spanX: 256 },
    fuel: probe.economy?.fuel ?? 0,
    viewport: { width: box.width, height: box.height },
    selectedId: probe.chart?.selectedId,
  });
  return { x: box.x + point.x, y: box.y + point.y };
}

/** Click the marker the pure view model places for `name`. */
async function clickSystem(page: Page, name: string): Promise<void> {
  const system = systemByName(name);
  const point = await markerPoint(page, system.id);
  await page.mouse.click(point.x, point.y);
}

async function openChart(page: Page): Promise<void> {
  await page.keyboard.press("F6");
  await page.waitForFunction(() => window.__wegolite?.chart?.open === true, {
    timeout: 30_000,
  });
}

async function closeChart(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__wegolite?.chart?.open === false, {
    timeout: 30_000,
  });
}

/** Commit `name` as the target through the click-then-Enter contract (D-02). */
async function commitTarget(
  page: Page,
  name: string,
  galaxy = false,
): Promise<void> {
  const system = systemByName(name);
  await openChart(page);
  if (galaxy) {
    const spanX = (await getProbe(page)).chart?.camera.spanX;
    if (spanX !== 256) {
      await page.keyboard.press("Tab");
      await page.waitForFunction(
        () => window.__wegolite?.chart?.camera.spanX === 256,
        undefined,
        { timeout: 30_000 },
      );
    }
  }
  await clickSystem(page, name);
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.selectedId === id,
    system.id,
    { timeout: 30_000 },
  );
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.targetId === id,
    system.id,
    { timeout: 30_000 },
  );
  await closeChart(page);
}

/**
 * Hold the throttle (`KeyW`, the bound `speedUp` action in the flight context)
 * until the ship is at least `metres` from `origin`, by a Euclidean norm over the
 * three components. The key is released in a finally block, so a failed wait
 * cannot leave it held. The budget: the ship starts the flight at 175 u/s and
 * reaches the 350 u/s cap in about 1.1 s at 160 u/s^2, so 7,500 m takes about
 * 21 s of simulated flight. The wait is frame-bound: one rendered frame
 * advances the sim by at most 5 fixed steps of 1/120 s (src/sim/step.ts), so
 * 21 s of sim needs about 504 rendered frames. SwiftShader on the GitHub runners
 * has dropped below 2 fps on this path (CI run 44081312313), so the wait is
 * 480 s, double the former 240 s, inside the calling test's own 1,200 s budget.
 */
async function flyAwayFrom(
  page: Page,
  origin: readonly [number, number, number],
  metres: number,
): Promise<void> {
  await page.keyboard.down("KeyW");
  try {
    await page.waitForFunction(
      ({ from, distance }) => {
        const probe = window.__wegolite;
        if (probe === undefined) return false;
        const [x, y, z] = probe.position;
        return Math.hypot(x - from[0], y - from[1], z - from[2]) >= distance;
      },
      { from: origin, distance: metres },
      { timeout: 480_000 },
    );
  } finally {
    await page.keyboard.up("KeyW");
  }
}

test("chart target, countdown, abort, refusal, arrival and reload", async ({
  page,
}) => {
  // This test's frame-bound waits (the about-504-frame fly-away and the
  // at-least-360-frame countdown, at no more than 5 fixed steps of 1/120 s per
  // rendered frame) used 71 % of 600 s on CI (426 s), above the owner's 60 %
  // rule. The file-level 600 s budget stays for the other tests.
  // The old 1,140 s non-launch budget plus the first-launch wait (quick
  // 261121-bjl; CI run 44812771006 timed out at the 60 s launch wait).
  // 1,740 s since Phase 33: about 940 s on the slowest CI runner measured
  // (run 50980185513), 71 % of the former 1,320 s.
  test.setTimeout(1_740_000 + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await page.goto("/");
  await waitForReady(page);
  await startNewGame(page);
  await waitForMode(page, "docked");

  // D-01: F6 opens in the docked state; the chart is opaque and never adds a
  // second document footer.
  await openChart(page);
  expect(await page.locator("footer").count()).toBe(1);

  const paintsBefore = await paintCount(page);
  await waitFrames(page, 60);
  // The chart paints on open/selection/range/resize only, never per frame.
  expect(await paintCount(page)).toBe(paintsBefore);

  await clickSystem(page, "Diso");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.selectedId === id,
    DISO.id,
    { timeout: 30_000 },
  );
  const chartStatus = page.locator('#chart [data-footer-role="status"]');
  await expect(chartStatus).toContainText("Diso");
  await expect(chartStatus).toContainText(DISO_DISTANCE_LY);
  await expect(chartStatus).toContainText(
    `${String(DISO_FUEL_COST)} fuel units`,
  );
  await expect(chartStatus).toHaveAttribute("data-status-tone", "info");
  // A click only selects (D-02); it is a repaint, not a new frame loop.
  expect(await paintCount(page)).toBeGreaterThan(paintsBefore);

  // Enter commits the selection, and the readout keeps the committed target.
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.targetId === id,
    DISO.id,
    { timeout: 30_000 },
  );
  await closeChart(page);

  // H is flight-scoped: while docked there is no countdown and no refusal.
  await page.keyboard.press("KeyH");
  await waitFrames(page, 10);
  let probe = await getProbe(page);
  expect(probe.hyperspace?.countdown).toBe(0);
  expect(probe.hyperspace?.lastRefusal).toBeNull();
  expect(probe.hyperspace?.lastJump).toBeNull();

  // Every jump sequence starts from flight. The docked pose is recorded before
  // the launch, so the fly-away below measures distance from the dock mouth.
  const dockedPose = (await getProbe(page)).position;
  await page.keyboard.press("Digit1");
  await waitForMode(page, "inFlight");
  // The launch anchor: a new game has written nothing, so the pre-launch
  // autosave is the first committed write. Its bytes are the reference the
  // jump below must leave untouched.
  await page.waitForFunction(
    () => (window.__wegolite?.save?.committed ?? 0) === 1,
    undefined,
    { timeout: 60_000 },
  );
  const anchorRaw = await readRaw(page);
  if (anchorRaw === null) throw new Error("the launch anchor is absent");
  const anchorBlob = JSON.parse(anchorRaw) as {
    version: number;
    clockSeconds: number;
    system: { id: string };
    targetSystem?: string;
  };
  expect(anchorBlob.version).toBe(SAVE_VERSION);
  expect(anchorBlob.system.id).toBe(LAVE.id);
  expect(anchorBlob.targetSystem).toBe(DISO.id);

  // WORLD-11: the flight keeps running behind the chart, as in Oolite.
  await openChart(page);
  const clockAtChartOpen = (await getProbe(page)).clock;
  await waitFrames(page, 60);
  expect((await getProbe(page)).clock).toBeGreaterThan(clockAtChartOpen);
  await closeChart(page);

  // A committed out-of-range target is refused at H with the exact reason.
  await commitTarget(page, "Tibedied", true);
  await page.keyboard.press("KeyH");
  await page.waitForFunction(
    () => window.__wegolite?.hyperspace?.lastRefusal?.reason === "too far",
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForFunction(
    () =>
      (window.__wegolite?.hud?.messageRows ?? []).some((row) =>
        row.includes("Destination is too far"),
      ),
    undefined,
    { timeout: 30_000 },
  );
  probe = await getProbe(page);
  expect(probe.hyperspace?.countdown).toBe(0);
  expect(probe.hyperspace?.lastJump).toBeNull();

  // Commit the reachable target and start the countdown.
  await commitTarget(page, "Diso", true);
  await page.keyboard.press("KeyH");
  await page.waitForFunction(
    () => (window.__wegolite?.hyperspace?.countdown ?? 0) > 0,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForFunction(
    () =>
      /^Witchspace to Diso in \d+ s\.$/.test(
        window.__wegolite?.hud?.message ?? "",
      ),
    undefined,
    { timeout: 30_000 },
  );

  probe = await getProbe(page);
  const fuelBefore = probe.economy?.fuel ?? 0;
  const clockBeforeCancel = probe.clock;
  const jumpBeforeCancel = probe.hyperspace?.lastJump ?? null;
  const refusalBeforeCancel = probe.hyperspace?.lastRefusal ?? null;

  // A second H aborts: no fuel, no jump time, no new refusal.
  await page.keyboard.press("KeyH");
  await page.waitForFunction(
    () => window.__wegolite?.hyperspace?.countdown === 0,
    undefined,
    { timeout: 30_000 },
  );
  await waitFrames(page, 12);
  probe = await getProbe(page);
  expect(probe.economy?.fuel).toBe(fuelBefore);
  expect(probe.hyperspace?.lastJump).toEqual(jumpBeforeCancel);
  expect(probe.hyperspace?.lastRefusal).toEqual(refusalBeforeCancel);
  const ordinaryFlightTime = probe.clock - clockBeforeCancel;
  expect(ordinaryFlightTime).toBeGreaterThan(0);
  // The abort adds no jump-time; ordinary fixed steps are far below 46,656 s.
  expect(ordinaryFlightTime).toBeLessThan(DISO_JUMP_SECONDS);

  // Fly clear of the station before the commit. The dock mouth lies about 500 m
  // from the station centre, so a ship 7,500 m from the docked pose is at least
  // 7,000 m from the station when KeyH is pressed. That is inside the 7,179.7 m
  // blockage radius (the square root of 0.1 times 515,483,904, ShipEntity.m
  // lines 12511 and 12528), but the check runs at the completion, not at the
  // begin. With no throttle input the speed holds, so the ship keeps flying
  // straight outward at 175 u/s or more for the 15 s countdown and is at least
  // about 9,600 m out at the commit. A begin beside the station was never
  // refused; only the completion is checked.
  await flyAwayFrom(page, dockedPose, 7_500);

  // Restart and wait for the commit.
  await page.keyboard.press("KeyH");
  await page.waitForFunction(
    () => (window.__wegolite?.hyperspace?.countdown ?? 0) > 0,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForFunction(
    (id) => window.__wegolite?.hyperspace?.lastJump?.destinationId === id,
    DISO.id,
    // Frame-bound: the 15 s countdown needs at least 360 rendered frames.
    { timeout: 360_000 },
  );
  probe = await getProbe(page);
  expect(probe.mode).toBe("inFlight");
  expect(probe.systemId).toBe(DISO.id);
  expect(probe.speed).toBe(50);
  expect(probe.torus?.engaged).toBe(false);
  expect(probe.economy?.marketSystemId).toBe(DISO.id);
  expect(probe.economy?.market ?? []).toHaveLength(17);
  const fuelCost = probe.hyperspace?.lastJump?.fuelCost ?? 0;
  expect(fuelCost).toBe(DISO_FUEL_COST);
  expect(probe.economy?.fuel).toBe(fuelBefore - fuelCost);
  // G-4: the HUD reads the live tank after the jump (70 - 36 = 34 tenths),
  // never the full tank the Phase 3 constant printed.
  expect(probe.hud?.fuelText).toBe("3.4 LY");
  expect(probe.hud?.fuel).toBeCloseTo(34 / 70, 6);
  // G-7: the committed target survives the arrival (the HUD/F5 line keeps
  // naming the destination), and the global overlay names the live system
  // instead of the boot string `new game: Lave` (IN-02).
  expect(probe.hyperspace?.targetId).toBe(DISO.id);
  expect(probe.hud?.hyperspaceTarget).toBe("Diso");
  await expect(page.locator("#status")).toHaveText("Wegolite — Diso");

  // The three-dimensional arrival clamp runs from the safety distance
  // (witchpoint radius plus 750 m) to the 12,800 m half-range. The bounds are
  // widened to 700 m and 13,000 m for the 50 m/s travel since the arrival. The
  // witchpoint sits at the origin of the system frame, so the offset is the
  // position's norm. The exact seeded value is proven by the unit cases in
  // tests/sim/hyperspace-arrival.test.ts.
  const arrivalRadial = Math.hypot(...probe.position);
  expect(arrivalRadial).toBeGreaterThanOrEqual(700);
  expect(arrivalRadial).toBeLessThanOrEqual(13_000);

  // D-01: the arrival writes nothing. After 60 more frames in Diso the
  // committed count is still the launch anchor's and the stored bytes are the
  // anchor's, byte for byte.
  await waitFrames(page, 60);
  expect((await getProbe(page)).save?.committed).toBe(1);
  expect(await readRaw(page)).toBe(anchorRaw);

  // The reload proof: a Continue after the jump puts the player back docked at
  // the station they launched from, at the anchor's clock, with the committed
  // target the launch anchor carries.
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForMode(page, "docked");
  probe = await getProbe(page);
  expect(probe.systemId).toBe(LAVE.id);
  expect(probe.economy?.marketSystemId).toBe(LAVE.id);
  expect(probe.clock).toBe(anchorBlob.clockSeconds);
  expect(probe.hyperspace?.targetId).toBe(DISO.id);
  // IN-02: Continue installs the saved system into the global overlay.
  await expect(page.locator("#status")).toHaveText("Wegolite — Lave");
  // The Continue itself writes nothing either.
  expect(probe.save?.committed).toBe(0);
  expect(await readRaw(page)).toBe(anchorRaw);
  expect(errors).toEqual([]);
});

test("chart arrow keys select the system drawn in the pressed direction", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitForReady(page);
  await startNewGame(page);
  await waitForMode(page, "docked");

  await openChart(page);
  expect((await getProbe(page)).systemId).toBe(LAVE.id);

  // GuiDisplayGen.m:1575: a larger chart-y is drawn lower, so the system drawn
  // above Lave is the one ArrowUp selects. The pre-flip code selected Orerve.
  await page.keyboard.press("ArrowUp");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.selectedId === id,
    REORTE.id,
    { timeout: 30_000 },
  );
  expect((await markerPoint(page, REORTE.id)).y).toBeLessThan(
    (await markerPoint(page, LAVE.id)).y,
  );

  // ArrowDown from Reorte selects Lave, the system drawn below it.
  await page.keyboard.press("ArrowDown");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.selectedId === id,
    LAVE.id,
    { timeout: 30_000 },
  );
  expect((await markerPoint(page, LAVE.id)).y).toBeGreaterThan(
    (await markerPoint(page, REORTE.id)).y,
  );

  // ArrowRight from Lave selects Zaonce, the system drawn to its right.
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.selectedId === id,
    ZAONCE.id,
    { timeout: 30_000 },
  );
  expect((await markerPoint(page, ZAONCE.id)).x).toBeGreaterThan(
    (await markerPoint(page, LAVE.id)).x,
  );

  // ArrowLeft from Zaonce selects Lave, the system drawn to its left.
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.selectedId === id,
    LAVE.id,
    { timeout: 30_000 },
  );
  expect((await markerPoint(page, LAVE.id)).x).toBeLessThan(
    (await markerPoint(page, ZAONCE.id)).x,
  );

  expect(errors).toEqual([]);
});

test("a jump completed beside the station is refused as blocked", async ({
  page,
}) => {
  // The old 600 s file budget's 540 s non-launch part plus the first-launch
  // wait (quick 261121-bjl).
  test.setTimeout(540_000 + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await page.goto("/");
  await waitForReady(page);
  await startNewGame(page);
  await waitForMode(page, "docked");

  // Commit Diso as the target while docked, then record the pose and the tank.
  await commitTarget(page, "Diso", true);
  const dockedPose = (await getProbe(page)).position;
  const fuelBefore = (await getProbe(page)).economy?.fuel ?? 0;

  await page.keyboard.press("Digit1");
  await waitForMode(page, "inFlight");

  // No throttle input: the 175 u/s launch speed holds for the whole countdown.
  // The ship travels about 0.35 km in the 2 s launch and about 2.6 km in the
  // 15 s countdown, so it completes about 3.0 km from the docked pose and about
  // 3.5 km from the station, inside the 7,179.7 m blockage radius.
  await page.keyboard.press("KeyH");
  await page.waitForFunction(
    () => (window.__wegolite?.hyperspace?.countdown ?? 0) > 0,
    undefined,
    { timeout: 30_000 },
  );
  // The completion is refused as blocked. The wait matches the 360 s commit
  // wait used for the same 15 s countdown above (at least 360 rendered
  // frames), because both run on the headless loop under the same load.
  await page.waitForFunction(
    () => window.__wegolite?.hyperspace?.lastRefusal?.reason === "blocked",
    undefined,
    { timeout: 360_000 },
  );
  // Oolite's witch-blocked line (descriptions.plist:503). The HUD may wrap a
  // line onto extra rows (plan 23-13), so the rows are joined with single
  // spaces, whitespace runs collapsed, before the match.
  await page.waitForFunction(
    () =>
      (window.__wegolite?.hud?.messageRows ?? [])
        .join(" ")
        .replace(/\s+/g, " ")
        .includes("Witchspace jump aborted (too close to Coriolis Station)."),
    undefined,
    { timeout: 30_000 },
  );

  const probe = await getProbe(page);
  expect(probe.mode).toBe("inFlight");
  expect(probe.hyperspace?.lastRefusal?.reason).toBe("blocked");
  expect(probe.hyperspace?.lastJump).toBeNull();
  expect(probe.hyperspace?.countdown).toBe(0);
  // A blocked completion spends no fuel.
  expect(probe.economy?.fuel).toBe(fuelBefore);
  const [x, y, z] = probe.position;
  const fromDock = Math.hypot(
    x - dockedPose[0],
    y - dockedPose[1],
    z - dockedPose[2],
  );
  expect(fromDock).toBeLessThan(6_000);
  expect(errors).toEqual([]);
});
