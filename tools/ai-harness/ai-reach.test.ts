// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI reachability walk (Phase 23, plan 23-10).
 *
 * The walker cases run without the Oolite tree, on a small synthetic library
 * written in Oolite's layout. The rerun case needs the pinned tree
 * (`OOLITE_SRC`, as `ai-record.test.ts`): it walks Oolite's own files again
 * and requires the committed `tests/oracles/ai/fixtures/manifest.json` byte
 * for byte, its statuses, producers and owners kept from the committed file.
 * Without the tree it is reported as skipped (never passed).
 */

import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  AI_LIBRARY_FILE,
  AI_ROLE_FILES,
  AI_ROLES,
  AI_SCRIPT_FILES,
  type AiManifest,
} from "../../tests/oracles/ai/schema.js";
import {
  analyseReach,
  buildManifest,
  generateManifest,
  manifestText,
  readManifest,
} from "./ai-reach.js";
import { AiPinError, type PinnedScript } from "./load.js";

const OOLITE_SRC = process.env.OOLITE_SRC ?? "";
const NEEDS_TREE = OOLITE_SRC === "";

const MANIFEST = fileURLToPath(
  new URL("../../tests/oracles/ai/fixtures/manifest.json", import.meta.url),
);

/** A library in Oolite's layout: the constructor with two members, then methods. */
const LIBRARY = [
  '"use strict";', // 1
  "this.PriorityAIController = function(ship)", // 2
  "{", // 3
  "\tthis.__cache = {};", // 4
  "\tthis.setPriorities = function(list)", // 5
  "\t{", // 6
  "\t\tthis.wake = Math.random();", // 7
  "\t}", // 8
  "\tthis.reconsiderNow = function()", // 9
  "\t{", // 10
  "\t\tthis.helperShared();", // 11
  "\t}", // 12
  "}", // 13
  "PriorityAIController.prototype.helperShared = function()", // 14
  "{", // 15
  "\treturn 1;", // 16
  "}", // 17
  "PriorityAIController.prototype.conditionTraderOnly = function()", // 18
  "{", // 19
  "\tif (this.ship.exitSystem(7)) { return this.helperDeep(); }", // 20
  "\treturn false;", // 21
  "}", // 22
  "PriorityAIController.prototype.helperDeep = function()", // 23
  "{", // 24
  "\tvar x = Math.random();", // 25
  "\tthis.ship.performIdle();", // 26
  "\treturn x;", // 27
  "}", // 28
  "PriorityAIController.prototype.behaviourRob = function()", // 29
  "{", // 30
  "\tvar demand = 1 + Math.random() + Math.random();", // 31
  "\tvar handlers = {};", // 32
  "\thandlers.shipBeingAttacked = this.responseComponent_standard_shipBeingAttacked;", // 33
  "}", // 34
  "PriorityAIController.prototype.responseComponent_standard_shipBeingAttacked = function(whom)", // 35
  "{", // 36
  "\tthis.ship.performIdle();", // 37
  "}", // 38
  "PriorityAIController.prototype.conditionSunskimPossible = function()", // 39
  "{", // 40
  "\treturn false;", // 41
  "}", // 42
  "PriorityAIController.prototype.conditionNobodyCalls = function()", // 43
  "{", // 44
  "\treturn Math.random() < 0.5;", // 45
  "}", // 46
  "PriorityAIController.prototype.conditionLawOnly = function()", // 47
  "{", // 48
  "\tthis.ship.markTargetForFines();", // 49
  "\treturn Math.random() < 0.5;", // 50
  "}", // 51
  "PriorityAIController.prototype.conditionScannerContainsEscapePods = function()", // 52
  "{", // 53
  "\treturn false;", // 54
  "}", // 55
  "PriorityAIController.prototype.behaviourStationOnly = function()", // 56
  "{", // 57
  "\tif (this.ship.alertCondition == 1) this.ship.launchDefenseShip();", // 58
  "\treturn Math.random() < 0.1;", // 59
  "}", // 60
  "",
].join("\n");

