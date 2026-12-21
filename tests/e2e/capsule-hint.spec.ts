// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape capsule's first-use hint in a real session (plan 32-13, D-13): a
 * test capsule 200 m ahead makes the message line say what a capsule is for,
 * once, and the hint stays seen across a reload.
 *
 * The spec reads the probe (`hint`, the controller's last decision, and
 * `hints`, the seen list that is persisted in `wegolite.settings`), never
 * pixels. The clock is manual and every wait is a count of rendered frames or
 * a probe field, bounded by a correctness timeout.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { waitForReady } from "./helpers/probe.js";
import { startNewGame } from "./helpers/title.js";

/** A correctness bound, not a performance claim (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** Traffic on (the capsule model loads with it), manual clock. */
const CAPSULE_URL = "/?test=1&traffic=1&clock=manual";
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;
/** Frames to let pass before reading that a hint did not come. */
const QUIET_FRAMES = 12;
/** The words of the hint (D-13). */
const CAPSULE_HINT = "Escape capsule nearby";

test.setTimeout(300_000);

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

/** New game, launch, fly the scripted exit out and park, in flight. */
async function launchAndPark(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "docked" &&
      window.__wegolite.sim !== undefined,
    undefined,
    { timeout: SLOW },
  );
  await page.click('button[data-action="launch"]');
  await waitForFrames(page, 1);
  await advance(page, LAUNCH_TICKS);
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: SLOW },
  );
  await page.evaluate(() => window.__wegolite?.test?.setSpeed(0));
}

/** One capsule at rest on the nose line, 200 m ahead. */
async function spawnCapsule(page: Page): Promise<void> {
  expect(
    await page.evaluate(() =>
      window.__wegolite?.test?.spawnTestCapsules(1, "nose"),
    ),
    "the hook spawned the capsule",
  ).toBe(true);
  await waitForFrames(page, 2);
}

test("a capsule in scanner range shows its hint once, and a reload keeps it seen", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto(CAPSULE_URL);
  await waitForReady(page);
  await startNewGame(page);
  await launchAndPark(page);

  // Nothing is near yet: the hint has not been seen.
  expect(
    await page.evaluate(() => window.__wegolite?.hints ?? []),
    "no capsule is near before the spawn",
  ).not.toContain("escapeCapsule");

  await spawnCapsule(page);
  await page.waitForFunction(
    (words) => (window.__wegolite?.hint ?? "").includes(words),
    CAPSULE_HINT,
    { timeout: SLOW },
  );
  expect(
    await page.evaluate(() => window.__wegolite?.hint),
    "the hint's whole text",
  ).toBe(
    "Escape capsule nearby: scoop it with Fuel Scoops for a reward at the station.",
  );
  expect(
    await page.evaluate(() => window.__wegolite?.hints ?? []),
    "the hint is marked seen when shown",
  ).toContain("escapeCapsule");
  expect(
    await page.evaluate(() => localStorage.getItem("wegolite.settings")),
    "the seen mark is persisted with the other hints",
  ).toContain('"escapeCapsule"');

  // Reload into a second flight with another capsule: the hint stays quiet.
  await page.reload();
  await waitForReady(page);
  await startNewGame(page);
  await launchAndPark(page);
  expect(
    await page.evaluate(() => window.__wegolite?.hints ?? []),
    "the seen mark survived the reload",
  ).toContain("escapeCapsule");
  await spawnCapsule(page);
  // The hints that come before the capsule's are announced one per frame; once
  // the pitch and roll one has come, the capsule's would be the next.
  await page.waitForFunction(
    () => (window.__wegolite?.hint ?? "").includes("roll"),
    undefined,
    { timeout: SLOW },
  );
  await waitForFrames(page, QUIET_FRAMES);
  expect(
    await page.evaluate(() => window.__wegolite?.hint ?? ""),
    "the capsule hint does not come again",
  ).not.toContain(CAPSULE_HINT);

  expect(errors, "console errors").toEqual([]);
});
