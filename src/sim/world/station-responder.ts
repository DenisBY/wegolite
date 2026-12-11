// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The main station's responder (AI-05, LAW-01, plan 25-13): Oolite's main
 * station AI (`Resources/AIs/oolite-stationAI.js` on the priority AI, pin
 * 7437f22) and the engine's answer to a hit on the main station
 * (`StationEntity.m:1115-1155`), over the station's record
 * (`World.station`, `./world.ts`). The Coriolis stays a static, not an
 * entity (owner decision D2, amended D-01): it has no AI component, no
 * stream of its own and no parameter keys, so the record holds its whole
 * state of mind and this module is the station's script.
 *
 * Four entry points:
 *
 * - `startStation`: the script's start, which sets the first evaluation.
 * - `hitMainStation`: a hit on the station, before that hit's offence
 *   broadcast (`StationEntity.m:1117-1145`): the friend test, the engine's
 *   mark (64, or 96 on a ship already at 64 or more) and the decision to
 *   launch police.
 * - `deliverStationEvent`: the station's handlers
 *   (`responsesAddStation`, `oolite-priorityai.js:5819-6042`).
 * - `thinkStation`: one evaluation at the record's `wakeAt`
 *   (`_reconsider`, the station's priority list).
 *
 * Every reader uses the record's raw alert level (`alertLevel`; the script's
 * `ship.alertCondition` of a station). Only `raiseAlert` and `lowerAlert` know
 * the engine's computed condition (`setAlertLevel:signallingScript:` through
 * `[ShipEntity alertCondition]`): a raise does nothing while the station has
 * a hostile target (a live target and yellow or red, which the computed
 * condition reports as red), and otherwise goes one level up, to red at most;
 * a lowering goes one level down, to green at least (in flight the computed
 * condition is never below yellow).
 *
 * The station reads every body through the view of its context
 * (`view.mainStation()`, `view.playerId`), never by a world id of its own,
 * because a recorded fixture gives the station and the player other ids.
 * The decisions to launch go through `StationLaunchPort`; plan 25-14
 * implements it on the world, and without one everything is decided and
 * nothing launched.
 */

import type { ViewContext } from "../ai/priority/helpers.js";
import {
  allied,
  bountyOf,
  isAggressive,
  isPlayer,
  isShipBody,
  isStation,
  scanClassOf,
  stationAllegiance,
  targetOf,
} from "../ai/priority/helpers.js";
import { TICKS_PER_SECOND, wakeTickAfter } from "../ai/time.js";
import type { AiEvent } from "../ai/types.js";
import { markOffender, mayBeMarkedAsOffender } from "../law/legal-status.js";
import type { PlayerLaw } from "../law/legal-status.js";
import { length, sub } from "../math.js";
import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "./ids.js";
import type { EntityId } from "./ids.js";
import {
  STATION_ALERT_GREEN,
  STATION_ALERT_RED,
  STATION_ALERT_YELLOW,
} from "./limits.js";
import { STATION_PATROL_ROLE } from "./population/police.js";
import { postHelpRequest } from "./requests.js";
import { stationAccuracy } from "./threat.js";
import type { WorldView } from "./view.js";
import { shipGroupLeader, shipGroupOf, shipGroupShips } from "./view.js";
import type { StationDistress, StationRecord, World } from "./world.js";

/** Oolite's `STATION_MAX_POLICE` (`StationEntity.h:41`): the launch loop of `launchPolice` runs below it. */
export const STATION_MAX_POLICE = 8;

/** Oolite's `MAX_TARGETS` (`ShipEntity.h`): the most defence targets `addDefenseTarget` keeps. */
export const MAX_DEFENSE_TARGETS = 24;

/** The station's `scannerRange` (`SCANNER_MAX_RANGE`), in metres. */
export const STATION_SCANNER_RANGE = 25600;

/** The fight entry's `reconsider` (`oolite-stationAI.js`), in seconds. */
const FIGHT_RECONSIDER_SECONDS = 5;

/** The distress entry's `reconsider` (`oolite-stationAI.js`), in seconds. */
const DISTRESS_RECONSIDER_SECONDS = 20;

/** The patrol entry's `reconsider`, the calm step's (`oolite-stationAI.js`), in seconds. */
const CALM_RECONSIDER_SECONDS = 60;

