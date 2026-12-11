// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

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

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import { setDockInstruction } from "../../../src/sim/ai/priority/state.js";
import { TICKS_PER_SECOND, wakeTickAfter } from "../../../src/sim/ai/time.js";
import type { HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  add,
  identity,
  quatFromUnitVectors,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import type { StationLaunchFacts } from "../../../src/sim/npc/stats.js";
import { DT } from "../../../src/sim/time.js";
import { dockingPortOf, isCaptured } from "../../../src/sim/world/departure.js";
import type { DockingPort } from "../../../src/sim/world/departure.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  MAX_ENTITIES,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "../../../src/sim/world/ids.js";
import { REPOPULATION_ENTITY_LIMIT } from "../../../src/sim/world/limits.js";
import { roleExists } from "../../../src/sim/world/population/kit.js";
import { STATION_PATROL_ROLE } from "../../../src/sim/world/population/police.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import {
  queueDefender,
  queuePatrol,
  queuePolice,
  releasePending,
} from "../../../src/sim/world/station-launch.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { EntityId, ScanClass } from "../../../src/sim/world/ids.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import {
  commitWorld,
  killEntity,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { StationPending, World } from "../../../src/sim/world/world.js";
import { aiWorldTwin, treeOf } from "../../helpers/ai-world.js";
import {
  laveDockGeometry,
  placeShipInPortFrame,
} from "../../helpers/dock-pose.js";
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

    // Act: 30 s, long enough for a second launch once the first ship has
    // left the cone (Oolite: 8 to 17 s between most launches, 25-02).
    stepTicks(twin, 30 * TICKS_PER_SECOND);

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

    // Act: to the first launch, 6 s after the decision.
    const ship = stepToLaunch(twin);

    // Assert
    const view = stepView(
      twin.world,
      twin.state,
      twin.layout,
      undefined,
      undefined,
    );
    expect(ship.groupId).toBe(STATION_GROUP_ID);
    expect(view.groupLeader(ship.groupId)).toBe(MAIN_STATION_ID);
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

    // Act
    const ship = stepToLaunch(twin);

    // Assert
    expect(ship.nav.targetId).toBe(NO_ENTITY);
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

    // Act
    stepThroughEvaluation(twin);
    const ship = stepToLaunch(twin);

    // Assert
    expect(ship.role).toBe("defense_ship");
    expect(ship.ownerId).toBe(MAIN_STATION_ID);
    expect(ship.groupId).toBe(STATION_GROUP_ID);
    expect(ship.nav.targetId).toBe(PLAYER_ID);
  });
});

describe("the defence ships of a distress call (behaviourStationRespondToDistressCall, :3909-3944)", () => {
  it("should launch one at the first evaluation, one 20 s later, and no third: the calm evaluation after them launches the patrol", () => {
    // Arrange: a ship 20 km out calls for help against another next to it;
    // the station is green and evaluates on the next tick.
    const twin = stationTwin();
    const sender = addShipAt(twin, vec(20_000, 0, 0));
    const aggressor = addShipAt(twin, vec(20_000, 500, 0));
    twin.world.station.distress = {
      aggressor: aggressor.id,
      sender: sender.id,
      tick: twin.state.tick,
    };
    twin.world.station.wakeAt = twin.state.tick + 1;
    const start = twin.state.tick;
    const counted: number[] = [];

    // Act: 45 s, past the call's 30 s.
    for (let i = 0; i < 45 * TICKS_PER_SECOND; i += 1) {
      const before = twin.world.station.launched;
      twin.step();
      if (twin.world.station.launched > before) {
        counted.push(twin.state.tick - start);
      }
    }

    // Assert: the next evaluation is the first tick after 20 s
    // (`wakeTickAfter`); by the third the call has expired, and the station's
    // group holds no patrol.
    const second = wakeTickAfter(counted[0] ?? 0, 20);
    expect(counted.slice(1)).toEqual([second, wakeTickAfter(second, 20)]);
    const launched = twin.world.store.live.filter(
      ({ groupId }) => groupId === STATION_GROUP_ID,
    );
    expect(launched.map(({ role }) => role)).toEqual([
      "defense_ship",
      "defense_ship",
      STATION_PATROL_ROLE,
    ]);
  });
});

