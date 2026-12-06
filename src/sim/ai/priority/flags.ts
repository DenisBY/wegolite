// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The tree constants of the priority AI (Phase 23, RESEARCH Pattern 1; plan
 * 23-12): the `oolite_flag_*` parameters and `oolite_friendlyRoles` a role
 * script sets once in its `aiStarted` (`oolite-traderAI.js:33-61`,
 * `oolite-escortAI.js:34-35`, pin 7437f22) and never changes. They are a
 * property of the tree, not per-ship state, so no params key holds them: a
 * condition finds them through the tree id its component names
 * (`params.tree`).
 *
 * The table is frozen data keyed by tree id. It imports nothing but the
 * state accessors, so every port module can read it and the tree modules
 * (plans 23-23 and 23-33), which import the ports, never form a cycle with it.
 * A tree id the table does not list has no flags and no friendly roles,
 * Oolite's `getParameter` answer for a parameter never set (`null`).
 */

import type { AiContext } from "../types.js";
import { readSlot } from "./state.js";

/**
 * The `oolite_flag_*` names, without the prefix: the ones the trader, escort
 * and pirate scripts set, and (plan 23-22) the ones the standard response
 * components read that only other role scripts set (`allowPlanetaryLanding`,
 * `listenForDistressCall`, `markOffenders`, `patrolStation`,
 * `selfDestructAbandonedShip`), which no tree here sets, so a response reads
 * them false.
 */
export const TREE_FLAG_NAMES = Object.freeze([
  "allowPlanetaryLanding",
  "listenForDistressCall",
  "markOffenders",
  "patrolStation",
  "selfDestructAbandonedShip",
  "continueUnlikelyPursuits",
  "escortsCoverRetreat",
  "fightsNearHostileStations",
  "fleesPreemptively",
  "noDockingUntilDestination",
  "noSpecialThargoidReaction",
  "scanIgnoresUnpowered",
  "sendsDistressCalls",
  "surrendersEarly",
  "surrendersLate",
  "watchForCargo",
] as const);

export type TreeFlag = (typeof TREE_FLAG_NAMES)[number];

/** One tree's constants. */
export interface TreeConstants {
  /** The flags the role script sets to true. */
  readonly flags: readonly TreeFlag[];
  /** `oolite_friendlyRoles` (role categories), null when the script sets none. */
  readonly friendlyRoles: readonly string[] | null;
  /**
   * `oolite_personalityMatchesLeader`, the chance a group member takes its
   * leader's comms personality (`oolite-priorityai.js:491`, read only by
   * `setCommunicationsRole` in the start); null when the script sets none.
   */
  readonly personalityMatchesLeader: number | null;
}

/** The trader script's flags (`oolite-traderAI.js:33-35`). */
const TRADER_FLAGS: readonly TreeFlag[] = Object.freeze([
  "sendsDistressCalls",
  "surrendersEarly",
  "escortsCoverRetreat",
]);

/** The trader script's friendly roles (`oolite-traderAI.js:61`). */
const TRADER_FRIENDLY_ROLES: readonly string[] = Object.freeze([
  "oolite-trader",
]);

/** The pirate, fighter and freighter scripts' flag (`oolite-pirateAI.js:35`, `oolite-pirateFighterAI.js:36`, `oolite-pirateFreighterAI.js:34`). */
const PIRATE_FLAGS: readonly TreeFlag[] = Object.freeze(["watchForCargo"]);

/** The interceptor script's flags (`oolite-pirateInterceptorAI.js:36-37`). */
const INTERCEPTOR_FLAGS: readonly TreeFlag[] = Object.freeze([
  "surrendersLate",
  "fightsNearHostileStations",
]);

/** The four pirate scripts' friendly roles (`oolite-pirateAI.js:40`, `oolite-pirateFighterAI.js:41`, `oolite-pirateFreighterAI.js:46`, `oolite-pirateInterceptorAI.js:63`). */
const PIRATE_FRIENDLY_ROLES: readonly string[] = Object.freeze([
  "oolite-pirate",
]);

/** The freighter script's constants (`oolite-pirateFreighterAI.js:34-46`), one for its four branch trees. */
const FREIGHTER: TreeConstants = Object.freeze({
  flags: PIRATE_FLAGS,
  friendlyRoles: PIRATE_FRIENDLY_ROLES,
  personalityMatchesLeader: 0.95,
});

