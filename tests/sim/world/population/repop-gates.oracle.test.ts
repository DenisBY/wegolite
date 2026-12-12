// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The gate replay of the repopulator (Phase 26, plan 26-05, WORLD-19).
 *
 * The oracle is Oolite's own `systemWillRepopulate` (`oolite-populator.js:
 * 1027-1307`, pin 7437f22), recorded by plan 26-02: ten seeded rolls of every
 * frozen system and 28 crafted cap, sub-branch, Aegis, shared-cap and sunskim
 * edges. Each roll is the ordered list of the script's draws (by line and
 * occurrence), cap reads and depth-0 builder calls.
 *
 * The port's `rollGates` is fed the recorded rate tables (rate equality is the
 * rate replay's check; the recorded assassin rate differs from Wegolite's mean
 * by design), the recorded draws by (gate, slot) and the recorded cap counts,
 * and must decide the same gates, caps, sub-branches and launch places, in
 * Oolite's order. A draw maps to a (gate, slot) only by a gate or sub-branch
 * line of `systemWillRepopulate`; the draws a launch-place selector took
 * (tagged with its name) and the station's sunskim draw are skipped, and
 * builder-internal and placement draws carry their own lines, so the replay
 * resynchronises on the next gate line instead of counting draws (26-02's
 * draw rule). Every recorded gate draw, sub-branch draw and cap read must be
 * asked for, and nothing else: a sub-branch draw requested at a cap, or a cap
 * read before its gate passed, throws.
 */

import { describe, expect, it } from "vitest";

import {
  repopulatorRates,
  type RepopulatorRates,
} from "../../../../src/sim/world/population/plan.js";
import {
  REPOPULATOR_GATES,
  rollGate,
  rollGates,
  type GateOutcome,
  type RepopulatorGate,
} from "../../../../src/sim/world/population/repop-table.js";
import { REPOP_GATE_COUNT } from "../../../../src/sim/world/population/repop-streams.js";
import {
  factsFromFixture,
  loadPopulationFixture,
} from "../../../helpers/population-fixtures.js";
import {
  loadRepopEdgeFixtures,
  loadRepopSystemFixtures,
} from "../../../helpers/repop-fixtures.js";
import {
  REPOP_GATES,
  type RepopEvent,
  type RepopRates,
} from "../../../oracles/population/repop-schema.js";

const SYSTEMS = loadRepopSystemFixtures();
const EDGES = loadRepopEdgeFixtures();

describe("REPOPULATOR_GATES", () => {
  it("should hold Oolite's 30 gates in script order, as the recorder checked them against the script", () => {
    // Arrange
    const recorded = REPOP_GATES.map((gate) => ({
      line: gate.line,
      direction: gate.direction,
      rateKey: gate.rateKey,
      cap: gate.cap,
      branch: gate.subBranch,
      builders: gate.builders,
    }));

    // Act
    const ported = REPOPULATOR_GATES.map((gate) => ({
      line: gate.line,
      direction: gate.rate.direction,
      rateKey: gate.rate.direction === "generic" ? null : gate.rate.key,
      cap: gate.cap,
      branch:
        gate.call.kind === "branch"
          ? { line: gate.call.line, threshold: gate.call.threshold }
          : null,
      builders:
        gate.call.kind === "branch"
          ? [gate.call.below, gate.call.otherwise]
          : [gate.call.builder],
    }));

    // Assert
    expect(ported).toEqual(recorded);
    expect(REPOPULATOR_GATES.map((gate) => gate.ordinal)).toEqual(
      REPOPULATOR_GATES.map((_, index) => index),
    );
  });

  it("should have as many gates as the snapshot's bound on a queued launch's gate", () => {
    // The parser and the sanitizer bound a queued traffic launch's gate by
    // REPOP_GATE_COUNT, a literal: a gate appended to the table needs it too.
    expect(REPOPULATOR_GATES).toHaveLength(REPOP_GATE_COUNT);
  });

  it("should cut exactly the medium and heavy hunters, the Thargoids, the assassins and the shuttle", () => {
    // Act
    const cut = REPOPULATOR_GATES.filter((gate) => gate.status.kind === "cut");

    // Assert
    expect(cut.map((gate) => gate.line)).toEqual([
      1112, 1120, 1128, 1136, 1146, 1151, 1251, 1260, 1271, 1299,
    ]);
  });
});

describe("rollGate", () => {
  const freighters = gateAt(1038);
  const lightPacksOut = gateAt(1192);

  it("should not fire on a draw equal to the rate (strict, as the script)", () => {
    // Arrange
    const rates = ratesWith({ incoming: { traderFreighters: 0.25 } });

    // Act
    const outcome = rollGate(freighters, rates, noCount, fixedDraws(0.25));

    // Assert
    expect(outcome.kind).toBe("missed");
  });

  it("should fire on a draw just below the rate", () => {
    // Arrange
    const rates = ratesWith({ incoming: { traderFreighters: 0.25 } });

    // Act
    const outcome = rollGate(freighters, rates, noCount, fixedDraws(0.2499));

    // Assert
    expect(outcome).toMatchObject({
      kind: "fired",
      builder: "_addFreighter",
      place: "wormhole",
    });
  });

  it("should never fire at a rate of 0 and always fire at an infinite rate", () => {
    // Arrange
    const zero = ratesWith({ incoming: { traderFreighters: 0 } });
    const infinite = ratesWith({
      incoming: { traderFreighters: Number.POSITIVE_INFINITY },
    });

    // Act / Assert
    expect(rollGate(freighters, zero, noCount, fixedDraws(0)).kind).toBe(
      "missed",
    );
    expect(
      rollGate(freighters, infinite, noCount, fixedDraws(0.999999)).kind,
    ).toBe("fired");
  });

  it("should take the sub-branch below its threshold only, strictly", () => {
    // Arrange
    const rates = ratesWith({ outgoing: { pirateLightPacks: 1 } });

    // Act
    const below = rollGate(lightPacksOut, rates, noCount, slots(0, 0.8299));
    const at = rollGate(lightPacksOut, rates, noCount, slots(0, 0.83));

    // Assert
    expect(below).toMatchObject({ builder: "_addLightPirateLocal" });
    expect(at).toMatchObject({ builder: "_addLightPirateOutbound" });
  });

  it("should read the cap only after the gate's draw passed, and draw no sub-branch at the cap", () => {
    // Arrange
    const rates = ratesWith({ outgoing: { pirateLightPacks: 0.5 } });
    const asked: string[] = [];
    const countAt = (count: number) => (role: string) => {
      asked.push(role);
      return count;
    };

    // Act
    const missed = rollGate(lightPacksOut, rates, countAt(0), slots(0.6));
    const capped = rollGate(lightPacksOut, rates, countAt(6), slots(0.1));
    const below = rollGate(lightPacksOut, rates, countAt(5), slots(0.1, 0.9));

    // Assert
    expect(missed.kind).toBe("missed");
    expect(capped.kind).toBe("capped");
    expect(below).toMatchObject({ kind: "fired" });
    expect(asked).toEqual(["pirate-light-freighter", "pirate-light-freighter"]);
  });

  it("should sum the assassins' two role counts against one cap", () => {
    // Arrange
    const assassins = gateAt(1271);
    const rates = ratesWith({ outgoing: { assassins: 1 } });
    const counts: Readonly<Record<string, number>> = {
      "assassin-medium": 15,
      "assassin-heavy": 15,
    };

    // Act
    const outcome = rollGate(
      assassins,
      rates,
      (role) => counts[role] ?? 0,
      fixedDraws(0),
    );

    // Assert
    expect(outcome.kind).toBe("capped");
  });
});

describe("rollGates", () => {
  it("should replay every recorded roll of Lave (g0-s7) gate by gate", () => {
    // Arrange
    const fixture = systemFixture("g0-s7");
    const rates = ratesOf("g0-s7", fixture.rates);

    // Act
    const mismatches = fixture.rolls.flatMap((roll, index) =>
      replayRoll(rates, roll.events, `g0-s7 roll ${String(index)}`),
    );

    // Assert
    expect(mismatches).toEqual([]);
  });

  it("should replay every recorded roll of every frozen system", () => {
    // Arrange
    const ids = [...SYSTEMS.keys()];

    // Act
    const mismatches = ids.flatMap((id) => {
      const fixture = systemFixture(id);
      const rates = ratesOf(id, fixture.rates);
      return fixture.rolls.flatMap((roll, index) =>
        replayRoll(rates, roll.events, `${id} roll ${String(index)}`),
      );
    });

    // Assert
    expect(ids).toHaveLength(35);
    expect(mismatches).toEqual([]);
  });

  it("should replay every edge case: caps, sub-branches, Aegis, the shared cap and the sunskim", () => {
    // Arrange
    const edges = [...EDGES.values()];

    // Act
    const mismatches = edges.flatMap((edge) => {
      const rates = ratesOf(edge.header.system, edge.rates);
      return edge.probes.flatMap((probe) =>
        replayRoll(rates, probe.events, `${edge.edge.id} ${probe.label}`),
      );
    });

    // Assert
    expect(edges).toHaveLength(28);
    expect(mismatches).toEqual([]);
  });

  it("should see every recorded firing kind across the fixtures", () => {
    // Arrange: the replay above can only judge what the fixtures hold.
    const kinds = new Set<string>();
    const rolls = [
      ...[...SYSTEMS.values()].flatMap((f) => f.rolls.map((r) => r.events)),
      ...[...EDGES.values()].flatMap((e) => e.probes.map((p) => p.events)),
    ];

    // Act
    for (const events of rolls) {
      for (const segment of segmentsOf(events)) {
        kinds.add(expectedOf(segment).kind);
      }
    }

    // Assert
    expect([...kinds].sort()).toEqual(["capped", "fired", "missed"]);
  });
});

// Helpers

const GATE_BY_LINE = new Map(
  REPOPULATOR_GATES.map((gate) => [gate.line, gate] as const),
);
const BRANCH_LINES = new Map(
  REPOPULATOR_GATES.flatMap((gate) =>
    gate.call.kind === "branch" ? [[gate.call.line, gate] as const] : [],
  ),
);

function gateAt(line: number): RepopulatorGate {
  const gate = GATE_BY_LINE.get(line);
  if (gate === undefined) {
    throw new Error(`no gate at line ${String(line)}`);
  }
  return gate;
}

function systemFixture(id: string) {
  const fixture = SYSTEMS.get(id);
  if (fixture === undefined) {
    throw new Error(`no repopulator fixture for ${id}`);
  }
  return fixture;
}

/** The recorded rate tables, with the shuttle's inline chance of the system. */
function ratesOf(systemId: string, recorded: RepopRates): RepopulatorRates {
  const facts = factsFromFixture(loadPopulationFixture(`${systemId}-seed1`));
  return {
    incoming: recorded.incoming,
    outgoing: recorded.outgoing,
    shuttle: repopulatorRates(facts).shuttle,
  };
}

/**
 * Recorded rate tables with the given rates replaced: `rollGate` reads only
 * its own gate's rate, so the others may be anything.
 */
function ratesWith(given: {
  readonly incoming?: Partial<RepopulatorRates["incoming"]>;
  readonly outgoing?: Partial<RepopulatorRates["outgoing"]>;
}): RepopulatorRates {
  const base = systemFixture("g0-s7").rates;
  return {
    incoming: { ...base.incoming, ...given.incoming },
    outgoing: { ...base.outgoing, ...given.outgoing },
    shuttle: 0,
  };
}

const noCount = (): number => 0;

function fixedDraws(value: number) {
  return (): number => value;
}

/** Slot 0 then slot 1 of the gate; any further request throws. */
function slots(gateDraw: number, branchDraw?: number) {
  return (_gate: number, slot: number): number => {
    const value = slot === 0 ? gateDraw : branchDraw;
    if (value === undefined) {
      throw new Error(`slot ${String(slot)} was not expected`);
    }
    return value;
  };
}

/** What one gate did in a recorded roll. */
interface Segment {
  readonly gate: RepopulatorGate;
  readonly draws: Map<number, number>;
  readonly caps: { role: string; count: number }[];
  build: { builder: string; place: string } | null;
}

/** The recorded roll cut into one segment per gate, by gate line. */
function segmentsOf(events: readonly RepopEvent[]): Segment[] {
  const segments: Segment[] = [];
  for (const event of events) {
    const current = segments.at(-1);
    switch (event.kind) {
      case "draw": {
        if (event.selector !== null) {
          break; // a launch-place selector's draw: Wegolite takes none
        }
        const gate = GATE_BY_LINE.get(event.line);
        if (gate !== undefined) {
          segments.push({
            gate,
            draws: new Map([[0, event.value]]),
            caps: [],
            build: null,
          });
          break;
        }
        const branchOf = BRANCH_LINES.get(event.line);
        if (branchOf !== undefined) {
          if (current?.gate !== branchOf || current.build !== null) {
            throw new Error(
              `sub-branch line ${String(event.line)} out of place`,
            );
          }
          current.draws.set(1, event.value);
        }
        break; // otherwise a builder-internal or placement draw
      }
      case "cap":
        if (current !== undefined && current.build === null) {
          current.caps.push({ role: event.role, count: event.count });
        }
        break;
      case "build":
        if (current !== undefined && current.build === null) {
          current.build = { builder: event.builder, place: event.place };
        }
        break;
      case "sunskim":
      case "launch":
        break;
      default: {
        const exhaustive: never = event;
        throw new Error(`unknown event ${JSON.stringify(exhaustive)}`);
      }
    }
  }
  return segments;
}

interface Decision {
  readonly gate: number;
  readonly kind: GateOutcome["kind"];
  readonly builder?: string;
  readonly place?: string;
}

function expectedOf(segment: Segment): Decision {
  if (segment.build !== null) {
    return {
      gate: segment.gate.ordinal,
      kind: "fired",
      builder: segment.build.builder,
      place: segment.build.place,
    };
  }
  return {
    gate: segment.gate.ordinal,
    kind: segment.caps.length > 0 ? "capped" : "missed",
  };
}

function decisionOf(outcome: GateOutcome): Decision {
  return outcome.kind === "fired"
    ? {
        gate: outcome.gate,
        kind: "fired",
        builder: outcome.builder,
        place: outcome.place,
      }
    : { gate: outcome.gate, kind: outcome.kind };
}

/**
 * Runs `rollGates` on one recorded roll and returns the differences: the
 * decisions, a draw or cap asked for that Oolite did not take, and one Oolite
 * took that the port did not ask for.
 */
function replayRoll(
  rates: RepopulatorRates,
  events: readonly RepopEvent[],
  label: string,
): string[] {
  const segments = segmentsOf(events);
  const byGate = new Map(segments.map((s) => [s.gate.ordinal, s] as const));
  const problems: string[] = [];
  const takenDraws = new Set<string>();
  const takenCaps = new Map<number, number>();
  let currentGate = -1;

  const draw = (gate: number, slot: number): number => {
    const value = byGate.get(gate)?.draws.get(slot);
    if (value === undefined) {
      throw new Error(
        `${label}: gate ${String(gate)} slot ${String(slot)} was not drawn by Oolite`,
      );
    }
    if (slot === 0) {
      currentGate = gate;
    }
    takenDraws.add(`${String(gate)}:${String(slot)}`);
    return value;
  };
  const countRole = (role: string): number => {
    const index = takenCaps.get(currentGate) ?? 0;
    const cap = byGate.get(currentGate)?.caps[index];
    if (cap?.role !== role) {
      throw new Error(
        `${label}: gate ${String(currentGate)} read ${role}, Oolite read ${cap?.role ?? "nothing"}`,
      );
    }
    takenCaps.set(currentGate, index + 1);
    return cap.count;
  };

  const outcomes = rollGates(rates, countRole, draw).map(decisionOf);
  const expected = segments.map(expectedOf);
  if (JSON.stringify(outcomes) !== JSON.stringify(expected)) {
    problems.push(
      `${label}: decisions ${JSON.stringify(outcomes)} != ${JSON.stringify(expected)}`,
    );
  }
  for (const segment of segments) {
    for (const slot of segment.draws.keys()) {
      if (!takenDraws.has(`${String(segment.gate.ordinal)}:${String(slot)}`)) {
        problems.push(
          `${label}: gate ${String(segment.gate.ordinal)} slot ${String(slot)} not asked for`,
        );
      }
    }
    if ((takenCaps.get(segment.gate.ordinal) ?? 0) !== segment.caps.length) {
      problems.push(
        `${label}: gate ${String(segment.gate.ordinal)} cap reads differ`,
      );
    }
  }
  return problems;
}
