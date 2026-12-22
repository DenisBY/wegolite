// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escape capsule's "Collapse" in a real session (plan 32-04, D-06b): a test
 * capsule the player's laser destroys is drawn with the collapse, every
 * sampled frame stays within `DRAW_CALL_BUDGET`, a frame 0.2 s after the kill
 * draws at least one call more than a frame 2 s after it (the collapse's one
 * call, gone after 1.7 s), and the collapse's blur texture is requested only
 * after the kill.
 *
 * The scene is pinned so the kill leaves no debris. A capsule's own death may
 * throw 0 to 2 wrecks, drawn from its combat stream, which is forked from the
 * world seed and the capsule's entity id (`src/sim/world/world.ts`,
 * `src/sim/world/debris.ts`), so neither the distance nor the fire timing
 * chooses them. The pin is:
 * - the world seed, through the new game's market seed and the world epoch
 *   after the launch (`worldSeedFor(marketSeed, epoch)`, `src/sim/rng.ts`);
 * - the capsule's id, through the spec's fixed sequence: the URL leaves `ai`
 *   and `repop` off, so no NPC thinks, launches or is repopulated, and the
 *   spec launches, parks and spawns the capsule on a pinned manual tick with
 *   no other hook call before it (no test pods were needed: the first scene's
 *   kill throws no debris).
 *
 * The probe's live-entity count, read after every single tick once a rendered
 * frame has published that tick, is a consistency check of the pinned scene:
 * it equals a pinned count at the spawn, stays constant up to the kill, drops
 * by exactly one on the kill (a pod, plate or wreck of the kill would add to
 * it) and stays constant for the 2 s after. It is a net count, so it cannot by
 * itself prove that nothing spawned; the no-debris claim rests on it together
 * with the pinned sequence and the check that no debris model is requested
 * after the kill. A failed pin names the pin and asks for a re-pin.
 *
 * Every assertion is a count or a request read from the page; none measures
 * time, and no image is captured or compared. The wait timeouts are
 * correctness bounds.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { DRAW_CALL_BUDGET, withinBudget } from "./helpers/budgets.js";
import { waitForReady } from "./helpers/probe.js";
import { startNewGame } from "./helpers/title.js";

/** A correctness bound, not a performance claim (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** Traffic on (the collapse and the capsule model load with it), manual clock. */
const CAPSULE_URL = "/?test=1&traffic=1&clock=manual";
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;
/** Ticks per second of the fixed simulation step. */
const TICKS_PER_SECOND = 120;
/** A bound on the ticks from the spawn to the kill, never an assertion of time. */
const KILL_BOUND_TICKS = 600;
/** The early sample: 0.2 s after the kill, inside the collapse's 1.7 s. */
const EARLY_SAMPLE_TICKS = 24;
/** The late sample: 2 s after the kill, when the collapse is over. */
const LATE_SAMPLE_TICKS = 2 * TICKS_PER_SECOND;

/**
 * The scene's pins, measured on the remote test machine (plan 32-04, first
 * run at 2950b18f): the new game's market seed, the epoch after the first
 * launch, the tick of the spawn and the live entities with the capsule (the
 * 28 ships of the populated Lave and the capsule). Never
 * edit one to make the spec pass without re-checking that the kill still
 * leaves no debris: a changed pin is a changed scene.
 */
const PIN_MARKET_SEED = 3545325333;
const PIN_EPOCH = 1;
const PIN_SPAWN_TICK = 301;
const PIN_ENTITIES_WITH_CAPSULE = 29;

const REPIN = "the capsule scene must be re-pinned (see the spec header)";

/** One committed debris record (src/content/generated/ships-debris.json). */
interface DebrisRecord {
  readonly glb: string;
}

/** The URL path the browser requests for a public asset path. */
function urlPath(asset: string): string {
  return new URL(`/${asset}`, "http://localhost").pathname;
}

