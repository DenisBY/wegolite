// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulator oracle fixture contract (Phase 26, plan 26-02) as executable
 * zod schemas.
 *
 * Every file under `tests/oracles/population/repop-fixtures/` is recorded,
 * never written by hand: `tools/ai-harness/populator-record.ts --repopulate`
 * runs Oolite's own `Resources/Scripts/oolite-populator.js` (pin 7437f22)
 * unmodified in `node:vm`: `startUp` and `systemWillPopulate` (which set the
 * two repopulator rate tables), then `systemWillRepopulate` once per roll. The
 * directory is separate from `fixtures/`, whose loader reads every file there.
 * This file imports `zod` and relative oracle files only
 * (`tests/guards/oracle-independence`).
 *
 * Conventions fixed here so the recorder, the self-test and the replay of plan
 * 26-05 agree:
 *
 * - The rate tables keep the keys in the script's own literal order
 *   ({@link REPOP_INCOMING_KEYS}, {@link REPOP_OUTGOING_KEYS}); a rate is the
 *   script's raw double in groups per 20 s, and may be `+Infinity` (an isolated
 *   system's outgoing smugglers, `oolite-populator.js:326-327`, D-03) or `NaN`.
 * - A roll is the ordered list of what `systemWillRepopulate` did: every
 *   `Math.random()` the script took (`draw`, identified by its script line and
 *   its occurrence on that line within the roll), every cap read
 *   (`countShipsWithPrimaryRole`: the role and the count it returned), every
 *   builder call the roll made directly (`build`, at the moment of the call),
 *   and, for a station launch, the station's own `native-sunskim` draw
 *   (`sunskim`, `StationEntity.m:1237`, role `trader` only) and the launch it
 *   decided (`launch`). The engine's other draws (record pick, accuracy,
 *   escorts, directions) come from the host's seeded stream and are not
 *   recorded.
 * - A draw taken while one of the four launch-place selectors runs
 *   (`_tradeStation`, `_hunterLaunch`, `_policeLaunch`, `_pirateLaunch`,
 *   `oolite-populator.js:2656-2737`) carries that selector's name; no other
 *   draw carries one. Wegolite takes none of those draws: the replay skips them
 *   by that tag and the sunskim draw by its kind, and identifies every other
 *   draw by its line. Builder-internal draws carry their builders' own lines,
 *   so a replay resynchronises on the next gate line after a builder call
 *   ({@link REPOP_GATES}).
 * - A cap read counts the ships the script added in the same roll (the stub
 *   world starts every roll empty) plus the fixture's base `counts`. A ship a
 *   station launches is only queued in Oolite (`StationEntity.m:1275`) and is
 *   not counted; a ship added at the witchpoint or the planet is.
 * - A cut builder ({@link REPOP_CUT_BUILDERS}: medium and heavy hunters,
 *   assassins, Thargoids, the shuttle) is recorded with `cut: true` and not
 *   run, as the population recorder never runs a cut callback (D-09).
 * - The place of a build is where its ships enter: the witchpoint (the vector
 *   `_wormholePos` returned), the main station, the main planet, or a point of
 *   the triangle (`system.locationFromCode("TRIANGLE")`); `position` is that
 *   vector, or the entity's position, in Oolite's frame (planet at +z).
 *   `_addAegisRaiders` takes no argument and launches at the main planet
 *   (`oolite-populator.js:1962`), recorded as `planet`.
 */

import { z } from "zod";

import { POPULATION_OOLITE_PIN, POPULATION_SCRIPT_FILE } from "./schema.js";

/** `this.$repopulatorFrequencyIncoming` keys, in the script's literal order. */
export const REPOP_INCOMING_KEYS = [
  "traderFreighters",
  "traderCouriers",
  "traderSmugglers",
  "pirateLightPacks",
  "pirateMediumPacks",
  "pirateHeavyPacks",
  "pirateLightPacksReturn",
  "pirateMediumPacksReturn",
  "pirateHeavyPacksReturn",
  "hunterMediumPacksReturn",
  "hunterHeavyPacksReturn",
  "hunterMediumPacks",
  "hunterHeavyPacks",
  "thargoidScouts",
  "thargoidStrikes",
] as const;
export type RepopIncomingKey = (typeof REPOP_INCOMING_KEYS)[number];

