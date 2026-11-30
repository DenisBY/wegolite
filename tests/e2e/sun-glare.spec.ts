// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's direct-vision sun glare in the browser (Phase 22.3 plan 16,
 * WORLD-28; FIDELITY E-245).
 *
 * The spec reads `world.sunGlare`, the glare overlay's current alpha (the
 * value the next drawn frame uses, 0 while hidden), at the poses of the owner's
 * Oolite measurement: the viewpoint 10 sun radii from Lave's sun on the
 * sun-to-planet line, the view pitched about the camera's right axis from the
 * sun-centred view so the sun sits 0, 15 or 120 degrees above the view centre
 * and the planet below. The console guard proves the overlay's shader
 * compiles. Evidence is the probe only (D-08): no screenshot, no pixel read.
 *
 * Expected alphas are the formula's at filter 0.97 and exact angles, worked by
 * hand (plan 22.3-16): 0.03 x 0.0085 = 2.550000e-4 centred, the cubed ramp
 * 0.3678644 x 2.550000e-4 = 9.380542e-5 at 15 degrees, 0 at 120 degrees.
 *
 * `waitForFrames`, `advance` and `launchInto` are copies of
 * `tests/e2e/statics.spec.ts`'s file-local helpers.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  add,
  cross,
  dot,
  normalizeVec,
  quat,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import { watchConsole } from "./helpers/guards.js";
import { waitForReady } from "./helpers/probe.js";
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

const CENTRED = 2.55e-4;
const FIFTEEN_DEGREES = 9.380542e-5;

const { layout } = laveFixture();
const SUN = layout.sun.position;
const R = layout.sun.radius;
const OUTWARD = normalizeVec(sub(layout.planet.position, SUN));
/** The viewpoint of the owner's measurement: 10 sun radii out, the planet behind. */
const EYE = add(SUN, scale(OUTWARD, 10 * R));

test.setTimeout(240_000);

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

/** Boot `url`, start a new game, launch and fly the launch handover out. */
async function launchInto(page: Page): Promise<void> {
  await page.click('button[data-action="launch"]');
  // One frame after the click, so the launch command is queued before stepping.
  await waitForFrames(page, 1);
  await advance(page, 1);
  await advance(page, LAUNCH_TICKS);
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: SLOW },
  );
}

/**
 * The quaternion whose rotation has the columns `right`, `up` and `back`
 * (local +X, +Y and +Z): Wegolite's ship looks along local -Z with local +Y
 * up (`src/render/sync.ts`), so `back` is minus the forward.
 */
