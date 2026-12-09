// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's `ship.threatAssessment(full)` (Phase 23, plan 23-38):
 * `ShipThreatAssessment` (`src/Core/Scripting/OOJSShip.m:3797-3916`) with
 * `ShipThreatAssessmentWeapon` (`:3918-3924`) and the facing gate of
 * `weaponTypeIDForFacing:strict:NO` (`src/Core/Entities/ShipEntity.m:2906-2940`).
 *
 * Every expected value is written by hand from the C and the vendored
 * shipdata, as an explicit expression in the C's order, never computed by
 * calling the port. `f` is `Math.fround`: the C computes the speed, energy and
 * accuracy terms in `GLfloat`. The weapon threats are `equipment.plist`'s
 * `threat_assessment`: none -1, pulse 0, beam 0.5, mining -0.5, military 1.
 *
 * The player's assessment is read by a think inside a real `stepSim`: the
 * world's AI registry is replaced by a recorder (the `view-alert.test.ts`
 * pattern), so the facts reach the view exactly as the session builds them.
 * The formula cases never touch the registry.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { loadNpcCatalogue } from "../../../src/content/ships-npc.js";
import type { AiContext, AiModule } from "../../../src/sim/ai/types.js";
import {
  DEFAULT_LASER_MOUNTS,
  NO_LASER,
} from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import type { LaserMounts, MountKey } from "../../../src/sim/combat/mounts.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import {
  aiShipKindsFrom,
  flightTableFrom,
} from "../../../src/sim/npc/stats.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { npcStepFactsFor, stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/step.js";
import {
  MAIN_STATION_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import {
  BUOY_THREAT_HULL,
  STATION_THREAT_HULL,
  staticAccuracy,
  stationAccuracy,
} from "../../../src/sim/world/threat.js";
import { dictToMap } from "../../../tools/oolite-ingest/openstep/plist-value.js";
import type { PlistValue } from "../../../tools/oolite-ingest/openstep/plist-value.js";
import { parseOpenStep } from "../../../tools/oolite-ingest/openstep/parser.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import {
  shipThreatAssessment,
  WEAPON_THREAT_ASSESSMENT,
} from "../../../src/sim/world/threat.js";
import type { ThreatHull } from "../../../src/sim/world/threat.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { laveFixture } from "../../helpers/lave.js";

/** What the recorder's think read of the player. */
interface PlayerSeen {
  readonly full: number;
  readonly quick: number;
}

const probe = vi.hoisted(() => ({ seen: [] as PlayerSeen[] }));

vi.mock("../../../src/sim/ai/registry.js", () => {
  const module: AiModule = {
    think: (ctx: AiContext): void => {
      probe.seen.push({
        full: ctx.view.threatAssessment(ctx.view.playerId, true),
        quick: ctx.view.threatAssessment(ctx.view.playerId, false),
      });
    },
  };
  return {
    AI_REGISTRY: Object.freeze({
      "test-pilot": module,
      "flight-script": module,
      priority: module,
    }),
  };
});

const f = Math.fround;

/**
 * The player's Cobra Mk III: 350 m/s (cobra3-player `max_flight_speed`),
 * energy 256, four pylons (more than two: 0.5), no turrets.
 */
const PLAYER_BASE = 2.5 + f(50 / 1000) + f(56 / 1000) + 0.5 + 0;

const PULSE = "EQ_WEAPON_PULSE_LASER";
const BEAM = "EQ_WEAPON_BEAM_LASER";

/** adder: 240 m/s, energy 85, one missile, a fore pulse laser, `weapon_facings` 1. */
const ADDER_BASE = 2.5 + f(-60 / 1000) + f(-115 / 1000) + 1 / 5 + 0;
const ADDER_FULL = ADDER_BASE + f(f(0) / 5) + 0;

/** anaconda: 140 m/s, energy 500, seven missiles, fore and aft pulse lasers, facings 15. */
const ANACONDA_BASE =
  2.5 + f(-160 / 1000) + f(-60 / 500) + f(300 / 1000) + 0.5 + 0;
