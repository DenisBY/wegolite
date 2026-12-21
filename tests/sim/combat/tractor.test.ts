// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The tractor and the capture of a scooped pod (CBT-11, Phase 24 D-01, plan
 * 24-07): Oolite's `behaviour_tractored:` and `scoopUpProcess:`
 * (`ShipEntity.m:3729-3803, 11249-11378`). The expected numbers are worked out
 * by hand from the C, never read back from the code.
 */

import { describe, expect, it } from "vitest";

import {
  PLAYER_SCOOP_POSITION,
  scoopIn,
  tractorStep,
} from "../../../src/sim/combat/scoop.js";
import type { ScoopFitting } from "../../../src/sim/combat/scoop.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../../src/sim/combat/state.js";
import type { Command } from "../../../src/sim/commands.js";
import type { HoldPod } from "../../../src/sim/economy/cargo.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, rotate, sub, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import {
  ESCAPE_CAPSULE_RADIUS_M,
  PLAYER_COLLISION_RADIUS_M,
} from "../../../src/sim/npc/stats.js";
import { stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import { createWorld } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { FIXTURE_POD } from "../../helpers/debris-fixture.js";
import { laveDockGeometry } from "../../helpers/dock-pose.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  FAR,
  playerInFlight,
  scooped,
  scoopOptions,
  spawnPiece,
  stepScene,
  workingScoop,
} from "../../helpers/scoop-scenario.js";
import type { PieceInit } from "../../helpers/scoop-scenario.js";

const LAVE = laveFixture();

/** Ahead of the nose and a little low: the hull of a slow ship reaches it. */
const AHEAD_AND_BELOW = vec(0, -10, -60);

describe("tractorStep", () => {
  it("should change the velocity by the three terms of behaviour_tractored and nothing else", () => {
    // Mass 1000 kg: tf = 2500 / 1000 = 2.5. With dt = 0.5 s the factors are
    // 0.5 x 0.25 x 2.5 = 0.3125 (velocity), 0.5 x 0.5 x 2.5 = 0.625 (spring)
    // and 0.5 x 5 x 2.5 / 100^2 = 0.000625 (inverse square).
    const pod = spawnPiece(createWorld(1), vec(0, 0, 0), {
      velocity: vec(0, 8, 0),
    });
    const hauler = {
      point: add(FAR, vec(0, -60, -80)),
      velocity: vec(4, 0, -100),
    };

    const outcome = tractorStep(pod, hauler, 1000, 0.5);

    expect(outcome).toBe("pulled");
    // x: 0.3125 x 4; y: 8 - 2.5 - 37.5 - 0.0375; z: -31.25 - 50 - 0.05.
    expect(pod.velocity.x).toBeCloseTo(1.25, 5);
    expect(pod.velocity.y).toBeCloseTo(-32.0375, 5);
    expect(pod.velocity.z).toBeCloseTo(-81.3, 5);
  });

  it("should pull a pod at the tractor point itself by the velocity difference alone", () => {
    // No radius, so the pod is not in reach: the inverse-square term is the one
    // that would divide by zero. 0.3125 x 16 = 5.
    const pod = spawnPiece(createWorld(1), vec(0, 0, 0));
    pod.radius = 0;

    tractorStep(pod, { point: FAR, velocity: vec(0, 16, 0) }, 1000, 0.5);

    expect(pod.velocity).toEqual(vec(0, 5, 0));
  });

  it("should match the hauler's velocity against the pod's total velocity, its forward speed included", () => {
    // `[self velocity]` of a ship is its drift plus `v_forward x flightSpeed`
    // (`ShipEntity.m:11158-11166`), so a pod flying its nose (-Z) at 50 m/s
    // with no drift, under a hauler at rest 100 m straight above it, differs
    // from it by +50 along z: 0.3125 x 50 = 15.625 goes into its drift, which
    // the spring and inverse-square terms, along y only, leave alone. The
    // forward speed itself is not changed (`applyThrust:` with thrust 0).
    const pod = spawnPiece(createWorld(1), vec(0, 0, 0));
    pod.speed = 50;

    tractorStep(
      pod,
      { point: add(FAR, vec(0, 100, 0)), velocity: vec(0, 0, 0) },
      1000,
      0.5,
    );

    expect(pod.velocity.x).toBe(0);
    expect(pod.velocity.y).toBeCloseTo(62.5625, 5);
    expect(pod.velocity.z).toBeCloseTo(15.625, 5);
    expect(pod.speed).toBe(50);
  });
});

