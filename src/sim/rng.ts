// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The serialisable simulation stream and the world-seed derivation (FOUND-12,
 * D-02, D-04).
 *
 * `RngState` is plain data (one unsigned 32-bit integer), so a world that holds
 * streams can be hashed and snapshotted, and a state that goes through
 * `JSON.stringify` and `JSON.parse` mid-sequence continues identically. The
 * draw is mulberry32 with the exact arithmetic `createSeededRandom` has always
 * used; `createSeededRandom` in `./math.ts` now wraps a `RngState`.
 *
 * `fmix32`, `mix32`, `worldSeedFor` and `forkSeed` are the one-way world-seed
 * contract (D-02): once Phase 11 persists the world epoch, changing one bit of
 * their arithmetic re-rolls every saved world and needs a save migration. They
 * are pinned by literal vectors in tests/sim/rng.test.ts. The module has no
 * imports and no DOM, clock or platform-randomness access.
 */

/** One mulberry32 stream. Plain data: an unsigned 32-bit integer. */
export interface RngState {
  s: number;
}

/** A fresh stream from `seed` (coerced to an unsigned 32-bit integer). */
export function createRngState(seed: number): RngState {
  return { s: seed >>> 0 };
}

/**
 * Advance `state` one draw and return a value in [0, 1). The arithmetic is the
 * mulberry32 closure `createSeededRandom` shipped with, unchanged: the arrival
 * goldens and the pinned vectors depend on every bit of it.
 */
export function rngNext(state: RngState): number {
  state.s = (state.s + 0x6d2b79f5) >>> 0;
  let t = state.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}

/**
 * The 32-bit MurmurHash3 finaliser (public domain, Austin Appleby). A bijection
 * on the unsigned 32-bit integers. Part of the one-way world-seed contract
 * (D-02): do not change a constant or a shift.
 */
