// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-list templates the trader, pirate and law trees use (AI-02,
 * AI-04, AI-05; Phase 23 plan 23-23, Phase 23.1 plan 23.1-14, Phase 25 plan
 * 25-07): Oolite's `templateLeadHuntingMission`, `templateLeadPirateMission`,
 * `templateReturnToBase`, `templateReturnToBaseOrPlanet`,
 * `templateWitchspaceJumpAnywhere`, `templateWitchspaceJumpInbound` and
 * `templateWitchspaceJumpOutbound`
 * (`oolite-priorityai.js:6203-6466`, pin 7437f22) as frozen priority lists.
 *
 * Oolite's templates are functions that build a fresh array on each call;
 * every entry references the controller's own functions and nothing else, so
 * the arrays they build are equal on every call and one frozen list stands
 * for all of them. The entries keep Oolite's field names, labels and
 * `reconsider` values line for line; the functions are referenced by direct
 * import of their declarations, never stored on an entity.
 *
 * The top level reads only the imported port functions, from modules that
 * never import this one (round-3 R3-M2; `tests/sim/ai/priority/import-order.test.ts`).
 */

import {
  behaviourApproachDestination,
  behaviourDockWithStation,
  behaviourEnterWitchspace,
  behaviourReconsider,
  behaviourSunskim,
} from "./behaviours.js";
import {
  behaviourLandOnPlanet,
  behaviourRobTarget,
} from "./behaviours-pirate.js";
import {
  conditionCombatOddsGood,
  conditionHasSelectedPlanet,
  conditionHasWaypoint,
  conditionInNovaSpace,
  conditionNearDestination,
  conditionScannerContainsPirateVictims,
} from "./conditions-pirate.js";
import {
  conditionCanWitchspaceOnRoute,
  conditionCanWitchspaceOut,
  conditionFriendlyStationExists,
  conditionFriendlyStationNearby,
  conditionHasSelectedStation,
  conditionInInterstellarSpace,
  conditionMainPlanetNearby,
  conditionReadyToSunskim,
  conditionSelectedStationNearMainPlanet,
  conditionSelectedStationNearby,
  conditionSunskimPossible,
  conditionWormholeNearby,
} from "./conditions-route.js";
import { conditionPatrolIsOver } from "./conditions-supplies.js";
import {
  configurationAcquireScannedTarget,
  configurationSelectRandomTradeStation,
  configurationSelectWitchspaceDestination,
  configurationSelectWitchspaceDestinationOutbound,
  configurationSetDestinationToMainPlanet,
  configurationSetDestinationToNearestFriendlyStation,
  configurationSetDestinationToNearestWormhole,
  configurationSetDestinationToSelectedStation,
  configurationSetDestinationToSunskimEnd,
  configurationSetDestinationToSunskimStart,
  configurationSetDestinationToWitchpoint,
  configurationSetNearbyFriendlyStationForDocking,
  configurationSetSelectedStationForDocking,
} from "./configurations.js";
import {
  configurationForgetCargoDemand,
  configurationSelectPlanet,
  configurationSelectWitchspaceDestinationInbound,
  configurationSetDestinationToPirateLurk,
  configurationSetDestinationToSelectedPlanet,
  configurationSetDestinationToWaypoint,
  configurationSetWaypoint,
} from "./configurations-pirate.js";
import type { PriorityList } from "./engine.js";

/** `templateReturnToBase()` (`:6299-6341`): dock at, or fly to, the selected station; else pick one. */
const RETURN_TO_BASE: PriorityList = Object.freeze([
  Object.freeze({
    label: "Return to base",
    condition: conditionHasSelectedStation,
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionSelectedStationNearby,
        configuration: configurationSetSelectedStationForDocking,
        behaviour: behaviourDockWithStation,
        reconsider: 30,
      }),
      Object.freeze({
        condition: conditionSelectedStationNearMainPlanet,
        truebranch: Object.freeze([
          Object.freeze({
            notcondition: conditionMainPlanetNearby,
            configuration: configurationSetDestinationToMainPlanet,
            behaviour: behaviourApproachDestination,
            reconsider: 30,
          }),
        ]),
      }),
      // either the station isn't near the planet, or we are
      Object.freeze({
        configuration: configurationSetDestinationToSelectedStation,
        behaviour: behaviourApproachDestination,
        reconsider: 30,
      }),
    ]),
    falsebranch: Object.freeze([
      Object.freeze({
        condition: conditionFriendlyStationExists,
        configuration: configurationSelectRandomTradeStation,
        behaviour: behaviourReconsider,
      }),
    ]),
  }),
]);

