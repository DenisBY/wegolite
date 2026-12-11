// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The runner of the Phase 26 traffic acceptance run (QUAL-12, AI-13; plan
 * 26-15): one seed of full traffic, every step judged by the rules R1 to R8
 * and the run floors of `./thresholds-traffic.ts`, which holds every limit and
 * definition. Frozen and pinned with that file (`TRAFFIC_HARNESS_FILES` in
 * `tests/guards/frozen-harness.test.ts`) before its first run.
 *
 * 1. `trafficTwin` builds the world of a seed: the Node twin with the priority
 *    AI, fire, collisions and repopulation on, and the player put to rest
 *    before the first step at the point the populated soak parks it at
 *    (`farPoint`, `tests/measure/soak.measure.ts`), out of every ship's reach.
 * 2. `sampleTrafficStep` copies what the rules read of a world after a step.
 * 3. `TrafficObserver` judges the samples, one method per rule. It reads only
 *    samples, so a planted fault in a copy of one shows that its rule fails
 *    (`./traffic-run.test.ts`).
 * 4. `runTrafficSeed` runs a seed twice, the second time bare, for R8.
 *
 * A run whose player is targeted, hit or lost is not the run the thresholds
 * define; it fails as `player`, apart from the eight rules.
 *
 * Test-only: it reads the public state and events of the simulation and
 * changes neither.
 */

import { SCANNER_RANGE } from "../../src/sim/ai/priority/helpers.js";
import {
  defenseTargets,
  dockInstruction,
  isStarted,
  launchEndTick,
} from "../../src/sim/ai/priority/state.js";
import { MAX_AI_TICK } from "../../src/sim/ai/time.js";
import type { SimEvent } from "../../src/sim/events.js";
import {
  add,
  cross,
  dot,
  length,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Quat, Vec3 } from "../../src/sim/math.js";
import type { RepopulationFacts } from "../../src/sim/npc/stats.js";
import type { Entity } from "../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_GROUP_ID,
} from "../../src/sim/world/ids.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { REPOPULATION_ENTITY_LIMIT } from "../../src/sim/world/limits.js";
import { STATION_PATROL_ROLE } from "../../src/sim/world/population/police.js";
import { planForGate } from "../../src/sim/world/population/repop-plans.js";
import { REPOPULATOR_GATES } from "../../src/sim/world/population/repop-table.js";
import type { RepopPlace } from "../../src/sim/world/population/repop-table.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import type { World } from "../../src/sim/world/world.js";
import { aiWorldTwin, placePlayerNear, treeOf } from "../helpers/ai-world.js";
import type { AiWorldTwin, AiWorldTwinOptions } from "../helpers/ai-world.js";
import {
  IDLE_WINDOW_TICKS,
  MAX_AI_DROPPED,
  MAX_IDLE_WINDOWS,
  MAX_LIVE_ENTITIES,
  MAX_REPAIRS,
  THINK_FLOOR_MIN_LIFE_TICKS,
  TRAFFIC_HORIZON_TICKS,
  TRAFFIC_RULES,
  TRAFFIC_RUN_FLOORS,
} from "./thresholds-traffic.js";
import type { TrafficRule, TrafficSeed } from "./thresholds-traffic.js";

// ---------------------------------------------------------------------------
// The sample of one step

/** What the rules read of a ship with a priority AI. */
export interface PriorityAiSample {
  readonly tree: string;
  /** The AI's initialisation think has run. */
  readonly started: boolean;
  /** The reconsider wake, 0 for none. */
  readonly wakeTick: number;
  readonly nextThinkTick: number;
}

/** What the rules read of a ship. */
export interface ShipSample {
  readonly role: string;
  /** The native behaviour. */
  readonly behaviour: Entity["nav"]["behaviour"];
  /** In `LAND_ON_PLANET`, or in `AVOID_COLLISION` saved from it. */
  readonly landing: boolean;
  /** Holding docking instructions. */
  readonly docking: boolean;
  /** The end of its launch from the station, 0 when it is not launching. */
  readonly launchEnd: number;
  /** The primary target, `NO_ENTITY` for none. */
  readonly targetId: EntityId;
  /** The leader of its group, `NO_ENTITY` for none. */
  readonly leaderId: EntityId;
  /** The player is one of its defence targets. */
  readonly defendsAgainstPlayer: boolean;
  /** Null for a ship with no priority AI. */
  readonly ai: PriorityAiSample | null;
}