/** How long a distress call counts (`ts+30 < clock.adjustedSeconds`, `:2599`), in seconds. */
const DISTRESS_SECONDS = 30;

/** The script's marks: `bounty | 7` for an offence seen (`:6033`), `| 8` for an innocent attacked (`:5987`). */
const OFFENCE_MARK = 7;
const DISTRESS_MARK = 8;

/**
 * The player's role as the station's script reads it: `player-unknown`, the
 * role its group decides at its start (D8, `WorldView.playerRoleWeights`).
 */
const STATION_PLAYER_ROLE = "player-unknown";

/** The role categories of the offence handler's swap and friendly-fire tests (`:6003-6025`). */
const POLICE_DISLIKE = "oolite-police-dislike";
const POLICE_LIKE = "oolite-police-like";

/** Which entry of the station's priority list an evaluation ran. */
export type StationEntry = "fight" | "distress" | "calm";

/**
 * The engine's mark on a hit (`StationEntity.m:1132-1137`): 64, or 96 on a
 * shooter whose bounty is already at least 64.
 */
const HIT_MARK = 64;
const HARDENED_HIT_MARK = 96;

/**
 * The answer of a defence-ship decision (`launchDefenseShip`): `queued`, or
 * `refused` (three or more ships out, or no ship for the role), or
 * `targetLost` when the target is no longer alive, below the cap, so the
 * station runs `noteLostTarget` (`StationEntity.m:1400-1403`).
 */
export type StationDefenseAnswer = "queued" | "refused" | "targetLost";

/**
 * The station's three launch decisions, in Oolite's names, and what it reads
 * of its queue (the world's implementation, the launch queue and the counter
 * are `./station-launch.ts`: `stationLaunchPort` over `queuePolice`,
 * `queueDefender` and `queuePatrol`, plans 25-14 and 26-11):
 *
 * - `launchPolice(target)`: `launchPolice` asked to launch
 *   (`StationEntity.m:1300-1365`). Called with the station's live target
 *   while fewer than `STATION_MAX_POLICE` ships are out; at the cap, where
 *   Oolite's loop does not run and only `abortAllDockings` follows, with the
 *   live target or `NO_ENTITY`. A police launch without a live target below
 *   the cap is the responder's (`noteLostTarget`), never the port's.
 * - `launchDefenseShip(target)`: `launchDefenseShip`
 *   (`StationEntity.m:1367-1440`) with the station's live target; the port
 *   applies its own refusals (three out, the shared counter) and answers
 *   `targetLost` for a target that is gone, after which the responder runs
 *   `noteLostTarget`.
 * - `launchPatrol()`: `launchPatrol` (`StationEntity.m:1665-1712`), asked by a
 *   calm station whose group holds no patrol; the port applies its own
 *   refusals.
 * - `patrolQueued()`: whether a patrol waits in the launch queue. Oolite's
 *   queued patrol is already in the station's group (`:1703-1705`); here a
 *   ship joins the group when it launches.
 */
export interface StationLaunchPort {
  launchPolice(target: EntityId): void;
  launchDefenseShip(target: EntityId): StationDefenseAnswer;
  launchPatrol(): void;
  patrolQueued(): boolean;
}

/** The mark rules: the engine's `markAsOffender:`, or the script's `setBounty`. */
export type StationMarkRule = "engine" | "script";

/** What the responder reads and writes besides its record. */
export interface StationContext {
  /** The world as the station sees it; its `tick` is the clock. */
  readonly view: WorldView;
  /**
   * Write `bits` into the status of `target` (`status | bits`, clamped as
   * `markOffender` does). The player is always marked. A ship is marked by
   * the `"script"` rule whatever its class (`setBounty`,
   * `ShipEntity.m:7118`), and by the `"engine"` rule only when it may be
   * marked (`mayBeMarkedAsOffender`: not police, Thargoid or station).
   */
  readonly mark: (
    target: EntityId,
    bits: number,
    rule: StationMarkRule,
  ) => void;
  /** `requestHelpFromGroup` for the station and its current target (`ShipEntityAI.m:315-348`). */
  readonly askGroupForHelp: () => void;
  /** The station's `Math.random()`: the tick's "station" stream (`stationRandomFor`). */
  readonly random: () => number;
  /** The station's `accuracy` (`stationAccuracy`, `./threat.ts`). */
  readonly accuracy: number;
  /** The launch decisions; none decides everything and launches nothing. */
  readonly port?: StationLaunchPort;
  /** Every event the station's handlers run, in order (a window for the replay and the tests). */
  readonly observe?: (event: AiEvent) => void;
}

