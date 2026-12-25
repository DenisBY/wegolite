// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's handler sets as data (AI-02; Phase 23 plan 23-11):
 * Oolite's `applyHandlers` (`oolite-priorityai.js:255-299`, pin 7437f22) and
 * the handler objects its behaviours build.
 *
 * - **Handler sets.** In Oolite a behaviour builds a handler object (event name
 *   to `responseComponent_*` function) and binds it as the ship's AI script.
 *   Here a behaviour selects a frozen set by id (`applyHandlers` writes the id
 *   to the `hs` slot), and a set maps an event name of `AI_EVENT_NAMES` to a
 *   response id: the `responseComponent_` name without its prefix. The
 *   response functions live in the response table (`ResponseTable`), handed to
 *   the module through `PRIORITY_TABLES.responses` in the composition root
 *   (`src/sim/ai/priority.ts`); plan 23-22 fills it. A registered response id
 *   with no function does nothing.
 * - **Event names.** Oolite's `shipBeingAttacked` is Wegolite's `shipAttacked`
 *   (plan 21-07, `src/sim/ai/types.ts`). `aiAwoken` and `shipDied`, which
 *   `applyHandlers` always adds (`:257-262`), are not events here: the wake is
 *   the module's `think`, and a dead ship gets no event.
 * - **Arguments.** A response receives the arguments the JS handler receives,
 *   in Oolite's order, mapped from the event's `a`, `b`, `n` and `commodity`
 *   (`RESPONSE_ARGUMENTS`, `responseArguments`).
 * - **Engine effects.** Before the response runs, the module applies the
 *   engine-side state Oolite writes at the event's site (`ENGINE_EFFECTS`,
 *   `applyEngineEffect`), through plan 23-08's engine-side accessors, so the
 *   write lands even when the response ignores the event, and on a
 *   priority-built component that has not started.
 *
 * A leaf (round-3 R3-M2): this module imports only the AI types and
 * `./state.js`, never the engine, the trees or the responses, so no import
 * cycle runs through it; the engine imports it for `ENGINE_EFFECTS` and
 * `applyEngineEffect` only.
 */

import type { AiContext, AiEvent, AiEventName } from "../types.js";
import {
  primaryAggressor,
  removeDefenseTarget,
  setFoundTarget,
  setPrimaryAggressor,
  writeSlot,
} from "./state.js";

/**
 * The response ids the handler sets name: Oolite's `responseComponent_*`
 * names without the prefix (`oolite-priorityai.js:4888-4945`). A closed list,
 * appended only; plan 23-22 ports the functions (`./responses.ts`). The
 * kill-notification response of `responsesAddStandard` (`:4905`) is listed
 * under its response id, which is not the event's name; its set entry lives
 * in `./responses.ts` (`STANDARD_KILL_ENTRY`) and the composition root
 * spreads it into the sets (D-17).
 */
export const RESPONSE_IDS = [
  "standard_approachingPlanetSurface",
  "standard_cargoDumpedNearby",
  "standard_cascadeWeaponDetected",
  "standard_commsMessageReceived",
  "standard_distressMessageReceived",
  "standard_escortAccepted",
  "standard_helpRequestReceived",
  "standard_offenceCommittedNearby",
  "standard_shipAcceptedEscort",
  "standard_shipAttackedOther",
  "standard_shipAttackedWithMissile",
  "standard_shipAttackerDistracted",
  "standard_shipBeingAttacked",
  "standard_shipBeingAttackedUnsuccessfully",
  "standard_shipFiredMissile",
  "standard_shipLaunchedEscapePod",
  "standard_shipLaunchedFromStation",
  "standard_shipWillEnterWormhole",
  "standard_wormholeSuggested",
  "standard_shipTargetLost",
  "standard_playerWillEnterWitchspace",
  "standard_shipAchievedDesiredRange",
  "standard_shipWitchspaceBlocked",
  "trackPlayer_playerWillEnterWitchspace",
  "docking_stationWithdrewDockingClearance",
  "docking_shipAchievedDesiredRange",
  "docking_shipAIFrustrated",
  "escort_helpRequestReceived",
  "escort_escortDock",
  "scooping_shipAchievedDesiredRange",
  "scooping_shipScoopedFuel",
  // Plan 23-22: the witchspace-pursuit branch's target loss (`:4920`), which
  // no ported set uses (only the assassin AI sets the flag).
  "expectWitchspace_shipTargetLost",
  // Plan 23-22, D-17: the kill notification's response (:4905, :5544).
  "standard_shipKilledOther",
  // Plan 24-15: the salvage behaviour's own handler (:2886, :5602).
  "standard_shipScoopedOther",
  // Plan 35-09: the missile's own (:5663-5770).
  "missile_commsMessageReceived",
  // Plan 35-12 (:5669).
  "missile_shipHitByECM",
  "missile_shipTargetLost",
  "missile_shipAchievedDesiredRange",
] as const;
export type ResponseId = (typeof RESPONSE_IDS)[number];

