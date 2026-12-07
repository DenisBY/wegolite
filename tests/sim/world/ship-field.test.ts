// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * NPC ships in mass lock and jump blockage (WORLD-10, simulation half).
 *
 * Expected values come from the rules, not from running the code under test:
 * a ship of a locking scan class locks strictly inside 25,600 m (Oolite
 * PlayerEntity.m line 2936, class switch lines 3044-3061), and a ship blocks a
 * completing jump when `0.1 x mass > d^2` and `d^2 < 25,600^2`
 * (ShipEntity.m lines 12498-12531). The squared-distance arithmetic in the
 * blockage rows is written out in each comment.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { ControlIntent } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { torusFactor } from "../../../src/sim/flight/torus.js";
import {
  HYPERSPACE_COUNTDOWN_STEPS,
  NAV_BUOY_HULL_MASS,
  NAV_BUOY_MASS,
} from "../../../src/sim/hyperspace/countdown.js";
import type { Command } from "../../../src/sim/commands.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { add, identity, scale, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { SCAN_CLASSES } from "../../../src/sim/world/ids.js";
import type { ScanClass } from "../../../src/sim/world/ids.js";
import { NO_ENTITY } from "../../../src/sim/world/ids.js";
import {
  NON_LOCKING_SCAN_CLASSES,
  createShipField,
  precedesInSortedEntities,
} from "../../../src/sim/world/ship-field.js";
import type { ShipMass } from "../../../src/sim/world/ship-field.js";
import {
  createWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import type { EntityKind } from "../../../src/sim/world/ids.js";
import {
  FIXTURE_PLATE,
  FIXTURE_POD,
  FIXTURE_WRECKS,
  debrisFixture,
} from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();
const RANGE = layout.scannerRange;

/** The Phase 10 compiled masses (ships-npc.json), used as fixtures. */
const VIPER_MASS = 34_040.6796875;
const KRAIT_MASS = 93_291.40625;
const MASSES: readonly ShipMass[] = [
  { specKey: "viper", mass: VIPER_MASS },
  { specKey: "krait", mass: KRAIT_MASS },
];

/** Spawn one inert ship (no AI) and return it. */
function addShip(
  world: World,
  position: Vec3,
  scanClass: ScanClass = "CLASS_NEUTRAL",
  specKey = "viper",
) {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass,
      position,
      orientation: identity(),
      radius: 50,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * Spawn one debris piece the way the kill path does (`kind` "cargo" for a pod
 * or a plate with `CLASS_CARGO`, "wreckage" for a wreck with
 * `CLASS_NO_DRAW`) and return it.
 */
function addDebris(
  world: World,
  position: Vec3,
  specKey: string,
  radius: number,
  kind: Extract<EntityKind, "cargo" | "wreckage"> = "cargo",
) {
  const result = spawnEntity(
    world,
    {
      kind,
      specKey,
      scanClass: kind === "cargo" ? "CLASS_CARGO" : "CLASS_NO_DRAW",
      position,
      orientation: identity(),
      radius,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** A world holding one ship `distance` metres along +X from the origin. */
function worldWithShipAt(
  distance: number,
  scanClass: ScanClass = "CLASS_NEUTRAL",
  specKey = "viper",
): World {
  const world = createWorld(1);
  addShip(world, vec(distance, 0, 0), scanClass, specKey);
  return world;
}

const ORIGIN = vec(0, 0, 0);

describe("ship field: mass lock (WORLD-10)", () => {
  it("locks for a neutral ship strictly inside 25,600 m and not at the boundary", () => {
    // Strict, Oolite PlayerEntity.m line 2936: `zero_distance < SCANNER_MAX_RANGE2`.
    expect(
      createShipField(worldWithShipAt(25_599), undefined, undefined).massLocked(
        ORIGIN,
        RANGE,
      ),
    ).toBe(true);
    expect(
      createShipField(worldWithShipAt(25_600), undefined, undefined).massLocked(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
    expect(
      createShipField(worldWithShipAt(25_601), undefined, undefined).massLocked(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
  });

  it("measures centre to centre in three dimensions", () => {
    const world = createWorld(1);
    // 15,000 / 15,000 / 15,000 has d^2 = 6.75e8 > 25,600^2 = 6.5536e8: outside.
    addShip(world, vec(15_000, 15_000, 15_000));
    expect(
      createShipField(world, undefined, undefined).massLocked(ORIGIN, RANGE),
    ).toBe(false);
    // 14,000 on each axis has d^2 = 5.88e8 < 6.5536e8: inside.
    const inside = createWorld(1);
    addShip(inside, vec(14_000, 14_000, 14_000));
    expect(
      createShipField(inside, undefined, undefined).massLocked(ORIGIN, RANGE),
    ).toBe(true);
  });

  it("locks for the police class and for the other locking classes", () => {
    expect(
      createShipField(
        worldWithShipAt(100, "CLASS_POLICE"),
        undefined,
        undefined,
      ).massLocked(ORIGIN, RANGE),
    ).toBe(true);
    const locking = SCAN_CLASSES.filter(
      (scanClass) => !NON_LOCKING_SCAN_CLASSES.includes(scanClass),
    );
    // Oolite's `default:` branch locks every class not listed as exempt.
    expect(locking).toContain("CLASS_NEUTRAL");
    expect(locking).toContain("CLASS_POLICE");
    expect(locking).toContain("CLASS_MILITARY");
    for (const scanClass of locking) {
      expect(
        createShipField(
          worldWithShipAt(100, scanClass),
          undefined,
          undefined,
        ).massLocked(ORIGIN, RANGE),
        scanClass,
      ).toBe(true);
    }
  });

  it("names exactly the seven non-locking classes of PlayerEntity.m lines 3044-3061", () => {
    expect([...NON_LOCKING_SCAN_CLASSES].sort()).toEqual(
      [
        "CLASS_NO_DRAW",
        "CLASS_PLAYER",
        "CLASS_BUOY",
        "CLASS_ROCK",
        "CLASS_CARGO",
        "CLASS_MINE",
        "CLASS_VISUAL_EFFECT",
      ].sort(),
    );
    for (const scanClass of NON_LOCKING_SCAN_CLASSES) {
      expect(
        createShipField(
          worldWithShipAt(100, scanClass),
          undefined,
          undefined,
        ).massLocked(ORIGIN, RANGE),
        scanClass,
      ).toBe(false);
    }
  });

  it("ignores a dead ship and an empty world", () => {
    const world = createWorld(1);
    const ship = addShip(world, vec(100, 0, 0));
    expect(
      createShipField(world, undefined, undefined).massLocked(ORIGIN, RANGE),
    ).toBe(true);
    killEntity(world, ship.id);
    expect(
      createShipField(world, undefined, undefined).massLocked(ORIGIN, RANGE),
    ).toBe(false);
    expect(
      createShipField(createWorld(1), undefined, undefined).massLocked(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
  });

  it("skips a dead ship but still sees a live one behind it", () => {
    const world = createWorld(1);
    const dead = addShip(world, vec(100, 0, 0));
    addShip(world, vec(200, 0, 0));
    killEntity(world, dead.id);
    expect(
      createShipField(world, undefined, undefined).massLocked(ORIGIN, RANGE),
    ).toBe(true);
  });
});

/** 120 km from the station, away from the planet: outside every body's lock. */
const OPEN_SPACE: Vec3 = sub(
  layout.station.position,
  scale(layout.stationToPlanet, 120_000),
);

function flightStep(
  state: FlightState,
  intent: ControlIntent = ZERO_INTENT,
  commands: readonly Command[] = [],
): SimEvent[] {
  return stepFlight(state, layout, config, intent, commands, DT);
}

/** Launch, skip the cinematic, and teleport to open space in `inFlight`. */
function flyingInOpenSpace(): FlightState {
  const state = initFlightState(layout);
  flightStep(state, ZERO_INTENT, [{ kind: "launch" }]);
  flightStep(state, ZERO_INTENT, [{ kind: "skipLaunch" }]);
  state.position = OPEN_SPACE;
  state.speed = config.maxSpeed;
  return state;
}

function simStep(
  state: FlightState,
  world: World | undefined,
  commands: readonly Command[] = [],
  options?: StepOptions,
): SimEvent[] {
  return stepSim(
    state,
    world,
    layout,
    config,
    ZERO_INTENT,
    commands,
    DT,
    options,
  );
}

const toggle: readonly Command[] = [{ kind: "toggleTorus" }];

describe("ship field: the torus through stepSim (WORLD-10)", () => {
  it("refuses to engage with a locking ship 10 km away", () => {
    const state = flyingInOpenSpace();
    const world = createWorld(3);
    addShip(world, add(OPEN_SPACE, vec(10_000, 0, 0)));

    const events = simStep(state, world, toggle);

    expect(state.torus.engaged).toBe(false);
    expect(state.torus.massLocked).toBe(true);
    // The same refused-request event as a body-caused lock (todo 2026-11-10).
    expect(events).toContainEqual({ kind: "torusRefused", reason: "massLock" });
    expect(events.some((e) => e.kind === "torusDisengaged")).toBe(false);
  });

  it("engages when the same ship is 30 km away", () => {
    const state = flyingInOpenSpace();
    const world = createWorld(3);
    addShip(world, add(OPEN_SPACE, vec(30_000, 0, 0)));

    simStep(state, world, toggle);

    expect(state.torus.engaged).toBe(true);
    expect(state.torus.massLocked).toBe(false);
  });

  it("does not lock for a non-locking class 10 km away", () => {
    const state = flyingInOpenSpace();
    const world = createWorld(3);
    addShip(world, add(OPEN_SPACE, vec(10_000, 0, 0)), "CLASS_CARGO");

    simStep(state, world, toggle);

    expect(state.torus.engaged).toBe(true);
  });

  it("disengages a running torus when a ship comes inside the range", () => {
    const state = flyingInOpenSpace();
    const world = createWorld(3);
    const ship = addShip(world, add(OPEN_SPACE, vec(40_000, 0, 0)));
    simStep(state, world, toggle);
    expect(state.torus.engaged).toBe(true);
    const factor = state.torus.factor;
    expect(factor).toBeGreaterThan(torusFactor(0));

    // The ship drifts in between ticks.
    ship.position = add(state.position, vec(10_000, 0, 0));
    const events = simStep(state, world);

    expect(state.torus.engaged).toBe(false);
    expect(state.torus.massLocked).toBe(true);
    expect(events).toContainEqual({ kind: "massLockChanged", locked: true });
    expect(events).toContainEqual({
      kind: "torusDisengaged",
      reason: "massLock",
    });
  });

  it("flies identically with no world, an empty world and an undefined ship-mass list", () => {
    const run = (world: World | undefined): string => {
      const state = flyingInOpenSpace();
      const log: string[] = [];
      for (let i = 0; i < 30; i += 1) {
        const events = simStep(state, world, i === 0 ? toggle : []);
        log.push(
          JSON.stringify([state.position, state.speed, state.torus, events]),
        );
      }
      return log.join("\n");
    };
    const bare = run(undefined);
    expect(run(createWorld(9))).toBe(bare);
  });
});

describe("ship field: jump blockage radius (WORLD-10)", () => {
  it("blocks a viper at 58.0 m and not at 58.5 m", () => {
    // 0.1 x 34,040.6796875 = 3,404.07 m^2. 58.0^2 = 3,364 is inside it;
    // 58.5^2 = 3,422.25 is outside it.
    expect(
      createShipField(worldWithShipAt(58), MASSES, undefined).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(true);
    expect(
      createShipField(worldWithShipAt(58.5), MASSES, undefined).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
  });

  it("uses the mass of the ship's own specKey", () => {
    // A krait's 0.1 x 93,291.40625 = 9,329.14 m^2 gives a radius of 96.59 m: it
    // blocks at 96 m where the viper's 58.34 m radius would not.
    const krait = (distance: number) =>
      createShipField(
        worldWithShipAt(distance, "CLASS_NEUTRAL", "krait"),
        MASSES,
        undefined,
      );
    expect(krait(96).blocks(ORIGIN, RANGE)).toBe(true);
    expect(krait(97).blocks(ORIGIN, RANGE)).toBe(false);
    expect(
      createShipField(worldWithShipAt(96), MASSES, undefined).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
  });

  it("counts a ship of any scan class, as Oolite's loop does", () => {
    // checkShipsInVicinityForWitchJumpExit tests every ship, not only the
    // locking classes: a cargo pod with a mass blocks too.
    expect(
      createShipField(
        worldWithShipAt(50, "CLASS_CARGO"),
        MASSES,
        undefined,
      ).blocks(ORIGIN, RANGE),
    ).toBe(true);
  });

  it("never blocks for a missing, non-finite or non-positive mass", () => {
    const at = (masses: readonly ShipMass[] | undefined): boolean =>
      createShipField(worldWithShipAt(1), masses, undefined).blocks(
        ORIGIN,
        RANGE,
      );
    expect(at(undefined)).toBe(false);
    expect(at([])).toBe(false);
    expect(at([{ specKey: "krait", mass: KRAIT_MASS }])).toBe(false);
    expect(at([{ specKey: "viper", mass: Number.NaN }])).toBe(false);
    expect(at([{ specKey: "viper", mass: Number.POSITIVE_INFINITY }])).toBe(
      false,
    );
    expect(at([{ specKey: "viper", mass: 0 }])).toBe(false);
    expect(at([{ specKey: "viper", mass: -5 }])).toBe(false);
    // The control: the same ship with a sane mass does block.
    expect(at([{ specKey: "viper", mass: VIPER_MASS }])).toBe(true);
  });

  it("never blocks for a dead ship", () => {
    const world = createWorld(1);
    const ship = addShip(world, vec(10, 0, 0));
    expect(
      createShipField(world, MASSES, undefined).blocks(ORIGIN, RANGE),
    ).toBe(true);
    killEntity(world, ship.id);
    expect(
      createShipField(world, MASSES, undefined).blocks(ORIGIN, RANGE),
    ).toBe(false);
  });

  it("never blocks beyond the scanner range, even with a huge mass", () => {
    const huge: readonly ShipMass[] = [{ specKey: "viper", mass: 1e15 }];
    // 0.1 x 1e15 = 1e14 > d^2 at both distances; only the range clause differs.
    expect(
      createShipField(worldWithShipAt(25_599), huge, undefined).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(true);
    expect(
      createShipField(worldWithShipAt(25_600), huge, undefined).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
    expect(
      createShipField(worldWithShipAt(30_000), huge, undefined).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
  });
});

/**
 * The blocking ship Oolite's loop names (plan 23-32):
 * `checkShipsInVicinityForWitchJumpExit` walks `sortedEntities`, sorted by the
 * squared distance from the player (Universe.m:5084-5099; an equal distance
 * keeps the order of addition), and returns the first ship that blocks
 * (ShipEntity.m:12513-12531). Wegolite's ids rise with the order of addition,
 * so a tie goes to the lower id.
 */
describe("ship field: the blocking ship in Oolite's sorted order (plan 23-32)", () => {
  it("names the nearer of two blockers, even when it was added later", () => {
    // Viper radius 58.34 m, krait radius 96.59 m: both block at the origin.
    // The krait (added first, lower id) is 90 m away, the viper 40 m away.
    const world = createWorld(1);
    const farther = addShip(world, vec(90, 0, 0), "CLASS_NEUTRAL", "krait");
    const nearer = addShip(world, vec(0, 40, 0));
    expect(farther.id).toBeLessThan(nearer.id);
    expect(
      createShipField(world, MASSES, undefined).blockingShip(ORIGIN, RANGE),
    ).toBe(nearer.id);
  });

  it("names the lower id of two blockers at the same distance", () => {
    const world = createWorld(1);
    const first = addShip(world, vec(0, 0, 30));
    const second = addShip(world, vec(-30, 0, 0));
    expect(first.id).toBeLessThan(second.id);
    expect(
      createShipField(world, MASSES, undefined).blockingShip(ORIGIN, RANGE),
    ).toBe(first.id);
  });

  it("skips a nearer ship that does not block for the farther one that does", () => {
    // The kind at 10 m has no mass entry and never blocks; the viper at 40 m does.
    const world = createWorld(1);
    addShip(world, vec(10, 0, 0), "CLASS_NEUTRAL", "no-such-kind");
    const blocker = addShip(world, vec(40, 0, 0));
    expect(
      createShipField(world, MASSES, undefined).blockingShip(ORIGIN, RANGE),
    ).toBe(blocker.id);
  });

  it("returns NO_ENTITY when no ship blocks", () => {
    expect(
      createShipField(createWorld(1), MASSES, undefined).blockingShip(
        ORIGIN,
        RANGE,
      ),
    ).toBe(NO_ENTITY);
    expect(
      createShipField(worldWithShipAt(70), MASSES, undefined).blockingShip(
        ORIGIN,
        RANGE,
      ),
    ).toBe(NO_ENTITY);
    expect(
      createShipField(worldWithShipAt(10), undefined, undefined).blockingShip(
        ORIGIN,
        RANGE,
      ),
    ).toBe(NO_ENTITY);
    const world = createWorld(1);
    const ship = addShip(world, vec(10, 0, 0));
    killEntity(world, ship.id);
    expect(
      createShipField(world, MASSES, undefined).blockingShip(ORIGIN, RANGE),
    ).toBe(NO_ENTITY);
  });

  it("agrees with blocks on whether any ship blocks", () => {
    for (const distance of [0, 30, 58, 58.5, 96, 97, 25_599, 30_000]) {
      for (const specKey of ["viper", "krait", "no-such-kind"]) {
        const field = createShipField(
          worldWithShipAt(distance, "CLASS_NEUTRAL", specKey),
          MASSES,
          undefined,
        );
        expect(field.blockingShip(ORIGIN, RANGE) !== NO_ENTITY).toBe(
          field.blocks(ORIGIN, RANGE),
        );
      }
    }
  });

  it("orders by squared distance first and by id only on a tie", () => {
    expect(precedesInSortedEntities(100, 200, 400, 101)).toBe(true);
    expect(precedesInSortedEntities(400, 101, 100, 200)).toBe(false);
    expect(precedesInSortedEntities(100, 101, 100, 200)).toBe(true);
    expect(precedesInSortedEntities(100, 200, 100, 101)).toBe(false);
    expect(precedesInSortedEntities(100, 101, 100, 101)).toBe(false);
  });
});

interface ChartSystem {
  readonly id: string;
  readonly name: string;
  readonly chartX: number;
  readonly chartY: number;
}

const chart = JSON.parse(
  readFileSync(
    new URL("../../../src/content/generated/systems/g0.json", import.meta.url),
    "utf8",
  ),
) as ChartSystem[];

function chartSystem(name: string): ChartSystem {
  const found = chart.find((system) => system.name === name);
  if (found === undefined) throw new Error(`galaxy 0 has no system "${name}"`);
  return found;
}

const lave = chartSystem("Lave");
const diso = chartSystem("Diso");

function jumpOptions(withStation: boolean): StepOptions {
  return {
    hyperspace: {
      fuel: 70,
      origin: { id: lave.id, x: lave.chartX, y: lave.chartY },
      target: { id: diso.id, x: diso.chartX, y: diso.chartY },
      shipMasses: MASSES,
      ...(withStation ? { stationMass: layout.stationMass } : {}),
    },
  };
}

/** A stationary ship in flight at `position` (speed 0, no input). */
function hoveringAt(position: Vec3): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.dockArmed = false;
  state.position = position;
  return state;
}

const begin: readonly Command[] = [{ kind: "beginHyperspace" }];

/** Begin a jump and run the countdown out; returns the last step's events. */
function runCountdown(
  state: FlightState,
  world: World,
  options: StepOptions,
): SimEvent[] {
  simStep(state, world, begin, options);
  let last: SimEvent[] = [];
  for (let i = 0; i < HYPERSPACE_COUNTDOWN_STEPS; i += 1) {
    last = simStep(state, world, [], options);
  }
  return last;
}

describe("ship field: jump blockage through stepSim (WORLD-10)", () => {
  it("refuses a countdown that completes with a viper 50 m away, naming the ship", () => {
    const state = hoveringAt(OPEN_SPACE);
    const world = createWorld(5);
    const viper = addShip(world, add(OPEN_SPACE, vec(50, 0, 0)));
    const clockBefore = state.clockSeconds;

    const events = runCountdown(state, world, jumpOptions(true));

    expect(events).toEqual([
      {
        kind: "hyperspaceRefused",
        reason: "blocked",
        blocker: "ship",
        blockerId: viper.id,
      },
    ]);
    expect(state.hyperspaceTarget).toBeNull();
    expect(state.hyperspaceCountdown).toBe(0);
    // Only the ordinary per-step time advanced; no jump time was spent.
    const elapsed = state.clockSeconds - clockBefore;
    expect(elapsed).toBeCloseTo(DT * (HYPERSPACE_COUNTDOWN_STEPS + 1), 1);
    expect(elapsed).toBeLessThan(100);
  });

  it("commits the jump with the viper 70 m away", () => {
    const state = hoveringAt(OPEN_SPACE);
    const world = createWorld(5);
    // 70^2 = 4,900 m^2 > 0.1 x 34,040.68 = 3,404.07 m^2: outside the radius.
    addShip(world, add(OPEN_SPACE, vec(70, 0, 0)));

    const events = runCountdown(state, world, jumpOptions(true));

    expect(events.map((event) => event.kind)).toContain("hyperspaceJumped");
    expect(events.map((event) => event.kind)).not.toContain(
      "hyperspaceRefused",
    );
  });

  it("does not consult ships when no masses are supplied", () => {
    const state = hoveringAt(OPEN_SPACE);
    const world = createWorld(5);
    addShip(world, add(OPEN_SPACE, vec(5, 0, 0)));
    const options: StepOptions = {
      hyperspace: {
        fuel: 70,
        origin: { id: lave.id, x: lave.chartX, y: lave.chartY },
        target: { id: diso.id, x: diso.chartX, y: diso.chartY },
      },
    };

    const events = runCountdown(state, world, options);

    expect(events.map((event) => event.kind)).toContain("hyperspaceJumped");
  });

  it("names the station first when the station and a ship both block", () => {
    // 7,100 m from the station centre is inside its 7,179.7 m radius.
    const position = add(layout.station.position, vec(7_100, 0, 0));
    const state = hoveringAt(position);
    const world = createWorld(5);
    addShip(world, add(position, vec(50, 0, 0)));

    const events = runCountdown(state, world, jumpOptions(true));

    expect(events).toEqual([
      { kind: "hyperspaceRefused", reason: "blocked", blocker: "station" },
    ]);
  });

  it("names the ship when the station mass is absent and the ship blocks", () => {
    const position = add(layout.station.position, vec(7_100, 0, 0));
    const state = hoveringAt(position);
    const world = createWorld(5);
    const viper = addShip(world, add(position, vec(50, 0, 0)));

    const events = runCountdown(state, world, jumpOptions(false));

    expect(events).toEqual([
      {
        kind: "hyperspaceRefused",
        reason: "blocked",
        blocker: "ship",
        blockerId: viper.id,
      },
    ]);
  });

  it("names the nearer of two blocking ships, as Oolite's sorted loop does", () => {
    const state = hoveringAt(OPEN_SPACE);
    const world = createWorld(5);
    addShip(world, add(OPEN_SPACE, vec(90, 0, 0)), "CLASS_NEUTRAL", "krait");
    const nearer = addShip(world, add(OPEN_SPACE, vec(0, 0, -45)));

    const events = runCountdown(state, world, jumpOptions(true));

    expect(events).toEqual([
      {
        kind: "hyperspaceRefused",
        reason: "blocked",
        blocker: "ship",
        blockerId: nearer.id,
      },
    ]);
  });

  it("never consults the ships at the H press", () => {
    const state = hoveringAt(OPEN_SPACE);
    const world = createWorld(5);
    addShip(world, add(OPEN_SPACE, vec(10, 0, 0)));

    const events = simStep(state, world, begin, jumpOptions(true));

    expect(events.map((event) => event.kind)).toContain(
      "hyperspaceCountdownStarted",
    );
    expect(events.map((event) => event.kind)).not.toContain(
      "hyperspaceRefused",
    );
    expect(state.hyperspaceCountdown).toBe(HYPERSPACE_COUNTDOWN_STEPS);
  });
});

/**
 * The buoy query of the field and the D-08 pins (Phase 18, D-05, D-08, D-09,
 * PD-01, PD-02). A buoy blocks from where it is (layout plus offset) with the
 * mass it has (the whole 698,691.1875, or the float32 691,044.375 once its
 * subentity is detached, ShipEntity.m line 8194), and a destroyed buoy never
 * blocks. Expected radii: sqrt(0.1 x 698,691.1875) = 264.328 m and
 * sqrt(0.1 x 691,044.375) = 262.877 m.
 */
describe("ship field: the buoys (D-05, D-08, D-09)", () => {
  const npcMasses: readonly ShipMass[] = (
    JSON.parse(
      readFileSync(
        new URL(
          "../../../src/content/generated/ships-npc.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ) as { key: string; mass: number }[]
  ).map((ship) => ({ specKey: ship.key, mass: ship.mass }));

  function buoyOptions(): StepOptions {
    return {
      hyperspace: {
        fuel: 70,
        origin: { id: lave.id, x: lave.chartX, y: lave.chartY },
        target: { id: diso.id, x: diso.chartX, y: diso.chartY },
        stationMass: layout.stationMass,
        buoyMass: NAV_BUOY_MASS,
        shipMasses: npcMasses,
      },
    };
  }

  const navBuoy = layout.navBuoy.position;

  it("pins the field's members: massLocked, blocks, blockingShip and buoy", () => {
    const field = createShipField(createWorld(1), undefined, undefined);
    expect(Object.keys(field).sort()).toEqual([
      "blockingShip",
      "blocks",
      "buoy",
      "massLocked",
    ]);
  });

  it("reports a fresh world's buoys alive, unmoved and whole", () => {
    const field = createShipField(createWorld(1), undefined, undefined);
    for (const key of ["witchpoint", "navBuoy"] as const) {
      expect(field.buoy(key)).toEqual({
        alive: true,
        offset: vec(0, 0, 0),
        subentityAttached: true,
      });
    }
  });

  it("mirrors the world's liveness, offset and subentity per buoy", () => {
    const world = createWorld(1);
    world.staticHealth.navBuoy = 0;
    world.buoys.navBuoy.offset = vec(300, 0, 0);
    world.buoys.witchpoint.subentityEnergy = 0;
    const field = createShipField(world, undefined, undefined);
    expect(field.buoy("navBuoy")).toEqual({
      alive: false,
      offset: vec(300, 0, 0),
      subentityAttached: true,
    });
    expect(field.buoy("witchpoint")).toEqual({
      alive: true,
      offset: vec(0, 0, 0),
      subentityAttached: false,
    });
  });

  it("refuses beside a live nav buoy and commits once it is destroyed", () => {
    const live = runCountdown(
      hoveringAt(add(navBuoy, vec(10, 0, 0))),
      createWorld(5),
      buoyOptions(),
    );
    expect(live).toEqual([
      { kind: "hyperspaceRefused", reason: "blocked", blocker: "navBuoy" },
    ]);

    const world = createWorld(5);
    world.staticHealth.navBuoy = 0;
    const dead = runCountdown(
      hoveringAt(add(navBuoy, vec(10, 0, 0))),
      world,
      buoyOptions(),
    );
    expect(dead.map((event) => event.kind)).toContain("hyperspaceJumped");
  });

  it("blocks from the buoy's live position: a buoy moved 300 m away no longer blocks where it was", () => {
    const moved = (): World => {
      const world = createWorld(5);
      world.buoys.navBuoy.offset = vec(300, 0, 0);
      return world;
    };
    const atLayout = runCountdown(hoveringAt(navBuoy), moved(), buoyOptions());
    expect(atLayout.map((event) => event.kind)).toContain("hyperspaceJumped");

    const atMoved = runCountdown(
      hoveringAt(add(navBuoy, vec(300, 0, 0))),
      moved(),
      buoyOptions(),
    );
    expect(atMoved).toEqual([
      { kind: "hyperspaceRefused", reason: "blocked", blocker: "navBuoy" },
    ]);
  });

  it("blocks with the live mass: a detached subentity shrinks the radius from 264.33 m to 262.88 m", () => {
    expect(Math.sqrt(0.1 * NAV_BUOY_MASS)).toBeCloseTo(264.328, 3);
    expect(Math.sqrt(0.1 * NAV_BUOY_HULL_MASS)).toBeCloseTo(262.877, 3);
    const at = add(navBuoy, vec(263.5, 0, 0));

    const whole = runCountdown(hoveringAt(at), createWorld(5), buoyOptions());
    expect(whole).toEqual([
      { kind: "hyperspaceRefused", reason: "blocked", blocker: "navBuoy" },
    ]);

    const world = createWorld(5);
    world.buoys.navBuoy.subentityEnergy = 0;
    const detached = runCountdown(hoveringAt(at), world, buoyOptions());
    expect(detached.map((event) => event.kind)).toContain("hyperspaceJumped");
  });

  it("names the witchpoint beacon from the world's view of it too", () => {
    const witchpoint = layout.witchpoint.position;
    const events = runCountdown(
      hoveringAt(add(witchpoint, vec(0, 200, 0))),
      createWorld(5),
      buoyOptions(),
    );
    expect(events).toEqual([
      {
        kind: "hyperspaceRefused",
        reason: "blocked",
        blocker: "witchpointBeacon",
      },
    ]);
    const world = createWorld(5);
    world.staticHealth.witchpoint = 0;
    const dead = runCountdown(
      hoveringAt(add(witchpoint, vec(0, 200, 0))),
      world,
      buoyOptions(),
    );
    expect(dead.map((event) => event.kind)).toContain("hyperspaceJumped");
  });

  it("blocks with a pod 5 m and a plate 3 m away, naming the nearer plate, and neither mass-locks (D-06)", () => {
    // Pod radius sqrt(0.1 x 993.37) = 9.967 m, plate sqrt(0.1 x 273.44) =
    // 5.229 m: both block; Oolite's sorted loop names the nearer plate even
    // though the pod was added first.
    const world = createWorld(5);
    addDebris(
      world,
      add(OPEN_SPACE, vec(5, 0, 0)),
      "barrel",
      FIXTURE_POD.radius,
    );
    const plate = addDebris(
      world,
      add(OPEN_SPACE, vec(0, 3, 0)),
      "alloy",
      FIXTURE_PLATE.radius,
    );
    const debris = debrisFixture();

    const field = createShipField(world, npcMasses, debris);
    expect(field.blocks(OPEN_SPACE, RANGE)).toBe(true);
    expect(field.blockingShip(OPEN_SPACE, RANGE)).toBe(plate.id);
    expect(field.massLocked(OPEN_SPACE, RANGE)).toBe(false);

    const options: StepOptions = {
      ...buoyOptions(),
      combat: { mounts: DEFAULT_LASER_MOUNTS, debris },
    };
    const events = runCountdown(hoveringAt(OPEN_SPACE), world, options);
    expect(events).toEqual([
      {
        kind: "hyperspaceRefused",
        reason: "blocked",
        blocker: "ship",
        blockerId: plate.id,
      },
    ]);
  });

  it("never mass-locks for a buoy, live, moved, detached or destroyed (D-08)", () => {
    // 10 m from the witchpoint buoy: no station, planet or sun lock reaches it.
    const position = add(layout.witchpoint.position, vec(10, 0, 0));
    const world = createWorld(5);
    expect(
      createShipField(world, npcMasses, undefined).massLocked(position, RANGE),
    ).toBe(false);
    world.buoys.witchpoint.offset = vec(10, 0, 0);
    world.buoys.witchpoint.subentityEnergy = 0;
    expect(
      createShipField(world, npcMasses, undefined).massLocked(position, RANGE),
    ).toBe(false);
    world.staticHealth.witchpoint = 0;
    expect(
      createShipField(world, npcMasses, undefined).massLocked(position, RANGE),
    ).toBe(false);
    const state = hoveringAt(position);
    simStep(state, world, toggle, buoyOptions());
    expect(state.torus.massLocked).toBe(false);
    expect(state.torus.engaged).toBe(true);
  });
});

/**
 * Debris blocks a completing jump (D-06, D-06a). Oolite's
 * `checkShipsInVicinityForWitchJumpExit` (ShipEntity.m:12498-12531) walks
 * every entity that `isShip` but the player, whatever its class, with the
 * same `0.1 x mass > d^2` rule; a pod is a ship there, with mass 993.37
 * (ships-debris.json), so it blocks within sqrt(99.337) = 9.967 m.
 */
describe("ship field: a pod blocks a completing jump (D-06)", () => {
  it("blocks with a pod 5 m away and names it, also with no NPC mass list", () => {
    // 5^2 = 25 < 0.1 x 993.37 = 99.337: inside the pod's radius.
    const world = createWorld(5);
    const pod = addDebris(world, vec(5, 0, 0), "barrel", FIXTURE_POD.radius);
    const debris = debrisFixture();

    for (const masses of [undefined, [], MASSES]) {
      const field = createShipField(world, masses, debris);
      expect(field.blocks(ORIGIN, RANGE)).toBe(true);
      expect(field.blockingShip(ORIGIN, RANGE)).toBe(pod.id);
    }
  });

  it("never blocks for a pod without the debris content", () => {
    const world = createWorld(5);
    addDebris(world, vec(5, 0, 0), "barrel", FIXTURE_POD.radius);
    const field = createShipField(world, MASSES, undefined);
    expect(field.blocks(ORIGIN, RANGE)).toBe(false);
    expect(field.blockingShip(ORIGIN, RANGE)).toBe(NO_ENTITY);
  });

  it("refuses a countdown that completes with a pod 5 m away, naming the pod", () => {
    const state = hoveringAt(OPEN_SPACE);
    const world = createWorld(5);
    const pod = addDebris(
      world,
      add(OPEN_SPACE, vec(0, 0, 5)),
      "barrel",
      FIXTURE_POD.radius,
    );
    const options: StepOptions = {
      ...jumpOptions(true),
      combat: { mounts: DEFAULT_LASER_MOUNTS, debris: debrisFixture() },
    };

    const events = runCountdown(state, world, options);

    expect(events).toEqual([
      {
        kind: "hyperspaceRefused",
        reason: "blocked",
        blocker: "ship",
        blockerId: pod.id,
      },
    ]);
    expect(state.hyperspaceTarget).toBeNull();
  });

  it("commits the jump with the same pod 5 m away when no debris content reaches the step", () => {
    const state = hoveringAt(OPEN_SPACE);
    const world = createWorld(5);
    addDebris(
      world,
      add(OPEN_SPACE, vec(0, 0, 5)),
      "barrel",
      FIXTURE_POD.radius,
    );

    const events = runCountdown(state, world, jumpOptions(true));

    expect(events.map((event) => event.kind)).toContain("hyperspaceJumped");
  });
});

/**
 * Pods, plates and wrecks at Oolite's radius (D-06, D-06a). The rule is the
 * one `checkShipsInVicinityForWitchJumpExit` applies to every ship,
 * `0.1 x mass > d^2` (ShipEntity.m:12527), so each piece blocks strictly
 * inside sqrt(0.1 x its mass): a pod (993.37) inside 9.967 m, a plate
 * (273.44) inside 5.229 m. A wreck's mass is its model mass scaled by the
 * cube of its radius over the model's (`rescaleBy:`, Universe.m:5505), so a
 * wreck drawn at scale k blocks inside sqrt(0.1 x mass x k^3). Mass lock never
 * moves: `CLASS_CARGO` and the wrecks' `CLASS_NO_DRAW` never lock
 * (PlayerEntity.m:3038-3051).
 */
describe("ship field: pods, plates and wrecks at Oolite's radius (D-06, D-06a)", () => {
  /** A world with one piece `distance` metres along +X from the origin. */
  function fieldWithPieceAt(
    distance: number,
    specKey: string,
    radius: number,
    kind: Extract<EntityKind, "cargo" | "wreckage"> = "cargo",
  ) {
    const world = createWorld(1);
    addDebris(world, vec(distance, 0, 0), specKey, radius, kind);
    return createShipField(world, undefined, debrisFixture());
  }

  it("should block with a pod at 9.96 m and not at 9.98 m", () => {
    // 0.1 x 993.37 = 99.337 m^2: 9.96^2 = 99.2016 is inside, 9.98^2 = 99.6004
    // is outside.
    expect(
      fieldWithPieceAt(9.96, "barrel", FIXTURE_POD.radius).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(true);
    expect(
      fieldWithPieceAt(9.98, "barrel", FIXTURE_POD.radius).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
  });

  it("should block with a plate at 5.22 m and not at 5.24 m", () => {
    // 0.1 x 273.44 = 27.344 m^2: 5.22^2 = 27.2484 is inside, 5.24^2 = 27.4576
    // is outside.
    expect(
      fieldWithPieceAt(5.22, "alloy", FIXTURE_PLATE.radius).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(true);
    expect(
      fieldWithPieceAt(5.24, "alloy", FIXTURE_PLATE.radius).blocks(
        ORIGIN,
        RANGE,
      ),
    ).toBe(false);
  });

  it("should always block inside and never outside the pod's and the plate's radius", () => {
    // Arrange: each piece with the radius its mass gives, sqrt(0.1 x mass)
    const pieces = [FIXTURE_POD, FIXTURE_PLATE].map((model) => ({
      model,
      threshold: Math.sqrt(0.1 * model.mass),
    }));
    fc.assert(
      fc.property(
        fc.constantFrom(...pieces),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        fc.double({ min: 1.001, max: 1000, noNaN: true }),
        ({ model, threshold }, inside, outside) => {
          // Act
          const near = fieldWithPieceAt(
            threshold * inside,
            model.key,
            model.radius,
          );
          const far = fieldWithPieceAt(
            threshold * outside,
            model.key,
            model.radius,
          );

          // Assert
          expect(near.blocks(ORIGIN, RANGE)).toBe(true);
          expect(near.blockingShip(ORIGIN, RANGE)).not.toBe(NO_ENTITY);
          expect(far.blocks(ORIGIN, RANGE)).toBe(false);
          expect(far.blockingShip(ORIGIN, RANGE)).toBe(NO_ENTITY);
        },
      ),
    );
  });

  it("should block with each wreck just inside its scaled mass radius and not just outside", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...FIXTURE_WRECKS),
        fc.double({ min: 0.5, max: 2, noNaN: true }),
        (wreck, scale) => {
          // Arrange: a wreck drawn at `scale` weighs mass x scale^3
          const threshold = Math.sqrt(0.1 * wreck.mass * scale ** 3);
          const radius = wreck.radius * scale;

          // Act
          const near = fieldWithPieceAt(
            threshold * 0.999,
            wreck.key,
            radius,
            "wreckage",
          );
          const far = fieldWithPieceAt(
            threshold * 1.001,
            wreck.key,
            radius,
            "wreckage",
          );

          // Assert
          expect(near.blocks(ORIGIN, RANGE)).toBe(true);
          expect(far.blocks(ORIGIN, RANGE)).toBe(false);
        },
      ),
    );
  });

  it("should block with each wreck at its model scale inside 16-25 m", () => {
    // sqrt(0.1 x 3,979.17) = 19.95 m, more-wreckage2 24.07 m, more-wreckage3
    // 16.37 m, more-wreckage4 20.86 m, more-wreckage5 25.13 m.
    const radii = [19.95, 24.07, 16.37, 20.86, 25.13];
    FIXTURE_WRECKS.forEach((wreck, index) => {
      const radius = radii[index] ?? 0;
      expect(
        fieldWithPieceAt(
          radius - 0.01,
          wreck.key,
          wreck.radius,
          "wreckage",
        ).blocks(ORIGIN, RANGE),
      ).toBe(true);
      expect(
        fieldWithPieceAt(
          radius + 0.01,
          wreck.key,
          wreck.radius,
          "wreckage",
        ).blocks(ORIGIN, RANGE),
      ).toBe(false);
    });
  });

  it("should name a nearer pod with the higher id over a farther ship with the lower id", () => {
    // Arrange: the viper (radius 58.34 m) at 6 m first, the pod at 4 m second
    const world = createWorld(1);
    const ship = addShip(world, vec(6, 0, 0));
    const pod = addDebris(world, vec(0, 4, 0), "barrel", FIXTURE_POD.radius);

    // Act
    const named = createShipField(world, MASSES, debrisFixture()).blockingShip(
      ORIGIN,
      RANGE,
    );

    // Assert
    expect(ship.id).toBeLessThan(pod.id);
    expect(named).toBe(pod.id);
  });

  it("should name the lower id of a ship and a pod at the same distance", () => {
    const shipFirst = createWorld(1);
    const ship = addShip(shipFirst, vec(5, 0, 0));
    addDebris(shipFirst, vec(0, 0, -5), "barrel", FIXTURE_POD.radius);
    expect(
      createShipField(shipFirst, MASSES, debrisFixture()).blockingShip(
        ORIGIN,
        RANGE,
      ),
    ).toBe(ship.id);

    const podFirst = createWorld(1);
    const pod = addDebris(
      podFirst,
      vec(0, 0, -5),
      "barrel",
      FIXTURE_POD.radius,
    );
    addShip(podFirst, vec(5, 0, 0));
    expect(
      createShipField(podFirst, MASSES, debrisFixture()).blockingShip(
        ORIGIN,
        RANGE,
      ),
    ).toBe(pod.id);
  });

  it("should never set the mass lock for a pod, a plate or a wreck at any distance", () => {
    const pieces = [
      {
        key: FIXTURE_POD.key,
        radius: FIXTURE_POD.radius,
        kind: "cargo" as const,
      },
      {
        key: FIXTURE_PLATE.key,
        radius: FIXTURE_PLATE.radius,
        kind: "cargo" as const,
      },
      ...FIXTURE_WRECKS.map((wreck) => ({
        key: wreck.key,
        radius: wreck.radius,
        kind: "wreckage" as const,
      })),
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...pieces),
        fc.double({ min: 0, max: 30_000, noNaN: true }),
        (piece, distance) => {
          const field = fieldWithPieceAt(
            distance,
            piece.key,
            piece.radius,
            piece.kind,
          );
          expect(field.massLocked(ORIGIN, RANGE)).toBe(false);
        },
      ),
    );
    // The control: a viper at the same kind of distance does lock.
    expect(
      createShipField(worldWithShipAt(10), MASSES, debrisFixture()).massLocked(
        ORIGIN,
        RANGE,
      ),
    ).toBe(true);
  });
});
