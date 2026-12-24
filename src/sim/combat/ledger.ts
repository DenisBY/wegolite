// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The damage ledger (FOUND-19, D-12, D-13).
 *
 * Every hit of a tick is queued as a `HitRecord` while the shots resolve
 * (`./step.ts`) and applied here, after the world step, in the order the shots
 * resolved (ascending shooter id). Damage is never applied from inside a handler
 * or mid-resolution (RESEARCH A6, Pitfall 7), so one shot cannot change what a
 * later shot of the same tick sees.
 *
 * Oolite lowers a ship's energy in `takeEnergyDamage` and calls
 * `becomeExplosion` once it is at 0 or below. Here the ledger lowers the energy
 * and reports which victims reached 0; `killShip` (`../world/kill.ts`) marks
 * them dead afterwards. The ledger itself marks nothing dead.
 *
 * Every record applies before lethality is decided (the Phase 13 rule that
 * damage is never applied mid-resolution). A ship, pod or buoy that an earlier
 * record of the same call brought to 0 is doomed: in Oolite it is already dead
 * (`getDestroyedBy:` at the lethal hit) and `takeEnergyDamage` returns at once
 * for a dead ship (`ShipEntity.m:11420-11421`), so a later record on it is
 * skipped: no write, no `shipHit`, no `HitReaction` (plan 23-21, the folded
 * todo `2026-11-17-skip-shiphit-for-a-doomed-target.md`). Two hits in one tick
 * on a ship that the first kills give one `shipHit` and one `shipDestroyed`.
 *
 * The player is a target too: a laser hit on the player goes through
 * `routeDamage` (the facing shield first, then energy, heating the cabin), a
 * collision's scrape through `routeScrapeDamage` (the same shield rule, no heat,
 * CBT-18), a missile's blast through `routeDamage` as a laser hit, a burning
 * cabin through `routeHeatDamage` (both shields alike, then energy, DEATH-07),
 * and a contact with a body through none (below).
 * The lethal decision is taken here, at the damage point and before the floor
 * (D-04): a record is lethal when the player is in flight, the damage past the
 * shield is above 0 and the bank before the record minus that damage is at or
 * below 0. The first such record of a call sets `outcome.playerDeath` from
 * `playerDeathCause` (`./death.ts`) and every later player record of the call
 * is skipped, as is any record once the player is dead (`PlayerEntity.m:5607`,
 * `:5707`); `resolveShots` then calls `killPlayer` once. A shield that absorbs
 * the whole hit never kills. The bank still floors at 0 for display (D-13).
 *
 * Contact with the planet or the sun (kind `"stellar"`, DEATH-03, Phase 29,
 * `./stellar.ts`) is no damage: Oolite destroys the ship at once
 * (`getDestroyedBy:damageType:`, `ShipEntity.m:11003-11010`). Its record takes
 * neither route and its amount is not read: it empties the bank of a player in
 * flight, or the energy of a ship, missile, pod or plate, and is lethal. It
 * drains no shield, posts no `shipHit`, makes no reaction, rolls no internal
 * damage and credits nobody.
 *
 * A burning cabin (kind `"heat"`, Phase 30, D-10, `./heat.ts`) is damage like
 * the others and lethal by the same test, but no hit: it posts no `shipHit`,
 * makes no reaction and rolls no internal damage (`takeHeatDamage:`,
 * `PlayerEntity.m:5755-5783`, has no such loop). On an NPC ship or a missile
 * (AI-16, `ShipEntity.m:11678-11705`) it lowers the energy alone and, at 0 or
 * below, collects the ship credited to `NO_ENTITY`, whatever the record's
 * source; a pod, plate or wreck takes none.
 *
 * A missile's blast (kind `"blast"`, CBT-22, Phase 35, `./blast.ts`) is the
 * same `takeEnergyDamage` as a laser hit, but with two identities
 * (`from:self becauseOf:[self owner]`, `ShipEntity.m:7639-7643`). `source` is
 * the missile: the hit event names it, and its place at the blast against the
 * victim's own then decides the shield (`PlayerEntity.m:5627-5646`).
 * `responsible` is the launcher: the reaction, the offence and the kill are
 * its, as `becauseOf` is the hunter (`ShipEntity.m:11446-11465`,
 * `:11557-11562`). It is the only record that reaches a wreck, whose energy is
 * the burn time it has left: `dealEnergyDamage` picks every ship entity in
 * range, and `isWreckage` stops collisions alone (`ShipEntity.m:1865`).
 *
 * The salvo rule: a missile that an earlier entry of the call destroyed, by a
 * shot or by another missile's blast, does not detonate, because in Oolite it
 * is gone before its own turn comes. So a blast whose `source` is already
 * lethal is skipped. The end of a missile that did detonate, or that ended in
 * another way of its own, is therefore an entry of its own behind its blast
 * (`MissileEndEntry`): it takes no damage, it is simply over.
 *
 * A hit that gets past the shield also rolls the player's internal damage
 * (CBT-08, Phase 19, `./internal-damage.ts`) when the app supplies the facts
 * (`CombatOptions.internalDamage`) and a world exists. Oolite rolls the gate
 * loop only in the `else` of `energy <= 0.0` for a laser hit or a blast
 * (`PlayerEntity.m:5683-5697`) and always for a scrape
 * (`PlayerEntity.m:5746-5752`), on the damage that got past the shield
 * (`DamageResult.applied`). One stream (`internalDamageSeed(worldSeed, tick)`)
 * and one work copy serve every player record of the call, in ledger order, so
 * a later record cannot damage what an earlier one already took. The work's pods
 * are the combat state's stored hold itself (Phase 24, D-01): a destroyed pod
 * leaves `combat.hold`, as Oolite removes it from `cargo`. A laser hit
 * that empties the bank rolls nothing (the player is dead, faithful); a scrape
 * that empties it still rolls, which is not Oolite's result for equipment
 * (`getDestroyedBy:` removes all equipment before the roll loop,
 * `PlayerEntity.m:6220`), so an `equipmentDamaged` can sit on the death tick as
 * a recorded artefact that is never saved.
 *
 * A static target (`../world/statics.ts`) is one of two kinds (Phase 18,
 * CBT-17). The main station only absorbs a hit (A6): the record posts
 * `shipHit` with `shield: false` and writes and collects nothing, so it is
 * never lethal and changes no hashed state. Oolite's main station lowers its
 * energy only while the amount is below its energy and recharges 100 per
 * second (`StationEntity.m:1110-1160`): a 15-point dip on 25,000 is gone in
 * 0.15 s and nothing reads it. A buoy holds damage in `World.staticHealth`
 * (250 energy): its health is read once, the floored result written once, and
 * it is collected once when it reaches 0 from above; `resolveShots` then
 * announces it through `destroyBuoy` (`../world/kill.ts`). A record on a buoy
 * already at 0 before this ledger call changes nothing; one brought to 0 by
 * an earlier record of the same call still shows as a hit, as a doomed ship's
 * does.
 *
 * A buoy's frangible subentity (PD-01) is a static target id too (6 for the
 * witchpoint buoy, 7 for the nav buoy). Its record lowers
 * `World.buoys[key].subentityEnergy` (200, Oolite's default `max_energy`,
 * `ShipEntity.m:291`) and posts `shipHit`; it is never lethal and collects
 * nothing, because detachment is the 0 itself: the write that reaches 0 also
 * clears the sticky `subentityTakingDamage` (`subEntityDied`,
 * `ShipEntity.m:8187-8188`), and from then on the subentity is no beam part
 * and nothing recharges it. A record on a detached subentity, or on the
 * subentity of a buoy that is destroyed (before this call, or by an earlier
 * record of it), changes nothing. Oolite would explode the detached part and
 * scatter its debris; Wegolite draws neither (a FIDELITY divergence, PD-01).
 *
 * A pod or plate (kind `cargo`, D-07) takes a hit as a ship does: its energy
 * (1) is its health, so one pulse collects it, and `killShip` then marks it
 * dead silently (no `shipDestroyed`, no debris). Oolite draws a small
 * explosion for it; Wegolite draws none (a FIDELITY divergence).
 *
 * Total (D-15): a record with a non-finite or non-positive amount (but for a
 * `"stellar"` one, whose amount is not read), a target that is missing, dead or
 * of a kind that takes no such hit (`takesHit`), a record on a non-player
 * target applied to a world that was not stepped, and a record on a target
 * doomed earlier in the call are skipped, never thrown on.
 */