describe("a pod ahead of and below a slow player", () => {
  it("should be towed in and land at index 0 of the hold, announced with its contents", () => {
    const player = playerInFlight(10);
    const world = createWorld(7);
    const combat = createPlayerCombatState();
    combat.hold = [{ commodity: "textiles", amount: 1 }];
    const pod = spawnPiece(world, AHEAD_AND_BELOW, {
      commodity: "gold",
      amount: 7,
    });

    const seen: ReturnType<typeof scooped> = [];
    let towed = 0;
    for (let tick = 0; tick < 600 && seen.length === 0; tick += 1) {
      seen.push(...scooped(stepScene(player, world, combat, scoopOptions())));
      if (pod.nav.behaviour === "TRACTORED") towed += 1;
    }

    expect(towed).toBeGreaterThan(1);
    expect(seen).toEqual([
      {
        kind: "cargoScooped",
        scooper: PLAYER_ID,
        commodity: "gold",
        amount: 7,
        holdFull: false,
      },
    ]);
    expect(combat.hold).toEqual([
      { commodity: "gold", amount: 7 },
      { commodity: "textiles", amount: 1 },
    ]);
    expect(world.store.get(pod.id)).toBeUndefined();
  });
});

describe("the capture", () => {
  it.each([
    { gap: -0.01, captured: true, says: "take a pod just inside" },
    { gap: 0.01, captured: false, says: "keep pulling a pod just outside" },
  ])("should $says twice its radius from the scoop", ({ gap, captured }) => {
    const { world, combat, step } = scene();
    const pod = inTow(world, below(2 * FIXTURE_POD.radius + gap));

    const events = step();

    expect(scooped(events)).toHaveLength(captured ? 1 : 0);
    expect(combat.hold).toHaveLength(captured ? 1 : 0);
    expect(pod.dead).toBe(captured);
    if (!captured) expect(pod.nav.behaviour).toBe("TRACTORED");
  });

  it("should take a pod exactly at the scoop", () => {
    const { world, combat, step } = scene();
    inTow(world, PLAYER_SCOOP_POSITION);

    step();

    expect(combat.hold).toEqual([{ commodity: "food", amount: 1 }]);
  });

  it("should scoop a metal plate as a tonne of alloys", () => {
    const { world, combat, step } = scene({ collisions: true, speed: 10 });
    spawnPiece(world, AHEAD_AND_BELOW, {
      model: "plate",
      commodity: "alloys",
      amount: 1,
    });

    const events = Array.from({ length: 600 }, step).flat();

    expect(scooped(events)).toMatchObject([{ commodity: "alloys", amount: 1 }]);
    expect(combat.hold).toEqual([{ commodity: "alloys", amount: 1 }]);
  });

  it("should put the later of two pods captured on one tick first in the hold", () => {
    const { world, combat, step } = scene();
    inTow(world, below(5), { commodity: "food" });
    inTow(world, below(6), { commodity: "furs" });

    const events = step();

    expect(scooped(events).map(({ commodity }) => commodity)).toEqual([
      "food",
      "furs",
    ]);
    expect(combat.hold.map(({ commodity }) => commodity)).toEqual([
      "furs",
      "food",
    ]);
  });

  it("should let go of a pod in reach when the hold is full", () => {
    const { world, combat, step } = scene({ scoop: workingScoop(2) });
    combat.hold = holdOf(2);
    const pod = inTow(world, below(5));

    const events = step();

    expect(scooped(events)).toEqual([]);
    expect(combat.hold).toHaveLength(2);
    expect(inFlight(world, pod)).toBe(true);
  });

  it("should let go of the second of two pods in reach when the first fills the hold", () => {
    const { world, combat, step } = scene({ scoop: workingScoop(2) });
    combat.hold = holdOf(1);
    const first = inTow(world, below(5), { commodity: "food" });
    const second = inTow(world, below(6), { commodity: "furs" });

    const events = step();

    expect(scooped(events)).toMatchObject([
      { commodity: "food", holdFull: true },
    ]);
    expect(combat.hold).toHaveLength(2);
    expect(world.store.get(first.id)).toBeUndefined();
    expect(inFlight(world, second)).toBe(true);
  });
});