/** What the rules read of a live entity. */
export interface EntitySample {
  readonly id: EntityId;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly orientation: Quat;
  /** The world-record repairs made to it. */
  readonly repairs: number;
  /** Null for a pod, a plate or a wreck. */
  readonly ship: ShipSample | null;
}

/** A group the repopulator admitted, with the room it was admitted to. */
export interface Admission {
  readonly gate: number;
  readonly place: RepopPlace;
  readonly ships: number;
  /** The live entities and queued traffic and patrol ships before it. */
  readonly occupied: number;
}

/** One step as the rules see it. */
export interface TrafficStep {
  readonly tick: number;
  readonly events: readonly SimEvent[];
  readonly aiDropped: number;
  readonly entities: readonly EntitySample[];
  readonly admissions: readonly Admission[];
  /** The traffic ships waiting in the station's launch queue. */
  readonly queuedTraffic: number;
}

/**
 * The entities the repopulation limit counts: every live one, and the traffic
 * and patrol ships waiting in the station's launch queue. Counted here rather
 * than by the simulation's own helper, which R7 judges.
 */
export function occupiedRoom(world: World): number {
  const live = world.store.live.filter((entity) => !entity.dead).length;
  const queued = (world.station.pending ?? []).filter(
    ({ kind }) => kind === "traffic" || kind === "patrol",
  ).length;
  return live + queued;
}

/**
 * The sample of `twin` after a step that returned `events`. `occupiedBefore`
 * is `occupiedRoom` before that step: the repopulator fires first in a step,
 * so it is the room the step's first group was admitted to.
 */
export function sampleTrafficStep(
  twin: AiWorldTwin,
  events: readonly SimEvent[],
  occupiedBefore: number,
): TrafficStep {
  const { world } = twin;
  return {
    tick: twin.state.tick,
    events,
    aiDropped: world.aiDropped,
    entities: world.store.live
      .filter((entity) => !entity.dead)
      .map((entity) => sampleEntity(world, entity)),
    admissions: admissionsOf(
      events,
      twin.options.repopulation,
      world.worldSeed,
      occupiedBefore,
    ),
    queuedTraffic: (world.station.pending ?? []).filter(
      ({ kind }) => kind === "traffic",
    ).length,
  };
}

function sampleEntity(world: World, entity: Entity): EntitySample {
  return {
    id: entity.id,
    position: entity.position,
    velocity: entity.velocity,
    orientation: entity.orientation,
    repairs: entity.repairs,
    ship: entity.kind === "ship" ? sampleShip(world, entity) : null,
  };
}

function sampleShip(world: World, entity: Entity): ShipSample {
  const { ai, nav } = entity;
  const isLive = (id: EntityId): boolean =>
    id === PLAYER_ID || world.store.get(id) !== undefined;
  const tree = treeOf(entity);
  return {
    role: entity.role ?? "",
    behaviour: nav.behaviour,
    landing:
      nav.behaviour === "LAND_ON_PLANET" ||
      (nav.behaviour === "AVOID_COLLISION" &&
        entity.steer.saved?.behaviour === "LAND_ON_PLANET"),
    docking: ai !== null && dockInstruction(ai) !== null,
    launchEnd: ai === null ? 0 : launchEndTick(ai),
    targetId: nav.targetId,
    leaderId: leaderOf(world, entity),
    defendsAgainstPlayer:
      ai !== null && defenseTargets(ai, isLive).includes(PLAYER_ID),
    ai:
      ai?.aiKey === "priority"
        ? {
            tree: typeof tree === "string" ? tree : "",
            started: isStarted(ai),
            wakeTick: ai.wakeTick,
            nextThinkTick: ai.nextThinkTick,
          }
        : null,
  };
}

/**
 * The live leader of `ship`'s group: the mother of an escort, the main
 * station for its own group, or the leader its group's record names.
 */
