// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * AI-03's escorts on a populated world with the AI on (Phase 23, plan 23-30,
 * D-19, D-01): a trader's escorts keep formation on their mother, defend her
 * when she is attacked, and are released to dock themselves once she is
 * cleared to approach.
 *
 * The world is the Node twin of a `?test=1&ai=1` Lave session
 * (`tests/helpers/ai-world.ts`); nothing here commands an escort. The
 * expected outcomes are Oolite's rules, not a run of this port:
 *
 * - an escort with a mother escorts her (`oolite-escortAI.js:75-79`,
 *   `behaviourEscortMothership`), flying its formation slot beside her;
 * - a mother under attack asks her group for help (`requestHelpFromGroup`,
 *   `oolite-priorityai.js:5492-5495`), and her escorts, seeing her in combat
 *   and attacked, take her attacker as their target and repel it
 *   (`oolite-escortAI.js:44-53`, `configurationAcquireDefensiveEscortTarget`,
 *   `behaviourRepelCurrentTarget`);
 * - a mother cleared to approach releases her escorts
 *   (`oolite-priorityai.js:2995-3008`, `dockEscorts`,
 *   `ShipEntity.m:12104-12136`; quick task 261209-mow): with no mother left,
 *   each docks at the nearby friendly station itself
 *   (`oolite-escortAI.js:81-86`), leaving through the stand-in without a
 *   kill, debris or credit (WORLD-09).
 *
 * No world hash is pinned (D-19).
 */

import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  debrisCount,
  distanceBetween,
  escortsOf,
  parkPlayer,
  removePirateShips,
  runTwin,
  spawnAttacker,
  treeOf,
} from "../../../helpers/ai-world.js";

/**
 * The Lave world of lifecycle epoch 1 holds a python trader with two gecko
 * escorts far out in the lane.
 */
const ESCORTED_EPOCH = 1;

/**
 * The Lave world of lifecycle epoch 25 holds a boa trader with two escorts
 * about 8 km from the main station, heading in to dock.
 */
const DOCKING_EPOCH = 25;

/** One simulated minute of flight in formation. */
const FORMATION_TICKS = 60 * TICKS_PER_SECOND;

/** The first half of it, while the escorts take their slots. */
const FORM_UP_TICKS = 30 * TICKS_PER_SECOND;

/**
 * The farthest an escort in formation may be from its mother. Oolite's slots
 * lie a few hull spacings out (`coordinatesForEscortPosition:`); 1.5 km is
 * several times that and still well inside the scanner.
 */
const FORMATION_REACH_METRES = 1_500;

/** The farthest a mother flies during the formation minute, at the least. */
const MOTHER_TRAVEL_METRES = 5_000;

/** How long the escorts have to turn on their mother's attacker. */
const DEFENCE_TICKS = 15 * TICKS_PER_SECOND;

/** Where the attacker appears from the mother. */
const ATTACKER_METRES = 3_000;

/** Six simulated minutes: the escorted docking's bound. */
const DOCKING_BOUND_TICKS = 6 * 60 * TICKS_PER_SECOND;

/**
 * Oolite's `BACK_OFF` ring: a ship inside `1000 + station radius + ship
 * radius` of the dock is sent back out (`DockEntity.m:278`).
 */
const BACK_OFF_MARGIN_METRES = 1_000;

/** No released escort waits in formation this close to the station centre. */
const STATION_MOUTH_METRES = 2_000;

/** A scenario of this file runs many thousand world steps. */
const SCENARIO_TIMEOUT_MS = 120_000;

