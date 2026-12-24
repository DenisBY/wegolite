// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Both looks of the missile's explosion in a real browser (plan 35-22, D-07,
 * D-08): four detonations and one break-up, staged before the parked player
 * through the test hook, are drawn, are counted by look and end when their look
 * ends; their three textures are requested only when somebody asks for them;
 * and the burst's shader compiles, because Three writes a failed compile and
 * its log to the console as an error.
 *
 * The counts say which effect is live, the draw calls that the mesh really was
 * drawn (a mesh that nobody renders compiles nothing). Every assertion is a
 * count or a request read from the page; none measures time, and no image is
 * captured or compared. The wait timeouts are correctness bounds.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { WegoliteMissileCounts } from "../../src/app/probe.js";
import { watchConsole } from "./helpers/guards.js";
import { waitForReady } from "./helpers/probe.js";
import { startNewGame } from "./helpers/title.js";

/** A correctness bound, not a performance claim (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** Traffic on, so that the scene is the one a missile flies in; manual clock. */
const STAGE_URL = "/?test=1&traffic=1&clock=manual";
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;
/** Ticks per second of the fixed simulation step. */
const TICKS_PER_SECOND = 120;
/** Ticks between two rendered frames while the bursts burn. */
const LOT_TICKS = 10;

/** The three textures of the burst (`src/render/bodies/missile-burst.ts`). */
const BURST_TEXTURES: readonly string[] = [
  "/textures/oolite-particle-blur.png",
  "/textures/oolite-particle-cloud2.png",
  "/textures/oolite-particle-flash.png",
];

const NOTHING: WegoliteMissileCounts = {
  live: 0,
  standardHulls: 0,
  hardenedHulls: 0,
  detonations: 0,
  breakups: 0,
};

// The test takes 1.4 min alone on the remote test machine and 2.1 min beside a
// second worker, most of it 30 lots of ticks with their frames. CI's median
// ratio to that machine is 2.5, about 315 s or 33 % of this bound; its slowest
// runner so far was 4.4 times slower, about 555 s or 58 %. A correctness bound
// under the owner's 60 % rule, not a time assertion.
test.setTimeout(960_000);

/** Wait until the session loop has run at least `count` more frames. */
async function waitForFrames(page: Page, count: number): Promise<void> {
  const start = await page.evaluate(() => window.__wegolite?.frames ?? 0);
  await page.waitForFunction(
    (target) => (window.__wegolite?.frames ?? 0) >= target,
    start + count,
    { timeout: SLOW },
  );
}

/** Step `ticks` manual ticks in lots, a rendered frame after each lot. */
async function advance(page: Page, ticks: number): Promise<void> {
  for (let done = 0; done < ticks; done += LOT_TICKS) {
    await page.evaluate(
      (count) => window.__wegolite?.test?.advanceTicks(count),
      Math.min(LOT_TICKS, ticks - done),
    );
    await waitForFrames(page, 2);
  }
}

/** The missiles and bursts of the last frame, and its draw calls. */
async function readFrame(page: Page): Promise<{
  readonly counts: WegoliteMissileCounts | null | undefined;
  readonly calls: number;
}> {
  return page.evaluate(() => ({
    counts: window.__wegolite?.test?.missileCounts?.(),
    calls: window.__wegolite?.calls ?? -1,
  }));
}

test("staged missile bursts of both looks are drawn, counted and over in time, without a shader error", async ({
  page,
}) => {
  const consoleWatch = watchConsole(page);
  const finished: string[] = [];
  const requested: string[] = [];
  page.on("request", (request) => {
    requested.push(new URL(request.url()).pathname);
  });
  page.on("requestfinished", (request) => {
    finished.push(new URL(request.url()).pathname);
  });
  const burstTextures = (paths: readonly string[]) =>
    BURST_TEXTURES.filter((path) => paths.includes(path));

  await page.goto(STAGE_URL);
  await waitForReady(page);
  await startNewGame(page);
  await page.click('button[data-action="launch"]');
  await waitForFrames(page, 1);
  await page.evaluate(
    (ticks) => window.__wegolite?.test?.advanceTicks(ticks),
    LAUNCH_TICKS,
  );
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: SLOW },
  );
  await page.evaluate(() => window.__wegolite?.test?.setSpeed(0));
  await waitForFrames(page, 2);

  const before = await readFrame(page);
  expect(before.counts, "before the first burst").toEqual(NOTHING);
  expect(
    burstTextures(requested),
    "textures requested before anybody asks for them",
  ).toEqual([]);

  // An empty list asks for the textures only, as a launch does.
  expect(
    await page.evaluate(() =>
      window.__wegolite?.test?.stageTestBursts?.("detonation", []),
    ),
  ).toBe(true);
  await expect
    .poll(() => burstTextures(finished), { timeout: SLOW })
    .toEqual(BURST_TEXTURES);
  await waitForFrames(page, 2);
  expect((await readFrame(page)).counts, "after the empty list").toEqual(
    NOTHING,
  );

  // Four detonations side by side and one break-up above them, 600 m ahead.
  expect(
    await page.evaluate(() => {
      const hook = window.__wegolite?.test;
      return [
        hook?.stageTestBursts?.("detonation", [
          [-150, 0, 600],
          [-50, 0, 600],
          [50, 0, 600],
          [150, 0, 600],
        ]),
        hook?.stageTestBursts?.("breakup", [[0, 120, 600]]),
      ];
    }),
  ).toEqual([true, true]);
  await waitForFrames(page, 2);
  const staged = await readFrame(page);
  expect(staged.counts, "the frame after the staging").toEqual({
    ...NOTHING,
    detonations: 4,
    breakups: 1,
  });

  // A break-up lasts 1.8 s, a detonation 2.3 s.
  await advance(page, 2 * TICKS_PER_SECOND);
  expect((await readFrame(page)).counts, "2.0 s after the start").toEqual({
    ...NOTHING,
    detonations: 4,
  });
  await advance(page, 0.5 * TICKS_PER_SECOND);
  const after = await readFrame(page);
  expect(after.counts, "2.5 s after the start").toEqual(NOTHING);
  expect(
    staged.calls,
    "the bursts cost a draw call that the empty scene does not",
  ).toBeGreaterThan(after.calls);

  expect(
    [...consoleWatch.errors, ...consoleWatch.pageErrors],
    "console and page errors",
  ).toEqual([]);
});
