// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape pod in the real browser bundle (Phase 31, DEATH-02, DEATH-09,
 * D-02, D-04, D-09, D-12).
 *
 * - Bought at F3, traffic off, on the real-time clock: a commander docked at
 *   Diso (raw tech level 7, above the pod's 6) buys the pod, launches, presses
 *   Escape twice quickly and rides in the pod with the message rows alone
 *   ("Escape sequence active."), is docked by the rescue with its line on the
 *   station screen and exactly one committed write since the launch's (the
 *   rescue's autosave), and finds the pod on sale again. The case calls no
 *   `window.__wegolite.test` hook: `advanceTicks` and `grantEquipment` taint
 *   the session, and a tainted session never autosaves (R2-Codex-1).
 * - No pod: the double press is refused with "No escape pod fitted.".
 * - Traffic on, the exact ticks on the manual clock, at rest 2,000 km off the
 *   lanes of Onisqu without `ai=1`, so nothing reaches the abandoned ship:
 *   `sim.doppelganger` is true from tick E to the end of tick E+1199 and false
 *   from tick E+1200, and the rescue docks on tick E+1380.
 *
 * Every double press is two Escape keydown and keyup pairs dispatched on
 * `window` from one `page.evaluate`, so the 200 ms window never depends on
 * Playwright round trips. Every wait reads a probe field and passes its own
 * bound; no screenshot is taken and no pixel is read (D-08).
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { HUD_ELEMENTS } from "../../src/render/hud/draw.js";
import { watchConsole, watchNetwork } from "./helpers/guards.js";
import type { ConsoleProblems, NetworkOffence } from "./helpers/guards.js";
import { FIRST_LAUNCH_WAIT_MS, waitForReady } from "./helpers/probe.js";
import {
  dockedSaveAt,
  flightStartAt,
  flightStartUrl,
} from "./helpers/save-fixtures.js";
import type { FixturePose } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

/** A correctness bound for a probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;

/**
 * The ride's bound on the real-time clock. The ride is 1,380 ticks and a
 * rendered frame steps at most `MAX_STEPS_PER_FRAME = 5` ticks
 * (`src/sim/step.ts`), so it needs at least 276 rendered frames; SwiftShader
 * on the CI runners has run below 2 fps, so the bound follows the 360 s of
 * the autosave arrival wait (`tests/e2e/autosave.spec.ts`). A correctness
 * bound, not a performance claim.
 */
const RIDE_WAIT_MS = 360_000;

/** The smallest clock advance of a rescue, in seconds (plan 31-03). */
const MIN_RESCUE_ADVANCE_S = 43_200;

/** The pod's price, 10,000 decicredits (`equipment.plist`). */
const POD_PRICE = 10_000;

const POD = "EQ_ESCAPE_POD";

/** At rest 2,000 km off the lanes of Onisqu (`tests/e2e/repopulation.spec.ts`). */
const ISOLATED_SYSTEM = "Onisqu";
const ISOLATED_POSE: FixturePose = {
  position: [2_000_000, 0, 0],
  orientation: [1, 0, 0, 0],
  speed: 0,
};

/** The abandoned ship explodes on tick E+1200, the rescue docks on E+1380. */
const EXPLOSION_TICK = 1200;
const RESCUE_TICK = 1380;

/** The ticks of one call into the page, so no call runs for minutes. */
const CHUNK_TICKS = 600;

/** Two Escape presses in one page task, well inside Oolite's 0.2 s window. */
async function doublePressEscape(page: Page): Promise<void> {
  await page.evaluate(() => {
    const init = { code: "Escape", key: "Escape", bubbles: true };
    for (let press = 0; press < 2; press += 1) {
      window.dispatchEvent(new KeyboardEvent("keydown", init));
      window.dispatchEvent(new KeyboardEvent("keyup", init));
    }
  });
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

/** Step `n` manual ticks in chunks, then let two frames publish the probe. */
async function advance(page: Page, n: number): Promise<void> {
  let left = n;
  while (left > 0) {
    const chunk = Math.min(left, CHUNK_TICKS);
    await page.evaluate(
      (count) => window.__wegolite?.test?.advanceTicks(count),
      chunk,
    );
    left -= chunk;
  }
  await waitForFrames(page, 2);
}

/** Write `save` before the boot reader runs, reload, and click Continue. */
async function continueAt(
  page: Page,
  url: string,
  save: string,
): Promise<void> {
  await page.goto(url);
  await waitForReady(page);
  await writeRaw(page, save);
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible({ timeout: SLOW });
  await page.click("#title-continue");
}

/** A flight at the isolated pose of Onisqu, started through the seam. */
async function startIsolatedFlight(page: Page, base: string): Promise<void> {
  const { save, flight } = flightStartAt(ISOLATED_SYSTEM, ISOLATED_POSE);
  await continueAt(page, flightStartUrl(base, flight), save);
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "inFlight" &&
      window.__wegolite.restore !== undefined,
    undefined,
    { timeout: SLOW },
  );
  await waitForFrames(page, 3);
}

/** Poll until the station shows `screen`. */
async function waitForScreen(page: Page, screen: string): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => window.__wegolite?.station?.screen), {
      timeout: SLOW,
    })
    .toBe(screen);
}

