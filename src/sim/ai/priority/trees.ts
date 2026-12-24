// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The trader, escort, pirate, law, shuttle and missile trees and their starts
 * (AI-02, AI-03, AI-04, AI-05, AI-06, AI-17; Phase 23 plans 23-23 and 23-33,
 * Phase 23.1 plan 23.1-15, Phase 25 plan 25-10, Phase 32 plan 32-06, Phase 35
 * plan 35-09): Oolite's
 * `oolite-traderAI.js`, `oolite-escortAI.js`, `oolite-pirateAI.js`,
 * `oolite-pirateFighterAI.js`, `oolite-pirateFreighterAI.js`,
 * `oolite-pirateInterceptorAI.js`, `oolite-policeAI.js`,
 * `oolite-bountyHunterAI.js`, `oolite-defenseShipAI.js`,
 * `oolite-shuttleAI.js` and `oolite-missileAI.js` (pin 7437f22) as frozen data.
 *
 * ## The pirate start branches
 *
 * The freighter and interceptor scripts build their list in `aiStarted`
 * from the ship's home system, destination, current system and fuel
 * (`oolite-pirateFreighterAI.js:113-157`,
 * `oolite-pirateInterceptorAI.js:112-168`), and the interceptor script also
 * from the primary role (`:42-58`). Each branch is a tree id
 * (`pirate-freighter-<branch>`, `pirate-interceptor-<branch>`,
 * `pirate-aegis-raider-<branch>`), chosen once at spawn through
 * `pirateStartBranch`, as the trader roles are by `traderTreeFor`; Oolite
 * never rebuilds the list either.
 *
 * ## One script, three trees
 *
 * The trader script serves every trader-script role and changes its AI by the
 * ship's primary role (`oolite-traderAI.js:39-59`):
 *
 * - `trader-smuggler`: the smuggler caution scan
 *   (`conditionScannerContainsTraderSmugglerEnemy`, `:49`), the flag
 *   `fleesPreemptively` (`:50`) and the `trader-smuggler` comms role when it
 *   has personalities (`:45-48`);
 * - `trader-courier`: the flag `noDockingUntilDestination` (`:54`) and the
 *   `trader-courier` comms role when it has personalities (`:55-58`);
 * - every other role, `trader` with the plain caution scan
 *   (`conditionScannerContainsTraderEnemy`, `:40`) and the `trader` comms
 *   role (`:39`). `sunskim-trader` is one of them: Oolite's script compares
 *   the primary role with `trader-smuggler` and `trader-courier` only
 *   (`:43`, `:52`), so a sun-skimming trader runs the plain trader AI (the
 *   review round 1 choice for plan 23-24's spawn table).
 *
 * Each is a tree id (`trader`, `trader-courier`, `trader-smuggler`), the ids
 * plan 23-12's `TREE_CONSTANTS` keys the flags and `oolite_friendlyRoles` by:
 * a role's flags and friendly roles are constants of its tree, never per-ship
 * state (RESEARCH Pattern 1). `traderTreeFor` is the role script's branch, for
 * plan 23-24's spawn table.
 *
 * ## The start
 *
 * `TREE_STARTS[id]` is the script's `aiStarted` after the constructor's state
 * (`startPriority`, `engine.ts`), in Oolite's order (`:31-64`):
 *
 * 1. the constructor's last statement, `this.playerRole =
 *    this.playerRoleAssessment()` (`oolite-priorityai.js:63`): the role is
 *    assessed (a draw at `:1200`, or the leader's role at `:1184`) and stored
 *    in `oolite_intership`, but the function returns undefined, so
 *    `this.playerRole` stays unset; the start keeps that quirk by setting plan
 *    23-08's `playerRoleKnown` back to false after the call (round-2 R2-M6);
 * 2. the flags (`:34-36`, `:50`, `:54`): tree constants, nothing to write;
 * 3. `setCommunicationsRole(commsrole)` (`:60`), with no
 *    `oolite_personalityMatchesLeader` (the trader script never sets it);
 * 4. `oolite_friendlyRoles` (`:62`): a tree constant;
 * 5. `setPriorities(list)` (`:64`), whose first wake is one draw at `:578`.
 *
 * ## The escort tree (plan 23-33)
 *
 * `oolite-escortAI.js` (pin 7437f22) under the tree id `escort`: one list
 * (`:37-121`) for every escort-script role, and its start (`:31-37`): the
 * constructor's `playerRoleAssessment` (`oolite-priorityai.js:63`, the same
 * quirk as the trader's), `setCommunicationsRole("escort")` (`:34`, no
 * `oolite_personalityMatchesLeader`), the flag
 * `oolite_flag_scanIgnoresUnpowered` (`:35`, a `TREE_CONSTANTS` entry of
 * `escort`), then `setPriorities` (`:37`). An escort whose group leader has
 * started copies the leader's player role without a draw; one whose leader
 * has not started (no `oolite_intership` yet, `:52`, `:1179`) draws its own
 * (`:1200`): `playerRoleAssessment` reads the leader through `sharedParam`,
 * which answers only for a started priority ship (D-23).
 *
 * ## The police trees (plan 25-10)
 *
 * `oolite-policeAI.js` sets its leader role, its waypoint generator and one
 * flag by the ship's primary role (`:39-56`); its list is the same for all
 * (`:65-206`). Each branch is a tree id (`police-station-patrol`,
 * `police-witchpoint-patrol`, and `police` for every other role), chosen at
 * spawn by `policeTreeFor`. Oolite reads the role once, in `aiStarted`, so a
 * ship that takes another role later keeps its tree.
 *
 * ## The hunter and defence-ship trees (plan 25-10)
 *
 * `oolite-bountyHunterAI.js` (`hunter`) and `oolite-defenseShipAI.js`
 * (`defense-ship`) build one list each, whatever the ship's role. The defence
 * script sets its friendly roles and two flags for a `CLASS_POLICE` ship only
 * (`:35-40`); `TREE_CONSTANTS` says why every ship here is one.
 *
 * ## The shuttle tree (plan 32-06)
 *
 * `oolite-shuttleAI.js` under the tree id `shuttle`: one list (`:48-99`) for
 * every ship, and a comms role by the ship's primary role (`:37-44`),
 * `escapepod` for an escape capsule and `shuttle` for any other. The start
 * reads that as the view's `escapeCapsule` fact, because the AI zone may not
 * import the world's capsule module. Only the escape capsule flies this tree
 * (`createShuttleAi`); the populator's shuttles do not (todo
 * `2026-12-19-population-shuttles-shuttle-tree`).
 *
 * ## The missile tree (plan 35-09)
 *
 * `oolite-missileAI.js` under the tree id `missile`: one list (`:50-83`,
 * `MISSILE_LIST`) for both missile types. The start (`:31-50`) differs from the
 * script in one place: the launch adjust (`:42-45`) is not decided here but by
 * the launch (`src/sim/world/missile-launch.ts`). Oolite runs `aiStarted` in
 * the missile's first update, before that update moves it
 * (`ShipEntity.m:2340-2360`); here the first think comes after the first move,
 * where the cosine is another one.
 *
 * The top level reads only the imported port functions and `TEMPLATES`, from
 * modules that never import this one (round-3 R3-M2); the composition root
 * `src/sim/ai/priority.ts` hands `TREES` and `TREE_STARTS` to the engine.
 */

import {
  behaviourApproachDestination,
  behaviourDestroyCurrentTarget,
  behaviourDockWithStation,
  behaviourEnterWitchspace,
  behaviourEscortMothership,
  behaviourFleeCombat,
  behaviourLeaveVicinityOfDestination,
  behaviourLeaveVicinityOfTarget,
  behaviourOfferToEscort,
  behaviourPayOffPirates,
  behaviourRejoinMothership,
  behaviourRepelCurrentTarget,
} from "./behaviours.js";
import {
  behaviourCommenceAttackOnCurrentTarget,
  behaviourFineCurrentTarget,
  behaviourRespondToDistressCall,
} from "./behaviours-law.js";
import {
  behaviourMissileInterceptTarget,
  behaviourMissileSelfDestruct,
} from "./behaviours-missile.js";
import {
  behaviourCollectSalvage,
  behaviourFollowGroupLeader,
  behaviourJoinTargetGroup,
  behaviourLandOnPlanet,
} from "./behaviours-pirate.js";
import { communicationPersonalities, setCommunicationsRole } from "./comms.js";
import {
  conditionCombatOddsBad,
  conditionInCombat,
  conditionIsEscorting,
  conditionLosingCombat,
  conditionMothershipInCombat,
  conditionMothershipIsAttacking,
  conditionMothershipUnderAttack,
  conditionPiratesCanBePaidOff,
  conditionScannerContainsShipNeedingEscort,
  conditionScannerContainsTraderEnemy,
  conditionScannerContainsTraderSmugglerEnemy,
} from "./conditions-combat.js";
import {
  conditionCoinFlip,
  conditionGroupLeaderIsStation,
  conditionHasReceivedDistressCall,
  conditionHomeStationExists,
  conditionHomeStationNearby,
  conditionMothershipIsAttackingHostileTarget,
  conditionScannerContainsEscapePods,
  conditionScannerContainsFineableOffender,
  conditionScannerContainsFugitive,
  conditionScannerContainsHuntableOffender,
  conditionScannerContainsSeriousOffender,
  conditionScannerContainsSuspiciousShip,
} from "./conditions-law.js";
import {
  conditionHasTarget,
  conditionMissileNeedsLaunchEvasion,
  conditionMissileOutOfFuel,
} from "./conditions-missile.js";
import {
  conditionCargoDemandsMet,
  conditionCombatOddsExcellent,
  conditionGroupAttritionReached,
  conditionGroupHasEnoughLoot,
  conditionGroupIsSeparated,
  conditionHasMothership,
  conditionHasSelectedPlanet,
  conditionHasWaypoint,
  conditionInCombatWithHostiles,
  conditionInNovaSpace,
  conditionIsGroupLeader,
  conditionNearDestination,
  conditionScannerContainsCleanShip,
  conditionScannerContainsHunters,
  conditionScannerContainsPirateLeader,
  conditionScannerContainsSalvageForGroup,
  conditionScannerContainsSalvageForMe,
  conditionScannerContainsShipAttackingPirate,
} from "./conditions-pirate.js";
import {
  conditionCanWitchspaceOut,
  conditionCargoIsProfitableHere,
  conditionFriendlyStationExists,
  conditionFriendlyStationNearby,
  conditionHasSelectedStation,
  conditionHostileStationNearby,
  conditionInInterstellarSpace,
  conditionMainPlanetNearby,
  conditionSelectedStationNearby,
  conditionWitchspaceEntryRequested,
} from "./conditions-route.js";
import {
  conditionPatrolIsOver,
  conditionSuppliesLow,
} from "./conditions-supplies.js";
import {
  configurationAcquireCombatTarget,
  configurationAcquireDefensiveEscortTarget,
  configurationAcquireOffensiveEscortTarget,
  configurationAcquireScannedTarget,
  configurationCheckScanner,
  configurationSelectShuttleDestination,
  configurationSelectWitchspaceDestination,
  configurationSetDestinationToNearestFriendlyStation,
  configurationSetDestinationToNearestStation,
  configurationSetDestinationToSelectedStation,
  configurationSetDestinationToWitchpoint,
  configurationSetNearbyFriendlyStationForDocking,
  configurationSetSelectedStationForDocking,
} from "./configurations.js";
import {
  configurationEscortGroupLeader,
  configurationLightsOff,
  configurationLightsOn,
  configurationSetDestinationToHomeStation,
  configurationSetDestinationToScannedTarget,
  configurationSetHomeStationForDocking,
} from "./configurations-law.js";
import { configurationMissileAdjustLaunch } from "./configurations-missile.js";
import {
  configurationAcquireHostileCombatTarget,
  configurationAppointGroupLeader,
  configurationSetDestinationToGroupLeader,
  configurationSetDestinationToSelectedPlanet,
  configurationSetDestinationToWaypoint,
  configurationSetWaypoint,
} from "./configurations-pirate.js";
import { setPriorities } from "./engine.js";
import type {
  PriorityCondition,
  PriorityList,
  PriorityTreeStart,
} from "./engine.js";
import { playerRoleAssessment } from "./helpers.js";
import { setPlayerRoleKnown } from "./state.js";
import { TREE_CONSTANTS } from "./flags.js";
import { TEMPLATES } from "./templates.js";
import { setWaypointGenerator } from "./waypoints.js";
import type { WaypointGeneratorName } from "./waypoints.js";

/** The trader script's tree ids (`TREE_CONSTANTS` keys). */
export const TRADER_TREE_IDS = Object.freeze([
  "trader",
  "trader-courier",
  "trader-smuggler",
] as const);

export type TraderTreeId = (typeof TRADER_TREE_IDS)[number];

/** The freighter's and interceptor's start branches (see the header). */
export const PIRATE_START_BRANCHES = Object.freeze([
  "local",
  "outbound",
  "home",
  "away",
] as const);

export type PirateStartBranch = (typeof PIRATE_START_BRANCHES)[number];

/** The pirate freighter script's tree ids, one per start branch. */
export const PIRATE_FREIGHTER_TREE_IDS = Object.freeze([
  "pirate-freighter-local",
  "pirate-freighter-outbound",
  "pirate-freighter-home",
  "pirate-freighter-away",
] as const);

export type PirateFreighterTreeId = (typeof PIRATE_FREIGHTER_TREE_IDS)[number];

/**
 * The pirate interceptor script's tree ids, one per role branch (the
 * `pirate-aegis-raider` role or any other, `:42-58`) and start branch.
 */
export const PIRATE_INTERCEPTOR_TREE_IDS = Object.freeze([
  "pirate-interceptor-local",
  "pirate-interceptor-outbound",
  "pirate-interceptor-home",
  "pirate-interceptor-away",
  "pirate-aegis-raider-local",
  "pirate-aegis-raider-outbound",
  "pirate-aegis-raider-home",
  "pirate-aegis-raider-away",
] as const);

export type PirateInterceptorTreeId =
  (typeof PIRATE_INTERCEPTOR_TREE_IDS)[number];

/** The pirate scripts' tree ids (plan 23.1-15): one per script and start branch. */
export const PIRATE_TREE_IDS = Object.freeze([
  "pirate",
  "pirate-fighter",
  ...PIRATE_FREIGHTER_TREE_IDS,
  ...PIRATE_INTERCEPTOR_TREE_IDS,
] as const);

export type PirateTreeId = (typeof PIRATE_TREE_IDS)[number];

/** The police script's tree ids, one per role branch (`oolite-policeAI.js:39-56`). */
export const POLICE_TREE_IDS = Object.freeze([
  "police",
  "police-station-patrol",
  "police-witchpoint-patrol",
] as const);

export type PoliceTreeId = (typeof POLICE_TREE_IDS)[number];

/** The law scripts' tree ids (plan 25-10). */
export const LAW_TREE_IDS = Object.freeze([
  ...POLICE_TREE_IDS,
  "hunter",
  "defense-ship",
] as const);

/** The shuttle script's tree id (`oolite-shuttleAI.js`, plan 32-06). */
export const SHUTTLE_TREE_ID = "shuttle";

/** The shuttle script's tree ids: one list for every ship. */
export const SHUTTLE_TREE_IDS = Object.freeze([SHUTTLE_TREE_ID] as const);

/** The missile script's tree id (`oolite-missileAI.js`, plan 35-09). */
export const MISSILE_TREE_ID = "missile";

/**
 * Every tree id this module holds: the trader script's three, the escort
 * script's (plan 23-33), the pirate scripts' (plan 23.1-15), the law scripts'
 * (plan 25-10), the shuttle script's (plan 32-06) and the missile script's
 * (plan 35-09).
 */
export const TREE_IDS = Object.freeze([
  ...TRADER_TREE_IDS,
  "escort",
  ...PIRATE_TREE_IDS,
  ...LAW_TREE_IDS,
  ...SHUTTLE_TREE_IDS,
  MISSILE_TREE_ID,
] as const);

export type TreeId = (typeof TREE_IDS)[number];

/**
 * The tree the trader script gives a ship of primary role `primaryRole`
 * (`oolite-traderAI.js:43-59`): `trader-smuggler` and `trader-courier` their
 * own, every other role the plain `trader` tree, `sunskim-trader` included
 * (the script tests those two roles only).
 */
export function traderTreeFor(primaryRole: string): TraderTreeId {
  if (primaryRole === "trader-smuggler") return "trader-smuggler";
  if (primaryRole === "trader-courier") return "trader-courier";
  return "trader";
}

/**
 * The tree the police script gives a ship of primary role `primaryRole`
 * (`oolite-policeAI.js:39-56`): the two patrol roles their own, every other
 * role the space-lane tree `police`, `interceptor` and `wingman` included.
 */
export function policeTreeFor(primaryRole: string): PoliceTreeId {
  if (primaryRole === "police-station-patrol") return "police-station-patrol";
  if (primaryRole === "police-witchpoint-patrol") {
    return "police-witchpoint-patrol";
  }
  return "police";
}

/** What the freighter's and interceptor's start branch reads of the ship (fuel in tenths of a light year, `WorldView.fuel`). */
export interface PirateStartFacts {
  readonly homeSystem: number;
  readonly destinationSystem: number;
  readonly currentSystem: number;
  readonly fuel: number;
}

/** Full fuel, `this.ship.fuel == 7` (`:125`, `:133`), in tenths of a light year. */
const FULL_FUEL_TENTHS = 70;

/**
 * The start branch of the freighter and interceptor scripts
 * (`oolite-pirateFreighterAI.js:113-157`,
 * `oolite-pirateInterceptorAI.js:112-168`), tested in Oolite's order:
 * `local` when home is the destination, `outbound` at home with full fuel,
 * `home` at home otherwise, else `away`.
 */
export function pirateStartBranch(ship: PirateStartFacts): PirateStartBranch {
  if (ship.homeSystem === ship.destinationSystem) return "local";
  if (ship.homeSystem === ship.currentSystem) {
    return ship.fuel === FULL_FUEL_TENTHS ? "outbound" : "home";
  }
  return "away";
}

/** The freighter script's tree for the start branch `branch`. */
export function pirateFreighterTreeFor(
  branch: PirateStartBranch,
): PirateFreighterTreeId {
  return `pirate-freighter-${branch}`;
}

/**
 * The interceptor script's tree for a ship of primary role `primaryRole` on
 * the start branch `branch` (`:42`: `pirate-aegis-raider` its own, every
 * other role the spacelane interceptor's).
 */
export function pirateInterceptorTreeFor(
  primaryRole: string,
  branch: PirateStartBranch,
): PirateInterceptorTreeId {
  return primaryRole === "pirate-aegis-raider"
    ? `pirate-aegis-raider-${branch}`
    : `pirate-interceptor-${branch}`;
}

/**
 * The trader's priority list (`oolite-traderAI.js:64-133`) with the caution
 * scan the role chose (`cautionscan`, `:40`, `:49`): the losing, combat,
 * hostile-station and caution entries, the cargo branch through the
 * templates, the interstellar, docking and approach entries, then
 * `templateWitchspaceJumpAnywhere()` concatenated (`:133`).
 */
function traderList(cautionScan: PriorityCondition): PriorityList {
  return Object.freeze([
    Object.freeze({
      condition: conditionLosingCombat,
      truebranch: Object.freeze([
        Object.freeze({
          condition: conditionPiratesCanBePaidOff,
          behaviour: behaviourPayOffPirates,
          reconsider: 5,
        }),
        Object.freeze({
          behaviour: behaviourFleeCombat,
          reconsider: 5,
        }),
      ]),
    }),
    Object.freeze({
      condition: conditionInCombat,
      configuration: configurationAcquireCombatTarget,
      // not required to destroy target, just to get it to leave
      behaviour: behaviourRepelCurrentTarget,
      reconsider: 5,
    }),
    Object.freeze({
      condition: conditionHostileStationNearby,
      configuration: configurationSetDestinationToNearestStation,
      behaviour: behaviourLeaveVicinityOfDestination,
      reconsider: 20,
    }),
    Object.freeze({
      // if not near a friendly station, move away from
      // potentially hostile ships
      condition: conditionFriendlyStationNearby,
      falsebranch: Object.freeze([
        Object.freeze({
          preconfiguration: configurationCheckScanner,
          condition: cautionScan,
          configuration: configurationAcquireScannedTarget,
          behaviour: behaviourLeaveVicinityOfTarget,
          reconsider: 20,
        }),
      ]),
    }),
    Object.freeze({
      condition: conditionCargoIsProfitableHere,
      // branch to head for station
      truebranch: TEMPLATES.templateReturnToBase,
      // jump to another system if possible, sunskim if not
      falsebranch: TEMPLATES.templateWitchspaceJumpOutbound,
    }), // end of cargoprofitable true/false branches
    Object.freeze({
      // if we're here, the cargo isn't profitable, and we can't
      // witchspace out or sunskim
      condition: conditionInInterstellarSpace,
      configuration: configurationSetDestinationToWitchpoint,
      // Oolite's own note (`:118`): a wormhole search behaviour is still to come
      behaviour: behaviourApproachDestination,
    }),
    Object.freeze({
      condition: conditionFriendlyStationNearby,
      configuration: configurationSetNearbyFriendlyStationForDocking,
      behaviour: behaviourDockWithStation,
      reconsider: 30,
    }),
    Object.freeze({
      condition: conditionFriendlyStationExists,
      configuration: configurationSetDestinationToNearestFriendlyStation,
      behaviour: behaviourApproachDestination,
      reconsider: 30,
    }),
    ...TEMPLATES.templateWitchspaceJumpAnywhere,
  ]);
}

/** The plain list, shared by `trader` and `trader-courier` (the same caution scan, `:40`). */
const PLAIN_TRADER_LIST = traderList(conditionScannerContainsTraderEnemy);

/**
 * The escort's priority list (`oolite-escortAI.js:37-121`): the losing and
 * mothership-combat entries, its own combat, the wormhole and formation
 * entries, then (no mothership) docking, offering itself as an escort, the
 * friendly station, a jump out and the witchpoint.
 */
const ESCORT_LIST: PriorityList = Object.freeze([
  Object.freeze({
    condition: conditionLosingCombat,
    behaviour: behaviourFleeCombat,
    reconsider: 5,
  }),
  Object.freeze({
    condition: conditionMothershipInCombat,
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionMothershipUnderAttack,
        configuration: configurationAcquireDefensiveEscortTarget,
        behaviour: behaviourRepelCurrentTarget,
        reconsider: 5,
      }),
      Object.freeze({
        condition: conditionMothershipIsAttacking,
        configuration: configurationAcquireOffensiveEscortTarget,
        behaviour: behaviourDestroyCurrentTarget,
        reconsider: 5,
      }),
      Object.freeze({
        behaviour: behaviourRejoinMothership,
        reconsider: 5,
      }),
    ]),
  }),
  Object.freeze({
    // if we're in combat but mothership isn't, then we need
    // to finish this fight off and get back to them
    condition: conditionInCombat,
    configuration: configurationAcquireCombatTarget,
    behaviour: behaviourRepelCurrentTarget,
    reconsider: 5,
  }),
  Object.freeze({
    condition: conditionWitchspaceEntryRequested,
    behaviour: behaviourEnterWitchspace,
    reconsider: 15,
  }),
  Object.freeze({
    condition: conditionIsEscorting,
    behaviour: behaviourEscortMothership,
    reconsider: 60,
  }),
  // Don't have a mothership
  Object.freeze({
    condition: conditionFriendlyStationNearby,
    configuration: configurationSetNearbyFriendlyStationForDocking,
    behaviour: behaviourDockWithStation,
    reconsider: 30,
  }),
  // And it's not because they just docked either
  Object.freeze({
    preconfiguration: configurationCheckScanner,
    condition: conditionScannerContainsShipNeedingEscort,
    behaviour: behaviourOfferToEscort,
    reconsider: 15,
  }),
  Object.freeze({
    condition: conditionFriendlyStationExists,
    configuration: configurationSetDestinationToNearestFriendlyStation,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
  // No friendly stations and no nearby ships needing escort
  Object.freeze({
    condition: conditionCanWitchspaceOut,
    configuration: configurationSelectWitchspaceDestination,
    behaviour: behaviourEnterWitchspace,
    reconsider: 20,
  }),
  // And we're stuck here, but something to escort will probably
  // show up at the witchpoint sooner or later
  Object.freeze({
    configuration: configurationSetDestinationToWitchpoint,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
]);

/**
 * The pirate's priority list (`oolite-pirateAI.js:42-140`): the losing and
 * cargo-demand combat entries, the salvage node (`:70-89`), hostile stations
 * and hunters, regrouping, then going home with enough loot or leading the
 * hunt for more, the group leader through the templates and the others
 * following it, then `templateWitchspaceJumpAnywhere()` concatenated (`:140`).
 */
const PIRATE_LIST: PriorityList = Object.freeze([
  /* Combat */
  Object.freeze({
    condition: conditionLosingCombat,
    behaviour: behaviourFleeCombat,
    reconsider: 5,
  }),
  Object.freeze({
    label: "Cargo demands met?",
    condition: conditionCargoDemandsMet,
    /* Let them go if they've dropped enough cargo and stop firing back */
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionInCombatWithHostiles,
        configuration: configurationAcquireHostileCombatTarget,
        behaviour: behaviourRepelCurrentTarget,
        reconsider: 5,
      }),
    ]),
    falsebranch: Object.freeze([
      Object.freeze({
        condition: conditionInCombat,
        configuration: configurationAcquireCombatTarget,
        behaviour: behaviourDestroyCurrentTarget,
        reconsider: 5,
      }),
    ]),
  }),
  Object.freeze({
    preconfiguration: configurationCheckScanner,
    condition: conditionScannerContainsSalvageForGroup,
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionScannerContainsSalvageForMe,
        configuration: configurationAcquireScannedTarget,
        behaviour: behaviourCollectSalvage,
        reconsider: 20,
      }),
      // if can't scoop, hang around waiting for the others,
      // unless the entire group has enough cargo
      Object.freeze({
        notcondition: conditionGroupHasEnoughLoot,
        configuration: configurationSetDestinationToGroupLeader,
        behaviour: behaviourApproachDestination,
        reconsider: 15,
      }),
    ]),
  }),
  /* Stay out of the way of hunters */
  Object.freeze({
    condition: conditionHostileStationNearby,
    configuration: configurationSetDestinationToNearestStation,
    behaviour: behaviourLeaveVicinityOfDestination,
    reconsider: 20,
  }),
  Object.freeze({
    condition: conditionScannerContainsHunters,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourLeaveVicinityOfTarget,
    reconsider: 20,
  }),
  /* Regroup if necessary */
  Object.freeze({
    preconfiguration: configurationAppointGroupLeader,
    condition: conditionGroupIsSeparated,
    configuration: configurationSetDestinationToGroupLeader,
    behaviour: behaviourApproachDestination,
    reconsider: 15,
  }),
  Object.freeze({
    label: "Enough loot?",
    condition: conditionGroupHasEnoughLoot,
    /* Find a station to dock at */
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionIsGroupLeader,
        truebranch: TEMPLATES.templateReturnToBaseOrPlanet,
      }),
      /* Once the group leader has docked or landed, another one gets
       * appointed, and they can decide what to do next */
      Object.freeze({
        behaviour: behaviourFollowGroupLeader,
        reconsider: 15,
      }),
    ]),
    /* Look for more loot */
    falsebranch: Object.freeze([
      Object.freeze({
        condition: conditionIsGroupLeader,
        truebranch: TEMPLATES.templateLeadPirateMission,
      }),
      Object.freeze({
        behaviour: behaviourFollowGroupLeader,
        reconsider: 15,
      }),
    ]),
  }),
  ...TEMPLATES.templateWitchspaceJumpAnywhere,
]);

/**
 * The pirate fighter's priority list (`oolite-pirateFighterAI.js:43-127`):
 * the losing and cargo-demand combat entries, a requested jump, the salvage
 * node (`:76-95`), the hunters, following its leader, finding a new leader or
 * going home, then `templateWitchspaceJumpAnywhere()` concatenated (`:127`).
 */
const PIRATE_FIGHTER_LIST: PriorityList = Object.freeze([
  /* Combat */
  Object.freeze({
    condition: conditionLosingCombat,
    behaviour: behaviourFleeCombat,
    reconsider: 5,
  }),
  Object.freeze({
    label: "Cargo demands met?",
    condition: conditionCargoDemandsMet,
    /* Let them go if they've dropped enough cargo and stop firing back */
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionInCombatWithHostiles,
        configuration: configurationAcquireHostileCombatTarget,
        behaviour: behaviourRepelCurrentTarget,
        reconsider: 5,
      }),
    ]),
    falsebranch: Object.freeze([
      Object.freeze({
        condition: conditionInCombat,
        configuration: configurationAcquireCombatTarget,
        behaviour: behaviourDestroyCurrentTarget,
        reconsider: 5,
      }),
    ]),
  }),
  Object.freeze({
    condition: conditionWitchspaceEntryRequested,
    behaviour: behaviourEnterWitchspace,
    reconsider: 15,
  }),
  Object.freeze({
    preconfiguration: configurationCheckScanner,
    condition: conditionScannerContainsSalvageForGroup,
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionScannerContainsSalvageForMe,
        configuration: configurationAcquireScannedTarget,
        behaviour: behaviourCollectSalvage,
        reconsider: 20,
      }),
      // if can't scoop, hang around waiting for the others,
      // unless the entire group has enough cargo
      Object.freeze({
        notcondition: conditionGroupHasEnoughLoot,
        configuration: configurationSetDestinationToGroupLeader,
        behaviour: behaviourApproachDestination,
        reconsider: 15,
      }),
    ]),
  }),
  /* Stay out of the way of hunters */
  Object.freeze({
    condition: conditionScannerContainsHunters,
    configuration: configurationAcquireScannedTarget,
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionCombatOddsExcellent,
        behaviour: behaviourDestroyCurrentTarget,
        reconsider: 10,
      }),
      Object.freeze({
        behaviour: behaviourLeaveVicinityOfTarget,
        reconsider: 20,
      }),
    ]),
  }),
  /* Follow leader */
  Object.freeze({
    condition: conditionHasMothership,
    configuration: configurationSetDestinationToGroupLeader,
    behaviour: behaviourApproachDestination,
    reconsider: 15,
  }),
  /* Find a new leader, or return to base */
  Object.freeze({
    condition: conditionScannerContainsPirateLeader,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourJoinTargetGroup,
    reconsider: 10,
    falsebranch: TEMPLATES.templateReturnToBaseOrPlanet,
  }),
  ...TEMPLATES.templateWitchspaceJumpAnywhere,
]);

/**
 * `templateWitchspaceJumpOutbound().concat(templateReturnToBaseOrPlanet())`,
 * the freighter's and interceptor's outbound branch
 * (`oolite-pirateFreighterAI.js:128`, `oolite-pirateInterceptorAI.js:138`).
 */
const JUMP_OUTBOUND_THEN_RETURN: PriorityList = Object.freeze([
  ...TEMPLATES.templateWitchspaceJumpOutbound,
  ...TEMPLATES.templateReturnToBaseOrPlanet,
]);

/** The freighter's specific entries by start branch (`oolite-pirateFreighterAI.js:112-157`). */
const PIRATE_FREIGHTER_SPECIFIC: Readonly<
  Record<PirateStartBranch, PriorityList>
> = Object.freeze({
  // local piracy
  local: Object.freeze([
    Object.freeze({
      label: "Enough loot?",
      condition: conditionGroupHasEnoughLoot,
      truebranch: TEMPLATES.templateReturnToBaseOrPlanet,
      falsebranch: TEMPLATES.templateLeadPirateMission,
    }),
  ]),
  // jump to destination system, taking group
  outbound: JUMP_OUTBOUND_THEN_RETURN,
  // if not at full fuel, we're probably returning home. Or
  // something went wrong when trying to enter witchspace that
  // needed injectors to fix.
  home: TEMPLATES.templateReturnToBaseOrPlanet,
  // pirate work, until enough cargo gathered or lose too many
  // fighters, then jump home. if we're in witchspace, just jump
  // home immediately!
  away: Object.freeze([
    Object.freeze({
      condition: conditionGroupHasEnoughLoot,
      truebranch: TEMPLATES.templateWitchspaceJumpInbound,
    }),
    Object.freeze({
      condition: conditionGroupAttritionReached,
      truebranch: TEMPLATES.templateWitchspaceJumpInbound,
    }),
    Object.freeze({
      condition: conditionInInterstellarSpace,
      truebranch: TEMPLATES.templateWitchspaceJumpOutbound,
      falsebranch: TEMPLATES.templateLeadPirateMission,
    }),
  ]),
});

/**
 * The pirate freighter's priority list (`oolite-pirateFreighterAI.js:49-162`)
 * for the start branch `branch`: the common combat and looting entries
 * (`:49-110`), the branch's specific entries (`:112-157`), then
 * `templateWitchspaceJumpAnywhere()` (`:159-161`). One builder for the four
 * branch trees, as `traderList` is for the trader's.
 */
function pirateFreighterList(branch: PirateStartBranch): PriorityList {
  return Object.freeze([
    /* Combat */
    Object.freeze({
      condition: conditionLosingCombat,
      behaviour: behaviourFleeCombat,
      reconsider: 5,
    }),
    Object.freeze({
      label: "Cargo demands met?",
      condition: conditionCargoDemandsMet,
      /* Let them go if they've dropped enough cargo and stop firing back */
      truebranch: Object.freeze([
        Object.freeze({
          condition: conditionInCombatWithHostiles,
          configuration: configurationAcquireHostileCombatTarget,
          behaviour: behaviourRepelCurrentTarget,
          reconsider: 5,
        }),
      ]),
      falsebranch: Object.freeze([
        Object.freeze({
          condition: conditionInCombat,
          configuration: configurationAcquireCombatTarget,
          behaviour: behaviourDestroyCurrentTarget,
          reconsider: 5,
        }),
      ]),
    }),
    /* Collect loot. Don't worry too much about other group
     * members. If they pick up stuff too that's good, but this is
     * the ship with the hold... */
    Object.freeze({
      preconfiguration: configurationCheckScanner,
      condition: conditionScannerContainsSalvageForMe,
      configuration: configurationAcquireScannedTarget,
      behaviour: behaviourCollectSalvage,
      reconsider: 20,
    }),
    /* Stay away from dangerous stations */
    Object.freeze({
      condition: conditionHostileStationNearby,
      configuration: configurationSetDestinationToNearestStation,
      behaviour: behaviourLeaveVicinityOfDestination,
      reconsider: 20,
    }),
    /* Are there hunters about? Avoid, or destroy if safe to do so. */
    Object.freeze({
      condition: conditionScannerContainsHunters,
      configuration: configurationAcquireScannedTarget,
      truebranch: Object.freeze([
        Object.freeze({
          condition: conditionCombatOddsExcellent,
          behaviour: behaviourDestroyCurrentTarget,
          reconsider: 10,
        }),
        Object.freeze({
          behaviour: behaviourLeaveVicinityOfTarget,
          reconsider: 20,
        }),
      ]),
    }),
    ...PIRATE_FREIGHTER_SPECIFIC[branch],
    ...TEMPLATES.templateWitchspaceJumpAnywhere,
  ]);
}

/**
 * The interceptor's patrol entries (`oolite-pirateInterceptorAI.js:115-131`,
 * `:150-166`): fly to the waypoint, end the patrol through `patrolOver`,
 * else set a waypoint.
 */
function interceptorPatrol(patrolOver: PriorityList): PriorityList {
  return Object.freeze([
    Object.freeze({
      condition: conditionHasWaypoint,
      configuration: configurationSetDestinationToWaypoint,
      behaviour: behaviourApproachDestination,
      reconsider: 30,
    }),
    Object.freeze({
      condition: conditionPatrolIsOver,
      truebranch: patrolOver,
    }),
    Object.freeze({
      configuration: configurationSetWaypoint,
      behaviour: behaviourApproachDestination,
      reconsider: 30,
    }),
  ]);
}

/** The interceptor's specific entries by start branch (`oolite-pirateInterceptorAI.js:111-168`). */
const PIRATE_INTERCEPTOR_SPECIFIC: Readonly<
  Record<PirateStartBranch, PriorityList>
> = Object.freeze({
  /* Patrol waypoints for a bit, then return */
  local: interceptorPatrol(TEMPLATES.templateReturnToBaseOrPlanet),
  // jump to destination system independently of freighters
  outbound: JUMP_OUTBOUND_THEN_RETURN,
  // if not at full fuel, we're probably returning home
  home: TEMPLATES.templateReturnToBaseOrPlanet,
  /* Patrol waypoints for a bit, then return */
  away: interceptorPatrol(TEMPLATES.templateWitchspaceJumpOutbound),
});

/**
 * The pirate interceptor's priority list
 * (`oolite-pirateInterceptorAI.js:65-174`) with the search the role chose
 * (`searchalgorithm`, `:40`, `:48`) for the start branch `branch`: the
 * common combat and hunting entries (`:65-109`), the branch's specific
 * entries (`:111-168`), then `templateWitchspaceJumpAnywhere()`
 * (`:170-172`).
 */
function pirateInterceptorList(
  search: PriorityCondition,
  branch: PirateStartBranch,
): PriorityList {
  return Object.freeze([
    /* Combat */
    Object.freeze({
      condition: conditionLosingCombat,
      behaviour: behaviourFleeCombat,
      reconsider: 5,
    }),
    Object.freeze({
      condition: conditionInCombat,
      truebranch: Object.freeze([
        Object.freeze({
          /* If supplies are low, flee */
          condition: conditionSuppliesLow,
          behaviour: behaviourFleeCombat,
          reconsider: 5,
        }),
        Object.freeze({
          configuration: configurationAcquireCombatTarget,
          behaviour: behaviourDestroyCurrentTarget,
          reconsider: 10,
        }),
      ]),
    }),
    Object.freeze({
      /* If supplies are low, return to base */
      condition: conditionSuppliesLow,
      falsebranch: Object.freeze([
        Object.freeze({
          /* don't check odds first, make sure we get at
           * least a little weapons fire */
          preconfiguration: configurationCheckScanner,
          condition: search, // varied by role above
          configuration: configurationAcquireScannedTarget,
          behaviour: behaviourDestroyCurrentTarget,
          reconsider: 20,
        }),
        Object.freeze({
          condition: conditionScannerContainsShipAttackingPirate,
          configuration: configurationAcquireScannedTarget,
          behaviour: behaviourDestroyCurrentTarget,
          reconsider: 20,
        }),
      ]),
    }),
    ...PIRATE_INTERCEPTOR_SPECIFIC[branch],
    ...TEMPLATES.templateWitchspaceJumpAnywhere,
  ]);
}

/** The interceptor's lists for one role branch, by start branch. */
function interceptorTrees(
  search: PriorityCondition,
): Readonly<Record<PirateStartBranch, PriorityList>> {
  return Object.freeze({
    local: pirateInterceptorList(search, "local"),
    outbound: pirateInterceptorList(search, "outbound"),
    home: pirateInterceptorList(search, "home"),
    away: pirateInterceptorList(search, "away"),
  });
}

/** To hunt the hunters, go where they go (`:40`): every role but the aegis raider. */
const INTERCEPTOR_TREES = interceptorTrees(conditionScannerContainsHunters);
/** The aegis raider's search (`:48`). */
const AEGIS_RAIDER_TREES = interceptorTrees(conditionScannerContainsCleanShip);

/**
 * The police priority list (`oolite-policeAI.js:65-206`), one for the three
 * role branches: the fight with the lamps lit, the distress call, the
 * offenders, the capsules (ported in plan 32-10, FIDELITY E-368: a police
 * hull of the base game has no scoop, so the condition is false before its
 * scan), regrouping, then the patrol of a station's ship or of a group with a
 * flying leader, whose other ships escort or follow it.
 */
const POLICE_LIST: PriorityList = Object.freeze([
  /* Fight */
  Object.freeze({
    preconfiguration: configurationLightsOn,
    condition: conditionLosingCombat,
    behaviour: behaviourFleeCombat,
    reconsider: 5,
  }),
  Object.freeze({
    condition: conditionInCombat,
    configuration: configurationAcquireCombatTarget,
    behaviour: behaviourDestroyCurrentTarget,
    reconsider: 5,
  }),
  /* Check for distress calls */
  Object.freeze({
    condition: conditionHasReceivedDistressCall,
    behaviour: behaviourRespondToDistressCall,
    reconsider: 20,
  }),
  /* Check for offenders */
  Object.freeze({
    preconfiguration: configurationCheckScanner,
    condition: conditionScannerContainsFugitive,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourCommenceAttackOnCurrentTarget,
    reconsider: 1,
  }),
  Object.freeze({
    condition: conditionScannerContainsSeriousOffender,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourCommenceAttackOnCurrentTarget,
    reconsider: 1,
  }),
  Object.freeze({
    preconfiguration: configurationLightsOff,
    condition: conditionScannerContainsFineableOffender,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourFineCurrentTarget,
    reconsider: 10,
  }),
  /* What about escape pods? */
  Object.freeze({
    condition: conditionScannerContainsEscapePods,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourCollectSalvage,
    reconsider: 20,
  }),
  /* Regroup if necessary */
  Object.freeze({
    preconfiguration: configurationAppointGroupLeader,
    condition: conditionGroupIsSeparated,
    configuration: configurationSetDestinationToGroupLeader,
    behaviour: behaviourApproachDestination,
    reconsider: 15,
  }),
  Object.freeze({
    condition: conditionGroupLeaderIsStation,
    /* Group leader is the station: a short-range patrol or
     * defense ship */
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionHasWaypoint,
        configuration: configurationSetDestinationToWaypoint,
        behaviour: behaviourApproachDestination,
        reconsider: 30,
      }),
      Object.freeze({
        condition: conditionPatrolIsOver,
        truebranch: TEMPLATES.templateReturnToBase,
      }),
      /* No patrol route set up. Make one */
      Object.freeze({
        configuration: configurationSetWaypoint,
        behaviour: behaviourApproachDestination,
        reconsider: 30,
      }),
    ]),
    /* Group leader is not station: i.e. this is a long-range
     * patrol unit */
    falsebranch: Object.freeze([
      Object.freeze({
        /* The group leader leads the patrol */
        condition: conditionIsGroupLeader,
        truebranch: Object.freeze([
          Object.freeze({
            /* Sometimes follow, sometimes not */
            label: "Consider following suspicious?",
            condition: conditionCoinFlip,
            truebranch: Object.freeze([
              /* Suspicious characters */
              Object.freeze({
                condition: conditionScannerContainsSuspiciousShip,
                configuration: configurationSetDestinationToScannedTarget,
                behaviour: behaviourApproachDestination,
                reconsider: 20,
              }),
            ]),
          }),
          /* Nothing interesting here. Patrol for a bit */
          Object.freeze({
            condition: conditionHasWaypoint,
            configuration: configurationSetDestinationToWaypoint,
            behaviour: behaviourApproachDestination,
            reconsider: 30,
          }),
          Object.freeze({
            condition: conditionPatrolIsOver,
            truebranch: Object.freeze([
              Object.freeze({
                condition: conditionMainPlanetNearby,
                truebranch: TEMPLATES.templateReturnToBase,
              }),
            ]),
          }),
          /* No patrol route set up. Make one */
          Object.freeze({
            configuration: configurationSetWaypoint,
            behaviour: behaviourApproachDestination,
            reconsider: 30,
          }),
        ]),
        /* Other ships in the group will set themselves up
         * as escorts if possible, or looser followers if
         * not */
        falsebranch: Object.freeze([
          Object.freeze({
            preconfiguration: configurationEscortGroupLeader,
            condition: conditionIsEscorting,
            behaviour: behaviourEscortMothership,
            reconsider: 30,
          }),
          /* if we can't set up as an escort */
          Object.freeze({
            behaviour: behaviourFollowGroupLeader,
            reconsider: 15,
          }),
        ]),
      }),
    ]),
  }),
]);

/**
 * The hunter's priority list (`oolite-bountyHunterAI.js:44-122`): the fight,
 * the leader's jump, the nova (a recorded cut: `conditionInNovaSpace` is
 * always false), the distress call, regrouping, the profitable targets and
 * their loot, then the hunt, which the group leader leads and the others
 * follow. `templateWitchspaceJumpAnywhere()` is concatenated (`:122`).
 */
const HUNTER_LIST: PriorityList = Object.freeze([
  /* Fight */
  Object.freeze({
    condition: conditionLosingCombat,
    behaviour: behaviourFleeCombat,
    reconsider: 5,
  }),
  Object.freeze({
    condition: conditionInCombat,
    configuration: configurationAcquireCombatTarget,
    behaviour: behaviourDestroyCurrentTarget,
    reconsider: 5,
  }),
  /* Follow leader to witchspace */
  Object.freeze({
    condition: conditionWitchspaceEntryRequested,
    behaviour: behaviourEnterWitchspace,
    reconsider: 15,
  }),
  Object.freeze({
    condition: conditionInNovaSpace,
    truebranch: TEMPLATES.templateWitchspaceJumpAnywhere,
  }),
  /* Check for distress calls */
  Object.freeze({
    condition: conditionHasReceivedDistressCall,
    behaviour: behaviourRespondToDistressCall,
    reconsider: 20,
  }),
  /* Regroup if necessary, but act relatively independently. Bounty
   * hunters are not like police patrols. */
  Object.freeze({
    preconfiguration: configurationAppointGroupLeader,
    condition: conditionGroupIsSeparated,
    configuration: configurationSetDestinationToGroupLeader,
    behaviour: behaviourApproachDestination,
    reconsider: 15,
  }),
  /* Check for profitable targets */
  Object.freeze({
    preconfiguration: configurationCheckScanner,
    condition: conditionScannerContainsFugitive,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourCommenceAttackOnCurrentTarget,
    reconsider: 1,
  }),
  Object.freeze({
    condition: conditionScannerContainsHuntableOffender,
    configuration: configurationAcquireScannedTarget,
    truebranch: Object.freeze([
      /* if we require bounty hunters to have actual *good* odds they'll
       * never shoot anything */
      Object.freeze({
        notcondition: conditionCombatOddsBad,
        behaviour: behaviourCommenceAttackOnCurrentTarget,
        reconsider: 1,
      }),
    ]),
  }),
  /* What about loot? */
  Object.freeze({
    condition: conditionScannerContainsSalvageForMe,
    configuration: configurationAcquireScannedTarget,
    behaviour: behaviourCollectSalvage,
    reconsider: 20,
  }),
  Object.freeze({
    condition: conditionIsGroupLeader,
    truebranch: TEMPLATES.templateLeadHuntingMission,
    /* then follow the group leader */
    falsebranch: Object.freeze([
      Object.freeze({
        behaviour: behaviourFollowGroupLeader,
        reconsider: 15,
      }),
    ]),
  }),
  ...TEMPLATES.templateWitchspaceJumpAnywhere,
]);

/**
 * The defence ship's priority list (`oolite-defenseShipAI.js:42-87`): its own
 * fight, its station's fight, then home, or to the nearest friendly station.
 * `templateWitchspaceJumpAnywhere()` is concatenated (`:87`).
 */
const DEFENSE_SHIP_LIST: PriorityList = Object.freeze([
  /* Fight */
  Object.freeze({
    condition: conditionLosingCombat,
    behaviour: behaviourFleeCombat,
    reconsider: 5,
  }),
  Object.freeze({
    condition: conditionInCombat,
    configuration: configurationAcquireCombatTarget,
    behaviour: behaviourRepelCurrentTarget,
    reconsider: 5,
  }),
  Object.freeze({
    condition: conditionMothershipIsAttackingHostileTarget,
    configuration: configurationAcquireCombatTarget,
    behaviour: behaviourRepelCurrentTarget,
    reconsider: 5,
  }),
  /* Battle is over; return to base */
  Object.freeze({
    condition: conditionHomeStationNearby,
    configuration: configurationSetHomeStationForDocking,
    behaviour: behaviourDockWithStation,
    reconsider: 30,
  }),
  Object.freeze({
    condition: conditionHomeStationExists,
    configuration: configurationSetDestinationToHomeStation,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
  /* Or at least return to somewhere */
  Object.freeze({
    condition: conditionFriendlyStationNearby,
    configuration: configurationSetNearbyFriendlyStationForDocking,
    behaviour: behaviourDockWithStation,
    reconsider: 30,
  }),
  Object.freeze({
    condition: conditionFriendlyStationExists,
    configuration: configurationSetDestinationToNearestFriendlyStation,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
  ...TEMPLATES.templateWitchspaceJumpAnywhere,
]);

/**
 * The shuttle's priority list (`oolite-shuttleAI.js:48-99`): flee a fight;
 * leave a hostile station's vicinity; with a selected station, dock with it
 * when it is near, else approach it; with a selected planet, land when near
 * its surface, else approach it; the interstellar branch, which never runs
 * here (`conditionInInterstellarSpace` is always false) and stays so the list
 * matches the script's; else select a destination and approach it.
 */
const SHUTTLE_LIST: PriorityList = Object.freeze([
  Object.freeze({
    condition: conditionInCombat,
    behaviour: behaviourFleeCombat,
  }),
  Object.freeze({
    condition: conditionHostileStationNearby,
    configuration: configurationSetDestinationToNearestStation,
    behaviour: behaviourLeaveVicinityOfDestination,
    reconsider: 20,
  }),
  Object.freeze({
    condition: conditionHasSelectedStation,
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionSelectedStationNearby,
        configuration: configurationSetSelectedStationForDocking,
        behaviour: behaviourDockWithStation,
        reconsider: 30,
      }),
      Object.freeze({
        configuration: configurationSetDestinationToSelectedStation,
        behaviour: behaviourApproachDestination,
        reconsider: 30,
      }),
    ]),
  }),
  Object.freeze({
    condition: conditionHasSelectedPlanet,
    truebranch: Object.freeze([
      Object.freeze({
        preconfiguration: configurationSetDestinationToSelectedPlanet,
        condition: conditionNearDestination,
        behaviour: behaviourLandOnPlanet,
      }),
      Object.freeze({
        behaviour: behaviourApproachDestination,
        reconsider: 30,
      }),
    ]),
  }),
  // Oolite's own note (`:89`): a shuttle should try to hitchhike out
  Object.freeze({
    condition: conditionInInterstellarSpace,
    truebranch: TEMPLATES.templateWitchspaceJumpAnywhere,
  }),
  Object.freeze({
    configuration: configurationSelectShuttleDestination,
    behaviour: behaviourApproachDestination,
    reconsider: 1,
  }),
]);

/**
 * The missile's priority list (`oolite-missileAI.js:50-83`): end when its range
 * is spent; fly the evasion the launch asked for; home on the target; without
 * one, end.
 *
 * Two entries of the script are left out, because neither can ever run here:
 *
 * - the spread of a salvo (`:55-61`), whose flag
 *   `oolite_flag_autoSpreadMissiles` no stock file sets (`:41`, commented
 *   out), with the scanner check that serves it;
 * - the flight to the last known place of a target that has cloaked
 *   (`:73-78`): nothing cloaks here.
 */
const MISSILE_LIST: PriorityList = Object.freeze([
  Object.freeze({
    condition: conditionMissileOutOfFuel,
    behaviour: behaviourMissileSelfDestruct,
  }),
  Object.freeze({
    condition: conditionMissileNeedsLaunchEvasion,
    configuration: configurationMissileAdjustLaunch,
    behaviour: behaviourApproachDestination,
    reconsider: 2,
  }),
  Object.freeze({
    condition: conditionHasTarget,
    behaviour: behaviourMissileInterceptTarget,
    reconsider: 5,
  }),
  Object.freeze({
    behaviour: behaviourMissileSelfDestruct,
  }),
]);

/** The trees by tree id, frozen: the trader script's three, the escort's, the pirate scripts', the law scripts', the shuttle script's and the missile script's. */
export const TREES: Readonly<Record<TreeId, PriorityList>> = Object.freeze({
  trader: PLAIN_TRADER_LIST,
  "trader-courier": PLAIN_TRADER_LIST,
  "trader-smuggler": traderList(conditionScannerContainsTraderSmugglerEnemy),
  escort: ESCORT_LIST,
  pirate: PIRATE_LIST,
  "pirate-fighter": PIRATE_FIGHTER_LIST,
  "pirate-freighter-local": pirateFreighterList("local"),
  "pirate-freighter-outbound": pirateFreighterList("outbound"),
  "pirate-freighter-home": pirateFreighterList("home"),
  "pirate-freighter-away": pirateFreighterList("away"),
  "pirate-interceptor-local": INTERCEPTOR_TREES.local,
  "pirate-interceptor-outbound": INTERCEPTOR_TREES.outbound,
  "pirate-interceptor-home": INTERCEPTOR_TREES.home,
  "pirate-interceptor-away": INTERCEPTOR_TREES.away,
  "pirate-aegis-raider-local": AEGIS_RAIDER_TREES.local,
  "pirate-aegis-raider-outbound": AEGIS_RAIDER_TREES.outbound,
  "pirate-aegis-raider-home": AEGIS_RAIDER_TREES.home,
  "pirate-aegis-raider-away": AEGIS_RAIDER_TREES.away,
  police: POLICE_LIST,
  "police-station-patrol": POLICE_LIST,
  "police-witchpoint-patrol": POLICE_LIST,
  hunter: HUNTER_LIST,
  "defense-ship": DEFENSE_SHIP_LIST,
  shuttle: SHUTTLE_LIST,
  missile: MISSILE_LIST,
});

/**
 * The comms role the script sets for the tree (`:39`, `:45-48`, `:55-58`):
 * the smuggler's or courier's own role when the comms settings give it
 * personalities, else `trader`.
 */
export function traderCommsRole(tree: TraderTreeId): string {
  if (tree === "trader") return "trader";
  return communicationPersonalities(tree).length > 0 ? tree : "trader";
}

/** The trader script's `aiStarted` after the constructor (`:31-64`) for the tree `tree`. */
function traderStart(tree: TraderTreeId): PriorityTreeStart {
  return (ctx) => {
    // The constructor's last statement (`oolite-priorityai.js:63`): the
    // assessment runs, but `this.playerRole` keeps its undefined return.
    playerRoleAssessment(ctx);
    setPlayerRoleKnown(ctx.ai, false);
    // The flags (`:34-36`, `:50`, `:54`) are TREE_CONSTANTS of `tree`.
    setCommunicationsRole(ctx, traderCommsRole(tree), null);
    // `oolite_friendlyRoles` (`:62`) is a TREE_CONSTANTS entry of `tree`.
    setPriorities(ctx, tree);
  };
}

/**
 * The escort script's `aiStarted` after the constructor
 * (`oolite-escortAI.js:31-37`): the constructor's assessment with its
 * undefined return (`oolite-priorityai.js:63`), the `escort` comms role
 * (`:34`), the flag (`:35`, a tree constant) and the list (`:37`).
 */
const escortStart: PriorityTreeStart = (ctx) => {
  playerRoleAssessment(ctx);
  setPlayerRoleKnown(ctx.ai, false);
  setCommunicationsRole(ctx, "escort", null);
  // `oolite_flag_scanIgnoresUnpowered` (`:35`) is a TREE_CONSTANTS entry of `escort`.
  setPriorities(ctx, "escort");
};

/** `oolite_personalityMatchesLeader` of the tree `tree` (a `TREE_CONSTANTS` entry). */
function personalityMatchesLeaderOf(tree: TreeId): number | null {
  return TREE_CONSTANTS[tree]?.personalityMatchesLeader ?? null;
}

/**
 * The `aiStarted` after the constructor of the pirate script
 * (`oolite-pirateAI.js:31-42`) and the pirate fighter script
 * (`oolite-pirateFighterAI.js:32-43`) for the tree `tree`: the
 * constructor's assessment with its undefined return
 * (`oolite-priorityai.js:63`), the flag (`:35`, `:36`, a tree constant),
 * `oolite_personalityMatchesLeader` (0.9 at `oolite-pirateAI.js:37`, 0.95 at
 * `oolite-pirateFighterAI.js:38`, a tree constant) read by
 * `setCommunicationsRole("pirate")` (`:38`, `:39`), the friendly roles
 * (`:40`, `:41`, a tree constant) and the list (`:42`, `:43`).
 */
function pirateStart(tree: "pirate" | "pirate-fighter"): PriorityTreeStart {
  return (ctx) => {
    playerRoleAssessment(ctx);
    setPlayerRoleKnown(ctx.ai, false);
    setCommunicationsRole(ctx, "pirate", personalityMatchesLeaderOf(tree));
    setPriorities(ctx, tree);
  };
}

/**
 * The freighter's comms role (`oolite-pirateFreighterAI.js:37-44`): its own
 * when the comms settings give it personalities, else `pirate`.
 */
export function pirateFreighterCommsRole(): string {
  return communicationPersonalities("pirate-freighter").length > 0
    ? "pirate-freighter"
    : "pirate";
}

/**
 * The interceptor's comms role (`oolite-pirateInterceptorAI.js:41-56`): the
 * aegis raider's own, any other role `pirate-interceptor`, each only when
 * the comms settings give `pirate-aegis-raider` personalities (Oolite tests
 * that role for both branches, `:44`, `:53`), else `pirate`.
 */
export function pirateInterceptorCommsRole(aegisRaider: boolean): string {
  if (communicationPersonalities("pirate-aegis-raider").length === 0) {
    return "pirate";
  }
  return aegisRaider ? "pirate-aegis-raider" : "pirate-interceptor";
}

/**
 * The freighter script's `aiStarted` after the constructor
 * (`oolite-pirateFreighterAI.js:31-162`) for the tree `tree`: the
 * constructor's assessment (`oolite-priorityai.js:63`), the flag (`:34`, a
 * tree constant), `oolite_personalityMatchesLeader` (`:36`, a tree constant)
 * read by the comms role (`:37-44`), the friendly roles (`:46`, a tree
 * constant) and the branch's list (`:162`).
 */
function pirateFreighterStart(tree: PirateFreighterTreeId): PriorityTreeStart {
  return (ctx) => {
    playerRoleAssessment(ctx);
    setPlayerRoleKnown(ctx.ai, false);
    setCommunicationsRole(
      ctx,
      pirateFreighterCommsRole(),
      personalityMatchesLeaderOf(tree),
    );
    setPriorities(ctx, tree);
  };
}

/** Whether an interceptor tree is the aegis raider's (`:42`). */
function isAegisRaiderTree(tree: PirateInterceptorTreeId): boolean {
  return tree.startsWith("pirate-aegis-raider-");
}

/** The waypoint generator an interceptor tree's start sets (`:49`, `:57`). */
export function interceptorWaypointGenerator(
  tree: PirateInterceptorTreeId,
): WaypointGeneratorName {
  return isAegisRaiderTree(tree) ? "stationPatrol" : "spacelanePatrol";
}

/**
 * The interceptor script's `aiStarted` after the constructor
 * (`oolite-pirateInterceptorAI.js:32-174`) for the tree `tree`: the
 * constructor's assessment (`oolite-priorityai.js:63`), the flags
 * (`:36-37`, tree constants), the role branch's waypoint generator
 * (`:49`, `:57`), `oolite_personalityMatchesLeader` (`:60`, a tree
 * constant) read by the comms role (`:61`), the friendly roles (`:63`, a
 * tree constant) and the branch's list (`:174`).
 */
function pirateInterceptorStart(
  tree: PirateInterceptorTreeId,
): PriorityTreeStart {
  return (ctx) => {
    playerRoleAssessment(ctx);
    setPlayerRoleKnown(ctx.ai, false);
    setWaypointGenerator(ctx, interceptorWaypointGenerator(tree));
    setCommunicationsRole(
      ctx,
      pirateInterceptorCommsRole(isAegisRaiderTree(tree)),
      personalityMatchesLeaderOf(tree),
    );
    setPriorities(ctx, tree);
  };
}

/** The waypoint generator a police tree's start sets (`oolite-policeAI.js:42`, `:48`, `:55`). */
const POLICE_WAYPOINTS: Readonly<Record<PoliceTreeId, WaypointGeneratorName>> =
  Object.freeze({
    police: "spacelanePatrol",
    "police-station-patrol": "stationPatrol",
    "police-witchpoint-patrol": "witchpointPatrol",
  });

/**
 * The police script's `aiStarted` after the constructor
 * (`oolite-policeAI.js:31-65`) for the tree `tree`: the constructor's
 * assessment (`oolite-priorityai.js:63`), the flags and the leader role
 * (`:34-54`, tree constants), the role branch's waypoint generator, the escort
 * role, the friendly roles and `oolite_personalityMatchesLeader` (`:58-62`,
 * tree constants), the last read by the comms role `police` (`:63`), then the
 * list (`:65`).
 */
function policeStart(tree: PoliceTreeId): PriorityTreeStart {
  return (ctx) => {
    playerRoleAssessment(ctx);
    setPlayerRoleKnown(ctx.ai, false);
    setWaypointGenerator(ctx, POLICE_WAYPOINTS[tree]);
    setCommunicationsRole(ctx, "police", personalityMatchesLeaderOf(tree));
    setPriorities(ctx, tree);
  };
}

/**
 * The hunter script's `aiStarted` after the constructor
 * (`oolite-bountyHunterAI.js:33-44`): the constructor's assessment
 * (`oolite-priorityai.js:63`), the flag (`:35`, a tree constant), the
 * space-lane patrol (`:37`), `oolite_personalityMatchesLeader` (`:39`, a tree
 * constant) read by the comms role `hunter` (`:40`), the friendly roles
 * (`:42`, a tree constant), then the list (`:44`).
 */
const hunterStart: PriorityTreeStart = (ctx) => {
  playerRoleAssessment(ctx);
  setPlayerRoleKnown(ctx.ai, false);
  setWaypointGenerator(ctx, "spacelanePatrol");
  setCommunicationsRole(ctx, "hunter", personalityMatchesLeaderOf("hunter"));
  setPriorities(ctx, "hunter");
};

/**
 * The defence ship script's `aiStarted` after the constructor
 * (`oolite-defenseShipAI.js:32-42`): the constructor's assessment
 * (`oolite-priorityai.js:63`), the comms role `defenseShip` (`:34`), with no
 * `oolite_personalityMatchesLeader` and no waypoint generator, the constants
 * of a `CLASS_POLICE` ship (`:35-40`, tree constants), then the list (`:42`).
 */
const defenseShipStart: PriorityTreeStart = (ctx) => {
  playerRoleAssessment(ctx);
  setPlayerRoleKnown(ctx.ai, false);
  setCommunicationsRole(ctx, "defenseShip", null);
  setPriorities(ctx, "defense-ship");
};

/**
 * The comms role the shuttle script sets (`oolite-shuttleAI.js:37-44`):
 * `escapepod` for a ship whose primary role is the escape capsule's, `shuttle`
 * for any other.
 */
export function shuttleCommsRole(escapeCapsule: boolean): string {
  return escapeCapsule ? "escapepod" : "shuttle";
}

/**
 * The shuttle script's `aiStarted` after the constructor
 * (`oolite-shuttleAI.js:31-99`): the constructor's assessment with its
 * undefined return (`oolite-priorityai.js:63`), the flags (`:34-35`, tree
 * constants), the comms role by the ship's primary role (`:37-44`), read as
 * the view's `escapeCapsule` fact, with no `oolite_personalityMatchesLeader`,
 * the friendly roles (`:46`, a tree constant), then the list (`:48`).
 */
const shuttleStart: PriorityTreeStart = (ctx) => {
  playerRoleAssessment(ctx);
  setPlayerRoleKnown(ctx.ai, false);
  setCommunicationsRole(
    ctx,
    shuttleCommsRole(ctx.view.ship(ctx.self)?.escapeCapsule === true),
    null,
  );
  setPriorities(ctx, "shuttle");
};

/**
 * The missile script's `aiStarted` after the constructor
 * (`oolite-missileAI.js:31-50`): the constructor's assessment with its
 * undefined return (`oolite-priorityai.js:63`), the full speed that keeps the
 * missile from braking after its launch (`:47-48`), then the list. The script
 * sets no comms role, and its launch adjust is the launch's (see the header).
 */
const missileStart: PriorityTreeStart = (ctx) => {
  playerRoleAssessment(ctx);
  setPlayerRoleKnown(ctx.ai, false);
  const maxSpeed = ctx.view.ship(ctx.self)?.maxSpeed;
  if (maxSpeed !== undefined) ctx.ctl.setDesiredSpeed(ctx.self, maxSpeed);
  setPriorities(ctx, "missile");
};

/** The starts by tree id, frozen: the trader script's three, the escort's, the pirate scripts', the law scripts', the shuttle script's and the missile script's. */
export const TREE_STARTS: Readonly<Record<TreeId, PriorityTreeStart>> =
  Object.freeze({
    trader: traderStart("trader"),
    "trader-courier": traderStart("trader-courier"),
    "trader-smuggler": traderStart("trader-smuggler"),
    escort: escortStart,
    pirate: pirateStart("pirate"),
    "pirate-fighter": pirateStart("pirate-fighter"),
    "pirate-freighter-local": pirateFreighterStart("pirate-freighter-local"),
    "pirate-freighter-outbound": pirateFreighterStart(
      "pirate-freighter-outbound",
    ),
    "pirate-freighter-home": pirateFreighterStart("pirate-freighter-home"),
    "pirate-freighter-away": pirateFreighterStart("pirate-freighter-away"),
    "pirate-interceptor-local": pirateInterceptorStart(
      "pirate-interceptor-local",
    ),
    "pirate-interceptor-outbound": pirateInterceptorStart(
      "pirate-interceptor-outbound",
    ),
    "pirate-interceptor-home": pirateInterceptorStart(
      "pirate-interceptor-home",
    ),
    "pirate-interceptor-away": pirateInterceptorStart(
      "pirate-interceptor-away",
    ),
    "pirate-aegis-raider-local": pirateInterceptorStart(
      "pirate-aegis-raider-local",
    ),
    "pirate-aegis-raider-outbound": pirateInterceptorStart(
      "pirate-aegis-raider-outbound",
    ),
    "pirate-aegis-raider-home": pirateInterceptorStart(
      "pirate-aegis-raider-home",
    ),
    "pirate-aegis-raider-away": pirateInterceptorStart(
      "pirate-aegis-raider-away",
    ),
    police: policeStart("police"),
    "police-station-patrol": policeStart("police-station-patrol"),
    "police-witchpoint-patrol": policeStart("police-witchpoint-patrol"),
    hunter: hunterStart,
    "defense-ship": defenseShipStart,
    shuttle: shuttleStart,
    missile: missileStart,
  });
