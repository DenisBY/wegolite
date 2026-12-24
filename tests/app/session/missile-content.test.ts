// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The two missiles in a session with traffic (Phase 35, AI-06, CBT-22, plan
 * 35-06), on the committed content and through the session's own boot load:
 * their flight stats, masses, hulls, debris rows and warhead facts reach the
 * tables the simulation reads, and the populator knows neither.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  SESSION_CONTENT_LOADERS,
  loadSessionContent,
} from "../../../src/app/session/start-session.js";
import type { TrafficContent } from "../../../src/app/session/traffic.js";
import { loadMissileHulls } from "../../../src/content/ships-missiles.js";
import type { HullTable } from "../../../src/sim/combat/hit.js";
import { DEFAULT_FRAGMENT_CHANCE } from "../../../src/sim/world/debris.js";
import { warheadFor } from "../../../src/sim/world/warheads.js";
import { parseDat } from "../../../tools/oolite-ingest/convert/dat.js";
import { laveFixture } from "../../helpers/lave.js";

/** What Oolite's `shipdata.plist` and the vendored models give per missile. */
const MISSILES = [
  {
    key: "missile",
    type: "EQ_MISSILE",
    model: "oolite_missile.dat",
    mass: 525.3114013671875,
    ecmResponse: "explode",
  },
  {
    key: "ecm-proof-missile",
    type: "EQ_HARDENED_MISSILE",
    model: "oolite_missile_hardhead.dat",
    mass: 1015.2537841796875,
    ecmResponse: "hardened",
  },
] as const;

/** The float32 extremes of a vendored model's vertices, in Oolite's axes. */
function extremesOf(model: string): {
  readonly min: { x: number; y: number; z: number };
  readonly max: { x: number; y: number; z: number };
} {
  const path = join(process.cwd(), "third_party", "oolite", "Models", model);
  const { vertices } = parseDat(readFileSync(path, "utf8"), model);
  const xs = vertices.map((vertex) => Math.fround(vertex.x));
  const ys = vertices.map((vertex) => Math.fround(vertex.y));
  const zs = vertices.map((vertex) => Math.fround(vertex.z));
  return {
    min: { x: Math.min(...xs), y: Math.min(...ys), z: Math.min(...zs) },
    max: { x: Math.max(...xs), y: Math.max(...ys), z: Math.max(...zs) },
  };
}

describe("the missiles in a session with traffic", () => {
  let traffic: TrafficContent;
  let hulls: HullTable;

  beforeAll(async () => {
    const ctx: SessionState = createSessionState({
      system: laveFixture().system,
      saveStatus: "absent",
      saveSkipReason: "",
    });
    ctx.runtime.testFlags = { ...ctx.runtime.testFlags, traffic: true };
    const failures: string[] = [];
    await loadSessionContent(ctx, SESSION_CONTENT_LOADERS, (reason) => {
      failures.push(reason);
    });
    expect(failures).toEqual([]);
    if (ctx.core.npcTraffic === undefined || ctx.core.hulls === undefined) {
      throw new Error("the boot load installed no traffic content");
    }
    traffic = ctx.core.npcTraffic;
    hulls = ctx.core.hulls;
  });

  it.each(MISSILES)(
    "should give the flight table the stats of $key",
    ({ key }) => {
      const rows = traffic.flight.filter((row) => row.specKey === key);

      expect(rows).toEqual([
        expect.objectContaining({
          maxFlightSpeed: 750,
          thrust: 250,
          maxFlightPitch: 8,
          maxFlightRoll: 10,
          forwardWeapon: "EQ_WEAPON_NONE",
          aftWeapon: "EQ_WEAPON_NONE",
        }),
      ]);
    },
  );

  it.each(MISSILES)(
    "should give the step masses and the flight row the mass of $key",
    ({ key, mass }) => {
      expect(traffic.masses.filter((row) => row.specKey === key)).toEqual([
        { specKey: key, mass },
      ]);
      expect(traffic.flight.find((row) => row.specKey === key)?.mass).toBe(
        mass,
      );
    },
  );

  it.each(MISSILES)(
    "should give the hull table the octree of $key",
    async ({ key }) => {
      const compiled = (await loadMissileHulls()).find(
        (hull) => hull.key === key,
      );

      expect(hulls.get(key)).toEqual({
        collisionRadius: compiled?.collisionRadius,
        octree: compiled?.octree,
      });
    },
  );

  it.each(MISSILES)(
    "should give the debris hull of $key its mass, the default fragment chance and the box of its model",
    ({ key, mass, model }) => {
      expect(traffic.debris?.hulls.get(key)).toEqual({
        mass,
        fragmentChance: DEFAULT_FRAGMENT_CHANCE,
        boundingBox: extremesOf(model),
      });
    },
  );

  it.each(MISSILES)(
    "should give the warhead table the facts of $type",
    ({ key, type, mass, ecmResponse }) => {
      const facts = traffic.warheads?.get(type);

      expect(facts).toEqual({
        specKey: key,
        missileType: type,
        blastPower: 180,
        blastRadius: 32.5,
        blastShaping: Math.fround(0.1),
        proximity: 25,
        range: 30_000,
        ecmResponse,
        radius: hulls.get(key)?.collisionRadius,
        mass,
        maxEnergy: 5,
        energyRechargeRate: 0,
      });
      // The lookup by the entity's spec key reaches the same row.
      expect(warheadFor(traffic.warheads, key)).toBe(facts);
    },
  );

  it.each(MISSILES)(
    "should keep $key out of the populator's lists",
    ({ key }) => {
      const keys = [
        ...traffic.catalogue,
        ...traffic.records,
        ...traffic.populationRecords,
      ].map((record) => record.key);

      expect(keys).toContain("viper");
      expect(keys).not.toContain(key);
    },
  );
});
