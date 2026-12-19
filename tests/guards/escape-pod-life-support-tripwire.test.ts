// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: Oolite's no-station game over at the end of the escape sequence
 * (Phase 31, DEATH-02; ROADMAP v2.5: a tripwire, not a port).
 *
 * When the escape sequence ends, Oolite docks the pod at its dock target, the
 * main station of the system. When there is none, or the target is not a
 * station, the player dies instead: `setStatus:STATUS_DEAD`, the line
 * "Life Support Failure!" (`gameoverscreen-escape-pod`,
 * `descriptions.plist:1990`) and the game-over screen
 * (`PlayerEntity.m:2728-2736`).
 *
 * Wegolite cannot reach that branch, so it does not port it: every system
 * layout has its main station (`SystemLayout.station` is a required member)
 * and the station cannot be destroyed (`destroyBuoy` refuses it, whatever its
 * health). The first change that makes a system without a main station
 * possible, or lets the station be destroyed, must port the branch through the
 * one death path (`killPlayer`), with its FIDELITY row, before a pod can ride
 * in such a system. This guard fails, with that review text, on either:
 *
 * - (a) `src/sim/world/layout.ts`, comments stripped, no longer declaring the
 *   `station` member of `SystemLayout` without a question mark;
 * - (b) `destroyBuoy` destroying the main station of a world whose station
 *   health is 0, or posting an event for it. The health is set to 0 first, so
 *   the health refusal cannot answer for the station refusal.
 *
 * It is a tripwire, not a proof: a layout that keeps the member but fills it
 * with something that is not a station is not seen.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { SimEvent } from "../../src/sim/events.js";
import {
  MAIN_STATION_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
} from "../../src/sim/world/ids.js";
import { destroyBuoy } from "../../src/sim/world/kill.js";
import { staticTargetById } from "../../src/sim/world/statics.js";
import type { StaticTarget } from "../../src/sim/world/statics.js";
import { createWorld } from "../../src/sim/world/world.js";
import { laveFixture } from "../helpers/lave.js";
import { withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const LAYOUT_MODULE = "src/sim/world/layout.ts";

const REVIEW =
  "Oolite's no-station game over becomes reachable (`PlayerEntity.m:2728-2736`: no main station to dock the pod at, so the player dies with Life Support Failure!, `descriptions.plist:1990`): port that branch through the one death path (`killPlayer`) with a FIDELITY row before a system may lack its main station or lose it";

const { layout } = laveFixture();

/**
 * The violations of rule (a) in `source`, the text of the layout module: the
 * `SystemLayout` interface must declare `station` exactly once, without `?`.
 */
function stationMemberViolations(source: string): string[] {
  const lines = withoutComments(source).split("\n");
  const start = lines.findIndex((line) =>
    /^export interface SystemLayout\b/.test(line),
  );
  if (start < 0) {
    return [`${LAYOUT_MODULE}: no SystemLayout interface: ${REVIEW}`];
  }
  const close = lines.findIndex((line, index) => index > start && line === "}");
  const body = lines.slice(start + 1, close < 0 ? lines.length : close);
  const members = body.filter((line) =>
    /^\s*(?:readonly\s+)?station\s*\??\s*:/.test(line),
  );
  if (members.length !== 1) {
    return [
      `${LAYOUT_MODULE}: SystemLayout declares station ${String(members.length)} times: ${REVIEW}`,
    ];
  }
  const member = members[0] ?? "";
  if (/\bstation\s*\?/.test(member)) {
    return [
      `${LAYOUT_MODULE}: SystemLayout.station is optional (${member.trim()}): ${REVIEW}`,
    ];
  }
  return [];
}

function staticRow(id: number): StaticTarget {
  const row = staticTargetById(id);
  if (row === undefined) throw new Error(`no static row ${String(id)}`);
  return row;
}

describe("Oolite's Life Support Failure stays unreachable (tripwire)", () => {
  const layoutSource = readFileSync(join(REPO_ROOT, LAYOUT_MODULE), "utf8");

  it("passes while every system layout has its main station", () => {
    const found = stationMemberViolations(layoutSource);
    expect(found, found.join("\n")).toEqual([]);
  });

  it("fails, with the review text, on a layout whose station is optional", () => {
    const optional = layoutSource.replace(
      /readonly station: Body;/,
      "readonly station?: Body;",
    );
    expect(optional).not.toBe(layoutSource);
    const found = stationMemberViolations(optional);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(REVIEW);
  });

  it("fails, with the review text, on a layout without a station member", () => {
    const missing = layoutSource.replace(/^\s*readonly station: Body;\n/m, "");
    expect(missing).not.toBe(layoutSource);
    const found = stationMemberViolations(missing);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(REVIEW);
  });

  it("refuses to destroy the main station even at 0 health, and posts nothing", () => {
    const world = createWorld(1);
    world.staticHealth.station = 0;
    const events: SimEvent[] = [];
    // A refusal that is gone may also surface as a throw (the station has no
    // buoy state); either way the failure carries the review text.
    let destroyed: boolean | string;
    try {
      destroyed = destroyBuoy(
        world,
        staticRow(MAIN_STATION_ID),
        PLAYER_ID,
        events,
        layout,
      );
    } catch (error) {
      destroyed = `threw ${String(error)}`;
    }
    expect(destroyed, REVIEW).toBe(false);
    expect(events, REVIEW).toEqual([]);
  });

  it("destroys a buoy at 0 health, so the station case can see a destruction", () => {
    const world = createWorld(1);
    world.staticHealth.navBuoy = 0;
    const events: SimEvent[] = [];
    expect(
      destroyBuoy(
        world,
        staticRow(STATION_NAV_BUOY_ID),
        PLAYER_ID,
        events,
        layout,
      ),
    ).toBe(true);
    expect(events.map((event) => event.kind)).toEqual(["shipDestroyed"]);
  });
});