/** One handler set: at most one response id per event name. */
export type HandlerSet = Readonly<Partial<Record<AiEventName, ResponseId>>>;

/** The argument a JS handler receives: an entity id, a number, a commodity key or null. */
export type ResponseArgument = number | string | null;

/** A response: Oolite's `responseComponent_*` over the actor's context. */
export type PriorityResponse = (
  ctx: AiContext,
  args: readonly ResponseArgument[],
) => void;

/** The response table by id (filled by plan 23-22 in the composition root). */
export type ResponseTable = Readonly<
  Partial<Record<ResponseId, PriorityResponse>>
>;

/**
 * `responsesAddStandard` (`:4888-4924`), the branch without
 * `oolite_flag_witchspacePursuit` (`:4912-4916`): no trader or escort sets the
 * flag (only `oolite-assassinAI.js:48`), so its other branch (`:4917-4921`)
 * waits for the plan that ports that role. The kill-notification entry
 * (`:4905`) is left out of every set here: the composition root
 * (`src/sim/ai/priority.ts`) spreads plan 23-22's `STANDARD_KILL_ENTRY` into
 * each set of `STANDARD_SET_IDS` (D-17).
 */
const STANDARD: HandlerSet = Object.freeze({
  approachingPlanetSurface: "standard_approachingPlanetSurface", // :4890
  cargoDumpedNearby: "standard_cargoDumpedNearby", // :4891
  cascadeWeaponDetected: "standard_cascadeWeaponDetected", // :4892
  commsMessageReceived: "standard_commsMessageReceived", // :4893
  distressMessageReceived: "standard_distressMessageReceived", // :4894
  escortAccepted: "standard_escortAccepted", // :4895
  helpRequestReceived: "standard_helpRequestReceived", // :4896
  offenceCommittedNearby: "standard_offenceCommittedNearby", // :4897
  shipAcceptedEscort: "standard_shipAcceptedEscort", // :4898
  shipAttackedOther: "standard_shipAttackedOther", // :4899
  shipAttackedWithMissile: "standard_shipAttackedWithMissile", // :4900
  shipAttackerDistracted: "standard_shipAttackerDistracted", // :4901
  shipAttacked: "standard_shipBeingAttacked", // :4902 (shipBeingAttacked)
  shipBeingAttackedUnsuccessfully: "standard_shipBeingAttackedUnsuccessfully", // :4903
  shipFiredMissile: "standard_shipFiredMissile", // :4904
  shipLaunchedEscapePod: "standard_shipLaunchedEscapePod", // :4906
  shipLaunchedFromStation: "standard_shipLaunchedFromStation", // :4907
  shipWillEnterWormhole: "standard_shipWillEnterWormhole", // :4908
  wormholeSuggested: "standard_wormholeSuggested", // :4909
  shipTargetLost: "standard_shipTargetLost", // :4914
  playerWillEnterWitchspace: "standard_playerWillEnterWitchspace", // :4915
});

