// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI recorder (Phase 23, plan 23-03, ROADMAP "First plan"): run
 * Oolite's own `Resources/Scripts/oolite-priorityai.js` and the role AIs under
 * `Resources/AIs/` (pin 7437f22), unmodified, in `node:vm` against the stub
 * engine of `ai-host.ts`, and write what they did as strict fixtures under
 * `tests/oracles/ai/fixtures/`.
 *
 * `vm` is not a security boundary. It is used here only on the fixed,
 * pinned, GPL-licensed files of `AI_SCRIPT_SHA256`, read from the
 * operator-supplied `OOLITE_SRC` directory; every file is checked against its
 * recorded digest before any of them runs (`AiPinError`), so a tampered or
 * moved checkout never produces a fixture. Every entry into Oolite code goes
 * through `runInContext` with a positive integer `timeout`. Dev-only: nothing
 * under `src/` or `public/` imports this module, and the harness sentinel rides
 * on every vm global.
 *
 * Usage (the pinned tree: `git -C <oolite checkout> archive 7437f22 src
 * Resources | tar -x -C /tmp/oolite-7437f22`, mounted read-only):
 *
 *   docker compose run --rm -e OOLITE_SRC=/oolite \
 *     -v /tmp/oolite-7437f22:/oolite:ro test \
 *     npx tsx tools/ai-harness/ai-record.ts --out tests/oracles/ai/fixtures --all
 *
 * `--scenario <id>` records one scenario. The CLI prints the written paths and
 * then the distinct `Math.random()` sites the written fixtures reach, so the
 * later scenario plans (23-07, 23-10) can see which sites remain.
 *
 * The output is one line of JSON with sorted object keys and a final newline
 * (the fixture directory is in `.prettierignore`), so a rerun with the same
 * `OOLITE_SRC` is byte-identical.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  AI_LIBRARY_FILE,
  AI_ORACLE_PIN,
  AI_ROLE_FILES,
  AI_SCRIPT_FILES,
  AiFixtureSchema,
  type AiFixture,
  type AiRole,
  type AiValue,
  type FactChange,
  type GroupFacts,
  type Injection,
  type ShipFacts,
  type StationFacts,
  type StationScriptFacts,
  type TraceEntry,
  type WorldFacts,
} from "../../tests/oracles/ai/schema.js";
import { createAiHost, type AiHost } from "./ai-host.js";
import {
  callInContext,
  createAiContext,
  deliverInContext,
  readPinnedAiScripts,
  runPinnedScript,
  type AiContext,
} from "./load.js";

export { AiPinError } from "./load.js";

type Fn = (...args: unknown[]) => unknown;

/** A scenario-defined function: its body and the semantics a replay re-implements. */
export interface SyntheticFunction {
  readonly semantics: string;
  /** Build the body; `world` holds the stub engine's globals (`clock`, `player`). */
  readonly make: (world: Readonly<Record<string, unknown>>) => Fn;
}

/** One recordable scenario: the world, its script and the ticks it runs. */
export interface AiScenario {
  readonly id: string;
  readonly role: AiRole;
  readonly description: string;
  readonly ticks: { readonly first: number; readonly last: number };
  readonly facts: WorldFacts;
  readonly changes: readonly FactChange[];
  readonly injections: readonly Injection[];
  readonly startTicks: readonly {
    readonly ship: number;
    readonly tick: number;
  }[];
  readonly draws: readonly {
    readonly ship: number;
    readonly values: readonly number[];
  }[];
  readonly engineDraws: readonly {
    readonly ship: number;
    readonly values: readonly number[];
  }[];
  readonly synthetic: Readonly<Record<string, SyntheticFunction>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** JSON with object keys sorted at every level, no whitespace. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) => {
    if (isRecord(inner) && !Array.isArray(inner)) {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(inner).sort()) {
        sorted[key] = inner[key];
      }
      return sorted;
    }
    return inner;
  });
}

// --- the world facts of the scenarios --------------------------------------

/** The scenarios' system (synthetic facts: an agricultural system, id 7). */
const SYSTEM: WorldFacts["system"] = {
  id: 7,
  government: 3,
  economy: 5,
  isInterstellarSpace: false,
  neighbours: [],
};

/**
 * A GalCop main station at the origin, its dock 500.2561 m along +z
 * (`shipdata.plist`, `oolite_coriolis_dock`). The market holds the
 * `trade-goods.plist` export/import peaks and `price_economic` of the goods
 * the scenarios carry. `collisionRadius` is not read on the modelled paths.
 */
const MAIN_STATION: StationFacts = {
  id: 100,
  name: "Coriolis Station",
  allegiance: "galcop",
  isMainStation: true,
  scanClass: "CLASS_STATION",
  position: [0, 0, 0],
  orientation: [1, 0, 0, 0],
  port: [0, 0, 500.2561],
  portUp: [0, 1, 0],
  collisionRadius: 1000,
  bounty: 0,
  hasHostileTarget: false,
  target: null,
  market: {
    computers: { peak_export: 0, peak_import: 7, price_economic: 0.24 },
    food: { peak_export: 7, peak_import: 0, price_economic: 0.55 },
  },
};

/**
 * A plain trader on the far side of the station from its dock: inside scanner
 * range of the station (25,400 m), outside it from the dock (25,900 m), so the
 * docking request gets the pre-queue answer. Its hold carries computers, which
 * an agricultural market imports (`conditionCargoIsProfitableHere` is true).
 */
function trader(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return {
    id,
    role: "trader",
    primaryRole: "trader",
    name: "Cobra Mark III",
    scanClass: "CLASS_NEUTRAL",
    status: "STATUS_IN_FLIGHT",
    behaviour: "BEHAVIOUR_IDLE",
    position: [0, 0, -25400],
    velocity: [0, 0, 0],
    speed: 0,
    maxSpeed: 350,
    energy: 256,
    maxEnergy: 256,
    accuracy: 5,
    bounty: 0,
    isPirate: false,
    alertCondition: 1,
    scannerRange: 25600,
    entityPersonality: 4242,
    hasHostileTarget: false,
    isFleeing: false,
    cargoSpaceCapacity: 20,
    cargoSpaceUsed: 10,
    cargoList: [{ commodity: "computers", quantity: 10 }],
    equipment: [],
    hasHyperspaceMotor: true,
    fuel: 7,
    homeSystem: 7,
    destinationSystem: 7,
    group: null,
    escorts: [],
    maxEscorts: 0,
    target: null,
    defenseTargets: [],
    aggressor: null,
    engine: {},
    ...overrides,
  };
}

/**
 * A lone pirate (pirate AI) in a Krait: cargo scoops, an empty 20 t hold, a
 * bounty, no witchspace drive, its supplies full (`damageAssessment` 0).
 */
function pirate(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return trader(id, {
    role: "pirate",
    primaryRole: "pirate",
    name: "Krait",
    maxSpeed: 300,
    energy: 160,
    maxEnergy: 160,
    bounty: 40,
    isPirate: true,
    cargoSpaceUsed: 0,
    cargoList: [],
    equipment: ["EQ_CARGO_SCOOPS"],
    hasHyperspaceMotor: false,
    fuel: 0,
    collisionRadius: 50,
    orientation: [1, 0, 0, 0],
    engine: {
      threatAssessment: { full: 3.3, quick: 2.7 },
      damageAssessment: 0,
    },
    ...overrides,
  });
}

/** A ship without a priority AI (moved only by the scenario). */
function bystander(id: number, overrides: Partial<ShipFacts>): ShipFacts {
  return trader(id, {
    role: "none",
    cargoSpaceUsed: 0,
    cargoList: [],
    ...overrides,
  });
}

function world(
  ships: ShipFacts[],
  more: Partial<
    Pick<WorldFacts, "stations" | "system" | "groups" | "roleCategories">
  > & {
    playerShip?: number;
    score?: number;
    locations?: NonNullable<WorldFacts["system"]["locations"]>;
  } = {},
): WorldFacts {
  const system = more.system ?? SYSTEM;
  return {
    ships,
    stations: more.stations ?? [MAIN_STATION],
    groups: more.groups ?? [],
    planet: { position: [0, 0, 400000], radius: 20000 },
    sun: { position: [0, 0, -900000], radius: 80000 },
    witchpoint: [0, 0, 0],
    system:
      more.locations === undefined
        ? system
        : { ...system, locations: more.locations },
    ...(more.roleCategories === undefined
      ? {}
      : { roleCategories: more.roleCategories }),
    player: {
      ...(more.playerShip === undefined ? {} : { ship: more.playerShip }),
      roleWeights: [
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
      ],
      score: more.score ?? 0,
    },
  };
}

/**
 * The draws of a trader's start and first wake: the constructor's
 * `playerRoleAssessment` (`:1200`, index 2 of eight), the `setPriorities` first
 * wake (`:578`, 0.5 s) and `configurationSelectRandomTradeStation` (`:4233`,
 * below 0.9: the main station).
 */
const TRADER_DRAWS: readonly number[] = [0.25, 0.5, 0.375];

const NO_SYNTHETIC: Readonly<Record<string, SyntheticFunction>> = {};

/** The ships and stations of `facts` that run a role AI, with their role. */
function scriptedActors(facts: WorldFacts): { id: number; role: AiRole }[] {
  return [
    ...facts.ships.flatMap(({ id, role }) =>
      role === "none" ? [] : [{ id, role }],
    ),
    ...facts.stations.flatMap(({ id, script }) =>
      script === undefined ? [] : [{ id, role: script.role }],
    ),
  ];
}

function scenario(
  fields: Omit<
    AiScenario,
    | "changes"
    | "injections"
    | "engineDraws"
    | "synthetic"
    | "startTicks"
    | "draws"
  > &
    Partial<
      Pick<
        AiScenario,
        | "changes"
        | "injections"
        | "engineDraws"
        | "synthetic"
        | "startTicks"
        | "draws"
      >
    >,
): AiScenario {
  const actors = scriptedActors(fields.facts);
  return {
    changes: [],
    injections: [],
    engineDraws: [],
    synthetic: NO_SYNTHETIC,
    startTicks: actors.map(({ id }) => ({
      ship: id,
      tick: fields.ticks.first,
    })),
    draws: actors.map(({ id }) => ({ ship: id, values: TRADER_DRAWS })),
    ...fields,
  };
}

// --- route, jump and combat facts (plan 23-07) ------------------------------

/**
 * The scenarios' system with three neighbours (synthetic facts, listed by
 * id): system 0 lies beyond any jump, so `System.infoForSystem(galaxy,
 * null)` (system 0, `JS_ValueToInt32`) never reads as a preselected
 * destination in range (`oolite-priorityai.js:4327-4332`); 12 and 31 are in
 * range of a 7 ly tank.
 */
const ROUTE_SYSTEM: WorldFacts["system"] = {
  ...SYSTEM,
  neighbours: [
    { id: 0, name: "Distant", distance: 41.2, route: null },
    { id: 12, name: "Nearside", distance: 3.6, route: [7, 12] },
    { id: 31, name: "Farside", distance: 5.2, route: [7, 31] },
  ],
};

/**
 * The route system of a courier that must skim before it can jump (plan
 * 30-10): its next system, 40, lies 6.95 ly away, beyond 6.9 ly of fuel and
 * within a full tank of 7. The engine's `Vector3D.random()` answers a point
 * inside the unit ball.
 */
const SUNSKIM_SYSTEM: WorldFacts["system"] = {
  ...SYSTEM,
  neighbours: [{ id: 40, name: "Beyond", distance: 6.95, route: [7, 40] }],
  randomVector: [0.3, -0.6, 0.2],
};

/**
 * The main station with its mass, which the witchspace blocker test reads
 * for every ship within scanner range (`ShipEntity.m:12498-12530`; the
 * figure is the Coriolis mass the C comment uses).
 */
const MASSIVE_STATION: StationFacts = { ...MAIN_STATION, mass: 455223200 };

/** Facing -z (a half turn about y), away from the station and the planet. */
const FACING_AWAY: [number, number, number, number] = [0, 0, 1, 0];

/**
 * A trader that may jump: a mass for the wormhole and the blocker test, a
 * collision radius for the course check, facing away from the station.
 * Its hold is food, which an agricultural market exports (not profitable).
 */
function jumper(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return trader(id, {
    orientation: FACING_AWAY,
    mass: 214737,
    collisionRadius: 55,
    cargoList: [{ commodity: "food", quantity: 10 }],
    ...overrides,
  });
}

/** A ship with no AI that only stands in the facts (an escort, a blocker). */
function hull(id: number, overrides: Partial<ShipFacts>): ShipFacts {
  return bystander(id, { mass: 30000, collisionRadius: 40, ...overrides });
}

/** Trader draws when the cargo is not profitable: role, first wake, destination. */
const JUMPER_DRAWS: readonly number[] = [0.25, 0.5, 0.75];

/**
 * The `role-categories.plist` categories the trader and escort scripts ask
 * about, copied from the pinned file (`Resources/Config/role-categories.plist`).
 */
const ROLE_CATEGORIES: NonNullable<WorldFacts["roleCategories"]> = {
  "oolite-pirate": [
    "pirate",
    "pirate-light-fighter",
    "pirate-medium-fighter",
    "pirate-heavy-fighter",
    "pirate-light-freighter",
    "pirate-medium-freighter",
    "pirate-heavy-freighter",
    "pirate-aegis-raider",
    "pirate-interceptor",
  ],
  "oolite-assassin": [
    "assassin-light",
    "assassin-medium",
    "assassin-heavy",
    "assassin-player",
  ],
  "oolite-escort": [
    "escort",
    "escort-medium",
    "escort-heavy",
    "wingman",
    "EQ_THARGON",
  ],
  "oolite-trader-dislike": [
    "pirate",
    "pirate-light-fighter",
    "pirate-medium-fighter",
    "pirate-heavy-fighter",
    "pirate-light-freighter",
    "pirate-medium-freighter",
    "pirate-heavy-freighter",
    "pirate-aegis-raider",
    "pirate-interceptor",
    "assassin-light",
    "assassin-medium",
    "assassin-heavy",
    "assassin-player",
    "player-unknown",
    "rockhermit-pirate",
  ],
};

/**
 * The pirate roles' categories on top of {@link ROLE_CATEGORIES}, copied from
 * the pinned `Resources/Config/role-categories.plist` (plan 23-10).
 */
const PIRATE_CATEGORIES: NonNullable<WorldFacts["roleCategories"]> = {
  ...ROLE_CATEGORIES,
  "oolite-pirate-victim": [
    "player",
    "player-unknown",
    "trader",
    "trader-smuggler",
    "shuttle",
    "delta",
    "gemini",
    "starseeker",
    "liner",
    "strelka",
    "trident",
    "coachwhip",
    "coral",
    "moraytransport",
    "woma",
    "fueltransport",
    "att1",
    "impfreighter",
    "imptanker",
    "sunskim-trader",
  ],
  "oolite-bounty-hunter": ["hunter", "hunter-medium", "hunter-heavy"],
  "oolite-pirate-leader": [
    "pirate-light-freighter",
    "pirate-medium-freighter",
    "pirate-heavy-freighter",
  ],
};

/**
 * The categories the law scripts ask about on top of {@link ROLE_CATEGORIES},
 * copied from the pinned `Resources/Config/role-categories.plist` (plan 25-04):
 * the two of the offence handler (`oolite-priorityai.js:5132-5133`) and the
 * four `oolite_friendlyRoles` of the police script.
 */
const LAW_CATEGORIES: NonNullable<WorldFacts["roleCategories"]> = {
  ...ROLE_CATEGORIES,
  "oolite-police-like": [
    "trader",
    "trader-courier",
    "trader-courier+",
    "shuttle",
    "miner",
    "hunter",
    "hunter-medium",
    "hunter-heavy",
    "escape-capsule",
    "police",
    "rockhermit",
  ],
  "oolite-police-dislike": [
    "pirate",
    "pirate-light-fighter",
    "pirate-medium-fighter",
    "pirate-heavy-fighter",
    "pirate-light-freighter",
    "pirate-medium-freighter",
    "pirate-heavy-freighter",
    "pirate-aegis-raider",
    "pirate-interceptor",
    "assassin-light",
    "assassin-medium",
    "assassin-heavy",
    "assassin-player",
  ],
  "oolite-trader": [
    "trader",
    "trader-courier",
    "trader-courier+",
    "trader-smuggler",
  ],
  "oolite-bounty-hunter": ["hunter", "hunter-medium", "hunter-heavy"],
  "oolite-scavenger": [
    "miner",
    "rockhermit",
    "rockhermit-chaotic",
    "scavenger",
  ],
  "oolite-shuttle": ["shuttle"],
};

/**
 * The engine's answers to `system.locationFromCode` (`Universe.m:1783-1830`
 * draws a random point in each region; these are points inside them for the
 * scenarios' planet at z 400 km and sun at z -900 km).
 */
const LURK_LOCATIONS: NonNullable<WorldFacts["system"]["locations"]> = {
  LANE_WP: [1200, -800, 150000],
  LANE_PS: [-1500, 900, -300000],
  LANE_WS: [700, 1100, -400000],
  WITCHPOINT: [3000, -2000, 5000],
};

/** Engine threat figures (`OOJSShip.m:3797-3916`) of a Cobra Mk III trader. */
const TRADER_THREAT = { threatAssessment: { full: 4.1, quick: 2.6 } };
/** ... of a pirate Krait. */
const PIRATE_THREAT = { threatAssessment: { full: 3.3, quick: 2.7 } };
/** ... of an escort (a Sidewinder). */
const ESCORT_THREAT = { threatAssessment: { full: 3.0, quick: 2.5 } };

/** A pirate with no AI, aggressive towards `target` (the scenario moves it). */
function raider(
  id: number,
  target: number,
  overrides: Partial<ShipFacts> = {},
): ShipFacts {
  return hull(id, {
    primaryRole: "pirate",
    name: "Krait",
    position: [0, 3000, -24000],
    bounty: 40,
    isPirate: true,
    hasHostileTarget: true,
    alertCondition: 3,
    target,
    engine: PIRATE_THREAT,
    ...overrides,
  });
}

/**
 * An escort (escort AI), 300 m off the side of the trader at the default
 * position; its leader's facts list it among the leader's escorts.
 */
function escort(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return trader(id, {
    role: "escort",
    primaryRole: "escort",
    name: "Sidewinder",
    position: [300, 0, -25450],
    maxSpeed: 370,
    energy: 130,
    maxEnergy: 130,
    cargoSpaceCapacity: 0,
    cargoSpaceUsed: 0,
    cargoList: [],
    hasHyperspaceMotor: false,
    fuel: 0,
    engine: ESCORT_THREAT,
    ...overrides,
  });
}

/** A trader in combat with `attacker`, which it targets but does not yet attack. */
function defender(
  id: number,
  attacker: number,
  overrides: Partial<ShipFacts> = {},
): ShipFacts {
  return trader(id, {
    alertCondition: 3,
    target: attacker,
    defenseTargets: [attacker],
    aggressor: attacker,
    engine: TRADER_THREAT,
    ...overrides,
  });
}

// --- the law scenarios' ships (plan 25-04) -----------------------------------

/** Engine threat figures of a GalCop Viper with a beam laser. */
const POLICE_THREAT = { threatAssessment: { full: 4.3, quick: 2.75 } };

/** On lane 1 (witchpoint to planet), 100 km from the station at the origin. */
const PATROL: readonly [number, number, number] = [10000, 0, 100000];

/** A point relative to {@link PATROL}. */
function nearPatrol(
  dx: number,
  dy: number,
  dz: number,
): [number, number, number] {
  return [PATROL[0] + dx, PATROL[1] + dy, PATROL[2] + dz];
}

/**
 * A lone GalCop Viper (police AI) on patrol: no hold, no scoops and no
 * witchspace drive (`viper` in `shipdata.plist`), its supplies full.
 */
function police(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return trader(id, {
    role: "police",
    primaryRole: "police",
    name: "GalCop Viper",
    scanClass: "CLASS_POLICE",
    position: nearPatrol(0, 0, 0),
    maxSpeed: 320,
    energy: 180,
    maxEnergy: 180,
    cargoSpaceCapacity: 0,
    cargoSpaceUsed: 0,
    cargoList: [],
    hasHyperspaceMotor: false,
    fuel: 0,
    collisionRadius: 44,
    orientation: [1, 0, 0, 0],
    distanceTravelled: 0,
    engine: { ...POLICE_THREAT, damageAssessment: 0 },
    ...overrides,
  });
}

/** A lone light bounty hunter (hunter AI) in a Mamba without scoops. */
function hunter(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return police(id, {
    role: "hunter",
    primaryRole: "hunter",
    name: "Mamba",
    scanClass: "CLASS_NEUTRAL",
    energy: 240,
    maxEnergy: 240,
    collisionRadius: 50,
    engine: {
      threatAssessment: { full: 3.3, quick: 2.7 },
      damageAssessment: 0,
    },
    ...overrides,
  });
}

/**
 * A Viper launched to defend a station (defence ship AI): its primary role is
 * `defense_ship` and it keeps the police class (`StationEntity.m:1420-1450`).
 */
function defence(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return police(id, {
    role: "defence",
    primaryRole: "defense_ship",
    owner: null,
    ...overrides,
  });
}

/** `n` equal draws. */
function many(n: number, value = 0.5): number[] {
  return Array.from({ length: n }, () => value);
}

/** A world whose role categories are the law scripts'. */
function lawWorld(
  ships: ShipFacts[],
  more: Parameters<typeof world>[1] = {},
): WorldFacts {
  return world(ships, { roleCategories: LAW_CATEGORIES, ...more });
}

/** The player's ship: no AI, its legal status in `bounty`. */
function playerShip(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return hull(id, {
    primaryRole: "player",
    scanClass: "CLASS_PLAYER",
    engine: TRADER_THREAT,
    ...overrides,
  });
}

/** A fighting ship without an AI, a pirate by its role, with a legal status. */
function outlaw(
  id: number,
  bounty: number,
  position: [number, number, number],
  overrides: Partial<ShipFacts> = {},
): ShipFacts {
  return hull(id, {
    primaryRole: "pirate",
    name: "Krait",
    position,
    bounty,
    isPirate: true,
    alertCondition: 3,
    hasHostileTarget: overrides.target !== undefined,
    engine: { threatAssessment: { full: 3.3, quick: 2.7 } },
    ...overrides,
  });
}

/**
 * The main station as the leader and first ship of its own group, with the
 * patrol #1 in it. It is turned so that it faces +x: facing the sun's
 * direction its four patrol points would fall together (as in
 * `pirate/interceptor-station-patrol`).
 */
const STATION_GROUP: { stations: StationFacts[]; groups: GroupFacts[] } = {
  stations: [
    {
      ...MAIN_STATION,
      orientation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
      group: 9,
    },
  ],
  groups: [{ id: 9, name: "station group", leader: 100, ships: [100, 1] }],
};