import type { DamageKind, PlayerDeathCause, SimEvent } from "../events.js";
import type { FlightState } from "../flight/state.js";
import { rotate, sub, vec } from "../math.js";
import type { Vec3 } from "../math.js";
import { createRngState, rngNext } from "../rng.js";
import type { RngState } from "../rng.js";
import { isCraftKind } from "../world/entity.js";
import type { Entity } from "../world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../world/ids.js";
import type { EntityId, EntityKind } from "../world/ids.js";
import type { SystemLayout } from "../world/layout.js";
import {
  buoySubentityTargetById,
  isBuoyDestroyed,
  staticTargetById,
} from "../world/statics.js";
import type { World } from "../world/world.js";
import { PLAYER_HEAT_INSULATION } from "./constants.js";
import { playerDeathCause } from "./death.js";
import { npcHitHeat } from "./heat.js";
import {
  internalDamageSeed,
  internalDamageWork,
  rollInternalDamage,
} from "./internal-damage.js";
import type {
  InternalDamageFacts,
  InternalDamageWork,
} from "./internal-damage.js";
import { routeDamage, routeHeatDamage, routeScrapeDamage } from "./shields.js";
import type { PlayerCombatState } from "./state.js";

/**
 * One hit queued during resolution and applied after every shot is resolved.
 *
 * `kind` says which half of Oolite's damage it is: `"laser"` is
 * `takeEnergyDamage` (`PlayerEntity.m:5599-5700`), `"scrape"` a collision's
 * `takeScrapeDamage` (`PlayerEntity.m:5701-5753`, `ShipEntity.m:11636-11676`,
 * queued by the collision stage, `./collide.ts`). Only the player tells these
 * two apart (a scrape does not heat the cabin); every other target takes both
 * the same way, and only the settlement of its kill (`byOwner`) differs.
 * `"stellar"` is contact with the planet or the sun (`./stellar.ts`, Phase 29),
 * its `source` the body's id: it destroys its target whatever the `amount`,
 * which is 0. `"heat"` is the damage of a cabin above 256 degrees
 * (`takeHeatDamage:`, `PlayerEntity.m:5755-5783`, `./heat.ts`, Phase 30), its
 * `source` the planet, the sun or `NO_ENTITY`: the place the ship burns in,
 * which only the death cause reads. An NPC ship's comes from the sun
 * (`stepShipHeat`, AI-16) and credits nobody. `"blast"` is a missile's
 * detonation (`BlastHitRecord`, `./blast.ts`, Phase 35).
 */