describe("a trader's escorts on a populated world with the AI on (AI-03)", () => {
  it(
    "should keep formation on its mother while she flies her route",
    () => {
      // Arrange
      const twin = aiWorldTwin({ epoch: ESCORTED_EPOCH });
      parkPlayer(twin);
      const mother = escortedTrader(twin.world);
      const escorts = escortsOf(twin.world, mother);
      const start = mother.position;
      let farthest = 0;

      // Act: let them form up, then watch them hold their slots.
      runTwin(twin, FORM_UP_TICKS);
      runTwin(twin, FORMATION_TICKS - FORM_UP_TICKS, () => {
        for (const escort of escorts) {
          farthest = Math.max(
            farthest,
            distanceBetween(escort.position, mother.position),
          );
        }
        return false;
      });

      // Assert
      expect(escorts.length).toBeGreaterThan(0);
      expect(distanceBetween(mother.position, start)).toBeGreaterThan(
        MOTHER_TRAVEL_METRES,
      );
      expect(farthest).toBeLessThan(FORMATION_REACH_METRES);
      for (const escort of escorts) {
        expect(escort.dead).toBe(false);
        expect(escort.nav.targetId).toBe(NO_ENTITY);
      }
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should defend its mother when she is attacked: every escort targets her attacker and attacks it",
    () => {
      // Arrange
      const twin = aiWorldTwin({ epoch: ESCORTED_EPOCH });
      parkPlayer(twin);
      const mother = escortedTrader(twin.world);
      const escorts = escortsOf(twin.world, mother);
      const attacker = spawnAttacker(twin, mother, ATTACKER_METRES);

      // Act
      runTwin(twin, DEFENCE_TICKS, () =>
        escorts.every((escort) => defends(escort, attacker)),
      );

      // Assert
      expect(escorts.length).toBeGreaterThan(0);
      for (const escort of escorts) {
        expect({
          target: escort.nav.targetId,
          attacking: escort.nav.behaviour.startsWith("ATTACK"),
        }).toEqual({ target: attacker.id, attacking: true });
      }
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should be released while its mother is cleared to approach outside the BACK_OFF ring, then dock itself without a kill, debris or credit",
    () => {
      // Arrange: the pirates go before the first step (plan 23.1-20): with
      // NPC fire on, the epoch's pirate packs rob and kill two traders far
      // from the station (python 102 at tick 5270, moray 101 at tick 19863),
      // whose explosions and debris are not the docking group's.
      const twin = aiWorldTwin({
        epoch: DOCKING_EPOCH,
        arrange: removePirateShips,
      });
      parkPlayer(twin);
      const station = twin.layout.station;
      const mother = escortedTraderNearest(twin.world, station.position);
      const escorts = escortsOf(twin.world, mother);
      const debrisBefore = debrisCount(twin.world);
      const killsBefore = twin.combat.standing.kills;
      let release:
        | {
            readonly tick: number;
            readonly motherLive: boolean;
            readonly distance: number;
          }
        | undefined;
      const formingAtMouth: string[] = [];

      // Act: watch every tick until the mother and her escorts have left.
      const log = runTwin(twin, DOCKING_BOUND_TICKS, (run) => {
        const live = (id: number) => twin.world.store.get(id);
        if (
          release === undefined &&
          escorts.every((escort) => {
            const ship = live(escort.id);
            return (
              ship === undefined ||
              (ship.ownerId === NO_ENTITY && ship.groupId !== mother.groupId)
            );
          })
        ) {
          const boa = live(mother.id);
          release = {
            tick: twin.state.tick,
            motherLive: boa !== undefined,
            distance:
              boa === undefined
                ? 0
                : distanceBetween(boa.position, station.position),
          };
        }
        if (run.removedAt.has(mother.id)) {
          for (const escort of escorts) {
            const ship = live(escort.id);
            if (
              ship !== undefined &&
              ship.nav.behaviour === "FORMATION_FORM_UP" &&
              distanceBetween(ship.position, station.position) <
                STATION_MOUTH_METRES
            ) {
              formingAtMouth.push(
                `escort ${String(ship.id)} at tick ${String(twin.state.tick)}`,
              );
            }
          }
        }
        return [mother, ...escorts].every((ship) => run.removedAt.has(ship.id));
      });

      // Assert: released while the mother was live and outside the ring.
      expect(escorts.length).toBeGreaterThan(0);
      expect(release?.motherLive).toBe(true);
      expect(release?.distance ?? 0).toBeGreaterThan(
        BACK_OFF_MARGIN_METRES + 2 * station.radius + mother.radius,
      );
      expect(log.removedAt.get(mother.id)).toBeDefined();
      expect(formingAtMouth).toEqual([]);
      for (const escort of escorts) {
        expect(log.removedAt.get(escort.id)).toBeDefined();
        const last = log.lastPosition.get(escort.id) ?? escort.position;
        expect(distanceBetween(last, station.position)).toBeLessThan(
          station.radius,
        );
      }
      // WORLD-09: no explosion, no debris, no credit.
      expect(
        log.events.filter((event) => event.kind === "shipDestroyed"),
      ).toEqual([]);
      expect(log.maxDebris).toBe(debrisBefore);
      expect(twin.combat.standing.kills).toBe(killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

// Helpers

/** Whether `escort` has `attacker` as its target and flies an attack behaviour. */
function defends(escort: Entity, attacker: Entity): boolean {
  return (
    escort.nav.targetId === attacker.id &&
    escort.nav.behaviour.startsWith("ATTACK")
  );
}

/** The live trader-tree ships that lead escorts. */
function escortedTraders(world: World): Entity[] {
  return world.store.live.filter((ship) => {
    const tree = treeOf(ship);
    return (
      (tree === "trader" ||
        tree === "trader-courier" ||
        tree === "trader-smuggler") &&
      escortsOf(world, ship).length > 0
    );
  });
}

/** The first live escorted trader. */
function escortedTrader(world: World): Entity {
  const [found] = escortedTraders(world);
  if (found === undefined) {
    throw new Error("the world holds no escorted trader");
  }
  return found;
}

/** The live escorted trader nearest `point`. */
function escortedTraderNearest(
  world: World,
  point: Entity["position"],
): Entity {
  const [found] = escortedTraders(world).sort(
    (a, b) =>
      distanceBetween(a.position, point) - distanceBetween(b.position, point),
  );
  if (found === undefined) {
    throw new Error("the world holds no escorted trader");
  }
  return found;
}
