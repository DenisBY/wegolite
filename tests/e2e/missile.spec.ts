// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A launched missile in a real browser (plan 35-15; AI-06, CBT-22, D-02, D-07,
 * D-08): its hull, its own kind of blip on the scanner, and the explosion where
 * it ends, in both looks. The missiles are real ones, launched through the test
 * hook (`launchTestMissile`) and flown by the simulation; only the pictures for
 * the owner use staged bursts, because they need exact distances and times.
 *
 * **The scene.** `spawnTestAnarchy()` puts 31 inert ships on a ring 2,500 m
 * ahead of the player, all heading where the player's nose points. The URL
 * leaves `ai` off, so no other ship thinks, flies or fires. Ring ship k is live
 * ship number (ships before the ring) + k for the launch, because ids ascend. A
 * missile whose target lies astern flies an evasion first, so the player is put
 * 2,500 m beyond the ring and looks back: every ring ship then has it ahead.
 *
 * **What is asserted.** Which effect is on the screen is read from
 * `missileCounts()` alone, never from a change of the draw calls: debris, other
 * hulls and their arriving models move that number too. A burst lives 1.8 or
 * 2.3 s (216 or 276 ticks), so a lot of 10 ticks cannot jump over one. No image
 * is read or compared here (PROJECT.md: no evidence from screenshots); the last
 * test attaches pictures for the owner's eye and asserts only that the bursts
 * in them are live. Waits are bounded by ticks or frames, and the timeouts are
 * correctness bounds.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page, TestInfo } from "@playwright/test";

import type {
  WegoliteMissileCounts,
  WegoliteMissileLaunch,
} from "../../src/app/probe.js";
import { MISSILE_LAUNCH_SEAM_INVALID } from "../../src/app/session/missile-launch-seam.js";
import type { MissileBurstLook } from "../../src/render/bodies/missile-burst.js";
import {
  ANARCHY_RING_AHEAD_M,
  ANARCHY_RING_RADIUS_M,
} from "../../src/sim/ai/test-spawn.js";
import { add, mul, quat, rotate, scale, sub, vec } from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import { watchConsole } from "./helpers/guards.js";
import type { ConsoleProblems } from "./helpers/guards.js";
import { waitForReady } from "./helpers/probe.js";
import { ringOrdinals } from "./helpers/ring.js";
import { startNewGame } from "./helpers/title.js";

/** A correctness bound, not a performance claim (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** Traffic on (missiles need its content), manual clock. */
const MISSILE_URL = "/?test=1&traffic=1&clock=manual";
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;
/** Ticks per second of the fixed simulation step. */
const TICKS_PER_SECOND = 120;
/** Ticks between two rendered frames while a missile flies. */
const LOT_TICKS = 10;
/** A bound on the flight over about 2,800 m at 750 m/s, never an assertion. */
const FLIGHT_BOUND_TICKS = 900;
/** Frames a wait for an arriving model may take. */
const MODEL_BOUND_FRAMES = 3_000;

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

/** The catalogue, one ship of each record on the ring, in this order. */
const RING_KEYS: readonly string[] = (
  JSON.parse(
    readFileSync(
      join(process.cwd(), "src", "content", "generated", "ships-npc.json"),
      "utf8",
    ),
  ) as readonly { readonly key: string }[]
).map(({ key }) => key);
const RING_ORDINALS = ringOrdinals(RING_KEYS);

// The longest test, the pictures, takes about 70 s on the test machine and
// 102 s with another browser beside it: about 255 s on a CI runner (2.5 times
// slower) and 450 s on the slowest one seen (4.4 times), 50 % of this bound.
test.setTimeout(900_000);

interface Pose {
  readonly position: Vec3;
  readonly orientation: Quat;
}

/** What one rendered frame published. */
interface Frame {
  readonly tick: number;
  readonly entities: number;
  readonly missileBlips: number;
  readonly fwdShield: number;
  readonly aftShield: number;
  readonly counts: WegoliteMissileCounts;
}

