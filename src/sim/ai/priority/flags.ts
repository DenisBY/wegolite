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
 * The `oolite_flag_*` names, without the prefix: the ones the trader, escort,
 * pirate, law and shuttle scripts set (plan 25-07 added the constants of the
 * law scripts, whose trees plan 25-10 adds). `allowPlanetaryLanding`, which
 * the standard response components read, is set by the shuttle script alone
 * (plan 32-06), so a response of any other tree reads it false.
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
  /**
   * `oolite_escortRole`, the primary role a ship takes to offer itself as its
   * group leader's escort (`configurationEscortGroupLeader`,
   * `oolite-priorityai.js:4769-4792`); null when the script sets none.
   */
  readonly escortRole: string | null;
  /**
   * `oolite_leaderRole`, the primary role a ship gives the leader it appoints
   * for its group (`configurationAppointGroupLeader`,
   * `oolite-priorityai.js:4761-4765`); null when the script sets none.
   */
  readonly leaderRole: string | null;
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
  escortRole: null,
  leaderRole: null,
});

/** The interceptor script's constants (`oolite-pirateInterceptorAI.js:36-63`), one for its eight branch trees. */
const INTERCEPTOR: TreeConstants = Object.freeze({
  flags: INTERCEPTOR_FLAGS,
  friendlyRoles: PIRATE_FRIENDLY_ROLES,
  personalityMatchesLeader: 0.95,
  escortRole: null,
  leaderRole: null,
});

/** The police script's flags (`oolite-policeAI.js:34-37`). */
const POLICE_FLAGS: readonly TreeFlag[] = Object.freeze([
  "listenForDistressCall",
  "markOffenders",
  "fightsNearHostileStations",
  "selfDestructAbandonedShip",
]);

/** The police and defence-ship scripts' friendly roles (`oolite-policeAI.js:60`, `oolite-defenseShipAI.js:36`). */
const POLICE_FRIENDLY_ROLES: readonly string[] = Object.freeze([
  "oolite-trader",
  "oolite-bounty-hunter",
  "oolite-scavenger",
  "oolite-shuttle",
]);

/** The police script's constants (`oolite-policeAI.js:34-62`) for its space-lane branch. */
const POLICE: TreeConstants = Object.freeze({
  flags: POLICE_FLAGS,
  friendlyRoles: POLICE_FRIENDLY_ROLES,
  personalityMatchesLeader: 0.5,
  escortRole: "wingman",
  leaderRole: "police",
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
 * the same for every start branch of a script.
 *
 * The law scripts (plan 25-07, before their trees, because the replay of a
 * recorded function finds its constants here): the police script's one set for
 * its three primary roles, where each has its own leader role and a station
 * patrol adds `patrolStation` (`oolite-policeAI.js:34-62`); the hunter script
 * (`oolite-bountyHunterAI.js:35-42`); the defence-ship script, whose
 * constants only a `CLASS_POLICE` ship gets (`oolite-defenseShipAI.js:34-39`).
 *
 * The shuttle script (plan 32-06, the escape capsule's AI) sets
 * `sendsDistressCalls` and `allowPlanetaryLanding` and the friendly roles
 * `oolite-pirate-victim` (`oolite-shuttleAI.js:34-35`, `:46`).
 *
 * The missile script (plan 35-09) sets no flag and no role: the only flag it
 * names is commented out (`oolite-missileAI.js:41`).
 *
 * The tree ids are the ones plans 23-23, 23-33, 23.1-15, 25-10, 32-06 and 35-09
 * give the trees.
 */
export const TREE_CONSTANTS: Readonly<Record<string, TreeConstants>> =
  Object.freeze({
    trader: Object.freeze({
      flags: TRADER_FLAGS,
      friendlyRoles: TRADER_FRIENDLY_ROLES,
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    }),
    "trader-smuggler": Object.freeze({
      flags: Object.freeze<TreeFlag[]>([...TRADER_FLAGS, "fleesPreemptively"]),
      friendlyRoles: TRADER_FRIENDLY_ROLES,
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    }),
    "trader-courier": Object.freeze({
      flags: Object.freeze<TreeFlag[]>([
        ...TRADER_FLAGS,
        "noDockingUntilDestination",
      ]),
      friendlyRoles: TRADER_FRIENDLY_ROLES,
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    }),
    escort: Object.freeze({
      flags: Object.freeze<TreeFlag[]>(["scanIgnoresUnpowered"]),
      friendlyRoles: null,
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    }),
    pirate: Object.freeze({
      flags: PIRATE_FLAGS,
      friendlyRoles: PIRATE_FRIENDLY_ROLES,
      personalityMatchesLeader: 0.9,
      escortRole: null,
      leaderRole: null,
    }),
    "pirate-fighter": Object.freeze({
      flags: PIRATE_FLAGS,
      friendlyRoles: PIRATE_FRIENDLY_ROLES,
      personalityMatchesLeader: 0.95,
      escortRole: null,
      leaderRole: null,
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
    police: POLICE,
    "police-station-patrol": Object.freeze({
      ...POLICE,
      flags: Object.freeze<TreeFlag[]>([...POLICE_FLAGS, "patrolStation"]),
      leaderRole: "police-station-patrol",
    }),
    "police-witchpoint-patrol": Object.freeze({
      ...POLICE,
      leaderRole: "police-witchpoint-patrol",
    }),
    hunter: Object.freeze({
      flags: Object.freeze<TreeFlag[]>(["listenForDistressCall"]),
      friendlyRoles: Object.freeze(["oolite-bounty-hunter"]),
      personalityMatchesLeader: 0.9,
      escortRole: null,
      leaderRole: null,
    }),
    // Oolite gives these constants to a CLASS_POLICE ship only
    // (`oolite-defenseShipAI.js:35-40`), and every ship of this tree is one: a
    // station launches the roles `police` and `interceptor`
    // (`StationEntity.m:1338-1342`, `:1389-1392`), both Vipers of CLASS_POLICE.
    // The other ship with this script is a rock hermit's `hermit-ship`
    // (`:1394-1395`, `:1422-1424`), a CLASS_NEUTRAL hull, which needs a tree id
    // of its own without them when a system gets a rock hermit. No station of
    // the content names a `defense_ship` or a `defense_ship_role`.
    "defense-ship": Object.freeze({
      flags: Object.freeze<TreeFlag[]>([
        "selfDestructAbandonedShip",
        "markOffenders",
      ]),
      friendlyRoles: POLICE_FRIENDLY_ROLES,
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    }),
    // `oolite-shuttleAI.js:34-35` (the flags) and `:46` (the friendly roles).
    shuttle: Object.freeze({
      flags: Object.freeze<TreeFlag[]>([
        "sendsDistressCalls",
        "allowPlanetaryLanding",
      ]),
      friendlyRoles: Object.freeze(["oolite-pirate-victim"]),
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    }),
    missile: Object.freeze({
      flags: Object.freeze<TreeFlag[]>([]),
      friendlyRoles: null,
      personalityMatchesLeader: null,
      escortRole: null,
      leaderRole: null,
    }),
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

/** `getParameter("oolite_escortRole")`: the tree's escort role, null for none. */
export function escortRole(ctx: AiContext): string | null {
  return treeConstants(ctx)?.escortRole ?? null;
}

/** `getParameter("oolite_leaderRole")`: the role the tree gives a new group leader, null for none. */
export function leaderRole(ctx: AiContext): string | null {
  return treeConstants(ctx)?.leaderRole ?? null;
}
