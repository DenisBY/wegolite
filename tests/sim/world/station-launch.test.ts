/**
 * The main station's launches (plan 25-14, D-01): the two launch rules of
 * Oolite's station, `launchPolice` (`StationEntity.m:1300-1365`) and
 * `launchDefenseShip` (`:1367-1459`), their shared counter
 * `defenders_launched` and the launch queue the dock releases one ship at a
 * time (`DockEntity.m:1130-1145`).
 *
 * The rules are driven through `resolveShots` and `stepSim` on the committed
 * Lave twin with its populated ships removed (`aiWorldTwin`), as the
 * responder's own tests drive the station (`station-responder.test.ts`).
 */
import { describe, expect, it } from "vitest";

import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { add, identity, quatFromUnitVectors, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { DT } from "../../../src/sim/time.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId, ScanClass } from "../../../src/sim/world/ids.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import { shipGroupLeader } from "../../../src/sim/world/view.js";
import {
  commitWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";

/** Where the player waits to shoot: 4 km off the station on +X, clear of the slot. */
const STAND_OFF = vec(4_000, 0, 0);

/** Oolite's `STATION_DELAY_BETWEEN_LAUNCHES` (`DockEntity.m:846`), in ticks. */
const LAUNCH_DELAY_TICKS = 6 * TICKS_PER_SECOND;

describe("the police launch on a hit (launchPolice, StationEntity.m:1300-1365)", () => {
  it("should queue none on the first hit, four on the second, eight in all on the third and none on the fourth", () => {
    // Arrange: every hit lands before the station's first evaluation.
    const twin = stationTwin();
    const counts: [number, number][] = [];

    // Act
    for (let hit = 0; hit < 4; hit += 1) {
      resolveHits(twin, [playerLaser(twin)]);
      counts.push([pendingOf(twin.world), twin.world.station.launched]);
    }

    // Assert
    expect(counts).toEqual([
      [0, 0],
      [4, 4],
      [8, 8],
      [8, 8],
    ]);
  });

  it("should count the defence ship of an evaluation between the first two hits, and stop at eight", () => {
    // Arrange
    const twin = stationTwin();
    resolveHits(twin, [playerLaser(twin)]);
    stepThroughEvaluation(twin);
    const counts: number[] = [twin.world.station.launched];

    // Act
    for (let hit = 0; hit < 3; hit += 1) {
      resolveHits(twin, [playerLaser(twin)]);
      counts.push(twin.world.station.launched);
    }

    // Assert
    expect(counts).toEqual([1, 5, 8, 8]);
  });

  it("should queue nothing for a target that left the world before the hit", () => {
    // Arrange: a ship hits the station, which takes it as its target, and dies.
    const twin = stationTwin();
    const attacker = addAttacker(twin);
    resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);
    killEntity(twin.world, attacker.id);
    commitWorld(twin.world);

    // Act
    resolveHits(twin, [playerLaser(twin)]);

    // Assert
    expect(pendingOf(twin.world)).toBe(0);
    expect(twin.world.station.launched).toBe(0);
  });

  it("should queue and count nothing without the launch facts", () => {
    // Arrange
    const twin = stationTwin();
    const options = withoutLaunchFacts(twin.options);

    // Act
    for (let hit = 0; hit < 3; hit += 1) {
      resolveHits(twin, [playerLaser(twin)], options);
    }

    // Assert
    expect(twin.world.station.pending).toBeUndefined();
    expect(twin.world.station.launched).toBe(0);
  });
});

describe("the release of the queue (DockEntity.m:1130-1145)", () => {
  it("should launch the queued ships at least 6 s apart, each in group 3, against the player, with bounty 0", () => {
    // Arrange: eight police ships queued against the player.
    const twin = stationTwin();
    for (let hit = 0; hit < 3; hit += 1) {
      resolveHits(twin, [playerLaser(twin)]);
    }
    const before = new Set(twin.world.store.live.map((entity) => entity.id));

    // Act: long enough for three launches.
    stepTicks(twin, 2 * LAUNCH_DELAY_TICKS + 2 * TICKS_PER_SECOND);

    // Assert
    const launched = twin.world.store.live.filter(
      (entity) => !before.has(entity.id),
    );
    expect(launched.length).toBeGreaterThanOrEqual(2);
    const ticks = launched.map((entity) => entity.spawnTick);
    for (let i = 1; i < ticks.length; i += 1) {
      expect((ticks[i] ?? 0) - (ticks[i - 1] ?? 0)).toBeGreaterThanOrEqual(
        LAUNCH_DELAY_TICKS,
      );
    }
    for (const ship of launched) {
      expect(ship.groupId).toBe(STATION_GROUP_ID);
      expect(ship.role).toBe("police");
      expect(ship.ownerId).toBe(NO_ENTITY);
      expect(ship.bounty).toBe(0);
      expect(ship.nav.targetId).toBe(PLAYER_ID);
    }
    expect(twin.world.station.launched).toBe(8);
  });

  it("should put a ship launched after the patrol's death in group 3, led by the station", () => {
    // Arrange: the twin's patrol is gone and its group record pruned.
    const twin = stationTwin();
    expect(twin.world.groups.some(({ id }) => id === STATION_GROUP_ID)).toBe(
      false,
    );
    resolveHits(twin, [playerLaser(twin)]);
    resolveHits(twin, [playerLaser(twin)]);
    const before = new Set(twin.world.store.live.map((entity) => entity.id));

    // Act
    stepTicks(twin, 2);

    // Assert
    const [ship] = twin.world.store.live.filter(
      (entity) => !before.has(entity.id),
    );
    if (ship === undefined) throw new Error("expected a launched ship");
    const view = stepView(twin.world, twin.state, twin.layout);
    expect(ship.groupId).toBe(STATION_GROUP_ID);
    expect(shipGroupLeader(view, ship.id)).toBe(MAIN_STATION_ID);
  });

  it("should launch a ship whose target left the world after it was queued, without a target", () => {
    // Arrange: an attacker becomes the station's target, then four police
    // ships are queued against it, then it dies.
    const twin = stationTwin();
    const attacker = addAttacker(twin);
    resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);
    resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);
    expect(pendingOf(twin.world)).toBe(4);
    killEntity(twin.world, attacker.id);
    commitWorld(twin.world);
    const before = new Set(twin.world.store.live.map((entity) => entity.id));

    // Act
    stepTicks(twin, 2);

    // Assert
    const [ship] = twin.world.store.live.filter(
      (entity) => !before.has(entity.id),
    );
    expect(ship?.nav.targetId).toBe(NO_ENTITY);
  });
});

