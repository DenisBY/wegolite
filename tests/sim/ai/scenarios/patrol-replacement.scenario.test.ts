// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The main station replaces its lost patrol in a stepped world (Phase 26, plan
 * 26-11, AI-13, WORLD-19; `oolite-stationAI.js:31-73`,
 * `behaviourStationLaunchPatrol`, `oolite-priorityai.js:3851-3878`,
 * `launchPatrol`, `StationEntity.m:1665-1712`, pin 7437f22).
 *
 * The world is the Node twin of a Lave session (`tests/helpers/ai-world.ts`)
 * with its pirates removed, so nothing disturbs the station. How the station
 * wakes: the populate armed its first evaluation within the world's first
 * second, as `setPriorities` does at the script's start, and each calm
 * evaluation sets the next one 60 s later. No test here sends the station an
 * event or sets its wake: the patrol dies through the production kill path
 * (`killShip`), which tells only the killer, and here there is none.
 *
 * The expected outcomes are Oolite's rules, not a run of this port.
 */

import { describe, expect, it } from "vitest";

import { createSystemPopulate } from "../../../../src/app/session/traffic.js";
import {
  TICKS_PER_SECOND,
  wakeTickAfter,
} from "../../../../src/sim/ai/time.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import { add, vec } from "../../../../src/sim/math.js";
import { createRngState, forkSeed, rngNext } from "../../../../src/sim/rng.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  STATION_GROUP_ID,
} from "../../../../src/sim/world/ids.js";
import { killShip } from "../../../../src/sim/world/kill.js";
import { STATION_PATROL_ROLE } from "../../../../src/sim/world/population/police.js";
import { serializeStation } from "../../../../src/sim/world/serialize.js";
import { createWorld } from "../../../../src/sim/world/world.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  committedAiTrafficContent,
  galaxy0,
  removePirateShips,
  treeOf,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";

/** The calm entries' `reconsider` (`oolite-stationAI.js:61`, `:66`, `:71`), in seconds. */
const CALM_SECONDS = 60;

/** How long a queued launch may wait for the dock: the 6 s block and a busy slot. */
const LAUNCH_SECONDS = 30;

const TIMEOUT_MS = 120_000;

const WORLD_SEED = 0x1234abcd;

describe("the station's first evaluation (setPriorities without a delay, oolite-priorityai.js:567-579)", () => {
  it.each([1, 2, 7])(
    "should be armed at the world's creation within its first second, at the tick the world seed draws (epoch %i)",
    (epoch) => {
      // Act
      const first = armedWake(epoch);
      const again = armedWake(epoch);

      // Assert: `Math.random()` seconds, from a stream of its own.
      expect(first.wakeAt).toBe(startTick(first.worldSeed));
      expect(first.wakeAt).toBeGreaterThanOrEqual(1);
      expect(first.wakeAt).toBeLessThanOrEqual(TICKS_PER_SECOND);
      expect(again).toEqual(first);
    },
  );

  it("should show in the station line of a world populated with the AI, as its only change", () => {
    // Act
    const world = populatedWorld(true);

    // Assert
    expect(serializeStation(world.station)).toBe(
      `station:1,0,;wake:${String(startTick(WORLD_SEED))}`,
    );
  });

  it("should not be armed in a world populated without the AI table, nor in an unpopulated one", () => {
    // Act
    const inert = populatedWorld(false);
    const empty = createWorld(WORLD_SEED);

    // Assert: their station line is as it was without the start.
    expect(inert.store.live.length).toBeGreaterThan(0);
    for (const world of [inert, empty]) {
      expect(world.station.wakeAt).toBeUndefined();
      expect(serializeStation(world.station)).toBe("station:1,0,");
    }
  });

  it(
    "should run at that tick or the world's first step, then every 60 s at calm with no event",
    () => {
      // Arrange
      const twin = quietTwin();
      const armed = twin.world.station.wakeAt ?? 0;
      const first = Math.max(armed, twin.state.tick + 1);
      const evaluations: number[] = [];

      // Act: past the third evaluation.
      let wake = twin.world.station.wakeAt;
      for (let i = 0; i < 2.5 * CALM_SECONDS * TICKS_PER_SECOND; i += 1) {
        twin.step();
        if (twin.world.station.wakeAt === wake) continue;
        evaluations.push(twin.state.tick);
        wake = twin.world.station.wakeAt;
      }

      // Assert
      const second = wakeTickAfter(first, CALM_SECONDS);
      const third = wakeTickAfter(second, CALM_SECONDS);
      expect(evaluations).toEqual([first, second, third]);
    },
    TIMEOUT_MS,
  );
});

