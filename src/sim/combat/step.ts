// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's combat step (CBT-04, CBT-05, CBT-06, CBT-07, DOCK-10).
 *
 * Two functions, bracketing `stepWorld` inside `stepSim` (`../sim.ts`):
 *
 * - `stepPlayerCombat` runs right after `stepFlight`. It applies the dock and
 *   launch resets, the `setView` commands, the held fire key (gate, cost, heat
 *   and a queued `ShotRequest`) and the bookkeeping (weapon cooling, energy and
 *   shield recharge, cabin heat). Order, as Oolite's `update`: controls
 *   first, then bookkeeping (`PlayerEntity.m:2404-2432`).
 * - `resolveShots` runs after `stepWorld`. It resolves every queued shot in
 *   ascending shooter id against the world as the world step left it, queues
 *   one `HitRecord` per hit and only then applies them all through the damage
 *   ledger (`./ledger.ts`, `applyLedger`). Damage is never applied from inside
 *   a handler or mid-resolution (RESEARCH A6, Pitfall 7), so one shot cannot
 *   change what a later shot of the same tick sees. A ship the ledger brings to
 *   0 energy is destroyed on that tick through `killShip` (FOUND-19, D-12),
 *   removed by a second `commitWorld` so the tick boundary holds no dead
 *   entity, and an ident lock on it ends on the same step. With debris content
 *   in the options, the kill releases the ship's debris (`../world/debris.ts`)
 *   on the same tick; the pieces post no event and survive the second commit.
 *
 * Every NPC shot passes Oolite's NPC fire gate (CBT-15, D-08, `../npc/fire.ts`)
 * at one place, the fire-queue drain in `resolveShots`: heat, energy, the
 * whole-tick shot timer, then one draw from the shooter's own "combat" stream
 * for the range roll and `onTarget`. Cost, heat and the timer are written only
 * together with a pushed `ShotRequest`. After the drain and the energy recharge
 * every live ship's forward weapon cools (Oolite's order: the shot in the
 * behaviour step, then regeneration, then the next update's cooling,
 * `ShipEntity.m:2214-2218, 2414-2425`). Resolution moves the shooter's
 * `missedShots` (`ShipEntity.m:10396, 10425`).
 *
 * Hits reach the AI as Oolite's events (plan 23-21, `postCombatReactions`): a
 * laser hit the victim survives posts `shipAttacked` to the victim and
 * `shipAttackedOther` to its attacker, and a miss aimed at the shooter's
 * primary target posts `shipBeingAttackedUnsuccessfully`, all delivered by the
 * immediate drain of the same call.
 *
 * Neither function reads the clock. `resolveShots` draws no random value from
 * the world stream: the gate's draw is the shooter's own, and the immediate AI
 * drain (`drainAiEventsNow`) runs handlers whose `onEvent` may draw from the
 * entity's hashed `ai` stream; those draws are deterministic and part of the
 * world hash. No forgiveness draw is taken for a hit: Oolite draws it only for
 * a ship without a JavaScript AI (`if (![self hasNewAI])`,
 * `ShipEntity.m:2655`), and every Wegolite AI module is of that family.
 */

import type { PlayerDeathCause, SimEvent } from "../events.js";
import type { Command } from "../commands.js";
import type { ControlIntent } from "../flight/controller.js";
import type { FlightState } from "../flight/state.js";
import type { StepOptions } from "../flight/step.js";
import { AI_REGISTRY } from "../ai/registry.js";
import { halveOnArrival } from "../law/legal-status.js";
import { add, dot, length, scale, sub, vec } from "../math.js";
import {
  adjustMissedShots,
  coolWeapon,
  heatWeapon,
  npcFireAttempt,
  npcFireBlocked,
  npcOnTarget,
  npcWeaponTemperature,
} from "../npc/fire.js";
import {
  PLAYER_COLLISION_RADIUS_M,
  massFor,
  npcHasScoop,
  shipKindFor,
} from "../npc/stats.js";
import type { AiShipKind, NpcStepFacts } from "../npc/stats.js";
import { rangeToTargetIn } from "../npc/target.js";
import { createRngState, rngNext } from "../rng.js";
import { abandonShip, shouldAbandon } from "../world/abandon.js";
import type { EjectionFacts } from "../world/abandon.js";
import type { CapsuleModel } from "../world/capsule.js";
import { liveDoppelgangerId } from "../world/doppelganger.js";
import { canCollide, isCraftKind } from "../world/entity.js";
import type { Entity, WeaponComponent } from "../world/entity.js";
import { MAIN_STATION_ID, NO_ENTITY, PLAYER_ID } from "../world/ids.js";
import type { EntityId } from "../world/ids.js";
import {
  BUOY_ENERGY_RECHARGE_RATE,
  BUOY_MAX_ENERGY,
  BUOY_SUBENTITY_MAX_ENERGY,
  BUOY_SUBENTITY_RECHARGE_RATE,
} from "../world/limits.js";
import {
  FRANGIBLE_BLEED_THROUGH,
  STATIC_TARGETS,
  buoySubentityTargetOf,
  isBuoyDestroyed,
  isBuoySubentityAttached,
  staticHullKey,
  staticPose,
  staticTargetById,
} from "../world/statics.js";
import { blastBuoySubentity, clampDebrisVelocity } from "../world/debris.js";
import type {
  BlastPush,
  DebrisContent,
  DebrisContext,
} from "../world/debris.js";
import { shipVelocity } from "../world/drift.js";
import { destroyBuoy, killShip } from "../world/kill.js";
import type { SystemLayout } from "../world/layout.js";
import { restoreMissilePose, takeMissileEnds } from "../world/missile-ends.js";
import type { MissileEnd } from "../world/missile-ends.js";
import { broadcastOffence } from "../world/offence.js";
import {
  hitMainStation,
  stationRandomFor,
  worldStationContext,
} from "../world/station-responder.js";
import type { StationContext } from "../world/station-responder.js";
import { stationLaunchPort } from "../world/station-launch.js";
import {
  deliverAiEventNow,
  drainAiEventsNow,
  runStation,
} from "../world/step.js";
import type { AiRegistry, ImmediateDelivery } from "../world/step.js";
import type { WorldView } from "../world/view.js";
import { stepView } from "../world/view-impl.js";
import { warheadFor } from "../world/warheads.js";
import type { WarheadTable } from "../world/warheads.js";
import { commitWorld, postAiEvent } from "../world/world.js";
import type { FireRequest, World } from "../world/world.js";
import { PLAYER_HULL_KEY, npcLaserRay, playerLaserRay } from "./aim.js";
import type { NpcWeapon, NpcWeapons } from "./aim.js";
import { missileBlastRecords } from "./blast.js";
import { resolveCollisions } from "./collide.js";
import { LASER_STATS, PLAYER_MASS_KG } from "./constants.js";
import { killPlayer } from "./death.js";
import {
  playerInsulation,
  stepPlayerHeat,
  stepPlayerSkim,
  stepShipHeat,
} from "./heat.js";
import type { NpcSkimFacts, ScoopedTenths } from "./heat.js";
import type { SkimFacts } from "./heat.js";
import { firstShipHit } from "./hit.js";
import { stepIdent, updateIdentTarget } from "./ident.js";
import type { PodTickFacts } from "./ident.js";
import type { HitPart, HitTarget, HullTable, LaserRay } from "./hit.js";
import type { InternalDamageFacts } from "./internal-damage.js";
import { advanceCargoDumpClock } from "./jettison.js";
import { killVictimOf, settleKill } from "./kill-credit.js";
import { applyLedger, missilesSpentBy } from "./ledger.js";
import type { HitReaction, HitRecord, LedgerEntry } from "./ledger.js";
import {
  DEFAULT_LASER_MOUNTS,
  FACINGS,
  NO_LASER,
  isFacing,
  isMountKey,
} from "./mounts.js";
import type { Facing, LaserKey, LaserMounts } from "./mounts.js";
import { rechargeEnergyAndShields } from "./shields.js";
import type { ScoopFitting } from "./scoop.js";
import {
  clearMissileState,
  dockReset,
  launchReset,
  sanitizeCombat,
} from "./state.js";
import type { PlayerCombatState } from "./state.js";
import {
  advanceLastShotClock,
  applyShot,
  coolWeapons,
  fireGate,
} from "./weapons.js";

/**
 * The read-only combat facts the app supplies each step, derived from the
 * profile and the loaded content and never carried in a command (like
 * `StepOptions.equipment`). Later plans of Phase 13 extend this interface here.
 */
