// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The repopulation soak (Phase 26, plan 26-13; WORLD-19, D-01): `npx vitest run
 * --config vitest.measure.config.ts tests/measure/repop-soak.measure.ts`, run by
 * hand on the remote test machine, inside its wrapper. A measurement outside
 * every gate.
 *
 * The world, the run counts, the kill injector's period, the readings and the
 * outcome rules are `./repop-soak-rules.ts`'s (frozen before this file
 * existed); nothing here restates them. The loop, the far point, the listener,
 * the correctness checks with their exemptions and the destruction classes are
 * copied from the frozen soak (`./soak.measure.ts`, whose header explains
 * each), because that file exports nothing and may not change.
 *
 * ## What this file adds to the frozen soak
 *
 * - Repopulation is on (`aiWorldTwin({ repop: true })`).
 * - The kill injector: after every `KILL_INTERVAL_SECONDS` of a run, the
 *   lowest-id live ship that leads a group and has a pirate role dies through
 *   `killShip`, with the debris context the step itself builds, and the world
 *   is committed, as `resolveShots` ends a tick. The player is the killer, as a
 *   stand-in for one; no bounty is settled and the player gets no blast push.
 *   With no such leader the turn is counted as missed. Injected kills are
 *   counted apart from the destruction classes.
 * - A wrapper of `releaseDebris` replays each release on a copy of the victim
 *   in an empty world, which gives the pieces the same draws make when no
 *   entity limit refuses one; the difference is what the limits suppressed.
 *
 * ## How the starvation window is read
 *
 * A firing gate is the comparison's (T3): created, empty, ceiling-skipped or
 * queue-full. The rule's window is the longest stretch of game time that holds
 * at least one ceiling-skipped firing and no other firing: it runs from one
 * other firing (or the run's start) to the next (or the run's end), so it
 * counts the quiet time around the skips. That is the strictest reading of the
 * rule, and the one the outcome is taken from. Two looser readings are printed
 * beside it, so that a disputed case shows: from the first refusal to the next
 * other firing, and from the first refusal of the stretch to the last.
 *
 * `ceiling-skipped` also covers a refusal by the world's own bounds (its group
 * records and ids). The report prints the peak of both; while they stay under
 * their bounds, every skip is the entity ceiling's.
 *
 * ## What a run fails on
 *
 * The frozen soak's correctness checks. Its destruction-class rules are their
 * own test case, because its last recorded runs broke one of them before
 * repopulation existed (docs/PERFORMANCE.md, "Phase 25 populated soak with the
 * law"), and the comms are a reading. An outcome class is never a failure.
 */

import { describe, expect, it, vi } from "vitest";

import { SCANNER_RANGE } from "../../src/sim/ai/priority/helpers.js";
import {
  defenseTargets,
  dockInstruction,
  launchEndTick,
} from "../../src/sim/ai/priority/state.js";
import { MAX_AI_TICK, TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import {
  BASELINE_SHIELD_LEVEL,
  COBRA_MAX_ENERGY,
} from "../../src/sim/combat/constants.js";
import type { Cargo } from "../../src/sim/economy/cargo.js";
import type { RepopGateOutcome, SimEvent } from "../../src/sim/events.js";
import type { ControlIntent } from "../../src/sim/flight/controller.js";
import {
  add,
  cross,
  dot,
  length,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import type { DebrisContext } from "../../src/sim/world/debris.js";
import { shipVelocity } from "../../src/sim/world/drift.js";
import type { Entity } from "../../src/sim/world/entity.js";
import {
  FIRST_DYNAMIC_ID,
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
} from "../../src/sim/world/ids.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import { killShip } from "../../src/sim/world/kill.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import {
  MAX_WORLD_GROUPS,
  REPOPULATION_ENTITY_LIMIT,
} from "../../src/sim/world/limits.js";
import { queuedShipCount } from "../../src/sim/world/population/repop-room.js";
import { REPOPULATOR_GATES } from "../../src/sim/world/population/repop-table.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { commitWorld } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import {
  aiWorldTwin,
  parkingIntent,
  PARK_TICKS,
  placePlayerNear,
} from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import {
  classifySoakReading,
  classifyWorstLoadReading,
  COMMITTED_REPOPULATION_ENTITY_LIMIT,
  KILL_INTERVAL_SECONDS,
  LISTENER_RUNS,
  RAISE_PEAK_ENTITIES,
  READING_RUNS,
  SOAK_STEPS,
  SOAK_WORLD,
  STARVATION_SKIP_FRACTION,
  STARVATION_WINDOW_SECONDS,
  STEP_P99_BUDGET_MS,
  WORST_LOAD_READING_RUNS,
  WORST_LOAD_WORLD,
} from "./repop-soak-rules.js";
import type {
  SoakOutcome,
  SoakReading,
  SoakWorld,
} from "./repop-soak-rules.js";

// The frozen soak's constants (`./soak.measure.ts` explains each).

const FAR_POINT_SCANNER_RANGES = 4;
const FAR_POINT_MIN_SCANNER_RANGES = 3;
const LISTENER_CARGO: Cargo = { food: 20 };
const LISTENER_METRES = 8_000;
const EVIDENCE_TICKS = 30 * TICKS_PER_SECOND;
const ENERGY_SAMPLES = 30;
const FLOOD_WINDOW_TICKS = 4.5 * TICKS_PER_SECOND;
const DESTRUCTION_FLOOR = 1;
const AI_DROPPED_BOUND = 0;
const D28_STAGES: ReadonlySet<number> = new Set([8, 9]);

/** One run may take an hour of wall time on a slow machine. */
const RUN_TIMEOUT_MS = 2 * 60 * 60 * 1000;

/** The kill injector's period, in steps. */
const KILL_INTERVAL_STEPS = KILL_INTERVAL_SECONDS * TICKS_PER_SECOND;

/** The live counts are sampled once per simulated minute. */
const SERIES_STEPS = 60 * TICKS_PER_SECOND;

// The wrappers: `stepSim` timed, `retireShip` recorded, `releaseDebris`
// replayed. No behaviour change.

const timing = vi.hoisted(() => ({ lastMs: 0 }));

const retirements = vi.hoisted(
  () => [] as { readonly id: number; readonly reason: string }[],
);

/** What every release drew and what it spawned, since the run's start. */
const debrisCounts = vi.hoisted(() => ({
  drawn: { pod: 0, plate: 0, wreck: 0 },
  spawned: { pod: 0, plate: 0, wreck: 0 },
}));

vi.mock("../../src/sim/sim.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/sim/sim.js")>();
  return {
    ...actual,
    stepSim: (...args: Parameters<typeof actual.stepSim>) => {
      const start = performance.now();
      try {
        return actual.stepSim(...args);
      } finally {
        timing.lastMs = performance.now() - start;
      }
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
      if (removed) retirements.push({ id: args[1], reason: args[2] });
      return removed;
    },
  };
});

vi.mock("../../src/sim/world/debris.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/world/debris.js")>();
  const { createWorld } = await import("../../src/sim/world/world.js");
  /** The pods, plates and wrecks of `live` from index `from` on. */
  const countPieces = (
    live: readonly Entity[],
    from: number,
    plateKey: string,
    into: { pod: number; plate: number; wreck: number },
  ): void => {
    for (const piece of live.slice(from)) {
      if (piece.kind === "wreckage") into.wreck += 1;
      else if (piece.specKey === plateKey) into.plate += 1;
      else into.pod += 1;
    }
  };
  return {
    ...actual,
    releaseDebris: (...args: Parameters<typeof actual.releaseDebris>) => {
      const [world, victim, hold, { tick, content, octrees }] = args;
      const plateKey = content.plate.key;
      const empty = createWorld(world.worldSeed);
      actual.releaseDebris(empty, { ...victim, rng: { ...victim.rng } }, hold, {
        tick,
        content,
        ...(octrees === undefined ? {} : { octrees }),
      });
      countPieces(empty.store.live, 0, plateKey, debrisCounts.drawn);
      const before = world.store.live.length;
      actual.releaseDebris(...args);
      countPieces(world.store.live, before, plateKey, debrisCounts.spawned);
    },
  };
});

// The runs.

/** Every report so far, for the cases that judge more than one run. */
const readings: RunReport[] = [];
const listeners: RunReport[] = [];
const worstLoads: RunReport[] = [];

describe("the repopulation soak (WORLD-19, D-01)", () => {
  for (let run = 1; run <= READING_RUNS; run += 1) {
    it(
      `reading run ${String(run)}: ${SOAK_WORLD.name}, out of the player's reach`,
      async () => {
        const report = await readingRun(SOAK_WORLD, `reading ${String(run)}`);
        readings.push(report);
        assertRun(report);
        assertReading(report);
      },
      RUN_TIMEOUT_MS,
    );
  }

  it("the reading runs end with equal hashes", () => {
    expect(readings).toHaveLength(READING_RUNS);
    expect(new Set(readings.map(({ finalHash }) => finalHash)).size).toBe(1);
  });

  for (let run = 1; run <= LISTENER_RUNS; run += 1) {
    it(
      `listener run ${String(run)}: the undying listener near the lowest-id pirate leader`,
      async () => {
        const report = await listenerRun(`listener ${String(run)}`);
        listeners.push(report);
        assertRun(report);
      },
      RUN_TIMEOUT_MS,
    );
  }

  for (let run = 1; run <= WORST_LOAD_READING_RUNS; run += 1) {
    it(
      `reading run of ${WORST_LOAD_WORLD.name}: ${WORST_LOAD_WORLD.label}`,
      async () => {
        const report = await readingRun(
          WORST_LOAD_WORLD,
          `${WORST_LOAD_WORLD.name} ${String(run)}`,
        );
        worstLoads.push(report);
        assertRun(report);
        assertReading(report);
      },
      RUN_TIMEOUT_MS,
    );
  }

  it("the frozen soak's destruction classes: class 5 at 0, class 4 inside the D-28 shape", () => {
    const judged = [...readings, ...listeners, ...worstLoads].map((report) => ({
      label: report.label,
      class5: report.classes["5"],
      class4OutsideShape: report.d28OutsideShape,
    }));
    expect(judged).toEqual(
      judged.map(({ label }) => ({ label, class5: 0, class4OutsideShape: 0 })),
    );
  });

  it("the outcome", () => {
    expect(readings).toHaveLength(READING_RUNS);
    expect(worstLoads).toHaveLength(WORST_LOAD_READING_RUNS);
    // Two runs of one world differ in nothing but their timings.
    const perRun = readings.map((report) =>
      classifySoakReading(soakReading(report)),
    );
    for (const [index, report] of readings.entries()) {
      console.log(
        `REPOP-SOAK-OUTCOME ${SOAK_WORLD.name}, ${report.label}: ${describeOutcome(perRun[index])}`,
      );
    }
    for (const report of worstLoads) {
      console.log(
        `REPOP-SOAK-OUTCOME ${WORST_LOAD_WORLD.name} (${WORST_LOAD_WORLD.label}; peak and cost rules only): ${describeOutcome(classifyWorstLoadReading(soakReading(report)))}`,
      );
    }
    for (const report of listeners) {
      console.log(
        `REPOP-SOAK-OUTCOME listener, not judged: ${describeOutcome(classifySoakReading(soakReading(report)))}`,
      );
    }
    console.log(
      `Outcome class: ${[...new Set(perRun.map(describeOutcome))].join(" / ")} (${SOAK_WORLD.name}, the CPU soak alone; the GPU frame sample is judged apart; the timings count only from inside the remote wrapper)`,
    );
  });
});