function quatFromBasis(right: Vec3, up: Vec3, back: Vec3): Quat {
  const [m00, m01, m02] = [right.x, up.x, back.x];
  const [m10, m11, m12] = [right.y, up.y, back.y];
  const [m20, m21, m22] = [right.z, up.z, back.z];
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return quat(0.25 / s, (m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s);
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return quat((m21 - m12) / s, 0.25 * s, (m01 + m10) / s, (m02 + m20) / s);
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return quat((m02 - m20) / s, (m01 + m10) / s, 0.25 * s, (m12 + m21) / s);
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return quat((m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, 0.25 * s);
}

function expectVecClose(actual: Vec3, expected: Vec3, label: string): void {
  for (const axis of ["x", "y", "z"] as const) {
    expect(
      Math.abs(actual[axis] - expected[axis]),
      `${label}.${axis}`,
    ).toBeLessThanOrEqual(1e-9);
  }
}

/**
 * The Oolite probe's pose at `degrees`: from the eye `eye` with the sun ahead,
 * pitched about the camera's right axis so the sun sits `degrees` above the
 * view centre and the planet below. `up0` is the unit vector perpendicular to
 * the sun line in the plane of the sun line and world +Y (+X when the sun line
 * is within 1e-6 of +Y or -Y). The roll is fixed by the full basis, never left
 * free as `quatFromUnitVectors` would leave it.
 */
function pitchedPose(
  eye: Vec3,
  degrees: number,
): { position: Vec3; orientation: Quat } {
  const toSun = normalizeVec(sub(SUN, eye));
  const reference =
    Math.abs(Math.abs(dot(toSun, vec(0, 1, 0))) - 1) < 1e-6
      ? vec(1, 0, 0)
      : vec(0, 1, 0);
  const up0 = normalizeVec(sub(reference, scale(toSun, dot(reference, toSun))));
  const a = (degrees * Math.PI) / 180;
  const forward = sub(scale(toSun, Math.cos(a)), scale(up0, Math.sin(a)));
  const up = add(scale(toSun, Math.sin(a)), scale(up0, Math.cos(a)));
  const right = cross(forward, up);
  const orientation = quatFromBasis(right, up, scale(forward, -1));
  // A mirrored or rolled basis cannot be seen in `world.sunGlare`: pin it here.
  expectVecClose(rotate(orientation, vec(0, 0, -1)), forward, "forward");
  expectVecClose(rotate(orientation, vec(0, 1, 0)), up, "up");
  return {
    position: sub(eye, rotate(orientation, FORE_VIEW_OFFSET)),
    orientation,
  };
}

/** Hold the ship still at `pose`, step one tick and read `world.sunGlare`. */
async function glareAt(
  page: Page,
  pose: { position: Vec3; orientation: Quat },
): Promise<number> {
  await page.evaluate(({ position, orientation }) => {
    const hook = window.__wegolite?.test;
    hook?.setSpeed(0);
    hook?.setOrientation(
      orientation.w,
      orientation.x,
      orientation.y,
      orientation.z,
    );
    hook?.setPosition(position.x, position.y, position.z);
  }, pose);
  await advance(page, 1);
  const glare = await page.evaluate(() => window.__wegolite?.world?.sunGlare);
  expect(typeof glare, "world.sunGlare is published").toBe("number");
  return glare ?? Number.NaN;
}

/**
 * A viewpoint `distance` from `body`'s centre on its far side from the sun,
 * turned off the sun-to-body line by `turn` radians (so no rounding on the
 * exact line decides it), and its control moved `sideways` across that line.
 */
function behind(
  body: Vec3,
  distance: number,
  turn: number,
  sideways: number,
): { shadow: Vec3; control: Vec3 } {
  const away = normalizeVec(sub(body, SUN));
  const across = normalizeVec(cross(away, vec(0, 1, 0)));
  const shadow = add(
    body,
    scale(
      add(scale(away, Math.cos(turn)), scale(across, Math.sin(turn))),
      distance,
    ),
  );
  return { shadow, control: add(shadow, scale(across, sideways)) };
}

/**
 * The shadow poses: 1.5 planet radii behind the planet, turned by 0.2 x the
 * planet's angular radius seen from there, its control 3 planet radii
 * sideways; 3 station radii behind the station, turned by 0.2 x the angular
 * radius of its 0.9 r disc, its control 3 station radii sideways.
 */
const SHADOW_POSES = (() => {
  const planet = behind(
    layout.planet.position,
    1.5 * layout.planet.radius,
    0.2 * Math.asin(1 / 1.5),
    3 * layout.planet.radius,
  );
  const station = behind(
    layout.station.position,
    3 * layout.station.radius,
    0.2 * Math.asin(0.9 / 3),
    3 * layout.station.radius,
  );
  return {
    planet: planet.shadow,
    planetControl: planet.control,
    station: station.shadow,
    stationControl: station.control,
  };
})();

function expectRelative(actual: number, expected: number, label: string): void {
  expect(
    Math.abs(actual - expected),
    `${label}: ${String(actual)} against ${String(expected)}`,
  ).toBeLessThanOrEqual(expected * 1e-3);
}

test("the glare follows Oolite's alpha toward the sun and is gone docked or looking away", async ({
  page,
}) => {
  const consoleProblems = watchConsole(page);
  await page.goto(NO_TRAFFIC_URL);
  await waitForReady(page);
  await startNewGame(page);
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "docked" &&
      window.__wegolite.sim !== undefined &&
      window.__wegolite.world !== undefined,
    undefined,
    { timeout: SLOW },
  );
  expect(
    await page.evaluate(() => window.__wegolite?.world?.sunGlare),
    "docked: Oolite shows a GUI screen and draws no glare",
  ).toBe(0);

  await launchInto(page);

  expectRelative(await glareAt(page, pitchedPose(EYE, 0)), CENTRED, "centred");
  expectRelative(
    await glareAt(page, pitchedPose(EYE, 15)),
    FIFTEEN_DEGREES,
    "15 degrees",
  );
  expect(await glareAt(page, pitchedPose(EYE, 120)), "120 degrees").toBe(0);

  // The planet's and the sunlit station's shadows (Oolite's
  // `lookingAtSunWithThresholdAngleCos` returns 0 first, `PlayerEntity.m:2282-2295`),
  // each with a control at the same distance off the shadow line.
  expect(
    await glareAt(page, pitchedPose(SHADOW_POSES.planet, 0)),
    "behind the planet",
  ).toBe(0);
  expect(
    await glareAt(page, pitchedPose(SHADOW_POSES.planetControl, 0)),
    "beside the planet",
  ).toBeGreaterThan(0);
  expect(
    await glareAt(page, pitchedPose(SHADOW_POSES.station, 0)),
    "behind the station",
  ).toBe(0);
  expect(
    await glareAt(page, pitchedPose(SHADOW_POSES.stationControl, 0)),
    "beside the station",
  ).toBeGreaterThan(0);

  // The console guard: no error (a shader compile error is one), no page
  // error and no warning from Wegolite or Three. `expectCleanRun` is not used:
  // its engine allowlist pins the ReadPixels stall hint to the bare origin,
  // and this spec runs under `?test=1&clock=manual`, where SwiftShader may
  // print that hint (it did on the remote at 06af8d04).
  expect(consoleProblems.errors, "console errors").toEqual([]);
  expect(consoleProblems.pageErrors, "uncaught page errors").toEqual([]);
  expect(
    consoleProblems.warnings.filter((entry) => /Wegolite|THREE\./.test(entry)),
    "warnings from Wegolite or Three",
  ).toEqual([]);
});