/** `templateWitchspaceJumpAnywhere()` (`:6389-6414`): a wormhole, else any jump, else lurk at the witchpoint. */
const WITCHSPACE_JUMP_ANYWHERE: PriorityList = Object.freeze([
  Object.freeze({
    label: "Wormhole search",
    condition: conditionWormholeNearby,
    configuration: configurationSetDestinationToNearestWormhole,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
  /* Short reconsiders on next two so wormholes aren't missed */
  Object.freeze({
    label: "No wormholes nearby",
    condition: conditionCanWitchspaceOut,
    configuration: configurationSelectWitchspaceDestination,
    behaviour: behaviourEnterWitchspace,
    reconsider: 10,
  }),
  Object.freeze({
    label: "Lurk around witchpoint",
    configuration: configurationSetDestinationToWitchpoint,
    behaviour: behaviourApproachDestination,
    reconsider: 10,
  }),
]);

/**
 * `templateReturnToBaseOrPlanet()` (`:6344-6386`): dock at a friendly
 * station nearby, else fly to the nearest one; else land on, or fly to, the
 * selected planet; else select a planet; else jump out.
 *
 * Oolite's planet-selection entry names `this.conditionPlanetExists`
 * (`:6375`), which no script defines at the pin: the entry's condition is
 * `undefined`, and an absent condition always holds (`_reconsiderList`,
 * `:115-123`). The entry is ported as Oolite runs it, with no condition, so
 * the jump entry after it is never reached.
 */
const RETURN_TO_BASE_OR_PLANET: PriorityList = Object.freeze([
  Object.freeze({
    label: "Return to base or planet",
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
  // condition: this.conditionPlanetExists, undefined at the pin (see above)
  Object.freeze({
    configuration: configurationSelectPlanet,
    behaviour: behaviourReconsider,
  }),
  Object.freeze({
    condition: conditionCanWitchspaceOut,
    configuration: configurationSelectWitchspaceDestination,
    behaviour: behaviourEnterWitchspace,
    reconsider: 20,
  }),
]);

/**
 * `templateLeadPirateMission()` (`:6263-6296`): in nova or interstellar
 * space, jump anywhere; rob a scanned victim when the odds are good; else
 * lurk on a space lane.
 */
const LEAD_PIRATE_MISSION: PriorityList = Object.freeze([
  Object.freeze({
    label: "Pirate mission",
    condition: conditionInNovaSpace,
    truebranch: WITCHSPACE_JUMP_ANYWHERE,
  }),
  Object.freeze({
    preconfiguration: configurationForgetCargoDemand,
    condition: conditionScannerContainsPirateVictims,
    configuration: configurationAcquireScannedTarget,
    truebranch: Object.freeze([
      Object.freeze({
        label: "Check odds",
        condition: conditionCombatOddsGood,
        behaviour: behaviourRobTarget,
        reconsider: 5,
      }),
    ]),
  }),
  Object.freeze({
    condition: conditionInInterstellarSpace,
    truebranch: WITCHSPACE_JUMP_ANYWHERE,
  }),
  Object.freeze({
    /* move to a position on one of the space lanes, preferring lane 1 */
    label: "Lurk",
    configuration: configurationSetDestinationToPirateLurk,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
]);

/**
 * `templateLeadHuntingMission()` (`:6203-6261`): fly to the waypoint; with a
 * station selected, dock there; at the main planet with the patrol over,
 * select one; else set the next waypoint.
 */
const LEAD_HUNTING_MISSION: PriorityList = Object.freeze([
  Object.freeze({
    condition: conditionInInterstellarSpace,
    truebranch: WITCHSPACE_JUMP_ANYWHERE,
  }),
  Object.freeze({
    condition: conditionHasWaypoint,
    configuration: configurationSetDestinationToWaypoint,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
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
        condition: conditionSelectedStationNearMainPlanet,
        truebranch: Object.freeze([
          Object.freeze({
            notcondition: conditionMainPlanetNearby,
            configuration: configurationSetDestinationToMainPlanet,
            behaviour: behaviourApproachDestination,
            reconsider: 30,
          }),
        ]),
      }),
      // either the station isn't near the planet, or we are
      Object.freeze({
        configuration: configurationSetDestinationToSelectedStation,
        behaviour: behaviourApproachDestination,
        reconsider: 30,
      }),
    ]),
  }),
  Object.freeze({
    condition: conditionMainPlanetNearby,
    truebranch: Object.freeze([
      Object.freeze({
        condition: conditionPatrolIsOver,
        configuration: configurationSelectRandomTradeStation,
        behaviour: behaviourReconsider,
      }),
    ]),
  }),
  Object.freeze({
    /* No patrol route set up. Make one */
    configuration: configurationSetWaypoint,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
]);

/** `templateWitchspaceJumpInbound()` (`:6417-6437`): jump on the inbound route, else sun-skim. */
const WITCHSPACE_JUMP_INBOUND: PriorityList = Object.freeze([
  Object.freeze({
    label: "Jump inbound",
    preconfiguration: configurationSelectWitchspaceDestinationInbound,
    condition: conditionCanWitchspaceOnRoute,
    behaviour: behaviourEnterWitchspace,
    reconsider: 20,
  }),
  Object.freeze({
    condition: conditionReadyToSunskim,
    configuration: configurationSetDestinationToSunskimEnd,
    behaviour: behaviourSunskim,
    reconsider: 20,
  }),
  Object.freeze({
    condition: conditionSunskimPossible,
    configuration: configurationSetDestinationToSunskimStart,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
]);

/** `templateWitchspaceJumpOutbound()` (`:6443-6466`): jump on route, else sun-skim. */
const WITCHSPACE_JUMP_OUTBOUND: PriorityList = Object.freeze([
  Object.freeze({
    label: "Jump outbound",
    preconfiguration: configurationSelectWitchspaceDestinationOutbound,
    condition: conditionCanWitchspaceOnRoute,
    behaviour: behaviourEnterWitchspace,
    reconsider: 20,
  }),
  Object.freeze({
    condition: conditionReadyToSunskim,
    configuration: configurationSetDestinationToSunskimEnd,
    behaviour: behaviourSunskim,
    reconsider: 20,
  }),
  Object.freeze({
    condition: conditionSunskimPossible,
    configuration: configurationSetDestinationToSunskimStart,
    behaviour: behaviourApproachDestination,
    reconsider: 30,
  }),
]);

/**
 * The templates by Oolite name (the reachability guard of plan 23-25 reads
 * the keys), frozen: the trader tree's, the pirate trees' (plan 23.1-15
 * builds them) and the hunting mission of the police and hunter trees (plan
 * 25-10).
 */
export const TEMPLATES = Object.freeze({
  templateLeadHuntingMission: LEAD_HUNTING_MISSION,
  templateLeadPirateMission: LEAD_PIRATE_MISSION,
  templateReturnToBase: RETURN_TO_BASE,
  templateReturnToBaseOrPlanet: RETURN_TO_BASE_OR_PLANET,
  templateWitchspaceJumpAnywhere: WITCHSPACE_JUMP_ANYWHERE,
  templateWitchspaceJumpInbound: WITCHSPACE_JUMP_INBOUND,
  templateWitchspaceJumpOutbound: WITCHSPACE_JUMP_OUTBOUND,
} satisfies Record<string, PriorityList>);