describe("the roles of a launch by tech level (StationEntity.m:1338, :1389)", () => {
  it.each([
    [9, ["police"]],
    [10, ["interceptor", "police"]],
    [13, ["interceptor"]],
  ] as const)(
    "should launch police at tech level %i as %j",
    (techlevel, roles) => {
      // Arrange
      const twin = stationTwin();
      const facts = launchFacts(twin, techlevel);

      // Act: one call per tick over 64 ticks, from an empty counter each time.
      const seen = new Set<string>();
      for (let tick = 0; tick < 64; tick += 1) {
        twin.world.station.launched = 0;
        delete twin.world.station.pending;
        queuePolice(twin.world, PLAYER_ID, facts, tick);
        for (const role of pendingRoles(twin.world)) seen.add(role);
      }

      // Assert
      expect([...seen].sort()).toEqual([...roles]);
    },
  );

  it.each([
    [5, ["police"]],
    [6, ["interceptor", "police"]],
    [13, ["interceptor"]],
  ] as const)(
    "should launch defence ships at tech level %i as %j",
    (techlevel, roles) => {
      // Arrange
      const twin = stationTwin();
      const facts = launchFacts(twin, techlevel);
      const view = viewOf(twin);

      // Act
      const seen = new Set<string>();
      for (let tick = 0; tick < 64; tick += 1) {
        twin.world.station.launched = 0;
        delete twin.world.station.pending;
        queueDefender(twin.world, view, PLAYER_ID, facts, tick);
        for (const role of pendingRoles(twin.world)) seen.add(role);
      }

      // Assert
      expect([...seen].sort()).toEqual([...roles]);
    },
  );

  it("should draw afresh after a role no record carries, so only that role's ships are missing (StationEntity.m:1329-1341)", () => {
    // Arrange: at tech level 10 three draws in four are police; the same
    // calls with every record carrying `interceptor` removed.
    const twin = stationTwin();
    const full = launchFacts(twin, 10);
    const records = full.records.filter(
      (record) => !roleExists([record], "interceptor"),
    );
    const lacking: StationLaunchFacts = { ...full, records };
    expect(roleExists(records, "police")).toBe(true);
    let missedFirst = 0;

    // Act and Assert: one call per tick over 64 ticks, from an empty queue.
    for (let tick = 0; tick < 64; tick += 1) {
      twin.world.station.launched = 0;
      delete twin.world.station.pending;
      queuePolice(twin.world, PLAYER_ID, full, tick);
      const withAll = pendingRoles(twin.world);
      twin.world.station.launched = 0;
      delete twin.world.station.pending;
      queuePolice(twin.world, PLAYER_ID, lacking, tick);
      const without = pendingRoles(twin.world);
      // The queue's last entry is the call's first draw.
      if (withAll.at(-1) === "interceptor" && without.length > 0) {
        missedFirst += 1;
      }
      expect(without).toEqual(withAll.filter((role) => role === "police"));
    }
    expect(missedFirst).toBeGreaterThan(0);
  });
});

describe("queueDefender's answers (StationEntity.m:1397-1403)", () => {
  it("should refuse at three ships out before it looks at the target", () => {
    // Arrange
    const twin = stationTwin();
    twin.world.station.launched = 3;

    // Act
    const answer = queueDefender(
      twin.world,
      viewOf(twin),
      NO_ENTITY,
      launchFacts(twin),
      0,
    );

    // Assert
    expect(answer).toBe("refused");
    expect(twin.world.station.pending).toBeUndefined();
  });

  it("should answer that the target is lost below the cap, and queue nothing", () => {
    // Arrange
    const twin = stationTwin();

    // Act
    const answer = queueDefender(
      twin.world,
      viewOf(twin),
      9_999,
      launchFacts(twin),
      0,
    );

    // Assert
    expect(answer).toBe("targetLost");
    expect(twin.world.station.launched).toBe(0);
  });
});

