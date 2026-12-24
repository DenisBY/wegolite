// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The write side of the AI seam (FOUND-13; plan 08-07; T-08-12, T-08-51).
 * Expected values come from the rules of the plan and the shared limits, never
 * from running the implementation.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import {
  addDefenseTarget,
  cargoDemand,
  commsPersonality,
  commsRole,
  defenseTargets,
  playerRole,
  primaryAggressor,
  setCargoDemand,
  setPrimaryAggressor,
  setWormholeTargetUntil,
  wormholeTargetUntil,
  writeConstructorState,
} from "../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiContext,
  AiEvent,
} from "../../../src/sim/ai/types.js";
import { identity, vec } from "../../../src/sim/math.js";
import { steerShip } from "../../../src/sim/npc/dispatch.js";
import type { SteerContext } from "../../../src/sim/npc/dispatch.js";
import { OOLITE_DEFAULT_FLIGHT_STATS } from "../../../src/sim/npc/stats.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { npcHoldCount } from "../../../src/sim/world/npc-hold.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import { debrisFixtureWithBoxes } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightMode } from "../../../src/sim/flight/state.js";
import type {
  ScriptOffence,
  ShipControl,
} from "../../../src/sim/world/control.js";
import {
  createShipControl,
  isValidInWorld,
} from "../../../src/sim/world/control-impl.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { escortIdsOf } from "../../../src/sim/world/escort-order.js";
import { groupOrderOf } from "../../../src/sim/world/group-members.js";
import { dockEscortsFor } from "../../../src/sim/world/requests.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { BehaviourId, ScanClass } from "../../../src/sim/world/ids.js";
import {
  MAX_ENTITY_MAGNITUDE,
  MAX_UINT32,
} from "../../../src/sim/world/limits.js";
import {
  commitWorld,
  createWorld,
  killEntity,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import {
  hashWorld,
  serializeGroups,
} from "../../../src/sim/world/serialize.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  dockingPortOf,
  exitFactsOf,
} from "../../../src/sim/world/departure.js";
import { portFrame } from "../../../src/sim/dock/port-frame.js";
import { add, scale } from "../../../src/sim/math.js";
import { dockingFacts } from "../../helpers/docking-port.js";

/** The exhaustive member set of ShipControl: adding or removing one fails typecheck. */
const CONTROL_MEMBERS: Record<keyof ShipControl, true> = {
  setTarget: true,
  setDestination: true,
  setDesiredRange: true,
  setDesiredSpeed: true,
  perform: true,
  scheduleWake: true,
  fire: true,
  writeShared: true,
  standDownEscorts: true,
  noteDistraction: true,
  appointGroupLeader: true,
  joinGroup: true,
  requestHelpFromGroup: true,
  broadcastDistressMessage: true,
  offerToEscort: true,
  commsMessage: true,
  requestDockingInstructions: true,
  exitSystem: true,
  notifyGroupOfWormhole: true,
  enterWormhole: true,
  dumpCargo: true,
  markOffender: true,
  reduceOffence: true,
  markTargetForFines: true,
  setLights: true,
  setPrimaryRole: true,
  dockEscorts: true,
  startSelfDestruct: true,
  detonate: true,
  selfDestruct: true,
};

function shipInit(overrides: Partial<SpawnInit> = {}): SpawnInit {
  return {
    kind: "ship",
    specKey: "test-ship",
    scanClass: "CLASS_NEUTRAL",
    position: vec(100, 200, 300),
    orientation: identity(),
    radius: 50,
    speed: 7,
    ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
    ...overrides,
  };
}

function spawnOk(world: World, overrides: Partial<SpawnInit> = {}) {
  const result = spawnEntity(world, shipInit(overrides), 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const entity = result.entity;
  return entity;
}

describe("ShipControl member set", () => {
  it("equals the pinned CONTROL_MEMBERS exactly (Pitfall 19)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    expect(Object.keys(control).sort()).toEqual(
      Object.keys(CONTROL_MEMBERS).sort(),
    );
  });
});

describe("actor-only writes (T-08-12)", () => {
  it("writes to the actor land in the actor's nav fields only", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    const before = structuredClone(actor);

    control.setTarget(actor.id, 105);
    control.setDestination(actor.id, vec(1, 2, 3));
    control.setDesiredRange(actor.id, 400);
    control.setDesiredSpeed(actor.id, 250);
    control.perform(actor.id, "FLY_TO_DESTINATION");

    expect(actor.nav).toEqual({
      behaviour: "FLY_TO_DESTINATION",
      targetId: 105,
      destination: vec(1, 2, 3),
      desiredRange: 400,
      desiredSpeed: 250,
    });
    // Nothing outside nav changed.
    expect({ ...actor, nav: before.nav }).toEqual(before);
  });

  it("a write whose id is not the actor changes nothing", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const other = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    const otherBefore = structuredClone(other);
    const actorBefore = structuredClone(actor);

    for (const id of [other.id, PLAYER_ID, MAIN_STATION_ID, NO_ENTITY, 9999]) {
      control.setTarget(id, 105);
      control.setDestination(id, vec(1, 2, 3));
      control.setDesiredRange(id, 400);
      control.setDesiredSpeed(id, 250);
      control.perform(id, "FLY_TO_DESTINATION");
      control.scheduleWake(id, 30);
      control.fire(id);
    }

    expect(other).toEqual(otherBefore);
    expect(actor).toEqual(actorBefore);
    expect(world.fireQueue).toEqual([]);
  });

  it("a control for a killed, committed or never-spawned actor writes nothing", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    const ghost = createShipControl(world, 777, 0);
    killEntity(world, actor.id);
    const before = structuredClone(actor);

    control.setDesiredSpeed(actor.id, 99);
    control.scheduleWake(actor.id, 5);
    ghost.setDesiredSpeed(777, 99);
    expect(actor).toEqual(before);

    commitWorld(world);
    control.setTarget(actor.id, 3);
    expect(world.store.get(actor.id)).toBeUndefined();
  });

  it("a control over the player id or a static id writes nothing", () => {
    const world = createWorld(1);
    const bystander = spawnOk(world);
    const before = structuredClone(bystander);
    for (const id of [PLAYER_ID, MAIN_STATION_ID]) {
      const control = createShipControl(world, id, 0);
      control.setDesiredSpeed(id, 5);
      control.perform(id, "FLY_TO_DESTINATION");
      control.scheduleWake(id, 5);
    }
    expect(bystander).toEqual(before);
  });
});

describe("fire (CBT-07, Pitfall 19, T-13-20, T-13-21)", () => {
  it("queues the actor once per tick and nothing else", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    const before = structuredClone(actor);

    control.fire(actor.id);
    control.fire(actor.id);
    expect(world.fireQueue).toEqual([{ id: actor.id, facing: "fore" }]);
    // The shot is queued, never resolved here: the entity is untouched.
    expect(actor).toEqual(before);
  });

  it("queues one request per facing: aft beside fore, a repeat of either ignored, a malformed facing ignored", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    control.fire(actor.id, "aft");
    control.fire(actor.id, "aft");
    control.fire(actor.id, "fore");
    control.fire(actor.id);
    control.fire(actor.id, "up" as never);
    control.fire(actor.id, 3 as never);
    expect(world.fireQueue).toEqual([
      { id: actor.id, facing: "aft" },
      { id: actor.id, facing: "fore" },
    ]);
  });

  it("ignores an aft call addressed to another entity", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const other = spawnOk(world);
    createShipControl(world, actor.id, 0).fire(other.id, "aft");
    expect(world.fireQueue).toEqual([]);
  });

  it("ignores a call addressed to another entity, the player, a static or a ghost, without throwing", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const other = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);

    for (const id of [other.id, PLAYER_ID, MAIN_STATION_ID, NO_ENTITY, 9999]) {
      expect(() => control.fire(id)).not.toThrow();
    }
    expect(world.fireQueue).toEqual([]);
  });

  it("ignores a killed or committed actor", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    killEntity(world, actor.id);
    commitWorld(world);
    control.fire(actor.id);
    expect(world.fireQueue).toEqual([]);
  });

  it("never holds more than one entry per actor, so the queue stays bounded by the store", () => {
    const world = createWorld(1);
    const ids: number[] = [];
    for (let i = 0; i < 12; i += 1) ids.push(spawnOk(world).id);
    for (const id of ids) {
      const control = createShipControl(world, id, 0);
      control.fire(id);
      control.fire(id);
    }
    expect(world.fireQueue).toEqual(ids.map((id) => ({ id, facing: "fore" })));
  });
});

describe("argument validation: ignore, never throw, never clamp", () => {
  it("setDestination stores a copy", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    const target = { x: 1, y: 2, z: 3 };
    control.setDestination(actor.id, target);
    target.x = 99;
    expect(actor.nav.destination).toEqual(vec(1, 2, 3));
    expect(actor.nav.destination).not.toBe(target);
  });

  it("NaN, Infinity and negative speeds and ranges are ignored", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    control.setDesiredSpeed(actor.id, 50);
    control.setDesiredRange(actor.id, 60);

    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -1, -0.001]) {
      control.setDesiredSpeed(actor.id, bad);
      control.setDesiredRange(actor.id, bad);
      expect(actor.nav.desiredSpeed, `speed ${String(bad)}`).toBe(50);
      expect(actor.nav.desiredRange, `range ${String(bad)}`).toBe(60);
    }
    control.setDesiredSpeed(actor.id, 0);
    control.setDesiredRange(actor.id, 0);
    expect(actor.nav.desiredSpeed).toBe(0);
    expect(actor.nav.desiredRange).toBe(0);
  });

  it("perform with an unknown behaviour is ignored", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    control.perform(actor.id, "NOT_A_BEHAVIOUR" as BehaviourId);
    control.perform(actor.id, "idle" as BehaviourId);
    control.perform(actor.id, "" as BehaviourId);
    expect(actor.nav.behaviour).toBe("IDLE");
    control.perform(actor.id, "TUMBLE");
    expect(actor.nav.behaviour).toBe("TUMBLE");
  });

  it("scheduleWake sets, keeps the earlier of, and never delays a wake", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 100);
    expect(actor.ai?.wakeTick).toBe(0);

    control.scheduleWake(actor.id, 30);
    expect(actor.ai?.wakeTick).toBe(130);
    control.scheduleWake(actor.id, 60);
    expect(actor.ai?.wakeTick).toBe(130);
    control.scheduleWake(actor.id, 10);
    expect(actor.ai?.wakeTick).toBe(110);
  });

  it("scheduleWake ignores 0, fractions, NaN, negatives and infinity", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 100);
    for (const bad of [0, 1.5, Number.NaN, -3, Number.POSITIVE_INFINITY]) {
      control.scheduleWake(actor.id, bad);
      expect(actor.ai?.wakeTick, `ticks ${String(bad)}`).toBe(0);
    }
    control.scheduleWake(actor.id, 1);
    expect(actor.ai?.wakeTick).toBe(101);
  });

  it("scheduleWake on an actor without an AI component changes nothing", () => {
    const world = createWorld(1);
    const actor = spawnOk(world, { ai: null });
    const control = createShipControl(world, actor.id, 100);
    const before = structuredClone(actor);
    control.scheduleWake(actor.id, 30);
    expect(actor).toEqual(before);
    expect(actor.ai).toBeNull();
  });
});

