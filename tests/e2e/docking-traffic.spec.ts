// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The station as a collider, in a traffic-on browser session (Phase 22.2,
 * plan 22.2-08; DOCK-09, D-04, D-06a, Pitfall 2).
 *
 * Every deployed bundle has NPC traffic on, so the station's and the player's
 * hulls are loaded and the player's station contact is the collision stage's
 * (`collideWithShip` with the station's mass), as in Oolite. The browser-test
 * bundle defaults traffic off, so `docking.spec.ts` and the launch specs meet
 * only the box fallback. This spec opts in by URL (`?test=1&traffic=1&clock=
 * manual`, the opt-in of `statics.spec.ts`) and shows two things the players
 * meet:
 *
 * 1. A clean manual dock at Lave's Coriolis costs nothing: no shield or energy
 *    is lost to the station on the way in, and no bounce or scrape is counted.
 * 2. A ram of the station's hull side at 3 m/s costs the forward shield (the
 *    ram damage `m_station x v^2 / 5e7`, about 93 of the 128 points), throws
 *    the ship away from the station, leaves the energy bank alone, and is no
 *    game over (the lethal closing speed at the Coriolis is 6.10 m/s). With
 *    the box fallback the same contact would be a bounce and no damage, so the
 *    shield drop is also the proof that the hull path answers.
 *
 * The poses are derived independently of the simulation: the dock frame from
 * the probe's published station and planet positions (as `docking.spec.ts`
 * does), the hull-side direction from the probe's published station
 * orientation (the port's right axis). The one measured literal is
 * `HULL_SIDE_CONTACT`, the distance from the station's centre at which the
 * player's hull first touches the Coriolis' octree along that direction, taken
 * from the stage's own contact test at station angle 0 (22.2-08 scratch
 * measurement); the spec places the ship `RAM_RUN_UP` metres outside it and
 * lets the contact happen where it happens.
 *
 * The manual clock steps the simulation only when the spec asks. Evidence is
 * the probe (`window.__wegolite`) and the console guards; no screenshot and no
 * pixel is read (PROJECT.md D-08). The hook taints the session, so nothing is
 * saved.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  add,
  axisAngle,
  length,
  mul,
  normalize,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import { getProbe, waitForReady } from "./helpers/probe.js";
import { HULL_SIDE_CONTACT, RAM_RUN_UP } from "./helpers/ram-contact.js";
import { startNewGame } from "./helpers/title.js";

/** A correctness bound for a probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** Traffic on, manual clock: the station and player hulls load only with traffic on. */
const TRAFFIC_URL = "/?test=1&traffic=1&clock=manual";
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;

/** The authored Coriolis dock subentity offset (`shipdata.plist`). */
const DOCK_OFFSET = 500.2561;
/** The committed Cobra's forward-most local Z (min.z). */
const COBRA_NOSE_Z = -43.4655;
/** The Lave Coriolis' published position, checked before any pose uses it. */
const LAVE_STATION = vec(-49474.32, 60752.16, -427652.4);
/** How far the published station may differ from the literal above, in m. */
const LAYOUT_TOLERANCE = 1;

/** The forward shield and the energy bank of a fresh Cobra (`probe.combat`). */
const FORWARD_SHIELD = 128;
const ENERGY_BANK = 256;

/** The clean entry: nose this far outside the mouth, at the speed a pilot flies. */
const ENTRY_OUTSIDE = 15;
const ENTRY_SPEED = 30;
/** Ticks per read of the probe during the entry (the station rolls 0.3 degrees a tick). */
const ENTRY_CHUNK_TICKS = 4;
/** The entry takes about 3 s (356 ticks measured); this bounds the loop, never asserts a time. */
const ENTRY_BOUND_TICKS = 1200;

/**
 * The ram starts `RAM_RUN_UP` metres outside `HULL_SIDE_CONTACT` (both from
 * `./helpers/ram-contact.ts`, where a unit test pins the contact distance to
 * the hull data) and closes at `RAM_SPEED`.
 */
const RAM_SPEED = 3;
const RAM_CHUNK_TICKS = 20;
/** The run-up takes about 3 s; this bounds the loop. */
const RAM_BOUND_TICKS = 1200;
/** After the first hit: the ticks the rebound is observed for. */
const REBOUND_TICKS = 120;
/** The rebound must carry the ship at least this far further out, in m. */
const REBOUND_MIN_GAIN = 100;

// CI (no GPU, SwiftShader, the HDR output route since Phase 22.3) ran the
// traffic dock in 3.2 min and once past 4 min on the 0.9.0 push (run
// 46686714324), against 1.5 min on the remote machine: above the owner's 60 %
// rule (.planning/todos/pending/2026-11-16-ci-e2e-timeout-margins.md) of the
// former 240 s, so the budget was raised to 480 s. Run 50973063191 took 5.9 min
// (74 % of that) on a slower runner, so it is 720 s now (49 %).
test.setTimeout(720_000);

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

/** Step `n` manual ticks, then let two frames publish the probe. */
async function advance(page: Page, n: number): Promise<void> {
  await page.evaluate(
    (count) => window.__wegolite?.test?.advanceTicks(count),
    n,
  );
  await waitForFrames(page, 2);
}