/** The paths the page asked for, and those of them that arrived. */
interface Requests {
  readonly started: string[];
  readonly finished: string[];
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

/** Step `ticks` manual ticks at once, then let a frame publish the probe. */
async function step(page: Page, ticks: number): Promise<void> {
  await page.evaluate(
    (count) => window.__wegolite?.test?.advanceTicks(count),
    ticks,
  );
  await waitForFrames(page, 2);
}

async function readFrame(page: Page): Promise<Frame> {
  const frame = await page.evaluate(() => {
    const probe = window.__wegolite;
    const counts = probe?.test?.missileCounts?.();
    if (
      probe?.sim === undefined ||
      probe.combat === undefined ||
      counts === undefined ||
      counts === null
    ) {
      return undefined;
    }
    return {
      tick: probe.sim.tick,
      entities: probe.sim.entities,
      missileBlips: probe.hud.contactKinds.filter((kind) => kind === "missile")
        .length,
      fwdShield: probe.combat.fwdShield,
      aftShield: probe.combat.aftShield,
      counts,
    };
  });
  if (frame === undefined) throw new Error("the page is not in flight");
  return frame;
}

function watchRequests(page: Page): Requests {
  const requests: Requests = { started: [], finished: [] };
  page.on("request", (request) => {
    requests.started.push(new URL(request.url()).pathname);
  });
  page.on("requestfinished", (request) => {
    requests.finished.push(new URL(request.url()).pathname);
  });
  return requests;
}

const burstTextures = (paths: readonly string[]): readonly string[] =>
  BURST_TEXTURES.filter((path) => paths.includes(path));

/** Boot, launch and park in open space with the scripted exit flown. */
async function openFlight(page: Page): Promise<void> {
  await page.goto(MISSILE_URL);
  await waitForReady(page);
  await startNewGame(page);
  await page.click('button[data-action="launch"]');
  await waitForFrames(page, 1);
  await step(page, LAUNCH_TICKS);
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: SLOW },
  );
  await page.evaluate(() => window.__wegolite?.test?.setSpeed(0));
  await waitForFrames(page, 2);
}

async function playerPose(page: Page): Promise<Pose> {
  const pose = await page.evaluate(() => ({
    position: window.__wegolite?.position,
    orientation: window.__wegolite?.orientation,
  }));
  if (pose.position === undefined || pose.orientation === undefined) {
    throw new Error("the probe has no pose of the player");
  }
  return {
    position: vec(...pose.position),
    orientation: quat(...pose.orientation),
  };
}

async function placePlayer(page: Page, pose: Pose): Promise<void> {
  await page.evaluate(({ position: p, orientation: q }) => {
    const hook = window.__wegolite?.test;
    hook?.setPosition(p.x, p.y, p.z);
    hook?.setOrientation(q.w, q.x, q.y, q.z);
  }, pose);
  await waitForFrames(page, 2);
}

/** The point `ahead` metres along the pose's nose (local -Z). */
const aheadOf = (pose: Pose, ahead: number): Vec3 =>
  add(pose.position, rotate(pose.orientation, vec(0, 0, -ahead)));

/**
 * Put one ring of inert ships ahead of the player; the count of the entities
 * before it. Each entity of a fresh system is a ship that the test launch counts,
 * so for the first ring this is the ordinal of its ship 0.
 */
async function spawnRing(page: Page): Promise<number> {
  const before = (await readFrame(page)).entities;
  expect(
    await page.evaluate(() => window.__wegolite?.test?.spawnTestAnarchy()),
    "the hook spawned the ring",
  ).toBe(true);
  await waitForFrames(page, 2);
  expect((await readFrame(page)).entities, "one ship per record").toBe(
    before + RING_KEYS.length,
  );
  return before;
}

/** A ring, and the player 2,500 m beyond its centre, looking back at it. */
async function ringBeforePlayer(page: Page): Promise<number> {
  const first = await spawnRing(page);
  const start = await playerPose(page);
  await placePlayer(page, {
    position: aheadOf(start, 2 * ANARCHY_RING_AHEAD_M),
    // Half a turn about the ship's own up axis.
    orientation: mul(start.orientation, quat(0, 0, 1, 0)),
  });
  return first;
}

