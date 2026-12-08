// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `noteLostTarget` (`ShipEntity.m:8774-8797`) for a ship that loses its target
 * by what another ship does (AI-12, plan 24-15), or because it is a police ship
 * and so is its target (`:2147-2150`, plan 25-03).
 * `noteLostTargetAndGoIdle` (`../npc/target.ts`) is the steering's own.
 */

import type { Entity } from "./entity.js";
import { NO_ENTITY } from "./ids.js";
import { postAiEvent } from "./world.js";
import type { World } from "./world.js";

/**
 * `entity` has no target any more and hears one `shipTargetLost`; its behaviour
 * and frustration stay. `a` is the target only while it is in the world, as
 * Oolite passes nil for an invalid one (8785, 8638-8656): a pod on its way into
 * a scoop is valid, a pod in a hold is not. `b` is the target it held, whose
 * defence target and aggressor entries the delivery clears (8779-8789); a ship
 * with no target or with itself as its target has none.
 */
export function noteLostTarget(world: World, entity: Entity): void {
  const held = entity.nav.targetId;
  entity.nav.targetId = NO_ENTITY;
  postAiEvent(world, {
    to: entity.id,
    name: "shipTargetLost",
    ...(world.store.get(held) === undefined ? {} : { a: held }),
    ...(held === NO_ENTITY || held === entity.id ? {} : { b: held }),
  });
}