describe("releasePending (DockEntity.m:790-802, :1130-1145)", () => {
  it("should not lower the counter when a launched ship dies", () => {
    // Arrange: one police ship queued and launched.
    const twin = stationTwin();
    queuePolice(twin.world, PLAYER_ID, launchFacts(twin, 1), 0);
    const ship = releaseOne(twin);
    const launched = twin.world.station.launched;

    // Act
    if (ship !== undefined) killEntity(twin.world, ship.id);
    commitWorld(twin.world);

    // Assert
    expect(ship).toBeDefined();
    expect(twin.world.station.launched).toBe(launched);
    expect(launched).toBe(4);
  });

  it("should launch the last queued ship first", () => {
    // Arrange: a defence ship against the player, then police against a ship.
    const twin = stationTwin();
    const attacker = addAttacker(twin);
    const facts = launchFacts(twin);
    queueDefender(twin.world, viewOf(twin), PLAYER_ID, facts, 0);
    queuePolice(twin.world, attacker.id, facts, 0);
    const first = twin.world.station.pending?.[0];
    const firstTarget = first?.kind === "police" ? first.target : undefined;

    // Act
    const ship = releaseOne(twin);

    // Assert
    expect(firstTarget).toBe(attacker.id);
    expect(ship?.nav.targetId).toBe(attacker.id);
    expect(ship?.role).toBe("police");
  });

  it("should keep the entry and try again 2 s later when the world is full, with no spawn in between", () => {
    // Arrange: the store holds MAX_ENTITIES live ships.
    const twin = stationTwin();
    while (twin.world.store.live.length < MAX_ENTITIES) addAttacker(twin);
    queuePolice(twin.world, PLAYER_ID, launchFacts(twin), 0);
    const pending = twin.world.station.pending?.length;
    const launched = twin.world.station.launched;
    const tick = releaseTick(twin);

    // Act
    releasePending(
      twin.world,
      portOf(twin),
      twin.state,
      launchFacts(twin),
      tick,
      twin.options.repopulation,
    );
    const block = twin.world.station.launchBlockedUntil;
    const nextId = twin.world.store.nextId;
    for (let t = tick + 1; t < tick + 240; t += 1) {
      releasePending(
        twin.world,
        portOf(twin),
        twin.state,
        launchFacts(twin),
        t,
        twin.options.repopulation,
      );
    }

    // Assert
    expect(block).toBe(tick + 240);
    expect(twin.world.station.launchBlockedUntil).toBe(tick + 240);
    expect(twin.world.station.pending?.length).toBe(pending);
    expect(twin.world.store.nextId).toBe(nextId);
    expect(twin.world.station.launched).toBe(launched);
  });

  it("should drop and uncount a queued ship no record can build (StationEntity.m:1344-1356)", () => {
    // Arrange: four police ships queued, then released with no police record.
    const twin = stationTwin();
    const facts = launchFacts(twin, 1);
    queuePolice(twin.world, PLAYER_ID, facts, 0);
    const noPolice: StationLaunchFacts = {
      ...facts,
      records: facts.records.filter(
        (record) => !roleExists([record], "police"),
      ),
    };
    const nextId = twin.world.store.nextId;

    // Act
    releasePending(
      twin.world,
      portOf(twin),
      twin.state,
      noPolice,
      releaseTick(twin),
      twin.options.repopulation,
    );

    // Assert
    expect(pendingOf(twin.world)).toBe(3);
    expect(twin.world.station.launched).toBe(3);
    expect(twin.world.store.nextId).toBe(nextId);
  });

  it("should drop and uncount a queued ship the dock refuses to launch (no hull box; StationEntity.m:1416-1428)", () => {
    // Arrange: four police ships queued, then released through a port that
    // has no box for any hull (`noBox`).
    const twin = stationTwin();
    queuePolice(twin.world, PLAYER_ID, launchFacts(twin, 1), 0);
    const port: DockingPort = { ...portOf(twin), hulls: new Map() };
    const nextId = twin.world.store.nextId;

    // Act
    releasePending(
      twin.world,
      port,
      twin.state,
      launchFacts(twin),
      releaseTick(twin),
      twin.options.repopulation,
    );

    // Assert
    expect(pendingOf(twin.world)).toBe(3);
    expect(twin.world.station.launched).toBe(3);
    expect(twin.world.store.nextId).toBe(nextId);
  });

  it("should not lower the counter below 0 when it drops a ship", () => {
    // Arrange: one queued ship while the counter is already 0 (police that
    // the station never queued docked in between).
    const twin = stationTwin();
    queueDefender(twin.world, viewOf(twin), PLAYER_ID, launchFacts(twin), 0);
    twin.world.station.launched = 0;
    const port: DockingPort = { ...portOf(twin), hulls: new Map() };

    // Act
    releasePending(
      twin.world,
      port,
      twin.state,
      launchFacts(twin),
      releaseTick(twin),
      twin.options.repopulation,
    );

    // Assert
    expect(twin.world.station.pending).toBeUndefined();
    expect(twin.world.station.launched).toBe(0);
  });

  it("should queue police launches in front of 16 traffic entries, which count towards no bound", () => {
    // Arrange
    const twin = stationTwin();
    const traffic = trafficEntries(16);
    twin.world.station.pending = [...traffic];

    // Act
    const queued = queuePolice(twin.world, PLAYER_ID, launchFacts(twin, 1), 0);

    // Assert
    expect(queued).toBe(4);
    expect(pendingRoles(twin.world)).toEqual([
      "police",
      "police",
      "police",
      "police",
      ...traffic.map(() => "traffic"),
    ]);
    expect(twin.world.station.launched).toBe(4);
  });

  it("should take only as many police launches as the 8 slots of the police, defence and patrol entries leave, whatever the traffic", () => {
    // Arrange: 7 patrol entries among 16 traffic entries, nothing counted.
    const twin = stationTwin();
    const patrols = Array.from({ length: 7 }, () => ({
      kind: "patrol" as const,
      role: "police" as const,
    }));
    twin.world.station.pending = [...trafficEntries(16), ...patrols];

    // Act
    const queued = queuePolice(twin.world, PLAYER_ID, launchFacts(twin, 1), 0);

    // Assert
    expect(queued).toBe(1);
    expect(pendingOf(twin.world)).toBe(24);
  });

  it("should refuse a police launch when 8 patrol entries wait", () => {
    // Arrange
    const twin = stationTwin();
    twin.world.station.pending = Array.from({ length: 8 }, () => ({
      kind: "patrol" as const,
      role: "police" as const,
    }));

    // Act
    const queued = queuePolice(twin.world, PLAYER_ID, launchFacts(twin, 1), 0);

    // Assert
    expect(queued).toBe(0);
    expect(pendingOf(twin.world)).toBe(8);
  });

  it("should drop a released traffic entry without touching the counter or the store when the step carries no repopulation facts to rebuild it from", () => {
    // Arrange: a traffic entry in front of one queued police ship.
    const twin = stationTwin();
    queueDefender(twin.world, viewOf(twin), PLAYER_ID, launchFacts(twin), 0);
    const police = twin.world.station.pending?.[0];
    twin.world.station.pending = [
      { kind: "traffic", roll: 3, gate: 17, member: 0 },
      ...(twin.world.station.pending ?? []),
    ];
    const launched = twin.world.station.launched;
    const nextId = twin.world.store.nextId;

    // Act
    releasePending(
      twin.world,
      portOf(twin),
      twin.state,
      launchFacts(twin),
      releaseTick(twin),
      twin.options.repopulation,
    );

    // Assert
    expect(twin.world.station.pending).toEqual([police]);
    expect(twin.world.station.launched).toBe(launched);
    expect(launched).toBe(1);
    expect(twin.world.store.nextId).toBe(nextId);
  });

  it.each(["police", "interceptor"] as const)(
    "should launch a patrol entry as a station patrol on a hull of its role %s, already counted (launchPatrol, StationEntity.m:1695-1705)",
    (role) => {
      // Arrange: a patrol entry alone, counted when it was queued.
      const twin = stationTwin();
      twin.world.station.pending = [{ kind: "patrol", role }];
      twin.world.station.launched = 1;

      // Act
      const ship = releaseOne(twin);

      // Assert
      if (ship === undefined) throw new Error("no ship launched");
      const record = launchFacts(twin).records.find(
        ({ key }) => key === ship.specKey,
      );
      if (record === undefined) throw new Error(`no record ${ship.specKey}`);
      expect(roleExists([record], role)).toBe(true);
      expect(ship.role).toBe(STATION_PATROL_ROLE);
      expect(ship.scanClass).toBe("CLASS_POLICE");
      expect(ship.groupId).toBe(STATION_GROUP_ID);
      expect(ship.ownerId).toBe(NO_ENTITY);
      expect(ship.bounty).toBe(0);
      expect(ship.nav.targetId).toBe(NO_ENTITY);
      expect(treeOf(ship)).toBe("police-station-patrol");
      expect(twin.world.station.pending).toBeUndefined();
      expect(twin.world.station.launched).toBe(1);
    },
  );

  it("should drop and uncount a patrol entry no record can build", () => {
    // Arrange
    const twin = stationTwin();
    twin.world.station.pending = [{ kind: "patrol", role: "police" }];
    twin.world.station.launched = 1;

    // Act
    releasePending(
      twin.world,
      portOf(twin),
      twin.state,
      withoutPolice(launchFacts(twin)),
      releaseTick(twin),
      twin.options.repopulation,
    );

    // Assert
    expect(twin.world.station.pending).toBeUndefined();
    expect(twin.world.station.launched).toBe(0);
  });

  it("should replay a queue from a snapshot to the same hash", () => {
    // Arrange: eight ships queued, then the world copied through its snapshot.
    const twin = stationTwin();
    for (let hit = 0; hit < 3; hit += 1) {
      resolveHits(twin, [playerLaser(twin)]);
    }
    const copy = restoreWorld(snapshotWorld(twin.world));
    const facts = npcStepFactsFor(twin.options, twin.combat);
    const player = structuredClone(twin.state);

    // Act: 8 s, past the decision's 6 s block, so a ship is out.
    for (let i = 0; i < 8 * TICKS_PER_SECOND; i += 1) {
      player.tick += 1;
      stepWorld(twin.world, player, twin.layout, DT, undefined, facts);
      stepWorld(copy, player, twin.layout, DT, undefined, facts);
    }

    // Assert
    expect(twin.world.store.live.length).toBeGreaterThan(0);
    expect(hashWorld(player, copy)).toBe(hashWorld(player, twin.world));
  });
});

