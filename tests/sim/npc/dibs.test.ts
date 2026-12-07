// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * "Dibs!" (AI-12, plan 24-15): a ship that flies for a pod loses it when another
 * ship takes it in tow (`getTractoredBy:`, `ShipEntity.m:11211-11233`, the scan
 * of the pod) and when another ship has scooped it up (`scoopUp:`,
 * `11360-11375`, the scan of the scooper).
 *
 * The player is a rival too: its ident lock on the pod is Oolite's primary
 * target, and it goes without a "Target lost." (`PlayerEntity.m:3614`,
 * `ShipEntity.m:8718-8733, 8774-8797`).
 *
 * The hauler faces -Z. A rival does not move, so the distances are the ones the
 * cases set. R is the scanner range of 25,600 m.
 */

import { describe, expect, it } from "vitest";

import type { AiEvent } from "../../../src/sim/ai/types.js";
import { resolveCollisions } from "../../../src/sim/combat/collide.js";
import type { PlayerCapture } from "../../../src/sim/combat/scoop.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { SimEvent } from "../../../src/sim/events.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import { FIXTURE_POD } from "../../helpers/debris-fixture.js";
import { laveFixture } from "../../helpers/lave.js";
import { realNpcFlightTable } from "../../helpers/npc-flight.js";
import {
  FAR,
  npcScoopOptions,
  playerInFlight,
  spawnPiece,
  stepScene,
  workingScoop,
} from "../../helpers/scoop-scenario.js";

const SCANNER_RANGE = 25_600;

const HAULERS = ["a ship", "the player"] as const;
type HaulerKind = (typeof HAULERS)[number];

describe.each(HAULERS)("a pod that %s takes in tow", (kind) => {
  it("should be lost to a rival in the pod's scan, though out of the hauler's", () => {
    const scene = dibsScene(kind);
    const pod = scene.driftingPod();
    const rival = scene.rival(vec(0, 0, -(SCANNER_RANGE + 10)), pod);

    scene.stepUntilTowed(pod);

    expect(scene.scan(pod.id)).toContain(rival.id);
    expect(scene.scan(scene.hauler)).not.toContain(rival.id);
    expect(rival.nav.targetId).toBe(NO_ENTITY);
  });

  it("should leave the rival's behaviour alone and tell it once", () => {
    const scene = dibsScene(kind);
    const pod = scene.driftingPod();
    const rival = scene.rival(vec(0, 0, -5_000), pod);

    scene.stepUntilTowed(pod);
    scene.stepUntilCaptured(pod);

    expect(rival.nav.behaviour).toBe("STOP_STILL");
    expect(rival.steer.frustration).toBe(3);
    // A pod on its way in is still a valid target, so it is named.
    expect(scene.heardBy(rival)).toEqual([
      { to: rival.id, name: "shipTargetLost", a: pod.id, b: pod.id },
    ]);
  });

  it("should be kept by a rival that is out of the pod's scan", () => {
    const scene = dibsScene(kind);
    const pod = scene.driftingPod();
    const rival = scene.rival(vec(0, 0, -(SCANNER_RANGE + 200)), pod);

    scene.stepUntilTowed(pod);

    expect(scene.scan(pod.id)).not.toContain(rival.id);
    expect(rival.nav.targetId).toBe(pod.id);
  });

  it("should cost a ship that flies for another pod nothing", () => {
    const scene = dibsScene(kind);
    const pod = scene.driftingPod();
    const other = scene.pod(vec(3_000, 0, 0));
    const ship = scene.rival(vec(0, 0, -5_000), other);

    scene.stepUntilTowed(pod);
    scene.stepUntilCaptured(pod);

    expect(ship.nav.targetId).toBe(other.id);
    expect(scene.heardBy(ship)).toEqual([]);
  });
});

