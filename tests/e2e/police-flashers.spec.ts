// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The police lights in a fight, in the browser (plan 25-17, FIDELITY E-225).
 *
 * Oolite's police AI lights a Viper's eight flashers whenever its priority list
 * stops at the fight, the distress call or a fugitive (`configurationLightsOn`
 * as the first entry's preconfiguration, `oolite-policeAI.js`), and puts them
 * out when it reaches the fineable-offender check (`configurationLightsOff`).
 * This spec proves the lights join up in the real session: the populator's own
 * police group, the priority AI, `Entity.lightsActive`, the contacts, the one
 * instanced light mesh and the probe's `world.npcFlashers`.
 *
 * Each test writes a docked save with `writeRaw` before the first load and
 * Continues it into flight through the `?test=1&flight=` seam (Phase 26.1,
 * D-14) under the manual clock with traffic and the AI on, as
 * `law-docking.spec.ts` does, so no launch is played. The save is at epoch 0
 * (`flightStartAt`): the Continue restores epoch 0 and `resume`s the world
 * from `worldSeedFor(marketSeed, 0)`, the census world of the same system and
 * epoch (`censusWorld`), which the spec asserts before it trusts the pose.
 *
 * The system, the epoch and the pose come from a Node search over the
 * production populator (the in-flight Continue twin: `resetForRestore(0)`,
 * `resume`, `createSystemPopulate` with the AI on, `stepSim` with the session's
 * step options). In Leesti (g0-s55, a corporate state) the first police-role
 * ship of the epoch-0 world is a Viper of a group of three; a player at rest
 * 4 km from it on +x is seen as a fugitive (status 64) and the group lights its
 * lamps on tick 23, up to three lit ships within 12 km over 20 s, and the
 * player survives a minute. With status 0 no police ship within 12 km lit its
 * lamps in 7,200 ticks. The spec reads the probe, never the twin, for both.
 *
 * The draw calls of the fight are read after every realised hull's model has
 * arrived and the counters have settled (the population-anarchy pattern), and
 * judged with `withinBudget` against the 80-call budget: the lights are one
 * draw call however many ships are lit. Every wait is a correctness bound, no
 * millisecond is measured, and no hook spawns anything: the ships are the
 * populator's.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { censusSystems, censusWorld } from "../helpers/population-census.js";
import {
  DRAW_CALL_BUDGET,
  TRIANGLE_BUDGET,
  withinBudget,
} from "./helpers/budgets.js";
import { waitForReady } from "./helpers/probe.js";
import { flightStartAt, flightStartUrl } from "./helpers/save-fixtures.js";
import type { FixturePose } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

/** The hook, the manual clock, traffic and the priority AI (opt-in by URL only). */
const POLICE_URL = "/?test=1&clock=manual&traffic=1&ai=1";

/** A correctness bound for one probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** The bound on the realised hulls' download, a correctness bound. */
const DOWNLOAD_BOUND = 240_000;

/** The system of the fight: Leesti (g0-s55), a corporate state with police groups. */
const SYSTEM = "Leesti";
const SYSTEM_ID = "g0-s55";
/** The epoch an in-flight fixture save carries, and the one the Continue resumes. */
const EPOCH = 0;
/**
 * The first police-role ship of the epoch-0 Leesti world, where the populator
 * places it (`censusWorld(Leesti, 0)`, asserted below): a Viper.
 */
const POLICE_START: readonly [number, number, number] = [
  6979.98098731041, 12119.009892083704, -239150.03152964637,
];
/** The player's distance from that Viper, along +x: well inside its scanner. */
const POLICE_OFFSET_M = 4_000;
/** The player at rest beside the police group, looking along -z. */
const POSE: FixturePose = {
  position: [
    POLICE_START[0] + POLICE_OFFSET_M,
    POLICE_START[1],
    POLICE_START[2],
  ],
  orientation: [1, 0, 0, 0],
  speed: 0,
};

/** A fugitive (over 50) and a clean commander. */
const FUGITIVE = 64;
const CLEAN = 0;

/** Simulation ticks per second (the fixed step is 1/120 s). */
const TICKS_PER_SECOND = 120;
/**
 * The bound on the first lit lamp: the police list's longest reconsider, 20 s
 * (`oolite-policeAI.js`), so every police ship has re-run its list from the
 * top in it. The Node search lit them on tick 23.
 */
const LIGHTS_BOUND_TICKS = 20 * TICKS_PER_SECOND;
/** The ticks one chunk advances between probe reads. */
const CHUNK_TICKS = 120;
/** The chunks of the bound. */
const CHUNKS = LIGHTS_BOUND_TICKS / CHUNK_TICKS;
/** The lights of one Viper (`shipdata.plist`, the eight flasher subentities). */
const LIGHTS_PER_VIPER = 8;

/** Loop frames a settled read waits for, so the counters describe the scene. */
const SETTLE_FRAMES = 3;
/** Consecutive equal reads that count as settled. */
const STABLE_READS = 3;
/** The loop frames between two settle reads. */
const STABLE_READ_FRAMES = 10;

/**
 * The budget of a test is its waits: the first load, the reload and the
 * Continue (one `SLOW` each), then one `SLOW` per chunk of the bound. The fight
 * adds the hull download and the settle reads.
 */
const CLEAN_BUDGET_MS = (3 + CHUNKS) * SLOW;
const FIGHT_BUDGET_MS =
  CLEAN_BUDGET_MS + DOWNLOAD_BOUND + (STABLE_READS + 1) * SLOW;

/** One committed NPC record: the ship key and its model path. */
interface NpcRecord {
  readonly key: string;
  readonly glb: string;
}

/** The committed NPC records (src/content/generated/ships-npc.json). */
function npcRecords(): readonly NpcRecord[] {
  return JSON.parse(
    readFileSync(
      join(process.cwd(), "src", "content", "generated", "ships-npc.json"),
      "utf8",
    ),
  ) as readonly NpcRecord[];
}

/** The texture paths a GLB's own JSON chunk references (length at byte 12). */
function glbTextures(glbUrl: URL, file: string): readonly string[] {
  const bytes = readFileSync(file);
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(
    bytes.subarray(20, 20 + jsonLength).toString("utf8"),
  ) as { readonly images?: readonly { readonly uri: string }[] };
  return (json.images ?? []).map(
    (image) => new URL(image.uri, glbUrl).pathname,
  );
}

/** The asset paths of one record: its GLB and the textures it references. */
function recordAssets(record: NpcRecord): string[] {
  const glbUrl = new URL(`/${record.glb}`, "http://localhost");
  return [
    glbUrl.pathname,
    ...glbTextures(glbUrl, join(process.cwd(), "public", record.glb)),
  ];
}

/** The hull keys of the epoch-0 world, and its first police ship's place. */
function nodeWorld(): {
  readonly keys: readonly string[];
  readonly police: readonly [number, number, number];
} {
  const entry = censusSystems(1).find(
    (candidate) => candidate.system.id === SYSTEM_ID,
  );
  if (entry === undefined) throw new Error(`${SYSTEM_ID} is not in galaxy 0`);
  const { world } = censusWorld(entry, EPOCH);
  const police = world.store.live.find((ship) =>
    (ship.role ?? "").startsWith("police"),
  );
  if (police === undefined) throw new Error(`${SYSTEM} has no police ship`);
  return {
    keys: [...new Set(world.store.live.map((ship) => ship.specKey))].sort(),
    police: [police.position.x, police.position.y, police.position.z],
  };
}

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

/** Step `n` manual ticks, then let a frame draw and publish the probe. */
async function advance(page: Page, n: number): Promise<void> {
  await page.evaluate(
    (count) => window.__wegolite?.test?.advanceTicks(count),
    n,
  );
  await waitForFrames(page, 2);
}

/** The police lights the last frame drew (-1 before the world probe exists). */
async function npcFlashers(page: Page): Promise<number> {
  return page.evaluate(() => window.__wegolite?.world?.npcFlashers ?? -1);
}

/** The draw calls and triangles of the last rendered frame. */
async function drawCounters(
  page: Page,
): Promise<{ readonly calls: number; readonly triangles: number }> {
  return page.evaluate(() => ({
    calls: window.__wegolite?.calls ?? -1,
    triangles: window.__wegolite?.triangles ?? -1,
  }));
}

/**
 * The counters once the scene holds still: `STABLE_READS` consecutive reads,
 * `STABLE_READ_FRAMES` loop frames apart, agree on both counts. With the manual
 * clock only a model arriving can change them.
 */
async function settledCounters(
  page: Page,
): Promise<{ readonly calls: number; readonly triangles: number }> {
  let last = await drawCounters(page);
  let agreeing = 1;
  for (let read = 0; read < STABLE_READS * 4 && agreeing < STABLE_READS;) {
    await waitForFrames(page, STABLE_READ_FRAMES);
    const next = await drawCounters(page);
    agreeing =
      next.calls === last.calls && next.triangles === last.triangles
        ? agreeing + 1
        : 1;
    last = next;
    read += 1;
  }
  expect(agreeing, "the draw counters settled").toBe(STABLE_READS);
  return last;
}

/** Write the seed before the first load, open the seam URL, and Continue into flight. */
async function continueBesideThePolice(
  page: Page,
  legalStatus: number,
): Promise<void> {
  const { save, flight } = flightStartAt(SYSTEM, POSE, undefined, {
    legalStatus,
  });
  await page.goto(POLICE_URL);
  await waitForReady(page);
  await writeRaw(page, save);
  await page.goto(flightStartUrl(POLICE_URL, flight));
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible({ timeout: SLOW });
  await page.click("#title-continue");
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "inFlight" &&
      window.__wegolite.sim !== undefined &&
      window.__wegolite.world !== undefined,
    undefined,
    { timeout: SLOW },
  );
  expect(
    await page.evaluate(() => window.__wegolite?.systemId),
    "the saved system booted",
  ).toBe(SYSTEM_ID);
  expect(
    await page.evaluate(() => window.__wegolite?.sim?.epoch),
    "the Continue resumed the saved epoch",
  ).toBe(EPOCH);
}