/** Boot the traffic-on session, start a new game, launch and fly the launch out. */
async function launchInto(page: Page): Promise<void> {
  await page.goto(TRAFFIC_URL);
  await waitForReady(page);
  await startNewGame(page);
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "docked" &&
      window.__wegolite.sim !== undefined,
    undefined,
    { timeout: SLOW },
  );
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

/** The station frame as the probe publishes it, with the roll phase zeroed. */
interface StationFrame {
  readonly station: Vec3;
  /** The dock axis, outward, toward the planet. */
  readonly k: Vec3;
  /** The port's right axis: the hull side, away from the dock axis. */
  readonly i: Vec3;
  readonly qPort: Quat;
}

async function placeStationAtAngleZero(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hook = window.__wegolite?.test;
    if (hook === undefined) throw new Error("the ?test=1 hook is missing");
    hook.setStationAngle(0);
  });
  await advance(page, 1);
}

/** Read the station frame after the roll phase was zeroed and a tick published it. */
async function readStationFrame(page: Page): Promise<StationFrame> {
  const probe = await getProbe(page);
  const world = probe.world;
  if (world === undefined) {
    throw new Error("the probe has no station/planet world positions");
  }
  const station = vec(world.station[0], world.station[1], world.station[2]);
  expect(
    length(sub(station, LAVE_STATION)),
    "the published station is the Lave Coriolis",
  ).toBeLessThan(LAYOUT_TOLERANCE);
  expect(world.stationKind, "Lave's station is a Coriolis").toBe("coriolis");
  const planet = vec(world.planet[0], world.planet[1], world.planet[2]);
  // The dock axis from the published positions, as docking.spec.ts derives it.
  const k = normalizeVec(sub(planet, station));
  const qPort = quatFromUnitVectors(vec(0, 0, -1), k);
  // The hull side from the published orientation: the port's right axis.
  const [w, x, y, z] = world.stationOrientation;
  const i = rotate(normalize({ w, x, y, z }), vec(1, 0, 0));
  return { station, k, i, qPort };
}

/** Place the ship through the hook; the roll phase stays at 0. */
async function place(
  page: Page,
  position: Vec3,
  orientation: Quat,
  speed: number,
): Promise<void> {
  await page.evaluate(
    (pose: { position: number[]; orientation: number[]; speed: number }) => {
      const hook = window.__wegolite?.test;
      if (hook === undefined) throw new Error("the ?test=1 hook is missing");
      hook.setStationAngle(0);
      hook.setOrientation(
        pose.orientation[0] ?? 0,
        pose.orientation[1] ?? 0,
        pose.orientation[2] ?? 0,
        pose.orientation[3] ?? 0,
      );
      hook.setPosition(
        pose.position[0] ?? 0,
        pose.position[1] ?? 0,
        pose.position[2] ?? 0,
      );
      hook.setSpeed(pose.speed);
    },
    {
      position: [position.x, position.y, position.z],
      orientation: [orientation.w, orientation.x, orientation.y, orientation.z],
      speed,
    },
  );
}

/** Zero the roll phase, then step `n` ticks, so the slot stays where the pose was derived. */
async function advanceAtAngleZero(page: Page, n: number): Promise<void> {
  await page.evaluate((count) => {
    const hook = window.__wegolite?.test;
    if (hook === undefined) throw new Error("the ?test=1 hook is missing");
    hook.setStationAngle(0);
    hook.advanceTicks(count);
  }, n);
  await waitForFrames(page, 2);
}

interface CombatReading {
  readonly fwd: number;
  readonly aft: number;
  readonly energy: number;
}

async function readCombat(page: Page): Promise<CombatReading> {
  const combat = (await getProbe(page)).combat;
  if (combat === undefined) throw new Error("the probe has no combat state");
  return {
    fwd: combat.fwdShield,
    aft: combat.aftShield,
    energy: combat.energy,
  };
}