/** The four points of `waypointsWitchpointPatrol` (`:6646-6651`). */
const WITCHPOINT_POINTS: readonly [
  [number, number, number],
  [number, number, number],
  [number, number, number],
  [number, number, number],
] = [
  [15000, 0, 5000],
  [0, 15000, -5000],
  [-15000, 0, 5000],
  [0, -15000, -5000],
];

/**
 * Within 500 m of the first two points of `waypointsStationPatrol` for
 * {@link STATION_GROUP}: (0, 0, 25000) and (0, -25000, 0).
 */
const STATION_POINTS: readonly [
  [number, number, number],
  [number, number, number],
] = [
  [0, 0, 24900],
  [0, -25000, 100],
];

/** The main station near the planet, so no patrol case sees it. */
const PLANET_STATION: StationFacts = {
  ...MAIN_STATION,
  position: [0, 0, 300000],
};

/** What a scenario may say about the scripted main station. */
interface StationCase {
  readonly alertLevel?: StationScriptFacts["alertLevel"];
  readonly target?: number;
  readonly defenseTargets?: number[];
  readonly accuracy?: number;
  /** The ships of its group after the station itself. */
  readonly members?: readonly number[];
}

/**
 * The main station #100 as the actor of its own script (plan 25-06), the leader
 * of group 9, as in {@link STATION_GROUP}. A Coriolis (`shipdata.plist`): 25000
 * energy, always full here, because Wegolite's station only absorbs; ECM; the
 * default scanner range (`ShipEntity.m:553`). Its accuracy is drawn in Oolite
 * (`:665-671`); 5 gives `reconsiderNow` 0.6 s.
 */
function stationWorld(
  ships: ShipFacts[],
  {
    alertLevel = 1,
    target,
    defenseTargets = [],
    accuracy = 5,
    members = [],
  }: StationCase = {},
): WorldFacts {
  const player = ships.find((s) => s.scanClass === "CLASS_PLAYER");
  return lawWorld(ships, {
    stations: [
      {
        ...MAIN_STATION,
        group: 9,
        target: target ?? null,
        hasHostileTarget: target !== undefined && alertLevel > 1,
        script: {
          role: "station",
          alertLevel,
          primaryRole: "station",
          energy: 25000,
          maxEnergy: 25000,
          accuracy,
          scannerRange: 25600,
          equipment: ["EQ_ECM"],
          defenseTargets,
          launches: {
            launchDefenseShip: "launched",
            launchPatrol: "launched",
            launchScavenger: "launched",
          },
        },
      },
    ],
    groups: [
      { id: 9, name: "station group", leader: 100, ships: [100, ...members] },
    ],
    ...(player === undefined ? {} : { playerShip: player.id }),
  });
}

/** An injected engine event whose arguments are the entities `ids`. */
function engineEvent(
  tick: number,
  ship: number,
  name: string,
  ...ids: readonly number[]
): Injection {
  return {
    tick,
    ship,
    op: {
      kind: "event",
      name,
      args: ids.map((id) => ({ ref: `#${String(id)}` })),
    },
  };
}

// --- the walker's synthetic functions ---------------------------------------

function callOn(self: unknown, method: string, ...args: unknown[]): unknown {
  const fn = isRecord(self) ? self[method] : undefined;
  if (typeof fn !== "function") {
    throw new Error(`synthetic function: no ${method} on the controller`);
  }
  return Reflect.apply(fn, self, args);
}

function performOnShip(self: unknown, member: string): void {
  const ship = isRecord(self) ? self.ship : undefined;
  callOn(ship, member);
}

/** A synthetic function that reads no world global. */
function pure(semantics: string, body: Fn): SyntheticFunction {
  return { semantics, make: () => body };
}

/** The scenario-defined functions of `core/walker`, installed on the prototype. */
const WALKER_FUNCTIONS: Readonly<Record<string, SyntheticFunction>> = {
  conditionWalkerTrue: pure("returns true", () => true),
  conditionWalkerFalse: pure("returns false", () => false),
  configurationWalkerCount: pure(
    'setParameter("walker_count", (getParameter("walker_count") || 0) + 1)',
    function (this: unknown): void {
      const count = callOn(this, "getParameter", "walker_count");
      callOn(
        this,
        "setParameter",
        "walker_count",
        (typeof count === "number" ? count : 0) + 1,
      );
    },
  ),
  behaviourWalkerIdle: pure("ship.performIdle()", function (this: unknown) {
    performOnShip(this, "performIdle");
  }),
  behaviourWalkerWrong: pure(
    "ship.performTumble() (a walk that reaches it is wrong)",
    function (this: unknown) {
      performOnShip(this, "performTumble");
    },
  ),
};

const fn = (name: string): AiValue => ({ fn: name });
const entry = (fields: Record<string, AiValue>): AiValue => ({ o: fields });

/**
 * Every field `_reconsiderList` reads (`oolite-priorityai.js:84-195`):
 * `preconfiguration`, `notcondition` (both outcomes), `condition`, an absent
 * condition, `configuration`, `behaviour` with `reconsider`, `truebranch` and
 * `falsebranch`, and nested lists that return nothing. The walk ends at
 * `[2, "t", 1]`.
 */
const WALKER_LIST: AiValue = [
  entry({
    label: "falsebranch that returns nothing",
    preconfiguration: fn("configurationWalkerCount"),
    condition: fn("conditionWalkerFalse"),
    falsebranch: [
      entry({
        notcondition: fn("conditionWalkerTrue"),
        behaviour: fn("behaviourWalkerWrong"),
      }),
      entry({
        condition: fn("conditionWalkerTrue"),
        truebranch: [
          entry({
            condition: fn("conditionWalkerFalse"),
            behaviour: fn("behaviourWalkerWrong"),
          }),
        ],
      }),
    ],
  }),
  entry({
    notcondition: fn("conditionWalkerTrue"),
    truebranch: [entry({ behaviour: fn("behaviourWalkerWrong") })],
  }),
  entry({
    notcondition: fn("conditionWalkerFalse"),
    configuration: fn("configurationWalkerCount"),
    truebranch: [
      entry({
        condition: fn("conditionWalkerFalse"),
        behaviour: fn("behaviourWalkerWrong"),
      }),
      entry({
        configuration: fn("configurationWalkerCount"),
        behaviour: fn("behaviourWalkerIdle"),
        reconsider: 7,
      }),
    ],
  }),
  entry({ behaviour: fn("behaviourWalkerWrong") }),
];

/** The stub engine's `clock.adjustedSeconds`, read through `world`. */
function clockOf(world: Readonly<Record<string, unknown>>): number {
  const clock = world.clock;
  return isRecord(clock) && typeof clock.adjustedSeconds === "number"
    ? clock.adjustedSeconds
    : Number.NaN;
}

function sendProbe(self: unknown, priority: number): void {
  callOn(self, "communicate", "oolite_makeDistressCall", {}, priority);
}

/** What every library behaviour does first: apply the standard handlers. */
function applyStandardHandlers(self: unknown): void {
  const handlers: Record<string, unknown> = {};
  callOn(self, "responsesAddStandard", handlers);
  callOn(self, "applyHandlers", handlers);
}

/**
 * The scenario-defined functions of `trader/comms-windows`: until 40 s the
 * probe asks to send at priority 3 and then 2, afterwards at priority 4, so
 * the 10 s and 60 s send and receive windows of `communicate`
 * (`oolite-priorityai.js:339-403`) are both crossed. The key has a trader
 * template, so a call the windows let through is sent.
 */
const COMMS_FUNCTIONS: Readonly<Record<string, SyntheticFunction>> = {
  conditionCommsEarly: {
    semantics: "clock.adjustedSeconds < 40",
    make: (world) => () => clockOf(world) < 40,
  },
  behaviourCommsThreeTwo: pure(
    'var h = {}; responsesAddStandard(h); applyHandlers(h); communicate("oolite_makeDistressCall", {}, 3); communicate("oolite_makeDistressCall", {}, 2)',
    function (this: unknown) {
      applyStandardHandlers(this);
      sendProbe(this, 3);
      sendProbe(this, 2);
    },
  ),
  behaviourCommsFour: pure(
    'var h = {}; responsesAddStandard(h); applyHandlers(h); communicate("oolite_makeDistressCall", {}, 4)',
    function (this: unknown) {
      applyStandardHandlers(this);
      sendProbe(this, 4);
    },
  ),
};

const COMMS_LIST: AiValue = [
  entry({
    condition: fn("conditionCommsEarly"),
    behaviour: fn("behaviourCommsThreeTwo"),
    reconsider: 5,
  }),
  entry({ behaviour: fn("behaviourCommsFour"), reconsider: 5 }),
];

/**
 * The scenario-defined functions of `core/player-threat` (round-2 R2-M6):
 * the preconfiguration runs `shipInRoleCategory(player.ship, ...)`
 * (`:1316-1322`) from the second think on, and the condition writes
 * `oddsAssessment()` (`:1078-1167`) to a parameter, so each think records the
 * odds with and without `threatAssessment`'s player term (`:1386-1392`).
 */
const PLAYER_THREAT_FUNCTIONS: Readonly<Record<string, SyntheticFunction>> = {
  configurationThreatRoleCheck: {
    semantics:
      'if (getParameter("threat_thinks")) shipInRoleCategory(player.ship, "oolite-pirate"); setParameter("threat_thinks", (getParameter("threat_thinks") || 0) + 1)',
    make: (world) =>
      function (this: unknown): void {
        const thinks = callOn(this, "getParameter", "threat_thinks");
        if (typeof thinks === "number" && thinks > 0) {
          const player = world.player;
          callOn(
            this,
            "shipInRoleCategory",
            isRecord(player) ? player.ship : undefined,
            "oolite-pirate",
          );
        }
        callOn(
          this,
          "setParameter",
          "threat_thinks",
          (typeof thinks === "number" ? thinks : 0) + 1,
        );
      },
  },
  conditionThreatOdds: pure(
    'setParameter("threat_odds", oddsAssessment()); return false',
    function (this: unknown): boolean {
      callOn(
        this,
        "setParameter",
        "threat_odds",
        callOn(this, "oddsAssessment"),
      );
      return false;
    },
  ),
  behaviourThreatIdle: pure("ship.performIdle()", function (this: unknown) {
    performOnShip(this, "performIdle");
  }),
};

const PLAYER_THREAT_LIST: AiValue = [
  entry({
    preconfiguration: fn("configurationThreatRoleCheck"),
    condition: fn("conditionThreatOdds"),
  }),
  entry({ behaviour: fn("behaviourThreatIdle"), reconsider: 5 }),
];

// --- the scenarios ----------------------------------------------------------

/** Accuracy bands -5..10 (`reconsiderNow`, `:459-468`). */
const BANDS: readonly number[] = Array.from({ length: 16 }, (_, i) => i - 5);

export const AI_SCENARIOS: readonly AiScenario[] = [
  scenario({
    id: "trader/calm-dock",
    role: "trader",
    description:
      "A plain trader near a GalCop main station, no threats, its cargo profitable here: it starts, picks the main station on its first wake (templateReturnToBase falsebranch, behaviourReconsider), then takes the docking entry and calls requestDockingInstructions (the far-away pre-queue APPROACH answer, DockEntity.m:268-272).",
    ticks: { first: 0, last: 180 },
    facts: world([trader(1)]),
  }),
  scenario({
    id: "core/first-wake",
    role: "trader",
    description:
      "A lone trader's start: the constructor's playerRoleAssessment draw (:1200), the setPriorities first-wake draw (:578, 0.5 s), and the first wake strictly after it (tick 61).",
    ticks: { first: 0, last: 72 },
    facts: world([trader(1)]),
  }),
  scenario({
    id: "core/reconsider-bands",
    role: "trader",
    description:
      "One trader per accuracy band from -5 to 10. Each first wake ends in behaviourReconsider, whose reconsiderNow (:459-468) writes clock + 0.1 + (10 - accuracy) / 10 into a cleared wake time; the second wake records each band's float64 wake time.",
    ticks: { first: 0, last: 300 },
    facts: world(
      BANDS.map((accuracy, i) => {
        const angle = (i * Math.PI) / 8;
        return trader(i + 1, {
          accuracy,
          position: [
            Math.round(2000 * Math.cos(angle)),
            Math.round(2000 * Math.sin(angle)),
            -25400,
          ],
        });
      }),
    ),
  }),
  scenario({
    id: "core/earlier-wake",
    role: "trader",
    description:
      "Two traders, each with two reconsiderIn requests in one tick (tick 12) on top of the 0.5 s first wake: ship 1 asks for a later wake (ignored) then an earlier one (taken), ship 2 an earlier one (taken) then a later one (ignored); a cleared wake time (0) takes any request.",
    ticks: { first: 0, last: 240 },
    facts: world([trader(1), trader(2, { position: [0, 2000, -25400] })]),
    injections: [
      { tick: 12, ship: 1, op: { kind: "reconsiderIn", delta: 1 } },
      { tick: 12, ship: 1, op: { kind: "reconsiderIn", delta: 0.125 } },
      { tick: 12, ship: 2, op: { kind: "reconsiderIn", delta: 0.25 } },
      { tick: 12, ship: 2, op: { kind: "reconsiderIn", delta: 0.5 } },
    ],
  }),
  scenario({
    id: "core/ltcache-expiry",
    role: "trader",
    description:
      "A docking trader run past 60 game seconds: the constructor sets __ltcachestart to 60, and the first reconsideration after the clock passes it clears __ltcache (:205-209) and restarts it at clock + 60.",
    ticks: { first: 0, last: 7500 },
    facts: world([trader(1)]),
  }),
  scenario({
    id: "core/stale-cache-handler",
    role: "trader",
    description:
      "Between two reconsiderations the trader moves 3 km and a helpRequestReceived arrives; the handler's this.distance() (:786-790) reads the position cached at the last reconsideration, so the enemy 24 km from there (27 km from the new position) counts as in range: reconsiderNow, not a flight towards it (:5093-5107).",
    ticks: { first: 0, last: 180 },
    facts: world([
      trader(1),
      bystander(2, {
        primaryRole: "pirate",
        name: "Krait",
        position: [0, -24000, -25400],
        bounty: 40,
      }),
      bystander(3, {
        primaryRole: "trader",
        name: "Python",
        position: [0, -500, -25400],
      }),
    ]),
    changes: [{ tick: 70, ship: 1, position: [0, 3000, -25400] }],
    injections: [
      {
        tick: 70,
        ship: 1,
        op: {
          kind: "event",
          name: "helpRequestReceived",
          args: [{ ref: "#3" }, { ref: "#2" }],
        },
      },
    ],
  }),
  scenario({
    id: "core/walker",
    role: "trader",
    description:
      "A synthetic priority list installed through the controller's setPriorities right after the trader's start (its 0.75 s wake loses to the trader's own 0.5 s), walked on the first wake: every entry field of _reconsiderList (:84-195), ending at [2, t, 1] with reconsider 7.",
    ticks: { first: 0, last: 960 },
    facts: world([trader(1)]),
    draws: [{ ship: 1, values: [0.25, 0.5, 0.75] }],
    injections: [
      { tick: 0, ship: 1, op: { kind: "setPriorities", list: WALKER_LIST } },
    ],
    synthetic: WALKER_FUNCTIONS,
  }),
  // --- plan 23-07, Task 1: route decisions, the trader flags, D-15 --------
  scenario({
    id: "trader/not-profitable-jump",
    role: "trader",
    description:
      "A lone plain trader whose hold (food) is not profitable at an agricultural main station: the outbound jump template picks a destination in range (:4320-4344, draw), behaviourEnterWitchspace starts the 15 s countdown, and on the 20 s reconsideration exitSystem(31) returns true (no blocker; ShipEntityAI.m:2392-2449) before notifyGroupOfWormhole (:3085-3091); the ship then leaves the universe.",
    ticks: { first: 0, last: 2500 },
    facts: world([jumper(1)], {
      stations: [MASSIVE_STATION],
      system: ROUTE_SYSTEM,
    }),
    draws: [{ ship: 1, values: JUMPER_DRAWS }],
  }),
  scenario({
    id: "trader/jump-waits-for-escorts",
    role: "trader",
    description:
      "The same jump with two escorts (no AI) still launching: conditionAllEscortsInFlight is false (:2452-2482), so the trader flies out without starting the countdown; the escorts are in flight from tick 600, the next reconsideration starts the countdown and the one after jumps, wormholing both escorts (ShipEntity.m:11752-11755, ShipEntityAI.m:609-633).",
    ticks: { first: 0, last: 4900 },
    facts: world(
      [
        jumper(1, { escorts: [2, 3], maxEscorts: 2 }),
        hull(2, { position: [1000, 0, -25300], status: "STATUS_LAUNCHING" }),
        hull(3, { position: [-1000, 0, -25500], status: "STATUS_LAUNCHING" }),
      ],
      { stations: [MASSIVE_STATION], system: ROUTE_SYSTEM },
    ),
    changes: [
      { tick: 600, ship: 2, status: "STATUS_IN_FLIGHT" },
      { tick: 600, ship: 3, status: "STATUS_IN_FLIGHT" },
    ],
    draws: [{ ship: 1, values: JUMPER_DRAWS }],
  }),
  scenario({
    id: "trader/jump-blocked",
    role: "trader",
    description:
      "The jump of trader/not-profitable-jump with a heavy hull 5 km away (0.1 x mass above the squared distance): exitSystem(31) finds the blocker (ShipEntity.m:12498-12530), delivers shipWitchspaceBlocked to the trader itself and returns false; the handler flies towards the blocker and clears the countdown (:5626-5643).",
    ticks: { first: 0, last: 2500 },
    facts: world(
      [
        jumper(1),
        hull(2, {
          name: "Anaconda",
          mass: 1e9,
          collisionRadius: 120,
          position: [5000, 0, -24000],
        }),
      ],
      { stations: [MASSIVE_STATION], system: ROUTE_SYSTEM },
    ),
    draws: [{ ship: 1, values: JUMPER_DRAWS }],
  }),
  scenario({
    id: "trader/losing-flees-witchspace",
    role: "trader",
    description:
      "A trader away from home at a quarter of its energy, its attacker on the scanner: conditionLosingCombat, no cargo demand, behaviourFleeCombat (:3163-3288) sets the 15 s witchspace-flee timer and, on the first reconsideration past it, calls exitSystem() with no argument; the engine picks the destination with ranrot_rand() % 2 (ShipEntityAI.m:2433) and returns true.",
    ticks: { first: 0, last: 2500 },
    facts: world(
      [
        jumper(1, {
          homeSystem: 3,
          destinationSystem: 3,
          energy: 60,
          alertCondition: 3,
          aggressor: 2,
          defenseTargets: [2],
        }),
        hull(2, {
          primaryRole: "pirate",
          name: "Krait",
          scanClass: "CLASS_NEUTRAL",
          position: [0, 3000, -24000],
          bounty: 40,
          isPirate: true,
          hasHostileTarget: true,
          alertCondition: 3,
          target: 1,
        }),
      ],
      { stations: [MASSIVE_STATION], system: ROUTE_SYSTEM },
    ),
    draws: [{ ship: 1, values: [0.25, 0.5] }],
    engineDraws: [{ ship: 1, values: [3] }],
  }),
  scenario({
    id: "trader/plain-boundary-low",
    role: "trader",
    description:
      "D-15 boundary, low side: a plain trader (home equal to destination) holding 11 computers (imported here, +0.24 each) and 5 food (exported, -0.55 each); the sum is -0.11, below the >= 0 test of conditionCargoIsProfitableHere (:2536-2553), so the first wake takes the outbound jump template.",
    ticks: { first: 0, last: 72 },
    facts: world(
      [
        jumper(1, {
          cargoSpaceUsed: 16,
          cargoList: [
            { commodity: "computers", quantity: 11 },
            { commodity: "food", quantity: 5 },
          ],
        }),
      ],
      { stations: [MASSIVE_STATION], system: ROUTE_SYSTEM },
    ),
    draws: [{ ship: 1, values: JUMPER_DRAWS }],
  }),
  scenario({
    id: "trader/plain-boundary-high",
    role: "trader",
    description:
      "D-15 boundary, high side: the same trader holding 23 computers and 10 food; the sum is 0.02, at or above the >= 0 test, so the cargo is profitable and the first wake picks a station to return to.",
    ticks: { first: 0, last: 72 },
    facts: world(
      [
        jumper(1, {
          cargoSpaceUsed: 33,
          cargoSpaceCapacity: 35,
          cargoList: [
            { commodity: "computers", quantity: 23 },
            { commodity: "food", quantity: 10 },
          ],
        }),
      ],
      { stations: [MASSIVE_STATION], system: ROUTE_SYSTEM },
    ),
  }),
  scenario({
    id: "trader/courier-transit",
    role: "trader",
    description:
      "D-15 short-circuit: a courier (trader-courier, oolite_flag_noDockingUntilDestination, oolite-traderAI.js:52-59) from system 3 to system 12, in transit here; conditionCargoIsProfitableHere returns false before the hold is read (:2503-2523), and the outbound template routes to 12 (setWitchspaceRouteTo) and jumps.",
    ticks: { first: 0, last: 2500 },
    facts: world(
      [
        jumper(1, {
          primaryRole: "trader-courier",
          homeSystem: 3,
          destinationSystem: 12,
          cargoList: [{ commodity: "computers", quantity: 10 }],
        }),
      ],
      { stations: [MASSIVE_STATION], system: ROUTE_SYSTEM },
    ),
    draws: [{ ship: 1, values: [0.25, 0.5] }],
  }),
  scenario({
    id: "trader/empty-hold",
    role: "trader",
    description:
      "D-15 empty hold: a plain trader with cargoSpaceUsed 0; conditionCargoIsProfitableHere caches false before any cargo is summed (:2532-2534), and the first wake takes the outbound jump template.",
    ticks: { first: 0, last: 72 },
    facts: world([jumper(1, { cargoSpaceUsed: 0, cargoList: [] })], {
      stations: [MASSIVE_STATION],
      system: ROUTE_SYSTEM,
    }),
    draws: [{ ship: 1, values: JUMPER_DRAWS }],
  }),
  scenario({
    id: "trader/smuggler-calm-dock",
    role: "trader",
    description:
      "trader/calm-dock with a smuggler (trader-smuggler, oolite-traderAI.js:43-51): the comms role stays trader (no trader-smuggler personalities), the caution scan is conditionScannerContainsTraderSmugglerEnemy and oolite_flag_fleesPreemptively is set; with no threat it docks as the plain trader does.",
    ticks: { first: 0, last: 180 },
    facts: world([trader(1, { primaryRole: "trader-smuggler" })]),
  }),
  // --- plan 30-10: the route to the sun (Phase 30, D-05) -------------------
  scenario({
    id: "trader/sun-skim",
    role: "trader",
    description:
      "A courier (trader-courier, insulation 6, fuel scoops) from system 3 to system 40, 6.95 ly away, with 1.4 ly in its tank: the outbound jump template (:6443-6466) cannot jump on its route, the ship is far from the sun, and conditionSunskimPossible (:1998-2006) holds, so configurationSetDestinationToSunskimStart (:4662-4671) sets the sun's centre at 1.125 radii, cruise speed. Moved within 1.15 radii (tick 3000), the next think takes conditionReadyToSunskim (:1957-1960): configurationSetDestinationToSunskimEnd (:4648-4659) crosses the engine's Vector3D.random() answer with the ship's offset from the sun and sets that point, range 0, top speed, and behaviourSunskim installs the scooping handlers. shipScoopedFuel at 6.9 ly (tick 3800) leaves the wake as it is (:6172-6178); shipAchievedDesiredRange (tick 3900) calls reconsiderNow (:6166-6169), and that think skims again with a fresh 20 s wake; shipScoopedFuel at 7 ly (tick 4100) calls reconsiderNow, and the think after it jumps on the route.",
    ticks: { first: 0, last: 4300 },
    facts: world(
      [
        jumper(1, {
          primaryRole: "trader-courier",
          homeSystem: 3,
          destinationSystem: 40,
          fuel: 1.4,
          equipment: ["EQ_FUEL_SCOOPS"],
          heatInsulation: 6,
          cargoList: [{ commodity: "computers", quantity: 10 }],
        }),
      ],
      { stations: [MASSIVE_STATION], system: SUNSKIM_SYSTEM },
    ),
    changes: [
      { tick: 3000, ship: 1, position: [0, 30000, -815000] },
      { tick: 3800, ship: 1, fuel: 6.9 },
      { tick: 4100, ship: 1, fuel: 7 },
    ],
    draws: [{ ship: 1, values: [0.25, 0.5, 0.75, 0.125, 0.375] }],
    injections: [
      engineEvent(3800, 1, "shipScoopedFuel"),
      engineEvent(3900, 1, "shipAchievedDesiredRange"),
      engineEvent(4100, 1, "shipScoopedFuel"),
    ],
  }),
  // --- plan 23-07, Task 2: combat, help, comms, D-16, D-21, D-22 ----------
  ...helpScenarios(),
  // --- plan 23-07, Task 3: escorts, the shared player role, startup ------
  ...escortScenarios(),
  // --- plan 23-10: the four pirate roles (D-19) ----------------------------
  ...pirateScenarios(),
  ...freighterAndInterceptorScenarios(),
  ...policeScenarios(),
  ...hunterScenarios(),
  ...defenceScenarios(),
  ...stationScenarios(),
  // --- plan 32-06: the shuttle AI of an escape capsule (AI-17) -------------
  ...shuttleScenarios(),
];