describe("the shared serialised domain (Round 4 consensus 12, T-08-51)", () => {
  it("setDesiredSpeed and setDesiredRange accept 1e12 and ignore 1e13", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);

    control.setDesiredSpeed(actor.id, 1e13);
    control.setDesiredRange(actor.id, 1e13);
    expect(actor.nav.desiredSpeed).toBe(7);
    expect(actor.nav.desiredRange).toBe(0);

    control.setDesiredSpeed(actor.id, MAX_ENTITY_MAGNITUDE);
    control.setDesiredRange(actor.id, MAX_ENTITY_MAGNITUDE);
    expect(actor.nav.desiredSpeed).toBe(1e12);
    expect(actor.nav.desiredRange).toBe(1e12);
  });

  it("setTarget accepts 0 and 0xffffffff and ignores 2 ** 32, -1, 1.5 and NaN", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);

    control.setTarget(actor.id, 200);
    for (const bad of [2 ** 32, -1, 1.5, Number.NaN, 2 ** 53]) {
      control.setTarget(actor.id, bad);
      expect(actor.nav.targetId, `target ${String(bad)}`).toBe(200);
    }
    control.setTarget(actor.id, 0xffffffff);
    expect(actor.nav.targetId).toBe(MAX_UINT32);
    control.setTarget(actor.id, 0);
    expect(actor.nav.targetId).toBe(0);
  });

  it("setTarget restarts the tracking curve: it sets trackingCount to 0 and changes no other steering field (ShipEntity.m:8659-8665)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    actor.steer.trackingCount = 4;
    actor.steer.trackingTicks = [9, 8, 7, 6];
    actor.steer.frustration = 3;
    actor.steer.pitchingOver = true;
    const before = structuredClone(actor.steer);

    control.setTarget(actor.id, 200);

    expect(actor.nav.targetId).toBe(200);
    expect(actor.steer.trackingCount).toBe(0);
    // Everything else, the stale samples included, is as it was; the world
    // step starts the curve and the sanitiser zeroes stale samples at count 0.
    expect({ ...actor.steer, trackingCount: 4 }).toEqual(before);
  });

  it("setTarget(0) also leaves the curve pending (nothing to start without a target)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    actor.steer.trackingCount = 4;
    control.setTarget(actor.id, 0);
    expect(actor.nav.targetId).toBe(0);
    expect(actor.steer.trackingCount).toBe(0);
  });

  it("a refused setTarget leaves the curve running", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    actor.steer.trackingCount = 4;
    control.setTarget(actor.id, 200);
    actor.steer.trackingCount = 4;
    for (const bad of [2 ** 32, -1, 1.5, Number.NaN]) {
      control.setTarget(actor.id, bad);
      expect(actor.steer.trackingCount, `target ${String(bad)}`).toBe(4);
      expect(actor.nav.targetId).toBe(200);
    }
  });

  it("setTarget with the actor's own id changes nothing, the previous target included (ShipEntity.m:8661-8662)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    control.setTarget(actor.id, 200);
    actor.steer.trackingCount = 4;
    const before = structuredClone(actor);

    control.setTarget(actor.id, actor.id);

    expect(actor).toEqual(before);
    expect(actor.nav.targetId).toBe(200);
    expect(actor.steer.trackingCount).toBe(4);
  });

  it("setDestination ignores a component beyond 1e12, NaN or Infinity; accepts the bound", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    const start = structuredClone(actor.nav.destination);

    for (const bad of [1e13, -1e13, Number.NaN, Number.POSITIVE_INFINITY]) {
      control.setDestination(actor.id, vec(bad, 0, 0));
      control.setDestination(actor.id, vec(0, bad, 0));
      control.setDestination(actor.id, vec(0, 0, bad));
      expect(actor.nav.destination, `component ${String(bad)}`).toEqual(start);
    }
    control.setDestination(actor.id, vec(1e12, -1e12, 0));
    expect(actor.nav.destination).toEqual(vec(1e12, -1e12, 0));
  });

  it('perform ignores "constructor", "toString" and "__proto__"', () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    for (const name of [
      "constructor",
      "toString",
      "__proto__",
      "hasOwnProperty",
    ]) {
      control.perform(actor.id, name as BehaviourId);
      expect(actor.nav.behaviour, name).toBe("IDLE");
    }
  });

  it("scheduleWake ignores a wake past 0xffffffff and accepts exactly 0xffffffff", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const late = createShipControl(world, actor.id, 0xffffffff - 5);

    late.scheduleWake(actor.id, 10);
    expect(actor.ai?.wakeTick).toBe(0);
    late.scheduleWake(actor.id, 2 ** 40);
    expect(actor.ai?.wakeTick).toBe(0);
    late.scheduleWake(actor.id, 5);
    expect(actor.ai?.wakeTick).toBe(0xffffffff);
  });

  it("scheduleWake ignores a control whose tick is not a uint32", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    for (const tick of [Number.NaN, -1, 2 ** 32]) {
      createShipControl(world, actor.id, tick).scheduleWake(actor.id, 1);
      expect(actor.ai?.wakeTick, `tick ${String(tick)}`).toBe(0);
    }
  });
});

/**
 * The perform* entry effects of plan 14-09 (AI-01). Every expectation is read
 * off `ShipEntityAI.m` (the line is named in the comment), never from running
 * the implementation.
 */
describe("perform entry effects (ShipEntityAI.m:350-480, plan 14-09)", () => {
  /** A context over the real world view whose draws come from `draws`. */
  function steerContext(
    world: World,
    draws: readonly number[],
  ): { ctx: SteerContext; used: () => number } {
    const { layout } = laveFixture();
    const player = initFlightState(layout);
    player.mode = "inFlight";
    let used = 0;
    const ctx: SteerContext = {
      view: createWorldView(world, player, layout),
      stats: OOLITE_DEFAULT_FLIGHT_STATS,
      dt: 1 / 120,
      draw: () => {
        const value = draws[used];
        if (value === undefined) throw new Error("unexpected draw");
        used += 1;
        return value;
      },
      emit: () => {
        throw new Error("unexpected event");
      },
    };
    return { ctx, used: () => used };
  }

  it("IDLE sets the behaviour and frustration 0 at once (performIdle, 407-411)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    actor.nav.behaviour = "FLY_TO_DESTINATION";
    actor.steer.frustration = 3;
    actor.steer.entryPending = true;
    control.perform(actor.id, "IDLE");
    expect(actor.nav.behaviour).toBe("IDLE");
    expect(actor.steer.frustration).toBe(0);
    expect(actor.steer.entryPending).toBe(false);
  });

  it("STOP_STILL also sets the desired speed to 0 at once (performStop, 466-471)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    actor.nav.desiredSpeed = 120;
    actor.steer.frustration = 3;
    control.perform(actor.id, "STOP_STILL");
    expect(actor.nav.behaviour).toBe("STOP_STILL");
    expect(actor.nav.desiredSpeed).toBe(0);
    expect(actor.steer.frustration).toBe(0);
    expect(actor.steer.entryPending).toBe(false);
  });

  it("TUMBLE sets the behaviour and frustration 0 at once and defers the sticks (performTumble, 473-479)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    actor.steer.frustration = 3;
    control.perform(actor.id, "TUMBLE");
    expect(actor.nav.behaviour).toBe("TUMBLE");
    expect(actor.steer.frustration).toBe(0);
    expect(actor.steer.entryPending).toBe(true);
    // The draws and the ship's stats are not available here: nothing else moved.
    expect(actor.steer.stickRoll).toBe(0);
    expect(actor.steer.stickPitch).toBe(0);
  });

  it("the next update draws roll then pitch and sets max * 2 * (u - 0.5), then clears the flag", () => {
    const world = createWorld(1);
    const actor = spawnOk(world, { speed: 0, ai: null });
    actor.steer.accuracy = 2; // resolved: the update draws only for the entry
    const control = createShipControl(world, actor.id, 0);
    control.perform(actor.id, "TUMBLE");
    // Default stats: max roll 2.0, max pitch 1.0 (ShipEntity.m:265-266).
    const { ctx, used } = steerContext(world, [0.75, 0.125]);
    const before = structuredClone(actor.position);
    steerShip(actor, ctx);
    expect(used()).toBe(2);
    // stick_roll = 2.0 * 2.0 * (0.75 - 0.5) = 1.0, stick_pitch = 1.0 * 2.0 * (0.125 - 0.5) = -0.75
    expect(actor.steer.stickRoll).toBe(1);
    expect(actor.steer.stickPitch).toBe(-0.75);
    expect(actor.steer.entryPending).toBe(false);
    // behaviour_tumble ran applySticks once: the rates moved by one step.
    expect(actor.steer.flightRoll).toBeCloseTo(2 / 120, 12);
    expect(actor.steer.flightPitch).toBeCloseTo(-4 / 120, 12);
    // applyThrust returns first for TUMBLE: the ship did not move.
    expect(actor.position).toEqual(before);
  });

  it("TUMBLE then IDLE in one think: the next update draws nothing and runs IDLE (the last perform wins)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world, { ai: null });
    actor.steer.accuracy = 2;
    const control = createShipControl(world, actor.id, 0);
    control.perform(actor.id, "TUMBLE");
    control.perform(actor.id, "IDLE");
    expect(actor.steer.entryPending).toBe(false);
    const { ctx, used } = steerContext(world, []);
    steerShip(actor, ctx);
    expect(used()).toBe(0);
    expect(actor.nav.behaviour).toBe("IDLE");
    expect(actor.steer.stickRoll).toBe(0);
    expect(actor.steer.stickPitch).toBe(0);
  });

  it("IDLE then TUMBLE in one think: the deferred part of the last perform runs", () => {
    const world = createWorld(1);
    const actor = spawnOk(world, { ai: null });
    actor.steer.accuracy = 2;
    const control = createShipControl(world, actor.id, 0);
    control.perform(actor.id, "IDLE");
    control.perform(actor.id, "TUMBLE");
    const { ctx, used } = steerContext(world, [0.5, 0.5]);
    steerShip(actor, ctx);
    expect(used()).toBe(2);
    expect(actor.steer.stickRoll).toBe(0);
  });

  it("an id with no perform method only sets the behaviour and clears the flag", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    control.perform(actor.id, "TUMBLE");
    actor.steer.frustration = 3;
    control.perform(actor.id, "FLY_TO_DESTINATION");
    expect(actor.nav.behaviour).toBe("FLY_TO_DESTINATION");
    expect(actor.steer.entryPending).toBe(false);
    expect(actor.steer.frustration).toBe(3);
  });

  it("STATION_KEEPING runs behaviour_stop_still as Oolite's shared case does (ShipEntity.m:2493-2496)", () => {
    const world = createWorld(1);
    const actor = spawnOk(world, { ai: null });
    actor.steer.accuracy = 2;
    actor.steer.stickRoll = 1;
    actor.steer.stickPitch = -1;
    actor.steer.flightRoll = 0.5;
    actor.steer.flightPitch = -0.5;
    const control = createShipControl(world, actor.id, 0);
    control.perform(actor.id, "STATION_KEEPING");
    expect(actor.nav.behaviour).toBe("STATION_KEEPING");
    expect(actor.steer.entryPending).toBe(false);
    const { ctx } = steerContext(world, []);
    steerShip(actor, ctx);
    // The sticks went to 0 and the rates moved one step toward 0 (a x4 reversal
    // does not apply: the stick is 0).
    expect(actor.steer.stickRoll).toBe(0);
    expect(actor.steer.stickPitch).toBe(0);
    expect(actor.steer.flightRoll).toBeCloseTo(0.5 - 2 / 120, 12);
    expect(actor.steer.flightPitch).toBeCloseTo(-0.5 + 4 / 120, 12);
  });

  it("an unknown id changes nothing, the pending flag and frustration included", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    control.perform(actor.id, "TUMBLE");
    actor.steer.frustration = 2;
    const before = structuredClone(actor);
    control.perform(actor.id, "NOT_A_BEHAVIOUR" as BehaviourId);
    control.perform(actor.id, "constructor" as BehaviourId);
    expect(actor).toEqual(before);
  });

  it("a perform addressed to another entity changes nothing", () => {
    const world = createWorld(1);
    const actor = spawnOk(world);
    const other = spawnOk(world);
    const control = createShipControl(world, actor.id, 0);
    const before = structuredClone(other);
    control.perform(other.id, "TUMBLE");
    expect(other).toEqual(before);
  });
});

// ---------------------------------------------------------------------------
// The closed cross-ship set (Phase 23 D-16, D-22, D-23; plan 23-06). Expected
// values come from the decisions and from `oolite-priorityai.js` (pin
// 7437f22), never from a run of the implementation.

/**
 * A ship whose priority AI has started (Oolite's constructor ran, `:48-63`),
 * 5 km from every other ship this helper spawns, so no collision or proximity
 * alert touches a stepped world.
 */
function priorityShip(world: World, overrides: Partial<SpawnInit> = {}) {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7200);
  const position = vec(world.store.nextId * 5000, 20_000, 30_000);
  return spawnOk(world, { ai, position, ...overrides });
}

/** The AI of `entity`, which the test spawned with one. */
function aiOf(entity: { readonly ai: AiComponent | null }): AiComponent {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}

/** A think script: what one ship does in its think at `tick`. */
type ThinkScript = (ctx: AiContext, tick: number) => void;

/** What one ship does with an event delivered to it at `tick`. */
type EventScript = (ctx: AiContext, event: AiEvent, tick: number) => void;

/**
 * Run the world step for `ticks` with a test module under the priority key:
 * every due AI thinks once per tick in ascending id (`src/sim/world/step.ts`),
 * a ship's think runs the script registered for its id, and an event the
 * world delivers to a ship runs its event script.
 */
function runThinks(
  world: World,
  scripts: ReadonlyMap<number, ThinkScript>,
  ticks: readonly number[],
  handlers: ReadonlyMap<number, EventScript> = new Map(),
): void {
  const { layout } = laveFixture();
  const player = initFlightState(layout);
  const registry: AiRegistry = {
    priority: {
      think: (ctx) => {
        scripts.get(ctx.self)?.(ctx, ctx.view.tick);
      },
      onEvent: (ctx, event) => {
        handlers.get(ctx.self)?.(ctx, event, ctx.view.tick);
      },
    },
  };
  for (const tick of ticks) {
    player.tick = tick;
    stepWorld(world, player, layout, 1 / 120, registry);
  }
}

describe("writeShared: the same-tick read (D-16, D-23)", () => {
  /** The escort writes the leader's player role at tick 1 (`:1184`). */
  function writeRoleAtTick1(leaderId: number): ThinkScript {
    return (ctx, tick) => {
      if (tick !== 1) return;
      ctx.ctl.writeShared(ctx.self, leaderId, "prole", "role", "player-trader");
    };
  }

  it("a lower-id escort writes the leader's player role in its think; the higher-id leader reads it in the same tick", () => {
    const world = createWorld(1);
    const escort = priorityShip(world);
    const leader = priorityShip(world);
    expect(escort.id).toBeLessThan(leader.id);
    const read: (string | null)[] = [];
    runThinks(
      world,
      new Map<number, ThinkScript>([
        [escort.id, writeRoleAtTick1(leader.id)],
        [leader.id, (ctx) => read.push(playerRole(ctx.ai))],
      ]),
      [1],
    );
    expect(read).toEqual(["player-trader"]);
  });

  it("a higher-id escort writes into a lower-id leader; the leader reads it at its next think", () => {
    const world = createWorld(1);
    const leader = priorityShip(world);
    const escort = priorityShip(world);
    expect(leader.id).toBeLessThan(escort.id);
    const read: (string | null)[] = [];
    runThinks(
      world,
      new Map<number, ThinkScript>([
        [leader.id, (ctx) => read.push(playerRole(ctx.ai))],
        [escort.id, writeRoleAtTick1(leader.id)],
      ]),
      [1, 2],
    );
    // Tick 1: the leader thought before the escort wrote; tick 2: it reads it.
    expect(read).toEqual([null, "player-trader"]);
  });
});

