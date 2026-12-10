// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's comms (Phase 23 D-09, plan 23-15): `communicate`, the
 * `$commsSettings` table and the comms helpers of `oolite-priorityai.js`
 * (pin 7437f22), ported as is.
 *
 * Comms are keys and params, never text (PITFALLS C4 point 6): a message is
 * the compiled comms key its template names (`[oolite-comms-x]` is the key
 * `oolite-comms-x` of the compiled `comms.json`) and a flat record of
 * short strings; the app expands it (plan 23-13). The control broadcasts it
 * (`ShipControl.commsMessage`, `src/sim/world/comms.ts`).
 *
 * Times: `lastCommSent` and `lastCommHeard` are comms-clock ticks (plan
 * 23-08's `comm` entries 0 and 1, written one entry at a time; entry 2,
 * `playerRoleKnown`, is never written here). The comms clock is the view's
 * tick plus its `commsClockStart` (plan 25-19, G-25-2). The windows compare
 * seconds as the JS does with `clock.adjustedSeconds`, here the comms clock
 * over `TICKS_PER_SECOND`. Both times start at 0, as the constructor's
 * (`oolite-priorityai.js:58-59`), and a production view's comms clock starts
 * 60 s in, so a fresh AI is never held back at the start of a world, as in
 * Oolite, whose game clock is far past every window. A reading outside the
 * uint32 `comm` domain is never stored: `writeEntry` refuses it and leaves the
 * entry as it was (src/sim/ai/priority/state.ts:665-669).
 *
 * `$commsAllowed` (`:6680`, `:6725-6733`) is false only while the player is in
 * the witchspace tunnel; Wegolite steps no world then (`stepSim`'s jump-step
 * rule), so no AI can call `communicate` with it false and it is not ported.
 */