export type HitRecord = PlainHitRecord | BlastHitRecord;

/** What every record carries. */
interface HitRecordFields {
  readonly target: EntityId;
  readonly source: EntityId;
  /** The damage; not read for a `"stellar"` record, which carries 0. */
  readonly amount: number;
  /**
   * Where the source was when the record was queued (a copy, never a live
   * reference), which decides the shield a hit on the player drains.
   */
  readonly sourcePosition: Vec3;
}

/** A record whose source is also the one who answers for it. */
interface PlainHitRecord extends HitRecordFields {
  readonly kind: Exclude<DamageKind, "blast">;
}

/**
 * One victim of a missile's blast (`takeEnergyDamage:from:becauseOf:`,
 * `ShipEntity.m:7639-7643`). It has two identities: `source`, Oolite's `from`,
 * is the missile, and `responsible`, its `becauseOf`, the launcher.
 */
export interface BlastHitRecord extends HitRecordFields {
  readonly kind: "blast";
  /** The launcher, or the missile itself once the launcher is gone. */
  readonly responsible: EntityId;
  /**
   * Where the victim was at the blast (a copy): with `sourcePosition` it gives
   * the side the blast came from, whatever has moved the victim since.
   */
  readonly targetPosition: Vec3;
}

/**
 * The end of a missile by its own doing, queued behind its blast when it has
 * one. No damage and no hit: the ledger empties the missile's energy, credits
 * nobody and posts nothing.
 */
export interface MissileEndEntry {
  readonly kind: "missileEnd";
  readonly target: EntityId;
  /** Whether it ended by detonating, its blast being queued before this. */
  readonly detonated: boolean;
}

/** One entry of a tick's list: a hit, or a missile that is over. */
export type LedgerEntry = HitRecord | MissileEndEntry;

/**
 * A ship, pod or buoy the ledger brought to 0 energy this tick, with the source
 * of the first lethal record. That is the final credit (D11): `killShip` and
 * `destroyBuoy` record it as it is, also when the killer dies in the same tick,
 * and `settleKill` (`./kill-credit.ts`) settles the kill with it.
 */