export interface CombatOptions {
  /** The laser fitted on each facing; absent facings are empty mounts. */
  readonly mounts: LaserMounts;
  /**
   * The loaded hull data (D-01). Absent until the lazy file has loaded: a shot
   * fired in that state is drawn but cannot hit.
   */
  readonly hulls?: HullTable;
  /**
   * The weapons of each NPC hull per facing, keyed by spec key (compiled from
   * the NPC ship catalogue). A ship whose key has no entry, a facing with no
   * entry, or a laser that is `EQ_WEAPON_NONE`, cannot fire that facing through
   * `ShipControl.fire`.
   */
  readonly npcWeapons?: ReadonlyMap<string, NpcWeapons>;
  /**
   * The compiled debris content (Phase 16, `../world/debris.ts`), built by the
   * app from the lazily loaded catalogues. Absent with traffic off or before the
   * content has loaded; absent means a kill releases no debris.
   */
  readonly debris?: DebrisContent;
  /**
   * The collision stage (CBT-18, `./collide.ts`, `resolveCollisions`), opt-in:
   * it runs only when this is `true`, the world was stepped and `hulls` is
   * present. The app sets it (`buildStepOptions`); the frozen acceptance
   * harness never does, so its worlds stay byte-identical (PITFALLS 4,
   * QUAL-11).
   */
  readonly collisions?: boolean;
  /**
   * What the player's internal-damage roll reads (CBT-08, Phase 19,
   * `./internal-damage.ts`): the installed items with their damage odds and
   * the hold capacity; the cargo pods are the combat state's stored hold
   * (Phase 24, D-01). Derived by the app from the validated
   * profile and the loaded content each step, never carried in a command.
   * Absent means no roll, which keeps the frozen acceptance harness and every
   * existing test byte-identical.
   */
  readonly internalDamage?: InternalDamageFacts;
  /**
   * The player's cargo scoop and hold capacity (CBT-11, Phase 24 D-01,
   * `./scoop.ts`). Derived by the app from the validated profile each step,
   * never carried in a command. Absent means the player scoops nothing: every
   * pod it touches is rammed.
   */
  readonly scoop?: ScoopFitting;
  /**
   * The player's heat insulation (CBT-13, Phase 30, `heatInsulationFor`): 1
   * bare, 2 with a working External Heat Shielding. Derived by the app from the
   * live profile each step, never carried in a command, so a shield that one
   * step damages insulates nothing in the next. Absent means
   * `PLAYER_HEAT_INSULATION`; a value that is not finite or below 1 counts as 1
   * (`playerInsulation`). Only heat reads it: shields, energy and damage
   * amounts never depend on it.
   */
  readonly heatInsulation?: number;
  /**
   * What the sun skim reads (DEATH-05, Phase 30, `./heat.ts`): whether the Fuel
   * Scoops work, the fuel and the size of the tank. Derived by the app from the
   * live profile each step, never carried in a command, and present without a
   * jump target, unlike the hyperspace facts. Absent means no skimming.
   */
  readonly skim?: SkimFacts;
  /**
   * What an NPC's abandonment reads (AI-10, Phase 32, `../world/abandon.ts`):
   * the tables a crew character is made from. With it, a ship that survives a
   * hit low on energy and carries an escape pod may launch its capsule and
   * become a hulk (`postCombatReactions`); the capsule model comes from
   * `debris`. Absent until the app switches it on (plan 32-14), and absent
   * means no NPC abandons, with no draw and no event, which keeps the frozen
   * acceptance harness and every existing test byte-identical.
   */
  readonly ejection?: EjectionFacts;
}

/** One shot queued for resolution after the world step. */
export interface ShotRequest {
  readonly shooter: EntityId;
  readonly ray: LaserRay;
  readonly laser: LaserKey;
}

/** What `stepPlayerCombat` produced for this tick. */
export interface PlayerCombatResult {
  readonly events: SimEvent[];
  readonly shots: ShotRequest[];
  /** The damage of a cabin above 256 degrees, for `resolveShots` (DEATH-07). */
  readonly heatRecords: readonly HitRecord[];
}

function hasEvent(
  events: readonly SimEvent[],
  kind: SimEvent["kind"],
): boolean {
  return events.some((event) => event.kind === kind);
}

/**
 * What a hyperspace arrival does to the player's standing with the law
 * (LAW-02): the status is halved (`PlayerEntity.m:6887`) and the fines mark is
 * cleared, "until you're scanned by a copper!" (`:6980`). Both happen on the
 * tick of the jump, so before the app saves the arrival. Wegolite has no
 * misjump, which would leave the status alone (`:6883`).
 *
 * The air of the system left behind ends there too (`Universe.m:1219`); the
 * cabin and the partial fuel unit stay (Phase 30, D-14).
 *
 * The missile status and the pylon targets (`:6498`) and the target memory
 * (`:6981`) are cleared, as their ids name ships of the system left behind
 * (`clearMissileState`). The active pylon, the running E.C.M. and the
 * injector switch stay: neither `witchStart` (`:6488-6529`) nor
 * `leaveWitchspace` (`:6913-6981`) touches them.
 */
function arriveInSystem(combat: PlayerCombatState): void {
  combat.standing.legalStatus = halveOnArrival(combat.standing.legalStatus);
  delete combat.markedForFines;
  combat.airResistanceFactor = 0;
  clearMissileState(combat);
}

/**
 * One tick of the player's combat, after `stepFlight`.
 *
 * 1. Repair the state (T-13-15), so no non-finite number reaches a hash.
 * 2. A `docked` event restores the ship (`dockReset`, DOCK-10) and ends the
 *    step: nothing cools, recharges or fires while docked (F6). A `launched`
 *    event applies `launchReset`, a `hyperspaceJumped` event `arriveInSystem`.
 * 3. In flight, a `setView` command drained this step switches the view and the
 *    weapon facing together. It counts only when the ship was in flight at the
 *    start of the step as well as at its end, so the command of the tick that
 *    completes the launch is ignored (`launchComplete` marks that tick). A
 *    payload that is not a `Facing` is ignored (T-13-16).
 * 4. In flight, a held fire key asks the current facing's laser to fire: a shot
 *    is queued, a refusal emits `laserRefused`, no laser fitted does nothing.
 * 5. The ident commands (R, U) and the jump clear of the ident target run
 *    (`./ident.ts`, `stepIdent`); the lock itself is acquired and dropped after
 *    the world step, at the end of `resolveShots` (`updateIdentTarget`).
 * 6. While launching or in flight, and in the escape pod but for the cabin's
 *    heat step (Phase 31), bookkeeping runs after the fire path, as in
 *    Oolite: the lasers cool, the banks and the shields recharge, the Fuel
 *    Scoops skim the sun (one `fuelScooped` event for each whole tenth), then
 *    the cabin takes its heat step in `layout` (`./heat.ts`). On the tick of a
 *    jump nothing is skimmed, the cabin takes no step, neither heating nor
 *    cooling, and the air factor stays 0 (Phase 30, D-14): the player still
 *    stands in the system it has left. A cabin above 256 degrees after its
 *    step gives a `"heat"` record in `heatRecords`; nothing is damaged here.
 * 7. On every path, the docked one included, the clock of the last shot on any
 *    facing advances one tick (`advanceLastShotClock`, review fix F1): Oolite's
 *    `last_shot_time` is an absolute universe time, which runs while docked.
 *    So does the clock of the last cargo dump (`advanceCargoDumpClock`).
 */
export function stepPlayerCombat(
  combat: PlayerCombatState,
  player: FlightState,
  intent: ControlIntent,
  commands: readonly Command[],
  flightEvents: readonly SimEvent[],
  options: StepOptions | undefined,
  dt: number,
  layout: SystemLayout,
): PlayerCombatResult {
  const events: SimEvent[] = [];
  const shots: ShotRequest[] = [];
  const heatRecords: HitRecord[] = [];
  sanitizeCombat(combat);

  if (hasEvent(flightEvents, "docked")) {
    dockReset(combat);
    advanceLastShotClock(combat);
    advanceCargoDumpClock(combat);
    return { events, shots, heatRecords };
  }
  if (hasEvent(flightEvents, "launched")) launchReset(combat);
  const jumped = hasEvent(flightEvents, "hyperspaceJumped");
  if (jumped) arriveInSystem(combat);

  const inFlightAtStart = !hasEvent(flightEvents, "launchComplete");
  if (player.mode === "inFlight") {
    if (inFlightAtStart) {
      for (const command of commands) {
        if (command.kind === "setView" && isFacing(command.view)) {
          combat.view = command.view;
        }
      }
    }

    if (intent.fire === true) {
      const mounts = options?.combat?.mounts ?? DEFAULT_LASER_MOUNTS;
      const gate = fireGate(combat, mounts);
      if (gate.kind === "fire") {
        applyShot(combat, gate.facing, gate.laser);
        shots.push({
          shooter: PLAYER_ID,
          ray: playerLaserRay(
            player.position,
            player.orientation,
            gate.facing,
            gate.laser,
          ),
          laser: gate.laser,
        });
      } else if (gate.kind === "refused") {
        events.push({ kind: "laserRefused", reason: gate.reason });
      }
    }
  }

  stepIdent(combat, player, commands, flightEvents, inFlightAtStart, events);

  // The pod runs the same bookkeeping but for the cabin heat: Oolite's escape
  // sequence runs `doBookkeeping:` (`PlayerEntity.m:2419-2425`, `:3222-3227`),
  // whose cabin step is skipped in it (`:2658`) and whose skim block gains
  // nothing at speed 0. The forward shot timer `coolWeapons` advances is the
  // ride timer.
  const flying = player.mode === "launching" || player.mode === "inFlight";
  if (flying || player.mode === "escapePod") {
    coolWeapons(combat, dt);
    rechargeEnergyAndShields(combat, dt);
    if (!jumped) {
      const scooped = stepPlayerSkim(
        combat,
        player,
        layout.sun,
        options?.combat?.skim,
        dt,
      );
      for (let unit = 0; unit < scooped; unit += 1) {
        events.push({ kind: "fuelScooped" });
      }
      if (flying) {
        const burn = stepPlayerHeat(
          combat,
          player,
          layout,
          dt,
          playerInsulation(options?.combat?.heatInsulation),
        );
        if (burn !== undefined) heatRecords.push(burn);
      }
    }
  }
  advanceLastShotClock(combat);
  advanceCargoDumpClock(combat);
  return { events, shots, heatRecords };
}

/** Ascending shooter id, stable for equal ids. */
function byShooter(a: ShotRequest, b: ShotRequest): number {
  return a.shooter - b.shooter;
}