/**
 * An escape capsule running the shuttle AI (`oolite-shuttleAI.js`): the
 * compiled capsule's facts (`shipdata.plist`, `escape-capsule`: 50 m/s, 25
 * energy, CLASS_CARGO, no hold, no drive), 30 km from the main station on the
 * side away from the planet. Its primary role is the one the script tests
 * (`:37`), so its comms role is `escapepod`.
 */
function capsule(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return trader(id, {
    role: "shuttle",
    primaryRole: "escape-capsule",
    name: "Escape Capsule",
    scanClass: "CLASS_CARGO",
    position: [0, 0, -30000],
    maxSpeed: 50,
    energy: 25,
    maxEnergy: 25,
    cargoSpaceCapacity: 0,
    cargoSpaceUsed: 0,
    cargoList: [],
    hasHyperspaceMotor: false,
    fuel: 0,
    collisionRadius: 5.892836570739746,
    orientation: [1, 0, 0, 0],
    ...overrides,
  });
}

/**
 * Plan 32-06's shuttle scenarios (`Resources/AIs/oolite-shuttleAI.js`,
 * AI-17), recorded for the shuttle tree and
 * `configurationSelectShuttleDestination` (`oolite-priorityai.js:4269-4317`).
 * The planet has a radius of 20 km, so the near list of `:4284` reaches 100 km.
 */
function shuttleScenarios(): AiScenario[] {
  return [
    scenario({
      id: "shuttle/select-station",
      role: "shuttle",
      description:
        "An escape capsule 30 km from a GalCop main station and 430 km from the planet: the script sets the escapepod comms role (:37-40). On its first wake nothing is selected, so the last entry runs configurationSelectShuttleDestination (:4269-4317): the planet is beyond five planet radii and goes on the far list, the friendly station (its top speed 0, under a fifth of the capsule's 50 m/s) on the near list, and the draw (:4305) picks from the near list alone, the station; oolite_selectedStation is set and announced (priority 4), oolite_selectedPlanet unset. The next think, 1 s later, finds the selected station not nearby (30 km, beyond the scanner) and approaches it (oolite-shuttleAI.js:68-72).",
      ticks: { first: 0, last: 200 },
      facts: world([capsule(1)]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.375, ...many(4)] }],
    }),
    scenario({
      id: "shuttle/select-planet",
      role: "shuttle",
      description:
        "An escape capsule 60 km from the planet's centre (three planet radii) and 340 km from the main station: the planet is farther than its radius plus 10 km (:4279) and within five planet radii, so it alone is on the near list (:4284-4291), the friendly station on the far list; the draw (:4305) picks the planet, oolite_selectedPlanet is set and oolite_selectedStation unset (:4308-4309). The next think has a selected planet: the preconfiguration heads for it, the capsule is not near its surface (:68-76 of the role file's planet branch) and approaches.",
      ticks: { first: 0, last: 200 },
      facts: world([capsule(1, { position: [0, 0, 340000] })]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.375, ...many(4)] }],
    }),
    scenario({
      id: "shuttle/select-near-edge",
      role: "shuttle",
      description:
        "The boundary of the near list (:4284): an escape capsule 90 km from the planet's centre, four and a half planet radii, and 310 km from the main station. The candidates are listed planet first, station second (:4271). At five radii the planet is near and the station far, so the near list is the planet alone and the draw of 0.75 (:4305) picks it. A boundary of four radii would put both on the far list, and the same draw would pick the second of the two, the station.",
      ticks: { first: 0, last: 200 },
      facts: world([capsule(1, { position: [0, 0, 310000] })]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.75, ...many(4)] }],
    }),
    scenario({
      id: "shuttle/no-destination",
      role: "shuttle",
      description:
        "An escape capsule with nowhere to go: 24 km from the planet's centre (not farther than its radius plus 10 km) and 6 km from a friendly main station that orbits beside it (not farther than its collision radius plus 10 km), so neither counts (:4279). Both lists are empty: configurationSelectShuttleDestination returns before its draw with nothing set (:4301-4304), the capsule approaches the destination it has, and the next think, 1 s later, tries again.",
      ticks: { first: 0, last: 320 },
      facts: world([capsule(1, { position: [0, 0, 376000] })], {
        stations: [{ ...MAIN_STATION, position: [0, 6000, 376000] }],
      }),
      draws: [{ ship: 1, values: [0.25, 0.5, ...many(4)] }],
    }),
    scenario({
      id: "shuttle/dock-near-station",
      role: "shuttle",
      description:
        "An escape capsule 25.4 km from the main station, inside scanner range of the station and outside it from the dock (25.9 km): the first wake selects the station (the only candidate on the near list), and the next think finds the selected station nearby (oolite-shuttleAI.js:62-67): configurationSetSelectedStationForDocking, then behaviourDockWithStation asks for docking instructions (the far-away pre-queue APPROACH answer, DockEntity.m:268-272).",
      ticks: { first: 0, last: 200 },
      facts: world([capsule(1, { position: [0, 0, -25400] })]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.375, ...many(4)] }],
    }),
    scenario({
      id: "shuttle/land-near-planet",
      role: "shuttle",
      description:
        "An escape capsule 60 km from the planet's centre selects the planet on its first wake; at tick 100 it is put 50 m above the surface. The next think has a selected planet: the preconfiguration sets the planet as its destination, conditionNearDestination is true (oolite-shuttleAI.js:79-82) and behaviourLandOnPlanet calls performLandOnPlanet.",
      ticks: { first: 0, last: 200 },
      facts: world([capsule(1, { position: [0, 0, 340000] })]),
      changes: [{ tick: 100, ship: 1, position: [0, 0, 400000 - 20050] }],
      draws: [{ ship: 1, values: [0.25, 0.5, 0.375, ...many(4)] }],
    }),
    scenario({
      id: "shuttle/flee-combat",
      role: "shuttle",
      description:
        "An escape capsule on its way to the main station is shot by a pirate at tick 1300 (shipBeingAttacked from the attacker, after the 10 s send window): the script sets oolite_flag_sendsDistressCalls (:34), so the standard response broadcasts a distress message (engine draw at ShipEntityAI.m:693) and adds the attacker as a defense target; the next think is in combat and takes the first entry, behaviourFleeCombat (oolite-shuttleAI.js:49-52).",
      ticks: { first: 0, last: 1700 },
      facts: world([capsule(1, { engine: TRADER_THREAT }), raider(2, 1)]),
      changes: [
        { tick: 1300, ship: 1, energy: 10, alertCondition: 3, aggressor: 2 },
      ],
      injections: [engineEvent(1300, 1, "shipBeingAttacked", 2)],
      draws: [{ ship: 1, values: [0.25, 0.5, 0.375, ...many(8)] }],
      engineDraws: [{ ship: 1, values: [0.5] }],
    }),
    scenario({
      id: "shuttle/hostile-station",
      role: "shuttle",
      description:
        "The nearest station is a pirate rock hermit 10 km away, hostile to a ship without a bounty (:941-984): conditionHostileStationNearby (:1909-1916) selects configurationSetDestinationToNearestStation and behaviourLeaveVicinityOfDestination (oolite-shuttleAI.js:53-58), before any destination is selected.",
      ticks: { first: 0, last: 72 },
      facts: world([capsule(1)], {
        stations: [
          MAIN_STATION,
          {
            ...MAIN_STATION,
            id: 101,
            name: "Rock Hermit",
            allegiance: "pirate",
            isMainStation: false,
            scanClass: "CLASS_ROCK",
            position: [0, 0, -40000],
          },
        ],
      }),
    }),
  ];
}

/**
 * Plan 25-04's police scenarios (`Resources/AIs/oolite-policeAI.js`, AI-05 and
 * LAW-01), recorded for the ports of plans 25-07, 25-09 and 25-10.
 */
function policeScenarios(): AiScenario[] {
  return [
    scenario({
      id: "police/offence-player",
      role: "police",
      description:
        'A lone patrol (#1) with a clean trader (#2) and the clean player (#3) on its scanner. At 60.8 s the player hits the trader: offenceCommittedNearby (:5123-5176) finds both clean and neither swap rule true, the player is no last assist and in no friendly category, so it answers on the comms at priority 4 (`bounty & 7 != 7` is always 0, :5161; the message is sent, because 60 s have passed and the player hears it), marks the player with 7 through setBounty ("seen by police"), takes it as a defence target and reconsiders, and the next think attacks it.',
      ticks: { first: 0, last: 7400 },
      facts: lawWorld(
        [
          police(1),
          hull(2, { position: nearPatrol(2000, 1000, 5000) }),
          playerShip(3, {
            position: nearPatrol(-2000, 500, 7000),
            hasHostileTarget: true,
            alertCondition: 3,
            target: 2,
          }),
        ],
        { playerShip: 3 },
      ),
      changes: [{ tick: 7301, ship: 1, alertCondition: 3 }],
      injections: [engineEvent(7300, 1, "offenceCommittedNearby", 3, 2)],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/offence-npc",
      role: "police",
      description:
        "A pirate (#3) whose bounty of 32 is exactly the fine threshold of government 3 gets a fine; then it hits the clean trader (#2) it aims at, beside the patrol: offenceCommittedNearby (:5123-5176) marks it with setBounty(32 | 7 = 39), takes it as a defence target, and the next think attacks it as a serious offender. The same handler ignores an offence beyond the scanner (#4, 26 km away), one by a police ship (#5) and one against the patrol itself.",
      ticks: { first: 0, last: 300 },
      facts: lawWorld([
        police(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000) }),
        outlaw(3, 32, nearPatrol(-2000, 500, 7000), { target: 2 }),
        outlaw(4, 0, nearPatrol(0, 25000, 7200), { target: 2 }),
        hull(5, {
          primaryRole: "police",
          scanClass: "CLASS_POLICE",
          position: nearPatrol(3000, 0, -4000),
          target: 2,
        }),
      ]),
      injections: [
        engineEvent(90, 1, "offenceCommittedNearby", 4, 2),
        engineEvent(91, 1, "offenceCommittedNearby", 5, 2),
        engineEvent(92, 1, "offenceCommittedNearby", 3, 1),
        engineEvent(100, 1, "offenceCommittedNearby", 3, 2),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/offence-swapped",
      role: "police",
      description:
        "Attacker and victim both clean (:5130-5146). At tick 90 a trader (#2) hits a ship with a pirate's role (#3) that has a hostile target: the handler swaps them and marks #3 with 7. At tick 100 a trader (#4) hits a ship with a pirate's role (#5) that fights nobody: the roles ask for the swap, the hostility does not, and #4 is marked. At tick 110 a trader (#6) hits a smuggler (#7, not on the police's liked list) that fights: the second role rule alone swaps them.",
      ticks: { first: 0, last: 120 },
      facts: lawWorld([
        police(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000), target: 3 }),
        outlaw(3, 0, nearPatrol(-2000, 500, 7000), { target: 2 }),
        hull(4, { position: nearPatrol(4000, 1000, 6000), target: 5 }),
        hull(5, {
          primaryRole: "pirate",
          position: nearPatrol(-4000, 500, 8000),
        }),
        hull(6, { position: nearPatrol(5000, 2000, -5000), target: 7 }),
        hull(7, {
          primaryRole: "trader-smuggler",
          position: nearPatrol(-5000, 500, -6000),
          hasHostileTarget: true,
          target: 6,
        }),
      ]),
      injections: [
        engineEvent(90, 1, "offenceCommittedNearby", 2, 3),
        engineEvent(100, 1, "offenceCommittedNearby", 4, 5),
        engineEvent(110, 1, "offenceCommittedNearby", 6, 7),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/offence-npc-friendly-fire",
      role: "police",
      description:
        "A clean hunter (#2) that aims at a pirate (#4) hits a trader (#3): the handler takes it for friendly fire (:5147-5156), marks nobody and takes the pirate as its own defence target. At tick 100 the same hunter, now with a bounty of 4, does it again: an offender is not forgiven and gets 4 | 7 = 7.",
      ticks: { first: 0, last: 110 },
      facts: lawWorld([
        police(1),
        hull(2, {
          primaryRole: "hunter",
          position: nearPatrol(2000, 1000, 5000),
          hasHostileTarget: true,
          target: 4,
        }),
        hull(3, { position: nearPatrol(0, 500, 6000) }),
        outlaw(4, 20, nearPatrol(-2000, 500, 7000), { target: 2 }),
      ]),
      changes: [{ tick: 99, ship: 2, bounty: 4 }],
      injections: [
        engineEvent(90, 1, "offenceCommittedNearby", 2, 3),
        engineEvent(100, 1, "offenceCommittedNearby", 2, 3),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/offence-player-friendly-fire",
      role: "police",
      description:
        "The player (#3) helps the patrol (shipAttackerDistracted makes it the last assist), then hits a trader (#2) three times. ignorePlayerFriendlyFire (:988-1028) forgives the first and draws 0.75 at :998 (the assist is kept), forgives the second and draws 0.25 (the assist is forgotten), and does not forgive the third: the player's role is in none of the friendly categories, so it is marked with 7.",
      ticks: { first: 0, last: 130 },
      facts: lawWorld(
        [
          police(1),
          hull(2, { position: nearPatrol(2000, 1000, 5000) }),
          playerShip(3, { position: nearPatrol(-2000, 500, 7000) }),
        ],
        { playerShip: 3 },
      ),
      injections: [
        engineEvent(90, 1, "shipAttackerDistracted", 3),
        engineEvent(100, 1, "offenceCommittedNearby", 3, 2),
        engineEvent(110, 1, "offenceCommittedNearby", 3, 2),
        engineEvent(120, 1, "offenceCommittedNearby", 3, 2),
      ],
      // Eight draws to the end of the first think, then the two at :998.
      draws: [{ ship: 1, values: [...many(8), 0.75, 0.25, ...many(8)] }],
    }),
    scenario({
      id: "police/offence-comms-priority",
      role: "police",
      description:
        "Three offenders with the bounties 0 (#3), 7 (#4) and 8 (#5) are seen one after the other: `attacker.bounty & 7 != 7` (:5161) is `bounty & (7 != 7)`, always 0, so all three are announced at priority 4 and never at 3. Their bounties become 7, 7 and 15.",
      ticks: { first: 0, last: 120 },
      facts: lawWorld([
        police(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000) }),
        outlaw(3, 0, nearPatrol(-2000, 500, 7000), { target: 2 }),
        outlaw(4, 7, nearPatrol(-3000, 500, 8000), { target: 2 }),
        outlaw(5, 8, nearPatrol(-4000, 500, 9000), { target: 2 }),
      ]),
      injections: [
        engineEvent(90, 1, "offenceCommittedNearby", 3, 2),
        engineEvent(100, 1, "offenceCommittedNearby", 4, 2),
        engineEvent(110, 1, "offenceCommittedNearby", 5, 2),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/fine-offenders",
      role: "police",
      description:
        "A trader (#2) and the player (#3), both with a bounty of 20, below the fine threshold of government 3 (32): the patrol turns its lights off, takes one as the scanned target and marks it for fines (conditionScannerContainsFineableOffender :2189, behaviourFineCurrentTarget :3146), 10 s later the other, and 10 s after that nobody is left to fine.",
      ticks: { first: 0, last: 2500 },
      facts: lawWorld(
        [
          police(1),
          hull(2, { position: nearPatrol(2000, 1000, 5000), bounty: 20 }),
          playerShip(3, {
            position: nearPatrol(-2000, 500, 7000),
            bounty: 20,
          }),
        ],
        { playerShip: 3 },
      ),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/fugitive",
      role: "police",
      description:
        "A fugitive (#2, bounty 51) and an offender at the limit (#3, bounty 50, not a fugitive): conditionScannerContainsFugitive (:2198, strictly above 50) takes #2, behaviourCommenceAttackOnCurrentTarget (:2892) announces the fight and attacks, and the next think, 1 s later, keeps the current target without a draw.",
      ticks: { first: 0, last: 200 },
      facts: lawWorld([
        police(1),
        outlaw(2, 51, nearPatrol(2000, 1000, 5000)),
        outlaw(3, 50, nearPatrol(-2000, 500, 4000)),
      ]),
      draws: [{ ship: 1, values: [...many(3), ...many(21, 0)] }],
    }),
    scenario({
      id: "police/serious-offender-corporate",
      role: "police",
      description:
        "A bounty of 20 in a corporate state (government 7, fine threshold 8): conditionScannerContainsSeriousOffender (:2214) attacks the offender (#2). Another ship with exactly 8 (#3) is no serious offender there.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          police(1),
          hull(2, { position: nearPatrol(2000, 1000, 5000), bounty: 20 }),
          hull(3, { position: nearPatrol(-2000, 500, 4000), bounty: 8 }),
        ],
        { system: { ...SYSTEM, government: 7 } },
      ),
      draws: [{ ship: 1, values: [...many(3), ...many(21, 0)] }],
    }),
    scenario({
      id: "police/serious-offender-anarchy",
      role: "police",
      description:
        "The same ships in an anarchy (government 0, fine threshold 50): no serious offender, so the patrol only marks one for fines.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          police(1),
          hull(2, { position: nearPatrol(2000, 1000, 5000), bounty: 20 }),
          hull(3, { position: nearPatrol(-2000, 500, 4000), bounty: 8 }),
        ],
        { system: { ...SYSTEM, government: 0 } },
      ),
      draws: [{ ship: 1, values: [...many(3), ...many(21, 0)] }],
    }),
    scenario({
      id: "police/distress-near",
      role: "police",
      description:
        "A trader (#2) calls for help against a clean ship (#3) inside the patrol's scanner: distressMessageReceived (:5037-5060) writes `aggressor.bounty |= 8` and remembers the call, and behaviourRespondToDistressCall (:3559-3600) attacks the aggressor and announces it. A call against a police ship (#4) is ignored before that.",
      ticks: { first: 0, last: 1480 },
      facts: lawWorld([
        police(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000) }),
        outlaw(3, 0, nearPatrol(-2000, 500, 7000), { target: 2 }),
        hull(4, {
          primaryRole: "police",
          scanClass: "CLASS_POLICE",
          position: nearPatrol(3000, 0, -4000),
        }),
      ]),
      injections: [
        engineEvent(1300, 1, "distressMessageReceived", 4, 2),
        engineEvent(1400, 1, "distressMessageReceived", 3, 2),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/distress-far",
      role: "police",
      description:
        "The caller (#2) is on the patrol's scanner and the aggressor (#3) is not (30 km): no mark, the call is remembered, and the patrol flies to the caller at seven times its speed (:3588-3598). 30 s after the call conditionHasReceivedDistressCall (:2593) forgets it.",
      ticks: { first: 0, last: 5200 },
      facts: lawWorld([
        police(1),
        hull(2, { position: nearPatrol(2000, 1000, 20000) }),
        outlaw(3, 0, nearPatrol(-2000, 500, 30000), { target: 2 }),
      ]),
      injections: [engineEvent(100, 1, "distressMessageReceived", 3, 2)],
      draws: [{ ship: 1, values: many(30) }],
    }),
    scenario({
      id: "police/distress-swapped",
      role: "police",
      description:
        "The caller (#2, bounty 30) is the worse offender of the two: after the mark the aggressor (#3) has 8, so behaviourRespondToDistressCall swaps them (:3566-3571) and attacks the caller.",
      ticks: { first: 0, last: 300 },
      facts: lawWorld([
        police(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000), bounty: 30 }),
        outlaw(3, 0, nearPatrol(-2000, 500, 7000), { target: 2 }),
      ]),
      injections: [engineEvent(100, 1, "distressMessageReceived", 3, 2)],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/attacked",
      role: "police",
      description:
        'Two ships that aim at the patrol hit it: shipBeingAttacked (:5363-5373) marks a clean pirate (#2) with 15 and the player (#3, bounty 64) with 64 | 15 = 79, both "attacked police".',
      ticks: { first: 0, last: 400 },
      facts: lawWorld(
        [
          police(1),
          outlaw(2, 0, nearPatrol(2000, 1000, 5000), { target: 1 }),
          playerShip(3, {
            position: nearPatrol(-2000, 500, 7000),
            bounty: 64,
            hasHostileTarget: true,
            alertCondition: 3,
            target: 1,
          }),
        ],
        { playerShip: 3 },
      ),
      changes: [
        { tick: 100, ship: 1, alertCondition: 3, aggressor: 2 },
        { tick: 110, ship: 1, aggressor: 3 },
      ],
      injections: [
        engineEvent(100, 1, "shipBeingAttacked", 2),
        engineEvent(110, 1, "shipBeingAttacked", 3),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/assisted",
      role: "police",
      description:
        "Ships draw the patrol's attacker away (shipAttackerDistracted, :5294-5328). A trader (#2) with a bounty of 7 gets 7 * 4/5 = 5.6, the player (#3) with 64 gets 51.2, and the same helper again nothing, until another one came between; a clean trader (#4) and a police ship (#5) get nothing. The calls record the fractions; the host stores the nearest integers, 6 and 51 (plan 25-02).",
      ticks: { first: 0, last: 120 },
      facts: lawWorld(
        [
          police(1),
          hull(2, { position: nearPatrol(2000, 1000, 5000), bounty: 7 }),
          playerShip(3, {
            position: nearPatrol(-2000, 500, 7000),
            bounty: 64,
          }),
          hull(4, { position: nearPatrol(1000, 1000, 4000) }),
          hull(5, {
            primaryRole: "police",
            scanClass: "CLASS_POLICE",
            position: nearPatrol(3000, 0, -4000),
            bounty: 5,
          }),
        ],
        { playerShip: 3 },
      ),
      injections: [
        engineEvent(70, 1, "shipAttackerDistracted", 2),
        engineEvent(75, 1, "shipAttackerDistracted", 2),
        engineEvent(80, 1, "shipAttackerDistracted", 3),
        engineEvent(85, 1, "shipAttackerDistracted", 3),
        engineEvent(90, 1, "shipAttackerDistracted", 4),
        engineEvent(95, 1, "shipAttackerDistracted", 5),
        // Another helper came between: a new assist, 6 * 4/5 = 4.8.
        engineEvent(100, 1, "shipAttackerDistracted", 2),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/station-patrol",
      role: "police",
      description:
        "A station patrol (#1) in the group that the main station leads as its first ship (StationEntity.m:649-651): it copies the station's player role without a draw (:1179-1188) and takes the points of waypointsStationPatrol (:6588) around its leader. At the first point (tick 200) shipAchievedDesiredRange clears the waypoint and reports in (patrolReportIn, :5226-5235); the next think takes the second point. At tick 500 it reaches that one with 210 km behind it: the patrol is over, and it selects the station and, from behind it (tick 640), asks to dock.",
      ticks: { first: 0, last: 650 },
      facts: lawWorld(
        [
          police(1, {
            primaryRole: "police-station-patrol",
            position: [3000, 4000, 5000],
            group: 9,
          }),
        ],
        STATION_GROUP,
      ),
      changes: [
        { tick: 199, ship: 1, position: STATION_POINTS[0] },
        {
          tick: 499,
          ship: 1,
          position: STATION_POINTS[1],
          distanceTravelled: 210000,
        },
        // On the far side from the dock, as `trader()`: 25.9 km from it, so the
        // docking request gets the pre-queue answer.
        { tick: 640, ship: 1, position: [-25400, 0, 100] },
      ],
      injections: [
        engineEvent(200, 1, "shipAchievedDesiredRange"),
        engineEvent(500, 1, "shipAchievedDesiredRange"),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/station-patrol-separated",
      role: "police",
      description:
        "Two station patrols 50 km (#1) and 52 km (#2) from the station that leads their group: twice the scanner range is 51.2 km (conditionGroupIsSeparated, :1855-1859), so only #2 returns to its leader.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          police(1, {
            primaryRole: "police-station-patrol",
            position: [0, 0, 50000],
            group: 9,
          }),
          police(2, {
            primaryRole: "police-station-patrol",
            position: [0, 0, 52000],
            group: 9,
          }),
        ],
        {
          ...STATION_GROUP,
          groups: [
            { id: 9, name: "station group", leader: 100, ships: [100, 1, 2] },
          ],
        },
      ),
      draws: [1, 2].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "police/witchpoint-patrol",
      role: "police",
      description:
        "A witchpoint patrol flies waypointsWitchpointPatrol (:6637): the first point from anywhere else, then, within 500 m of a point, the next one, and from the fourth the first again. At the last point it has 600,001 m behind it, more than the planet's z + 200 km: it heads for the main station with a range of 10 km.",
      ticks: { first: 0, last: 1580 },
      facts: lawWorld(
        [
          police(1, {
            primaryRole: "police-witchpoint-patrol",
            position: [1000, 2000, 3000],
          }),
        ],
        { stations: [PLANET_STATION] },
      ),
      changes: [
        ...WITCHPOINT_POINTS.map((position, i) => ({
          tick: 299 + 300 * i,
          ship: 1,
          position,
        })),
        {
          tick: 1499,
          ship: 1,
          position: WITCHPOINT_POINTS[0],
          distanceTravelled: 600001,
        },
      ],
      injections: [300, 600, 900, 1200, 1500].map((tick) =>
        engineEvent(tick, 1, "shipAchievedDesiredRange"),
      ),
      draws: [{ ship: 1, values: many(48) }],
    }),
    scenario({
      id: "police/patrol-over",
      role: "police",
      description:
        "Two long-range patrols with 210 km behind them and no waypoint (conditionPatrolIsOver, :2698): the one near the planet (#1, conditionMainPlanetNearby) selects the station and returns to base, the one on the lane (#2) takes a new waypoint.",
      ticks: { first: 0, last: 140 },
      facts: lawWorld(
        [
          police(1, {
            position: [30000, 0, 380000],
            distanceTravelled: 210000,
          }),
          police(2, { distanceTravelled: 210000 }),
        ],
        { stations: [PLANET_STATION] },
      ),
      draws: [1, 2].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "police/lost-leader",
      role: "police",
      description:
        'A patrol group of three loses its leader (#1) at tick 30, before any think. The group\'s ships are then [#3, #2] (OOShipGroup.m:268-296, the last member takes the hole). At tick 61 #2 finds no leader (configurationAppointGroupLeader, :4747), appoints the first ship (#3) and then itself, because it is the first with a witchspace drive, and writes the script\'s leader role over its primary role: "interceptor" becomes "police". That role is what makes it accept #3 as a wingman in the same tick (ShipEntity.m:11951-11953).',
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          police(1, { group: 9 }),
          police(2, {
            primaryRole: "interceptor",
            name: "GalCop Viper Interceptor",
            position: nearPatrol(800, 0, -900),
            maxSpeed: 520,
            hasHyperspaceMotor: true,
            fuel: 7,
            group: 9,
          }),
          police(3, {
            primaryRole: "interceptor",
            position: nearPatrol(-800, 0, -1800),
            group: 9,
          }),
        ],
        {
          groups: [
            { id: 9, name: "police patrol", leader: 1, ships: [1, 2, 3] },
          ],
        },
      ),
      changes: [{ tick: 30, ship: 1, status: "STATUS_DEAD" }],
      draws: [1, 2, 3].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "police/lost-escort-leader",
      role: "police",
      description:
        'The same loss in flight: #2 and #3 fly as the wingmen of #1, which is killed at tick 100. At tick 3662 #2 appoints #3, the one with a witchspace drive, whose primary role goes from "wingman" to "police", and offers itself to the new leader.',
      ticks: { first: 0, last: 3700 },
      facts: lawWorld(
        [
          police(1, { group: 9 }),
          police(2, { position: nearPatrol(800, 0, -900), group: 9 }),
          police(3, {
            primaryRole: "interceptor",
            name: "GalCop Viper Interceptor",
            position: nearPatrol(-800, 0, -1800),
            maxSpeed: 520,
            hasHyperspaceMotor: true,
            fuel: 7,
            group: 9,
          }),
        ],
        {
          groups: [
            { id: 9, name: "police patrol", leader: 1, ships: [1, 2, 3] },
          ],
        },
      ),
      changes: [{ tick: 100, ship: 1, status: "STATUS_DEAD" }],
      draws: [1, 2, 3].map((ship) => ({ ship, values: many(60) })),
    }),
    scenario({
      id: "police/wingman-accepted",
      role: "police",
      description:
        'A group member (#2) offers itself to its leader (#1, primary role police, no escort count): configurationEscortGroupLeader (:4769) writes the role "wingman", the leader accepts up to MAX_ESCORTS (ShipEntity.m:11951-11953), and the member flies as its escort (conditionIsEscorting, behaviourEscortMothership). On the next think it is in the escort group already and offers nothing.',
      ticks: { first: 0, last: 3800 },
      facts: lawWorld(
        [
          police(1, { group: 9 }),
          police(2, { position: nearPatrol(800, 0, -900), group: 9 }),
        ],
        {
          groups: [{ id: 9, name: "police patrol", leader: 1, ships: [1, 2] }],
        },
      ),
      draws: [1, 2].map((ship) => ({ ship, values: many(48) })),
    }),
    scenario({
      id: "police/wingman-refused",
      role: "police",
      description:
        "The same offer to a leader with the role police-witchpoint-patrol and no escort count, which takes no escort: the member (#2) gets its old primary role back (:4786-4789) and follows its leader loosely (behaviourFollowGroupLeader, draw :3354).",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          police(1, { primaryRole: "police-witchpoint-patrol", group: 9 }),
          police(2, {
            primaryRole: "police-witchpoint-patrol",
            position: nearPatrol(800, 0, -900),
            group: 9,
          }),
        ],
        {
          groups: [{ id: 9, name: "police patrol", leader: 1, ships: [1, 2] }],
        },
      ),
      draws: [1, 2].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "police/group-separated",
      role: "police",
      description:
        "A group member (#2) 26 km from its leader (#1), beyond the scanner range of 25.6 km, flies to the leader before it offers itself as an escort (conditionGroupIsSeparated, :1860-1863).",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          police(1, { group: 9 }),
          police(2, { position: nearPatrol(0, 0, -26000), group: 9 }),
        ],
        {
          groups: [{ id: 9, name: "police patrol", leader: 1, ships: [1, 2] }],
        },
      ),
      draws: [1, 2].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "police/suspicious-ship",
      role: "police",
      description:
        "Two patrols with a clean ship of a pirate's role (#3) on the scanner. #1 flips 0.25 at conditionCoinFlip (:2564) and follows it at 4 km (conditionScannerContainsSuspiciousShip :2404, configurationSetDestinationToScannedTarget :4612); #2 flips 0.5 and patrols.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld([
        police(1),
        police(2, { position: nearPatrol(0, 3000, -2000) }),
        hull(3, {
          primaryRole: "pirate",
          position: nearPatrol(2000, 1000, 5000),
        }),
      ]),
      draws: [
        // Role, personality, first wake, three scans, then the flip.
        { ship: 1, values: [...many(6), 0.25, ...many(12)] },
        { ship: 2, values: many(24) },
      ],
    }),
    scenario({
      id: "police/lights",
      role: "police",
      description:
        "Lights off at a fine and on in a fight: the first think ends at the fine of a trader (#2) with the lights off (configurationLightsOff, :4835); at tick 100 a pirate (#3) attacks, and the next think turns them on (configurationLightsOn, :4841) and ends in the fight, so they stay on.",
      ticks: { first: 0, last: 260 },
      facts: lawWorld([
        police(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000), bounty: 20 }),
        outlaw(3, 0, nearPatrol(-2000, 500, 7000), { target: 1 }),
      ]),
      changes: [{ tick: 100, ship: 1, alertCondition: 3, aggressor: 3 }],
      injections: [engineEvent(100, 1, "shipBeingAttacked", 3)],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/losing-combat",
      role: "police",
      description:
        "A patrol with less than a quarter of its energy flees (conditionLosingCombat, :1573, behaviourFleeCombat) from the pirate (#2) that it fights.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld([
        police(1, {
          energy: 40,
          alertCondition: 3,
          hasHostileTarget: true,
          target: 2,
          defenseTargets: [2],
          aggressor: 2,
        }),
        outlaw(2, 40, nearPatrol(2000, 1000, 5000), { target: 1 }),
      ]),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "police/equal-offenders",
      role: "police",
      description:
        "Two offenders (#3, #4) with the same bounty of 40 at the same distance from each of two patrols: the scanner's order decides (lower z first, then higher z), from the offset the draw at :705 gives. #1 scans [#3, #2, #4] and draws 0, so it takes #3; #2 scans [#3, #1, #4] and draws 0.5, so it starts at #1 and takes #4.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld([
        police(1),
        police(2, { position: nearPatrol(3000, 0, -4000) }),
        hull(3, { position: nearPatrol(-4000, 0, -3000), bounty: 40 }),
        hull(4, { position: nearPatrol(4000, 0, 3000), bounty: 40 }),
      ]),
      draws: [
        { ship: 1, values: [...many(3), 0, 0, ...many(12)] },
        { ship: 2, values: many(24) },
      ],
    }),
    scenario({
      id: "police/empty-scanner",
      role: "police",
      description:
        'Nothing on the scanner: the three scan conditions still draw (:705) and find nothing, the coin falls on "follow" (0.25) with nobody to follow (a fourth scan), and the patrol takes a waypoint.',
      ticks: { first: 0, last: 72 },
      facts: lawWorld([police(1)]),
      draws: [{ ship: 1, values: [...many(6), 0.25, ...many(12)] }],
    }),
  ];
}

