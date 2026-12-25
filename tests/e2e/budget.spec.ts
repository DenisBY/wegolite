// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The per-scene draw-call and triangle budget (QUAL-01, D-10, D-12).
 *
 * This spec gates deterministic budgets only. It never asserts a frame time:
 * a wall-clock frame rate inside the container measures SwiftShader, not a
 * player's GPU (research Pitfall 1), so 60 fps is claimed only from the manual
 * reference-desktop run recorded in docs/PERFORMANCE.md (D-10b). The planet
 * noise-evaluation budget is gated separately by tests/render/planet-budget.test.ts
 * (D-12).
 *
 * The probe publishes `renderer.info.render.calls` and `.triangles` for the most
 * recently rendered frame (src/app/game-session.ts). A scene is read only after
 * three further loop frames, so the counters describe a settled scene. The wait
 * counts loop frames (`probe.frames`), not rendered ones: a docked scene is
 * drawn when it is entered and then left alone (src/app/redraw-gate.ts), so its
 * `renders` counter stops while its counters stay those of the last draw. Every
 * comparison is inclusive: 80 calls and 250 000 triangles pass, 81 and 250 001
 * fail.
 *
 * The cold-start test also guards the on-demand promise of DATA-13 and D-07: it
 * logs every same-origin request path and asserts that none of the nine NPC ship
 * models, nor any texture file they reference, is requested before the first
 * in-flight frame, while the same log shows the Cobra model so it cannot pass on
 * an empty log. The bytes ceiling below is unchanged. Since Phase 16 (plan
 * 16-09, success criterion 4) it asserts the same of the seven debris models
 * (`ships-debris.json`), every texture they reference and the two explosion
 * particle textures: a traffic-off cold start requests none of them, nor the
 * debris and explosion catalogue chunks.
 *
 * Plan 21-11 (D-07): with traffic on, the NPC hull GLBs are prefetched in the
 * background from the first docked frame, outside this ceiling; that case is
 * asserted in tests/e2e/traffic.spec.ts. This bundle runs with traffic off, where
 * the prefetch never starts: the cold start below still requests no NPC model or
 * texture, and now also none in the frames after the first in-flight one.
 *
 * Phase 22.1 (plan 22.1-12): the same cold start requests no Dodecahedron or
 * Icosahedron model or texture anywhere in its request log, the settled
 * in-flight frames included. A station model load starts only for a hyperspace
 * countdown or a Continue at that system (plan 22.1-11), so the plain path
 * filter holds. The Continue-at-Zaonce first load is annotated, not gated, by
 * `stations.spec.ts`; this ceiling keeps measuring a Lave start.
 *
 * Code review WR-03 (Phase 22.3): the counts are bounded from below as well,
 * so a frame that reports the output pass alone (1 call, 1 triangle) cannot
 * pass the budget by measuring nothing, and a `?test=1` read proves the HDR
 * output pass is in use: one drawn frame runs two three.js renders.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  DRAW_CALL_BUDGET,
  FIRST_LOAD_BYTES_CEILING,
  TRIANGLE_BUDGET,
} from "./helpers/budgets.js";
import {
  DEFAULT_STATION_KIND,
  STATION_KINDS,
  STATION_RECORDS,
} from "../../src/content/stations.js";
import { systemByName } from "./helpers/chart.js";
import { missileAssetPaths } from "./helpers/missile-assets.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";
import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  press,
  waitForReady,
} from "./helpers/probe.js";
import { startNewGame } from "./helpers/title.js";

// The old 240 s non-launch budget plus the first-launch wait (quick
// 261121-bjl).
test.setTimeout(240_000 + FIRST_LAUNCH_WAIT_MS);

/** Loop frames to wait for after a scene is reached, so counters settle. */
const SETTLE_FRAMES = 3;
/**
 * The lowest counts a settled docked or in-flight scene may report (WR-03).
 * Recorded at the Phase 22.3 head (docs/PERFORMANCE.md, "Output architecture"
 * table): 14 calls and 41 419 triangles docked, 11 and 41 013 in flight, for
 * Lave and Diso alike; the other station kinds read 13 docked. The floors keep
 * a margin of 3 calls and about half the triangles, so a culling change does
 * not trip them, while a frame that counts only the output pass (1 call,
 * 1 triangle) or loses the planet fails.
 */
