// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * `WorldView.alertCondition`, `hasHostileTarget` and `playerScore` as a think
 * reads them in a real step (Phase 23, plan 23-34, D-24).
 *
 * Every expected condition is read off Oolite's C, never off a run of the port.
 * `realAlertCondition` (`ShipEntity.m:12879-12932`, the JS `alertCondition`,
 * `OOJSShip.m:658-659`): 0 docked; 3 (RED) when the ship has a hostile target
 * (`hasHostileTarget`, `ShipEntity.m:6430-6444`: a valid ship target and a
 * hostile behaviour, `IsBehaviourHostile` at `:6398-6427`); else 3 when a
 * defense target, a group member or an escort-group member strictly within
 * the scanner range (25600 m) has a hostile target or is the player (whose
 * weapons Wegolite never takes offline); else 2 (YELLOW). The player's
 * condition is its flight alert (`PlayerEntity.m:5122-5137`): green 1 with no
 * flag, yellow 2 with mass lock alone, red 3 with a flag above 0x03f (low
 * energy, 0x100). `player.score` is the kill tally
 * (`src/Core/Scripting/OOJSPlayer.m:198-199`,
 * `src/Core/Entities/PlayerEntityScriptMethods.m:40-43`).
 *
 * The world's AI registry is replaced by a recorder, so `stepSim` and
 * `stepWorld` run exactly as the session runs them and the recorder reads the
 * view its think receives.
 */

import { describe, expect, it, vi } from "vitest";

import { addDefenseTarget } from "../../../src/sim/ai/priority/state.js";
import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import type { AiContext, AiModule } from "../../../src/sim/ai/types.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { ControlIntent } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor, stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/step.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import { PLANET_ID, PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { BehaviourId, EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

/** What the recorder saw in one think. */
interface Seen {
  readonly self: EntityId;
  readonly alerts: readonly number[];
  readonly score: number;
  /** `isFleeing` of each probed id (plan 23.1-06). */
  readonly fleeing: readonly boolean[];
}

const probe = vi.hoisted(() => ({
  ids: [] as number[],
  seen: [] as Seen[],
}));

vi.mock("../../../src/sim/ai/registry.js", () => {
  const record = (ctx: AiContext): void => {
    probe.seen.push({
      self: ctx.self,
      alerts: probe.ids.map((id) => ctx.view.alertCondition(id)),
      score: ctx.view.playerScore(),
      fleeing: probe.ids.map((id) => ctx.view.isFleeing(id)),
    });
  };
  const module: AiModule = { think: record };
  return {
    AI_REGISTRY: Object.freeze({
      "test-pilot": module,
      "flight-script": module,
      priority: module,
    }),
  };
});

const { layout, config } = laveFixture();

/** Oolite's alert conditions (`ShipEntity.h:169-172`). */
const DOCKED = 0;
const GREEN = 1;
const YELLOW = 2;
const RED = 3;

/** Oolite's `PLAYER_FLEEING_NONE` and `_MAYBE` (`PlayerEntity.h:242-243`). */
const NONE = 0;
const MAYBE = 1;

/** Far from every static body: nothing mass-locks or lowers the altitude dial. */
const FAR: Vec3 = vec(1e7, 0, 0);

/** The NPC cluster, 200 km from the player along y. */
const CLUSTER: Vec3 = vec(1e7, 200_000, 0);

/** Inside the scanner range (25600 m) and beyond it. */
const NEAR = 10_000;
const BEYOND = 30_000;

