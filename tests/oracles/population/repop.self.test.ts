// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-test of the repopulator oracle (Phase 26, plan 26-02): every committed
 * file under `repop-fixtures/` decodes through the strict codec and is pinned
 * to the script digest, and the codec refuses what the contract forbids.
 *
 * Runs without the Oracle tree: it reads only the committed files. The rerun
 * that proves the files are Oolite's own output is
 * `tools/ai-harness/populator-record.test.ts` (needs `OOLITE_SRC`).
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { decodeRepopFixture, encodeRepopFixture } from "./repop-codec.js";
import {
  REPOP_GATES,
  REPOP_INCOMING_KEYS,
  REPOP_OUTGOING_KEYS,
  REPOP_ROLLS,
  REPOP_SELECTOR_LINES,
  REPOP_SELECTORS,
  type RepopEdgeFixture,
  type RepopEvent,
  type RepopFixture,
  type RepopGate,
  type RepopRates,
  type RepopSelector,
  type RepopSystemFixture,
} from "./repop-schema.js";
import { POPULATION_SCRIPT_SHA256 } from "./schema.js";

const DIR = new URL("./repop-fixtures/", import.meta.url);
const POPULATION_DIR = new URL("./fixtures/", import.meta.url);

describe("committed repopulator fixtures", () => {
  it("should hold at least one recorded fixture", () => {
    // Arrange, Act
    const names = fixtureNames();

    // Assert
    expect(names.length).toBeGreaterThan(0);
  });

  it("should decode every file and pin it to the script digest", () => {
    for (const name of fixtureNames()) {
      // Act
      const fixture = readFixture(name);

      // Assert
      expect(fixture.header.scriptSha256, name).toBe(POPULATION_SCRIPT_SHA256);
    }
  });

  it("should write both rate tables in the script's literal key order", () => {
    for (const name of fixtureNames()) {
      // Act
      const rates = readRawRates(name);

      // Assert
      expect(Object.keys(rates.incoming), name).toEqual([
        ...REPOP_INCOMING_KEYS,
      ]);
      expect(Object.keys(rates.outgoing), name).toEqual([
        ...REPOP_OUTGOING_KEYS,
      ]);
    }
  });

  it("should hold exactly the frozen systems' files and the 28 edge files", () => {
    // Arrange
    const frozen = frozenSystemIds();

    // Act
    const names = fixtureNames();

    // Assert
    expect(frozen).toHaveLength(35);
    expect(names).toEqual(
      [
        ...frozen.map((id) => `system-${id}.json`),
        ...edgeFixtures().map((edge) => `edge-${edge.edge.id}.json`),
      ].sort(),
    );
    expect(edgeFixtures()).toHaveLength(28);
  });
});

describe("the system fixtures", () => {
  it("should record ten rolls with no base counts for each system", () => {
    for (const fixture of systemFixtures()) {
      // Assert
      expect(fixture.rolls, fixture.header.system).toHaveLength(REPOP_ROLLS);
      expect(fixture.counts, fixture.header.system).toEqual({});
    }
  });

  it("should keep the isolated g7-s162's outgoing smuggler rate at +Infinity (D-03)", () => {
    // Act
    const fixture = readFixture("system-g7-s162.json");

    // Assert
    expect(fixture.rates.outgoing.traderSmugglers).toBe(Infinity);
  });

  it("should take each gate's draw once per roll, in the script's order", () => {
    for (const fixture of systemFixtures()) {
      for (const roll of fixture.rolls) {
        // Act
        const lines = gateDraws(roll.events).map((draw) => draw.line);

        // Assert
        expect(lines, fixture.header.system).toEqual(
          REPOP_GATES.map((gate) => gate.line),
        );
      }
    }
  });

  it("should tag exactly the draws a launch-place selector takes", () => {
    for (const fixture of [...systemFixtures(), ...edgeFixtures()]) {
      for (const events of eventLists(fixture)) {
        for (const draw of draws(events)) {
          // Assert
          const owner = selectorOfLine(draw.line);
          expect(
            draw.selector,
            `${fixture.header.system}:${String(draw.line)}`,
          ).toBe(owner);
        }
      }
    }
  });
});

