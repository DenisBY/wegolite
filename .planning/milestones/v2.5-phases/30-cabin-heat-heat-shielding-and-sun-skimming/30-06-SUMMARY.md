---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 06
subsystem: hud
tags: [hud, warning, hints, ct-bar, alt-hint, cabin-heat, fidelity, settings]

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: stepPlayerCabin, CabinStep, outsideTemperature, airFriction (plan 30-01), heatInsulationFor (30-03), the sun skim and isSkimming (30-04)
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: MessageQueue.sustain, the kept row rules (plan 30-05)
provides:
  - "isCabinHeating(temperature, step) in src/sim/combat/heat.ts: does one more fixed step end no cooler than the cabin is"
  - "src/app/heat-warning.ts: HeatWarningState, createHeatWarningState, stepHeatWarning, HEAT_WARNING_TEMPERATURE (128), HEAT_WARNING_REARM_TEMPERATURE (120)"
  - "SessionState.core.heatWarning, started new at a Load and at a death"
  - "the HUD line 'Cabin overheating' (kept row, four seconds, once per approach)"
  - "cabinTempBarColor(temperature, flash) in src/render/hud/draw.ts: the CT bar as Oolite's drawCabinTempBar:, with the ALT bar's white flash"
  - "planetAltitudeDial(position, layout) in src/sim/combat/alert.ts and the hint gauge altitude; hintGauges(bars, planetAltitude)"
  - "hint id altitude (twelfth, last) and the corrected CT and FUEL texts"
  - "FIDELITY E-420 (divergence) and E-421 (divergence in the flash colour only); the pending todo for the LT bar's colours"
affects: [30-07, 30-08, 30-09, 30-10, 30-11]

actuals:
  tokens: 76000
  tasks: 2
  commits: 2

plan_head_before: 743a8856cdbd98edb12539da95bea1e7fafa7118
plan_head_after: 4a308600
commits: 2

tech-stack:
  added: []
  patterns:
    - "the warning rule is a pure state with one boolean, stepped once per frame by the render driver, which alone asks whether the ship is in flight"
    - "a hint reads a value of the live state through a sim function, never a bar that the HUD drew from a wider rule"
    - "a HUD bar colour is a pure function exported from draw.ts, tested as a table"

key-files:
  created:
    - src/app/heat-warning.ts
    - tests/app/heat-warning.test.ts
    - tests/hud/cabin-temp-bar.test.ts
    - .planning/todos/pending/2026-12-17-lt-bar-colours.md
  modified:
    - src/sim/combat/heat.ts
    - src/sim/combat/alert.ts
    - src/app/hints.ts
    - src/settings/schema.ts
    - src/app/session/context.ts
    - src/app/session/render-driver.ts
    - src/app/session/save-controller.ts
    - src/app/session/event-router.ts
    - src/render/hud/draw.ts
    - tests/sim/combat/heat.test.ts
    - tests/sim/combat/alert.test.ts
    - tests/app/hints.test.ts
    - tests/app/session/render-driver.test.ts
    - tests/app/session/save-controller.test.ts
    - tests/app/session/death-flow.test.ts
    - tests/settings/schema.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-11-18-wire-the-hud-altitude-bar.md

key-decisions:
  - "The warning asks whether the next cabin step ends no cooler than the cabin is (isCabinHeating calls stepPlayerCabin with the live friction, speed and insulation), so laser heat alone never warns and a cabin at rest at exactly 128 does"
  - "The state is spent when the line shows and ready again only below 120 degrees (a swing between 121 and 140 never repeats it)"
  - "The CT bar's flash is the ALT bar's white, not redplus_color (E-421)"
  - "The ALT hint reads planetAltitudeDial of the live state, never the ALT bar (D-08), strictly below 0.25 (10 km of 40 km)"

patterns-established:
  - "A Load and a death start session-only message state new where the queue is emptied"
  - "An id appended to HINT_IDS keeps stored settings valid because the reader keeps known ids and at most 16"

requirements-completed: [DEATH-07, QUAL-15]

coverage:
  - id: D1
    description: "The HUD says Cabin overheating once per approach when the sun or the air heats the cabin to half of the gauge, also beside the skim text and a jump countdown, never for laser heat alone"
    requirement: DEATH-07
    verification:
      - kind: unit
        ref: "tests/app/heat-warning.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/heat.test.ts#isCabinHeating (Phase 30, D-01, plan 30-06)"
        status: pass
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#renderFrame cabin overheating warning (Phase 30, D-01, plan 30-06)"
        status: pass
      - kind: unit
        ref: "tests/app/session/save-controller.test.ts and tests/app/session/death-flow.test.ts (the state starts new)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The CT bar is green, yellow above a quarter, red above 0.8 and flashes white above 0.9"
    requirement: DEATH-07
    verification:
      - kind: unit
        ref: "tests/hud/cabin-temp-bar.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "The CT and FUEL hints name the real heat and fuel sources; a first-use ALT hint comes once below 10 km over the planet and never because of the sun; stored settings stay valid"
    requirement: QUAL-15
    verification:
      - kind: unit
        ref: "tests/app/hints.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/alert.test.ts#planetAltitudeDial (Phase 30, D-08, plan 30-06)"
        status: pass
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#renderFrame ALT hint (Phase 30, D-07, D-08, plan 30-06)"
        status: pass
      - kind: unit
        ref: "tests/settings/schema.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "How the warning, the yellow-red CT bar and the white flash read on the real screen near the sun"
    verification: []
    human_judgment: true
    rationale: "The pixels are checked by the colour table and the recorded rows; whether four seconds and the flash read well at the corner of the HUD is a visual judgment for the phase's look in a real browser"