describe("WorldView.alertCondition of an NPC (realAlertCondition)", () => {
  it("should read RED for a ship attacking a live ship", () => {
    // Arrange
    const world = createWorld(1);
    const victim = spawnShip(world, { dx: 2_000 });
    const subject = spawnShip(world, {
      behaviour: "ATTACK_TARGET",
      target: victim.id,
    });

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(RED);
  });

  it("should read YELLOW for an inert ship", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world);

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(YELLOW);
  });

  it("should read RED when a defense target within scanner range attacks someone", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world, { priority: true });
    const attacker = spawnShip(world, {
      dx: NEAR,
      behaviour: "ATTACK_TARGET",
      target: subject.id,
    });
    defend(world, subject, attacker.id);

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(RED);
  });

  it("should stay YELLOW when the attacking defense target is beyond scanner range", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world, { priority: true });
    const attacker = spawnShip(world, {
      dx: BEYOND,
      behaviour: "ATTACK_TARGET",
      target: subject.id,
    });
    defend(world, subject, attacker.id);

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(YELLOW);
  });

  it("should read RED when the player is a defense target within range, its weapons always online", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world, { priority: true, at: FAR, dx: NEAR });
    defend(world, subject, PLAYER_ID);

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(RED);
  });

  it("should stay YELLOW for a peaceful defense target within range", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world, { priority: true });
    const friend = spawnShip(world, { dx: NEAR });
    defend(world, subject, friend.id);

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(YELLOW);
  });

  it("should read RED when a group member within range attacks someone", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world);
    const member = spawnShip(world, {
      dx: NEAR,
      behaviour: "ATTACK_FLY_TO_TARGET",
      target: subject.id,
    });
    group(world, subject, member);

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(RED);
  });

  it("should stay YELLOW when the attacking group member is beyond range", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world);
    const member = spawnShip(world, {
      dx: BEYOND,
      behaviour: "ATTACK_FLY_TO_TARGET",
      target: subject.id,
    });
    group(world, subject, member);

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(YELLOW);
  });

  it("should read RED when an escort outside the ship's group attacks someone within range", () => {
    // Arrange
    const world = createWorld(1);
    const victim = spawnShip(world, { dx: -NEAR });
    const mother = spawnShip(world);
    spawnShip(world, {
      dx: NEAR,
      owner: mother.id,
      behaviour: "ATTACK_TARGET",
      target: victim.id,
    });

    // Act
    const alert = alertInThink(world, mother.id);

    // Assert
    expect(alert).toBe(RED);
  });

  it("should stay YELLOW when the attacking escort is beyond range", () => {
    // Arrange
    const world = createWorld(1);
    const victim = spawnShip(world, { dx: -NEAR });
    const mother = spawnShip(world);
    spawnShip(world, {
      dx: BEYOND,
      owner: mother.id,
      behaviour: "ATTACK_TARGET",
      target: victim.id,
    });

    // Act
    const alert = alertInThink(world, mother.id);

    // Assert
    expect(alert).toBe(YELLOW);
  });

  it("should not count an attack on a body that is no ship", () => {
    // Arrange
    const world = createWorld(1);
    const subject = spawnShip(world, {
      behaviour: "ATTACK_TARGET",
      target: PLANET_ID,
    });

    // Act
    const alert = alertInThink(world, subject.id);

    // Assert
    expect(alert).toBe(YELLOW);
  });

  it("should read RED for a missile with a ship target whatever its behaviour", () => {
    // Arrange
    const world = createWorld(1);
    const victim = spawnShip(world, { dx: 2_000 });
    const missile = spawnShip(world, { kind: "missile", target: victim.id });

    // Act
    const alert = alertInThink(world, missile.id);

    // Assert
    expect(alert).toBe(RED);
  });
});

describe("WorldView.hasHostileTarget", () => {
  it("should be true for a ship attacking a live ship", () => {
    // Arrange
    const world = createWorld(1);
    const victim = spawnShip(world, { dx: 2_000 });
    const hostile = spawnShip(world, {
      behaviour: "ATTACK_SLOW_DOGFIGHT",
      target: victim.id,
    });

    // Act / Assert
    expect(viewOf(world).hasHostileTarget(hostile.id)).toBe(true);
  });

  it("should be false when the attacked body is a planet", () => {
    // Arrange
    const world = createWorld(1);
    const astray = spawnShip(world, {
      behaviour: "ATTACK_SLOW_DOGFIGHT",
      target: PLANET_ID,
    });

    // Act / Assert
    expect(viewOf(world).hasHostileTarget(astray.id)).toBe(false);
  });

  it("should read the saved behaviour while the ship avoids a collision", () => {
    // Arrange
    const world = createWorld(1);
    const victim = spawnShip(world, { dx: 2_000 });
    const avoiding = spawnShip(world, {
      behaviour: "AVOID_COLLISION",
      target: victim.id,
    });
    avoiding.steer.saved = {
      behaviour: "ATTACK_TARGET",
      targetId: victim.id,
      desiredRange: 0,
      desiredSpeed: 0,
      destination: vec(0, 0, 0),
    };

    // Act / Assert
    expect(viewOf(world).hasHostileTarget(avoiding.id)).toBe(true);
  });

  it("should be true for the player when its target attacks the player", () => {
    // Arrange
    const world = createWorld(1);
    const pirate = spawnShip(world, {
      behaviour: "ATTACK_TARGET",
      target: PLAYER_ID,
    });

    // Act
    const locked = viewOf(world, pirate.id).hasHostileTarget(PLAYER_ID);
    const unlocked = viewOf(world).hasHostileTarget(PLAYER_ID);

    // Assert
    expect(locked).toBe(true);
    expect(unlocked).toBe(false);
  });

  it("should be false for a missing id", () => {
    // Act / Assert
    expect(viewOf(createWorld(1)).hasHostileTarget(9_999)).toBe(false);
  });
});