/** Leave a station screen for home through the Home tab (no Escape press). */
async function goHome(page: Page): Promise<void> {
  await page.locator('#docked [data-station-tab="home"]').click();
  await waitForScreen(page, "home");
}

/** The F3 rows' equipment keys, in screen order. */
async function outfittingKeys(page: Page): Promise<(string | null)[]> {
  return page
    .locator("[data-outfitting-rows] [data-equipment-key]")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-equipment-key")),
    );
}

/** The message rows as one line: a wrapped text reads whole. */
function joined(rows: readonly string[] | undefined): string {
  return (rows ?? [])
    .map((row) => row.trimEnd())
    .filter((row) => row !== "")
    .join(" ");
}

/** What the probe says about the ride after the last drawn frame. */
interface RideReading {
  readonly mode: string;
  readonly elements: readonly string[];
  readonly rows: string;
  readonly drawn: boolean;
  readonly doppelganger: boolean | undefined;
  readonly writes: number;
}

async function readRide(page: Page): Promise<RideReading> {
  const reading = await page.evaluate(() => {
    const probe = window.__wegolite;
    return {
      mode: probe?.mode ?? "",
      elements: probe?.hud.elements ?? [],
      rows: probe?.hud.messageRows ?? [],
      drawn: probe?.hud.drawn ?? false,
      doppelganger: probe?.sim?.doppelganger,
      writes: probe?.save?.writes ?? Number.NaN,
    };
  });
  return { ...reading, rows: joined(reading.rows) };
}

/**
 * The run was clean: no request left the origin or was not a GET, no console
 * error, no page error, no warning from our code or the renderer library.
 */
function expectClean(
  network: readonly NetworkOffence[],
  consoleProblems: ConsoleProblems,
): void {
  expect(
    network.map((offence) => `${offence.method} ${offence.url}`),
    "requests that left the origin or were not GET (D-17)",
  ).toEqual([]);
  expect(consoleProblems.errors, "console errors").toEqual([]);
  expect(consoleProblems.pageErrors, "uncaught page errors").toEqual([]);
  expect(
    consoleProblems.warnings.filter((entry) => /Wegolite|THREE\./.test(entry)),
    "warnings from Wegolite or Three.js",
  ).toEqual([]);
}