describe("writeShared: field by field under a closed table (D-23, R2-M1, T-23-12)", () => {
  /** An actor and a started target whose `cd` was filled on its own side. */
  function pair() {
    const world = createWorld(1);
    const actor = priorityShip(world);
    const target = priorityShip(world);
    const ai = aiOf(target);
    // Oolite writes these on the ship itself (`:3460`, `:5008`).
    setCargoDemand(ai, "cargodemand", 3);
    setCargoDemand(ai, "cargodemanded", 4);
    setCargoDemand(ai, "cargodemandpaid", 1);
    setCargoDemand(ai, "cargoDropped", 5);
    const control = createShipControl(world, actor.id, 0);
    return { actor, target, ai, control };
  }

  it("cargodemandmet (:2081) is written as met and leaves every other cd field as it was, the ones not cross-writable included", () => {
    const { actor, target, ai, control } = pair();
    control.writeShared(actor.id, target.id, "cd", "cargodemandmet", true);
    expect(cargoDemand(ai, "cargodemandmet")).toBe(1);
    expect(cargoDemand(ai, "cargodemand")).toBe(3);
    expect(cargoDemand(ai, "cargodemanded")).toBe(4);
    expect(cargoDemand(ai, "cargodemandpaid")).toBe(1);
    expect(cargoDemand(ai, "cargoDropped")).toBe(5);
  });

  it("cargodemand (:3681) and cargodemanded (:3672) take a count, each alone", () => {
    const { actor, target, ai, control } = pair();
    control.writeShared(actor.id, target.id, "cd", "cargodemand", 2);
    expect(cargoDemand(ai, "cargodemand")).toBe(2);
    expect(cargoDemand(ai, "cargodemanded")).toBe(4);
    control.writeShared(actor.id, target.id, "cd", "cargodemanded", 7);
    expect(cargoDemand(ai, "cargodemanded")).toBe(7);
    expect(cargoDemand(ai, "cargodemand")).toBe(2);
    control.writeShared(actor.id, target.id, "cd", "cargodemand", 0);
    expect(cargoDemand(ai, "cargodemand")).toBe(0);
    control.writeShared(
      actor.id,
      target.id,
      "cd",
      "cargodemand",
      MAX_ENTITY_MAGNITUDE,
    );
    expect(cargoDemand(ai, "cargodemand")).toBe(MAX_ENTITY_MAGNITUDE);
  });

  it("crp personality (:547) is written and the comms role is left as it was", () => {
    const { actor, target, ai, control } = pair();
    const personality = "x".repeat(128);
    control.writeShared(actor.id, target.id, "crp", "personality", personality);
    expect(commsPersonality(ai)).toBe(personality);
    expect(commsRole(ai)).toBe("generic");
  });

  it("refuses a cross-ship write of the paid flag: Oolite sets it only on the ship itself (:3460)", () => {
    const { actor, target, ai, control } = pair();
    control.writeShared(actor.id, target.id, "cd", "cargodemandpaid", 0);
    control.writeShared(actor.id, target.id, "cd", "cargodemandpaid", 9);
    control.writeShared(actor.id, target.id, "cd", "cargodemandpaid", true);
    expect(cargoDemand(ai, "cargodemandpaid")).toBe(1);
  });

  it("refuses a cross-ship dropped-cargo record other than the group reset to 0 (:4813, the D-22 amendment of plan 23.1-11)", () => {
    const { actor, target, ai, control } = pair();
    control.writeShared(actor.id, target.id, "cd", "cargoDropped", 8);
    control.writeShared(actor.id, target.id, "cd", "cargoDropped", -1);
    control.writeShared(actor.id, target.id, "cd", "cargoDropped", false);
    control.writeShared(actor.id, target.id, "cd", "cargoDropped", "0");
    control.writeShared(actor.id, target.id, "cd", "oolite_cargoDropped", 0);
    expect(cargoDemand(ai, "cargoDropped")).toBe(5);
  });

  it("resets the dropped-cargo record to 0 and leaves every other cd field as it was (:4813)", () => {
    const { actor, target, ai, control } = pair();
    control.writeShared(actor.id, target.id, "cd", "cargoDropped", 0);
    expect(cargoDemand(ai, "cargoDropped")).toBe(0);
    expect(cargoDemand(ai, "cargodemand")).toBe(3);
    expect(cargoDemand(ai, "cargodemanded")).toBe(4);
    expect(cargoDemand(ai, "cargodemandpaid")).toBe(1);
  });

  it("refuses the comms role, a key outside SHARED_PARAM_KEYS and a field outside the table, prototype names included", () => {
    const { actor, target, ai, control } = pair();
    const before = structuredClone(ai);
    const cases: readonly (readonly [string, string, number | string])[] = [
      ["crp", "role", "pirate"],
      ["crp", "commsRole", "pirate"],
      ["comm", "lastCommSent", 5],
      ["refs", "primaryAggressor", 5],
      ["def", "0", 5],
      ["__proto__", "role", "player-trader"],
      ["constructor", "role", "player-trader"],
      ["cd", "toString", 1],
      ["cd", "constructor", 1],
      ["cd", "__proto__", 1],
      ["cd", "role", "player-trader"],
      ["prole", "personality", "x"],
      ["prole", "hasOwnProperty", "x"],
    ];
    for (const [key, field, value] of cases) {
      expect(() =>
        control.writeShared(actor.id, target.id, key as never, field, value),
      ).not.toThrow();
    }
    expect(ai).toEqual(before);
  });

  it("ignores each malformed value without clamping or throwing", () => {
    const { actor, target, ai, control } = pair();
    const before = structuredClone(ai);
    const cases: readonly (readonly [
      "cd" | "prole" | "crp",
      string,
      number | boolean | string,
    ])[] = [
      ["cd", "cargodemand", -1],
      ["cd", "cargodemand", Number.NaN],
      ["cd", "cargodemand", Number.POSITIVE_INFINITY],
      ["cd", "cargodemand", 1e13],
      ["cd", "cargodemand", "3"],
      ["cd", "cargodemand", true],
      ["cd", "cargodemanded", -0.5],
      ["cd", "cargodemanded", false],
      ["cd", "cargodemandmet", 1],
      ["cd", "cargodemandmet", "true"],
      ["prole", "role", ""],
      ["prole", "role", "Player-Trader"],
      ["prole", "role", "player trader"],
      ["prole", "role", "a".repeat(33)],
      ["prole", "role", 5],
      ["prole", "role", true],
      ["crp", "personality", "x".repeat(129)],
      ["crp", "personality", 3],
      ["crp", "personality", false],
    ];
    for (const [key, field, value] of cases) {
      expect(() =>
        control.writeShared(actor.id, target.id, key, field, value),
      ).not.toThrow();
    }
    expect(ai).toEqual(before);
  });

  it("changes nothing for a target with no AI, a dead target, another AI key, an unstarted AI, the player or a static", () => {
    const world = createWorld(1);
    const actor = priorityShip(world);
    const inert = spawnOk(world, { ai: null });
    const dead = priorityShip(world);
    const other = spawnOk(world); // the test pilot
    const unstarted = spawnOk(world, { ai: createPriorityAi("trader", 0) });
    killEntity(world, dead.id);
    const control = createShipControl(world, actor.id, 0);
    const before = structuredClone([inert, dead, other, unstarted]);
    for (const target of [
      inert.id,
      dead.id,
      other.id,
      unstarted.id,
      PLAYER_ID,
      MAIN_STATION_ID,
      NO_ENTITY,
      9999,
    ]) {
      control.writeShared(actor.id, target, "prole", "role", "player-trader");
      control.writeShared(actor.id, target, "cd", "cargodemand", 2);
      control.writeShared(actor.id, target, "crp", "personality", "x");
    }
    expect([inert, dead, other, unstarted]).toEqual(before);
  });

  it("changes nothing when the id is not the live actor", () => {
    const world = createWorld(1);
    const actor = priorityShip(world);
    const bystander = priorityShip(world);
    const target = priorityShip(world);
    const control = createShipControl(world, actor.id, 0);
    const before = structuredClone(target);
    for (const id of [bystander.id, target.id, PLAYER_ID, NO_ENTITY, 9999]) {
      control.writeShared(id, target.id, "prole", "role", "player-trader");
    }
    killEntity(world, actor.id);
    control.writeShared(actor.id, target.id, "prole", "role", "player-trader");
    expect(target).toEqual(before);
    expect(playerRole(aiOf(target))).toBeNull();
  });
});

/** An escort of `leader` in formation slot `slot`, running a started priority AI. */
function escortOf(world: World, leader: number, slot: number) {
  return priorityShip(world, { ownerId: leader, escortSlot: slot });
}

/** The liveness rule of `WorldView.isValid` over `world` (plan 23-08). */
function viewIsValid(world: World): (id: number) => boolean {
  const { layout } = laveFixture();
  const view = createWorldView(world, initFlightState(layout), layout);
  return (id) => view.isValid(id);
}

/** Every id stored in `ai`'s defense targets, whatever their liveness. */
function storedDefense(ai: AiComponent): readonly number[] {
  return defenseTargets(ai, () => true);
}

describe("isValidInWorld: the world-side liveness rule of the def writes (round-5 LOW)", () => {
  it("agrees with createWorldView(...).isValid for the player, the statics, a destroyed buoy, a live ship, a dead ship and a removed id", () => {
    const world = createWorld(1);
    const live = priorityShip(world);
    const dying = priorityShip(world);
    const removed = priorityShip(world);
    killEntity(world, removed.id);
    commitWorld(world);
    killEntity(world, dying.id);
    world.staticHealth.witchpoint = 0;
    const isValid = viewIsValid(world);
    const ids = [
      NO_ENTITY,
      PLAYER_ID,
      PLANET_ID,
      SUN_ID,
      MAIN_STATION_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
      live.id,
      dying.id,
      removed.id,
      9999,
    ];
    expect(ids.map((id) => isValidInWorld(world, id))).toEqual(
      ids.map((id) => isValid(id)),
    );
    // The cases the rule exists for: valid ids that are not ships, and gone ones.
    expect(isValidInWorld(world, PLAYER_ID)).toBe(true);
    expect(isValidInWorld(world, MAIN_STATION_ID)).toBe(true);
    expect(isValidInWorld(world, STATION_NAV_BUOY_ID)).toBe(true);
    expect(isValidInWorld(world, WITCHPOINT_BUOY_ID)).toBe(false);
    expect(isValidInWorld(world, removed.id)).toBe(false);
  });
});