describe("the defence-ship launch of an evaluation (launchDefenseShip, StationEntity.m:1367-1459)", () => {
  it("should queue one defence ship per evaluation while fewer than 3 are out, and none at 3", () => {
    // Arrange: one hit, which queues no police ship (K1).
    const twin = stationTwin();
    resolveHits(twin, [playerLaser(twin)]);
    const counts: number[] = [];

    // Act
    for (let evaluation = 0; evaluation < 4; evaluation += 1) {
      stepThroughEvaluation(twin);
      counts.push(twin.world.station.launched);
    }

    // Assert
    expect(counts).toEqual([1, 2, 3, 3]);
  });

  it("should queue no defence ship while three or more ships are out, police included", () => {
    // Arrange: two hits before the first evaluation queue four police ships.
    const twin = stationTwin();
    resolveHits(twin, [playerLaser(twin)]);
    resolveHits(twin, [playerLaser(twin)]);

    // Act
    stepThroughEvaluation(twin);

    // Assert
    expect(twin.world.station.launched).toBe(4);
  });

  it("should launch a defence ship with the primary role defense_ship, owned by the station", () => {
    // Arrange
    const twin = stationTwin();
    resolveHits(twin, [playerLaser(twin)]);
    const before = new Set(twin.world.store.live.map((entity) => entity.id));

    // Act
    stepThroughEvaluation(twin);
    stepTicks(twin, 2);

    // Assert
    const [ship] = twin.world.store.live.filter(
      (entity) => !before.has(entity.id),
    );
    expect(ship?.role).toBe("defense_ship");
    expect(ship?.ownerId).toBe(MAIN_STATION_ID);
    expect(ship?.groupId).toBe(STATION_GROUP_ID);
    expect(ship?.nav.targetId).toBe(PLAYER_ID);
  });
});

// Helpers

/** The Lave twin without its populated ships, the player 4 km off the station, facing it. */
function stationTwin(): AiWorldTwin {
  const twin = aiWorldTwin({
    arrange: (world) => {
      for (const entity of [...world.store.live]) killEntity(world, entity.id);
    },
  });
  twin.state.speed = 0;
  twin.state.dockArmed = true; // clear of the dock it launched from
  twin.state.position = add(twin.layout.station.position, STAND_OFF);
  twin.state.orientation = quatFromUnitVectors(vec(0, 0, -1), vec(-1, 0, 0));
  // The kills commit in the first step; the patrol's group record goes with it.
  twin.step();
  return twin;
}

/** The number of queued launches. */
function pendingOf(world: World): number {
  return world.station.pending?.length ?? 0;
}

/** Step the twin idle `ticks` times. */
function stepTicks(twin: AiWorldTwin, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) twin.step();
}

/** Step the twin idle until the station's next evaluation has run. */
function stepThroughEvaluation(twin: AiWorldTwin): void {
  const wake = twin.world.station.wakeAt;
  if (wake === undefined) throw new Error("the station has no evaluation due");
  while (twin.state.tick <= wake) twin.step();
}

/** The step options without the launch facts (traffic or the AI off). */
function withoutLaunchFacts(options: StepOptions): StepOptions {
  const { stationLaunch: _dropped, ...rest } = options as StepOptions & {
    readonly stationLaunch?: unknown;
  };
  return rest;
}

/** An inert ship 3 km from the station, with no AI. */
function addAttacker(twin: AiWorldTwin): Entity {
  const record = twin.content.records.find(
    (entry) => entry.key === "cobra3-trader",
  );
  if (record === undefined) throw new Error("no record cobra3-trader");
  const scanClass: ScanClass = "CLASS_NEUTRAL";
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass,
      position: add(twin.layout.station.position, vec(-3_000, 0, 0)),
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai: null,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: 0,
      role: "trader",
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  return result.entity;
}

/** The player's laser on the station. */
function playerLaser(twin: AiWorldTwin): HitRecord {
  return laser(twin, PLAYER_ID, MAIN_STATION_ID);
}

/** A laser record from `source` on `target`. */
function laser(
  twin: AiWorldTwin,
  source: EntityId,
  target: EntityId,
): HitRecord {
  const from: Vec3 =
    source === PLAYER_ID
      ? twin.state.position
      : (twin.world.store.get(source)?.position ?? twin.state.position);
  return {
    kind: "laser",
    target,
    source,
    amount: 1,
    sourcePosition: { ...from },
  };
}

/** Resolve `records` as the tick's ledger, with no shot, as `stepSim` would. */
function resolveHits(
  twin: AiWorldTwin,
  records: readonly HitRecord[],
  options: StepOptions = twin.options,
): SimEvent[] {
  return resolveShots(
    twin.world,
    true,
    twin.state,
    twin.combat,
    [],
    undefined,
    DT,
    twin.layout,
    undefined,
    undefined,
    records,
    npcStepFactsFor(options, twin.combat),
  );
}
