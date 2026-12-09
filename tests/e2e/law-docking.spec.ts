// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law at the docking computer in the browser (LAW-03, D-08, plan 25-16):
 * Shift+C from a seeded in-flight save, through the real keys, the session's
 * sim and the HUD message queue.
 *
 * Each test writes an in-flight save with `writeRaw` before the first load and
 * Continues it under `?test=1&clock=manual`, so no launch is played and the
 * docking key is drained on the tick the spec steps with `advanceTicks`. The
 * rules themselves are Node tests (`tests/sim/law/dock-check.test.ts`,
 * `tests/sim/dock-computer.test.ts`); this spec proves the key, the event and
 * the text join up. Every wait reads a probe field or the DOM; no pixel is read.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { marketSeedForSystem } from "../../src/sim/economy/market.js";
import {
  dockFineDraw,
  marksForFinesOnDocking,
} from "../../src/sim/law/dock-check.js";
import { add, scale } from "../../src/sim/math.js";
import { worldSeedFor } from "../../src/sim/rng.js";
import { deriveSystemLayout } from "../../src/sim/world/layout.js";
import { stationSpecOf } from "../helpers/stations.js";
import { systemByName } from "./helpers/chart.js";
import { waitForReady } from "./helpers/probe.js";
import { inFlightSaveAt } from "./helpers/save-fixtures.js";
import type { InFlightSaveOptions } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

/** The hook and the manual clock; no traffic, so no ship changes the alert. */
const URL = "/?test=1&clock=manual";

/** A correctness bound for one probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;

/**
 * The non-launch budget of a test: no launch is played (each test starts in
 * flight from a seeded save), so the budget is its waits, each bounded by
 * `SLOW`: the first load, the reload with Continue, and the docking key with
 * its answer. The fined docking waits once more, for the docked Home.
 */
const NON_LAUNCH_BUDGET_MS = 3 * SLOW;
const FINED_DOCKING_BUDGET_MS = NON_LAUNCH_BUDGET_MS + SLOW;
test.setTimeout(NON_LAUNCH_BUDGET_MS);

/** The docking computer, which every seed carries. */
const WITH_COMPUTER = ["EQ_DOCK_COMP"] as const;

/**
 * A pose `distance` metres from the named system's main station, on the
 * station-to-planet line on the side away from the planet, at rest. The layout is the session's own
 * (`deriveSystemLayout` over the system and its station kind).
 */
function poseNearStation(systemName: string, distance: number) {
  const system = systemByName(systemName);
  const layout = deriveSystemLayout(system, stationSpecOf(system.station));
  const at = add(
    layout.station.position,
    scale(layout.stationToPlanet, -distance),
  );
  return {
    position: [at.x, at.y, at.z] as [number, number, number],
    orientation: [1, 0, 0, 0] as [number, number, number, number],
    speed: 0,
  };
}

/** Write the seed before the first load, reload, and Continue into flight. */
async function continueInFlight(
  page: Page,
  systemName: string,
  distance: number,
  options: InFlightSaveOptions,
): Promise<void> {
  await page.goto(URL);
  await waitForReady(page);
  await writeRaw(
    page,
    inFlightSaveAt(
      systemName,
      poseNearStation(systemName, distance),
      undefined,
      options,
    ),
  );
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible({ timeout: SLOW });
  await page.click("#title-continue");
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "inFlight" &&
      window.__wegolite.sim !== undefined,
    undefined,
    { timeout: SLOW },
  );
}

/** Press Shift+C and step one tick, so the session drains the key. */
async function pressDockingComputer(page: Page): Promise<void> {
  await page.keyboard.down("Shift");
  await page.keyboard.press("KeyC");
  await page.keyboard.up("Shift");
  await page.evaluate(() => window.__wegolite?.test?.advanceTicks(1));
}

/** Wait until the HUD shows `text` on one of its message rows. */
async function waitForMessage(page: Page, text: string): Promise<void> {
  await page.waitForFunction(
    (line) => (window.__wegolite?.hud.messageRows ?? []).includes(line),
    text,
    { timeout: SLOW },
  );
}

test("a fugitive's Shift+C 10 km from the station is refused, and the ship stays in flight", async ({
  page,
}) => {
  await continueInFlight(page, "Lave", 10_000, {
    equipment: WITH_COMPUTER,
    legalStatus: 64,
  });

  await pressDockingComputer(page);

  await waitForMessage(page, "Station refuses to issue docking instructions.");
  expect(await page.evaluate(() => window.__wegolite?.mode)).toBe("inFlight");
});

/** The fined docking's offender: still guided in (50 or less). */
const OFFENDER = 50;

/**
 * Oolite's three sentences of a fine of 5000.0 ₢ (`oolite-fine-*` in
 * `comms.json`); the second names a creature from Oolite's description list
 * 6, which differs from system to system.
 */
const FINE_SENTENCE =
  /^You have been fined 5000\.0 ₢, and (made to pick up litter in the main hangar deck|are forced to clean up after the \S+oids|sent for “attitude adjustment”)\.$/u;

test("an offender's Shift+C in a corporate state, on a tick whose roll marks, docks and is fined on Home", async ({
  page,
}) => {
  test.setTimeout(FINED_DOCKING_BUDGET_MS);
  // Leesti is a corporate state (government 7): a status of 50 is marked on
  // a draw below 400 of 1024. The fine is (500 + 500) * 50 = 50,000
  // decicredits, far over the fresh profile's 100.0 ₢.
  const leesti = systemByName("Leesti");
  expect(leesti.government).toBe(7);
  await continueInFlight(page, "Leesti", 10_000, {
    equipment: WITH_COMPUTER,
    legalStatus: OFFENDER,
  });

  // The roll's seed is the one the save fixes: its market seed and epoch 0,
  // as the in-flight Continue resumes the world (`worldSeedFor`).
  const sim = await page.evaluate(() => window.__wegolite?.sim);
  expect(sim?.epoch).toBe(0);
  const seed = worldSeedFor(marketSeedForSystem(leesti.id), 0);
  const start = sim?.tick ?? 0;
  let marking = start;
  while (
    !marksForFinesOnDocking({
      draw: dockFineDraw(seed, marking),
      government: leesti.government,
      legalStatus: OFFENDER,
    })
  ) {
    marking += 1;
  }
  await page.evaluate(
    (ticks) => window.__wegolite?.test?.advanceTicks(ticks),
    marking - start,
  );
  expect(await page.evaluate(() => window.__wegolite?.sim?.tick)).toBe(marking);

  await pressDockingComputer(page);

  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    {
      timeout: SLOW,
    },
  );
  const report = page.locator('[data-field="home-report"]');
  await expect(report).toBeVisible({ timeout: SLOW });
  const lines = await report.locator("p").allTextContents();
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatch(FINE_SENTENCE);
  expect(lines[1]).toBe(
    "You could pay only 100.0 ₢. Your legal status is still Offender.",
  );
  expect(await page.evaluate(() => window.__wegolite?.economy?.credits)).toBe(
    0,
  );
});