describe("standDownEscorts (D-22; oolite-priorityai.js:3517-3530, ShipEntity.m:8774-8797)", () => {
  it("narrows the leader and every escort running its AI, in escortGroup.ships order, and touches nothing else", () => {
    const world = createWorld(1);
    const leader = priorityShip(world);
    const target = priorityShip(world);
    const other = priorityShip(world);
    // Spawned in slot order 1, 0, 2: the walk goes by slot, not by id.
    const slot1 = escortOf(world, leader.id, 1);
    const slot0 = escortOf(world, leader.id, 0);
    const keeps = escortOf(world, leader.id, 2);
    const pilot = spawnOk(world, {
      ownerId: leader.id,
      escortSlot: 3,
      position: vec(900_000, 0, 0),
    });
    const stranger = priorityShip(world, { ownerId: other.id });
    const isLive = viewIsValid(world);
    for (const ship of [leader, slot1, slot0, keeps, stranger]) {
      addDefenseTarget(aiOf(ship), target.id, isLive);
      setPrimaryAggressor(aiOf(ship), target.id);
    }
    addDefenseTarget(aiOf(slot1), other.id, isLive);
    for (const ship of [leader, slot1, slot0, pilot, stranger]) {
      ship.nav.targetId = target.id;
    }
    keeps.nav.targetId = other.id;
    const untouched = structuredClone([target, other, pilot, stranger]);
    const keepsBefore = structuredClone(keeps);

    createShipControl(world, leader.id, 0).standDownEscorts(
      leader.id,
      target.id,
    );

    // Whose target was `target`: the target, the aggressor and the def entry go.
    for (const ship of [leader, slot1, slot0]) {
      expect(ship.nav.targetId).toBe(NO_ENTITY);
      expect(primaryAggressor(aiOf(ship))).toBe(NO_ENTITY);
      expect(storedDefense(aiOf(ship))).not.toContain(target.id);
    }
    expect(storedDefense(aiOf(slot1))).toEqual([other.id]);
    // An escort with another target keeps it and its aggressor; only the def
    // entry goes (`removeDefenseTarget:` runs for every escort, `:3521`).
    expect(keeps.nav.targetId).toBe(other.id);
    expect(primaryAggressor(aiOf(keeps))).toBe(target.id);
    expect(storedDefense(aiOf(keeps))).toEqual([]);
    expect({ ...keeps, ai: keepsBefore.ai }).toEqual(keepsBefore);
    // Another AI key and another leader's escort are not walked.
    expect([target, other, pilot, stranger]).toEqual(untouched);
    // One shipTargetLost per cleared target: the leader first, then by slot.
    expect(world.aiQueue).toEqual(
      [leader, slot0, slot1].map((ship) => ({
        to: ship.id,
        name: "shipTargetLost",
        a: target.id,
        b: target.id,
      })),
    );
  });

  it("a lone leader with no escort record stands itself down and posts its own shipTargetLost (round-3 R3-M5, ShipEntity.m:5991-5999)", () => {
    const world = createWorld(1);
    const leader = priorityShip(world);
    const target = priorityShip(world);
    const ai = aiOf(leader);
    addDefenseTarget(ai, target.id, viewIsValid(world));
    leader.nav.targetId = target.id;

    createShipControl(world, leader.id, 0).standDownEscorts(
      leader.id,
      target.id,
    );

    expect(leader.nav.targetId).toBe(NO_ENTITY);
    expect(storedDefense(ai)).toEqual([]);
    expect(world.aiQueue).toEqual([
      { to: leader.id, name: "shipTargetLost", a: target.id, b: target.id },
    ]);
  });

  it("keeps the player's and a static id in def and drops a removed ship's (the isValid rule, not a live-ship test; round-5 LOW)", () => {
    const world = createWorld(1);
    const leader = priorityShip(world);
    const escort = escortOf(world, leader.id, 0);
    const target = priorityShip(world);
    const gone = priorityShip(world);
    const ai = aiOf(escort);
    const isLive = viewIsValid(world);
    for (const id of [PLAYER_ID, MAIN_STATION_ID, gone.id, target.id]) {
      addDefenseTarget(ai, id, isLive);
    }
    expect(storedDefense(ai)).toEqual([
      PLAYER_ID,
      MAIN_STATION_ID,
      gone.id,
      target.id,
    ]);
    killEntity(world, gone.id);
    commitWorld(world);

    createShipControl(world, leader.id, 0).standDownEscorts(
      leader.id,
      target.id,
    );

    expect(storedDefense(ai)).toEqual([PLAYER_ID, MAIN_STATION_ID]);
  });

  it("changes nothing for a call not from the live actor, or a target that is 0 or outside uint32", () => {
    const world = createWorld(1);
    const leader = priorityShip(world);
    const escort = escortOf(world, leader.id, 0);
    const target = priorityShip(world);
    const isLive = viewIsValid(world);
    for (const ship of [leader, escort]) {
      addDefenseTarget(aiOf(ship), target.id, isLive);
      ship.nav.targetId = target.id;
    }
    // An escort with no target: a call for target 0 must not "clear" it.
    const idle = escortOf(world, leader.id, 1);
    const control = createShipControl(world, leader.id, 0);
    const before = structuredClone([leader, escort, idle]);

    for (const id of [escort.id, PLAYER_ID, NO_ENTITY, 9999]) {
      control.standDownEscorts(id, target.id);
    }
    for (const bad of [NO_ENTITY, -1, 1.5, Number.NaN, 2 ** 32]) {
      control.standDownEscorts(leader.id, bad);
    }

    expect([leader, escort, idle]).toEqual(before);
    expect(world.aiQueue).toEqual([]);
  });
});

describe("standDownEscorts: the same-tick read in both id orders (D-16, D-22)", () => {
  /** What the escort sees in a think: its target and its live def. */
  type Seen = readonly [number, readonly number[]];

  function run(order: "leader-lower" | "leader-higher"): {
    seen: Seen[];
    target: number;
  } {
    const world = createWorld(1);
    const target = priorityShip(world);
    // Ids follow spawn order, and the escort names its leader's id as owner:
    // in the leader-higher order that id is the one after the escort's.
    const leaderId =
      order === "leader-lower" ? world.store.nextId : world.store.nextId + 1;
    const first =
      order === "leader-lower"
        ? priorityShip(world)
        : escortOf(world, leaderId, 0);
    const second =
      order === "leader-lower"
        ? escortOf(world, leaderId, 0)
        : priorityShip(world);
    const leader = order === "leader-lower" ? first : second;
    const escort = order === "leader-lower" ? second : first;
    expect(leader.id).toBe(leaderId);
    const isLive = viewIsValid(world);
    for (const ship of [leader, escort]) {
      addDefenseTarget(aiOf(ship), target.id, isLive);
      ship.nav.targetId = target.id;
    }
    const seen: Seen[] = [];
    runThinks(
      world,
      new Map<number, ThinkScript>([
        [
          leader.id,
          (ctx, tick) => {
            if (tick === 1) ctx.ctl.standDownEscorts(ctx.self, target.id);
          },
        ],
        [
          escort.id,
          (ctx) => {
            seen.push([
              ctx.view.ship(ctx.self)?.targetId ?? -1,
              defenseTargets(ctx.ai, (id) => ctx.view.isValid(id)),
            ]);
          },
        ],
      ]),
      [1, 2],
    );
    return { seen, target: target.id };
  }

  it("leader lower: the escort's think later in the same tick sees its target cleared and the target gone from def", () => {
    const { seen } = run("leader-lower");
    expect(seen).toEqual([
      [NO_ENTITY, []],
      [NO_ENTITY, []],
    ]);
  });

  it("leader higher: the escort thought before the call and sees the stand-down at its next think", () => {
    const { seen, target } = run("leader-higher");
    expect(seen).toEqual([
      [target, [target]],
      [NO_ENTITY, []],
    ]);
  });
});

describe("noteDistraction (D-22; oolite-priorityai.js:1062-1074)", () => {
  it("posts shipAttackerDistracted (a = whom) to the actor's current target, read at the call, and leaves the target as it was", () => {
    const world = createWorld(1);
    const actor = priorityShip(world);
    const victim = priorityShip(world);
    const whom = priorityShip(world);
    actor.nav.targetId = victim.id;
    const control = createShipControl(world, actor.id, 0);
    const before = structuredClone(actor);

    control.noteDistraction(actor.id, whom.id);
    expect(actor).toEqual(before);
    // The switch that follows it in Oolite (`:5459`) does not redirect the post.
    control.setTarget(actor.id, whom.id);

    expect(world.aiQueue).toEqual([
      { to: victim.id, name: "shipAttackerDistracted", a: whom.id },
    ]);
  });

  it("posts nothing when the actor has no target or its target is not a live ship", () => {
    const world = createWorld(1);
    const actor = priorityShip(world);
    const whom = priorityShip(world);
    const dead = priorityShip(world);
    killEntity(world, dead.id);
    const control = createShipControl(world, actor.id, 0);
    for (const target of [
      NO_ENTITY,
      PLAYER_ID,
      MAIN_STATION_ID,
      dead.id,
      9999,
    ]) {
      actor.nav.targetId = target;
      control.noteDistraction(actor.id, whom.id);
    }
    expect(world.aiQueue).toEqual([]);
  });

  it("posts nothing for a call not from the live actor or a whom that is 0 or outside uint32", () => {
    const world = createWorld(1);
    const actor = priorityShip(world);
    const victim = priorityShip(world);
    const other = priorityShip(world);
    actor.nav.targetId = victim.id;
    other.nav.targetId = victim.id;
    const control = createShipControl(world, actor.id, 0);
    for (const id of [other.id, PLAYER_ID, NO_ENTITY, 9999]) {
      control.noteDistraction(id, other.id);
    }
    for (const bad of [NO_ENTITY, -1, 1.5, Number.NaN, 2 ** 32]) {
      control.noteDistraction(actor.id, bad);
    }
    expect(world.aiQueue).toEqual([]);
  });
});

describe("noteDistraction: delivered in the tick of the call in both id orders (D-16, D-22)", () => {
  function run(order: "actor-lower" | "actor-higher") {
    const world = createWorld(1);
    const first = priorityShip(world);
    const second = priorityShip(world);
    const whom = priorityShip(world);
    const actor = order === "actor-lower" ? first : second;
    const victim = order === "actor-lower" ? second : first;
    actor.nav.targetId = victim.id;
    const heard: (readonly [number, AiEvent])[] = [];
    runThinks(
      world,
      new Map<number, ThinkScript>([
        [
          actor.id,
          (ctx, tick) => {
            if (tick === 1) ctx.ctl.noteDistraction(ctx.self, whom.id);
          },
        ],
      ]),
      [1, 2],
      new Map<number, EventScript>([
        [victim.id, (_ctx, event, tick) => heard.push([tick, event])],
      ]),
    );
    return { heard, whom: whom.id };
  }

  for (const order of ["actor-lower", "actor-higher"] as const) {
    it(`${order}: the target hears shipAttackerDistracted once, in tick 1`, () => {
      const { heard, whom } = run(order);
      expect(heard).toEqual([
        [
          1,
          expect.objectContaining({ name: "shipAttackerDistracted", a: whom }),
        ],
      ]);
    });
  }
});

describe("appointGroupLeader (D-16; oolite-priorityai.js:4747-4760)", () => {
  /** A group of three started ships, its record led by the first. */
  function group() {
    const world = createWorld(1);
    const groupId = world.store.nextId;
    const first = priorityShip(world, { groupId });
    const second = priorityShip(world, { groupId });
    const third = priorityShip(world, { groupId });
    const outsider = priorityShip(world);
    const otherGroup = priorityShip(world, { groupId: outsider.id + 1 });
    world.groups = [
      { id: groupId, leader: first.id },
      { id: otherGroup.id, leader: otherGroup.id },
    ];
    return { world, groupId, first, second, third, outsider, otherGroup };
  }

  /** The world hash (`groups:` prints every record's leader). */
  function worldHash(world: World): string {
    const { layout } = laveFixture();
    return hashWorld(initFlightState(layout), world);
  }

  it("sets the group record's leader when the actor and the leader are live members, and the hash prints it", () => {
    const { world, groupId, second, third, otherGroup } = group();
    // A twin whose record names the new leader from the start.
    const twin = group().world;
    const recordOf = twin.groups[0];
    if (recordOf === undefined) throw new Error("no record");
    recordOf.leader = third.id;
    const before = worldHash(world);

    createShipControl(world, second.id, 0).appointGroupLeader(
      second.id,
      groupId,
      third.id,
    );

    expect(world.groups).toEqual([
      { id: groupId, leader: third.id },
      { id: otherGroup.id, leader: otherGroup.id },
    ]);
    expect(serializeGroups(world.groups)).toBe(
      `groups:${groupId},${third.id};${otherGroup.id},${otherGroup.id}`,
    );
    expect(worldHash(world)).not.toBe(before);
    expect(worldHash(world)).toBe(worldHash(twin));
  });

  it("lets the actor appoint itself (:4749 picks ships[0] or the first jump-capable member)", () => {
    const { world, groupId, second } = group();
    createShipControl(world, second.id, 0).appointGroupLeader(
      second.id,
      groupId,
      second.id,
    );
    expect(world.groups[0]).toEqual({ id: groupId, leader: second.id });
  });

  it("changes nothing when the actor or the leader is not a live member, the group has no record, or the id is not the actor", () => {
    const { world, groupId, first, second, third, outsider, otherGroup } =
      group();
    const dead = priorityShip(world, { groupId });
    killEntity(world, dead.id);
    const before = structuredClone(world.groups);
    const asSecond = createShipControl(world, second.id, 0);
    const asOutsider = createShipControl(world, outsider.id, 0);

    // The leader is not a live member of the group.
    for (const leader of [
      outsider.id,
      otherGroup.id,
      dead.id,
      PLAYER_ID,
      MAIN_STATION_ID,
      NO_ENTITY,
      9999,
      -1,
      1.5,
      Number.NaN,
      2 ** 32,
    ]) {
      asSecond.appointGroupLeader(second.id, groupId, leader);
    }
    // The actor is not a member of the group it names.
    asOutsider.appointGroupLeader(outsider.id, groupId, third.id);
    asSecond.appointGroupLeader(second.id, otherGroup.id, otherGroup.id);
    // A group id with no record, or malformed.
    for (const id of [outsider.id, NO_ENTITY, 9999, -1, Number.NaN]) {
      asOutsider.appointGroupLeader(outsider.id, id, outsider.id);
    }
    // An id that is not the live actor.
    asSecond.appointGroupLeader(first.id, groupId, third.id);
    asSecond.appointGroupLeader(PLAYER_ID, groupId, third.id);

    expect(world.groups).toEqual(before);
  });
});