describe("WorldView.alertCondition of the player (its flight alert)", () => {
  it("should read GREEN in flight with no alert flag", () => {
    // Arrange
    const world = createWorld(1);
    observer(world);

    // Act
    const seen = stepSimSeeing(world, flyingAt(FAR), createPlayerCombatState());

    // Assert
    expect(seen.alerts).toEqual([GREEN]);
  });

  it("should read YELLOW when only the station's mass lock is on", () => {
    // Arrange
    const world = createWorld(1);
    observer(world);
    const nearStation = vec(
      layout.station.position.x + 10_000,
      layout.station.position.y,
      layout.station.position.z,
    );

    // Act
    const seen = stepSimSeeing(
      world,
      flyingAt(nearStation),
      createPlayerCombatState(),
    );

    // Assert
    expect(seen.alerts).toEqual([YELLOW]);
  });

  it("should read RED when the energy is low", () => {
    // Arrange
    const world = createWorld(1);
    observer(world);
    const combat = createPlayerCombatState();
    combat.energy = 10;

    // Act
    const seen = stepSimSeeing(world, flyingAt(FAR), combat);

    // Assert
    expect(seen.alerts).toEqual([RED]);
  });

  it("should read DOCKED when the facts were built for a docked player", () => {
    // Arrange
    const world = createWorld(1);
    observer(world);
    const docked = flyingAt(FAR);
    docked.mode = "docked";
    const facts = npcStepFactsFor(undefined, createPlayerCombatState(), {
      player: docked,
      layout,
      world,
    });
    probe.ids = [PLAYER_ID];
    probe.seen = [];

    // Act
    stepWorld(world, flyingAt(FAR), layout, DT, undefined, facts);

    // Assert
    expect(probe.seen.map((seen) => seen.alerts)).toEqual([[DOCKED]]);
  });

  it("should read GREEN when the step has no combat state to read the alert from", () => {
    // Arrange
    const world = createWorld(1);
    observer(world);

    // Act
    const seen = stepSimSeeing(world, flyingAt(FAR), undefined);

    // Assert
    expect(seen.alerts).toEqual([GREEN]);
  });
});

describe("WorldView.isFleeing of the player in a real step (plan 23.1-06)", () => {
  it("should read the player fleeing from the tick its status reaches LIKELY", () => {
    // Arrange: red on low energy, both shields down, never fired, above 75 %
    // of the 350 m/s top speed. PlayerEntity.m:3092 turns NONE into MAYBE on
    // the first tick and :3094 MAYBE into LIKELY on the second; LIKELY is at or
    // above CARGO, so `isFleeing` (OOJSShip.m:982-984) reads true from then on.
    const world = createWorld(1);
    observer(world);
    const player = flyingAt(FAR);
    player.speed = 300;
    const combat = weakCombat();

    // Act
    const first = stepSimSeeing(world, player, combat);
    const second = stepSimSeeing(world, player, combat);

    // Assert
    expect(first.alerts).toEqual([RED]);
    expect(first.fleeing).toEqual([false]);
    expect(second.fleeing).toEqual([true]);
  });

  it("should not read the player fleeing at MAYBE", () => {
    // Arrange: the same run with full shields stops at MAYBE (no weak shield
    // for :3094), which is below CARGO.
    const world = createWorld(1);
    observer(world);
    const player = flyingAt(FAR);
    player.speed = 300;
    const combat = createPlayerCombatState();
    combat.energy = 10;

    // Act
    const seen = [1, 2, 3].map(() => stepSimSeeing(world, player, combat));

    // Assert
    expect(seen.map((s) => s.fleeing[0])).toEqual([false, false, false]);
    expect(combat.fleeing).toBe(MAYBE);
  });

  it("should read the elapsed time since the last shot as it stood at the tick's start", () => {
    // Arrange: exactly 10 s (1200 ticks) since the last shot when the tick
    // starts: `last_shot_time + 10 < t` is false, so NONE holds this tick
    // (PlayerEntity.m:3092) and turns MAYBE on the next, at 1201.
    const world = createWorld(1);
    observer(world);
    const player = flyingAt(FAR);
    player.speed = 300;
    const combat = createPlayerCombatState();
    combat.energy = 10;
    // In flight the time since the last shot equals the smallest facing timer.
    combat.shotTicks.fore = 1200;
    combat.lastShotTicks = 1200;

    // Act
    stepSimSeeing(world, player, combat);
    const afterFirst = combat.fleeing;
    stepSimSeeing(world, player, combat);

    // Assert
    expect(afterFirst).toBe(NONE);
    expect(combat.fleeing).toBe(MAYBE);
  });

  it("should still count a shot 1199 ticks before the tick's start as recent", () => {
    // Arrange: MAYBE with 1199 ticks elapsed at the tick's start:
    // `last_shot_time + 10 > t` holds, so MAYBE falls to NONE (:3088).
    const world = createWorld(1);
    observer(world);
    const player = flyingAt(FAR);
    player.speed = 300;
    const combat = createPlayerCombatState();
    combat.energy = 10;
    combat.shotTicks.aft = 1199;
    combat.lastShotTicks = 1199;
    combat.fleeing = MAYBE;

    // Act
    stepSimSeeing(world, player, combat);

    // Assert
    expect(combat.fleeing).toBe(NONE);
  });
});

