// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The tripwire for the next flight mode (Phase 20, RESEARCH Inventory 1).
 *
 * Adding `"dead"` to `FlightMode` was a fail-open hazard: every place that
 * decides what a ship does by comparing the mode with a literal had to be
 * reviewed for the new member, and a negative comparison (`mode !== "docked"`)
 * quietly includes any mode added later. This guard makes the next addition as
 * visible as this one was. It scans comment-stripped `src/**` for a comparison
 * of any expression with a `FlightMode` literal (`===`, `!==`, `==` or `!=`
 * against `"docked"`, `"launching"`, `"inFlight"`, `"dead"` or `"escapePod"`,
 * on either side)
 * and pins two things:
 *
 * 1. the set of files that make such a comparison, and
 * 2. per file, the number of NEGATIVE comparisons (`!==` and `!=`), the
 *    fail-open shape the research inventory found in the clock block and the
 *    save mapping. The file set alone would have caught none of this phase's
 *    fix sites, which all sit in files that already compared a mode.
 *
 * A file that starts or stops comparing a mode literal, or whose count of
 * negative comparisons changes, fails the guard with a message to review that
 * file's gates for every mode, `"dead"` included. A legitimate new gate is
 * reviewed and then re-pinned in the same commit, by the plan that adds it.
 * Later plans write positive comparisons in files already on the list.
 *
 * It is a tripwire, not a proof. It cannot see a mode decided through a
 * `switch`, an `includes` call, a lookup table or a function that hides the
 * comparison, and it counts a comparison of any other string with the same
 * literals (a save mode, an event field) as a comparison too. Both errors fail
 * toward a review, never toward silence.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

/** The `FlightMode` members. */
const MODE = "docked|launching|inFlight|dead|escapePod";

/** `x === "mode"` and `"mode" === x`, with the operator captured. */
const COMPARISON = new RegExp(
  `(===|!==|==|!=)\\s*"(?:${MODE})"|"(?:${MODE})"\\s*(===|!==|==|!=)`,
  "g",
);

interface Counts {
  readonly total: number;
  readonly negative: number;
}

/** The comparison counts of one file's source, comments never counted. */
function countComparisons(source: string): Counts {
  let total = 0;
  let negative = 0;
  for (const match of withoutComments(source).matchAll(COMPARISON)) {
    total += 1;
    const operator = match[1] ?? match[2];
    if (operator === "!==" || operator === "!=") negative += 1;
  }
  return { total, negative };
}

