// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The traffic acceptance run's rules fail on planted faults (plan 26-15,
 * T-26-23): each case copies a sampled step of real traffic, plants one fault
 * in the copy and expects that rule alone to fail. No case here is one of the
 * run's own, and no acceptance seed is run: the short run below flies over
 * Lave.
 */

import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it } from "vitest";

import { setDockInstruction } from "../../src/sim/ai/priority/state.js";
import { MAX_AI_TICK } from "../../src/sim/ai/time.js";
import { vec } from "../../src/sim/math.js";
import type { Entity } from "../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "../../src/sim/world/ids.js";
import { REPOPULATION_ENTITY_LIMIT } from "../../src/sim/world/limits.js";
import trafficConfig from "../../vitest.acceptance-traffic.config.js";
import { aiWorldTwin } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import { forced } from "../helpers/repop-fire.js";
import {
  IDLE_WINDOW_TICKS,
  MAX_LIVE_ENTITIES,
  THINK_FLOOR_MIN_LIFE_TICKS,
} from "./thresholds-traffic.js";
import {
  floorBreaches,
  floorTotals,
  occupiedRoom,
  runTrafficSeed,
  sampleTrafficStep,
  seedBreaches,
  seedName,
  TrafficObserver,
} from "./traffic-run.js";
import type {
  EntitySample,
  SeedReport,
  ShipSample,
  TrafficStep,
} from "./traffic-run.js";

/** A run of a populated system takes seconds, more beside the full suite. */
const RUN_TIMEOUT_MS = 120_000;

describe("the traffic config", () => {
  it("should run the traffic spec alone", () => {
    // Arrange
    const directory = dirname(fileURLToPath(import.meta.url));

    // Act
    const specs = readdirSync(directory).filter((name) =>
      name.endsWith(".traffic.ts"),
    );

    // Assert
    expect(specs).toEqual(["traffic.traffic.ts"]);
    expect(trafficConfig.test?.include).toEqual([
      "tests/acceptance/**/*.traffic.ts",
    ]);
  });
});