/**
 * The station's random source for one tick: the stateless "station" fork of
 * the world seed (code 13) for `MAIN_STATION_ID`, mixed with the tick. `stepSim`
 * makes one per tick and hands it to the combat step and the world step, so
 * the draws of a tick continue over its hits, events and evaluation; a caller
 * of either step that passes none gets this same fork.
 */
export function stationRandomFor(
  world: Pick<World, "worldSeed">,
  tick: number,
): () => number {
  const state = createRngState(
    mix32(forkSeed(world.worldSeed, MAIN_STATION_ID, "station"), tick >>> 0),
  );
  return () => rngNext(state);
}

/**
 * The start of the station's script, at `tick`: Oolite's sets its priorities
 * without a delay (`oolite-stationAI.js:31-73`), which makes its first
 * evaluation due `Math.random()` seconds later
 * (`oolite-priorityai.js:567-579`). From there its calm entries reconsider
 * every 60 s, whether or not an event comes. The draw is the first of the
 * stateless "stationstart" fork of `worldSeed`, so no other stream moves.
 */
export function startStation(
  record: StationRecord,
  worldSeed: number,
  tick: number,
): void {
  const random = createRngState(
    forkSeed(worldSeed, MAIN_STATION_ID, "stationstart"),
  );
  record.wakeAt = wakeTickAfter(tick, rngNext(random));
}

/**
 * The station's context on the world (`stepWorld`, `resolveShots`): the
 * step's view, the marks written into the live player law and the store's
 * ships, the help request through `postHelpRequest`, the station's
 * accuracy, and `port`, the world's launch port (`stationLaunchPort`, plan
 * 25-14), absent without the launch facts.
 */
export function worldStationContext(
  world: World,
  view: WorldView,
  playerLaw: PlayerLaw | undefined,
  random: () => number,
  port?: StationLaunchPort,
): StationContext {
  return {
    ...(port === undefined ? {} : { port }),
    view,
    mark: (target, bits, rule) => {
      if (target === PLAYER_ID) {
        if (playerLaw === undefined) return;
        playerLaw.standing.legalStatus = markOffender(
          playerLaw.standing.legalStatus,
          bits,
        );
        return;
      }
      const ship = world.store.get(target);
      if (ship === undefined || ship.dead || ship.kind !== "ship") return;
      if (rule === "engine" && !mayBeMarkedAsOffender(ship.scanClass)) return;
      ship.bounty = markOffender(ship.bounty, bits);
    },
    askGroupForHelp: () => {
      postHelpRequest(world, view, MAIN_STATION_ID);
    },
    random,
    accuracy: stationAccuracy(world),
  };
}

/**
 * A hit on the main station by `attacker` (`StationEntity.m:1117-1145`), before
 * the hit's offence broadcast. Returns true when the shooter is a friend (a
 * ship of the station's group, or one whose group the station leads), for
 * which Oolite skips the whole damage path: no mark, no event, no broadcast.
 *
 * Otherwise: the engine's mark (64, or 96 when the shooter's status is
 * already at least 64), then `launchPolice`. The station's target is not set
 * here: Oolite writes only the primary aggressor and the found target, which
 * no station handler reads, so the launch sees the old target and the
 * attacked event sets the new one. Below `STATION_MAX_POLICE` launched, a
 * station without a live target clears a stale one and hears
 * `shipTargetLost` with none (`noteLostTarget`, `StationEntity.m:1320-1331`;
 * the primary target is already nil, so `ShipEntity.m:8777-8789` is
 * skipped), and the port is not asked; with a live target the port is asked
 * with it. At the cap the loop does not run: nothing is lost, and the port is
 * asked with the live target or none.
 */
export function hitMainStation(
  record: StationRecord,
  ctx: StationContext,
  attacker: EntityId,
): boolean {
  const station = ctx.view.mainStation();
  if (station === NO_ENTITY) return false;
  if (isStationFriend(ctx.view, station, attacker)) return true;
  forgetStaleIds(record, ctx.view);
  const vc: ViewContext = { view: ctx.view };
  const mark =
    bountyOf(vc, attacker) >= HIT_MARK ? HARDENED_HIT_MARK : HIT_MARK;
  ctx.mark(attacker, mark, "engine");
  launchPolice(record, ctx, station);
  return false;
}

