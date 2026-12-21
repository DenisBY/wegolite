// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The staging of the companion ejection run (Phase 32, plan 32-14; AI-10,
 * AI-17, LAW-05): how a fight is started in a populated world so that real
 * laser hits reach the abandonment test (`shouldAbandon`,
 * `src/sim/world/abandon.ts`).
 *
 * Every function is a pure function of the world at a step boundary, so two
 * runs of the same world stage alike. A fight is engaged only through state
 * the AI itself accepts: the attacker's own control sets its target and its
 * behaviour, as the AI's own attack does. No AI event is posted, no hit is
 * injected and a victim is never touched: it hears the real hits.
 *
 * `./ejection-staging.measure.ts` proves each primitive on the soak's own
 * world before `./ejection-soak-rules.ts` is committed, and
 * `./ejection-soak.measure.ts` uses them by that file's schedule. Neither this
 * module nor its proofs change after the rules file's commit.
 */

import { allied } from "../../src/sim/ai/priority/helpers.js";
import { launchEndTick } from "../../src/sim/ai/priority/state.js";
import {
  PIRATE_INTERCEPTOR_TREE_IDS,
  PIRATE_TREE_IDS,
  POLICE_TREE_IDS,
  TRADER_TREE_IDS,
} from "../../src/sim/ai/priority/trees.js";
import {
  add,
  length,
  normalizeVec,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import type {
  AiShipKind,
  StationLaunchFacts,
} from "../../src/sim/npc/stats.js";
import { isEscapeCapsule } from "../../src/sim/world/capsule.js";
import { createShipControl } from "../../src/sim/world/control-impl.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { escortIdsOf } from "../../src/sim/world/escort-order.js";
import { npcHasEscapePod } from "../../src/sim/world/pod-fit.js";
import { queueDefender } from "../../src/sim/world/station-launch.js";
import type { StationDefenseAnswer } from "../../src/sim/world/station-responder.js";
import type { WorldView } from "../../src/sim/world/view.js";
import type { World } from "../../src/sim/world/world.js";
import { treeOf } from "../helpers/ai-world.js";

/**
 * The fight classes in the order the proofs and the soak's rotation walk them
 * (plan 32-14, Task 3 step 1).
 */
export const FIGHT_CLASSES = [
  "trader mother",
  "escort",
  "pirate",
  "police",
] as const;

export type FightClass = (typeof FIGHT_CLASSES)[number];

/** A fight class, or the defender the main station launches. */
export type ShipClass = FightClass | "defender";

/** The escort script's tree id (`src/sim/ai/priority/trees.ts`, `TREE_IDS`). */
const ESCORT_TREE_ID = "escort";

/**
 * The tree both station launches fly (`buildStationLaunchShip`,
 * `src/sim/world/population/spawn.ts`).
 */
const DEFENSE_SHIP_TREE_ID = "defense-ship";

/**
 * `HOSTILE_STATION_RANGE` (`src/sim/ai/priority/conditions-combat.ts:46`): the
 * range within which `conditionLosingCombat` makes a pirate without
 * `fightsNearHostileStations` break off from a hostile station
 * (`oolite-priorityai.js:1667-1672`).
 */
export const HOSTILE_STATION_RANGE = 51_200;

/**
 * How far beyond its victim `stageFight` puts the attacker, in metres (plan
 * 32-14, Task 3 step 1).
 */
export const STAGING_DISTANCE = 2_000;

/** Why a victim has no attacker (plan 32-14, review R4-1). */
export type NoAttackerReason =
  "no hostile attacker" | "no attacker that fights near the station";

/** Why a class has no pair (plan 32-14, review R5-1). */
export type NoPairReason = "no eligible victim" | NoAttackerReason;

/** A victim and the ship staged to attack it. */
export interface FightPair {
  readonly victim: Entity;
  readonly attacker: Entity;
}

export type AttackerAnswer =
  { readonly attacker: Entity } | { readonly reason: NoAttackerReason };

export type PairAnswer = FightPair | { readonly reason: NoPairReason };

/** What `stageDefender` did (plan 32-14, review R2-3, R4-1). */
export type DefenderStaging =
  | { readonly answer: StationDefenseAnswer; readonly aggressor: Entity }
  | { readonly skipped: "no attacker that fights near the station" };

/** What `engageDefender` did (plan 32-14, review R4-5). */
export type DefenderEngagement =
  | { readonly aggressor: Entity }
  | { readonly skipped: "no attacker that fights near the station" };

/** True when `ship` flies one of the priority trees `ids` (`treeOf`). */
function fliesOneOf(ship: Entity, ids: readonly string[]): boolean {
  const tree = treeOf(ship);
  return typeof tree === "string" && ids.includes(tree);
}

/** The live entities of `world` in ascending id order. */
function liveById(world: World): Entity[] {
  return world.store.live
    .filter((entity) => !entity.dead)
    .sort((a, b) => a.id - b.id);
}

/**
 * The centre of the main station (`WorldView.mainStation`,
 * `src/sim/world/view.ts:162`); the origin when the world holds none.
 */
export function stationCentre(world: World, view: WorldView): Vec3 {
  return world.store.get(view.mainStation())?.position ?? vec(0, 0, 0);
}

/** The distance of `ship` from the main station's centre, in metres. */
export function stationDistance(
  world: World,
  view: WorldView,
  ship: Entity,
): number {
  return length(sub(ship.position, stationCentre(world, view)));
}

/**
 * The class of `ship` by its AI tree (`treeOf`, `tests/helpers/ai-world.ts`;
 * the id lists of `src/sim/ai/priority/trees.ts`; review R3-3): a trader that
 * leads escorts (`escortIdsOf`, `src/sim/world/escort-order.ts`), an escort, a
 * pirate, a police or patrol ship, or a defender (the `defense-ship` tree).
 * Any other ship has no class.
 */
export function classOf(world: World, ship: Entity): ShipClass | undefined {
  if (ship.kind !== "ship") return undefined;
  if (fliesOneOf(ship, TRADER_TREE_IDS)) {
    return escortIdsOf(world, ship.id).length > 0 ? "trader mother" : undefined;
  }
  if (fliesOneOf(ship, [ESCORT_TREE_ID])) return "escort";
  if (fliesOneOf(ship, PIRATE_TREE_IDS)) return "pirate";
  if (fliesOneOf(ship, POLICE_TREE_IDS)) return "police";
  if (fliesOneOf(ship, [DEFENSE_SHIP_TREE_ID])) return "defender";
  return undefined;
}

/**
 * A ship that can take part in a staged fight: live, with an AI, its launch
 * ended (`launchEndTick`, `src/sim/ai/priority/state.ts:732`), no capsule and
 * no hulk.
 */
function flying(world: World, ship: Entity): boolean {
  return (
    !ship.dead &&
    world.store.get(ship.id) === ship &&
    ship.kind === "ship" &&
    ship.ai !== null &&
    launchEndTick(ship.ai) === 0 &&
    !isEscapeCapsule(ship) &&
    !ship.hulk
  );
}

/**
 * A ship that can attack: `flying` and armed (`WorldView.targetWeaponRange`,
 * `src/sim/world/view.ts:589`, 0 for a ship without a weapon).
 */
function armed(world: World, view: WorldView, ship: Entity): boolean {
  return flying(world, ship) && view.targetWeaponRange(ship.id) > 0;
}

/**
 * The live ships of the class `cls`, in ascending id order, that can be a
 * victim: `flying`, and fitted with an escape pod by the real fitting roll
 * (`npcHasEscapePod`, `src/sim/world/pod-fit.ts`, plan 32-07: a stateless
 * fork per read, so reading it moves no stream).
 */
export function victimsFor(
  world: World,
  kinds: readonly AiShipKind[] | undefined,
  cls: ShipClass,
): Entity[] {
  return liveById(world).filter(
    (ship) =>
      classOf(world, ship) === cls &&
      flying(world, ship) &&
      npcHasEscapePod(world, ship, kinds),
  );
}

/** The entity of `ships` nearest `point`, ties to the lowest id. */
function nearest(ships: readonly Entity[], point: Vec3): Entity | undefined {
  let best: Entity | undefined;
  let bestDistance = Infinity;
  for (const ship of ships) {
    const distance = length(sub(ship.position, point));
    if (
      distance < bestDistance ||
      (distance === bestDistance && best !== undefined && ship.id < best.id)
    ) {
      best = ship;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The armed ships that are not allied with `other` (`allied`,
 * `src/sim/ai/priority/helpers.ts:623-663`: not in its group or its leader's
 * group, not police with police) and fly one of the trees `ids`.
 */
function hostileShips(
  world: World,
  view: WorldView,
  other: Entity,
  ids: readonly string[],
): Entity[] {
  return liveById(world).filter(
    (ship) =>
      ship.id !== other.id &&
      armed(world, view, ship) &&
      fliesOneOf(ship, ids) &&
      !allied({ view }, ship.id, other.id),
  );
}

/**
 * The ship staged to attack `victim`, chosen by hostility and never allied
 * (review R3-1, R4-1, R6-9).
 *
 * For a pirate victim it is a police-tree ship (the police trees set
 * `fightsNearHostileStations`, `src/sim/ai/priority/flags.ts:122-127`). For
 * every other victim it is a pirate: one of an interceptor tree
 * (`PIRATE_INTERCEPTOR_TREE_IDS`, whose constants set the flag,
 * `flags.ts:93-96`) when one is eligible, and a plain pirate, fighter or
 * freighter tree ship only when none is and the victim lies beyond
 * `HOSTILE_STATION_RANGE` of the main station's centre (`stageFight` then puts
 * the attacker `STAGING_DISTANCE` farther out on the same line, so it lies
 * beyond the range too): without the flag `conditionLosingCombat`, first in
 * those lists (`trees.ts:562-567`, `:668-673`, `:811-817`), is true within
 * that range of a hostile station (`conditions-combat.ts:166-177`) and the
 * pirate flees.
 *
 * The nearest eligible ship is taken, ties to the lowest id.
 */
export function attackerFor(
  world: World,
  view: WorldView,
  victim: Entity,
): AttackerAnswer {
  const pick = (ships: readonly Entity[]): Entity | undefined =>
    nearest(ships, victim.position);
  if (classOf(world, victim) === "pirate") {
    const police = pick(hostileShips(world, view, victim, POLICE_TREE_IDS));
    return police === undefined
      ? { reason: "no hostile attacker" }
      : { attacker: police };
  }
  const interceptor = pick(
    hostileShips(world, view, victim, PIRATE_INTERCEPTOR_TREE_IDS),
  );
  if (interceptor !== undefined) return { attacker: interceptor };
  const plain = pick(
    hostileShips(
      world,
      view,
      victim,
      PIRATE_TREE_IDS.filter(
        (id) =>
          !(PIRATE_INTERCEPTOR_TREE_IDS as readonly string[]).includes(id),
      ),
    ),
  );
  if (plain === undefined) return { reason: "no hostile attacker" };
  return stationDistance(world, view, victim) > HOSTILE_STATION_RANGE
    ? { attacker: plain }
    : { reason: "no attacker that fights near the station" };
}

/**
 * The first victim of `cls`, in `victimsFor`'s id order, for which
 * `attackerFor` gives an attacker, with that attacker (review R5-1: an
 * attacker's eligibility depends on its victim's distance from the main
 * station, so the lowest-id victim can have none while a farther one has).
 *
 * No pair only when no victim has an attacker: "no eligible victim" for an
 * empty list, "no hostile attacker" when no victim has a hostile eligible
 * ship at all, "no attacker that fights near the station" otherwise.
 */
export function pairFor(
  world: World,
  view: WorldView,
  kinds: readonly AiShipKind[] | undefined,
  cls: ShipClass,
): PairAnswer {
  const victims = victimsFor(world, kinds, cls);
  if (victims.length === 0) return { reason: "no eligible victim" };
  let reason: NoAttackerReason = "no hostile attacker";
  for (const victim of victims) {
    const answer = attackerFor(world, view, victim);
    if ("attacker" in answer) return { victim, attacker: answer.attacker };
    if (answer.reason === "no attacker that fights near the station") {
      reason = answer.reason;
    }
  }
  return { reason };
}

/**
 * Engage `attacker` on `victim` (review R3-1): the attacker is moved, position
 * only, to `STAGING_DISTANCE` beyond the victim on the line from the main
 * station's centre through the victim; then its own control
 * (`createShipControl`, `src/sim/world/control-impl.ts:277`) sets its target,
 * performs `ATTACK_TARGET` and schedules a wake for the next tick: the calls
 * the AI's own attack makes (`src/sim/ai/priority/responses.ts:279-281`,
 * `:310-312`; `behaviourDestroyCurrentTarget`, `behaviours.ts:945-951`).
 *
 * The attacker then holds a hostile target in range, so its alert is red
 * (`src/sim/world/view-impl.ts`, `entityHasHostileTarget`) and its tree's
 * combat entry keeps the held target (`configurationAcquireCombatTarget`,
 * `configurations.ts:339-366`). No AI event is posted and the victim is not
 * touched.
 */
export function stageFight(
  world: World,
  view: WorldView,
  attacker: Entity,
  victim: Entity,
  tick: number,
): void {
  const fromStation = sub(victim.position, stationCentre(world, view));
  const outward =
    length(fromStation) === 0 ? vec(0, 0, 1) : normalizeVec(fromStation);
  attacker.position = add(victim.position, scale(outward, STAGING_DISTANCE));
  const control = createShipControl(world, attacker.id, tick, view);
  control.setTarget(attacker.id, victim.id);
  control.perform(attacker.id, "ATTACK_TARGET");
  control.scheduleWake(attacker.id, 1);
}

/**
 * The armed interceptor-tree ships that are not allied with `other`: the only
 * pirates that fight a ship of the main station near it (review R4-1; a
 * pirate tree is never allied with the station's group, `helpers.ts:623-663`).
 */
function interceptorsAgainst(
  world: World,
  view: WorldView,
  other: Entity | undefined,
): Entity[] {
  return liveById(world).filter(
    (ship) =>
      armed(world, view, ship) &&
      fliesOneOf(ship, PIRATE_INTERCEPTOR_TREE_IDS) &&
      (other === undefined ||
        (ship.id !== other.id && !allied({ view }, ship.id, other.id))),
  );
}

/**
 * Make the main station launch a defender (review R2-3, R3-1, R4-1): the
 * armed interceptor-tree ship P nearest the main station is handed to
 * `queueDefender` (`src/sim/world/station-launch.ts:188`, Oolite's
 * `launchDefenseShip`) with the twin's `options.stationLaunch` facts and a
 * `stepView` view, as `tests/sim/world/station-launch.test.ts` builds them.
 * The queued ship launches through `releasePending`, which sets its target to
 * P (`station-launch.ts:339-404`).
 *
 * With no interceptor-tree ship the staging is skipped: the defender is
 * engaged near the station, inside `HOSTILE_STATION_RANGE`, where a plain
 * pirate, fighter or freighter tree ship flees.
 */
export function stageDefender(
  world: World,
  view: WorldView,
  facts: StationLaunchFacts,
  tick: number,
): DefenderStaging {
  const aggressor = nearest(
    interceptorsAgainst(world, view, undefined),
    stationCentre(world, view),
  );
  if (aggressor === undefined) {
    return { skipped: "no attacker that fights near the station" };
  }
  return {
    answer: queueDefender(world, view, aggressor.id, facts, tick),
    aggressor,
  };
}

/**
 * Engage the released `defender` and its aggressor on each other (review
 * R4-5). The caller calls it at the first step boundary at which the
 * defender's `launchEndTick` is 0: until its launch ends its AI is paused and
 * launch steering overrides combat (`src/sim/world/step.ts:776-782`), and the
 * launch end runs its start-up think (`src/sim/world/departure.ts:809-830`).
 *
 * `aggressor` is revalidated here by `attackerFor`'s rule (live, armed, no
 * capsule and no hulk, not allied with the defender, of an interceptor tree);
 * when it no longer qualifies, the eligible interceptor-tree ship nearest the
 * defender takes its place, and with none the engagement is skipped. Then
 * `stageFight` makes the aggressor attack the defender, and the defender's
 * own control sets its target, performs `ATTACK_TARGET` and schedules a wake.
 * The aggressor is then a real one that the defender's repel keeps: a direct
 * `queueDefender` does not set the station's own target (the responder does,
 * `src/sim/world/station-responder.ts:600-690`), so without it
 * `behaviourRepelCurrentTarget` would drop a target that is not aggressive
 * (`behaviours.ts:835-870`).
 */
export function engageDefender(
  world: World,
  view: WorldView,
  defender: Entity,
  aggressor: Entity,
  tick: number,
): DefenderEngagement {
  const eligible = interceptorsAgainst(world, view, defender);
  const chosen = eligible.includes(aggressor)
    ? aggressor
    : nearest(eligible, defender.position);
  if (chosen === undefined) {
    return { skipped: "no attacker that fights near the station" };
  }
  stageFight(world, view, chosen, defender, tick);
  const control = createShipControl(world, defender.id, tick, view);
  control.setTarget(defender.id, chosen.id);
  control.perform(defender.id, "ATTACK_TARGET");
  control.scheduleWake(defender.id, 1);
  return { aggressor: chosen };
}
