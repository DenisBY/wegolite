// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The 30 gates of Oolite's repopulator and the decision of each (Phase 26,
 * WORLD-19): `systemWillRepopulate` (`Resources/Scripts/oolite-populator.js:
 * 1027-1307`), 15 incoming gates, 14 outgoing gates and the shuttle, in script
 * order (FIDELITY E-389).
 *
 * Each gate is decided as the script decides it, and nothing is evaluated
 * early:
 *
 * 1. its Bernoulli draw, strict: `draw < rate` (a draw equal to the rate does
 *    not fire, a rate of 0 never fires, an infinite rate always fires, a NaN
 *    rate never fires);
 * 2. only if it passed, its cap: the live counts of the cap's primary roles,
 *    summed, refused at the limit and above (`countShipsWithPrimaryRole`);
 * 3. only inside the cap, its sub-branch draw, strict (`< 0.83`, `< 0.5`).
 *
 * The eleven caps are ported as written (D-01), those of cut gates included.
 * The launch place of a gate is where its ships enter: the witchpoint (the
 * incoming gates), the main station (`_tradeStation`, `_hunterLaunch` and
 * `_policeLaunch` always answer it in Wegolite, the only station), the main
 * planet (`_pirateLaunch` with no pirate or chaotic station, and the Aegis
 * raiders, `:1962`) or the triangle (the Thargoids, cut). The selectors'
 * draws are not taken (FIDELITY E-388).
 *
 * The module is pure: `rollGate` and `rollGates` take the rates, the census
 * and the draws as arguments and change nothing. The world step (plan 26-08)
 * calls `rollGate` gate by gate, so the census between gates sees the ships a
 * gate before it added; the census counts live ships by primary role only,
 * not ships still in a launch queue, as Oolite counts only ships in the
 * universe. `rollGates` is the same loop over the whole table, the form the
 * oracle replay feeds Oolite's recorded draws and counts through.
 */

import type {
  RepopulatorIncomingKey,
  RepopulatorOutgoingKey,
  RepopulatorRates,
} from "./plan.js";
import { REPOP_SLOT_BRANCH, REPOP_SLOT_GATE } from "./repop-streams.js";

/** Every builder `systemWillRepopulate` calls directly, by its Oolite name. */
export type RepopBuilderId =
  | "_addFreighter"
  | "_addCourierShort"
  | "_addCourierLong"
  | "_addSmuggler"
  | "_addLightPirateRemote"
  | "_addLightPirateReturn"
  | "_addMediumPirateRemote"
  | "_addMediumPirateReturn"
  | "_addHeavyPirateRemote"
  | "_addHeavyPirateReturn"
  | "_addMediumHunterRemote"
  | "_addMediumHunterReturn"
  | "_addHeavyHunterRemote"
  | "_addHeavyHunterReturn"
  | "_addThargoidScout"
  | "_addThargoidStrike"
  | "_addIndependentPirate"
  | "_addLightPirateLocal"
  | "_addLightPirateOutbound"
  | "_addMediumPirateLocal"
  | "_addMediumPirateOutbound"
  | "_addHeavyPirateLocal"
  | "_addHeavyPirateOutbound"
  | "_addAegisRaiders"
  | "_addLightHunter"
  | "_addMediumHunterOutbound"
  | "_addHeavyHunterOutbound"
  | "_addAssassin"
  | "_addPolicePatrol"
  | "_addInterceptors"
  | "launchShuttle";

/** Where a gate's ships enter the system. */
export type RepopPlace = "wormhole" | "station" | "planet" | "triangle";

/** The rate a gate compares its draw with. */
export type RepopRateRef =
  | { readonly direction: "incoming"; readonly key: RepopulatorIncomingKey }
  | { readonly direction: "outgoing"; readonly key: RepopulatorOutgoingKey }
  | { readonly direction: "generic"; readonly key: "shuttle" };

/** A cap: the primary roles whose live counts are summed, refused at `limit`. */
export interface RepopCap {
  readonly roles: readonly string[];
  readonly limit: number;
}

/** The builder a gate calls: one, or one of two by a strict sub-branch draw. */
export type RepopCall =
  | { readonly kind: "single"; readonly builder: RepopBuilderId }
  | {
      readonly kind: "branch";
      /** The script line of the sub-branch draw. */
      readonly line: number;
      readonly threshold: number;
      /** Called when the draw is below the threshold. */
      readonly below: RepopBuilderId;
      readonly otherwise: RepopBuilderId;
    };

