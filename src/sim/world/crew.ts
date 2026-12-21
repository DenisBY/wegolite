// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The capsule crew record (FOUND-21, snapshot v6, plan 27-02): one crew member
 * of an NPC ship, or of the escape capsule it launched, as data only.
 *
 * Oolite keeps a ship's crew as `OOCharacter` objects (`OOCharacter.h:34-42`).
 * At abandonment the crew moves into the main pod and each member takes the
 * ship's legal status ORed into its own (`launchEscapeCapsule`,
 * `ShipEntity.m:10827-10838`); when the player docks with the pod in the hold,
 * the legal status, the insurance and the generated name decide the rescue
 * (`processEscapePods`, `PlayerEntityContracts.m:61-145`). Phase 32 creates the
 * record at abandonment, from the reserved stateless "crew" RNG purpose, and
 * settles it at docking; Phase 27 only carries it.
 *
 * The record keeps what Oolite's character cannot re-derive: the six bytes of
 * `_genSeed` (`OOCharacter.m` `randomCharacterWithRole:`, each
 * `Ranrot() & 0xff`), `_originSystem`, `_legalStatus` and `_insuranceCredits`.
 * The name, short description and species are generated from the seed and the
 * origin system (Phase 32), so they are not stored.
 */

import {
  CREW_INSURANCE_VALUES,
  MAX_CREW_LEGAL_STATUS,
  MAX_CREW_SEED_BYTE,
  MAX_SYSTEM_INDEX,
} from "./limits.js";

/** Oolite's `Random_Seed` bytes a to f of a character (`_genSeed`). */
export type CrewSeed = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
];

/** One crew member (see the module doc). Every field is an integer. */
export interface CrewRecord {
  /** `_genSeed`: six bytes, each 0 to `MAX_CREW_SEED_BYTE`. */
  readonly seed: CrewSeed;
  /** `_originSystem`: a galaxy-local system index, 0 to `MAX_SYSTEM_INDEX`. */
  readonly originSystem: number;
  /** `_legalStatus`: 0 to `MAX_CREW_LEGAL_STATUS`. */
  readonly legalStatus: number;
  /** `_insuranceCredits` in whole credits: one of `CREW_INSURANCE_VALUES`. */
  readonly insuranceCredits: number;
}

/** The keys of a crew record, the only own keys a valid record holds. */
const CREW_KEYS = [
  "seed",
  "originSystem",
  "legalStatus",
  "insuranceCredits",
] as const;

/** The number of bytes in a crew seed (Oolite's `Random_Seed`, a to f). */
export const SEED_BYTES = 6;

const isIntegerIn = (value: unknown, max: number): boolean =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= max;

/**
 * Whether `seed` is an array of exactly `SEED_BYTES` own integer bytes in
 * `0..MAX_CREW_SEED_BYTE`. Each index is checked as an own property, so a
 * sparse array (a hole, which `every` would skip) is refused.
 */
function isSeed(seed: unknown): boolean {
  if (!Array.isArray(seed) || seed.length !== SEED_BYTES) return false;
  const bytes: readonly unknown[] = seed;
  for (let i = 0; i < SEED_BYTES; i += 1) {
    if (
      !Object.hasOwn(bytes, i) ||
      !isIntegerIn(bytes[i], MAX_CREW_SEED_BYTE)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Whether `value` is a valid crew record: an object whose own keys are exactly
 * the record's four, whose `seed` is an array of exactly six own integer bytes
 * in `0..MAX_CREW_SEED_BYTE` (no hole), whose origin system and legal status
 * are integers within `MAX_SYSTEM_INDEX` and `MAX_CREW_LEGAL_STATUS`, and whose
 * insurance is one of `CREW_INSURANCE_VALUES`. Reads only own properties and
 * never throws.
 */
export function isCrewRecord(value: unknown): value is CrewRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  if (
    Object.keys(value).length !== CREW_KEYS.length ||
    !CREW_KEYS.every((key) => Object.hasOwn(value, key)) ||
    !("seed" in value) ||
    !("originSystem" in value) ||
    !("legalStatus" in value) ||
    !("insuranceCredits" in value)
  ) {
    return false;
  }
  const { seed, originSystem, legalStatus, insuranceCredits } = value;
  return (
    isSeed(seed) &&
    isIntegerIn(originSystem, MAX_SYSTEM_INDEX) &&
    isIntegerIn(legalStatus, MAX_CREW_LEGAL_STATUS) &&
    typeof insuranceCredits === "number" &&
    CREW_INSURANCE_VALUES.includes(insuranceCredits)
  );
}

/**
 * The hash text of a crew record: the six seed bytes, the origin system, the
 * legal status and the insurance, nine integers joined by ".". It holds no
 * `,`, `;`, `|` or `+`, so it can follow a pod's amount after a `+`.
 */
export function crewHashText(crew: CrewRecord): string {
  return [
    ...crew.seed,
    crew.originSystem,
    crew.legalStatus,
    crew.insuranceCredits,
  ]
    .map((n) => String(n))
    .join(".");
}

/** A copy of `crew` that shares no array or object with it. */
export function copyCrew(crew: CrewRecord): CrewRecord {
  const [a, b, c, d, e, f] = crew.seed;
  return {
    seed: [a, b, c, d, e, f],
    originSystem: crew.originSystem,
    legalStatus: crew.legalStatus,
    insuranceCredits: crew.insuranceCredits,
  };
}
