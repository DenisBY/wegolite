// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI oracle fixture contract (Phase 23, plan 23-03) as executable
 * zod schemas.
 *
 * Every fixture under `tests/oracles/ai/fixtures/` is recorded, never written by
 * hand: `tools/ai-harness/ai-record.ts` runs Oolite's own
 * `Resources/Scripts/oolite-priorityai.js` and the role AIs under
 * `Resources/AIs/` (pin 7437f22), unmodified, in `node:vm` against the stub
 * engine of `tools/ai-harness/ai-host.ts` and writes what the scripts did. This
 * file is the only shape a fixture may have. It imports `zod` and nothing else:
 * the oracle tree never reads Wegolite code (`tests/guards/oracle-independence`).
 *
 * Conventions fixed here so the recorder, the self-test and every replay agree:
 *
 * - The clock is `tick / 120` seconds from an integer tick; a ship wakes on the
 *   first tick whose clock is strictly greater than its `AIScriptWakeTime`
 *   (`ShipEntity.m:2480-2483`).
 * - Per tick the stub engine applies the scenario's fact changes, then starts
 *   every ship whose start tick it is (ascending id, the role script's
 *   `aiStarted`, `ShipEntity.m:2347-2351`), then runs the scenario's injected
 *   script calls in order, then wakes every due ship (ascending id).
 * - Values crossing the host boundary are encoded as {@link AiValue}: JSON
 *   scalars, arrays, `{v}` vectors, `{ref}` entities (`#<id>` for ships and
 *   stations, `planet`, `sun`, `player`, `group:<id>` for a facts group,
 *   `escort:<id>` for a ship's escort group and `launched:<call>` for a ship a
 *   station launched, which the stub does not model), `{fn}` functions by name, `{o}`
 *   plain objects with sorted keys, `{u: true}` for `undefined` and `{num}` for
 *   the numbers JSON cannot hold (`Infinity`, `-Infinity`, `NaN`, `-0`).
 * - `Math.random()` draws come from the current ship's scripted `draws`
 *   sequence (the ship whose start, wake or event handler is running), each
 *   recorded with its `file:line:column` site; engine draws (`ranrot_rand`,
 *   `randf`) come from the ship's separate `engineDraws` sequence.
 * - `eval` entries are pushed on entry and completed on exit, so a nested call
 *   follows its caller; an entry's `draws`, `params`, `calls` and `sets` cover
 *   its whole dynamic extent, nested calls included.
 * - `event` entries are recorded only when the recipient has a handler of that
 *   name (what the script can observe); `depth` is the number of script
 *   entries (starts, wakes, handlers, injections) active when it was delivered.
 * - `stationState` entries hold what a scripted station is left with after each
 *   start, wake and event (plan 25-06), because the alert calls return nothing.
 */

import { z } from "zod";

/** The pinned Oolite commit every fixture is recorded at. */
export const AI_ORACLE_PIN = "7437f22";

/** The library every priority AI runs on. */
export const AI_LIBRARY_FILE = "Resources/Scripts/oolite-priorityai.js";

/** The role AIs a ship can run; the station's is none of them. */
export const AI_SHIP_ROLES = [
  "trader",
  "escort",
  "pirate",
  "pirateFighter",
  "pirateFreighter",
  "pirateInterceptor",
  "police",
  "hunter",
  "defence",
  "shuttle",
] as const;

/**
 * The recorded role AIs: the six of Phase 23 (D-19), the law roles of
 * {@link AI_LAW_ROLES} (plans 25-04 and 25-06) and the shuttle role, the
 * escape capsule's AI (plan 32-06).
 */
export const AI_ROLES = [...AI_SHIP_ROLES, "station"] as const;
export type AiRole = (typeof AI_ROLES)[number];

/**
 * The roles of Phase 25 (police, hunters, defence ships, the main station),
 * whose reach plans 25-07 and 25-13 ported or cut.
 */
export const AI_LAW_ROLES: readonly AiRole[] = [
  "police",
  "hunter",
  "defence",
  "station",
];