/**
 * The files that compare a mode literal, each with its count of negative
 * comparisons, as reviewed for the `"dead"` mode of Phase 20. Sorted by path.
 *
 * Reviewed for the escape pod (plan 31-03). Adding `"escapePod"` to `MODE`
 * moved no count, because the pod's own gates are positive comparisons, so
 * every negative gate got a verdict for the pod instead: "passes" (the code
 * runs in the pod, and that is right), "stops" (the gate fails closed for the
 * pod, and that is right) or "rewrite" (a later plan changes it). The review
 * was of commit `ec12eb54`, before the plan. The lines are those of
 * `330c334e`, read again in Phase 33; find a moved one by its expression.
 *
 * - `src/sim/flight/controller.ts:92` stops: no control intent in the pod
 *   (D-03).
 * - `src/sim/flight/launch.ts:104` stops: no launch from the pod.
 * - `src/sim/flight/step.ts:304` and `:345` (two comparisons) stop: no docking
 *   computer and no jump; the pod drains no command anyway.
 * - `src/sim/flight/step.ts:583` passes: the clock runs through the ride, as
 *   Oolite's `updateClocks` does in every status.
 * - `src/sim/dock/step.ts:177` and `src/sim/dock/computer.ts:59` stop: the
 *   rescue docks through the pod branch of `stepFlight`, never through the
 *   manual or the computer docking.
 * - `src/app/session/start-session.ts:465`, `:1047`, `:1074` stop: the launch
 *   pre-roll, the Launch and the refuel buttons.
 * - `src/app/session/save-controller.ts:237`, `:856` and
 *   `src/persistence/autosave.ts:101` stop: the pod is never saved (D-12).
 * - `src/ui/station-tabs.ts:151` and `src/ui/station-nav.ts:173` stop: no
 *   station tabs, the chart nav hidden.
 * - `src/app/hints.ts:256` passes: it marks the launch hint seen, which a
 *   player who launched has seen. `:266` and `:270` stop: no in-flight hints
 *   with the HUD hidden (D-04).
 * - `src/sim/npc/proximity.ts:386` is "rewrite": the pod passes the gate, and
 *   plan 31-04 pushes its body with `canCollide: false` through a positive pod
 *   comparison (Oolite's collision filter, `Universe.m:6726-6730`).
 * - `src/app/session/station-controller.ts:875`, `:1036`, `:1088`, `:1113`,
 *   `:1205` stop: station screens and keys.
 * - `src/app/session/sim-driver.ts:515` passes (benign): the ride steps at
 *   `:508-510`, because no pre-roll runs in the pod (a pre-roll runs only while
 *   docked on the home screen before a launch); the `:515` branch is reached
 *   only while a pre-roll runs, and there it cancels the pre-roll and still
 *   steps (`:518-520`). `:737` passes: the manual-clock advance hook runs the
 *   ride; it refuses only with the chart or the status overlay open, which
 *   plan 31-06 closes at the eject.
 * - `src/app/session/flight-start.ts:162` stops: the seam starts only from
 *   docked.
 * - `src/app/session/probe-publisher.ts:245`, `:276`, `:306`, `:342`, `:369`,
 *   `:399` stop: no test spawn hook during the ride (`:399`, the capsule hook,
 *   plan 32-04). So does the missile test launch (plan 35-08), and its own
 *   gate in `src/sim/world/missile-launch-ordinal.ts`.
 * - `src/sim/world/departure.ts:966` passes, and so does `:1266` (a positive
 *   comparison under a negation, which this guard does not count): the pod is
 *   in the station's departure checks as any ship that is not docked, as
 *   Oolite's `DockEntity.m:939` reads `[ship status] != STATUS_DOCKED`.
 * - `src/sim/combat/ident.ts:295` stops: no ident step in the pod. Oolite polls
 *   no ident control in the escape sequence, and `enterDock:` clears the ident
 *   at the rescue (`PlayerEntity.m:6271`), as the rescue's `dockReset` does.
 * - `src/sim/combat/step.ts:1792-1793` passes: the post-world
 *   `updateIdentTarget` call under the world gate, which holds no mode literal.
 *   In the pod it drops every lock that is no longer valid (gone, destroyed or
 *   beyond scanner range) and acquires nothing. It posts `identLost` only when
 *   the target still exists and its position minus its own Newtonian velocity
 *   x dt lies within scanner range of the pod's start-of-tick position, that
 *   is when the pod's own move or the target's own velocity carried it out, as
 *   Oolite's range check after the pod's `applyVelocity:` prints it
 *   (`PlayerEntity.m:3222-3227`, `:2835-2839`); otherwise (a departure under
 *   the target's own thrust, a removal, a kill) the drop is silent, as
 *   Oolite's `primaryTarget` getter discards what the player's
 *   `isValidTarget:` refuses (`ShipEntity.m:8718-8723`,
 *   `PlayerEntity.m:3595-3603`). The call passes the tick's `dt` and the pod's
 *   start-of-tick position; the tick-granularity residuals are recorded in
 *   `updateIdentTarget`'s doc and in plan 31-08's FIDELITY row.
 * - `src/sim/combat/death.ts:94` stops: `killPlayer` is never reached from the
 *   pod (D-11).
 *
 * Two positive ternaries that the pod reaches:
 * `src/app/session/probe-publisher.ts:631` passes (the dock probe's outcome
 * reads inFlight during the ride, benign), and
 * `src/sim/world/control-impl.ts:294` passes (the pod keeps `playerLaw`, as
 * Oolite's `markTargetForFines` refuses only a dead or docked target,
 * `ShipEntityAI.m:1814-1823`; benign). Every other
 * positive comparison with `"inFlight"` fails closed for the pod by
 * construction; the ones the pod must pass were widened by plan 31-03 (the
 * world gate in `src/sim/sim.ts`, the bookkeeping block of
 * `src/sim/combat/step.ts`) or are reviewed in plan 31-07 (the app readers).
 */
