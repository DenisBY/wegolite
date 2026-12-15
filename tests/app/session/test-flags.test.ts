// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The `?test=1` flag table (Phase 8, D-09, D-10, threats T-08-26 and T-08-31).
 *
 * Expected values are written out from the decision text: only exactly
 * `test=1` enables anything, `clock=manual` and `traffic=1` are inert without
 * it, and `traffic` is the effective setting (the bundle's build-time default
 * without the hook, `traffic=1` under the hook). The default is true in every
 * deployed bundle and false in the browser-test bundles (WORLD-16, owner
 * decision 1). The AI setting is on without the hook since the Phase 23.1
 * switch-on (CBT-19, plan 23.1-20) and exactly `ai=1` with it (OQ2). The
 * repopulation setting (Phase 26, WORLD-19) follows the AI's rule: on without
 * the hook when traffic and the AI are on, exactly `repop=1` with it. The
 * flight descriptor (Phase 26.1, D-14) is the raw `flight` parameter under the
 * hook and absent without it. The shimmer (Phase 28, D-03, temporary) is there
 * only for exactly `test=1&shimmer=candidate`.
 */

import { describe, expect, it } from "vitest";

import {
  AI_DEFAULT,
  parseTestFlags,
} from "../../../src/app/session/test-flags.js";
import type { TestFlags } from "../../../src/app/session/test-flags.js";

const table: readonly (readonly [string, TestFlags])[] = [
  [
    "",
    { hook: false, manualClock: false, traffic: true, ai: true, repop: true },
  ],
  [
    "?test=1",
    { hook: true, manualClock: false, traffic: false, ai: false, repop: false },
  ],
  [
    "?test=1&traffic=1",
    { hook: true, manualClock: false, traffic: true, ai: false, repop: false },
  ],
  [
    "?test=1&clock=manual",
    { hook: true, manualClock: true, traffic: false, ai: false, repop: false },
  ],
  [
    "?test=1&clock=manual&traffic=1",
    { hook: true, manualClock: true, traffic: true, ai: false, repop: false },
  ],
  // The flags are inert without the hook.
  [
    "?clock=manual&traffic=0",
    { hook: false, manualClock: false, traffic: true, ai: true, repop: true },
  ],
  [
    "?test=2&traffic=1",
    { hook: false, manualClock: false, traffic: true, ai: true, repop: true },
  ],
  // Exact comparisons only.
  [
    "?test=1&traffic=true",
    { hook: true, manualClock: false, traffic: false, ai: false, repop: false },
  ],
  [
    "?test=1&clock=MANUAL",
    { hook: true, manualClock: false, traffic: false, ai: false, repop: false },
  ],
  // URLSearchParams.get returns the first value of a repeated key.
  [
    "?test=1&test=2",
    { hook: true, manualClock: false, traffic: false, ai: false, repop: false },
  ],
];

/**
 * The browser-test bundle (`trafficDefault` false): the plain session has no
 * traffic, the hook rows ignore the build default, and the URL never turns
 * traffic on without the hook (T-12-07).
 */
const testBundleTable: readonly (readonly [string, TestFlags])[] = [
  [
    "",
    { hook: false, manualClock: false, traffic: false, ai: true, repop: false },
  ],
  [
    "?traffic=1",
    { hook: false, manualClock: false, traffic: false, ai: true, repop: false },
  ],
  [
    "?test=2&traffic=1",
    { hook: false, manualClock: false, traffic: false, ai: true, repop: false },
  ],
  [
    "?clock=manual&traffic=1",
    { hook: false, manualClock: false, traffic: false, ai: true, repop: false },
  ],
  [
    "?test=1",
    { hook: true, manualClock: false, traffic: false, ai: false, repop: false },
  ],
  [
    "?test=1&traffic=1",
    { hook: true, manualClock: false, traffic: true, ai: false, repop: false },
  ],
  [
    "?test=1&clock=manual&traffic=1",
    { hook: true, manualClock: true, traffic: true, ai: false, repop: false },
  ],
];