const SETTLED_SCENE_FLOOR = { calls: 8, triangles: 20_000 } as const;
/**
 * The launching scene's floor (WR-03). It reads 15 calls and 41 447 triangles
 * at the Phase 22.3 head, but the launch camera starts inside the dock slot,
 * where an earlier build recorded 8 calls and 3 302 triangles (2026-11-11), so
 * the triangle floor stays below that figure.
 */
const LAUNCHING_SCENE_FLOOR = { calls: 8, triangles: 2_000 } as const;
/** Drawn frames the output-pass check spans. */
const OUTPUT_PASS_FRAMES = 5;
/** The Diso system, reached through an IndexedDB save fixture. */
const DISO_ID = systemByName("Diso").id;

interface NpcAssetPaths {
  readonly glbs: readonly string[];
  readonly textures: readonly string[];
}

/** The compiled NPC records (`ships-npc.json`), each with its key and GLB path. */
function npcRecords(): readonly {
  readonly key: string;
  readonly glb: string;
}[] {
  return JSON.parse(
    readFileSync(
      join(process.cwd(), "src", "content", "generated", "ships-npc.json"),
      "utf8",
    ),
  ) as readonly { readonly key: string; readonly glb: string }[];
}

/**
 * The URL paths of one NPC record's GLB and of every texture that GLB
 * references, read from the compiled record and the GLB's JSON chunk exactly
 * as `npcAssetPaths` reads them.
 *
 * @throws {Error} when `ships-npc.json` has no record with `key`.
 */
function npcRecordAssetPaths(key: string): {
  readonly glb: string;
  readonly textures: readonly string[];
} {
  const record = npcRecords().find((candidate) => candidate.key === key);
  if (record === undefined) {
    throw new Error(`ships-npc.json has no ${key} record`);
  }
  const glbUrl = new URL(`/${record.glb}`, "http://localhost");
  const bytes = readFileSync(join(process.cwd(), "public", record.glb));
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(
    bytes.subarray(20, 20 + jsonLength).toString("utf8"),
  ) as { readonly images?: readonly { readonly uri: string }[] };
  const textures = (json.images ?? []).map(
    (image) => new URL(image.uri, glbUrl).pathname,
  );
  return { glb: glbUrl.pathname, textures: [...new Set(textures)].sort() };
}

/**
 * The URL paths of every NPC GLB and every texture those GLBs reference, from
 * the compiled records and each GLB's own JSON chunk (length at byte 12, text
 * from byte 20). Image URIs resolve against the GLB's own path.
 */
function npcAssetPaths(): NpcAssetPaths {
  const root = process.cwd();
  const records = npcRecords();
  const glbs = new Set<string>();
  const textures = new Set<string>();
  for (const record of records) {
    const glbUrl = new URL(`/${record.glb}`, "http://localhost");
    glbs.add(glbUrl.pathname);
    const bytes = readFileSync(join(root, "public", record.glb));
    const jsonLength = bytes.readUInt32LE(12);
    const json = JSON.parse(
      bytes.subarray(20, 20 + jsonLength).toString("utf8"),
    ) as { readonly images?: readonly { readonly uri: string }[] };
    for (const image of json.images ?? []) {
      textures.add(new URL(image.uri, glbUrl).pathname);
    }
  }
  return { glbs: [...glbs].sort(), textures: [...textures].sort() };
}

/**
 * The URL paths of every texture the three first-load GLBs reference (the
 * player's Cobra Mk III, the Coriolis and the navigation buoy), read from each
 * GLB's JSON chunk. Plan 21-08: the Cobra Mk III NPC variants (`cobra3-trader`
 * and the like) and the Mamba, Moray and Viper variants reuse maps the player's
 * Cobra already loads, so those paths are first-load assets, not NPC-owned ones.
 */
