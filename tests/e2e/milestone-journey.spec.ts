// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The milestone's story in the browser (QUAL-13, criterion 2, plan 26-17), in
 * the anarchy Onisqu with traffic, the priority AI and repopulation on, on the
 * manual clock. Two legs, each the Continue of an in-flight save written by
 * the production save path:
 *
 * - leg A, near a pirate group far from the station: a pirate attacks the clean
 *   player unprompted;
 * - leg B, near the main station: (Task 2).
 *
 * The player flies through the keyboard, with the frozen input segments of the
 * shared helper (`tests/e2e/helpers/milestone-journey.ts`), whose Node twin
 * (`tests/app/session/milestone-journey.twin.test.ts`) pins every tick asserted
 * here. Each segment's keys go down and up through the browser's keyboard and
 * its ticks through the hook's `advanceTicks`; frames are awaited only where
 * something is asserted, because on the manual clock a frame steps nothing.
 * The F5 status overlay steps the zero frame and lets go of the keys, so it is
 * opened only at an assertion point with no key held, and its closing is
 * asserted before the flight goes on.
 *
 * The evidence is the DOM text and the probe, never a pixel (D-08). The probe
 * carries no entity id, so the ships are the twin's to pin.
 */

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import {
  ATTACK_TICK,
  legASave,
  LEG_A_SEGMENTS,
  segmentsBetween,
} from "./helpers/milestone-journey.js";
import type { InputSegment } from "./helpers/milestone-journey.js";
import { getProbe, press, waitForReady } from "./helpers/probe.js";
import { writeRaw } from "./helpers/save-store.js";

/** The hook, traffic, the priority AI and repopulation, on the manual clock. */
const JOURNEY_URL = "/?test=1&traffic=1&ai=1&repop=1&clock=manual";

/** A correctness bound for one probe or DOM wait (the SwiftShader loop is slow). */
const SLOW = 30_000;

/**
 * The first load, the reload and the Continue into flight, each wait bounded
 * by `SLOW`.
 */
const CONTINUE_BUDGET_MS = 4 * SLOW;
/**
 * One assertion point: the frames that publish the probe, F5 open and F5
 * closed, each bounded by `SLOW`.
 */
const ASSERTION_BUDGET_MS = 3 * SLOW;
/** Leg A: the Continue and one assertion point. */
const LEG_A_BUDGET_MS = CONTINUE_BUDGET_MS + ASSERTION_BUDGET_MS;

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

/** Continue `save` through the title screen into flight. */
async function continueInFlight(page: Page, save: string): Promise<void> {
  await page.goto(JOURNEY_URL);
  await waitForReady(page);
  await writeRaw(page, save);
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

/** The player at the keyboard, and the keys it holds. */
interface Pilot {
  /** Fly `segments`; the tick after the last. */
  fly(segments: readonly InputSegment[]): Promise<number>;
  /** Let go of every key. */
  letGo(): Promise<void>;
}

function pilotOf(page: Page): Pilot {
  let held: readonly string[] = [];
  const hold = async (keys: readonly string[]): Promise<void> => {
    for (const code of held) {
      if (!keys.includes(code)) await page.keyboard.up(code);
    }
    for (const code of keys) {
      if (!held.includes(code)) await page.keyboard.down(code);
    }
    held = keys;
  };
  return {
    async fly(segments) {
      let tick = -1;
      for (const { keys, ticks } of segments) {
        await hold(keys);
        tick = await page.evaluate(
          (count) => window.__wegolite?.test?.advanceTicks(count) ?? -1,
          ticks,
        );
      }
      return tick;
    },
    letGo: () => hold([]),
  };
}

/** The rows of the F5 page 1 in `mount`, as label and value pairs. */
async function statusRows(
  mount: Locator,
): Promise<ReadonlyMap<string, string>> {
  await expect(mount.locator('[data-status-page="1"]')).toBeVisible({
    timeout: SLOW,
  });
  const cells = await mount
    .locator("[data-status-fields] dt, [data-status-fields] dd")
    .allTextContents();
  const rows = new Map<string, string>();
  for (let index = 0; index + 1 < cells.length; index += 2) {
    rows.set(cells[index] ?? "", cells[index + 1] ?? "");
  }
  return rows;
}

/**
 * The F5 Legal Status row in flight. The keys are let go first: the overlay
 * would let go of them itself, and the next segment holds its own again.
 */
async function legalStatus(page: Page, pilot: Pilot): Promise<string> {
  await pilot.letGo();
  await press(page, "F5");
  const flight = page.locator("#flight-status");
  const status = (await statusRows(flight)).get("Legal Status") ?? "";
  await press(page, "Escape");
  await expect(flight).toBeHidden({ timeout: SLOW });
  return status;
}

/** The scanner kinds of the contacts, once a frame has published them. */
async function contactKinds(page: Page): Promise<readonly string[]> {
  await waitForFrames(page, 2);
  return (await getProbe(page)).hud.contactKinds;
}

/** The autosave writes so far. */
async function saveWrites(page: Page): Promise<number | undefined> {
  return (await getProbe(page)).save?.writes;
}

test("leg A: near a pirate group, a pirate attacks the clean player unprompted", async ({
  page,
}) => {
  test.setTimeout(LEG_A_BUDGET_MS);
  const errors = collectErrors(page);
  await continueInFlight(page, legASave());
  const writes = await saveWrites(page);
  const pilot = pilotOf(page);

  // The player drifts at rest, holding no key, until a pirate attacks.
  expect(await pilot.fly(segmentsBetween(LEG_A_SEGMENTS, 0, ATTACK_TICK))).toBe(
    ATTACK_TICK,
  );
  expect(await contactKinds(page)).toContain("hostile");
  expect(await legalStatus(page, pilot)).toBe("Clean");

  expect(await saveWrites(page)).toBe(writes);
  expect(errors).toEqual([]);
});