/** Queue the launches, all before the next step, so that no ordinal shifts. */
async function launch(
  page: Page,
  launches: readonly WegoliteMissileLaunch[],
): Promise<void> {
  expect(
    await page.evaluate(
      (list) =>
        list.map((each) => window.__wegolite?.test?.launchTestMissile?.(each)),
      launches,
    ),
    "every launch was queued",
  ).toEqual(launches.map(() => true));
}

/** Render frames, without a tick, until the counts fit or the bound is reached. */
async function framesUntil(
  page: Page,
  fits: (counts: WegoliteMissileCounts) => boolean,
): Promise<Frame> {
  let frame = await readFrame(page);
  for (let i = 0; i < MODEL_BOUND_FRAMES && !fits(frame.counts); i += 5) {
    await waitForFrames(page, 5);
    frame = await readFrame(page);
  }
  return frame;
}

/** Step lots of 10 ticks until a frame fits; every frame, the last one last. */
async function lotsUntil(
  page: Page,
  bound: number,
  fits: (frame: Frame) => boolean,
): Promise<{ readonly frames: readonly Frame[]; readonly last: Frame }> {
  let last = await readFrame(page);
  const frames = [last];
  for (let ticks = 0; ticks < bound && !fits(last); ticks += LOT_TICKS) {
    await step(page, LOT_TICKS);
    last = await readFrame(page);
    frames.push(last);
  }
  return { frames, last };
}

function expectNoErrors(problems: ConsoleProblems): void {
  expect(
    [...problems.errors, ...problems.pageErrors],
    "console and page errors",
  ).toEqual([]);
}

test("a launched missile has a hull and a blip of its own, and detonates at the player", async ({
  page,
}) => {
  const problems = watchConsole(page);
  const requests = watchRequests(page);
  await openFlight(page);
  const first = await ringBeforePlayer(page);

  const before = await readFrame(page);
  expect(before.counts, "before the launch").toEqual(NOTHING);
  expect(before.missileBlips, "no missile on the scanner").toBe(0);
  expect(
    burstTextures(requests.started),
    "textures of the explosion requested before the first launch",
  ).toEqual([]);

  await launch(page, [
    { launcher: first, target: "player", missile: "standard" },
  ]);
  await step(page, LOT_TICKS);
  const flying = await framesUntil(page, (counts) => counts.standardHulls > 0);
  expect(flying.counts, "in flight").toEqual({
    ...NOTHING,
    live: 1,
    standardHulls: 1,
  });
  expect(flying.missileBlips, "the missile's blip").toBe(1);
  expect(flying.entities, "one entity more").toBe(before.entities + 1);

  const { last: end } = await lotsUntil(
    page,
    FLIGHT_BOUND_TICKS,
    ({ counts }) => counts.live === 0,
  );
  expect(
    end.counts,
    `the end, ${String(end.tick - before.tick)} ticks after the launch`,
  ).toEqual({ ...NOTHING, detonations: 1 });
  expect(end.missileBlips, "the blip is gone").toBe(0);
  expect(
    Math.min(
      end.fwdShield - before.fwdShield,
      end.aftShield - before.aftShield,
    ),
    "one of the player's shields took the blast",
  ).toBeLessThan(0);
  expect(burstTextures(requests.started), "textures requested").toEqual(
    BURST_TEXTURES,
  );

  await step(page, 2.5 * TICKS_PER_SECOND);
  expect((await readFrame(page)).counts, "2.5 s after the end").toEqual(
    NOTHING,
  );
  expectNoErrors(problems);
});