export interface LethalHit {
  readonly victim: EntityId;
  readonly killer: EntityId;
  /**
   * Present when the lethal hit was a laser shot or a blast by the victim's own
   * owner: Oolite then has no hunter to settle the kill with
   * (`ShipEntity.m:11454-11465`, `11558-11563`), though the owner stays the
   * killer. A ram has no such rule (`ShipEntity.m:11655-11670`).
   */
  readonly byOwner?: true;
  /** Present when the victim is a missile that ended by detonating. */
  readonly detonated?: true;
}

/**
 * What one applied laser or blast record did, for the phases that turn a hit
 * into an AI event or an offence (Phase 21, pitfall C6; Phase 23 reads
 * `aggressor` for the victim's reaction, Phase 25 for the offence the law
 * records).
 *
 * One per applied laser or blast record, in ledger order, pushed after the
 * record is applied, whatever the target kind (ship, missile, pod, wreck, buoy,
 * buoy subentity, station, the player) and the lethal record included. Oolite
 * records the aggressor, the found target and the offence broadcast for every
 * laser hit before its energy check and skips only the retaliation for the hit
 * that kills (`ShipEntity.m:11418-11590`, `broadcastHitByLaserFrom:`
 * `:12280-12310`), so the lethal hit is flagged here, never dropped. A record
 * on a target already doomed earlier in the call is not applied and has no
 * reaction (Oolite's dead return, `:11420-11421`). A `"scrape"` record produces
 * none: `takeScrapeDamage` is not an offence (`ShipEntity.m:11640-11667`).
 * `resolveShots` (`./step.ts`) turns the reactions into the AI's events
 * (plan 23-21).
 *
 * It reads the applied record, not the `shipHit` event, and is output only:
 * nothing in the ledger reads it back.
 */
export interface HitReaction {
  readonly victim: EntityId;
  /**
   * Who answers for the hit, as queued (not normalised: it may be gone by now):
   * a laser record's `source`, a blast's `responsible`.
   */
  readonly aggressor: EntityId;
  readonly kind: "laser" | "blast";
  /**
   * True on the first record of the call that took this victim's energy (or
   * health) to 0 or below; for the player, the record whose damage empties the
   * bank of a player in flight, the condition that sets `outcome.playerDeath`.
   * At most once per victim per call.
   */
  readonly lethal: boolean;
  /**
   * The victim's energy after the record: the ship's, the player's bank, a
   * buoy's or its subentity's remaining health; the station's health, which
   * the ledger never lowers.
   */
  readonly energyRemaining: number;
  /**
   * The record's damage (`HitRecord.amount`), Oolite's `amount` of
   * `takeEnergyDamage:` (`ShipEntity.m:11418`): what the hit asked for, before
   * any shield. An NPC has no shields, so for it this is the damage applied.
   * The abandonment rule reads it (`../world/abandon.ts`, `:11569`).
   */
  readonly amount: number;
}

/** Local forward (-Z) in ship space, the player's nose. */
const LOCAL_FORWARD = vec(0, 0, -1);

/**
 * Whether `applied`, the damage past the shields, empties the bank of a player
 * in flight (Oolite's `energy <= 0.0`, D-04), from the bank before the record.
 */
function isLethal(
  player: FlightState,
  energyBefore: number,
  applied: number,
): boolean {
  return (
    player.mode === "inFlight" &&
    applied > 0 &&
    Number.isFinite(energyBefore) &&
    energyBefore - applied <= 0
  );
}