/** `this.$repopulatorFrequencyOutgoing` keys, in the script's literal order. */
export const REPOP_OUTGOING_KEYS = [
  "traderFreighters",
  "traderCouriers",
  "traderSmugglers",
  "pirateAegisRaiders",
  "pirateIndependents",
  "pirateLightPacks",
  "pirateMediumPacks",
  "pirateHeavyPacks",
  "hunterLightPacks",
  "hunterMediumPacks",
  "hunterHeavyPacks",
  "policePacks",
  "policeInterceptors",
  "assassins",
] as const;
export type RepopOutgoingKey = (typeof REPOP_OUTGOING_KEYS)[number];

/**
 * Every builder `systemWillRepopulate` calls directly
 * (`oolite-populator.js:1027-1307`), and the station's `launchShuttle`.
 */
export const REPOP_BUILDERS = [
  "_addFreighter",
  "_addCourierShort",
  "_addCourierLong",
  "_addSmuggler",
  "_addLightPirateRemote",
  "_addLightPirateReturn",
  "_addMediumPirateRemote",
  "_addMediumPirateReturn",
  "_addHeavyPirateRemote",
  "_addHeavyPirateReturn",
  "_addMediumHunterRemote",
  "_addMediumHunterReturn",
  "_addHeavyHunterRemote",
  "_addHeavyHunterReturn",
  "_addThargoidScout",
  "_addThargoidStrike",
  "_addIndependentPirate",
  "_addLightPirateLocal",
  "_addLightPirateOutbound",
  "_addMediumPirateLocal",
  "_addMediumPirateOutbound",
  "_addHeavyPirateLocal",
  "_addHeavyPirateOutbound",
  "_addAegisRaiders",
  "_addLightHunter",
  "_addMediumHunterOutbound",
  "_addHeavyHunterOutbound",
  "_addAssassin",
  "_addPolicePatrol",
  "_addInterceptors",
  "launchShuttle",
] as const;
export type RepopBuilder = (typeof REPOP_BUILDERS)[number];

/** The builders the port cuts (D-09): recorded, never run. */
export const REPOP_CUT_BUILDERS = [
  "_addMediumHunterRemote",
  "_addMediumHunterReturn",
  "_addHeavyHunterRemote",
  "_addHeavyHunterReturn",
  "_addThargoidScout",
  "_addThargoidStrike",
  "_addMediumHunterOutbound",
  "_addHeavyHunterOutbound",
  "_addAssassin",
  "launchShuttle",
] as const satisfies readonly RepopBuilder[];

/** The four launch-place selectors whose draws carry a tag. */
export const REPOP_SELECTORS = [
  "_tradeStation",
  "_hunterLaunch",
  "_policeLaunch",
  "_pirateLaunch",
] as const;
export type RepopSelector = (typeof REPOP_SELECTORS)[number];

/** The `Math.random()` lines of each selector (`oolite-populator.js`). */
export const REPOP_SELECTOR_LINES: Readonly<
  Record<RepopSelector, readonly number[]>
> = {
  _tradeStation: [2659, 2667],
  _hunterLaunch: [2705],
  _policeLaunch: [2724],
  _pirateLaunch: [2686],
};

/** Where a build's ships enter. */
export const REPOP_PLACES = [
  "wormhole",
  "station",
  "planet",
  "triangle",
] as const;
export type RepopPlace = (typeof REPOP_PLACES)[number];

/** The value of every script draw of an edge probe that no slot names. */
export const REPOP_FIXED_DRAW = 0.5;

/** The rolls of a committed system fixture. */
export const REPOP_ROLLS = 10;

/** `randf() < 0.1` of `launchIndependentShip:` (`StationEntity.m:1237`). */
export const REPOP_SUNSKIM_THRESHOLD = 0.1;

/** A cap: the roles whose counts are summed, refused at `limit` and above. */
export interface RepopCap {
  readonly roles: readonly string[];
  readonly limit: number;
}

/** A strict sub-branch inside a gate: `Math.random() < threshold`. */
export interface RepopSubBranch {
  readonly line: number;
  readonly threshold: number;
}

/** One gate of `systemWillRepopulate`, in script order. */
export interface RepopGate {
  /** The line of the gate's Bernoulli draw. */
  readonly line: number;
  readonly direction: "incoming" | "outgoing" | "generic";
  /** The rate key; `null` for the shuttle (`0.005 * techlevel`). */
  readonly rateKey: RepopIncomingKey | RepopOutgoingKey | null;
  readonly cap: RepopCap | null;
  readonly subBranch: RepopSubBranch | null;
  /** The builders the gate may call: below the sub-branch threshold first. */
  readonly builders: readonly RepopBuilder[];
}