describe("the replacement of a lost patrol (behaviourStationLaunchPatrol, oolite-priorityai.js:3851-3878)", () => {
  it(
    "should queue one patrol at the first calm evaluation after the loss and launch it, one at a time",
    () => {
      // Arrange: the station was armed at the creation and has evaluated
      // once; its populated patrol lives.
      const twin = quietTwin();
      const armed = twin.world.station.wakeAt;
      expect(armed).toBeDefined();
      expect(armed).toBeGreaterThanOrEqual(1);
      expect(armed).toBeLessThanOrEqual(TICKS_PER_SECOND);
      const lost = patrolsOf(twin.world);
      expect(lost).toHaveLength(1);
      stepThroughEvaluation(twin);
      expect(twin.world.station.launched).toBe(0);
      const evaluated = twin.state.tick;
      stepTicks(twin, 10 * TICKS_PER_SECOND);

      // Act: the patrol dies; nobody tells the station.
      const events: SimEvent[] = [];
      for (const ship of lost) killShip(twin.world, ship.id, NO_ENTITY, events);
      const due = wakeTickAfter(evaluated, CALM_SECONDS);
      while (twin.state.tick < due - 1) twin.step();
      const before = twin.world.station.launched;
      twin.step();

      // Assert: counted as it is queued, at the station's own next evaluation.
      expect(events).toContainEqual(
        expect.objectContaining({ kind: "shipDestroyed", id: lost[0]?.id }),
      );
      expect(before).toBe(0);
      expect(twin.state.tick).toBe(due);
      expect(twin.world.station.launched).toBe(1);

      // Act
      const patrol = stepToPatrol(twin);

      // Assert: launchPatrol's ship (StationEntity.m:1695-1705).
      expect(patrol.scanClass).toBe("CLASS_POLICE");
      expect(patrol.bounty).toBe(0);
      expect(patrol.ownerId).toBe(NO_ENTITY);
      expect(patrol.nav.targetId).toBe(NO_ENTITY);
      expect(treeOf(patrol)).toBe("police-station-patrol");

      // Act and Assert: two more evaluations launch no second one.
      stepThroughEvaluation(twin);
      stepThroughEvaluation(twin);
      expect(patrolsOf(twin.world).map(({ id }) => id)).toEqual([patrol.id]);
      expect(twin.world.station.launched).toBe(1);
      expect(twin.world.station.pending).toBeUndefined();
    },
    TIMEOUT_MS,
  );
});

// Helpers

/** The tick of the first evaluation of a world of `worldSeed` populated at tick 0. */
function startTick(worldSeed: number): number {
  const stream = createRngState(
    forkSeed(worldSeed, MAIN_STATION_ID, "stationstart"),
  );
  return wakeTickAfter(0, rngNext(stream));
}

/** The wake the populate armed in the live world of `epoch`, before its first step. */
function armedWake(epoch: number): {
  readonly worldSeed: number;
  readonly wakeAt: number | undefined;
} {
  let armed: { worldSeed: number; wakeAt: number | undefined } | undefined;
  aiWorldTwin({
    epoch,
    arrange: (world) => {
      armed = { worldSeed: world.worldSeed, wakeAt: world.station.wakeAt };
    },
  });
  if (armed === undefined) throw new Error("the twin began no world");
  return armed;
}

/** A Lave world the session's populate filled, with the AI flag on or off. */
function populatedWorld(ai: boolean): World {
  const { system, layout } = laveFixture();
  const world = createWorld(WORLD_SEED);
  const populate = createSystemPopulate(
    committedAiTrafficContent,
    () => layout,
    () => system,
    galaxy0,
    () => ai,
  );
  populate(world, { traffic: true });
  return world;
}

/** The populated Lave twin without pirates, the player at rest 40 km off the station. */
function quietTwin(): AiWorldTwin {
  const twin = aiWorldTwin({
    arrange: (world) => {
      removePirateShips(world);
    },
  });
  twin.state.speed = 0;
  twin.state.dockArmed = true; // clear of the dock it launched from
  twin.state.position = add(twin.layout.station.position, vec(40_000, 0, 0));
  return twin;
}

/** The live ships of the station's group with the patrol role. */
function patrolsOf(world: World): Entity[] {
  return world.store.live.filter(
    (ship) =>
      !ship.dead &&
      ship.groupId === STATION_GROUP_ID &&
      ship.role === STATION_PATROL_ROLE,
  );
}

/** Step the twin idle `ticks` times. */
function stepTicks(twin: AiWorldTwin, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) twin.step();
}

/** Step the twin idle until the station's next evaluation has run. */
function stepThroughEvaluation(twin: AiWorldTwin): void {
  const wake = twin.world.station.wakeAt;
  if (wake === undefined) throw new Error("the station has no evaluation due");
  do {
    twin.step();
  } while (twin.state.tick < wake);
}

/** Step the twin idle until a patrol flies, at most `LAUNCH_SECONDS`; the patrol. */
function stepToPatrol(twin: AiWorldTwin): Entity {
  for (let i = 0; i <= LAUNCH_SECONDS * TICKS_PER_SECOND; i += 1) {
    const patrol = patrolsOf(twin.world)[0];
    if (patrol !== undefined) return patrol;
    twin.step();
  }
  throw new Error("no patrol launched");
}
