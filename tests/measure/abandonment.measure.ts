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

import { describe, expect, it, vi } from "vitest";

import {
  journeySessions,
  readAbandonmentReference,
  REFERENCE_VARIABLE,
  stagedSessions,
} from "./abandonment-reference.js";
import type {
  AbandonmentReference,
  StagedSession,
} from "./abandonment-reference.js";
import {
  stageChoices,
  stageHitCase,
  stageHulks,
  stageJourneyControls,
  stageJourneys,
  stageLaunches,
  stagePodFit,
  StagingFault,
} from "./abandonment-stage.js";
import type {
  ChoiceSeen,
  HitCount,
  Journey,
  JourneyRun,
  Retirement,
  TracePoint,
} from "./abandonment-stage.js";
import {
  ABANDON_CHANCE,
  binomialInterval,
  CHOICES_PER_POINT,
  CHOICES_STATION_ONLY,
  choiceVerdict,
  CONFIRMATION_EPOCHS,
  delayReading,
  explodedOnTime,
  flightTolerance,
  HIT_CASES,
  hitCaseVerdict,
  HULK_PER_KIND,
  JOURNEY_EPOCHS,
  JOURNEY_EXTRA_EPOCHS,
  JOURNEY_PLANET_CAPSULES,
  JOURNEY_STATION_CAPSULES,
  journeyVerdict,
  JUDGED_EPOCHS,
  LAUNCHES_PER_HULL,
  NATURAL_CAPSULES,
  POD_FIT_HULLS,
  POD_FIT_PER_HULL,
  podFitAgrees,
  readRandomTest,
  REHEARSAL_EPOCHS,
  REHEARSAL_JOURNEY_EPOCHS,
  REHEARSAL_JOURNEY_EXTRA_EPOCHS,
  SMOKE_EPOCH,
  STATION_CHOICE_CHANCE,
  TYPE_A_SESSIONS,
  TYPE_B_SESSIONS,
} from "./abandonment-thresholds.js";
import type { ChoiceCounts, ChoicePoint } from "./abandonment-thresholds.js";
import {
  poissonCountsAgree,
  proportionsAgree,
} from "./oolite-comparison-thresholds.js";
import type { Proportion } from "./oolite-comparison-thresholds.js";

/** Every retirement of a run: `retireShip` takes a reason and keeps none. */
const { retired } = vi.hoisted(() => ({ retired: [] as Retirement[] }));

vi.mock("../../src/sim/world/retire.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/sim/world/retire.js")>();
  return {
    ...actual,
    retireShip: (...args: Parameters<typeof actual.retireShip>) => {
      const removed = actual.retireShip(...args);
      if (removed) retired.push({ id: args[1], reason: args[2] });
      return removed;
    },
  };
});

/** What one value of `WEGOLITE_ABANDONMENT_EPOCHS` runs. */
interface Mode {
  /** The only kind of reference it reads. */
  readonly reference: AbandonmentReference["kind"];
  /** One per session of type A. */
  readonly epochs: readonly number[];
  /** One per session of type B. */
  readonly journeys: readonly number[];
  /** What replaces a journey epoch that lost a capsule. */
  readonly extras: readonly number[];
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
      journeys: JOURNEY_EPOCHS,
      extras: JOURNEY_EXTRA_EPOCHS,
      fullSize: true,
      confirms: false,
    },
  ],
  [
    "smoke",
    {
      reference: "smoke",
      epochs: [SMOKE_EPOCH],
      journeys: [SMOKE_EPOCH],
      extras: [],
      fullSize: false,
      confirms: false,
    },
  ],
  [
    "rehearsal",
    {
      reference: "rehearsal",
      epochs: REHEARSAL_EPOCHS,
      journeys: REHEARSAL_JOURNEY_EPOCHS,
      extras: REHEARSAL_JOURNEY_EXTRA_EPOCHS,
      fullSize: true,
      confirms: false,
    },
  ],
  [
    "confirmation",
    {
      reference: "confirmation",
      epochs: CONFIRMATION_EPOCHS,
      journeys: [],
      extras: [],
      fullSize: true,
      confirms: true,
    },
  ],
  [
    "smoke-confirmation",
    {
      reference: "smoke",
      epochs: [SMOKE_EPOCH],
      journeys: [],
      extras: [],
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
  /** The type of the sessions it reads. */
  readonly type: "A" | "B";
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
      for (const line of leftOut(name)) print(line);
      it.skip(title);
      return;
    }
    it(title, () => {
      const { type, trials, lines } = silent ? quietly(name, read) : read();
      for (const row of trials) checkTrials(name, type, row);
      if (silent) {
        // On a line of its own, whatever the reporter wrote before it.
        console.info(`\n${modeName.toUpperCase()} ${name} complete`);
        return;
      }
      for (const line of lines) print(`${name} ${line}`);
    });
  });
}