test("a fugitive beside a police group sees the Vipers light their lamps, within the draw-call budget", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(FIGHT_BUDGET_MS);
  const errors = collectErrors(page);
  const node = nodeWorld();
  expect(node.police, "the populator places the police Viper there").toEqual(
    POLICE_START,
  );
  const origin = new URL(baseURL ?? "http://127.0.0.1:4173").origin;
  const finished = new Set<string>();
  page.on("requestfinished", (request) => {
    const url = new URL(request.url());
    if (url.origin === origin) finished.add(url.pathname);
  });

  await continueBesideThePolice(page, FUGITIVE);
  expect(await npcFlashers(page), "no lamp is lit before a tick").toBe(0);

  let lights = 0;
  let ticks = 0;
  while (lights === 0 && ticks < LIGHTS_BOUND_TICKS) {
    await advance(page, CHUNK_TICKS);
    ticks += CHUNK_TICKS;
    lights = await npcFlashers(page);
  }
  expect(
    lights,
    `the police lit their lamps within ${String(LIGHTS_BOUND_TICKS)} ticks`,
  ).toBeGreaterThan(0);
  expect(
    lights % LIGHTS_PER_VIPER,
    "each lit Viper draws all eight lights",
  ).toBe(0);
  expect(
    await page.evaluate(() => window.__wegolite?.mode),
    "the player still flies",
  ).toBe("inFlight");

  // Every realised hull's model has arrived (by key, never a fixed sleep),
  // then the counters settle on the held frame.
  const records = npcRecords().filter((record) =>
    node.keys.includes(record.key),
  );
  expect(records, "every realised key is a catalogue record").toHaveLength(
    node.keys.length,
  );
  await expect
    .poll(
      () =>
        records
          .filter((record) =>
            recordAssets(record).some((path) => !finished.has(path)),
          )
          .map((record) => record.key),
      { timeout: DOWNLOAD_BOUND },
    )
    .toEqual([]);
  await waitForFrames(page, SETTLE_FRAMES);
  const fight = await settledCounters(page);
  const settledLights = await npcFlashers(page);
  expect(settledLights, "the lamps are still lit on the held frame").toBe(
    lights,
  );

  const report = {
    system: SYSTEM_ID,
    epoch: EPOCH,
    ticks,
    lights: settledLights,
    keys: node.keys.length,
    calls: fight.calls,
    triangles: fight.triangles,
  };
  test.info().annotations.push({
    type: "police-flashers",
    description: `${SYSTEM} (${SYSTEM_ID}) epoch ${String(EPOCH)}: ${String(settledLights)} lights after ${String(ticks)} ticks, ${String(fight.calls)} calls, ${String(fight.triangles)} triangles`,
  });
  await test.info().attach("police-flashers-counts", {
    body: JSON.stringify(report, null, 2),
    contentType: "application/json",
  });
  console.log(`police-flashers-counts: ${JSON.stringify(report)}`);

  expect(
    withinBudget(fight.calls, DRAW_CALL_BUDGET),
    `calls ${String(fight.calls)} within the ${String(DRAW_CALL_BUDGET)}-call budget`,
  ).toBe(true);
  expect(
    withinBudget(fight.triangles, TRIANGLE_BUDGET),
    `triangles ${String(fight.triangles)} within the ${String(TRIANGLE_BUDGET)} triangle budget`,
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("a clean commander at the same place sees no police lamp lit over the same ticks", async ({
  page,
}) => {
  test.setTimeout(CLEAN_BUDGET_MS);
  const errors = collectErrors(page);

  await continueBesideThePolice(page, CLEAN);

  const seen: number[] = [await npcFlashers(page)];
  for (let ticks = 0; ticks < LIGHTS_BOUND_TICKS; ticks += CHUNK_TICKS) {
    await advance(page, CHUNK_TICKS);
    seen.push(await npcFlashers(page));
  }
  expect(seen.filter((count) => count !== 0)).toEqual([]);
  expect(errors).toEqual([]);
});