/** The role file of each role, relative to the Oolite tree. */
export const AI_ROLE_FILES: Readonly<Record<AiRole, string>> = {
  trader: "Resources/AIs/oolite-traderAI.js",
  escort: "Resources/AIs/oolite-escortAI.js",
  pirate: "Resources/AIs/oolite-pirateAI.js",
  pirateFighter: "Resources/AIs/oolite-pirateFighterAI.js",
  pirateFreighter: "Resources/AIs/oolite-pirateFreighterAI.js",
  pirateInterceptor: "Resources/AIs/oolite-pirateInterceptorAI.js",
  police: "Resources/AIs/oolite-policeAI.js",
  hunter: "Resources/AIs/oolite-bountyHunterAI.js",
  defence: "Resources/AIs/oolite-defenseShipAI.js",
  shuttle: "Resources/AIs/oolite-shuttleAI.js",
  station: "Resources/AIs/oolite-stationAI.js",
};

/**
 * `sha256sum` of each pinned file at 7437f22 (measured from a `git archive`
 * tree). Every fixture header lists all of them, so the four law scripts were
 * added together (plan 25-04), before the roles that run them, and the
 * shuttle script (plan 32-06) re-recorded every header with one more entry.
 */
export const AI_SCRIPT_SHA256: Readonly<Record<string, string>> = {
  "Resources/Scripts/oolite-priorityai.js":
    "fc3fe2a7b30f2133a8e5cfd345b55f3ccb4587e3b7bc431ee7b081864a83dcfd",
  "Resources/AIs/oolite-traderAI.js":
    "7479e46ca7399975c16c3cefd2c121eab6f8d4c05ca7db82db24e003e933c3aa",
  "Resources/AIs/oolite-escortAI.js":
    "dc24382d3aa2d17a7cc85d596b7123cf9013580445700bb51698456c2acddda6",
  "Resources/AIs/oolite-pirateAI.js":
    "b81a1d21ac610a71dfeae364f2484cefebf043378a322198efd98b032f5283a8",
  "Resources/AIs/oolite-pirateFighterAI.js":
    "0b050a326e7443f81ad844317c0b2834172c3b68d396e6627f25fec1f18c85a3",
  "Resources/AIs/oolite-pirateFreighterAI.js":
    "e084b776eb26f9c1284ffb6947cbaff9ba4d4b807d0c502624a1ab3e6b26c77b",
  "Resources/AIs/oolite-pirateInterceptorAI.js":
    "a5293941ae183c502b870d4e99234d6d28a18bec18057c62a42def89c421958d",
  "Resources/AIs/oolite-policeAI.js":
    "a6456e97db8a0be99040892befbaa6a951e7609c10c1bbb5cfa4b5ace506679e",
  "Resources/AIs/oolite-bountyHunterAI.js":
    "92f503569d8a24f65d368dfd96ddcf279a69ce8ea7b988020b53b8ea7230be49",
  "Resources/AIs/oolite-defenseShipAI.js":
    "ff2406d9db5b022abcd9c4559641fe158ff17ce143b2301f04480afd759c5c9b",
  "Resources/AIs/oolite-stationAI.js":
    "4868185c10e352b759e23d807934f313c4da16de9d8c8a74622a9c5abc277327",
  "Resources/AIs/oolite-shuttleAI.js":
    "5879c17ef854e2ee0c68224c36b33a065461c04ae5f1da91ce656521bbb86000",
};

/** Every pinned file, the library first. */
export const AI_SCRIPT_FILES: readonly string[] = Object.keys(AI_SCRIPT_SHA256);

/** The shape of a recorded draw site: `file:line:column` inside a pinned file. */
export const DRAW_SITE_PATTERN =
  /^(Resources\/(?:Scripts|AIs)\/[A-Za-z0-9-]+\.js):(\d+):(\d+)$/;

export type AiValue =
  | null
  | boolean
  | number
  | string
  | AiValue[]
  | { v: [number, number, number] }
  | { ref: string }
  | { fn: string }
  | { o: { [key: string]: AiValue } }
  | { u: true }
  | { num: "Infinity" | "-Infinity" | "NaN" | "-0" };

export const AiValueSchema: z.ZodType<AiValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number(),
    z.string(),
    z.array(AiValueSchema),
    z.object({ v: z.tuple([z.number(), z.number(), z.number()]) }).strict(),
    z.object({ ref: z.string().min(1) }).strict(),
    z.object({ fn: z.string().min(1) }).strict(),
    z.object({ o: z.record(z.string(), AiValueSchema) }).strict(),
    z.object({ u: z.literal(true) }).strict(),
    z.object({ num: z.enum(["Infinity", "-Infinity", "NaN", "-0"]) }).strict(),
  ]),
);