describe("the starvation window", () => {
  const at = (seconds: number, skipped: boolean): Firing => ({
    tick: seconds * TICKS_PER_SECOND,
    skipped,
  });

  it("should run between the other firings around an unbroken stretch of skips", () => {
    // Arrange: let in at 100 s, refused at 150, 200 and 290 s, let in at 310 s
    const firings = [
      at(100, false),
      at(150, true),
      at(200, true),
      at(290, true),
      at(310, false),
    ];

    // Act
    const read = starvation(firings, 0, 400 * TICKS_PER_SECOND);

    // Assert
    expect(read.windowSeconds).toBe(210);
    expect(read.refusedToNextSeconds).toBe(160);
    expect(read.refusedToRefusedSeconds).toBe(140);
  });

  it("should count to the end of the run, and from its start", () => {
    // Arrange: refused at 50 s and never let in
    const firings = [at(50, true)];

    // Act
    const read = starvation(firings, 0, 400 * TICKS_PER_SECOND);

    // Assert
    expect(read.windowSeconds).toBe(400);
    expect(read.refusedToNextSeconds).toBe(350);
    expect(read.refusedToRefusedSeconds).toBe(0);
  });

  it("should be 0 without a refusal, however long nothing fires", () => {
    // Arrange: let in at 10 s, then nothing for an hour
    const firings = [at(10, false)];

    // Act
    const read = starvation(firings, 0, 3600 * TICKS_PER_SECOND);

    // Assert
    expect(read.windowSeconds).toBe(0);
  });

  it("should break a stretch at a firing of the same fire", () => {
    // Arrange: each fire lets one group in and refuses another
    const firings = [
      at(20, false),
      at(20, true),
      at(40, false),
      at(40, true),
      at(60, false),
    ];

    // Act
    const read = starvation(firings, 0, 60 * TICKS_PER_SECOND);

    // Assert
    expect(read.windowSeconds).toBe(20);
  });
});