/**
 * Drain `world.fireQueue` into shot requests (CBT-07, CBT-15, Pitfall 19), the
 * one place an NPC shot is gated (D-08, advisor decision 2). The queue is
 * copied, sorted by an explicit numeric comparator and cleared, so it is empty
 * at the tick boundary whatever happens next; nothing fires when the world was
 * not stepped this tick or no weapon table was passed.
 *
 * Each request is refused with no draw and no write when the shooter is gone,
 * dead or not a ship, when `npcFireBlocked` refuses it (no AI, whether never
 * steered or nulled by a think throw, or a nav target equal to its own id), when
 * its spec key has no weapon row, or when the row's laser is not a mount key (a
 * malformed table; the gate indexes `LASER_STATS` with it). An unarmed row
 * (`EQ_WEAPON_NONE`) reaches the gate, takes its one draw and refuses. A
 * request refused before the gate also loads nothing, including one for a
 * facing with no weapon (`resolveNpcWeapon` below), where Oolite would load
 * the unarmed type and draw; no behaviour asks a facing its ship cannot fire.
 *
 * Otherwise the attempt loads the request's facing (`npcFireAttempt`, plan
 * 23.1-04: `weapon.loadedFacing`, fired or refused, Oolite's
 * `fireMainWeapon:`/`fireAftWeapon:`) and the gate runs with the shooter's own
 * "combat" stream (a local copy, written back after the call as `steerEntity`
 * does), the facing's weapon temperature as
 * the previous tick's cooling left it, its energy, the tick, `lastShotTick`, its
 * resolved accuracy, the range to its nav target and `onTarget` over a view built
 * with the compiled player radius. Range and `onTarget` therefore read the pose
 * after the world step, not the pose at the shooter's own update: a divergence
 * extending A6 (Oolite fires inside the update, before the target moves).
 *
 * On `fired` the ray is built first. Only when it is non-null are the energy
 * cost, the float32 heat and `lastShotTick` written, together with the pushed
 * `ShotRequest` (Pitfall 16: no tick writes cost, heat or the timer for a shot
 * that never resolves).
 */
function drainFireQueue(
  world: World,
  worldStepped: boolean,
  player: FlightState,
  layout: SystemLayout,
  options: StepOptions | undefined,
  npc: NpcStepFacts | undefined,
): ShotRequest[] {
  const queued = [...world.fireQueue].sort(compareFireRequests);
  world.fireQueue.length = 0;
  const shots: ShotRequest[] = [];
  if (!worldStepped) return shots;
  const weapons = options?.combat?.npcWeapons;
  if (weapons === undefined) return shots;
  let view: WorldView | undefined;
  for (const { id, facing } of queued) {
    if (!isFacing(facing)) continue;
    const shooter = world.store.get(id);
    if (shooter === undefined || shooter.dead || shooter.kind !== "ship") {
      continue;
    }
    if (npcFireBlocked(shooter) !== null) continue;
    const set = weapons.get(shooter.specKey);
    if (set === undefined) continue;
    const weapon = resolveNpcWeapon(shooter, set, facing);
    if (weapon === undefined || !isMountKey(weapon.laser)) continue;
    const gateView = (view ??= stepView(
      world,
      player,
      layout,
      npc?.playerLaw,
      npc,
    ));
    const stream = createRngState(shooter.rng.combat);
    // The attempt loads `facing` (plan 23.1-04) before the gate draws.
    const result = npcFireAttempt(
      shooter.weapon,
      facing,
      {
        energy: shooter.energy,
        tick: player.tick,
        laser: weapon.laser,
        accuracy: shooter.steer.accuracy,
        range: rangeToTargetIn(shooter, gateView),
        onTarget: () => npcOnTarget(shooter, gateView, player.tick, facing),
      },
      () => rngNext(stream),
    );
    shooter.rng.combat = stream.s;
    if (result.kind !== "fired") continue;
    const ray = npcLaserRay(shooter, weapon, facing);
    if (ray === null || weapon.laser === NO_LASER) continue;
    const stats = LASER_STATS[weapon.laser];
    shooter.energy -= stats.energy;
    setFacingTemperature(
      shooter.weapon,
      facing,
      heatWeapon(
        npcWeaponTemperature(shooter.weapon, facing),
        stats.shotTemperature,
      ),
    );
    shooter.weapon.lastShotTick = player.tick;
    shots.push({ shooter: id, ray, laser: weapon.laser });
  }
  return shots;
}

/**
 * The drain order of two fire requests: ascending id, then the facing order of
 * `FACINGS` (fore, aft, port, starboard), so one ship's shots resolve in a fixed
 * order whatever order they were queued in (FOUND-20).
 */
export function compareFireRequests(a: FireRequest, b: FireRequest): number {
  return a.id - b.id || FACINGS.indexOf(a.facing) - FACINGS.indexOf(b.facing);
}

/** The origin: the mount of an override weapon on a facing the record leaves bare. */
const ORIGIN = vec(0, 0, 0);

/**
 * The weapon a ship fires on `facing`: the record's compiled weapon for that
 * facing, replaced by `entity.weaponTypes[facing]` when that is not null.
 *
 * - A laser key swaps the type and keeps the record's mount position, or the
 *   model origin when the record authors no weapon on that facing (the
 *   catalogue omits an unarmed facing's position).
 * - `EQ_WEAPON_NONE` resolves exactly as a record that authors
 *   `EQ_WEAPON_NONE` on that facing (`npcWeaponsOf` in `traffic.ts`). On the
 *   fore it is an `EQ_WEAPON_NONE` weapon at the record's mount, so the gate
 *   takes its one `randf()` draw and then refuses, as an authored unarmed nose
 *   does. Oolite has one `forward_weapon_type`, whether authored or set by
 *   `_setWeapons`, and `fireMainWeapon:` (`ShipEntity.m:10009-10021`), like
 *   `fireAftWeapon:`, `firePortWeapon:` and `fireStarboardWeapon:`
 *   (`:10048-10073`), calls `fireWeapon:direction:range:` unconditionally:
 *   with `EQ_WEAPON_NONE` that passes heat, energy and the timer, draws at
 *   `:9949` and fires nothing at `:9958`. On the aft, port and starboard the
 *   result is undefined, as the catalogue omits an unarmed facing there, so
 *   both kinds of unarmed facing advance `rng.combat` identically. (Oolite
 *   would draw there too; running defense requests the aft facing since
 *   plan 23.1-16, and `tests/guards/broadside-unreachable.test.ts` keeps the
 *   port and starboard facings empty on every ship Wegolite builds.)
 * - Any other key is corrupt, has no Oolite equivalent, and fires nothing.
 *
 * Undefined means no weapon on that facing, with no gate draw.
 */
function resolveNpcWeapon(
  shooter: Entity,
  set: NpcWeapons,
  facing: Facing,
): NpcWeapon | undefined {
  const authored = set[facing];
  const override = shooter.weaponTypes[facing];
  if (override === null) return authored;
  if (override === NO_LASER) {
    return facing === "fore"
      ? { laser: NO_LASER, offset: authored?.offset ?? ORIGIN }
      : undefined;
  }
  if (!isMountKey(override)) return undefined;
  return { laser: override, offset: authored?.offset ?? ORIGIN };
}

function setFacingTemperature(
  weapon: WeaponComponent,
  facing: Facing,
  value: number,
): void {
  switch (facing) {
    case "aft":
      weapon.aftTemperature = value;
      break;
    case "port":
      weapon.portTemperature = value;
      break;
    case "starboard":
      weapon.starboardTemperature = value;
      break;
    default:
      weapon.temperature = value;
  }
}

/**
 * Recharge every live ship's energy bank at its record's rate, up to its
 * maximum (N1, `ShipEntity.m:2414-2422`). Runs before this tick's hits apply, so
 * a hit always lands on a bank that has already had its tick of recharge.
 */
function rechargeShips(world: World, dt: number): void {
  for (const entity of world.store.live) {
    if (entity.dead || entity.kind !== "ship") continue;
    if (!(entity.energy < entity.maxEnergy)) continue;
    entity.energy = Math.min(
      entity.maxEnergy,
      entity.energy + entity.energyRechargeRate * dt,
    );
  }
}

/**
 * Recharge each buoy's static health by `BUOY_ENERGY_RECHARGE_RATE` per second
 * up to `BUOY_MAX_ENERGY` (the buoy's `energy_recharge_rate` 2, as a ship's
 * bank recharges, `ShipEntity.m:2414-2422`; Phase 18, CBT-17). Runs right
 * after `rechargeShips`, before this tick's hits apply. Only a live buoy
 * (`value > 0`) recharges, so a destroyed buoy never revives (research
 * Pitfall 9, D-04); a buoy at its maximum is never written, so it stays
 * pristine. The station is never written: it only absorbs (A6).
 *
 * Each live buoy's frangible subentity (PD-01) recharges the same way, by
 * `BUOY_SUBENTITY_RECHARGE_RATE` (Oolite's default 1, `ShipEntity.m:292`) up
 * to `BUOY_SUBENTITY_MAX_ENERGY`, only while attached (above 0): a detached
 * subentity never returns in its world, and a destroyed buoy's subentity is
 * never written.
 */
function rechargeStatics(world: World, dt: number): void {
  for (const key of ["witchpoint", "navBuoy"] as const) {
    const value = world.staticHealth[key];
    if (!(value > 0)) continue;
    if (value < BUOY_MAX_ENERGY) {
      world.staticHealth[key] = Math.min(
        BUOY_MAX_ENERGY,
        value + BUOY_ENERGY_RECHARGE_RATE * dt,
      );
    }
    const buoy = world.buoys[key];
    const sub = buoy.subentityEnergy;
    if (sub > 0 && sub < BUOY_SUBENTITY_MAX_ENERGY) {
      buoy.subentityEnergy = Math.min(
        BUOY_SUBENTITY_MAX_ENERGY,
        sub + BUOY_SUBENTITY_RECHARGE_RATE * dt,
      );
    }
  }
}