describe("joinGroup (D-22 amendment, plan 23.1-14; oolite-priorityai.js:3377-3386)", () => {
  /**
   * A pirate pack: the leader and a member in group `pack`; a fighter in its
   * old group `old` [mate, fighter, other], owned by `mate`, targeting the
   * leader; a second fighter with no group, targeting the leader too.
   */
  function scene() {
    const world = createWorld(1);
    const pack = world.store.nextId;
    const leader = priorityShip(world, { groupId: pack });
    const member = priorityShip(world, { groupId: pack });
    const old = world.store.nextId;
    const mate = priorityShip(world, { groupId: old });
    const fighter = priorityShip(world, { groupId: old, ownerId: mate.id });
    const other = priorityShip(world, { groupId: old });
    const loner = priorityShip(world);
    world.groups = [
      { id: pack, leader: leader.id },
      { id: old, leader: mate.id },
    ];
    fighter.nav.targetId = leader.id;
    loner.nav.targetId = leader.id;
    return { world, pack, old, leader, member, mate, fighter, other, loner };
  }

  /** The record of `id`. */
  function recordOf(world: World, id: number) {
    const record = world.groups.find((group) => group.id === id);
    if (record === undefined) throw new Error(`no group ${String(id)}`);
    return record;
  }

  it("moves the actor into its target's group, last in Oolite's order, out of its old group with no owner", () => {
    const { world, pack, old, leader, member, mate, fighter, other } = scene();

    createShipControl(world, fighter.id, 0).joinGroup(fighter.id, pack);

    expect(fighter.groupId).toBe(pack);
    expect(groupOrderOf(world, recordOf(world, pack))).toEqual([
      leader.id,
      member.id,
      fighter.id,
    ]);
    // `removeShip:` moves the last member into the gap (`OOShipGroup.m:285`).
    expect(groupOrderOf(world, recordOf(world, old))).toEqual([
      mate.id,
      other.id,
    ]);
    expect(fighter.ownerId).toBe(NO_ENTITY);
  });

  it("keeps the owner of a ship that had no group (no removeShip: runs)", () => {
    const { world, pack, loner } = scene();
    loner.ownerId = loner.id;

    createShipControl(world, loner.id, 0).joinGroup(loner.id, pack);

    expect(loner.groupId).toBe(pack);
    expect(loner.ownerId).toBe(loner.id);
  });

  it("refuses a group that is not its live target's, a dead or absent target, a group with no record, and an id that is not the actor", () => {
    const { world, pack, old, leader, member, fighter, loner } = scene();
    const unrecorded = priorityShip(world, { groupId: 9999 });
    const before = structuredClone({
      groups: world.groups,
      ships: world.store.live.map((e) => [e.id, e.groupId, e.ownerId]),
    });
    const asFighter = createShipControl(world, fighter.id, 0);
    const asLoner = createShipControl(world, loner.id, 0);

    // Not the target's group, or malformed.
    for (const id of [old, member.id, NO_ENTITY, 9999, -1, 1.5, Number.NaN]) {
      asFighter.joinGroup(fighter.id, id);
    }
    // A recorded group that is not the target's.
    asLoner.joinGroup(loner.id, old);
    // An id that is not the live actor.
    asFighter.joinGroup(loner.id, pack);
    asFighter.joinGroup(PLAYER_ID, pack);
    // A target with a group id that no record has.
    loner.nav.targetId = unrecorded.id;
    asLoner.joinGroup(loner.id, 9999);
    // No target, the player, a static, an absent id.
    for (const target of [NO_ENTITY, PLAYER_ID, MAIN_STATION_ID, 9999]) {
      loner.nav.targetId = target;
      asLoner.joinGroup(loner.id, pack);
    }
    // A dead target (its group still lists it until the commit).
    loner.nav.targetId = leader.id;
    killEntity(world, leader.id);
    asLoner.joinGroup(loner.id, pack);

    expect({
      groups: world.groups,
      ships: world.store.live.map((e) => [e.id, e.groupId, e.ownerId]),
    }).toEqual(before);
  });

  it("makes two fighters that join one group in one tick both members, in drain order", () => {
    // Concurrency edge of AI-04: both thinks of the tick join the pack; the
    // later call comes last, whatever the ids.
    for (const order of ["fighter first", "loner first"] as const) {
      const { world, pack, leader, member, fighter, loner } = scene();
      const first = order === "fighter first" ? fighter : loner;
      const second = order === "fighter first" ? loner : fighter;

      createShipControl(world, first.id, 5).joinGroup(first.id, pack);
      createShipControl(world, second.id, 5).joinGroup(second.id, pack);

      expect(fighter.groupId).toBe(pack);
      expect(loner.groupId).toBe(pack);
      expect(groupOrderOf(world, recordOf(world, pack))).toEqual([
        leader.id,
        member.id,
        first.id,
        second.id,
      ]);
    }
  });
});

// ---------------------------------------------------------------------------
// setTarget's script-side clear (plan 23-35, round-2 R2-H3; D-21's fourth
// example). `this.ship.target = null` runs `removeTarget:[me primaryTarget]`
// (`OOJSShip.m:1383-1385`, `EntityOOJavaScriptExtensions.m:126-147`): a valid
// target runs `noteLostTarget` (`ShipEntity.m:8774-8797`), an invalid one is
// only cleared (`:8673-8678`). Expected values come from those lines.

describe("setTarget's script-side clear (R2-H3; noteLostTarget, ShipEntity.m:8774-8797)", () => {
  it("should remove the def entry, clear the aggressor and the target, and handle shipTargetLost(a = b = target) before the call returns", () => {
    // Arrange
    const world = createWorld(1);
    const target = priorityShip(world);
    const self = priorityShip(world);
    holdTarget(world, self, target.id);
    const log: string[] = [];
    let atReturn: ClearSnapshot | undefined;

    // Act
    runFlagged(world, CLEAR_TICK, {
      think: (ctx) => {
        if (ctx.self !== self.id) return;
        ctx.ctl.setTarget(ctx.self, NO_ENTITY);
        atReturn = snapshotClear(world, self, log);
      },
      onEvent: (ctx, event) => log.push(eventText(ctx.self, event)),
    });

    // Assert
    expect(atReturn).toEqual({
      target: NO_ENTITY,
      def: [],
      aggressor: NO_ENTITY,
      handled: [lostText(self.id, target.id)],
      queuedForSelf: 0,
    });
  });

  it("should drop a defense target the view no longer answers (the isValid rule, round-5 LOW)", () => {
    // Arrange
    const world = createWorld(1);
    const target = priorityShip(world);
    const gone = priorityShip(world);
    const self = priorityShip(world);
    holdTarget(world, self, target.id);
    addDefenseTarget(aiOf(self), gone.id, viewIsValid(world));
    gone.dead = true;

    // Act
    runFlagged(world, CLEAR_TICK, clearIn(self.id));

    // Assert
    expect(storedDefense(aiOf(self))).toEqual([]);
  });

  it("should only clear a target that is no longer valid, posting nothing", () => {
    // Arrange
    const world = createWorld(1);
    const target = priorityShip(world);
    const self = priorityShip(world);
    holdTarget(world, self, target.id);
    target.dead = true;
    const log: string[] = [];

    // Act
    runFlagged(world, CLEAR_TICK, clearIn(self.id, log));

    // Assert
    expect(self.nav.targetId).toBe(NO_ENTITY);
    expect(log).toEqual([]);
  });

  it("should do nothing observable for a ship without a target", () => {
    // Arrange
    const world = createWorld(1);
    const self = priorityShip(world);
    const log: string[] = [];

    // Act
    runFlagged(world, CLEAR_TICK, clearIn(self.id, log));

    // Assert
    expect(self.nav.targetId).toBe(NO_ENTITY);
    expect(log).toEqual([]);
  });

  it("should stay a plain clear for a module that does not drain after its think (the Phase 14 and 17 pilots)", () => {
    // Arrange
    const world = createWorld(1);
    const target = priorityShip(world);
    const self = priorityShip(world);
    holdTarget(world, self, target.id);
    const log: string[] = [];

    // Act
    runFlagged(world, CLEAR_TICK, clearIn(self.id, log), false);

    // Assert
    expect(self.nav.targetId).toBe(NO_ENTITY);
    expect(log).toEqual([]);
    expect(storedDefense(aiOf(self))).toEqual([target.id]);
    expect(primaryAggressor(aiOf(self))).toBe(target.id);
  });

  it("should queue the event of a clear made inside an inline handler (D-21's depth cap)", () => {
    // Arrange
    const world = createWorld(1);
    const target = priorityShip(world);
    const self = priorityShip(world);
    holdTarget(world, self, target.id);
    const log: string[] = [];
    let queuedAtReturn: readonly string[] = [];

    // Act: the think's own event runs inline; its handler clears the target.
    runFlagged(world, CLEAR_TICK, {
      think: (ctx) => {
        if (ctx.self !== self.id) return;
        postAiEvent(world, { to: ctx.self, name: "shipCloseContact" });
        queuedAtReturn = world.aiQueue.map((e) => eventText(e.to, e));
      },
      onEvent: (ctx, event) => {
        log.push(eventText(ctx.self, event));
        if (event.name === "shipCloseContact") {
          ctx.ctl.setTarget(ctx.self, NO_ENTITY);
        }
      },
    });

    // Assert
    const lost = lostText(self.id, target.id);
    expect(queuedAtReturn).toEqual([lost]);
    expect(log).toEqual([`${String(self.id)}:shipCloseContact:-:-`, lost]);
  });

  it("should clear an unexpired held wormhole and handle shipTargetLost with neither a nor b, leaving def and the aggressor (round-3 R3-M4)", () => {
    // Arrange
    const world = createWorld(1);
    const attacker = priorityShip(world);
    const self = priorityShip(world);
    addDefenseTarget(aiOf(self), attacker.id, viewIsValid(world));
    setPrimaryAggressor(aiOf(self), attacker.id);
    setWormholeTargetUntil(aiOf(self), CLEAR_TICK + 600);
    const log: string[] = [];
    let atReturn: ClearSnapshot | undefined;

    // Act
    runFlagged(world, CLEAR_TICK, {
      think: (ctx) => {
        if (ctx.self !== self.id) return;
        ctx.ctl.setTarget(ctx.self, NO_ENTITY);
        atReturn = snapshotClear(world, self, log);
      },
      onEvent: (ctx, event) => log.push(eventText(ctx.self, event)),
    });

    // Assert
    expect(atReturn).toEqual({
      target: NO_ENTITY,
      def: [attacker.id],
      aggressor: attacker.id,
      handled: [`${String(self.id)}:shipTargetLost:-:-`],
      queuedForSelf: 0,
    });
    expect(wormholeTargetUntil(aiOf(self))).toBe(0);
  });

  it("should post nothing for an expired held wormhole", () => {
    // Arrange
    const world = createWorld(1);
    const self = priorityShip(world);
    setWormholeTargetUntil(aiOf(self), CLEAR_TICK);
    const log: string[] = [];

    // Act
    runFlagged(world, CLEAR_TICK, clearIn(self.id, log));

    // Assert
    expect(log).toEqual([]);
  });

  it("should clear the held wormhole and post nothing on a setTarget to a ship (addTarget: replaces it, ShipEntity.m:8658-8666)", () => {
    // Arrange
    const world = createWorld(1);
    const other = priorityShip(world);
    const self = priorityShip(world);
    setWormholeTargetUntil(aiOf(self), CLEAR_TICK + 600);
    const log: string[] = [];

    // Act
    runFlagged(world, CLEAR_TICK, {
      think: (ctx) => {
        if (ctx.self === self.id) ctx.ctl.setTarget(ctx.self, other.id);
      },
      onEvent: (ctx, event) => log.push(eventText(ctx.self, event)),
    });

    // Assert
    expect(self.nav.targetId).toBe(other.id);
    expect(wormholeTargetUntil(aiOf(self))).toBe(0);
    expect(log).toEqual([]);
  });

  it("should also clear an unexpired held wormhole when it clears a valid ship target (round-4 LOW)", () => {
    // Arrange
    const world = createWorld(1);
    const target = priorityShip(world);
    const self = priorityShip(world);
    holdTarget(world, self, target.id);
    setWormholeTargetUntil(aiOf(self), CLEAR_TICK + 600);
    const log: string[] = [];

    // Act
    runFlagged(world, CLEAR_TICK, clearIn(self.id, log));

    // Assert
    expect(wormholeTargetUntil(aiOf(self))).toBe(0);
    expect(log).toEqual([lostText(self.id, target.id)]);
  });

  it("should never leave a ship target and an unexpired held wormhole together, whatever the start and the calls (round-4 LOW)", () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom("none", "live", "dead"),
        fc.constantFrom("none", "past", "future"),
        fc.array(
          fc.record({
            target: fc.constantFrom("none", "live", "other"),
            via: fc.constantFrom("think", "handler", "unflagged"),
          }),
          { minLength: 1 },
        ),
        (started, held, marker, calls) => {
          // Arrange
          const world = createWorld(1);
          const live = priorityShip(world);
          const other = priorityShip(world);
          const dead = priorityShip(world);
          const built = createPriorityAi("trader", 0);
          if (started) writeConstructorState(built, 7200);
          const self = spawnOk(world, {
            ai: built,
            position: vec(0, 60_000, 30_000),
          });
          // The spawn stores its own copy of the component.
          const ai = aiOf(self);
          dead.dead = true;
          self.nav.targetId =
            held === "live" ? live.id : held === "dead" ? dead.id : NO_ENTITY;
          if (marker !== "none") {
            setWormholeTargetUntil(ai, marker === "past" ? 5 : 10_000);
          }
          const ids = { none: NO_ENTITY, live: live.id, other: other.id };
          const broken: number[] = [];

          // Act: one call per tick, from the think, from an inline handler,
          // or from a module that does not drain after its think.
          calls.forEach((call, i) => {
            const tick = 10 + i;
            const act = (ctx: AiContext): void => {
              ctx.ctl.setTarget(ctx.self, ids[call.target]);
              if (
                self.nav.targetId !== NO_ENTITY &&
                wormholeTargetUntil(ai) > tick
              ) {
                broken.push(i);
              }
            };
            runFlagged(
              world,
              tick,
              {
                think: (ctx) => {
                  if (ctx.self !== self.id) return;
                  if (call.via === "handler") {
                    postAiEvent(world, {
                      to: ctx.self,
                      name: "shipCloseContact",
                    });
                  } else {
                    act(ctx);
                  }
                },
                onEvent: (ctx, event) => {
                  if (event.name === "shipCloseContact") act(ctx);
                },
              },
              call.via !== "unflagged",
            );
          });

          // Assert
          expect(broken).toEqual([]);
        },
      ),
      { numRuns: 100 },
    );
  }, 120_000);
});