/** A reading run of `at`: the player at rest at the far point before the first step. */
async function readingRun(at: SoakWorld, label: string): Promise<RunReport> {
  const twin = soakTwin(at);
  const far = farPoint(twin.layout);
  console.log(
    `REPOP-SOAK-FAR-POINT ${label}: ${JSON.stringify(far.point)} distances ${JSON.stringify(far.distances)}`,
  );
  placePlayerNear(twin, far.point, 0);
  const monitor = new SoakMonitor(twin, label, false);
  await monitor.run(SOAK_STEPS);
  return monitor.finish();
}

/** The listener run: parked, then placed near the lowest-id pirate leader, undying. */
async function listenerRun(label: string): Promise<RunReport> {
  const twin = soakTwin(SOAK_WORLD, LISTENER_CARGO);
  const monitor = new SoakMonitor(twin, label, true);
  for (let i = 0; i < PARK_TICKS; i += 1) monitor.step(parkingIntent(i));
  const leader = lowestPirateLeader(twin.world);
  if (leader === undefined) throw new Error("the world holds no pirate leader");
  placePlayerNear(twin, leader.position, LISTENER_METRES);
  console.log(
    `REPOP-SOAK-LISTENER placed at tick ${String(twin.state.tick)} near ${String(leader.id)} (${leader.specKey}, ${leader.role ?? ""}), ${String(LISTENER_METRES)} m`,
  );
  await monitor.run(SOAK_STEPS);
  return monitor.finish();
}

/** The twin of a soak world, with repopulation; throws unless it is the world the rules name. */
function soakTwin(at: SoakWorld, playerCargo?: Cargo): AiWorldTwin {
  const twin = aiWorldTwin({
    systemId: at.systemId,
    epoch: at.epoch,
    repop: true,
    ...(playerCargo === undefined ? {} : { playerCargo }),
  });
  expect(twin.system.name).toBe(at.name);
  expect(twin.system.government).toBe(at.government);
  expect(twin.options.repopulation).toBeDefined();
  return twin;
}

// The far point.

interface FarPoint {
  readonly point: Vec3;
  readonly distances: Readonly<Record<string, number>>;
}

/**
 * `FAR_POINT`: `FAR_POINT_SCANNER_RANGES` x `SCANNER_RANGE` from the
 * witchpoint along the unit normal of the witchpoint-planet-sun plane; throws
 * unless each of the seven distances exceeds `FAR_POINT_MIN_SCANNER_RANGES` x
 * `SCANNER_RANGE`.
 */
function farPoint(layout: SystemLayout): FarPoint {
  const origin = layout.witchpoint.position;
  const planet = sub(layout.planet.position, origin);
  const sun = sub(layout.sun.position, origin);
  const normal = cross(planet, sun);
  const n = length(normal);
  const unit = n > 0 ? scale(normal, 1 / n) : vec(0, 1, 0);
  const point = add(
    origin,
    scale(unit, FAR_POINT_SCANNER_RANGES * SCANNER_RANGE),
  );
  const distances = {
    witchpoint: length(sub(point, origin)),
    station: length(sub(point, layout.station.position)),
    planet: length(sub(point, layout.planet.position)) - layout.planet.radius,
    sun: length(sub(point, layout.sun.position)) - layout.sun.radius,
    laneWitchpointPlanet: segmentDistance(
      point,
      origin,
      layout.planet.position,
    ),
    laneWitchpointSun: segmentDistance(point, origin, layout.sun.position),
    lanePlanetSun: segmentDistance(
      point,
      layout.planet.position,
      layout.sun.position,
    ),
  };
  const floor = FAR_POINT_MIN_SCANNER_RANGES * SCANNER_RANGE;
  for (const [name, distance] of Object.entries(distances)) {
    if (!(distance > floor)) {
      throw new Error(
        `FAR_POINT is ${String(distance)} m from ${name}, not more than ${String(floor)} m`,
      );
    }
  }
  return { point, distances };
}

/** The distance from `p` to the segment `a`-`b`. */
function segmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a);
  const span = dot(ab, ab);
  const t = span > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / span)) : 0;
  return length(sub(p, add(a, scale(ab, t))));
}

/** The lowest-id live ship that leads a group and has a pirate role, if any. */
function lowestPirateLeader(world: World): Entity | undefined {
  return world.groups
    .map((group) => world.store.get(group.leader))
    .filter(
      (ship): ship is Entity =>
        ship !== undefined &&
        !ship.dead &&
        ship.kind === "ship" &&
        (ship.role ?? "").startsWith("pirate"),
    )
    .sort((a, b) => a.id - b.id)[0];
}

/**
 * What the pending-wake check (the frozen soak's) reads of one
 * live AI ship after a step.
 */
interface WakeFacts {
  readonly wakeTick: number;
  readonly nextThinkTick: number;
  /** The AI's launch end (`launchEndTick`), 0 for none. */
  readonly launchEnd: number;
  /** In `LAND_ON_PLANET`, or in `AVOID_COLLISION` saved from it. */
  readonly landing: boolean;
}

/** The pending-wake check's verdict on one ship. */
type WakeVerdict = "pending" | "landing" | "launchPause" | "asleep";

/**
 * The pending-wake check of one ship at `tick` (the frozen soak's): a cancelled wake (`wakeTick` 0 and `nextThinkTick` `MAX_AI_TICK`)
 * is exempt while the ship lands, and while its launch end lies after `tick`
 * (its launch pause); otherwise its next think tick, or its reconsider wake
 * when set and earlier, must lie in `tick..MAX_AI_TICK` exclusive of
 * `MAX_AI_TICK`.
 */
function wakeVerdict(facts: WakeFacts, tick: number): WakeVerdict {
  const cancelled = facts.wakeTick === 0 && facts.nextThinkTick === MAX_AI_TICK;
  if (cancelled && facts.landing) return "landing";
  if (cancelled && facts.launchEnd !== 0 && facts.launchEnd > tick) {
    return "launchPause";
  }
  const pending =
    facts.wakeTick > 0
      ? Math.min(facts.wakeTick, facts.nextThinkTick)
      : facts.nextThinkTick;
  return pending >= tick && pending < MAX_AI_TICK ? "pending" : "asleep";
}

// The starvation window (see the header).

/** One firing gate: when it fired, and whether the ceiling refused it. */
interface Firing {
  readonly tick: number;
  readonly skipped: boolean;
}

/** The longest stretch of refusals, in game seconds, in three readings. */
interface Starvation {
  /** From one other firing (or the start) to the next (or the end): the rule's. */
  readonly windowSeconds: number;
  /** From the stretch's first refusal to the next other firing (or the end). */
  readonly refusedToNextSeconds: number;
  /** From the stretch's first refusal to its last. */
  readonly refusedToRefusedSeconds: number;
}