test("a missile whose target is out of reach at its first look breaks up without a detonation", async ({
  page,
}) => {
  const problems = watchConsole(page);
  await openFlight(page);
  const first = await ringBeforePlayer(page);

  const launchTick = (await readFrame(page)).tick;
  await launch(page, [
    { launcher: first, target: "player", missile: "standard" },
  ]);
  await step(page, LOT_TICKS);
  expect((await readFrame(page)).counts.live, "the launch was served").toBe(1);

  // Straight back, so that the end still lies before the player's nose. The
  // guidance loses a target beyond 32,000 m at its first look, up to 121 ticks
  // after the start, and gives up at the next, 0.6 to 1.1 s later (D-02).
  const pose = await playerPose(page);
  await placePlayer(page, { ...pose, position: aheadOf(pose, -33_500) });
  const { frames, last: end } = await lotsUntil(
    page,
    300,
    ({ counts }) => counts.live === 0,
  );
  expect(
    end.counts,
    `the end, ${String(end.tick - launchTick)} ticks after the launch`,
  ).toEqual({ ...NOTHING, breakups: 1 });
  expect(
    Math.max(...frames.map(({ counts }) => counts.detonations)),
    "no detonation on the way",
  ).toBe(0);
  expectNoErrors(problems);
});

test("a hardened missile has a blip and its own hull", async ({ page }) => {
  const problems = watchConsole(page);
  await openFlight(page);
  const first = await ringBeforePlayer(page);

  await launch(page, [
    { launcher: first, target: "player", missile: "hardened" },
  ]);
  await step(page, LOT_TICKS);
  const flying = await framesUntil(page, (counts) => counts.hardenedHulls > 0);
  expect(flying.counts).toEqual({ ...NOTHING, live: 1, hardenedHulls: 1 });
  expect(flying.missileBlips, "the missile's blip").toBe(1);
  expectNoErrors(problems);
});

/**
 * Two rings, the second 2,000 m beyond the first, so that ship k of the second
 * stands dead ahead of ship k of the first. The ordinals of both ships 0.
 */
async function twoRings(
  page: Page,
): Promise<{ readonly near: number; readonly far: number }> {
  const near = await spawnRing(page);
  const start = await playerPose(page);
  await placePlayer(page, { ...start, position: aheadOf(start, 2_000) });
  await spawnRing(page);
  return { near, far: near + RING_ORDINALS.counted };
}

test("four missiles at four targets far apart are four detonations at once", async ({
  page,
}) => {
  const places = [0, 8, 16, 23];
  // The chord between two places of the ring. A blast of one missile destroys
  // another within about 205 m, so the targets must stand far apart.
  const separations = places.flatMap((a, i) =>
    places
      .slice(i + 1)
      .map(
        (b) =>
          2 *
          ANARCHY_RING_RADIUS_M *
          Math.sin((Math.PI * (b - a)) / RING_KEYS.length),
      ),
  );
  expect(separations).toHaveLength(6);
  expect(Math.min(...separations)).toBeGreaterThanOrEqual(1_560);

  const problems = watchConsole(page);
  await openFlight(page);
  const { near, far } = await twoRings(page);
  await launch(
    page,
    places.map((place) => ({
      launcher: near + RING_ORDINALS.at(place),
      target: far + RING_ORDINALS.at(place),
      missile: "standard",
    })),
  );
  const { frames, last } = await lotsUntil(
    page,
    600,
    ({ counts }) => counts.detonations === 4,
  );
  expect(
    Math.max(...frames.map(({ counts }) => counts.live)),
    "all four launches were served",
  ).toBe(4);
  expect(last.counts, `at tick ${String(last.tick)}`).toEqual({
    ...NOTHING,
    detonations: 4,
  });
  expect(Math.max(...frames.map(({ counts }) => counts.breakups))).toBe(0);
  expectNoErrors(problems);
});

test("two missiles at one target are one detonation and one break-up", async ({
  page,
}) => {
  const problems = watchConsole(page);
  await openFlight(page);
  const { near, far } = await twoRings(page);
  await launch(page, [
    { launcher: near, target: far, missile: "standard" },
    { launcher: near + 1, target: far, missile: "standard" },
  ]);
  await step(page, LOT_TICKS);
  expect((await readFrame(page)).counts.live, "both were served").toBe(2);
  const { frames, last } = await lotsUntil(
    page,
    600,
    ({ counts }) => counts.live === 0,
  );
  // The first detonation destroys the other missile, which has no blast.
  expect(last.counts, `at tick ${String(last.tick)}`).toEqual({
    ...NOTHING,
    detonations: 1,
    breakups: 1,
  });
  expect(Math.max(...frames.map(({ counts }) => counts.detonations))).toBe(1);
  expectNoErrors(problems);
});