duration: 40min
completed: 2026-12-18
status: complete
---

# Phase 30 Plan 06: the cabin overheating warning, the CT bar colours and the true hints Summary

**"Cabin overheating" once per approach at half of the CT gauge (only while the sun or the air heats), the CT bar in Oolite's green, yellow, red and white flash, the CT and FUEL hints naming the real sources, and an ALT first-use hint that reads the planet's dial alone.**

## Performance

- **Duration:** about 40 min
- **Started:** 2026-12-17T22:50:00Z (approximate, not recorded at the start)
- **Completed:** 2026-12-17T23:50:00Z (with the remote runs)
- **Tasks:** 2 of 2
- **Files changed:** 24 (1047 insertions, 46 deletions over the base `743a8856`; part of the FIDELITY.md diff is prettier re-padding table rows)

## Accomplishments

- **Task 1 (tracer).** `isCabinHeating` calls the cabin step itself for one `DT` and says yes when the cabin ends no cooler (an equilibrium counts, so a cabin at rest at exactly 128 is warned of); 200 degrees at 4,900 m and 350 m/s falls to 199.78 and is no. `heat-warning.ts` holds one boolean: the line shows when ready, at 128 or more and heating, then it is spent until the cabin falls below 120. The state sits in the session context beside the jettison guard and starts new at a Load and a death. The render driver steps it once per frame in flight and calls `sustain("Cabin overheating", 4)` once; all three rows (warning, skim text, countdown) stay readable. `cabinTempBarColor` gives the CT bar Oolite's thresholds with the ALT bar's white flash.
- **Task 2.** The CT text names the sun, fast flight in air and laser hits; the FUEL text names the Fuel Scoops; the new hint `altitude` (twelfth, last) fires once when the planet's dial is strictly below 0.25 (10 km), on the same frame the ALT bar turns red. `planetAltitudeDial` is the planet half of `dialAltitude` (which keeps its answer), and the render driver gives `hintGauges` that dial of the live state, so a small sun never triggers it. Stored settings of the eleven older ids stay valid.
- Documents: PROJECT.md (new row for the warning; the gauge hint row amended), FIDELITY E-420 and E-421 (E-247 now points at E-421), CHANGELOG, the ALT-bar todo moved to `completed/`, and the LT bar's gap recorded as a pending todo.

## Task Commits

1. **Task 1: the warning and the CT bar colours** - `66b8b1f5` (feat)
2. **Task 2: the hints and the ALT hint** - `4a308600` (feat)

Task 1 is typed `tracer`: its `<verify>` was run end to end (and again on the remote through `verify`) before Task 2 began.

## Verification

| Check | Where | Result |
| --- | --- | --- |
| Task 1 verify (heat-warning, render-driver, save-controller, hud, heat, guards, fidelity), lint, typecheck | local | pass; lint exit 0, typecheck exit 0; the guards and the fidelity contract against the pinned tree (`OOLITE_SRC`) passed in the 48-file run |
| Task 2 verify (hints, alert, render-driver, settings, hud, guards), lint, typecheck | local | pass (158 files, 3692 tests, with `tests/contract`, `tests/guards`, `tests/app/session`, `tests/sim/combat`); lint exit 0, typecheck exit 0 |
| Full `test` service on `4a308600` | remote | exit 0: 547 files passed, 1 skipped; 18327 tests passed, 175 skipped; plus 348 tests in the second run of the service |
| `verify` on `4a308600` | remote | exit 0: the same unit totals, the e2e smoke subset 33 passed |
| `git diff --name-only 743a8856 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` | local | prints nothing |
| `git diff --quiet 72a6ff36 -- tests/hud/altitude-bar.test.ts` | local | exit 0 |

Logs: `/tmp/wegolite-30/30-06-test.log`, `30-06-verify.log`, `30-06-t2-local.log`.

The SUMMARY is the only file after `4a308600`; the full `test` ran on that commit, which holds all code, test and document changes.

## Guard mutations

Each was run once against a scratch copy under `/tmp` mounted read-only over the file; the scratch was deleted.

- **Task 1, the second level at 128.** `HEAT_WARNING_REARM_TEMPERATURE = 128` in a copy of `src/app/heat-warning.ts`: `tests/app/heat-warning.test.ts` fails three cases: "is half of the CT gauge to warn and 120 degrees ..." (128 against 120), "shows no second line for a ship that swings between 121 and 140 degrees" (20 lines against 1, so it shows the line at every swing, not only twice as the plan says), and "is not ready again at exactly 120 degrees, and is ready below it". At 120 the swing shows it once.
- **Task 1, a changed ALT colour.** `git diff --quiet 72a6ff36 -- tests/hud/altitude-bar.test.ts` exits 0: the ALT colour table did not need an edit.
- **Task 2, `dialAltitude` in place of the planet's dial.** `planetAltitudeDial` replaced by `dialAltitude` in a copy of `src/app/session/render-driver.ts`: the case "does not come for the sun's surface: 9 km over a small sun far from the planet, the bar is red and no hint is posted" fails; the other 116 cases of the file pass.