interface GateSpec {
  readonly line: number;
  readonly direction: RepopGate["direction"];
  readonly rateKey: RepopGate["rateKey"];
  readonly builders: readonly RepopBuilder[];
  readonly cap?: RepopCap;
  readonly subBranch?: RepopSubBranch;
}

function gate(spec: GateSpec): RepopGate {
  return {
    line: spec.line,
    direction: spec.direction,
    rateKey: spec.rateKey,
    cap: spec.cap ?? null,
    subBranch: spec.subBranch ?? null,
    builders: spec.builders,
  };
}

const PLF: RepopCap = { roles: ["pirate-light-freighter"], limit: 6 };
const PMF: RepopCap = { roles: ["pirate-medium-freighter"], limit: 4 };
const PHF: RepopCap = { roles: ["pirate-heavy-freighter"], limit: 2 };
const HM_IN: RepopCap = { roles: ["hunter-medium"], limit: 5 };
const HH: RepopCap = { roles: ["hunter-heavy"], limit: 3 };

/**
 * The 30 gates of `systemWillRepopulate` (`oolite-populator.js:1027-1307`):
 * 15 incoming, 14 outgoing and the shuttle; 20 of them capped under 11
 * distinct caps. The recorder checks every line against the pinned script.
 */
export const REPOP_GATES: readonly RepopGate[] = [
  gate({
    line: 1038,
    direction: "incoming",
    rateKey: "traderFreighters",
    builders: ["_addFreighter"],
  }),
  gate({
    line: 1043,
    direction: "incoming",
    rateKey: "traderCouriers",
    builders: ["_addCourierShort", "_addCourierLong"],
    subBranch: { line: 1046, threshold: 0.5 },
  }),
  gate({
    line: 1055,
    direction: "incoming",
    rateKey: "traderSmugglers",
    builders: ["_addSmuggler"],
  }),
  gate({
    line: 1062,
    direction: "incoming",
    rateKey: "pirateLightPacks",
    builders: ["_addLightPirateRemote"],
    cap: PLF,
  }),
  gate({
    line: 1070,
    direction: "incoming",
    rateKey: "pirateLightPacksReturn",
    builders: ["_addLightPirateReturn"],
    cap: PLF,
  }),
  gate({
    line: 1078,
    direction: "incoming",
    rateKey: "pirateMediumPacks",
    builders: ["_addMediumPirateRemote"],
    cap: PMF,
  }),
  gate({
    line: 1086,
    direction: "incoming",
    rateKey: "pirateMediumPacksReturn",
    builders: ["_addMediumPirateReturn"],
    cap: PMF,
  }),
  gate({
    line: 1094,
    direction: "incoming",
    rateKey: "pirateHeavyPacks",
    builders: ["_addHeavyPirateRemote"],
    cap: PHF,
  }),
  gate({
    line: 1102,
    direction: "incoming",
    rateKey: "pirateHeavyPacksReturn",
    builders: ["_addHeavyPirateReturn"],
    cap: PHF,
  }),
  gate({
    line: 1112,
    direction: "incoming",
    rateKey: "hunterMediumPacks",
    builders: ["_addMediumHunterRemote"],
    cap: HM_IN,
  }),
  gate({
    line: 1120,
    direction: "incoming",
    rateKey: "hunterMediumPacksReturn",
    builders: ["_addMediumHunterReturn"],
    cap: HM_IN,
  }),
  gate({
    line: 1128,
    direction: "incoming",
    rateKey: "hunterHeavyPacks",
    builders: ["_addHeavyHunterRemote"],
    cap: HH,
  }),
  gate({
    line: 1136,
    direction: "incoming",
    rateKey: "hunterHeavyPacksReturn",
    builders: ["_addHeavyHunterReturn"],
    cap: HH,
  }),
  gate({
    line: 1146,
    direction: "incoming",
    rateKey: "thargoidScouts",
    builders: ["_addThargoidScout"],
  }),
  gate({
    line: 1151,
    direction: "incoming",
    rateKey: "thargoidStrikes",
    builders: ["_addThargoidStrike"],
  }),
  gate({
    line: 1160,
    direction: "outgoing",
    rateKey: "traderFreighters",
    builders: ["_addFreighter"],
  }),
  gate({
    line: 1165,
    direction: "outgoing",
    rateKey: "traderCouriers",
    builders: ["_addCourierShort", "_addCourierLong"],
    subBranch: { line: 1168, threshold: 0.5 },
  }),
  gate({
    line: 1177,
    direction: "outgoing",
    rateKey: "traderSmugglers",
    builders: ["_addSmuggler"],
  }),
  gate({
    line: 1184,
    direction: "outgoing",
    rateKey: "pirateIndependents",
    builders: ["_addIndependentPirate"],
    cap: { roles: ["pirate"], limit: 40 },
  }),
  gate({
    line: 1192,
    direction: "outgoing",
    rateKey: "pirateLightPacks",
    builders: ["_addLightPirateLocal", "_addLightPirateOutbound"],
    cap: PLF,
    subBranch: { line: 1197, threshold: 0.83 },
  }),
  gate({
    line: 1207,
    direction: "outgoing",
    rateKey: "pirateMediumPacks",
    builders: ["_addMediumPirateLocal", "_addMediumPirateOutbound"],
    cap: PMF,
    subBranch: { line: 1212, threshold: 0.5 },
  }),
  gate({
    line: 1222,
    direction: "outgoing",
    rateKey: "pirateHeavyPacks",
    builders: ["_addHeavyPirateLocal", "_addHeavyPirateOutbound"],
    cap: PHF,
    subBranch: { line: 1227, threshold: 0.5 },
  }),
  gate({
    line: 1237,
    direction: "outgoing",
    rateKey: "pirateAegisRaiders",
    builders: ["_addAegisRaiders"],
  }),
  gate({
    line: 1243,
    direction: "outgoing",
    rateKey: "hunterLightPacks",
    builders: ["_addLightHunter"],
    cap: { roles: ["hunter"], limit: 30 },
  }),
  gate({
    line: 1251,
    direction: "outgoing",
    rateKey: "hunterMediumPacks",
    builders: ["_addMediumHunterOutbound"],
    cap: { roles: ["hunter-medium"], limit: 6 },
  }),
  gate({
    line: 1260,
    direction: "outgoing",
    rateKey: "hunterHeavyPacks",
    builders: ["_addHeavyHunterOutbound"],
    cap: HH,
  }),
  gate({
    line: 1271,
    direction: "outgoing",
    rateKey: "assassins",
    builders: ["_addAssassin"],
    cap: { roles: ["assassin-medium", "assassin-heavy"], limit: 30 },
  }),
  gate({
    line: 1281,
    direction: "outgoing",
    rateKey: "policePacks",
    builders: ["_addPolicePatrol"],
    cap: { roles: ["police"], limit: 30 },
  }),
  gate({
    line: 1289,
    direction: "outgoing",
    rateKey: "policeInterceptors",
    builders: ["_addInterceptors"],
    cap: { roles: ["police-witchpoint-patrol"], limit: 30 },
  }),
  gate({
    line: 1299,
    direction: "generic",
    rateKey: null,
    builders: ["launchShuttle"],
  }),
];