describe("the group-request members refuse a call not from the live actor (plan 23-35)", () => {
  it("should answer false and write nothing for an offer whose id is not the live actor, or whose mother is malformed", () => {
    // Arrange
    const world = createWorld(1);
    const mother = priorityShip(world, { role: "trader" });
    const offerer = priorityShip(world, { role: "escort" });
    const view = viewWithEscorts(world);
    const asOfferer = createShipControl(world, offerer.id, 0, view);
    const before = structuredClone(offerer);

    // Act
    const answers = [
      asOfferer.offerToEscort(mother.id, mother.id),
      asOfferer.offerToEscort(PLAYER_ID, mother.id),
      asOfferer.offerToEscort(offerer.id, -1),
      asOfferer.offerToEscort(offerer.id, 2 ** 32),
      asOfferer.offerToEscort(offerer.id, Number.NaN),
      createShipControl(world, 777, 0, view).offerToEscort(777, mother.id),
    ];

    // Assert
    expect(answers).toEqual([false, false, false, false, false, false]);
    expect(offerer).toEqual(before);
    expect(world.aiQueue).toEqual([]);
  });

  it("should post nothing for a help or distress call whose id is not the live actor", () => {
    // Arrange
    const world = createWorld(1);
    const target = priorityShip(world);
    const self = priorityShip(world);
    self.nav.targetId = target.id;
    setPrimaryAggressor(aiOf(self), target.id);
    const control = createShipControl(
      world,
      self.id,
      0,
      viewWithEscorts(world),
    );

    // Act
    control.requestHelpFromGroup(target.id);
    control.broadcastDistressMessage(target.id);
    control.requestHelpFromGroup(PLAYER_ID);
    control.broadcastDistressMessage(MAIN_STATION_ID);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });
});

describe("commsMessage refuses a call not from the live actor and malformed comms (plan 23-15, T-23-30)", () => {
  /** A sender and a listener with AIs, 1 km apart, beside the player. */
  function commsScene() {
    const world = createWorld(1);
    const player = initFlightState(CLEAR_FIXTURE.layout);
    player.mode = "inFlight";
    const at = player.position;
    const self = priorityShip(world, { position: vec(at.x, at.y, at.z + 500) });
    const listener = priorityShip(world, {
      position: vec(at.x, at.y, at.z + 1500),
    });
    const view = createWorldView(world, player, CLEAR_FIXTURE.layout);
    return { world, self, listener, view };
  }

  it("should reach the listener and the player for a well-formed call by the live actor", () => {
    // Arrange
    const { world, self, listener, view } = commsScene();
    const control = createShipControl(world, self.id, 5000, view);

    // Act
    control.commsMessage(self.id, "oolite-comms-surrender", {
      oolite_entityName: "#7",
    });

    // Assert
    expect(world.aiQueue).toEqual([
      { to: listener.id, name: "commsMessageReceived", a: self.id },
    ]);
    expect(world.playerComms).toEqual([
      {
        from: self.id,
        key: "oolite-comms-surrender",
        params: { oolite_entityName: "#7" },
      },
    ]);
  });

  it("should post and queue nothing for another id, a bad key or bad params, and nothing without a view", () => {
    // Arrange
    const { world, self, listener, view } = commsScene();
    const control = createShipControl(world, self.id, 5000, view);
    const tooMany = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [`p${String(i)}`, "x"]),
    );
    const before = structuredClone(self);

    // Act
    control.commsMessage(listener.id, "oolite-comms-surrender", {});
    control.commsMessage(PLAYER_ID, "oolite-comms-surrender", {});
    for (const key of ["", "-lead", "has space", "a".repeat(97), "[x]"]) {
      control.commsMessage(self.id, key, {});
    }
    for (const params of [
      { "bad name": "x" },
      { __proto__name: "x" },
      { ok: "x".repeat(129) },
      tooMany,
    ]) {
      control.commsMessage(self.id, "oolite-comms-surrender", params);
    }
    const unchecked: unknown[] = [
      null,
      ["x"],
      { n: 1 },
      Object.create({ inherited: "x" }) as unknown,
    ];
    // Calls that bypass the parameter types: the control still refuses them.
    const loose = control as unknown as {
      commsMessage(id: number, key: unknown, params: unknown): void;
    };
    for (const params of unchecked) {
      loose.commsMessage(self.id, "oolite-comms-surrender", params);
    }
    loose.commsMessage(self.id, 42, {});
    createShipControl(world, self.id, 5000).commsMessage(
      self.id,
      "oolite-comms-surrender",
      {},
    );

    // Assert
    expect(world.aiQueue).toEqual([]);
    expect(world.playerComms).toEqual([]);
    expect(self).toEqual(before);
  });
});

/** A view of `world` whose facts place "escort" in the `oolite-escort` category. */
function viewWithEscorts(world: World) {
  const { layout } = CLEAR_FIXTURE;
  const system = rowSystemFacts();
  return createWorldView(world, initFlightState(layout), layout, 0, undefined, {
    system: {
      ...system,
      roleCategories: [
        ...system.roleCategories,
        { category: "oolite-escort", roles: ["escort"] },
      ],
    },
  });
}

/** The tick of the clear cases. */
const CLEAR_TICK = 1;

/** The Lave fixture of the clear cases, built once. */
const CLEAR_FIXTURE = laveFixture();

/** What a clear left, read at the return of `setTarget`. */
interface ClearSnapshot {
  readonly target: number;
  readonly def: readonly number[];
  readonly aggressor: number;
  readonly handled: readonly string[];
  readonly queuedForSelf: number;
}

function snapshotClear(
  world: World,
  self: Entity,
  log: readonly string[],
): ClearSnapshot {
  return {
    target: self.nav.targetId,
    def: storedDefense(aiOf(self)),
    aggressor: primaryAggressor(aiOf(self)),
    handled: [...log],
    queuedForSelf: world.aiQueue.filter((e) => e.to === self.id).length,
  };
}

/** `self` targets `target`, which is also its defense target and aggressor. */
function holdTarget(world: World, self: Entity, target: number): void {
  self.nav.targetId = target;
  addDefenseTarget(aiOf(self), target, viewIsValid(world));
  setPrimaryAggressor(aiOf(self), target);
}

/** `<to>:<name>:<a>:<b>`, "-" for an absent field. */
function eventText(to: number, event: AiEvent): string {
  const a = event.a === undefined ? "-" : String(event.a);
  const b = event.b === undefined ? "-" : String(event.b);
  return `${String(to)}:${event.name}:${a}:${b}`;
}

/** The text of `shipTargetLost(a = b = target)` delivered to `to`. */
function lostText(to: number, target: number): string {
  return `${String(to)}:shipTargetLost:${String(target)}:${String(target)}`;
}

/** A synthetic module: its think and its event handler. */
interface ScriptedModule {
  readonly think: (ctx: AiContext) => void;
  readonly onEvent: (ctx: AiContext, event: AiEvent) => void;
}

/** A module whose think clears the target of `id` and logs every delivery. */
function clearIn(id: number, log: string[] = []): ScriptedModule {
  return {
    think: (ctx) => {
      if (ctx.self === id) ctx.ctl.setTarget(ctx.self, NO_ENTITY);
    },
    onEvent: (ctx, event) => log.push(eventText(ctx.self, event)),
  };
}

/**
 * One world step at `tick` with `module` under the priority key: draining
 * after its think and delivering its own events inline when `flagged` (D-16,
 * D-21), today's queued delivery otherwise.
 */
function runFlagged(
  world: World,
  tick: number,
  module: ScriptedModule,
  flagged = true,
): void {
  const { layout } = CLEAR_FIXTURE;
  const player = initFlightState(layout);
  player.tick = tick;
  const registry: AiRegistry = {
    priority: { ...module, drainAfterThink: flagged },
  };
  stepWorld(world, player, layout, 1 / 120, registry);
}

describe("requestDockingInstructions refuses what the stand-in cannot answer (plan 23-17, D-01)", () => {
  const { layout } = laveFixture();
  const frame = portFrame(layout, 0);
  const port = dockingPortOf(layout, 0, dockingFacts());

  /** A Cobra trader with a priority AI 5 km out on the launch axis. */
  function docker(world: World, overrides: Partial<SpawnInit> = {}) {
    return spawnOk(world, {
      specKey: "cobra3-trader",
      radius: 72.69734954833984,
      position: add(frame.origin, scale(frame.k, 5000)),
      ai: createPriorityAi("trader", 0),
      ...overrides,
    });
  }

  it("should answer the live actor asking the main station and hold the instruction", () => {
    // Arrange
    const world = createWorld(1);
    const self = docker(world);
    const control = createShipControl(world, self.id, 0, undefined, port);

    // Act
    const answer = control.requestDockingInstructions(self.id, MAIN_STATION_ID);

    // Assert
    expect(answer?.aiMessage).toBe("APPROACH_COORDINATES");
    expect(answer?.dockingStage).toBe(4);
    expect(self.nav.targetId).toBe(MAIN_STATION_ID);
  });

  it("should answer null and write nothing for another id, any station but the main one, or a malformed station id", () => {
    // Arrange
    const world = createWorld(1);
    const self = docker(world);
    const other = docker(world, { position: vec(9000, 0, 0) });
    const control = createShipControl(world, self.id, 0, undefined, port);
    const selfBefore = structuredClone(self);
    const otherBefore = structuredClone(other);

    // Act
    const answers = [
      control.requestDockingInstructions(other.id, MAIN_STATION_ID),
      control.requestDockingInstructions(PLAYER_ID, MAIN_STATION_ID),
      ...[
        NO_ENTITY,
        PLANET_ID,
        SUN_ID,
        WITCHPOINT_BUOY_ID,
        STATION_NAV_BUOY_ID,
        PLAYER_ID,
        other.id,
        self.id,
        -1,
        1.5,
        Number.NaN,
        MAX_UINT32 + 1,
      ].map((station) => control.requestDockingInstructions(self.id, station)),
    ];

    // Assert
    expect(answers.every((answer) => answer === null)).toBe(true);
    expect(self).toEqual(selfBefore);
    expect(other).toEqual(otherBefore);
  });

  it("should answer null and write nothing for a dead actor, an actor without a priority AI or a compiled box, or without port facts", () => {
    // Arrange
    const world = createWorld(1);
    const testPilot = docker(world, {
      ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
    });
    const boxless = docker(world, { specKey: "test-ship" });
    const plain = docker(world);
    const dying = docker(world);
    killEntity(world, dying.id);
    const before = [testPilot, boxless, plain].map((e) => structuredClone(e));

    // Act
    const answers = [
      createShipControl(
        world,
        testPilot.id,
        0,
        undefined,
        port,
      ).requestDockingInstructions(testPilot.id, MAIN_STATION_ID),
      createShipControl(
        world,
        boxless.id,
        0,
        undefined,
        port,
      ).requestDockingInstructions(boxless.id, MAIN_STATION_ID),
      createShipControl(world, plain.id, 0).requestDockingInstructions(
        plain.id,
        MAIN_STATION_ID,
      ),
      createShipControl(
        world,
        dying.id,
        0,
        undefined,
        port,
      ).requestDockingInstructions(dying.id, MAIN_STATION_ID),
    ];

    // Assert
    expect(answers).toEqual([null, null, null, null]);
    expect([testPilot, boxless, plain]).toEqual(before);
  });
});

describe("exitSystem refuses what the stand-in cannot perform (plan 23-19, D-02)", () => {
  const { layout } = laveFixture();
  const facts = {
    system: rowSystemFacts(),
    masses: [{ specKey: "adder", mass: 20_000 }],
  };

  /** A motored trader with 7 LY of fuel, far from every blocker. */
  function jumper(world: World, overrides: Partial<SpawnInit> = {}) {
    return spawnOk(world, {
      specKey: "adder",
      fuel: 70,
      position: vec(0, 50_000, 0),
      ai: createPriorityAi("trader", 0),
      ...overrides,
    });
  }

  function controlFor(world: World, id: number): ShipControl {
    const player = initFlightState(layout);
    player.mode = "inFlight";
    player.position = vec(0, 120_000, 0);
    const view = createWorldView(world, player, layout, 0, undefined, facts);
    return createShipControl(
      world,
      id,
      0,
      view,
      undefined,
      exitFactsOf(layout, player, facts),
    );
  }

  it("should answer true for the live actor and retire it", () => {
    // Arrange
    const world = createWorld(1);
    const self = jumper(world);

    // Act
    const answer = controlFor(world, self.id).exitSystem(self.id, 3);

    // Assert
    expect(answer).toBe(true);
    expect(self.dead).toBe(true);
  });

  it("should answer false and write nothing for another id or a malformed destination", () => {
    // Arrange
    const world = createWorld(1);
    const self = jumper(world);
    const other = jumper(world, { position: vec(9_000, 50_000, 0) });
    const control = controlFor(world, self.id);
    const selfBefore = structuredClone(self);
    const otherBefore = structuredClone(other);

    // Act
    const answers = [
      control.exitSystem(other.id, 3),
      control.exitSystem(PLAYER_ID, 3),
      ...[-2, 256, 1.5, Number.NaN, Number.POSITIVE_INFINITY].map(
        (destination) => control.exitSystem(self.id, destination),
      ),
    ];

    // Assert
    expect(answers.every((answer) => !answer)).toBe(true);
    expect(self).toEqual(selfBefore);
    expect(other).toEqual(otherBefore);
  });

  it("should answer false and write nothing on a control without the view or the exit facts", () => {
    // Arrange
    const world = createWorld(1);
    const self = jumper(world);
    const before = structuredClone(self);
    const player = initFlightState(layout);
    const view = createWorldView(world, player, layout, 0, undefined, facts);

    // Act
    const answers = [
      createShipControl(world, self.id, 0).exitSystem(self.id, 3),
      createShipControl(world, self.id, 0, view).exitSystem(self.id, 3),
      createShipControl(
        world,
        self.id,
        0,
        undefined,
        undefined,
        exitFactsOf(layout, player, facts),
      ).exitSystem(self.id, 3),
    ];

    // Assert
    expect(answers).toEqual([false, false, false]);
    expect(self).toEqual(before);
  });

  it("should write nothing for notifyGroupOfWormhole, by the actor or anyone else", () => {
    // Arrange
    const world = createWorld(1);
    const self = jumper(world);
    const before = structuredClone(self);
    const control = controlFor(world, self.id);

    // Act
    control.notifyGroupOfWormhole(self.id);
    control.notifyGroupOfWormhole(PLAYER_ID);

    // Assert
    expect(self).toEqual(before);
  });
});

