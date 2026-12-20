// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * An NPC's hold: one ordered list of pods, index 0 the eject position (Phase 24
 * D-08, plan 24-06). The priority AI's view (`WorldView.holdComposition` and
 * `cargoSpace`) and the pods a kill releases (`killShip`) read this one list,
 * as Oolite keeps one `cargo` array per ship (`ShipEntity.m:7229-7267`,
 * `7814-7879`).
 *
 * The list is the pods the ship scooped (`Entity.holdScooped`, newest first) and
 * then the pods it spawned with, without the `Entity.holdDumped` that already
 * left through the front. Only those two deltas are stored. `Entity.cargo` is
 * the number of pods the ship spawned with and never changes; their contents,
 * derived on each read, are one
 * `drawPodContents` call for that count on the stateless "hold" fork of the
 * world seed and the ship's id. The draw takes every commodity before every
 * amount, so it is not prefix-stable: the spawn hold is always drawn whole, for
 * the spawn count, and the dumped pods are cut from its front after the draw.
 *
 * A dump is a peek and a commit: the dumper reads `npcHoldFront`, spawns the
 * pod, and calls `npcHoldCommitDump` only when the spawn succeeded, so a refused
 * spawn changes neither the hold nor the hash.
 *
 * Oolite fixes a pod's commodity when the ship gets its cargo (`setCargoFlag:`,
 * `ShipEntity.m:7347-7371`, a list of template pods) and draws its amount when
 * the template becomes a real pod, at the release or the dump
 * (`cargoPodFromTemplate:`, `Universe.m:3863-3878`). Here both are fixed with
 * the hold; a pod that leaves the ship has the same distribution either way.
 * Until then a template has amount 1 (`Universe.m:9334-9346`), so the AI's view
 * counts 1 for each spawn pod and the real amount only for a scooped pod
 * (FIDELITY, "Trader hold for the AI's profit test").
 *
 * `debris.ts` never imports this module at run time: the release gets the hold
 * as a parameter, because this module reads the pod draw from `debris.ts`.
 */

import type { HoldPod } from "../economy/cargo.js";
import { createRngState, forkSeed } from "../rng.js";
import { copyCrew } from "./crew.js";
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

/** The stored part of a hold. */
type StoredHold = Pick<Entity, "cargo" | "holdScooped" | "holdDumped">;

/** How many spawn pods left the hold, held to `0..spawn count`. */
function dumpedCountOf(entity: StoredHold): number {
  const dumped = entity.holdDumped;
  return Number.isSafeInteger(dumped) && dumped > 0
    ? Math.min(dumped, spawnCountOf(entity))
    : 0;
}

/** How many pods `entity` holds (`[cargo count]`), without any draw. */
export function npcHoldCount(entity: StoredHold): number {
  return (
    entity.holdScooped.length + spawnCountOf(entity) - dumpedCountOf(entity)
  );
}

/**
 * Put a scooped pod at the front of the hold (`[cargo insertObject:other
 * atIndex:0]`, `ShipEntity.m:11343`). False, changing nothing, when the hold
 * already has `MAX_ENTITY_CARGO` pods; whether the hull has room is the
 * caller's question (`canScoop:`). A pod with a crew (a salvaged escape
 * capsule, plan 32-08) keeps a copy of it; a pod with none stores no `crew`
 * key.
 */
export function npcHoldScoop(entity: StoredHold, pod: HoldPod): boolean {
  if (npcHoldCount(entity) >= MAX_ENTITY_CARGO) return false;
  const { commodity, amount, crew } = pod;
  entity.holdScooped.unshift({
    commodity,
    amount,
    ...(crew === undefined ? {} : { crew: copyCrew(crew) }),
  });
  return true;
}

/**
 * Take the front pod (`npcHoldFront`) out of the hold, after its dump
 * succeeded; nothing on an empty hold.
 */
export function npcHoldCommitDump(entity: StoredHold): void {
  if (entity.holdScooped.length > 0) {
    entity.holdScooped.shift();
    return;
  }
  const dumped = dumpedCountOf(entity);
  if (dumped < spawnCountOf(entity)) entity.holdDumped = dumped + 1;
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
  entity: StoredHold & Pick<Entity, "id" | "cargoKind" | "role">,
  content: HoldContent,
): readonly (HoldPod | null)[] {
  const spawned = spawnHold(world, entity, content, spawnCountOf(entity));
  return [...entity.holdScooped, ...spawned.slice(dumpedCountOf(entity))];
}

/**
 * The pod that leaves next (index 0 of `currentHold`): `null` for an anonymous
 * pod, `undefined` for an empty hold. Changes nothing.
 */
export function npcHoldFront(
  world: Pick<World, "worldSeed">,
  entity: StoredHold & Pick<Entity, "id" | "cargoKind" | "role">,
  content: HoldContent,
): HoldPod | null | undefined {
  return currentHold(world, entity, content)[0];
}