/**
 * Plan 25-04's hunter scenarios (`Resources/AIs/oolite-bountyHunterAI.js`,
 * AI-04), recorded for the ports of plans 25-07, 25-09 and 25-10.
 */
function hunterScenarios(): AiScenario[] {
  /** A hunter's think on one offender with the bounty `bounty`. */
  const halfThreshold = (
    name: string,
    bounty: number,
    description: string,
  ): AiScenario =>
    scenario({
      id: `hunter/${name}`,
      role: "hunter",
      description,
      ticks: { first: 0, last: 72 },
      facts: lawWorld([
        hunter(1),
        outlaw(2, bounty, nearPatrol(2000, 1000, 5000)),
      ]),
      draws: [{ ship: 1, values: many(24) }],
    });
  return [
    scenario({
      id: "hunter/fugitive",
      role: "hunter",
      description:
        "A fugitive (#2, bounty 51) that is far stronger than the hunter (quick 12 against 3.3): the fugitive entry asks for no odds, so the hunter attacks, and again 1 s later.",
      ticks: { first: 0, last: 140 },
      facts: lawWorld([
        hunter(1),
        outlaw(2, 51, nearPatrol(2000, 1000, 5000), {
          engine: { threatAssessment: { full: 16, quick: 12 } },
        }),
      ]),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "hunter/huntable-good-odds",
      role: "hunter",
      description:
        "An offender with a bounty of 40 (above half of the fine threshold of government 3, not above 50) at odds of 3.3 / 2.7 = 1.22: conditionScannerContainsHuntableOffender (:2205) takes it, conditionCombatOddsBad (below 0.65, :1435) is false, and the hunter attacks.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld([hunter(1), outlaw(2, 40, nearPatrol(2000, 1000, 5000))]),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "hunter/huntable-bad-odds",
      role: "hunter",
      description:
        "The same offender at odds of 3.3 / 5.5 = 0.6: the hunter takes it as its target, finds the odds bad and goes on patrol instead.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld([
        hunter(1),
        outlaw(2, 40, nearPatrol(2000, 1000, 5000), {
          engine: { threatAssessment: { full: 7, quick: 5.5 } },
        }),
      ]),
      draws: [{ ship: 1, values: many(24) }],
    }),
    halfThreshold(
      "bounty-at-half-threshold",
      16,
      "A bounty of 16, exactly half of the fine threshold of government 3 (32): the comparison is strictly greater (:2208), so there is nothing to hunt (AI-04).",
    ),
    halfThreshold(
      "bounty-above-half-threshold",
      17,
      "A bounty of 17, one above half of the fine threshold of government 3 (32): the hunter attacks (AI-04).",
    ),
    scenario({
      id: "hunter/distress",
      role: "hunter",
      description:
        "A trader (#2) calls for help against a clean ship (#3) on the hunter's scanner: the hunter listens for calls and attacks the aggressor, and marks nobody, because only a police ship does (:5049-5055).",
      ticks: { first: 0, last: 200 },
      facts: lawWorld([
        hunter(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000) }),
        outlaw(3, 0, nearPatrol(-2000, 500, 7000), { target: 2 }),
      ]),
      injections: [engineEvent(100, 1, "distressMessageReceived", 3, 2)],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "hunter/offence-ignored",
      role: "hunter",
      description:
        "The hunter has no oolite_flag_markOffenders: an offence beside it (offenceCommittedNearby) changes nothing, and a ship that attacks it (#3) gets no mark, only an answer.",
      ticks: { first: 0, last: 120 },
      facts: lawWorld([
        hunter(1),
        hull(2, { position: nearPatrol(2000, 1000, 5000) }),
        outlaw(3, 0, nearPatrol(-2000, 500, 7000), { target: 2 }),
      ]),
      changes: [
        { tick: 99, ship: 3, target: 1 },
        { tick: 100, ship: 1, alertCondition: 3, aggressor: 3 },
      ],
      injections: [
        engineEvent(90, 1, "offenceCommittedNearby", 3, 2),
        engineEvent(100, 1, "shipBeingAttacked", 3),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "hunter/lead-mission-lone",
      role: "hunter",
      description:
        "templateLeadHuntingMission (:6203) for two lone hunters, each the leader of nobody (conditionIsGroupLeader is true without a group). #1 on the lane takes a waypoint and, 30 s later, flies on to it; #2 near the planet with 210 km behind it selects a station (conditionPatrolIsOver under conditionMainPlanetNearby) and flies there.",
      ticks: { first: 0, last: 3700 },
      facts: lawWorld(
        [
          hunter(1),
          hunter(2, {
            position: [30000, 0, 380000],
            distanceTravelled: 210000,
          }),
        ],
        { stations: [PLANET_STATION] },
      ),
      draws: [1, 2].map((ship) => ({ ship, values: many(36) })),
    }),
    scenario({
      id: "hunter/lead-mission-leader",
      role: "hunter",
      description:
        "The leader (#1) of a group of two flies the same mission at its cruise speed; its follower (#2) follows.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          hunter(1, { group: 9 }),
          hunter(2, { position: nearPatrol(800, 0, -900), group: 9 }),
        ],
        {
          groups: [{ id: 9, name: "hunter pack", leader: 1, ships: [1, 2] }],
        },
      ),
      draws: [1, 2].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "hunter/follower",
      role: "hunter",
      description:
        "Two followers of #1: #2 is near and follows (behaviourFollowGroupLeader, draw :3354), and again 15 s later; #3 is 26 km away, beyond the scanner range, and flies to the leader first (conditionGroupIsSeparated, before any scan).",
      ticks: { first: 0, last: 1900 },
      facts: lawWorld(
        [
          hunter(1, { group: 9 }),
          hunter(2, { position: nearPatrol(800, 0, -900), group: 9 }),
          hunter(3, { position: nearPatrol(0, 0, -26000), group: 9 }),
        ],
        {
          groups: [{ id: 9, name: "hunter pack", leader: 1, ships: [1, 2, 3] }],
        },
      ),
      draws: [1, 2, 3].map((ship) => ({ ship, values: many(36) })),
    }),
    scenario({
      id: "hunter/lost-leader",
      role: "hunter",
      description:
        "A pack of three loses its leader (#1) at tick 30. The hunter script sets no leader role, so configurationAppointGroupLeader (:4747) appoints the first ship of the group (#3; none has a witchspace drive) and writes no primary role: a hunter-medium stays one.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          hunter(1, { group: 9 }),
          hunter(2, {
            primaryRole: "hunter-medium",
            position: nearPatrol(800, 0, -900),
            group: 9,
          }),
          hunter(3, {
            primaryRole: "hunter-medium",
            position: nearPatrol(-800, 0, -1800),
            group: 9,
          }),
        ],
        {
          groups: [{ id: 9, name: "hunter pack", leader: 1, ships: [1, 2, 3] }],
        },
      ),
      changes: [{ tick: 30, ship: 1, status: "STATUS_DEAD" }],
      draws: [1, 2, 3].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "hunter/salvage-after-kill",
      role: "hunter",
      description:
        "A hunter with scoops and room attacks a fugitive (#2). At tick 100 the fugitive is destroyed (shipKilledOther) and leaves a pod of food (#3, until then 100 km away) and an empty one (#4): the next think passes over the empty pod, which the scan lists first, finds the filled one (conditionScannerContainsSalvageForMe, :2367-2376) and collects it.",
      ticks: { first: 0, last: 240 },
      facts: lawWorld([
        hunter(1, {
          cargoSpaceCapacity: 5,
          equipment: ["EQ_CARGO_SCOOPS"],
        }),
        outlaw(2, 60, nearPatrol(2000, 1000, 5000)),
        hull(3, {
          primaryRole: "cargopod",
          name: "Cargo container",
          scanClass: "CLASS_CARGO",
          position: nearPatrol(0, 100000, 5100),
          maxSpeed: 0,
          commodity: "food",
        }),
        hull(4, {
          primaryRole: "cargopod",
          name: "Cargo container",
          scanClass: "CLASS_CARGO",
          position: nearPatrol(0, 100000, 4900),
          maxSpeed: 0,
          commodity: null,
        }),
      ]),
      changes: [
        { tick: 101, ship: 2, status: "STATUS_DEAD" },
        { tick: 101, ship: 1, target: null, defenseTargets: [] },
        { tick: 101, ship: 3, position: nearPatrol(2000, 1000, 5100) },
        { tick: 101, ship: 4, position: nearPatrol(2000, 1000, 4900) },
      ],
      injections: [engineEvent(100, 1, "shipKilledOther", 2)],
      draws: [{ ship: 1, values: [...many(3), ...many(21, 0)] }],
    }),
    scenario({
      id: "hunter/empty-scanner",
      role: "hunter",
      description:
        "Nothing on the scanner: the two scan conditions draw (:705) and find nothing, the salvage condition ends at the missing scoops, and the hunter takes a waypoint.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld([hunter(1)]),
      draws: [{ ship: 1, values: many(24) }],
    }),
  ];
}

/**
 * Plan 25-04's defence-ship scenarios (`Resources/AIs/oolite-defenseShipAI.js`,
 * AI-05), recorded for the ports of plans 25-07, 25-09 and 25-10. The station
 * that leads the ships' group stays passive until plan 25-06.
 */