describe("the player fleeing machine reads the tick's start (review fix F1)", () => {
  // Oolite's `updateAlertCondition` (and the machine at its tail,
  // PlayerEntity.m:3081-3097) runs at the start of `update:`, before
  // `pollControls:`, `performInFlightUpdates:` and `doBookkeeping:`
  // (PlayerEntity.m:2384-2432): every input is the previous frame's.

  it("should read the speed the tick started with, not the one its throttle left", () => {
    // Arrange: red (energy below 64), never fired, at 263 m/s, above 75 % of
    // the 350 m/s top speed (262.5). Full reverse throttle takes 160 * 1/120
    // m/s off this tick, below the threshold. Oolite reads 263, so NONE turns
    // MAYBE (:3092).
    const world = createWorld(1);
    observer(world);
    const player = flyingAt(FAR);
    player.speed = 263;
    const combat = createPlayerCombatState();
    combat.energy = 10;

    // Act
    stepSimSeeing(world, player, combat, { ...ZERO_INTENT, speed: -1 });

    // Assert
    expect(player.speed).toBeLessThan(262.5);
    expect(combat.fleeing).toBe(MAYBE);
  });

  it("should read the alert the tick started with, not the one its recharge left", () => {
    // Arrange: MAYBE, fast, never fired, full shields, energy 63.99: red at
    // the tick's start (energy below 64, PlayerEntity.m:2985-2988). This
    // tick's recharge (4/s) lifts it to 64.02, green far from everything.
    // Oolite reads red, so no branch matches (no weak shield for :3094) and
    // MAYBE holds; a green reading would reset it to NONE (:3082).
    const world = createWorld(1);
    observer(world);
    const player = flyingAt(FAR);
    player.speed = 300;
    const combat = createPlayerCombatState();
    combat.energy = 63.99;
    combat.fleeing = MAYBE;

    // Act
    const seen = stepSimSeeing(world, player, combat);

    // Assert
    expect(seen.alerts).toEqual([GREEN]);
    expect(combat.fleeing).toBe(MAYBE);
  });

  it("should count the time docked since the last shot, as Oolite's universe clock does", () => {
    // Arrange: one shot in flight, then 1200 ticks (10 s) docked. Oolite's
    // `last_shot_time` is absolute (ShipEntity.m:10381), so at the next
    // in-flight update the shot is 1201 ticks old: `last_shot_time + 10 < t`
    // and a red, fast player turns NONE into MAYBE (:3092).
    const world = createWorld(1);
    observer(world);
    const combat = createPlayerCombatState();
    stepSimSeeing(world, flyingAt(FAR), combat, { ...ZERO_INTENT, fire: true });
    const docked = initFlightState(layout);
    for (let tick = 0; tick < 1200; tick += 1) {
      stepSim(
        docked,
        world,
        layout,
        config,
        ZERO_INTENT,
        [],
        DT,
        undefined,
        combat,
      );
    }
    const player = flyingAt(FAR);
    player.speed = 300;
    combat.energy = 10;
    combat.fleeing = NONE;

    // Act
    stepSimSeeing(world, player, combat);

    // Assert
    expect(docked.mode).toBe("docked");
    expect(combat.shotTicks.fore).toBeLessThan(1200);
    expect(combat.fleeing).toBe(MAYBE);
  });
});