/** `responsesAddDocking` (`:4927-4932`). */
const DOCKING: HandlerSet = Object.freeze({
  stationWithdrewDockingClearance: "docking_stationWithdrewDockingClearance",
  shipAchievedDesiredRange: "docking_shipAchievedDesiredRange",
  shipAIFrustrated: "docking_shipAIFrustrated",
});

/** `responsesAddEscort` (`:4935-4939`), overriding the standard help request. */
const ESCORT: HandlerSet = Object.freeze({
  helpRequestReceived: "escort_helpRequestReceived",
  escortDock: "escort_escortDock",
});

/** `responsesAddScooping` (`:4942-4946`). */
const SCOOPING: HandlerSet = Object.freeze({
  shipAchievedDesiredRange: "scooping_shipAchievedDesiredRange",
  shipScoopedFuel: "scooping_shipScoopedFuel",
});

/**
 * Every set composed with `responsesAddStandard`, by id: the additions a
 * behaviour makes after it, in Oolite's order (later entries win, as a later
 * assignment does in the JS object). One composition step builds both
 * `HANDLER_SETS` and `STANDARD_SET_IDS`, so a set added here lands in both.
 */
const STANDARD_COMPOSED = {
  /**
   * `responsesAddStandard` alone: `behaviourDestroyCurrentTarget`
   * (`:2899-2903`, also through `behaviourCommenceAttackOnCurrentTarget`),
   * `behaviourFleeCombat` (`:3163-3167`, also through
   * `behaviourPayOffPirates`, `:3455-3458`), `behaviourOfferToEscort`
   * (`:3432-3436`), `behaviourReconsider` (`:3465-3469`) and
   * `behaviourRepelCurrentTarget` (`:3490-3494`).
   */
  standard: [],
  /**
   * `behaviourApproachDestination` (`:2727-2733`), also through
   * `behaviourLeaveVicinityOfDestination` (`:3398-3405`) and
   * `behaviourLeaveVicinityOfTarget` (`:3407-3420`).
   */
  approachDestination: [
    Object.freeze({
      shipAchievedDesiredRange: "standard_shipAchievedDesiredRange",
    } satisfies HandlerSet),
  ],
  /** `behaviourDockWithStation` (`:2953-2960`): standard, then docking. */
  docking: [DOCKING],
  /**
   * `behaviourEscortMothership` (`:3130-3140`) and
   * `behaviourRejoinMothership` (`:3476-3481`): standard, then escort.
   */
  escort: [ESCORT],
  /**
   * `behaviourEnterWitchspace` while it holds a wormhole (`:3033-3041`) or
   * has no destination (`:3044-3051`): the player-tracking witchspace
   * response replaces the standard one.
   */
  witchspaceTrackPlayer: [
    Object.freeze({
      playerWillEnterWitchspace: "trackPlayer_playerWillEnterWitchspace",
    } satisfies HandlerSet),
  ],
  /** `behaviourEnterWitchspace` with a destination (`:3053-3057`). */
  witchspaceJump: [
    Object.freeze({
      shipWitchspaceBlocked: "standard_shipWitchspaceBlocked",
    } satisfies HandlerSet),
  ],
  /** `behaviourSunskim` (`:3705-3710`): standard, then scooping. */
  sunskim: [SCOOPING],
  /** `behaviourCollectSalvage` (`:2882-2887`). */
  collectSalvage: [
    Object.freeze({
      shipScoopedOther: "standard_shipScoopedOther",
    } satisfies HandlerSet),
  ],
} as const satisfies Readonly<Record<string, readonly HandlerSet[]>>;

/** The id of a set composed with `responsesAddStandard`. */
type StandardSetId = keyof typeof STANDARD_COMPOSED;

/** The id of a handler set. */
export type HandlerSetId = StandardSetId | "missile";

/**
 * `responsesAddMissile` (`:4965-4971`) alone: the one set without the standard
 * responses, so no message of another ship steers a missile. Nothing cloaks
 * here (`:4968`).
 */
const MISSILE: HandlerSet = Object.freeze({
  commsMessageReceived: "missile_commsMessageReceived", // :4966
  shipHitByECM: "missile_shipHitByECM", // :4967
  shipTargetLost: "missile_shipTargetLost", // :4969
  shipAchievedDesiredRange: "missile_shipAchievedDesiredRange", // :4970
});