describe("the edge fixtures", () => {
  it("should cover every capped gate, every sub-branch and the three single cases once", () => {
    // Act
    const byKind = (kind: string): number[] =>
      edgeFixtures()
        .filter((edge) => edge.edge.kind === kind)
        .flatMap((edge) => edge.edge.gates)
        .sort((a, b) => a - b);

    // Assert
    expect(byKind("cap")).toEqual(
      REPOP_GATES.filter((gate) => gate.cap !== null)
        .map((gate) => gate.line)
        .sort((a, b) => a - b),
    );
    expect(byKind("sub-branch")).toEqual(
      REPOP_GATES.filter((gate) => gate.subBranch !== null)
        .map((gate) => gate.line)
        .sort((a, b) => a - b),
    );
    expect(byKind("aegis")).toEqual([1237]);
    expect(byKind("shared-cap")).toEqual([1062, 1070]);
    expect(byKind("sunskim")).toEqual([1160]);
  });

  it("should carry the rate tables of its system's fixture", () => {
    for (const edge of edgeFixtures()) {
      // Act
      const system = readFixture(`system-${edge.header.system}.json`);

      // Assert
      expect(edge.header.seed, edge.edge.id).toBe(system.header.seed);
      expect(edge.rates, edge.edge.id).toEqual(system.rates);
    }
  });

  it("should build a capped gate at cap - 1 and draw it below its rate", () => {
    for (const { edge, gate, rate } of capEdges()) {
      // Act
      const window = gateWindow(probe(edge, "below-rate-cap-minus-one"), gate);

      // Assert
      expect(window.draw.value, edge.edge.id).toBeLessThan(rate);
      expect(capTotal(window.events, gate), edge.edge.id).toBe(
        (gate.cap?.limit ?? 0) - 1,
      );
      expect(builds(window.events, gate), edge.edge.id).toHaveLength(1);
    }
  });

  it("should refuse a capped gate at its cap without a sub-branch draw", () => {
    for (const { edge, gate } of capEdges()) {
      // Act
      const window = gateWindow(probe(edge, "below-rate-at-cap"), gate);

      // Assert
      expect(capTotal(window.events, gate), edge.edge.id).toBe(gate.cap?.limit);
      expect(builds(window.events, gate), edge.edge.id).toHaveLength(0);
      expect(
        draws(window.events).filter(
          (draw) => draw.line === gate.subBranch?.line,
        ),
        edge.edge.id,
      ).toHaveLength(0);
    }
  });

  it("should not read a capped gate's cap when the draw equals its rate", () => {
    for (const { edge, gate, rate } of capEdges()) {
      // Act
      const window = gateWindow(probe(edge, "at-rate"), gate);

      // Assert
      expect(window.draw.value, edge.edge.id).toBe(rate);
      expect(caps(window.events), edge.edge.id).toHaveLength(0);
      expect(builds(window.events, gate), edge.edge.id).toHaveLength(0);
    }
  });

  it("should take a strict sub-branch's first builder just below its threshold and the second at it", () => {
    for (const edge of edgeFixtures().filter(
      (fixture) => fixture.edge.kind === "sub-branch",
    )) {
      // Arrange
      const gate = gateOf(edge.edge.gates[0]);

      // Act
      const below = gateWindow(probe(edge, "sub-below-threshold"), gate);
      const at = gateWindow(probe(edge, "sub-at-threshold"), gate);

      // Assert
      expect(builds(below.events, gate).map((b) => b.builder)).toEqual([
        gate.builders[0],
      ]);
      expect(builds(at.events, gate).map((b) => b.builder)).toEqual([
        gate.builders[1],
      ]);
    }
  });

  it("should build the uncapped Aegis raiders below their rate and not at it", () => {
    // Arrange
    const edge = edgeFixture("aegis-raiders");
    const gate = gateOf(1237);

    // Act
    const below = gateWindow(probe(edge, "below-rate"), gate);
    const at = gateWindow(probe(edge, "at-rate"), gate);

    // Assert
    expect(caps(below.events)).toHaveLength(0);
    expect(builds(below.events, gate)).toEqual([
      expect.objectContaining({ builder: "_addAegisRaiders", place: "planet" }),
    ]);
    expect(builds(at.events, gate)).toHaveLength(0);
  });

  it("should let only the first of two light pirate gates build at five leaders", () => {
    // Arrange
    const edge = edgeFixture("shared-cap-light-pirates");
    const events = probe(edge, "base-five");

    // Act
    const first = gateWindow(events, gateOf(1062));
    const second = gateWindow(events, gateOf(1070));

    // Assert
    expect(capTotal(first.events, gateOf(1062))).toBe(5);
    expect(builds(first.events, gateOf(1062))).toHaveLength(1);
    expect(capTotal(second.events, gateOf(1070))).toBe(6);
    expect(builds(second.events, gateOf(1070))).toHaveLength(0);
  });

  it("should let both light pirate gates build at four leaders", () => {
    // Arrange
    const events = probe(edgeFixture("shared-cap-light-pirates"), "base-four");

    // Act
    const second = gateWindow(events, gateOf(1070));

    // Assert
    expect(capTotal(second.events, gateOf(1070))).toBe(5);
    expect(builds(second.events, gateOf(1070))).toHaveLength(1);
  });

  it("should launch a sunskim trader just below the native draw's threshold and a plain one at it", () => {
    // Arrange
    const edge = edgeFixture("native-sunskim");

    // Act
    const launches = (label: string): unknown[] =>
      probe(edge, label).filter(
        (event) => event.kind === "launch" && event.role === "trader",
      );

    // Assert
    expect(launches("sunskim-below-threshold")).toEqual([
      { kind: "launch", role: "trader", sunskim: true },
    ]);
    expect(launches("sunskim-at-threshold")).toEqual([
      { kind: "launch", role: "trader", sunskim: false },
    ]);
  });
});