/**
 * Cool every live ship's four weapon temperatures by `fround(6 x dt)` in
 * float32, floored at 0 (`ShipEntity.m:2213-2218`, D-07; Oolite cools the
 * forward, aft, port and starboard temperatures by the one rule). Runs after the
 * drain and the recharge, so a shot of this tick sees the temperature the
 * previous tick left, as the behaviour step of an Oolite update sees the
 * cooling of the update before it. A temperature at 0 is never written, so a
 * pristine record stays the pristine record and a world that never fires (or
 * never fires aft) hashes as it did before.
 */
function coolShips(world: World, dt: number): void {
  for (const entity of world.store.live) {
    if (entity.dead || entity.kind !== "ship") continue;
    const weapon = entity.weapon;
    if (weapon.temperature !== 0) {
      weapon.temperature = coolWeapon(weapon.temperature, dt);
    }
    if (weapon.aftTemperature !== 0) {
      weapon.aftTemperature = coolWeapon(weapon.aftTemperature, dt);
    }
    if (weapon.portTemperature !== 0) {
      weapon.portTemperature = coolWeapon(weapon.portTemperature, dt);
    }
    if (weapon.starboardTemperature !== 0) {
      weapon.starboardTemperature = coolWeapon(weapon.starboardTemperature, dt);
    }
  }
}

/**
 * The player's abandoned ship on the tick the eject spawned it, or
 * `NO_ENTITY`: its spawn tick is the tick the world step reads, the player's
 * tick after the flight step (`ejectEscapePod`). Its first ship update comes
 * on the next tick, as its drift's (`stepShipDrift`).
 */
function abandonedOnItsSpawnTick(world: World, player: FlightState): EntityId {
  const id = liveDoppelgangerId(world, player.doppelgangerId);
  return id !== NO_ENTITY && world.store.get(id)?.spawnTick === player.tick
    ? id
    : NO_ENTITY;
}

/**
 * The skim facts of a ship from the NPC step facts (AI-16), asked as
 * `scoop.ts` asks for a ship's scoop: its kind's scoop chance rolled for the
 * ship (`npcHasScoop`) and its mass (`massFor`). A ship whose kind has no
 * facts has none; without the step facts nobody skims.
 */
function skimFactsOf(
  world: World,
  npc: NpcStepFacts | undefined,
): NpcSkimFacts | undefined {
  if (npc === undefined) return undefined;
  return (ship) => {
    const kind = shipKindFor(npc.system?.shipKinds, ship.specKey);
    if (kind === undefined) return undefined;
    return {
      hasScoop: npcHasScoop(world.worldSeed, ship.id, kind.hasScoop),
      mass: massFor(npc, ship.specKey),
    };
  };
}

/**
 * An NPC ship's mass by its id from the NPC step facts (`massFor`), for the
 * heat of a laser hit (AI-16); 0, the light hull's factor, without them.
 */
function shipMassOf(
  world: World,
  npc: NpcStepFacts | undefined,
): ((id: EntityId) => number) | undefined {
  if (npc === undefined) return undefined;
  return (id) => {
    const ship = world.store.get(id);
    return ship === undefined ? 0 : massFor(npc, ship.specKey);
  };
}

/**
 * Resolve the tick's shots against the world as the world step left it. It
 * applies no damage; its one world write is a buoy's sticky routing flag
 * (below).
 *
 * The shots are the player's (queued by `stepPlayerCombat`) and every NPC's that
 * asked `ShipControl.fire` during the world step (`world.fireQueue`, drained
 * and gated here, see `drainFireQueue`). Every shot, in ascending shooter id, draws a `laserFired` event from the
 * ray's origin to the first hit's distance (or the laser's full range on a miss)
 * and queues a `HitRecord` when `firstShipHit` finds a ship. The candidates, in
 * ascending id, are the static targets of `../world/statics.ts` whose hull is in
 * the hull table, at `staticPose` (the main station, id 3, at the port pose;
 * the witchpoint buoy, 4, and the nav buoy, 5, at their live position, PD-02,
 * and tumble, unless destroyed, D-05; Oolite lists every entity that `isShip`
 * and `canCollide`, `Universe.m:5575-5585`), the player
 * (id 100, the Cobra's hull) when a combat state is passed and the player is
 * launching or in flight, and the live, non-dead ships and missiles of the world
 * together with its pods and plates (kind `cargo`, D-07, plan 18-15; candidates
 * only when their `barrel` or `alloy` hull is in the table), in one ascending
 * pass; a wreck or a pod in tow never (`canCollide`). A
 * shooter is never its own candidate. Without the static hulls (traffic off, or
 * the ten-hull table of the frozen acceptance worlds) no static is listed. The
 * statics and the ships are listed only when the world was stepped this tick,
 * so a tick that skipped the world (the jump step, or no world at all) draws the
 * beam and hits no static or ship. Before any hit is queued, every live ship
 * recharges its energy bank (N1), each live buoy its static health and its
 * attached subentity's energy (`rechargeStatics`), and every live ship then
 * cools its forward weapon; the cooling
 * runs on every stepped tick, ahead of the empty-shot return. Before the
 * recharge, every live ship and missile takes its heat step (`stepShipHeat`,
 * `./heat.ts`, AI-16): its temperature is written there, and its `"heat"`
 * records lead the returned list, ahead of every laser record, on a tick
 * without a shot too. A shot moves its NPC shooter's `missedShots` (-1 on a
 * hit, a static target included; +1 on a miss), and an NPC shot's `laserFired`
 * carries the shooter's `specKey` (the app maps it to a shot colour; the
 * player's shot carries none). A non-finite or non-positive damage is never
 * queued (T-13-15).
 *
 * A buoy's frangible subentity (PD-01). A buoy whose subentity is detached
 * (`isBuoySubentityAttached` false) is listed with that subentity in
 * `detachedSubentities`, so the beam never meets it. A shot whose winning part
 * is a buoy's subentity sets that buoy's `subentityTakingDamage` as the shot
 * resolves, as Oolite's hit test does (`Universe.m:5634-5636`), so a later
 * shot of the same tick reads it. Every hit on a buoy whose flag is set, while
 * its subentity is attached and its hull is `frangible`, is then routed as
 * Oolite's firing code routes it, from the flag and not from the current hit
 * (`ShipEntity.m:10202-10209` for an NPC, `10409-10416` for the player): one
 * record on the buoy for `FRANGIBLE_BLEED_THROUGH` of the damage, then one on
 * the subentity's static id (6 or 7) for the full damage. Any other hit on a
 * buoy, and every hit on the station (not frangible, no flag), is one full
 * record on the target. The ledger clears the flag when the subentity reaches
 * 0 (`subEntityDied`, `ShipEntity.m:8187-8188`). A destroyed buoy is never a
 * candidate again, so a flag it kept is inert; the state resets with the
 * world.
 *
 * A shot that hits nothing is a near miss (`NearMiss`, `nearMissOf`) when it
 * was aimed at its shooter's primary target within Oolite's cone; only a
 * stepped tick has any.
 *
 * Returns the beam events, the `HitRecord` list and the near misses in shot
 * order; `resolveShots` applies the list through the ledger and posts the
 * reactions.
 */
