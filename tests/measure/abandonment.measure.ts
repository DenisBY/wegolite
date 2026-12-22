// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The comparison of NPC abandonment and escape capsules with headless Oolite
 * (ROADMAP Phase 33, criterion 3; QUAL-16, D-07; plans 33-04 and 33-06): `npx
 * vitest run --config vitest.measure.config.ts
 * tests/measure/abandonment.measure.ts`, run by hand. A measurement outside
 * every gate: it prints both sides and the verdict of each scenario and fails
 * only when a run is missing or is not a reading, never on a verdict.
 *
 * Every count, epoch and verdict is the frozen module's
 * (`./abandonment-thresholds.ts`). The Oolite side is
 * `./abandonment-reference.ts`, the Wegolite side `./abandonment-stage.ts`;
 * both give the same records, so both print through the same code.
 *
 * `WEGOLITE_ABANDONMENT_EPOCHS` picks the mode (`MODES`), which stands before
 * every line. A reference of another kind is refused before anything runs, and
 * so are the judged epochs with any reference but the committed fixture. The
 * mode `rehearsal` runs all of `judged` and prints one line per scenario, that
 * it was complete, and no number.
 */

import { describe, it } from "vitest";

import {
  readAbandonmentReference,
  REFERENCE_VARIABLE,
  stagedSessions,
} from "./abandonment-reference.js";
import type {
  AbandonmentReference,
  StagedSession,
} from "./abandonment-reference.js";
import {
  stageHitCase,
  stageHulks,
  stageLaunches,
  stagePodFit,
  StagingFault,
} from "./abandonment-stage.js";
import type { HitCount } from "./abandonment-stage.js";
import {
  ABANDON_CHANCE,
  binomialInterval,
  CONFIRMATION_EPOCHS,
  delayReading,
  explodedOnTime,
  flightTolerance,
  HIT_CASES,
  hitCaseVerdict,
  HULK_PER_KIND,
  JUDGED_EPOCHS,
  LAUNCHES_PER_HULL,
  NATURAL_CAPSULES,
  POD_FIT_HULLS,
  POD_FIT_PER_HULL,
  podFitAgrees,
  readRandomTest,
  REHEARSAL_EPOCHS,
  SMOKE_EPOCH,
  TYPE_A_SESSIONS,
} from "./abandonment-thresholds.js";
import { poissonCountsAgree } from "./oolite-comparison-thresholds.js";
import type { Proportion } from "./oolite-comparison-thresholds.js";

/** What one value of `WEGOLITE_ABANDONMENT_EPOCHS` runs. */
interface Mode {
  /** The only kind of reference it reads. */
  readonly reference: AbandonmentReference["kind"];
  readonly epochs: readonly number[];
  /** Whether the Oolite side must have the judged number of trials. */
  readonly fullSize: boolean;
  /** Only the random tests of type A: C0, C1a, C1b, and C4 at N and W0. */
  readonly confirms: boolean;
}

const MODES: ReadonlyMap<string, Mode> = new Map<string, Mode>([
  [
    "judged",
    {
      reference: "judged",
      epochs: JUDGED_EPOCHS,
      fullSize: true,
      confirms: false,
    },
  ],
  [
    "smoke",
    {
      reference: "smoke",
      epochs: [SMOKE_EPOCH],
      fullSize: false,
      confirms: false,
    },
  ],
  [
    "rehearsal",
    {
      reference: "rehearsal",
      epochs: REHEARSAL_EPOCHS,
      fullSize: true,
      confirms: false,
    },
  ],
  [
    "confirmation",
    {
      reference: "confirmation",
      epochs: CONFIRMATION_EPOCHS,
      fullSize: true,
      confirms: true,
    },
  ],
  [
    "smoke-confirmation",
    {
      reference: "smoke",
      epochs: [SMOKE_EPOCH],
      fullSize: false,
      confirms: true,
    },
  ],
]);

const modeName = process.env["WEGOLITE_ABANDONMENT_EPOCHS"] ?? "judged";
const mode = modeOf(modeName);
/** A rehearsal shows that every scenario is complete, and nothing else. */
const silent = modeName === "rehearsal";
const reference = referenceOf(mode);
const sessions = stagedSessions(reference);