/**
 * One event to the station's handlers (`responsesAddStation`,
 * `oolite-priorityai.js:5819-6042`). Events without a station handler, the
 * handlers that only send comms (`shipAttackedOther`, `shipKilledOther`,
 * `shipFiredMissile`), and the cut missile and cascade handlers
 * (`shipAttackedWithMissile`, `cascadeWeaponDetected`: no missiles and no
 * cascade weapons, FIDELITY E-373) change nothing.
 */
export function deliverStationEvent(
  record: StationRecord,
  ctx: StationContext,
  event: AiEvent,
): void {
  const station = ctx.view.mainStation();
  if (station === NO_ENTITY) return;
  ctx.observe?.(event);
  forgetStaleIds(record, ctx.view);
  switch (event.name) {
    case "shipAttacked":
      onBeingAttacked(record, ctx, station, event.a ?? NO_ENTITY);
      return;
    case "shipTargetLost":
      // responseComponent_station_shipTargetLost (:5949-5952).
      reconsiderNow(record, ctx);
      return;
    case "helpRequestReceived":
      onHelpRequest(record, ctx, station, event.b ?? NO_ENTITY);
      return;
    case "distressMessageReceived":
      onDistress(
        record,
        ctx,
        station,
        event.a ?? NO_ENTITY,
        event.b ?? NO_ENTITY,
      );
      return;
    case "offenceCommittedNearby":
      onOffence(
        record,
        ctx,
        station,
        event.a ?? NO_ENTITY,
        event.b ?? NO_ENTITY,
      );
      return;
    default:
      return;
  }
}

/**
 * One evaluation of the station (`_reconsider` over its priority list), at its
 * wake. The engine clears the wake first (`ShipEntity.m:2479-2486`). Then, in
 * the list's order:
 *
 * - Fight: the target beyond the scanner range is dropped
 *   (`configurationStationValidateTarget`, `:4868-4878`), then, at red, the
 *   5 s reconsideration and `behaviourStationLaunchDefenseShips`
 *   (`:3795-3818`).
 * - Distress: a remembered call that still counts
 *   (`conditionHasReceivedDistressCall`, `:2593-2608`, which forgets one that
 *   does not), the 20 s reconsideration and
 *   `behaviourStationRespondToDistressCall` (`:3909-3944`).
 * - Otherwise the calm step: the 60 s reconsideration and
 *   `behaviourStationLaunchPatrol` (`:3851-3878`), which lowers the alert and
 *   launches a patrol unless the station's group holds one or one waits in
 *   the queue. The patrol entry's condition is defined nowhere, so it always
 *   runs. The salvager entry before it is cut (AI-14), so with salvage in
 *   range, where Oolite's evaluation ends in that entry, the patrol entry
 *   runs (FIDELITY E-374).
 *
 * Returns the entry that ran, or undefined when the view has no station.
 */
export function thinkStation(
  record: StationRecord,
  ctx: StationContext,
): StationEntry | undefined {
  delete record.wakeAt;
  const station = ctx.view.mainStation();
  if (station === NO_ENTITY) return undefined;
  forgetStaleIds(record, ctx.view);
  validateTarget(record, ctx, station);
  if (record.alert === STATION_ALERT_RED) {
    resetReconsideration(record, ctx, FIGHT_RECONSIDER_SECONDS);
    launchDefenseShips(record, ctx);
    return "fight";
  }
  const call = distressCall(record, ctx, station);
  if (call !== undefined) {
    resetReconsideration(record, ctx, DISTRESS_RECONSIDER_SECONDS);
    respondToDistressCall(record, ctx, station, call);
    return "distress";
  }
  resetReconsideration(record, ctx, CALM_RECONSIDER_SECONDS);
  if (record.alert > STATION_ALERT_GREEN) lowerAlert(record);
  if (!hasPatrol(ctx)) ctx.port?.launchPatrol();
  return "calm";
}

/**
 * Whether the station has its patrol: a ship of its group with the patrol
 * role (`oolite-priorityai.js:3865-3875`), or one waiting to launch.
 */
function hasPatrol(ctx: StationContext): boolean {
  if (ctx.port?.patrolQueued() === true) return true;
  return ctx.view
    .groupMembers(STATION_GROUP_ID)
    .some((id) => ctx.view.ship(id)?.role === STATION_PATROL_ROLE);
}