function firstLoadTexturePaths(): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const glb of ["cobra3.glb", "coriolis.glb", "buoy.glb"]) {
    const glbUrl = new URL(`/models/${glb}`, "http://localhost");
    const bytes = readFileSync(join(process.cwd(), "public", "models", glb));
    const jsonLength = bytes.readUInt32LE(12);
    const json = JSON.parse(
      bytes.subarray(20, 20 + jsonLength).toString("utf8"),
    ) as { readonly images?: readonly { readonly uri: string }[] };
    for (const image of json.images ?? []) {
      paths.add(new URL(image.uri, glbUrl).pathname);
    }
  }
  return paths;
}

/**
 * The URL paths of the seven debris GLBs (`ships-debris.json`), every texture
 * those GLBs reference (read from each GLB's JSON chunk, as `npcAssetPaths`
 * does) and the two explosion particle textures (`explosions.json`'s cloud
 * texture and Oolite's flash, `src/render/bodies/explosions.ts`).
 */
function debrisAssetPaths(): NpcAssetPaths & {
  readonly particles: readonly string[];
} {
  const root = process.cwd();
  const records = JSON.parse(
    readFileSync(
      join(root, "src", "content", "generated", "ships-debris.json"),
      "utf8",
    ),
  ) as readonly { readonly glb: string }[];
  const glbs = new Set<string>();
  const textures = new Set<string>();
  for (const record of records) {
    const glbUrl = new URL(`/${record.glb}`, "http://localhost");
    glbs.add(glbUrl.pathname);
    const bytes = readFileSync(join(root, "public", record.glb));
    const jsonLength = bytes.readUInt32LE(12);
    const json = JSON.parse(
      bytes.subarray(20, 20 + jsonLength).toString("utf8"),
    ) as { readonly images?: readonly { readonly uri: string }[] };
    for (const image of json.images ?? []) {
      textures.add(new URL(image.uri, glbUrl).pathname);
    }
  }
  const explosions = JSON.parse(
    readFileSync(
      join(root, "src", "content", "generated", "explosions.json"),
      "utf8",
    ),
  ) as readonly { readonly texture: string }[];
  const particles = new Set<string>(["/textures/oolite-particle-flash.png"]);
  for (const explosion of explosions) {
    particles.add(`/textures/${explosion.texture}`);
  }
  return {
    glbs: [...glbs].sort(),
    textures: [...textures].sort(),
    particles: [...particles].sort(),
  };
}

/**
 * The URL paths of the GLB of every station kind but the default one (the
 * Dodecahedron and the Icosahedron) and every texture those GLBs reference, read
 * from each GLB's JSON chunk as `npcAssetPaths` does. Plan 22.1-11: a station
 * model load starts only for a hyperspace countdown or a Continue at that
 * system, so a Lave cold start requests none of these.
 */