function resolveShotHits(
  world: World | undefined,
  worldStepped: boolean,
  player: FlightState,
  combat: PlayerCombatState | undefined,
  shots: readonly ShotRequest[],
  options: StepOptions | undefined,
  dt: number,
  layout: SystemLayout,
  npc: NpcStepFacts | undefined,
): { events: SimEvent[]; records: HitRecord[]; nearMisses: NearMiss[] } {
  const events: SimEvent[] = [];
  const nearMisses: NearMiss[] = [];
  const npcShots =
    world === undefined
      ? []
      : drainFireQueue(world, worldStepped, player, layout, options, npc);
  // The ships' heat records lead the queue, ahead of every laser (AI-16).
  let heatRecords: HitRecord[] = [];
  if (world !== undefined && worldStepped) {
    // First, as Oolite's ship update heats before it recharges (E-422).
    const heat = stepShipHeat(
      world,
      layout,
      dt,
      skimFactsOf(world, npc),
      abandonedOnItsSpawnTick(world, player),
    );
    heatRecords = heat.records;
    postScoopedFuel(world, heat.scooped);
    rechargeShips(world, dt);
    rechargeStatics(world, dt);
    // Before the empty-shot return below, so a tick with no shot still cools.
    coolShips(world, dt);
  }
  const all = [...shots, ...npcShots];
  // A tick with no shot still burns (RESEARCH pitfall 16).
  if (all.length === 0) return { events, records: heatRecords, nearMisses };

  const hulls = options?.combat?.hulls;
  const targets: HitTarget[] = [];
  if (world !== undefined && worldStepped && hulls !== undefined) {
    // The static targets first: their ids (3 to 99) are below the player's.
    for (const row of STATIC_TARGETS) {
      // The station's key is the system's own kind (Phase 22.1): without that
      // kind's hull in the table it is no candidate, as before.
      const hullKey = staticHullKey(row, layout);
      if (!hulls.has(hullKey)) continue;
      // A destroyed buoy is no target (D-05).
      if (
        row.layoutKey !== "station" &&
        isBuoyDestroyed(world, row.layoutKey)
      ) {
        continue;
      }
      const pose = staticPose(row, layout, player, world);
      // A detached buoy subentity is no beam part (PD-01).
      const detached =
        row.layoutKey !== "station" &&
        !isBuoySubentityAttached(world, row.layoutKey);
      targets.push({
        id: row.id,
        specKey: hullKey,
        position: pose.position,
        orientation: pose.orientation,
        ...(detached
          ? {
              detachedSubentities: new Set([
                buoySubentityTargetOf(row.layoutKey).subentityIndex,
              ]),
            }
          : {}),
      });
    }
  }
  if (
    combat !== undefined &&
    (player.mode === "launching" || player.mode === "inFlight")
  ) {
    targets.push({
      id: PLAYER_ID,
      specKey: PLAYER_HULL_KEY,
      position: player.position,
      orientation: player.orientation,
    });
  }
  if (world !== undefined && worldStepped) {
    // Ships, missiles (Phase 35, AI-06), and pods and plates (D-07); never a
    // wreck or a pod in tow (`Universe.m:5578`). A body whose spec key has no
    // hull is "not loaded" in `firstShipHit` and cannot be hit.
    for (const entity of world.store.live) {
      if (!canCollide(entity, player.tick)) continue;
      if (!isCraftKind(entity.kind) && entity.kind !== "cargo") continue;
      targets.push({
        id: entity.id,
        specKey: entity.specKey,
        position: entity.position,
        orientation: entity.orientation,
      });
    }
  }

  const records: HitRecord[] = [...heatRecords];
  for (const shot of all.sort(byShooter)) {
    const candidates = targets.filter((target) => target.id !== shot.shooter);
    const hit = firstShipHit(shot.ray, candidates, hulls);
    // A shot moves its NPC shooter's missed-shot counter: -1 on a hit, +1 on a
    // miss (`ShipEntity.m:10396, 10425`, D-15). A shot that ends on a static
    // target is a hit, as Oolite counts any ShipEntity hit.
    const shooter =
      shot.shooter === PLAYER_ID ? undefined : world?.store.get(shot.shooter);
    if (shooter !== undefined) {
      shooter.weapon.missedShots = adjustMissedShots(
        shooter.weapon.missedShots,
        hit === null ? 1 : -1,
      );
    }
    if (hit === null && world !== undefined && worldStepped) {
      const miss = nearMissOf(world, player, combat, shot, shooter);
      if (miss !== undefined) nearMisses.push(miss);
    }
    const reach = hit === null ? shot.ray.range : hit.distance;
    const stats = LASER_STATS[shot.laser];
    events.push({
      kind: "laserFired",
      shooter: shot.shooter,
      playerShot: shot.shooter === PLAYER_ID,
      from: shot.ray.origin,
      to: add(shot.ray.origin, scale(shot.ray.forward, reach)),
      laserKind: stats.laserKind,
      ...(shooter === undefined ? {} : { specKey: shooter.specKey }),
    });
    const routedTo =
      hit === null || world === undefined
        ? undefined
        : routeBuoyHit(world, hulls, hit.id, hit.part);
    if (hit !== null && Number.isFinite(stats.damage) && stats.damage > 0) {
      const sourcePosition =
        world?.store.get(shot.shooter)?.position ?? shot.ray.origin;
      if (routedTo === undefined) {
        records.push({
          kind: "laser",
          target: hit.id,
          source: shot.shooter,
          amount: stats.damage,
          sourcePosition: { ...sourcePosition },
        });
      } else {
        // `ShipEntity.m:10202-10209`, `10409-10416`: 1 % on the frangible
        // parent, then the full damage on the subentity.
        records.push({
          kind: "laser",
          target: hit.id,
          source: shot.shooter,
          amount: FRANGIBLE_BLEED_THROUGH * stats.damage,
          sourcePosition: { ...sourcePosition },
        });
        records.push({
          kind: "laser",
          target: routedTo,
          source: shot.shooter,
          amount: stats.damage,
          sourcePosition: { ...sourcePosition },
        });
      }
    }
  }

  return { events, records, nearMisses };
}

/**
 * A beam that hit nothing but was aimed at its shooter's primary target: the
 * target is told `shipBeingAttackedUnsuccessfully` with the shooter (plan
 * 23-21).
 */
interface NearMiss {
  readonly victim: EntityId;
  readonly aggressor: EntityId;
}

/**
 * Oolite's "plausibly aimed at target" test, `dot_product(shotDirection,
 * victimDirection) > 0.995` (`ShipEntity.m:10226`, `:10437`): about 5.7
 * degrees (the source comment's "84.26 degrees" is a slip).
 */
const NEAR_MISS_COSINE = 0.995;

/**
 * The near miss of one shot that hit nothing (`ShipEntity.m:10218-10235` for a
 * ship's beam, `:10425-10451` for the player's): the shooter's primary target
 * (an NPC's `nav.targetId`, the player's ident lock, `PlayerEntity.m:3739-3746`)
 * when the beam's direction is within `NEAR_MISS_COSINE` of the direction from
 * the shooter to it. Oolite then writes the target's aggressor and found
 * target and posts the event; here plan 23-11's engine effect makes the writes
 * at delivery. Unlike a hit, a near miss has no owner filter
 * (`:10231-10234`, `:10447-10450`): a mother's near miss on her own escort
 * counts. Cloaking (`![parent isCloaked]`) does not exist here.
 *
 * Undefined when the shooter or its target is gone, when the target has no AI
 * (the drain delivers only to an AI, `deliverAiEvent`; the player has none),
 * for a degenerate direction, or outside the cone.
 */
function nearMissOf(
  world: World,
  player: FlightState,
  combat: PlayerCombatState | undefined,
  shot: ShotRequest,
  shooter: Entity | undefined,
): NearMiss | undefined {
  const fromPlayer = shot.shooter === PLAYER_ID;
  const targetId = fromPlayer
    ? (combat?.identTarget ?? NO_ENTITY)
    : (shooter?.nav.targetId ?? NO_ENTITY);
  if (targetId === NO_ENTITY || targetId === shot.shooter) return undefined;
  const victim = world.store.get(targetId);
  if (victim === undefined || victim.ai === null) return undefined;
  const from = fromPlayer ? player.position : shooter?.position;
  if (from === undefined) return undefined;
  const toVictim = sub(victim.position, from);
  const scaleBoth = length(toVictim) * length(shot.ray.forward);
  if (!(scaleBoth > 0) || !Number.isFinite(scaleBoth)) return undefined;
  const cosine = dot(shot.ray.forward, toVictim) / scaleBoth;
  return cosine > NEAR_MISS_COSINE
    ? { victim: targetId, aggressor: shot.shooter }
    : undefined;
}

/**
 * Post the AI events of this tick's hits and near misses (plan 23-21), in shot
 * order: both lists are in ascending shooter id (the ledger's laser records
 * follow the shots, `byShooter`), merged with a shooter's hits before its
 * near misses (a shooter fires at most one beam a tick).
 *
 * A hit (`HitReaction`), as Oolite's `takeEnergyDamage` and
 * `respondToAttackFrom:becauseOf:` (`ShipEntity.m:11454-11483`, `:2647-2695`):
 *
 * - The owner filter (`:11454-11465`): a hit by the victim's own owner (an
 *   escort hit by its mother, whom Oolite makes the escort's owner, `:1749`;
 *   Wegolite's `ownerId`) is no attack: no event, so no aggressor write
 *   either. In Oolite the filter also skips the offence broadcast
 *   (`broadcastHitByLaserFrom:`, `:11478`), and a lethal hit by the owner
 *   skips `noteTargetDestroyed` (`:11560-11561`).
 * - The offence broadcast (`broadcastOffence`, `../world/offence.ts`, plan
 *   25-11): after the owner filter and before the energy test (`:11478`), so
 *   a lethal hit is an offence too. It is delivered at once
 *   (`deliverAiEventNow`), not queued: each police ship in range marks the
 *   attacker before the next one hears, before this hit's own events and
 *   before the tick's kills, whose rewards read the marks.
 * - The energy test (`if (energy > 0)`, `:11481`): only a hit the victim
 *   survives (energy above 0 after it) is answered, so a lethal hit posts
 *   no `shipAttacked` and no `shipAttackedOther`.
 * - `shipAttacked` (Oolite's `shipBeingAttacked`) to the victim with the
 *   attacker as `a`, when the victim is a ship with an AI; then
 *   `shipAttackedOther` to the attacker with the victim as `a`, when the
 *   attacker is a live ship with an AI (`:2692-2694`). The victim may be a
 *   buoy or buoy part (each a ship in Oolite): only the attacker hears of
 *   those.
 * - The main station as the victim (`StationEntity.m:1117-1155`, plan
 *   25-13): first `hitMainStation` (the friend test, the engine's mark and
 *   the police-launch decision); a shooter of the station's own group is a
 *   friend and nothing further happens. Otherwise the ship's path
 *   (`:1150-1153`): the offence broadcast, then the station's
 *   `shipAttacked` delivered at once (`respondToAttackFrom:` runs its script
 *   event inside the hit), then `shipAttackedOther` to the attacker.
 * - The abandonment (`:11569-11572`, `../world/abandon.ts`, Phase 32), only
 *   with `ejection`: a ship that survived the hit may abandon
 *   (`shouldAbandon`), whoever fired, its owner included, since Oolite's test
 *   sits after the owner filter's branch. Oolite answered every earlier hit
 *   of the tick inside that hit, and the ship has no AI once it is a hulk, so
 *   first the events this call has queued for the ship are delivered at once,
 *   in order, then this hit's `shipAttacked` (not for an owner's hit), then
 *   `abandonShip` runs. `shouldAbandon` passes only with a capsule model and
 *   the debris gate open, so a hit that fails it is answered through the
 *   queue exactly as without `ejection`; a launch the spawn still refuses
 *   after it passed (a full store, a spent id range, an eject point outside
 *   the spawn domain) leaves the ship as it was, its events of the tick
 *   already delivered inline.
 * - No forgiveness draw: the friendly-fire branch of `respondToAttackFrom`
 *   runs only `if (![self hasNewAI])` (`ShipEntity.m:2655`), and every
 *   Wegolite AI module answers as a JavaScript AI does.
 * - The player as the victim (`PlayerEntity.m:5630-5644`): the player's
 *   `takeEnergyDamage` posts `shipAttackedOther` to a ship attacker, then
 *   broadcasts the offence, both before the damage, with no owner filter and
 *   no energy test, so a lethal hit on the player still tells its attacker and
 *   the police. The player has no AI to tell.
 *
 * A missile's blast (`HitReaction.kind` `"blast"`, Phase 35, plan 35-10) is
 * answered as a hit of its launcher, the `aggressor`, by the rules above, but:
 *
 * - The order: the blasts follow every laser hit and near miss of the tick, in
 *   ledger order. The merge above relies on the ascending shooters of the
 *   laser hits, and a blast's launcher can have any id.
 * - The player's own blast on the player (D-04) is no offence: a divergence
 *   from Oolite, which broadcasts it as any hit on the player (FIDELITY.md,
 *   E-464). The damage stays, and the blast's other victims are answered.
 * - A blast on the player tells its launcher nothing: Oolite sends that
 *   `shipAttackedOther` to the missile (`PlayerEntity.m:5631-5632`), which has
 *   no handler for it.
 * - An NPC in its own blast (D-05) does not turn on itself: the victim that is
 *   the launcher counts as hit by its own owner, as the missile's owner is the
 *   ship itself (`ShipEntity.m:11454-11465`). Only the abandonment is tested.
 *
 * A near miss posts `shipBeingAttackedUnsuccessfully` to its victim with the
 * shooter as `a` (`ShipEntity.m:10234`, `:10450`).
 *
 * The engine-side writes Oolite makes before the event (the aggressor and the
 * found target, `:11474-11475`, `:10231-10232`, `:10447-10448`) are plan
 * 23-11's engine effect at delivery, so a hit the response ignores still
 * writes them. Events go through `postAiEvent` only to recipients with an AI,
 * the only ones the drain delivers to; a recipient that dies later in the
 * tick is skipped at delivery (a dead entity gets no event).
 */