/** Ported, or cut with the FIDELITY row that records the cut class. */
export type RepopGateStatus =
  | { readonly kind: "port" }
  | { readonly kind: "cut"; readonly fidelity: string };

/** One gate of `systemWillRepopulate`. */
export interface RepopulatorGate {
  /** The gate's index in {@link REPOPULATOR_GATES}; the stream key. */
  readonly ordinal: number;
  /** The script line of the gate's Bernoulli draw. */
  readonly line: number;
  readonly rate: RepopRateRef;
  readonly cap: RepopCap | null;
  readonly call: RepopCall;
  readonly place: RepopPlace;
  readonly status: RepopGateStatus;
}

const PORT: RepopGateStatus = Object.freeze({ kind: "port" });
/** The medium and heavy hunters, Thargoids and assassins (E-203, WORLD-08b, D-09). */
const CUT_CLASS: RepopGateStatus = Object.freeze({
  kind: "cut",
  fidelity: "E-203",
});
/** The shuttle (WORLD-08b). */
const CUT_SHUTTLE: RepopGateStatus = Object.freeze({
  kind: "cut",
  fidelity: "E-390",
});

function cap(roles: readonly string[], limit: number): RepopCap {
  return Object.freeze({ roles: Object.freeze([...roles]), limit });
}

const PIRATE_LIGHT = cap(["pirate-light-freighter"], 6);
const PIRATE_MEDIUM = cap(["pirate-medium-freighter"], 4);
const PIRATE_HEAVY = cap(["pirate-heavy-freighter"], 2);
const HUNTER_MEDIUM_IN = cap(["hunter-medium"], 5);
const HUNTER_HEAVY = cap(["hunter-heavy"], 3);

function single(builder: RepopBuilderId): RepopCall {
  return Object.freeze({ kind: "single", builder });
}

function branch(
  line: number,
  threshold: number,
  below: RepopBuilderId,
  otherwise: RepopBuilderId,
): RepopCall {
  return Object.freeze({ kind: "branch", line, threshold, below, otherwise });
}

function incoming(key: RepopulatorIncomingKey): RepopRateRef {
  return Object.freeze({ direction: "incoming", key });
}

function outgoing(key: RepopulatorOutgoingKey): RepopRateRef {
  return Object.freeze({ direction: "outgoing", key });
}

type GateSpec = Omit<RepopulatorGate, "ordinal">;