// ---------------------------------------------------------------------------
// Handlers

/** `responseComponent_station_shipBeingAttacked(whom)` (`:5819-5895`). */
function onBeingAttacked(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
  whom: EntityId,
): void {
  const { view } = ctx;
  if (whom === NO_ENTITY || !view.isValid(whom)) {
    reconsiderNow(record, ctx);
    return;
  }
  const vc: ViewContext = { view };
  if (targetOf(vc, whom) !== station) {
    if (!isPlayer(vc, whom)) {
      // was accidental
      if (allied(vc, whom, station)) return;
      if (
        scanClassOf(vc, whom) === "CLASS_POLICE" &&
        isLenientToPolice(vc, station)
      ) {
        return;
      }
      // usually ignore it anyway
      if (ctx.random() > 0.1) return;
    } else if (
      record.alert > STATION_ALERT_GREEN &&
      ignorePlayerFriendlyFire()
    ) {
      return;
    }
  }
  raiseAlertTwice(record, ctx);
  if (!record.marks.includes(whom)) {
    addDefenseTarget(record, ctx, station, whom);
    reconsiderNow(record, ctx);
  }
  // The `else` branch (`:5867-5876`) asks for a quarter of the energy, which
  // the main station never loses (the ledger never lowers it): unreachable.
  if (hasHostileTarget(record, ctx)) {
    const target = liveTarget(record, ctx.view);
    if (!isAggressive(vc, target)) {
      // if our current target is running away, switch targets
      setTarget(record, station, whom);
    } else if (targetOf(vc, target) !== station) {
      // occasionally switch
      if (ctx.random() < 0.2) setTarget(record, station, whom);
    }
  } else {
    setTarget(record, station, whom);
    reconsiderNow(record, ctx);
  }
}

/**
 * `ignorePlayerFriendlyFire()` (`:988-1028`) for the main station: always
 * false. The station never records an assist (`oolite_lastAssist`), and the
 * player's role, which the station's group decides at its start, is
 * `player-unknown` (D8, `WorldView.playerRoleWeights`), in none of the
 * station's friendly roles (trader, bounty hunter, scavenger, shuttle), so
 * the role clause never forgives either.
 */
function ignorePlayerFriendlyFire(): boolean {
  return false;
}

/**
 * `responseComponent_station_helpRequestReceived(ally, enemy)` (`:5955-5970`):
 * the enemy becomes a defence target and the target. The missile clause
 * (`fireECM` at a `CLASS_MISSILE` enemy) is cut with the missiles (AI-14).
 * The test before the last line is Oolite's `!this.ship.alertCondition ==
 * 3`, which compares the negated level with 3 and is never true, so the
 * target is set without a reconsideration whatever the alert (ported as
 * written, FIDELITY).
 */
function onHelpRequest(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
  enemy: EntityId,
): void {
  addDefenseTarget(record, ctx, station, enemy);
  if (enemy === NO_ENTITY || !ctx.view.isValid(enemy)) return;
  setTarget(record, station, enemy);
}

/**
 * `responseComponent_station_distressMessageReceived(aggressor, sender)`
 * (`:5973-5994`): a call against police, or against a GalCop station, is
 * ignored; otherwise the station, a GalCop one, marks the aggressor with 8
 * when it is in range, remembers the call with the clock, and asks for an
 * evaluation.
 */
function onDistress(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
  aggressor: EntityId,
  sender: EntityId,
): void {
  const { view } = ctx;
  if (!view.isValid(aggressor) || !view.isValid(sender)) return;
  const vc: ViewContext = { view };
  if (scanClassOf(vc, aggressor) === "CLASS_POLICE") return;
  if (
    isStation(vc, aggressor) &&
    stationAllegiance(vc, aggressor) === "galcop"
  ) {
    return;
  }
  if (
    stationAllegiance(vc, station) === "galcop" &&
    distance(view, station, aggressor) < STATION_SCANNER_RANGE
  ) {
    ctx.mark(aggressor, DISTRESS_MARK, "script");
  }
  record.distress = { aggressor, sender, tick: view.tick };
  reconsiderNow(record, ctx);
}