const ANACONDA_FULL = ANACONDA_BASE + f(f(0) / 5) + 0 + (1 + 0);

/** cobra3-trader: 300 m/s, energy 256, four missiles, a fore beam laser, facings 15. */
const COBRA_TRADER_BASE = 2.5 + f(0 / 1000) + f(56 / 1000) + 0.5 + 0;

describe("WEAPON_THREAT_ASSESSMENT", () => {
  it("should be the threat_assessment of each weapon in the compiled equipment", () => {
    // Arrange
    const catalogue = compiledWeaponThreats();

    // Act
    const table = Object.entries(WEAPON_THREAT_ASSESSMENT);

    // Assert
    expect(table).toEqual(
      Object.keys(WEAPON_THREAT_ASSESSMENT).map((key) => [
        key,
        catalogue.get(key),
      ]),
    );
  });

  it("should hold equipment.plist's values: none -1, pulse 0, beam 0.5, mining -0.5, military 1", () => {
    // Act
    const table = Object.entries(WEAPON_THREAT_ASSESSMENT);

    // Assert
    expect(table).toEqual([
      ["EQ_WEAPON_NONE", -1],
      ["EQ_WEAPON_PULSE_LASER", 0],
      ["EQ_WEAPON_BEAM_LASER", 0.5],
      ["EQ_WEAPON_MINING_LASER", -0.5],
      ["EQ_WEAPON_MILITARY_LASER", 1],
    ]);
  });
});

