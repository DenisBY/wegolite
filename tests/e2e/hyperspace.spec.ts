// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The end-to-end navigation tracer (NAV-01..06, SAVE-05, D-01/D-02/D-06/D-09).
 *
 * One continuous browser path: F6 opens the chart (in flight the simulation
 * keeps running behind it), a click selects and Enter commits, H starts the fixed-step countdown, a second H
 * aborts it at no cost, the refusal names the exact reason, the arrival swaps
 * the scene and market, the arrival autosave commits, and a reload returns to
 * the same witchpoint, market and target.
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
import { DT } from "../../src/sim/time.js";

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
  test.setTimeout(1_140_000 + FIRST_LAUNCH_WAIT_MS);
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
  const committedBeforeJump = probe.save?.committed ?? 0;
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
  const fuelCost = probe.hyperspace?.lastJump?.fuelCost ?? 0;
  expect(fuelCost).toBe(DISO_FUEL_COST);
  expect(probe.economy?.fuel).toBe(fuelBefore - fuelCost);
  // G-4: the HUD reads the live tank after the jump (70 - 36 = 34 tenths),
  // never the full tank the Phase 3 constant printed.
  expect(probe.hud?.fuelText).toBe("3.4 LY");
  expect(probe.hud?.fuel).toBeCloseTo(34 / 70, 6);
  // G-7: the committed target survives the arrival (the snapshot and the HUD/F5
  // line keep naming the destination), and the global overlay names the live
  // system instead of the boot string `new game: Lave` (IN-02).
  expect(probe.hyperspace?.targetId).toBe(DISO.id);
  expect(probe.hud?.hyperspaceTarget).toBe("Diso");
  await expect(page.locator("#status")).toHaveText("Wegolite — Diso");

  // D-17/SAVE-05: the arrival anchor is one complete in-flight v2 snapshot.
  await page.waitForFunction(
    (expected) => (window.__wegolite?.save?.committed ?? 0) > expected,
    committedBeforeJump,
    { timeout: 60_000 },
  );
  const arrival = await getProbe(page);
  const arrivedMarket = (arrival.economy?.market ?? []).map((good) => ({
    key: good.key,
    price: good.price,
    stock: good.stock,
  }));
  expect(arrivedMarket).toHaveLength(17);

  // SAVE-06/T-06-18: the raw autosave is the authoritative persisted pose. The
  // live probe pose has already advanced since the jump commit, so only the
  // blob is a stable comparison for the exact restore.
  const arrivalRaw = await readRaw(page);
  if (arrivalRaw === null) {
    throw new Error("the arrival autosave is absent");
  }
  const arrivalBlob = JSON.parse(arrivalRaw) as {
    mode: string;
    clockSeconds: number;
    flight?: {
      position: [number, number, number];
      orientation: [number, number, number, number];
      speed: number;
      torus: boolean;
    };
  };
  expect(arrivalBlob.mode).toBe("inFlight");
  if (arrivalBlob.flight === undefined) {
    throw new Error("the arrival autosave has no flight pose");
  }

  // The three-dimensional arrival clamp runs from the safety distance (witchpoint
  // radius plus 750 m) to the 12,800 m half-range. The bounds are widened to
  // 700 m and 13,000 m for the save latency after the arrival. The witchpoint
  // sits at the origin of the system frame, so the offset is the position's norm.
  // The exact seeded value is proven by the unit cases in
  // tests/sim/hyperspace-arrival.test.ts.
  const [arrivalX, arrivalY, arrivalZ] = arrivalBlob.flight.position;
  const arrivalRadial = Math.hypot(arrivalX, arrivalY, arrivalZ);
  expect(arrivalRadial).toBeGreaterThanOrEqual(700);
  expect(arrivalRadial).toBeLessThanOrEqual(13_000);

  // The reload proof: same system, same market, same committed target, and the
  // pose the restore installed — not the live, resumed one.
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForMode(page, "inFlight");
  // The live pose is sampled only after a resumed fixed step has advanced the
  // clock past the saved clock. A teleport on that first step therefore shows
  // in the sample instead of hiding behind a pre-step reading.
  await page.waitForFunction(
    (savedClock) => (window.__wegolite?.clock ?? 0) > savedClock,
    arrivalBlob.clockSeconds,
    { timeout: 30_000 },
  );
  probe = await getProbe(page);
  expect(probe.mode).toBe("inFlight");
  expect(probe.systemId).toBe(DISO.id);
  expect(probe.economy?.marketSystemId).toBe(DISO.id);
  expect(probe.hyperspace?.targetId).toBe(DISO.id);
  // IN-02: Continue installs the saved system into the global overlay.
  await expect(page.locator("#status")).toHaveText("Wegolite — Diso");
  // D-12: the HUD carries the same target name F5 renders, inside the existing
  // eleven-element set (no twelfth element).
  expect(probe.hud?.hyperspaceTarget).toBe("Diso");
  expect(probe.hud?.elements).toHaveLength(11);
  expect(
    (probe.economy?.market ?? []).map((good) => ({
      key: good.key,
      price: good.price,
      stock: good.stock,
    })),
  ).toEqual(arrivedMarket);

  // The install copies the sanitized blob numbers within 1e-9.
  expect(probe.restore?.mode).toBe("inFlight");
  expect(probe.restore?.systemId).toBe(DISO.id);
  expect(probe.restore?.clock).toBe(arrivalBlob.clockSeconds);
  expect(probe.restore?.position[0]).toBeCloseTo(
    arrivalBlob.flight.position[0],
    9,
  );
  expect(probe.restore?.position[1]).toBeCloseTo(
    arrivalBlob.flight.position[1],
    9,
  );
  expect(probe.restore?.position[2]).toBeCloseTo(
    arrivalBlob.flight.position[2],
    9,
  );
  expect(probe.restore?.orientation[0]).toBeCloseTo(
    arrivalBlob.flight.orientation[0],
    9,
  );
  expect(probe.restore?.orientation[1]).toBeCloseTo(
    arrivalBlob.flight.orientation[1],
    9,
  );
  expect(probe.restore?.orientation[2]).toBeCloseTo(
    arrivalBlob.flight.orientation[2],
    9,
  );
  expect(probe.restore?.orientation[3]).toBeCloseTo(
    arrivalBlob.flight.orientation[3],
    9,
  );
  expect(probe.restore?.speed).toBe(arrivalBlob.flight.speed);

  // The live pose is compared only within the documented SAVE-03 tolerance:
  // the resumed loop advances straight at the restored speed, so the live
  // displacement from the blob is `speed * elapsed simulated seconds`; the
  // residual is floating-point step error, not saved-state drift. The wait
  // above guarantees at least one resumed fixed step ran, so `elapsed` is
  // strictly positive and a resumed teleport (hundreds of kilometres against a
  // few metres of expected travel) fails this comparison.
  const live = probe.position;
  const liveDistance = Math.hypot(
    live[0] - arrivalBlob.flight.position[0],
    live[1] - arrivalBlob.flight.position[1],
    live[2] - arrivalBlob.flight.position[2],
  );
  const elapsed = probe.clock - arrivalBlob.clockSeconds;
  expect(elapsed).toBeGreaterThan(0);
  const expectedTravel = probe.speed * elapsed;
  // The clock is a float64 near 1.8e11 s, so its last representable step is
  // about 3e-5 s, and each resumed `clockSeconds += DT` rounds to that grid.
  // The elapsed time therefore carries up to one grid step of error per fixed
  // step, which is millimetres of travel at 50 m/s. The bound is that per-step
  // rounding times the step count and speed; a resumed teleport of hundreds of
  // kilometres exceeds it by many orders of magnitude.
  const steps = Math.round(elapsed / DT);
  const clockGrid =
    Number.EPSILON *
    Math.max(Math.abs(probe.clock), Math.abs(arrivalBlob.clockSeconds));
  const clockRoundingBound = probe.speed * steps * clockGrid;
  expect(Math.abs(liveDistance - expectedTravel)).toBeLessThanOrEqual(
    clockRoundingBound + Math.max(1, expectedTravel) * 1e-6,
  );
  expect(probe.speed).toBe(arrivalBlob.flight.speed);
  expect(probe.torus?.engaged).toBe(arrivalBlob.flight.torus);
  expect(probe.orientation[0]).toBeCloseTo(
    arrivalBlob.flight.orientation[0],
    9,
  );
  expect(probe.orientation[1]).toBeCloseTo(
    arrivalBlob.flight.orientation[1],
    9,
  );
  expect(probe.orientation[2]).toBeCloseTo(
    arrivalBlob.flight.orientation[2],
    9,
  );
  expect(probe.orientation[3]).toBeCloseTo(
    arrivalBlob.flight.orientation[3],
    9,
  );

  // A second reload repeats the same market values: the snapshot is never
  // regenerated from the seed once it exists.
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForMode(page, "inFlight");
  const second = await getProbe(page);
  expect(second.systemId).toBe(DISO.id);
  expect(
    (second.economy?.market ?? []).map((good) => ({
      key: good.key,
      price: good.price,
      stock: good.stock,
    })),
  ).toEqual(arrivedMarket);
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