describe("a ship that takes its own target in tow", () => {
  it("should keep it until it has scooped it up, and hear of no loss", () => {
    const scene = dibsScene("a ship");
    const pod = scene.driftingPod();
    const hauler = scene.world.store.get(scene.hauler);
    if (hauler === undefined) throw new Error("no hauler");
    hauler.nav.targetId = pod.id;

    scene.stepUntilTowed(pod);

    expect(hauler.nav.targetId).toBe(pod.id);
    scene.stepUntilCaptured(pod);
    expect(scene.heardBy(hauler).map(({ name }) => name)).toEqual([
      "shipScoopedOther",
    ]);
  });
});

describe.each(HAULERS)("a pod that %s has scooped up", (kind) => {
  it("should be lost to a rival that went for it while it was in tow", () => {
    const scene = dibsScene(kind);
    const pod = scene.podInReach();
    const rival = scene.rival(vec(0, 0, -5_000), pod);

    scene.stepUntilCaptured(pod);

    expect(rival.nav).toMatchObject({
      behaviour: "STOP_STILL",
      targetId: NO_ENTITY,
    });
    expect(rival.steer.frustration).toBe(3);
    // A pod in a hold is no valid target, so the event names none in `a`.
    expect(scene.heardBy(rival)).toEqual([
      { to: rival.id, name: "shipTargetLost", b: pod.id },
    ]);
  });

  it("should not be taken from a rival out of the scooper's scan", () => {
    const scene = dibsScene(kind);
    const pod = scene.podInReach();
    const rival = scene.rival(vec(0, 0, -(SCANNER_RANGE + 1)), pod);

    scene.stepUntilCaptured(pod);

    expect(rival.nav.targetId).toBe(pod.id);
    expect(scene.heardBy(rival)).toEqual([]);
  });

  it("should cost a ship that flies for another pod nothing", () => {
    const scene = dibsScene(kind);
    const pod = scene.podInReach();
    const other = scene.pod(vec(3_000, 0, 0));
    const ship = scene.rival(vec(0, 0, -5_000), other);

    scene.stepUntilCaptured(pod);

    expect(ship.nav.targetId).toBe(other.id);
    expect(scene.heardBy(ship)).toEqual([]);
  });
});