function modeOf(name: string): Mode {
  const found = MODES.get(name);
  if (found === undefined) {
    throw new Error(
      `WEGOLITE_ABANDONMENT_EPOCHS is ${name}, not one of ${[...MODES.keys()].join(", ")}`,
    );
  }
  return found;
}

/** The mode's reference; throws unless it is one the mode may read. */
function referenceOf({
  reference: kind,
  fullSize,
  confirms,
}: Mode): AbandonmentReference {
  if (kind === "judged" && process.env[REFERENCE_VARIABLE] !== undefined) {
    throw new Error(
      `the judged epochs read the committed fixture only: unset ${REFERENCE_VARIABLE}`,
    );
  }
  const read = readAbandonmentReference();
  if (read.kind !== kind) {
    throw new Error(
      `the mode ${modeName} reads a ${kind} reference, not a ${read.kind} one`,
    );
  }
  const staged = stagedSessions(read).length;
  if (fullSize ? staged !== TYPE_A_SESSIONS : staged === 0) {
    throw new Error("a session of type A is missing");
  }
  if (confirms && read.sessions.some(({ type }) => type === "B")) {
    throw new Error("a confirmation has sessions of type A only");
  }
  return read;
}

// The report

/** The trials of one row of a scenario on each side. */
interface Trials {
  readonly row: string;
  /** The judged number per epoch or session. */
  readonly each: number;
  readonly oolite: number;
  readonly wegolite: number;
}

/** What a scenario found on both sides. */
interface Report {
  readonly trials: readonly Trials[];
  readonly lines: readonly string[];
}

function print(line: string): void {
  console.info(`${modeName.toUpperCase()} ${line}`);
}

/**
 * One scenario of the thresholds file. Its report is printed once every row
 * has its trials on both sides, in a rehearsal only that it has. A scenario
 * that a confirmation leaves out is skipped by its name.
 */
function scenario(
  name: string,
  title: string,
  { confirmed }: { readonly confirmed: boolean },
  read: () => Report,
): void {
  describe(name, () => {
    if (mode.confirms && !confirmed) {
      print(`${name} skipped: not part of a confirmation`);
      it.skip(title);
      return;
    }
    it(title, () => {
      const { trials, lines } = silent ? quietly(name, read) : read();
      for (const row of trials) checkTrials(name, row);
      if (silent) {
        // On a line of its own, whatever the reporter wrote before it.
        console.info(`\n${modeName.toUpperCase()} ${name} complete`);
        return;
      }
      for (const line of lines) print(`${name} ${line}`);
    });
  });
}

/** `read`, whose failure names the fault and keeps its numbers to itself. */
function quietly(name: string, read: () => Report): Report {
  try {
    return read();
  } catch (error) {
    const fault =
      error instanceof StagingFault
        ? error.fault
        : "failed outside the staging";
    // Without its cause: that would print the numbers.
    // eslint-disable-next-line preserve-caught-error
    throw new Error(`${name}: ${fault}; find it on smoke data`);
  }
}

/** Fails on a row that is not a reading, and names no number. */
function checkTrials(
  name: string,
  { row, each, oolite, wegolite }: Trials,
): void {
  if (wegolite !== each * mode.epochs.length) {
    throw new Error(`${name} ${row}: Wegolite is short of trials`);
  }
  if (mode.fullSize ? oolite !== each * TYPE_A_SESSIONS : oolite === 0) {
    throw new Error(`${name} ${row}: Oolite is short of trials`);
  }
}

/** One side: a name per Oolite session or Wegolite epoch, and its record. */
type Side<Value> = readonly (readonly [name: string, value: Value])[];

function ooliteSide<Value>(
  pick: (session: StagedSession) => Value,
): Side<Value> {
  return sessions.map((session) => [session.id, pick(session)]);
}

function wegoliteSide<Value>(stage: (epoch: number) => Value): Side<Value> {
  return mode.epochs.map((epoch) => [`epoch ${String(epoch)}`, stage(epoch)]);
}

function pickFrom<Value, Part>(
  side: Side<Value>,
  pick: (value: Value) => Part,
): Side<Part> {
  return side.map(([name, value]) => [name, pick(value)]);
}

function valuesOf<Value>(side: Side<Value>): Value[] {
  return side.map(([, value]) => value);
}

/** Each run of a side, then what they come to together. */
function shown<Value>(
  side: Side<Value>,
  show: (value: Value) => string,
  together: string,
): string {
  const runs = side.map(([name, value]) => `${name} ${show(value)}`).join(", ");
  return `${together} (${runs})`;
}