function leaderOf(world: World, ship: Entity): EntityId {
  if (world.store.get(ship.ownerId) !== undefined) return ship.ownerId;
  if (ship.groupId === STATION_GROUP_ID) return MAIN_STATION_ID;
  const leader = world.groups.find(({ id }) => id === ship.groupId)?.leader;
  return leader !== undefined && world.store.get(leader) !== undefined
    ? leader
    : NO_ENTITY;
}

/** The groups `events` say were created, in the order the gates were settled. */
function admissionsOf(
  events: readonly SimEvent[],
  facts: RepopulationFacts | undefined,
  worldSeed: number,
  occupiedBefore: number,
): readonly Admission[] {
  const admissions: Admission[] = [];
  let occupied = occupiedBefore;
  for (const event of events) {
    if (event.kind !== "repopulated") continue;
    for (const { gate, outcome } of event.gates) {
      if (outcome !== "created") continue;
      const place = REPOPULATOR_GATES[gate]?.place;
      const plan =
        facts === undefined
          ? undefined
          : planForGate(facts, worldSeed, event.roll, gate);
      if (place === undefined || plan === undefined) {
        throw new Error(`gate ${String(gate)} created a group with no plan`);
      }
      const ships = plan.ships.length;
      admissions.push({ gate, place, ships, occupied });
      occupied += ships;
    }
  }
  return admissions;
}

// ---------------------------------------------------------------------------
// The observer

/** What a seed can fail: a rule, or the run's own condition. */
export type BreachId = TrafficRule["id"] | "player";

/** The violations of one rule: how many, and the first few in words. */
export interface Violations {
  readonly count: number;
  readonly first: readonly string[];
}

/** What one seed adds to the run floors. */
export interface SeedFloors {
  readonly witchpointArrivals: number;
  readonly stationTrafficLaunches: number;
  readonly planetLaunches: number;
  readonly shipsDestroyed: number;
  /** The fewest thinks of a judged priority ship; null when none was judged. */
  readonly thinksPerLivedPriorityShip: number | null;
}

/** What a seed shows beyond its rules and floors; nothing here is judged. */
export interface SeedReadings {
  readonly steps: number;
  readonly peakLive: number;
  /** The most steps in a row a ship of R5's kind was idle. */
  readonly longestIdle: number;
  /** Ship-steps R4 exempted, per reason. */
  readonly wakeExemptions: {
    readonly landing: number;
    readonly launchPause: number;
  };
  readonly judgedPriorityShips: number;
  /** Priority ships with no think that the floor does not judge. */
  readonly unjudgedWithoutThink: number;
  /** The ships that thought, per behaviour tree. */
  readonly shipsPerTree: Readonly<Record<string, number>>;
  /** Station patrol ships launched during the run. */
  readonly patrolLaunches: number;
}

/** Everything one seed is judged by. */
export interface SeedReport {
  readonly seed: string;
  readonly violations: Readonly<Record<BreachId, Violations>>;
  readonly floors: SeedFloors;
  readonly readings: SeedReadings;
  readonly finalHash: string;
  readonly elapsedMs: number;
}

/** How many violations of a rule are kept in words. */
const KEPT_VIOLATIONS = 5;

/** The rules in order, then the run's condition. */
const BREACH_IDS: readonly BreachId[] = [
  ...TRAFFIC_RULES.map(({ id }) => id),
  "player",
];

/** The violations one seed allows; R5's windows are counted, each step of the others. */
const ALLOWED: Partial<Record<BreachId, number>> = { R5: MAX_IDLE_WINDOWS };

/** A priority ship's thinks so far. */
interface ThinkRecord {
  ai: PriorityAiSample;
  thinks: number;
  /** The steps it was seen outside its launch pause. */
  steps: number;
}

/** Judges one run, step by step. */
export class TrafficObserver {
  private readonly violations = new Map<
    BreachId,
    { count: number; first: string[] }
  >();
  private readonly idleSteps = new Map<EntityId, number>();
  private readonly thinkers = new Map<EntityId, ThinkRecord>();
  private readonly known = new Set<EntityId>();
  private readonly shipsPerTree = new Map<string, number>();
  private readonly arrivals = new Map<RepopPlace, number>();
  private queuedTraffic = 0;
  private stationTrafficLaunches = 0;
  private patrolLaunches = 0;
  private shipsDestroyed = 0;
  private steps = 0;
  private peakLive = 0;
  private longestIdle = 0;
  private landingExempt = 0;
  private launchPauseExempt = 0;