describe("shipThreatAssessment", () => {
  it("should assess an adder", () => {
    // Arrange
    const adder = hull({
      maxFlightSpeed: 240,
      maxEnergy: 85,
      missileCapacity: 1,
      weaponFacings: 1,
      weapons: mounts({ fore: PULSE }),
    });

    // Act
    const full = shipThreatAssessment(adder, true);
    const quick = shipThreatAssessment(adder, false);

    // Assert: 2.525 and 2.775
    expect(full).toBe(ADDER_FULL);
    expect(quick).toBe(ADDER_BASE + 0.25);
  });

  it("should assess an anaconda, its aft laser counting in full", () => {
    // Arrange
    const anaconda = hull({
      maxFlightSpeed: 140,
      maxEnergy: 500,
      missileCapacity: 7,
      weaponFacings: 15,
      weapons: mounts({ fore: PULSE, aft: PULSE }),
    });

    // Act
    const full = shipThreatAssessment(anaconda, true);
    const quick = shipThreatAssessment(anaconda, false);

    // Assert: 4.02 and 3.52
    expect(full).toBe(ANACONDA_FULL);
    expect(quick).toBe(ANACONDA_BASE + 0.5);
  });

  it("should floor an unarmed shuttle's full assessment at 0.1 and add 0.5 for facings 0 in quick", () => {
    // Arrange
    const shuttle = hull({
      maxFlightSpeed: 80,
      maxEnergy: 120,
      missileCapacity: 0,
      weaponFacings: 0,
    });
    const base = 2.5 + f(-220 / 1000) + f(-120 / 500) + f(-80 / 1000) + 0 + 0;

    // Act
    const full = shipThreatAssessment(shuttle, true);
    const quick = shipThreatAssessment(shuttle, false);

    // Assert: the full sum base + 0 - 1 - 1.5 is negative; quick is 2.46
    expect(full).toBe(0.1);
    expect(quick).toBe(base + 0.5);
  });

  it("should add an asp's accuracy, beam laser and fuel injection in full", () => {
    // Arrange
    const asp = hull({
      maxFlightSpeed: 400,
      maxEnergy: 350,
      missileCapacity: 1,
      weaponFacings: 3,
      weapons: mounts({ fore: BEAM }),
      hasFuelInjection: true,
      pilot: { kind: "npc", accuracy: 2.5 },
    });
    const base = 2.5 + f(100 / 1000) + f(150 / 1000) + 1 / 5 + 0;

    // Act
    const full = shipThreatAssessment(asp, true);
    const quick = shipThreatAssessment(asp, false);

    // Assert: 4.45 and 3.45
    expect(full).toBe(base + f(f(2.5) / 5) + 0.5 + 0.5);
    expect(quick).toBe(base + 0.5);
  });

  it("should divide a fleeing anaconda's assessment by five", () => {
    // Arrange
    const anaconda = hull({
      maxFlightSpeed: 140,
      maxEnergy: 500,
      missileCapacity: 7,
      weaponFacings: 15,
      weapons: mounts({ fore: PULSE, aft: PULSE }),
      isFleeing: true,
    });

    // Act
    const full = shipThreatAssessment(anaconda, true);

    // Assert: 0.804
    expect(full).toBe(ANACONDA_FULL * 0.2);
  });

  it("should ignore an aft laser on a hull whose aft facing bit is clear", () => {
    // Arrange
    const adder = hull({
      maxFlightSpeed: 240,
      maxEnergy: 85,
      missileCapacity: 1,
      weaponFacings: 1,
      weapons: mounts({ fore: PULSE, aft: BEAM }),
    });

    // Act
    const full = shipThreatAssessment(adder, true);

    // Assert
    expect(full).toBe(ADDER_FULL);
  });

  it("should add one plus the threat of an aft laser on a hull that mounts aft", () => {
    // Arrange
    const plain = hull({
      maxFlightSpeed: 300,
      maxEnergy: 256,
      missileCapacity: 4,
      weaponFacings: 15,
      weapons: mounts({ fore: BEAM }),
    });
    const withAft = { ...plain, weapons: mounts({ fore: BEAM, aft: BEAM }) };

    // Act
    const before = shipThreatAssessment(plain, true);
    const after = shipThreatAssessment(withAft, true);

    // Assert: 3.556 and 5.056
    expect(before).toBe(COBRA_TRADER_BASE + f(f(0) / 5) + 0.5);
    expect(after).toBe(COBRA_TRADER_BASE + f(f(0) / 5) + 0.5 + (1 + 0.5));
  });

  it("should add a fifth of a side laser's threat plus 0.2", () => {
    // Arrange
    const sides = hull({
      maxFlightSpeed: 300,
      maxEnergy: 256,
      missileCapacity: 4,
      weaponFacings: 15,
      weapons: mounts({ fore: BEAM, port: BEAM, starboard: PULSE }),
    });

    // Act
    const full = shipThreatAssessment(sides, true);

    // Assert
    expect(full).toBe(
      COBRA_TRADER_BASE + f(f(0) / 5) + 0.5 + (0.2 + 0.5 / 5) + (0.2 + 0 / 5),
    );
  });

  it("should count a Thargoid mothership's quick assessment half again and five more", () => {
    // Arrange
    const mothership = hull({
      maxFlightSpeed: 300,
      maxEnergy: 200,
      missileCapacity: 0,
      weaponFacings: 15,
      isThargoid: true,
      isMothership: true,
    });
    const base = 2.5 + f(0 / 1000) + f(0 / 1000) + 0 + 0;

    // Act
    const quick = shipThreatAssessment(mothership, false);
    const warship = shipThreatAssessment(
      { ...mothership, isMothership: false },
      false,
    );

    // Assert
    expect(quick).toBe(base * 1.5 + 5);
    expect(warship).toBe(base * 1.5);
  });
});

describe("WorldView.threatAssessment of an NPC in a real world step", () => {
  it("should read a cobra3-trader's full and quick assessment and its top speed during its think", async () => {
    // Arrange
    const catalogue = await loadNpcCatalogue();
    const facts: NpcStepFacts = {
      flight: flightTableFrom(catalogue),
      system: { ...rowSystemFacts(), shipKinds: aiShipKindsFrom(catalogue) },
    };
    const world = createWorld(1);
    const trader = spawnThinker(world, "cobra3-trader", 256);
    trader.steer.accuracy = -1.7;
    const base = COBRA_TRADER_BASE;

    // Act
    const seen = readInThink(world, trader.id, facts);

    // Assert
    expect(seen).toEqual({
      full: base + f(f(-1.7) / 5) + 0.5,
      quick: base + 0.5,
      maxSpeed: 300,
    });
  });
});