describe("decodeRepopFixture", () => {
  it("should round-trip a +Infinity rate through its tagged form", () => {
    // Arrange
    const fixture = sampleFixture({ outgoingSmugglers: Infinity });

    // Act
    const file: unknown = JSON.parse(
      JSON.stringify(encodeRepopFixture(fixture)),
    );
    const back = decodeRepopFixture(file);

    // Assert
    expect(JSON.stringify(file)).toContain('{"nonFinite":"+Infinity"}');
    expect(back.rates.outgoing.traderSmugglers).toBe(Infinity);
  });

  it("should round-trip a NaN rate through its tagged form", () => {
    // Arrange
    const fixture = sampleFixture({ outgoingSmugglers: Number.NaN });

    // Act
    const back = decodeRepopFixture(
      JSON.parse(JSON.stringify(encodeRepopFixture(fixture))),
    );

    // Assert
    expect(back.rates.outgoing.traderSmugglers).toBeNaN();
  });

  it("should refuse an unknown key", () => {
    // Arrange
    const file = encodedSample();
    file.extra = 1;

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should refuse a missing rate key", () => {
    // Arrange
    const file = encodedSample();
    const rates = file.rates as { incoming: Record<string, unknown> };
    delete rates.incoming.thargoidStrikes;

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should refuse a non-finite rate that is not in its tagged form", () => {
    // Arrange
    const file = encodedSample();
    const rates = file.rates as { outgoing: Record<string, unknown> };
    rates.outgoing.traderSmugglers = Infinity;

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should refuse a builder outside the script's list", () => {
    // Arrange
    const file = encodedSample();
    const rolls = file.rolls as { events: unknown[] }[];
    rolls[0]?.events.push([
      "b",
      "_addHermit",
      "wormhole",
      [1, 2, 3],
      [],
      false,
    ]);

    // Act, Assert
    expect(() => decodeRepopFixture(file)).toThrow();
  });

  it("should accept a builder of the script's list", () => {
    // Arrange
    const file = encodedSample();
    const rolls = file.rolls as { events: unknown[] }[];
    rolls[0]?.events.push([
      "b",
      "_addFreighter",
      "wormhole",
      [1, 2, 3],
      [],
      false,
    ]);

    // Act
    const back = decodeRepopFixture(file);

    // Assert
    expect(back.kind === "system" && back.rolls[0]?.events.at(-1)).toEqual({
      kind: "build",
      builder: "_addFreighter",
      place: "wormhole",
      position: { x: 1, y: 2, z: 3 },
      numbers: [],
      cut: false,
    });
  });
});

// Helpers

function fixtureNames(): string[] {
  return existsSync(DIR)
    ? readdirSync(DIR)
        .filter((name) => name.endsWith(".json"))
        .sort()
    : [];
}

function readFixture(name: string): RepopFixture {
  return decodeRepopFixture(
    JSON.parse(readFileSync(new URL(name, DIR), "utf8")),
  );
}

/** The frozen systems: those of the committed population fixtures. */
function frozenSystemIds(): string[] {
  const ids = new Set<string>();
  for (const name of readdirSync(POPULATION_DIR)) {
    const id = /^(g[0-7]-s\d+)-seed\d+\.json$/.exec(name)?.[1];
    if (id !== undefined) {
      ids.add(id);
    }
  }
  return [...ids];
}

function systemFixtures(): RepopSystemFixture[] {
  return fixtureNames()
    .filter((name) => name.startsWith("system-"))
    .map(readFixture)
    .filter((fixture) => fixture.kind === "system");
}

function edgeFixtures(): RepopEdgeFixture[] {
  return fixtureNames()
    .filter((name) => name.startsWith("edge-"))
    .map(readFixture)
    .filter((fixture) => fixture.kind === "edge");
}

function edgeFixture(id: string): RepopEdgeFixture {
  const found = edgeFixtures().find((edge) => edge.edge.id === id);
  if (found === undefined) {
    throw new Error(`no edge fixture ${id}`);
  }
  return found;
}

function eventLists(fixture: RepopFixture): RepopEvent[][] {
  return fixture.kind === "system"
    ? fixture.rolls.map((roll) => roll.events)
    : fixture.probes.map((probe) => probe.events);
}

function probe(edge: RepopEdgeFixture, label: string): RepopEvent[] {
  const found = edge.probes.find((candidate) => candidate.label === label);
  if (found === undefined) {
    throw new Error(`${edge.edge.id} has no probe ${label}`);
  }
  return found.events;
}

