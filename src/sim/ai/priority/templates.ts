// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-list templates the trader tree uses (AI-02; Phase 23 plan
 * 23-23): Oolite's `templateReturnToBase`, `templateWitchspaceJumpAnywhere`
 * and `templateWitchspaceJumpOutbound` (`oolite-priorityai.js:6299-6466`, pin
 * 7437f22) as frozen priority lists.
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
  conditionCanWitchspaceOnRoute,
  conditionCanWitchspaceOut,
  conditionFriendlyStationExists,
  conditionHasSelectedStation,
  conditionMainPlanetNearby,
  conditionReadyToSunskim,
  conditionSelectedStationNearMainPlanet,
  conditionSelectedStationNearby,
  conditionSunskimPossible,
  conditionWormholeNearby,
} from "./conditions-route.js";
import {
  configurationSelectRandomTradeStation,
  configurationSelectWitchspaceDestination,
  configurationSelectWitchspaceDestinationOutbound,
  configurationSetDestinationToMainPlanet,
  configurationSetDestinationToNearestWormhole,
  configurationSetDestinationToSelectedStation,
  configurationSetDestinationToSunskimEnd,
  configurationSetDestinationToSunskimStart,
  configurationSetDestinationToWitchpoint,
  configurationSetSelectedStationForDocking,
} from "./configurations.js";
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
 * the keys), frozen. Only the ones a ported tree uses are here; the pirate
 * templates wait for Phase 23.1 (D-19).
 */
export const TEMPLATES = Object.freeze({
  templateReturnToBase: RETURN_TO_BASE,
  templateWitchspaceJumpAnywhere: WITCHSPACE_JUMP_ANYWHERE,
  templateWitchspaceJumpOutbound: WITCHSPACE_JUMP_OUTBOUND,
} satisfies Record<string, PriorityList>);
