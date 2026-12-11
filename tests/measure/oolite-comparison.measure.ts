// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Wegolite side of the comparison with headless Oolite, and the verdicts
 * of T1 to T6 (ROADMAP Phase 26, criterion 4; QUAL-13, D-02, D-03; plan
 * 26-16): `npx vitest run --config vitest.measure.config.ts
 * tests/measure/oolite-comparison.measure.ts`, run by hand on the remote test
 * machine. A measurement outside every gate: it prints every verdict and
 * fails only when a run is missing or not a reading, never on a verdict.
 *
 * The systems, the run count, the window, the exclusions, the buckets and the
 * tests are the frozen module's (`./oolite-comparison-thresholds.ts`); the
 * Oolite side is `./oolite-repop-samples.ts`. This header adds only what they
 * leave to this file, written before the first run:
 *
 * - The worlds: `MIN_RUNS_PER_SYSTEM` runs per system, at the lifecycle epochs
 *   1 to that number. A run is the Node twin with repopulation on, from its
 *   first step with a world to `T_END_SECONDS` later.
 * - The player, in the composition runs: at rest 4 scanner ranges off the
 *   plane of the witchpoint, the planet and the sun (the far point of
 *   `./soak.measure.ts`), because Oolite's player was docked: nothing can see
 *   it. A ship that targets it makes the run not a reading, and the run fails.
 * - The censuses: every 20 s from 0 to `T_END_SECONDS`, as the probe's. A
 *   ship's census role is `Entity.role`, its leader is `WorldView.groupLeader`
 *   of its group, its hostile target `WorldView.hasHostileTarget` and its
 *   destination `nav.destination` (the probe's `primaryRole`, `group.leader`,
 *   `hasHostileTarget` and `destination`). Only entities of kind "ship" are
 *   counted; what is dropped on either side is printed as a reading.
 * - T2 and T4 judge every class either side has in any run. T4 counts a ship
 *   at its first census after the one at 0, as the Oolite side does.
 * - T3's exposure is runs x `T_END_SECONDS` on both sides. An Oolite firing of
 *   a ported builder at a place no ported gate has (a pirate group launched
 *   from a rock hermit) is judged as a bucket of its own, against 0.
 * - T5 is judged on both of the Oolite side's readings, the census at
 *   `T_END_SECONDS` (each ship once) and the censuses from 20 s pooled.
 * - T6: the same epochs of Qudira, one per arrival. The player carries an
 *   empty hold of its real capacity (a pirate victim needs a hold, not cargo:
 *   oolite-priorityai.js:2295-2304) and is moved at the first step to a
 *   witchpoint exit point drawn as the probe draws it (PlayerEntity.m:
 *   6913-6927), facing the planet, at the launch speed, doing nothing; its
 *   energy is refilled every 0.25 s. An attack is a ship of the category
 *   `oolite-pirate` with the player as its hostile target, read every 0.25 s.
 */

import { describe, expect, it } from "vitest";