function total(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}

function pooled(side: Side<Proportion>): Proportion {
  const values = valuesOf(side);
  return {
    successes: total(values.map(({ successes }) => successes)),
    trials: total(values.map(({ trials }) => trials)),
  };
}

function share({ successes, trials }: Proportion): string {
  return `${String(successes)}/${String(trials)}`;
}

function shownShares(side: Side<Proportion>): string {
  return shown(side, share, share(pooled(side)));
}

function interval({ trials }: Proportion, chance: number): string {
  return binomialInterval(trials, chance).join(" to ");
}

/** A verdict of a random test, and what the reading rules ask after it. */
function randomTest(agrees: boolean): string {
  const verdict = agrees ? "agrees" : "differs";
  return mode.confirms
    ? verdict
    : `${verdict}, reading: ${readRandomTest(agrees)}`;
}

/** The keys of a session's record, with their own type. */
function keysOf<Key extends string>(record: Readonly<Record<Key, unknown>>) {
  return Object.keys(record) as Key[];
}

/** The keys of the records of `side`, which are the same in each. */
function rowsOf<Key extends string>(
  side: Side<Readonly<Record<Key, unknown>>>,
): Key[] {
  return valuesOf(side.slice(0, 1)).flatMap((record) => keysOf(record));
}

// The scenarios

scenario(
  "C0",
  "should read which ships carry a pod",
  { confirmed: true },
  () => {
    const oolite = ooliteSide(({ fits }) => fits);
    const wegolite = wegoliteSide(stagePodFit);
    const rows = rowsOf(wegolite).map((hull) => {
      const chance = POD_FIT_HULLS.find(({ key }) => key === hull)?.chance;
      if (chance === undefined) throw new StagingFault("a hull of no row");
      const fitted = (side: Side<StagedSession["fits"]>): Side<Proportion> =>
        pickFrom(side, (fits) => ({
          successes: fits[hull].fitted,
          trials: fits[hull].ships,
        }));
      const o = fitted(oolite);
      const w = fitted(wegolite);
      const agrees = podFitAgrees(chance, pooled(w), pooled(o));
      const exact = chance === 0 || chance === 1;
      return {
        trials: {
          row: hull,
          each: POD_FIT_PER_HULL,
          oolite: pooled(o).trials,
          wegolite: pooled(w).trials,
        },
        line:
          `${hull}: Oolite ${shownShares(o)}; Wegolite ${shownShares(w)}; ` +
          (exact
            ? `every one of chance ${String(chance)}: ${agrees ? "agrees" : "differs"}`
            : randomTest(agrees)),
      };
    });
    return reportOf(rows);
  },
);

scenario(
  "C1",
  "should read when a hit makes a ship abandon, C1a to C1c",
  { confirmed: true },
  () => {
    const cases = HIT_CASES.filter(
      ({ expectation }) => !mode.confirms || expectation === "quarter",
    );
    const rows = cases.map((hitCase) => {
      const launched = (side: Side<HitCount>): Side<Proportion> =>
        pickFrom(side, ({ launches, rolls }) => ({
          successes: launches,
          trials: rolls,
        }));
      const o = launched(ooliteSide(({ hits }) => hits[hitCase.id]));
      const w = launched(
        wegoliteSide((epoch) =>
          stageHitCase(epoch, hitCase, hitCase.rollsPerSession),
        ),
      );
      const verdict = hitCaseVerdict(hitCase, pooled(w), pooled(o));
      return {
        trials: {
          row: hitCase.id,
          each: hitCase.rollsPerSession,
          oolite: pooled(o).trials,
          wegolite: pooled(w).trials,
        },
        line:
          `${hitCase.id}: Oolite ${shownShares(o)}; Wegolite ${shownShares(w)}; ` +
          (hitCase.expectation === "never"
            ? `exactly 0: ${verdict}`
            : `intervals ${interval(pooled(o), ABANDON_CHANCE)} and ` +
              `${interval(pooled(w), ABANDON_CHANCE)}: ` +
              randomTest(verdict === "agrees")),
      };
    });
    return reportOf(rows);
  },
);

/** C2 and C3 read the same launches. */
const launchSide = once(() => wegoliteSide(stageLaunches));