/** The interceptor script's constants (`oolite-pirateInterceptorAI.js:36-63`), one for its eight branch trees. */
const INTERCEPTOR: TreeConstants = Object.freeze({
  flags: INTERCEPTOR_FLAGS,
  friendlyRoles: PIRATE_FRIENDLY_ROLES,
  personalityMatchesLeader: 0.95,
});

/**
 * The constants by tree id. The trader script runs one AI for three ids
 * (`oolite-traderAI.js:39-59`): `trader-smuggler` adds `fleesPreemptively`
 * (`:50`), `trader-courier` adds `noDockingUntilDestination` (`:54`); the
 * escort script sets `scanIgnoresUnpowered` only (`oolite-escortAI.js:35`).
 * The pirate, fighter and freighter scripts set `watchForCargo`, the
 * interceptor script `surrendersLate` and `fightsNearHostileStations`; all
 * four set the pirate friendly roles and the personality match a leader
 * needs (`oolite-pirateAI.js:35-40`, `oolite-pirateFighterAI.js:36-41`,
 * `oolite-pirateFreighterAI.js:34-46`, `oolite-pirateInterceptorAI.js:36-63`),
 * the same for every start branch of a script. The tree ids are the ones
 * plans 23-23, 23-33 and 23.1-15 give the trees.
 */
export const TREE_CONSTANTS: Readonly<Record<string, TreeConstants>> =
  Object.freeze({
    trader: Object.freeze({
      flags: TRADER_FLAGS,
      friendlyRoles: TRADER_FRIENDLY_ROLES,
      personalityMatchesLeader: null,
    }),
    "trader-smuggler": Object.freeze({
      flags: Object.freeze<TreeFlag[]>([...TRADER_FLAGS, "fleesPreemptively"]),
      friendlyRoles: TRADER_FRIENDLY_ROLES,
      personalityMatchesLeader: null,
    }),
    "trader-courier": Object.freeze({
      flags: Object.freeze<TreeFlag[]>([
        ...TRADER_FLAGS,
        "noDockingUntilDestination",
      ]),
      friendlyRoles: TRADER_FRIENDLY_ROLES,
      personalityMatchesLeader: null,
    }),
    escort: Object.freeze({
      flags: Object.freeze<TreeFlag[]>(["scanIgnoresUnpowered"]),
      friendlyRoles: null,
      personalityMatchesLeader: null,
    }),
    pirate: Object.freeze({
      flags: PIRATE_FLAGS,
      friendlyRoles: PIRATE_FRIENDLY_ROLES,
      personalityMatchesLeader: 0.9,
    }),
    "pirate-fighter": Object.freeze({
      flags: PIRATE_FLAGS,
      friendlyRoles: PIRATE_FRIENDLY_ROLES,
      personalityMatchesLeader: 0.95,
    }),
    "pirate-freighter-local": FREIGHTER,
    "pirate-freighter-outbound": FREIGHTER,
    "pirate-freighter-home": FREIGHTER,
    "pirate-freighter-away": FREIGHTER,
    "pirate-interceptor-local": INTERCEPTOR,
    "pirate-interceptor-outbound": INTERCEPTOR,
    "pirate-interceptor-home": INTERCEPTOR,
    "pirate-interceptor-away": INTERCEPTOR,
    "pirate-aegis-raider-local": INTERCEPTOR,
    "pirate-aegis-raider-outbound": INTERCEPTOR,
    "pirate-aegis-raider-home": INTERCEPTOR,
    "pirate-aegis-raider-away": INTERCEPTOR,
  });

/** The constants of the tree `ctx`'s component names; undefined for an unlisted tree. */
export function treeConstants(ctx: AiContext): TreeConstants | undefined {
  const tree = readSlot(ctx.ai.params, "tree");
  if (tree === null || !Object.hasOwn(TREE_CONSTANTS, tree)) return undefined;
  return TREE_CONSTANTS[tree];
}

/** `getParameter("oolite_flag_<flag>")` as a condition reads it: true when the tree sets it. */
export function treeFlag(ctx: AiContext, flag: TreeFlag): boolean {
  return treeConstants(ctx)?.flags.includes(flag) ?? false;
}

/** `getParameter("oolite_friendlyRoles")`: the tree's friendly role categories, null for none. */
export function friendlyRoles(ctx: AiContext): readonly string[] | null {
  return treeConstants(ctx)?.friendlyRoles ?? null;
}