function defenceScenarios(): AiScenario[] {
  /** The station group with the defence ships `ships`, the station as given. */
  const stationGroup = (
    ships: readonly number[],
    station: Partial<StationFacts> = {},
  ): { stations: StationFacts[]; groups: GroupFacts[] } => ({
    stations: [
      {
        ...MAIN_STATION,
        group: 9,
        engine: { threatAssessment: { full: 9.5, quick: 7 } },
        ...station,
      },
    ],
    groups: [
      { id: 9, name: "station group", leader: 100, ships: [100, ...ships] },
    ],
  });
  return [
    scenario({
      id: "defence/repel",
      role: "defence",
      description:
        "A defence ship in a fight with a pirate (#2) of threat 20, 11 km from the station that leads its group: with full energy conditionLosingCombat asks for the odds (:1076-1166), in which the station counts with 9.5, because it is within 25.6 km of the target: 13.8 / 20 is not terrible. behaviourRepelCurrentTarget (:3490) fights on.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          defence(1, {
            position: [0, 2000, 8000],
            group: 9,
            alertCondition: 3,
            hasHostileTarget: true,
            target: 2,
            defenseTargets: [2],
            aggressor: 2,
          }),
          outlaw(2, 40, [2000, 3000, 10000], {
            target: 1,
            engine: { threatAssessment: { full: 20, quick: 15 } },
          }),
        ],
        stationGroup([1]),
      ),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "defence/repel-without-station",
      role: "defence",
      description:
        "The same fight 60 km from the station, which does not count there: 4.3 / 20 is terrible, and the ship flees.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          defence(1, {
            position: [0, 2000, 58000],
            group: 9,
            alertCondition: 3,
            hasHostileTarget: true,
            target: 2,
            defenseTargets: [2],
            aggressor: 2,
          }),
          outlaw(2, 40, [2000, 3000, 60000], {
            target: 1,
            engine: { threatAssessment: { full: 20, quick: 15 } },
          }),
        ],
        stationGroup([1]),
      ),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "defence/mothership-attacking",
      role: "defence",
      description:
        "The defence ship itself is not in a fight, but the station that leads its group has an aggressive target (#2) on the ship's scanner: conditionMothershipIsAttackingHostileTarget (:1730) is true, and the ship takes the target and repels it.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          defence(1, { position: [0, 2000, 8000], group: 9 }),
          outlaw(2, 40, [2000, 3000, 10000], { target: 100 }),
        ],
        stationGroup([1], { target: 2, hasHostileTarget: true }),
      ),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "defence/mothership-attacking-fleeing",
      role: "defence",
      description:
        "The same station whose target flees: the target is not aggressive (:1735), so the fight is over and the ship returns to its home station.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [
          defence(1, { position: [0, 2000, -25200], group: 9 }),
          outlaw(2, 40, [2000, 3000, -20000], { target: 100, isFleeing: true }),
        ],
        stationGroup([1], { target: 2, hasHostileTarget: true }),
      ),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "defence/attacked",
      role: "defence",
      description:
        "A defence ship of the police class sets oolite_flag_markOffenders: it marks a clean pirate (#2) that hits a trader (#3) beside it with 7, and with 7 | 15 = 15 when it is hit itself.",
      ticks: { first: 0, last: 120 },
      facts: lawWorld(
        [
          defence(1, { position: [0, 2000, -25200], group: 9 }),
          outlaw(2, 0, [2000, 3000, -24000], { target: 3 }),
          hull(3, { position: [-2000, 3000, -23000] }),
        ],
        stationGroup([1]),
      ),
      changes: [
        { tick: 99, ship: 2, target: 1 },
        { tick: 100, ship: 1, alertCondition: 3, aggressor: 2 },
      ],
      injections: [
        engineEvent(90, 1, "offenceCommittedNearby", 2, 3),
        engineEvent(100, 1, "shipBeingAttacked", 2),
      ],
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "defence/home-dock",
      role: "defence",
      description:
        "The fight is over and the home station is within the scanner range (conditionHomeStationNearby, :1898): the ship docks there. The station owns the ship it launched (StationEntity.m:1438), which homeStation (:901) reads first.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [defence(1, { position: [0, 0, -25400], group: 9, owner: 100 })],
        stationGroup([1]),
      ),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "defence/home-approach",
      role: "defence",
      description:
        "The home station, here found as the leader of the ship's group (homeStation, :922-933; the ship has no owner), is 40 km away: it only exists (conditionHomeStationExists, :1892), and the ship flies to within 15 km of it.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld(
        [defence(1, { position: [0, 0, 40000], group: 9 })],
        stationGroup([1]),
      ),
      draws: [{ ship: 1, values: many(24) }],
    }),
    scenario({
      id: "defence/no-home-station",
      role: "defence",
      description:
        "Two defence ships without a group and an owner have no home station (homeStation is null): the one near the main station (#1) docks there as at any friendly station, the one 60 km away (#2) flies to it.",
      ticks: { first: 0, last: 72 },
      facts: lawWorld([
        defence(1, { position: [0, 0, -25400] }),
        defence(2, { position: [0, 0, 60000] }),
      ]),
      draws: [1, 2].map((ship) => ({ ship, values: many(24) })),
    }),
  ];
}

/**
 * Plan 25-06's scenarios of the main station (`Resources/AIs/oolite-stationAI.js`,
 * AI-05), recorded for the responder of plan 25-13. The script has no handler
 * before its first evaluation, so each scenario injects its events after tick 61.
 *
 * Line numbers without a file are `oolite-priorityai.js`. A hit on the station
 * carries the engine's mark of 64 (`StationEntity.m:1135-1143`), which the
 * attacker has before the script hears of the hit, as a fact change.
 */
function stationScenarios(): AiScenario[] {
  /** #100's draws: the player's role (:1184), the first wake (:578), then 0.5. */
  const stationDraws = (...values: number[]): AiScenario["draws"] => [
    { ship: 100, values: [0.25, 0.5, ...values, ...many(12)] },
  ];
  /** A clean trader on the station's scanner, the usual victim. */
  const victim = (overrides: Partial<ShipFacts> = {}): ShipFacts =>
    hull(2, { position: [2000, 1000, 5000], ...overrides });
  const hitBy = (tick: number, id: number): Injection =>
    engineEvent(tick, 100, "shipBeingAttacked", id);
  const markOfHit = (tick: number, id: number): FactChange => ({
    tick,
    ship: id,
    bounty: 64,
  });
  const policeHull = (
    id: number,
    position: [number, number, number],
    overrides: Partial<ShipFacts> = {},
  ): ShipFacts =>
    hull(id, {
      primaryRole: "police",
      scanClass: "CLASS_POLICE",
      position,
      ...overrides,
    });

  const offences: AiScenario[] = [
    scenario({
      id: "station/offence-player",
      role: "station",
      description:
        'A green station with a clean trader (#2) and the clean player (#3) on its scanner. Its first evaluation is calm. At tick 120 the player hits the trader: offenceCommittedNearby (:5999-6042) does not excuse the player, marks it with 7 through setBounty ("seen by police"), takes it as a defence target, raises the alert twice, from green to red, takes it as its target and reconsiders. The next evaluation, 0.6 s later, is the fight entry (:3792-3816): one launchDefenseShip and a help request, and the same again after 5 s.',
      ticks: { first: 0, last: 800 },
      facts: stationWorld([
        victim(),
        playerShip(3, { position: [-2000, 500, 7000], target: 2 }),
      ]),
      injections: [engineEvent(120, 100, "offenceCommittedNearby", 3, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/offence-at-red",
      role: "station",
      description:
        "The station is red and fights a pirate (#3) that aims at it. At tick 120 a second pirate (#4) hits the trader (#2): the handler marks #4 with 20 | 7 = 23 and takes it as a defence target, but keeps its own target, because it takes a new one only below red (:6035-6040).",
      ticks: { first: 0, last: 300 },
      facts: stationWorld(
        [
          victim(),
          outlaw(3, 64, [-2000, 500, 7000], { target: 100 }),
          outlaw(4, 20, [3000, 500, 8000], { target: 2 }),
        ],
        { alertLevel: 3, target: 3, defenseTargets: [3] },
      ),
      injections: [engineEvent(120, 100, "offenceCommittedNearby", 4, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/offence-beyond-scanner",
      role: "station",
      description:
        "A pirate (#3) 26 km away hits a trader (#2) on the scanner: the handler asks for the distance of the attacker only (:6001) and does nothing.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim(),
        outlaw(3, 20, [0, 25000, 7200], { target: 2 }),
      ]),
      injections: [engineEvent(120, 100, "offenceCommittedNearby", 3, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/offence-swapped",
      role: "station",
      description:
        "Attacker and victim are clean (:6004-6020). A trader (#2) hits a ship with a pirate's role (#3) that fights: the handler swaps them, marks #3 with 7 and takes it as its target.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim({ target: 3 }),
        outlaw(3, 0, [-2000, 500, 7000], { target: 2 }),
      ]),
      injections: [engineEvent(120, 100, "offenceCommittedNearby", 2, 3)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/offence-npc-friendly-fire",
      role: "station",
      description:
        "A clean hunter (#4) that aims at a pirate (#3) hits the trader (#2): friendly fire (:6021-6030). Nobody is marked, the pirate becomes a defence target, and neither the alert nor the next evaluation changes.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim(),
        outlaw(3, 20, [-2000, 500, 7000], { target: 4 }),
        hull(4, {
          primaryRole: "hunter",
          position: [3000, 500, 8000],
          hasHostileTarget: true,
          target: 3,
        }),
      ]),
      injections: [engineEvent(120, 100, "offenceCommittedNearby", 4, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/offence-by-police",
      role: "station",
      description:
        "A police ship (#3) hits a trader with a bounty (#2) it aims at. The patrols' handler ignores police (:5125-5128), the station's does not: the police ship is marked with 7, becomes a defence target and the target, and a defence ship is launched at it.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim({ bounty: 12 }),
        policeHull(3, [-2000, 500, 7000], {
          hasHostileTarget: true,
          target: 2,
        }),
      ]),
      injections: [engineEvent(120, 100, "offenceCommittedNearby", 3, 2)],
      draws: stationDraws(),
    }),
  ];

  /** Red, against a pirate (#3) that aims at the trader (#2); #4 hits the station. */
  const switchAtRed = (
    id: string,
    description: string,
    draws: AiScenario["draws"],
    changes: FactChange[] = [],
  ): AiScenario =>
    scenario({
      id,
      role: "station",
      description,
      ticks: { first: 0, last: 240 },
      facts: stationWorld(
        [
          victim(),
          outlaw(3, 64, [-2000, 500, 7000], { target: 2 }),
          outlaw(4, 64, [3000, 500, 8000], { target: 100 }),
        ],
        { alertLevel: 3, target: 3, defenseTargets: [3] },
      ),
      changes,
      injections: [hitBy(120, 4)],
      draws,
    });
  /** A trader (#2) that aims at a pirate (#3) hits the green station. */
  const accident = (
    id: string,
    description: string,
    value: number,
  ): AiScenario =>
    scenario({
      id,
      role: "station",
      description,
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim({ target: 3, hasHostileTarget: true }),
        outlaw(3, 20, [-2000, 500, 7000], { target: 2 }),
      ]),
      changes: [markOfHit(120, 2)],
      injections: [hitBy(120, 2)],
      draws: stationDraws(0.5, value),
    });
  const hits: AiScenario[] = [
    scenario({
      id: "station/attacked-by-player",
      role: "station",
      description:
        "The player (#3) aims at the green station without a target and hits it (:5819-5898): the alert goes to red in two steps, the player becomes a defence target and, because there is no hostile target yet, the target; a defence ship is launched 0.6 s later.",
      ticks: { first: 0, last: 300 },
      facts: stationWorld([
        playerShip(3, { position: [-2000, 500, 7000], target: 100 }),
      ]),
      changes: [markOfHit(120, 3)],
      injections: [hitBy(120, 3)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/attacked-again",
      role: "station",
      description:
        "The player (#3), the target and a known defence target of the red station, hits it twice. With full energy the handler changes nothing: no reconsideration (:5868-5876), no switch, because the target aims at the station (:5884), and no draw.",
      ticks: { first: 0, last: 300 },
      facts: stationWorld(
        [
          playerShip(3, {
            position: [-2000, 500, 7000],
            bounty: 64,
            target: 100,
          }),
        ],
        { alertLevel: 3, target: 3, defenseTargets: [3] },
      ),
      injections: [hitBy(120, 3), hitBy(150, 3)],
      draws: stationDraws(),
    }),
    accident(
      "station/attacked-accident-ignored",
      "A trader (#2) in a fight with a pirate hits the green station without aiming at it. The draw 0.11 is above 0.1 (:5844): the hit is ignored.",
      0.11,
    ),
    accident(
      "station/attacked-accident-taken",
      "The same hit with the draw 0.09 (:5844): the station takes it for an attack, goes to red and takes the trader as its target.",
      0.09,
    ),
    scenario({
      id: "station/attacked-by-ally",
      role: "station",
      description:
        "A police ship (#3) that aims at a pirate (#4) hits the station: the main station is allied with the police (:647-655), so the hit is ignored before the draw.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        policeHull(3, [-2000, 500, 7000], {
          hasHostileTarget: true,
          target: 4,
        }),
        outlaw(4, 20, [3000, 500, 8000], { target: 3 }),
      ]),
      changes: [markOfHit(120, 3)],
      injections: [hitBy(120, 3)],
      draws: stationDraws(),
    }),
    switchAtRed(
      "station/switch-kept",
      "The red station fights a pirate (#3) that aims at a trader; a second pirate (#4) hits the station. The target is aggressive and does not aim at the station, so the handler draws (:5887): 0.21 keeps the target.",
      stationDraws(0.21),
    ),
    switchAtRed(
      "station/switch-taken",
      "The same hit with the draw 0.19 (:5887): the second pirate becomes the target.",
      stationDraws(0.19),
    ),
    switchAtRed(
      "station/switch-fleeing",
      "The same hit while the target runs away: the handler switches without a draw (:5879-5883).",
      stationDraws(),
      [{ tick: 110, ship: 3, isFleeing: true }],
    ),
    scenario({
      id: "station/attacked-player-unaimed",
      role: "station",
      description:
        "The friendly-fire test of a hit by the player (:5848, :988-1028) in the case that favours the player most: the alert is yellow without a target (a red start, one step down at the first evaluation), the player (#3) aims at nothing and is clean, as the station is. It is in none of the station's four friendly categories with its role player-unknown, so the hit counts: red, defence target, target.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([playerShip(3, { position: [-2000, 500, 7000] })], {
        alertLevel: 3,
      }),
      injections: [hitBy(120, 3)],
      draws: stationDraws(),
    }),
  ];

  /** Green with the old target #3, which aims at the trader (#2). */
  const oldTarget = (
    id: string,
    description: string,
    offender: ShipFacts,
    injections: Injection[],
    draws: AiScenario["draws"],
  ): AiScenario =>
    scenario({
      id,
      role: "station",
      description,
      ticks: { first: 0, last: 240 },
      facts: stationWorld(
        [victim(), outlaw(3, 28, [-2000, 500, 7000], { target: 2 }), offender],
        { target: 3, defenseTargets: [3] },
      ),
      injections,
      draws,
    });
  const old: AiScenario[] = [
    oldTarget(
      "station/old-target-offence",
      "Green with the target a distress call left behind (#3). A second pirate (#4) hits the trader (#2): the first step goes to yellow, where a target makes the computed condition red, so the second step does nothing (OOJSStation.m:539). #4 is marked and becomes the target without a draw; the next evaluation is calm and lowers the alert to green.",
      outlaw(4, 20, [3000, 500, 8000], { target: 2 }),
      [engineEvent(120, 100, "offenceCommittedNearby", 4, 2)],
      stationDraws(),
    ),
    oldTarget(
      "station/old-target-hit-kept",
      "Green with the old target #3. A second pirate (#4) that aims at the station hits it: the alert stops at yellow, #4 becomes a defence target, and the draw 0.21 (:5887) keeps the old target.",
      outlaw(4, 64, [3000, 500, 8000], { target: 100 }),
      [hitBy(120, 4)],
      stationDraws(0.5, 0.21),
    ),
    oldTarget(
      "station/old-target-hit-switched",
      "The same hit with the draw 0.19 (:5887): yellow again, and #4 becomes the target.",
      outlaw(4, 64, [3000, 500, 8000], { target: 100 }),
      [hitBy(120, 4)],
      stationDraws(0.5, 0.19),
    ),
  ];

  /** A call for help of `sender` against `aggressor`. */
  const callForHelp = (
    tick: number,
    aggressor: number,
    sender: number,
  ): Injection =>
    engineEvent(tick, 100, "distressMessageReceived", aggressor, sender);
  /** The trader (#2) calls against the pirate (#3), then something of #4. */
  const duringDistress = (
    id: string,
    description: string,
    offender: ShipFacts,
    injection: Injection,
    draws: AiScenario["draws"],
  ): AiScenario =>
    scenario({
      id,
      role: "station",
      description,
      ticks: { first: 0, last: 720 },
      facts: stationWorld([
        victim(),
        outlaw(3, 20, [-2000, 500, 7000], { target: 2 }),
        offender,
      ]),
      injections: [callForHelp(120, 3, 2), injection],
      draws,
    });
  const distress: AiScenario[] = [
    scenario({
      id: "station/distress",
      role: "station",
      description:
        "A trader (#2) on the scanner calls for help against a pirate (#3), followed for 45 s from green. The call marks the pirate with 20 | 8 = 28. The evaluation 0.6 s later takes the pirate as the target first and raises the alert then, so it stops at yellow (:3925-3930); it launches a defence ship and asks its group for help, which reaches the station itself and makes the pirate a defence target. The same 20 s later. At 40 s the call is older than 30 s (:2600): a calm evaluation lowers the alert to green and leaves the target.",
      ticks: { first: 0, last: 5520 },
      facts: stationWorld([
        victim(),
        outlaw(3, 20, [-2000, 500, 7000], { target: 2 }),
      ]),
      injections: [callForHelp(120, 3, 2)],
      draws: stationDraws(),
    }),
    duringDistress(
      "station/distress-then-offence",
      "The yellow part of station/distress: 5 s after the call a second pirate (#4) hits the trader. The alert stays yellow, #4 is marked and becomes the target; the evaluation it asks for answers the call again and turns back to #3. No fight entry runs.",
      outlaw(4, 20, [3000, 500, 8000], { target: 2 }),
      engineEvent(600, 100, "offenceCommittedNearby", 4, 2),
      stationDraws(),
    ),
    duringDistress(
      "station/distress-then-hit",
      "The yellow part of station/distress: 5 s after the call a second pirate (#4) that aims at the station hits it. The alert stays yellow, and the handler goes through its target switch (:5877-5892), where the draw 0.19 takes #4; the evaluation it asks for answers the call again and turns back to #3. No fight entry runs.",
      outlaw(4, 64, [3000, 500, 8000], { target: 100 }),
      hitBy(600, 4),
      stationDraws(0.5, 0.19),
    ),
    scenario({
      id: "station/distress-beyond-scanner",
      role: "station",
      description:
        "The caller (#2) is on the scanner, the pirate (#3) 26 km away: no mark, and the answer goes to the caller (:3934-3937) without a launch, a target or an alert.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim(),
        outlaw(3, 20, [0, 25000, 7200], { target: 2 }),
      ]),
      injections: [callForHelp(120, 3, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/distress-sender-beyond-scanner",
      role: "station",
      description:
        "The pirate (#3) is on the scanner, the caller (#2) 26 km away: the pirate is marked with 28, and the next evaluation drops the call (:2600) and is calm.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim({ position: [0, 25000, 7200] }),
        outlaw(3, 20, [-2000, 500, 7000], { target: 2 }),
      ]),
      injections: [callForHelp(120, 3, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/distress-swapped",
      role: "station",
      description:
        "A pirate with a bounty of 50 (#3) calls for help against a clean hunter (#2). The hunter is marked with 8, which is less than 50, so the answer swaps them (:3918-3923): the caller becomes the target and the defence ship is launched at it.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        victim({ primaryRole: "hunter", target: 3, hasHostileTarget: true }),
        outlaw(3, 50, [-2000, 500, 7000], { target: 2 }),
      ]),
      injections: [callForHelp(120, 2, 3)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/distress-expired",
      role: "station",
      description:
        "The red station fights a pirate (#4) that aims at it when a trader (#2) calls for help against another (#3): the fight entry comes first at every evaluation. After 33 s the target dies. The station is yellow one evaluation later, and at the next one, more than 30 s after the call, the call is dropped (:2600) without an answer.",
      ticks: { first: 0, last: 5100 },
      facts: stationWorld(
        [
          victim(),
          outlaw(3, 20, [-2000, 500, 7000], { target: 2 }),
          outlaw(4, 64, [3000, 500, 8000], { target: 100 }),
        ],
        { alertLevel: 3, target: 4, defenseTargets: [4] },
      ),
      changes: [{ tick: 4000, ship: 4, status: "STATUS_DEAD" }],
      injections: [callForHelp(120, 3, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/distress-police-aggressor",
      role: "station",
      description:
        "A pirate (#2) calls for help against a police ship (#3): the handler ignores police (:5979-5982), so there is no mark, no call to answer and no evaluation.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld([
        outlaw(2, 20, [2000, 1000, 5000], { target: 3 }),
        policeHull(3, [-2000, 500, 7000], {
          hasHostileTarget: true,
          target: 2,
        }),
      ]),
      injections: [callForHelp(120, 3, 2)],
      draws: stationDraws(),
    }),
    scenario({
      id: "station/help-request",
      role: "station",
      description:
        "A defence ship of the station's group (#4) asks for help against a pirate (#3). `!this.ship.alertCondition == 3` (:5963) is false at every level, so the green station takes the pirate as a defence target and as its target and reconsiders nothing.",
      ticks: { first: 0, last: 240 },
      facts: stationWorld(
        [
          outlaw(3, 20, [-2000, 500, 7000], { target: 4 }),
          policeHull(4, [3000, 500, 8000], {
            primaryRole: "defense_ship",
            group: 9,
            hasHostileTarget: true,
            target: 3,
          }),
        ],
        { members: [4] },
      ),
      injections: [engineEvent(120, 100, "helpRequestReceived", 4, 3)],
      draws: stationDraws(),
    }),
  ];

  /** The red station fights #3 until `changes` end it; the first evaluation launches. */
  const standDown = (
    id: string,
    description: string,
    change: Omit<FactChange, "tick" | "ship">,
    accuracy: number,
  ): AiScenario =>
    scenario({
      id,
      role: "station",
      description,
      ticks: { first: 0, last: 1500 },
      facts: stationWorld(
        [outlaw(3, 64, [-2000, 500, 7000], { target: 100 })],
        { alertLevel: 3, target: 3, defenseTargets: [3], accuracy },
      ),
      changes: [{ tick: 120, ship: 3, ...change }],
      draws: stationDraws(),
    });
  const down: AiScenario[] = [
    standDown(
      "station/stand-down-out-of-range",
      "The target flies beyond the scanner. The next evaluation drops it (:4868-4878), which also takes it from the defence targets (ShipEntity.m:8774-8797) and sends shipTargetLost, whose handler asks for another evaluation; the same evaluation lowers the alert to yellow, and the one it asked for, 1.1 s later with the accuracy 0, to green.",
      { position: [-2000, 26000, 7000] },
      0,
    ),
    standDown(
      "station/stand-down-target-gone",
      "The target is gone without an event, so the station is red without a target: the fight entry lowers the alert to yellow (:3811-3814), and the calm evaluation 5 s later to green.",
      { status: "STATUS_DEAD" },
      5,
    ),
    standDown(
      "station/stand-down-target-calm",
      "The target stays on the scanner and fights no longer: the same steps to yellow and, 5 s later, to green, and the station keeps the target.",
      { hasHostileTarget: false, target: null },
      5,
    ),
  ];

  const calm: AiScenario[] = [
    scenario({
      id: "station/calm-empty",
      role: "station",
      description:
        "Nothing on the scanner (the trader #2 is 31 km away): one scan, one draw for its offset (:705), and the patrol entry, whose condition conditionScannerContainsPatrol no file of Oolite defines, so the entry has none (:118-128): launchPatrol, then 60 s of rest.",
      ticks: { first: 0, last: 7300 },
      facts: stationWorld([hull(2, { position: [0, 30000, 7000] })]),
      draws: stationDraws(),
    }),
    scenario({
      id: "station/calm-foreign-patrol",
      role: "station",
      description:
        "A station patrol (#3) on the scanner that is not in the station's group: the patrol entry asks the group, not the scanner, and launches another.",
      ticks: { first: 0, last: 120 },
      facts: stationWorld([
        policeHull(3, [-2000, 500, 7000], {
          primaryRole: "police-station-patrol",
        }),
      ]),
      draws: stationDraws(),
    }),
    scenario({
      id: "station/calm-own-patrol",
      role: "station",
      description:
        "A station patrol (#3) in the station's group: the patrol entry runs and launches nothing (:3863-3873).",
      ticks: { first: 0, last: 120 },
      facts: stationWorld(
        [
          policeHull(3, [-2000, 500, 7000], {
            primaryRole: "police-station-patrol",
            group: 9,
          }),
        ],
        { members: [3] },
      ),
      draws: stationDraws(),
    }),
    scenario({
      id: "station/calm-salvage",
      role: "station",
      description:
        "A cargo container with food (#3) on the scanner: conditionScannerContainsSalvage (:2331) is true and the salvager entry calls launchScavenger.",
      ticks: { first: 0, last: 120 },
      facts: stationWorld([
        hull(3, {
          primaryRole: "cargopod",
          name: "Cargo container",
          scanClass: "CLASS_CARGO",
          position: [-2000, 500, 7000],
          maxSpeed: 0,
          commodity: "food",
        }),
      ]),
      draws: stationDraws(),
    }),
  ];

  /** Two pirates hit the trader (#2), `first` before `second`; `first` dies. */
  const twoOffenders = (
    id: string,
    first: number,
    second: number,
  ): AiScenario =>
    scenario({
      id,
      role: "station",
      description: `Two pirates hit the trader (#2), #${String(first)} first: it becomes the target, #${String(second)} only a defence target. #${String(first)} dies and the engine reports the lost target (shipTargetLost): nothing in the script or the engine (ShipEntity.m:8774-8797) takes #${String(second)} in its place, and the alert falls to yellow and to green with #${String(second)} still a defence target.`,
      ticks: { first: 0, last: 1200 },
      facts: stationWorld([
        victim(),
        outlaw(3, 20, [-2000, 500, 7000], { target: 2 }),
        outlaw(4, 20, [3000, 500, 8000], { target: 2 }),
      ]),
      changes: [{ tick: 300, ship: first, status: "STATUS_DEAD" }],
      injections: [
        engineEvent(120, 100, "offenceCommittedNearby", first, 2),
        engineEvent(130, 100, "offenceCommittedNearby", second, 2),
        {
          tick: 300,
          ship: 100,
          op: { kind: "event", name: "shipTargetLost", args: [null] },
        },
      ],
      draws: stationDraws(),
    });

  return [
    ...offences,
    ...hits,
    ...old,
    ...distress,
    ...down,
    ...calm,
    twoOffenders("station/two-offenders-low-first", 3, 4),
    twoOffenders("station/two-offenders-high-first", 4, 3),
  ];
}