const Vec = z.tuple([z.number(), z.number(), z.number()]);
const Quaternion = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const ShipId = z.number().int().positive();
const Tick = z.number().int().nonnegative();
const AiValueRecord = z.record(z.string(), AiValueSchema);

/** One commodity in a hold, as `ship.cargoList` lists it. */
export const CargoSchema = z
  .object({
    commodity: z.string().min(1),
    quantity: z.number().int().positive(),
  })
  .strict();

/**
 * The engine answers the stub cannot derive, per ship (absent: unmodelled).
 * `exitSystem` is derived from the facts (`ShipEntityAI.m:2392-2449`, plan
 * 23-07) and has no answer here.
 */
export const EngineAnswersSchema = z
  .object({
    /**
     * The station's answer to this ship's next docking request, for the
     * queue branches of `dockingInstructionsForShip:` (`DockEntity.m:212-380`)
     * the stub does not derive; absent, only the far-away `APPROACH` answer
     * is derived. (`offerToEscort` is derived from the facts, plan 23-07.)
     */
    dockingInstructions: z
      .object({
        ai_message: z.string().min(1),
        docking_stage: z.number().int(),
        destination: Vec,
        speed: z.number(),
        range: z.number(),
      })
      .strict()
      .optional(),
    /**
     * `ship.threatAssessment(full)` (`OOJSShip.m:3797-3916`): the engine's
     * figure from the ship's speed, energy, missiles, turrets, lasers and
     * equipment, given per ship for `full` true and false.
     */
    threatAssessment: z
      .object({ full: z.number(), quick: z.number() })
      .strict()
      .optional(),
    /**
     * `ship.damageAssessment()` (`OOJSShip.m`): the engine's count of the
     * ship's missing supplies (plan 23-10's pirate scenarios).
     */
    damageAssessment: z.number().int().nonnegative().optional(),
  })
  .strict();

/**
 * One ship's facts. `role` is the role AI the ship runs (`none`: a ship with no
 * priority AI, such as an attacker the scenario moves). `group` is the id of a
 * facts group; a ship with `escorts` and no group shares its escort group as
 * its group (`ShipEntity.m:1588-1592`). `maxEscorts` is Oolite's
 * `_maxEscortCount` (default 0).
 */
export const ShipFactsSchema = z
  .object({
    id: ShipId,
    role: z.enum([...AI_SHIP_ROLES, "none"]),
    primaryRole: z.string().min(1),
    name: z.string().min(1),
    scanClass: z.string().min(1),
    status: z.string().min(1),
    behaviour: z.string().min(1),
    position: Vec,
    velocity: Vec,
    speed: z.number(),
    maxSpeed: z.number(),
    energy: z.number(),
    maxEnergy: z.number(),
    accuracy: z.number(),
    bounty: z.number().int().nonnegative(),
    isPirate: z.boolean(),
    alertCondition: z.number().int().min(0).max(3),
    scannerRange: z.number().positive(),
    entityPersonality: z.number().int().nonnegative(),
    hasHostileTarget: z.boolean(),
    isFleeing: z.boolean(),
    cargoSpaceCapacity: z.number().int().nonnegative(),
    cargoSpaceUsed: z.number().int().nonnegative(),
    cargoList: z.array(CargoSchema),
    equipment: z.array(z.string().min(1)),
    hasHyperspaceMotor: z.boolean(),
    fuel: z.number(),
    homeSystem: z.number().int(),
    destinationSystem: z.number().int(),
    group: z.number().int().positive().nullable(),
    escorts: z.array(ShipId),
    maxEscorts: z.number().int().nonnegative(),
    target: ShipId.nullable(),
    defenseTargets: z.array(ShipId),
    aggressor: ShipId.nullable(),
    engine: EngineAnswersSchema,
    /**
     * Optional facts a scenario gives only when Oolite's code reads them
     * (plan 23-07); an absent one that is read lands in `missing`.
     * `orientation` is `[w, x, y, z]` (the `vector*` reads); `mass` is in kg
     * (the witchspace blocker test, `ShipEntity.m:12498-12530`, and the
     * wormhole's mass, `WormholeEntity.m:283-289`).
     */
    orientation: Quaternion.optional(),
    collisionRadius: z.number().positive().optional(),
    mass: z.number().positive().optional(),
    /**
     * `ship.distanceTravelled` in m (`OOJSShip.m`), read by
     * `conditionPatrolIsOver` (plan 23-10's interceptor scenarios).
     */
    distanceTravelled: z.number().nonnegative().optional(),
    /**
     * `ship.heatInsulation` (`ShipEntity heatInsulation`), read by
     * `conditionSunskimPossible` (`oolite-priorityai.js:1998-2006`; Phase 30,
     * D-05); absent: the pristine 1.
     */
    heatInsulation: z.number().positive().optional(),
    /**
     * `ship.markedForFines` (`being_fined`, `ShipEntity.m:12429-12440`) at the
     * start or from a change on; absent: not marked, as every ship starts. A
     * mark that a script sets lives in the host (plan 25-04).
     */
    markedForFines: z.boolean().optional(),
    /**
     * `ship.commodity` (`OOJSShip.m:856-860`) of a cargo pod, null for an empty
     * one; read by the salvage predicates (`oolite-priorityai.js:2367-2376`).
     */
    commodity: z.string().min(1).nullable().optional(),
    /**
     * `ship.owner` (`OOJSEntity.m:216-219`), null for a ship that owns itself;
     * read by `homeStation` (`oolite-priorityai.js:916`). A station owns the
     * defence ship it launches (`StationEntity.m:1438`).
     */
    owner: ShipId.nullable().optional(),
  })
  .strict();