describe("the patrol launch of a calm station (launchPatrol, StationEntity.m:1665-1712)", () => {
  it("should queue one patrol at the back of the queue and count it", () => {
    // Arrange
    const twin = emptyDockTwin();
    const traffic = trafficEntries(2);
    twin.world.station.pending = [...traffic];

    // Act
    const queued = queuePatrol(twin.world, launchFacts(twin, 1), 0);

    // Assert
    expect(queued).toBe(true);
    expect(twin.world.station.pending).toEqual([
      ...traffic,
      { kind: "patrol", role: "police" },
    ]);
    expect(twin.world.station.launched).toBe(1);
  });

  it("should draw its hull as (Ranrot() & 7) + 6 <= techlevel gives it", () => {
    // Arrange: the lowest tech level at which the draw of a tick gives an
    // interceptor is that draw's `(draw & 7) + 6`.
    const twin = emptyDockTwin();
    const roleAt = (techlevel: number, tick: number): string => {
      clearDock(twin);
      queuePatrol(twin.world, launchFacts(twin, techlevel), tick);
      return pendingRoles(twin.world).join();
    };
    const lowest = new Map<number, number>();

    // Act and Assert
    for (let tick = 0; tick < 256; tick += 1) {
      const roles = Array.from({ length: 15 }, (_, techlevel) =>
        roleAt(techlevel, tick),
      );
      const first = roles.indexOf("interceptor");
      expect(roles).toEqual(
        roles.map((_, level) => (level < first ? "police" : "interceptor")),
      );
      lowest.set(first, (lowest.get(first) ?? 0) + 1);
    }

    // The eight values of `draw & 7`, none rarer than half its even share.
    expect([...lowest.keys()].sort((a, b) => a - b)).toEqual([
      6, 7, 8, 9, 10, 11, 12, 13,
    ]);
    expect(Math.min(...lowest.values())).toBeGreaterThanOrEqual(16);
  });

  it("should queue none while a patrol waits", () => {
    // Arrange
    const twin = emptyDockTwin();
    const facts = launchFacts(twin);

    // Act
    const answers = [0, 1].map((tick) => queuePatrol(twin.world, facts, tick));

    // Assert
    expect(answers).toEqual([true, false]);
    expect(pendingOf(twin.world)).toBe(1);
    expect(twin.world.station.launched).toBe(1);
  });

  it("should queue none while a ship of the station's group has the patrol role, and one once it is dead", () => {
    // Arrange
    const twin = emptyDockTwin();
    const facts = launchFacts(twin);
    const patrol = addShipAt(twin, vec(0, 8_000, 0));
    patrol.role = STATION_PATROL_ROLE;
    patrol.groupId = STATION_GROUP_ID;

    // Act
    const living = queuePatrol(twin.world, facts, 0);
    killEntity(twin.world, patrol.id);
    const dead = queuePatrol(twin.world, facts, 0);

    // Assert
    expect([living, dead]).toEqual([false, true]);
  });

  it.each([
    ["a patrol-role ship of another group", STATION_PATROL_ROLE, 4_242],
    ["another ship of the station's group", "police", STATION_GROUP_ID],
  ] as const)("should queue one beside %s", (_name, role, groupId) => {
    // Arrange
    const twin = emptyDockTwin();
    const ship = addShipAt(twin, vec(0, 8_000, 0));
    ship.role = role;
    ship.groupId = groupId;

    // Act and Assert
    expect(queuePatrol(twin.world, launchFacts(twin), 0)).toBe(true);
  });

  it.each([
    [7, true],
    [8, false],
  ] as const)(
    "should answer, with %i ships out, whether it queued one: %s",
    (launched, queued) => {
      // Arrange
      const twin = emptyDockTwin();
      twin.world.station.launched = launched;

      // Act and Assert
      expect(queuePatrol(twin.world, launchFacts(twin), 0)).toBe(queued);
      expect(twin.world.station.launched).toBe(8);
    },
  );

  it("should queue none while eight police entries wait, though docked police lowered the counter, and one once an entry has left", () => {
    // Arrange: eight police ships queued, five launched earlier have docked.
    const twin = emptyDockTwin();
    const facts = launchFacts(twin, 1);
    queuePolice(twin.world, PLAYER_ID, facts, 0);
    queuePolice(twin.world, PLAYER_ID, facts, 0);
    twin.world.station.launched = 3;
    twin.world.station.pending = [
      ...(twin.world.station.pending ?? []),
      ...trafficEntries(16),
    ];

    // Act
    const full = queuePatrol(twin.world, facts, 0);
    const counted = twin.world.station.launched;
    releaseOne(twin);
    const afterRelease = queuePatrol(twin.world, facts, 0);

    // Assert
    expect([full, counted]).toEqual([false, 3]);
    expect(afterRelease).toBe(true);
  });

  it("should queue none at the entity ceiling, and one with room for one ship more (D-01)", () => {
    // Arrange
    const twin = emptyDockTwin();
    const facts = launchFacts(twin);
    while (twin.world.store.live.length < REPOPULATION_ENTITY_LIMIT) {
      addAttacker(twin);
    }

    // Act
    const full = queuePatrol(twin.world, facts, 0);
    const counted = twin.world.station.launched;
    const [first] = twin.world.store.live;
    if (first !== undefined) killEntity(twin.world, first.id);
    commitWorld(twin.world);
    const room = queuePatrol(twin.world, facts, 0);

    // Assert
    expect([full, counted]).toEqual([false, 0]);
    expect(room).toBe(true);
  });

  it("should queue none when no record carries the drawn role", () => {
    // Arrange: at tech level 1 every draw is police.
    const twin = emptyDockTwin();

    // Act
    const queued = queuePatrol(
      twin.world,
      withoutPolice(launchFacts(twin, 1)),
      0,
    );

    // Assert
    expect(queued).toBe(false);
    expect(twin.world.station.launched).toBe(0);
  });

  it("should leave a docking as it is and not hold the next launch back", () => {
    // Arrange
    const twin = emptyDockTwin();
    addDockingShip(twin, true);
    const block = twin.world.station.launchBlockedUntil;

    // Act
    const queued = queuePatrol(twin.world, launchFacts(twin), twin.state.tick);

    // Assert
    expect(queued).toBe(true);
    expect(withdrawals(twin.world)).toEqual([]);
    expect(twin.world.station.launchBlockedUntil).toBe(block);
  });

  it("should let one patrol out when its entry waited behind 16 traffic entries past two calm evaluations", () => {
    // Arrange: the dock holds every launch back for 130 s.
    const twin = emptyDockTwin();
    twin.world.station.pending = trafficEntries(16);
    twin.world.station.wakeAt = twin.state.tick + 1;
    twin.world.station.launchBlockedUntil =
      twin.state.tick + 130 * TICKS_PER_SECOND;
    const patrolEntries = (): number =>
      pendingRoles(twin.world).filter((role) => role !== "traffic").length;

    // Act: the evaluation that queues it, then two more.
    twin.step();
    const atFirst = patrolEntries();
    stepTicks(twin, 125 * TICKS_PER_SECOND);
    const atThird = patrolEntries();
    const launched = twin.world.station.launched;
    stepTicks(twin, 60 * TICKS_PER_SECOND);

    // Assert
    expect([atFirst, atThird, launched]).toEqual([1, 1, 1]);
    expect(
      twin.world.store.live.filter(({ role }) => role === STATION_PATROL_ROLE),
    ).toHaveLength(1);
    expect(twin.world.station.pending).toBeUndefined();
    expect(twin.world.station.launched).toBe(1);
  });

  it("should try again at its next calm evaluation, 60 s later, after a refusal", () => {
    // Arrange: eight ships are out at the first evaluation.
    const twin = emptyDockTwin();
    twin.world.station.launched = 8;
    twin.world.station.wakeAt = twin.state.tick + 1;

    // Act
    twin.step();
    const evaluated = twin.state.tick;
    twin.world.station.launched = 0;
    let queuedAt: number | undefined;
    for (let i = 0; i < 61 * TICKS_PER_SECOND; i += 1) {
      twin.step();
      if (twin.world.station.launched > 0) queuedAt ??= twin.state.tick;
    }

    // Assert
    expect(queuedAt).toBe(wakeTickAfter(evaluated, 60));
  });

  it.each(["red", "yellow with a distress call"] as const)(
    "should queue none at %s: that evaluation is not the calm entry's",
    (alert) => {
      // Arrange
      const twin = emptyDockTwin();
      const station = twin.world.station;
      const attacker = addAttacker(twin);
      const sender = addShipAt(twin, vec(0, 2_000, 0));
      if (alert === "red") {
        station.alert = 3;
        station.target = attacker.id;
      } else {
        station.alert = 2;
        station.distress = {
          aggressor: attacker.id,
          sender: sender.id,
          tick: twin.state.tick,
        };
      }
      station.wakeAt = twin.state.tick + 1;

      // Act
      twin.step();

      // Assert: the evaluation ran, for its own launch.
      expect((station.pending ?? []).map(({ kind }) => kind)).toEqual([
        "defence",
      ]);
    },
  );
});