const SPECS: readonly GateSpec[] = [
  // incoming traders (:1037-1059)
  {
    line: 1038,
    rate: incoming("traderFreighters"),
    cap: null,
    call: single("_addFreighter"),
    place: "wormhole",
    status: PORT,
  },
  {
    line: 1043,
    rate: incoming("traderCouriers"),
    cap: null,
    call: branch(1046, 0.5, "_addCourierShort", "_addCourierLong"),
    place: "wormhole",
    status: PORT,
  },
  {
    line: 1055,
    rate: incoming("traderSmugglers"),
    cap: null,
    call: single("_addSmuggler"),
    place: "wormhole",
    status: PORT,
  },
  // incoming pirates (:1061-1109)
  {
    line: 1062,
    rate: incoming("pirateLightPacks"),
    cap: PIRATE_LIGHT,
    call: single("_addLightPirateRemote"),
    place: "wormhole",
    status: PORT,
  },
  {
    line: 1070,
    rate: incoming("pirateLightPacksReturn"),
    cap: PIRATE_LIGHT,
    call: single("_addLightPirateReturn"),
    place: "wormhole",
    status: PORT,
  },
  {
    line: 1078,
    rate: incoming("pirateMediumPacks"),
    cap: PIRATE_MEDIUM,
    call: single("_addMediumPirateRemote"),
    place: "wormhole",
    status: PORT,
  },
  {
    line: 1086,
    rate: incoming("pirateMediumPacksReturn"),
    cap: PIRATE_MEDIUM,
    call: single("_addMediumPirateReturn"),
    place: "wormhole",
    status: PORT,
  },
  {
    line: 1094,
    rate: incoming("pirateHeavyPacks"),
    cap: PIRATE_HEAVY,
    call: single("_addHeavyPirateRemote"),
    place: "wormhole",
    status: PORT,
  },
  {
    line: 1102,
    rate: incoming("pirateHeavyPacksReturn"),
    cap: PIRATE_HEAVY,
    call: single("_addHeavyPirateReturn"),
    place: "wormhole",
    status: PORT,
  },
  // incoming hunters (:1111-1143), cut
  {
    line: 1112,
    rate: incoming("hunterMediumPacks"),
    cap: HUNTER_MEDIUM_IN,
    call: single("_addMediumHunterRemote"),
    place: "wormhole",
    status: CUT_CLASS,
  },
  {
    line: 1120,
    rate: incoming("hunterMediumPacksReturn"),
    cap: HUNTER_MEDIUM_IN,
    call: single("_addMediumHunterReturn"),
    place: "wormhole",
    status: CUT_CLASS,
  },
  {
    line: 1128,
    rate: incoming("hunterHeavyPacks"),
    cap: HUNTER_HEAVY,
    call: single("_addHeavyHunterRemote"),
    place: "wormhole",
    status: CUT_CLASS,
  },
  {
    line: 1136,
    rate: incoming("hunterHeavyPacksReturn"),
    cap: HUNTER_HEAVY,
    call: single("_addHeavyHunterReturn"),
    place: "wormhole",
    status: CUT_CLASS,
  },
  // Thargoids (:1145-1155), cut
  {
    line: 1146,
    rate: incoming("thargoidScouts"),
    cap: null,
    call: single("_addThargoidScout"),
    place: "triangle",
    status: CUT_CLASS,
  },
  {
    line: 1151,
    rate: incoming("thargoidStrikes"),
    cap: null,
    call: single("_addThargoidStrike"),
    place: "triangle",
    status: CUT_CLASS,
  },
  // outgoing traders (:1159-1181)
  {
    line: 1160,
    rate: outgoing("traderFreighters"),
    cap: null,
    call: single("_addFreighter"),
    place: "station",
    status: PORT,
  },
  {
    line: 1165,
    rate: outgoing("traderCouriers"),
    cap: null,
    call: branch(1168, 0.5, "_addCourierShort", "_addCourierLong"),
    place: "station",
    status: PORT,
  },
  {
    line: 1177,
    rate: outgoing("traderSmugglers"),
    cap: null,
    call: single("_addSmuggler"),
    place: "station",
    status: PORT,
  },
  // outgoing pirates (:1183-1240)
  {
    line: 1184,
    rate: outgoing("pirateIndependents"),
    cap: cap(["pirate"], 40),
    call: single("_addIndependentPirate"),
    place: "planet",
    status: PORT,
  },
  {
    line: 1192,
    rate: outgoing("pirateLightPacks"),
    cap: PIRATE_LIGHT,
    call: branch(1197, 0.83, "_addLightPirateLocal", "_addLightPirateOutbound"),
    place: "planet",
    status: PORT,
  },
  {
    line: 1207,
    rate: outgoing("pirateMediumPacks"),
    cap: PIRATE_MEDIUM,
    call: branch(
      1212,
      0.5,
      "_addMediumPirateLocal",
      "_addMediumPirateOutbound",
    ),
    place: "planet",
    status: PORT,
  },
  {
    line: 1222,
    rate: outgoing("pirateHeavyPacks"),
    cap: PIRATE_HEAVY,
    call: branch(1227, 0.5, "_addHeavyPirateLocal", "_addHeavyPirateOutbound"),
    place: "planet",
    status: PORT,
  },
  {
    line: 1237,
    rate: outgoing("pirateAegisRaiders"),
    cap: null,
    call: single("_addAegisRaiders"),
    place: "planet",
    status: PORT,
  },
  // outgoing hunters (:1242-1268); medium and heavy cut
  {
    line: 1243,
    rate: outgoing("hunterLightPacks"),
    cap: cap(["hunter"], 30),
    call: single("_addLightHunter"),
    place: "station",
    status: PORT,
  },
  {
    line: 1251,
    rate: outgoing("hunterMediumPacks"),
    cap: cap(["hunter-medium"], 6),
    call: single("_addMediumHunterOutbound"),
    place: "station",
    status: CUT_CLASS,
  },
  {
    line: 1260,
    rate: outgoing("hunterHeavyPacks"),
    cap: HUNTER_HEAVY,
    call: single("_addHeavyHunterOutbound"),
    place: "station",
    status: CUT_CLASS,
  },
  // assassins (:1270-1278), cut
  {
    line: 1271,
    rate: outgoing("assassins"),
    cap: cap(["assassin-medium", "assassin-heavy"], 30),
    call: single("_addAssassin"),
    place: "station",
    status: CUT_CLASS,
  },
  // police (:1280-1296)
  {
    line: 1281,
    rate: outgoing("policePacks"),
    cap: cap(["police"], 30),
    call: single("_addPolicePatrol"),
    place: "station",
    status: PORT,
  },
  {
    line: 1289,
    rate: outgoing("policeInterceptors"),
    cap: cap(["police-witchpoint-patrol"], 30),
    call: single("_addInterceptors"),
    place: "station",
    status: PORT,
  },
  // generic traffic: the shuttle (:1298-1305), cut
  {
    line: 1299,
    rate: Object.freeze({ direction: "generic", key: "shuttle" }),
    cap: null,
    call: single("launchShuttle"),
    place: "station",
    status: CUT_SHUTTLE,
  },
];