// The production smoke says that no file of the production bundle has the
// marker. That proves something only if the same search finds it here.
test("the browser-test bundle carries the marker of the test launch (positive control)", async ({
  page,
}) => {
  const problems = watchConsole(page);
  await page.goto(MISSILE_URL);
  await waitForReady(page);
  const assets = join(process.cwd(), "dist", "assets");
  const scripts = readdirSync(assets).filter((name) => name.endsWith(".js"));
  const served = await Promise.all(
    scripts.map(async (name) =>
      (await page.request.get(`/assets/${name}`)).text(),
    ),
  );
  expect(served.length).toBeGreaterThan(0);
  expect(
    served.filter((text) => text.includes(MISSILE_LAUNCH_SEAM_INVALID)).length,
    "files with the marker",
  ).toBeGreaterThan(0);
  expectNoErrors(problems);
});

/** Stage one burst dead ahead of the player at a frame of its own. */
async function stageBurst(
  page: Page,
  look: MissileBurstLook,
  ahead: number,
): Promise<void> {
  expect(
    await page.evaluate(
      ([kind, distance]) =>
        window.__wegolite?.test?.stageTestBursts?.(kind, [[0, 0, distance]]),
      [look, ahead] as const,
    ),
  ).toBe(true);
}

/** Attach a picture of the page; that the one burst in it is live is asserted. */
async function attachPicture(
  page: Page,
  testInfo: TestInfo,
  look: MissileBurstLook,
  name: string,
): Promise<void> {
  expect((await readFrame(page)).counts, name).toEqual(
    look === "detonation"
      ? { ...NOTHING, detonations: 1 }
      : { ...NOTHING, breakups: 1 },
  );
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

test("pictures of both looks for the owner", async ({ page }, testInfo) => {
  const problems = watchConsole(page);
  const requests = watchRequests(page);
  await openFlight(page);
  await page.evaluate(() =>
    window.__wegolite?.test?.stageTestBursts?.("detonation", []),
  );
  await expect
    .poll(() => burstTextures(requests.finished), { timeout: SLOW })
    .toEqual(BURST_TEXTURES);

  for (const look of ["detonation", "breakup"] as const) {
    for (const ahead of [500, 1_500, 3_000]) {
      await stageBurst(page, look, ahead);
      let age = 0;
      for (const ticks of [6, 36, 96, 180]) {
        await step(page, ticks - age);
        age = ticks;
        const at = `${(ticks / TICKS_PER_SECOND).toFixed(2)}s`;
        await attachPicture(page, testInfo, look, `${look}-${ahead}m-${at}`);
      }
      await step(page, 1.2 * TICKS_PER_SECOND);
      expect((await readFrame(page)).counts, "it is over").toEqual(NOTHING);
    }
  }

  // A hull 400 m ahead, a detonation 200 m behind it and one 200 m before it.
  await spawnRing(page);
  const start = await playerPose(page);
  const angle =
    (2 * Math.PI * RING_KEYS.indexOf("anaconda")) / RING_KEYS.length;
  const anaconda = add(
    aheadOf(start, ANARCHY_RING_AHEAD_M),
    rotate(
      start.orientation,
      scale(vec(Math.cos(angle), Math.sin(angle), 0), ANARCHY_RING_RADIUS_M),
    ),
  );
  await placePlayer(page, {
    ...start,
    position: sub(anaconda, rotate(start.orientation, vec(0, 0, -400))),
  });
  // Every model of the ring has arrived, and a few frames have built them.
  await expect
    .poll(() => requests.started.length - requests.finished.length, {
      timeout: 4 * SLOW,
    })
    .toBe(0);
  await waitForFrames(page, 10);
  for (const [place, ahead] of [
    ["behind", 600],
    ["before", 200],
  ] as const) {
    await stageBurst(page, "detonation", ahead);
    await step(page, 36);
    await attachPicture(page, testInfo, "detonation", `burst-${place}-a-hull`);
    await step(page, 2.1 * TICKS_PER_SECOND);
  }
  expectNoErrors(problems);
});