export function fmix32(h: number): number {
  let x = h >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

/**
 * `mix32(a, b) = fmix32(a ^ fmix32(b + 0x9e3779b9))` over unsigned 32-bit
 * integers. A bijection in each argument: for a fixed `a` two `b` never collide,
 * and for a fixed `b` two `a` never collide. Part of the one-way world-seed
 * contract (D-02): do not change it.
 */
export function mix32(a: number, b: number): number {
  return fmix32(((a >>> 0) ^ fmix32((b + 0x9e3779b9) >>> 0)) >>> 0);
}

/**
 * What a stream is for. "world" is the world-level stream (entity id 0). "cargo"
 * is a stateless purpose (plan 15-03, code 4): the populator forks it per spawn
 * to draw one cargo count and discards it, so it is never stored on an entity.
 * "damage" is a stateless purpose too (Phase 19, code 5): forked per
 * player-damage tick and never stored.
 *
 * The four purposes of milestone v2.4 (FOUND-20, plan 21-03) are registered
 * now so later phases only add call sites, and are stateless as well (never
 * stored on an entity, never in `ENTITY_RNG_PURPOSES`):
 *  - "pod" (code 6): the contents of a pod at release (plan 21-14), unused
 *    since plan 24-06 (a released pod's contents come from "hold"); the code
 *    stays taken;
 *  - "scoop" (code 7): the roll for a scoop fitting (`npcHasScoop`,
 *    `src/sim/npc/stats.ts`, plan 24-16), forked per read;
 *  - "repop" (code 8): the repopulation draws (Phase 26);
 *  - "inj" (code 9): the spawn-time roll for fuel injectors (Phase 22).
 *
 * "pop" (code 10, plan 22-06) is the initial population's stream, stateless
 * like the others: it is forked once per populator entry (the entry ordinal is
 * the entity id) and then per group and per draw site
 * (`src/sim/world/population/streams.ts`), never stored on an entity and never
 * in `ENTITY_RNG_PURPOSES`.
 *
 * "hold" (code 11, plan 23-14) is the hold a ship spawned with, stateless:
 * `currentHold` (`src/sim/world/npc-hold.ts`, Phase 24 D-08) forks it per read
 * from the world seed and the ship's id, draws the hold through the one goods
 * sampler (`drawPodContents`) and discards it, so it is never stored on an
 * entity, never in `ENTITY_RNG_PURPOSES`, and takes nothing from the "ai" or
 * "combat" streams. The priority AI's view and the pods a kill releases read
 * the same list.
 *
 * "eject" (code 12, plan 24-08) is the direction jitter and the orientation of a
 * jettisoned pod, stateless: `ejectPod` (`src/sim/world/eject.ts`) forks it per
 * dump from the world seed and the dumping ship's id, mixes in the tick and
 * discards it. A ship dumps at most one pod per tick, so the pair names one dump.
 *
 * "stationstart" (code 15, plan 26-11) is the main station's first evaluation,
 * stateless: `startStation` (`src/sim/world/station-responder.ts`) forks it
 * once per populate from the world seed and the station's id, takes one draw
 * and discards it, so no other stream moves.
 *
 * The four purposes of milestone v2.5 (Phase 27, plan 27-05) are reserved now
 * so later phases only add call sites, and are stateless as well (never stored
 * on an entity, never in `ENTITY_RNG_PURPOSES`):
 *  - "podfit" (code 16): the `has_escape_pod` fitting roll of an NPC, forked
 *    per read like "scoop" (Phase 32). Its one consumer is `npcHasEscapePod`
 *    (`./world/pod-fit.ts`, plan 32-07's leaf module);
 *  - "abandon" (code 17): the abandonment draws of an NPC losing a fight
 *    (Phase 32). Its one consumer is `./world/abandon.ts` (plan 32-07);
 *  - "crew" (code 18): the character of a capsule's crew (Phase 32). Its one
 *    consumer is `makeCrew` (`./world/crew-character.ts`, plan 32-02);
 *  - "rescue" (code 19): the player's ejection draws, which are the rescue
 *    clock advance alone (Phase 31; research pitfall 25: the rescue clock
 *    draws from this purpose, never from "eject"; the doppelganger's roll is
 *    not drawn, FIDELITY E-430). Its one consumer is `rescueClockDelta`
 *    (`./player/escape-pod.ts`, plan 31-03), which forks it from the world
 *    seed and the player's id and mixes in the eject tick.
 *
 * "settle" (code 20, plan 32-12) is the dock settlement's draws, stateless:
 * `settleDraw` (`./law/rescue.ts`) forks it per docking from the world seed
 * and the player's id, mixes in the docked tick and the rescuee's index and
 * discards it (Oolite's `Ranrot() & 7` of `processEscapePods` and the choice
 * of the `-alt` text). Never "rescue", which is the player's ejection.
 *
 * The four purposes of milestone v2.6 (Phase 34, plan 34-06) are reserved now
 * so later phases only add call sites. Each is stateless (never stored on an
 * entity, never in `ENTITY_RNG_PURPOSES`); the first three have no consumer yet:
 *  - "ecmfit" (code 21): does this ship fit an E.C.M., the `has_ecm` roll
 *    (`ShipEntity.m:336`), forked per read like "podfit" (Phase 38);
 *  - "missilefit" (code 22): the type of each missile a ship starts with
 *    (`selectMissile`, `ShipEntity.m:3433-3487`; Phase 38);
 *  - "missilelaunch" (code 23): an NPC's launch. First the roll whether it
 *    launches (`considerFiringMissile`, `ShipEntity.m:10521-10532`), then,
 *    from the same stream, the pick of the missile from its load (Oolite's
 *    `floor(randf() * missiles)`, `ShipEntity.m:10598-10601`), so the pick
 *    needs no purpose of its own (Phase 38);
 *  - "ecmproof" (code 24): how a hardened missile answers an E.C.M. pulse
 *    (`_ecmProofMissileResponse`, `oolite-missileAI.js:88-105`; Phase 35).
 *    Its one consumer is `ecmProofAnswer` (`./world/ecm-proof.ts`, plan
 *    35-12), which mixes in the tick and the source of the pulse.
 * `tests/guards/v26-seams-tripwire.test.ts` fails on a fork of any of them
 * outside this file until its phase gives it a home.
 */
export type RngPurpose =
  | "world"
  | "ai"
  | "combat"
  | "cargo"
  | "damage"
  | "pod"
  | "scoop"
  | "repop"
  | "inj"
  | "pop"
  | "hold"
  | "eject"
  | "station"
  | "dockfine"
  | "stationstart"
  | "podfit"
  | "abandon"
  | "crew"
  | "rescue"
  | "settle"
  | "ecmfit"
  | "missilefit"
  | "missilelaunch"
  | "ecmproof";

/**
 * The per-entity purposes whose streams are stored; "world" is forked with
 * entity id 0. "cargo", "damage", "pod", "scoop", "repop", "inj", "pop",
 * "hold", "eject", "station", "dockfine" and "stationstart" are not listed:
 * each is forked per spawn, per populate, per tick, per event or per read and
 * never stored ("station", plan 25-12: the
 * setup accuracy of the main station and the buoys, read per call; plan
 * 25-13: the main station's decisions, forked per tick and mixed with the
 * tick, `stationRandomFor` in `./world/station-responder.ts`). "dockfine"
 * (code 14, plan 25-16) is the fine roll of a docking by computer, forked
 * per docking from the world seed and the player's id and mixed with the
 * tick (`dockFineDraw` in `./law/dock-check.ts`). The v2.5 purposes
 * "podfit", "abandon", "crew" and "rescue" are not listed either: each is
 * forked per read or per event and never stored ("rescue" per ejection,
 * mixed with the eject tick, `rescueClockDelta` in `./player/escape-pod.ts`).
 * Nor is "settle" (plan 32-12), forked per docking and rescuee
 * (`settleDraw` in `./law/rescue.ts`), nor the v2.6 purposes "ecmfit",
 * "missilefit", "missilelaunch" and "ecmproof" (plan 34-06).
 */
export const ENTITY_RNG_PURPOSES = ["ai", "combat"] as const;

/**
 * Fixed integer purpose codes (D-04). Looked up by key, never iterated and
 * never derived from array order, so adding a purpose cannot renumber another.
 * Part of the one-way contract: do not change an existing code.
 */
export const RNG_PURPOSE_CODES: Readonly<Record<RngPurpose, number>> =
  Object.freeze({
    world: 1,
    ai: 2,
    combat: 3,
    cargo: 4,
    damage: 5,
    pod: 6,
    scoop: 7,
    repop: 8,
    inj: 9,
    pop: 10,
    hold: 11,
    eject: 12,
    station: 13,
    dockfine: 14,
    stationstart: 15,
    podfit: 16,
    abandon: 17,
    crew: 18,
    rescue: 19,
    settle: 20,
    ecmfit: 21,
    missilefit: 22,
    missilelaunch: 23,
    ecmproof: 24,
  });

const MAX_UINT32 = 0xffffffff;

function requireFiniteSeed(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number, got ${value}`);
  }
}

function requireUint32Integer(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > MAX_UINT32) {
    throw new RangeError(
      `${name} must be an integer in [0, ${MAX_UINT32}], got ${value}`,
    );
  }
}

/**
 * The world seed of one world: `mix32(marketSeed, epoch)` (D-02). `epoch` must
 * be an integer in [0, 0xffffffff] and `marketSeed` a finite number (coerced to
 * unsigned 32 bits); anything else is a programming error at a module boundary
 * and throws a RangeError naming the argument. Fixed-step callers
 * (`worldLifecycle.begin` in plan 08-15) guard `epoch < 0xffffffff` before
 * calling, so the RangeError is unreachable in the frame loop.
 */
export function worldSeedFor(marketSeed: number, epoch: number): number {
  requireFiniteSeed("marketSeed", marketSeed);
  requireUint32Integer("epoch", epoch);
  return mix32(marketSeed, epoch);
}

/**
 * The seed of one entity stream forked from a world:
 * `mix32(mix32(worldSeed, entityId), RNG_PURPOSE_CODES[purpose])` (D-04).
 * `entityId` must be an integer in [0, 0xffffffff], `worldSeed` a finite number
 * and `purpose` one of the own keys of RNG_PURPOSE_CODES; anything else throws a
 * RangeError naming the argument (an inherited key such as "constructor" would
 * otherwise read a function and fork a silent degenerate seed). Fixed-step
 * callers (`store.allocate` and `spawnEntity` in plan 08-05) guard
 * `nextId <= 0xffffffff` before calling, so the RangeError is unreachable in the
 * frame loop.
 */
export function forkSeed(
  worldSeed: number,
  entityId: number,
  purpose: RngPurpose,
): number {
  requireFiniteSeed("worldSeed", worldSeed);
  requireUint32Integer("entityId", entityId);
  if (!Object.hasOwn(RNG_PURPOSE_CODES, purpose)) {
    throw new RangeError(`purpose must be a known RngPurpose, got ${purpose}`);
  }
  return mix32(mix32(worldSeed, entityId), RNG_PURPOSE_CODES[purpose]);
}