function otherStationAssetPaths(): NpcAssetPaths {
  const root = process.cwd();
  const glbs = new Set<string>();
  const textures = new Set<string>();
  for (const kind of STATION_KINDS) {
    if (kind === DEFAULT_STATION_KIND) continue;
    const { glb } = STATION_RECORDS[kind];
    const glbUrl = new URL(`/${glb}`, "http://localhost");
    glbs.add(glbUrl.pathname);
    const bytes = readFileSync(join(root, "public", glb));
    const jsonLength = bytes.readUInt32LE(12);
    const json = JSON.parse(
      bytes.subarray(20, 20 + jsonLength).toString("utf8"),
    ) as { readonly images?: readonly { readonly uri: string }[] };
    for (const image of json.images ?? []) {
      textures.add(new URL(image.uri, glbUrl).pathname);
    }
  }
  return { glbs: [...glbs].sort(), textures: [...textures].sort() };
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

async function waitForMode(page: Page, mode: string): Promise<void> {
  await page.waitForFunction(
    (expected) => {
      const probe = window.__wegolite;
      return (
        probe !== undefined && probe.ready === true && probe.mode === expected
      );
    },
    mode,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
}

/**
 * Assert one scene is inside the budget. The mode check ties the counters to the
 * scene the annotation names, so a scene cannot pass by reading another mode.
 */
async function expectWithinBudget(
  page: Page,
  scene: string,
  mode: string,
  floor: { readonly calls: number; readonly triangles: number },
): Promise<void> {
  const before = (await getProbe(page)).frames;
  await page.waitForFunction(
    (wait: { since: number; frames: number }) => {
      const probe = window.__wegolite;
      return (
        probe !== undefined &&
        probe.ready === true &&
        probe.frames >= wait.since + wait.frames
      );
    },
    { since: before, frames: SETTLE_FRAMES },
    { timeout: 60_000 },
  );
  const probe = await getProbe(page);
  test.info().annotations.push({
    type: `budget-${scene}`,
    description: `${probe.calls} calls, ${probe.triangles} triangles`,
  });
  expect(probe.mode, `${scene}: flight mode`).toBe(mode);
  // The counters must come from a real draw, not from a scene never drawn.
  expect(probe.renders, `${scene}: rendered frames`).toBeGreaterThan(0);
  expect(probe.calls, `${scene}: draw calls (vacuity guard)`).toBeGreaterThan(
    0,
  );
  expect(
    probe.triangles,
    `${scene}: triangles (vacuity guard)`,
  ).toBeGreaterThan(0);
  // WR-03: the whole frame was counted, not the output pass alone.
  expect(probe.calls, `${scene}: draw-call floor`).toBeGreaterThanOrEqual(
    floor.calls,
  );
  expect(probe.triangles, `${scene}: triangle floor`).toBeGreaterThanOrEqual(
    floor.triangles,
  );
  expect(probe.calls, `${scene}: draw-call budget`).toBeLessThanOrEqual(
    DRAW_CALL_BUDGET,
  );
  expect(probe.triangles, `${scene}: triangle budget`).toBeLessThanOrEqual(
    TRIANGLE_BUDGET,
  );
}

test("Lave docked, launching and in-flight scenes stay within the draw-call and triangle budget", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitForReady(page);
  await startNewGame(page);
  await waitForMode(page, "docked");
  await expectWithinBudget(page, "lave-docked", "docked", SETTLED_SCENE_FLOOR);
  await press(page, "Digit1");
  await waitForMode(page, "launching");
  await expectWithinBudget(
    page,
    "lave-launching",
    "launching",
    LAUNCHING_SCENE_FLOOR,
  );
  await waitForMode(page, "inFlight");
  await expectWithinBudget(
    page,
    "lave-in-flight",
    "inFlight",
    SETTLED_SCENE_FLOOR,
  );
  expect(errors).toEqual([]);
});

test("a second system's docked and in-flight scenes stay within the budget", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await waitForReady(page);
  await writeRaw(page, dockedSaveAt("Diso"));
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForMode(page, "docked");
  expect((await getProbe(page)).systemId).toBe(DISO_ID);
  await expectWithinBudget(page, "diso-docked", "docked", SETTLED_SCENE_FLOOR);
  await press(page, "Digit1");
  await waitForMode(page, "inFlight");
  expect((await getProbe(page)).systemId).toBe(DISO_ID);
  await expectWithinBudget(
    page,
    "diso-in-flight",
    "inFlight",
    SETTLED_SCENE_FLOOR,
  );
  expect(errors).toEqual([]);
});

test("one drawn frame runs two three.js renders, the scene and the HDR output pass (WR-03)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto("/?test=1");
  await waitForReady(page);
  await startNewGame(page);
  await waitForMode(page, "docked");
  await press(page, "Digit1");
  await waitForMode(page, "inFlight");
  // In flight every loop frame is drawn, so the drawn count keeps advancing.
  const readFrames = (): Promise<{ drawn: number; threeFrames: number }> =>
    page.evaluate(() => {
      const hook = window.__wegolite?.test;
      if (hook === undefined) throw new Error("no ?test=1 hook on the probe");
      return hook.renderFrames();
    });
  const before = await readFrames();
  await page.waitForFunction(
    (target: number) =>
      (window.__wegolite?.test?.renderFrames().drawn ?? 0) >= target,
    before.drawn + OUTPUT_PASS_FRAMES,
    { timeout: 60_000 },
  );
  const after = await readFrames();
  const drawn = after.drawn - before.drawn;
  const threeFrames = after.threeFrames - before.threeFrames;
  test.info().annotations.push({
    type: "output-pass-frames",
    description: `${drawn} drawn frames, ${threeFrames} three.js renders`,
  });
  expect(drawn, "drawn frames (vacuity guard)").toBeGreaterThanOrEqual(
    OUTPUT_PASS_FRAMES,
  );
  // r187 adds 1 to info.render.frame per render() call; the HDR route's output
  // pass is a nested render, so each drawn frame adds exactly 2. The
  // per-material route (outputBufferType ignored) would add 1.
  expect(threeFrames, "three.js renders per drawn frame").toBe(2 * drawn);
  expect(errors).toEqual([]);
});