export type ShipFacts = z.infer<typeof ShipFactsSchema>;

/** `MAX_TARGETS` (`ShipEntity.h:38`): the most defence targets a ship keeps. */
export const MAX_DEFENSE_TARGETS = 24;

/**
 * What the engine answers a launch call with: the ship it queued, or null
 * because the station launches no more (`StationEntity.m:1369, 1464, 1665`). The ship
 * itself is not modelled.
 */
const LaunchAnswer = z.enum(["launched", "refused"]);

/**
 * The station as the actor of its own script, the role `station` (plan 25-06).
 * `alertLevel` is the raw level at the start, 1 green to 3 red, which is
 * what the script reads as `alertCondition` (`OOJSStation.m:250-251`). With it
 * `hasHostileTarget` is computed (`StationEntity.m:1111-1114`); the station's
 * fact of that name must agree with the start.
 */
export const StationScriptFactsSchema = z
  .object({
    role: z.literal("station"),
    alertLevel: z.number().int().min(1).max(3),
    primaryRole: z.string().min(1),
    energy: z.number().nonnegative(),
    maxEnergy: z.number().positive(),
    /** Sets the 0.1 to 1.6 s of `reconsiderNow` (`oolite-priorityai.js:459-466`). */
    accuracy: z.number().min(-5).max(10),
    scannerRange: z.number().positive(),
    equipment: z.array(z.string().min(1)),
    defenseTargets: z.array(ShipId).max(MAX_DEFENSE_TARGETS),
    /** The answer of each launch call the scenario reaches (absent: unmodelled). */
    launches: z
      .object({
        launchDefenseShip: LaunchAnswer.optional(),
        launchPatrol: LaunchAnswer.optional(),
        launchScavenger: LaunchAnswer.optional(),
      })
      .strict(),
  })
  .strict();
export type StationScriptFacts = z.infer<typeof StationScriptFactsSchema>;

/** A station: a ship to the AI (`isShip`), with a dock and a market. */
export const StationFactsSchema = z
  .object({
    id: ShipId,
    name: z.string().min(1),
    allegiance: z.string().min(1),
    isMainStation: z.boolean(),
    scanClass: z.string().min(1),
    position: Vec,
    /** `[w, x, y, z]`. */
    orientation: Quaternion,
    /** The dock's position in the station frame (`shipdata.plist` subentity). */
    port: Vec,
    /** The dock's up vector in the station frame. */
    portUp: Vec,
    collisionRadius: z.number().positive(),
    bounty: z.number().int().nonnegative(),
    hasHostileTarget: z.boolean(),
    target: ShipId.nullable(),
    market: z.record(
      z.string(),
      z
        .object({
          peak_export: z.number(),
          peak_import: z.number(),
          price_economic: z.number(),
        })
        .strict(),
    ),
    /** kg; read by the witchspace blocker test (absent: unmodelled). */
    mass: z.number().positive().optional(),
    /**
     * The facts group the station leads as its first ship
     * (`StationEntity.m:649-651`, `OOShipGroup.m:159-168`); absent: none is
     * modelled (plan 25-04). The host refuses any other membership.
     */
    group: z.number().int().positive().optional(),
    /**
     * `station.threatAssessment(full)`, read when the station's group counts
     * the odds of a fight near it (`oolite-priorityai.js:1098-1108`).
     */
    engine: EngineAnswersSchema.pick({ threatAssessment: true })
      .strict()
      .optional(),
    /** The station's own script; absent: a passive station, which runs none. */
    script: StationScriptFactsSchema.optional(),
  })
  .strict();