describe("TrafficObserver", () => {
  let healthy: TrafficStep;
  let trader: EntitySample;

  beforeEach(() => {
    healthy = healthyStep();
    trader = idleShipOf(healthy);
  }, RUN_TIMEOUT_MS);

  it("should pass a step of real traffic", () => {
    // Assert
    expect(failedRules(healthy)).toBe("");
    expect(
      healthy.entities.filter(({ ship }) => ship?.ai != null).length,
    ).toBeGreaterThan(10);
  });

  it.each(["think", "event", "idleFallback"] as const)(
    "should fail R1 on an AI fault at %s",
    (site) => {
      // Arrange
      const faulted: TrafficStep = {
        ...healthy,
        events: [{ kind: "aiFaulted", id: trader.id, site }],
      };

      // Act + Assert
      expect(failedRules(faulted)).toBe("R1");
    },
  );

  it("should fail R2 on a dropped AI event", () => {
    expect(failedRules({ ...healthy, aiDropped: 1 })).toBe("R2");
  });

  it("should fail R2 on a repaired entity", () => {
    expect(failedRules(withEntity({ ...trader, repairs: 1 }))).toBe("R2");
  });

  it.each([
    ["position", { position: vec(0, Infinity, 0) }],
    ["velocity", { velocity: vec(NaN, 0, 0) }],
    ["orientation", { orientation: { w: 1, x: 0, y: 0, z: NaN } }],
  ])("should fail R3 on a %s that is not finite", (_name, fault) => {
    expect(failedRules(withEntity({ ...trader, ...fault }))).toBe("R3");
  });

  it.each([
    ["cancelled", () => ({ wakeTick: 0, nextThinkTick: MAX_AI_TICK })],
    [
      "past",
      (tick: number) => ({ wakeTick: tick - 1, nextThinkTick: MAX_AI_TICK }),
    ],
  ])("should fail R4 on a ship whose wake is %s", (_name, wake) => {
    expect(failedRules(withWake(wake(healthy.tick)))).toBe("R4");
  });

  it("should pass a landing ship with its wake cancelled", () => {
    expect(failedRules(withWake(CANCELLED, { landing: true }))).toBe("");
  });

  it("should pass a ship in its launch pause and fail R4 at the launch's end", () => {
    // Act
    const paused = failedRules(
      withWake(CANCELLED, { launchEnd: healthy.tick + 1 }),
    );
    const ended = failedRules(withWake(CANCELLED, { launchEnd: healthy.tick }));

    // Assert
    expect(paused).toBe("");
    expect(ended).toBe("R4");
  });

  it.each([
    ["a target", { targetId: 999 }],
    ["a leader", { leaderId: 999 }],
  ])(
    "should pass a ship with %s idle for the window and fail R5 one step later",
    (_name, cause) => {
      // Arrange
      const step = withOnly(trader, { ...IDLE, ...cause });

      // Act
      const window = failedRules(
        ...Array<TrafficStep>(IDLE_WINDOW_TICKS).fill(step),
      );
      const longer = failedRules(
        ...Array<TrafficStep>(IDLE_WINDOW_TICKS + 1).fill(step),
      );

      // Assert
      expect(window).toBe("");
      expect(longer).toBe("R5");
    },
  );

  it.each([
    [
      "itself for a target and a leader",
      (id: number) => ({ targetId: id, leaderId: id }),
    ],
    ["a launch to finish", () => ({ targetId: 999, launchEnd: MAX_AI_TICK })],
    ["docking instructions", () => ({ targetId: 999, docking: true })],
    ["a landing to finish", () => ({ targetId: 999, landing: true })],
  ])("should pass a ship idle past the window with %s", (_name, cause) => {
    // Arrange
    const step = withOnly(trader, { ...IDLE, ...cause(trader.id) });

    // Act + Assert
    expect(
      failedRules(...Array<TrafficStep>(IDLE_WINDOW_TICKS + 1).fill(step)),
    ).toBe("");
  });

  it("should count an idle window from the ship's last busy step", () => {
    // Arrange
    const idle = withOnly(trader, { ...IDLE, targetId: 999 });
    const busy = withOnly(trader, { behaviour: "FLY_TO_DESTINATION" });

    // Act
    const failed = failedRules(
      ...Array<TrafficStep>(IDLE_WINDOW_TICKS).fill(idle),
      busy,
      ...Array<TrafficStep>(IDLE_WINDOW_TICKS).fill(idle),
    );

    // Assert
    expect(failed).toBe("");
  });

  it("should pass a full world and fail R6 one entity over it", () => {
    // Arrange
    const entities = Array<EntitySample>(MAX_LIVE_ENTITIES).fill(trader);

    // Act
    const full = failedRules({ ...healthy, entities });
    const over = failedRules({ ...healthy, entities: [...entities, trader] });

    // Assert
    expect(full).toBe("");
    expect(over).toBe("R6");
  });

  it("should pass a group that fills the room and fail R7 on one ship more", () => {
    // Arrange
    const admitted = (ships: number): TrafficStep => ({
      ...healthy,
      admissions: [
        {
          gate: 0,
          place: "wormhole",
          ships,
          occupied: REPOPULATION_ENTITY_LIMIT - 3,
        },
      ],
    });

    // Act + Assert
    expect(failedRules(admitted(3))).toBe("");
    expect(failedRules(admitted(4))).toBe("R7");
  });

  it("should fail R8 on two runs that end differently", () => {
    // Arrange
    const observer = new TrafficObserver();

    // Act
    observer.judgeHashes("aaaaaaaa", "bbbbbbbb");

    // Assert
    expect(rulesOf(observer)).toBe("R8");
  });

  it.each([
    ["targets", { targetId: PLAYER_ID }],
    ["defends itself against", { defendsAgainstPlayer: true }],
  ])("should fail a run in which a ship %s the player", (_name, fault) => {
    expect(failedRules(withOnly(trader, fault))).toBe("player");
  });

  it("should fail a run in which the player is hit", () => {
    // Arrange
    const hit: TrafficStep = {
      ...healthy,
      events: [
        {
          kind: "shipHit",
          target: PLAYER_ID,
          source: trader.id,
          amount: 1,
          shield: true,
        },
      ],
    };

    // Act + Assert
    expect(failedRules(hit)).toBe("player");
  });

  it("should fail a run in which the player is lost", () => {
    // Arrange
    const observer = new TrafficObserver();

    // Act
    observer.playerLost(7, "dead");

    // Assert
    expect(rulesOf(observer)).toBe("player");
  });

  it("should report no think of a ship whose wake never comes due", () => {
    // Arrange
    const asleep = withOnly(
      trader,
      {},
      { started: false, wakeTick: 0, nextThinkTick: MAX_AI_TICK - 1 },
    );

    // Act
    const shortLife = reportOf(THINK_FLOOR_MIN_LIFE_TICKS - 1, () => asleep);
    const lived = reportOf(THINK_FLOOR_MIN_LIFE_TICKS, () => asleep);

    // Assert
    expect(shortLife.floors.thinksPerLivedPriorityShip).toBeNull();
    expect(lived.floors.thinksPerLivedPriorityShip).toBe(0);
  });

  it("should count a wake that came due and went as a think", () => {
    // Arrange: a wake every 100 steps, gone on the step it comes due.
    const at = (index: number): TrafficStep => ({
      ...withOnly(
        trader,
        {},
        {
          started: true,
          wakeTick: 0,
          nextThinkTick: 100 * Math.floor(index / 100) + 100,
        },
      ),
      tick: index,
    });

    // Act
    const report = reportOf(250, at);

    // Assert: its start, then steps 100 and 200.
    expect(report.floors.thinksPerLivedPriorityShip).toBe(3);
  });

  it("should count a launch only when a queued traffic ship left the station", () => {
    // Arrange
    const launching: TrafficStep = {
      ...withOnly(
        { ...trader, id: 999 },
        { launchEnd: healthy.tick + 100, role: "trader" },
      ),
      queuedTraffic: 0,
    };
    const queued = { ...healthy, queuedTraffic: 1 };
    const admitted: TrafficStep = {
      ...launching,
      admissions: [{ gate: 15, place: "station", ships: 1, occupied: 0 }],
    };

    // Act
    const released = reportOf(1, () => launching, queued);
    const releasedAtOnce = reportOf(1, () => admitted);
    const unqueued = reportOf(1, () => launching);

    // Assert
    expect(released.floors.stationTrafficLaunches).toBe(1);
    expect(releasedAtOnce.floors.stationTrafficLaunches).toBe(1);
    expect(unqueued.floors.stationTrafficLaunches).toBe(0);
  });

  // Helpers

  /** The healthy step with `entity` in the place of the one of its id. */
  function withEntity(entity: EntitySample): TrafficStep {
    return {
      ...healthy,
      entities: healthy.entities.map((other) =>
        other.id === entity.id ? entity : other,
      ),
    };
  }

  /** The healthy step with `entity` alone, its ship and AI changed. */
  function withOnly(
    entity: EntitySample,
    ship: Partial<ShipSample>,
    ai: Partial<NonNullable<ShipSample["ai"]>> = {},
  ): TrafficStep {
    if (entity.ship === null || entity.ship.ai === null) {
      throw new Error("the sample is no priority ship");
    }
    const changed: ShipSample = {
      ...entity.ship,
      ...ship,
      ai: { ...entity.ship.ai, ...ai },
    };
    return { ...healthy, entities: [{ ...entity, ship: changed }] };
  }

  /** The healthy step's trader alone, with another wake. */
  function withWake(
    wake: { readonly wakeTick: number; readonly nextThinkTick: number },
    ship: Partial<ShipSample> = {},
  ): TrafficStep {
    return withOnly(trader, ship, wake);
  }
});