describe("the player's lock on a pod", () => {
  it("should go without a report when a ship takes the pod in tow", () => {
    const scene = playerLockScene({ haulerAt: vec(5_000, 0, 0) });
    const pod = scene.pod(vec(3, -12, -90), vec(0, 0, 10));
    scene.lock(pod);

    const events = scene.stepUntil(() => pod.nav.behaviour === "TRACTORED");

    expect(pod.nav.targetId).toBe(scene.hauler);
    expect(scene.combat.identTarget).toBe(NO_ENTITY);
    expect(scene.combat.identEngaged).toBe(true);
    expect(identKinds(events)).toEqual([]);
  });

  it("should go without a report when a ship has scooped the pod up", () => {
    const scene = playerLockScene({ haulerAt: vec(5_000, 0, 0) });
    const pod = scene.podInTow(vec(0, -5.5, -25));
    scene.lock(pod);

    const events = scene.stepUntil(() => pod.dead);

    expect(scene.combat.identTarget).toBe(NO_ENTITY);
    expect(scene.combat.identEngaged).toBe(true);
    expect(identKinds(events)).toEqual([]);
  });

  it("should go without a report though the player is out of the scooper's scan", () => {
    // The scoop point is 30 m ahead of the scooper, which faces the player from
    // a distance d with R < d < R + 30 - 2r: the middle of that window. The lock
    // is set after the tow began, beyond the range at which the ident acquires.
    const distance = SCANNER_RANGE + (SCOOP_AHEAD - 2 * FIXTURE_POD.radius) / 2;
    const scene = playerLockScene({
      haulerAt: vec(0, 0, distance),
      scoopPosition: vec(0, 0, -SCOOP_AHEAD),
    });
    const pod = scene.podInTow(
      vec(0, 0, -(SCOOP_AHEAD + 2 * FIXTURE_POD.radius + 3)),
    );
    scene.lock(pod);
    let scanBefore: readonly EntityId[] = [];
    let lockBefore: EntityId = NO_ENTITY;

    const events = scene.stepUntil(
      () => pod.dead,
      () => {
        scanBefore = scene.scan(scene.hauler);
        lockBefore = scene.combat.identTarget;
      },
    );

    expect(scanBefore).not.toContain(PLAYER_ID);
    expect(lockBefore).toBe(pod.id);
    expect(scene.combat.identTarget).toBe(NO_ENTITY);
    expect(identKinds(events)).toEqual([]);
  });

  it("should stay when a ship tows and scoops up another pod", () => {
    const scene = playerLockScene({ haulerAt: vec(5_000, 0, 0) });
    const pod = scene.pod(vec(3, -12, -90), vec(0, 0, 10));
    const other = scene.pod(vec(0, 3_000, 0));
    scene.lock(other);

    const events = scene.stepUntil(() => pod.dead);

    expect(scene.combat.identTarget).toBe(other.id);
    expect(identKinds(events)).toEqual([]);
  });

  it("should stay when the player itself takes the pod in tow", () => {
    const scene = playerLockScene({ haulerAt: vec(5_000, 0, 0) });
    const pod = scene.pod(vec(-5_000 + 3, -12, -90), vec(0, 0, 10));
    scene.lock(pod);

    const events = scene.stepUntil(() => pod.nav.behaviour === "TRACTORED");

    expect(pod.nav.targetId).toBe(PLAYER_ID);
    expect(scene.combat.identTarget).toBe(pod.id);
    expect(identKinds(events)).toEqual([]);
  });

  it("should still be reported lost when the pod leaves the scanner's range", () => {
    const scene = playerLockScene({ haulerAt: vec(5_000, 0, 0) });
    const pod = scene.pod(vec(0, 3_000, 0));
    scene.lock(pod);
    pod.position = add(FAR, vec(0, SCANNER_RANGE + 1, 0));

    expect(identKinds(scene.step())).toEqual(["identLost"]);
  });
});

// Helpers

const { layout } = laveFixture();

/** How far ahead of its centre the hand-built scoop point lies. */
const SCOOP_AHEAD = 30;

function identKinds(events: readonly SimEvent[]): string[] {
  return events
    .map(({ kind }) => kind)
    .filter((kind) => kind.startsWith("ident"));
}

/**
 * The whole simulation with the player at rest at `FAR` and a Cobra III pirate
 * without an AI at `haulerAt` from it; `scoopPosition` replaces the kind's.
 */
function playerLockScene({
  haulerAt,
  scoopPosition,
}: {
  readonly haulerAt: Vec3;
  readonly scoopPosition?: Vec3;
}) {
  const specKey = "cobra3-pirate";
  const world = createWorld(24);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const options: StepOptions = {
    ...npcScoopOptions(workingScoop()),
    npcFlight: realNpcFlightTable().map((stats) =>
      scoopPosition === undefined || stats.specKey !== specKey
        ? stats
        : { ...stats, scoopPosition },
    ),
  };
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey,
      scanClass: "CLASS_NEUTRAL",
      position: add(FAR, haulerAt),
      orientation: identity(),
      radius: options.combat?.hulls?.get(specKey)?.collisionRadius ?? 0,
      maxEnergy: 256,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  const hauler = result.entity.id;
  const step = (): SimEvent[] => stepScene(player, world, combat, options);
  const pod = (offset: Vec3, velocity = vec(0, 0, 0)): Entity =>
    spawnPiece(world, add(haulerAt, offset), { velocity });
  return {
    world,
    combat,
    hauler,
    /** A pod `offset` from the hauler. */
    pod,
    /** The same, already in tow by the hauler. */
    podInTow: (offset: Vec3): Entity => {
      const piece = pod(offset);
      piece.nav.behaviour = "TRACTORED";
      piece.nav.targetId = hauler;
      return piece;
    },
    /** The player's ident is on and holds `target`. */
    lock: (target: Entity): void => {
      combat.identEngaged = true;
      combat.identTarget = target.id;
    },
    scan: (id: EntityId): readonly EntityId[] =>
      createWorldView(world, player, layout).scanner(id, true),
    step,
    /** All events up to the first tick after which `done`. */
    stepUntil: (done: () => boolean, beforeTick?: () => void): SimEvent[] => {
      const events: SimEvent[] = [];
      for (let tick = 0; tick < 2_400; tick += 1) {
        beforeTick?.();
        events.push(...step());
        if (done()) return events;
      }
      throw new Error("nothing happened to the pod");
    },
  };
}