/**
 * Plan 23-10's pirate scenarios, recorded for Phase 23.1's port (D-19). No
 * cargo pod is ever present, and every scenario's description says so. Salvage
 * collection, which those recorded texts still call Phase 24's, is ported
 * (plan 24-15) and tested in `tests/sim/npc/salvage.test.ts`.
 */
function pirateScenarios(): AiScenario[] {
  const NO_PODS =
    "No cargo pod is present: salvage collection is Phase 24's and hiding pods from the salvage predicate is the pirate port's (Phase 23.1, 23-RESEARCH Pitfall 6).";
  /** Off the space lanes, 200 km from the station, far from sun and planet. */
  const OFF_LANE: [number, number, number] = [200000, 0, 1000];
  const near = (
    dx: number,
    dy: number,
    dz: number,
  ): [number, number, number] => [
    OFF_LANE[0] + dx,
    OFF_LANE[1] + dy,
    OFF_LANE[2] + dz,
  ];
  const pirateWorld = (
    ships: ShipFacts[],
    more: Parameters<typeof world>[1] = {},
  ): WorldFacts =>
    world(ships, {
      roleCategories: PIRATE_CATEGORIES,
      locations: LURK_LOCATIONS,
      ...more,
    });
  /** A trader (trader AI) a pirate can rob: its hold is 20 t. */
  const victim = (id: number, overrides: Partial<ShipFacts> = {}): ShipFacts =>
    trader(id, {
      position: near(0, 3000, 4000),
      orientation: FACING_AWAY,
      collisionRadius: 55,
      engine: TRADER_THREAT,
      ...overrides,
    });
  /** Pirate leader #1, pirate #2 and pirate fighter #3 in group 9. */
  const pack = (): { ships: ShipFacts[]; groups: GroupFacts[] } => ({
    ships: [
      pirate(1, { position: OFF_LANE, group: 9 }),
      pirate(2, { position: near(1000, 500, 1500), group: 9 }),
      pirate(3, {
        role: "pirateFighter",
        primaryRole: "pirate-light-fighter",
        name: "Sidewinder",
        position: near(-1000, -500, 2000),
        group: 9,
        equipment: [],
        cargoSpaceCapacity: 0,
      }),
    ],
    groups: [{ id: 9, name: "pirate pack", leader: 1, ships: [1, 2, 3] }],
  });
  const packWorld = (extra: ShipFacts[] = []): WorldFacts => {
    const p = pack();
    return pirateWorld([...extra, ...p.ships], { groups: p.groups });
  };
  return [
    scenario({
      id: "pirate/lurk",
      role: "pirate",
      description: `A lone pirate with cargo scoops and an empty hold, 200 km off the space lanes and far from the sun, the planet and the station: no victim, no hunter, not enough loot, so templateLeadPirateMission's lurk entry runs configurationSetDestinationToPirateLurk (:4555-4605), which finds no lane under it, draws the lurk code (:4586; 0.75 picks LANE_PS) and asks system.locationFromCode for it. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld([pirate(1, { position: OFF_LANE })]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.5, 0.5, 0.5, 0.5, 0.75] }],
    }),
    scenario({
      id: "pirate/victim-scan",
      role: "pirate",
      description: `A lone pirate with two traders (trader AI) on its scanner: conditionScannerContainsPirateVictims walks the scan from the offset checkScannerWithPredicate draws (:705), takes the first victim from there as its scanned target, and finds the odds against that trader not good (:1448-1452), so it lurks. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld([
        victim(1, { engine: { threatAssessment: { full: 4.1, quick: 3.0 } } }),
        victim(2, {
          position: near(-4000, -2000, 6000),
          engine: { threatAssessment: { full: 4.1, quick: 3.0 } },
        }),
        pirate(3, { position: OFF_LANE }),
      ]),
      draws: [
        { ship: 1, values: many(12) },
        { ship: 2, values: many(12) },
        { ship: 3, values: [0.25, 0.5, 0.5, 0.75, ...many(10)] },
      ],
    }),
    scenario({
      id: "pirate/rob-odds-good",
      role: "pirate",
      description: `A lone pirate (3.3) against a lone trader (quick 2.6): the odds are good (1.27, :1448-1452) but not excellent, so behaviourRobTarget (:3594-3704) computes Oolite's demand from the trader's 20 t hold (ceil(20/20 x (1 + draw :3619 + (8 - 3)/8)), capped by its own free hold and 5 t per scooping ship, at least 2), records it in its own oolite_intership.cargodemanded, writes cargodemand into the trader's, attacks, sends the priority-1 pirate demand and asks its (lone) group for help. From the robbing think on the pirate has a hostile target (Oolite's performAttack). ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      // The pirate thinks first, before the trader has installed its
      // handlers, so the demand broadcast reaches no handler here (the
      // trader's reply is pirate/comms-target-attacks).
      facts: pirateWorld([pirate(1, { position: OFF_LANE }), victim(2)]),
      changes: [{ tick: 61, ship: 1, hasHostileTarget: true }],
      draws: [
        { ship: 1, values: [0.25, 0.5, 0.5, ...many(12)] },
        { ship: 2, values: many(12) },
      ],
    }),
    scenario({
      id: "pirate/rob-odds-excellent",
      role: "pirate",
      description: `A pack of three (pirate leader #1, pirate #2, both with cargo scoops, and pirate fighter #3 without) against a lone trader #4: the leader's odds are excellent (:1454-1458), so the demand takes the second draw (:3624) and is recorded with the group leader (itself); only the scooping ships count towards the cap (:3628-3656). ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: packWorld([victim(4)]),
      changes: [{ tick: 61, ship: 1, hasHostileTarget: true }],
      draws: [1, 2, 3, 4].map((ship) => ({ ship, values: many(16) })),
    }),
    scenario({
      id: "pirate/comms-target-attacks",
      role: "pirate",
      description: `pirate/rob-odds-good with the trader thinking first (its handlers installed): the pirate's demand goes out as a comms broadcast (ShipEntity.m:12373-12397) and the trader, which has no hostile target, gets commsMessageReceived from a hostile sender that targets it (:5024-5035): it targets the pirate, attacks and reconsiders at once. ${NO_PODS}`,
      ticks: { first: 0, last: 120 },
      facts: pirateWorld([victim(1), pirate(2, { position: OFF_LANE })]),
      changes: [{ tick: 61, ship: 2, hasHostileTarget: true }],
      draws: [
        { ship: 1, values: many(16) },
        { ship: 2, values: [0.25, 0.5, 0.5, ...many(16)] },
      ],
    }),
    scenario({
      id: "pirate/losing-flees",
      role: "pirate",
      description: `A pirate at a fifth of its energy in combat with an aggressive trader that targets it: conditionLosingCombat (:1573-1679) is true and behaviourFleeCombat (:3163-3288) flees from it (the pirate has no witchspace drive). ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld([
        pirate(1, {
          position: OFF_LANE,
          energy: 32,
          alertCondition: 3,
          target: 2,
          defenseTargets: [2],
          aggressor: 2,
          hasHostileTarget: true,
        }),
        raider(2, 1, {
          primaryRole: "trader",
          name: "Python",
          position: near(0, 2000, 3000),
          bounty: 0,
          isPirate: false,
          engine: TRADER_THREAT,
        }),
      ]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.5, ...many(12)] }],
    }),
    scenario({
      id: "pirate/hunters-on-scanner",
      role: "pirate",
      description: `A lone pirate with a bounty hunter (primary role hunter, oolite-bounty-hunter) 6 km away: conditionScannerContainsHunters (:2223-2228) takes it as the scanned target and behaviourLeaveVicinityOfTarget flies away from it. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld([
        pirate(1, { position: OFF_LANE }),
        hull(2, {
          primaryRole: "hunter",
          name: "Cobra Mark III",
          position: near(0, 3000, 5000),
          engine: TRADER_THREAT,
        }),
      ]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.5, ...many(12)] }],
    }),
    scenario({
      id: "pirate/enough-loot-planet",
      role: "pirate",
      description: `A lone pirate with 15 of 20 t loaded (5 t free is under a third of its hold: enough loot, :2091-2129) just above the planet, the only station a GalCop one (hostile to a pirate with a bounty): templateReturnToBaseOrPlanet (:6344-6388) finds no friendly station and no selected planet, then the entry whose condition is the undefined conditionPlanetExists, which Oolite's walk treats as absent and so true (:117-127): configurationSelectPlanet draws the planet (:4223) and behaviourReconsider wakes it again; the next think sets the planet as its destination, is within its radius + 100 m and lands: behaviourLandOnPlanet calls performLandOnPlanet. ${NO_PODS}`,
      ticks: { first: 0, last: 200 },
      facts: pirateWorld([
        pirate(1, {
          position: [0, 0, 400000 - 20050],
          cargoSpaceUsed: 15,
          cargoList: [{ commodity: "computers", quantity: 15 }],
        }),
      ]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.5, ...many(12)] }],
    }),
    scenario({
      id: "pirate/fighter-follow-leader",
      role: "pirate",
      description: `A pack of three (pirate leader #1, pirate #2, pirate fighter #3) with no victim: the leader lurks, the pirate follower takes behaviourFollowGroupLeader (:3341-3357; its desired range draws at :3354), and the fighter, which has a mothership (:2581-2584), flies to its group leader. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: packWorld(),
      draws: [1, 2, 3].map((ship) => ({ ship, values: many(16) })),
    }),
    scenario({
      id: "pirate/fighter-leader-dies",
      role: "pirate",
      description: `The pack of pirate/fighter-follow-leader; at tick 200 the leader is killed and leaves its group (OOShipGroup.m:146-157), and both survivors reconsider: the pirate #2 runs configurationAppointGroupLeader (:4747-4767), which appoints the group's first ship (no ship has a witchspace drive); Oolite's removal moved the last member into the leader's slot (OOShipGroup.m:268-296), so the new leader is the fighter #3, and #2 follows it (:3354). The fighter, now leading, has no mothership and no pirate leader on its scanner, so it takes templateReturnToBaseOrPlanet: the undefined conditionPlanetExists entry selects the planet (:4223) and the next think heads for it. ${NO_PODS}`,
      ticks: { first: 0, last: 400 },
      facts: packWorld(),
      changes: [{ tick: 200, ship: 1, status: "STATUS_DEAD" }],
      injections: [
        { tick: 200, ship: 2, op: { kind: "reconsiderNow" } },
        { tick: 200, ship: 3, op: { kind: "reconsiderNow" } },
      ],
      draws: [1, 2, 3].map((ship) => ({ ship, values: many(24) })),
    }),
    scenario({
      id: "pirate/repel-hostiles-after-demand",
      role: "pirate",
      description: `A pirate leader #1 and pirate #2 (group 9) rob a lone trader #4: the demand is recorded with the leader (:3670-3677). At the leader's next think, not in combat, templateLeadPirateMission's victim entry runs configurationForgetCargoDemand (:4794-4816), which deletes the demand and sets oolite_cargoDropped to 0 on every group member, and the leader lurks (the robbed trader is its last victim). At tick 700 the leader is set three defense targets: #5 aggressive but out of scanner range, #6 aggressive and in range, #7 in range but not aggressive; and the leader reconsiders. conditionCargoDemandsMet (:2028-2085) finds no demand with oolite_cargoDropped 0 and is true; conditionInCombatWithHostiles (:1525-1566) walks the defense targets from the end, removing #7 mid-loop (removeDefenseTarget) before it finds #6; configurationAcquireHostileCombatTarget (:4085-4146) removes the leader's current target, the trader, with removeDefenseTarget, then loops over #5 and #6: #6 passes the test and Oolite assigns dts[0], #5. ${NO_PODS}`,
      ticks: { first: 0, last: 900 },
      facts: pirateWorld(
        [
          pirate(1, { position: OFF_LANE, group: 9 }),
          pirate(2, { position: near(1000, 500, 1500), group: 9 }),
          victim(4),
          hull(5, {
            position: near(0, 0, 60000),
            cargoSpaceCapacity: 0,
            hasHostileTarget: true,
            alertCondition: 3,
            target: 1,
            engine: TRADER_THREAT,
          }),
          hull(6, {
            position: near(0, 0, 80000),
            cargoSpaceCapacity: 0,
            hasHostileTarget: true,
            alertCondition: 3,
            target: 1,
            engine: TRADER_THREAT,
          }),
          hull(7, {
            position: near(0, 0, 100000),
            cargoSpaceCapacity: 0,
            engine: TRADER_THREAT,
          }),
        ],
        { groups: [{ id: 9, name: "pirate pack", leader: 1, ships: [1, 2] }] },
      ),
      changes: [
        { tick: 61, ship: 1, hasHostileTarget: true },
        { tick: 700, ship: 6, position: near(0, -3000, 3000) },
        { tick: 700, ship: 7, position: near(3000, 0, 3000) },
        { tick: 700, ship: 1, defenseTargets: [5, 6, 7] },
      ],
      injections: [{ tick: 700, ship: 1, op: { kind: "reconsiderNow" } }],
      draws: [1, 2, 4].map((ship) => ({ ship, values: many(32) })),
    }),
  ];
}

/**
 * Plan 23-10, Task 3: the pirate freighter and interceptor roles, the
 * shared attack responses' draw sites, and the trader's two other
 * station-choice draws, so every reachable `Math.random()` site of the
 * manifest is recorded. No cargo pod is present in any of them.
 */