/**
 * Apply `records` in order and return the victims that reached 0 energy, sorted
 * by victim id (an explicit numeric comparator).
 *
 * - A `"missileEnd"` entry on a live missile in a stepped world, not doomed,
 *   sets its energy to 0 and collects it, credited to `NO_ENTITY`, with
 *   `detonated` when the entry says so. It posts no event and adds no reaction.
 *   On anything else it does nothing.
 * - A `"blast"` record whose source an earlier entry of this call destroyed is
 *   skipped (the salvo rule, see the module comment).
 * - A `"stellar"` record is handled first, whatever its amount. On the player
 *   it is skipped without a combat state, once `outcome.playerDeath` is set and
 *   unless the player is in flight; otherwise it sets the bank to 0 and
 *   `outcome.playerDeath`. On any other target the gates below apply (a stepped
 *   world, not doomed, a live ship, missile, pod or plate); it sets the energy
 *   to 0 and collects the victim once, credited to `NO_ENTITY`, as a body is no
 *   ship. It posts no event and adds no reaction.
 * - Any other record whose amount is not finite or not above 0 is skipped.
 * - A record on `PLAYER_ID` is applied exactly as in Phase 13 (skipped without a
 *   combat state, for a dead player and once `outcome.playerDeath` is set;
 *   `routeDamage` with the offset from the player to the shooter, for a blast
 *   the offset it had at the blast, and the player's forward; `shipHit` with
 *   `shield`). It is lethal when it empties
 *   the bank of a player in flight (see the module comment): then
 *   `outcome.playerDeath` is set, when an `outcome` was passed. A `"scrape"` record takes `routeScrapeDamage` instead, which does
 *   not heat the cabin (CBT-18). With `internalDamage` and a world, each
 *   player record then rolls internal damage on `DamageResult.applied` (a laser
 *   or blast record only while the energy is still above 0, a scrape always);
 *   its `equipmentDamaged` / `cargoDestroyed` events follow its own `shipHit`.
 * - A `"heat"` record on the player passes the same skips and the same lethal
 *   test, through `routeHeatDamage`, and does nothing else: no event, no
 *   reaction, no internal damage (D-10).
 * - Any other target is skipped when the world is missing or was not stepped.
 * - A `"heat"` record on any other target applies to a live ship or missile
 *   only (not doomed): it lowers the energy, floored at 0, posts no event, adds
 *   no reaction, and at 0 or below collects the ship once, credited to
 *   `NO_ENTITY` (AI-16).
 * - A buoy subentity (`buoySubentityTargetById`) is skipped when its buoy is
 *   destroyed or its energy is not above 0. Otherwise it writes
 *   `Math.max(0, before - amount)`, clears the buoy's routing flag when that
 *   is 0, and posts `shipHit` with `shield: false`; never lethal.
 * - The station (`staticTargetById`) posts `shipHit` with `shield: false` and
 *   nothing else: no write, never lethal (A6).
 * - A record on a ship, pod or buoy that an earlier record of this call
 *   brought to 0 (doomed) is skipped (`ShipEntity.m:11420-11421`).
 * - A buoy reads its `staticHealth` once. At 0 or below it is skipped.
 *   Otherwise it writes `Math.max(0, before - amount)`, posts `shipHit` with
 *   `shield: false`, and is collected once, with the record's credit, when the
 *   unfloored result is 0 or below.
 * - Any other target is skipped when it is not a live entity of the store (a
 *   missing or dead id), or when its kind takes no such hit (`takesHit`).
 *   Otherwise its energy is read once and the floored result written once;
 *   `shipHit` carries `shield: false`. When the unfloored result is 0 or below
 *   the victim is collected once, with the first lethal record's credit:
 *   `PLAYER_ID` for a player shot, the source (of a blast the launcher) when it
 *   is a live ship other than the victim, else `NO_ENTITY`.
 *
 * Every record up to a victim's lethal one applies; see the module comment.
 * Nothing is marked dead here, and energy is never read again after the write.
 *
 * `reactions`, when passed, receives one `HitReaction` per applied laser or
 * blast record in ledger order (see `HitReaction`); it changes no event, order
 * or state.
 *
 * `layout`, when passed, lets a lethal record from the main station name the
 * station's kind in the death cause (`playerDeathCause`, D-04); without it the
 * station is left unnamed. It changes no damage, event order or state.
 *
 * `heatInsulation` (CBT-13, Phase 30) is the player's insulation for this call,
 * the default being `PLAYER_HEAT_INSULATION`. A laser hit heats the cabin by its
 * overflow divided by it (`routeDamage`); no shield, energy or damage amount
 * depends on it. The caller passes one number for the whole call, so a second
 * hit of the same step uses the insulation the step started with.
 *
 * `massOf` (AI-16, Phase 30) answers an NPC ship's or a missile's mass by its
 * id, for the heat that a laser hit or a blast adds to it (`npcHitHeat`,
 * `ShipEntity.m:11432-11440`): after its energy loss the ship warms by the
 * damage times the factor of its mass over its own insulation, rounded once,
 * and never past 256. Without it, or for a mass of 0, the factor is the light
 * hull's 0.5. A pod, a plate or a wreck is not warmed, and a scrape warms
 * nothing.
 */
