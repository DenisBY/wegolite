// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Repopulation in the browser (Phase 26, WORLD-19, plan 26-12): a docked
 * save at Onisqu, an anarchy, continued in flight through the flight-start seam
 * (Phase 26.1, D-14) with `repop=1` on the manual clock, is stepped to the
 * first fire of the repopulator that creates a group. Its ships are in the
 * world, and the world hash is the one the Node twin
 * (`tests/app/session/repop-session.test.ts`) pins under the same names.
 *
 * The evidence is the probe and the test hook, never a pixel (D-08).
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { waitForReady } from "./helpers/probe.js";
import { flightStartAt, flightStartUrl } from "./helpers/save-fixtures.js";
import type {
  FixturePose,
  FlightStartFixture,
} from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

/** The hook, traffic, the priority AI and repopulation, on the manual clock. */
const REPOP_URL = "/?test=1&traffic=1&ai=1&repop=1&clock=manual";

/** The Node twin's save: at rest 2,000 km off the lanes of Onisqu. */
const SYSTEM_NAME = "Onisqu";
const SYSTEM_ID = "g0-s219";
const POSE: FixturePose = {
  position: [2_000_000, 0, 0],
  orientation: [1, 0, 0, 0],
  speed: 0,
};

/**
 * The Node twin's pins: the tick of the first fire that creates a group, the
 * live entities on the tick before it and on it, and the world hash there.
 */
const FIRST_CREATED_FIRE_TICK = 8565;
// Follows the Node twin's re-pin in plan 30-08, from "647b38b4": the courier
// mother ship `e112` carries Oolite's insulation 6 (D-05), so its
// `;ins:6.000000` is the only difference.
// Follows the Node twin's re-pin in plan 30-09, from "0ec035a1": the courier
// mother ship `e112` flies to the sun for fuel (D-05), so its course, pose,
// steering and cache are the only difference.
// Follows the Node twin's re-pin in plan 32-10, from "f4955389": the station
// patrol `e189` caches the police capsule scan's false scoop check (E-368),
// so one cache slot is the only difference.
const REPOP_HASH = "109b5495";
const LIVE_BEFORE_FIRE = 101;
const LIVE_AFTER_FIRE = 104;

/** The ticks of one call into the page, so no call runs for minutes. */
const CHUNK_TICKS = 600;

/** A correctness bound for one probe or DOM wait (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** The load, the reload with Continue and the waits on the DOM and the probe. */
const NON_STEPPING_BUDGET_MS = 4 * SLOW;
/** The 8,565 ticks, which Node steps in 27 s; a correctness bound, not a claim. */
const STEPPING_BUDGET_MS = 180_000;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

/**
 * Write the docked `save`, open the flight-start URL of its descriptor and
 * Continue through the title screen into flight.
 */
async function continueInFlight(
  page: Page,
  { save, flight }: FlightStartFixture,
): Promise<void> {
  await page.goto(REPOP_URL);
  await waitForReady(page);
  await writeRaw(page, save);
  await page.goto(flightStartUrl(REPOP_URL, flight));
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
  expect(await page.evaluate(() => window.__wegolite?.systemId)).toBe(
    SYSTEM_ID,
  );
}

/** Step `count` manual ticks, in chunks. */
async function step(page: Page, count: number): Promise<void> {
  for (let left = count; left > 0; left -= CHUNK_TICKS) {
    await page.evaluate(
      (ticks) => window.__wegolite?.test?.advanceTicks(ticks),
      Math.min(left, CHUNK_TICKS),
    );
  }
}

/** The live entities, once the probe has published a frame after the steps. */
async function liveEntities(page: Page): Promise<number | undefined> {
  const start = await page.evaluate(() => window.__wegolite?.frames ?? 0);
  await page.waitForFunction(
    (target) => (window.__wegolite?.frames ?? 0) >= target,
    start + 2,
    { timeout: SLOW },
  );
  return page.evaluate(() => window.__wegolite?.sim?.entities);
}

test("a continued flight with repop=1 gains the repopulator's ships, as its Node twin does", async ({
  page,
}) => {
  test.setTimeout(NON_STEPPING_BUDGET_MS + STEPPING_BUDGET_MS);
  const errors = collectErrors(page);
  await continueInFlight(page, flightStartAt(SYSTEM_NAME, POSE));

  await step(page, FIRST_CREATED_FIRE_TICK - 1);
  expect(await liveEntities(page)).toBe(LIVE_BEFORE_FIRE);

  await step(page, 1);
  expect(
    await page.evaluate(() => window.__wegolite?.test?.worldHash()),
    "the world hash is the Node twin's",
  ).toBe(REPOP_HASH);
  expect(await liveEntities(page)).toBe(LIVE_AFTER_FIRE);
  expect(await page.evaluate(() => window.__wegolite?.mode)).toBe("inFlight");
  expect(errors).toEqual([]);
});