function gateOf(line: number | undefined): RepopGate {
  const found = REPOP_GATES.find((gate) => gate.line === line);
  if (found === undefined) {
    throw new Error(`no gate at line ${String(line)}`);
  }
  return found;
}

type Draw = Extract<RepopEvent, { kind: "draw" }>;
type Build = Extract<RepopEvent, { kind: "build" }>;
type Cap = Extract<RepopEvent, { kind: "cap" }>;

function draws(events: readonly RepopEvent[]): Draw[] {
  return events.filter((event): event is Draw => event.kind === "draw");
}

function caps(events: readonly RepopEvent[]): Cap[] {
  return events.filter((event): event is Cap => event.kind === "cap");
}

const GATE_LINES = new Set(REPOP_GATES.map((gate) => gate.line));

function gateDraws(events: readonly RepopEvent[]): Draw[] {
  return draws(events).filter(
    (draw) => draw.selector === null && GATE_LINES.has(draw.line),
  );
}

function selectorOfLine(line: number): RepopSelector | null {
  return (
    REPOP_SELECTORS.find((selector) =>
      REPOP_SELECTOR_LINES[selector].includes(line),
    ) ?? null
  );
}

/** A gate's draw and the events after it, up to the next gate's draw. */
function gateWindow(
  events: readonly RepopEvent[],
  gate: RepopGate,
): { draw: Draw; events: RepopEvent[] } {
  const start = events.findIndex(
    (event) =>
      event.kind === "draw" &&
      event.selector === null &&
      event.line === gate.line,
  );
  const draw = events[start];
  if (draw?.kind !== "draw") {
    throw new Error(`no draw of the gate at line ${String(gate.line)}`);
  }
  const rest = events.slice(start + 1);
  const end = rest.findIndex(
    (event) =>
      event.kind === "draw" &&
      event.selector === null &&
      GATE_LINES.has(event.line),
  );
  return { draw, events: end < 0 ? rest : rest.slice(0, end) };
}

function builds(events: readonly RepopEvent[], gate: RepopGate): Build[] {
  return events.filter(
    (event): event is Build =>
      event.kind === "build" && gate.builders.includes(event.builder),
  );
}

/** The sum of the counts the gate's cap read for its roles. */
function capTotal(events: readonly RepopEvent[], gate: RepopGate): number {
  const roles = gate.cap?.roles ?? [];
  return caps(events)
    .filter((cap) => roles.includes(cap.role))
    .reduce((sum, cap) => sum + cap.count, 0);
}

function capEdges(): {
  edge: RepopEdgeFixture;
  gate: RepopGate;
  rate: number;
}[] {
  return edgeFixtures()
    .filter((edge) => edge.edge.kind === "cap")
    .map((edge) => {
      const gate = gateOf(edge.edge.gates[0]);
      return { edge, gate, rate: rateOf(edge.rates, gate) };
    });
}

function rateOf(rates: RepopRates, gate: RepopGate): number {
  const table: Readonly<Record<string, number>> =
    gate.direction === "incoming" ? rates.incoming : rates.outgoing;
  const rate = gate.rateKey === null ? undefined : table[gate.rateKey];
  if (rate === undefined) {
    throw new Error(`no rate for the gate at line ${String(gate.line)}`);
  }
  return rate;
}

function readRawRates(name: string): {
  incoming: object;
  outgoing: object;
} {
  const raw = JSON.parse(readFileSync(new URL(name, DIR), "utf8")) as {
    rates: { incoming: object; outgoing: object };
  };
  return raw.rates;
}

function rateTable<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0.001])) as Record<
    K,
    number
  >;
}

function sampleFixture(options: {
  outgoingSmugglers: number;
}): RepopSystemFixture {
  const rates: RepopRates = {
    incoming: rateTable(REPOP_INCOMING_KEYS),
    outgoing: {
      ...rateTable(REPOP_OUTGOING_KEYS),
      traderSmugglers: options.outgoingSmugglers,
    },
  };
  return {
    kind: "system",
    header: {
      oolitePin: "7437f22",
      scriptFile: "Resources/Scripts/oolite-populator.js",
      scriptSha256: POPULATION_SCRIPT_SHA256,
      system: "g7-s162",
      galaxy: 7,
      systemIndex: 162,
      seed: 1,
    },
    rates,
    counts: {},
    rolls: [
      {
        events: [
          {
            kind: "draw",
            line: 1038,
            occurrence: 0,
            value: 0.25,
            selector: null,
          },
        ],
      },
    ],
  };
}

function encodedSample(): Record<string, unknown> {
  return JSON.parse(
    JSON.stringify(encodeRepopFixture(sampleFixture({ outgoingSmugglers: 1 }))),
  ) as Record<string, unknown>;
}