export type StationFacts = z.infer<typeof StationFactsSchema>;

/** A facts group: shared by every ship whose `group` names it. */
export const GroupFactsSchema = z
  .object({
    id: z.number().int().positive(),
    name: z.string().min(1),
    leader: ShipId.nullable(),
    ships: z.array(ShipId),
  })
  .strict();
export type GroupFacts = z.infer<typeof GroupFactsSchema>;

const BodySchema = z
  .object({ position: Vec, radius: z.number().positive() })
  .strict();

/** A neighbouring system as `system.info` reaches it. */
export const NeighbourSchema = z
  .object({
    id: z.number().int().nonnegative(),
    name: z.string().min(1),
    distance: z.number().nonnegative(),
    route: z.array(z.number().int().nonnegative()).nullable(),
  })
  .strict();

export const WorldFactsSchema = z
  .object({
    ships: z.array(ShipFactsSchema).min(1),
    stations: z.array(StationFactsSchema),
    groups: z.array(GroupFactsSchema),
    planet: BodySchema.nullable(),
    sun: BodySchema.nullable(),
    witchpoint: Vec,
    system: z
      .object({
        id: z.number().int().nonnegative(),
        government: z.number().int().min(0).max(7),
        economy: z.number().int().min(0).max(7),
        isInterstellarSpace: z.boolean(),
        neighbours: z.array(NeighbourSchema),
        /**
         * `system.locationFromCode(code)` (`OOJSSystem.m:880-903`): the
         * engine draws a random point in the code's region
         * (`Universe.m:1783-1830`); a scenario gives the point it answers.
         */
        locations: z.record(z.string(), Vec).optional(),
        /**
         * `Vector3D.random()` (`OOJSVector.m:1183-1195`): the engine draws a
         * point in the unit ball (`OOHPVectorRandomSpatial`, `randf()`), read
         * by `configurationSetDestinationToSunskimEnd`
         * (`oolite-priorityai.js:4652`; Phase 30, D-05); a scenario gives the
         * point it answers, as for `locations`.
         */
        randomVector: Vec.optional(),
      })
      .strict(),
    player: z
      .object({
        roleWeights: z.array(z.literal("player-unknown")).length(8),
        score: z.number().int().nonnegative(),
        /** The player's ship among `ships` (`isPlayer`), when it is in space. */
        ship: ShipId.optional(),
      })
      .strict(),
    /**
     * The `role-categories.plist` categories the scenario's scripts ask
     * `Ship.roleIsInCategory` about (copied from the pinned file); a
     * category not listed is unmodelled.
     */
    roleCategories: z.record(z.string(), z.array(z.string())).optional(),
  })
  .strict();
export type WorldFacts = z.infer<typeof WorldFactsSchema>;

/** A scripted change of one ship's facts at a tick (applied before the tick's starts). */
export const FactChangeSchema = ShipFactsSchema.omit({ id: true, role: true })
  .partial()
  .extend({ tick: Tick, ship: ShipId })
  .strict();
export type FactChange = z.infer<typeof FactChangeSchema>;

/**
 * A script call the scenario injects into one ship's AI, the way a world
 * script would (`node:vm` evaluates a fixed expression; no fixture text is
 * ever evaluated): a priority list installed through the controller's
 * `setPriorities`, a `reconsiderIn` or `reconsiderNow` request, or an engine
 * event delivered to the ship's handler.
 */
export const InjectionOpSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("setPriorities"), list: AiValueSchema }).strict(),
  z.object({ kind: z.literal("reconsiderIn"), delta: z.number() }).strict(),
  z.object({ kind: z.literal("reconsiderNow") }).strict(),
  z
    .object({
      kind: z.literal("event"),
      name: z.string().regex(/^[A-Za-z]+$/),
      args: z.array(AiValueSchema),
    })
    .strict(),
  /**
   * A write into the ship's `oolite_intership` by another ship's AI (`by`),
   * such as a pirate's cargo demand (`oolite-priorityai.js:3680-3690`),
   * whose AI the scenario does not run.
   */
  z
    .object({
      kind: z.literal("intership"),
      by: ShipId,
      key: z.string().regex(/^[A-Za-z_]+$/),
      value: AiValueSchema,
    })
    .strict(),
]);
export type InjectionOp = z.infer<typeof InjectionOpSchema>;

