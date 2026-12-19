// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Contact with the planet or the sun (DEATH-03, Phase 29, D-01, D-02, D-07 to
 * D-11, D-17, D-18): the player dies on the tick its sphere overlaps the body's,
 * whatever its shields and its energy, through the one ledger and the one
 * `killPlayer`. A ship, a pod or a plate dies in the same way with nobody
 * credited, and a ship that is landing on the planet does not, nor does one that
 * broke off its landing to dodge another ship (D-01a).
 *
 * Every case runs `stepSim`, except those that need an unstepped world, a mode
 * the flight step would move, or a queued shot: they hand the pass's own
 * records to `resolveShots`, as `stepSim` does.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import { npcLaserRay, playerLaserRay } from "../../../src/sim/combat/aim.js";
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
import { avoidCollision } from "../../../src/sim/npc/avoid.js";
import { enterBehaviour } from "../../../src/sim/npc/enter.js";
import {
  ESCAPE_CAPSULE_RADIUS_M,
  PLAYER_COLLISION_RADIUS_M,
} from "../../../src/sim/npc/stats.js";
import { createRngState } from "../../../src/sim/rng.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { DEBRIS_MAX_ENERGY } from "../../../src/sim/world/debris.js";
import type { DebrisModel } from "../../../src/sim/world/debris.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import {
  BEHAVIOUR_IDS,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import type { SystemLayout } from "../../../src/sim/world/layout.js";