describe("sampleTrafficStep", () => {
  let twin: AiWorldTwin;
  let ship: Entity;

  beforeEach(() => {
    twin = steppedTwin();
    ship = priorityShipOf(twin);
  }, RUN_TIMEOUT_MS);

  it("should see a landing, also while the ship avoids a collision", () => {
    // Act
    ship.nav.behaviour = "LAND_ON_PLANET";
    const landing = sampled().landing;
    ship.steer.saved = {
      behaviour: "LAND_ON_PLANET",
      targetId: NO_ENTITY,
      desiredRange: 0,
      desiredSpeed: 0,
      destination: vec(0, 0, 0),
    };
    ship.nav.behaviour = "AVOID_COLLISION";
    const avoiding = sampled().landing;
    ship.nav.behaviour = "IDLE";
    const idle = sampled().landing;

    // Assert
    expect([landing, avoiding, idle]).toEqual([true, true, false]);
  });

  it("should see docking instructions", () => {
    // Arrange
    if (ship.ai === null) throw new Error("no AI");
    const before = sampled().docking;

    // Act
    setDockInstruction(ship.ai, {
      stage: 4,
      matchRotation: 0,
      speed: 100,
      range: 10,
    });

    // Assert
    expect([before, sampled().docking]).toEqual([false, true]);
  });

  it("should see the leader of a ship's group", () => {
    // Arrange
    const leader = priorityShipOf(twin, ship.id);
    const alone = leaderWith(NO_ENTITY, NO_ENTITY);

    // Act
    const escort = leaderWith(leader.id, NO_ENTITY);
    const patrol = leaderWith(NO_ENTITY, STATION_GROUP_ID);
    twin.world.groups = [{ id: leader.id, leader: leader.id }];
    const member = leaderWith(NO_ENTITY, leader.id);
    twin.world.store.kill(leader.id);
    const orphan = leaderWith(NO_ENTITY, leader.id);

    // Assert
    expect([alone, escort, patrol, member, orphan]).toEqual([
      NO_ENTITY,
      leader.id,
      MAIN_STATION_ID,
      leader.id,
      NO_ENTITY,
    ]);
  });

  it("should count live entities and queued traffic and patrols as room taken", () => {
    // Arrange
    const live = twin.world.store.live.length;

    // Act
    twin.world.station.pending = [
      { kind: "traffic", roll: 1, gate: 15, member: 0 },
      { kind: "patrol", role: "police" },
      { kind: "defence", role: "police", target: ship.id },
    ];

    // Assert
    expect(occupiedRoom(twin.world)).toBe(live + 2);
  });

  // Helpers

  function sampled(): ShipSample {
    const step = sampleTrafficStep(twin, [], occupiedRoom(twin.world));
    const sample = step.entities.find(({ id }) => id === ship.id)?.ship;
    if (sample == null) throw new Error("the ship was not sampled");
    return sample;
  }

  function leaderWith(ownerId: number, groupId: number): number {
    ship.ownerId = ownerId;
    ship.groupId = groupId;
    return sampled().leaderId;
  }
});

