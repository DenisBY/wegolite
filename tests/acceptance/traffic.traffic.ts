// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The Phase 26 traffic acceptance run (`npm run test:acceptance:traffic`; QUAL-12,
 * AI-13): the 20 seeds of `./thresholds-traffic.ts`, each judged by the rules R1
 * to R8, then the run floors. Run by hand on the remote test machine, in
 * no gate; frozen and pinned before its first run.
 *
 * Each seed prints one `TRAFFIC-SEED` line and the floors one
 * `TRAFFIC-TOTALS` line, the numbers of record.
 */

import { it } from "vitest";

import { TRAFFIC_SEEDS } from "./thresholds-traffic.js";
import {
  floorBreaches,
  floorTotals,
  runTrafficSeed,
  seedBreaches,
  seedName,
} from "./traffic-run.js";
import type { SeedReport } from "./traffic-run.js";

/** A seed is two runs of about 47 s each; a busy machine may take far longer. */
const SEED_TIMEOUT_MS = 20 * 60 * 1000;

const reports: SeedReport[] = [];

for (const seed of TRAFFIC_SEEDS) {
  it(
    seedName(seed),
    async () => {
      const report = await runTrafficSeed(seed);
      reports.push(report);
      console.log(`TRAFFIC-SEED ${JSON.stringify(report)}`);
      const breaches = seedBreaches(report);
      if (breaches.length > 0) {
        throw new Error(`${report.seed} fails ${breaches.join("; ")}`);
      }
    },
    SEED_TIMEOUT_MS,
  );
}

it("run floors", () => {
  const totals = floorTotals(reports);
  console.log(`TRAFFIC-TOTALS ${JSON.stringify(totals)}`);
  const breaches = [
    ...(reports.length === TRAFFIC_SEEDS.length
      ? []
      : [`only ${String(reports.length)} seeds were run to their end`]),
    ...floorBreaches(totals),
  ];
  if (breaches.length > 0) {
    throw new Error(`the run misses its floors: ${breaches.join("; ")}`);
  }
});