  /** Take the world as it is before the first step; nothing is judged. */
  start(step: TrafficStep): void {
    this.noteShips(step);
  }

  /** Judge one step. */
  observe(step: TrafficStep): void {
    this.steps += 1;
    this.judgeFaults(step);
    this.judgeRecords(step);
    this.judgeFinite(step);
    this.judgeWakes(step);
    this.judgeIdle(step);
    this.judgeCapacity(step);
    this.judgeAdmissions(step);
    this.judgePlayer(step);
    this.tallyArrivals(step);
    this.noteShips(step);
  }

  /** R8: the final hashes of the seed's two runs. */
  judgeHashes(first: string, second: string): void {
    if (first !== second) {
      this.violate("R8", `the runs end with ${first} and ${second}`);
    }
  }

  /** The player was lost: the run ended before its horizon. */
  playerLost(tick: number, mode: string): void {
    this.violate("player", `tick ${String(tick)}: the player is ${mode}`);
  }

  /** The seed's report. */
  report(seed: string, finalHash: string, elapsedMs: number): SeedReport {
    const judged = [...this.thinkers.values()].filter(
      ({ steps }) => steps >= THINK_FLOOR_MIN_LIFE_TICKS,
    );
    const rest = [...this.thinkers.values()].filter(
      ({ steps }) => steps < THINK_FLOOR_MIN_LIFE_TICKS,
    );
    return {
      seed,
      violations: this.violationTable(),
      floors: {
        witchpointArrivals: this.arrivals.get("wormhole") ?? 0,
        stationTrafficLaunches: this.stationTrafficLaunches,
        planetLaunches: this.arrivals.get("planet") ?? 0,
        shipsDestroyed: this.shipsDestroyed,
        thinksPerLivedPriorityShip:
          judged.length === 0
            ? null
            : judged.reduce(
                (least, { thinks }) => Math.min(least, thinks),
                Infinity,
              ),
      },
      readings: {
        steps: this.steps,
        peakLive: this.peakLive,
        longestIdle: this.longestIdle,
        wakeExemptions: {
          landing: this.landingExempt,
          launchPause: this.launchPauseExempt,
        },
        judgedPriorityShips: judged.length,
        unjudgedWithoutThink: rest.filter(({ thinks }) => thinks === 0).length,
        shipsPerTree: Object.fromEntries([...this.shipsPerTree].sort()),
        patrolLaunches: this.patrolLaunches,
      },
      finalHash,
      elapsedMs,
    };
  }

  private violate(id: BreachId, text: string): void {
    const entry = this.violations.get(id) ?? { count: 0, first: [] };
    entry.count += 1;
    if (entry.first.length < KEPT_VIOLATIONS) entry.first.push(text);
    this.violations.set(id, entry);
  }

  private violationTable(): Record<BreachId, Violations> {
    const of = (id: BreachId): Violations =>
      this.violations.get(id) ?? { count: 0, first: [] };
    return {
      R1: of("R1"),
      R2: of("R2"),
      R3: of("R3"),
      R4: of("R4"),
      R5: of("R5"),
      R6: of("R6"),
      R7: of("R7"),
      R8: of("R8"),
      player: of("player"),
    };
  }

  /** R1. */
  private judgeFaults({ tick, events }: TrafficStep): void {
    for (const event of events) {
      if (event.kind !== "aiFaulted") continue;
      this.violate(
        "R1",
        `tick ${String(tick)}: ship ${String(event.id)} faulted at ${event.site}`,
      );
    }
  }

  /** R2. */
  private judgeRecords({ tick, aiDropped, entities }: TrafficStep): void {
    const repairs = entities.reduce((sum, entity) => sum + entity.repairs, 0);
    if (aiDropped > MAX_AI_DROPPED || repairs > MAX_REPAIRS) {
      this.violate(
        "R2",
        `tick ${String(tick)}: ${String(aiDropped)} dropped, ${String(repairs)} repairs`,
      );
    }
  }