describe("dumpCargo (LAW-06, plan 24-13; OOJSShip.m:2157-2190)", () => {
  const { layout } = laveFixture();
  const DUMP_TICK = 9;
  const facts: NpcStepFacts = {
    flight: realNpcFlightTable(),
    debris: debrisFixtureWithBoxes(),
  };
  const withoutDebris: NpcStepFacts = { flight: realNpcFlightTable() };

  /** A laden Cobra trader far from everything. */
  function hauler(world: World, position = vec(0, 50_000, 0)) {
    return spawnOk(world, { specKey: "cobra3-trader", cargo: 5, position });
  }

  interface Built {
    readonly view?: boolean;
    readonly exit?: NpcStepFacts | null;
  }

  /** The control of `id`, as a step builds it unless `built` leaves a part out. */
  function controlFor(world: World, id: number, built: Built = {}) {
    const player = initFlightState(layout);
    player.mode = "inFlight";
    player.position = vec(0, 120_000, 0);
    const { view = true, exit = facts } = built;
    return createShipControl(
      world,
      id,
      DUMP_TICK,
      view
        ? createWorldView(world, player, layout, 0, undefined, facts)
        : undefined,
      undefined,
      exit === null ? undefined : exitFactsOf(layout, player, exit),
    );
  }

  it("should throw the first pod out inside the call and queue the rest 0.75 s apart", () => {
    const world = createWorld(1);
    const self = hauler(world);

    controlFor(world, self.id).dumpCargo(self.id, 3);

    expect(npcHoldCount(self)).toBe(4);
    expect(self.dumpDue).toEqual([DUMP_TICK + 90, DUMP_TICK + 180]);
    expect(world.store.live.map(({ kind }) => kind)).toEqual(["ship", "cargo"]);
  });

  it("should schedule nothing for another entity, the player, a static or a ghost", () => {
    const world = createWorld(1);
    const self = hauler(world);
    const other = hauler(world, vec(9_000, 50_000, 0));
    const before = structuredClone([self, other]);
    const control = controlFor(world, self.id);

    for (const id of [other.id, PLAYER_ID, MAIN_STATION_ID, NO_ENTITY, 9999]) {
      control.dumpCargo(id, 2);
    }

    expect(world.store.live).toEqual(before);
  });

  it.each([0, 65, Number.NaN, 1.5, -1])(
    "should schedule nothing for a count of %s (OOJSShip.m:2180-2182)",
    (count) => {
      const world = createWorld(1);
      const self = hauler(world);
      const before = structuredClone(self);

      controlFor(world, self.id).dumpCargo(self.id, count);

      expect(world.store.live).toEqual([before]);
    },
  );

  it.each<[string, Built]>([
    ["without a view", { view: false }],
    ["without exit facts", { exit: null }],
    ["without debris content in its exit facts", { exit: withoutDebris }],
  ])("should schedule nothing on a control built %s", (_, built) => {
    const world = createWorld(1);
    const self = hauler(world);
    const before = structuredClone(self);

    controlFor(world, self.id, built).dumpCargo(self.id, 2);

    expect(world.store.live).toEqual([before]);
  });
});

// ---------------------------------------------------------------------------
// The closed law writes (Phase 25, plan 25-03). Expected values come from
// `oolite-priorityai.js` and `ShipEntity.m` (pin 7437f22) and, for the 4/5
// rounding, from the measurement in `tools/oolite-reference/README.md`.

/** A world with one police ship as the actor and a player with a law. */
interface LawScene {
  readonly world: World;
  readonly self: Entity;
  readonly combat: PlayerCombatState;
  readonly ctl: ShipControl;
}

function lawScene(mode: FlightMode = "inFlight"): LawScene {
  const { layout } = laveFixture();
  const world = createWorld(1);
  const self = spawnOk(world, { scanClass: "CLASS_POLICE" });
  const combat = createPlayerCombatState();
  const player = initFlightState(layout);
  player.mode = mode;
  const exit = exitFactsOf(layout, player, { playerLaw: combat });
  const ctl = createShipControl(world, self.id, 0, undefined, undefined, exit);
  return { world, self, combat, ctl };
}

const OFFENCES: readonly ScriptOffence[] = [
  "seenByPolice",
  "attackedInnocent",
  "attackedPolice",
];

describe("markOffender (LAW-01; oolite-priorityai.js:5049-5055, :5123-5176, :5363-5373)", () => {
  it.each<[ScriptOffence, number, number]>([
    ["seenByPolice", 0, 7],
    ["seenByPolice", 64, 71],
    ["attackedInnocent", 0, 8],
    ["attackedInnocent", 7, 15],
    ["attackedPolice", 0, 15],
    ["attackedPolice", 7, 15],
    ["attackedPolice", 15, 15],
  ])(
    "should mark %s by OR on the player and on a ship: %i to %i",
    (offence, before, after) => {
      const { world, self, combat, ctl } = lawScene();
      const trader = spawnOk(world, { bounty: before });
      combat.standing.legalStatus = before;

      ctl.markOffender(self.id, PLAYER_ID, offence);
      ctl.markOffender(self.id, trader.id, offence);

      expect(combat.standing.legalStatus).toBe(after);
      expect(trader.bounty).toBe(after);
    },
  );

  it.each<[ScanClass, ScriptOffence, number]>([
    ["CLASS_POLICE", "seenByPolice", 7],
    ["CLASS_POLICE", "attackedPolice", 15],
    ["CLASS_POLICE", "attackedInnocent", 0],
    ["CLASS_THARGOID", "seenByPolice", 7],
    ["CLASS_THARGOID", "attackedPolice", 15],
    ["CLASS_THARGOID", "attackedInnocent", 8],
  ])(
    "should leave a clean %s ship marked %s at %i, by the rule of its path",
    (scanClass, offence, after) => {
      const { world, self, ctl } = lawScene();
      const target = spawnOk(world, { scanClass });

      ctl.markOffender(self.id, target.id, offence);

      expect(target.bounty).toBe(after);
    },
  );

  it.each(["toString", "killedPolice", "", 64])(
    "should write nothing for an offence outside the closed list: %s",
    (offence) => {
      const { world, self, combat, ctl } = lawScene();
      const trader = spawnOk(world);

      ctl.markOffender(self.id, PLAYER_ID, offence as ScriptOffence);
      ctl.markOffender(self.id, trader.id, offence as ScriptOffence);

      expect(combat.standing.legalStatus).toBe(0);
      expect(trader.bounty).toBe(0);
    },
  );
});

describe("reduceOffence (oolite-priorityai.js:5316-5322)", () => {
  it.each([
    [64, 51],
    [7, 6],
    [2, 2],
    [0, 0],
  ])(
    "should take a fifth off, rounded to nearest: %i to %i",
    (before, after) => {
      const { world, self, combat, ctl } = lawScene();
      const trader = spawnOk(world, { bounty: before });
      combat.standing.legalStatus = before;

      ctl.reduceOffence(self.id, PLAYER_ID);
      ctl.reduceOffence(self.id, trader.id);

      expect(combat.standing.legalStatus).toBe(after);
      expect(trader.bounty).toBe(after);
    },
  );
});

describe("markTargetForFines (OOJSShip.m:3351-3368, ShipEntity.m:12434-12440)", () => {
  it("should mark an offending player once", () => {
    const { self, combat, ctl } = lawScene();
    combat.standing.legalStatus = 7;
    self.nav.targetId = PLAYER_ID;

    expect(ctl.markTargetForFines(self.id)).toBe(true);
    expect(combat.markedForFines).toBe(true);
    expect(ctl.markTargetForFines(self.id)).toBe(false);
    expect(combat.markedForFines).toBe(true);
  });

  it("should mark an offending ship once", () => {
    const { world, self, ctl } = lawScene();
    const trader = spawnOk(world, { bounty: 7 });
    self.nav.targetId = trader.id;

    expect(ctl.markTargetForFines(self.id)).toBe(true);
    expect(trader.markedForFines).toBe(true);
    expect(ctl.markTargetForFines(self.id)).toBe(false);
  });

  it("should not mark a clean target or answer without one", () => {
    const { world, self, combat, ctl } = lawScene();
    const trader = spawnOk(world);

    for (const target of [PLAYER_ID, trader.id, NO_ENTITY, MAIN_STATION_ID]) {
      self.nav.targetId = target;
      expect(ctl.markTargetForFines(self.id), String(target)).toBe(false);
    }

    expect(combat).not.toHaveProperty("markedForFines");
    expect(trader.markedForFines).toBe(false);
  });

  it("should not mark a docked player", () => {
    const { self, combat, ctl } = lawScene("docked");
    combat.standing.legalStatus = 7;
    self.nav.targetId = PLAYER_ID;

    expect(ctl.markTargetForFines(self.id)).toBe(false);
    expect(combat).not.toHaveProperty("markedForFines");
  });
});

describe("setLights (OOJSShip.m:1728-1734, oolite-priorityai.js:4835-4844)", () => {
  it("should light the actor's lamps, and leave a dark ship as it spawned", () => {
    const world = createWorld(1);
    const self = spawnOk(world);
    const ctl = createShipControl(world, self.id, 0);

    ctl.setLights(self.id, true);
    expect(self.lightsActive).toBe(true);

    ctl.setLights(self.id, false);
    expect(self).not.toHaveProperty("lightsActive");
  });

  it("should write nothing for anyone but the live actor, or for a non-boolean", () => {
    const world = createWorld(1);
    const self = spawnOk(world);
    const other = spawnOk(world);
    const ctl = createShipControl(world, self.id, 0);

    for (const id of [other.id, PLAYER_ID, MAIN_STATION_ID, NO_ENTITY, 9999]) {
      ctl.setLights(id, true);
    }
    ctl.setLights(self.id, 1 as never);
    killEntity(world, self.id);
    ctl.setLights(self.id, true);

    expect(self).not.toHaveProperty("lightsActive");
    expect(other).not.toHaveProperty("lightsActive");
  });
});

describe("startSelfDestruct (oolite-priorityai.js:5579-5589; plan 32-09)", () => {
  it("should set a hulk's moment 10 s after the tick", () => {
    const world = createWorld(1);
    const self = spawnOk(world);
    self.hulk = true;

    createShipControl(world, self.id, 5_000).startSelfDestruct(self.id);

    expect(self.selfDestructTick).toBe(5_000 + 1_200);
  });

  it("should hold the moment at the last tick of the clock rather than wrap it to one already past", () => {
    // 256 ticks before the clock's end: the 1,200 ticks would run past it.
    const world = createWorld(1);
    const self = spawnOk(world);
    self.hulk = true;
    const tick = MAX_UINT32 - 255;

    createShipControl(world, self.id, tick).startSelfDestruct(self.id);

    expect(self.selfDestructTick).toBe(MAX_UINT32);
  });
});

describe("detonate and selfDestruct (oolite-priorityai.js:3787-3789, :5733-5770; plan 35-07)", () => {
  it.each(["detonate", "selfDestruct"] as const)(
    "%s should write nothing for a ship or for a missile that does not act",
    (verb) => {
      const world = createWorld(1);
      const ship = spawnOk(world);
      const missile = spawnOk(world, { kind: "missile" });

      createShipControl(world, ship.id, 0)[verb](ship.id);
      createShipControl(world, ship.id, 0)[verb](missile.id);
      createShipControl(world, missile.id, 0)[verb](NO_ENTITY);
      missile.dead = true;
      createShipControl(world, missile.id, 0)[verb](missile.id);

      expect(world.missileEnds).toEqual([]);
    },
  );
});