/** In a confirmation, the line that says that `what` is not read. */
function leftOut(what: string): readonly string[] {
  return mode.confirms ? [`${what} skipped: not part of a confirmation`] : [];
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
  type: Report["type"],
  { row, each, oolite, wegolite }: Trials,
): void {
  const epochs = type === "A" ? mode.epochs : mode.journeys;
  const judged = type === "A" ? TYPE_A_SESSIONS : TYPE_B_SESSIONS;
  if (wegolite !== each * epochs.length) {
    throw new Error(`${name} ${row}: Wegolite is short of trials`);
  }
  if (mode.fullSize ? oolite !== each * judged : oolite === 0) {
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

/** A verdict of a random test, and what the reading rules ask after it. */
function randomTest(agrees: boolean): string {
  const verdict = agrees ? "agrees" : "differs";
  return mode.confirms
    ? verdict
    : `${verdict}, reading: ${readRandomTest(agrees)}`;
}

/**
 * The three random tests of one sample, each with its own reading: a test that
 * missed is confirmed by that same test, not by one of the other two.
 */
function sampleTests(
  wegolite: Proportion,
  oolite: Proportion,
  chance: number,
): string {
  const inside = (side: Proportion): string => {
    const [low, high] = binomialInterval(side.trials, chance);
    const agrees = side.successes >= low && side.successes <= high;
    return `${String(low)} to ${String(high)}: ${randomTest(agrees)}`;
  };
  return (
    `Oolite in ${inside(oolite)}; Wegolite in ${inside(wegolite)}; ` +
    `equal shares: ${randomTest(proportionsAgree(wegolite, oolite))}`
  );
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
    const chanceOf = (hull: string): number => {
      const chance = POD_FIT_HULLS.find(({ key }) => key === hull)?.chance;
      if (chance === undefined) throw new StagingFault("a hull of no row");
      return chance;
    };
    const isExact = (hull: string): boolean => [0, 1].includes(chanceOf(hull));
    const hulls = rowsOf(wegolite).filter(
      (hull) => !mode.confirms || !isExact(hull),
    );
    const rows = hulls.map((hull) => {
      const chance = chanceOf(hull);
      const fitted = (side: Side<StagedSession["fits"]>): Side<Proportion> =>
        pickFrom(side, (fits) => ({
          successes: fits[hull].fitted,
          trials: fits[hull].ships,
        }));
      const o = fitted(oolite);
      const w = fitted(wegolite);
      const agrees = podFitAgrees(chance, pooled(w), pooled(o));
      return {
        trials: {
          row: hull,
          each: POD_FIT_PER_HULL,
          oolite: pooled(o).trials,
          wegolite: pooled(w).trials,
        },
        line:
          `${hull}: Oolite ${shownShares(o)}; Wegolite ${shownShares(w)}; ` +
          (isExact(hull)
            ? `every one of chance ${String(chance)}: ${agrees ? "agrees" : "differs"}`
            : randomTest(agrees)),
      };
    });
    const { type, trials, lines } = reportOf(rows);
    return { type, trials, lines: [...lines, ...leftOut("exact hulls")] };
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
            : `${sampleTests(pooled(w), pooled(o), ABANDON_CHANCE)}; ` +
              `together ${verdict}`),
      };
    });
    const { type, trials, lines } = reportOf(rows);
    return { type, trials, lines: [...lines, ...leftOut("c1c")] };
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

