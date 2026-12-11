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

import { add, cross, length, scale, sub, vec } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { SCANNER_RANGE } from "../../src/sim/ai/priority/helpers.js";
import { TICKS_PER_SECOND } from "../../src/sim/ai/time.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../src/sim/world/ids.js";
import type { EntityId } from "../../src/sim/world/ids.js";
import type { SystemLayout } from "../../src/sim/world/layout.js";
import { hashWorld } from "../../src/sim/world/serialize.js";
import { createWorldView } from "../../src/sim/world/view-impl.js";
import type { WorldView } from "../../src/sim/world/view.js";
import type { World } from "../../src/sim/world/world.js";
import { aiWorldTwin, placePlayerNear } from "../helpers/ai-world.js";
import type { AiWorldTwin } from "../helpers/ai-world.js";
import {
  BEHAVIOUR_DESTINATION_METRES,
  COMPARISON_SYSTEMS,
  COMPOSITION_SLACK_SHIPS,
  COMPOSITION_STANDARD_ERRORS,
  MIN_RUNS_PER_SYSTEM,
  T_END_SECONDS,
  compositionWithinBound,
  countedRole,
  summarise,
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
const SYSTEMS = COMPARISON_SYSTEMS.filter((system) => system.government === 0);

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
}

const compositionRuns: CompositionRun[] = [];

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

describe("the comparison with headless Oolite", () => {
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
      `REPOP-CMP reading, dropped at T_END_SECONDS, ${system.name}: Wegolite ${JSON.stringify(sumCounts(runs.map((run) => run.droppedAtEnd)))}, Oolite ${JSON.stringify(sumCounts(oolite.runs.map((run) => droppedOf(ooliteCensus(run.censuses, T_END_SECONDS)))))}`,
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
  };
  let last = first;
  for (const ship of first.ships) roles.set(ship.id, ship.role);
  for (let second = 1; second <= T_END_SECONDS; second += 1) {
    for (let i = 0; i < TICKS_PER_SECOND; i += 1) {
      const killed = new Set<EntityId>();
      for (const event of twin.step()) {
        if (event.kind === "shipDestroyed") killed.add(event.id);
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
function classesOf(samples: readonly Readonly<Counts>[]): string[] {
  const classes = new Set(samples.flatMap((counts) => Object.keys(counts)));
  return [...classes]
    .filter(isCounted)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

// Small helpers.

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
