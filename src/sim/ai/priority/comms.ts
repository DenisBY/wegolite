// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's comms (Phase 23 D-09, plan 23-15): `communicate`, the
 * `$commsSettings` table and the comms helpers of `oolite-priorityai.js`
 * (pin 7437f22), ported as is.
 *
 * Comms are keys and params, never text (PITFALLS C4 point 6): a message is
 * the compiled comms key its template names (`[oolite-comms-x]` is the key
 * `oolite-comms-x` of `src/content/generated/comms.json`) and a flat record of
 * short strings; the app expands it (plan 23-13). The control broadcasts it
 * (`ShipControl.commsMessage`, `src/sim/world/comms.ts`).
 *
 * Times: `lastCommSent` and `lastCommHeard` are ticks (plan 23-08's `comm`
 * entries 0 and 1, written one entry at a time; entry 2, `playerRoleKnown`, is
 * never written here). The windows compare seconds as the JS does with
 * `clock.adjustedSeconds`, here `tick / TICKS_PER_SECOND`.
 *
 * `$commsAllowed` (`:6680`, `:6725-6733`) is false only while the player is in
 * the witchspace tunnel; Wegolite steps no world then (`stepSim`'s jump-step
 * rule), so no AI can call `communicate` with it false and it is not ported.
 */

import type { EntityId } from "../../world/ids.js";
import { NO_ENTITY } from "../../world/ids.js";
import { TICKS_PER_SECOND } from "../time.js";
import type { AiContext } from "../types.js";
import {
  commsPersonality,
  commsRole,
  lastCommHeard,
  lastCommSent,
  setLastCommSent,
} from "./state.js";

/** A message's params: param name to a short string (never expanded text). */
export type CommsParams = Readonly<Record<string, string>>;

/** One personality's comms: an Oolite comms key to the compiled key its template names. */
type CommsKeys = Readonly<Record<string, string>>;

/** One role's personalities, in Oolite's insertion order (`Object.keys`, `:6786`). */
type CommsPersonalities = Readonly<Record<string, CommsKeys>>;

/**
 * `$commsSettings` as `startUp` defines it (`oolite-priorityai.js:6674-6719`):
 * role, then personality, then the comms key, holding the compiled key each
 * template `[key]` names. Data, frozen; no OXP adds to it (PROJECT.md: no OXP
 * support). `_thargoid`'s `thargoid_curses` is not compiled into `comms.json`
 * (Thargoids are out of scope), so the app shows nothing for it.
 */
export const COMMS_SETTINGS: Readonly<Record<string, CommsPersonalities>> =
  Object.freeze({
    generic: Object.freeze({
      generic: Object.freeze({
        oolite_thanksForHelp: "oolite-comms-thanksForHelp", // :6685
        oolite_surrender: "oolite-comms-surrender", // :6686
      }),
    }),
    trader: Object.freeze({
      generic: Object.freeze({
        oolite_agreeingToDumpCargo: "oolite-comms-acceptPirateDemand", // :6691
        oolite_makeDistressCall: "oolite-comms-makeDistressCall", // :6692
      }),
    }),
    police: Object.freeze({
      generic: Object.freeze({
        oolite_thanksForHelp: "oolite-comms-police-thanksForHelp", // :6697
        oolite_markForFines: "oolite-comms-markForFines", // :6698
        oolite_distressResponseAggressor:
          "oolite-comms-distressResponseAggressor", // :6699
        oolite_offenceDetected: "oolite-comms-offenceDetected", // :6700
      }),
    }),
    pirate: Object.freeze({
      generic: Object.freeze({
        oolite_makePirateDemand: "oolite-comms-makePirateDemand", // :6705
      }),
    }),
    assassin: Object.freeze({
      generic: Object.freeze({
        oolite_beginningFight: "oolite-comms-contractAttack", // :6710
      }),
    }),
    _thargoid: Object.freeze({
      thargoid: Object.freeze({
        oolite_continuingAttack: "thargoid_curses", // :6715
      }),
    }),
  });

const GENERIC = "generic";

/** `$commsSettings[role][personality][key]`, own properties only; "" when absent. */
function setting(role: string, personality: string, key: string): string {
  if (!Object.hasOwn(COMMS_SETTINGS, role)) return "";
  const personalities = COMMS_SETTINGS[role];
  if (
    personalities === undefined ||
    !Object.hasOwn(personalities, personality)
  ) {
    return "";
  }
  const keys = personalities[personality];
  if (keys === undefined || !Object.hasOwn(keys, key)) return "";
  return keys[key] ?? "";
}

/**
 * `_getCommunication` (`:6746-6775`): the compiled key for `key`, searched from
 * the most specific to the least, role and personality, then `generic` and
 * the personality, the role and `generic`, then `generic` and `generic`; a
 * role or personality starting with `_` never falls back to `generic`. ""
 * when none is set.
 */
export function getCommunication(
  role: string,
  personality: string,
  key: string,
): string {
  const exact = setting(role, personality, key);
  if (exact !== "") return exact;
  const roleFalls = !role.startsWith("_");
  const personalityFalls = !personality.startsWith("_");
  if (roleFalls) {
    const found = setting(GENERIC, personality, key);
    if (found !== "") return found;
  }
  if (personalityFalls) {
    const found = setting(role, GENERIC, key);
    if (found !== "") return found;
  }
  if (roleFalls && personalityFalls) {
    return setting(GENERIC, GENERIC, key);
  }
  return "";
}