describe("the counter at a docking (addShipToStationCount:, StationEntity.m:1066-1083)", () => {
  it("should lower the counter by one when a police ship that is no escort docks", () => {
    // Arrange
    const twin = stationTwin();
    twin.world.station.launched = 2;
    const ship = addShipInSlot(twin, "viper", "CLASS_POLICE", "police");

    // Act
    twin.step();

    // Assert
    expect(twin.world.store.get(ship.id)).toBeUndefined();
    expect(twin.world.station.launched).toBe(1);
  });

  it("should lower the counter by one when a defence ship docks, whatever its scan class", () => {
    // Arrange
    const twin = stationTwin();
    twin.world.station.launched = 2;
    const ship = addShipInSlot(
      twin,
      "cobra3-trader",
      "CLASS_NEUTRAL",
      "defense_ship",
    );

    // Act
    twin.step();

    // Assert
    expect(twin.world.store.get(ship.id)).toBeUndefined();
    expect(twin.world.station.launched).toBe(1);
  });

  it.each([
    ["a police escort", "viper", "CLASS_POLICE", "escort"],
    ["a trader", "cobra3-trader", "CLASS_NEUTRAL", "trader"],
  ] as const)(
    "should keep the counter when %s docks",
    (_name, key, scanClass, role) => {
      // Arrange
      const twin = stationTwin();
      twin.world.station.launched = 2;
      const ship = addShipInSlot(twin, key, scanClass, role);

      // Act
      twin.step();

      // Assert
      expect(twin.world.store.get(ship.id)).toBeUndefined();
      expect(twin.world.station.launched).toBe(2);
    },
  );

  it("should never lower the counter below 0", () => {
    // Arrange
    const twin = stationTwin();
    addShipInSlot(twin, "viper", "CLASS_POLICE", "police");

    // Act
    twin.step();

    // Assert
    expect(twin.world.station.launched).toBe(0);
  });
});