/** Every debris model path (pods, plates and wrecks). */
const DEBRIS_GLBS = new Set(
  (
    JSON.parse(
      readFileSync(
        join(process.cwd(), "src", "content", "generated", "ships-debris.json"),
        "utf8",
      ),
    ) as readonly DebrisRecord[]
  ).map((record) => urlPath(record.glb)),
);
/** The collapse's own texture, loaded on the first collapse. */
const BLUR_TEXTURE = urlPath("textures/oolite-particle-blur.png");

// About 300 single-tick advances, each waiting for a rendered frame, while
// playwright.config.ts sets no timeout, so Playwright's 30 s default would
// apply (R6-6). The spec took 3.3 min on the remote beside one other spec, and
// it ran past 240 s inside verify-full's parallel suite (snapshot 663077b8),
// so its bound was 10 min. It now takes 258 s on the remote, which is about
// 650 s at CI's median ratio to the remote (2.5 times). CI run 50980185513 took
// 1,146 s on a runner 4.4 times slower, 64 % of the former 30 min, so the bound
// is 40 min, a correctness bound and not a time assertion.
test.setTimeout(2_400_000);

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

/**
 * Step one manual tick and wait until a rendered frame has published it: the
 * probe's `sim` and the draw counters are written by a frame, never by the
 * step itself (R5-2). Returns the tick.
 */
async function advanceOneTick(page: Page): Promise<number> {
  const tick = await page.evaluate(
    () => window.__wegolite?.test?.advanceTicks(1) ?? -1,
  );
  await page.waitForFunction(
    (target) => window.__wegolite?.sim?.tick === target,
    tick,
    { timeout: SLOW },
  );
  return tick;
}

/**
 * The scanner's visible cargo blips in the published probe: pods, plates and,
 * from plan 32-10, every `CLASS_CARGO` ship, the escape capsule among them.
 */
async function cargoBlips(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window.__wegolite?.hud.contacts ?? []).filter((id) => id === "cargo")
        .length,
  );
}

/** The published live-entity count and the last frame's draw calls. */
async function readFrame(
  page: Page,
): Promise<{ readonly entities: number; readonly calls: number }> {
  return page.evaluate(() => ({
    entities: window.__wegolite?.sim?.entities ?? -1,
    calls: window.__wegolite?.calls ?? -1,
  }));
}

