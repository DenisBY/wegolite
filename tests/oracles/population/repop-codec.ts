// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The file form of a repopulator fixture (Phase 26, plan 26-02).
 *
 * The logical fixture ({@link RepopFixture}) holds raw doubles, some of which
 * JSON cannot carry: an isolated system's outgoing smuggler rate is
 * `+Infinity` (D-03). The file form is strict JSON and lossless:
 *
 * - a non-finite rate is a tagged object `{"nonFinite": "+Infinity"}` or
 *   `{"nonFinite": "NaN"}`; a finite rate is the plain number;
 * - an event is a tuple: `["d", line, occurrence, value]` (a script draw, with
 *   a fifth element naming the launch-place selector that took it), `["s",
 *   value]` (the station's native-sunskim draw), `["c", role, count]` (a cap
 *   read), `["b", builder, place, [x, y, z], numbers, cut]` (a builder call)
 *   and `["l", role, sunskim]` (a station launch).
 *
 * {@link decodeRepopFixture} refuses an unknown key, a missing key, a rate that
 * is neither a finite number nor the tagged form, and a builder name outside
 * the script's list; {@link encodeRepopFixture} is its exact inverse, which the
 * recorder checks on every file it writes. The encoder's output keeps a fixed
 * key order (the schemas' shapes; the rate tables in the script's literal
 * order, built from the key arrays), which the file keeps. This module imports `zod` and
 * relative oracle files only (`tests/guards/oracle-independence.test.ts`).
 */

import { z } from "zod";

import {
  REPOP_BUILDERS,
  REPOP_INCOMING_KEYS,
  REPOP_OUTGOING_KEYS,
  REPOP_PLACES,
  REPOP_SELECTORS,
  RepopFixtureSchema,
  RepopHeaderSchema,
  RepopRatesSchema,
  RepopSlotSchema,
  REPOP_EDGE_KINDS,
  REPOP_FIXED_DRAW,
  type RepopEvent,
  type RepopFixture,
  type RepopRates,
} from "./repop-schema.js";

const NON_FINITE = ["+Infinity", "NaN"] as const;

const EncodedRate = z.union([
  z.number(),
  z.strictObject({ nonFinite: z.enum(NON_FINITE) }),
]);
type EncodedRate = z.infer<typeof EncodedRate>;

const Line = z.number().int().min(1);
const Occurrence = z.number().int().min(0);
const DrawValue = z.number().min(0).lt(1);
const Count = z.number().int().min(0);
const Counts = z.record(z.string().min(1), Count);

const EncodedEvent = z.union([
  z.tuple([z.literal("d"), Line, Occurrence, DrawValue]),
  z.tuple([
    z.literal("d"),
    Line,
    Occurrence,
    DrawValue,
    z.enum(REPOP_SELECTORS),
  ]),
  z.tuple([z.literal("s"), DrawValue]),
  z.tuple([z.literal("c"), z.string().min(1), Count]),
  z.tuple([
    z.literal("b"),
    z.enum(REPOP_BUILDERS),
    z.enum(REPOP_PLACES),
    z.tuple([z.number(), z.number(), z.number()]),
    z.array(z.number()),
    z.boolean(),
  ]),
  z.tuple([z.literal("l"), z.string().min(1), z.boolean()]),
]);
type EncodedEvent = z.infer<typeof EncodedEvent>;

const EncodedRates = z.strictObject({
  incoming: z.strictObject(
    Object.fromEntries(REPOP_INCOMING_KEYS.map((key) => [key, EncodedRate])),
  ),
  outgoing: z.strictObject(
    Object.fromEntries(REPOP_OUTGOING_KEYS.map((key) => [key, EncodedRate])),
  ),
});

const EncodedEvents = z.array(EncodedEvent);

const EncodedSystem = z.strictObject({
  kind: z.literal("system"),
  header: RepopHeaderSchema,
  rates: EncodedRates,
  counts: Counts,
  rolls: z.array(z.strictObject({ events: EncodedEvents })).min(1),
});

const EncodedEdge = z.strictObject({
  kind: z.literal("edge"),
  header: RepopHeaderSchema,
  rates: EncodedRates,
  edge: z.strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    kind: z.enum(REPOP_EDGE_KINDS),
    gates: z.array(Line).min(1),
    site: z.string().min(1),
    note: z.string().min(1),
    fixedDraw: z.literal(REPOP_FIXED_DRAW),
  }),
  probes: z
    .array(
      z.strictObject({
        label: z.string().min(1),
        counts: Counts,
        slots: z.array(RepopSlotSchema),
        sunskimDraw: DrawValue.nullable(),
        events: EncodedEvents,
      }),
    )
    .min(1),
});

const EncodedFixture = z.discriminatedUnion("kind", [
  EncodedSystem,
  EncodedEdge,
]);
/** The JSON value a fixture file holds. */
export type EncodedRepopFixture = z.infer<typeof EncodedFixture>;

/** Base counts in code-unit order of their roles, so a file is canonical. */
function sortedCounts(
  counts: Readonly<Record<string, number>>,
): Record<string, number> {
  const roles = Object.keys(counts).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  return Object.fromEntries(roles.map((role) => [role, counts[role] ?? 0]));
}

