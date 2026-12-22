// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The QUAL-03 end-to-end journey on the shipped build, under the QUAL-08 guards.
 *
 * One fresh browser context plays the whole loop: new game, a Food purchase at
 * Lave, a target set on the long-range chart, the launch, the hyperspace to Diso,
 * the docking, a sale at Diso, a manual save and a reload with Continue. The
 * guards from `helpers/guards.ts` are attached before the first navigation and
 * asserted last, so a cross-origin or non-GET request, a console error or an
 * unlisted warning anywhere in the journey, including across reloads, fails it
 * (QUAL-08, D-17).
 *
 * Save discipline (D-21; Phase 26.1, D-01 and D-14): each save-relevant step
 * waits for a real committed revision, so no step is tainted and every
 * autosave and the manual save really commit. A hyperspace arrival writes
 * nothing (D-01), so there is no game-written save at Diso to dock from:
 * the dock step builds a docked Diso fixture from the arrival state the probe
 * shows (system, credits, cargo and the market rows and seed) through the
 * production encoder, and starts it at the dock mouth through the `?test=1`
 * flight-start seam, which loads the cargo into pods as the launch did. That
 * page carries `?test=1` for the seam only: nothing mutates the session
 * through the hook, and the spec asserts the session stays untainted, so the
 * dock's write, the sale's and the manual save are real. No other fixture is
 * used.
 *
 * Steps, in order. Each save-relevant step waits for its committed revision, and
 * the count is the write number within the page that makes it:
 *   1. New game; Digit8 market; buy one tonne of Food at Lave (committed 1).
 *   2. F6 chart, Tab to long range, select and commit Diso, Escape.
 *   3. Digit1 launch; the pre-launch anchor is taken while docked (committed 2).
 *   4. Fly 7,500 m clear on KeyW; KeyH; the arrival at Diso writes nothing: the
 *      count stays 2 and the stored save is the launch anchor, byte for byte.
 *   5. Record the arrival state and its pods; write the docked Diso fixture
 *      built from it; open the seam at the Diso dock mouth and Continue. The
 *      seam start holds the arrival's pods in order; the docked event writes
 *      once (committed 1 in the fresh page), the docked state equals the
 *      arrival state and the session is untainted.
 *   6. Digit8 market; sell one tonne of Food at Diso (committed 2 in that page).
 *   7. Escape home and record the state; F2, KeyS, KeyY overwrites the slot
 *      (committed 3).
 *   8. Open the plain URL (a reload would keep the descriptor and start in
 *      flight again), Continue; the session is docked and the system, credits,
 *      cargo and every market row equal the recorded state exactly.
 *      expectCleanRun covers the whole run.
 *
 * Observed wall time: 3.3 min for the whole journey on one worker, headless
 * Chromium under SwiftShader, with `WEGOLITE_E2E_WAIT_SCALE` unset.
 *
 * Waits: `WEGOLITE_E2E_WAIT_SCALE` (default 1) multiplies every timeout, including
 * the test budget, so a slower engine can be given more time without editing this
 * file. The journey starts from an empty IndexedDB and never depends on an earlier
 * run's save.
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
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import { formatFlightStart } from "../../src/app/session/flight-start.js";
import type { SaveCargoEntry } from "../../src/persistence/save.js";
import { MARKET_GOODS } from "../helpers/save-builders.js";
import { chartScreenPoint, systemByName } from "./helpers/chart.js";
import {
  expectCleanRun,
  watchConsole,
  watchNetwork,
} from "./helpers/guards.js";
import { FIRST_LAUNCH_WAIT_MS, getProbe } from "./helpers/probe.js";
import { dockedSaveAt, flightStartUrl } from "./helpers/save-fixtures.js";
import { readRaw, writeRaw } from "./helpers/save-store.js";
import { startNewGame } from "./helpers/title.js";

const BASE_URL = "http://127.0.0.1:4173";

/** Parse the wait scale: unset or blank means 1; anything else must be finite and above 0. */
function readWaitScale(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 1;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(
      `WEGOLITE_E2E_WAIT_SCALE must be a finite number above 0, got "${raw}"`,
    );
  }
  return value;
}

const WAIT_SCALE = readWaitScale(process.env.WEGOLITE_E2E_WAIT_SCALE);

/** Multiply one wait by the single wait scale. */
function scaled(milliseconds: number): number {
  return Math.round(milliseconds * WAIT_SCALE);
}

/** The bound for one UI or probe wait, before scaling. */
const UI_WAIT = scaled(30_000);

