// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * AI-03 on a populated world with the AI on (Phase 23, plan 23-30, D-19,
 * D-01): a trader flies its route under its own priority AI and docks at the
 * main station through the WORLD-09 stand-in.
 *
 * The world is the Node twin of a `?test=1&ai=1` Lave session
 * (`tests/helpers/ai-world.ts`), stepped through `stepSim` with the options
 * the sim driver passes; nothing here commands a ship. The expected outcomes
 * are Oolite's rules, not a run of this port:
 *
 * - a trader whose cargo is profitable here returns to base
 *   (`oolite-traderAI.js:107-111`, `templateReturnToBase`,
 *   `oolite-priorityai.js:6299-6341`) and docks through
 *   `behaviourDockWithStation`;
 * - a docking ship leaves through the station (`enterDock:`,
 *   `ShipEntity.m:11706-11718`): no explosion, no cargo or wreckage, no kill
 *   credit (WORLD-09);
 *
 * No world hash is pinned (D-19): the run is judged by what the ship does.
 */

import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  debrisCount,
  distanceBetween,
  parkPlayer,
  runTwin,
  treeOf,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";

/**
 * The Lave world of lifecycle epoch 25 holds a boa trader (with two escorts)
 * about 8 km from the main station, heading in with profitable cargo: the
 * nearest docking candidate of the epochs scanned for this plan.
 */
const DOCKING_EPOCH = 25;

/** Eight simulated minutes: the docking scenario's bound. */
const DOCKING_BOUND_TICKS = 8 * 60 * TICKS_PER_SECOND;

/** A scenario of this file runs many thousand world steps. */
const SCENARIO_TIMEOUT_MS = 120_000;

describe("a trader on a populated world with the AI on (AI-03, D-01)", () => {
  it(
    "should fly its route to the main station and dock, leaving without a kill, debris or credit",
    () => {
      // Arrange
      const twin = aiWorldTwin({ epoch: DOCKING_EPOCH });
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