/** The production default stated explicitly: identical to the one-argument call. */
const explicitProductionTable: readonly (readonly [string, TestFlags])[] = [
  [
    "",
    { hook: false, manualClock: false, traffic: true, ai: true, repop: true },
  ],
  [
    "?traffic=1",
    { hook: false, manualClock: false, traffic: true, ai: true, repop: true },
  ],
  [
    "?test=1",
    { hook: true, manualClock: false, traffic: false, ai: false, repop: false },
  ],
  [
    "?test=1&traffic=1",
    { hook: true, manualClock: false, traffic: true, ai: false, repop: false },
  ],
];

/**
 * The AI flag (plan 23-24; switched on in plan 23.1-20, CBT-19). Without the
 * hook the setting is true whatever the URL says, so no link can turn the AI
 * off in ordinary play; with the hook it is exactly `ai=1` (OQ2).
 */
const aiTable: readonly (readonly [string, boolean, boolean])[] = [
  // [search, trafficDefault, expected ai]
  ["", true, true],
  ["", false, true],
  ["?ai=1", true, true],
  ["?ai=0", true, true],
  ["?test=2&ai=0", true, true],
  ["?test=2&ai=1", true, true],
  ["?traffic=1&ai=1", false, true],
  ["?test=1", true, false],
  ["?test=1&ai=1", true, true],
  ["?test=1&ai=1", false, true],
  ["?test=1&traffic=1&ai=1", false, true],
  ["?test=1&clock=manual&traffic=1&ai=1", false, true],
  // Exact comparisons only.
  ["?test=1&ai=true", true, false],
  ["?test=1&ai=0", true, false],
  ["?test=1&ai=", true, false],
  ["?test=1&ai=1&ai=0", true, true],
  ["?test=1&ai=0&ai=1", true, false],
];

/**
 * The repopulation flag (Phase 26, WORLD-19). Without the hook it is traffic
 * and the AI both on, whatever the URL says, so no link can turn it on or off
 * in ordinary play (T-26-19); with the hook it is exactly `repop=1`.
 */
const repopTable: readonly (readonly [string, boolean, boolean])[] = [
  // [search, trafficDefault, expected repop]
  ["", true, true],
  ["", false, false],
  ["?repop=1", false, false],
  ["?repop=1", true, true],
  ["?repop=0", true, true],
  ["?test=2&repop=0", true, true],
  ["?test=2&repop=1&traffic=1", false, false],
  ["?test=1", true, false],
  ["?test=1&repop=1", true, true],
  ["?test=1&traffic=1&ai=1", true, false],
  ["?test=1&traffic=1&ai=1&repop=1", false, true],
  ["?test=1&traffic=1&ai=1&repop=1&clock=manual", false, true],
  // Exact comparisons only.
  ["?test=1&repop=true", true, false],
  ["?test=1&repop=0", true, false],
  ["?test=1&repop=", true, false],
  ["?test=1&repop=1&repop=0", true, true],
  ["?test=1&repop=0&repop=1", true, false],
];