## Pins moved

None. No hash, golden, acceptance threshold or generated content moved. The probe-shape fixture did not change.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug in my own first draft] A cabin of Infinity counted as heating**
- **Found during:** Task 1 (the first design of `isCabinHeating`)
- **Issue:** `stepPlayerCabin` returns the temperature unchanged when its result is not finite, so a cabin of Infinity or -Infinity compares equal to itself and `>=` said yes.
- **Fix:** `isCabinHeating` says no for a temperature that is not finite; three cases in `heat.test.ts`.
- **Files modified:** `src/sim/combat/heat.ts`, `tests/sim/combat/heat.test.ts`
- **Committed in:** `66b8b1f5`

**2. [Rule 3 - Blocking] The countdown row fades, so a test that asked for full strength failed**
- **Found during:** Task 1 (the render-driver case with three rows)
- **Fix:** the case asks full strength for the warning and the skim text and a positive strength for the countdown, whose own one-second row time fades as it always does.
- **Files modified:** `tests/app/session/render-driver.test.ts`
- **Committed in:** `66b8b1f5`

### Smaller departures

- **E-421's excerpt is `HeadUpDisplay.m:2211-2226`, not `2213-2225`.** The wider range holds the 4 Hz flash lines (`int flash = ...`) and the bar fill that the row talks about; the plan's range began after the flash phase and ended on a blank line. The E-247 sentence now cites `2215-2218` for the flash colour (its old `2217-2220` pointed at the wrong lines).
- **A death-flow test and a Load test** (`tests/app/session/death-flow.test.ts`, `tests/app/session/save-controller.test.ts`) check that the state starts new; the death-flow test file is not in the plan's `files_modified`.
- **The CT bar's colour function stays beside `altitudeBarColor`** and `FIDELITY.md` rows were re-padded by prettier as the new rows are wider; the diff of the file is larger than the content change.
- **Commit trailer.** The brief names `Claude Opus 5.5`; this run is Sonnet 5.5 and the commits say so (the harness's attribution rule).
- **RED not shown for Task 1's tests.** The heat tests were written before `isCabinHeating` but I ran them once, after the implementation; the guard mutation above shows that the swing case sees the rule.

**Total deviations:** 2 auto-fixed (1 bug in my own draft, 1 test-design) and the departures above. **Impact:** none on the plan's goal or on any pin.

## Issues Encountered

- The skill-gate hook demands the five skill files through the Read tool before any Write; a Bash `cat` was not enough (the same as plan 30-05).
- Long local runs (the guards' lint probes take about 100 s) go to the background; their exit status was read from the output file.

## Known Stubs

None.

## Threat Flags

None. The threat register's T-30-14 to T-30-16 are mitigated by tests: the stored-settings reader keeps known ids and at most 16 (twelve ids, the old-blob case passes); a swinging ship gets one line; a Load and a death start the state new. No new endpoint, auth path, file access or storage schema.

## Notes for later plans

- **The LT bar** still draws green always: the pending todo `.planning/todos/pending/2026-12-17-lt-bar-colours.md` records what Oolite's `drawWeaponTempBar:` does (`HeadUpDisplay.m:2229-2258`: yellow above 0.25, red above 0.80, no flash); the phase leaves it alone.
- `SessionState.core.heatWarning` is session state; any new place that empties the message queue (`messages.clear()`) should start it new.
- `hintGauges(bars, planetAltitude)` now takes the planet dial as its second argument; `HintGauges` has the key `altitude`, and `CALM_HINT_GAUGES.altitude` is 1.
- `HINT_IDS` has twelve of the sixteen allowed ids; four are left before `MAX_HINTS_SEEN` needs raising.
- FIDELITY cells that cite `render-driver.ts` (E-116, E-128, E-172, E-173, E-174, E-181), `heat.ts` (E-46, E-414, E-417) and `event-router.ts` were remapped by line after this plan's edits; later edits to those files need the same.
- The ALT hint and the warning have no browser spec: both are covered by unit cases that read the HUD model's message rows and the posted hint text.

## Self-Check: PASSED

- `src/app/heat-warning.ts`: FOUND
- `tests/app/heat-warning.test.ts`: FOUND
- `tests/hud/cabin-temp-bar.test.ts`: FOUND
- `.planning/todos/pending/2026-12-17-lt-bar-colours.md`: FOUND
- `.planning/todos/completed/2026-11-18-wire-the-hud-altitude-bar.md`: FOUND
- Commit `66b8b1f5`: FOUND
- Commit `4a308600`: FOUND
- `git rev-list --count 743a8856..HEAD` measured 2 before the SUMMARY, matching `commits: 2`