describe("WorldView.threatAssessment of the player through a real stepSim", () => {
  it("should assess the Cobra with its score, a fore pulse laser and no extras", () => {
    // Arrange
    const combat = withKills(64);

    // Act
    const seen = playerThreatInStep(combat, {
      combat: { mounts: DEFAULT_LASER_MOUNTS },
    });

    // Assert
    expect(seen).toEqual({
      full: PLAYER_BASE + Math.pow(64, 0.33) / 10 + 0,
      quick: PLAYER_BASE + 0.5,
    });
  });

  it("should add 0.5 each for owned ECM and fuel injection to the full assessment only", () => {
    // Arrange
    const combat = withKills(64);
    const options: StepOptions = {
      combat: { mounts: DEFAULT_LASER_MOUNTS },
      equipment: new Set(["EQ_ECM", "EQ_FUEL_INJECTION"]),
    };

    // Act
    const seen = playerThreatInStep(combat, options);

    // Assert
    expect(seen).toEqual({
      full: PLAYER_BASE + Math.pow(64, 0.33) / 10 + 0 + 0.5 + 0.5,
      quick: PLAYER_BASE + 0.5,
    });
  });

  it("should add one plus the beam's threat for an aft beam laser", () => {
    // Arrange
    const combat = withKills(64);
    const mounts: LaserMounts = { ...DEFAULT_LASER_MOUNTS, aft: BEAM };

    // Act
    const seen = playerThreatInStep(combat, { combat: { mounts } });

    // Assert
    expect(seen.full).toBe(
      PLAYER_BASE + Math.pow(64, 0.33) / 10 + 0 + (1 + 0.5),
    );
  });

  it("should cap the score term at a tally of 6400", () => {
    // Arrange
    const options: StepOptions = { combat: { mounts: DEFAULT_LASER_MOUNTS } };

    // Act
    const capped = playerThreatInStep(withKills(10_000), options);

    // Assert
    expect(capped.full).toBe(PLAYER_BASE + Math.pow(6400, 0.33) / 10 + 0);
  });

  it("should count an empty fore mount as no forward weapon when the step has no lasers", () => {
    // Arrange
    const combat = withKills(0);

    // Act
    const seen = playerThreatInStep(combat, undefined);

    // Assert
    expect(seen.full).toBe(PLAYER_BASE + Math.pow(0, 0.33) / 10 + -1 - 1.5);
  });

  it("should answer 0 for the player without a combat state", () => {
    // Act
    const seen = playerThreatInStep(undefined, undefined);

    // Assert
    expect(seen).toEqual({ full: 0, quick: 0 });
  });
});

describe("npcStepFactsFor and the player's threat facts", () => {
  it("should leave the player's threat out without the flight config, so the player answers 0", () => {
    // Arrange
    const world = createWorld(1);
    const player = flyingFar();
    const facts = npcStepFactsFor(undefined, withKills(64), {
      player,
      layout,
      world,
    });

    // Act
    const view = createWorldView(world, player, layout, 0, undefined, facts);

    // Assert
    expect(facts.playerThreat).toBeUndefined();
    expect(view.threatAssessment(PLAYER_ID, true)).toBe(0);
  });
});

// Helpers

const { layout, config } = laveFixture();