function postCombatReactions(
  context: ImmediateDelivery,
  hits: readonly HitReaction[],
  misses: readonly NearMiss[],
  ejection?: EjectionFacts,
  debris?: DebrisContent,
): void {
  const abandonment: Abandonment | undefined =
    ejection === undefined
      ? undefined
      : {
          facts: ejection,
          capsule: debris?.capsule,
          kinds: context.npc?.system?.shipKinds,
          queueStart: context.world.aiQueue.length,
          hitsOf: new Map(),
        };
  let next = 0;
  const postMissesBefore = (shooter: EntityId): void => {
    for (; next < misses.length; next += 1) {
      const miss = misses[next];
      if (miss === undefined || miss.aggressor >= shooter) return;
      postNearMiss(context.world, miss);
    }
  };
  for (const hit of hits) {
    if (hit.kind !== "laser") continue;
    postMissesBefore(hit.aggressor);
    postHitReaction(context, hit, abandonment);
  }
  postMissesBefore(Number.POSITIVE_INFINITY);
  for (const hit of hits) {
    if (hit.kind === "blast") postHitReaction(context, hit, abandonment);
  }
}

/** What the abandonment test of one `postCombatReactions` call reads. */
interface Abandonment {
  readonly facts: EjectionFacts;
  /** The capsule model (`DebrisContent.capsule`); absent, no ship abandons. */
  readonly capsule: CapsuleModel | undefined;
  /** The system's ship kinds, as `skimFactsOf` reads them. */
  readonly kinds: readonly AiShipKind[] | undefined;
  /** `world.aiQueue.length` when the call began. */
  readonly queueStart: number;
  /** The hits of the call seen so far, per victim: the next hit's ordinal. */
  readonly hitsOf: Map<EntityId, number>;
}

/**
 * Deliver now, in order, every event the queue holds for `to` from index
 * `from` on, and leave the others queued in their order: the events this
 * tick's reactions queued for a ship that is about to lose its AI, which
 * Oolite ran inside each hit and the drain would drop (`deliverAiEvent`
 * delivers only to an AI).
 */
function deliverQueuedTo(
  context: ImmediateDelivery,
  to: EntityId,
  from: number,
): void {
  const { world } = context;
  const mine = world.aiQueue.slice(from).filter((event) => event.to === to);
  if (mine.length === 0) return;
  const others = world.aiQueue.slice(from).filter((event) => event.to !== to);
  world.aiQueue.length = from;
  world.aiQueue.push(...others);
  for (const event of mine) deliverAiEventNow(context, event);
}

/**
 * One `shipScoopedFuel` for each tenth a ship with an AI skimmed this step
 * (`ShipEntity.m:2246-2250`; AI-16, Phase 30, D-05), in store order. The
 * fuel is already written (`stepShipHeat`), so the handler reads the tank
 * with the tenth in it, as Oolite's does.
 */
function postScoopedFuel(
  world: World,
  scooped: readonly ScoopedTenths[],
): void {
  for (const { id, tenths } of scooped) {
    if (!hasAi(world, id)) continue;
    for (let i = 0; i < tenths; i += 1) {
      postAiEvent(world, { to: id, name: "shipScoopedFuel" });
    }
  }
}

/** Whether `id` is a live ship of the store with an AI. */
function hasAi(world: World, id: EntityId): boolean {
  const entity = world.store.get(id);
  return entity !== undefined && entity.kind === "ship" && entity.ai !== null;
}

/** One hit's events; see `postCombatReactions`. */
function postHitReaction(
  context: ImmediateDelivery,
  hit: HitReaction,
  abandonment: Abandonment | undefined,
): void {
  const { world } = context;
  const { victim, aggressor } = hit;
  const isBlast = hit.kind === "blast";
  if (victim === PLAYER_ID) {
    // Not Oolite's: the player's own blast is no offence (D-04, E-464).
    if (isBlast && aggressor === PLAYER_ID) return;
    // PlayerEntity.m:5630-5644: before the damage, no owner or energy test.
    if (!isBlast && hasAi(world, aggressor)) {
      postAiEvent(world, {
        to: aggressor,
        name: "shipAttackedOther",
        a: victim,
      });
    }
    broadcastOffenceNow(context, hit);
    return;
  }
  if (victim === MAIN_STATION_ID) {
    postStationHitReaction(context, hit);
    return;
  }
  // The owner filter (ShipEntity.m:11454-11465).
  const ship = world.store.get(victim);
  const owner = ship?.ownerId ?? NO_ENTITY;
  const byOwner =
    (owner !== NO_ENTITY && owner === aggressor) ||
    (isBlast && victim === aggressor);
  // Firing on an innocent ship is an offence (ShipEntity.m:11477-11478).
  if (!byOwner) broadcastOffenceNow(context, hit);
  // respondToAttackFrom only while energy > 0 after the damage (11481-11483).
  if (!(hit.energyRemaining > 0)) return;
  if (abandonment !== undefined && ship !== undefined) {
    const { facts, capsule, kinds, queueStart, hitsOf } = abandonment;
    const ordinal = hitsOf.get(victim) ?? 0;
    hitsOf.set(victim, ordinal + 1);
    // The abandonment test, after the owner filter's branch (11569-11572).
    const stream = shouldAbandon(
      world,
      ship,
      hit,
      kinds,
      capsule,
      context.tick,
      ordinal,
    );
    if (stream !== undefined && capsule !== undefined) {
      deliverQueuedTo(context, victim, queueStart);
      if (!byOwner) {
        if (hasAi(world, victim)) {
          deliverAiEventNow(context, {
            to: victim,
            name: "shipAttacked",
            a: aggressor,
          });
        }
        if (hasAi(world, aggressor)) {
          postAiEvent(world, {
            to: aggressor,
            name: "shipAttackedOther",
            a: victim,
          });
        }
      }
      abandonShip(
        world,
        ship,
        context.tick,
        facts,
        capsule,
        context,
        stream,
        kinds,
      );
      return;
    }
  }
  if (byOwner) return;
  if (hasAi(world, victim)) {
    postAiEvent(world, { to: victim, name: "shipAttacked", a: aggressor });
  }
  if (hasAi(world, aggressor)) {
    postAiEvent(world, { to: aggressor, name: "shipAttackedOther", a: victim });
  }
}

/**
 * A hit on the main station (`StationEntity.m:1117-1155`); see
 * `postCombatReactions`. The station has no owner, so no owner filter, and
 * its energy is never lowered, so the energy test always passes.
 */
function postStationHitReaction(
  context: ImmediateDelivery,
  hit: HitReaction,
): void {
  const { world } = context;
  let friend = false;
  runStation(context, "event", (ctx) => {
    friend = hitMainStation(world.station, ctx, hit.aggressor);
  });
  if (friend) return;
  broadcastOffenceNow(context, hit);
  if (!(hit.energyRemaining > 0)) return;
  deliverAiEventNow(context, {
    to: MAIN_STATION_ID,
    name: "shipAttacked",
    a: hit.aggressor,
  });
  if (hasAi(world, hit.aggressor)) {
    postAiEvent(world, {
      to: hit.aggressor,
      name: "shipAttackedOther",
      a: MAIN_STATION_ID,
    });
  }
}