function freighterAndInterceptorScenarios(): AiScenario[] {
  const NO_PODS =
    "No cargo pod is present: salvage collection is Phase 24's and hiding pods from the salvage predicate is the pirate port's (Phase 23.1, 23-RESEARCH Pitfall 6).";
  const OFF_LANE: [number, number, number] = [200000, 0, 1000];
  const near = (
    dx: number,
    dy: number,
    dz: number,
  ): [number, number, number] => [
    OFF_LANE[0] + dx,
    OFF_LANE[1] + dy,
    OFF_LANE[2] + dz,
  ];
  const pirateWorld = (
    ships: ShipFacts[],
    more: Parameters<typeof world>[1] = {},
  ): WorldFacts =>
    world(ships, {
      roleCategories: PIRATE_CATEGORIES,
      locations: LURK_LOCATIONS,
      ...more,
    });
  /** A pirate freighter (pirate freighter AI): a 40 t hold, a witchspace drive. */
  const freighter = (
    id: number,
    overrides: Partial<ShipFacts> = {},
  ): ShipFacts =>
    pirate(id, {
      role: "pirateFreighter",
      primaryRole: "pirate-medium-freighter",
      name: "Python",
      position: OFF_LANE,
      cargoSpaceCapacity: 40,
      hasHyperspaceMotor: true,
      fuel: 7,
      mass: 214737,
      ...overrides,
    });
  /** A pirate fighter (pirate fighter AI) with no scoops and no hold. */
  const fighter = (
    id: number,
    position: [number, number, number],
    overrides: Partial<ShipFacts> = {},
  ): ShipFacts =>
    pirate(id, {
      role: "pirateFighter",
      primaryRole: "pirate-light-fighter",
      name: "Sidewinder",
      position,
      equipment: [],
      cargoSpaceCapacity: 0,
      ...overrides,
    });
  /** A pirate interceptor (pirate interceptor AI) on a local patrol. */
  const interceptor = (
    id: number,
    position: [number, number, number],
    overrides: Partial<ShipFacts> = {},
  ): ShipFacts =>
    pirate(id, {
      role: "pirateInterceptor",
      primaryRole: "pirate-interceptor",
      name: "Asp Mark II",
      position,
      equipment: [],
      cargoSpaceCapacity: 0,
      distanceTravelled: 0,
      ...overrides,
    });
  const fleet = (
    ids: readonly number[],
  ): { ship: number; values: readonly number[] }[] =>
    ids.map((ship) => ({ ship, values: many(24) }));
  /** The freighter #1 and its fighters, one facts group led by the freighter. */
  const group = (members: readonly number[]): GroupFacts[] => [
    { id: 9, name: "pirate pack", leader: 1, ships: [...members] },
  ];
  /**
   * The six spacelane patrol cases of waypointsSpacelanePatrol
   * (:6476-6574) for the scenarios' planet (z 400 km, radius 20 km) and sun
   * (z -900 km, radius 80 km): near the witchpoint, near the planet, near
   * the sun, on lane 1, on lane 2 (Oolite's unnormalised dot product,
   * :6537), on lane 3.
   */
  const LANES: readonly [number, number, number][] = [
    [3000, 2000, 5000],
    [30000, 0, 400000],
    [100000, 0, -900000],
    [10000, 0, 100000],
    [60000, 0, 0],
    [700000, 0, -100000],
  ];
  /** System 7 with the raiders' home system 3 one jump away. */
  const RAID_SYSTEM: WorldFacts["system"] = {
    ...ROUTE_SYSTEM,
    neighbours: [
      ...ROUTE_SYSTEM.neighbours,
      { id: 3, name: "Homeworld", distance: 4.4, route: [7, 3] },
    ],
  };
  return [
    scenario({
      id: "pirate/freighter-lead-mission",
      role: "pirateFreighter",
      description: `A pirate freighter #1 on local piracy (home equal to destination) leading two fighters, a trader #4 on its scanner: its hold is far from full, so templateLeadPirateMission (:6263-6296) finds the victim, the group's odds are excellent and it robs (:3594-3704) while the fighters follow their mothership. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld(
        [
          freighter(1, { group: 9 }),
          fighter(2, near(1000, 500, 1500), { group: 9 }),
          fighter(3, near(-1000, -500, 2000), { group: 9 }),
          trader(4, {
            position: near(0, 3000, 4000),
            orientation: FACING_AWAY,
            collisionRadius: 55,
            engine: TRADER_THREAT,
          }),
        ],
        { groups: group([1, 2, 3]) },
      ),
      changes: [{ tick: 61, ship: 1, hasHostileTarget: true }],
      draws: fleet([1, 2, 3, 4]),
    }),
    scenario({
      id: "pirate/freighter-supplies-low",
      role: "pirateFreighter",
      description: `A pirate freighter on local piracy with 20 of 40 t loaded and two fighters, two of the three ships short of supplies (damageAssessment 1): conditionGroupSuppliesLow (:1483-1498) raises the loot threshold from a third to 0.58 of the hold (:2116-2124), so 20 t free is enough loot and templateReturnToBaseOrPlanet (:6344-6388) takes the undefined conditionPlanetExists entry and selects the planet (:4223). ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld(
        [
          freighter(1, {
            group: 9,
            cargoSpaceUsed: 20,
            cargoList: [{ commodity: "computers", quantity: 20 }],
            engine: {
              threatAssessment: { full: 3.3, quick: 2.7 },
              damageAssessment: 1,
            },
          }),
          fighter(2, near(1000, 500, 1500), {
            group: 9,
            engine: {
              threatAssessment: { full: 3.3, quick: 2.7 },
              damageAssessment: 1,
            },
          }),
          fighter(3, near(-1000, -500, 2000), { group: 9 }),
        ],
        { groups: group([1, 2, 3]) },
      ),
      draws: fleet([1, 2, 3]),
    }),
    scenario({
      id: "pirate/freighter-attrition",
      role: "pirateFreighter",
      description: `A pirate freighter raiding away from home (home 3, destination this system 7) with three fighters: its first think records the group's strength, 4 (conditionGroupAttritionReached, :1461-1481); at tick 200 two fighters are killed and leave the group, and the freighter reconsiders: 2 is under three quarters of 4, so the attrition entry takes templateWitchspaceJumpInbound (:6417-6440), which routes to the home system (:4347-4354, setWitchspaceRouteTo) and starts the witchspace countdown. ${NO_PODS}`,
      ticks: { first: 0, last: 300 },
      facts: pirateWorld(
        [
          freighter(1, {
            group: 9,
            homeSystem: 3,
            cargoSpaceUsed: 4,
            cargoList: [{ commodity: "computers", quantity: 4 }],
            orientation: FACING_AWAY,
          }),
          fighter(2, near(1000, 500, 1500), { group: 9 }),
          fighter(3, near(-1000, -500, 2000), { group: 9 }),
          fighter(4, near(1500, -1000, -1500), { group: 9 }),
        ],
        {
          groups: group([1, 2, 3, 4]),
          system: RAID_SYSTEM,
          stations: [MASSIVE_STATION],
        },
      ),
      changes: [
        { tick: 200, ship: 3, status: "STATUS_DEAD" },
        { tick: 200, ship: 4, status: "STATUS_DEAD" },
      ],
      injections: [{ tick: 200, ship: 1, op: { kind: "reconsiderNow" } }],
      draws: fleet([1, 2, 3, 4]),
    }),
    scenario({
      id: "pirate/interceptor-spacelane-patrol",
      role: "pirateInterceptor",
      description: `Six pirate interceptors on a local patrol (home equal to destination), one in each case of waypointsSpacelanePatrol (:6476-6574): near the witchpoint (draw :6492), near the planet (:6505), near the sun (:6518), on lane 1 (:6531), on lane 2 (:6543; Oolite's unnormalised dot product) and on lane 3 (:6555). None has a waypoint, so configurationSetWaypoint (:4693-4701) runs the generator and sets the waypoint as its destination. The main station is near the planet, out of every interceptor's scanner. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld(
        LANES.map((position, i) => interceptor(i + 1, position)),
        { stations: [PLANET_STATION] },
      ),
      draws: fleet([1, 2, 3, 4, 5, 6]),
    }),
    scenario({
      id: "pirate/interceptor-station-patrol",
      role: "pirateInterceptor",
      description: `A pirate aegis raider (pirate interceptor AI, primary role pirate-aegis-raider) 40 km from the main station with nothing on its scanner: its search is conditionScannerContainsCleanShip and its waypoint generator waypointsStationPatrol (:6577-6635), which builds four points 25 km around the station from its forward vector (the station is turned so that it faces +x) and the sun's direction and takes the first. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld(
        [
          interceptor(1, [40000, 0, 1000], {
            primaryRole: "pirate-aegis-raider",
          }),
        ],
        // A half turn about the x-z diagonal, so its forward vector (+x) is
        // not parallel to the sun's direction (-z) and the four points are
        // not degenerate.
        {
          stations: [
            {
              ...MAIN_STATION,
              orientation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
            },
          ],
        },
      ),
      draws: fleet([1]),
    }),
    scenario({
      id: "pirate/interceptor-clean-ship",
      role: "pirateInterceptor",
      description: `A pirate aegis raider with a clean trader (no AI, bounty 0) on its scanner: conditionScannerContainsCleanShip (:2161-2166) takes it as the scanned target and behaviourDestroyCurrentTarget attacks it. ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld([
        interceptor(1, OFF_LANE, { primaryRole: "pirate-aegis-raider" }),
        hull(2, {
          position: near(0, 3000, 4000),
          engine: TRADER_THREAT,
        }),
      ]),
      draws: fleet([1]),
    }),
    scenario({
      id: "pirate/attack-responses",
      role: "pirate",
      description: `The shared shipBeingAttacked response (:5330-5480) on a pirate in combat with trader #2, which is aggressive towards trader #4: at tick 100 #3, which targets #2, hits the pirate (accidental fire, draw :5349 above 0.1: ignored); at tick 110 #4, which targets the pirate, hits it (a new assailant; the pirate's target is aggressive but aims elsewhere: draw :5456); at tick 120 #2 turns on the pirate and #4 hits again (the threats are compared with a draw, :5466). At tick 130 the player's ship #5, 30 km away, distracts the pirate's attacker (shipAttackerDistracted, :5294-5328: the player becomes the last assist), and at tick 140 it hits the pirate while not targeting it: in combat, ignorePlayerFriendlyFire (:988-1028) finds the player was the last assist and draws (:998). ${NO_PODS}`,
      ticks: { first: 0, last: 150 },
      facts: pirateWorld(
        [
          pirate(1, {
            position: OFF_LANE,
            alertCondition: 3,
            hasHostileTarget: true,
            target: 2,
            defenseTargets: [2],
            aggressor: 2,
          }),
          hull(2, {
            position: near(0, 3000, 4000),
            hasHostileTarget: true,
            alertCondition: 3,
            target: 4,
            engine: TRADER_THREAT,
          }),
          hull(3, {
            position: near(-3000, 0, 3000),
            hasHostileTarget: true,
            alertCondition: 3,
            target: 2,
            engine: TRADER_THREAT,
          }),
          hull(4, {
            position: near(3000, 1000, 2000),
            hasHostileTarget: true,
            alertCondition: 3,
            target: 1,
            engine: TRADER_THREAT,
          }),
          hull(5, {
            primaryRole: "player",
            position: near(0, 0, 30000),
            engine: TRADER_THREAT,
          }),
        ],
        { playerShip: 5 },
      ),
      changes: [{ tick: 120, ship: 2, target: 1 }],
      injections: [
        ...(
          [
            [100, 3],
            [110, 4],
            [120, 4],
          ] as const
        ).map(([tick, by]): Injection => ({
          tick,
          ship: 1,
          op: {
            kind: "event",
            name: "shipBeingAttacked",
            args: [{ ref: `#${String(by)}` }],
          },
        })),
        {
          tick: 130,
          ship: 1,
          op: {
            kind: "event",
            name: "shipAttackerDistracted",
            args: [{ ref: "#5" }],
          },
        },
        {
          tick: 140,
          ship: 1,
          op: {
            kind: "event",
            name: "shipBeingAttacked",
            args: [{ ref: "#5" }],
          },
        },
      ],
      draws: fleet([1]),
      engineDraws: [{ ship: 1, values: many(8) }],
    }),
    scenario({
      id: "pirate/fighter-join-target-group",
      role: "pirateFighter",
      description: `A pirate fighter #1 with no group, so no mothership (:2581-2584), and a pirate freighter #2 (no AI, primary role pirate-medium-freighter, oolite-pirate-leader) leading its own group on the fighter's scanner: conditionScannerContainsPirateLeader (:2287-2292) takes the freighter, configurationAcquireScannedTarget targets it and behaviourJoinTargetGroup (:3377-3385) adds the fighter to the freighter's group and idles. The entry's reconsider of 10 s brings the next think, in which the fighter has a mothership and flies to it. ${NO_PODS}`,
      ticks: { first: 0, last: 1400 },
      facts: pirateWorld(
        [
          fighter(1, OFF_LANE),
          hull(2, {
            primaryRole: "pirate-medium-freighter",
            name: "Python",
            position: near(1000, 500, 3000),
            bounty: 40,
            isPirate: true,
            group: 9,
            engine: PIRATE_THREAT,
          }),
        ],
        { groups: [{ id: 9, name: "pirate pack", leader: 2, ships: [2] }] },
      ),
      draws: fleet([1]),
    }),
    scenario({
      id: "pirate/interceptor-patrol-over",
      role: "pirateInterceptor",
      description: `Three pirate interceptors on a local patrol (home equal to destination), out of each other's scanner range, none with a waypoint: #1 has travelled 25 km with its supplies low (damageAssessment 1), #2 210 km with its supplies full, #3 15 km with its supplies low. conditionPatrolIsOver (:2698-2707) is true for #1 (over 20 km and conditionSuppliesLow, :1769-1776) and #2 (over the 200 km default patrol length), so both take templateReturnToBaseOrPlanet; it is false for #3, which sets a waypoint (configurationSetWaypoint). ${NO_PODS}`,
      ticks: { first: 0, last: 72 },
      facts: pirateWorld([
        interceptor(1, OFF_LANE, {
          distanceTravelled: 25000,
          engine: {
            threatAssessment: { full: 3.3, quick: 2.7 },
            damageAssessment: 1,
          },
        }),
        interceptor(2, near(60000, 0, 6000), { distanceTravelled: 210000 }),
        interceptor(3, near(120000, 0, 12000), {
          distanceTravelled: 15000,
          engine: {
            threatAssessment: { full: 3.3, quick: 2.7 },
            damageAssessment: 1,
          },
        }),
      ]),
      draws: fleet([1, 2, 3]),
    }),
    // The trader's other two station-choice draws (configurationSelectRandomTradeStation, :4225-4265).
    scenario({
      id: "trader/select-station-offender",
      role: "trader",
      description:
        "trader/calm-dock for a trader with a bounty of 5, at or under the fine threshold (50 - 6 x government 3 = 32, :841-848): the 0.25 draw at :4242 is below 0.5, so the main station is chosen.",
      ticks: { first: 0, last: 72 },
      facts: world([trader(1, { bounty: 5 })]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.25, ...many(6)] }],
    }),
    scenario({
      id: "trader/select-station-any",
      role: "trader",
      description:
        "trader/calm-dock with the :4233 draw at 0.95 (not below 0.9): configurationSelectRandomTradeStation walks the system's stations from the last (:4247-4262), each friendly one replacing the choice with probability 1/friendlies (draw :4258); the only station is the main station.",
      ticks: { first: 0, last: 72 },
      facts: world([trader(1)]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.95, ...many(6)] }],
    }),
  ];
}

/**
 * Task 3's scenarios. The mother is a trader (#1) with two escorts (#2, #3,
 * escort AI) unless a scenario says otherwise; the escorts think first
 * (0.25 s) and the mother at 0.5 s.
 */
function escortScenarios(): AiScenario[] {
  const LEADER_DRAWS = [0.25, 0.5, ...Array.from({ length: 6 }, () => 0.375)];
  const ESCORT_DRAWS = [0.25, ...Array.from({ length: 7 }, () => 0.5)];
  const draws = (
    ids: readonly number[],
  ): { ship: number; values: readonly number[] }[] =>
    ids.map((ship) => ({
      ship,
      values: ship === 1 ? LEADER_DRAWS : ESCORT_DRAWS,
    }));
  const flight = (overrides: Partial<ShipFacts> = {}): ShipFacts[] => [
    trader(1, {
      escorts: [2, 3],
      maxEscorts: 2,
      engine: TRADER_THREAT,
      ...overrides,
    }),
    escort(2),
    escort(3, { position: [-300, 0, -25550] }),
  ];
  const reconsiderNow = (tick: number, ship: number): Injection => ({
    tick,
    ship,
    op: { kind: "reconsiderNow" },
  });
  /** The escorts in formation, then the mother leaves the universe at tick 200. */
  const motherGone = (id: string, status: string, how: string): AiScenario =>
    scenario({
      id,
      role: "escort",
      description: `Two escorts in formation; at tick 200 the mother is ${how} (status ${status}): it leaves the universe, so the escort group's weak leader reads nil (OOShipGroup.m:146-157) and the dealloc removes it from its groups (ShipEntity.m:1044-1046). Woken at once, each escort finds conditionIsEscorting false (:2645-2668) and leaves the escort branch for the friendly station.`,
      ticks: { first: 0, last: 400 },
      facts: world(flight(), { roleCategories: ROLE_CATEGORIES }),
      changes: [{ tick: 200, ship: 1, status }],
      injections: [reconsiderNow(200, 2), reconsiderNow(200, 3)],
      draws: draws([1, 2, 3]),
    });
  /** A leader and its escort starting on the same tick, the leader first or second. */
  const startup = (id: string, leader: number, follower: number): AiScenario =>
    scenario({
      id,
      role: "trader",
      description: `Startup on one tick (review round 1): trader #${String(leader)} and its escort #${String(follower)} start their AIs at tick 0 in ascending id. The constructors run playerRoleAssessment (:1170-1205): a grouped leader writes its own role (:1184, after its constructor reset its oolite_intership at :52); an escort whose leader started first copies the leader's role without a draw, one whose leader has not started finds no oolite_intership and draws for itself (:1200); then each setPriorities draws its first wake (:578).`,
      ticks: { first: 0, last: 10 },
      facts: world(
        [
          trader(leader, {
            escorts: [follower],
            maxEscorts: 1,
            position: [0, 0, -25400],
          }),
          escort(follower, { position: [300, 0, -25450] }),
        ].sort((a, b) => a.id - b.id),
      ),
      draws: [leader, follower]
        .map((ship) => ({
          ship,
          values: [0.25, 0.5, 0.75],
        }))
        .sort((a, b) => a.ship - b.ship),
    });
  return [
    scenario({
      id: "escort/formation",
      role: "escort",
      description:
        "Two escorts with a calm docking trader: each escort's first think finds conditionIsEscorting (:2645-2668) and takes behaviourEscortMothership (:3130-3143): the escort handlers and performEscort.",
      ticks: { first: 0, last: 140 },
      facts: world(flight()),
      draws: draws([1, 2, 3]),
    }),
    scenario({
      id: "escort/mother-attacked",
      role: "escort",
      description:
        "The mother fights an attacker that targets it: conditionMothershipInCombat and conditionMothershipUnderAttack (:1680-1764) select configurationAcquireDefensiveEscortTarget, which takes the mother's target, and behaviourRepelCurrentTarget.",
      ticks: { first: 0, last: 50 },
      facts: world([
        ...flight({
          alertCondition: 3,
          hasHostileTarget: true,
          target: 4,
          defenseTargets: [4],
        }),
        raider(4, 1),
      ]),
      draws: draws([1, 2, 3]),
    }),
    scenario({
      id: "escort/defensive-entry",
      role: "escort",
      description:
        "The mother is attacked by a ship that targets it while her own target is none: the attacker is only in her defense targets. The escorts think first (0.25 s), so conditionMothershipInCombat and conditionMothershipUnderAttack (:1680-1764) find it through the mother's defenseTargets, and configurationAcquireDefensiveEscortTarget (:4036-4078), the mother not fighting, takes the aggressive attacker from her defense targets (where the offensive configuration would take her empty target); behaviourRepelCurrentTarget follows.",
      ticks: { first: 0, last: 50 },
      facts: world([
        ...flight({
          alertCondition: 3,
          defenseTargets: [4],
          aggressor: 4,
        }),
        raider(4, 1),
      ]),
      draws: draws([1, 2, 3]),
    }),
    scenario({
      id: "escort/mother-attacking",
      role: "escort",
      description:
        "The mother attacks a ship that does not fight back: conditionMothershipIsAttacking (:1716-1727) selects configurationAcquireOffensiveEscortTarget (the mother's target, added as a defense target) and behaviourDestroyCurrentTarget.",
      ticks: { first: 0, last: 50 },
      facts: world([
        ...flight({ alertCondition: 3, hasHostileTarget: true, target: 4 }),
        raider(4, 1, {
          primaryRole: "trader",
          name: "Python",
          bounty: 0,
          isPirate: false,
          hasHostileTarget: false,
          alertCondition: 1,
          target: null,
        }),
      ]),
      draws: draws([1, 2, 3]),
    }),
    motherGone("escort/mother-killed", "STATUS_DEAD", "killed"),
    motherGone("escort/mother-retired", "STATUS_DOCKED", "docked (retired)"),
    scenario({
      id: "escort/escort-dock",
      role: "escort",
      description:
        "The docking mother is granted clearance (from tick 200 the station's answer is APPROACH_COORDINATES at docking stage 2, a queue branch given as an engine answer) and reconsiders: behaviourDockWithStation releases its escorts (:2995-3004), dockEscorts (ShipEntity.m:12104-12136) takes them out of the escort group and posts escortDock with 1.5 s and 4.5 s; each escort's handler (:6081-6084) reconsiders and the escort, no longer escorting, docks itself.",
      ticks: { first: 0, last: 400 },
      facts: world(flight()),
      changes: [
        {
          tick: 200,
          ship: 1,
          engine: {
            ...TRADER_THREAT,
            dockingInstructions: {
              ai_message: "APPROACH_COORDINATES",
              docking_stage: 2,
              destination: [0, 0, 5000],
              speed: 100,
              range: 500,
            },
          },
        },
      ],
      injections: [reconsiderNow(200, 1)],
      draws: draws([1, 2, 3]),
    }),
    ...(
      [
        "escort/wormhole-suggested",
        "escort/witchspace-entry-requested",
      ] as const
    ).map((id) =>
      scenario({
        id,
        role: "escort",
        description:
          id === "escort/wormhole-suggested"
            ? "The mother of trader/not-profitable-jump with two escorts in formation jumps: enterWormhole wormholes both escorts (ShipEntity.m:11752-11755, ShipEntityAI.m:609-633), each gets the wormhole as its target and wormholeSuggested (:5645-5659), which clears the target (a nested shipTargetLost); notifyGroupOfWormhole repeats it through the mother's group (ShipEntityAI.m:1424-1437)."
            : "trader/not-profitable-jump's mother and escorts, run on: after the wormhole suggestion each escort's next think finds conditionWitchspaceEntryRequested (:2710-2713) and behaviourEnterWitchspace flies to the unexpired wormhole (:3016-3042).",
        ticks: {
          first: 0,
          last: id === "escort/wormhole-suggested" ? 2462 : 2700,
        },
        facts: world(
          [
            jumper(1, { escorts: [2, 3], maxEscorts: 2 }),
            escort(2, { mass: 30000, collisionRadius: 40 }),
            escort(3, {
              position: [-300, 0, -25550],
              mass: 30000,
              collisionRadius: 40,
            }),
          ],
          { stations: [MASSIVE_STATION], system: ROUTE_SYSTEM },
        ),
        draws: [
          { ship: 1, values: JUMPER_DRAWS },
          { ship: 2, values: ESCORT_DRAWS },
          { ship: 3, values: ESCORT_DRAWS },
        ],
      }),
    ),
    scenario({
      id: "escort/scan-ignores-pod",
      role: "escort",
      description:
        "A lone escort far from any station scans with oolite_flag_scanIgnoresUnpowered (oolite-escortAI.js:35): checkScanner(true) skips the cargo pod (ShipEntity.m:8486-8526, OOJSShip.m:3712-3716) and keeps the ship, which needs no escort (its escort group is full), so the escort heads for the station.",
      ticks: { first: 0, last: 72 },
      facts: world(
        [
          escort(1, {
            position: [0, 0, -100000],
            orientation: FACING_AWAY,
            collisionRadius: 40,
          }),
          hull(2, {
            primaryRole: "cargopod",
            name: "Cargo container",
            scanClass: "CLASS_CARGO",
            position: [0, 500, -99800],
          }),
          hull(3, { position: [0, -2000, -99500] }),
        ],
        { roleCategories: ROLE_CATEGORIES },
      ),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.3, 0.5] }],
    }),
    scenario({
      id: "escort/offer-accepted",
      role: "escort",
      description:
        "A lone escort finds a clean trader (maxEscorts 1; its lazily made escort group holds only itself, so count 1 <= 1, :2387-2402) and offers itself (behaviourOfferToEscort, :3432-3452): suggestEscortTo / acceptAsEscort (ShipEntity.m:11926-11980) puts it in the trader's escort group, posts shipAcceptedEscort to the mother and escortAccepted to the offerer itself (:11971-11972), and offerToEscort returns true.",
      ticks: { first: 0, last: 100 },
      facts: world(
        [
          trader(1, {
            position: [0, 0, -100000],
            maxEscorts: 1,
            orientation: FACING_AWAY,
            collisionRadius: 55,
          }),
          escort(2, { position: [0, 1000, -100300], collisionRadius: 40 }),
        ],
        { roleCategories: ROLE_CATEGORIES },
      ),
      draws: [
        { ship: 1, values: [0.25, 0.5, 0.375, 0.375] },
        { ship: 2, values: [0.25, 0.75, 0.3, 0.5] },
      ],
    }),
    scenario({
      id: "group/shared-player-role",
      role: "trader",
      description:
        "D8 shared role: a three-trader group whose leader starts first. The leader's playerRoleAssessment (:1170-1205) draws one of the eight player-unknown weights and writes its own oolite_intership.oolite_player_role; each follower reads the leader's role and copies it into its own oolite_intership without a draw.",
      ticks: { first: 0, last: 10 },
      facts: world(
        [
          trader(1, { group: 7 }),
          trader(2, { group: 7, position: [0, 1500, -25300] }),
          trader(3, { group: 7, position: [0, -1500, -25500] }),
        ],
        { groups: [{ id: 7, name: "convoy", leader: 1, ships: [1, 2, 3] }] },
      ),
      draws: [1, 2, 3].map((ship) => ({ ship, values: [0.625, 0.5] })),
    }),
    startup("group/startup-leader-first", 1, 2),
    startup("group/startup-escort-first", 2, 1),
  ];
}

/**
 * Task 2's scenarios (D-16, D-21, D-22, round-2 R2-H3 and R2-M6). Attacks
 * are engine events (`respondToAttackFrom:becauseOf:`, `ShipEntity.m:2668-2694`)
 * preceded by the fact changes the engine makes as the shot lands (energy,
 * alert condition, primary aggressor).
 */
