// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The companion ejection run (Phase 32, plan 32-14, Task 3): `npx vitest run
 * --config vitest.measure.config.ts tests/measure/ejection-staging.measure.ts
 * tests/measure/ejection-soak.measure.ts`, run by hand on the remote test
 * machine. A measurement outside every gate; its rules are
 * `./ejection-soak-rules.ts`, committed before this file existed.
 *
 * It runs each world of the rules twice for the rules' horizon on the frozen
 * traffic harness's twin (`trafficTwin`), every step through the frozen
 * sampler into a `TrafficObserver`, and at each step boundary applies the
 * rules' schedule with the staging module's functions and the capsule
 * placement. Both are pure functions of the world at that boundary and of
 * what the run has seen so far, so both runs of a world stage alike.
 *
 * ## The instrumentation
 *
 * Three pass-through wrappers:
 *
 * - `shouldAbandon` records, before the real call, what the hand-off clears:
 *   the ship's class, scan class, tree, launch state and whether its
 *   `shipLaunchedEscapePod` has an active handler. It then calls the real
 *   function with a copy of the hit whose `energyRemaining` is 1, so every
 *   real hit on a ship counts as a hit on a ship low on energy; the live
 *   entity is never written. The pod-fit roll, the 1-in-4 roll, the keyed
 *   streams, the debris gate, the inline events and the hulk hand-off stay
 *   real. A returned stream is a pass, recorded with its tick.
 * - `debrisAdmitted` counts its `false` answers while `shouldAbandon` is
 *   judging: each one is a capsule launch the gate refused.
 * - `retireShip` records each removed id with its reason.
 *
 * ## Natural and staged
 *
 * An abandonment is staged when the abandoning ship is one of the two ships
 * of a pair this run staged (the victim, or the attacker hit back), and
 * natural otherwise.
 */

import { describe, expect, it, vi } from "vitest";

import { HANDLER_SETS } from "../../src/sim/ai/priority/handlers.js";
import type { HandlerSetId } from "../../src/sim/ai/priority/handlers.js";
import { launchEndTick, readSlot } from "../../src/sim/ai/priority/state.js";
import type { HitReaction } from "../../src/sim/combat/ledger.js";
import type { SimEvent } from "../../src/sim/events.js";
import {
  add,
  identity,
  length,
  normalizeVec,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { npcStepFactsFor } from "../../src/sim/sim.js";
import { shouldAbandon } from "../../src/sim/world/abandon.js";
import { isEscapeCapsule } from "../../src/sim/world/capsule.js";
import type { Entity } from "../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
} from "../../src/sim/world/ids.js";
import { npcHasEscapePod } from "../../src/sim/world/pod-fit.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { stepView } from "../../src/sim/world/view-impl.js";
import type { WorldView } from "../../src/sim/world/view.js";
import {
  commitWorld,
  liveEntityCount,
  spawnEntity,
} from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import {
  TrafficObserver,
  occupiedRoom,
  sampleTrafficStep,
  seedBreaches,
  seedName,
  trafficTwin,
} from "../acceptance/traffic-run.js";
import type { SeedReport } from "../acceptance/traffic-run.js";
import { treeOf } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import {
  CAPSULE_PLACEMENT,
  DEFENDER_SCHEDULE,
  EJECTION_SOAK_FLOORS,
  EJECTION_SOAK_RUNS,
  EJECTION_SOAK_TICKS,
  EJECTION_SOAK_WORLDS,
  FIGHT_ROTATION,
  PROVEN_CLASSES,
  SELF_DESTRUCT_DELAY_TICKS,
  SELF_DESTRUCT_FLOOR_APPLIES,
  SELF_DESTRUCT_TREES,
  SURVIVAL_TICKS,
} from "./ejection-soak-rules.js";
import type { EjectionSoakWorld, Schedule } from "./ejection-soak-rules.js";
import {
  FIGHT_CLASSES,
  classOf,
  engageDefender,
  pairFor,
  stageDefender,
  stageFight,
  stationCentre,
} from "./ejection-staging.js";
import type { FightClass, ShipClass } from "./ejection-staging.js";

/** What the hand-off of an abandonment clears, read before it. */
interface ShipFacts {
  readonly cls: ShipClass | undefined;
  readonly scanClass: string;
  readonly tree: string | null;
  /** The ship's launch had not ended. */
  readonly launching: boolean;
  /** Its handler set holds `shipLaunchedEscapePod`. */
  readonly handler: boolean;
}

/** One `shouldAbandon` call that returned a stream. */
interface AbandonPass extends ShipFacts {
  readonly entity: Entity;
  readonly aggressor: number;
  readonly tick: number;
}

const soak = vi.hoisted(() => ({
  /** True while the real `shouldAbandon` runs. */
  judging: false,
  /** `debrisAdmitted` answers of `false` while judging. */
  refusals: 0,
  passes: [] as AbandonPass[],
  retired: [] as { id: number; reason: string }[],
  /** Set below, once the modules it reads are loaded. */
  factsOf: undefined as undefined | ((world: World, ship: Entity) => ShipFacts),
}));

vi.mock("../../src/sim/world/abandon.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/world/abandon.js")>();
  return {
    ...actual,
    shouldAbandon: (...args: Parameters<typeof actual.shouldAbandon>) => {
      const [world, ship, hit, kinds, capsule, tick, ordinal] = args;
      if (soak.factsOf === undefined) throw new Error("no fact reader");
      const facts = soak.factsOf(world, ship);
      soak.judging = true;
      let stream: ReturnType<typeof actual.shouldAbandon>;
      try {
        stream = actual.shouldAbandon(
          world,
          ship,
          { ...hit, energyRemaining: 1 },
          kinds,
          capsule,
          tick,
          ordinal,
        );
      } finally {
        soak.judging = false;
      }
      if (stream !== undefined) {
        soak.passes.push({
          ...facts,
          entity: ship,
          aggressor: hit.aggressor,
          tick,
        });
      }
      return stream;
    },
  };
});

vi.mock("../../src/sim/world/debris.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/world/debris.js")>();
  return {
    ...actual,
    debrisAdmitted: (...args: Parameters<typeof actual.debrisAdmitted>) => {
      const admitted = actual.debrisAdmitted(...args);
      if (!admitted && soak.judging) soak.refusals += 1;
      return admitted;
    },
  };
});

vi.mock("../../src/sim/world/retire.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/world/retire.js")>();
  return {
    ...actual,
    retireShip: (...args: Parameters<typeof actual.retireShip>) => {
      const removed = actual.retireShip(...args);
      if (removed) soak.retired.push({ id: args[1], reason: args[2] });
      return removed;
    },
  };
});

soak.factsOf = (world, ship) => {
  const tree = treeOf(ship);
  // Read as `priorityOnEvent` reads it (`src/sim/ai/priority/engine.ts:456-470`).
  const set =
    ship.ai !== null && Object.hasOwn(ship.ai.params, "hs")
      ? ship.ai.params["hs"]
      : undefined;
  return {
    cls: classOf(world, ship),
    scanClass: ship.scanClass,
    tree: typeof tree === "string" ? tree : null,
    launching: ship.ai !== null && launchEndTick(ship.ai) !== 0,
    handler:
      typeof set === "string" &&
      isHandlerSetId(set) &&
      Object.hasOwn(HANDLER_SETS[set], "shipLaunchedEscapePod"),
  };
};

/** The steps between two pauses that let Vitest's messages through. */
const YIELD_STEPS = 3_600;

/** The live entities at which the debris gate refuses (0.95 of 256, rounded up). */
const GATE_LIVE = 244;

/** The first run of each world, by name, for the floors. */
const firstRuns = new Map<string, RunLog>();

describe("the companion ejection run (Phase 32, plan 32-14)", () => {
  it("instrumentation: should count a capsule launch the debris gate refuses, and nothing below the gate", () => {
    // Arrange: Lave, a pod-fitted ship and a hit that passes the 1-in-4 roll
    // (searched over the ticks from 0, ordinal 0; the stream is stateless, so
    // the search moves nothing), then inert ships up to the gate.
    const twin = trafficTwin({ systemId: "g0-s7", epoch: 1 });
    const kinds = twin.options.aiSystem?.shipKinds;
    const capsule = twin.options.combat?.debris?.capsule;
    const ship = twin.world.store.live.find((entity) =>
      npcHasEscapePod(twin.world, entity, kinds),
    );
    if (ship === undefined) throw new Error("no pod-fitted ship");
    const hit: HitReaction = {
      victim: ship.id,
      aggressor: NO_ENTITY,
      kind: "laser",
      lethal: false,
      energyRemaining: ship.maxEnergy,
      amount: 15,
    };
    const ask = (tick: number): boolean =>
      shouldAbandon(twin.world, ship, hit, kinds, capsule, tick, 0) !==
      undefined;
    let tick = 0;
    while (!ask(tick)) tick += 1;
    const fillers: Entity[] = [];
    while (liveEntityCount(twin.world) < GATE_LIVE) {
      fillers.push(spawnInert(twin.world, fillers.length));
    }
    commitWorld(twin.world);
    soak.passes.length = 0;
    const before = soak.refusals;

    // Act
    const atGate = ask(tick);
    const refusedAtGate = soak.refusals - before;
    twin.world.store.kill(fillers[0]?.id ?? NO_ENTITY);
    const below = ask(tick);
    const refusedBelow = soak.refusals - before - refusedAtGate;

    // Assert
    expect({ ship: ship.id, specKey: ship.specKey, tick }).toEqual({
      ship: 101,
      specKey: "python-trader",
      tick: INSTRUMENTATION_TICK,
    });
    expect(liveEntityCount(twin.world)).toBe(GATE_LIVE - 1);
    expect({ atGate, refusedAtGate }).toEqual({
      atGate: false,
      refusedAtGate: 1,
    });
    expect({ below, refusedBelow }).toEqual({ below: true, refusedBelow: 0 });
    expect(ship.energy).toBe(ship.maxEnergy);
    soak.passes.length = 0;
    soak.refusals = before;
  });

  it.each(EJECTION_SOAK_WORLDS)(
    "$name: should keep the traffic rules, the cohorts and the capsules' ends over two runs with the same staging",
    async (world) => {
      // Act
      const started = Date.now();
      const observer = new TrafficObserver();
      const first = await runOnce(world, observer);
      firstRuns.set(world.name, first.log);
      const runs = [first];
      for (let run = 1; run < EJECTION_SOAK_RUNS; run += 1) {
        runs.push(await runOnce(world));
      }
      for (const run of runs.slice(1)) {
        observer.judgeHashes(first.hash, run.hash);
      }
      const report = observer.report(
        seedName(world),
        first.hash,
        Date.now() - started,
      );
      printRun(world, first.log, report);

      // Assert
      expect(seedBreaches(report)).toEqual([]);
      for (const run of runs) {
        expect(run.log.steps).toBe(EJECTION_SOAK_TICKS);
        expect(judgeRun(run.log).faults).toEqual([]);
        expect(stagingOf(run.log)).toEqual(stagingOf(first.log));
      }
    },
  );

  it("floors: should hold the rules' floors over the first run of each world", () => {
    // Arrange
    const logs = EJECTION_SOAK_WORLDS.map(({ name }) => {
      const log = firstRuns.get(name);
      if (log === undefined) throw new Error(`${name} has no first run`);
      return log;
    });
    const judged = logs.map(judgeRun);
    const sum = (value: (run: Judged) => number): number =>
      judged.reduce((total, run) => total + value(run), 0);

    // Act
    const totals = {
      abandonments: sum((run) => run.abandonments),
      placedDocked: sum((run) => run.placedDocked),
      placedLanded: sum((run) => run.placedLanded),
      survivalObserved: sum((run) => run.survivalObserved),
      selfDestructObserved: sum((run) => run.selfDestructObserved),
    };
    const perClass = Object.fromEntries(
      PROVEN_CLASSES.map((cls) => [
        cls,
        logs.reduce(
          (total, log) =>
            total + log.hulks.filter((hulk) => hulk.cls === cls).length,
          0,
        ),
      ]),
    );
    console.info(
      `EJECTION-SOAK floors: ${JSON.stringify({ ...totals, perClass, selfDestructFloorApplied: SELF_DESTRUCT_FLOOR_APPLIES })}`,
    );

    // Assert
    expect(totals.abandonments).toBeGreaterThanOrEqual(
      EJECTION_SOAK_FLOORS.abandonments,
    );
    for (const cls of PROVEN_CLASSES) {
      expect(perClass[cls], cls).toBeGreaterThanOrEqual(
        EJECTION_SOAK_FLOORS.perProvenClass,
      );
    }
    expect(totals.placedDocked).toBeGreaterThanOrEqual(
      EJECTION_SOAK_FLOORS.placedDocked,
    );
    expect(totals.placedLanded).toBeGreaterThanOrEqual(
      EJECTION_SOAK_FLOORS.placedLanded,
    );
    expect(totals.survivalObserved).toBeGreaterThanOrEqual(
      EJECTION_SOAK_FLOORS.survivalObserved,
    );
    // A reading when neither the police nor the defender proof passed.
    expect(totals.selfDestructObserved).toBeGreaterThanOrEqual(
      SELF_DESTRUCT_FLOOR_APPLIES
        ? EJECTION_SOAK_FLOORS.selfDestructObserved
        : 0,
    );
  });
});

// Helpers

/**
 * The tick of the instrumentation case's hit: the first tick from 0 at which
 * ship 101 of Lave at epoch 1 passes the roll with ordinal 0 (searched in the
 * case itself and recorded here).
 */
const INSTRUMENTATION_TICK = 8;

/** Whether `id` names a set of `HANDLER_SETS`. */
function isHandlerSetId(id: string): id is HandlerSetId {
  return Object.hasOwn(HANDLER_SETS, id);
}

/** An inert ship far from everything, the instrumentation case's filler. */
function spawnInert(world: World, index: number): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(5e8 + index * 1_000, 5e8, 5e8),
      orientation: identity(),
      radius: 30,
      maxEnergy: 100,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** The cohort of a hulk (`./ejection-soak-rules.ts`). */
type Cohort = "self-destruct" | "survival" | "handlerless";

/** A hulk: an abandonment and what became of the ship. */
interface Hulk extends ShipFacts {
  readonly id: number;
  /** T, the tick of the abandonment. */
  readonly abandonedAt: number;
  readonly aggressor: number;
  readonly cohort: Cohort;
  /** One of its two ships was staged by this run. */
  readonly staged: boolean;
  /** The tick of its `shipDestroyed`, with the killer and any credit event. */
  destroyedAt?: number;
  killer?: number;
  credited?: boolean;
  /** The reason it was retired with, which no hulk may be. */
  retired?: string;
  /** The tick it was found missing with no event. */
  goneAt?: number;
  /** The self-destruct tick it was seen to hold. */
  selfDestructTick?: number;
  /** It was alive at T + `SURVIVAL_TICKS`. */
  aliveAtWindow?: boolean;
}

/** The body a capsule selected. */
type Body = "station" | "planet";

/** A capsule the run saw. */
interface Capsule {
  readonly id: number;
  readonly launchedAt: number;
  everStation: boolean;
  everPlanet: boolean;
  /** The body it was moved close to, at `placedAt`. */
  placed?: Body;
  placedAt?: number;
  /** It was seen in tow. */
  towed: boolean;
  /** How it ended: a retirement's reason, "destroyed", "scooped", or "gone". */
  end?: string;
  endedAt?: number;
}

/** One round of the fight rotation. */
interface Round {
  readonly tick: number;
  readonly staged?: {
    readonly cls: FightClass;
    readonly victim: number;
    readonly attacker: number;
  };
  readonly skipped: readonly { cls: FightClass; reason: string }[];
}

/** One defender staging or engagement. */
interface DefenderNote {
  readonly tick: number;
  readonly what: string;
}

/** Everything one run saw. */
interface RunLog {
  steps: number;
  /** The world's tick after the last step. */
  finalTick: number;
  peakLive: number;
  peakOccupied: number;
  refusals: number;
  readonly hulks: Hulk[];
  /** Passes whose launch was refused: the ship is no hulk after the step. */
  readonly refusedLaunches: { id: number; tick: number }[];
  readonly capsules: Map<number, Capsule>;
  readonly rounds: Round[];
  readonly defender: DefenderNote[];
  /** Live untowed capsules seen with no AI. */
  readonly brainless: { id: number; tick: number }[];
  /** The ships of the staged pairs. */
  readonly stagedShips: Set<number>;
  lastStaged?: FightClass;
  /** The aggressor a queued defender waits for. */
  defenderFor?: Entity;
  readonly engagedDefenders: Set<number>;
  defenderAbandoned: boolean;
}

/** The twin's world view as the step builds it. */
function viewOf(twin: AiWorldTwin): WorldView {
  const facts = npcStepFactsFor(twin.options, twin.combat);
  return stepView(twin.world, twin.state, twin.layout, facts?.playerLaw, facts);
}

/** Whether `tick` is a boundary of `schedule`. */
function due({ first, every, last }: Schedule, tick: number): boolean {
  return tick >= first && tick <= last && (tick - first) % every === 0;
}

/** The live ships of the defender class. */
function liveDefenders(twin: AiWorldTwin): Entity[] {
  return twin.world.store.live.filter(
    (entity) => !entity.dead && classOf(twin.world, entity) === "defender",
  );
}

/** The defender schedule at the boundary `tick`. */
function scheduleDefender(twin: AiWorldTwin, log: RunLog, tick: number): void {
  const live = liveDefenders(twin);
  const waiting = log.defenderFor;
  if (waiting !== undefined) {
    const released = live.find(
      (entity) =>
        !log.engagedDefenders.has(entity.id) &&
        entity.ai !== null &&
        launchEndTick(entity.ai) === 0,
    );
    if (released !== undefined) {
      const engagement = engageDefender(
        twin.world,
        viewOf(twin),
        released,
        waiting,
        tick,
      );
      log.engagedDefenders.add(released.id);
      delete log.defenderFor;
      if ("aggressor" in engagement) {
        log.stagedShips.add(released.id).add(engagement.aggressor.id);
      }
      log.defender.push({
        tick,
        what:
          "aggressor" in engagement
            ? `engaged ${String(released.id)} with ${String(engagement.aggressor.id)}`
            : `engagement of ${String(released.id)} skipped: ${engagement.skipped}`,
      });
    }
  }
  if (!due(DEFENDER_SCHEDULE, tick)) return;
  const queued = (twin.world.station.pending ?? []).some(
    ({ kind }) => kind === "defence",
  );
  if (log.defenderAbandoned || live.length > 0 || queued) return;
  const facts = twin.options.stationLaunch;
  if (facts === undefined) {
    log.defender.push({ tick, what: "skipped: no launch facts" });
    return;
  }
  const staging = stageDefender(twin.world, viewOf(twin), facts, tick);
  if ("answer" in staging) {
    if (staging.answer === "queued") log.defenderFor = staging.aggressor;
    log.defender.push({
      tick,
      what: `${staging.answer} against ${String(staging.aggressor.id)}`,
    });
  } else {
    log.defender.push({ tick, what: `skipped: ${staging.skipped}` });
  }
}

/** The fight rotation's round at the boundary `tick`. */
function scheduleFight(twin: AiWorldTwin, log: RunLog, tick: number): void {
  if (!due(FIGHT_ROTATION, tick)) return;
  const start =
    log.lastStaged === undefined
      ? 0
      : FIGHT_CLASSES.indexOf(log.lastStaged) + 1;
  const order = FIGHT_CLASSES.map(
    (_, i) => FIGHT_CLASSES[(start + i) % FIGHT_CLASSES.length],
  ).filter(
    (cls): cls is FightClass =>
      cls !== undefined && !log.hulks.some((hulk) => hulk.cls === cls),
  );
  const view = viewOf(twin);
  const kinds = twin.options.aiSystem?.shipKinds;
  const skipped: { cls: FightClass; reason: string }[] = [];
  for (const cls of order) {
    const answer = pairFor(twin.world, view, kinds, cls);
    if (!("victim" in answer)) {
      skipped.push({ cls, reason: answer.reason });
      continue;
    }
    const { victim, attacker } = answer;
    stageFight(twin.world, view, attacker, victim, tick);
    log.stagedShips.add(victim.id).add(attacker.id);
    log.lastStaged = cls;
    log.rounds.push({
      tick,
      staged: { cls, victim: victim.id, attacker: attacker.id },
      skipped,
    });
    return;
  }
  log.rounds.push({ tick, skipped });
}

/** `position` moved to `distance` from `centre`, along the line from `centre`. */
function alongLine(centre: Vec3, position: Vec3, distance: number): Vec3 {
  const outward = sub(position, centre);
  const direction = length(outward) > 0 ? normalizeVec(outward) : vec(0, 0, 1);
  return add(centre, scale(direction, distance));
}

/** The capsule placement at the boundary `tick`. */
function placeCapsules(twin: AiWorldTwin, log: RunLog, tick: number): void {
  if (log.capsules.size === 0) return;
  const placed = (body: Body): number =>
    [...log.capsules.values()].filter((capsule) => capsule.placed === body)
      .length;
  for (const capsule of log.capsules.values()) {
    if (capsule.end !== undefined) continue;
    const entity = twin.world.store.get(capsule.id);
    if (entity === undefined || entity.dead || entity.ai === null) continue;
    const station = readSlot(entity.ai.params, "stn") === MAIN_STATION_ID;
    const planet = readSlot(entity.ai.params, "pln") === PLANET_ID;
    capsule.everStation ||= station;
    capsule.everPlanet ||= planet;
    if (
      capsule.placed !== undefined ||
      capsule.launchedAt >= CAPSULE_PLACEMENT.launchedBefore ||
      entity.nav.behaviour === "TRACTORED"
    ) {
      continue;
    }
    if (station && placed("station") < CAPSULE_PLACEMENT.stationCapsules) {
      entity.position = alongLine(
        stationCentre(twin.world, viewOf(twin)),
        entity.position,
        CAPSULE_PLACEMENT.stationDistance,
      );
      capsule.placed = "station";
      capsule.placedAt = tick;
    } else if (planet && placed("planet") < CAPSULE_PLACEMENT.planetCapsules) {
      entity.position = alongLine(
        twin.layout.planet.position,
        entity.position,
        twin.layout.planet.radius + CAPSULE_PLACEMENT.planetAltitude,
      );
      capsule.placed = "planet";
      capsule.placedAt = tick;
    }
  }
}

/** The cohort of a ship that abandons with `facts`. */
function cohortOf(facts: ShipFacts): Cohort {
  if (!facts.handler) return "handlerless";
  const police = SELF_DESTRUCT_TREES.police.some((tree) => tree === facts.tree);
  const defender =
    facts.tree === SELF_DESTRUCT_TREES.defender.tree &&
    facts.scanClass === SELF_DESTRUCT_TREES.defender.scanClass;
  return (police || defender) && !facts.launching
    ? "self-destruct"
    : "survival";
}

/** Record what the step that ended at `tick` did. */
function recordStep(
  twin: AiWorldTwin,
  log: RunLog,
  events: readonly SimEvent[],
  tick: number,
): void {
  // The abandonments.
  for (const pass of soak.passes.splice(0)) {
    if (!pass.entity.hulk) {
      log.refusedLaunches.push({ id: pass.entity.id, tick });
      continue;
    }
    const { entity, tick: abandonedAt, ...facts } = pass;
    log.hulks.push({
      ...facts,
      id: entity.id,
      abandonedAt,
      cohort: cohortOf(pass),
      staged: log.stagedShips.has(entity.id),
    });
    if (pass.cls === "defender") log.defenderAbandoned = true;
  }
  // The ends.
  const credited = events.some((event) => event.kind === "killRewarded");
  for (const event of events) {
    if (event.kind !== "shipDestroyed") continue;
    const hulk = log.hulks.find(
      ({ id, destroyedAt }) => id === event.id && destroyedAt === undefined,
    );
    if (hulk !== undefined) {
      hulk.destroyedAt = tick;
      hulk.killer = event.killer;
      hulk.credited = credited;
    }
    const capsule = log.capsules.get(event.id);
    if (capsule !== undefined && capsule.end === undefined) {
      capsule.end = "destroyed";
      capsule.endedAt = tick;
    }
  }
  for (const { id, reason } of soak.retired.splice(0)) {
    const hulk = log.hulks.find(
      (candidate) =>
        candidate.id === id &&
        candidate.destroyedAt === undefined &&
        candidate.retired === undefined,
    );
    if (hulk !== undefined) hulk.retired = reason;
    const capsule = log.capsules.get(id);
    if (capsule !== undefined && capsule.end === undefined) {
      capsule.end = reason;
      capsule.endedAt = tick;
    }
  }
  // The live world.
  let live = 0;
  for (const entity of twin.world.store.live) {
    if (entity.dead) continue;
    live += 1;
    if (!isEscapeCapsule(entity)) continue;
    if (!log.capsules.has(entity.id)) {
      log.capsules.set(entity.id, {
        id: entity.id,
        launchedAt: tick,
        everStation: false,
        everPlanet: false,
        towed: false,
      });
    }
    if (entity.nav.behaviour === "TRACTORED") {
      const capsule = log.capsules.get(entity.id);
      if (capsule !== undefined) capsule.towed = true;
    }
    if (entity.ai === null && entity.nav.behaviour !== "TRACTORED") {
      log.brainless.push({ id: entity.id, tick });
    }
  }
  log.peakLive = Math.max(log.peakLive, live);
  for (const capsule of log.capsules.values()) {
    if (capsule.end !== undefined) continue;
    const entity = twin.world.store.get(capsule.id);
    if (entity === undefined || entity.dead) {
      // A scoop takes the towed capsule out of the world with no event.
      capsule.end = capsule.towed ? "scooped" : "gone";
      capsule.endedAt = tick;
    }
  }
  for (const hulk of log.hulks) {
    if (
      hulk.destroyedAt !== undefined ||
      hulk.retired !== undefined ||
      hulk.goneAt !== undefined
    ) {
      continue;
    }
    const entity = twin.world.store.get(hulk.id);
    if (entity === undefined || entity.dead) {
      hulk.goneAt = tick;
      continue;
    }
    if (entity.selfDestructTick !== undefined) {
      hulk.selfDestructTick = entity.selfDestructTick;
    }
    if (tick === hulk.abandonedAt + SURVIVAL_TICKS) hulk.aliveAtWindow = true;
  }
}

/** One run of `world`: its log and its final hash. */
async function runOnce(
  world: EjectionSoakWorld,
  observer?: TrafficObserver,
): Promise<{ log: RunLog; hash: string }> {
  const twin = trafficTwin(world);
  const log: RunLog = {
    steps: 0,
    finalTick: twin.state.tick,
    peakLive: 0,
    peakOccupied: 0,
    refusals: 0,
    hulks: [],
    refusedLaunches: [],
    capsules: new Map(),
    rounds: [],
    defender: [],
    brainless: [],
    stagedShips: new Set(),
    engagedDefenders: new Set(),
    defenderAbandoned: false,
  };
  soak.passes.length = 0;
  soak.retired.length = 0;
  soak.refusals = 0;
  observer?.start(sampleTrafficStep(twin, [], occupiedRoom(twin.world)));
  for (let i = 0; i < EJECTION_SOAK_TICKS; i += 1) {
    if (i % YIELD_STEPS === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    const boundary = twin.state.tick;
    scheduleDefender(twin, log, boundary);
    scheduleFight(twin, log, boundary);
    placeCapsules(twin, log, boundary);
    const occupied = occupiedRoom(twin.world);
    log.peakOccupied = Math.max(log.peakOccupied, occupied);
    const events = twin.step();
    if (twin.state.mode !== "inFlight") {
      observer?.playerLost(twin.state.tick, twin.state.mode);
      break;
    }
    observer?.observe(sampleTrafficStep(twin, events, occupied));
    recordStep(twin, log, events, twin.state.tick);
    log.steps += 1;
    log.finalTick = twin.state.tick;
  }
  log.peakOccupied = Math.max(log.peakOccupied, occupiedRoom(twin.world));
  log.refusals = soak.refusals;
  return { log, hash: hashWorld(twin.state, twin.world, twin.combat) };
}

/** What both runs of a world must share: the staging and what it led to. */
function stagingOf(log: RunLog): unknown {
  return {
    rounds: log.rounds,
    defender: log.defender,
    hulks: log.hulks.map(({ id, abandonedAt, cohort, staged }) => ({
      id,
      abandonedAt,
      cohort,
      staged,
    })),
    placements: placementsOf(log),
  };
}

/** The placed capsules of a run, with their ends. */
function placementsOf(log: RunLog): unknown[] {
  return [...log.capsules.values()]
    .filter((capsule) => capsule.placed !== undefined)
    .map(({ id, launchedAt, placed, placedAt, end, endedAt }) => ({
      id,
      launchedAt,
      placed,
      placedAt,
      end: end ?? "alive at the horizon",
      endedAt,
    }));
}

/** A run judged by the rules: its faults and what counts toward the floors. */
interface Judged {
  readonly faults: readonly string[];
  readonly abandonments: number;
  readonly placedDocked: number;
  readonly placedLanded: number;
  readonly survivalObserved: number;
  readonly selfDestructObserved: number;
  /** Self-destruct-cohort hulks that ended before T + 1,200, with what ended them. */
  readonly exempt: readonly string[];
}

/** Judge `log` by the cohorts and the capsule rules of the rules file. */
function judgeRun(log: RunLog): Judged {
  const faults: string[] = [];
  const exempt: string[] = [];
  const horizon = log.finalTick;
  let survivalObserved = 0;
  let selfDestructObserved = 0;
  for (const hulk of log.hulks) {
    const name = `${hulk.cohort} hulk ${String(hulk.id)} (${String(hulk.tree)}, abandoned at ${String(hulk.abandonedAt)})`;
    if (hulk.retired !== undefined) {
      faults.push(`${name} was retired ${hulk.retired}`);
    }
    if (hulk.goneAt !== undefined) {
      faults.push(`${name} was gone at ${String(hulk.goneAt)} with no event`);
    }
    if (hulk.cohort === "self-destruct") {
      const dueAt = hulk.abandonedAt + SELF_DESTRUCT_DELAY_TICKS;
      if (hulk.destroyedAt !== undefined && hulk.destroyedAt < dueAt) {
        exempt.push(
          `${name} destroyed at ${String(hulk.destroyedAt)} by ${hulk.killer === NO_ENTITY ? "no killer" : String(hulk.killer)}`,
        );
        continue;
      }
      if (
        hulk.selfDestructTick !== undefined &&
        hulk.selfDestructTick !== dueAt
      ) {
        faults.push(
          `${name} held the self-destruct tick ${String(hulk.selfDestructTick)}`,
        );
      }
      if (dueAt > horizon) continue;
      if (
        hulk.destroyedAt === dueAt &&
        hulk.killer === NO_ENTITY &&
        hulk.credited === false
      ) {
        selfDestructObserved += 1;
      } else {
        faults.push(
          `${name} was not destroyed at ${String(dueAt)} with no killer and no credit: destroyed at ${String(hulk.destroyedAt)} by ${String(hulk.killer)}, credit ${String(hulk.credited)}`,
        );
      }
      continue;
    }
    // The survival rule, for the survival cohort and the handlerless hulks.
    if (hulk.selfDestructTick !== undefined) {
      faults.push(
        `${name} was given the self-destruct tick ${String(hulk.selfDestructTick)}`,
      );
    }
    const window = hulk.abandonedAt + SURVIVAL_TICKS;
    if (window > horizon || hulk.retired !== undefined) continue;
    if (hulk.aliveAtWindow === true) {
      if (hulk.cohort === "survival") survivalObserved += 1;
    } else if (hulk.destroyedAt === undefined || hulk.destroyedAt >= window) {
      faults.push(`${name} was not alive at ${String(window)}`);
    }
  }
  let placedDocked = 0;
  let placedLanded = 0;
  for (const capsule of log.capsules.values()) {
    const name = `capsule ${String(capsule.id)} (launched at ${String(capsule.launchedAt)})`;
    if (capsule.end === "docked" && !capsule.everStation) {
      faults.push(`${name} docked without having selected the main station`);
    }
    if (capsule.end === "landed" && !capsule.everPlanet) {
      faults.push(`${name} landed without having selected a planet`);
    }
    if (capsule.end === "gone") {
      faults.push(
        `${name} was gone at ${String(capsule.endedAt)} with no event`,
      );
    }
    if (capsule.placed === undefined) continue;
    const reason = capsule.placed === "station" ? "docked" : "landed";
    if (capsule.end === reason) {
      if (reason === "docked") placedDocked += 1;
      else placedLanded += 1;
    } else if (
      capsule.end !== undefined &&
      capsule.end !== "destroyed" &&
      capsule.end !== "scooped"
    ) {
      faults.push(
        `${name}, placed at the ${capsule.placed}, was retired ${capsule.end}`,
      );
    }
  }
  for (const { id, tick } of log.brainless.slice(0, 5)) {
    faults.push(`capsule ${String(id)} had no AI at ${String(tick)}`);
  }
  return {
    faults,
    abandonments: log.hulks.length,
    placedDocked,
    placedLanded,
    survivalObserved,
    selfDestructObserved,
    exempt,
  };
}

/** Print every reading of the first run of `world`. */
function printRun(
  world: EjectionSoakWorld,
  log: RunLog,
  report: SeedReport,
): void {
  const judged = judgeRun(log);
  const perClass: Record<string, { natural: number; staged: number }> = {};
  for (const hulk of log.hulks) {
    const count = (perClass[hulk.cls ?? "no class"] ??= {
      natural: 0,
      staged: 0,
    });
    if (hulk.staged) count.staged += 1;
    else count.natural += 1;
  }
  const handlerless = log.hulks
    .filter((hulk) => hulk.cohort === "handlerless")
    .map(({ id, tree, abandonedAt }) => ({ id, tree, abandonedAt }));
  const lines = [
    `world: ${world.name} (${world.label})`,
    `steps=${String(log.steps)} peakLive=${String(log.peakLive)} peakOccupiedRoom=${String(log.peakOccupied)} debrisGateRefusals=${String(log.refusals)}`,
    `abandonments=${String(log.hulks.length)} perClass=${JSON.stringify(perClass)} refusedLaunches=${JSON.stringify(log.refusedLaunches)}`,
    `hulks=${JSON.stringify(log.hulks.map(({ id, cls, tree, cohort, staged, abandonedAt, aggressor, destroyedAt, killer, aliveAtWindow }) => ({ id, cls, tree, cohort, staged, abandonedAt, aggressor, destroyedAt, killer, aliveAtWindow })))}`,
    `rounds=${JSON.stringify(log.rounds)}`,
    `defender=${JSON.stringify(log.defender)}`,
    `selfDestructExempt=${JSON.stringify(judged.exempt)} selfDestructObserved=${String(judged.selfDestructObserved)} selfDestructFloorApplied=${String(SELF_DESTRUCT_FLOOR_APPLIES)}`,
    `handlerless=${JSON.stringify(handlerless)}`,
    `survivalObserved=${String(judged.survivalObserved)}`,
    `capsules=${String(log.capsules.size)} placements=${JSON.stringify(placementsOf(log))}`,
    `capsuleEnds=${JSON.stringify([...log.capsules.values()].map(({ id, launchedAt, everStation, everPlanet, end, endedAt }) => ({ id, launchedAt, everStation, everPlanet, end, endedAt })))}`,
    `shipsPerTree.shuttle=${String(report.readings.shipsPerTree["shuttle"] ?? 0)} finalHash=${report.finalHash}`,
    `faults=${JSON.stringify(judged.faults)} breaches=${JSON.stringify(seedBreaches(report))}`,
  ];
  for (const line of lines)
    console.info(`EJECTION-SOAK ${world.name}: ${line}`);
}