describe("the dockings a launch decision aborts (abortAllDockings, DockEntity.m:89-127)", () => {
  it("should withdraw the clearance of every ship holding docking instructions, once each, in ascending id", () => {
    // Arrange: two ships hold instructions, one does not.
    const twin = stationTwin();
    const first = addDockingShip(twin, true);
    addDockingShip(twin, false);
    const second = addDockingShip(twin, true);

    // Act
    queuePolice(twin.world, PLAYER_ID, launchFacts(twin), twin.state.tick);

    // Assert
    expect(withdrawals(twin.world)).toEqual([first.id, second.id]);
  });

  it("should withdraw them at the police cap, with or without a target, though no ship is queued", () => {
    // Arrange
    const twin = stationTwin();
    const ship = addDockingShip(twin, true);
    twin.world.station.launched = 8;

    // Act
    queuePolice(twin.world, NO_ENTITY, launchFacts(twin), twin.state.tick);

    // Assert
    expect(twin.world.station.pending).toBeUndefined();
    expect(withdrawals(twin.world)).toEqual([ship.id]);
  });

  it("should withdraw them when a defence ship is queued, and not when it is refused", () => {
    // Arrange
    const twin = stationTwin();
    const ship = addDockingShip(twin, true);
    twin.world.station.launched = 3;
    const view = viewOf(twin);
    const facts = launchFacts(twin);

    // Act
    const refused = queueDefender(twin.world, view, PLAYER_ID, facts, 0);
    const afterRefusal = withdrawals(twin.world);
    twin.world.station.launched = 0;
    const queued = queueDefender(twin.world, view, PLAYER_ID, facts, 0);

    // Assert
    expect([refused, queued]).toEqual(["refused", "queued"]);
    expect(afterRefusal).toEqual([]);
    expect(withdrawals(twin.world)).toEqual([ship.id]);
  });

  it("should not withdraw them when the defence ship's target is lost", () => {
    // Arrange
    const twin = stationTwin();
    addDockingShip(twin, true);

    // Act
    queueDefender(twin.world, viewOf(twin), 9_999, launchFacts(twin), 0);

    // Assert
    expect(withdrawals(twin.world)).toEqual([]);
  });

  it("should hold the first launch until 6 s after the decision (DockEntity.m:126)", () => {
    // Arrange
    const twin = stationTwin();
    const tick = twin.state.tick;

    // Act
    queuePolice(twin.world, PLAYER_ID, launchFacts(twin), tick);

    // Assert
    expect(twin.world.station.launchBlockedUntil).toBe(
      tick + LAUNCH_DELAY_TICKS,
    );
  });
});