export function applyLedger(
  world: World | undefined,
  worldStepped: boolean,
  player: FlightState,
  combat: PlayerCombatState | undefined,
  records: readonly LedgerEntry[],
  events: SimEvent[],
  internalDamage?: InternalDamageFacts,
  outcome?: { playerDeath?: PlayerDeathCause },
  reactions?: HitReaction[],
  layout?: SystemLayout,
  heatInsulation: number = PLAYER_HEAT_INSULATION,
  massOf?: (id: EntityId) => number,
): LethalHit[] {
  const lethal = new Map<EntityId, LethalHit>();
  // Victims already flagged lethal in a reaction: the flag is once per victim.
  const flagged = new Set<EntityId>();
  const react = (
    record: HitRecord,
    lethalNow: boolean,
    energyRemaining: number,
  ): void => {
    if (reactions === undefined || !isEnergyHit(record)) return;
    const first = lethalNow && !flagged.has(record.target);
    if (first) flagged.add(record.target);
    reactions.push({
      victim: record.target,
      aggressor: answerableFor(record),
      kind: record.kind,
      lethal: first,
      energyRemaining,
      amount: record.amount,
    });
  };
  // One work copy and one stream for the whole call, created at the first
  // player record that rolls (Pitfall 6).
  let damageWork: InternalDamageWork | undefined;
  let damageRng: RngState | undefined;
  for (const record of records) {
    // A missile that is over by its own doing: no damage, nobody's kill.
    if (record.kind === "missileEnd") {
      if (world === undefined || !worldStepped) continue;
      if (lethal.has(record.target)) continue;
      const missile = liveMissile(world, record.target);
      if (missile === undefined) continue;
      missile.energy = 0;
      lethal.set(record.target, {
        victim: record.target,
        killer: NO_ENTITY,
        ...(record.detonated ? { detonated: true } : {}),
      });
      continue;
    }
    // The salvo rule: a missile that is destroyed already does not detonate.
    if (record.kind === "blast" && lethal.has(record.source)) continue;
    // Contact with the planet or the sun destroys (`ShipEntity.m:11003-11010`):
    // before the amount check, because the amount carries no meaning here.
    if (record.kind === "stellar") {
      if (record.target === PLAYER_ID) {
        if (combat === undefined || outcome?.playerDeath !== undefined) {
          continue;
        }
        if (player.mode === "inFlight") {
          combat.energy = 0;
          if (outcome !== undefined) {
            outcome.playerDeath = playerDeathCause(world, record, layout);
          }
        }
        continue;
      }
      if (world === undefined || !worldStepped) continue;
      if (lethal.has(record.target)) continue;
      const touching = world.store.get(record.target);
      // This kind gate is the ledger's own, not the pass's filter.
      if (touching === undefined || !takesHit(touching.kind, record)) continue;
      touching.energy = 0;
      lethal.set(record.target, {
        victim: record.target,
        killer: creditedKiller(world, record),
      });
      continue;
    }
    if (!Number.isFinite(record.amount) || !(record.amount > 0)) continue;
    if (record.target === PLAYER_ID) {
      if (combat === undefined) continue;
      // Oolite's dead early returns (`PlayerEntity.m:5607`, `:5707`): a dead
      // player, or one already killed by an earlier record of this call, takes
      // no further record. Nor does a player in the escape pod (Phase 31,
      // D-05): Oolite's pod cannot collide (`PlayerEntity.m:2249`), so nothing
      // hits it, and its cabin is not heated (`:2658`).
      if (
        player.mode === "dead" ||
        player.mode === "escapePod" ||
        outcome?.playerDeath !== undefined
      ) {
        continue;
      }
      if (record.kind === "heat") {
        const energyBefore = combat.energy;
        const { applied } = routeHeatDamage(combat, record.amount);
        if (outcome !== undefined && isLethal(player, energyBefore, applied)) {
          outcome.playerDeath = playerDeathCause(world, record, layout);
        }
        continue;
      }
      // A laser and a blast heat the cabin (`takeEnergyDamage`); a collision's
      // scrape does not (`takeScrapeDamage`, CBT-18). Both drain the shield on
      // the source's side first and floor the energy at 0. A blast's side is
      // the one at the blast: a collision may have moved the player since.
      const energyBefore = combat.energy;
      const offset = sub(
        record.sourcePosition,
        record.kind === "blast" ? record.targetPosition : player.position,
      );
      const forward = rotate(player.orientation, LOCAL_FORWARD);
      const result =
        record.kind === "scrape"
          ? routeScrapeDamage(combat, record.amount, offset, forward)
          : routeDamage(combat, record.amount, offset, forward, heatInsulation);
      events.push({
        kind: "shipHit",
        target: PLAYER_ID,
        source: record.source,
        amount: record.amount,
        shield: result.shieldAbsorbed,
      });
      const lethalToPlayer = isLethal(player, energyBefore, result.applied);
      if (outcome !== undefined && lethalToPlayer) {
        outcome.playerDeath = playerDeathCause(world, record, layout);
      }
      react(record, lethalToPlayer, combat.energy);
      if (
        internalDamage !== undefined &&
        world !== undefined &&
        (record.kind === "scrape" || combat.energy > 0)
      ) {
        // D-01 (review round 3 R3-3): the candidate pods are the stored hold
        // itself (`PlayerEntity.m:6105-6113` removes the pod from `cargo`), so
        // a destroyed pod leaves `combat.hold` at its index, the others keep
        // their order, and a later hit of this call sees the hold after the
        // earlier removal. `capacityPods` stays the n_considered term.
        damageWork ??= internalDamageWork(internalDamage, combat.hold);
        damageRng ??= createRngState(
          internalDamageSeed(world.worldSeed, player.tick),
        );
        const rng = damageRng;
        rollInternalDamage(
          result.applied,
          damageWork,
          () => rngNext(rng),
          events,
        );
      }
      continue;
    }
    if (world === undefined || !worldStepped) continue;
    // Doomed earlier in this call: Oolite's dead early return (11420-11421).
    if (lethal.has(record.target)) continue;
    if (record.kind === "heat") {
      // A burning ship (`takeHeatDamage:`, `ShipEntity.m:11678-11705`): its
      // energy alone, no shield, no hit, no reaction, and nobody credited
      // (`getDestroyedBy:nil`), whoever shot at it (AI-16, T-30-17).
      const burning = world.store.get(record.target);
      if (burning === undefined || !isCraftKind(burning.kind)) continue;
      const before = Number.isFinite(burning.energy) ? burning.energy : 0;
      const after = before - record.amount;
      burning.energy = Math.max(0, after);
      if (after <= 0) {
        lethal.set(record.target, { victim: record.target, killer: NO_ENTITY });
      }
      continue;
    }
    const subentity = buoySubentityTargetById(record.target);
    if (subentity !== undefined) {
      // A buoy's frangible subentity (PD-01): never lethal.
      if (isBuoyDestroyed(world, subentity.buoyKey)) continue;
      const buoy = world.buoys[subentity.buoyKey];
      const before = buoy.subentityEnergy;
      if (!(before > 0)) continue;
      const after = Math.max(0, before - record.amount);
      buoy.subentityEnergy = after;
      // Detached: Oolite's subEntityDied clears the routing (8187-8188).
      if (after === 0) buoy.subentityTakingDamage = false;
      events.push({
        kind: "shipHit",
        target: record.target,
        source: record.source,
        amount: record.amount,
        shield: false,
      });
      react(record, false, after);
      continue;
    }
    const row = staticTargetById(record.target);
    if (row !== undefined) {
      if (row.layoutKey !== "station") {
        // A buoy holds its damage (CBT-17, D-04).
        const before = world.staticHealth[row.healthKey];
        // Destroyed before this call: nothing.
        if (!(before > 0)) continue;
        const after = before - record.amount;
        world.staticHealth[row.healthKey] = Math.max(0, after);
        events.push({
          kind: "shipHit",
          target: record.target,
          source: record.source,
          amount: record.amount,
          shield: false,
        });
        react(record, after <= 0, Math.max(0, after));
        if (after <= 0) {
          lethal.set(record.target, {
            victim: record.target,
            killer: creditedKiller(world, record),
          });
        }
        continue;
      }
      // The station only absorbs (A6): no write, nothing collected.
      events.push({
        kind: "shipHit",
        target: record.target,
        source: record.source,
        amount: record.amount,
        shield: false,
      });
      react(record, false, world.staticHealth[row.healthKey]);
      continue;
    }
    const entity = world.store.get(record.target);
    if (entity === undefined || !takesHit(entity.kind, record)) continue;
    const before = Number.isFinite(entity.energy) ? entity.energy : 0;
    const after = before - record.amount;
    entity.energy = Math.max(0, after);
    if (isEnergyHit(record) && isCraftKind(entity.kind)) {
      // The hit warms the ship after its energy loss (`:11431-11440`).
      const warmed = npcHitHeat(entity.temperature, {
        amount: record.amount,
        mass: massOf?.(record.target) ?? 0,
        insulation: entity.heatInsulation,
      });
      if (warmed !== entity.temperature) entity.temperature = warmed;
    }
    events.push({
      kind: "shipHit",
      target: record.target,
      source: record.source,
      amount: record.amount,
      shield: false,
    });
    // The floored value written above, never a re-read of the energy.
    react(record, after <= 0, Math.max(0, after));
    if (after <= 0) {
      const killer = creditedKiller(world, record);
      lethal.set(record.target, {
        victim: record.target,
        killer,
        ...(isEnergyHit(record) &&
        killer !== NO_ENTITY &&
        killer === entity.ownerId
          ? { byOwner: true }
          : {}),
      });
    }
  }
  return [...lethal.values()].sort((a, b) => a.victim - b.victim);
}