describe("WorldView.playerScore", () => {
  it("should be the kill tally of the combat state the step was given", () => {
    // Arrange
    const world = createWorld(1);
    observer(world);
    const combat = createPlayerCombatState();
    combat.standing.kills = 64;

    // Act
    const seen = stepSimSeeing(world, flyingAt(FAR), combat);

    // Assert
    expect(seen.score).toBe(64);
  });

  it("should be 0 when the step has no combat state", () => {
    // Arrange
    const world = createWorld(1);
    observer(world);

    // Act
    const seen = stepSimSeeing(world, flyingAt(FAR), undefined);

    // Assert
    expect(seen.score).toBe(0);
  });
});

// Helpers

interface ShipOptions {
  /** The x offset from the cluster (or `at`), metres. */
  readonly dx?: number;
  readonly at?: Vec3;
  readonly kind?: "ship" | "missile";
  readonly behaviour?: BehaviourId;
  readonly target?: EntityId;
  readonly owner?: EntityId;
  /** Give the ship a priority AI record (it then thinks with the recorder). */
  readonly priority?: boolean;
}

function spawnShip(world: World, options: ShipOptions = {}): Entity {
  const origin = options.at ?? CLUSTER;
  const kind = options.kind ?? "ship";
  const init: SpawnInit = {
    kind,
    specKey: kind === "missile" ? "missile" : "test-ship",
    scanClass: kind === "missile" ? "CLASS_MISSILE" : "CLASS_NEUTRAL",
    position: vec(origin.x + (options.dx ?? 0), origin.y, origin.z),
    orientation: identity(),
    radius: 20,
    ...(options.owner === undefined ? {} : { ownerId: options.owner }),
    ...(options.priority === true ? { ai: createPriorityAi("trader", 0) } : {}),
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const entity = result.entity;
  if (options.behaviour !== undefined) entity.nav.behaviour = options.behaviour;
  if (options.target !== undefined) entity.nav.targetId = options.target;
  return entity;
}

/** A thinking ship far from the cluster and the player: it only reads the view. */
function observer(world: World): void {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "test-ship",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7, -200_000, 0),
      orientation: identity(),
      radius: 20,
      ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
}

function defend(world: World, subject: Entity, id: EntityId): void {
  const ai = subject.ai;
  if (ai === null) throw new Error("the subject has no AI");
  const live = (other: EntityId): boolean =>
    other === PLAYER_ID || world.store.get(other) !== undefined;
  if (!addDefenseTarget(ai, id, live)) throw new Error("defense refused");
}

function group(world: World, leader: Entity, member: Entity): void {
  world.groups.push({ id: leader.id, leader: leader.id });
  leader.groupId = leader.id;
  member.groupId = leader.id;
}

/** A combat state at red on low energy with both shields down, never fired. */
function weakCombat(): PlayerCombatState {
  const combat = createPlayerCombatState();
  combat.energy = 10;
  combat.fwdShield = 0;
  combat.aftShield = 0;
  return combat;
}

function flyingAt(position: Vec3): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.position = { ...position };
  return state;
}

/**
 * The subject's condition as every think of one `stepWorld` reads it, the
 * player far away in flight and the facts built as `stepSim` builds them.
 */
function alertInThink(world: World, subject: EntityId): number {
  observer(world);
  const player = flyingAt(FAR);
  const facts = npcStepFactsFor(undefined, createPlayerCombatState(), {
    player,
    layout,
    world,
  });
  probe.ids = [subject];
  probe.seen = [];
  stepWorld(world, player, layout, DT, undefined, facts);
  const answers = [...new Set(probe.seen.map((seen) => seen.alerts[0]))];
  const [answer] = answers;
  if (answers.length !== 1 || answer === undefined) {
    throw new Error(`the thinks disagree: ${JSON.stringify(probe.seen)}`);
  }
  return answer;
}

/** One real `stepSim`: what the observer's think saw of the player. */
function stepSimSeeing(
  world: World,
  player: FlightState,
  combat: PlayerCombatState | undefined,
  intent: ControlIntent = ZERO_INTENT,
): Seen {
  probe.ids = [PLAYER_ID];
  probe.seen = [];
  stepSim(player, world, layout, config, intent, [], DT, undefined, combat);
  const [seen] = probe.seen;
  if (seen === undefined || probe.seen.length !== 1) {
    throw new Error(`expected one think, saw ${String(probe.seen.length)}`);
  }
  return seen;
}

/** A view with the player far away in flight, its ident lock on `identTarget`. */
function viewOf(world: World, identTarget?: EntityId): WorldView {
  return createWorldView(
    world,
    flyingAt(FAR),
    layout,
    0,
    undefined,
    identTarget === undefined ? {} : { playerIdentTarget: identTarget },
  );
}