test("a cold start to the first in-flight frame stays under the first-load bytes ceiling", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1:4173").origin;
  const transferred: Promise<number>[] = [];
  const requested: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === origin) requested.push(url.pathname);
  });
  page.on("requestfinished", (request) => {
    if (new URL(request.url()).origin !== origin) return;
    transferred.push(request.sizes().then((sizes) => sizes.responseBodySize));
  });
  await page.goto("/");
  await waitForReady(page);
  await startNewGame(page);
  await waitForMode(page, "docked");
  await press(page, "Digit1");
  await waitForMode(page, "inFlight");
  const total = (await Promise.all(transferred)).reduce(
    (sum, bytes) => sum + bytes,
    0,
  );
  test.info().annotations.push({
    type: "first-load-bytes",
    description: `${total} bytes (ceiling ${FIRST_LOAD_BYTES_CEILING})`,
  });
  // Plan 21-11 (D-07): with traffic off the background prefetch never runs, so
  // a few settled in-flight frames later still no NPC asset has been requested
  // (the check below reads the same live request log).
  const settleFrom = (await getProbe(page)).frames;
  await page.waitForFunction(
    (target: number) => (window.__wegolite?.frames ?? 0) >= target,
    settleFrom + 30,
    { timeout: 60_000 },
  );
  const npc = npcAssetPaths();
  // A texture the first-load models (the player's Cobra, the Coriolis, the buoy)
  // already reference is not NPC-owned: the Cobra variants share its maps.
  const firstLoadTextures = firstLoadTexturePaths();
  const npcPaths = new Set(
    [...npc.glbs, ...npc.textures].filter(
      (path) => !firstLoadTextures.has(path),
    ),
  );
  // Plan 21-04: the roster grows in plan 21-08 without touching this spec, so
  // the counts follow the catalogue (31 GLBs since plan 27-08) and the guards
  // keep a floor: some GLB, and at least one texture per GLB.
  expect(npc.glbs.length, "NPC GLB paths (vacuity guard)").toBeGreaterThan(0);
  expect(npc.glbs, "NPC GLB paths (vacuity guard)").toHaveLength(
    npcRecords().length,
  );
  expect(
    npc.textures.length,
    "NPC texture paths (vacuity guard)",
  ).toBeGreaterThanOrEqual(npc.glbs.length);
  expect(
    requested.some((path) => path.endsWith("/models/cobra3.glb")),
    "the request log is live (the Cobra model was requested)",
  ).toBe(true);
  expect(
    requested.filter((path) => npcPaths.has(path)),
    "NPC models and textures requested on a traffic-off cold start (plan 21-11: none, not even after the first in-flight frame)",
  ).toEqual([]);
  // Phase 27 D-05 (plan 27-09): the escape capsule's model and textures never
  // enter the first-load path. This is a named case of the NPC check above, not
  // an independent guard: the capsule's paths come from the same compiled
  // record and GLB, so it cannot fail while that check passes. Its value is the
  // vacuity assertion (the capsule GLB and at least one capsule texture are in
  // the set that check forbids, so dropping the capsule from that set fails
  // loudly) and the named message. Phase 31 decided that no traffic-off
  // prefetch is built for a player who owns EQ_ESCAPE_POD (D-02): a
  // traffic-off session has no abandoned ship to draw.
  const capsule = npcRecordAssetPaths("escape-capsule");
  const capsuleTextures = capsule.textures.filter(
    (path) => !firstLoadTextures.has(path),
  );
  expect(capsule.glb, "capsule GLB path (vacuity guard)").toBe(
    "/models/escape-capsule.glb",
  );
  expect(
    capsuleTextures.length,
    "capsule texture paths (vacuity guard)",
  ).toBeGreaterThan(0);
  const capsulePaths = [capsule.glb, ...capsuleTextures];
  expect(
    capsulePaths.filter((path) => !npcPaths.has(path)),
    "capsule paths missing from the NPC check's forbidden set (vacuity guard)",
  ).toEqual([]);
  expect(
    requested.filter((path) => capsulePaths.includes(path)),
    "escape capsule model or textures requested on a traffic-off cold start (D-05: none; Phase 31 D-02 decided no traffic-off trigger for a pod owner)",
  ).toEqual([]);
  // Phase 16 (success criterion 4): no debris model, debris texture or
  // particle texture before the first in-flight frame.
  const debris = debrisAssetPaths();
  const debrisPaths = new Set([
    ...debris.glbs,
    ...debris.textures,
    ...debris.particles,
  ]);
  expect(debris.glbs, "debris GLB paths (vacuity guard)").toHaveLength(7);
  expect(debris.textures, "debris texture paths (vacuity guard)").toHaveLength(
    6,
  );
  expect(debris.particles, "particle texture paths (vacuity guard)").toEqual([
    "/textures/oolite-particle-cloud2.png",
    "/textures/oolite-particle-flash.png",
    // Phase 32 plan 32-01 compiled the two fragment explosion settings.
    "/textures/oolite-particle-fragments.png",
    "/textures/oolite-particle-fragments2.png",
  ]);
  expect(
    requested.filter((path) => debrisPaths.has(path)),
    "debris models, debris textures and particle textures requested on a cold start",
  ).toEqual([]);
  // Phase 34 D-14 (plan 34-13): no missile model, missile texture or exhaust
  // texture in the request log, and the first-load models reference none.
  const missilePaths = missileAssetPaths();
  expect(
    missilePaths.filter((path) => firstLoadTextures.has(path)),
    "missile textures and the exhaust texture referenced by a first-load model",
  ).toEqual([]);
  expect(
    requested.filter((path) => missilePaths.includes(path)),
    "missile models, missile textures and the exhaust texture requested on a traffic-off cold start (D-14: none)",
  ).toEqual([]);
  // The debris and explosion catalogues load with traffic on only (plan 16-06),
  // and so do the missile records and hulls (plan 35-06, D-14).
  expect(
    requested.filter((path) =>
      /\/assets\/(ships-debris|explosions|ships-missiles|ships-missile-hulls)-[^/]+\.js$/.test(
        path,
      ),
    ),
    "the debris, explosion and missile chunks requested by a traffic-off cold start",
  ).toEqual([]);
  // The hull chunk (plan 13-11, D-01) joins the boot load only with traffic on:
  // a traffic-off session never fetches it.
  expect(
    requested.filter((path) => /\/assets\/ships-hulls-[^/]+\.js$/.test(path)),
    "the lazy hull chunk requested by a traffic-off cold start",
  ).toEqual([]);
  // Phase 22.1 (plan 22.1-12): no Dodecahedron or Icosahedron model or texture
  // anywhere in the request log, the 30 settled in-flight frames included: the
  // station model load starts only for a countdown or a Continue (plan
  // 22.1-11), so a Lave cold start never fetches another kind.
  const otherStations = otherStationAssetPaths();
  expect(
    otherStations.glbs,
    "other station GLB paths (vacuity guard)",
  ).toHaveLength(STATION_KINDS.length - 1);
  expect(
    otherStations.textures.length,
    "other station texture paths (vacuity guard)",
  ).toBeGreaterThanOrEqual(otherStations.glbs.length);
  const otherStationPaths = new Set(
    [...otherStations.glbs, ...otherStations.textures].filter(
      (path) => !firstLoadTextures.has(path),
    ),
  );
  expect(
    requested.filter((path) => otherStationPaths.has(path)),
    "Dodecahedron and Icosahedron models and textures requested on a Lave cold start (none, not even after the first in-flight frame)",
  ).toEqual([]);
  expect(total, "first-load bytes").toBeGreaterThan(0);
  expect(total, "first-load bytes ceiling").toBeLessThanOrEqual(
    FIRST_LOAD_BYTES_CEILING,
  );
});