/** A hauler at rest, the player or a Cobra III clear of the player. */
function dibsScene(kind: HaulerKind) {
  const world = createWorld(24);
  const player = playerInFlight();
  const combat = createPlayerCombatState();
  const options = npcScoopOptions(workingScoop());
  const place = kind === "a ship" ? vec(5_000, 0, 0) : vec(0, 0, 0);
  const heard: AiEvent[] = [];
  const registry: AiRegistry = {
    "test-pilot": {
      think: () => undefined,
      onEvent: (_ctx, event) => {
        heard.push(event);
      },
    },
  };
  const ship = (specKey: string, offset: Vec3): Entity => {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey,
        scanClass: "CLASS_NEUTRAL",
        position: add(FAR, add(place, offset)),
        orientation: identity(),
        radius: options.combat?.hulls?.get(specKey)?.collisionRadius ?? 0,
        maxEnergy: 256,
        ai: { aiKey: "test-pilot", params: {}, wakeTick: 0, nextThinkTick: 0 },
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    result.entity.nav.behaviour = "STOP_STILL";
    return result.entity;
  };
  const hauler: EntityId =
    kind === "a ship" ? ship("cobra3-pirate", vec(0, 0, 0)).id : PLAYER_ID;
  const pod = (offset: Vec3, velocity = vec(0, 0, 0)): Entity =>
    spawnPiece(world, add(place, offset), { velocity });
  const captures: PlayerCapture[] = [];
  const step = (): void => {
    player.tick += 1;
    const facts = npcStepFactsFor(options, combat);
    stepWorld(world, player, layout, DT, registry, facts, undefined, captures);
    resolveCollisions(world, player, combat, options, layout);
  };
  const stepUntil = (done: () => boolean): void => {
    for (let tick = 0; tick < 2_400; tick += 1) {
      step();
      if (done()) return;
    }
    throw new Error("nothing happened to the pod");
  };
  return {
    world,
    hauler,
    pod,
    /** A pod ahead and below that drifts into the hauler's scoop. */
    driftingPod: () => pod(vec(3, -12, -90), vec(0, 0, 10)),
    /** A pod already in tow, at the hauler's scoop (`scoop_position` "0.0 -5.5 25.0"). */
    podInReach: (): Entity => {
      const piece = pod(vec(0, -5.5, -25));
      piece.nav.behaviour = "TRACTORED";
      piece.nav.targetId = hauler;
      return piece;
    },
    /** A Gecko `offset` from the hauler, at rest, whose target is `target`. */
    rival: (offset: Vec3, target: Entity): Entity => {
      const rival = ship("gecko", offset);
      rival.nav.targetId = target.id;
      rival.steer.frustration = 3;
      return rival;
    },
    /** What Oolite's `checkScannerIgnoringUnpowered` finds from `id`. */
    scan: (id: EntityId): readonly EntityId[] =>
      createWorldView(world, player, layout).scanner(id, true),
    heardBy: ({ id }: Entity): readonly AiEvent[] =>
      heard.filter(({ to }) => to === id),
    stepUntilTowed: (piece: Entity): void => {
      stepUntil(() => piece.nav.behaviour === "TRACTORED");
    },
    /** Until the pod has left the world, and one tick to hear of it. */
    stepUntilCaptured: (piece: Entity): void => {
      stepUntil(() => piece.dead);
      step();
    },
  };
}