export const InjectionSchema = z
  .object({ tick: Tick, ship: ShipId, op: InjectionOpSchema })
  .strict();
export type Injection = z.infer<typeof InjectionSchema>;

const PerShipNumbers = z
  .object({ ship: ShipId, values: z.array(z.number()) })
  .strict();

const ParamWrite = z
  .object({ ship: ShipId, key: z.string(), value: AiValueSchema })
  .strict();

/** A call on a ship (or, with `on`, on a group object, `ship` being the caller). */
const CallRecord = z
  .object({
    ship: ShipId,
    member: z.string(),
    args: z.array(AiValueSchema),
    returned: AiValueSchema.optional(),
    on: z.string().optional(),
  })
  .strict();

/** A script write on a ship (or, with `on`, on a group object). */
const SetRecord = z
  .object({
    ship: ShipId,
    member: z.string(),
    value: AiValueSchema,
    on: z.string().optional(),
  })
  .strict();

export const EVAL_KINDS = [
  "condition",
  "configuration",
  "behaviour",
  "response",
] as const;
export type EvalKind = (typeof EVAL_KINDS)[number];

/** One trace entry; `type` is the discriminant. */
export const TraceEntrySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start"), ship: ShipId, tick: Tick }).strict(),
  z
    .object({
      type: z.literal("wake"),
      ship: ShipId,
      tick: Tick,
      wakeTimeWritten: z.number(),
    })
    .strict(),
  z
    .object({
      type: z.literal("walk"),
      ship: ShipId,
      tick: Tick,
      path: z.array(
        z.union([z.number().int().nonnegative(), z.enum(["t", "f"])]),
      ),
      behaviour: z.string(),
    })
    .strict(),
  z
    .object({
      type: z.literal("eval"),
      ship: ShipId,
      tick: Tick,
      fn: z.string(),
      kind: z.enum(EVAL_KINDS),
      entry: z
        .object({
          parameters: AiValueRecord,
          cache: AiValueRecord,
          ltcache: AiValueRecord,
          playerRole: z.string().optional(),
        })
        .strict(),
      args: z.array(AiValueSchema),
      result: AiValueSchema.optional(),
      draws: z.array(z.number()),
      params: z.array(ParamWrite),
      calls: z.array(CallRecord),
      sets: z.array(SetRecord),
    })
    .strict(),
  z
    .object({
      type: z.literal("param"),
      ship: ShipId,
      tick: Tick,
      key: z.string(),
      value: AiValueSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("intership"),
      ship: ShipId,
      by: ShipId,
      tick: Tick,
      key: z.string(),
      value: AiValueSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("handlers"),
      ship: ShipId,
      tick: Tick,
      names: z.array(z.string()),
    })
    .strict(),
  CallRecord.extend({ type: z.literal("call"), tick: Tick }).strict(),
  SetRecord.extend({ type: z.literal("set"), tick: Tick }).strict(),
  z
    .object({
      type: z.literal("draw"),
      ship: ShipId,
      index: z.number().int().nonnegative(),
      value: z.number(),
      site: z.string(),
    })
    .strict(),
  z
    .object({
      type: z.literal("engineDraw"),
      ship: ShipId,
      index: z.number().int().nonnegative(),
      value: z.number(),
      site: z.string(),
    })
    .strict(),
  z
    .object({
      type: z.literal("event"),
      from: z.union([ShipId, z.literal("engine")]),
      to: ShipId,
      name: z.string(),
      args: z.array(AiValueSchema),
      depth: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      type: z.literal("comms"),
      ship: ShipId,
      key: z.string(),
      priority: z.number(),
      sent: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("inject"),
      ship: ShipId,
      tick: Tick,
      op: InjectionOpSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("stationState"),
      ship: ShipId,
      tick: Tick,
      /** The raw level, 1 to 3. */
      alertLevel: z.number().int().min(1).max(3),
      target: ShipId.nullable(),
      /** A set in Oolite (`OOWeakSet`): listed by ascending id. */
      defenseTargets: z.array(ShipId),
      /** `AIScriptWakeTime`, the clock of the next evaluation. */
      wakeTime: z.number(),
    })
    .strict(),
]);
export type TraceEntry = z.infer<typeof TraceEntrySchema>;