function composeStandard(additions: readonly HandlerSet[]): HandlerSet {
  return Object.freeze(
    additions.reduce<HandlerSet>(
      (set, added) => ({ ...set, ...added }),
      STANDARD,
    ),
  );
}

/** The handler sets by id, the id a ship stores in `params.hs`. */
export const HANDLER_SETS: Readonly<Record<HandlerSetId, HandlerSet>> =
  Object.freeze({
    standard: composeStandard(STANDARD_COMPOSED.standard),
    approachDestination: composeStandard(STANDARD_COMPOSED.approachDestination),
    docking: composeStandard(STANDARD_COMPOSED.docking),
    escort: composeStandard(STANDARD_COMPOSED.escort),
    witchspaceTrackPlayer: composeStandard(
      STANDARD_COMPOSED.witchspaceTrackPlayer,
    ),
    witchspaceJump: composeStandard(STANDARD_COMPOSED.witchspaceJump),
    sunskim: composeStandard(STANDARD_COMPOSED.sunskim),
    collectSalvage: composeStandard(STANDARD_COMPOSED.collectSalvage),
    missile: MISSILE,
  });

/**
 * The ids of every set composed with `responsesAddStandard` (round-4 R4-M2),
 * each once, in composition order: exactly the sets that map `shipAttacked`
 * (Oolite's `shipBeingAttacked`) to `standard_shipBeingAttacked`, because no
 * behaviour reassigns it after the standard responses (`:4902`). Plan 23-22
 * spreads the kill-notification entry (`:4905`) into each of them.
 */
export const STANDARD_SET_IDS: readonly HandlerSetId[] = Object.freeze(
  Object.keys(STANDARD_COMPOSED).filter(isStandardSetId),
);

function isStandardSetId(id: string): id is StandardSetId {
  return Object.hasOwn(STANDARD_COMPOSED, id);
}

/**
 * Oolite's `applyHandlers` (`:255-299`): the actor's active handler set
 * becomes `setId`. It writes `hs` and nothing else. An id that names no set
 * (or that the `hs` slot cannot hold) leaves no event handled, as Oolite's
 * empty handler object does.
 */
export function applyHandlers(ctx: AiContext, setId: string): void {
  writeSlot(ctx.ai.params, "hs", setId);
}

/** Where a JS handler argument comes from: an event field. */
type ArgumentSource = "a" | "b" | "n" | "commodity";

/**
 * The JS handler's arguments, in order, by event name, where they differ from
 * the default (`a`, `b`, `n` in that order, an absent field passing null):
 *
 * - `commsMessageReceived(message, sender)`: `ShipEntity.m:12409-12413`
 *   passes the message text, then the sender; the message travels in `n`
 *   (plan 23-15), the sender in `a`.
 * - `helpRequestReceived(ally, enemy)`: `ShipEntityAI.m:315-348`, the
 *   requester in `a`, its target in `b`.
 * - `shipScoopedOther(other)`: `ShipEntity.m:11351` passes the pod, of which
 *   the handler reads only `other.commodity`. The pod has left the world at
 *   delivery, so the response receives that key, null for an empty pod.
 * - `shipTargetLost(target)`: `ShipEntity.m:8774-8797` passes the lost target
 *   only while it is still valid (`a`, absent otherwise, so null); the lost
 *   id in `b` is engine-side only (`ENGINE_EFFECTS`).
 */
export const RESPONSE_ARGUMENTS: Readonly<
  Partial<Record<AiEventName, readonly ArgumentSource[]>>
> = Object.freeze({
  commsMessageReceived: Object.freeze(["n", "a"] as const),
  helpRequestReceived: Object.freeze(["a", "b"] as const),
  shipScoopedOther: Object.freeze(["commodity"] as const),
  shipTargetLost: Object.freeze(["a"] as const),
});

const DEFAULT_ARGUMENTS: readonly ArgumentSource[] = Object.freeze([
  "a",
  "b",
  "n",
]);