/**
 * `_getCommunicationPersonalities` (`:6778-6788`): the personalities of
 * `role` in the table's order, empty for an unknown role.
 */
export function communicationPersonalities(role: string): readonly string[] {
  if (!Object.hasOwn(COMMS_SETTINGS, role)) return [];
  return Object.keys(COMMS_SETTINGS[role] ?? {});
}

/** The param names `entityCommsParams` gives (`:795-835`). */
export const COMMS_ENTITY_PARAM_NAMES = Object.freeze([
  "oolite_entityClass",
  "oolite_entityName",
  "oolite_entityCrew",
] as const);

/**
 * The reference a comms param holds for an entity: `#` and its id. The sim
 * holds no names (the class, the display or unique name, the crew name and
 * the commander's name are content and save data the app owns), so each
 * entity param holds this reference and the app resolves it within the tick
 * the event belongs to (per-world id scope, CONTEXT D-06).
 */
export function commsEntityRef(id: EntityId): string {
  return `#${String(id)}`;
}

/**
 * `entityCommsParams(entity)` (`:795-835`): the standard params of an entity,
 * `oolite_entityClass`, `oolite_entityName` and `oolite_entityCrew`, each the
 * entity's reference (`commsEntityRef`); the app picks the class, the name or
 * the crew name by the param's name. A ship (any body but the planet and the
 * sun, Oolite's `isShip`) or a named body (the planet and the sun, `:829-833`)
 * gets all three; no entity gets none.
 */
export function entityCommsParams(
  ctx: AiContext,
  entity: EntityId,
): CommsParams {
  if (entity === NO_ENTITY || ctx.view.body(entity) === undefined) {
    return Object.freeze({});
  }
  const ref = commsEntityRef(entity);
  return Object.freeze({
    oolite_entityClass: ref,
    oolite_entityName: ref,
    oolite_entityCrew: ref,
  });
}

/** Whether `entity` is Oolite's `isShip`: any body but the planet and the sun. */
function isShipBody(ctx: AiContext, entity: EntityId): boolean {
  const kind = ctx.view.body(entity)?.kind;
  return kind !== undefined && kind !== "planet" && kind !== "sun";
}

/** The seconds from `then` (a tick) to the view's tick. */
function secondsSince(ctx: AiContext, then: number): number {
  return (ctx.view.tick - then) / TICKS_PER_SECOND;
}

/**
 * `communicate(key, params, priority)` (`:339-403`).
 *
 * - The windows: priority 2 sends nothing within 10 s of the last send;
 *   priority 3 nothing within 10 s of a send or a receive; priority 4 (and
 *   any higher) nothing within 60 s of either; priority 1 or less is never
 *   held back.
 * - The template is `getCommunication(commsRole, commsPersonality, key)`; an
 *   empty one sends nothing and leaves `lastCommSent` as it was.
 * - `params` is an entity (converted by `entityCommsParams` when it is a
 *   ship, else no params, as `expandDescription` gets a non-ship) or a
 *   params record.
 * - Otherwise the message goes out (`ctl.commsMessage`, `:392`) and
 *   `lastCommSent` becomes now (`:393`). Every compiled template expands to a
 *   non-empty string (`comms.json` holds no empty string), so Oolite's
 *   `message != ""` test (`:390`) always passes.
 */
export function communicate(
  ctx: AiContext,
  key: string,
  params: CommsParams | EntityId,
  priority: number,
): void {
  if (priority > 1) {
    const send = secondsSince(ctx, lastCommSent(ctx.ai));
    if (priority === 2) {
      if (send < 10) return;
    } else {
      const recv = secondsSince(ctx, lastCommHeard(ctx.ai));
      if (priority === 3) {
        if (recv < 10 || send < 10) return;
      } else if (recv < 60 || send < 60) {
        return;
      }
    }
  }
  const template = getCommunication(
    commsRole(ctx.ai),
    commsPersonality(ctx.ai),
    key,
  );
  if (template === "") return;
  let values: CommsParams;
  if (typeof params === "number") {
    values = isShipBody(ctx, params)
      ? entityCommsParams(ctx, params)
      : Object.freeze({});
  } else {
    values = params;
  }
  ctx.ctl.commsMessage(ctx.self, template, values);
  setLastCommSent(ctx.ai, ctx.view.tick);
}

// RED scaffolding (plan 23-15 Task 2): signatures only, ported in GREEN.

/** `noteCommsHeard` (`:452-455`). */
export function noteCommsHeard(_ctx: AiContext): void {
  return;
}

/** `setCommunicationsRole(role)` (`:478-555`). */
export function setCommunicationsRole(
  _ctx: AiContext,
  _role: string,
  _personalityMatchesLeader: number | null,
): void {
  return;
}

/** `broadcastAttackMessage(target, code, priority)` (`:661-671`). */
export function broadcastAttackMessage(
  _ctx: AiContext,
  _target: EntityId,
  _code: "beginning" | "continuing",
  _priority: number,
): void {
  return;
}

/** `broadcastDistressMessage()` (`:674-685`). */
export function broadcastDistressMessage(_ctx: AiContext): void {
  return;
}