/** The hit's offence broadcast, each authority's event delivered at once. */
function broadcastOffenceNow(
  context: ImmediateDelivery,
  hit: HitReaction,
): void {
  broadcastOffence(
    hit.victim,
    hit.aggressor,
    {
      world: context.world,
      layout: context.layout,
      playerPosition: context.player.position,
      playerLaw: context.npc?.playerLaw,
    },
    (event) => {
      deliverAiEventNow(context, event);
    },
  );
}

/** One near miss's event; see `postCombatReactions`. */
function postNearMiss(world: World, miss: NearMiss): void {
  postAiEvent(world, {
    to: miss.victim,
    name: "shipBeingAttackedUnsuccessfully",
    a: miss.aggressor,
  });
}

/**
 * The sticky subentity routing of one laser hit (PD-01). When `targetId` is a
 * buoy and `part` its subentity, set the buoy's `subentityTakingDamage`
 * (`Universe.m:5634-5636`). Then, when the flag is set, the subentity is
 * attached and the buoy's hull is `frangible` (`ShipEntity.m:10202`,
 * `10409`), return the subentity's static id, to which the full damage goes;
 * otherwise undefined (one full record on the target). The station and every
 * other target return undefined and write nothing.
 */
function routeBuoyHit(
  world: World,
  hulls: HullTable | undefined,
  targetId: EntityId,
  part: HitPart,
): EntityId | undefined {
  const row = staticTargetById(targetId);
  if (row === undefined || row.layoutKey === "station") return undefined;
  const key = row.layoutKey;
  const buoy = world.buoys[key];
  const sub = buoySubentityTargetOf(key);
  if (part.kind === "subentity" && part.index === sub.subentityIndex) {
    buoy.subentityTakingDamage = true;
  }
  if (
    buoy.subentityTakingDamage &&
    isBuoySubentityAttached(world, key) &&
    hulls?.get(row.hullKey)?.frangible === true
  ) {
    return sub.id;
  }
  return undefined;
}

/**
 * The debris context of this tick's kills, or undefined without debris
 * content. The hull octrees ride along when loaded (plan 16-04 reads them);
 * the key is omitted otherwise (exactOptionalPropertyTypes). The layout rides
 * along, so the live buoys are blast receivers (PD-02). While the player
 * is in flight it carries the player's body (its position,
 * `PLAYER_COLLISION_RADIUS_M`, `PLAYER_MASS_KG`) and `playerPush`, the zeroed
 * accumulator of the blasts' push on it (D-03); a docked or launching player
 * is never pushed.
 */
function debrisContext(
  options: StepOptions | undefined,
  player: FlightState,
  playerPush: BlastPush,
  layout: SystemLayout,
): DebrisContext | undefined {
  const combat = options?.combat;
  const content = combat?.debris;
  if (content === undefined) return undefined;
  return {
    tick: player.tick,
    content,
    layout,
    ...(combat?.hulls === undefined ? {} : { octrees: combat.hulls }),
    ...(player.mode === "inFlight"
      ? {
          player: {
            position: player.position,
            radius: PLAYER_COLLISION_RADIUS_M,
            mass: PLAYER_MASS_KG,
          },
          playerPush,
        }
      : {}),
  };
}

/**
 * Add the blasts' accumulated push to the player's drift, once, after the
 * tick's kills (D-03), each component clamped at `MAX_ENTITY_VELOCITY`. A zero
 * push writes nothing, so a tick whose kills push nobody hashes as before.
 * `stepSim` also applies, right after the world step, the push of the wrecks
 * that burnt out in it (plan 23-29).
 */
export function applyPlayerPush(player: FlightState, push: BlastPush): void {
  if (push.x === 0 && push.y === 0 && push.z === 0) return;
  const drift = player.drift;
  player.drift = clampDebrisVelocity({
    x: drift.x + push.x,
    y: drift.y + push.y,
    z: drift.z + push.z,
  });
}

/**
 * The ledger entries of the missiles that end in this step, step 8 of the order
 * in `../world/missile-ends.ts`. All of them stand at their kept poses before
 * the first blast is measured, because in Oolite none of them has moved yet. A
 * missile without a warhead row has nothing to detonate and just ends.
 */
function missileEndEntries(
  world: World,
  player: FlightState,
  layout: SystemLayout,
  ends: readonly MissileEnd[],
  warheads: WarheadTable | undefined,
): LedgerEntry[] {
  for (const end of ends) restoreMissilePose(world, end);
  return ends.flatMap(({ id, blast }): LedgerEntry[] => {
    const missile = world.store.get(id);
    if (missile === undefined) return [];
    const facts = blast ? warheadFor(warheads, missile.specKey) : undefined;
    const end = { kind: "missileEnd", target: id } as const;
    if (facts === undefined) return [{ ...end, detonated: false }];
    const { position } = missile;
    const origin = { id, position, velocity: shipVelocity(missile) };
    return [
      ...missileBlastRecords(world, player, layout, origin, facts),
      { ...end, detonated: true },
    ];
  });
}

/**
 * Resolve the tick's shots, apply the damage, destroy what reached 0 energy and
 * update the ident lock, after `stepWorld`.
 *
 * 1. `resolveShotHits` draws the beams and queues the hits, after the heat
 *    records of the NPC ships and missiles that burn (`stepShipHeat`, AI-16).
 *    The missiles that asked for their end in the world step follow (Phase 35,
 *    `missileEndEntries`; `../world/missile-ends.ts` holds the order of the
 *    whole tick): each is put back to its pose from before its move, then by
 *    ascending id the blast records of a detonation and one `missileEnd` entry
 *    join after the laser records.
 * 1a. With `options.combat.collisions` (the app's opt-in), a stepped world
 *    and a hull table, the collision stage (`./collide.ts`,
 *    `resolveCollisions`, CBT-18) resolves every octree contact of the tick
 *    in Oolite's update order: it applies each rebound to the velocities and
 *    positions at once and queues the damage as `"scrape"` records after the
 *    laser records (A5). A missile that the records of step 1 have destroyed
 *    (`missilesSpentBy`) is no collider. With the blast push of step 3 the
 *    stage is one of the two places the world side writes the player's
 *    `FlightState` (the stage its `drift` and `position`, the blast its
 *    `drift`).
 * 1b. The tick's contacts with the planet or the sun (`stellarRecords`, DEATH-03)
 *    join after the collision records. `stepSim` read them before this call, so
 *    the pushes of step 1a cannot undo one (D-18).
 * 1c. The docking slot's scrapes (`stationScrapes`) and then the player's heat
 *    (`heatRecords`, DEATH-07) join last: Oolite handles the collisions before
 *    the cabin (`PlayerEntity.m:2400-2432`), so a ship that touches a body or is
 *    crushed while it burns dies of the contact.
 * 2. `applyLedger` (`./ledger.ts`) applies every record in queue order (ascending
 *    shooter id) and returns the ships brought to 0 energy; every record applies
 *    before lethality is decided.
 * 3. When the world was stepped, each lethal victim, in ascending victim id, is
 *    settled with the ledger's killer (`settleKill`, `./kill-credit.ts`: the
 *    player's tally and reward, the mark for a killed police ship), the player
 *    only when it survives the tick (D11), and then destroyed by `killShip`
 *    (`../world/kill.ts`), credited to that killer, dead this tick or not; a
 *    lethal static victim (a buoy, ids 4 and 5, so always first) goes to
 *    `destroyBuoy` instead, which emits its `shipDestroyed` and leaves it in
 *    `world.statics` (D-13). Ships that kill each other in one tick are so
 *    credited to each other. With `options.combat.debris`, each kill also
 *    releases the victim's debris from its own stream (Phase 16), spawning
 *    pieces that post no event, and its blast pushes every movable body in
 *    range (`../world/debris.ts`, D-03); a destroyed pod or plate and a
 *    destroyed buoy blast too (its attached subentity first), and a buoy
 *    subentity that this tick's records brought to 0 blasts once, before the
 *    kills, from the buoy's centre; the event order below is unchanged.
 *    A missile that had asked for its end is put back to its kept pose once
 *    more directly before its own kill, because the blast of an earlier one may
 *    have pushed it.
 *    The player's share of the blasts is accumulated and added to its drift
 *    once, after the kills (`applyPlayerPush`), only while it is in flight.
 * 4. `drainAiEventsNow` (`../world/step.ts`) delivers the AI events the hits
 *    and near misses posted (`postCombatReactions`, right after the ledger and
 *    before the kills, plan 23-21) and those the kills posted
 *    (`shipTargetLost`, `shipTargetDestroyed`, `shipKilledOther`, D-04)
 *    before the commit, discarding any fire request a handler makes meanwhile,
 *    so the tick boundary holds no queued AI event or fire request.
 * 5. The second `commitWorld` removes the dead on every stepped tick (gated on
 *    the world, never on `combat`), one `entityRemoved` per id, so a snapshot at
 *    the tick boundary holds no dead entity.
 * 6. `updateIdentTarget` (`./ident.ts`) validates and, with ident engaged,
 *    acquires the lock against the world as it now stands, so a destroyed lock
 *    is dropped on the same tick. It runs only on a tick that stepped the world,
 *    so the jump step (which skips the world) never touches an old world's ids.
 *
 * The player's death (DEATH-01): the ledger decides it at the damage point and
 * reports it through its `outcome`; `killPlayer` (`./death.ts`) is called once,
 * after the kills and the player's push (step 3) and before the AI drain
 * (step 4), whether or not the world was stepped. A dead player (mode `"dead"`)
 * makes the whole call return no events before anything runs (D-01); it only
 * empties the two missile queues of the world step (Phase 35). The AI
 * drain of the lethal tick sees the dead player once; that is deterministic and
 * harmless, because the world freezes from the next step.
 *
 * Event order: `laserFired*`, `shipHit*` (each player record's
 * `equipmentDamaged*` / `cargoDestroyed*` follow its own `shipHit`),
 * `shipDestroyed*` (for a missile `missileDetonated` or `missileDestroyed` in
 * its place), `playerDestroyed` (after every `shipDestroyed`), `aiFaulted*` (a
 * handler that faults during the immediate drain), `entityRemoved*`, the
 * ident events, then `killRewarded*`: Oolite delays the bounty line so that it
 * follows the kill's own messages (`PlayerEntity.m:6082-6092`).
 *
 * `layout` and `registry` feed the immediate drain only; `stepSim` passes its
 * layout and `AI_REGISTRY`, a test may inject a registry.
 *
 * `stationScrapes` are the docking slot's band records of the tick
 * (`dockScrapeRecords`, DOCK-09): they are appended after the collision
 * records and the stellar ones, whether or not the world was stepped and
 * whether or not collisions are on, because a record on the player applies
 * without a world (it is skipped only without a combat state). A lethal one
 * names the main station in the death cause.
 *
 * `stellarRecords` are the tick's `"stellar"` records (`stellarContacts`,
 * `./stellar.ts`), outside every gate as `stationScrapes` are: the player's
 * applies without a world, on a tick that did not step it and with collisions
 * off. The ledger skips the record of any other target on such a tick.
 *
 * `heatRecords` are the player's `"heat"` records (`stepPlayerCombat`), outside
 * every gate too. A shot of the same tick lands before them, where Oolite's NPCs
 * fire after the player's update and so after its heat (FIDELITY E-413).
 *
 * `reactions`, when passed, receives the ledger's `HitReaction`s (one per
 * applied laser record, in ledger order, the lethal one included; Phase 21,
 * pitfall C6). No production caller passes one; the hit reactions become AI
 * events whether or not it is passed, so it changes no event, order or state.
 *
 * `npc` is the tick's `NpcStepFacts` as `stepSim` built them for the world step
 * (`npcStepFactsFor`, Phase 23 plan 23-04): the fire gate's view, the
 * collision stage's view and the immediate drain's view read the same system facts and ident lock as the
 * thinks. Absent, both views answer the facts' documented empty values.
 *
 * `pod` is the tick's `dt` and the pod's position at the start of the tick, as
 * `stepSim` copied it before the eject (Phase 31); it goes to
 * `updateIdentTarget`, which reads it only while the player rides the pod.
 */
