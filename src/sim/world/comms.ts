// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * NPC comms delivery (Phase 23 D-09, plan 23-15): Oolite's JS
 * `ship.commsMessage(message)` with no target, the generic broadcast the
 * priority AI's `communicate` makes (`oolite-priorityai.js:392`,
 * `OOJSShip.m:2363-2364`), which runs `commsMessage:withUnpilotedOverride:YES`
 * and `broadcastMessage:withUnpilotedOverride:` (`ShipEntity.m:12373-12415`,
 * pin 7437f22).
 *
 * The sim never builds text (PITFALLS C4 point 6): a message is a compiled
 * comms key (`src/content/generated/comms.json`) and its params, and the app
 * expands it (plan 23-13). So the expansion, the planet-description reseed
 * (`:12404-12412`, a `rand()` the sim does not model) and the message colour
 * stay out of here.
 *
 * - The override is `YES`, so the sender's crew is never tested (`:12377`).
 * - `checkScanner` (`:12380`): the sender's powered scan, in its order
 *   (`WorldView.scanner`). Each scanned NPC with an AI gets
 *   `commsMessageReceived` with the sender in `a` (`receiveCommsMessage:from:`,
 *   `:12409-12413`, Oolite's `(message, sender)`; plan 23-11 maps the
 *   handler's arguments to `[n, a]`, and the message, which the sim never
 *   holds, is absent: no priority response reads it, `:5024-5037`). A static
 *   body has no AI and the player is skipped (`![ship isPlayer]`, `:12384`).
 * - The player receives the message when the sender is strictly within
 *   `SCANNER_MAX_RANGE` of it (`:12390`): the sender's message expiry is then
 *   set 6 s ahead (`messageTime = 6.0`, `:12394`, which plan 23-35's distress
 *   gate reads), and, unless the player is docked (`receiveCommsMessage:`
 *   shows only in flight, `PlayerEntity.m:10440-10448`), the message is queued
 *   on `World.playerComms`, which the world step turns into a `commsMessage`
 *   sim event.
 * - No repeat suppression: the `lastRadioMessage` test (`:12332`) belongs to
 *   `sendExpandedMessage:`, the plist path JS comms never take. No cap of
 *   Wegolite's own (D-09).
 *
 * Total: a dead, missing or static sender, a malformed key or malformed params
 * post nothing and change nothing; no function here throws.
 */

import { setMessageExpiryTick } from "../ai/priority/state.js";
import { TICKS_PER_SECOND } from "../ai/time.js";
import type { SimEvent } from "../events.js";
import { SCANNER_MAX_RANGE } from "../flight/torus.js";
import type { Vec3 } from "../math.js";
import type { EntityId } from "./ids.js";
import { MAX_SNAPSHOT_STRING_LENGTH } from "./limits.js";
import type { WorldView } from "./view.js";
import { MAX_PLAYER_COMMS, postAiEvent } from "./world.js";
import type { World } from "./world.js";

/**
 * A comms key: the compiled key pattern of `comms.json`
 * (`src/content/schemas/comms.ts` `COMMS_KEY_PATTERN`), letters, digits, `_`
 * and `-`, starting alphanumeric.
 */
export const COMMS_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** The longest comms key accepted (`MAX_COMMS_KEY_LENGTH` of the schema). */
export const MAX_COMMS_KEY_LENGTH = 96;

/**
 * The most params one message carries. Oolite's templates name at most three
 * (`entityCommsParams`, `oolite-priorityai.js:795-835`) plus a demand size or
 * a destination; eight leaves room without letting a message carry a table.
 */
export const MAX_COMMS_PARAMS = 8;

/** A param name: alphanumeric start, then letters, digits and `_`. */
export const COMMS_PARAM_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_]*$/;

/** The longest param name accepted. */
export const MAX_COMMS_PARAM_NAME_LENGTH = 64;

