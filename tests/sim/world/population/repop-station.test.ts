// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator's outgoing traffic through the main station's launch queue
 * (Phase 26, plan 26-09, WORLD-19 criterion 1, D-01).
 *
 * The rules are Oolite's: `launchIndependentShip` (`StationEntity.m:
 * 1225-1295`) queues the ship without priority, so at the back
 * (`DockEntity.m:785-802`), and its escorts behind it, because it is docked
 * while they are set up (`ShipEntity.m:1751-1752`); the dock then releases one
 * ship at a time, 6 s apart (`DockEntity.m:846`).
 */

import { describe, expect, it } from "vitest";

import { marketSeedForSystem } from "../../../../src/sim/economy/market.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../../src/sim/flight/controller.js";
import type { FlightState } from "../../../../src/sim/flight/state.js";
import {
  add,
  identity,
  quatFromUnitVectors,
  vec,
} from "../../../../src/sim/math.js";
import type { RepopulationFacts } from "../../../../src/sim/npc/stats.js";
import { worldSeedFor } from "../../../../src/sim/rng.js";
import { stepSim } from "../../../../src/sim/sim.js";
import { DT } from "../../../../src/sim/time.js";
import { NO_ENTITY, PLAYER_ID } from "../../../../src/sim/world/ids.js";
import {
  LAUNCH_DELAY_TICKS,
  MAX_UINT32,
  REPOPULATION_ENTITY_LIMIT,
} from "../../../../src/sim/world/limits.js";
import type { PlannedPopShip } from "../../../../src/sim/world/population/groups.js";
import { repopDraws } from "../../../../src/sim/world/population/repop-streams.js";
import { buildFreighter } from "../../../../src/sim/world/population/traders.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../../src/sim/world/snapshot.js";
import {
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../../src/sim/world/world.js";
import type { StationPending, World } from "../../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";
import { factsForcing, fireOnce, forced } from "../../../helpers/repop-fire.js";
import type { Forced } from "../../../helpers/repop-fire.js";

const { system } = laveFixture();

/** The outgoing freighter gate. */
const FREIGHTERS: Forced = { outgoing: ["traderFreighters"] };
const FREIGHTER_GATE = 15;

/** The longest a queue of a few ships takes to leave, in ticks: 3 minutes. */
const QUEUE_TICKS = 3 * 60 * 120;

describe("the station's queue of a repopulated freighter", () => {
  it("should get the freighter and then each of her escorts at its back, behind a police launch", () => {
    // Arrange
    const { seed, ships } = escortedFreighter();
    const world = createWorld(seed);
    world.station.pending = [queuedPolice()];

    // Act
    const gates = fireOnce(world, factsForcing(FREIGHTERS));

    // Assert
    expect(gates).toEqual([{ gate: FREIGHTER_GATE, outcome: "created" }]);
    expect(world.station.pending).toEqual([
      queuedPolice(),
      ...ships.map((_, member) => ({
        kind: "traffic",
        roll: 1,
        gate: FREIGHTER_GATE,
        member,
      })),
    ]);
    expect(world.store.live).toEqual([]);
    expect(world.station.launched).toBe(0);
  });

  it("should take a freighter whose escorts fill the world to exactly the entity ceiling", () => {
    // Arrange
    const { seed, ships } = escortedFreighter();
    const world = createWorld(seed);
    addShips(world, REPOPULATION_ENTITY_LIMIT - ships.length);

    // Act
    const gates = fireOnce(world, factsForcing(FREIGHTERS));

    // Assert
    expect(gates).toEqual([{ gate: FREIGHTER_GATE, outcome: "created" }]);
    expect(world.station.pending).toHaveLength(ships.length);
  });

  it("should take nothing of a freighter whose escorts would cross the entity ceiling", () => {
    // Arrange
    const { seed, ships } = escortedFreighter();
    const world = createWorld(seed);
    addShips(world, REPOPULATION_ENTITY_LIMIT - ships.length + 1);

    // Act
    const gates = fireOnce(world, factsForcing(FREIGHTERS));

    // Assert
    expect(gates).toEqual([
      { gate: FREIGHTER_GATE, outcome: "ceiling-skipped" },
    ]);
    expect(world.station.pending).toBeUndefined();
  });
});

describe("the launch of a repopulated freighter", () => {
  it("should let the freighter out first and then each escort, at least 6 s apart, in her group and owned by her", () => {
    // Arrange
    const { twin, ships } = queuedFreighter();
    const queued = twin.world.station.pending?.length;
    const early = launchesOf(sessionOf(twin), blockLeft(twin) - 1);

    // Act
    const launches = launchesOf(sessionOf(twin), QUEUE_TICKS);

    // Assert
    expect(queued).toBe(ships.length);
    expect(early).toEqual([]);
    expect(launches.map(({ role }) => role)).toEqual([
      "trader",
      ...ships.slice(1).map(() => "escort"),
    ]);
    expect(launches.map(({ specKey }) => specKey)).toEqual(
      ships.map(({ recordKey }) => recordKey),
    );
    const mother = launches[0]?.id;
    for (const [member, launch] of launches.entries()) {
      expect(launch.groupId).toBe(mother);
      expect(launch.ownerId).toBe(member === 0 ? NO_ENTITY : mother);
      expect(launch.leader).toBe(mother);
      if (member === 0) continue;
      expect(launch.tick - (launches[member - 1]?.tick ?? 0)).toBeGreaterThan(
        LAUNCH_DELAY_TICKS - 1,
      );
    }
    expect(twin.world.station.pending).toBeUndefined();
    expect(twin.world.station.launched).toBe(0);
  });

  it("should launch the same ships in the same groups on the same ticks after a snapshot of the whole queue or of its rest", () => {
    // Arrange
    const { twin } = queuedFreighter();
    const whole = restoredCopy(twin);
    const start = twin.state.tick;
    const session = sessionOf(twin);
    const first = launchesOf(session, QUEUE_TICKS, 1);
    const rest = restoredCopy(twin);
    const left = QUEUE_TICKS - (twin.state.tick - start);

    // Act
    const uninterrupted = [...first, ...launchesOf(session, left)];
    const fromWhole = launchesOf(whole, QUEUE_TICKS);
    const fromRest = launchesOf(rest, left);

    // Assert
    expect(uninterrupted.length).toBeGreaterThan(2);
    expect(fromWhole).toEqual(uninterrupted);
    expect(fromRest).toEqual(uninterrupted.slice(1));
  });
});

// Helpers

/** A launch as the step that made it left it. */
interface Launch {
  readonly id: number;
  readonly tick: number;
  readonly role: string | undefined;
  readonly specKey: string;
  readonly groupId: number;
  readonly ownerId: number;
  /** The leader of the ship's group record. */
  readonly leader: number | undefined;
}

/** What one flying session steps. */
interface Session {
  readonly player: FlightState;
  readonly world: World;
  readonly step: () => SimEvent[];
}

/** The ships of the freighter gate's first roll in the world seeded `seed`. */
function freighterOf(
  seed: number,
  facts: RepopulationFacts,
): readonly PlannedPopShip[] {
  return buildFreighter(
    facts.system,
    facts.records,
    repopDraws(seed, 1, FREIGHTER_GATE),
    { arriving: false },
  );
}

/** The first Lave epoch whose first freighter has two or more escorts. */
function escortedFreighter(): {
  readonly epoch: number;
  readonly seed: number;
  readonly ships: readonly PlannedPopShip[];
} {
  const facts = factsForcing(FREIGHTERS);
  for (let epoch = 1; epoch < 100; epoch += 1) {
    const seed = worldSeedFor(marketSeedForSystem(system.id), epoch);
    const ships = freighterOf(seed, facts);
    if (ships.length >= 3) return { epoch, seed, ships };
  }
  throw new Error("no epoch's freighter has two escorts");
}

/**
 * A Lave twin with an escorted freighter in the station's queue and the launch
 * block a second ahead: no other ship, the player at rest 4 km off the
 * station, and no further fire.
 */
function queuedFreighter(): {
  readonly twin: AiWorldTwin;
  readonly ships: readonly PlannedPopShip[];
} {
  const { epoch, ships } = escortedFreighter();
  const twin = aiWorldTwin({
    epoch,
    repop: true,
    repopRates: (rates) => forced(rates, FREIGHTERS),
    arrange: (world) => {
      for (const { id } of [...world.store.live]) killEntity(world, id);
    },
  });
  twin.state.speed = 0;
  twin.state.position = add(twin.layout.station.position, vec(4_000, 0, 0));
  twin.state.orientation = quatFromUnitVectors(vec(0, 0, -1), vec(-1, 0, 0));
  twin.step();
  twin.world.station.launchBlockedUntil = twin.state.tick + 120;
  twin.world.populator.nextTick = twin.state.tick + 1;
  twin.step();
  twin.world.populator.nextTick = MAX_UINT32;
  return { twin, ships };
}

/** The ticks the twin's launch block still has to run. */
function blockLeft(twin: AiWorldTwin): number {
  return (twin.world.station.launchBlockedUntil ?? 0) - twin.state.tick;
}

function sessionOf(twin: AiWorldTwin): Session {
  return {
    player: twin.state,
    world: twin.world,
    step: () => twin.step(),
  };
}

/** A copy of the twin's session whose world went through its snapshot's text. */
function restoredCopy(twin: AiWorldTwin): Session {
  const text: unknown = JSON.parse(JSON.stringify(snapshotWorld(twin.world)));
  const world = restoreWorld(parseWorldSnapshot(text));
  const player = structuredClone(twin.state);
  const combat = structuredClone(twin.combat);
  return {
    player,
    world,
    step: () =>
      stepSim(
        player,
        world,
        twin.layout,
        twin.config,
        ZERO_INTENT,
        [],
        DT,
        twin.options,
        combat,
      ),
  };
}

/** Step `ticks` ticks, or until `count` ships have appeared; the ships that did. */
function launchesOf(
  { player, world, step }: Session,
  ticks: number,
  count = Infinity,
): Launch[] {
  const launches: Launch[] = [];
  const seen = new Set(world.store.live.map(({ id }) => id));
  for (let i = 0; i < ticks && launches.length < count; i += 1) {
    step();
    for (const entity of world.store.live) {
      if (seen.has(entity.id)) continue;
      seen.add(entity.id);
      launches.push({
        id: entity.id,
        tick: player.tick,
        role: entity.role,
        specKey: entity.specKey,
        groupId: entity.groupId,
        ownerId: entity.ownerId,
        leader: world.groups.find(({ id }) => id === entity.groupId)?.leader,
      });
    }
  }
  return launches;
}

/** Add `count` ships far from every body. */
function addShips(world: World, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "filler",
        scanClass: "CLASS_NEUTRAL",
        position: vec(i * 1000, 1e6, 0),
        orientation: identity(),
        radius: 10,
      },
      0,
    );
    if (!result.ok) throw new Error(`ship refused: ${result.reason}`);
  }
}

function queuedPolice(): StationPending {
  return { kind: "police", role: "police", target: PLAYER_ID };
}