/**
 * The 30 gates in script order, frozen. The ordinal is the stream key of the
 * gate's draws (`repop-streams.ts`), so the table is append-only.
 */
export const REPOPULATOR_GATES: readonly RepopulatorGate[] = Object.freeze(
  SPECS.map((spec, ordinal) => Object.freeze({ ordinal, ...spec })),
);

/** The live ships whose primary role is `role` (the caller's census). */
export type CountRole = (role: string) => number;

/** The draw of slot `slot` of gate `gate` in this roll, in `[0, 1)`. */
export type GateDrawSource = (gate: number, slot: number) => number;

/** What one gate decided in a roll. */
export type GateOutcome =
  | { readonly kind: "missed"; readonly gate: number }
  | { readonly kind: "capped"; readonly gate: number }
  | {
      readonly kind: "fired";
      readonly gate: number;
      readonly builder: RepopBuilderId;
      readonly place: RepopPlace;
      readonly status: RepopGateStatus;
    };

/**
 * The builder a gate that fires calls: its own, or one of two by its strict
 * sub-branch draw.
 */
export function builderOfGate(
  gate: RepopulatorGate,
  draw: GateDrawSource,
): RepopBuilderId {
  const call = gate.call;
  if (call.kind === "single") return call.builder;
  return draw(gate.ordinal, REPOP_SLOT_BRANCH) < call.threshold
    ? call.below
    : call.otherwise;
}

function rateOf(ref: RepopRateRef, rates: RepopulatorRates): number {
  switch (ref.direction) {
    case "incoming":
      return rates.incoming[ref.key];
    case "outgoing":
      return rates.outgoing[ref.key];
    case "generic":
      return rates.shuttle;
    default: {
      const exhaustive: never = ref;
      return exhaustive;
    }
  }
}

/**
 * The decision of one gate: its draw against its rate, then its cap through
 * `countRole`, then its sub-branch draw, each taken only when the one before
 * let the gate through. A cut gate that fires reports its builder and place
 * with its cut status; the caller spawns nothing for it.
 */
export function rollGate(
  gate: RepopulatorGate,
  rates: RepopulatorRates,
  countRole: CountRole,
  draw: GateDrawSource,
): GateOutcome {
  if (!(draw(gate.ordinal, REPOP_SLOT_GATE) < rateOf(gate.rate, rates))) {
    return { kind: "missed", gate: gate.ordinal };
  }
  if (gate.cap !== null) {
    let count = 0;
    for (const role of gate.cap.roles) {
      count += countRole(role);
    }
    if (!(count < gate.cap.limit)) {
      return { kind: "capped", gate: gate.ordinal };
    }
  }
  return {
    kind: "fired",
    gate: gate.ordinal,
    builder: builderOfGate(gate, draw),
    place: gate.place,
    status: gate.status,
  };
}

/**
 * Every gate of one roll in script order: {@link rollGate} over
 * {@link REPOPULATOR_GATES}. The census is read as the caller answers it at
 * each gate.
 */
export function rollGates(
  rates: RepopulatorRates,
  countRole: CountRole,
  draw: GateDrawSource,
): readonly GateOutcome[] {
  return REPOPULATOR_GATES.map((gate) =>
    rollGate(gate, rates, countRole, draw),
  );
}
