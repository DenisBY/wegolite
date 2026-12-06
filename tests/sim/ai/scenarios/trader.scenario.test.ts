// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * AI-03 on a populated world with the AI on (Phase 23, plan 23-30, D-19,
 * D-01, D-02, CBT-20): a trader flies its route under its own priority AI and
 * docks at the main station through the WORLD-09 stand-in, a trader whose
 * cargo is not profitable here jumps out with its escorts following, and a
 * losing trader flees on its injectors and calls for help.
 *
 * The world is the Node twin of a `?test=1&ai=1` Lave session
 * (`tests/helpers/ai-world.ts`), stepped through `stepSim` with the options
 * the sim driver passes; nothing here commands a trader. The expected
 * outcomes are Oolite's rules, not a run of this port:
 *
 * - a trader whose cargo is profitable here returns to base
 *   (`oolite-traderAI.js:107-111`, `templateReturnToBase`,
 *   `oolite-priorityai.js:6299-6341`) and docks through
 *   `behaviourDockWithStation`;
 * - a docking ship leaves through the station (`enterDock:`,
 *   `ShipEntity.m:11706-11718`): no explosion, no cargo or wreckage, no kill
 *   credit (WORLD-09);
 * - cargo is never profitable in a ship's home system
 *   (`conditionCargoIsProfitableHere`, `oolite-priorityai.js:2503-2517`), so
 *   the trader takes `templateWitchspaceJumpOutbound` (`:6443-6466`), jumps
 *   wherever its AI decides and pays `10 x distance` of fuel
 *   (`ShipEntityAI.m:2392-2459`); its escorts, which carry no fuel of their
 *   own, follow it through its wormhole (D-02);
 * - a `trader-smuggler` flees preemptively once in combat when it has fuel
 *   and injectors (`oolite-traderAI.js:50`, `conditionLosingCombat`,
 *   `oolite-priorityai.js:1602-1607`); fleeing asks for injector speed
 *   (`behaviourFleeCombat`), which burns fuel and stops when the fuel is spent
 *   (CBT-20, `ShipEntity.m:5845-5852`); being attacked, a trader sends a
 *   distress call naming its attacker (`oolite-traderAI.js:33`,
 *   `broadcastDistressMessage`, `oolite-priorityai.js:674-685`).
 *
 * No world hash is pinned (D-19): each run is judged by what the ships do.
 */

import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { SimEvent } from "../../../../src/sim/events.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  debrisCount,
  distanceBetween,
  escortsOf,
  maxFlightSpeedOf,
  parkPlayer,
  placePlayerNear,
  removePirateShips,
  runTwin,
  spawnAttacker,
  treeOf,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";
import { laveFixture } from "../../../helpers/lave.js";

/**
 * The Lave world of lifecycle epoch 25 holds a boa trader (with two escorts)
 * about 8 km from the main station, heading in with profitable cargo: the
 * nearest docking candidate of the epochs scanned for this plan.
 */
const DOCKING_EPOCH = 25;

/**
 * The Lave world of lifecycle epoch 1 holds a python trader with two gecko
 * escorts (no fuel of their own) far out in the lane.
 */
const ESCORTED_EPOCH = 1;

/**
 * The Lave world of lifecycle epoch 2 holds a moray `trader-smuggler` with
 * fuel injectors and 2 tenths of fuel.
 */
const SMUGGLER_EPOCH = 2;

/** Leesti (`g0-s55`), a Lave neighbour within a full tank: the arranged destination. */
const LEESTI_INDEX = 55;

/** A full NPC tank, 7 light years (`fuel` in tenths). */
const FULL_TANK = 70;

/** Eight simulated minutes: the docking scenario's bound. */
const DOCKING_BOUND_TICKS = 8 * 60 * TICKS_PER_SECOND;

/** Two simulated minutes: the jump scenario's bound. */
const JUMP_BOUND_TICKS = 2 * 60 * TICKS_PER_SECOND;

/** One simulated minute: the flee scenario's span. */
const FLEE_TICKS = 60 * TICKS_PER_SECOND;

/**
 * The long-term cache period (`__ltcache`, `oolite-priorityai.js:205-209`):
 * `broadcastDistressMessage` sends at most once per period (`:674-685`).
 */