/** How long the sender's message expiry runs after the player hears it (`:12394`). */
export const COMMS_MESSAGE_TICKS = 6 * TICKS_PER_SECOND;

const SCANNER_RANGE2 = SCANNER_MAX_RANGE * SCANNER_MAX_RANGE;

/** Whether `key` is a comms key the app can look up. */
export function isCommsKey(key: unknown): key is string {
  return (
    typeof key === "string" &&
    key.length <= MAX_COMMS_KEY_LENGTH &&
    COMMS_KEY_PATTERN.test(key)
  );
}

/**
 * `params` as a frozen flat record of short strings, or undefined when it is
 * not one: a plain object of at most `MAX_COMMS_PARAMS` own string entries,
 * each name a `COMMS_PARAM_NAME_PATTERN` of at most
 * `MAX_COMMS_PARAM_NAME_LENGTH`, each value at most
 * `MAX_SNAPSHOT_STRING_LENGTH` characters. The copy holds nothing the caller
 * can change later.
 */
export function commsParamsOf(
  params: unknown,
): Readonly<Record<string, string>> | undefined {
  if (typeof params !== "object" || params === null) return undefined;
  if (Array.isArray(params)) return undefined;
  const proto: unknown = Object.getPrototypeOf(params);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const entries = Object.entries(params);
  if (entries.length > MAX_COMMS_PARAMS) return undefined;
  const copy: [string, string][] = [];
  for (const [name, value] of entries) {
    if (
      name.length > MAX_COMMS_PARAM_NAME_LENGTH ||
      !COMMS_PARAM_NAME_PATTERN.test(name) ||
      typeof value !== "string" ||
      value.length > MAX_SNAPSHOT_STRING_LENGTH
    ) {
      return undefined;
    }
    copy.push([name, value]);
  }
  return Object.freeze(Object.fromEntries(copy));
}

function distanceSquared(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Broadcast comms `key` with `params` from the live dynamic entity `sender`
 * at `tick`, read through `view` (the sender's own view, so the scan is the
 * one its think sees). See the module comment for the rules. A key or params
 * outside the accepted domain, or a sender that is not a live dynamic entity,
 * does nothing.
 */
export function broadcastComms(
  world: World,
  view: WorldView,
  sender: EntityId,
  key: unknown,
  params: unknown,
  tick: number,
): void {
  const self = world.store.get(sender);
  if (self === undefined || !isCommsKey(key)) return;
  const copy = commsParamsOf(params);
  if (copy === undefined) return;
  for (const id of view.scanner(sender)) {
    if (id === view.playerId) continue;
    const recipient = world.store.get(id);
    if (recipient === undefined || recipient.ai === null) continue;
    postAiEvent(world, { to: id, name: "commsMessageReceived", a: sender });
  }
  const player = view.body(view.playerId);
  if (player === undefined) return;
  if (!(distanceSquared(self.position, player.position) < SCANNER_RANGE2)) {
    return;
  }
  if (self.ai !== null)
    setMessageExpiryTick(self.ai, tick + COMMS_MESSAGE_TICKS);
  // The player's alert condition reads 0 exactly when it is docked
  // (`PlayerEntity.m:5117-5137`, `NpcStepFacts.playerAlert`); the world is
  // not stepped while docked (`stepSim`), so only a direct call meets it.
  if (view.alertCondition(view.playerId) === 0) return;
  if (world.playerComms.length >= MAX_PLAYER_COMMS) return;
  world.playerComms.push({ from: sender, key, params: copy });
}

/**
 * Move the queued player comms into `events` as `commsMessage` sim events,
 * in posting order, and empty the queue (`stepWorld`, `drainAiEventsNow`).
 */
export function flushPlayerComms(world: World, events: SimEvent[]): void {
  if (world.playerComms.length === 0) return;
  for (const message of world.playerComms) {
    events.push({
      kind: "commsMessage",
      from: message.from,
      key: message.key,
      params: message.params,
    });
  }
  world.playerComms = [];
}
