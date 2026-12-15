// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's star glare in the browser (Phase 28 plan 28-08, WORLD-29;
 * FIDELITY E-407).
 *
 * The spec reads `world.starGlare`, the star-glare overlay's current alpha, at
 * Lave with the ship at rest, the camera's eye a set number of sun radii from
 * the sun's centre and the view straight away from the sun: the alpha falls
 * with distance and is 0 above the glare altitude (0.456 R over Lave's sun) and
 * docked. Evidence is the probe only (D-08): no image of the page is taken or
 * read.
 *
 * It also measures the overlay's one conditional draw call (D-10), between
 * 1.4 R and 1.5 R. Both eyes lie inside the sun mesh's bound (about 1.63 R and
 * 1.59 R), so the mesh is drawn at both, and the spec first shows that nothing
 * else changes its culling between them. The pose at 1.1 R is held to the frame
 * budgets.
 *
 * The eye ray runs from the sun's centre straight away from the planet, so the
 * sun lies between the eye and the rest of the system, all of it behind the
 * view.
 *
 * `waitForFrames`, `advance`, `launchInto` and the pose are the file-local
 * helpers of `tests/e2e/sun-glare.spec.ts`, with every wait timed.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  add,
  dot,
  length,
  normalizeVec,
  quat,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { viewTangents } from "../../src/render/viewport.js";
import { ATMOSPHERE_DEPTH } from "../../src/sim/world/atmosphere.js";
import {
  DRAW_CALL_BUDGET,
  TRIANGLE_BUDGET,
  withinBudget,
} from "./helpers/budgets.js";
import { watchConsole } from "./helpers/guards.js";
import { getProbe, waitForReady } from "./helpers/probe.js";
import { startNewGame } from "./helpers/title.js";
import { laveFixture } from "../helpers/lave.js";

/** A correctness bound, not a performance claim (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** Traffic off, manual clock: the default browser-test session. */
const NO_TRAFFIC_URL = "/?test=1&clock=manual";
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;
/** Oolite's forward view position (0, 7.25, 31) in Wegolite's frame (`src/render/sync.ts`). */
const FORE_VIEW_OFFSET = vec(0, 7.25, -31);
/** Wegolite's ship looks along its local -Z. */
const LOCAL_FORWARD = vec(0, 0, -1);

const { layout, system } = laveFixture();
const SUN = layout.sun.position;
const R = layout.sun.radius;
/** From the sun's centre straight away from the planet: eye ray and view axis. */
const EYE_RAY = normalizeVec(sub(SUN, layout.planet.position));

/** The distance each pose is built at, in sun radii. */
const POSE_RADII = {
  near110: 1.1,
  near120: 1.2,
  near130: 1.3,
  near140: 1.4,
  above150: 1.5,
  above300: 3,
} as const;
type PoseName = keyof typeof POSE_RADII;

/**
 * The eye distance each pose must prove, in sun radii. These are the claims of
 * D-07, written apart from `POSE_RADII` on purpose: a pose built at another
 * distance fails here although the ship sits where it was put.
 */
const EXPECTED_EYE_RADII: Readonly<Record<PoseName, number>> = Object.freeze({
  near110: 1.1,
  near120: 1.2,
  near130: 1.3,
  near140: 1.4,
  above150: 1.5,
  above300: 3,
});
/** How far a pose's real eye distance may lie from its target. */
const EYE_DISTANCE_TOLERANCE = 0.005;

const DEGREES = 180 / Math.PI;
/** How far every body must lie from the frustum's edge, in degrees. */
const CULLING_MARGIN = 5;
/**
 * The radius in metres that bounds each body as it is drawn: the planet with
 * its atmosphere shell (`system.radiusKm` x 10, the radius the layout hands the
 * scene, plus the shell's depth), and a generous 2 km for the rest.
 */
const BODY_BOUNDS = {
  planet: system.radiusKm * 10 + ATMOSPHERE_DEPTH,
  station: 2_000,
  navBuoy: 2_000,
  witchpoint: 2_000,
} as const;
type BodyName = keyof typeof BODY_BOUNDS;

test.setTimeout(240_000);

/** The longest run of each kind of wait, against its timeout. */
const slowestWaits = new Map<string, { ms: number; timeout: number }>();

async function timed(
  label: string,
  timeout: number,
  wait: () => Promise<unknown>,
): Promise<void> {
  const start = performance.now();
  await wait();
  const ms = performance.now() - start;
  if (ms >= (slowestWaits.get(label)?.ms ?? 0)) {
    slowestWaits.set(label, { ms, timeout });
  }
}