const ROLE_SOURCES: Readonly<Record<string, string>> = {
  [AI_ROLE_FILES.trader]:
    "this.aiStarted = function() { var ai = this.ai; ai.setPriorities([{ condition: ai.conditionTraderOnly, notcondition: ai.conditionSunskimPossible }]); };\n",
  [AI_ROLE_FILES.pirate]:
    "this.aiStarted = function() { var ai = this.ai; ai.setPriorities([{ behaviour: ai.behaviourRob }]); };\n",
  [AI_ROLE_FILES.police]:
    "this.aiStarted = function() { var ai = this.ai; ai.setPriorities([{ condition: ai.conditionLawOnly, behaviour: ai.behaviourRob, notcondition: ai.conditionScannerContainsEscapePods }]); };\n",
  [AI_ROLE_FILES.station]:
    "this.aiStarted = function() { var ai = this.ai; ai.setPriorities([{ condition: ai.conditionLawOnly, behaviour: ai.behaviourStationOnly }]); };\n",
};

function pinned(file: string, source: string): PinnedScript {
  return { file, source, sha256: "0".repeat(64), lines: 1 };
}

/** The files the walker reads: the library, the roles above, the rest empty. */
function synthetic(library: string = LIBRARY): Map<string, PinnedScript> {
  return new Map(
    AI_SCRIPT_FILES.map((file) => [
      file,
      pinned(
        file,
        file === AI_LIBRARY_FILE
          ? library
          : (ROLE_SOURCES[file] ?? "this.aiStarted = function() {};\n"),
      ),
    ]),
  );
}

function syntheticManifest(previous: AiManifest | null = null): AiManifest {
  const scripts = synthetic();
  return buildManifest(scripts, analyseReach(scripts), previous);
}