/** The starvation readings of `firings`, in order, of a run from `start` to `end`. */
function starvation(
  firings: readonly Firing[],
  start: number,
  end: number,
): Starvation {
  let window = 0;
  let refusedToNext = 0;
  let refusedToRefused = 0;
  let opened = start;
  let first: number | undefined;
  let last = start;
  const close = (tick: number): void => {
    if (first !== undefined) {
      window = Math.max(window, tick - opened);
      refusedToNext = Math.max(refusedToNext, tick - first);
      refusedToRefused = Math.max(refusedToRefused, last - first);
    }
    opened = tick;
    first = undefined;
  };
  for (const { tick, skipped } of firings) {
    if (skipped) {
      first ??= tick;
      last = tick;
    } else close(tick);
  }
  close(end);
  return {
    windowSeconds: window / TICKS_PER_SECOND,
    refusedToNextSeconds: refusedToNext / TICKS_PER_SECOND,
    refusedToRefusedSeconds: refusedToRefused / TICKS_PER_SECOND,
  };
}

// The monitor.

/** What the soak records of an id when it first appears live. */
interface Seen {
  readonly kind: Entity["kind"];
  readonly specKey: string;
  readonly role: string;
  readonly hadAi: boolean;
}

type DestructionClass = "1a" | "1b" | "2" | "3" | "4" | "5";

/** A kill whose class needs a judgement (1b, 4 or 5). */
interface KillRecord {
  readonly tick: number;
  readonly victim: EntityId;
  readonly victimSpec: string;
  readonly victimRole: string;
  readonly cls: DestructionClass;
  readonly killerSpec: string;
  readonly lethalSourceKind: string;
  readonly detail: Readonly<Record<string, unknown>>;
}

/** The live entities by kind, and the ships waiting in the station's queue. */
interface LiveCounts {
  readonly total: number;
  readonly ship: number;
  readonly pod: number;
  readonly plate: number;
  readonly wreck: number;
  readonly queued: number;
}

interface CostReport {
  readonly steps: number;
  readonly meanMs: number;
  readonly p99Ms: number;
  readonly maxMs: number;
}

interface RunReport {
  readonly label: string;
  readonly ticksFlown: number;
  readonly finalHash: string;
  // The readings the rules name.
  readonly peak: LiveCounts;
  readonly peakTick: number;
  readonly peakByKind: Readonly<Record<string, number>>;
  readonly seriesPerMinute: readonly LiveCounts[];
  readonly fires: number;
  readonly outcomesByGate: Readonly<
    Record<string, Readonly<Partial<Record<RepopGateOutcome, number>>>>
  >;
  readonly outcomes: Readonly<Record<RepopGateOutcome, number>>;
  readonly firingGates: number;
  readonly starvation: Starvation;
  /** The longest time with no group created or queued, bounds of the run included. */
  readonly longestWithoutArrivalSeconds: number;
  /** The mean live counts right after a fire that refused a group at the ceiling. */
  readonly meanLiveAtSkip: Readonly<Record<string, number>>;
  readonly queuedTrafficPeak: number;
  readonly costAll: CostReport;
  readonly costOnFireTicks: CostReport;
  readonly debrisDrawn: Readonly<Record<string, number>>;
  readonly debrisSpawned: Readonly<Record<string, number>>;
  readonly wrecksSuppressed: number;
  // Beside them.
  readonly worldGroupsPeak: number;
  readonly nextId: number;
  readonly injectedKills: number;
  readonly missedInjections: number;
  readonly destroyed: number;
  readonly classes: Readonly<Record<DestructionClass, number>>;
  readonly d28OutsideShape: number;
  readonly kills: readonly KillRecord[];
  readonly retireReasons: Readonly<Record<string, number>>;
  readonly landings: string;
  readonly launchPauses: string;
  readonly commsTotal: number;
  readonly commsMaxInWindow: number;
  readonly playerDestroyed: string | null;
  // The correctness checks.
  readonly aiFaulted: number;
  readonly aiDropped: number;
  readonly repairsMax: number;
  readonly playerAlive: boolean;
  readonly nonFinite: readonly string[];
  readonly asleep: readonly string[];
  readonly unaccounted: readonly string[];
  readonly biasFirst: string | null;
  readonly playerHits: number;
}

/** A ship the landing-wake exemption covered. `outcome` is null while it lives. */
interface LandingRecord {
  readonly id: EntityId;
  readonly specKey: string;
  readonly first: number;
  last: number;
  outcome: "landed" | "destroyed" | null;
}

/** A ring of the last `ENERGY_SAMPLES` energy samples. */
interface EnergyRing {
  readonly values: number[];
  next: number;
}

/** Keep the first few entries of a violation list. */
const KEEP = 20;

class SoakMonitor {
  private readonly seen = new Map<EntityId, Seen>();
  private readonly refs = new Map<EntityId, Entity>();
  private readonly hostileTicks = new Map<EntityId, Map<EntityId, number>>();
  private readonly lastShot = new Map<EntityId, number>();
  private readonly lastAttack = new Map<
    EntityId,
    { readonly tick: number; readonly source: EntityId }
  >();
  private readonly energy = new Map<EntityId, EnergyRing>();
  private readonly costs = new Float64Array(SOAK_STEPS + PARK_TICKS);
  private readonly fireCosts: number[] = [];
  private readonly series: LiveCounts[] = [];
  private readonly plateKey: string;
  private readonly startTick: number;
  private steps = 0;
  private peak: LiveCounts;
  private peakTick: number;
  private readonly peakByKind = { ship: 0, pod: 0, plate: 0, wreck: 0 };
  private queuedPeak = 0;
  private groupsPeak = 0;
  private fires = 0;
  private readonly firings: Firing[] = [];
  private readonly arrivals: number[] = [];
  private readonly outcomesByGate: Record<
    string,
    Partial<Record<RepopGateOutcome, number>>
  > = {};
  private readonly outcomes: Record<RepopGateOutcome, number> = {
    "cap-skipped": 0,
    cut: 0,
    empty: 0,
    "ceiling-skipped": 0,
    "queue-full": 0,
    created: 0,
  };
  private skipFires = 0;
  private readonly liveAtSkips = { ship: 0, pod: 0, plate: 0, wreck: 0 };
  private injected = 0;
  private missed = 0;
  private aiFaulted = 0;
  private repairsMax = 0;
  private readonly nonFinite: string[] = [];
  private readonly asleep: string[] = [];
  private readonly landing = new Map<EntityId, LandingRecord>();
  private readonly launchTicks = new Map<EntityId, number>();
  private readonly unaccounted: string[] = [];
  private readonly retireReasons: Record<string, number> = {};
  private biasFirst: string | null = null;
  private playerHits = 0;
  private destroyed = 0;
  private readonly kills: KillRecord[] = [];
  private readonly classes: Record<DestructionClass, number> = {
    "1a": 0,
    "1b": 0,
    "2": 0,
    "3": 0,
    "4": 0,
    "5": 0,
  };
  private d28OutsideShape = 0;
  private playerDestroyed: string | null = null;
  private readonly commsTicks: number[] = [];