import type { EntityId } from "../../world/ids.js";
import { NO_ENTITY, PLAYER_ID } from "../../world/ids.js";
import { TICKS_PER_SECOND } from "../time.js";
import type { AiContext } from "../types.js";
import {
  commsPersonality,
  commsRole,
  lastCommHeard,
  lastCommSent,
  ltcacheEntry,
  primaryAggressor,
  setCommsPersonality,
  setCommsRole,
  setLastCommHeard,
  setLastCommSent,
  setLtcacheEntry,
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
 * The player's comms reference (plan 23-24): the app names the player by this
 * string, so no entity id crosses into the app to be compared (per-world id
 * scope, CONTEXT D-06; `tests/guards/entity-id-scope.test.ts`).
 */
export const PLAYER_COMMS_REF = commsEntityRef(PLAYER_ID);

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

/** The comms clock in ticks: the view's tick plus its `commsClockStart`. */
function commsClock(ctx: AiContext): number {
  return ctx.view.tick + ctx.view.commsClockStart;
}

/** The seconds from `then` (a comms-clock tick) to the comms clock's now. */
function secondsSince(ctx: AiContext, then: number): number {
  return (commsClock(ctx) - then) / TICKS_PER_SECOND;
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
 *   `lastCommSent` becomes the comms clock's now (`:393`), stored as it is.
 *   Every compiled template expands to a non-empty string (`comms.json`
 *   holds no empty string), so Oolite's `message != ""` test (`:390`) always
 *   passes.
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
  setLastCommSent(ctx.ai, commsClock(ctx));
}

/**
 * `noteCommsHeard` (`:452-455`): `lastCommHeard` becomes the comms clock's
 * now, stored as it is. The comms responses call it (`:5034`, `:5665`,
 * `:5777`; plan 23-22).
 */
export function noteCommsHeard(ctx: AiContext): void {
  setLastCommHeard(ctx.ai, commsClock(ctx));
}

/** JS truthiness of the match chance: null, 0 and NaN mean none. */
function matchChance(value: number | null): number | null {
  return value === null || value === 0 || Number.isNaN(value) ? null : value;
}

/**
 * `setCommunicationsRole(role)` (`:478-555`). `personalityMatchesLeader` is
 * the role script's `oolite_personalityMatchesLeader` parameter, which every
 * role script sets just before this call and nothing else reads (the pirate
 * scripts' 0.9 and 0.95; null for a script that sets none, such as the
 * trader's): a tree constant, passed here rather than stored.
 *
 * - The role is set (`:480`).
 * - When the personality is "generic" or not one the role lists
 *   (`:485-487`):
 *   - with a match chance, one draw at `:492`; under it, a grouped ship whose
 *     live leader is another started priority ship with the same comms role
 *     and a personality other than "generic" takes that personality and
 *     returns (`:494-510`; the leader read through `sharedParam(leader,
 *     "crp")`, D-23);
 *   - the role's only personality is taken (`:513-516`). The table lists at
 *     most one per role, so the `entityPersonality` pick of `:518-535` is out
 *     of reach (a test pins it) and the first is taken;
 *   - a group leader with a match chance draws once at `:543` for every other
 *     ship of its group, last first (`:538-544`), and writes its personality
 *     to each started priority follower with the same comms role through
 *     `writeShared(..., "crp", "personality", ...)`, field by field (D-16,
 *     D-23).
 */
export function setCommunicationsRole(
  ctx: AiContext,
  role: string,
  personalityMatchesLeader: number | null,
): void {
  setCommsRole(ctx.ai, role);
  const cps = communicationPersonalities(role);
  const current = commsPersonality(ctx.ai);
  if (current !== GENERIC && cps.includes(current)) return;
  const pmatch = matchChance(personalityMatchesLeader);
  const groupId = ctx.view.ship(ctx.self)?.groupId ?? NO_ENTITY;
  const leader =
    groupId === NO_ENTITY ? NO_ENTITY : ctx.view.groupLeader(groupId);
  if (pmatch !== null && ctx.random() < pmatch && groupId !== NO_ENTITY) {
    if (leader !== NO_ENTITY && leader !== ctx.self) {
      const comms = ctx.view.sharedParam(leader, "crp");
      if (
        comms !== undefined &&
        comms.role === role &&
        comms.personality !== GENERIC
      ) {
        setCommsPersonality(ctx.ai, comms.personality);
        return;
      }
    }
  }
  const first = cps[0];
  if (first !== undefined) setCommsPersonality(ctx.ai, first);
  if (pmatch === null || groupId === NO_ENTITY || leader !== ctx.self) return;
  const ships = ctx.view.groupMembers(groupId);
  for (let i = ships.length - 1; i >= 0; i -= 1) {
    const follower = ships[i];
    if (follower === undefined || follower === ctx.self) continue;
    if (!(ctx.random() < pmatch)) continue;
    const comms = ctx.view.sharedParam(follower, "crp");
    if (comms === undefined || comms.role !== role) continue;
    ctx.ctl.writeShared(
      ctx.self,
      follower,
      "crp",
      "personality",
      commsPersonality(ctx.ai),
    );
  }
}

/** The scan classes `broadcastAttackMessage` calls inanimate (`:666`). */
const INANIMATE_SCAN_CLASSES: readonly string[] = Object.freeze([
  "CLASS_ROCK",
  "CLASS_CARGO",
  "CLASS_BUOY",
  "CLASS_MISSILE",
  "CLASS_MINE",
]);

/**
 * `broadcastAttackMessage(target, code, priority)` (`:661-671`): the key
 * `oolite_<code>Attack`, with `Thargoid` for a Thargoid target and
 * `Inanimate` for a rock, cargo, buoy, missile or mine, sent through
 * `communicate` with the target as its params. A target that is no body has
 * no scan class and adds nothing (Oolite's callers always pass a target).
 */
export function broadcastAttackMessage(
  ctx: AiContext,
  target: EntityId,
  code: "beginning" | "continuing",
  priority: number,
): void {
  let key = `oolite_${code}Attack`;
  const scan = ctx.view.body(target)?.scanClass;
  if (scan === "CLASS_THARGOID") {
    key += "Thargoid";
  } else if (scan !== undefined && INANIMATE_SCAN_CLASSES.includes(scan)) {
    key += "Inanimate";
  }
  communicate(ctx, key, target, priority);
}

/**
 * The JS `broadcastDistressMessage()` helper (`:674-685`): once per long-term
 * cache period (`oolite_sentDistressMessage` in `__ltcache`), the engine's
 * distress call (`ShipControl.broadcastDistressMessage`, plan 23-35), then,
 * while the primary aggressor is still a valid entity (Oolite's weak
 * `AIPrimaryAggressor`), `oolite_makeDistressCall` naming it at priority 2.
 */
export function broadcastDistressMessage(ctx: AiContext): void {
  if (ltcacheEntry(ctx.ai, "sentDistressMessage") === 1) return;
  setLtcacheEntry(ctx.ai, "sentDistressMessage", 1);
  ctx.ctl.broadcastDistressMessage(ctx.self);
  const aggressor = primaryAggressor(ctx.ai);
  if (aggressor !== NO_ENTITY && ctx.view.isValid(aggressor)) {
    communicate(ctx, "oolite_makeDistressCall", aggressor, 2);
  }
}