scenario(
  "C2",
  "should read how far the launches lie from the source's formula",
  { confirmed: false },
  () => {
    const oolite = ooliteSide(({ launches }) => launches);
    const wegolite = pickFrom(launchSide(), ({ launches }) => launches);
    const rows = rowsOf(wegolite).map((hull) => {
      const o = pickFrom(oolite, (launches) => launches[hull]);
      const w = pickFrom(wegolite, (launches) => launches[hull]);
      const outside = (side: typeof o): number =>
        total(valuesOf(side).map(({ violations }) => violations));
      const launched = (side: typeof o): number =>
        total(valuesOf(side).map(({ launches }) => launches));
      const show = (side: typeof o): string =>
        shown(
          side,
          ({ violations, launches, worstCapsule, worstRecoil }) =>
            `${String(violations)}/${String(launches)} worst ` +
            `${worstCapsule.toFixed(3)} and ${worstRecoil.toFixed(4)} m/s`,
          `${String(outside(side))}/${String(launched(side))} outside`,
        );
      const agrees = outside(o) === 0 && outside(w) === 0;
      return {
        trials: {
          row: hull,
          each: LAUNCHES_PER_HULL,
          oolite: launched(o),
          wegolite: launched(w),
        },
        line:
          `${hull}: Oolite ${show(o)}; Wegolite ${show(w)}; ` +
          `none outside: ${agrees ? "agrees" : "differs"}`,
      };
    });
    return reportOf(rows);
  },
);

scenario(
  "C3",
  "should read the capsules' first 30 seconds",
  { confirmed: false },
  () => {
    const oolite = ooliteSide(({ flights }) => flights);
    const wegolite = pickFrom(launchSide(), ({ flights }) => flights);
    const steps = sessions.map(({ frames }) => frames.c3);
    const s =
      total(steps.map(({ seconds }) => seconds)) /
      total(steps.map(({ frames }) => frames));
    const rows = rowsOf(wegolite).flatMap((hull) => {
      const choice = (side: typeof oolite): Side<Mean> =>
        pickFrom(side, (flights) => ({
          mean: flights[hull].firstChoice.meanSeconds,
          of: flights[hull].firstChoice.capsules,
        }));
      const o = choice(oolite);
      const w = choice(wegolite);
      const d = meanOf(o) - meanOf(w);
      const first = {
        trials: meanTrials(`${hull} first choice`, o, w),
        line:
          `${hull} first choice: Oolite ${shownMeans(o, "s")}; Wegolite ` +
          `${shownMeans(w, "s")}; s ${s.toFixed(4)} s, d ${d.toFixed(4)} s: ` +
          delayReading(d, s),
      };
      const times = valuesOf(wegolite)
        .slice(0, 1)
        .flatMap((flights) => flights[hull].samples);
      const samples = times.flatMap(({ seconds }, index) => {
        const quantity = (
          name: "distance" | "speed",
          unit: string,
          pick: (sample: FlightSample) => number,
        ) => {
          const means = (side: typeof oolite): Side<Mean> =>
            pickFrom(side, (flights) => {
              const sample = flights[hull].samples[index];
              if (sample?.seconds !== seconds) {
                throw new StagingFault("a time without its sample");
              }
              return { mean: pick(sample), of: sample.capsules };
            });
          const oMeans = means(oolite);
          const wMeans = means(wegolite);
          const difference = meanOf(wMeans) - meanOf(oMeans);
          const tolerance = flightTolerance(name, meanOf(oMeans), s, d);
          const row = `${hull} ${name} at ${String(seconds)} s`;
          return {
            trials: meanTrials(row, oMeans, wMeans),
            line:
              `${row}: Oolite ${shownMeans(oMeans, unit)}; Wegolite ` +
              `${shownMeans(wMeans, unit)}; difference ` +
              `${difference.toFixed(3)}, tolerance ${tolerance.toFixed(3)}: ` +
              (Math.abs(difference) <= tolerance ? "agrees" : "differs"),
          };
        };
        return [
          quantity("distance", "m", ({ meanDistance }) => meanDistance),
          quantity("speed", "m/s", ({ meanSpeed }) => meanSpeed),
        ];
      });
      return [first, ...samples];
    });
    return reportOf(rows);
  },
);

