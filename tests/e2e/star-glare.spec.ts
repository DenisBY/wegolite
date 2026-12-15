// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's star glare in the browser (Phase 28 plan 28-08, WORLD-29;
 * FIDELITY E-407).
 *
 * The spec reads `world.starGlare`, the star-glare overlay's current alpha, at
 * Lave with the ship at rest, the camera's eye a set number of sun radii from
 * the sun's centre and the view straight away from the sun. Evidence is the
 * probe only (D-08): no image of the page is taken or read.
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

const { layout } = laveFixture();
const SUN = layout.sun.position;
const R = layout.sun.radius;
/** From the sun's centre straight away from the planet: eye ray and view axis. */
const EYE_RAY = normalizeVec(sub(SUN, layout.planet.position));

/** The distance each pose is built at, in sun radii. */
const POSE_RADII = { near110: 1.1 } as const;
type PoseName = keyof typeof POSE_RADII;

/**
 * The eye distance each pose must prove, in sun radii. These are the claims of
 * D-07, written apart from `POSE_RADII` on purpose: a pose built at another
 * distance fails here although the ship sits where it was put.
 */
const EXPECTED_EYE_RADII: Readonly<Record<PoseName, number>> = Object.freeze({
  near110: 1.1,
});
/** How far a pose's real eye distance may lie from its target. */
const EYE_DISTANCE_TOLERANCE = 0.005;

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

/** What the probe shows of the frame drawn at a pose. */
interface PoseReading {
  readonly starGlare: number;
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
  expect(
    dot(rotate(shipTurn, LOCAL_FORWARD), normalizeVec(fromSun)),
    `${pose}: the view looks straight away from the sun`,
  ).toBeGreaterThan(0.999999);

  return { starGlare: world.starGlare };
}

test("the star glare washes over the view close to the sun and is gone docked", async ({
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

  const near110 = await readPose(page, "near110");
  expect(near110.starGlare, "1.1 sun radii").toBeGreaterThan(0);

  test.info().annotations.push({
    type: "star-glare-alpha",
    description: `near110 ${near110.starGlare.toExponential(4)}`,
  });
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