test("a clean manual dock at the Coriolis costs no shield and no energy, with traffic on", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await launchInto(page);
  await placeStationAtAngleZero(page);
  const frame = await readStationFrame(page);

  const before = await readCombat(page);
  expect(before, "a fresh launch has full shields and energy").toEqual({
    fwd: FORWARD_SHIELD,
    aft: FORWARD_SHIELD,
    energy: ENERGY_BANK,
  });
  const dockBefore = (await getProbe(page)).dock;

  // The matched pose of docking.spec.ts, nose ENTRY_OUTSIDE metres outside the
  // mouth, flying in at ENTRY_SPEED. The station's roll phase is zeroed before
  // every chunk, so the slot stays where the pose was derived.
  const mouth = add(frame.station, scale(frame.k, DOCK_OFFSET));
  const matched = normalize(axisAngle(1, 1, 0, Math.PI));
  const orientation = normalize(mul(frame.qPort, matched));
  const position = add(mouth, scale(frame.k, -COBRA_NOSE_Z + ENTRY_OUTSIDE));
  await place(page, position, orientation, ENTRY_SPEED);

  let samples = 0;
  for (let ticks = 0; ticks < ENTRY_BOUND_TICKS; ticks += ENTRY_CHUNK_TICKS) {
    await advanceAtAngleZero(page, ENTRY_CHUNK_TICKS);
    const probe = await getProbe(page);
    if (probe.mode === "docked") break;
    // Every sample on the way in: the station has cost nothing so far.
    expect(await readCombat(page), "no loss on the way in").toEqual(before);
    expect(probe.dock?.bounceCount).toBe(dockBefore?.bounceCount);
    samples += 1;
  }

  const docked = await getProbe(page);
  expect(docked.mode, "the clean entry docked").toBe("docked");
  await expect(page.locator("#docked")).toBeVisible();
  expect(docked.dock?.dockCount).toBe(1);
  expect(docked.dock?.outcome).toBe("docked");
  expect(docked.dock?.bounceCount).toBe(dockBefore?.bounceCount);
  expect(docked.dock?.scrapeCount).toBe(dockBefore?.scrapeCount);
  expect(docked.death, "no game over").toBeUndefined();
  expect(docked.test?.tainted).toBe(true);
  console.log(
    `clean-dock: docked after ${samples + 1} reads of ${ENTRY_CHUNK_TICKS} ticks, shields ${before.fwd}/${before.aft}, energy ${before.energy}`,
  );
  expect(errors).toEqual([]);
});

test("a 3 m/s ram of the Coriolis hull costs forward shield and throws the ship away, with traffic on", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await launchInto(page);
  await placeStationAtAngleZero(page);
  const frame = await readStationFrame(page);

  const before = await readCombat(page);
  expect(before, "a fresh launch has full shields and energy").toEqual({
    fwd: FORWARD_SHIELD,
    aft: FORWARD_SHIELD,
    energy: ENERGY_BANK,
  });
  const bouncesBefore = (await getProbe(page)).dock?.bounceCount;

  // On the hull side, nose to the station's centre, RAM_RUN_UP metres outside
  // the first contact, flying at RAM_SPEED (the engine holds it with no input).
  const position = add(
    frame.station,
    scale(frame.i, HULL_SIDE_CONTACT + RAM_RUN_UP),
  );
  const orientation = quatFromUnitVectors(vec(0, 0, -1), scale(frame.i, -1));
  await place(page, position, orientation, RAM_SPEED);

  const distanceFromStation = async (): Promise<number> => {
    const at = (await getProbe(page)).position;
    return length(sub(vec(at[0], at[1], at[2]), frame.station));
  };
  const startDistance = await distanceFromStation();
  expect(startDistance, "the ram starts outside the hull").toBeGreaterThan(
    HULL_SIDE_CONTACT,
  );

  // Fly in until the forward shield drops.
  let hit: CombatReading | undefined;
  for (let ticks = 0; ticks < RAM_BOUND_TICKS; ticks += RAM_CHUNK_TICKS) {
    await advanceAtAngleZero(page, RAM_CHUNK_TICKS);
    const reading = await readCombat(page);
    if (reading.fwd < before.fwd) {
      hit = reading;
      break;
    }
  }
  expect(hit, "the ram cost forward shield").toBeDefined();
  if (hit === undefined) return;

  const afterHit = await getProbe(page);
  const shieldLost = before.fwd - hit.fwd;
  expect(shieldLost).toBeGreaterThan(0);
  expect(hit.fwd, "the ship survived the hit").toBeGreaterThan(0);
  expect(hit.energy, "3 m/s is absorbed by the shield, not the energy").toBe(
    before.energy,
  );
  expect(hit.aft, "the aft shield is untouched").toBe(before.aft);
  expect(afterHit.mode, "no game over").toBe("inFlight");
  expect(afterHit.death, "no death latch").toBeUndefined();
  await expect(page.locator("#game-over")).toBeHidden();
  expect(
    afterHit.dock?.bounceCount,
    "no box bounce: the hull path answered",
  ).toBe(bouncesBefore);

  // The rebound: the ship leaves the station.
  const distanceAtHit = await distanceFromStation();
  await advanceAtAngleZero(page, REBOUND_TICKS);
  const distanceAfter = await distanceFromStation();
  const after = await getProbe(page);
  const finalCombat = await readCombat(page);
  console.log(
    `ram: forward shield ${before.fwd} -> ${hit.fwd} (lost ${shieldLost.toFixed(2)}), energy ${hit.energy}; distance ${startDistance.toFixed(1)} -> ${distanceAtHit.toFixed(1)} at the hit -> ${distanceAfter.toFixed(1)} after ${REBOUND_TICKS} ticks (gain ${(distanceAfter - distanceAtHit).toFixed(1)}); final shield ${finalCombat.fwd}, energy ${finalCombat.energy}`,
  );
  expect(
    distanceAfter - distanceAtHit,
    "the rebound carries the ship away from the station",
  ).toBeGreaterThan(REBOUND_MIN_GAIN);
  expect(after.mode).toBe("inFlight");
  expect(after.death).toBeUndefined();
  expect(after.test?.tainted).toBe(true);
  expect(errors).toEqual([]);
});