/** The arguments a response receives for `event`, in Oolite's order. */
export function responseArguments(event: AiEvent): ResponseArgument[] {
  const sources = Object.hasOwn(RESPONSE_ARGUMENTS, event.name)
    ? (RESPONSE_ARGUMENTS[event.name] ?? DEFAULT_ARGUMENTS)
    : DEFAULT_ARGUMENTS;
  return sources.map((source) => event[source] ?? null);
}

/** The closed set of engine-side writes an event makes at its site. */
export type EngineEffect =
  | "aggressorAndFoundTargetFromA"
  | "foundTargetFromB"
  | "foundTargetFromA"
  | "noteLostTarget";

/**
 * The engine-side state Oolite writes where it raises the event, before the
 * script handler (review round 1), applied to the recipient's own engine
 * slots at delivery, before the response. No kill notification has a row
 * (round-2 R2-H1): the victim is dead, and every reader of the defense targets
 * skips ids that are no longer live (plan 23-08).
 *
 * - `shipAttacked(a)`: the primary aggressor and the found target become `a`
 *   (`ShipEntity.m:11474-11475`).
 * - `shipBeingAttackedUnsuccessfully(a)`: the same (`ShipEntity.m:10231-10232`,
 *   `:10447-10448`).
 * - `helpRequestReceived(a, b)`: the found target becomes `b`
 *   (`ShipEntityAI.m:326`, `:333`, `:342`).
 * - `shipWitchspaceBlocked(a)`: the found target becomes `a`
 *   (`ShipEntityAI.m:2423`).
 * - `offenceCommittedNearby(a, b)`: the found target becomes the attacker `a`
 *   (`broadcastHitByLaserFrom:`, `ShipEntity.m:12299`; plan 25-11).
 * - `shipTargetLost` with `b`: `noteLostTarget` (`ShipEntity.m:8777-8788`)
 *   removes `b` from the defense targets and clears the primary aggressor when
 *   it is `b`; without `b` (no target was held) it writes nothing.
 */
export const ENGINE_EFFECTS: Readonly<
  Partial<Record<AiEventName, EngineEffect>>
> = Object.freeze({
  shipAttacked: "aggressorAndFoundTargetFromA",
  shipBeingAttackedUnsuccessfully: "aggressorAndFoundTargetFromA",
  helpRequestReceived: "foundTargetFromB",
  shipWitchspaceBlocked: "foundTargetFromA",
  offenceCommittedNearby: "foundTargetFromA",
  shipTargetLost: "noteLostTarget",
});

/**
 * Apply `event`'s engine effect (`ENGINE_EFFECTS`) to the actor's own engine
 * slots, through plan 23-08's engine-side accessors (no-ops on a component
 * that is not priority-built). An event without a row, or without the field
 * its effect reads, writes nothing. Liveness for the defense targets is
 * plan 23-08's one rule, `WorldView.isValid`.
 */
export function applyEngineEffect(ctx: AiContext, event: AiEvent): void {
  if (!Object.hasOwn(ENGINE_EFFECTS, event.name)) return;
  const effect = ENGINE_EFFECTS[event.name];
  const ai = ctx.ai;
  switch (effect) {
    case undefined:
      return;
    case "aggressorAndFoundTargetFromA":
      if (event.a === undefined) return;
      setPrimaryAggressor(ai, event.a);
      setFoundTarget(ai, event.a);
      return;
    case "foundTargetFromB":
      if (event.b !== undefined) setFoundTarget(ai, event.b);
      return;
    case "foundTargetFromA":
      if (event.a !== undefined) setFoundTarget(ai, event.a);
      return;
    case "noteLostTarget": {
      const lost = event.b;
      if (lost === undefined) return;
      removeDefenseTarget(ai, lost, (id) => ctx.view.isValid(id));
      if (primaryAggressor(ai) === lost) setPrimaryAggressor(ai, 0);
      return;
    }
    default: {
      const exhaustive: never = effect;
      return exhaustive;
    }
  }
}