  /** R3. */
  private judgeFinite({ tick, entities }: TrafficStep): void {
    for (const { id, position, velocity, orientation } of entities) {
      if (
        Number.isFinite(
          position.x +
            position.y +
            position.z +
            velocity.x +
            velocity.y +
            velocity.z +
            orientation.w +
            orientation.x +
            orientation.y +
            orientation.z,
        )
      ) {
        continue;
      }
      this.violate(
        "R3",
        `tick ${String(tick)}: entity ${String(id)} is not finite`,
      );
    }
  }

  /** R4, with the frozen soak's predicates. */
  private judgeWakes({ tick, entities }: TrafficStep): void {
    for (const { id, ship } of entities) {
      if (ship === null || ship.ai === null) continue;
      const { wakeTick, nextThinkTick } = ship.ai;
      const cancelled = wakeTick === 0 && nextThinkTick === MAX_AI_TICK;
      if (cancelled && ship.landing) {
        this.landingExempt += 1;
        continue;
      }
      if (cancelled && ship.launchEnd > tick) {
        this.launchPauseExempt += 1;
        continue;
      }
      const pending = nextWake(ship.ai);
      if (pending >= tick && pending < MAX_AI_TICK) continue;
      this.violate(
        "R4",
        `tick ${String(tick)}: ship ${String(id)} (${ship.ai.tree}, ${ship.behaviour}) has no pending wake (${String(wakeTick)}, ${String(nextThinkTick)})`,
      );
    }
  }

  /** R5. */
  private judgeIdle({ tick, entities }: TrafficStep): void {
    for (const { id, ship } of entities) {
      if (ship === null || !idlesWithCause(id, ship)) {
        this.idleSteps.delete(id);
        continue;
      }
      const steps = (this.idleSteps.get(id) ?? 0) + 1;
      this.idleSteps.set(id, steps);
      this.longestIdle = Math.max(this.longestIdle, steps);
      if (steps === IDLE_WINDOW_TICKS + 1) {
        this.violate(
          "R5",
          `tick ${String(tick)}: ship ${String(id)} (${ship.ai?.tree ?? ship.role}, target ${String(ship.targetId)}, leader ${String(ship.leaderId)}) idle for ${String(steps)} steps`,
        );
      }
    }
  }

  /** R6. */
  private judgeCapacity({ tick, entities }: TrafficStep): void {
    this.peakLive = Math.max(this.peakLive, entities.length);
    if (entities.length > MAX_LIVE_ENTITIES) {
      this.violate(
        "R6",
        `tick ${String(tick)}: ${String(entities.length)} live entities`,
      );
    }
  }

  /** R7. */
  private judgeAdmissions({ tick, admissions }: TrafficStep): void {
    for (const { gate, ships, occupied } of admissions) {
      if (occupied + ships <= REPOPULATION_ENTITY_LIMIT) continue;
      this.violate(
        "R7",
        `tick ${String(tick)}: gate ${String(gate)} admitted ${String(ships)} ships to ${String(occupied)}`,
      );
    }
  }

  /** The run's condition: the player is never targeted. */
  private judgePlayer({ tick, events, entities }: TrafficStep): void {
    for (const { id, ship } of entities) {
      if (ship?.targetId === PLAYER_ID || ship?.defendsAgainstPlayer === true) {
        this.violate(
          "player",
          `tick ${String(tick)}: ship ${String(id)} (${ship.role}) targets the player`,
        );
      }
    }
    for (const event of events) {
      if (event.kind === "shipHit" && event.target === PLAYER_ID) {
        this.violate(
          "player",
          `tick ${String(tick)}: ship ${String(event.source)} hit the player`,
        );
      }
    }
  }

  /** The floors on arrivals, launches and kills. Read before `noteShips`. */
  private tallyArrivals({
    tick,
    events,
    entities,
    admissions,
    queuedTraffic,
  }: TrafficStep): void {
    for (const { place, ships } of admissions) {
      this.arrivals.set(place, (this.arrivals.get(place) ?? 0) + ships);
    }
    this.shipsDestroyed += events.filter(
      ({ kind }) => kind === "shipDestroyed",
    ).length;
    // The station releases at most one ship in a step, the head of its
    // queue, so a new launching ship is traffic when a traffic entry left the
    // queue in the step (one queued and released in the same step included).
    const launched = entities.find(
      ({ id, ship }) =>
        ship !== null && ship.launchEnd > tick && !this.known.has(id),
    )?.ship;
    const queued = admissions
      .filter(({ place }) => place === "station")
      .reduce((total, { ships }) => total + ships, this.queuedTraffic);
    if (launched === undefined || launched === null) return;
    if (queued > queuedTraffic) this.stationTrafficLaunches += 1;
    else if (launched.role === STATION_PATROL_ROLE) this.patrolLaunches += 1;
  }

