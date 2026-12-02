// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A small synthetic galaxy and the `AiSystemFacts` over it (Phase 23, plan
 * 23-04), for the view tests. The chart lies on one row (`chartY` 0), so every
 * distance is `0.4 x |dx|` light years (`legacy_random.h:154-160`):
 *
 * | id | chartX | role in the tests |
 * |----|--------|-------------------|
 * | 0  | 0      | the current system |
 * | 1  | 17     | 6.8 LY from 0, 6.8 LY from 2 |
 * | 2  | 34     | 13.6 LY from 0: two jumps through 1, or three through 3 and 4 |
 * | 3  | 9      | 3.6 LY from 0 |
 * | 4  | 25     | 6.4 LY from 3, 3.6 LY from 2, 3.2 LY from 1 |
 * | 5  | 120    | 34.4 LY from 2, no neighbour: unreachable |
 */

import type { AiSystemFacts } from "../../src/sim/npc/stats.js";
import {
  buildNeighbourhood,
  type NeighbourSystem,
} from "../../src/sim/world/neighbourhood.js";

function system(systemIndex: number, chartX: number): NeighbourSystem {
  return {
    systemIndex,
    chartX,
    chartY: 0,
    government: systemIndex % 8,
    economy: 7 - (systemIndex % 8),
    techLevelRaw: 5,
  };
}

export const ROW_CHART: readonly NeighbourSystem[] = [
  system(0, 0),
  system(1, 17),
  system(2, 34),
  system(3, 9),
  system(4, 25),
  system(5, 120),
];

/** The facts of system 0 of `ROW_CHART`: galaxy 2, government 3, economy 5. */
export function rowSystemFacts(): AiSystemFacts {
  return {
    systemId: 0,
    galaxy: 2,
    government: 3,
    economy: 5,
    neighbourhood: buildNeighbourhood(ROW_CHART, 0),
    chart: ROW_CHART,
    goods: [],
    market: [],
    roleCategories: [
      { category: "oolite-pirate", roles: ["pirate", "pirate-light-fighter"] },
      { category: "oolite-trader", roles: ["trader", "trader-courier"] },
    ],
    shipKinds: [
      {
        specKey: "adder",
        maxCargo: 5,
        hasScoop: true,
        hyperspaceMotor: true,
        weaponFacings: 1,
        turretCount: 0,
        missileCapacity: 1,
        weapons: {
          fore: "EQ_WEAPON_PULSE_LASER",
          aft: "EQ_WEAPON_NONE",
          port: "EQ_WEAPON_NONE",
          starboard: "EQ_WEAPON_NONE",
        },
      },
      {
        specKey: "test-ship",
        maxCargo: 0,
        hasScoop: false,
        hyperspaceMotor: false,
        weaponFacings: 15,
        turretCount: 0,
        missileCapacity: 0,
        weapons: {
          fore: "EQ_WEAPON_NONE",
          aft: "EQ_WEAPON_NONE",
          port: "EQ_WEAPON_NONE",
          starboard: "EQ_WEAPON_NONE",
        },
      },
    ],
  };
}