describe("a pod in tow", () => {
  // ShipEntity.m:3767: the two collision radii and 250 m.
  const REACH = PLAYER_COLLISION_RADIUS_M + FIXTURE_POD.radius + 250;

  it("should stay in tow just inside the tractor's reach", () => {
    const { world, step } = scene();
    const pod = inTow(world, below(REACH - 0.1));

    step();

    expect(pod.nav).toMatchObject({
      behaviour: "TRACTORED",
      targetId: PLAYER_ID,
    });
  });

  it("should escape just beyond the tractor's reach", () => {
    const { world, step } = scene();
    const pod = inTow(world, below(REACH + 0.1));

    step();

    expect(inFlight(world, pod)).toBe(true);
  });

  it("should escape when the scoop is damaged", () => {
    const { world, step } = scene({
      scoop: { working: false, capacityPods: 20 },
    });
    const pod = inTow(world, below(50));

    step();

    expect(inFlight(world, pod)).toBe(true);
  });

  it("should escape when the hold is full", () => {
    const { world, combat, step } = scene({ scoop: workingScoop(2) });
    combat.hold = holdOf(2);
    const pod = inTow(world, below(50));

    step();

    expect(inFlight(world, pod)).toBe(true);
  });

  it("should escape on the tick another pod fills the hold", () => {
    const { world, combat, step } = scene({ scoop: workingScoop(2) });
    combat.hold = holdOf(1);
    inTow(world, below(5));
    const pod = inTow(world, below(50));

    step();

    expect(combat.hold).toHaveLength(2);
    expect(inFlight(world, pod)).toBe(true);
  });

  it("should pass through the hull unharmed, even where the scoop would refuse it", () => {
    const { world, step } = scene({ collisions: true, speed: 60 });
    const pod = inTow(world, vec(25, 4, -10));

    const events = step();

    expect(events.filter(({ kind }) => kind === "shipHit")).toEqual([]);
    expect(pod.energy).toBe(pod.maxEnergy);
  });
});

describe("a pod in tow at the eject (Phase 31, DEATH-02)", () => {
  // Oolite's eject removes only the pod from the equipment and empties the
  // hold (`PlayerEntity.m:5899-5910`), and the towed pod's own update runs on
  // in the escape sequence (`ShipEntity.m:3729-3803`): in reach of the scoop it
  // is scooped, past both collision radii and 250 m it is let go, and the
  // player's radius is now the capsule's (`setMesh:`, `PlayerEntity.m:5856-5860`).
  const CAPSULE_REACH = ESCAPE_CAPSULE_RADIUS_M + FIXTURE_POD.radius + 250;
  const HULL_REACH = PLAYER_COLLISION_RADIUS_M + FIXTURE_POD.radius + 250;
  const EJECT: Command = { kind: "ejectEscapePod" };
  const OPTIONS: StepOptions = {
    ...scoopOptions(workingScoop(), false),
    dock: laveDockGeometry(),
    escapePod: "working",
  };

  /**
   * The player's scoop where the tow of the eject tick reads it: a twin run
   * ejects with no pod, which moves the player as a run with a pod does (no
   * pod acts on the player).
   */
  function scoopAfterEject(): Vec3 {
    const player = playerInFlight();
    stepSim(
      player,
      createWorld(7),
      LAVE.layout,
      LAVE.config,
      ZERO_INTENT,
      [EJECT],
      DT,
      OPTIONS,
      createPlayerCombatState(),
    );
    return add(
      player.position,
      rotate(player.orientation, PLAYER_SCOOP_POSITION),
    );
  }

  /** The eject tick with a pod in tow at `offset` from the scoop's new place. */
  function ejectTowing(offset: Vec3) {
    const scoop = sub(add(scoopAfterEject(), offset), FAR);
    const player = playerInFlight();
    const world = createWorld(7);
    const combat = createPlayerCombatState();
    combat.hold = holdOf(3);
    const pod = inTow(world, scoop);
    const events = stepSim(
      player,
      world,
      LAVE.layout,
      LAVE.config,
      ZERO_INTENT,
      [EJECT],
      DT,
      OPTIONS,
      combat,
    );
    return { world, combat, pod, events, player };
  }

  it("should scoop a pod in reach of the scoop into the hold the eject emptied", () => {
    const { world, combat, pod, events, player } = ejectTowing(vec(0, 0, 0));

    expect(player.mode).toBe("escapePod");
    expect(scooped(events)).toHaveLength(1);
    expect(combat.hold).toEqual([{ commodity: "food", amount: 1 }]);
    expect(world.store.get(pod.id)).toBeUndefined();
  });

  it("should let go a pod past the capsule's reach that the Cobra's would still hold", () => {
    // 10 m past the capsule's reach, 56.8 m inside the hull's
    expect(CAPSULE_REACH + 10).toBeLessThan(HULL_REACH - 50);
    const { world, pod, player } = ejectTowing(vec(CAPSULE_REACH + 10, 0, 0));

    expect(player.mode).toBe("escapePod");
    expect(inFlight(world, pod)).toBe(true);
  });

  it("should keep in tow, in flight, a pod at that distance from the scoop", () => {
    const { world, step } = scene();
    const pod = inTow(
      world,
      add(PLAYER_SCOOP_POSITION, vec(CAPSULE_REACH + 10, 0, 0)),
    );

    step();

    expect(pod.nav).toMatchObject({
      behaviour: "TRACTORED",
      targetId: PLAYER_ID,
    });
  });
});