/** The killer a lethal record credits: the player, a live other ship, or nobody. */
function creditedKiller(world: World, record: HitRecord): EntityId {
  const answerable = answerableFor(record);
  if (answerable === PLAYER_ID) return PLAYER_ID;
  if (answerable === record.target) return NO_ENTITY;
  return world.store.get(answerable)?.kind === "ship" ? answerable : NO_ENTITY;
}

/** Oolite's `becauseOf`: the launcher for a blast, else the record's source. */
function answerableFor(record: HitRecord): EntityId {
  return record.kind === "blast" ? record.responsible : record.source;
}

/** Whether `record` is a `takeEnergyDamage`, which warms and makes an enemy. */
function isEnergyHit(
  record: HitRecord,
): record is HitRecord & Pick<HitReaction, "kind"> {
  return record.kind === "laser" || record.kind === "blast";
}

/**
 * Whether an entity of `kind` takes `record`: a ship, a missile, and a pod or a
 * plate (D-07) take every one, a wreck only a blast. A stored station takes
 * none.
 */
function takesHit(kind: EntityKind, record: HitRecord): boolean {
  switch (kind) {
    case "ship":
    case "missile":
    case "cargo":
      return true;
    case "wreckage":
      return record.kind === "blast";
    case "station":
      return false;
  }
}