scenario("C4", "should read what capsules choose", { confirmed: true }, () => {
  const oolite = ooliteSide(({ choices }) => choices);
  const staged = wegoliteSide(stageChoices);
  const wegolite = pickFrom(staged, ({ choices }) => choices);
  const points = rowsOf(wegolite).filter(
    (point) => !mode.confirms || point !== "P",
  );
  const rows = points.map((point) => {
    const o = pickFrom(oolite, (choices) => choices[point]);
    const w = pickFrom(wegolite, (choices) => choices[point]);
    const show = (side: typeof o): string =>
      shown(side, shownChoices, shownChoices(choicesOf(side)));
    return {
      trials: {
        row: point,
        each: point === "P" ? CHOICES_STATION_ONLY : CHOICES_PER_POINT,
        oolite: capsulesOf(choicesOf(o)),
        wegolite: capsulesOf(choicesOf(w)),
      },
      line:
        `${point} station/planet/none: Oolite ${show(o)}; ` +
        `Wegolite ${show(w)}; ` +
        choiceReading(point, choicesOf(w), choicesOf(o)),
    };
  });
  const { trials, lines, type } = reportOf(rows);
  const seen = valuesOf(staged).flatMap((run) => run.seen);
  const states = points.map(
    (point) => `${point} Wegolite when read: ${tally(point, seen)}`,
  );
  return { type, trials, lines: [...lines, ...states, ...leftOut("P")] };
});

scenario("C5", "should read how the journeys end", { confirmed: false }, () => {
  const oolite = ooliteJourneys();
  const wegolite = oolite === "not measured" ? oolite : wegoliteJourneys();
  if (oolite === "not measured" || wegolite === "not measured") {
    if (silent) throw new StagingFault("too many runs lost a capsule");
    const side = oolite === "not measured" ? "Oolite" : "Wegolite";
    return {
      type: "B",
      trials: [],
      lines: [
        `not measured: ${side} lost a capsule in more runs than are replaced`,
      ],
    };
  }
  const w = pickFrom(wegolite, ({ journeys }) => journeys);
  const rows = (["station", "planet"] as const).map((body) => {
    const wanted = body === "station" ? "docked" : "landed";
    const arrived = (side: Side<readonly Journey[]>): Side<Proportion> =>
      pickFrom(side, (journeys) => {
        const bound = journeys.filter((journey) => journey.body === body);
        return {
          successes: bound.filter(({ outcome }) => outcome === wanted).length,
          trials: bound.length,
        };
      });
    const oShare = arrived(oolite);
    const wShare = arrived(w);
    return {
      trials: {
        row: body,
        each:
          body === "station"
            ? JOURNEY_STATION_CAPSULES
            : JOURNEY_PLANET_CAPSULES,
        oolite: pooled(oShare).trials,
        wegolite: pooled(wShare).trials,
      },
      line:
        `${body} capsules ${wanted}: Oolite ${shownShares(oShare)}; ` +
        `Wegolite ${shownShares(wShare)}: ` +
        journeyVerdict(body, pooled(wShare), pooled(oShare)),
    };
  });
  const ends = (name: string, side: Side<readonly Journey[]>): string[] =>
    side.flatMap(([run, journeys]) =>
      journeys.map(
        (journey, index) =>
          `${name} ${run} #${String(index + 1)} ${shownJourney(journey)}`,
      ),
    );
  return {
    type: "B",
    trials: rows.map(({ trials }) => trials),
    lines: [
      ...rows.map(({ line }) => line),
      ...ends("Oolite", oolite),
      ...ends("Wegolite", w),
      ...wegolite.flatMap(([run, { trace }]) =>
        trace.map((point) => `Wegolite ${run} ${shownPoint(point)}`),
      ),
    ],
  };
});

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

describe("controls", () => {
  it.runIf(modeName === "smoke")(
    "should tell the outcomes of a journey apart",
    () => {
      const { journeys } = stageJourneyControls(SMOKE_EPOCH, retired);

      for (const journey of journeys) {
        print(`controls ${shownJourney(journey)}`);
      }
      expect(journeys.map(({ outcome }) => outcome)).toEqual([
        "docked",
        "landed",
        "destroyed",
        "gone",
      ]);
    },
  );
});

// What the scenarios share

/** What the capsules of every run chose. */
function choicesOf(side: Side<ChoiceCounts>): ChoiceCounts {
  const runs = valuesOf(side);
  return {
    station: total(runs.map(({ station }) => station)),
    planet: total(runs.map(({ planet }) => planet)),
    none: total(runs.map(({ none }) => none)),
  };
}