/**
 * `responseComponent_station_offenceCommittedNearby(attacker, victim)`
 * (`:5997-6042`), for a station that marks offenders: nothing for a hit on
 * the station itself or by a ship beyond the scanner; two clean ships swap
 * when the victim is the likelier aggressor and fights; a clean ship that
 * hit the victim while aiming at a pirate is forgiven, and that pirate
 * becomes a defence target; else the attacker is marked with 7, becomes a
 * defence target and, below red, the target, and the station raises its
 * alert and asks for an evaluation. The police return and the `& 7` line of
 * the ships' handler are not the station's.
 */
function onOffence(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
  attackerIn: EntityId,
  victimIn: EntityId,
): void {
  const { view } = ctx;
  if (victimIn === station) return;
  if (!view.isValid(attackerIn) || !view.isValid(victimIn)) return;
  if (distance(view, station, attackerIn) > STATION_SCANNER_RANGE) return;
  const vc: ViewContext = { view };
  let attacker = attackerIn;
  let victim = victimIn;
  if (bountyOf(vc, attacker) === 0 && bountyOf(vc, victim) === 0) {
    const inRole = (id: EntityId, category: string): boolean =>
      roleInCategory(view, id, category);
    if (
      (inRole(victim, POLICE_DISLIKE) && !inRole(attacker, POLICE_DISLIKE)) ||
      (inRole(attacker, POLICE_LIKE) && !inRole(victim, POLICE_LIKE))
    ) {
      if (view.hasHostileTarget(victim)) {
        // they're both fighting; it's likely that the attacker is fighting
        // in self-defence; so swap them
        [attacker, victim] = [victim, attacker];
      }
    }
  }
  if (!isPlayer(vc, attacker) && targetOf(vc, attacker) !== victim) {
    // ignore friendly fire if they were aiming at a pirate/assassin
    const aimedAt = targetOf(vc, attacker);
    if (
      bountyOf(vc, attacker) === 0 &&
      aimedAt !== NO_ENTITY &&
      isShipBody(vc, aimedAt) &&
      roleInCategory(view, aimedAt, POLICE_DISLIKE)
    ) {
      // but we might go after the pirate/assassin ourselves in a bit
      addDefenseTarget(record, ctx, station, aimedAt);
      return;
    }
  } else if (isPlayer(vc, attacker) && ignorePlayerFriendlyFire()) {
    return;
  }
  ctx.mark(attacker, OFFENCE_MARK, "script");
  addDefenseTarget(record, ctx, station, attacker);
  if (record.alert < STATION_ALERT_RED) {
    if (record.alert === STATION_ALERT_GREEN) raiseAlert(record, ctx);
    raiseAlert(record, ctx);
    setTarget(record, station, attacker);
  }
  reconsiderNow(record, ctx);
}

/** The station's allegiance makes a police ship's stray hit friendly fire (`:5838-5843`). */
function isLenientToPolice(vc: ViewContext, station: EntityId): boolean {
  const allegiance = stationAllegiance(vc, station);
  return allegiance === "hunter" || allegiance === "neutral";
}

// ---------------------------------------------------------------------------
// Entries and engine calls

/**
 * `behaviourStationLaunchDefenseShips` (`:3795-3818`): with an aggressive
 * target, the alert up to red, one defence-ship decision and the group asked
 * for help; without one, one level down.
 */
function launchDefenseShips(record: StationRecord, ctx: StationContext): void {
  const target = liveTarget(record, ctx.view);
  if (target !== NO_ENTITY && isAggressive({ view: ctx.view }, target)) {
    raiseAlertTwice(record, ctx);
    if (ctx.port?.launchDefenseShip(target) === "targetLost") {
      noteLostTarget(record, ctx, ctx.view.mainStation());
    }
    ctx.askGroupForHelp();
  } else if (record.alert > STATION_ALERT_GREEN) {
    lowerAlert(record);
  }
}

/**
 * `conditionHasReceivedDistressCall` (`:2593-2608`): the remembered call while
 * both ships are in space, the sender within the scanner range and the call
 * not older than 30 s (`ts+30 < clock`, in float seconds); otherwise the call
 * is forgotten and there is none.
 */
function distressCall(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
): StationDistress | undefined {
  const call = record.distress;
  if (call === undefined) return undefined;
  const { view } = ctx;
  if (
    !view.isValid(call.aggressor) ||
    !view.isValid(call.sender) ||
    distance(view, station, call.sender) > STATION_SCANNER_RANGE ||
    call.tick / TICKS_PER_SECOND + DISTRESS_SECONDS <
      view.tick / TICKS_PER_SECOND
  ) {
    delete record.distress;
    return undefined;
  }
  return call;
}