/** The live missile with this id, or undefined. */
function liveMissile(world: World, id: EntityId): Entity | undefined {
  const entity = world.store.get(id);
  return entity?.kind === "missile" ? entity : undefined;
}

/**
 * The missiles that the heat, laser, blast and `"missileEnd"` entries of a list
 * destroy, asked before the ledger runs: the collision stage moves bodies at
 * once, and a missile that is over by then must not be in its way. Scrapes and
 * contacts with a body are left out, because they are queued behind the
 * collisions.
 *
 * Pure: it walks the list by the rules of `applyLedger` (the amount test, the
 * doomed target, the salvo rule) over a copy of the missiles' energies. A
 * property test (`tests/sim/combat/missile-ledger.test.ts`) holds the two walks
 * together.
 */
export function missilesSpentBy(
  world: World,
  entries: readonly LedgerEntry[],
): ReadonlySet<EntityId> {
  const spent = new Set<EntityId>();
  const energies = new Map<EntityId, number>();
  for (const entry of entries) {
    if (entry.kind === "scrape" || entry.kind === "stellar") continue;
    const missile = liveMissile(world, entry.target);
    if (missile === undefined || spent.has(entry.target)) continue;
    if (entry.kind === "missileEnd") {
      spent.add(entry.target);
      continue;
    }
    if (entry.kind === "blast" && spent.has(entry.source)) continue;
    if (!Number.isFinite(entry.amount) || !(entry.amount > 0)) continue;
    const before =
      energies.get(entry.target) ??
      (Number.isFinite(missile.energy) ? missile.energy : 0);
    const after = before - entry.amount;
    energies.set(entry.target, after);
    if (after <= 0) spent.add(entry.target);
  }
  return spent;
}