/** Wait until the session loop has run at least `count` more frames. */
async function waitForFrames(page: Page, count: number): Promise<void> {
  const start = await page.evaluate(() => window.__wegolite?.frames ?? 0);
  await timed("frames", SLOW, () =>
    page.waitForFunction(
      (target) => (window.__wegolite?.frames ?? 0) >= target,
      start + count,
      { timeout: SLOW },
    ),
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

/** Launch and fly the launch handover out. */
async function launchInto(page: Page): Promise<void> {
  await page.click('button[data-action="launch"]');
  // One frame after the click, so the launch command is queued before stepping.
  await waitForFrames(page, 1);
  await advance(page, 1);
  await advance(page, LAUNCH_TICKS);
  await timed("in flight", SLOW, () =>
    page.waitForFunction(
      () => window.__wegolite?.mode === "inFlight",
      undefined,
      { timeout: SLOW },
    ),
  );
}

/**
 * The half-angles in degrees of the largest cone inside the flight frustum and
 * of the smallest one around it.
 */
function frustumCones(aspect: number): { inner: number; outer: number } {
  const { x, y } = viewTangents(aspect, "flight");
  return {
    inner: Math.atan(Math.min(x, y)) * DEGREES,
    outer: Math.atan(Math.hypot(x, y)) * DEGREES,
  };
}

/** What the probe shows of the frame drawn at a pose. */
interface PoseReading {
  readonly starGlare: number;
  readonly sunGlare: number;
  readonly calls: number;
  readonly triangles: number;
  readonly stationFlashers: number;
  readonly npcFlashers: number;
  /** Where each body lies: wholly outside the frustum, wholly inside, or near its edge. */
  readonly culling: Readonly<Record<BodyName, "outside" | "inside" | "edge">>;
}

/** Where a body of radius `bound` at `body` lies for an eye looking along `axis`. */
function cullingOf(
  eye: Vec3,
  axis: Vec3,
  body: Vec3,
  bound: number,
  cones: { inner: number; outer: number },
): "outside" | "inside" | "edge" {
  const toBody = sub(body, eye);
  const cosine = Math.max(-1, Math.min(1, dot(axis, normalizeVec(toBody))));
  const offAxis = Math.acos(cosine) * DEGREES;
  const angularRadius = Math.asin(bound / length(toBody)) * DEGREES;
  if (offAxis > cones.outer + CULLING_MARGIN + angularRadius) return "outside";
  if (offAxis < cones.inner - CULLING_MARGIN - angularRadius) return "inside";
  return "edge";
}

/**
 * Hold the ship still with the eye at `pose` and the view along `EYE_RAY`, step
 * one tick, prove from the probe where the eye really is and where it looks,
 * and only then read the frame.
 */
async function readPose(page: Page, pose: PoseName): Promise<PoseReading> {
  const orientation = quatFromUnitVectors(LOCAL_FORWARD, EYE_RAY);
  const eyeTarget = add(SUN, scale(EYE_RAY, POSE_RADII[pose] * R));
  const position = sub(eyeTarget, rotate(orientation, FORE_VIEW_OFFSET));
  await page.evaluate(
    (set) => {
      const hook = window.__wegolite?.test;
      hook?.setSpeed(0);
      hook?.setOrientation(
        set.orientation.w,
        set.orientation.x,
        set.orientation.y,
        set.orientation.z,
      );
      hook?.setPosition(set.position.x, set.position.y, set.position.z);
    },
    { position, orientation },
  );
  await advance(page, 1);

  const probe = await getProbe(page);
  expect(probe.mode, `${pose}: in flight`).toBe("inFlight");
  const world = probe.world;
  if (world === undefined) throw new Error(`${pose}: no world in the probe`);
  const shipTurn = quat(...probe.orientation);
  const eye = add(vec(...probe.position), rotate(shipTurn, FORE_VIEW_OFFSET));
  const fromSun: Vec3 = sub(eye, vec(...world.sun));
  const target = EXPECTED_EYE_RADII[pose];
  expect(
    Math.abs(length(fromSun) / R - target),
    `${pose}: the eye is ${String(length(fromSun) / R)} sun radii out, not ${String(target)}`,
  ).toBeLessThanOrEqual(target * EYE_DISTANCE_TOLERANCE);
  const axis = rotate(shipTurn, LOCAL_FORWARD);
  expect(
    dot(axis, normalizeVec(fromSun)),
    `${pose}: the view looks straight away from the sun`,
  ).toBeGreaterThan(0.999999);

  const { aspect } = probe;
  if (aspect === undefined) throw new Error(`${pose}: no aspect in the probe`);
  const cones = frustumCones(aspect);
  const cull = (body: BodyName): ReturnType<typeof cullingOf> =>
    cullingOf(eye, axis, vec(...world[body]), BODY_BOUNDS[body], cones);
  return {
    starGlare: world.starGlare,
    sunGlare: world.sunGlare,
    calls: probe.calls,
    triangles: probe.triangles,
    stationFlashers: world.stationFlashers,
    npcFlashers: world.npcFlashers,
    culling: {
      planet: cull("planet"),
      station: cull("station"),
      navBuoy: cull("navBuoy"),
      witchpoint: cull("witchpoint"),
    },
  };
}

test("the star glare falls with the eye's distance, costs one draw call, and is gone above its altitude and docked", async ({
  page,
}) => {
  const consoleProblems = watchConsole(page);
  await page.goto(NO_TRAFFIC_URL);
  await timed("ready", 20_000, () => waitForReady(page));
  await startNewGame(page);
  await timed("docked", SLOW, () =>
    page.waitForFunction(
      () =>
        window.__wegolite?.mode === "docked" &&
        window.__wegolite.world !== undefined,
      undefined,
      { timeout: SLOW },
    ),
  );
  expect(
    (await getProbe(page)).world?.starGlare,
    "docked: Oolite shows a GUI screen and draws no glare",
  ).toBe(0);

  await launchInto(page);

  // At 1280x720 the frustum's smaller half-angle is the vertical one: 28.6
  // degrees, the half-width, read as a height would give wrong cones below.
  const aspect = (await getProbe(page)).aspect ?? Number.NaN;
  expect(aspect, "the 1280x720 page").toBeCloseTo(1280 / 720, 6);
  expect(
    Math.abs(frustumCones(aspect).inner - 17.05),
    "the inner cone's half-angle at 1280x720 is 17.05 degrees",
  ).toBeLessThanOrEqual(0.01);

  const near110 = await readPose(page, "near110");
  const near120 = await readPose(page, "near120");
  const near130 = await readPose(page, "near130");
  const near140 = await readPose(page, "near140");
  const above150 = await readPose(page, "above150");
  const above300 = await readPose(page, "above300");
  test.info().annotations.push({
    type: "star-glare-poses",
    description: Object.entries({
      near110,
      near120,
      near130,
      near140,
      above150,
      above300,
    })
      .map(
        ([pose, { starGlare, calls, triangles }]) =>
          `${pose} alpha ${starGlare.toExponential(4)}, ${String(calls)} calls, ${String(triangles)} triangles`,
      )
      .join("; "),
  });

  // D-07: above 0 inside the glare altitude, less with distance, 0 above it.
  expect(near120.starGlare, "1.2 R under 1.1 R").toBeLessThan(
    near110.starGlare,
  );
  expect(near130.starGlare, "1.3 R under 1.2 R").toBeLessThan(
    near120.starGlare,
  );
  expect(near140.starGlare, "1.4 R under 1.3 R").toBeLessThan(
    near130.starGlare,
  );
  expect(near140.starGlare, "1.4 R").toBeGreaterThan(0);
  expect(above150.starGlare, "1.5 R").toBe(0);
  expect(above300.starGlare, "3 R").toBe(0);

  // D-10: nothing but the star glare differs between 1.4 R and 1.5 R.
  expect(near140.sunGlare, "1.4 R: no direct-vision glare").toBe(0);
  expect(above150.sunGlare, "1.5 R: no direct-vision glare").toBe(0);
  expect(
    Object.values(near140.culling),
    "1.4 R: every body is clear of the frustum's edge",
  ).not.toContain("edge");
  expect(above150.culling, "1.5 R culls what 1.4 R culls").toEqual(
    near140.culling,
  );
  expect(above150.stationFlashers, "station flashers").toBe(
    near140.stationFlashers,
  );
  expect(above150.npcFlashers, "police lights").toBe(near140.npcFlashers);
  expect(
    near140.calls - above150.calls,
    `the star glare's one call: ${String(near140.calls)} at 1.4 R, ${String(above150.calls)} at 1.5 R`,
  ).toBe(1);

  // The closest pose keeps the frame budgets, the sun's own draws included.
  expect(
    withinBudget(near110.calls, DRAW_CALL_BUDGET),
    `1.1 R: ${String(near110.calls)} calls within the ${String(DRAW_CALL_BUDGET)}-call budget`,
  ).toBe(true);
  expect(
    withinBudget(near110.triangles, TRIANGLE_BUDGET),
    `1.1 R: ${String(near110.triangles)} triangles within the ${String(TRIANGLE_BUDGET)}-triangle budget`,
  ).toBe(true);

  test.info().annotations.push({
    type: "star-glare-waits",
    description: [...slowestWaits]
      .map(
        ([label, { ms, timeout }]) =>
          `${label} ${ms.toFixed(0)} of ${String(timeout)} ms`,
      )
      .join(", "),
  });

  // The console guard of `sun-glare.spec.ts`, for the reason given there.
  expect(consoleProblems.errors, "console errors").toEqual([]);
  expect(consoleProblems.pageErrors, "uncaught page errors").toEqual([]);
  expect(
    consoleProblems.warnings.filter((entry) => /Wegolite|THREE\./.test(entry)),
    "warnings from Wegolite or Three",
  ).toEqual([]);
});
