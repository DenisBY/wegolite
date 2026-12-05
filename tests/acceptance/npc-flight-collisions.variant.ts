// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The collisions-on 20-seed acceptance variant (Phase 23.1 D-26, owner
 * approval 2026-12-04; `npm run test:acceptance:collisions`, its own config
 * `vitest.acceptance-collisions.config.ts`). Run by hand on the remote test
 * machine; in no gate.
 *
 * It mirrors the frozen run's registration (`registerAcceptanceRun` in
 * `./detectors.ts`, which stays unedited): one case `epoch <n>` per
 * `ACCEPTANCE_EPOCHS` entry over `HORIZON_TICKS`, then `run minimums`. It
 * differs in two points only: it steps with the collision stage on
 * (`./collisions-run.ts`), and a flyer the collision stage destroys ends the
 * seed as a breach counted against `MAX_FLYER_DEATHS`. Every limit comes from
 * `./thresholds-collisions.ts`, which re-exports the frozen values.
 *
 * The file name ends in `.variant.ts`, so the frozen config (which includes
 * only `*.acceptance.ts`) never picks it up.
 */

import { it } from "vitest";

import { FLYER_SCRIPT_RANGES } from "../../src/sim/ai/test-spawn.js";
import { realHullTable } from "../helpers/hull-table.js";
import { laveFixture } from "../helpers/lave.js";
import type { AcceptedHullCrossing } from "./accepted-crossings.js";
import {
  createCollisionsStepper,
  flyerDeathBreaches,
} from "./collisions-run.js";
import type { FlyerDeath } from "./collisions-run.js";
import {
  addTotals,
  checkRunMinimums,
  emptyTotals,
  sampleSeed,
  SeedObserver,
  seedBreaches,
  setUpSeed,
} from "./detectors.js";
import type { SeedResult } from "./detectors.js";
import {
  ACCEPTANCE_EPOCH_TIMEOUT_MS,
  ACCEPTANCE_EPOCHS,
  ACCEPTED_COLLISION_CROSSINGS,
  FLEE_SCRIPT_RANGE_M,
  HORIZON_TICKS,
  INTERCEPT_SCRIPT_RANGE_M,
  STATION_RADIUS_M,
  STATION_SCRIPT_RANGE_M,
} from "./thresholds-collisions.js";

/** One seed of the variant. */
interface CollisionsSeedRun {
  readonly result: SeedResult;
  /** The flyers destroyed at the step that ended the seed (empty when it ran out). */
  readonly deaths: readonly FlyerDeath[];
  readonly elapsedMs: number;
}

/** Run one seed with collisions on, up to `HORIZON_TICKS` or the first destroyed flyer. */
function runCollisionsSeed(
  epoch: number,
  accepted: readonly AcceptedHullCrossing[],
): CollisionsSeedRun {
  const started = Date.now();
  const setup = setUpSeed(epoch, { withAi: true });
  const observer = new SeedObserver(
    epoch,
    setup.flyers,
    realHullTable(),
    setup.layout.station.position,
    accepted,
  );
  const step = createCollisionsStepper(setup);
  observer.start(sampleSeed(setup, { aiFaulted: 0, hashFailed: false }));
  let deaths: readonly FlyerDeath[] = [];
  for (let i = 0; i < HORIZON_TICKS; i += 1) {
    const next = step();
    if (next.kind === "deaths") {
      deaths = next.deaths;
      break;
    }
    observer.observe(next.sample);
  }
  return {
    result: observer.result(),
    deaths,
    elapsedMs: Date.now() - started,
  };
}

/** A one-line JSON summary of a seed, printed for the record. */
function seedSummary(run: CollisionsSeedRun): string {
  const { result } = run;
  return JSON.stringify({
    epoch: result.epoch,
    ticks: result.ticks,
    elapsedMs: run.elapsedMs,
    flyerDeaths: run.deaths,
    stuck: result.stuck.count,
    frozen: result.frozen.count,
    frustration: result.frustration.count,
    stationSphere: result.stationSphere.count,
    hullCrossingEpisodes: result.episodes.length,
    hullCrossingsUnexcused: result.hullCrossings.count,
    repairs: result.repairs.count,
    aiFaulted: result.aiFaulted.count,
    aiDropped: result.aiDropped.count,
    hashFailures: result.hashFailures.count,
    tallies: result.tallies,
    goalTicks: result.goalTicks,
    minStationClearance: result.minStationClearance,
    minHullClearance: result.minHullClearance,
  });
}

const totals = emptyTotals();
const stale: AcceptedHullCrossing[] = [];

for (const epoch of ACCEPTANCE_EPOCHS) {
  it(
    `epoch ${String(epoch)}`,
    () => {
      const { layout } = laveFixture();
      if (STATION_RADIUS_M !== layout.station.radius) {
        throw new Error(
          `STATION_RADIUS_M ${String(STATION_RADIUS_M)} differs from layout.station.radius ${String(layout.station.radius)}`,
        );
      }
      if (
        FLYER_SCRIPT_RANGES.station !== STATION_SCRIPT_RANGE_M ||
        FLYER_SCRIPT_RANGES.intercept !== INTERCEPT_SCRIPT_RANGE_M ||
        FLYER_SCRIPT_RANGES.flee !== FLEE_SCRIPT_RANGE_M
      ) {
        throw new Error(
          "the thresholds' script ranges differ from FLYER_SCRIPT_RANGES",
        );
      }
      const run = runCollisionsSeed(epoch, ACCEPTED_COLLISION_CROSSINGS);
      addTotals(totals, run.result.tallies);
      stale.push(...run.result.staleAccepted);
      console.log(`ACCEPTANCE-COLLISIONS-SEED ${seedSummary(run)}`);
      for (const episode of run.result.episodes) {
        console.log(`ACCEPTANCE-COLLISIONS-EPISODE ${JSON.stringify(episode)}`);
      }
      for (const death of run.deaths) {
        console.log(`ACCEPTANCE-COLLISIONS-DEATH ${JSON.stringify(death)}`);
      }
      const breaches = [
        ...flyerDeathBreaches(run.deaths),
        ...seedBreaches(run.result),
      ];
      if (breaches.length > 0) {
        throw new Error(
          `epoch ${String(epoch)} breaches: ${breaches.join("; ")}`,
        );
      }
    },
    ACCEPTANCE_EPOCH_TIMEOUT_MS,
  );
}

it("run minimums", () => {
  console.log(`ACCEPTANCE-COLLISIONS-TOTALS ${JSON.stringify(totals)}`);
  for (const entry of stale) {
    console.log(`ACCEPTANCE-COLLISIONS-STALE ${JSON.stringify(entry)}`);
  }
  const missed = checkRunMinimums(totals);
  if (missed.length > 0) {
    throw new Error(
      `run minimums missed: ${missed
        .map(
          (floor) =>
            `${floor.name} ${String(floor.total)} < ${String(floor.minimum)}`,
        )
        .join("; ")}`,
    );
  }
});
