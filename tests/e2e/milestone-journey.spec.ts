// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The milestone's story in the browser (QUAL-13, criterion 2, plan 26-17), in
 * the anarchy Onisqu with traffic, the priority AI and repopulation on, on the
 * manual clock. Two legs, each the Continue of a docked save written by
 * the production save path, started in flight through the `?test=1` flight-start
 * seam (Phase 26.1, D-14):
 *
 * - leg A, near a pirate group far from the station: a pirate attacks the clean
 *   player unprompted, the player destroys a pirate, is paid its bounty and
 *   scoops the pod it left;
 * - leg B, near the main station: the player fires on a clean trader, becomes an
 *   Offender, and a police ship the station launches attacks it.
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
  KILL_REWARD_DC,
  KILL_TICK,
  LEG_A_SEGMENTS,
  LEG_B_SEGMENTS,
  OFFENDER_TICK,
  POLICE_TICK,
  SCOOP_HOLD,
  SCOOP_TICK,
  endTicks,
  legASave,
  legBSave,
  segmentsBetween,
} from "./helpers/milestone-journey.js";
import type { InputSegment } from "./helpers/milestone-journey.js";
import { flightStartUrl } from "./helpers/save-fixtures.js";
import type { FlightStartFixture } from "./helpers/save-fixtures.js";
import type { WegoliteProbe } from "../../src/app/probe.js";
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
/**
 * The flight's bound per segment and per tick: a segment is a few calls into
 * the page, and a tick of the full anarchy steps in about 3.5 ms in Node.
 * Bounds, not measured times. The segment's bound was 250 ms until the first
 * remote runs: there a segment with its ticks took 0.29 s (leg A 289 s, 37 % of
 * its budget), and GitHub's runners are 2 to 4 times slower, so it was 1 s. It is
 * 1.5 s since Phase 33: leg A took 702 s on CI run 50989898808 and could take
 * about 1,290 s on the slowest runner measured, 83 % of its former 1,544 s
 * (todo 2026-11-16-ci-e2e-timeout-margins.md).
 */
const SEGMENT_BUDGET_MS = 1_500;
const TICK_BUDGET_MS = 10;

/** The bound on flying `segments`. */
function flightBudgetMs(segments: readonly InputSegment[]): number {
  const ticks = endTicks(segments).at(-1) ?? 0;
  return segments.length * SEGMENT_BUDGET_MS + ticks * TICK_BUDGET_MS;
}

/**
 * Leg A: the Continue, the flight and its four assertion points (the attack,
 * the credits before the kill, the kill, the scoop). It grew from the attack
 * alone when the kill and the scoop joined it (Task 2).
 */
const LEG_A_BUDGET_MS =
  CONTINUE_BUDGET_MS +
  4 * ASSERTION_BUDGET_MS +
  flightBudgetMs(segmentsBetween(LEG_A_SEGMENTS, 0, SCOOP_TICK));
/** Leg B: the Continue, the flight and its two assertion points. */
const LEG_B_BUDGET_MS =
  CONTINUE_BUDGET_MS +
  2 * ASSERTION_BUDGET_MS +
  flightBudgetMs(segmentsBetween(LEG_B_SEGMENTS, 0, POLICE_TICK));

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

/**
 * Write the docked `save` of a leg, open the flight-start URL of its
 * descriptor and Continue through the title screen into flight.
 */
async function continueInFlight(
  page: Page,
  { save, flight }: FlightStartFixture,
): Promise<void> {
  await page.goto(JOURNEY_URL);
  await waitForReady(page);
  await writeRaw(page, save);
  await page.goto(flightStartUrl(JOURNEY_URL, flight));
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

/** The probe, once a frame has published it after the last ticks. */
async function probeAfterFrames(page: Page): Promise<WegoliteProbe> {
  await waitForFrames(page, 2);
  return getProbe(page);
}

/** The scanner kinds of the contacts. */
async function contactKinds(page: Page): Promise<readonly string[]> {
  return (await probeAfterFrames(page)).hud.contactKinds;
}

/** Wait until a HUD message row starts with `start`. */
async function waitForMessageStarting(
  page: Page,
  start: string,
): Promise<void> {
  await page.waitForFunction(
    (text) =>
      (window.__wegolite?.hud.messageRows ?? []).some((row) =>
        row.startsWith(text),
      ),
    start,
    { timeout: SLOW },
  );
}

/** The autosave writes so far. */
async function saveWrites(page: Page): Promise<number | undefined> {
  return (await getProbe(page)).save?.writes;
}

test("leg A: a pirate attacks the clean player, who destroys it, is paid its bounty and scoops its pod", async ({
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

  // The player destroys the pirate's attacking wingman, then the pirate, and is
  // paid for the pirate in the step that destroys it.
  const fight = segmentsBetween(LEG_A_SEGMENTS, ATTACK_TICK, KILL_TICK);
  const approach = fight.slice(0, -1);
  expect(await pilot.fly(approach)).toBe(
    KILL_TICK - (fight.at(-1)?.ticks ?? 0),
  );
  const before = (await probeAfterFrames(page)).economy?.credits ?? 0;
  expect(await pilot.fly(fight.slice(-1))).toBe(KILL_TICK);
  const killed = await probeAfterFrames(page);
  await waitForMessageStarting(page, "Bounty: ");
  expect(killed.economy?.credits).toBe(before + KILL_REWARD_DC);
  expect(killed.economy?.pods).toEqual([]);

  // The player flies onto the pod the pirate left, and the scoop takes it.
  expect(
    await pilot.fly(segmentsBetween(LEG_A_SEGMENTS, KILL_TICK, SCOOP_TICK)),
  ).toBe(SCOOP_TICK);
  expect((await probeAfterFrames(page)).economy?.pods).toEqual(SCOOP_HOLD);

  expect(await saveWrites(page)).toBe(writes);
  expect(errors).toEqual([]);
});

test("leg B: the player fires on a clean trader near the station, becomes an Offender, and the station's police attack", async ({
  page,
}) => {
  test.setTimeout(LEG_B_BUDGET_MS);
  const errors = collectErrors(page);
  await continueInFlight(page, legBSave());
  const writes = await saveWrites(page);
  const pilot = pilotOf(page);

  // The player fires on the trader and is marked an Offender for it.
  expect(
    await pilot.fly(segmentsBetween(LEG_B_SEGMENTS, 0, OFFENDER_TICK)),
  ).toBe(OFFENDER_TICK);
  await waitForMessageStarting(page, "Legal status: Offender");
  expect(await legalStatus(page, pilot)).toMatch(/^Offender/);

  // The station launches police, and one of them attacks the player.
  expect(
    await pilot.fly(
      segmentsBetween(LEG_B_SEGMENTS, OFFENDER_TICK, POLICE_TICK),
    ),
  ).toBe(POLICE_TICK);
  expect(await contactKinds(page)).toContain("policeHostile");

  expect(await saveWrites(page)).toBe(writes);
  expect(errors).toEqual([]);
});