const SystemId = z.string().regex(/^g[0-7]-s\d{1,3}$/);
const Line = z.number().int().min(1);
const Occurrence = z.number().int().min(0);
/** A draw as `Math.random()` returns it: a finite double in [0, 1). */
const DrawValue = z.number().min(0).lt(1);
const Count = z.number().int().min(0);
/** Base counts per primary role. */
const Counts = z.record(z.string().min(1), Count);

/** A rate: the script's raw double, `+Infinity` and `NaN` included. */
const Rate = z.custom<number>(
  (value) => typeof value === "number" && !(value < 0),
  "a rate is a non-negative number, +Infinity or NaN",
);

const Vec = z.strictObject({ x: z.number(), y: z.number(), z: z.number() });

export const RepopHeaderSchema = z.strictObject({
  oolitePin: z.literal(POPULATION_OOLITE_PIN),
  scriptFile: z.literal(POPULATION_SCRIPT_FILE),
  scriptSha256: z.string().regex(/^[0-9a-f]{64}$/),
  system: SystemId,
  galaxy: z.number().int().min(0).max(7),
  systemIndex: z.number().int().min(0).max(255),
  seed: z.number().int().min(0),
});
export type RepopHeader = z.infer<typeof RepopHeaderSchema>;

export const RepopRatesSchema = z.strictObject({
  incoming: z.strictObject({
    traderFreighters: Rate,
    traderCouriers: Rate,
    traderSmugglers: Rate,
    pirateLightPacks: Rate,
    pirateMediumPacks: Rate,
    pirateHeavyPacks: Rate,
    pirateLightPacksReturn: Rate,
    pirateMediumPacksReturn: Rate,
    pirateHeavyPacksReturn: Rate,
    hunterMediumPacksReturn: Rate,
    hunterHeavyPacksReturn: Rate,
    hunterMediumPacks: Rate,
    hunterHeavyPacks: Rate,
    thargoidScouts: Rate,
    thargoidStrikes: Rate,
  } satisfies Record<RepopIncomingKey, typeof Rate>),
  outgoing: z.strictObject({
    traderFreighters: Rate,
    traderCouriers: Rate,
    traderSmugglers: Rate,
    pirateAegisRaiders: Rate,
    pirateIndependents: Rate,
    pirateLightPacks: Rate,
    pirateMediumPacks: Rate,
    pirateHeavyPacks: Rate,
    hunterLightPacks: Rate,
    hunterMediumPacks: Rate,
    hunterHeavyPacks: Rate,
    policePacks: Rate,
    policeInterceptors: Rate,
    assassins: Rate,
  } satisfies Record<RepopOutgoingKey, typeof Rate>),
});
export type RepopRates = z.infer<typeof RepopRatesSchema>;