import type { RepopGateOutcome } from "../../src/sim/events.js";
import { COBRA_MAX_ENERGY } from "../../src/sim/combat/constants.js";
import {
  add,
  cross,
  identity,
  length,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { createRngState, mix32, rngNext } from "../../src/sim/rng.js";
import { SCANNER_RANGE } from "../../src/sim/ai/priority/helpers.js";
import { TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../src/sim/world/ids.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import {
  REPOPULATOR_INCOMING_KEYS,
  REPOPULATOR_OUTGOING_KEYS,
  repopulatorRates,
} from "../../src/sim/world/population/plan.js";
import type { RepopulatorRates } from "../../src/sim/world/population/plan.js";
import { REPOPULATOR_GATES } from "../../src/sim/world/population/repop-table.js";
import type { RepopulatorGate } from "../../src/sim/world/population/repop-table.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { createWorldView } from "../../src/sim/world/view-impl.js";
import type { WorldView } from "../../src/sim/world/view.js";
import type { World } from "../../src/sim/world/world.js";
import { aiWorldTwin, placePlayerNear } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import {
  factsFromFixture,
  loadPopulationFixture,
} from "../helpers/population-fixtures.js";
import { loadRepopSystemFixtures } from "../helpers/repop-fixtures.js";
import {
  ATTACK_WINDOW_SECONDS,
  BEHAVIOUR_BUCKETS,
  BEHAVIOUR_DESTINATION_METRES,
  COMPARISON_SYSTEMS,
  COMPOSITION_SLACK_SHIPS,
  COMPOSITION_STANDARD_ERRORS,
  MIN_RUNS_PER_SYSTEM,
  T1_EXCEPTIONS,
  T6_NOT_MEASURED,
  T_END_SECONDS,
  behaviourFractionsAgree,
  compositionWithinBound,
  countedRole,
  poissonCountsAgree,
  poissonInterval,
  proportionsAgree,
  ratesAgree,
  summarise,
} from "./oolite-comparison-thresholds.js";
import type {
  BehaviourCounts,
  T1Exception,
} from "./oolite-comparison-thresholds.js";
import { OOLITE_REPOP_SAMPLES } from "./oolite-repop-samples.js";
import type { OoliteRepopSystem } from "./oolite-repop-samples.js";

/** The probe's census interval. */
const CENSUS_SECONDS = 20;

/** The far point, in scanner ranges off the witchpoint-planet-sun plane. */
const FAR_POINT_SCANNER_RANGES = 4;

/** One run may take this long of wall time on a slow machine. */
const RUN_TIMEOUT_MS = 30 * 60 * 1000;

/** The systems compared. */
const SYSTEMS = COMPARISON_SYSTEMS;

/** The anarchy of T6. */
const QUDIRA = "g0-s116";

/** The probe's attack check and energy refill interval, in ticks (0.25 s). */
const ARRIVAL_CHECK_TICKS = TICKS_PER_SECOND / 4;

/** The salt of an arrival's exit-point stream. */
const ARRIVAL_SALT = 0x26_16_06;

/** The outcomes of a listed gate that are T3 firings (its builder ran in Oolite). */
const FIRING_OUTCOMES: readonly RepopGateOutcome[] = [
  "created",
  "empty",
  "ceiling-skipped",
  "queue-full",
];

const EPOCHS: readonly number[] = Array.from(
  { length: MIN_RUNS_PER_SYSTEM },
  (_, index) => index + 1,
);

type Counts = Record<string, number>;

/** One counted ship of a census. */
interface CensusEntry {
  readonly id: EntityId;
  readonly role: string;
  readonly bucket: string;
}

/** One census: the counted ships, and what was dropped by label. */
interface Census {
  readonly ships: readonly CensusEntry[];
  readonly dropped: Counts;
}

/** One composition run. */
interface CompositionRun {
  readonly systemId: string;
  readonly epoch: number;
  readonly hash: string;
  readonly atStart: Counts;
  readonly atEnd: Counts;
  readonly added: Counts;
  readonly droppedAtEnd: Counts;
  /** Ships of each counted role lost to a kill, and gone any other way. */
  readonly killed: Counts;
  readonly left: Counts;
  readonly behaviourAtEnd: Record<string, Counts>;
  readonly behaviourFrom20: Record<string, Counts>;
  /** The repopulation fires in the window. */
  readonly fires: number;
  /** Per listed gate ordinal, its outcomes. */
  readonly gates: Record<string, Counts>;
}

/** One clean arrival at the Qudira witchpoint (T6). */
interface ArrivalRun {
  readonly epoch: number;
  readonly speed: number;
  readonly exitMetres: number;
  readonly attacked: boolean;
  readonly attackSeconds: number | null;
  readonly attackerRole: string | null;
}

const compositionRuns: CompositionRun[] = [];
const arrivalRuns: ArrivalRun[] = [];
const ratesBySystem = new Map<string, RepopulatorRates>();

describe.each(SYSTEMS)("$name ($systemId), Wegolite side", (system) => {
  it.each(EPOCHS)(
    "runs epoch %i to T_END_SECONDS",
    async (epoch) => {
      const run = await compositionRun(system.systemId, epoch);
      compositionRuns.push(run);
      console.log(`REPOP-CMP-RUN ${JSON.stringify(run)}`);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    "repeats its first run exactly",
    async () => {
      const again = await compositionRun(system.systemId, 1);
      expect(again).toEqual(runsOf(system.systemId)[0]);
    },
    RUN_TIMEOUT_MS,
  );
});

describe("Qudira arrivals, Wegolite side", () => {
  it.each(EPOCHS)(
    "flies arrival %i for ATTACK_WINDOW_SECONDS",
    async (epoch) => {
      const run = await arrivalRun(epoch);
      arrivalRuns.push(run);
      console.log(`REPOP-CMP-ARRIVAL ${JSON.stringify(run)}`);
    },
    RUN_TIMEOUT_MS,
  );
});

describe("the comparison with headless Oolite", () => {
  it("T1, rates: the recorded fixtures and the sampled tables", () => {
    reportT1();
  });

  it.each(SYSTEMS)("T2, composition at T_END_SECONDS: $name", (system) => {
    const runs = runsOf(system.systemId);
    const oolite = ooliteOf(system.systemId);
    expect(runs.length).toBeGreaterThanOrEqual(MIN_RUNS_PER_SYSTEM);

    compareCounts(
      `T2 ${system.name}`,
      runs.map((run) => run.atEnd),
      oolite.runs.map((run) => ooliteCensus(run.censuses, T_END_SECONDS)),
    );
    compareCounts(
      `reading, composition at 0: ${system.name}`,
      runs.map((run) => run.atStart),
      oolite.runs.map((run) => ooliteCensus(run.censuses, 0)),
    );
    console.log(
      `REPOP-CMP reading, killed by class, ${system.name}: Wegolite ${JSON.stringify(sumCounts(runs.map((run) => run.killed)))}; gone otherwise: ${JSON.stringify(sumCounts(runs.map((run) => run.left)))}`,
    );
    console.log(
      `REPOP-CMP reading, dropped at T_END_SECONDS, ${system.name}: Wegolite ${JSON.stringify(sumCounts(runs.map((run) => run.droppedAtEnd)))}, Oolite ${JSON.stringify(sumCounts(oolite.runs.map((run) => droppedOf(ooliteCensus(run.censuses, T_END_SECONDS)))))}`,
    );
  });

  it.each(SYSTEMS)("T3, gate firings: $name", (system) => {
    reportT3(system.systemId, system.name);
  });

  it.each(SYSTEMS)("T4, ships added: $name", (system) => {
    const runs = runsOf(system.systemId);
    compareCounts(
      `T4 ${system.name}`,
      runs.map((run) => run.added),
      ooliteOf(system.systemId).runs.map((run) => run.added),
    );
  });

  it.each(SYSTEMS)("T5, behaviour: $name", (system) => {
    const runs = runsOf(system.systemId);
    const oolite = ooliteOf(system.systemId).runs;
    compareBehaviour(
      `T5 ${system.name}, census at T_END_SECONDS`,
      runs.map((run) => run.behaviourAtEnd),
      oolite.map((run) => run.behaviourAtEnd),
    );
    compareBehaviour(
      `T5 ${system.name}, censuses from 20 s pooled`,
      runs.map((run) => run.behaviourFrom20),
      oolite.map((run) => run.behaviourFrom20),
    );
  });

  it("T6, attacks on a clean arrival at Qudira", () => {
    expect(arrivalRuns.length).toBeGreaterThanOrEqual(MIN_RUNS_PER_SYSTEM);
    const wegolite = {
      successes: arrivalRuns.filter((run) => run.attacked).length,
      trials: arrivalRuns.length,
    };
    const samples = OOLITE_REPOP_SAMPLES.arrival;
    if (samples.kind === "notMeasured") {
      console.log(
        `REPOP-CMP T6: ${T6_NOT_MEASURED} (${samples.reason}); Wegolite ${String(wegolite.successes)} of ${String(wegolite.trials)}`,
      );
      return;
    }
    const oolite = {
      successes: samples.runs.filter((run) => run.attacked).length,
      trials: samples.runs.length,
    };
    printTable(
      "T6 Qudira",
      ["side", "attacked", "arrivals", "attack seconds", "attackers"],
      [
        [
          "Wegolite",
          String(wegolite.successes),
          String(wegolite.trials),
          listOf(arrivalRuns.map((run) => run.attackSeconds)),
          listOf(arrivalRuns.map((run) => run.attackerRole)),
        ],
        [
          "Oolite",
          String(oolite.successes),
          String(oolite.trials),
          listOf(samples.runs.map((run) => run.attackSeconds)),
          listOf(samples.runs.map((run) => run.attackerRole)),
        ],
      ],
    );
    console.log(
      `REPOP-CMP T6 verdict: ${proportionsAgree(wegolite, oolite) ? "agree" : "BREACH"}`,
    );
  });
});

// The runs.

/** One composition run: the player out of sight, a census every 20 s. */
async function compositionRun(
  systemId: string,
  epoch: number,
): Promise<CompositionRun> {
  const twin = aiWorldTwin({ systemId, epoch, repop: true });
  placePlayerNear(twin, farPoint(twin.layout), 0);
  const first = censusOf(twin);
  const seen = new Set(first.ships.map((ship) => ship.id));
  const roles = new Map<EntityId, string>();
  const run = {
    added: {} as Counts,
    killed: {} as Counts,
    left: {} as Counts,
    behaviourFrom20: {} as Record<string, Counts>,
    gates: {} as Record<string, Counts>,
    fires: 0,
  };
  const rates = twin.options.repopulation?.rates;
  if (rates === undefined) throw new Error("the twin carries no repopulation");
  ratesBySystem.set(systemId, rates);
  let last = first;
  for (const ship of first.ships) roles.set(ship.id, ship.role);
  for (let second = 1; second <= T_END_SECONDS; second += 1) {
    for (let i = 0; i < TICKS_PER_SECOND; i += 1) {
      const killed = new Set<EntityId>();
      for (const event of twin.step()) {
        if (event.kind === "shipDestroyed") killed.add(event.id);
        if (event.kind === "repopulated") {
          run.fires += 1;
          for (const { gate, outcome } of event.gates) {
            bump((run.gates[String(gate)] ??= {}), outcome);
          }
        }
        if (event.kind === "entityRemoved") {
          const role = roles.get(event.id);
          if (role !== undefined) {
            bump(killed.has(event.id) ? run.killed : run.left, role);
          }
        }
      }
    }
    if (second % CENSUS_SECONDS !== 0) continue;
    last = censusOf(twin);
    for (const { id, role, bucket } of last.ships) {
      roles.set(id, role);
      bump((run.behaviourFrom20[role] ??= {}), bucket);
      if (seen.has(id)) continue;
      seen.add(id);
      bump(run.added, role);
    }
    // Let the worker answer vitest between the censuses.
    await new Promise((resolve) => setImmediate(resolve));
  }
  const behaviourAtEnd: Record<string, Counts> = {};
  for (const { role, bucket } of last.ships) {
    bump((behaviourAtEnd[role] ??= {}), bucket);
  }
  return {
    systemId,
    epoch,
    hash: hashWorld(twin.state, twin.world, twin.combat),
    atStart: countsOf(first),
    atEnd: countsOf(last),
    droppedAtEnd: last.dropped,
    behaviourAtEnd,
    ...run,
  };
}

/**
 * One clean arrival at the Qudira witchpoint: moved to an exit point before
 * the first step, flown idle until a pirate locks it or the window closes.
 */
async function arrivalRun(epoch: number): Promise<ArrivalRun> {
  const twin = aiWorldTwin({
    systemId: QUDIRA,
    epoch,
    repop: true,
    playerCargo: {},
  });
  const exit = exitPoint(epoch);
  twin.state.position = exit;
  twin.state.orientation = identity();
  const speed = twin.state.speed;
  const pirates = new Set(
    twin.content.ai?.roleCategories.find(
      (entry) => entry.category === "oolite-pirate",
    )?.roles,
  );
  const windowTicks = ATTACK_WINDOW_SECONDS * TICKS_PER_SECOND;
  for (let tick = 1; tick <= windowTicks; tick += 1) {
    twin.step();
    if (twin.state.mode === "dead") throw new Error("the arriving player died");
    if (tick % ARRIVAL_CHECK_TICKS !== 0) continue;
    twin.combat.energy = COBRA_MAX_ENERGY;
    const view = createWorldView(twin.world, twin.state, twin.layout);
    const attacker = twin.world.store.live.find(
      (ship) =>
        !ship.dead &&
        ship.kind === "ship" &&
        pirates.has(ship.role) &&
        ship.nav.targetId === PLAYER_ID &&
        view.hasHostileTarget(ship.id),
    );
    if (attacker !== undefined) {
      return {
        epoch,
        speed,
        exitMetres: length(exit),
        attacked: true,
        attackSeconds: tick / TICKS_PER_SECOND,
        attackerRole: attacker.role,
      };
    }
    if (tick % (CENSUS_SECONDS * TICKS_PER_SECOND) === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  return {
    epoch,
    speed,
    exitMetres: length(exit),
    attacked: false,
    attackSeconds: null,
    attackerRole: null,
  };
}

/**
 * A witchpoint exit point as the probe draws one (`PlayerEntity.m:6913-6927`):
 * a random direction, a signed distance up to half the scanner range, at
 * least 1 km from the buoy; its own stream per epoch.
 */
function exitPoint(epoch: number): Vec3 {
  const rng = createRngState(mix32(ARRIVAL_SALT, epoch));
  let d = SCANNER_RANGE * (rngNext(rng) - 0.5);
  if (Math.abs(d) < 1000) d += d > 0 ? 1000 : -1000;
  const z = 2 * rngNext(rng) - 1;
  const phi = 2 * Math.PI * rngNext(rng);
  const r = Math.sqrt(1 - z * z);
  return scale(vec(r * Math.cos(phi), r * Math.sin(phi), z), d);
}

/** The census of the twin's world now; throws when a ship targets the player. */
function censusOf(twin: AiWorldTwin): Census {
  const { world, state, layout } = twin;
  const view = createWorldView(world, state, layout);
  const ships: CensusEntry[] = [];
  const dropped: Counts = {};
  for (const entity of world.store.live) {
    if (entity.dead) continue;
    if (entity.kind !== "ship") {
      bump(dropped, entity.kind);
      continue;
    }
    if (entity.nav.targetId === PLAYER_ID) {
      throw new Error(
        `${entity.role} ${String(entity.id)} targets the hidden player: not a reading`,
      );
    }
    const role = countedRole({
      kind: "ship",
      primaryRole: entity.role,
      leaderRole: leaderRoleOf(world, view, entity),
    });
    if (role === undefined) bump(dropped, entity.role);
    else
      ships.push({
        id: entity.id,
        role,
        bucket: bucketOf(view, layout, entity),
      });
  }
  return { ships, dropped };
}

/** The primary role of the ship's group leader, undefined without one. */
function leaderRoleOf(
  world: World,
  view: WorldView,
  ship: Entity,
): string | undefined {
  if (ship.groupId === NO_ENTITY) return undefined;
  return world.store.get(view.groupLeader(ship.groupId))?.role;
}

/** T5's bucket of a ship, in the probe's order. */
function bucketOf(view: WorldView, layout: SystemLayout, ship: Entity): string {
  if (view.hasHostileTarget(ship.id)) return "attacking";
  const near = (place: Vec3): boolean =>
    length(sub(ship.nav.destination, place)) <= BEHAVIOUR_DESTINATION_METRES;
  if (near(layout.station.position)) return "boundForStation";
  if (near(layout.witchpoint.position)) return "boundForWitchpoint";
  if (near(layout.planet.position)) return "boundForPlanet";
  return "other";
}

/** The player's place out of every ship's sight (see the header). */
function farPoint(layout: SystemLayout): Vec3 {
  const origin = layout.witchpoint.position;
  const normal = cross(
    sub(layout.planet.position, origin),
    sub(layout.sun.position, origin),
  );
  const n = length(normal);
  const unit = n > 0 ? scale(normal, 1 / n) : vec(0, 1, 0);
  return add(origin, scale(unit, FAR_POINT_SCANNER_RANGES * SCANNER_RANGE));
}

// The two sides.

function runsOf(systemId: string): readonly CompositionRun[] {
  return compositionRuns.filter((run) => run.systemId === systemId);
}

function ooliteOf(systemId: string): OoliteRepopSystem {
  const found = OOLITE_REPOP_SAMPLES.systems.find(
    (system) => system.systemId === systemId,
  );
  if (found === undefined) throw new Error(`no Oolite samples of ${systemId}`);
  return found;
}

/** The recorded counts of one Oolite census. */
function ooliteCensus(
  censuses: OoliteRepopSystem["runs"][number]["censuses"],
  t: number,
): Readonly<Counts> {
  const census = censuses.find((entry) => entry.t === t);
  if (census === undefined) throw new Error(`no Oolite census at ${String(t)}`);
  return census.counts;
}

/** Whether a recorded Oolite class is counted: its name is a census role. */
function isCounted(role: string): boolean {
  return (
    countedRole({ kind: "ship", primaryRole: role, leaderRole: undefined }) !==
    undefined
  );
}

/** The recorded counts the exclusions drop. */
function droppedOf(counts: Readonly<Counts>): Counts {
  return Object.fromEntries(
    Object.entries(counts).filter(([role]) => !isCounted(role)),
  );
}

/** T2's and T4's table: every counted class of either side, with its verdict. */
function compareCounts(
  title: string,
  wegolite: readonly Readonly<Counts>[],
  oolite: readonly Readonly<Counts>[],
): void {
  const rows = classesOf([...wegolite, ...oolite]).map((role) => {
    const w = summarise(wegolite.map((counts) => counts[role] ?? 0));
    const o = summarise(oolite.map((counts) => counts[role] ?? 0));
    const bound =
      COMPOSITION_STANDARD_ERRORS *
        Math.sqrt((w.sd * w.sd) / w.n + (o.sd * o.sd) / o.n) +
      COMPOSITION_SLACK_SHIPS;
    return [
      role,
      `${w.mean.toFixed(2)} (${w.sd.toFixed(2)})`,
      `${o.mean.toFixed(2)} (${o.sd.toFixed(2)})`,
      (w.mean - o.mean).toFixed(2),
      bound.toFixed(2),
      compositionWithinBound(w, o) ? "within" : "BREACH",
    ];
  });
  printTable(
    title,
    ["class", "Wegolite", "Oolite", "difference", "bound", "verdict"],
    rows,
  );
}

/** Every counted class any of the counts holds, in code-unit order. */
function classesOf(
  samples: readonly Readonly<Record<string, unknown>>[],
): string[] {
  const classes = new Set(samples.flatMap((counts) => Object.keys(counts)));
  return [...classes]
    .filter(isCounted)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

// T1, T3 and T5.

type Direction = "incoming" | "outgoing";

const DIRECTED_KEYS: readonly (readonly [Direction, string])[] = [
  ...REPOPULATOR_INCOMING_KEYS.map((key) => ["incoming", key] as const),
  ...REPOPULATOR_OUTGOING_KEYS.map((key) => ["outgoing", key] as const),
];

/** T1's exception for a rate of a system, if any. */
function exceptionFor(
  systemId: string,
  direction: Direction,
  key: string,
): T1Exception | undefined {
  return T1_EXCEPTIONS.find(
    (exception) =>
      exception.rate.direction === direction &&
      exception.rate.key === key &&
      (exception.systemIds === "all" || exception.systemIds.includes(systemId)),
  );
}

interface RateTables {
  readonly incoming: Readonly<Record<string, number>>;
  readonly outgoing: Readonly<Record<string, number>>;
}

interface RateComparison {
  compared: number;
  pairs: number;
  skipped: number;
  readonly misses: string[];
}

/** One table's T1 comparison: compared, pairs held, not compared, the misses. */
function compareRates(
  systemId: string,
  wegolite: RateTables,
  oolite: RateTables,
): RateComparison {
  const result: RateComparison = {
    compared: 0,
    pairs: 0,
    skipped: 0,
    misses: [],
  };
  for (const [direction, key] of DIRECTED_KEYS) {
    const w = wegolite[direction][key];
    const o = oolite[direction][key];
    const exception = exceptionFor(systemId, direction, key);
    if (exception?.kind === "recordedNotCompared" || o === undefined) {
      result.skipped += 1;
      continue;
    }
    if (exception?.kind === "pair") {
      result.pairs += 1;
      if (w !== exception.wegolite || o !== exception.oolite) {
        result.misses.push(`${direction}.${key} ${String(w)}/${String(o)}`);
      }
      continue;
    }
    result.compared += 1;
    if (w === undefined || !ratesAgree(w, o)) {
      result.misses.push(`${direction}.${key} ${String(w)} != ${String(o)}`);
    }
  }
  return result;
}

function reportT1(): void {
  const rows: string[][] = [];
  for (const [systemId, fixture] of loadRepopSystemFixtures()) {
    const facts = factsFromFixture(loadPopulationFixture(`${systemId}-seed1`));
    rows.push(
      t1Row(
        `fixture ${systemId}`,
        compareRates(systemId, repopulatorRates(facts), fixture.rates),
      ),
    );
  }
  for (const system of SYSTEMS) {
    const rates = ratesBySystem.get(system.systemId);
    if (rates === undefined) throw new Error(`no run of ${system.systemId}`);
    rows.push(
      t1Row(
        `probe ${system.name}`,
        compareRates(system.systemId, rates, ooliteOf(system.systemId).rates),
      ),
    );
  }
  printTable(
    "T1 rates",
    ["table", "compared", "pairs", "not compared", "misses", "verdict"],
    rows,
  );
}

function t1Row(name: string, result: RateComparison): string[] {
  return [
    name,
    String(result.compared),
    String(result.pairs),
    String(result.skipped),
    result.misses.join("; ") || "none",
    result.misses.length === 0 ? "agree" : "BREACH",
  ];
}

/** A gate's builders, as the probe names them (two joined by `+`). */
function buildersOf(gate: RepopulatorGate): string {
  const call = gate.call;
  return call.kind === "single"
    ? call.builder
    : `${call.below}+${call.otherwise}`;
}

/** A gate's T3 bucket: its builders and its place. */
function bucketKeyOf(gate: RepopulatorGate): string {
  return `${buildersOf(gate)}@${gate.place}`;
}

function reportT3(systemId: string, name: string): void {
  const runs = runsOf(systemId);
  const oolite = ooliteOf(systemId).runs;
  const exposure = {
    wegolite: runs.length * T_END_SECONDS,
    oolite: oolite.length * T_END_SECONDS,
  };
  const ooliteFirings = sumCounts(oolite.map((run) => run.gateFirings));
  const outcomesOf = (gate: RepopulatorGate): Counts =>
    sumCounts(runs.map((run) => run.gates[String(gate.ordinal)] ?? {}));
  const ported = REPOPULATOR_GATES.filter(
    (gate) => gate.status.kind === "port",
  );
  const portedKeys = new Set(ported.map(bucketKeyOf));
  const portedBuilders = new Set(ported.map(buildersOf));

  const rows = ported.map((gate) => {
    const outcomes = outcomesOf(gate);
    const w = FIRING_OUTCOMES.reduce((sum, o) => sum + (outcomes[o] ?? 0), 0);
    const o = ooliteFirings[bucketKeyOf(gate)] ?? 0;
    return t3Row(bucketKeyOf(gate), { w, o }, exposure, outcomes);
  });
  for (const [key, o] of Object.entries(ooliteFirings)) {
    if (portedKeys.has(key)) continue;
    if (!portedBuilders.has(key.split("@")[0] ?? "")) continue;
    rows.push(t3Row(`${key} (no such place)`, { w: 0, o }, exposure, {}));
  }
  printTable(
    `T3 ${name}, firings over ${String(runs.length)} and ${String(oolite.length)} runs`,
    ["bucket", "Wegolite", "Oolite", "Wegolite outcomes", "verdict"],
    rows,
  );

  printTable(
    `reading, cut gates ${name} (not judged)`,
    ["bucket", "Wegolite listed", "Oolite firings"],
    REPOPULATOR_GATES.filter((gate) => gate.status.kind === "cut").map(
      (gate) => [
        bucketKeyOf(gate),
        JSON.stringify(outcomesOf(gate)),
        String(ooliteFirings[bucketKeyOf(gate)] ?? 0),
      ],
    ),
  );

  const rates = ratesBySystem.get(systemId);
  if (rates === undefined) throw new Error(`no run of ${systemId}`);
  const fires = runs.reduce((sum, run) => sum + run.fires, 0);
  const calls = oolite.reduce((sum, run) => sum + run.repopulationCalls, 0);
  const drawRows = REPOPULATOR_GATES.map((gate) => {
    const outcomes = outcomesOf(gate);
    const listed = Object.values(outcomes).reduce((sum, n) => sum + n, 0);
    const mean = rateOf(rates, gate) * fires;
    const [low, high] = poissonInterval(mean);
    return [
      `${String(gate.ordinal)} ${bucketKeyOf(gate)}`,
      String(listed),
      mean.toFixed(3),
      `${String(low)}..${String(high)}`,
      String(outcomes["queue-full"] ?? 0),
      listed >= low && listed <= high ? "inside" : "OUTSIDE",
    ];
  });
  printTable(
    `T3 draw-level check ${name}, ${String(fires)} fires (Oolite ${String(calls)} calls)`,
    [
      "gate",
      "listed",
      "rate x fires",
      "99 % interval",
      "queue-full",
      "verdict",
    ],
    drawRows,
  );
}

function t3Row(
  bucket: string,
  counts: { readonly w: number; readonly o: number },
  exposure: { readonly wegolite: number; readonly oolite: number },
  outcomes: Readonly<Counts>,
): string[] {
  const agree = poissonCountsAgree(
    { count: counts.w, exposure: exposure.wegolite },
    { count: counts.o, exposure: exposure.oolite },
  );
  return [
    bucket,
    String(counts.w),
    String(counts.o),
    JSON.stringify(outcomes),
    agree ? "agree" : "BREACH",
  ];
}

function rateOf(rates: RepopulatorRates, gate: RepopulatorGate): number {
  const ref = gate.rate;
  switch (ref.direction) {
    case "incoming":
      return rates.incoming[ref.key];
    case "outgoing":
      return rates.outgoing[ref.key];
    case "generic":
      return rates.shuttle;
    default: {
      const exhaustive: never = ref;
      return exhaustive;
    }
  }
}

type ByClass = Readonly<Record<string, Readonly<Counts>>>;

/** T5's table: every counted class, pooled over the runs, with its verdict. */
function compareBehaviour(
  title: string,
  wegolite: readonly ByClass[],
  oolite: readonly ByClass[],
): void {
  const w = poolBehaviour(wegolite);
  const o = poolBehaviour(oolite);
  const rows = classesOf([w, o]).map((role) => {
    const wc: BehaviourCounts = w[role] ?? {};
    const oc: BehaviourCounts = o[role] ?? {};
    const verdict = behaviourFractionsAgree(wc, oc);
    return [
      role,
      fractions(wc),
      fractions(oc),
      verdict === "differ" ? "BREACH" : verdict,
    ];
  });
  printTable(title, ["class", "Wegolite", "Oolite", "verdict"], rows);
}

/** The runs' bucket counts summed per class. */
function poolBehaviour(runs: readonly ByClass[]): Record<string, Counts> {
  const pooled: Record<string, Counts> = {};
  for (const run of runs) {
    for (const [role, counts] of Object.entries(run)) {
      const into = (pooled[role] ??= {});
      for (const [bucket, n] of Object.entries(counts)) bump(into, bucket, n);
    }
  }
  return pooled;
}

/** A side's ship count and bucket fractions, in the buckets' order. */
function fractions(counts: BehaviourCounts): string {
  const total = BEHAVIOUR_BUCKETS.reduce((sum, b) => sum + (counts[b] ?? 0), 0);
  const parts = BEHAVIOUR_BUCKETS.filter((b) => (counts[b] ?? 0) > 0).map(
    (b) => `${b} ${((counts[b] ?? 0) / total).toFixed(2)}`,
  );
  return `n ${String(total)}: ${parts.join(", ")}`;
}

// Small helpers.

function listOf(values: readonly (number | string | null)[]): string {
  return values.filter((value) => value !== null).join(", ") || "-";
}

function bump(counts: Counts, key: string, by = 1): void {
  counts[key] = (counts[key] ?? 0) + by;
}

function countsOf(census: Census): Counts {
  const counts: Counts = {};
  for (const { role } of census.ships) bump(counts, role);
  return counts;
}

function sumCounts(samples: readonly Readonly<Counts>[]): Counts {
  const total: Counts = {};
  for (const counts of samples) {
    for (const [key, value] of Object.entries(counts)) bump(total, key, value);
  }
  return total;
}

function printTable(
  title: string,
  header: readonly string[],
  rows: readonly (readonly string[])[],
): void {
  const line = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;
  console.log(
    [
      `REPOP-CMP ${title}`,
      line(header),
      line(header.map(() => "---")),
      ...rows.map(line),
    ].join("\n"),
  );
}
