// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Whether an NPC ship carries an escape pod (Phase 32, AI-10): Oolite's
 * `hasEscapePod` (`ShipEntity.m:3613-3616`, pin 7437f22), the `EQ_ESCAPE_POD`
 * a ship is fitted with at set-up when its fuzzy `has_escape_pod` rolls yes
 * (`:340-341`, `randf() < p`).
 *
 * Nothing is stored. The roll is the first draw of the ship's own stateless
 * "podfit" fork, taken again at every read, so every read of one ship gives
 * the same answer (`npcHasScoop` of `../npc/stats.ts` is the pattern). What an
 * abandonment removes (`abandonShip`'s loop over `EQ_ESCAPE_POD`,
 * `:11594-11596`) is read from the ship: a hulk, or a ship that has launched
 * its pod, has none.
 *
 * A leaf module, on purpose. The view (`./view-impl.ts`) is to read this fact
 * (plan 32-10), and `./abandon.ts` imports `./step.js` for the inline event
 * delivery, which imports the view. A path from the view through `./abandon.js`
 * would close a runtime import cycle (`tests/guards/import-cycles.test.ts`), so
 * this module imports at run time only `../rng.js`, `./ids.js`,
 * `./capsule.js`, `./doppelganger.js` and `../npc/stats.js`, and never
 * `./step.js`, `./view-impl.js` or `./abandon.js`.
 */

import { shipKindFor } from "../npc/stats.js";
import type { AiShipKind } from "../npc/stats.js";
import { createRngState, forkSeed, rngNext } from "../rng.js";
import { isEscapeCapsule } from "./capsule.js";
import { DOPPELGANGER_SPEC_KEY } from "./doppelganger.js";
import type { Entity } from "./entity.js";
import { PLAYER_ID } from "./ids.js";
import type { World } from "./world.js";

/**
 * Whether the NPC `ship` has an escape pod to launch.
 *
 * False for anything that is not a live NPC ship; for the player's abandoned
 * Cobra (`DOPPELGANGER_SPEC_KEY`), whose pod the player left in; for a hulk and
 * for a ship that has launched its pod (`escapePodsLaunched`), both without
 * the equipment in Oolite; and for an escape capsule, which is the pod. For
 * every other ship it is the fitting roll against the kind's chance
 * (`AiShipKind.hasEscapePod`, 0 when the kind or the chance is absent).
 */
export function npcHasEscapePod(
  world: World,
  ship: Entity,
  kinds: readonly AiShipKind[] | undefined,
): boolean {
  if (ship.id === PLAYER_ID || ship.kind !== "ship" || ship.dead) return false;
  if (ship.specKey === DOPPELGANGER_SPEC_KEY) return false;
  if (ship.hulk || ship.escapePodsLaunched !== 0) return false;
  if (isEscapeCapsule(ship)) return false;
  const chance = shipKindFor(kinds, ship.specKey)?.hasEscapePod ?? 0;
  return (
    rngNext(createRngState(forkSeed(world.worldSeed, ship.id, "podfit"))) <
    chance
  );
}