describe("the counter over a fight (defenders_launched)", () => {
  it(
    "should equal the ships queued minus the ships docked at every tick of 10 minutes",
    { timeout: 120_000 },
    () => {
      // Arrange: an attacker hits the station twice, so the police go after it.
      const twin = stationTwin();
      const attacker = addAttacker(twin);
      resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);
      resolveHits(twin, [laser(twin, attacker.id, MAIN_STATION_ID)]);
      const out = new Set<EntityId>();
      let launched = 0;
      let docked = 0;
      const drift: string[] = [];

      // Act: 10 minutes, every tick.
      for (let i = 0; i < 600 * TICKS_PER_SECOND; i += 1) {
        const events = twin.step();
        const destroyed = new Set(
          events.flatMap((event) =>
            event.kind === "shipDestroyed" ? [event.id] : [],
          ),
        );
        for (const id of [...out]) {
          if (twin.world.store.get(id) !== undefined) continue;
          out.delete(id);
          if (!destroyed.has(id)) docked += 1;
        }
        for (const entity of twin.world.store.live) {
          if (out.has(entity.id) || entity.spawnTick !== twin.state.tick) {
            continue;
          }
          if (
            entity.role === "police" ||
            entity.role === "defense_ship" ||
            entity.role === STATION_PATROL_ROLE
          ) {
            out.add(entity.id);
            launched += 1;
          }
        }
        const queued = launched + pendingOf(twin.world);
        if (twin.world.station.launched !== queued - docked) {
          drift.push(
            `tick ${String(twin.state.tick)}: ${String(twin.world.station.launched)} != ${String(queued)} - ${String(docked)}`,
          );
        }
      }

      // Assert
      expect(drift.slice(0, 3)).toEqual([]);
      expect(launched).toBeGreaterThan(0);
      expect(docked).toBeGreaterThan(0);
    },
  );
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

/** The twin with nothing queued, counted or due: the start's patrol is cleared. */
function emptyDockTwin(): AiWorldTwin {
  const twin = stationTwin();
  clearDock(twin);
  delete twin.world.station.wakeAt;
  return twin;
}

/** Empty the twin's launch queue and its counter. */
function clearDock(twin: AiWorldTwin): void {
  delete twin.world.station.pending;
  twin.world.station.launched = 0;
}

/** `facts` without the records that carry the role `police`. */
function withoutPolice(facts: StationLaunchFacts): StationLaunchFacts {
  return {
    ...facts,
    records: facts.records.filter((record) => !roleExists([record], "police")),
  };
}

/** The twin's launch facts, at `techlevel` when given. */
function launchFacts(
  twin: AiWorldTwin,
  techlevel?: number,
): StationLaunchFacts {
  const facts = twin.options.stationLaunch;
  if (facts === undefined) throw new Error("the twin has no launch facts");
  return techlevel === undefined ? facts : { ...facts, techlevel };
}

/** The twin's world view as the step builds it. */
function viewOf(twin: AiWorldTwin): ReturnType<typeof stepView> {
  return stepView(twin.world, twin.state, twin.layout, undefined, undefined);
}

/** The twin's docking port as the step builds it. */
function portOf(twin: AiWorldTwin): DockingPort {
  const port = dockingPortOf(
    twin.layout,
    twin.state.stationAngle,
    npcStepFactsFor(twin.options, twin.combat),
  );
  if (port === undefined) throw new Error("the twin has no port");
  return port;
}

/** Release the queue's first ship once the launch block allows it; the ship it launched. */
function releaseOne(twin: AiWorldTwin): Entity | undefined {
  const before = new Set(twin.world.store.live.map((entity) => entity.id));
  releasePending(
    twin.world,
    portOf(twin),
    twin.state,
    launchFacts(twin),
    releaseTick(twin),
    twin.options.repopulation,
  );
  return twin.world.store.live.find((entity) => !before.has(entity.id));
}

/** The first tick at or after the twin's at which the launch block lets a ship out. */
function releaseTick(twin: AiWorldTwin): number {
  return Math.max(twin.state.tick, twin.world.station.launchBlockedUntil ?? 0);
}

/** The number of queued launches. */
function pendingOf(world: World): number {
  return world.station.pending?.length ?? 0;
}

/** Step the twin idle `ticks` times. */
function stepTicks(twin: AiWorldTwin, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) twin.step();
}