/**
 * `behaviourStationRespondToDistressCall` (`:3909-3944`): the two swap when
 * the sender has the larger bounty; an aggressor within the scanner range
 * becomes the target, the alert goes up, one defence ship is decided and the
 * group is asked for help. The answer to a far one is a comms message only.
 */
function respondToDistressCall(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
  call: StationDistress,
): void {
  const vc: ViewContext = { view: ctx.view };
  const aggressor =
    bountyOf(vc, call.sender) > bountyOf(vc, call.aggressor)
      ? call.sender
      : call.aggressor;
  if (distance(ctx.view, station, aggressor) >= STATION_SCANNER_RANGE) return;
  setTarget(record, station, aggressor);
  raiseAlertTwice(record, ctx);
  if (
    ctx.port?.launchDefenseShip(liveTarget(record, ctx.view)) === "targetLost"
  ) {
    noteLostTarget(record, ctx, station);
  }
  ctx.askGroupForHelp();
}

/** `configurationStationValidateTarget` (`:4868-4878`): a target beyond the scanner is dropped. */
function validateTarget(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
): void {
  const target = liveTarget(record, ctx.view);
  if (target === NO_ENTITY) return;
  if (distance(ctx.view, station, target) > STATION_SCANNER_RANGE) {
    dropTarget(record, ctx, station);
  }
}

/** `launchPolice` (`StationEntity.m:1300-1331`); see `hitMainStation`. */
function launchPolice(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
): void {
  const target = liveTarget(record, ctx.view);
  if (record.launched >= STATION_MAX_POLICE) {
    ctx.port?.launchPolice(target);
    return;
  }
  if (target === NO_ENTITY) {
    noteLostTarget(record, ctx, station);
    return;
  }
  ctx.port?.launchPolice(target);
}

/**
 * `noteLostTarget` with the primary target already nil (`StationEntity.m:1331-1334`,
 * `:1400-1403`; `ShipEntity.m:8777-8789` is skipped): the stale target goes
 * and the station hears `shipTargetLost` with none.
 */
function noteLostTarget(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
): void {
  delete record.target;
  deliverStationEvent(record, ctx, {
    to: station,
    name: "shipTargetLost",
  });
}

/**
 * `ship.target = null` (`setTargetForScript:nil`, `removeTarget:`): with a live
 * target, `noteLostTarget` removes it from the defence targets and the
 * station hears `shipTargetLost` with it at once (`ShipEntity.m:8777-8796`).
 */
function dropTarget(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
): void {
  const target = liveTarget(record, ctx.view);
  delete record.target;
  if (target === NO_ENTITY) return;
  removeDefenseTarget(record, target);
  deliverStationEvent(record, ctx, {
    to: station,
    name: "shipTargetLost",
    a: target,
  });
}

/**
 * `ship.target = whom` (`addTarget:`): ignored for the station itself
 * (`ShipEntity.m:8630-8640`); the old target stays a defence target.
 */
function setTarget(
  record: StationRecord,
  station: EntityId,
  whom: EntityId,
): void {
  if (whom === NO_ENTITY || whom === station) return;
  record.target = whom;
}

/**
 * `addDefenseTarget` (`ShipEntity.m:9669-9690`), the one writer of the list:
 * the ids that have left the world go first, then `id` is added in ascending
 * place unless it is there or `MAX_DEFENSE_TARGETS` live ones are.
 */
function addDefenseTarget(
  record: StationRecord,
  ctx: StationContext,
  station: EntityId,
  id: EntityId,
): void {
  forgetStaleIds(record, ctx.view);
  if (id === NO_ENTITY || id === station || !ctx.view.isValid(id)) return;
  if (record.marks.includes(id)) return;
  if (record.marks.length >= MAX_DEFENSE_TARGETS) return;
  record.marks.push(id);
  record.marks.sort((a, b) => a - b);
}

/** `removeDefenseTarget:`. */
function removeDefenseTarget(record: StationRecord, id: EntityId): void {
  const at = record.marks.indexOf(id);
  if (at >= 0) record.marks.splice(at, 1);
}