/** A pinned script and its line count, so a draw site can be checked without the tree. */
export const ScriptHeaderSchema = z
  .object({
    file: z.string(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    lines: z.number().int().positive(),
  })
  .strict();

export const AiFixtureSchema = z
  .object({
    header: z
      .object({
        pin: z.literal(AI_ORACLE_PIN),
        scripts: z.array(ScriptHeaderSchema).length(AI_SCRIPT_FILES.length),
      })
      .strict(),
    scenario: z
      .object({
        id: z.string().regex(/^[a-z]+\/[a-z0-9-]+$/),
        role: z.enum(AI_ROLES),
        description: z.string().min(1),
        /** Scenario-defined functions (name to semantics), for replays to re-implement. */
        synthetic: z.record(z.string(), z.string()),
      })
      .strict(),
    ticks: z.object({ first: Tick, last: Tick }).strict(),
    facts: WorldFactsSchema,
    changes: z.array(FactChangeSchema),
    injections: z.array(InjectionSchema),
    startTicks: z.array(z.object({ ship: ShipId, tick: Tick }).strict()),
    draws: z.array(PerShipNumbers),
    engineDraws: z.array(PerShipNumbers),
    trace: z.array(TraceEntrySchema).min(1),
    inventory: z
      .object({
        missing: z
          .array(z.string())
          .max(0, "a fixture is valid only when inventory.missing is empty"),
      })
      .strict(),
  })
  .strict();
export type AiFixture = z.infer<typeof AiFixtureSchema>;

// --- the reachability manifest (plan 23-10) ---------------------------------

/**
 * The kind of a library function, from Oolite's naming convention
 * (`responseComponent_*` and `responsesAdd*` are responses; everything that is
 * not a condition, configuration, behaviour, response or template, such as
 * `oddsAssessment` or a waypoint generator, is a helper).
 */
export const MANIFEST_FUNCTION_KINDS = [
  "condition",
  "configuration",
  "behaviour",
  "response",
  "template",
  "helper",
] as const;
export type ManifestFunctionKind = (typeof MANIFEST_FUNCTION_KINDS)[number];

/**
 * The statuses of a manifest entry:
 * - `port`: reached by a role and ported (the trader and escort reach in
 *   Phase 23, the pirate reach in Phase 23.1);
 * - `cut`: a recorded cut, with its reason and the phase or requirement that
 *   owns it (plan 23-25 adds the FIDELITY row it points at);
 * - `unreached`: the text walk reaches it but Oolite never runs it for these
 *   roles (a flag no role sets, a site no scenario can reach), with the
 *   reason;
 *
 * Every role is ported, so no status defers: Phase 23's `deferred-23.1` held
 * the pirate reach until plan 23.1-15, and `deferred-25` the law reach until
 * plan 25-13.
 */
export const MANIFEST_STATUSES = ["port", "cut", "unreached"] as const;
export type ManifestStatus = (typeof MANIFEST_STATUSES)[number];

const ManifestRoles = z.array(z.enum(AI_ROLES)).min(1);
const Prose = z.string().min(1);

/** The curated part of an entry, kept across reruns. */
const DISPOSITION_SHAPES = {
  port: { status: z.literal("port") },
  cut: {
    status: z.literal("cut"),
    reason: Prose,
    owner: Prose,
    /** The FIDELITY.md row id, once plan 23-25 writes it. */
    fidelity: Prose.optional(),
  },
  unreached: {
    status: z.literal("unreached"),
    reason: Prose,
    owner: Prose.optional(),
  },
} as const;

export const ManifestDispositionSchema = z.discriminatedUnion("status", [
  z.object(DISPOSITION_SHAPES.port).strict(),
  z.object(DISPOSITION_SHAPES.cut).strict(),
  z.object(DISPOSITION_SHAPES.unreached).strict(),
]);
export type ManifestDisposition = z.infer<typeof ManifestDispositionSchema>;

/** An entry: Oolite's facts (`shape`) and one disposition, flat. */
function withDisposition<T extends z.ZodRawShape>(shape: T) {
  return z.discriminatedUnion("status", [
    z.object({ ...shape, ...DISPOSITION_SHAPES.port }).strict(),
    z.object({ ...shape, ...DISPOSITION_SHAPES.cut }).strict(),
    z.object({ ...shape, ...DISPOSITION_SHAPES.unreached }).strict(),
  ]);
}

/** A reached library function. */
export const ManifestFunctionSchema = withDisposition({
  kind: z.enum(MANIFEST_FUNCTION_KINDS),
  /** First and last line in the pinned library (1-based, inclusive). */
  lines: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  /**
   * Where it is defined: a `PriorityAIController.prototype` method, a member
   * the constructor installs (`this.X = function` inside `:38-593`), or the
   * constructor itself (its body outside its members).
   */
  place: z.enum(["prototype", "member", "constructor"]),
  roles: ManifestRoles,
  /** The `this.ship.<member>(...)` calls its body makes. */
  engineCalls: z.array(z.string().min(1)),
});
export type ManifestFunction = z.infer<typeof ManifestFunctionSchema>;

/** A reachable `Math.random()` site, keyed `file:line:column`. */
export const ManifestDrawSiteSchema = withDisposition({
  function: z.string().min(1),
  roles: ManifestRoles,
});
export type ManifestDrawSite = z.infer<typeof ManifestDrawSiteSchema>;

/** The value types a used engine call returns (`OOJSShip.m`). */
export const ENGINE_RETURN_TYPES = [
  "boolean",
  "number",
  "entity-or-null",
  "entities",
  "vector",
  "object",
] as const;

/** A `this.ship.<member>(...)` call made by reached code. */
export const ManifestEngineCallSchema = withDisposition({
  /** Call sites in reached functions. */
  count: z.number().int().positive(),
  functions: z.array(z.string().min(1)).min(1),
  roles: ManifestRoles,
  /** Whether any reached call site uses the result. */
  resultUsed: z.boolean(),
  /** The returned value's type, when a call site uses it. */
  returns: z.enum(ENGINE_RETURN_TYPES).optional(),
});
export type ManifestEngineCall = z.infer<typeof ManifestEngineCallSchema>;

/**
 * Who makes an event happen in Wegolite: `none`, or the `src/` files that
 * post the event (inbound) or make the call (outbound). D-18: plan 23-25's
 * guard fails when a producer appears while the entry still says `none`.
 */
const ProducerSchema = z.union([
  z.literal("none"),
  z.array(z.string().regex(/^src\/[\w./-]+\.ts$/)).min(1),
]);

/**
 * An AI event (D-18). `inbound`: a handler name a reached handler set
 * listens to (`handlers.<name> = ...`), with `wegoliteName` its
 * `AI_EVENT_NAMES` entry (`null` when Wegolite has none). `outbound`: an
 * engine call that tells the world something (`patrolReportIn`).
 */
export const ManifestEventSchema = z.discriminatedUnion("direction", [
  z
    .object({
      direction: z.literal("inbound"),
      wegoliteName: z.string().min(1).nullable(),
      handlers: z.array(z.string().min(1)).min(1),
      roles: ManifestRoles,
      producer: ProducerSchema,
      owner: Prose,
      note: Prose.optional(),
    })
    .strict(),
  z
    .object({
      direction: z.literal("outbound"),
      callers: z.array(z.string().min(1)).min(1),
      roles: ManifestRoles,
      producer: ProducerSchema,
      owner: Prose,
      note: Prose.optional(),
    })
    .strict(),
]);
export type ManifestEvent = z.infer<typeof ManifestEventSchema>;

const DrawSiteKey = z
  .string()
  .regex(/^Resources\/Scripts\/oolite-priorityai\.js:\d+:\d+$/);

export const AiManifestSchema = z
  .object({
    header: z
      .object({
        pin: z.literal(AI_ORACLE_PIN),
        scripts: z.array(ScriptHeaderSchema).length(AI_SCRIPT_FILES.length),
        method: Prose,
      })
      .strict(),
    totals: z
      .object({
        /**
         * Functions each role reaches: prototype methods, constructor members
         * and the constructor (RESEARCH's count).
         */
        functions: z.record(z.enum(AI_ROLES), z.number().int().positive()),
        /** Functions any role reaches. */
        union: z.number().int().positive(),
        /** Library `Math.random()` sites: reachable by any role, and all. */
        drawSites: z
          .object({
            reachable: z.number().int().nonnegative(),
            all: z.number().int().nonnegative(),
          })
          .strict(),
      })
      .strict(),
    functions: z.record(z.string().min(1), ManifestFunctionSchema),
    drawSites: z.record(DrawSiteKey, ManifestDrawSiteSchema),
    engineCalls: z.record(z.string().min(1), ManifestEngineCallSchema),
    events: z.record(z.string().min(1), ManifestEventSchema),
  })
  .strict();
export type AiManifest = z.infer<typeof AiManifestSchema>;