const PINNED: Readonly<Record<string, number>> = Object.freeze({
  "src/app/hints.ts": 3,
  "src/app/hud-model.ts": 0,
  // The leave prompt (Phase 26.1, plan 10, D-03) is armed only for "launching"
  // and "inFlight", so "docked", "dead" and a later mode fail closed (no
  // prompt). Reviewed 2026-12-12.
  "src/app/leave-guard.ts": 0,
  "src/app/mode.ts": 0,
  "src/app/session/chart-controller.ts": 0,
  "src/app/session/event-router.ts": 0,
  // The `?test=1` flight-start seam (Phase 26.1, D-14) refuses every mode but
  // "docked", so "launching", "inFlight", "dead" and a later mode fail closed
  // (a thrown error, never a silent start); its write of "inFlight" is an
  // assignment, not a comparison. Reviewed 2026-12-12.
  "src/app/session/flight-start.ts": 1,
  // The in-flight status overlay (plan 24-09) opens only when "inFlight", so
  // "docked", "launching", "dead" and a later mode fail closed; docking, a jump
  // and the death close it. Reviewed 2026-12-07.
  "src/app/session/flight-status-controller.ts": 0,
  "src/app/session/frame-loop.ts": 0,
  // The five `?test=1` spawn hooks (shooter, attacker, flyers, anarchy, pods)
  // each refuse unless the mode is "inFlight", so "dead" and "launching" fail
  // closed (the anarchy hook, plan 21-16, reviewed 2026-11-26; the pods hook,
  // plan 24-17, reviewed 2026-12-08). The missile test launch (plan 35-08),
  // which only the test bundles have, refuses the same modes; reviewed
  // 2026-12-24. So do the staged missile bursts (plan 35-22), in the same
  // bundles; reviewed 2026-12-24.
  "src/app/session/probe-publisher.ts": 8,
  "src/app/session/render-driver.ts": 0,
  // The in-flight refusal (plan 26.1-08, D-01): a snapshot exists only for a
  // "docked" state, so "launching", "inFlight" and a later mode fail closed
  // (skip reason "in-flight", nothing queued); "dead" is refused before it.
  // Reviewed 2026-12-12. Plan 26.1-11 (format 7, D-02) removed the third, the
  // Load's in-flight anchor flag: a Load always restores docked, so it has no
  // mode left to compare. Reviewed 2026-12-13.
  "src/app/session/save-controller.ts": 2,
  "src/app/session/sim-driver.ts": 2,
  "src/app/session/start-session.ts": 3,
  // docked-f-keys: navigateByKey opens a station screen only while docked, so
  // "dead", "launching" and "inFlight" fail closed (reviewed 2026-11-24). Its one
  // in-flight branch, F5 over the open chart, matches "inFlight" positively and
  // opens only the read-only status overlay, so every other mode still falls
  // through to the docked-only return (Phase 24, reviewed 2026-12-07).
  "src/app/session/station-controller.ts": 5,
  // The save holds a docked state only (format 7, plan 26.1-11, D-02): the
  // producer refuses every mode but "docked", so "launching", "inFlight" and a
  // later mode fail closed (a thrown error, nothing encoded); "dead" is refused
  // before it with its own message. save.ts compares no mode since the saved
  // mode went. Reviewed 2026-12-13.
  "src/persistence/autosave.ts": 1,
  // A missile's blast (plan 35-05) hits the player when "launching" or
  // "inFlight", as a laser does (`./step.ts` below); only the push of an
  // explosion spares a launching player (`../world/step.ts` below, FIDELITY
  // E-147). "docked", "dead", "escapePod" and a later mode fail closed (no
  // record); reviewed again 2026-12-25 (Phase 35 review, WR-01).
  "src/sim/combat/blast.ts": 0,
  "src/sim/combat/collide.ts": 0,
  "src/sim/combat/death.ts": 1,
  "src/sim/combat/ident.ts": 1,
  "src/sim/combat/ledger.ts": 0,
  "src/sim/combat/step.ts": 0,
  "src/sim/dock/computer.ts": 1,
  "src/sim/dock/step.ts": 1,
  "src/sim/flight/controller.ts": 1,
  "src/sim/flight/launch.ts": 1,
  "src/sim/flight/step.ts": 4,
  "src/sim/hyperspace/arrival.ts": 0,
  "src/sim/npc/proximity.ts": 1,
  // The player's collision radius (Phase 31 review, WR-01): the capsule's
  // only for "escapePod", the Cobra's for every other mode; a "docked" or
  // "dead" player is no NPC's body anyway, and a later mode fails toward the
  // Cobra's size, as before the pod. New file; reviewed 2026-12-19.
  "src/sim/npc/stats.ts": 0,
  // The eject (plan 31-03) acts only when "inFlight", so "docked", "launching",
  // "dead" and the pod itself fail closed (no eject, no event). New file.
  "src/sim/player/escape-pod.ts": 0,
  "src/sim/sim.ts": 0,
  // The law writes on the player (plan 25-03): a "dead" player is not marked,
  // forgiven or fined, and a "docked" one is not marked for fines, as Oolite's
  // `markTargetForFines` refuses STATUS_DEAD and STATUS_DOCKED
  // (`OOJSShip.m:3361`); its `setBounty` refuses no status, so "docked",
  // "launching" and "inFlight" take an offence; reviewed 2026-12-09.
  "src/sim/world/control-impl.ts": 0,
  // The launch occupancy test (plan 23-18, `dockingCorridorIsEmpty`) weighs
  // the player in every mode but "docked", as Oolite weighs every ship whose
  // status is not STATUS_DOCKED (`DockEntity.m:939`): "launching", "inFlight"
  // and "dead" block a launch, and a later mode fails toward blocking (a
  // waiting launch), never toward a launch into the player; reviewed
  // 2026-12-02.
  "src/sim/world/departure.ts": 1,
  // A missile launch (plan 35-17). As the launcher, a "docked", "dead" or
  // "escapePod" player is refused; as the target, a "docked" or "dead" one, the
  // scanner's rule (`view-impl.ts`), so a pod can be aimed at. "launching" and
  // "inFlight" pass both. A later mode would pass both too: review it here.
  // New comparisons, all positive; reviewed 2026-12-24.
  "src/sim/world/missile-launch.ts": 0,
  // The test launch by ordinals (plan 35-08) asks only when "inFlight", so
  // every other mode and a later one fail closed: a request made while docked
  // would stay queued, because the world is not stepped then; reviewed
  // 2026-12-24.
  "src/sim/world/missile-launch-ordinal.ts": 1,
  // A burnt-out wreck's blast (plan 23-29, `heatDeathBlastContext`) pushes
  // the player only when "inFlight", the kills' rule (`../combat/step.ts`):
  // "launching" is kept unpushed (FIDELITY E-147, Phase 23 D-07), and
  // "docked", "dead" and a later mode fail closed (no push); reviewed
  // 2026-12-02.
  "src/sim/world/step.ts": 0,
  // The scanner (plan 23-04) leaves the player out when "docked" or "dead"
  // (Oolite's `isValidTarget` refuses STATUS_DOCKED and STATUS_DEAD), so
  // "launching" and "inFlight" are scanned; reviewed 2026-12-02.
  "src/sim/world/view-impl.ts": 0,
  "src/ui/station-nav.ts": 1,
  "src/ui/station-tabs.ts": 1,
});

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