/**
 * Forget what has left the world: Oolite's target and defence targets are
 * weak references, so a gone ship reads as none and leaves the list.
 */
function forgetStaleIds(record: StationRecord, view: WorldView): void {
  if (record.target !== undefined && !view.isValid(record.target)) {
    delete record.target;
  }
  if (record.marks.some((id) => !view.isValid(id))) {
    record.marks = record.marks.filter((id) => view.isValid(id));
  }
}

// ---------------------------------------------------------------------------
// The alert, the target and the clock

/** The station's live target (`primaryTarget`), or `NO_ENTITY`. */
function liveTarget(record: StationRecord, view: WorldView): EntityId {
  const target = record.target;
  return target !== undefined && view.isValid(target) ? target : NO_ENTITY;
}

/** `[StationEntity hasHostileTarget]` (`StationEntity.m:1110-1113`). */
function hasHostileTarget(record: StationRecord, ctx: StationContext): boolean {
  return (
    liveTarget(record, ctx.view) !== NO_ENTITY &&
    (record.alert === STATION_ALERT_YELLOW ||
      record.alert === STATION_ALERT_RED)
  );
}

/**
 * `increaseAlertLevel` (`StationEntity.m:1160-1164` into
 * `setAlertLevel:signallingScript:`): nothing while the computed condition is
 * red (a hostile target), else one level up, to red at most.
 */
function raiseAlert(record: StationRecord, ctx: StationContext): void {
  if (hasHostileTarget(record, ctx)) return;
  record.alert = Math.min(record.alert + 1, STATION_ALERT_RED);
}

/** `decreaseAlertLevel`: one level down, to green at least. */
function lowerAlert(record: StationRecord): void {
  record.alert = Math.max(record.alert - 1, STATION_ALERT_GREEN);
}

/**
 * The script's `if (alertCondition < 3) { if (alertCondition == 1) increase;
 * increase; }`, the one raise every station handler and behaviour writes.
 */
function raiseAlertTwice(record: StationRecord, ctx: StationContext): void {
  if (record.alert >= STATION_ALERT_RED) return;
  if (record.alert === STATION_ALERT_GREEN) raiseAlert(record, ctx);
  raiseAlert(record, ctx);
}

/**
 * `_resetReconsideration(delay)` (`oolite-priorityai.js:231-241`): the wake
 * `delay` seconds from now, on the strict-greater tick, unless an earlier one
 * is pending.
 */
function resetReconsideration(
  record: StationRecord,
  ctx: StationContext,
  delaySeconds: number,
): void {
  const wake = wakeTickAfter(ctx.view.tick, delaySeconds);
  const pending = record.wakeAt;
  if (pending === undefined || pending === 0 || pending > wake) {
    record.wakeAt = wake;
  }
}

/** `reconsiderNow` (`:459-466`): 0.1 s plus the reaction time of the accuracy. */
function reconsiderNow(record: StationRecord, ctx: StationContext): void {
  resetReconsideration(record, ctx, 0.1 + (10 - ctx.accuracy) / 10);
}

// ---------------------------------------------------------------------------
// Readers

/**
 * The friend test of `takeEnergyDamage` (`StationEntity.m:1119-1126`): the
 * shooter's group (`shipGroupOf`, a wingman's being its owner's escort group)
 * is the station's, or the station leads it.
 */
function isStationFriend(
  view: WorldView,
  station: EntityId,
  attacker: EntityId,
): boolean {
  const group = shipGroupOf(view, attacker);
  if (group.kind === "none") return false;
  return (
    shipGroupLeader(view, group) === station ||
    shipGroupShips(view, group).includes(station)
  );
}

/**
 * `this.shipInRoleCategory(ship, category)` of the station's script
 * (`:1313-1329`): the player's role is the station's view of it,
 * `player-unknown`; an NPC's is its primary role.
 */
function roleInCategory(
  view: WorldView,
  id: EntityId,
  category: string,
): boolean {
  return id === view.playerId
    ? view.roleInCategory(STATION_PLAYER_ROLE, category)
    : view.shipInRoleCategory(id, category);
}

/** The distance between two bodies (`this.distance(other)` of a station, which never moves). */
function distance(view: WorldView, a: EntityId, b: EntityId): number {
  const pa = view.body(a)?.position;
  const pb = view.body(b)?.position;
  if (pa === undefined || pb === undefined) return Infinity;
  return length(sub(pa, pb));
}
