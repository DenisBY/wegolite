// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulation ceiling (D-01, Phase 26): whether a world has room for a
 * group more. A leaf module, so that the repopulator and the station's
 * launches can both ask.
 */

import { REPOPULATION_ENTITY_LIMIT } from "../limits.js";
import { liveEntityCount } from "../world.js";
import type { World } from "../world.js";

/**
 * The ships the ceiling already admitted that still wait in the main station's
 * launch queue: its traffic and patrol entries, one ship each. A police or
 * defence entry is the station's answer to an attack and is not counted.
 */
export function queuedShipCount(world: World): number {
  let count = 0;
  for (const { kind } of world.station.pending ?? []) {
    if (kind === "traffic" || kind === "patrol") count += 1;
  }
  return count;
}

/**
 * Whether `count` more ships keep the world within
 * `REPOPULATION_ENTITY_LIMIT`, every live entity and every queued ship counted.
 */
export function hasRoomFor(world: World, count: number): boolean {
  return (
    liveEntityCount(world) + queuedShipCount(world) + count <=
    REPOPULATION_ENTITY_LIMIT
  );
}