const LTCACHE_TICKS = 60 * TICKS_PER_SECOND;

/** Where the attacker appears from its victim. */
const ATTACKER_METRES = 3_000;

/** Where the listening player rests from the victim, inside scanner range. */
const LISTENER_METRES = 6_000;

/** A scenario of this file runs many thousand world steps. */
const SCENARIO_TIMEOUT_MS = 120_000;

describe("a trader on a populated world with the AI on (AI-03, D-01, D-02, CBT-20)", () => {
  it(
    "should fly its route to the main station and dock, leaving without a kill, debris or credit",
    () => {
      // Arrange: the pirates go before the first step (plan 23.1-20): with
      // NPC fire on, the epoch's pirate packs rob and kill two traders far
      // from the station (python 102 at tick 5270, moray 101 at tick 19863),
      // whose explosions and debris are not the docking trader's.
      const twin = aiWorldTwin({
        epoch: DOCKING_EPOCH,
        arrange: removePirateShips,
      });
      parkPlayer(twin);
      const trader = nearestTraderToStation(twin);
      const station = twin.layout.station;
      const startDistance = distanceBetween(trader.position, station.position);
      const debrisBefore = debrisCount(twin.world);
      const killsBefore = twin.combat.standing.kills;

      // Act
      const log = runTwin(twin, DOCKING_BOUND_TICKS, (run) =>
        run.removedAt.has(trader.id),
      );

      // Assert: it came in from kilometres out under its own AI and left
      // inside the station, through the stand-in.
      expect(startDistance).toBeGreaterThan(5 * station.radius);
      expect(log.removedAt.has(trader.id)).toBe(true);
      const last = log.lastPosition.get(trader.id);
      expect(last).toBeDefined();
      expect(
        distanceBetween(last ?? trader.position, station.position),
      ).toBeLessThan(station.radius);
      // WORLD-09: no explosion, no debris, no credit.
      expect(destroyedEvents(log.events)).toEqual([]);
      expect(log.maxDebris).toBe(debrisBefore);
      expect(twin.combat.standing.kills).toBe(killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should jump out where its AI decides when its cargo is not profitable here, its escorts following through its wormhole",
    () => {
      // Arrange: the escorted trader's home is this system, its destination a
      // neighbour, its tank full.
      const picked: Entity[] = [];
      const twin = aiWorldTwin({
        epoch: ESCORTED_EPOCH,
        arrange: (world) => {
          const trader = escortedTrader(world);
          trader.homeSystem = laveIndex();
          trader.destinationSystem = LEESTI_INDEX;
          trader.fuel = FULL_TANK;
          picked.push(trader);
        },
      });
      const [trader] = picked;
      if (trader === undefined) throw new Error("nothing was arranged");
      const escorts = escortsOf(twin.world, trader);
      const departing = [trader, ...escorts];
      const debrisBefore = debrisCount(twin.world);
      const killsBefore = twin.combat.standing.kills;

      // Act
      parkPlayer(twin);
      const log = runTwin(twin, JUMP_BOUND_TICKS, (run) =>
        departing.every((ship) => run.removedAt.has(ship.id)),
      );

      // Assert: the trader left far out in the lane, paying for its jump.
      expect(escorts.length).toBeGreaterThan(0);
      expect(escorts.every((escort) => escort.fuel === 0)).toBe(true);
      const left = log.removedAt.get(trader.id);
      expect(left).toBeDefined();
      expect(trader.fuel).toBeLessThan(FULL_TANK);
      const last = log.lastPosition.get(trader.id) ?? trader.position;
      expect(
        distanceBetween(last, twin.layout.station.position),
      ).toBeGreaterThan(100 * twin.layout.station.radius);
      // Each escort, with no fuel of its own, followed it out after it.
      for (const escort of escorts) {
        const followed = log.removedAt.get(escort.id);
        expect(followed).toBeDefined();
        expect(followed ?? 0).toBeGreaterThan(left ?? Infinity);
      }
      // WORLD-09: no explosion, no debris, no credit.
      expect(destroyedEvents(log.events)).toEqual([]);
      expect(log.maxDebris).toBe(debrisBefore);
      expect(twin.combat.standing.kills).toBe(killsBefore);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should flee an attacker on its injectors, burning its fuel, and call for help naming the attacker",
    () => {
      // Arrange
      const twin = aiWorldTwin({ epoch: SMUGGLER_EPOCH });
      parkPlayer(twin);
      const smuggler = injectorSmuggler(twin.world);
      const topSpeed = maxFlightSpeedOf(twin, smuggler.specKey);
      const startFuel = smuggler.fuel;
      placePlayerNear(twin, smuggler.position, LISTENER_METRES);
      const attacker = spawnAttacker(twin, smuggler, ATTACKER_METRES);
      let fastest = 0;
      let leastFuel = startFuel;

      // Act
      const log = runTwin(twin, FLEE_TICKS, () => {
        fastest = Math.max(fastest, smuggler.speed);
        leastFuel = Math.min(leastFuel, smuggler.fuel);
        return false;
      });

      // Assert: injector speed while the fuel lasted, top speed once spent.
      expect(startFuel).toBeGreaterThan(0);
      expect(smuggler.dead).toBe(false);
      expect(fastest).toBeGreaterThan(topSpeed);
      expect(leastFuel).toBeLessThan(startFuel);
      expect(smuggler.fuel).toBe(0);
      expect(smuggler.speed).toBeLessThanOrEqual(topSpeed);
      // A distress call naming the attacker, at most one per long-term cache
      // period the run spans (`oolite-priorityai.js:674-685`, `:205-209`). A
      // later period's call is a priority-2 message, dropped within 10 s of
      // the ship's last message (`communicate`), so whether it shows depends
      // on where the fight puts the ship's other messages (plan 23.1-12
      // measured both: dropped 7.6 s after one, sent 12.5 s after one).
      // Settled by the test-decision consensus, 3 of 3 for this form.
      const calls = log.events.filter(
        (event) =>
          event.kind === "commsMessage" &&
          event.from === smuggler.id &&
          event.key === "oolite-comms-makeDistressCall",
      );
      expect(calls.length).toBeGreaterThanOrEqual(1);
      expect(calls.length).toBeLessThanOrEqual(
        1 + Math.floor(FLEE_TICKS / LTCACHE_TICKS),
      );
      for (const call of calls) {
        expect(call.kind === "commsMessage" ? call.params : {}).toMatchObject({
          oolite_entityName: `#${String(attacker.id)}`,
        });
      }
    },
    SCENARIO_TIMEOUT_MS,
  );
});

// Helpers

/** Lave's system index, the twin's default system. */
function laveIndex(): number {
  return laveFixture().system.systemIndex;
}

/** Every `shipDestroyed` event of a run. */
function destroyedEvents(events: readonly SimEvent[]): SimEvent[] {
  return events.filter((event) => event.kind === "shipDestroyed");
}

/** The live trader-tree ship nearest the main station. */
function nearestTraderToStation(twin: AiWorldTwin): Entity {
  const station = twin.layout.station.position;
  const traders = traderShips(twin.world).sort(
    (a, b) =>
      distanceBetween(a.position, station) -
      distanceBetween(b.position, station),
  );
  const [nearest] = traders;
  if (nearest === undefined) throw new Error("the world holds no trader");
  return nearest;
}

/** The live ships flying one of the trader script's trees. */
function traderShips(world: World): Entity[] {
  return world.store.live.filter((entity) => {
    const tree = treeOf(entity);
    return (
      tree === "trader" ||
      tree === "trader-courier" ||
      tree === "trader-smuggler"
    );
  });
}

/** The first live trader-tree ship that leads escorts. */
function escortedTrader(world: World): Entity {
  const found = traderShips(world).find(
    (ship) => escortsOf(world, ship).length > 0,
  );
  if (found === undefined) {
    throw new Error("the world holds no escorted trader");
  }
  return found;
}

/** The first live `trader-smuggler` with injectors and fuel. */
function injectorSmuggler(world: World): Entity {
  const found = world.store.live.find(
    (ship) =>
      treeOf(ship) === "trader-smuggler" &&
      ship.injector !== null &&
      ship.fuel > 0,
  );
  if (found === undefined) throw new Error("the world holds no smuggler");
  return found;
}