function helpScenarios(): AiScenario[] {
  const attack = (tick: number, ship: number, by: number): Injection => ({
    tick,
    ship,
    op: {
      kind: "event",
      name: "shipBeingAttacked",
      args: [{ ref: `#${String(by)}` }],
    },
  });
  /**
   * At `tick` the engine puts `ship` into combat with `attacker` (it targets
   * the attacker but has no hostile target yet).
   */
  const intoCombat = (
    tick: number,
    ship: number,
    attacker: number,
  ): FactChange => ({
    tick,
    ship,
    alertCondition: 3,
    target: attacker,
    defenseTargets: [attacker],
    aggressor: attacker,
  });
  const reconsiderIn = (
    tick: number,
    ship: number,
    delta: number,
  ): Injection => ({
    tick,
    ship,
    op: { kind: "reconsiderIn", delta },
  });
  /** A requester and a group member in one facts group, waking on the same tick. */
  const sameTick = (
    id: string,
    requester: number,
    member: number,
    attacker: number,
  ): AiScenario =>
    scenario({
      id,
      role: "trader",
      description: `D-16 same tick: requester #${String(requester)} and its group member #${String(member)} first think calm (installing their handlers); at tick 200 the requester is put into combat with an aggressive attacker (no hostile target yet) and both ask to reconsider in 1 s, so both wake at tick 321. The requester's behaviourRepelCurrentTarget calls requestHelpFromGroup before performAttack (:3534-3551): helpRequestReceived runs synchronously in every member in group order, the requester included (ShipEntityAI.m:315-345), inside the requester's think.`,
      ticks: { first: 0, last: 340 },
      facts: world(
        [
          trader(requester, { group: 5, engine: TRADER_THREAT }),
          trader(member, {
            group: 5,
            position: [0, 1500, -25300],
            engine: TRADER_THREAT,
          }),
          raider(attacker, requester),
        ].sort((a, b) => a.id - b.id),
        {
          groups: [
            {
              id: 5,
              name: "convoy",
              leader: requester,
              ships: [requester, member],
            },
          ],
        },
      ),
      changes: [intoCombat(200, requester, attacker)],
      injections: [reconsiderIn(200, 1, 1), reconsiderIn(200, 2, 1)],
      // Equal sequences, so the starts take the same values whichever
      // ship starts first.
      draws: [requester, member].map((ship) => ({
        ship,
        values: Array.from({ length: 8 }, () => 0.5),
      })),
    });
  return [
    scenario({
      id: "trader/losing-flees",
      role: "trader",
      description:
        "A docking trader shot twice by a pirate: the first hit (energy 100 of 256, after the 10 s send window) sends the distress broadcast (engine draw at ShipEntityAI.m:693) and the priority-2 distress call, clears the station target and adds the attacker; the trader then repels it, asking its (lone) group for help. The second hit (energy 50) is a known attacker at low energy: attackLowEnergy and requestHelpFromGroup again (:5432-5440), and the next think flees.",
      ticks: { first: 0, last: 1700 },
      facts: world([trader(1, { engine: TRADER_THREAT }), raider(2, 1)]),
      changes: [
        { tick: 1300, ship: 1, energy: 100, alertCondition: 3, aggressor: 2 },
        { tick: 1500, ship: 1, energy: 50 },
      ],
      injections: [attack(1300, 1, 2), attack(1500, 1, 2)],
      draws: [{ ship: 1, values: [0.25, 0.5, 0.375] }],
      engineDraws: [{ ship: 1, values: [0.5] }],
    }),
    // The recorded description predates plan 24-13, which ported the release.
    scenario({
      id: "trader/pays-off-pirates",
      role: "trader",
      description:
        "A pirate (no AI here) writes a cargo demand of 2 into the docking trader's oolite_intership, as its behaviourRobTarget would; the trader is losing (energy 50) and the demand fits the hold, so conditionPiratesCanBePaidOff selects behaviourPayOffPirates (:3455-3464): dumpCargo(2) is called (the pod release itself is a recorded cut until Phase 24), the priority-1 acceptance is broadcast, and the trader flees.",
      ticks: { first: 0, last: 1500 },
      facts: world([trader(1, { engine: TRADER_THREAT }), raider(2, 1)]),
      changes: [
        {
          tick: 1300,
          ship: 1,
          energy: 50,
          alertCondition: 3,
          aggressor: 2,
          defenseTargets: [2],
        },
      ],
      injections: [
        {
          tick: 1300,
          ship: 1,
          op: { kind: "intership", by: 2, key: "cargodemand", value: 2 },
        },
        { tick: 1300, ship: 1, op: { kind: "reconsiderNow" } },
      ],
    }),
    scenario({
      id: "trader/hostile-station",
      role: "trader",
      description:
        "The nearest station is a pirate rock hermit 14.6 km away (a bounty-free trader finds it hostile, :941-984); conditionHostileStationNearby (:1909-1916) selects configurationSetDestinationToNearestStation and behaviourLeaveVicinityOfDestination.",
      ticks: { first: 0, last: 72 },
      facts: world([trader(1)], {
        stations: [
          MAIN_STATION,
          {
            ...MAIN_STATION,
            id: 101,
            name: "Rock Hermit",
            allegiance: "pirate",
            isMainStation: false,
            scanClass: "CLASS_ROCK",
            position: [0, 0, -40000],
          },
        ],
      }),
    }),
    scenario({
      id: "trader/caution-scan",
      role: "trader",
      description:
        "A trader 100 km from the main station (no friendly station nearby) scans (checkScanner, the z-chain order) and finds a pirate (oolite-trader-dislike) after the random scan offset (:2671-2690); it targets the pirate and leaves its vicinity (:3407-3420).",
      ticks: { first: 0, last: 72 },
      facts: world(
        [
          trader(1, { position: [0, 0, -100000] }),
          raider(2, 1, {
            position: [0, 2000, -98000],
            hasHostileTarget: false,
            alertCondition: 1,
            target: null,
          }),
        ],
        { roleCategories: ROLE_CATEGORIES },
      ),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.375] }],
    }),
    scenario({
      id: "trader/comms-windows",
      role: "trader",
      description:
        "communicate's windows (:339-403), driven by a synthetic list installed through setPriorities at the start: until 40 s each think asks for priority 3 then 2, after that priority 4; messages are heard at 12 s and 50 s (commsMessageReceived from a bystander, noteCommsHeard). Priority 3 needs 10 s since the last send and the last heard message, priority 2 only the send, priority 4 60 s of both.",
      ticks: { first: 0, last: 13400 },
      facts: world([
        trader(1),
        bystander(2, { name: "Python", position: [0, 1500, -25300] }),
      ]),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.75] }],
      injections: [
        { tick: 0, ship: 1, op: { kind: "setPriorities", list: COMMS_LIST } },
        {
          tick: 1440,
          ship: 1,
          op: {
            kind: "event",
            name: "commsMessageReceived",
            args: ["[distress-call]", { ref: "#2" }],
          },
        },
        {
          tick: 6000,
          ship: 1,
          op: {
            kind: "event",
            name: "commsMessageReceived",
            args: ["[distress-call]", { ref: "#2" }],
          },
        },
      ],
      synthetic: COMMS_FUNCTIONS,
    }),
    scenario({
      id: "trader/repels-attacker",
      role: "trader",
      description:
        "A trader with two escorts (escort AI, no group id of its own, so its group is its escort group) in combat with an attacker that is no longer aggressive: behaviourRepelCurrentTarget walks the escort group, the trader first (ShipEntity.m:5991-5999, OOShipGroup.m:159-167), removing the attacker and clearing each matching target (:3517-3527); the trader's own shipTargetLost comes from :3525 inside the walk, before the escorts' events, and the :3530 clear finds no target.",
      ticks: { first: 0, last: 72 },
      facts: world([
        defender(1, 4, { escorts: [2, 3], maxEscorts: 2 }),
        escort(2, { target: 4, defenseTargets: [4], alertCondition: 3 }),
        escort(3, {
          target: 4,
          defenseTargets: [4],
          alertCondition: 3,
          position: [-300, 0, -25550],
        }),
        raider(4, 1),
      ]),
      // The attacker stops being aggressive after the escorts' first think
      // (which installs their handlers) and before the trader's.
      changes: [{ tick: 40, ship: 4, hasHostileTarget: false, target: null }],
      draws: [
        { ship: 1, values: [0.25, 0.5] },
        { ship: 2, values: [0.25, 0.5, 0.5, 0.5] },
        { ship: 3, values: [0.25, 0.5, 0.5, 0.5] },
      ],
    }),
    scenario({
      id: "trader/attacked-while-docking",
      role: "trader",
      description:
        "Round-2 R2-H3: a docking trader (its target the station, :2956) is attacked by a ship that targets the trader (so the friendly-fire returns at :5332-5362 and their draw at :5349 are skipped); shipBeingAttacked clears the station target (:5374-5378) and the synchronous shipTargetLost(station) runs standard_shipTargetLost's reconsiderNow (:5613-5616) inside the response.",
      ticks: { first: 0, last: 300 },
      facts: world([trader(1, { engine: TRADER_THREAT }), raider(2, 1)]),
      changes: [{ tick: 140, ship: 1, alertCondition: 3, aggressor: 2 }],
      injections: [attack(140, 1, 2)],
      engineDraws: [{ ship: 1, values: [0.5] }],
    }),
    sameTick("group/help-same-tick-low-first", 1, 2, 3),
    sameTick("group/help-same-tick-high-first", 2, 1, 3),
    scenario({
      id: "group/help-self",
      role: "trader",
      description:
        "D-21 lone requester: a trader with no group repels an aggressive attacker; requestHelpFromGroup delivers helpRequestReceived to the requester itself (ShipEntityAI.m:324-329) before performAttack.",
      ticks: { first: 0, last: 72 },
      facts: world([defender(1, 2), raider(2, 1)]),
    }),
    scenario({
      id: "group/help-member-self",
      role: "trader",
      description:
        "D-21 grouped requester: three traders in one group think calm first; at tick 200 the second is put into combat with an aggressive attacker and reconsiders; it repels it, and requestHelpFromGroup enumerates the group, so the requester's own helpRequestReceived comes at its position between the other two (ShipEntityAI.m:332-335), and its handler asks for a wake (:5093-5107).",
      ticks: { first: 0, last: 340 },
      facts: world(
        [
          trader(1, {
            group: 6,
            position: [0, 1500, -25300],
            engine: TRADER_THREAT,
          }),
          trader(2, { group: 6, engine: TRADER_THREAT }),
          trader(3, {
            group: 6,
            position: [0, -1500, -25500],
            engine: TRADER_THREAT,
          }),
          raider(4, 2),
        ],
        { groups: [{ id: 6, name: "convoy", leader: 1, ships: [1, 2, 3] }] },
      ),
      changes: [intoCombat(200, 2, 4)],
      injections: [reconsiderIn(200, 2, 1)],
      draws: [1, 2, 3].map((ship) => ({
        ship,
        values: Array.from({ length: 8 }, () => 0.5),
      })),
    }),
    scenario({
      id: "group/attacker-distracted",
      role: "trader",
      description:
        "D-22 distraction: at tick 200 trader #1 is attacking #2, which is running away (not aggressive); a third ship hits #1, and shipBeingAttacked calls noteDistraction before the target switch (:5446-5452): #2's shipAttackerDistracted runs synchronously inside #1's response (:1062-1074), thanks the attacker at priority 3 (:5294-5321, inside the send window, so not sent) and asks for a wake.",
      ticks: { first: 0, last: 280 },
      facts: world([
        trader(1, { engine: TRADER_THREAT }),
        trader(2, {
          position: [0, 3000, -25200],
          isFleeing: true,
          engine: TRADER_THREAT,
        }),
        raider(3, 1),
      ]),
      changes: [
        {
          tick: 200,
          ship: 1,
          alertCondition: 3,
          hasHostileTarget: true,
          target: 2,
          defenseTargets: [2],
          aggressor: 3,
        },
      ],
      injections: [attack(200, 1, 3)],
      draws: [1, 2].map((ship) => ({
        ship,
        values: [0.25, 0.5, ...Array.from({ length: 6 }, () => 0.375)],
      })),
      engineDraws: [{ ship: 1, values: [0.5] }],
    }),
    scenario({
      id: "group/distress",
      role: "trader",
      description:
        "A trader hit by a pirate broadcasts a distress call (broadcastDistressMessageWithDumping:NO, ShipEntityAI.m:681-743): the messageTime > 2 * randf() gate draws at :693, and every scanned ship gets distressMessageReceived (a second trader, which does not listen for distress calls).",
      ticks: { first: 0, last: 200 },
      facts: world([
        trader(1, { engine: TRADER_THREAT }),
        trader(2, { position: [0, 2500, -25200] }),
        raider(3, 1),
      ]),
      changes: [
        { tick: 130, ship: 1, alertCondition: 3, aggressor: 3, energy: 200 },
      ],
      injections: [attack(130, 1, 3)],
      draws: [
        { ship: 1, values: [0.25, 0.5, 0.375] },
        { ship: 2, values: [0.25, 0.9, 0.375] },
      ],
      engineDraws: [{ ship: 1, values: [0.7] }],
    }),
    scenario({
      id: "core/player-threat",
      role: "trader",
      description:
        "Round-2 R2-M6: a synthetic list (installed as core/walker's is) whose condition writes oddsAssessment() to a parameter, for a trader whose target is the player's ship (alert below 3, the player's alert below 3, score 64). The first think evaluates it before any shipInRoleCategory(player.ship), so playerRole is undefined after the constructor (:63) and threatAssessment adds the player term (:1386-1392); from the second think the preconfiguration calls shipInRoleCategory(player.ship, ...) (:1316-1322), playerRole becomes player-unknown and the term is gone.",
      ticks: { first: 0, last: 700 },
      facts: world(
        [
          trader(1, { target: 2, engine: TRADER_THREAT }),
          hull(2, {
            primaryRole: "player",
            name: "Cobra Mark III",
            position: [0, 2000, -24000],
            alertCondition: 1,
            engine: { threatAssessment: { full: 4.4, quick: 2.6 } },
          }),
        ],
        { playerShip: 2, score: 64, roleCategories: ROLE_CATEGORIES },
      ),
      draws: [{ ship: 1, values: [0.25, 0.5, 0.75] }],
      injections: [
        {
          tick: 0,
          ship: 1,
          op: { kind: "setPriorities", list: PLAYER_THREAT_LIST },
        },
      ],
      synthetic: PLAYER_THREAT_FUNCTIONS,
    }),
  ];
}

// --- recording --------------------------------------------------------------

/** Turn a recorded value back into the object the script receives. */
function materialise(
  host: AiHost,
  value: AiValue,
  functions: (name: string) => unknown,
): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => materialise(host, item, functions));
  }
  if ("ref" in value) {
    const id = /^#(\d+)$/.exec(value.ref)?.[1];
    if (id === undefined) {
      throw new Error(`cannot materialise ${value.ref}`);
    }
    return host.entity(Number(id));
  }
  if ("fn" in value) {
    return functions(value.fn);
  }
  if ("o" in value) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value.o)) {
      out[key] = materialise(host, inner, functions);
    }
    return out;
  }
  if ("v" in value || "u" in value || "num" in value) {
    throw new Error("scenario values carry no vectors or special numbers");
  }
  return value;
}

function runInjection(
  host: AiHost,
  role: AiContext,
  injection: Injection,
): void {
  const { ship, op } = injection;
  const controllerCall = (name: string, args: readonly unknown[]): void => {
    role.global.__harnessEvent = { name, args };
    callInContext(
      role,
      "this.oolite_priorityai[__harnessEvent.name].apply(this.oolite_priorityai, __harnessEvent.args)",
    );
  };
  const controller = host.controller(ship);
  const method = (name: string): unknown =>
    isRecord(controller) ? controller[name] : undefined;
  switch (op.kind) {
    case "setPriorities":
      host.inject(ship, op, () => {
        controllerCall("setPriorities", [materialise(host, op.list, method)]);
      });
      return;
    case "reconsiderIn":
      host.inject(ship, op, () => {
        controllerCall("reconsiderIn", [op.delta]);
      });
      return;
    case "reconsiderNow":
      host.inject(ship, op, () => {
        controllerCall("reconsiderNow", []);
      });
      return;
    case "event":
      host.inject(ship, op, () => undefined);
      host.deliver(
        "engine",
        ship,
        op.name,
        op.args.map((arg) => materialise(host, arg, method)),
      );
      return;
    case "intership":
      host.writeIntership(
        ship,
        op,
        op.by,
        op.key,
        materialise(host, op.value, method),
      );
      return;
    default: {
      const exhaustive: never = op;
      throw new Error(`unknown injection ${String(exhaustive)}`);
    }
  }
}

/** What one run of a scenario produced, before any validation. */
export interface AiRun {
  readonly trace: readonly TraceEntry[];
  readonly missing: readonly string[];
  readonly logs: readonly string[];
  readonly scripts: ReturnType<typeof readPinnedAiScripts>;
}

/**
 * Run one scenario from the pinned tree at `oolitesrc` and return the raw
 * trace and the unanswered reads, without refusing (the CLI's `--probe` uses
 * it while a scenario is written; {@link recordAiScenario} refuses).
 */
export function runAiScenario(
  oolitesrc: string,
  definition: AiScenario,
): AiRun {
  const scripts = readPinnedAiScripts(oolitesrc);
  const host = createAiHost({
    facts: definition.facts,
    draws: new Map(definition.draws.map((d) => [d.ship, d.values])),
    engineDraws: new Map(definition.engineDraws.map((d) => [d.ship, d.values])),
  });
  const pinned = (
    file: string,
  ): NonNullable<ReturnType<typeof scripts.get>> => {
    const script = scripts.get(file);
    if (script === undefined) {
      throw new Error(`${file} was not read`);
    }
    return script;
  };

  const library = createAiContext("library", host.globals, host.draw);
  runPinnedScript(library, pinned(AI_LIBRARY_FILE));
  // The engine runs a world script's startUp; the library's builds its comms table.
  callInContext(library, "this.startUp()");
  const synthetic: Record<string, Fn> = {};
  for (const [name, item] of Object.entries(definition.synthetic)) {
    synthetic[name] = item.make(host.globals);
  }
  host.installLibrary(library.global, synthetic);

  const roles = new Map<number, AiContext>();
  for (const { id, role } of scriptedActors(definition.facts)) {
    const context = createAiContext(
      `ship-${String(id)}`,
      { ...host.globals, ship: host.entity(id) },
      host.draw,
    );
    runPinnedScript(context, pinned(AI_ROLE_FILES[role]));
    roles.set(id, context);
    host.bind(id, {
      global: context.global,
      start: () => {
        callInContext(context, "this.aiStarted()");
      },
      wake: () => {
        callInContext(context, "this.aiAwoken()");
      },
      invoke: (name, args) => {
        deliverInContext(context, name, args);
      },
    });
  }

  const ids = host.aiShipIds();
  for (
    let tick = definition.ticks.first;
    tick <= definition.ticks.last;
    tick += 1
  ) {
    host.setTick(tick);
    for (const change of definition.changes) {
      if (change.tick === tick) {
        host.applyChange(change);
      }
    }
    for (const id of ids) {
      if (definition.startTicks.some((s) => s.ship === id && s.tick === tick)) {
        host.start(id);
      }
    }
    for (const injection of definition.injections) {
      if (injection.tick === tick) {
        const role = roles.get(injection.ship);
        if (role === undefined) {
          throw new Error(
            `injection into ship ${String(injection.ship)} without an AI`,
          );
        }
        runInjection(host, role, injection);
      }
    }
    for (const id of ids) {
      host.wakeIfDue(id);
    }
  }

  return {
    trace: host.trace,
    missing: [...host.missing].sort(),
    logs: host.logs,
    scripts,
  };
}

/** Record one scenario from the pinned tree at `oolitesrc` and validate it. */
export function recordAiScenario(
  oolitesrc: string,
  definition: AiScenario,
): AiFixture {
  const { trace, missing, scripts } = runAiScenario(oolitesrc, definition);
  const pinned = (
    file: string,
  ): NonNullable<ReturnType<typeof scripts.get>> => {
    const script = scripts.get(file);
    if (script === undefined) {
      throw new Error(`${file} was not read`);
    }
    return script;
  };
  if (missing.length > 0) {
    throw new Error(
      `${definition.id}: the stub engine could not answer ${missing.join(", ")}`,
    );
  }
  const fixture = {
    header: {
      pin: AI_ORACLE_PIN,
      scripts: AI_SCRIPT_FILES.map((file) => {
        const script = pinned(file);
        return { file, sha256: script.sha256, lines: script.lines };
      }),
    },
    scenario: {
      id: definition.id,
      role: definition.role,
      description: definition.description,
      synthetic: Object.fromEntries(
        Object.entries(definition.synthetic).map(([name, item]) => [
          name,
          item.semantics,
        ]),
      ),
    },
    ticks: definition.ticks,
    facts: definition.facts,
    changes: definition.changes,
    injections: definition.injections,
    startTicks: definition.startTicks,
    draws: definition.draws,
    engineDraws: definition.engineDraws,
    trace,
    inventory: { missing },
  };
  // Through JSON first, so the validated value is exactly what the file holds.
  return AiFixtureSchema.parse(JSON.parse(stableJson(fixture)) as unknown);
}

/** The exact bytes a fixture file holds: sorted-key compact JSON and a newline. */
export function fixtureText(fixture: AiFixture): string {
  const text = `${stableJson(fixture)}\n`;
  const back = AiFixtureSchema.parse(JSON.parse(text) as unknown);
  if (stableJson(back) !== stableJson(fixture)) {
    throw new Error(
      `${fixture.scenario.id}: the file form does not parse back to the fixture`,
    );
  }
  return text;
}

/** The path of a scenario's fixture under `outDir` (`<role>/<name>.json`). */
export function fixturePath(outDir: string, id: string): string {
  return join(outDir, `${id}.json`);
}

function scenarioById(id: string): AiScenario {
  const found = AI_SCENARIOS.find((s) => s.id === id);
  if (found === undefined) {
    throw new Error(`no scenario ${id}`);
  }
  return found;
}

/** Record scenario `id` and write it under `outDir`; returns the path. */
export function writeFixture(
  oolitesrc: string,
  outDir: string,
  id: string,
): string {
  const fixture = recordAiScenario(oolitesrc, scenarioById(id));
  const path = fixturePath(outDir, id);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, fixtureText(fixture));
  return path;
}

/** Record every scenario into `outDir`; returns the written paths. */
export function writeAll(oolitesrc: string, outDir: string): string[] {
  return AI_SCENARIOS.map((s) => writeFixture(oolitesrc, outDir, s.id));
}

/** The distinct `Math.random()` sites of `fixtures`, sorted by file and line. */
export function drawSites(fixtures: readonly AiFixture[]): string[] {
  const sites = new Set<string>();
  for (const fixture of fixtures) {
    for (const item of fixture.trace) {
      if (item.type === "draw") {
        sites.add(item.site);
      }
    }
  }
  const key = (site: string): [string, number, number] => {
    const [file = "", line = "0", column = "0"] = site.split(":");
    return [file, Number(line), Number(column)];
  };
  return [...sites].sort((a, b) => {
    const [fa, la, ca] = key(a);
    const [fb, lb, cb] = key(b);
    return fa < fb ? -1 : fa > fb ? 1 : la - lb || ca - cb;
  });
}

function argument(args: readonly string[], flag: string): string | undefined {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
}

function main(args: readonly string[]): void {
  const oolitesrc = process.env.OOLITE_SRC ?? "";
  if (oolitesrc === "") {
    throw new Error("OOLITE_SRC must name a tree built from Oolite 7437f22");
  }
  const probe = argument(args, "--probe");
  if (probe !== undefined) {
    // Authoring aid: the raw trace and the unanswered reads, nothing written.
    const run = runAiScenario(oolitesrc, scenarioById(probe));
    for (const item of run.trace) {
      process.stdout.write(`${stableJson(item)}\n`);
    }
    process.stdout.write(`missing: ${run.missing.join(", ") || "(none)"}\n`);
    for (const line of run.logs) {
      process.stdout.write(`log: ${line}\n`);
    }
    return;
  }
  const out = argument(args, "--out");
  if (out === undefined) {
    throw new Error("--out <dir> is required");
  }
  const ids = args.includes("--all")
    ? AI_SCENARIOS.map((s) => s.id)
    : [argument(args, "--scenario") ?? "trader/calm-dock"];
  const fixtures: AiFixture[] = [];
  for (const id of ids) {
    const fixture = recordAiScenario(oolitesrc, scenarioById(id));
    const path = fixturePath(resolve(out), id);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, fixtureText(fixture));
    fixtures.push(fixture);
    process.stdout.write(`${path}\n`);
  }
  process.stdout.write("Math.random() sites reached:\n");
  for (const site of drawSites(fixtures)) {
    process.stdout.write(`  ${site}\n`);
  }
}

const invoked = process.argv[1];
if (invoked !== undefined && import.meta.url === pathToFileURL(invoked).href) {
  try {
    main(process.argv.slice(2));
  } catch (error: unknown) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
