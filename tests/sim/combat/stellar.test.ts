// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Contact with the planet or the sun (DEATH-03, Phase 29, D-07 to D-10, D-17,
 * D-18): the player dies on the tick its sphere overlaps the body's, whatever
 * its shields and its energy, through the one ledger and the one `killPlayer`.
 *
 * Every case runs `stepSim`, except those that need an unstepped world, a mode
 * the flight step would move, or a queued shot: they hand the pass's own
 * records to `resolveShots`, as `stepSim` does.
 */

import { describe, expect, it } from "vitest";

import { npcLaserRay } from "../../../src/sim/combat/aim.js";
import type { NpcWeapon, NpcWeapons } from "../../../src/sim/combat/aim.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { stellarContacts } from "../../../src/sim/combat/stellar.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { ShotRequest } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightMode, FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import {
  add,
  identity,
  length,
  quatFromUnitVectors,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../../src/sim/npc/stats.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";

const { layout, config } = laveFixture();
const HULLS = fullHullTable();
const NPC_FLIGHT = realNpcFlightTable();

/** The two bodies with the culprit key each one gives. */
const BODIES = [
  { body: "planet", culprit: "planet" },
  { body: "sun", culprit: "sun" },
] as const;
type BodyKey = (typeof BODIES)[number]["body"];

/** The local nose of a ship, and the side of a body the player is put on. */
const NOSE = vec(0, 0, -1);
const OUTWARD = vec(0, 0, -1);
/** Turned half a turn about up: the ship's nose points at +Z. */
const FACING_PLUS_Z: Quat = { w: 0, x: 0, y: 1, z: 0 };

const VIPER_BEAM: NpcWeapon = {
  laser: "EQ_WEAPON_BEAM_LASER",
  offset: vec(0, -0.15000000596046448, 35.034400939941406),
};

describe.each(BODIES)("the player touches the $body", ({ body, culprit }) => {
  it("should die just inside the reach, with the body as the culprit", () => {
    const player = flyingAt(outside(body, -1));
    const combat = createPlayerCombatState();

    const events = step(player, combat, { world: createWorld(7) });

    expect(deathsIn(events)).toEqual([{ damage: "stellar", culprit }]);
    expect(player.mode).toBe("dead");
  });

  it("should not die 1 m outside the reach", () => {
    const player = flyingAt(outside(body, 1));
    const combat = createPlayerCombatState();

    const events = step(player, combat, { world: createWorld(7) });

    expect(deathsIn(events)).toEqual([]);
    expect(player.mode).toBe("inFlight");
  });

  it("should not die exactly at the reach, and die at the next smaller distance", () => {
    // The body at the origin makes the centre distance exact.
    const synthetic = bodyAtOrigin(body);
    const reach = reachOf(synthetic, body);
    const at = flyingAt(vec(reach, 0, 0));
    const inside = flyingAt(vec(reach - 1e-6, 0, 0));

    const atEvents = step(at, createPlayerCombatState(), { on: synthetic });
    const insideEvents = step(inside, createPlayerCombatState(), {
      on: synthetic,
    });

    expect(at.position).toEqual(vec(reach, 0, 0));
    expect(deathsIn(atEvents)).toEqual([]);
    expect(deathsIn(insideEvents)).toEqual([{ damage: "stellar", culprit }]);
  });

  it("should die with full shields and a full bank, with no hit, no bounce and nothing credited", () => {
    const position = outside(body, -1);
    const player = flyingAt(position);
    const combat = createPlayerCombatState();
    combat.standing.kills = 12;
    combat.standing.legalStatus = 7;
    const { fwdShield, aftShield } = combat;
    expect(Math.min(fwdShield, aftShield, combat.energy)).toBeGreaterThan(100);

    const events = step(player, combat, { world: createWorld(7) });

    expect(deathsIn(events)).toHaveLength(1);
    expect(combat.energy).toBe(0);
    expect([combat.fwdShield, combat.aftShield]).toEqual([
      fwdShield,
      aftShield,
    ]);
    expect(combat.standing).toEqual({ kills: 12, legalStatus: 7 });
    expect(player.position).toEqual(position);
    expect(player.drift).toEqual(vec(0, 0, 0));
    const kinds = events.map((event) => event.kind);
    expect(kinds).not.toContain("shipHit");
    expect(kinds).not.toContain("killRewarded");
    expect(kinds).not.toContain("legalStatusChanged");
  });

  it("should die with no world and with ship collisions off", () => {
    const noWorld = step(
      flyingAt(outside(body, -1)),
      createPlayerCombatState(),
    );
    const collisionsOff = step(
      flyingAt(outside(body, -1)),
      createPlayerCombatState(),
      { world: createWorld(7), options: optionsWith({ collisions: false }) },
    );

    expect(deathsIn(noWorld)).toEqual([{ damage: "stellar", culprit }]);
    expect(deathsIn(collisionsOff)).toEqual([{ damage: "stellar", culprit }]);
  });

  it("should die on a tick that did not step the world", () => {
    const player = flyingAt(outside(body, -1));

    const events = resolve(player, createPlayerCombatState(), {
      world: createWorld(7),
      worldStepped: false,
    });

    expect(deathsIn(events)).toEqual([{ damage: "stellar", culprit }]);
  });

  it.each<FlightMode>(["docked", "launching"])(
    "should not kill a %s player",
    (mode) => {
      const player = flyingAt(outside(body, -1));
      player.mode = mode;
      const combat = createPlayerCombatState();
      const { energy } = combat;
      // The pass reports the contact; the ledger decides by the mode.
      expect(stellarContacts(player, layout)).toHaveLength(1);

      const events = resolve(player, combat, { world: createWorld(7) });

      expect(events).toEqual([]);
      expect(player.mode).toBe(mode);
      expect(combat.energy).toBe(energy);
    },
  );

  it("should let a jump that completes on the contact's tick win (D-17)", () => {
    const approach = (): FlightState => {
      // One tick at 200 m/s crosses the last metre of the approach.
      const player = flyingAt(outside(body, 1), { speed: 200 });
      player.orientation = quatFromUnitVectors(NOSE, scale(OUTWARD, -1));
      return player;
    };
    const jumping = approach();
    jumping.hyperspaceCountdown = 1;
    jumping.hyperspaceTarget = { id: "g0-s9", dist: 9, fuelCost: 36 };
    const staying = approach();
    const jumpOptions: StepOptions = {
      ...optionsWith({ collisions: true }),
      hyperspace: {
        fuel: 70,
        origin: { id: "g0-s7", x: 20, y: 173 },
        target: { id: "g0-s9", x: 28, y: 60 },
      },
    };

    const jumped = step(jumping, createPlayerCombatState(), {
      world: createWorld(7),
      options: jumpOptions,
    });
    const stayed = step(staying, createPlayerCombatState(), {
      world: createWorld(7),
      options: jumpOptions,
    });

    // Both ships end the tick at the same pose, inside the reach.
    expect(jumping.position).toEqual(staying.position);
    expect(distanceTo(body, jumping.position)).toBeLessThan(
      reachOf(layout, body),
    );
    expect(
      jumped.filter((event) => event.kind === "hyperspaceJumped"),
    ).toHaveLength(1);
    expect(deathsIn(jumped)).toEqual([]);
    expect(jumping.mode).toBe("inFlight");
    expect(deathsIn(stayed)).toEqual([{ damage: "stellar", culprit }]);
  });

  it("should still die when a ship collision of the same tick pushes it outside the reach (D-18)", () => {
    // 3 m deep and moving out at 100 m/s: still inside when the contact is
    // read, then nudged along the line to the Krait it rams.
    const player = flyingAt(outside(body, -3), { speed: 100 });
    const world = createWorld(7);
    spawnShip(world, "krait", outside(body, 57));

    const events = step(player, createPlayerCombatState(), { world });

    const rammed = events.filter(
      (event) => event.kind === "shipHit" && event.target === PLAYER_ID,
    );
    expect(rammed).toHaveLength(1);
    expect(distanceTo(body, player.position)).toBeGreaterThan(
      reachOf(layout, body),
    );
    expect(deathsIn(events)).toEqual([{ damage: "stellar", culprit }]);
  });

  it("should return no events for a second call on the dead player", () => {
    const player = flyingAt(outside(body, -1));
    const combat = createPlayerCombatState();
    const world = createWorld(7);
    expect(deathsIn(resolve(player, combat, { world }))).toHaveLength(1);

    expect(resolve(player, combat, { world })).toEqual([]);
    expect(step(player, combat, { world })).toEqual([]);
  });

  it("should keep the cause of a lethal laser hit of the same tick", () => {
    const player = flyingAt(outside(body, -1));
    const combat = createPlayerCombatState();
    combat.fwdShield = 0;
    combat.energy = 3;
    const world = createWorld(7);
    const viper = spawnShip(world, "viper", outside(body, 1500), FACING_PLUS_Z);

    const events = resolve(player, combat, {
      world,
      shots: [beamOf(world, viper)],
    });

    expect(deathsIn(events)).toEqual([{ damage: "laser", culprit: "viper" }]);
  });
});

describe("stellarContacts", () => {
  it("should report no contact for a NaN position or a non-finite radius", () => {
    const { planet, sun } = layout;
    const poisoned = flyingAt(vec(Number.NaN, 0, 0));
    const far = flyingAt(vec(1e7, 0, 0));

    expect(stellarContacts(poisoned, layout)).toEqual([]);
    for (const radius of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const broken: SystemLayout = {
        ...layout,
        planet: { ...planet, radius },
        sun: { ...sun, radius },
      };
      expect(stellarContacts(far, broken), String(radius)).toEqual([]);
    }
  });

  it("should carry a copy of the body's position, never the layout's own", () => {
    const [record] = stellarContacts(flyingAt(outside("sun", -1)), layout);

    expect(record?.sourcePosition).toEqual(layout.sun.position);
    expect(record?.sourcePosition).not.toBe(layout.sun.position);
  });
});

// Helpers

function reachOf(on: SystemLayout, body: BodyKey): number {
  return on[body].radius + PLAYER_COLLISION_RADIUS_M;
}

/** The point `metres` outside (negative: inside) the player's reach of `body`. */
function outside(body: BodyKey, metres: number): Vec3 {
  return add(
    layout[body].position,
    scale(OUTWARD, reachOf(layout, body) + metres),
  );
}

function distanceTo(body: BodyKey, position: Vec3): number {
  return length(sub(position, layout[body].position));
}

/** The Lave layout with `body` at the origin and the other bodies far away. */
function bodyAtOrigin(body: BodyKey): SystemLayout {
  const away = (position: Vec3): Vec3 => add(position, vec(0, 1e9, 0));
  const { planet, sun, station, navBuoy, witchpoint } = layout;
  return {
    ...layout,
    planet: { ...planet, position: away(planet.position) },
    sun: { ...sun, position: away(sun.position) },
    station: { ...station, position: away(station.position) },
    navBuoy: { ...navBuoy, position: away(navBuoy.position) },
    witchpoint: { ...witchpoint, position: away(witchpoint.position) },
    [body]: { ...layout[body], position: vec(0, 0, 0) },
  };
}

/** A player in flight at `position`, its nose outward, at rest by default. */
function flyingAt(position: Vec3, { speed = 0 } = {}): FlightState {
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.position = position;
  player.orientation = identity();
  player.speed = speed;
  return player;
}

function optionsWith({ collisions }: { collisions: boolean }): StepOptions {
  return {
    npcFlight: NPC_FLIGHT,
    combat: {
      mounts: DEFAULT_LASER_MOUNTS,
      hulls: HULLS,
      collisions,
      npcWeapons: new Map<string, NpcWeapons>([
        ["viper", { fore: VIPER_BEAM }],
      ]),
    },
  };
}

interface StepSetup {
  readonly world?: World;
  readonly on?: SystemLayout;
  readonly options?: StepOptions;
}

/** One real step, with ship collisions on unless the options say otherwise. */
function step(
  player: FlightState,
  combat: PlayerCombatState,
  {
    world,
    on = layout,
    options = optionsWith({ collisions: true }),
  }: StepSetup = {},
): SimEvent[] {
  return stepSim(
    player,
    world,
    on,
    config,
    ZERO_INTENT,
    [],
    DT,
    options,
    combat,
  );
}

interface ResolveSetup {
  readonly world: World;
  readonly worldStepped?: boolean;
  readonly shots?: readonly ShotRequest[];
}

/** `resolveShots` with the pass's own records, handed over as `stepSim` does. */
function resolve(
  player: FlightState,
  combat: PlayerCombatState,
  { world, worldStepped = true, shots = [] }: ResolveSetup,
): SimEvent[] {
  return resolveShots(
    world,
    worldStepped,
    player,
    combat,
    shots,
    optionsWith({ collisions: true }),
    DT,
    layout,
    undefined,
    undefined,
    [],
    undefined,
    undefined,
    stellarContacts(player, layout),
  );
}

function spawnShip(
  world: World,
  specKey: string,
  position: Vec3,
  orientation: Quat = identity(),
): number {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation,
      radius: HULLS.get(specKey)?.collisionRadius ?? 30,
      maxEnergy: 180,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

function beamOf(world: World, id: number): ShotRequest {
  const entity = world.store.get(id);
  const ray = entity === undefined ? null : npcLaserRay(entity, VIPER_BEAM);
  if (ray === null) throw new Error("the Viper has no ray");
  return { shooter: id, ray, laser: "EQ_WEAPON_BEAM_LASER" };
}

/** The cause of every `playerDestroyed` among `events`. */
function deathsIn(events: readonly SimEvent[]) {
  return events.flatMap((event) =>
    event.kind === "playerDestroyed" ? [event.cause] : [],
  );
}