test("a pod bought at F3 at Diso carries the commander through the ride to the rescue, with one write", async ({
  page,
  context,
  baseURL,
}) => {
  // Two unskipped launches, the ride, and SLOW for each of the other polls
  // (930 s of bounded waits), with room for the boot and the clicks.
  test.setTimeout(2 * FIRST_LAUNCH_WAIT_MS + RIDE_WAIT_MS + 10 * SLOW);
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);

  // A commander docked at Diso with 2,000 credits, on the real-time clock.
  await continueAt(page, "/?test=1", dockedSaveAt("Diso", { credits: 20_000 }));
  await waitForScreen(page, "home");

  // F3: the Escape Pod row follows Fuel Scoops.
  await page.keyboard.press("Digit3");
  await waitForScreen(page, "outfitting");
  const keys = await outfittingKeys(page);
  expect(keys.indexOf(POD)).toBe(keys.indexOf("EQ_FUEL_SCOOPS") + 1);
  for (let presses = 0; presses < keys.length; presses += 1) {
    const selected = await page.evaluate(
      () => window.__wegolite?.station?.selectedKey ?? "",
    );
    if (selected === POD) break;
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(
        () =>
          page.evaluate(() => window.__wegolite?.station?.selectedKey ?? ""),
        { timeout: SLOW },
      )
      .not.toBe(selected);
  }
  const before = await page.evaluate(() => ({
    credits: window.__wegolite?.economy?.credits ?? Number.NaN,
    committed: window.__wegolite?.save?.committed ?? Number.NaN,
    selected: window.__wegolite?.station?.selectedKey ?? "",
  }));
  expect(before.selected).toBe(POD);

  // Buy it with KeyY twice; the purchase writes the slot.
  await page.keyboard.press("KeyY");
  await page.keyboard.press("KeyY");
  await expect
    .poll(() => page.evaluate(() => window.__wegolite?.save?.committed), {
      timeout: SLOW,
    })
    .toBe(before.committed + 1);
  const bought = await page.evaluate(() => ({
    lastTrade: window.__wegolite?.economy?.lastTrade,
    credits: window.__wegolite?.economy?.credits ?? Number.NaN,
  }));
  expect(bought.lastTrade).toEqual({ kind: "fit", key: POD, amount: 1 });
  expect(bought.credits).toBe(before.credits - POD_PRICE);

  // Launch works only on the home screen; the launch writes once more.
  await goHome(page);
  await page.click('button[data-action="launch"]');
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          committed: window.__wegolite?.save?.committed,
          mode: window.__wegolite?.mode,
        })),
      { timeout: FIRST_LAUNCH_WAIT_MS },
    )
    .toEqual({ committed: before.committed + 2, mode: "inFlight" });
  const base = await page.evaluate(() => ({
    committed: window.__wegolite?.save?.committed ?? Number.NaN,
    writes: window.__wegolite?.save?.writes ?? Number.NaN,
    lastClock: window.__wegolite?.save?.lastClock ?? Number.NaN,
    tainted: window.__wegolite?.test?.tainted,
  }));
  expect(base.tainted).toBe(false);
  expect(Number.isFinite(base.lastClock)).toBe(true);

  // The double press: the pod, the message rows alone, no abandoned ship with
  // traffic off (D-02), and no write.
  await doublePressEscape(page);
  await expect
    .poll(
      async () => {
        const ride = await readRide(page);
        return {
          mode: ride.mode,
          elements: ride.elements,
          line: ride.rows.includes("Escape sequence active."),
          drawn: ride.drawn,
          doppelganger: ride.doppelganger,
          writes: ride.writes,
        };
      },
      { timeout: SLOW },
    )
    .toEqual({
      mode: "escapePod",
      elements: ["message"],
      line: true,
      drawn: true,
      doppelganger: false,
      writes: base.writes,
    });

  // The rescue docks the pod at the station.
  await expect
    .poll(() => page.evaluate(() => window.__wegolite?.mode), {
      timeout: RIDE_WAIT_MS,
    })
    .toBe("docked");
  expect(
    await page.evaluate(() => window.__wegolite?.station?.message ?? ""),
  ).toMatch(/^Rescued after /);
  // Only the rescue's write carries the jumped clock.
  await expect
    .poll(
      () =>
        page.evaluate(() => window.__wegolite?.save?.lastClock ?? Number.NaN),
      { timeout: SLOW },
    )
    .toBeGreaterThanOrEqual(base.lastClock + MIN_RESCUE_ADVANCE_S);
  const rescued = await page.evaluate(() => ({
    committed: window.__wegolite?.save?.committed,
    writes: window.__wegolite?.save?.writes,
    tainted: window.__wegolite?.test?.tainted,
  }));
  expect(rescued).toEqual({
    committed: base.committed + 1,
    writes: base.writes + 1,
    tainted: false,
  });

  // The pod is gone, so F3 offers it again.
  await page.keyboard.press("Digit3");
  await waitForScreen(page, "outfitting");
  expect(await outfittingKeys(page)).toContain(POD);

  // The next launch draws the full HUD again. While docked the HUD canvas is
  // hidden and `hud.elements` reports every element without a draw, so the
  // poll reads the mode and the canvas's visibility with it: only an in-flight
  // frame, whose canvas shows and whose elements are the last draw's, can pass.
  await goHome(page);
  await page.click('button[data-action="launch"]');
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          mode: window.__wegolite?.mode,
          shown:
            document.querySelector<HTMLCanvasElement>("#hud")?.hidden === false,
          elements: window.__wegolite?.hud.elements,
        })),
      { timeout: FIRST_LAUNCH_WAIT_MS },
    )
    .toEqual({ mode: "inFlight", shown: true, elements: [...HUD_ELEMENTS] });

  expectClean(network, consoleProblems);
});