describe("floorBreaches", () => {
  const met: SeedReport["floors"] = {
    witchpointArrivals: 1,
    stationTrafficLaunches: 1,
    planetLaunches: 1,
    shipsDestroyed: 1,
    thinksPerLivedPriorityShip: 1,
  };

  it("should pass totals at the floors", () => {
    expect(floorBreaches(met)).toEqual([]);
  });

  it.each(Object.keys(met))("should fail %s below its floor", (id) => {
    // Act
    const breaches = floorBreaches({ ...met, [id]: 0 });

    // Assert
    expect(breaches).toHaveLength(1);
    expect(breaches[0]).toContain(id);
  });
});

describe("runTrafficSeed", () => {
  it(
    "should pass a short run and meet its arrival and launch floors",
    async () => {
      // Arrange
      const seed = { systemId: "g0-s7", epoch: 1 };

      // Act: past the first fire and the launch of the group it queues.
      const report = await runTrafficSeed(seed, {
        ticks: 3_000,
        repopRates: (rates) =>
          forced(rates, {
            incoming: ["traderFreighters"],
            outgoing: ["traderFreighters", "pirateIndependents"],
          }),
      });

      // Assert
      expect(seedBreaches(report)).toEqual([]);
      expect(report.seed).toBe(seedName(seed));
      expect(report.readings.steps).toBe(3_000);
      const totals = floorTotals([report]);
      expect(totals.witchpointArrivals).toBeGreaterThan(0);
      expect(totals.stationTrafficLaunches).toBeGreaterThan(0);
      expect(totals.planetLaunches).toBeGreaterThan(0);
      expect(totals.thinksPerLivedPriorityShip).toBeGreaterThan(0);
    },
    RUN_TIMEOUT_MS,
  );
});

// Helpers

/** A wake that will not come. */
const CANCELLED = { wakeTick: 0, nextThinkTick: MAX_AI_TICK };

/** A ship that idles for no reason R5 knows. */
const IDLE: Partial<ShipSample> = {
  behaviour: "IDLE",
  targetId: NO_ENTITY,
  leaderId: NO_ENTITY,
  landing: false,
  docking: false,
  launchEnd: 0,
};

/** A populated Lave after its first step. */
function steppedTwin(): AiWorldTwin {
  const twin = aiWorldTwin({ repop: true });
  twin.step();
  return twin;
}

/** The sample of a populated Lave after its first step. */
function healthyStep(): TrafficStep {
  const twin = steppedTwin();
  return sampleTrafficStep(twin, [], occupiedRoom(twin.world));
}

/** The first priority ship of `step`, flying free. */
function idleShipOf(step: TrafficStep): EntitySample {
  const entity = step.entities.find(
    ({ ship }) => ship?.ai != null && ship.launchEnd === 0,
  );
  if (entity === undefined) throw new Error("no priority ship");
  return entity;
}

/** The first priority ship of `twin` that is not `other`. */
function priorityShipOf(twin: AiWorldTwin, other?: number): Entity {
  const ship = twin.world.store.live.find(
    ({ id, ai }) => ai?.aiKey === "priority" && id !== other,
  );
  if (ship === undefined) throw new Error("no priority ship");
  return ship;
}

/** The observer's report of `count` steps, after `before` as the start. */
function reportOf(
  count: number,
  at: (index: number) => TrafficStep,
  before?: TrafficStep,
): SeedReport {
  const observer = new TrafficObserver();
  if (before !== undefined) observer.start(before);
  for (let i = 0; i < count; i += 1) observer.observe(at(i));
  return observer.report("seed", "hash", 0);
}

/** The rules `steps` fail, seen in a row, joined by commas. */
function failedRules(...steps: readonly TrafficStep[]): string {
  return failuresOf(reportOf(steps.length, (i) => steps[i] as TrafficStep));
}

/** The rules `observer` has seen fail. */
function rulesOf(observer: TrafficObserver): string {
  return failuresOf(observer.report("seed", "hash", 0));
}

function failuresOf(report: SeedReport): string {
  return seedBreaches(report)
    .map((breach) => breach.split(":")[0] ?? "")
    .join(", ");
}