const REVIEW =
  'review that file\'s gates for every flight mode, "dead" included, then re-pin it here';

/** Violations of `pinned` over `files`, one message per file. */
function gateViolations(
  files: readonly SourceFile[],
  pinned: Readonly<Record<string, number>>,
): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const { path, source } of files) {
    const { total, negative } = countComparisons(source);
    if (total === 0) continue;
    seen.add(path);
    const expected = pinned[path];
    if (expected === undefined) {
      found.push(
        `${path}: compares a FlightMode literal and is not on the pinned list (${String(negative)} negative); ${REVIEW}`,
      );
    } else if (expected !== negative) {
      found.push(
        `${path}: the count of negative mode comparisons changed from ${String(expected)} to ${String(negative)}; ${REVIEW}`,
      );
    }
  }
  for (const path of Object.keys(pinned)) {
    if (!seen.has(path)) {
      found.push(
        `${path}: no longer compares a FlightMode literal (or is gone); ${REVIEW}`,
      );
    }
  }
  return found.sort();
}

describe("the flight-mode gates are pinned (the tripwire for the next mode)", () => {
  const PINNED_PATH = "src/sim/x.ts";
  const synthetic = (source: string, path = PINNED_PATH): string[] =>
    gateViolations([{ path, source }], { [PINNED_PATH]: 1 });

  it("holds on the tree: the comparing files and their negative counts are the pinned ones", () => {
    const files = listSrcFiles();

    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(files.length).toBeGreaterThanOrEqual(100);
    const sources = files.map((path) => ({
      path,
      source: readFileSync(join(REPO_ROOT, path), "utf8"),
    }));
    const found = gateViolations(sources, PINNED);
    expect(found, found.join("\n")).toEqual([]);
    // The files of this phase's own gates are on the list.
    for (const path of [
      "src/sim/combat/ledger.ts",
      "src/sim/combat/death.ts",
      "src/sim/hyperspace/arrival.ts",
    ]) {
      expect(Object.keys(PINNED), path).toContain(path);
    }
  });

  it("fails a new comparing file, naming it", () => {
    const found = synthetic(
      'if (state.mode === "dead") return;\n',
      "src/new.ts",
    );

    expect(found).toHaveLength(2);
    expect(found[0]).toContain("src/new.ts");
    expect(found[0]).toContain("not on the pinned list");
    expect(found[0]).toContain('"dead" included');
  });

  it("fails an extra negative comparison in a pinned file, naming it", () => {
    const found = synthetic(
      [
        'if (a.mode !== "docked") return;',
        'if (b.mode !== "inFlight") return;',
      ].join("\n"),
    );

    expect(found).toHaveLength(1);
    expect(found[0]).toContain(PINNED_PATH);
    expect(found[0]).toContain("from 1 to 2");
    expect(found[0]).toContain('"dead" included');
  });

  it("counts a loose inequality and a literal on the left as negative comparisons", () => {
    expect(countComparisons('if (a.mode != "docked") return;\n').negative).toBe(
      1,
    );
    expect(
      countComparisons('if ("docked" !== a.mode) return;\n').negative,
    ).toBe(1);
    expect(
      countComparisons('if ("docked" === a.mode) return;\n').negative,
    ).toBe(0);
  });

  it("passes a comment holding a comparison, and a new positive comparison in a pinned file", () => {
    expect(
      synthetic(
        [
          'if (a.mode !== "docked") return;',
          '// if (b.mode !== "inFlight") return;',
          '/* c.mode !== "launching" */',
          'if (d.mode === "dead") return;',
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("fails a pinned file that stops comparing a mode literal", () => {
    const found = synthetic("export const x = 1;\n");

    expect(found).toHaveLength(1);
    expect(found[0]).toContain(PINNED_PATH);
    expect(found[0]).toContain("no longer compares");
  });
});