/** The compiled equipment's `weapon_info.threat_assessment` by key. */
function compiledWeaponThreats(): ReadonlyMap<string, number> {
  const schema = z.array(
    z.looseObject({
      key: z.string(),
      conditions: z.looseObject({
        weapon_info: z
          .looseObject({ threat_assessment: z.number().optional() })
          .optional(),
      }),
    }),
  );
  const path = join(process.cwd(), "src/content/generated/equipment.json");
  const entries = schema.parse(JSON.parse(readFileSync(path, "utf8")));
  const threats = new Map<string, number>();
  for (const entry of entries) {
    const threat = entry.conditions.weapon_info?.threat_assessment;
    if (threat !== undefined) threats.set(entry.key, threat);
  }
  return threats;
}

/** A hull with no speed, energy or weapons unless the test names them. */
function hull(overrides: Partial<ThreatHull>): ThreatHull {
  return {
    maxFlightSpeed: 0,
    maxEnergy: 0,
    missileCapacity: 0,
    turretCount: 0,
    weaponFacings: 0,
    weapons: mounts({}),
    hasEcm: false,
    hasFuelInjection: false,
    isThargoid: false,
    isMothership: false,
    isFleeing: false,
    pilot: { kind: "npc", accuracy: 0 },
    ...overrides,
  };
}

function mounts(
  fit: Partial<Record<keyof LaserMounts, MountKey>>,
): LaserMounts {
  return {
    fore: fit.fore ?? NO_LASER,
    aft: fit.aft ?? NO_LASER,
    port: fit.port ?? NO_LASER,
    starboard: fit.starboard ?? NO_LASER,
  };
}

function spawnThinker(world: World, specKey: string, maxEnergy: number) {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7, 200_000, 0),
      orientation: identity(),
      radius: 20,
      maxEnergy,
      ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function flyingFar(): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.position = vec(1e7, 0, 0);
  return state;
}

function withKills(kills: number): PlayerCombatState {
  const combat = createPlayerCombatState();
  combat.standing.kills = kills;
  return combat;
}

/** One real `stepSim`: what an observer's think read of the player's threat. */
function playerThreatInStep(
  combat: PlayerCombatState | undefined,
  options: StepOptions | undefined,
): PlayerSeen {
  const world = createWorld(1);
  spawnThinker(world, "test-ship", 100);
  probe.seen = [];
  stepSim(
    flyingFar(),
    world,
    layout,
    config,
    ZERO_INTENT,
    [],
    DT,
    options,
    combat,
  );
  const [seen] = probe.seen;
  if (seen === undefined || probe.seen.length !== 1) {
    throw new Error(`expected one think, saw ${String(probe.seen.length)}`);
  }
  return seen;
}

interface Seen {
  readonly full: number;
  readonly quick: number;
  readonly maxSpeed: number | undefined;
}

/** What `id`'s own think reads of itself during one real `stepWorld`. */
function readInThink(world: World, id: EntityId, facts: NpcStepFacts): Seen {
  const seen: Seen[] = [];
  const module: AiModule = {
    think: (ctx: AiContext) => {
      if (ctx.self !== id) return;
      seen.push({
        full: ctx.view.threatAssessment(id, true),
        quick: ctx.view.threatAssessment(id, false),
        maxSpeed: ctx.view.ship(id)?.maxSpeed,
      });
    },
  };
  stepWorld(world, flyingFar(), layout, DT, { "test-pilot": module }, facts);
  const [first] = seen;
  if (first === undefined || seen.length !== 1) {
    throw new Error(`expected one think, saw ${String(seen.length)}`);
  }
  return first;
}