function capsulesOf({ station, planet, none }: ChoiceCounts): number {
  return station + planet + none;
}

function shownChoices({ station, planet, none }: ChoiceCounts): string {
  return [station, planet, none].join("/");
}

function choiceReading(
  point: ChoicePoint,
  wegolite: ChoiceCounts,
  oolite: ChoiceCounts,
): string {
  const verdict = choiceVerdict(point, wegolite, oolite);
  if (point === "P") return `every one the station: ${verdict}`;
  // No random test: a second sample is no answer to a capsule without a choice.
  if (wegolite.none > 0 || oolite.none > 0) {
    return `${verdict}, a capsule chose no body`;
  }
  const stations = (side: ChoiceCounts): Proportion => ({
    successes: side.station,
    trials: capsulesOf(side),
  });
  return (
    `${sampleTests(stations(wegolite), stations(oolite), STATION_CHOICE_CHANCE)}; ` +
    `together ${verdict}`
  );
}

/** The capsules of `point` by choice, alert condition and target. */
function tally(point: ChoicePoint, seen: readonly ChoiceSeen[]): string {
  const counts = new Map<string, number>();
  for (const { point: at, choice, alert, target } of seen) {
    if (at !== point) continue;
    const state = `${choice} alert ${String(alert)} target ${target}`;
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  return [...counts]
    .map(([state, count]) => `${String(count)} ${state}`)
    .join(", ");
}

/** The journeys of the reference, or that it lost too many capsules. */
function ooliteJourneys(): Side<readonly Journey[]> | "not measured" {
  const found = journeySessions(reference);
  if (found === "not measured") return found;
  // No valid session: lost ones say why, a file without any is not a reading.
  if (found.length === 0) {
    if (reference.sessions.some(isLostJourney)) return "not measured";
    throw new Error("a session of type B is missing");
  }
  return found.map(({ id, journeys }) => [id, journeys]);
}

function isLostJourney(
  session: AbandonmentReference["sessions"][number],
): boolean {
  return (
    session.type === "B" &&
    session.status === "void" &&
    session.reason === "gone"
  );
}

/**
 * The mode's journey epochs. One that lost a capsule to a scoop is void, and
 * the next extra epoch stands in for it; without one left C5 is not measured.
 */
function wegoliteJourneys(): Side<JourneyRun> | "not measured" {
  const extras = [...mode.extras];
  const runs: [string, JourneyRun][] = [];
  for (const planned of mode.journeys) {
    let epoch = planned;
    let run = stageJourneys(epoch, retired);
    while (run.journeys.some(({ outcome }) => outcome === "gone")) {
      const extra = extras.shift();
      if (extra === undefined) return "not measured";
      if (!silent) {
        print(`C5 Wegolite epoch ${String(epoch)} is void: gone`);
      }
      epoch = extra;
      run = stageJourneys(epoch, retired);
    }
    runs.push([`epoch ${String(epoch)}`, run]);
  }
  return runs;
}

function shownJourney({ body, start, outcome, seconds, by }: Journey): string {
  return (
    `${body} from ${start.distance.toFixed(1)} m at ` +
    `${start.speed.toFixed(3)} m/s, drift ${start.drift.toFixed(4)} m/s: ` +
    `${outcome}${by === undefined ? "" : ` by ${by}`} at ${seconds.toFixed(3)} s`
  );
}

function shownPoint(point: TracePoint): string {
  return (
    `#${String(point.capsule)} at ${String(point.seconds)} s: ` +
    `${point.distance.toFixed(1)} m to go, chose ${point.chosen}, ` +
    `waypoint ${point.waypoint ? "set" : "none"}, ` +
    `docking ${point.docking ? "instructed" : "none"}, ` +
    `alert ${String(point.alert)}, target ${point.target}`
  );
}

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
    type: "A",
    trials: rows.map(({ trials }) => trials),
    lines: rows.map(({ line }) => line),
  };
}

/** `make`, called at most once. */
function once<Value>(make: () => Value): () => Value {
  let made: { readonly value: Value } | undefined;
  return () => (made ??= { value: make() }).value;
}
