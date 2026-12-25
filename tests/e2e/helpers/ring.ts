// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";

/**
 * The ordinals that the test launch gives the ships of one test ring
 * (`spawnTestAnarchy`, one ship per record in the order of `keys`), counted
 * from the ring's ship 0. The launch counts no escape capsule
 * (`missile-launch-ordinal.ts`), and the ring has one, so a place on the ring is
 * not an ordinal.
 */
export function ringOrdinals(keys: readonly string[]): {
  /** How many ships of the ring the launch counts. */
  readonly counted: number;
  /** The ordinal of the ship at `place`; throws for a place without one. */
  readonly at: (place: number) => number;
} {
  const isCounted = (key: string): boolean => key !== ESCAPE_CAPSULE_KEY;
  return {
    counted: keys.filter(isCounted).length,
    at: (place) => {
      const key = keys[place];
      if (key === undefined || !isCounted(key)) {
        throw new Error(`the test launch counts no ship at ${String(place)}`);
      }
      return keys.slice(0, place).filter(isCounted).length;
    },
  };
}