describe("the hulls and the accuracy of the main station and the buoys (plan 25-12)", () => {
  it.each([
    "oolite_template_coriolis-station",
    "oolite_template_dodecahedron-station",
    "oolite_template_icosahedron-station",
  ])("should hold the shipdata facts of %s", (key) => {
    // Arrange
    const entry = shipdataEntry(key);

    // Act
    const hull = hullOfShipdata(entry);

    // Assert
    expect(hull).toEqual(STATION_THREAT_HULL);
  });

  it("should hold the shipdata facts of the buoy template", () => {
    // Arrange
    const entry = shipdataEntry("oolite_template_buoy");

    // Act
    const hull = hullOfShipdata(entry);

    // Assert
    expect(hull).toEqual(BUOY_THREAT_HULL);
  });

  it("should draw the station's accuracy in -5 to 5, once for a world's life, without touching its stream", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), (seed) => {
        // Arrange
        const world = createWorld(seed);
        const rng = world.rng;

        // Act
        const first = stationAccuracy(world);
        const again = stationAccuracy(world);

        // Assert
        expect(first).toBeGreaterThanOrEqual(-5);
        // A float32 of r * 10 - 5 can round up to 5 itself.
        expect(first).toBeLessThanOrEqual(5);
        expect(again).toBe(first);
        expect(first).toBe(Math.fround(first));
        expect(world.rng).toBe(rng);
      }),
    );
  });

  it("should give different worlds different station accuracies", () => {
    // Arrange
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

    // Act
    const values = seeds.map((seed) => stationAccuracy(createWorld(seed)));

    // Assert
    expect(new Set(values).size).toBe(seeds.length);
  });

  it("should give the station and each buoy an accuracy of its own", () => {
    // Arrange
    const world = createWorld(25_12);

    // Act
    const values = [
      MAIN_STATION_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
    ].map((id) => staticAccuracy(world, id));

    // Assert
    expect(new Set(values).size).toBe(3);
  });
});

/** One entry of the vendored `shipdata.plist`, by key. */
function shipdataEntry(key: string): ReadonlyMap<string, PlistValue> {
  const source = "third_party/oolite/Config/shipdata.plist";
  const plist = parseOpenStep(readFileSync(source, "utf8"), source);
  if (plist.kind !== "dict") throw new Error("shipdata is not a dictionary");
  const entry = dictToMap(plist).get(key);
  if (entry?.kind !== "dict") throw new Error(`no entry ${key}`);
  return dictToMap(entry);
}

/** The text or number of a plist value, undefined when absent. */
function scalar(value: PlistValue | undefined): string | number | undefined {
  if (value === undefined) return undefined;
  if (value.kind === "integer" || value.kind === "real") return value.value;
  if (value.kind === "string") return value.value;
  if (value.kind === "bool") return value.value ? "yes" : "no";
  throw new Error(`not a scalar: ${value.kind}`);
}

/**
 * The `ThreatHull` facts an entry gives, with Oolite's defaults for absent
 * keys (`ShipEntity.m:298`, `:326`); a key that would change the answer and
 * that the projection does not read fails the test.
 */
function hullOfShipdata(entry: ReadonlyMap<string, PlistValue>) {
  for (const key of [
    "max_missiles",
    "aft_weapon_type",
    "port_weapon_type",
    "starboard_weapon_type",
    "has_fuel_injection",
    "weapon_facings",
  ]) {
    expect(entry.has(key), key).toBe(false);
  }
  const subentities = entry.get("subentities");
  const turrets =
    subentities?.kind === "array"
      ? subentities.values.filter(
          (item: PlistValue) =>
            item.kind === "dict" &&
            scalar(dictToMap(item).get("type")) === "ball_turret",
        ).length
      : 0;
  const ecm = scalar(entry.get("has_ecm"));
  expect(scalar(entry.get("forward_weapon_type"))).toBe("WEAPON_NONE");
  return {
    maxFlightSpeed: Number(scalar(entry.get("max_flight_speed")) ?? 0),
    maxEnergy: Number(scalar(entry.get("max_energy"))),
    missileCapacity: Number(scalar(entry.get("missiles")) ?? 0),
    turretCount: turrets,
    weaponFacings: 15,
    weapons: {
      fore: NO_LASER,
      aft: NO_LASER,
      port: NO_LASER,
      starboard: NO_LASER,
    },
    hasEcm: ecm === "yes" || ecm === "true" || ecm === 1,
    hasFuelInjection: false,
    isThargoid: false,
    isMothership: false,
    isFleeing: false,
  };
}