// The 1,140 s non-launch budget plus 180 s for the widened arrival wait (quick
// 261121-bjl), plus the first-launch wait (quick 261120-ryc). 400 s more
// since Phase 33: about 940 s on the slowest CI runner measured (run
// 50980185513), 63 % of the former 1,500 s.
test.setTimeout(scaled(1_720_000 + FIRST_LAUNCH_WAIT_MS));

async function waitReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const probe = window.__wegolite;
      return probe !== undefined && probe.ready === true;
    },
    undefined,
    { timeout: scaled(20_000) },
  );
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
    { timeout: scaled(FIRST_LAUNCH_WAIT_MS) },
  );
}

async function waitForStationScreen(page: Page, screen: string): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__wegolite?.station?.screen === expected,
    screen,
    { timeout: UI_WAIT },
  );
}

/** Wait until the durable write count is exactly `count` (a committed revision, not a request). */
async function waitForCommitted(page: Page, count: number): Promise<void> {
  await page.waitForFunction(
    (expected) => (window.__wegolite?.save?.committed ?? 0) === expected,
    count,
    { timeout: UI_WAIT },
  );
}

/** Click the chart marker the pure view model places for `name`. */
async function clickChartSystem(page: Page, name: string): Promise<void> {
  const system = systemByName(name);
  const probe = await getProbe(page);
  const box = await page.locator("#chart-canvas").boundingBox();
  if (box === null) throw new Error("the chart canvas has no bounding box");
  const point = chartScreenPoint(system.id, {
    currentId: probe.systemId ?? "",
    targetId: probe.chart?.targetId,
    camera: probe.chart?.camera ?? { centre: { x: 128, y: 128 }, spanX: 256 },
    fuel: probe.economy?.fuel ?? 0,
    viewport: { width: box.width, height: box.height },
    selectedId: probe.chart?.selectedId,
  });
  await page.mouse.click(box.x + point.x, box.y + point.y);
}

/** Open the chart, switch to the galaxy preset, select `name`, commit it with Enter, and close. */
async function setChartTarget(page: Page, name: string): Promise<void> {
  const system = systemByName(name);
  await page.keyboard.press("F6");
  await page.waitForFunction(
    () => window.__wegolite?.chart?.open === true,
    undefined,
    {
      timeout: UI_WAIT,
    },
  );
  if ((await getProbe(page)).chart?.camera.spanX !== 256) {
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => window.__wegolite?.chart?.camera.spanX === 256,
      undefined,
      { timeout: UI_WAIT },
    );
  }
  await clickChartSystem(page, name);
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.selectedId === id,
    system.id,
    { timeout: UI_WAIT },
  );
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    (id) => window.__wegolite?.chart?.targetId === id,
    system.id,
    { timeout: UI_WAIT },
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => window.__wegolite?.chart?.open === false,
    undefined,
    {
      timeout: UI_WAIT,
    },
  );
}

const DISO_ID = systemByName("Diso").id;

/** The authored Coriolis dock subentity offset (the value autosave.spec.ts derives the pose from). */
const DOCK_OFFSET = 500.2561;

/** Wait for `count` rendered frames, so a write the step must not make has had its chance. */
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

/**
 * The probe's manifest as save cargo entries in the catalogue order (the order
 * the session's own writer uses). A key outside the catalogue fails the step
 * rather than being dropped.
 */
function cargoEntries(cargo: Record<string, number>): SaveCargoEntry[] {
  const unknown = Object.keys(cargo).filter(
    (key) => !MARKET_GOODS.includes(key),
  );
  if (unknown.length > 0) {
    throw new Error(`the arrival cargo holds unknown keys: ${unknown.join()}`);
  }
  return MARKET_GOODS.filter((key) => (cargo[key] ?? 0) > 0).map((key) => ({
    key,
    quantity: cargo[key] ?? 0,
  }));
}

/** The state the journey compares across a save and a reload: where, what, how much and the market. */
interface JourneySnapshot {
  systemId: string | undefined;
  credits: number | undefined;
  cargo: Record<string, number>;
  market: { key: string; price: number; stock: number }[];
}

async function snapshot(page: Page): Promise<JourneySnapshot> {
  const probe = await getProbe(page);
  return {
    systemId: probe.systemId,
    credits: probe.economy?.credits,
    cargo: { ...probe.economy?.cargo },
    market: (probe.economy?.market ?? []).map((good) => ({
      key: good.key,
      price: good.price,
      stock: good.stock,
    })),
  };
}