describe("parseTestFlags", () => {
  it("should turn AI on by default in ordinary play since Phase 23.1's switch-on (CBT-19)", () => {
    expect(AI_DEFAULT).toBe(true);
    expect(parseTestFlags("").ai).toBe(true);
    expect(parseTestFlags("", false).ai).toBe(true);
  });

  it.each(aiTable)(
    "should parse the AI setting of %j (traffic default %j) as %j",
    (search, trafficDefault, expected) => {
      expect(parseTestFlags(search, trafficDefault).ai).toBe(expected);
    },
  );

  it("should never let the AI flag change any other setting", () => {
    for (const search of ["", "?test=1", "?test=1&traffic=1", "?traffic=1"]) {
      const without = parseTestFlags(search, false);
      const withAi = parseTestFlags(
        `${search}${search === "" ? "?" : "&"}ai=1`,
        false,
      );
      expect({ ...withAi, ai: without.ai }).toEqual(without);
    }
  });

  it("should turn repopulation on for a hook session that asks with repop=1", () => {
    expect(parseTestFlags("?test=1&repop=1").repop).toBe(true);
  });

  it.each(repopTable)(
    "should parse the repopulation setting of %j (traffic default %j) as %j",
    (search, trafficDefault, expected) => {
      expect(parseTestFlags(search, trafficDefault).repop).toBe(expected);
    },
  );

  it("should never let the repop flag change any other setting", () => {
    for (const search of ["", "?test=1", "?test=1&traffic=1", "?traffic=1"]) {
      const without = parseTestFlags(search, false);
      const withRepop = parseTestFlags(
        `${search}${search === "" ? "?" : "&"}repop=1`,
        false,
      );
      expect({ ...withRepop, repop: without.repop }).toEqual(without);
    }
  });

  it("should expose the flight descriptor raw under the hook (D-14)", () => {
    expect(parseTestFlags("?test=1&flight=1,2,3,1,0,0,0,5").flight).toBe(
      "1,2,3,1,0,0,0,5",
    );
  });

  it.each([
    ["?flight=1,2,3,1,0,0,0,5", true],
    ["?flight=1,2,3,1,0,0,0,5", false],
    ["?test=0&flight=1,2,3,1,0,0,0,5", true],
    ["?test=2&flight=1,2,3,1,0,0,0,5", false],
    ["?test=1", true],
    ["?test=1&traffic=1&ai=1&repop=1&clock=manual", false],
  ])(
    "should carry no flight descriptor for %j (traffic default %j)",
    (search, trafficDefault) => {
      expect(parseTestFlags(search, trafficDefault)).not.toHaveProperty(
        "flight",
      );
    },
  );

  it("should never let the flight parameter change any other setting", () => {
    for (const search of ["", "?test=1", "?test=1&traffic=1", "?traffic=1"]) {
      const without = parseTestFlags(search, false);
      const withFlight = parseTestFlags(
        `${search}${search === "" ? "?" : "&"}flight=1,2,3,1,0,0,0,5`,
        false,
      );
      expect({ ...withFlight, flight: without.flight }).toEqual(without);
    }
  });

  it("should carry the candidate shimmer under the hook (D-03, temporary)", () => {
    expect(parseTestFlags("?test=1&shimmer=candidate").shimmer).toBe(
      "candidate",
    );
  });

  it.each([
    // Without the hook.
    ["?shimmer=candidate", true],
    ["?shimmer=candidate", false],
    ["?test=0&shimmer=candidate", true],
    ["?test=2&shimmer=candidate", false],
    // Any other value.
    ["?test=1", true],
    ["?test=1&shimmer=", true],
    ["?test=1&shimmer=1", true],
    ["?test=1&shimmer=oolite", true],
    ["?test=1&shimmer=Candidate", false],
    ["?test=1&shimmer=oolite&shimmer=candidate", false],
  ])(
    "should carry no shimmer for %j (traffic default %j)",
    (search, trafficDefault) => {
      expect(parseTestFlags(search, trafficDefault)).not.toHaveProperty(
        "shimmer",
      );
    },
  );

  it("should never let the shimmer parameter change any other setting", () => {
    for (const search of ["", "?test=1", "?test=1&traffic=1", "?traffic=1"]) {
      const flags = parseTestFlags(
        `${search}${search === "" ? "?" : "&"}shimmer=candidate`,
        false,
      );
      expect({ ...flags, shimmer: undefined }).toEqual(
        parseTestFlags(search, false),
      );
    }
  });

  it.each(table)("parses %j exactly", (search, expected) => {
    expect(parseTestFlags(search)).toEqual(expected);
  });

  it.each(testBundleTable)(
    "parses %j exactly with the test-bundle default (traffic off)",
    (search, expected) => {
      expect(parseTestFlags(search, false)).toEqual(expected);
    },
  );

  it.each(explicitProductionTable)(
    "parses %j exactly with an explicit production default (traffic on)",
    (search, expected) => {
      expect(parseTestFlags(search, true)).toEqual(expected);
    },
  );

  it("is pure: the same input gives an equal result each time", () => {
    expect(parseTestFlags("?test=1&clock=manual")).toEqual(
      parseTestFlags("?test=1&clock=manual"),
    );
  });
});
