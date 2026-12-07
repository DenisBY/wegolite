// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC's hold: one ordered list of pods, index 0 the eject position (Phase 24
 * D-08, plan 24-06). The priority AI's view (`WorldView.holdComposition` and
 * `cargoSpace`) and the pods a kill releases (`killShip`) read this one list,
 * as Oolite keeps one `cargo` array per ship (`ShipEntity.m:7229-7267`,
 * `7814-7879`).
 *
 * The list is derived, not stored pod by pod. `Entity.cargo` is the number of
 * pods the ship spawned with and never changes; their contents are one
 * `drawPodContents` call for that count on the stateless "hold" fork of the
 * world seed and the ship's id. The draw takes every commodity before every
 * amount, so it is not prefix-stable: the spawn hold is always drawn whole, for
 * the spawn count.
 *
 * Oolite fixes a pod's commodity when the ship gets its cargo (`setCargoFlag:`,
 * `ShipEntity.m:7347-7371`, a list of template pods) and draws its amount when
 * the template becomes a real pod, at the release or the dump
 * (`cargoPodFromTemplate:`, `Universe.m:3863-3878`). Here both are fixed with
 * the hold; a pod that leaves the ship has the same distribution either way
 * (FIDELITY, "Trader hold for the AI's profit test").
 *
 * `debris.ts` never imports this module at run time: the release gets the hold
 * as a parameter, because this module reads the pod draw from `debris.ts`.
 */

import type { HoldPod } from "../economy/cargo.js";
import { createRngState, forkSeed } from "../rng.js";
import { drawPodContents, resolvePodCargoKind } from "./debris.js";
import type { DebrisContent } from "./debris.js";
import type { Entity } from "./entity.js";
import { MAX_ENTITY_CARGO, MAX_UINT32 } from "./limits.js";
import type { World } from "./world.js";

/**
 * The content the spawn hold is drawn from: the goods and the system's
 * first-generation market. The kill's `DebrisContent` and the AI view's
 * `AiSystemFacts` both carry them.
 */
export type HoldContent = Pick<DebrisContent, "goods" | "market">;

/** The pods the ship spawned with: `cargo` when it is in the domain, else 0. */
function spawnCountOf(entity: Pick<Entity, "cargo">): number {
  const cargo = entity.cargo;
  return Number.isSafeInteger(cargo) && cargo >= 0 && cargo <= MAX_ENTITY_CARGO
    ? cargo
    : 0;
}

/** How many pods `entity` holds (`[cargo count]`), without any draw. */
export function npcHoldCount(entity: Pick<Entity, "cargo">): number {
  return spawnCountOf(entity);
}

/**
 * The `count` pods the ship spawned with, in eject order. A pod is `null`
 * (anonymous) where the content cannot name its contents: no `goods` or no
 * `market`, no usable good, or an id outside the fork's domain.
 */
function spawnHold(
  world: Pick<World, "worldSeed">,
  entity: Pick<Entity, "id" | "cargoKind" | "role">,
  content: HoldContent,
  count: number,
): (HoldPod | null)[] {
  const pods = new Array<HoldPod | null>(count).fill(null);
  const { goods, market } = content;
  const { id } = entity;
  if (
    count === 0 ||
    !Array.isArray(goods) ||
    !Array.isArray(market) ||
    !Number.isSafeInteger(id) ||
    id < 0 ||
    id > MAX_UINT32
  ) {
    return pods;
  }
  const drawn = drawPodContents(
    resolvePodCargoKind(entity),
    createRngState(forkSeed(world.worldSeed, id, "hold")),
    goods,
    market,
    count,
  );
  // The draw returns fewer entries than asked when no good is usable.
  return pods.map((none, i) => drawn[i] ?? none);
}

/**
 * The pods `entity` holds now, index 0 the eject position: exactly
 * `npcHoldCount(entity)` entries, `null` for an anonymous pod. A pure function
 * of the world seed, the entity and the content; it advances no stored stream.
 */
export function currentHold(
  world: Pick<World, "worldSeed">,
  entity: Pick<Entity, "id" | "cargo" | "cargoKind" | "role">,
  content: HoldContent,
): readonly (HoldPod | null)[] {
  return spawnHold(world, entity, content, spawnCountOf(entity));
}