test("the double press without a pod is refused, and the ship flies on", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(6 * SLOW);
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await startIsolatedFlight(page, "/?test=1&clock=manual");

  await doublePressEscape(page);
  await advance(page, 1);

  await expect
    .poll(
      async () => {
        const ride = await readRide(page);
        return {
          mode: ride.mode,
          refused: ride.rows.includes("No escape pod fitted."),
        };
      },
      { timeout: SLOW },
    )
    .toEqual({ mode: "inFlight", refused: true });

  expectClean(network, consoleProblems);
});

test("with traffic, the abandoned ship lives to tick E+1199, explodes on E+1200, and the rescue docks on E+1380", async ({
  page,
  context,
  baseURL,
}) => {
  // The boot, the Continue and the ride's 1,380 ticks in chunks of 600.
  test.setTimeout(12 * SLOW);
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  // Without `ai=1`, populated ships fly no priority AI and fire nothing.
  await startIsolatedFlight(page, "/?test=1&traffic=1&clock=manual");

  const granted = await page.evaluate(
    (key) => window.__wegolite?.test?.grantEquipment(key) ?? false,
    POD,
  );
  expect(granted).toBe(true);

  // Tick E.
  await doublePressEscape(page);
  await advance(page, 1);
  let ride = await readRide(page);
  expect(ride.mode).toBe("escapePod");
  expect(ride.doppelganger).toBe(true);

  // The end of tick E+1199: the abandoned ship is still there.
  await advance(page, EXPLOSION_TICK - 1);
  ride = await readRide(page);
  expect(ride.mode).toBe("escapePod");
  expect(ride.doppelganger).toBe(true);

  // Tick E+1200: it explodes; the pod rides on through the tail.
  await advance(page, 1);
  ride = await readRide(page);
  expect(ride.doppelganger).toBe(false);
  expect(ride.mode).toBe("escapePod");

  // The end of tick E+1379, then the rescue on tick E+1380.
  await advance(page, RESCUE_TICK - EXPLOSION_TICK - 1);
  expect((await readRide(page)).mode).toBe("escapePod");
  await advance(page, 1);
  expect((await readRide(page)).mode).toBe("docked");

  expectClean(network, consoleProblems);
});