/**
 * Hold the throttle (`KeyW`) until the ship is at least `metres` from `origin`.
 * About 21 s of simulated throttle reaches 7,500 m, which is roughly 90 to 130 s
 * of wall time under SwiftShader and has run past 240 s on a GitHub runner
 * (run 44311124627), so the bound is 480 s, as the autosave and hyperspace
 * fly-away waits. The key is released in a finally block.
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
      { timeout: scaled(480_000) },
    );
  } finally {
    await page.keyboard.up("KeyW");
  }
}

test("new game to launch to trade to hyperspace to dock to save and reload", async ({
  page,
}) => {
  const network = watchNetwork(page.context(), BASE_URL);
  const consoleProblems = watchConsole(page);

  await page.goto("/");
  await waitReady(page);
  await startNewGame(page);
  await waitForMode(page, "docked");

  // Lave: buy one tonne of Food. The accepted trade is the first committed write.
  await page.keyboard.press("Digit8");
  await waitForStationScreen(page, "market");
  await page.waitForFunction(
    () => window.__wegolite?.station?.selectedKey === "food",
    undefined,
    { timeout: UI_WAIT },
  );
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    () => (window.__wegolite?.economy?.cargo?.food ?? 0) === 1,
    undefined,
    { timeout: UI_WAIT },
  );
  await waitForCommitted(page, 1);
  await page.keyboard.press("Escape");
  await waitForStationScreen(page, "home");

  // Target Diso on the long-range chart, then launch. The pre-launch anchor is
  // the second committed write and is taken while the ship is still docked.
  await setChartTarget(page, "Diso");
  const dockedPose = (await getProbe(page)).position;
  await page.keyboard.press("Digit1");
  await waitForMode(page, "inFlight");
  await waitForCommitted(page, 2);
  const anchorRaw = await readRaw(page);
  expect(anchorRaw).not.toBeNull();

  // Clear the station on the throttle, so the completing jump is outside the
  // Coriolis blockage radius (7,179.7 m). The ship is at least 7,000 m from the
  // station at KeyH and keeps flying outward at 175 u/s or more for the 15 s
  // countdown, so it completes at least about 9,600 m out. Then jump to Diso.
  await flyAwayFrom(page, dockedPose, 7_500);
  await page.keyboard.press("KeyH");
  await page.waitForFunction(
    () => (window.__wegolite?.hyperspace?.countdown ?? 0) > 0,
    undefined,
    { timeout: UI_WAIT },
  );
  await page.waitForFunction(
    (id) => window.__wegolite?.systemId === id,
    DISO_ID,
    // Frame-bound: the 15 s countdown needs at least 360 rendered frames; 360 s
    // as in hyperspace.spec.ts and the autosave trigger matrix (quick
    // 261121-bjl, CI run 44812771006).
    { timeout: scaled(360_000) },
  );
  // The arrival writes nothing (Phase 26.1, D-01): 60 frames later the count is
  // still the launch anchor's and the slot holds the anchor's bytes.
  await waitFrames(page, 60);
  expect((await getProbe(page)).save?.committed).toBe(2);
  expect(await readRaw(page)).toBe(anchorRaw);

  // Record the arrival state. In flight the probe publishes the hold as
  // docking will merge it (D-01), so this snapshot and the docked one after
  // the Continue compare equal; the tonne of Food rides in a pod.
  const arrival = await snapshot(page);
  const arrivedProbe = await getProbe(page);
  const arrivalPods = arrivedProbe.economy?.pods ?? [];
  expect(arrivalPods.length).toBeGreaterThan(0);
  expect(arrival.systemId).toBe(DISO_ID);
  expect(arrivedProbe.economy?.marketSystemId).toBe(DISO_ID);
  const marketSeed = arrivedProbe.economy?.marketSeed;
  if (arrival.credits === undefined || marketSeed === undefined) {
    throw new Error("the probe has no arrival credits or market seed");
  }

  // The dock-mouth frame, computed from the destination layout (never Lave's).
  const station = arrivedProbe.world?.station;
  const planet = arrivedProbe.world?.planet;
  if (station === undefined || planet === undefined) {
    throw new Error("the probe has no destination station or planet position");
  }
  const stationVec = vec(station[0], station[1], station[2]);
  const planetVec = vec(planet[0], planet[1], planet[2]);
  const stationToPlanet = normalizeVec(sub(planetVec, stationVec));
  const mouth = add(stationVec, scale(stationToPlanet, DOCK_OFFSET));
  const qPort = quatFromUnitVectors(vec(0, 0, -1), stationToPlanet);
  const matched = normalize(axisAngle(1, 1, 0, Math.PI));
  const orientation = normalize(mul(qPort, matched));
  const k = rotate(qPort, vec(0, 0, -1));
  // A seam start is disarmed as a restore is, so start outside the mouth (+k is
  // toward the planet) and well clear of the contact proxy; it then flies in at
  // speed 50.
  const position = add(mouth, scale(k, 120));

  // The docked Diso save the arrival state stands for, through the production
  // encoder: the system, the credits, the cargo and the arrival's market
  // (seed and rows). Write it from a fresh title page, then start it at the
  // dock mouth through the seam (D-14) and Continue.
  const fixture = dockedSaveAt("Diso", {
    cargo: cargoEntries(arrival.cargo),
    credits: arrival.credits,
    market: { systemId: DISO_ID, seed: marketSeed, goods: arrival.market },
  });
  await page.goto("/");
  await waitReady(page);
  await writeRaw(page, fixture);
  await page.goto(
    flightStartUrl(
      "/?test=1",
      formatFlightStart({
        position: [position.x, position.y, position.z],
        orientation: [
          orientation.w,
          orientation.x,
          orientation.y,
          orientation.z,
        ],
        speed: 50,
      }),
    ),
  );
  await waitReady(page);
  await expect(page.locator("#title-continue")).toBeVisible({
    timeout: UI_WAIT,
  });
  await page.click("#title-continue");
  // The seam loads the fixture's cargo into pods as the launch did, so the
  // start holds the arrival's pods in launch order. Read in the same poll that
  // sees the flight, before the ship reaches the dock.
  const seamPods = await (
    await page.waitForFunction(
      () => {
        const probe = window.__wegolite;
        return probe?.ready === true && probe.mode === "inFlight"
          ? (probe.economy?.pods ?? [])
          : false;
      },
      undefined,
      { timeout: UI_WAIT },
    )
  ).jsonValue();
  expect(seamPods).toEqual(arrivalPods);
  await waitForMode(page, "docked");
  // The docked event is the one write in this fresh page, and it is real: the
  // session is untainted. The docked state carries the arrival's system,
  // credits, cargo and market unchanged.
  await waitForCommitted(page, 1);
  expect((await getProbe(page)).test?.tainted).toBe(false);
  expect(await snapshot(page)).toEqual(arrival);

  // Sell the tonne of Food at Diso. The sale is the second write in this page.
  await page.keyboard.press("Digit8");
  await waitForStationScreen(page, "market");
  await page.waitForFunction(
    () => window.__wegolite?.station?.selectedKey === "food",
    undefined,
    { timeout: UI_WAIT },
  );
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    /^Sell 1 t Food for [0-9.]+ ₢\? \[Y\/N\]$/,
    { timeout: UI_WAIT },
  );
  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    () =>
      (window.__wegolite?.economy?.cargo?.food ?? 0) === 0 &&
      window.__wegolite?.economy?.lastTrade?.kind === "sell",
    undefined,
    { timeout: UI_WAIT },
  );
  await waitForCommitted(page, 2);

  // Return home and record the state the manual save must restore exactly.
  await page.keyboard.press("Escape");
  await waitForStationScreen(page, "home");
  const recorded = await snapshot(page);

  // Manual save: the slot is committed, so the overwrite dialog asks first; Y
  // then writes the third revision.
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible({ timeout: UI_WAIT });
  await page.keyboard.press("KeyS");
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.confirming === true,
    undefined,
    { timeout: UI_WAIT },
  );
  await page.keyboard.press("KeyY");
  await waitForCommitted(page, 3);
  await page.keyboard.press("Escape");
  await expect(page.locator("#save-load")).toBeHidden({ timeout: UI_WAIT });
  expect((await getProbe(page)).test?.tainted).toBe(false);

  // The plain URL, not a reload (a reload keeps the descriptor and would start
  // in flight again), and Continue: the session is docked and the system,
  // credits, cargo and every market row equal the values recorded just before
  // the manual save.
  await page.goto("/");
  await waitReady(page);
  await expect(page.locator("#title-continue")).toBeVisible({
    timeout: UI_WAIT,
  });
  await page.click("#title-continue");
  await waitForMode(page, "docked");
  expect(await snapshot(page)).toEqual(recorded);

  // The guards cover the whole journey, including both reloads.
  expectCleanRun(network, consoleProblems);
});