  /** The thinks of every priority ship, read from its wakes. */
  private noteShips({ tick, entities, queuedTraffic }: TrafficStep): void {
    this.queuedTraffic = queuedTraffic;
    for (const { id, ship } of entities) {
      this.known.add(id);
      if (ship === null || ship.ai === null) continue;
      const before = this.thinkers.get(id);
      const record = before ?? { ai: ship.ai, thinks: 0, steps: 0 };
      if (thought(before?.ai, ship.ai, tick)) {
        record.thinks += 1;
        if (record.thinks === 1) {
          const { tree } = ship.ai;
          this.shipsPerTree.set(tree, (this.shipsPerTree.get(tree) ?? 0) + 1);
        }
      }
      if (ship.launchEnd <= tick) record.steps += 1;
      record.ai = ship.ai;
      this.thinkers.set(id, record);
    }
  }
}

/** The tick of a ship's next wake. */
function nextWake({ wakeTick, nextThinkTick }: PriorityAiSample): number {
  return wakeTick > 0 ? Math.min(wakeTick, nextThinkTick) : nextThinkTick;
}

/**
 * Whether a ship thought on `tick`: its initialisation think ran, or a wake
 * that had come due is gone.
 */
function thought(
  before: PriorityAiSample | undefined,
  now: PriorityAiSample,
  tick: number,
): boolean {
  if (before?.started !== true) return now.started;
  return nextWake(before) <= tick && nextWake(now) > tick;
}

/** R5's idle ship: idle, with a primary target or a leader other than itself. */
function idlesWithCause(id: EntityId, ship: ShipSample): boolean {
  if (ship.behaviour !== "IDLE") return false;
  if (ship.launchEnd !== 0 || ship.docking || ship.landing) return false;
  return [ship.targetId, ship.leaderId].some(
    (other) => other !== NO_ENTITY && other !== id,
  );
}

// ---------------------------------------------------------------------------
// The verdicts

/** What fails the seed of `report`, in words; empty when it passes. */
export function seedBreaches({ violations }: SeedReport): readonly string[] {
  return BREACH_IDS.flatMap((id) => {
    const { count, first } = violations[id];
    return count > (ALLOWED[id] ?? 0)
      ? [`${id}: ${String(count)} (${first.join("; ")})`]
      : [];
  });
}

/** The run's totals for its floors, over the seeds of `reports`. */
export function floorTotals(reports: readonly SeedReport[]): SeedFloors {
  const sum = (value: (floors: SeedFloors) => number): number =>
    reports.reduce((total, { floors }) => total + value(floors), 0);
  const thinks = reports.flatMap(({ floors }) =>
    floors.thinksPerLivedPriorityShip === null
      ? []
      : [floors.thinksPerLivedPriorityShip],
  );
  return {
    witchpointArrivals: sum((floors) => floors.witchpointArrivals),
    stationTrafficLaunches: sum((floors) => floors.stationTrafficLaunches),
    planetLaunches: sum((floors) => floors.planetLaunches),
    shipsDestroyed: sum((floors) => floors.shipsDestroyed),
    thinksPerLivedPriorityShip:
      thinks.length === 0 ? null : Math.min(...thinks),
  };
}

/** The floors `totals` miss, in words; empty when the run passes. */
export function floorBreaches(totals: SeedFloors): readonly string[] {
  const values: Readonly<Record<string, number | null>> = { ...totals };
  return TRAFFIC_RUN_FLOORS.flatMap(({ id, minimum, text }) => {
    const value = values[id] ?? 0;
    return value < minimum
      ? [`${id}: ${String(value)} below ${String(minimum)} (${text})`]
      : [];
  });
}