describe("the ident lock when a pod is scooped", () => {
  it("should drop the lock on the scooped pod without reporting the target lost", () => {
    const { world, combat, step } = scene();
    lock(combat, inTow(world, below(5)));

    const events = step();

    expect(scooped(events)).toHaveLength(1);
    expect(identKinds(events)).toEqual([]);
    expect(combat.identTarget).toBe(NO_ENTITY);
    expect(combat.identEngaged).toBe(true);
  });

  it("should lock the next target in the sights on the same tick", () => {
    const { world, combat, step } = scene();
    lock(combat, inTow(world, below(5)));
    const next = spawnPiece(world, vec(0, 6, -1000));

    const events = step();

    expect(identKinds(events)).toEqual(["identLocked"]);
    expect(combat.identTarget).toBe(next.id);
  });

  it("should keep a lock on another target and still report it lost when it leaves the scanner's range", () => {
    const { world, combat, step } = scene();
    inTow(world, below(5));
    const other = spawnPiece(world, vec(0, 3000, 0));
    lock(combat, other);

    const scoopTick = step();
    const lockAfterScoop = combat.identTarget;
    other.position = add(FAR, vec(0, 30_000, 0));
    const lossTick = step();

    expect(scooped(scoopTick)).toHaveLength(1);
    expect(identKinds(scoopTick)).toEqual([]);
    expect(lockAfterScoop).toBe(other.id);
    expect(identKinds(lossTick)).toEqual(["identLost"]);
  });
});

// Helpers

/** The player's ident is on and holds `target`. */
function lock(combat: PlayerCombatState, target: Entity): void {
  combat.identEngaged = true;
  combat.identTarget = target.id;
}

function identKinds(events: readonly SimEvent[]): string[] {
  return events
    .map(({ kind }) => kind)
    .filter((kind) => kind.startsWith("ident"));
}

interface SceneInit {
  readonly scoop?: ScoopFitting;
  /** Off by default: the tow is the world step's, with no contact in the way. */
  readonly collisions?: boolean;
  readonly speed?: number;
}

/** A player in flight with an empty hold, and the tick of its world. */
function scene({
  scoop = workingScoop(),
  collisions = false,
  speed = 0,
}: SceneInit = {}) {
  const player = playerInFlight(speed);
  const world = createWorld(7);
  const combat = createPlayerCombatState();
  const options = scoopOptions(scoop, collisions);
  return {
    world,
    combat,
    step: () => stepScene(player, world, combat, options),
  };
}

/** A place `distance` metres straight below the player's scoop. */
function below(distance: number): Vec3 {
  return add(PLAYER_SCOOP_POSITION, vec(0, -distance, 0));
}

/** A pod at `offset` that the player has already taken in tow. */
function inTow(world: World, offset: Vec3, init?: PieceInit): Entity {
  const pod = spawnPiece(world, offset, init);
  scoopIn(world, pod, PLAYER_ID, () => undefined);
  return pod;
}

/** A live pod that no ship tows. */
function inFlight(world: World, pod: Entity): boolean {
  return (
    world.store.get(pod.id) !== undefined &&
    pod.nav.behaviour === "IDLE" &&
    pod.nav.targetId === NO_ENTITY
  );
}

function holdOf(pods: number): HoldPod[] {
  return Array.from({ length: pods }, () => ({
    commodity: "textiles",
    amount: 1,
  }));
}