describe("setPrimaryRole (oolite-priorityai.js:4761-4765, :4782-4788; T-25-18)", () => {
  /** A wingman in a group led by `leader`, with another member and an outsider. */
  function patrol() {
    const world = createWorld(1);
    const groupId = world.store.nextId;
    const leader = spawnOk(world, { role: "police", groupId });
    const self = spawnOk(world, { role: "police", groupId });
    const member = spawnOk(world, { role: "police", groupId });
    const outsider = spawnOk(world, { role: "trader" });
    world.groups = [{ id: groupId, leader: leader.id }];
    const ctl = createShipControl(world, self.id, 0);
    return { world, leader, self, member, outsider, ctl };
  }

  it("should give the actor a role and its old one back, an empty one included", () => {
    const { self, ctl } = patrol();

    for (const role of ["wingman", "police", ""]) {
      ctl.setPrimaryRole(self.id, self.id, role);
      expect(self.role).toBe(role);
    }
  });

  it("should give the leader of the actor's group a role", () => {
    const { self, leader, ctl } = patrol();

    ctl.setPrimaryRole(self.id, leader.id, "police-station-patrol");

    expect(leader.role).toBe("police-station-patrol");
    expect(self.role).toBe("police");
  });

  it("should leave every other ship as it is", () => {
    const { world, self, leader, member, outsider, ctl } = patrol();

    for (const target of [member.id, outsider.id, PLAYER_ID, NO_ENTITY, 9999]) {
      ctl.setPrimaryRole(self.id, target, "wingman");
    }
    ctl.setPrimaryRole(member.id, member.id, "wingman");
    killEntity(world, leader.id);
    ctl.setPrimaryRole(self.id, leader.id, "wingman");

    expect([leader, self, member, outsider].map((s) => s.role)).toEqual([
      "police",
      "police",
      "police",
      "trader",
    ]);
  });

  it("should not recast a live leader that has left the actor's group", () => {
    const { leader, self, ctl } = patrol();
    leader.groupId = NO_ENTITY;

    ctl.setPrimaryRole(self.id, leader.id, "wingman");

    expect(leader.role).toBe("police");
  });

  it("should name no leader for a ship without a group", () => {
    const { world, leader, outsider } = patrol();
    const ctl = createShipControl(world, outsider.id, 0);

    ctl.setPrimaryRole(outsider.id, leader.id, "wingman");

    expect(leader.role).toBe("police");
  });

  it.each([
    ["upper case", "Wingman"],
    ["a leading underscore", "_wingman"],
    ["a role too long", "w".repeat(33)],
    ["no string", 7 as never],
  ])("should refuse a role with %s", (_name, role) => {
    const { self, ctl } = patrol();

    ctl.setPrimaryRole(self.id, self.id, role);

    expect(self.role).toBe("police");
  });

  it("should accept Oolite's defense_ship, a role with an underscore (StationEntity.m:1418)", () => {
    const { self, ctl } = patrol();

    ctl.setPrimaryRole(self.id, self.id, "defense_ship");

    expect(self.role).toBe("defense_ship");
  });
});

describe("dockEscorts (ShipEntity.m:12104-12136; oolite-priorityai.js:2995-3008)", () => {
  /**
   * A mother that founded her group (its id is hers, so `escortsOf` lists her
   * escorts in group order), spawned with her group in id order: mother, E1
   * (her escort, slot 1), X and Y (plain members), E2 (her escort, slot 0).
   * The group order is [mother, E1, X, Y, E2]; slot order differs from it.
   */
  function founder() {
    const world = createWorld(1);
    const groupId = world.store.nextId;
    const mother = priorityShip(world, { groupId });
    const e1 = priorityShip(world, {
      groupId,
      ownerId: mother.id,
      escortSlot: 1,
    });
    const x = priorityShip(world, { groupId });
    const y = priorityShip(world, { groupId });
    const e2 = priorityShip(world, {
      groupId,
      ownerId: mother.id,
      escortSlot: 0,
    });
    world.groups = [{ id: groupId, leader: mother.id }];
    return { world, groupId, mother, e1, x, y, e2 };
  }

  /** The record of `id`. */
  function recordOf(world: World, id: number) {
    const record = world.groups.find((group) => group.id === id);
    if (record === undefined) throw new Error(`no group ${String(id)}`);
    return record;
  }

  /** What the release may write: every group, every ship's group and owner, the AI queue. */
  function released(world: World) {
    return structuredClone({
      groups: world.groups,
      ships: world.store.live.map((e) => [e.id, e.groupId, e.ownerId]),
      queue: world.aiQueue,
    });
  }

  it("should release every escort of a founder in group order, swap each out of her group and post escortDock with Oolite's delays", () => {
    const { world, groupId, mother, e1, x, y, e2 } = founder();

    createShipControl(world, mother.id, 0).dockEscorts(mother.id);

    for (const escort of [e1, e2]) {
      expect([escort.groupId, escort.ownerId]).toEqual([NO_ENTITY, NO_ENTITY]);
    }
    // `setGroup:nil` is `removeShip:`, which moves the last member into the
    // gap (`OOShipGroup.m:285`): E1 out gives [mother, E2, X, Y], then E2 out
    // gives [mother, Y, X].
    expect(groupOrderOf(world, recordOf(world, groupId))).toEqual([
      mother.id,
      y.id,
      x.id,
    ]);
    expect(escortIdsOf(world, mother.id)).toEqual([]);
    // Wegolite's escorts are the ships the mother owns (`escort-order.ts`):
    // Oolite's walk covers her whole escort group, which for a founder is her
    // group, so it would release X and Y too (the E-206 merge residual).
    for (const member of [x, y]) {
      expect([member.groupId, member.ownerId]).toEqual([groupId, NO_ENTITY]);
    }
    // `delay = i++ * 3.0 + 1.5` in the walk's order (`ShipEntity.m:12116`).
    expect(world.aiQueue).toEqual([
      { to: e1.id, name: "escortDock", n: 1.5 },
      { to: e2.id, name: "escortDock", n: 4.5 },
    ]);
  });

  it("should release an escort in another group and one with no group: owner cleared, group kept, the index continued by slot", () => {
    const world = createWorld(1);
    const groupId = world.store.nextId;
    const mother = priorityShip(world, { groupId });
    const listed = priorityShip(world, {
      groupId,
      ownerId: mother.id,
      escortSlot: 2,
    });
    const otherGroup = world.store.nextId;
    const otherLeader = priorityShip(world, { groupId: otherGroup });
    const apart = priorityShip(world, {
      groupId: otherGroup,
      ownerId: mother.id,
      escortSlot: 0,
    });
    const loose = priorityShip(world, { ownerId: mother.id, escortSlot: 1 });
    world.groups = [
      { id: groupId, leader: mother.id },
      { id: otherGroup, leader: otherLeader.id },
    ];

    createShipControl(world, mother.id, 0).dockEscorts(mother.id);

    expect([listed.groupId, listed.ownerId]).toEqual([NO_ENTITY, NO_ENTITY]);
    // `[escort group] == escortGroup` is false: only the owner goes.
    expect([apart.groupId, apart.ownerId]).toEqual([otherGroup, NO_ENTITY]);
    expect(groupOrderOf(world, recordOf(world, otherGroup))).toEqual([
      otherLeader.id,
      apart.id,
    ]);
    expect([loose.groupId, loose.ownerId]).toEqual([NO_ENTITY, NO_ENTITY]);
    // The escorts her group lists first, then the rest by slot.
    expect(world.aiQueue).toEqual([
      { to: listed.id, name: "escortDock", n: 1.5 },
      { to: apart.id, name: "escortDock", n: 4.5 },
      { to: loose.id, name: "escortDock", n: 7.5 },
    ]);
  });

  it("should release the one escort of a single-escort mother (escortGroup.count > 1 counts the mother)", () => {
    const world = createWorld(1);
    const groupId = world.store.nextId;
    const mother = priorityShip(world, { groupId });
    const escort = priorityShip(world, {
      groupId,
      ownerId: mother.id,
      escortSlot: 0,
    });
    world.groups = [{ id: groupId, leader: mother.id }];

    createShipControl(world, mother.id, 0).dockEscorts(mother.id);

    expect(world.aiQueue).toEqual([
      { to: escort.id, name: "escortDock", n: 1.5 },
    ]);
    expect([escort.groupId, escort.ownerId]).toEqual([NO_ENTITY, NO_ENTITY]);
    expect(groupOrderOf(world, recordOf(world, groupId))).toEqual([mother.id]);
  });

  it("should change nothing for a mother with no escorts, a call not from the live actor, a malformed id or a mother the store no longer holds", () => {
    const { world, mother, e1, x } = founder();
    const alone = priorityShip(world);
    const before = released(world);

    createShipControl(world, alone.id, 0).dockEscorts(alone.id);
    // Another live ship's control, and the mother's control for another id.
    createShipControl(world, e1.id, 0).dockEscorts(mother.id);
    createShipControl(world, x.id, 0).dockEscorts(x.id);
    const asMother = createShipControl(world, mother.id, 0);
    for (const id of [e1.id, NO_ENTITY, PLAYER_ID, 9999, -1, 1.5, Number.NaN]) {
      asMother.dockEscorts(id);
    }
    killEntity(world, mother.id);
    asMother.dockEscorts(mother.id);
    dockEscortsFor(world, mother.id);

    expect(released(world)).toEqual(before);
  });
});

describe("the law writes refuse what they must (T-25-06)", () => {
  /** Every law write `caller` can make on `target`. */
  function writeAll(ctl: ShipControl, caller: number, target: number): void {
    for (const offence of OFFENCES) ctl.markOffender(caller, target, offence);
    ctl.reduceOffence(caller, target);
    ctl.markTargetForFines(caller);
  }

  it("should write nothing for a caller that is not the live actor", () => {
    const { world, self, combat, ctl } = lawScene();
    const trader = spawnOk(world, { bounty: 64 });
    combat.standing.legalStatus = 64;
    trader.nav.targetId = PLAYER_ID;
    const before = structuredClone([self, trader]);

    for (const caller of [trader.id, PLAYER_ID, NO_ENTITY, 9999]) {
      writeAll(ctl, caller, PLAYER_ID);
      writeAll(ctl, caller, trader.id);
    }
    expect(world.store.live).toEqual(before);

    killEntity(world, self.id);
    writeAll(ctl, self.id, PLAYER_ID);
    writeAll(ctl, self.id, trader.id);

    expect(trader.bounty).toBe(64);
    expect(combat.standing.legalStatus).toBe(64);
    expect(combat).not.toHaveProperty("markedForFines");
  });

  it("should write nothing on a dead or unknown target, a static or a pod", () => {
    const { world, self, ctl } = lawScene();
    const wreck = spawnOk(world, { bounty: 64 });
    const pod = spawnOk(world, {
      kind: "cargo",
      scanClass: "CLASS_CARGO",
      ai: null,
    });
    killEntity(world, wreck.id);

    for (const target of [wreck.id, pod.id, 9999, NO_ENTITY, MAIN_STATION_ID]) {
      self.nav.targetId = target;
      writeAll(ctl, self.id, target);
    }

    expect(wreck.bounty).toBe(64);
    expect(wreck.markedForFines).toBe(false);
    expect(pod.bounty).toBe(0);
    expect(self.bounty).toBe(0);
  });

  it("should write nothing on a dead player", () => {
    const { self, combat, ctl } = lawScene("dead");
    combat.standing.legalStatus = 64;
    self.nav.targetId = PLAYER_ID;

    writeAll(ctl, self.id, PLAYER_ID);

    expect(combat.standing.legalStatus).toBe(64);
    expect(combat).not.toHaveProperty("markedForFines");
  });

  it("should answer false and not throw for the player in a step without a combat state", () => {
    const world = createWorld(1);
    const self = spawnOk(world);
    const ctl = createShipControl(world, self.id, 0);
    self.nav.targetId = PLAYER_ID;

    writeAll(ctl, self.id, PLAYER_ID);

    expect(ctl.markTargetForFines(self.id)).toBe(false);
  });
});

describe("the police reset of a ship's own update (ShipEntity.m:2141-2151)", () => {
  const police = { scanClass: "CLASS_POLICE" } as const;

  /** Step `world` one tick and list the `shipTargetLost` events delivered. */
  function stepOnce(world: World): string[] {
    const lost: string[] = [];
    const record: EventScript = (ctx, event) => {
      if (event.name !== "shipTargetLost") return;
      lost.push(`${String(ctx.self)}:${String(event.a)},${String(event.b)}`);
    };
    const handlers = new Map(
      world.store.live.map(({ id }) => [id, record] as const),
    );
    runThinks(world, new Map(), [1], handlers);
    return lost;
  }

  it("should clean a marked police ship, with an AI and without one, and no other ship", () => {
    const world = createWorld(1);
    const viper = priorityShip(world, { ...police, bounty: 7 });
    const inert = priorityShip(world, { ...police, bounty: 7, ai: null });
    const pirate = priorityShip(world, { bounty: 7 });

    stepOnce(world);

    expect([viper.bounty, inert.bounty, pirate.bounty]).toEqual([0, 0, 7]);
  });

  it("should lose a police target and tell the AI once, leaving the behaviour and the frustration", () => {
    const world = createWorld(1);
    const other = priorityShip(world, police);
    const viper = priorityShip(world, police);
    viper.nav.targetId = other.id;
    viper.nav.behaviour = "STOP_STILL";
    viper.steer.frustration = 2;

    const lost = stepOnce(world);

    expect(viper.nav.targetId).toBe(NO_ENTITY);
    expect(lost).toEqual([
      `${String(viper.id)}:${String(other.id)},${String(other.id)}`,
    ]);
    expect(viper.nav.behaviour).toBe("STOP_STILL");
    expect(viper.steer.frustration).toBe(2);
  });

  it("should lose the police target of a police ship without an AI", () => {
    const world = createWorld(1);
    const other = priorityShip(world, police);
    const inert = priorityShip(world, { ...police, ai: null });
    inert.nav.targetId = other.id;

    expect(stepOnce(world)).toEqual([]);

    expect(inert.nav.targetId).toBe(NO_ENTITY);
  });

  it("should keep a police ship's pirate target and a pirate's police target", () => {
    const world = createWorld(1);
    const viper = priorityShip(world, police);
    const pirate = priorityShip(world, { bounty: 7 });
    viper.nav.targetId = pirate.id;
    pirate.nav.targetId = viper.id;

    expect(stepOnce(world)).toEqual([]);

    expect(viper.nav.targetId).toBe(pirate.id);
    expect(pirate.nav.targetId).toBe(viper.id);
  });
});