export function resolveShots(
  world: World | undefined,
  worldStepped: boolean,
  player: FlightState,
  combat: PlayerCombatState | undefined,
  shots: readonly ShotRequest[],
  options: StepOptions | undefined,
  dt: number,
  layout: SystemLayout,
  registry: AiRegistry = AI_REGISTRY,
  reactions?: HitReaction[],
  stationScrapes: readonly HitRecord[] = [],
  npc?: NpcStepFacts,
  stationRandom?: () => number,
  stellarRecords: readonly HitRecord[] = [],
  heatRecords: readonly HitRecord[] = [],
  pod?: PodTickFacts,
): SimEvent[] {
  // A dead player freezes every entry point (D-01): nothing fires, recharges,
  // collides or dies, so a second call on a dead state changes no hash.
  if (player.mode === "dead") {
    if (world !== undefined) {
      world.missileLaunches.length = 0;
      world.missileEnds.length = 0;
    }
    return [];
  }
  const {
    events,
    records: shotRecords,
    nearMisses,
  } = resolveShotHits(
    world,
    worldStepped,
    player,
    combat,
    shots,
    options,
    dt,
    layout,
    npc,
  );
  const records: LedgerEntry[] = [...shotRecords];
  const ends =
    world !== undefined && worldStepped ? takeMissileEnds(world) : [];
  if (world !== undefined) {
    records.push(
      ...missileEndEntries(world, player, layout, ends, npc?.warheads),
    );
  }
  if (
    world !== undefined &&
    worldStepped &&
    options?.combat?.collisions === true &&
    options.combat.hulls !== undefined
  ) {
    // The collision records join the one ledger after the laser records (A5),
    // the corridor's band scrapes on NPC ships among them (plan 23-28). A
    // missile that the entries so far have destroyed is no collider.
    records.push(
      ...resolveCollisions(
        world,
        player,
        combat,
        options,
        layout,
        dt,
        npc,
        () => missilesSpentBy(world, records),
      ).records,
    );
  }
  // The contacts with the planet or the sun (DEATH-03), read before this call.
  records.push(...stellarRecords);
  // The docking slot's band records join after the collision records, as
  // Oolite's dock check runs inside the collision pass (CollisionRegion.m,
  // lines 314-321). A record on the player needs no world and no hull table.
  records.push(...stationScrapes);
  // The player's burning cabin comes after every contact (`:2400-2432`).
  records.push(...heatRecords);
  // Each buoy subentity's energy before this tick's records (D-03).
  const subentityBefore =
    world === undefined
      ? undefined
      : {
          witchpoint: world.buoys.witchpoint.subentityEnergy,
          navBuoy: world.buoys.navBuoy.subentityEnergy,
        };
  const outcome: { playerDeath?: PlayerDeathCause } = {};
  const rewards: SimEvent[] = [];
  const hitReactions: HitReaction[] = reactions ?? [];
  const firstReaction = hitReactions.length;
  // The main station's random source of the tick (plan 25-13): the one
  // `stepSim` passes, else the same fork, shared by the hits and the drain.
  const random =
    world === undefined
      ? undefined
      : (stationRandom ?? stationRandomFor(world, player.tick));
  const lethal = applyLedger(
    world,
    worldStepped,
    player,
    combat,
    records,
    events,
    options?.combat?.internalDamage,
    outcome,
    hitReactions,
    layout,
    playerInsulation(options?.combat?.heatInsulation),
    world === undefined ? undefined : shipMassOf(world, npc),
  );
  if (world !== undefined && worldStepped) {
    // Hits before deaths, as in Oolite, where each hit answers at once.
    let view: WorldView | undefined;
    let station: StationContext | undefined;
    const getView = (): WorldView =>
      (view ??= stepView(world, player, layout, npc?.playerLaw, npc));
    const context: ImmediateDelivery = {
      world,
      player,
      layout,
      tick: player.tick,
      events,
      registry,
      npc,
      view: getView,
      station: () =>
        (station ??= worldStationContext(
          world,
          getView(),
          npc?.playerLaw,
          random ?? stationRandomFor(world, player.tick),
          // The world's launch port (plan 25-14): a hit's police launch
          // queues ships; absent without the launch facts.
          stationLaunchPort(world, getView(), npc?.launch, player.tick),
        )),
    };
    postCombatReactions(
      context,
      hitReactions.slice(firstReaction),
      nearMisses,
      options?.combat?.ejection,
      options?.combat?.debris,
    );
    const playerPush: BlastPush = { x: 0, y: 0, z: 0 };
    const debris = debrisContext(options, player, playerPush, layout);
    if (debris !== undefined && subentityBefore !== undefined) {
      // A subentity that this tick's records (a pulse, PD-01, or a ram,
      // plan 18-18) brought from above 0 to 0 explodes on this tick
      // (`ShipEntity.m:7895-7904`), before the kills, so a buoy destroyed on
      // the same tick blasts its hull alone after it.
      for (const key of ["witchpoint", "navBuoy"] as const) {
        if (
          subentityBefore[key] > 0 &&
          !(world.buoys[key].subentityEnergy > 0)
        ) {
          blastBuoySubentity(world, layout, key, debris);
        }
      }
    }
    // Every victim as the damage left it, before any kill: a mark that one
    // kill writes must not change what another one pays by the order of the ids.
    const victims = lethal.map((hit) => killVictimOf(world, hit.victim));
    const standing =
      outcome.playerDeath === undefined ? combat?.standing : undefined;
    for (const [index, hit] of lethal.entries()) {
      const victim = victims[index];
      if (victim !== undefined && hit.byOwner !== true) {
        // Oolite settles in `noteTargetDestroyed:`, before the victim dies.
        settleKill(world, { victim, killer: hit.killer, standing }, rewards);
      }
      const row = staticTargetById(hit.victim);
      if (row === undefined) {
        const end = ends.find(({ id }) => id === hit.victim);
        // A blast earlier in this loop may have pushed it.
        if (end !== undefined) restoreMissilePose(world, end);
        const detonated = hit.detonated === true;
        killShip(world, hit.victim, hit.killer, events, debris, detonated);
      } else {
        destroyBuoy(world, row, hit.killer, events, layout, debris);
      }
    }
    applyPlayerPush(player, playerPush);
  }
  // The one death call (DEATH-01), after the kills and the player's push and
  // before the AI drain, reached whether or not the world was stepped, so a
  // lethal outcome is never dropped silently.
  if (outcome.playerDeath !== undefined && combat !== undefined) {
    killPlayer(player, combat, outcome.playerDeath, events);
  }
  if (world !== undefined && worldStepped) {
    drainAiEventsNow(
      world,
      player,
      layout,
      player.tick,
      events,
      registry,
      npc,
      random,
    );
    for (const id of commitWorld(world))
      events.push({ kind: "entityRemoved", id });
    if (combat !== undefined)
      updateIdentTarget(combat, player, world, events, layout, pod);
    world.playerDibs.length = 0;
  }
  events.push(...rewards);
  return events;
}