import { repositionForLaunch } from "../../../src/sim/world/population/repop-places.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import {
  FIXTURE_PLATE,
  FIXTURE_POD,
  FIXTURE_WRECKS,
} from "../../helpers/debris-fixture.js";
import { fullHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { createSyntheticView } from "../npc/oracle-runner.js";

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
      expect(stellarContacts(undefined, false, player, layout)).toHaveLength(1);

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
    const jumped = step(jumping, createPlayerCombatState(), {
      world: createWorld(7),
      options: jumpOptions(),
    });
    const stayed = step(staying, createPlayerCombatState(), {
      world: createWorld(7),
      options: jumpOptions(),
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

describe.each(BODIES)("another body touches the $body", ({ body }) => {
  it("should destroy a ship on that tick, with one shipDestroyed credited to nobody", () => {
    const world = createWorld(7);
    const ship = spawnAt(world, body, -1, { bounty: 50 });

    const events = step(farPlayer(), createPlayerCombatState(), { world });

    expect(events).toEqual([
      expect.objectContaining({
        kind: "shipDestroyed",
        id: ship.id,
        killer: NO_ENTITY,
      }),
      { kind: "entityRemoved", id: ship.id },
    ]);
    expect(world.store.get(ship.id)).toBeUndefined();
  });

  it("should not touch a ship 1 m outside its reach", () => {
    const world = createWorld(7);
    const ship = spawnAt(world, body, 1);

    const events = step(farPlayer(), createPlayerCombatState(), { world });

    expect(events).toEqual([]);
    expect(world.store.get(ship.id)).toBe(ship);
  });

  it("should pay nothing for a ship that the player's laser left with 1 energy", () => {
    // 1 m outside, drifting in at 350 m/s: the next world step takes it inside.
    const world = createWorld(7);
    const ship = spawnAt(world, body, 1, {
      bounty: 50,
      maxEnergy: 16,
      velocity: scale(OUTWARD, -350),
    });
    const player = flyingAt(outside(body, 1000));
    player.orientation = FACING_PLUS_Z;
    const combat = createPlayerCombatState();
    combat.standing.kills = 12;
    combat.standing.legalStatus = 7;

    const shot = resolve(player, combat, { world, shots: [pulseOf(player)] });
    const energyLeft = ship.energy;
    const contact = step(player, combat, { world });

    expect(shot).toContainEqual(
      expect.objectContaining({ kind: "shipHit", target: ship.id }),
    );
    expect(energyLeft).toBe(1);
    expect(destroyedIn(contact)).toEqual([[ship.id, NO_ENTITY]]);
    expect(contact.map(({ kind }) => kind)).not.toContain("killRewarded");
    expect(combat.standing).toEqual({ kills: 12, legalStatus: 7 });
  });

  it.each([
    ["pod", FIXTURE_POD],
    ["plate", FIXTURE_PLATE],
  ])("should destroy a free %s with no shipDestroyed", (_name, model) => {
    const world = createWorld(7);
    const piece = spawnAt(world, body, -1, pieceOf(model));

    const events = step(farPlayer(), createPlayerCombatState(), { world });

    expect(events).toEqual([{ kind: "entityRemoved", id: piece.id }]);
  });

  it("should let a pod in tow and a wreck pass through (D-11)", () => {
    const world = createWorld(7);
    const pod = spawnAt(world, body, -1, pieceOf(FIXTURE_POD));
    pod.nav.behaviour = "TRACTORED";
    const [model] = FIXTURE_WRECKS;
    if (model === undefined) throw new Error("no wreck model");
    const wreck = spawnAt(world, body, -1, {
      ...pieceOf(model),
      kind: "wreckage",
    });

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(events).toEqual([]);
    expect(world.store.live).toEqual([pod, wreck]);
  });

  it("should touch nothing on a tick that did not step the world (D-09)", () => {
    const world = createWorld(7);
    const ship = spawnAt(world, body, -1);

    const events = resolve(farPlayer(), createPlayerCombatState(), {
      world,
      worldStepped: false,
    });

    expect(events).toEqual([]);
    expect(ship.energy).toBe(ship.maxEnergy);
  });

  it("should not touch a ship on the tick of a jump (D-17)", () => {
    const world = createWorld(7);
    const ship = spawnAt(world, body, -1);
    const player = farPlayer();
    player.hyperspaceCountdown = 1;
    player.hyperspaceTarget = { id: "g0-s9", dist: 9, fuelCost: 36 };

    const events = step(player, createPlayerCombatState(), {
      world,
      options: jumpOptions(),
    });

    expect(events.map(({ kind }) => kind)).toContain("hyperspaceJumped");
    expect(destroyedIn(events)).toEqual([]);
    expect(world.store.get(ship.id)).toBe(ship);
  });

  it("should still destroy a ship that a ship collision of the same tick pushes outside its reach (D-18)", () => {
    // 1 m deep and moving out at 100 m/s: still inside when the contact is
    // read, then nudged along the line to the Krait it rams.
    const world = createWorld(7);
    const ship = spawnAt(world, body, -1, { speed: 100, maxEnergy: 1e6 });
    spawnShip(world, "krait", add(ship.position, scale(OUTWARD, 45)));

    const events = step(farPlayer(), createPlayerCombatState(), { world });

    expect(
      events.filter(
        (event) => event.kind === "shipHit" && event.target === ship.id,
      ),
    ).toHaveLength(1);
    expect(distanceTo(body, ship.position)).toBeGreaterThan(
      layout[body].radius + ship.radius,
    );
    expect(destroyedIn(events)).toEqual([[ship.id, NO_ENTITY]]);
  });

  it("should destroy a ship with ship collisions off (D-09)", () => {
    const world = createWorld(7);
    const ship = spawnAt(world, body, -1);

    const events = step(farPlayer(), createPlayerCombatState(), {
      world,
      options: optionsWith({ collisions: false }),
    });

    expect(destroyedIn(events)).toEqual([[ship.id, NO_ENTITY]]);
  });
});

describe("a ship landing on the planet (D-01, D-01a, D-02)", () => {
  it("should live inside the planet's reach", () => {
    const world = createWorld(7);
    const lander = spawnAt(world, "planet", -1);
    lander.nav.behaviour = "LAND_ON_PLANET";

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(events).toEqual([]);
    expect(world.store.get(lander.id)).toBe(lander);
  });

  it("should die at the sun", () => {
    const world = createWorld(7);
    const lander = spawnAt(world, "sun", -1);
    lander.nav.behaviour = "LAND_ON_PLANET";

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(destroyedIn(events)).toEqual([[lander.id, NO_ENTITY]]);
  });

  it("should live at the planet while it dodges another ship, its landing saved (D-01a)", () => {
    const world = createWorld(7);
    const lander = spawnAt(world, "planet", -1, PILOTED);
    lander.nav.behaviour = "LAND_ON_PLANET";
    alertTo(lander, spawnAt(world, "planet", 500));

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(lander.nav.behaviour).toBe("AVOID_COLLISION");
    expect(lander.steer.saved?.behaviour).toBe("LAND_ON_PLANET");
    expect(events).toEqual([]);
    expect(world.store.get(lander.id)).toBe(lander);
  });

  it("should die at the sun while it dodges another ship, its landing saved (D-01a)", () => {
    const world = createWorld(7);
    const lander = spawnAt(world, "sun", -1, PILOTED);
    lander.nav.behaviour = "LAND_ON_PLANET";
    alertTo(lander, spawnAt(world, "sun", 500));

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(lander.steer.saved?.behaviour).toBe("LAND_ON_PLANET");
    expect(destroyedIn(events)).toEqual([[lander.id, NO_ENTITY]]);
  });

  it("should die at the planet once its pilot gives up the landing, though the saved one is still there", () => {
    const world = createWorld(7);
    const lander = spawnAt(world, "planet", -1, PILOTED);
    lander.nav.behaviour = "LAND_ON_PLANET";
    alertTo(lander, spawnAt(world, "planet", 500));
    enterBehaviour(lander, "FLEE_TARGET");

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(lander.steer.saved?.behaviour).toBe("LAND_ON_PLANET");
    expect(destroyedIn(events)).toEqual([[lander.id, NO_ENTITY]]);
  });

  it("should die at the planet in a dodge it can never end, its AI removed by a fault", () => {
    const world = createWorld(7);
    const lander = spawnAt(world, "planet", -1, PILOTED);
    lander.nav.behaviour = "LAND_ON_PLANET";
    alertTo(lander, spawnAt(world, "planet", 500));
    lander.ai = null;

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(lander.steer.saved?.behaviour).toBe("LAND_ON_PLANET");
    expect(destroyedIn(events)).toEqual([[lander.id, NO_ENTITY]]);
  });

  it("should live while the escort that follows it dies", () => {
    const world = createWorld(7);
    const lander = spawnAt(world, "planet", -1);
    lander.nav.behaviour = "LAND_ON_PLANET";
    const escort = spawnAt(world, "planet", -1, {
      ownerId: lander.id,
      escortSlot: 1,
    });
    escort.nav.behaviour = "FORMATION_FORM_UP";

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(destroyedIn(events)).toEqual([[escort.id, NO_ENTITY]]);
    expect(world.store.get(lander.id)).toBe(lander);
  });
});

describe("a ship that dodges another one at the planet and was not landing (D-01a)", () => {
  it.each(BEHAVIOUR_IDS.filter((id) => id !== "LAND_ON_PLANET"))(
    "should die with %s saved",
    (behaviour) => {
      const world = createWorld(7);
      const ship = spawnAt(world, "planet", -1, PILOTED);
      ship.nav.behaviour = behaviour;
      alertTo(ship, spawnAt(world, "planet", 500));

      const events = resolve(farPlayer(), createPlayerCombatState(), { world });

      expect(ship.steer.saved?.behaviour).toBe(behaviour);
      expect(destroyedIn(events)).toEqual([[ship.id, NO_ENTITY]]);
    },
  );

  it("should die with nothing saved", () => {
    const world = createWorld(7);
    const ship = spawnAt(world, "planet", -1, PILOTED);
    ship.nav.behaviour = "AVOID_COLLISION";

    const events = resolve(farPlayer(), createPlayerCombatState(), { world });

    expect(ship.steer.saved).toBeNull();
    expect(destroyedIn(events)).toEqual([[ship.id, NO_ENTITY]]);
  });
});

describe("stellarContacts", () => {
  it("should report nothing for an empty world and one record for its one touching ship", () => {
    const empty = createWorld(7);
    const one = createWorld(7);
    const ship = spawnAt(one, "planet", -1);

    expect(stellarContacts(empty, true, farPlayer(), layout)).toEqual([]);
    expect(
      stellarContacts(one, true, farPlayer(), layout).map((r) => r.target),
    ).toEqual([ship.id]);
  });

  it("should leave every hull of the NPC catalogue alone where it launches from the planet", () => {
    const records = npcRecords();
    const world = createWorld(7);
    const poses = repositionForLaunch(
      layout,
      records.map(({ maxFlightSpeed }) => maxFlightSpeed),
      createRngState(29),
    );
    for (const [i, { key, radius }] of records.entries()) {
      const pose = poses[i];
      if (pose === undefined) throw new Error(`no launch pose for ${key}`);
      spawn(world, { specKey: key, radius, ...pose });
    }

    expect(world.store.live).toHaveLength(31);
    expect(stellarContacts(world, true, farPlayer(), layout)).toEqual([]);
  });

  it("should report no contact for a NaN position or a non-finite radius", () => {
    const { planet, sun } = layout;
    const poisoned = flyingAt(vec(Number.NaN, 0, 0));
    const far = flyingAt(vec(1e7, 0, 0));

    expect(stellarContacts(undefined, false, poisoned, layout)).toEqual([]);
    for (const radius of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const broken: SystemLayout = {
        ...layout,
        planet: { ...planet, radius },
        sun: { ...sun, radius },
      };
      expect(
        stellarContacts(undefined, false, far, broken),
        String(radius),
      ).toEqual([]);
    }
  });

  it("should give the player the capsule's sphere in the pod and the hull's in flight (setMesh:)", () => {
    // 1 m inside the hull's reach of the sun, far outside the capsule's.
    const flying = flyingAt(outside("sun", -1));
    const riding = flyingAt(outside("sun", -1));
    riding.mode = "escapePod";
    // 1 m inside the capsule's reach.
    const touching = flyingAt(
      outside("sun", ESCAPE_CAPSULE_RADIUS_M - PLAYER_COLLISION_RADIUS_M - 1),
    );
    touching.mode = "escapePod";

    expect(
      stellarContacts(undefined, false, flying, layout).map((r) => r.target),
    ).toEqual([PLAYER_ID]);
    expect(stellarContacts(undefined, false, riding, layout)).toEqual([]);
    expect(
      stellarContacts(undefined, false, touching, layout).map((r) => r.target),
    ).toEqual([PLAYER_ID]);
  });

  it("should carry a copy of the body's position, never the layout's own", () => {
    const player = flyingAt(outside("sun", -1));
    const [record] = stellarContacts(undefined, false, player, layout);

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

/** The options of a step on which a countdown to `g0-s9` can complete. */
function jumpOptions(): StepOptions {
  return {
    ...optionsWith({ collisions: true }),
    hyperspace: {
      fuel: 70,
      origin: { id: "g0-s7", x: 20, y: 173 },
      target: { id: "g0-s9", x: 28, y: 60 },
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
    stellarContacts(world, worldStepped, player, layout),
  );
}

/** Spawn one entity: by default an inert Viper of the real hull's radius. */
function spawn(
  world: World,
  init: Partial<SpawnInit> & Pick<SpawnInit, "position">,
): Entity {
  const specKey = init.specKey ?? "viper";
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      orientation: identity(),
      radius: HULLS.get(specKey)?.collisionRadius ?? 30,
      maxEnergy: 180,
      ...init,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function spawnShip(
  world: World,
  specKey: string,
  position: Vec3,
  orientation: Quat = identity(),
): number {
  return spawn(world, { specKey, position, orientation }).id;
}

/** Spawn an entity `metres` outside (negative: inside) its own reach of `body`. */
function spawnAt(
  world: World,
  body: BodyKey,
  metres: number,
  init: Partial<SpawnInit> = {},
): Entity {
  const entity = spawn(world, { ...init, position: vec(0, 0, 0) });
  entity.position = add(
    layout[body].position,
    scale(OUTWARD, layout[body].radius + entity.radius + metres),
  );
  return entity;
}

/** What `spawnAt` needs to make a ship that an AI flies. */
const PILOTED: Partial<SpawnInit> = { ai: createTestPilotAi(0) };

/** What `spawnAt` needs to make a pod, a plate or a wreck of a debris model. */
function pieceOf({ key, radius }: DebrisModel): Partial<SpawnInit> {
  return {
    kind: "cargo",
    specKey: key,
    scanClass: "CLASS_CARGO",
    radius,
    maxEnergy: DEBRIS_MAX_ENERGY,
  };
}

/** A player in flight far from every body and every ship of a test. */
function farPlayer(): FlightState {
  return flyingAt(vec(1e7, 0, 0));
}

/** Give `ship` a proximity alert on `other` and let it start avoiding it. */
function alertTo(ship: Entity, other: Entity): void {
  const stats = NPC_FLIGHT.find(({ specKey }) => specKey === ship.specKey);
  if (stats === undefined) throw new Error(`no flight stats: ${ship.specKey}`);
  ship.steer.proximityAlert = other.id;
  avoidCollision(ship, {
    view: createSyntheticView(
      [
        {
          id: other.id,
          kind: "ship",
          scanClass: other.scanClass,
          radius: other.radius,
          mass: 0,
          position: other.position,
          orientation: other.orientation,
          speed: 0,
          behaviour: "IDLE",
          targetId: NO_ENTITY,
        },
      ],
      ship,
      1,
    ),
    stats,
    dt: DT,
    draw: () => 0,
    emit: () => undefined,
  });
}

/** The committed NPC catalogue, as far as a launch needs it. */
function npcRecords(): readonly {
  readonly key: string;
  readonly radius: number;
  readonly maxFlightSpeed: number;
}[] {
  return JSON.parse(
    readFileSync(
      new URL("../../../src/content/generated/ships-npc.json", import.meta.url),
      "utf8",
    ),
  ) as ReturnType<typeof npcRecords>;
}

/** The player's own pulse from its pose. */
function pulseOf(player: FlightState): ShotRequest {
  const laser = "EQ_WEAPON_PULSE_LASER";
  return {
    shooter: PLAYER_ID,
    ray: playerLaserRay(player.position, player.orientation, "fore", laser),
    laser,
  };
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

/** Every `shipDestroyed` among `events`: the victim and its killer. */
function destroyedIn(events: readonly SimEvent[]) {
  return events.flatMap((event) =>
    event.kind === "shipDestroyed" ? [[event.id, event.killer]] : [],
  );
}