// ---------------------------------------------------------------------------
// The run

/** What a test may change of a run; the acceptance run changes nothing. */
export interface TrafficRunOptions {
  /** The steps of a run, `TRAFFIC_HORIZON_TICKS` by default. */
  readonly ticks?: number;
  readonly repopRates?: AiWorldTwinOptions["repopRates"];
}

/** The steps between two pauses that let Vitest's messages through. */
const YIELD_STEPS = 3_600;

/** The name of a seed, as the spec's cases and the log spell it. */
export function seedName({ systemId, epoch }: TrafficSeed): string {
  return `seed ${systemId} epoch ${String(epoch)}`;
}

/** Run `seed` twice, the first time observed, and report it. */
export async function runTrafficSeed(
  seed: TrafficSeed,
  options: TrafficRunOptions = {},
): Promise<SeedReport> {
  const started = Date.now();
  const observer = new TrafficObserver();
  const observed = await runOnce(seed, options, observer);
  const bare = await runOnce(seed, options);
  observer.judgeHashes(observed, bare);
  return observer.report(seedName(seed), observed, Date.now() - started);
}

/** One run of `seed`; its final world hash. */
async function runOnce(
  seed: TrafficSeed,
  { ticks = TRAFFIC_HORIZON_TICKS, repopRates }: TrafficRunOptions,
  observer?: TrafficObserver,
): Promise<string> {
  const twin = trafficTwin(seed, repopRates);
  observer?.start(sampleTrafficStep(twin, [], occupiedRoom(twin.world)));
  for (let i = 0; i < ticks; i += 1) {
    if (i % YIELD_STEPS === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    const occupied = occupiedRoom(twin.world);
    const events = twin.step();
    if (twin.state.mode !== "inFlight") {
      observer?.playerLost(twin.state.tick, twin.state.mode);
      break;
    }
    observer?.observe(sampleTrafficStep(twin, events, occupied));
  }
  return hashWorld(twin.state, twin.world, twin.combat);
}

/** The world of `seed`, with the player at rest out of every ship's reach. */
export function trafficTwin(
  { systemId, epoch }: TrafficSeed,
  repopRates?: AiWorldTwinOptions["repopRates"],
): AiWorldTwin {
  const twin = aiWorldTwin({
    epoch,
    systemId,
    repop: true,
    ...(repopRates === undefined ? {} : { repopRates }),
  });
  placePlayerNear(twin, farPoint(twin.layout), 0);
  return twin;
}

/** The scanner ranges from the witchpoint to the populated soak's far point. */
const FAR_POINT_SCANNER_RANGES = 4;
/** The scanner ranges the point must keep from every body and lane. */
const FAR_POINT_MIN_SCANNER_RANGES = 3;

/**
 * The populated soak's far point (`farPoint` in
 * `tests/measure/soak.measure.ts`): off the plane of the witchpoint, the planet
 * and the sun, away from every lane and body ships fly to.
 */
function farPoint(layout: SystemLayout): Vec3 {
  const origin = layout.witchpoint.position;
  const planet = layout.planet.position;
  const sun = layout.sun.position;
  const normal = cross(sub(planet, origin), sub(sun, origin));
  const n = length(normal);
  const unit = n > 0 ? scale(normal, 1 / n) : vec(0, 1, 0);
  const point = add(
    origin,
    scale(unit, FAR_POINT_SCANNER_RANGES * SCANNER_RANGE),
  );
  const nearest = Math.min(
    length(sub(point, layout.station.position)),
    length(sub(point, planet)) - layout.planet.radius,
    length(sub(point, sun)) - layout.sun.radius,
    segmentDistance(point, origin, planet),
    segmentDistance(point, origin, sun),
    segmentDistance(point, planet, sun),
  );
  if (!(nearest > FAR_POINT_MIN_SCANNER_RANGES * SCANNER_RANGE)) {
    throw new Error(
      `the player's far point is ${String(nearest)} m from a lane or body`,
    );
  }
  return point;
}

/** The distance of `p` from the segment `a` to `b`. */
function segmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a);
  const span = dot(ab, ab);
  const t = span > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / span)) : 0;
  return length(sub(p, add(a, scale(ab, t))));
}