describe("the reachability walk (synthetic library)", () => {
  it("a role reaches its role file's references, their this.X closure and the constructor with its members", () => {
    const m = syntheticManifest();
    expect(m.functions.conditionTraderOnly?.roles).toEqual(["trader"]);
    expect(m.functions.helperDeep?.roles).toEqual(["trader"]);
    expect(m.functions.behaviourRob?.roles).toEqual(["pirate", "police"]);
    expect(
      m.functions.responseComponent_standard_shipBeingAttacked?.roles,
    ).toEqual(["pirate", "police"]);
    expect(m.functions.conditionLawOnly?.roles).toEqual(["police", "station"]);
    expect(m.functions.behaviourStationOnly?.roles).toEqual(["station"]);
    // Every role runs the constructor, so its members and what they reach.
    for (const name of [
      "PriorityAIController",
      "setPriorities",
      "helperShared",
    ]) {
      expect(m.functions[name]?.roles).toEqual([...AI_ROLES]);
    }
    expect(m.functions.conditionNobodyCalls).toBeUndefined();
    expect(m.totals.functions.trader).toBe(7);
    expect(m.totals.functions.escort).toBe(4);
    expect(m.totals.functions.police).toBe(8);
    expect(m.totals.functions.station).toBe(6);
    expect(m.totals.union).toBe(12);
    expect(m.functions.setPriorities?.place).toBe("member");
    expect(m.functions.PriorityAIController?.lines).toEqual([2, 13]);
  });

  it("a closing brace with a semicolon and a comment ends the constructor, as Oolite's does (:590)", () => {
    const lines = LIBRARY.split("\n");
    expect(lines[12]).toBe("}");
    lines[12] = "}; // end object constructor";
    const scripts = synthetic(lines.join("\n"));
    const m = buildManifest(scripts, analyseReach(scripts), null);

    expect(m.functions.PriorityAIController?.lines).toEqual([2, 13]);
    expect(m.functions.helperShared?.lines).toEqual([14, 17]);
  });

  it("draw sites carry the column V8 reports for random, and unreached sites are counted but not listed", () => {
    const m = syntheticManifest();
    expect(Object.keys(m.drawSites)).toEqual([
      `${AI_LIBRARY_FILE}:7:20`,
      `${AI_LIBRARY_FILE}:25:15`,
      `${AI_LIBRARY_FILE}:31:24`,
      `${AI_LIBRARY_FILE}:31:40`,
      `${AI_LIBRARY_FILE}:50:14`,
      `${AI_LIBRARY_FILE}:59:14`,
    ]);
    expect(m.drawSites[`${AI_LIBRARY_FILE}:7:20`]?.function).toBe(
      "setPriorities",
    );
    expect(m.totals.drawSites).toEqual({ reachable: 6, all: 7 });
  });

  it("statuses follow the rule: any role's reach is port, a recorded cut is cut, pirate-only reach included (plan 23.1-15)", () => {
    const m = syntheticManifest();
    expect(m.functions.conditionTraderOnly?.status).toBe("port");
    expect(m.functions.conditionSunskimPossible?.status).toBe("cut");
    expect(m.functions.behaviourRob?.status).toBe("port");
    expect(m.drawSites[`${AI_LIBRARY_FILE}:31:24`]?.status).toBe("port");
    expect(m.drawSites[`${AI_LIBRARY_FILE}:25:15`]?.status).toBe("port");
  });

  it("what only a law role reaches waits for Phase 25 with its plan, and what it shares does not (plan 25-04)", () => {
    const m = syntheticManifest();
    const open = { status: "deferred-25", owner: "plan 25-07" };
    expect(m.functions.conditionLawOnly).toMatchObject(open);
    expect(m.drawSites[`${AI_LIBRARY_FILE}:50:14`]).toMatchObject(open);
    expect(m.engineCalls.markTargetForFines).toMatchObject(open);
    expect(m.functions.behaviourRob?.status).toBe("port");
    expect(m.functions.setPriorities?.status).toBe("port");
  });

  it("what only the station's script reaches waits for plan 25-13, what it shares with the police does not (plan 25-06)", () => {
    const m = syntheticManifest();
    const open = { status: "deferred-25", owner: "plan 25-13" };
    expect(m.functions.behaviourStationOnly).toMatchObject(open);
    expect(m.drawSites[`${AI_LIBRARY_FILE}:59:14`]).toMatchObject(open);
    expect(m.engineCalls.launchDefenseShip).toMatchObject(open);
    expect(m.functions.conditionLawOnly).toMatchObject({ owner: "plan 25-07" });
  });

  it("the capsule scan is cut with its FIDELITY row, and a rerun writes the cut over the label it had (plan 25-10)", () => {
    // Arrange
    const first = syntheticManifest();
    const scan = first.functions.conditionScannerContainsEscapePods;
    if (scan === undefined) throw new Error("no capsule scan");
    const { kind, lines, place, roles, engineCalls } = scan;
    const cut = { status: "cut", owner: "AI-10 (deferred)", fidelity: "E-368" };

    // Act
    const again = syntheticManifest({
      ...first,
      functions: {
        ...first.functions,
        conditionScannerContainsEscapePods: {
          kind,
          lines,
          place,
          roles,
          engineCalls,
          status: "deferred-25",
          owner: "plan 25-10",
        },
      },
    });

    // Assert
    expect(scan).toMatchObject(cut);
    expect(again.functions.conditionScannerContainsEscapePods).toEqual(scan);
  });

  it("a rerun keeps the label a later plan wrote over deferred-25", () => {
    const first = syntheticManifest();
    const law = first.functions.conditionLawOnly;
    if (law?.status !== "deferred-25") {
      throw new Error("conditionLawOnly is not deferred");
    }
    const { kind, lines, place, roles, engineCalls } = law;
    const again = syntheticManifest({
      ...first,
      functions: {
        ...first.functions,
        conditionLawOnly: {
          kind,
          lines,
          place,
          roles,
          engineCalls,
          status: "port",
        },
      },
    });
    expect(again.functions.conditionLawOnly?.status).toBe("port");
  });

  it("reads the labels of a manifest whose header and totals are older than the pinned scripts and roles", () => {
    const dir = mkdtempSync(join(tmpdir(), "ai-reach-old-"));
    try {
      const path = join(dir, "manifest.json");
      const manifest = syntheticManifest();
      const { functions, drawSites, engineCalls, events } = manifest;
      writeFileSync(
        path,
        JSON.stringify({
          ...manifest,
          header: { ...manifest.header, scripts: [] },
          totals: { functions: {} },
        }),
      );
      expect(readManifest(path)).toEqual({
        functions,
        drawSites,
        engineCalls,
        events,
      });
      expect(readManifest(join(dir, "absent.json"))).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("engine calls record their callers and whether a result is used, with its type", () => {
    const m = syntheticManifest();
    expect(m.engineCalls.exitSystem).toMatchObject({
      count: 1,
      functions: ["conditionTraderOnly"],
      resultUsed: true,
      returns: "boolean",
    });
    expect(m.engineCalls.performIdle).toMatchObject({
      count: 2,
      functions: ["helperDeep", "responseComponent_standard_shipBeingAttacked"],
      resultUsed: false,
    });
    expect(m.engineCalls.performIdle?.returns).toBeUndefined();
    // A statement behind an `if (...)` on the same line (`:3805` and others).
    expect(m.engineCalls.launchDefenseShip).toMatchObject({
      functions: ["behaviourStationOnly"],
      resultUsed: false,
    });
  });

  it("a used engine call without a known return type stops the walk", () => {
    const scripts = synthetic(
      LIBRARY.replace("this.ship.exitSystem(7)", "this.ship.mysteryCall()"),
    );
    expect(() => buildManifest(scripts, analyseReach(scripts), null)).toThrow(
      /mysteryCall/,
    );
  });

  it("events name the handler set's listener, Wegolite's event name and the D-18 producer and owner", () => {
    const m = syntheticManifest();
    expect(m.events.shipBeingAttacked).toEqual({
      direction: "inbound",
      wegoliteName: "shipAttacked",
      handlers: ["responseComponent_standard_shipBeingAttacked"],
      roles: ["pirate", "police"],
      producer: "none",
      owner: "plan 23-21 (Phase 23)",
    });
  });

  it("a rerun keeps the committed status, producer and owner and drops entries the walk no longer reaches", () => {
    const first = syntheticManifest();
    const deep = first.functions.helperDeep;
    if (deep === undefined) {
      throw new Error("helperDeep is not reached");
    }
    const edited: AiManifest = {
      ...first,
      functions: {
        ...first.functions,
        helperDeep: {
          ...deep,
          status: "unreached",
          reason: "edited by hand",
        },
        conditionGone: {
          kind: "condition",
          place: "prototype",
          lines: [1, 2],
          roles: ["trader"],
          engineCalls: [],
          status: "port",
        },
      },
      events: {
        ...first.events,
        shipBeingAttacked: {
          direction: "inbound",
          wegoliteName: "shipAttacked",
          handlers: ["responseComponent_standard_shipBeingAttacked"],
          roles: ["pirate"],
          producer: ["src/sim/world/hit.ts"],
          owner: "edited owner",
        },
      },
    };
    const again = syntheticManifest(edited);
    expect(again.functions.helperDeep).toMatchObject({
      status: "unreached",
      reason: "edited by hand",
    });
    expect(again.functions.conditionGone).toBeUndefined();
    expect(again.events.shipBeingAttacked).toMatchObject({
      producer: ["src/sim/world/hit.ts"],
      owner: "edited owner",
    });
    // The facts are the walk's, whatever the committed file says.
    expect(manifestText(syntheticManifest(again))).toBe(manifestText(again));
  });
});

describe.skipIf(NEEDS_TREE)("the walk over the pinned tree", () => {
  it("regenerates the committed manifest byte for byte", () => {
    const committed = readFileSync(MANIFEST, "utf8");
    const manifest = generateManifest(OOLITE_SRC, readManifest(MANIFEST));
    expect(manifestText(manifest)).toBe(committed);
  });

  it("refuses a tree whose files are not the pinned ones", () => {
    const tree = mkdtempSync(join(tmpdir(), "ai-reach-pin-"));
    try {
      for (const file of AI_SCRIPT_FILES) {
        mkdirSync(dirname(join(tree, file)), { recursive: true });
        copyFileSync(join(OOLITE_SRC, file), join(tree, file));
      }
      const tampered = join(tree, AI_ROLE_FILES.pirate);
      writeFileSync(tampered, `${readFileSync(tampered, "utf8")}\n// edit\n`);
      expect(() => generateManifest(tree, null)).toThrow(AiPinError);
    } finally {
      rmSync(tree, { recursive: true, force: true });
    }
  });
});
