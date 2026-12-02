// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The trader and escort trees and their starts (AI-02, AI-03; Phase 23 plans
 * 23-23 and 23-33): Oolite's `oolite-traderAI.js` and `oolite-escortAI.js`
 * (pin 7437f22) as frozen data.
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
import { communicationPersonalities, setCommunicationsRole } from "./comms.js";
import {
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
  conditionCanWitchspaceOut,
  conditionCargoIsProfitableHere,
  conditionFriendlyStationExists,
  conditionFriendlyStationNearby,
  conditionHostileStationNearby,
  conditionInInterstellarSpace,
  conditionWitchspaceEntryRequested,
} from "./conditions-route.js";
import {
  configurationAcquireCombatTarget,
  configurationAcquireDefensiveEscortTarget,
  configurationAcquireOffensiveEscortTarget,
  configurationAcquireScannedTarget,
  configurationCheckScanner,
  configurationSelectWitchspaceDestination,
  configurationSetDestinationToNearestFriendlyStation,
  configurationSetDestinationToNearestStation,
  configurationSetDestinationToWitchpoint,
  configurationSetNearbyFriendlyStationForDocking,
} from "./configurations.js";
import { setPriorities } from "./engine.js";
import type {
  PriorityCondition,
  PriorityList,
  PriorityTreeStart,
} from "./engine.js";
import { playerRoleAssessment } from "./helpers.js";
import { setPlayerRoleKnown } from "./state.js";
import { TEMPLATES } from "./templates.js";

/** The trader script's tree ids (`TREE_CONSTANTS` keys). */
export const TRADER_TREE_IDS = Object.freeze([
  "trader",
  "trader-courier",
  "trader-smuggler",
] as const);

export type TraderTreeId = (typeof TRADER_TREE_IDS)[number];

/** Every tree id this module holds: the trader script's three and the escort script's (plan 23-33). */
export const TREE_IDS = Object.freeze([...TRADER_TREE_IDS, "escort"] as const);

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

/** The trees by tree id, frozen: the trader script's three and the escort's. */
export const TREES: Readonly<Record<TreeId, PriorityList>> = Object.freeze({
  trader: PLAIN_TRADER_LIST,
  "trader-courier": PLAIN_TRADER_LIST,
  "trader-smuggler": traderList(conditionScannerContainsTraderSmugglerEnemy),
  escort: ESCORT_LIST,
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

/** The starts by tree id, frozen: the trader script's three and the escort's. */
export const TREE_STARTS: Readonly<Record<TreeId, PriorityTreeStart>> =
  Object.freeze({
    trader: traderStart("trader"),
    "trader-courier": traderStart("trader-courier"),
    "trader-smuggler": traderStart("trader-smuggler"),
    escort: escortStart,
  });