export const RepopEventSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("draw"),
    line: Line,
    occurrence: Occurrence,
    value: DrawValue,
    selector: z.enum(REPOP_SELECTORS).nullable(),
  }),
  z.strictObject({ kind: z.literal("sunskim"), value: DrawValue }),
  z.strictObject({
    kind: z.literal("cap"),
    role: z.string().min(1),
    count: Count,
  }),
  z.strictObject({
    kind: z.literal("build"),
    builder: z.enum(REPOP_BUILDERS),
    place: z.enum(REPOP_PLACES),
    position: Vec,
    numbers: z.array(z.number()),
    cut: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("launch"),
    role: z.string().min(1),
    sunskim: z.boolean(),
  }),
]);
export type RepopEvent = z.infer<typeof RepopEventSchema>;

export const RepopRollSchema = z.strictObject({
  events: z.array(RepopEventSchema),
});
export type RepopRoll = z.infer<typeof RepopRollSchema>;

/** One system's two rate tables and its seeded rolls. */
export const RepopSystemFixtureSchema = z.strictObject({
  kind: z.literal("system"),
  header: RepopHeaderSchema,
  rates: RepopRatesSchema,
  /** Base counts per role added to every cap read (empty when committed). */
  counts: Counts,
  rolls: z.array(RepopRollSchema).min(1),
});
export type RepopSystemFixture = z.infer<typeof RepopSystemFixtureSchema>;

/** A crafted draw: the value of the nth `Math.random()` of a line in the roll. */
export const RepopSlotSchema = z.strictObject({
  line: Line,
  occurrence: Occurrence,
  value: DrawValue,
});
export type RepopSlot = z.infer<typeof RepopSlotSchema>;

export const REPOP_EDGE_KINDS = [
  "cap",
  "sub-branch",
  "aegis",
  "shared-cap",
  "sunskim",
] as const;
export type RepopEdgeKind = (typeof REPOP_EDGE_KINDS)[number];

/** One crafted roll of an edge case. */
export const RepopProbeSchema = z.strictObject({
  label: z.string().min(1),
  counts: Counts,
  slots: z.array(RepopSlotSchema),
  /** The station's native-sunskim draw; the seeded stream when null. */
  sunskimDraw: DrawValue.nullable(),
  events: z.array(RepopEventSchema),
});
export type RepopProbe = z.infer<typeof RepopProbeSchema>;

/**
 * A cap, sub-branch, Aegis, shared-cap or sunskim edge: the system's own rate
 * tables (equal to its system fixture's: same system, same seed) and crafted
 * single rolls in which every script draw no slot names is
 * {@link REPOP_FIXED_DRAW}.
 */
export const RepopEdgeFixtureSchema = z.strictObject({
  kind: z.literal("edge"),
  header: RepopHeaderSchema,
  rates: RepopRatesSchema,
  edge: z.strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    kind: z.enum(REPOP_EDGE_KINDS),
    /** The gate lines the case moves. */
    gates: z.array(Line).min(1),
    site: z.string().min(1),
    note: z.string().min(1),
    fixedDraw: z.literal(REPOP_FIXED_DRAW),
  }),
  probes: z.array(RepopProbeSchema).min(1),
});
export type RepopEdgeFixture = z.infer<typeof RepopEdgeFixtureSchema>;

export const RepopFixtureSchema = z.discriminatedUnion("kind", [
  RepopSystemFixtureSchema,
  RepopEdgeFixtureSchema,
]);
export type RepopFixture = z.infer<typeof RepopFixtureSchema>;