function encodeRate(rate: number): EncodedRate {
  if (Number.isFinite(rate)) {
    return rate;
  }
  if (rate === Number.POSITIVE_INFINITY) {
    return { nonFinite: "+Infinity" };
  }
  if (Number.isNaN(rate)) {
    return { nonFinite: "NaN" };
  }
  throw new Error(`a rate cannot be ${String(rate)}`);
}

function decodeRate(rate: EncodedRate): number {
  if (typeof rate === "number") {
    return rate;
  }
  return rate.nonFinite === "NaN" ? Number.NaN : Number.POSITIVE_INFINITY;
}

/** The rates in the fixed key order, mapped one by one (never `for..in`). */
function mapRates<From, To>(
  rates: {
    readonly incoming: Readonly<Record<string, From>>;
    readonly outgoing: Readonly<Record<string, From>>;
  },
  map: (value: From) => To,
): { incoming: Record<string, To>; outgoing: Record<string, To> } {
  const pick = (
    table: Readonly<Record<string, From>>,
    keys: readonly string[],
  ): Record<string, To> => {
    const out: Record<string, To> = {};
    for (const key of keys) {
      const value = table[key];
      if (value === undefined) {
        throw new Error(`the rate table has no ${key}`);
      }
      out[key] = map(value);
    }
    return out;
  };
  return {
    incoming: pick(rates.incoming, REPOP_INCOMING_KEYS),
    outgoing: pick(rates.outgoing, REPOP_OUTGOING_KEYS),
  };
}

function encodeEvent(event: RepopEvent): EncodedEvent {
  switch (event.kind) {
    case "draw":
      return event.selector === null
        ? ["d", event.line, event.occurrence, event.value]
        : ["d", event.line, event.occurrence, event.value, event.selector];
    case "sunskim":
      return ["s", event.value];
    case "cap":
      return ["c", event.role, event.count];
    case "build":
      return [
        "b",
        event.builder,
        event.place,
        [event.position.x, event.position.y, event.position.z],
        [...event.numbers],
        event.cut,
      ];
    case "launch":
      return ["l", event.role, event.sunskim];
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

function decodeEvent(event: EncodedEvent): RepopEvent {
  switch (event[0]) {
    case "d":
      return {
        kind: "draw",
        line: event[1],
        occurrence: event[2],
        value: event[3],
        selector: event.length === 5 ? event[4] : null,
      };
    case "s":
      return { kind: "sunskim", value: event[1] };
    case "c":
      return { kind: "cap", role: event[1], count: event[2] };
    case "b":
      return {
        kind: "build",
        builder: event[1],
        place: event[2],
        position: { x: event[3][0], y: event[3][1], z: event[3][2] },
        numbers: [...event[4]],
        cut: event[5],
      };
    case "l":
      return { kind: "launch", role: event[1], sunskim: event[2] };
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

/**
 * The file form of a fixture.
 *
 * @throws {z.ZodError} when the fixture does not satisfy `RepopFixtureSchema`.
 */
export function encodeRepopFixture(fixture: RepopFixture): EncodedRepopFixture {
  const checked = RepopFixtureSchema.parse(fixture);
  const rates = mapRates<number, EncodedRate>(checked.rates, encodeRate);
  if (checked.kind === "system") {
    return EncodedFixture.parse({
      kind: "system",
      header: checked.header,
      rates,
      counts: sortedCounts(checked.counts),
      rolls: checked.rolls.map((roll) => ({
        events: roll.events.map(encodeEvent),
      })),
    });
  }
  return EncodedFixture.parse({
    kind: "edge",
    header: checked.header,
    rates,
    edge: checked.edge,
    probes: checked.probes.map((probe) => ({
      label: probe.label,
      counts: sortedCounts(probe.counts),
      slots: probe.slots,
      sunskimDraw: probe.sunskimDraw,
      events: probe.events.map(encodeEvent),
    })),
  });
}

/**
 * Read a fixture file's parsed JSON.
 *
 * @throws {z.ZodError} on an unknown or missing key, a rate that is neither a
 * finite number nor the tagged non-finite form, an unknown builder or any
 * other shape the contract does not allow.
 */
export function decodeRepopFixture(raw: unknown): RepopFixture {
  const file = EncodedFixture.parse(raw);
  const rates: RepopRates = RepopRatesSchema.parse(
    mapRates<EncodedRate, number>(file.rates, decodeRate),
  );
  if (file.kind === "system") {
    return RepopFixtureSchema.parse({
      kind: "system",
      header: file.header,
      rates,
      counts: file.counts,
      rolls: file.rolls.map((roll) => ({
        events: roll.events.map(decodeEvent),
      })),
    });
  }
  return RepopFixtureSchema.parse({
    kind: "edge",
    header: file.header,
    rates,
    edge: file.edge,
    probes: file.probes.map((probe) => ({
      label: probe.label,
      counts: probe.counts,
      slots: probe.slots,
      sunskimDraw: probe.sunskimDraw,
      events: probe.events.map(decodeEvent),
    })),
  });
}
