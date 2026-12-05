// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the player's CARGO fleeing status is unreachable (plan 23.1-06;
 * FIDELITY E-329; todo
 * `.planning/todos/pending/2026-12-04-player-fleeing-cargo-branch.md`).
 *
 * Oolite's fleeing machine turns MAYBE or UNLIKELY into CARGO when the player
 * dumped cargo after its last shot (`cargo_dump_time > last_shot_time`,
 * `PlayerEntity.m:3086-3087`). Wegolite has no jettison before Phase 24, so
 * `stepPlayerFleeing` in `src/sim/sim.ts` passes `cargoDumpedSinceShot: false`.
 * That cut is correct only while nothing in `src/sim` can dump cargo. While the
 * literal `cargoDumpedSinceShot: false` stands in `src/sim/sim.ts`, this guard
 * fails when `src/sim` (comments stripped)
 *
 * - (a) declares a command or event kind naming a jettison or a cargo dump
 *   (`kind: "jettison..."`, `kind: "...dumpCargo..."`, `kind: "...cargoDump..."`);
 * - (b) names a cargo-dump time or tick (`cargo_dump_time`, `cargoDumpTick`,
 *   `lastCargoDumpTime` and the like).
 *
 * The AI's existing `cargoDumpedNearby` handler and its `dumpCargo` cut name no
 * time and no kind, so the guard is green on the current tree; each trigger
 * has a synthetic input that fails. When it fires, wire the CARGO branch as the
 * todo says and delete this guard with the todo.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const RULE =
  "src/sim can now dump cargo but stepPlayerFleeing still passes cargoDumpedSinceShot: false: " +
  "wire the player's CARGO fleeing branch (PlayerEntity.m:3086-3087), make FIDELITY E-329 faithful, " +
  "and close the todo .planning/todos/pending/2026-12-04-player-fleeing-cargo-branch.md with this guard";

const CALLER = "src/sim/sim.ts";

/** The cut: the caller passes a literal false. */
const CUT = /\bcargoDumpedSinceShot:\s*false\b/;

/** (a) A discriminated kind naming a jettison or a cargo dump. */
const DUMP_KIND =
  /\bkind:\s*["'`][A-Za-z]*(?:jettison|dumpcargo|cargodump)[A-Za-z]*["'`]/gi;

/** (b) A cargo-dump time or tick, as an identifier or a key. */
const DUMP_TIME = /\b[A-Za-z_]*cargo_?dump(?:ed)?_?(?:time|tick)s?\b/gi;

interface SourceFile {
  readonly path: string;
  /** The source with comments blanked. */
  readonly code: string;
}

/** The violations of one tree: empty while the cut stands alone. */
function cargoTripwireViolations(
  caller: string,
  files: readonly SourceFile[],
): string[] {
  if (!CUT.test(caller)) return [];
  const found: string[] = [];
  for (const file of files) {
    for (const pattern of [DUMP_KIND, DUMP_TIME]) {
      for (const match of file.code.matchAll(pattern)) {
        found.push(
          `${RULE} (${file.path}:${String(lineOf(file.code, match.index))}: ${match[0]})`,
        );
      }
    }
  }
  return found;
}

function simSources(): SourceFile[] {
  return listSrcFiles()
    .filter((path) => path.startsWith("src/sim/"))
    .map((path) => ({
      path,
      code: withoutComments(readFileSync(path, "utf8")),
    }));
}

describe("tripwire: the player's CARGO fleeing status is unreachable (plan 23.1-06, E-329)", () => {
  it("should find no jettison kind and no cargo-dump time in src/sim while the caller passes false", () => {
    // Arrange
    const caller = withoutComments(readFileSync(CALLER, "utf8"));

    // Act
    const violations = cargoTripwireViolations(caller, simSources());

    // Assert
    expect(CUT.test(caller)).toBe(true);
    expect(violations).toEqual([]);
  });

  it("should fire on a jettison command kind", () => {
    const files = [
      { path: "src/sim/commands.ts", code: '  | { kind: "jettisonCargo" }' },
    ];
    const violations = cargoTripwireViolations(
      "cargoDumpedSinceShot: false",
      files,
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain(
      "2026-12-04-player-fleeing-cargo-branch.md",
    );
  });

  it("should fire on a cargo-dump time or tick", () => {
    const files = [
      { path: "src/sim/combat/state.ts", code: "  lastCargoDumpTick: number;" },
      { path: "src/sim/x.ts", code: "const cargo_dump_time = 0;" },
    ];
    const violations = cargoTripwireViolations(
      "cargoDumpedSinceShot: false",
      files,
    );
    expect(violations).toHaveLength(2);
  });

  it("should stay quiet on the AI's cargoDumpedNearby handler and once the cut is wired", () => {
    const handler = [
      {
        path: "src/sim/ai/types.ts",
        code: '"cargoDumpedNearby", standard_cargoDumpedNearby',
      },
    ];
    const dump = [{ path: "src/sim/x.ts", code: "cargoDumpTick: number;" }];
    expect(
      cargoTripwireViolations("cargoDumpedSinceShot: false", handler),
    ).toEqual([]);
    expect(
      cargoTripwireViolations("cargoDumpedSinceShot: dumped > shot", dump),
    ).toEqual([]);
  });
});