  constructor(
    private readonly twin: AiWorldTwin,
    private readonly label: string,
    private readonly listener: boolean,
  ) {
    this.plateKey = debrisContextOf(twin).content.plate.key;
    this.startTick = twin.state.tick;
    this.peakTick = twin.state.tick;
    retirements.length = 0;
    for (const counts of [debrisCounts.drawn, debrisCounts.spawned]) {
      counts.pod = 0;
      counts.plate = 0;
      counts.wreck = 0;
    }
    this.note();
    this.peak = this.count();
    this.series.push(this.peak);
  }

  /**
   * `steps` monitored steps, or fewer when the player dies. It yields once per
   * simulated minute, so the test runner's own messages pass during the hour.
   */
  async run(steps: number): Promise<void> {
    for (let i = 1; i <= steps; i += 1) {
      this.step();
      if (this.twin.state.mode === "dead") return;
      if (i % SERIES_STEPS !== 0) continue;
      const minute = i / SERIES_STEPS;
      if (minute % 5 === 0) {
        console.log(
          `REPOP-SOAK-PROGRESS ${this.label}: minute ${String(minute)} ${JSON.stringify(this.count())}`,
        );
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  /** One monitored step, with the kill injector's turn after it. */
  step(intent?: ControlIntent): void {
    const twin = this.twin;
    if (this.listener) {
      twin.combat.energy = COBRA_MAX_ENERGY;
      twin.combat.fwdShield = BASELINE_SHIELD_LEVEL;
      twin.combat.aftShield = BASELINE_SHIELD_LEVEL;
    }
    this.note();
    const events = twin.step(intent);
    const cost = timing.lastMs;
    if (this.steps < this.costs.length) this.costs[this.steps] = cost;
    if (events.some(({ kind }) => kind === "repopulated")) {
      this.fireCosts.push(cost);
    }
    this.steps += 1;
    this.observe(events, twin.state.tick);
    if (this.steps % SERIES_STEPS === 0) this.series.push(this.count());
    if (this.steps % KILL_INTERVAL_STEPS === 0) this.injectKill();
  }

  /**
   * The kill injector: the lowest-id live pirate group leader dies on the tick
   * just stepped, and the world is committed, as `resolveShots` ends a tick.
   */
  private injectKill(): void {
    const { world, state } = this.twin;
    const leader = lowestPirateLeader(world);
    if (state.mode === "dead") return;
    if (leader === undefined) {
      this.missed += 1;
      return;
    }
    this.note();
    const events: SimEvent[] = [];
    killShip(world, leader.id, PLAYER_ID, events, debrisContextOf(this.twin));
    commitWorld(world);
    if (events.some(({ kind }) => kind === "shipDestroyed")) this.injected += 1;
    const landing = this.landing.get(leader.id);
    if (landing !== undefined) landing.outcome ??= "destroyed";
    this.forget(leader.id);
  }

  /** Record every live id once and keep its object (its fields outlive the kill). */
  private note(): void {
    for (const entity of this.twin.world.store.live) {
      if (entity.dead || this.seen.has(entity.id)) continue;
      this.seen.set(entity.id, {
        kind: entity.kind,
        specKey: entity.specKey,
        role: entity.role ?? "",
        hadAi: entity.ai !== null,
      });
      this.refs.set(entity.id, entity);
    }
  }

  /** The live counts now. */
  private count(): LiveCounts {
    const { world } = this.twin;
    const counts = { ship: 0, pod: 0, plate: 0, wreck: 0 };
    for (const entity of world.store.live) {
      if (entity.kind === "ship") counts.ship += 1;
      else if (entity.kind === "wreckage") counts.wreck += 1;
      else if (entity.specKey === this.plateKey) counts.plate += 1;
      else counts.pod += 1;
    }
    return {
      total: world.store.live.length,
      ...counts,
      queued: queuedShipCount(world),
    };
  }

  /** The gates of one fire. */
  private observeFire(
    event: Extract<SimEvent, { kind: "repopulated" }>,
    tick: number,
  ): void {
    this.fires += 1;
    let skips = 0;
    for (const { gate, outcome } of event.gates) {
      this.outcomes[outcome] += 1;
      const name = gateName(gate);
      const row = (this.outcomesByGate[name] ??= {});
      row[outcome] = (row[outcome] ?? 0) + 1;
      if (outcome === "cap-skipped" || outcome === "cut") continue;
      const skipped = outcome === "ceiling-skipped";
      this.firings.push({ tick, skipped });
      if (skipped) skips += 1;
      if (outcome === "created") this.arrivals.push(tick);
    }
    if (skips === 0) return;
    this.skipFires += 1;
    const live = this.count();
    for (const kind of ["ship", "pod", "plate", "wreck"] as const) {
      this.liveAtSkips[kind] += live[kind];
    }
  }

  /** The events of one step and the state after it. */
  private observe(events: readonly SimEvent[], tick: number): void {
    const world = this.twin.world;
    const lastHitInStep = new Map<EntityId, EntityId>();
    const destroyedNow = new Set<EntityId>();
    const jumpedNow = new Set<EntityId>();
    const removedNow: EntityId[] = [];
    for (const event of events) {
      switch (event.kind) {
        case "repopulated":
          this.observeFire(event, tick);
          break;
        case "laserFired":
          this.lastShot.set(event.shooter, tick);
          break;
        case "shipHit":
          lastHitInStep.set(event.target, event.source);
          if (event.target === PLAYER_ID) this.playerHits += 1;
          if (
            event.source === PLAYER_ID ||
            this.seen.get(event.source)?.kind === "ship"
          ) {
            this.lastAttack.set(event.target, { tick, source: event.source });
          }
          break;
        case "shipDestroyed": {
          destroyedNow.add(event.id);
          const landing = this.landing.get(event.id);
          if (landing !== undefined) landing.outcome ??= "destroyed";
          this.classify(event, lastHitInStep.get(event.id), tick);
          break;
        }
        case "shipJumpedOut":
          jumpedNow.add(event.id);
          break;
        case "entityRemoved":
          removedNow.push(event.id);
          break;
        case "aiFaulted":
          this.aiFaulted += 1;
          break;
        case "commsMessage":
          this.commsTicks.push(tick);
          break;
        case "playerDestroyed": {
          const attack = this.lastAttack.get(PLAYER_ID);
          this.playerDestroyed = `tick ${String(tick)}: ${JSON.stringify(event.cause)}, latest attacker ${attack === undefined ? "none" : this.describeSpec(attack.source)}`;
          break;
        }
        default:
          break;
      }
    }
    this.observeDepartures(removedNow, destroyedNow, jumpedNow, tick);

    // The state after the step.
    const live = world.store.live;
    const counts = this.count();
    if (counts.total > this.peak.total) {
      this.peak = counts;
      this.peakTick = tick;
    }
    for (const kind of ["ship", "pod", "plate", "wreck"] as const) {
      this.peakByKind[kind] = Math.max(this.peakByKind[kind], counts[kind]);
    }
    this.queuedPeak = Math.max(this.queuedPeak, counts.queued);
    this.groupsPeak = Math.max(this.groupsPeak, world.groups.length);
    const isLive = (id: EntityId): boolean =>
      id === PLAYER_ID || world.store.get(id)?.dead === false;
    let repairs = 0;
    const second = (tick - this.startTick) % TICKS_PER_SECOND === 0;
    for (const entity of live) {
      if (entity.dead) continue;
      repairs += entity.repairs;
      if (
        !finite(entity.position) ||
        !finite(entity.velocity) ||
        !Number.isFinite(entity.speed)
      ) {
        this.violation(
          this.nonFinite,
          `tick ${String(tick)}: ${String(entity.id)} (${entity.specKey})`,
        );
      }
      if (entity.kind === "ship") {
        this.observeShip(entity, isLive, second, tick);
      }
    }
    this.repairsMax = Math.max(this.repairsMax, repairs);
    if (second) this.prune(tick);
  }

  /** Every AI ship that left is accounted for. */
  private observeDepartures(
    removedNow: readonly EntityId[],
    destroyedNow: ReadonlySet<EntityId>,
    jumpedNow: ReadonlySet<EntityId>,
    tick: number,
  ): void {
    const retiredNow = new Set<EntityId>();
    for (const { id, reason } of retirements.splice(0)) {
      retiredNow.add(id);
      this.retireReasons[reason] = (this.retireReasons[reason] ?? 0) + 1;
      const landing = this.landing.get(id);
      if (landing !== undefined && reason === "landed") {
        landing.outcome ??= "landed";
      }
      if (reason === "jumped" && !jumpedNow.has(id)) {
        this.violation(
          this.unaccounted,
          `tick ${String(tick)}: ${String(id)} retired as jumped without shipJumpedOut`,
        );
      }
    }
    for (const id of removedNow) {
      const seen = this.seen.get(id);
      if (
        seen?.kind === "ship" &&
        seen.hadAi &&
        !destroyedNow.has(id) &&
        !retiredNow.has(id)
      ) {
        this.violation(
          this.unaccounted,
          `tick ${String(tick)}: AI ship ${String(id)} (${seen.specKey}) left with no kill and no retire reason`,
        );
      }
      this.forget(id);
    }
  }

  /** One live ship after a step: its wake, its targets and its energy. */
  private observeShip(
    entity: Entity,
    isLive: (id: EntityId) => boolean,
    second: boolean,
    tick: number,
  ): void {
    const ai = entity.ai;
    if (ai !== null) {
      const launchEnd = launchEndTick(ai);
      const verdict = wakeVerdict(
        {
          wakeTick: ai.wakeTick,
          nextThinkTick: ai.nextThinkTick,
          launchEnd,
          landing:
            entity.nav.behaviour === "LAND_ON_PLANET" ||
            (entity.nav.behaviour === "AVOID_COLLISION" &&
              entity.steer.saved?.behaviour === "LAND_ON_PLANET"),
        },
        tick,
      );
      if (verdict === "launchPause") {
        this.launchTicks.set(
          entity.id,
          (this.launchTicks.get(entity.id) ?? 0) + 1,
        );
      } else if (verdict === "landing") {
        const record = this.landing.get(entity.id);
        if (record === undefined) {
          this.landing.set(entity.id, {
            id: entity.id,
            specKey: entity.specKey,
            first: tick,
            last: tick,
            outcome: null,
          });
        } else record.last = tick;
      } else if (verdict === "asleep") {
        this.violation(
          this.asleep,
          `tick ${String(tick)}: ${String(entity.id)} (${entity.specKey}) next ${String(ai.nextThinkTick)} wake ${String(ai.wakeTick)}${launchEnd !== 0 ? ` launch end ${String(launchEnd)}` : ""}`,
        );
      }
    }
    const target = entity.nav.targetId;
    const defense = ai === null ? [] : defenseTargets(ai, isLive);
    if (target === PLAYER_ID || defense.includes(PLAYER_ID)) {
      this.biasFirst ??= `tick ${String(tick)}: ${String(entity.id)} (${entity.specKey}, ${entity.role ?? ""}) ${target === PLAYER_ID ? "targets" : "defends against"} the player`;
    }
    if (target !== NO_ENTITY || defense.length > 0) {
      let map = this.hostileTicks.get(entity.id);
      if (map === undefined) {
        map = new Map();
        this.hostileTicks.set(entity.id, map);
      }
      if (target !== NO_ENTITY) map.set(target, tick);
      for (const other of defense) map.set(other, tick);
    }
    if (!second) return;
    let ring = this.energy.get(entity.id);
    if (ring === undefined) {
      ring = { values: [], next: 0 };
      this.energy.set(entity.id, ring);
    }
    if (ring.values.length < ENERGY_SAMPLES) ring.values.push(entity.energy);
    else ring.values[ring.next] = entity.energy;
    ring.next = (ring.next + 1) % ENERGY_SAMPLES;
  }

  /** Drop the hostility entries older than the evidence window. */
  private prune(tick: number): void {
    for (const map of this.hostileTicks.values()) {
      for (const [other, at] of map) {
        if (tick - at > EVIDENCE_TICKS) map.delete(other);
      }
    }
  }

  /** Forget a ship that left (its seen kind stays: ids are never reused). */
  private forget(id: EntityId): void {
    this.hostileTicks.delete(id);
    this.energy.delete(id);
    this.refs.delete(id);
  }

  /** Put one `shipDestroyed` in its class (the frozen soak's, in its order). */
  private classify(
    event: Extract<SimEvent, { kind: "shipDestroyed" }>,
    lethalSource: EntityId | undefined,
    tick: number,
  ): void {
    const victim = this.refs.get(event.id);
    const killer = event.killer;
    const source = lethalSource ?? null;
    const sourceKind = source === null ? "none" : this.sourceKind(source);
    const attack = this.lastAttack.get(event.id);
    const inFight =
      attack !== undefined && tick - attack.tick <= EVIDENCE_TICKS;
    let cls: DestructionClass;
    if (killer !== NO_ENTITY) {
      cls = this.hostile(killer, event.id, tick) ? "1a" : "1b";
    } else if (
      source !== null &&
      source !== event.id &&
      sourceKind === "ship" &&
      this.twin.world.store.get(source)?.dead !== false
    ) {
      cls = "2";
    } else if (
      source !== null &&
      source !== event.id &&
      sourceKind !== "ship" &&
      sourceKind !== "player" &&
      sourceKind !== "none" &&
      inFight
    ) {
      cls = "3";
    } else if (source === MAIN_STATION_ID && !inFight) {
      cls = "4";
    } else {
      cls = "5";
    }
    this.destroyed += 1;
    this.classes[cls] += 1;
    if (cls !== "1b" && cls !== "4" && cls !== "5") return;
    const stage =
      victim?.ai == null ? null : (dockInstruction(victim.ai)?.stage ?? null);
    if (cls === "4" && (stage === null || !D28_STAGES.has(stage))) {
      this.d28OutsideShape += 1;
    }
    const ring = this.energy.get(event.id);
    const killerShip = this.twin.world.store.get(killer);
    this.kills.push({
      tick,
      victim: event.id,
      victimSpec: event.specKey,
      victimRole: this.seen.get(event.id)?.role ?? "",
      cls,
      killerSpec: killer === NO_ENTITY ? "" : this.describeSpec(killer),
      lethalSourceKind: sourceKind,
      detail: {
        speed: victim?.speed ?? null,
        behaviour: victim?.nav.behaviour ?? null,
        position: victim?.position ?? null,
        stationDistance:
          victim === undefined
            ? null
            : length(sub(victim.position, this.twin.layout.station.position)),
        dockStage: stage,
        energy30s:
          ring === undefined
            ? []
            : [
                ...ring.values.slice(ring.next),
                ...ring.values.slice(0, ring.next),
              ],
        ...(cls === "1b"
          ? {
              relativeSpeed:
                killerShip === undefined
                  ? null
                  : length(sub(shipVelocity(killerShip), event.velocity)),
              killerBehaviour: killerShip?.nav.behaviour ?? null,
              killerTargets30s: [
                ...(this.hostileTicks.get(killer)?.entries() ?? []),
              ],
              victimTargets30s: [
                ...(this.hostileTicks.get(event.id)?.entries() ?? []),
              ],
              killerLastShot: this.lastShot.get(killer) ?? null,
              victimLastShot: this.lastShot.get(event.id) ?? null,
            }
          : {}),
      },
    });
  }

  /** Hostility evidence: the victim was a target or defense target, or the killer fired, within the window. */
  private hostile(killer: EntityId, victim: EntityId, tick: number): boolean {
    const at = this.hostileTicks.get(killer)?.get(victim);
    if (at !== undefined && tick - at <= EVIDENCE_TICKS) return true;
    const shot = this.lastShot.get(killer);
    return shot !== undefined && tick - shot <= EVIDENCE_TICKS;
  }

  /** The kind of a lethal source: player, station, buoy, ship, cargo, wreckage or unknown. */
  private sourceKind(id: EntityId): string {
    if (id === NO_ENTITY) return "none";
    if (id === PLAYER_ID) return "player";
    if (id === MAIN_STATION_ID) return "station";
    if (id < FIRST_DYNAMIC_ID) return "buoy";
    return this.seen.get(id)?.kind ?? "unknown";
  }

  private describeSpec(id: EntityId): string {
    if (id === PLAYER_ID) return "player";
    return this.seen.get(id)?.specKey ?? this.sourceKind(id);
  }

  private violation(list: string[], line: string): void {
    if (list.length < KEEP) list.push(line);
    else if (list.length === KEEP) list.push("...");
  }

  /** The landing-wake rule's end check: every exempted ship landed or died. */
  private judgeLandings(): void {
    const diedEarly = this.playerDestroyed !== null && this.steps < SOAK_STEPS;
    for (const landing of this.landing.values()) {
      if (landing.outcome !== null) continue;
      const live = this.twin.world.store.get(landing.id)?.dead === false;
      if (live && diedEarly) continue;
      this.violation(
        this.asleep,
        `end: ${String(landing.id)} (${landing.specKey}) ${live ? "still live" : "left without a landed retire or a kill"} after its exempted ticks ${String(landing.first)}-${String(landing.last)}`,
      );
    }
  }

  /** The run's report, printed as one line, then in short. */
  finish(): RunReport {
    const { state, world, combat } = this.twin;
    this.judgeLandings();
    const arrivals = [this.startTick, ...this.arrivals, state.tick];
    const meanLiveAtSkip: Record<string, number> = {};
    if (this.skipFires > 0) {
      for (const [kind, sum] of Object.entries(this.liveAtSkips)) {
        meanLiveAtSkip[kind] = sum / this.skipFires;
      }
    }
    const report: RunReport = {
      label: this.label,
      ticksFlown: state.tick - this.startTick,
      finalHash: hashWorld(state, world, combat),
      peak: this.peak,
      peakTick: this.peakTick,
      peakByKind: this.peakByKind,
      seriesPerMinute: this.series,
      fires: this.fires,
      outcomesByGate: this.outcomesByGate,
      outcomes: this.outcomes,
      firingGates: this.firings.length,
      starvation: starvation(this.firings, this.startTick, state.tick),
      longestWithoutArrivalSeconds:
        Math.max(
          ...arrivals
            .slice(1)
            .map((tick, index) => tick - (arrivals[index] ?? tick)),
        ) / TICKS_PER_SECOND,
      meanLiveAtSkip,
      queuedTrafficPeak: this.queuedPeak,
      costAll: costOf(this.costs.subarray(0, this.steps)),
      costOnFireTicks: costOf(Float64Array.from(this.fireCosts)),
      debrisDrawn: { ...debrisCounts.drawn },
      debrisSpawned: { ...debrisCounts.spawned },
      wrecksSuppressed: debrisCounts.drawn.wreck - debrisCounts.spawned.wreck,
      worldGroupsPeak: this.groupsPeak,
      nextId: world.store.nextId,
      injectedKills: this.injected,
      missedInjections: this.missed,
      destroyed: this.destroyed,
      classes: this.classes,
      d28OutsideShape: this.d28OutsideShape,
      kills: this.kills,
      retireReasons: this.retireReasons,
      landings: [...this.landing.values()]
        .map(
          (l) =>
            `${String(l.id)} (${l.specKey}) ${String(l.first)}-${String(l.last)} ${l.outcome ?? "still landing"}`,
        )
        .join("; "),
      launchPauses: [...this.launchTicks]
        .map(([id, ticks]) => `${String(id)}: ${String(ticks)}`)
        .join("; "),
      commsTotal: this.commsTicks.length,
      commsMaxInWindow: this.commsMaxInWindow(),
      playerDestroyed: this.playerDestroyed,
      aiFaulted: this.aiFaulted,
      aiDropped: world.aiDropped,
      repairsMax: this.repairsMax,
      playerAlive: state.mode !== "dead",
      nonFinite: this.nonFinite,
      asleep: this.asleep,
      unaccounted: this.unaccounted,
      biasFirst: this.biasFirst,
      playerHits: this.playerHits,
    };
    console.log(`REPOP-SOAK-REPORT ${JSON.stringify(report)}`);
    console.log(summaryOf(report));
    return report;
  }

  /** The most comms messages within any `FLOOD_WINDOW_TICKS`. */
  private commsMaxInWindow(): number {
    let most = 0;
    let from = 0;
    for (const [i, at] of this.commsTicks.entries()) {
      while ((this.commsTicks[from] ?? at) <= at - FLOOD_WINDOW_TICKS) {
        from += 1;
      }
      most = Math.max(most, i - from + 1);
    }
    return most;
  }
}

// The pass rules every run shares.

function assertRun(report: RunReport): void {
  expect(report.ticksFlown).toBeGreaterThan(0);
  expect(report.fires).toBeGreaterThan(0);
  expect(report.injectedKills).toBeGreaterThan(0);
  expect(report.aiFaulted).toBe(0);
  expect(report.aiDropped).toBeLessThanOrEqual(AI_DROPPED_BOUND);
  expect(report.repairsMax).toBe(0);
  expect(report.nonFinite).toEqual([]);
  expect(report.asleep).toEqual([]);
  expect(report.unaccounted).toEqual([]);
  expect(report.destroyed).toBeGreaterThanOrEqual(DESTRUCTION_FLOOR);
  expect(report.playerAlive || report.playerDestroyed !== null).toBe(true);
}

/** A reading run is out of the player's reach (not biased) and flew the whole soak. */
function assertReading(report: RunReport): void {
  expect(report.playerAlive).toBe(true);
  expect(report.biasFirst).toBeNull();
  expect(report.playerHits).toBe(0);
  expect(report.ticksFlown).toBe(SOAK_STEPS);
}

// Helpers

/** The debris context the step builds for a kill, without the player. */
function debrisContextOf(twin: AiWorldTwin): DebrisContext {
  const combat = twin.options.combat;
  const content = combat?.debris;
  if (content === undefined) throw new Error("the twin carries no debris");
  return {
    tick: twin.state.tick,
    content,
    layout: twin.layout,
    ...(combat?.hulls === undefined ? {} : { octrees: combat.hulls }),
  };
}

/** A gate's ordinal, place and builders. */
function gateName(ordinal: number): string {
  const gate = REPOPULATOR_GATES[ordinal];
  if (gate === undefined) return String(ordinal);
  const { call, place } = gate;
  const builder =
    call.kind === "single" ? call.builder : `${call.below}/${call.otherwise}`;
  return `${String(ordinal)} ${builder} (${place})`;
}

/** The reading the outcome rules take, timed inside the wrapper and with no frame sample. */
function soakReading(report: RunReport): SoakReading {
  return {
    peakLiveEntities: report.peak.total,
    longestStarvationSeconds: report.starvation.windowSeconds,
    firingGates: report.firingGates,
    ceilingSkippedGates: report.outcomes["ceiling-skipped"],
    timing: {
      kind: "valid",
      stepP99Ms: report.costAll.p99Ms,
      frameP95Ms: undefined,
    },
  };
}

function describeOutcome(outcome: SoakOutcome | undefined): string {
  if (outcome === undefined) return "no reading";
  return outcome.kind === "stop"
    ? `stop (${outcome.reasons.join(", ")})`
    : outcome.kind;
}

function summaryOf(report: RunReport): string {
  const { starvation: starved, costAll, costOnFireTicks: onFire } = report;
  const skips = report.outcomes["ceiling-skipped"];
  const share = report.firingGates === 0 ? 0 : skips / report.firingGates;
  const boundsFree =
    report.worldGroupsPeak < MAX_WORLD_GROUPS / 2
      ? "so no refusal was the world's own bounds"
      : "so a refusal may have been the world's own bounds";
  return [
    `REPOP-SOAK-SUMMARY ${report.label}: ticks ${String(report.ticksFlown)}, hash ${report.finalHash}`,
    `peak ${String(report.peak.total)} live at tick ${String(report.peakTick)} ${JSON.stringify(report.peak)} (stop at ${String(RAISE_PEAK_ENTITIES)}; the ceiling is ${String(REPOPULATION_ENTITY_LIMIT)}, ${String(COMMITTED_REPOPULATION_ENTITY_LIMIT)} when committed)`,
    `fires ${String(report.fires)}, firing gates ${String(report.firingGates)}, ${JSON.stringify(report.outcomes)}`,
    `ceiling-skipped ${String(skips)} of ${String(report.firingGates)} = ${share.toFixed(3)} (stop above ${String(STARVATION_SKIP_FRACTION)})`,
    `starvation window ${starved.windowSeconds.toFixed(1)} s (stop above ${String(STARVATION_WINDOW_SECONDS)}); first refusal to next firing ${starved.refusedToNextSeconds.toFixed(1)} s; first refusal to last ${starved.refusedToRefusedSeconds.toFixed(1)} s; longest without an arrival ${report.longestWithoutArrivalSeconds.toFixed(1)} s`,
    `queued traffic and patrols peak ${String(report.queuedTrafficPeak)}, queue-full ${String(report.outcomes["queue-full"])}`,
    `stepSim mean ${costAll.meanMs.toFixed(3)} p99 ${costAll.p99Ms.toFixed(3)} max ${costAll.maxMs.toFixed(3)} ms (stop above p99 ${String(STEP_P99_BUDGET_MS)}); on ${String(onFire.steps)} fire ticks mean ${onFire.meanMs.toFixed(3)} p99 ${onFire.p99Ms.toFixed(3)} max ${onFire.maxMs.toFixed(3)} ms`,
    `wrecks drawn ${String(report.debrisDrawn["wreck"])}, suppressed ${String(report.wrecksSuppressed)}`,
    `world groups peak ${String(report.worldGroupsPeak)} of ${String(MAX_WORLD_GROUPS)}, next id ${String(report.nextId)}, ${boundsFree}`,
    `kills injected ${String(report.injectedKills)} (missed ${String(report.missedInjections)}), others ${String(report.destroyed)} ${JSON.stringify(report.classes)}`,
  ].join("\n  ");
}

function costOf(values: Float64Array): CostReport {
  return {
    steps: values.length,
    meanMs: mean(values),
    p99Ms: p99(values),
    maxMs: values.reduce((most, value) => Math.max(most, value), 0),
  };
}

function finite(v: Vec3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function mean(values: Float64Array): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

function p99(values: Float64Array): number {
  const sorted = Float64Array.from(values).sort();
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] ?? 0
  );
}