test("a destroyed test capsule draws the collapse within the draw-call budget, in a pinned scene without debris", async ({
  page,
  baseURL,
}) => {
  const errors = collectErrors(page);
  const origin = new URL(baseURL ?? "http://127.0.0.1:4173").origin;
  const requested: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === origin) requested.push(url.pathname);
  });
  expect(DEBRIS_GLBS.size, "debris model paths (vacuity guard)").toBe(7);

  await page.goto(CAPSULE_URL);
  await waitForReady(page);
  await startNewGame(page);
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "docked" &&
      window.__wegolite.sim !== undefined,
    undefined,
    { timeout: SLOW },
  );
  expect(
    await page.evaluate(() => window.__wegolite?.economy?.marketSeed),
    `pin: market seed; ${REPIN}`,
  ).toBe(PIN_MARKET_SEED);

  // The fixed sequence: launch, fly the scripted exit out, park.
  await page.click('button[data-action="launch"]');
  await waitForFrames(page, 1);
  await advanceOneTick(page);
  await advance(page, LAUNCH_TICKS);
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: SLOW },
  );
  await page.evaluate(() => window.__wegolite?.test?.setSpeed(0));
  expect(
    await page.evaluate(() => window.__wegolite?.sim?.epoch),
    `pin: world epoch; ${REPIN}`,
  ).toBe(PIN_EPOCH);

  // The cargo blips before the spawn: the scene spawns no test pods, so this
  // is 0 unless something else drops cargo; the capsule adds one (R3-10).
  const podBlips = await cargoBlips(page);

  // One capsule at rest on the nose line, 200 m ahead, in the laser's line.
  expect(
    await page.evaluate(() =>
      window.__wegolite?.test?.spawnTestCapsules(1, "nose"),
    ),
    "the hook spawned the capsule",
  ).toBe(true);
  // The hook redraws without stepping, so the published tick is already the
  // current one: wait for two frames so one rendered after the spawn has
  // published the probe (R6-5).
  await waitForFrames(page, 2);
  const spawnTick = await page.evaluate(
    () => window.__wegolite?.sim?.tick ?? -1,
  );
  expect(spawnTick, `pin: spawn tick; ${REPIN}`).toBe(PIN_SPAWN_TICK);
  const baseline = (await readFrame(page)).entities;
  expect(baseline, `pin: entity count at the spawn; ${REPIN}`).toBe(
    PIN_ENTITIES_WITH_CAPSULE,
  );
  expect(
    requested.includes(BLUR_TEXTURE),
    "the blur texture is not requested before the kill",
  ).toBe(false);
  expect(
    await cargoBlips(page),
    "the capsule is a cargo blip on the scanner (plan 32-10)",
  ).toBe(podBlips + 1);

  // Hold the fire key one tick at a time until the capsule is gone.
  await page.keyboard.down("KeyA");
  let killTick = -1;
  let requestsBeforeKill = -1;
  for (let i = 0; i < KILL_BOUND_TICKS && killTick < 0; i += 1) {
    const requestsBefore = requested.length;
    const tick = await advanceOneTick(page);
    const frame = await readFrame(page);
    expect(
      withinBudget(frame.calls, DRAW_CALL_BUDGET),
      `calls ${String(frame.calls)} on tick ${String(tick)} before the kill`,
    ).toBe(true);
    if (frame.entities !== baseline) {
      expect(
        frame.entities,
        `the kill tick ${String(tick)} removes exactly the capsule; ${REPIN}`,
      ).toBe(baseline - 1);
      killTick = tick;
      requestsBeforeKill = requestsBefore;
    }
  }
  await page.keyboard.up("KeyA");
  expect(killTick, "the laser destroyed the capsule").toBeGreaterThan(0);
  expect(
    requested.slice(0, requestsBeforeKill).includes(BLUR_TEXTURE),
    "the blur texture was not requested before the kill tick",
  ).toBe(false);

  // The 2 s after the kill, one tick at a time.
  let early = -1;
  let late = -1;
  for (let after = 1; after <= LATE_SAMPLE_TICKS; after += 1) {
    const tick = await advanceOneTick(page);
    if (after === EARLY_SAMPLE_TICKS || after === LATE_SAMPLE_TICKS) {
      await waitForFrames(page, 2);
    }
    const frame = await readFrame(page);
    expect(
      frame.entities,
      `a count change on tick ${String(tick)} after the kill; ${REPIN}`,
    ).toBe(baseline - 1);
    expect(
      withinBudget(frame.calls, DRAW_CALL_BUDGET),
      `calls ${String(frame.calls)} on tick ${String(tick)} after the kill`,
    ).toBe(true);
    if (after === EARLY_SAMPLE_TICKS) {
      early = frame.calls;
      expect(
        await cargoBlips(page),
        "the destroyed capsule's cargo blip is gone",
      ).toBe(podBlips);
    }
    if (after === LATE_SAMPLE_TICKS) late = frame.calls;
  }
  expect(
    early,
    "0.2 s after the kill draws the collapse's call over 2 s after it",
  ).toBeGreaterThanOrEqual(late + 1);

  const afterKill = requested.slice(requestsBeforeKill);
  expect(
    afterKill.filter((path) => DEBRIS_GLBS.has(path)),
    `no debris model is requested after the kill; ${REPIN}`,
  ).toEqual([]);
  expect(
    afterKill.includes(BLUR_TEXTURE),
    "the blur texture is requested after the kill",
  ).toBe(true);
  expect(errors, "console errors").toEqual([]);
});
