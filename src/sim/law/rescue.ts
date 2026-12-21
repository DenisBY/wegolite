// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The settlement of rescued crews at docking (LAW-05, D-12, plan 32-12).
 *
 * Oolite's `processEscapePods` (`PlayerEntityContracts.m:61-140` at 7437f22)
 * runs first when the player docks (`PlayerEntity.m:6325-6370`), before the
 * hold is unloaded: every cargo entry with a crew leaves the hold, in hold
 * order (`:73-85`), and each crew member is settled by four branches
 * (`:88-131`):
 *
 * 1. insurance and a legal status: the reward is `(5 + government) x legal`
 *    and the insurance `10 x insurance` decicredits (`:98-99`); the player
 *    captures (paid the reward) when `government > (Ranrot() & 7)` or the
 *    reward is at least the insurance (`:100`), else rescues (paid the
 *    insurance less the reward, which went into the bribe, `:109-110`);
 * 2. insurance only: `10 x insurance` decicredits, a rescue (`:115-120`);
 * 3. a legal status only: `(5 + government) x legal` decicredits, a capture
 *    (`:123-129`);
 * 4. neither: one tonne of Slaves in the manifest and no line (`:132-135`).
 *
 * Each crew member gives a record whose `kind` is the type of Oolite's
 * `playerRescuedEscapePod` script event: `insurance`, `bounty` or `slave`.
 * The first branch's record also carries the other amount its `-alt` text
 * names (the insurance for a capture, the bribe for a rescue) and the draw
 * that picks the `-alt` alternative, as Oolite's `chooseStringForKey` draws
 * `Ranrot() % count`; the UI takes `variant % count`.
 *
 * Every amount is an integer number of decicredits below 2^24 (the largest,
 * `(5 + 7) x 65,535` = 786,420, `MAX_CREW_LEGAL_STATUS`), so Oolite's `float`
 * arithmetic gives exactly the integers computed here.
 *
 * The draws come from the stateless purpose "settle", keyed by the world seed,
 * the player, the docked tick and the rescuee's index (`settleDraw`); never
 * from the player's ejection purpose. Oolite's interstellar case
 * (government 1) never arises: Wegolite has no interstellar space. Oolite's
 * character scripts (`:91-97`) are not modelled: no Wegolite crew has one.
 *
 * Pure: plain values in, a new hold and the records out.
 */

import type { HoldPod } from "../economy/cargo.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import type { CrewRecord } from "../world/crew.js";
import { PLAYER_ID } from "../world/ids.js";

/** The good a crew with neither insurance nor legal status becomes. */
export const SLAVES_KEY = "slaves";

/** `rngNext` returns k / 2^32; this turns it back into the uint32 k. */
const UINT32_RANGE = 4_294_967_296;

/** The constant of Oolite's reward, `5.0 + government` (`:98`, `:126`). */
const REWARD_BASE = 5;

/** Oolite's insurance in decicredits is ten times its credits (`:99`). */
const DECICREDITS_PER_CREDIT = 10;

/** Oolite's `Ranrot() & 7`. */
const GOVERNMENT_DRAW_MASK = 7;

interface SettledBase {
  /** The decicredits this crew member paid the player. */
  readonly paid: number;
  readonly crew: CrewRecord;
}

/** A rescue or a capture with one amount (Oolite's plain texts). */
export interface SettledPlain extends SettledBase {
  readonly kind: "insurance" | "bounty";
}

/**
 * A rescue or a capture of a crew with both insurance and a legal status
 * (Oolite's `-alt` texts): `other` is the second amount the text names (the
 * insurance a capture forgoes, the bribe a rescue paid), `variant` the uint32
 * draw that picks the text.
 */
export interface SettledAlt extends SettledBase {
  readonly kind: "insurance" | "bounty";
  readonly other: number;
  readonly variant: number;
}

/** A crew with neither: one tonne of Slaves, nothing paid, no line. */
export interface SettledSlave extends SettledBase {
  readonly kind: "slave";
}

export type SettlementRecord = SettledPlain | SettledAlt | SettledSlave;

/** What one docking's settlement gives. */
export interface Settlement {
  /** The decicredits the records paid, together. */
  readonly credits: number;
  /** The tonnes of Slaves the manifest gains. */
  readonly slaves: number;
  /** The hold without its crewed entries, in order. */
  readonly hold: readonly HoldPod[];
  /** One record per crewed entry, in hold order. */
  readonly records: readonly SettlementRecord[];
}

/**
 * The `n`th uint32 (from 0) of the settlement stream of the rescuee at
 * `index` in a docking on `tick` in the world of `worldSeed`: the stateless
 * purpose "settle" forked from the world seed and the player's id and mixed
 * with the tick and the index, as `dockFineDraw` keys its stream. No stored
 * stream moves.
 */
export function settleDraw(
  worldSeed: number,
  tick: number,
  index: number,
  n: number,
): number {
  const state = createRngState(
    mix32(
      mix32(forkSeed(worldSeed, PLAYER_ID, "settle"), tick >>> 0),
      index >>> 0,
    ),
  );
  let value = rngNext(state);
  for (let i = 0; i < n; i += 1) value = rngNext(state);
  return value * UINT32_RANGE;
}

/** One crew member's record, by Oolite's four branches. */
function settleOne(
  crew: CrewRecord,
  government: number,
  draw: (n: number) => number,
): SettlementRecord {
  const reward = (REWARD_BASE + government) * crew.legalStatus;
  const insurance = DECICREDITS_PER_CREDIT * crew.insuranceCredits;
  if (crew.insuranceCredits !== 0 && crew.legalStatus !== 0) {
    const capture =
      government > (draw(0) & GOVERNMENT_DRAW_MASK) || reward >= insurance;
    const variant = draw(1);
    return capture
      ? { kind: "bounty", paid: reward, other: insurance, variant, crew }
      : {
          kind: "insurance",
          paid: insurance - reward,
          other: reward,
          variant,
          crew,
        };
  }
  if (crew.insuranceCredits !== 0) {
    return { kind: "insurance", paid: insurance, crew };
  }
  if (crew.legalStatus !== 0) return { kind: "bounty", paid: reward, crew };
  return { kind: "slave", paid: 0, crew };
}

/**
 * Settle the crewed entries of `hold` at a station of `government`, for a
 * docking on `tick` in the world of `worldSeed` (see the module doc). The
 * crewed entries leave the returned hold in order and only they, so a second
 * call on that hold finds none. Never mutates its inputs.
 */
export function settleRescuees(
  hold: readonly HoldPod[],
  government: number,
  worldSeed: number,
  tick: number,
): Settlement {
  const kept: HoldPod[] = [];
  const records: SettlementRecord[] = [];
  let credits = 0;
  let slaves = 0;
  for (const pod of hold) {
    if (pod.crew === undefined) {
      kept.push(pod);
      continue;
    }
    const index = records.length;
    const record = settleOne(pod.crew, government, (n) =>
      settleDraw(worldSeed, tick, index, n),
    );
    records.push(record);
    credits += record.paid;
    if (record.kind === "slave") slaves += 1;
  }
  return { credits, slaves, hold: kept, records };
}