/**
 * Step the twin idle until a ship appears, at most 30 s; the ship. Each
 * queued defence ship moves the launch block 6 s ahead again
 * (`abortAllDockings`), so the first launch can come well after the first
 * decision.
 */
function stepToLaunch(twin: AiWorldTwin): Entity {
  const before = new Set(twin.world.store.live.map((entity) => entity.id));
  for (let i = 0; i < 30 * TICKS_PER_SECOND; i += 1) {
    twin.step();
    const ship = twin.world.store.live.find((entity) => !before.has(entity.id));
    if (ship !== undefined) return ship;
  }
  throw new Error("no ship launched within 30 s");
}

/** Step the twin idle until the station's next evaluation has run. */
function stepThroughEvaluation(twin: AiWorldTwin): void {
  const wake = twin.world.station.wakeAt;
  if (wake === undefined) throw new Error("the station has no evaluation due");
  while (twin.state.tick <= wake) twin.step();
}

/** The step options without the launch facts (traffic or the AI off). */
function withoutLaunchFacts(options: StepOptions): StepOptions {
  const rest = { ...options };
  delete rest.stationLaunch;
  return rest;
}

/** `count` queued traffic launches of one gate, numbered by member. */
function trafficEntries(count: number): StationPending[] {
  return Array.from({ length: count }, (_, member) => ({
    kind: "traffic",
    roll: 3,
    gate: 17,
    member,
  }));
}

/** The roles of the queued launches, first to last. */
function pendingRoles(world: World): string[] {
  return (world.station.pending ?? []).map((entry) =>
    entry.kind === "traffic" ? entry.kind : entry.role,
  );
}

/** An inert ship 3 km from the station that attacks it, with no AI. */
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
  // It attacks the station, so its hits are no stray fire.
  result.entity.nav.targetId = MAIN_STATION_ID;
  result.entity.nav.behaviour = "ATTACK_TARGET";
  return result.entity;
}

/** An inert ship with no AI at `offset` from the station. */
function addShipAt(twin: AiWorldTwin, offset: Vec3): Entity {
  const ship = addAttacker(twin);
  ship.position = add(twin.layout.station.position, offset);
  ship.nav.targetId = NO_ENTITY;
  ship.nav.behaviour = "IDLE";
  return ship;
}

/** A ship of `key`, inert, 90 % or more inside the slot, so the step's pull-in takes it. */
function addShipInSlot(
  twin: AiWorldTwin,
  key: string,
  scanClass: ScanClass,
  role: string,
): Entity {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined) throw new Error(`no record ${key}`);
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass,
      position: twin.layout.station.position,
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      ai: null,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: 0,
      role,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`the ship was refused: ${result.reason}`);
  const ship = result.entity;
  const port = portOf(twin);
  for (let nose = 0; nose <= 400; nose += 5) {
    const pose = placeShipInPortFrame(twin.layout, laveDockGeometry(), {
      nosePastPlane: nose,
      stationAngle: twin.state.stationAngle,
    });
    ship.position = pose.position;
    ship.orientation = pose.orientation;
    // Past the capture plane with a margin, so the station's turn in the
    // step does not move the ship out of it.
    if (isCaptured(port, ship) && nose >= 40) {
      const deeper = placeShipInPortFrame(twin.layout, laveDockGeometry(), {
        nosePastPlane: nose + 20,
        stationAngle: twin.state.stationAngle,
      });
      ship.position = deeper.position;
      ship.orientation = deeper.orientation;
      return ship;
    }
  }
  throw new Error(`no pose in the slot captures ${key}`);
}

/** A trader far out, with a priority AI, holding docking instructions when `holding`. */
function addDockingShip(twin: AiWorldTwin, holding: boolean): Entity {
  const ship = addShipAt(twin, vec(0, 8_000, 0));
  ship.ai = createPriorityAi("trader", twin.state.tick);
  if (holding) {
    setDockInstruction(ship.ai, {
      stage: 9,
      matchRotation: 1,
      speed: 96,
      range: 24,
    });
  }
  return ship;
}

/** The ships `stationWithdrewDockingClearance` is queued for, in queue order. */
function withdrawals(world: World): EntityId[] {
  return world.aiQueue
    .filter((event) => event.name === "stationWithdrewDockingClearance")
    .map((event) => event.to);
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
