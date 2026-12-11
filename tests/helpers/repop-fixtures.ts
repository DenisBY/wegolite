// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The loader of the recorded repopulator fixtures (Phase 26, plan 26-02):
 * `tests/oracles/population/repop-fixtures/`, a directory separate from the
 * population fixtures (whose loader reads every file in `fixtures/`).
 *
 * The files are Oolite's output (`tools/ai-harness/populator-record.ts
 * --repopulate` runs the pinned `oolite-populator.js`), never edited to match
 * the port. `system-<id>.json` holds one frozen system's two rate tables and
 * its seeded rolls; `edge-<case>.json` holds one cap, branch, Aegis, shared-cap
 * or sunskim edge with the rate tables of its system.
 */

import { readFileSync, readdirSync } from "node:fs";

import { decodeRepopFixture } from "../oracles/population/repop-codec.js";
import type {
  RepopEdgeFixture,
  RepopSystemFixture,
} from "../oracles/population/repop-schema.js";

/** The fixture directory. */
export const REPOP_FIXTURE_DIR = new URL(
  "../oracles/population/repop-fixtures/",
  import.meta.url,
);

const SYSTEM_FILE = /^system-(g[0-7]-s\d{1,3})\.json$/;
const EDGE_FILE = /^edge-([a-z0-9-]+)\.json$/;

/** Every file name in the directory, in code-unit order. */
export function repopFixtureNames(): string[] {
  return readdirSync(REPOP_FIXTURE_DIR).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
}

function decodeFile(name: string): ReturnType<typeof decodeRepopFixture> {
  return decodeRepopFixture(
    JSON.parse(readFileSync(new URL(name, REPOP_FIXTURE_DIR), "utf8")),
  );
}

let systems: ReadonlyMap<string, RepopSystemFixture> | undefined;
let edges: ReadonlyMap<string, RepopEdgeFixture> | undefined;

/** Every system fixture, decoded, by system id (`g0-s7`). */
export function loadRepopSystemFixtures(): ReadonlyMap<
  string,
  RepopSystemFixture
> {
  if (systems === undefined) {
    const found = new Map<string, RepopSystemFixture>();
    for (const name of repopFixtureNames()) {
      const id = SYSTEM_FILE.exec(name)?.[1];
      if (id === undefined) {
        continue;
      }
      const fixture = decodeFile(name);
      if (fixture.kind !== "system" || fixture.header.system !== id) {
        throw new Error(`${name} is not the system fixture of ${id}`);
      }
      found.set(id, fixture);
    }
    systems = found;
  }
  return systems;
}

/** Every edge fixture, decoded, by case id (`cap-incoming-pirate-light-packs`). */
export function loadRepopEdgeFixtures(): ReadonlyMap<string, RepopEdgeFixture> {
  if (edges === undefined) {
    const found = new Map<string, RepopEdgeFixture>();
    for (const name of repopFixtureNames()) {
      const id = EDGE_FILE.exec(name)?.[1];
      if (id === undefined) {
        continue;
      }
      const fixture = decodeFile(name);
      if (fixture.kind !== "edge" || fixture.edge.id !== id) {
        throw new Error(`${name} is not the edge fixture ${id}`);
      }
      found.set(id, fixture);
    }
    edges = found;
  }
  return edges;
}

/** One system fixture by id; throws when it is not committed. */
export function loadRepopSystemFixture(systemId: string): RepopSystemFixture {
  const fixture = loadRepopSystemFixtures().get(systemId);
  if (fixture === undefined) {
    throw new Error(`no repopulator fixture for ${systemId}`);
  }
  return fixture;
}

/** One edge fixture by case id; throws when it is not committed. */
export function loadRepopEdgeFixture(id: string): RepopEdgeFixture {
  const fixture = loadRepopEdgeFixtures().get(id);
  if (fixture === undefined) {
    throw new Error(`no repopulator edge fixture ${id}`);
  }
  return fixture;
}