scenario(
  "C6",
  "should read what becomes of the hulks",
  { confirmed: false },
  () => {
    const oolite = ooliteSide(({ hulks, frames }) => ({
      hulks,
      late: frames.c6.largest,
    }));
    // Wegolite's explosion has its exact tick.
    const wegolite = wegoliteSide((epoch) => ({
      hulks: stageHulks(epoch),
      late: 0,
    }));
    const rows = rowsOf(pickFrom(wegolite, ({ hulks }) => hulks)).map(
      (hull) => {
        const o = pickFrom(oolite, ({ hulks, late }) => ({
          ...hulks[hull],
          late,
        }));
        const w = pickFrom(wegolite, ({ hulks, late }) => ({
          ...hulks[hull],
          late,
        }));
        const asSource = (side: typeof o): boolean =>
          valuesOf(side).every(
            ({ ships, stateMismatches, explosions, late }) =>
              stateMismatches === 0 &&
              (hull === "viper"
                ? explosions.length === ships &&
                  explosions.every((seconds) => explodedOnTime(seconds, late))
                : explosions.length === 0),
          );
        const count = (side: typeof o): number =>
          total(valuesOf(side).map(({ ships }) => ships));
        const show = (side: typeof o): string =>
          shown(
            side,
            ({ ships, stateMismatches, explosions, late }) =>
              `${String(stateMismatches)}/${String(ships)} in another state, ` +
              `${String(explosions.length)} exploded` +
              explosions.map((seconds) => ` ${seconds.toFixed(3)}`).join("") +
              `, largest step ${late.toFixed(4)} s`,
            `${String(count(side))} hulks`,
          );
        const rule =
          hull === "viper" ? "explode at the timer" : "alive at the end";
        return {
          trials: {
            row: hull,
            each: HULK_PER_KIND,
            oolite: count(o),
            wegolite: count(w),
          },
          line:
            `${hull}: Oolite ${show(o)}; Wegolite ${show(w)}; ${rule}: ` +
            (asSource(o) && asSource(w) ? "agrees" : "differs"),
        };
      },
    );
    return reportOf(rows);
  },
);

describe("C7", () => {
  it.skipIf(mode.confirms || silent)(
    "should print the natural rate as a reading",
    () => {
      const { oolite, wegolite } = NATURAL_CAPSULES;
      const agree = poissonCountsAgree(
        { count: wegolite.capsules, exposure: wegolite.runs },
        { count: oolite.capsules, exposure: oolite.runs },
      );
      print(
        `C7 reading, no verdict: Oolite ${String(oolite.capsules)} capsules in ` +
          `${String(oolite.runs)} runs (the kept Phase 26 logs), Wegolite ` +
          `${String(wegolite.capsules)} in ${String(wegolite.runs)} (the last ` +
          `traffic run), each run ${String(NATURAL_CAPSULES.runSeconds)} s: ` +
          `the rates ${agree ? "agree" : "differ"}`,
      );
    },
  );
});

// What the scenarios share

type FlightSample =
  StagedSession["flights"][keyof StagedSession["flights"]]["samples"][number];

/** The mean of one run and the number of its capsules. */
interface Mean {
  readonly mean: number;
  readonly of: number;
}

/** The mean over the capsules of every run. */
function meanOf(side: Side<Mean>): number {
  const runs = valuesOf(side);
  return (
    total(runs.map(({ mean, of }) => mean * of)) /
    total(runs.map(({ of }) => of))
  );
}

function meanTrials(row: string, o: Side<Mean>, w: Side<Mean>): Trials {
  return {
    row,
    each: LAUNCHES_PER_HULL,
    oolite: total(valuesOf(o).map(({ of }) => of)),
    wegolite: total(valuesOf(w).map(({ of }) => of)),
  };
}

function shownMeans(side: Side<Mean>, unit: string): string {
  return shown(
    side,
    ({ mean }) => mean.toFixed(3),
    `${meanOf(side).toFixed(3)} ${unit}`,
  );
}

function reportOf(
  rows: readonly { readonly trials: Trials; readonly line: string }[],
): Report {
  return {
    trials: rows.map(({ trials }) => trials),
    lines: rows.map(({ line }) => line),
  };
}

/** `make`, called at most once. */
function once<Value>(make: () => Value): () => Value {
  let made: { readonly value: Value } | undefined;
  return () => (made ??= { value: make() }).value;
}
