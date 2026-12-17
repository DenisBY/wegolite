---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 05
subsystem: hud
tags: [hud, scoop-indicator, message-queue, sun-skim, fuel-scoops, probe, fidelity]

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: isSkimming(position, speed, sun, fact) and SkimFacts (plan 30-04)
  - phase: 24-cargo-scooping
    provides: scoopFittingFor, holdPods, the towed pod's TRACTORED behaviour
provides:
  - "the twelfth HUD element scoop: Oolite's drawScoopStatus with its four states (none, ready, active, full)"
  - "HudModel.scoop, scoopStatusOf(facts), scoopSections(scoop), drawScoop(context, scoop), HUD_LAYOUT.scoop"
  - "towedToPlayer(world) in src/sim/combat/scoop.ts: is a live pod towed to the player"
  - "the probe key hud.scoop in all seven hud blocks of the shape fixture"
  - "MessageQueue.sustain(text, seconds): a text kept on the screen by renewal, with a countdown rule that scrolls a kept bottom row up"
  - "the skim text 'Fuel scoop active.' kept on the screen for as long as fuel flows"
  - "FIDELITY E-418 (faithful) and E-419 (divergence)"
affects: [30-06, 30-08, 30-09, 30-10, 30-11]

actuals:
  tokens: 170700
  tasks: 2
  commits: 2

plan_head_before: 749cd335c99b8626473ef1433227bfcce51e4490
plan_head_after: ceb4ef81c12615bb541ed5877d38ce760bd0a8aa
commits: 2

tech-stack:
  added: []
  patterns:
    - "the HUD colours are a pure function of the model (scoopSections), the draw only fills what it returns"
    - "a text that must last is renewed on every frame through a queue row that keeps its place"
    - "the entity-id guard keeps world ids in src/sim: the app asks a sim predicate (towedToPlayer)"

key-files:
  created:
    - tests/hud/scoop-status.test.ts
    - .planning/todos/completed/2026-12-13-hud-fuel-scoop-status-indicator.md
  modified:
    - src/render/hud/draw.ts
    - src/render/hud/messages.ts
    - src/app/hud-model.ts
    - src/app/probe.ts
    - src/app/session/probe-publisher.ts
    - src/app/session/render-driver.ts
    - src/main.ts
    - src/sim/combat/scoop.ts
    - tests/hud/messages.test.ts
    - tests/ui/hud-model.test.ts
    - tests/app/session/render-driver.test.ts
    - tests/app/session/probe-publisher.test.ts
    - tests/sim/combat/scoop.test.ts
    - tests/e2e/hud.spec.ts
    - tests/fixtures/probe-shape.json
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "The scoop indicator is the twelfth HUD element, drawn after the aegis inside the lifted block; its rectangle (645, 855, 36, 36) is Oolite's hud.plist x -132, y 92 at the default 16 x 16 units"
  - "The state follows dialFuelScoopStatus in Oolite's order: none, then active (skimming or towing) over full, then full, then ready"
  - "The full-hold section 3 uses the HUD red (255,68,68), not Oolite's pure red, as every other red of this HUD (named in E-418)"
  - "The pod count is the live hold in flight; during the launch pre-roll (sim mode still docked) it is the docked manifest's pods"
  - "Keep the fuel scoop text on the screen while fuel flows (Phase 30, D-02): sustain renews it every skimming frame; a countdown write scrolls a live kept bottom row up instead of writing over it (E-419)"

requirements-completed: [DEATH-05]

coverage:
  - id: D1
    description: "The HUD draws Oolite's scoop indicator in its four states with the pulse, the full-hold colours and the right shapes"
    requirement: DEATH-05
    verification:
      - kind: unit
        ref: "tests/hud/scoop-status.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The render driver derives the state from the live ship: working scoop, skim question, towed pod, hold pods against capacity, the launch pre-roll manifest"
    requirement: DEATH-05
    verification:
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#renderFrame scoop indicator (Phase 30, D-03, plan 30-05)"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/scoop.test.ts#towedToPlayer (Phase 30, D-03)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The probe names the state as hud.scoop, with the same key in every probe block of the shape fixture"
    requirement: DEATH-05
    verification:
      - kind: unit
        ref: "tests/app/session/probe-publisher.test.ts"
        status: pass
      - kind: e2e
        ref: "docker compose run --rm e2e (remote) tests/e2e/probe-shape.spec.ts tests/e2e/hud.spec.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "'Fuel scoop active.' stays on the screen at full strength for as long as fuel flows, fades within a second of the end, and shares the area with a running countdown"
    requirement: DEATH-05
    verification:
      - kind: unit
        ref: "tests/hud/messages.test.ts#message rows: a text kept on the screen (sustain; Phase 30, D-02)"
        status: pass
      - kind: unit
        ref: "tests/app/session/render-driver.test.ts#renderFrame fuel scoop text (Phase 30, D-02, plan 30-05)"
        status: pass
    human_judgment: false
  - id: D5
    description: "How the pulse and the colours look on the real screen"
    verification: []
    human_judgment: true
    rationale: "The pixels are checked by their recorded draw calls and by the browser spec for the element's presence; whether the pulse reads well at the corner of the scanner is a visual judgment that a later deep verify may make"

duration: 85min
completed: 2026-12-17
status: complete
---

# Phase 30 Plan 05: the visible half of DEATH-05 Summary

**Oolite's fuel scoop indicator as the twelfth HUD element, with its four states, pulse and probe key, and "Fuel scoop active." kept on the screen while fuel flows through a new `MessageQueue.sustain`.**

## Performance

- **Duration:** about 85 min of the final run, after a context reset in the middle (the first part is in the transcript, not timed)
- **Tasks:** 2 of 2
- **Files changed:** 20 (1427 insertions, 38 deletions over the base `749cd335`)

## Accomplishments

- **Task 1 (tracer).** The indicator draws as `drawScoopStatus:` does: five quads (a diamond, then a wide and a narrow chevron on each side), three colour sections that pulse from top to bottom with `0.75 * 0.75 * 0.5 * (1 + sin(8 t - k))` while active, steady green at alpha 0.75 when ready, dark green with a red third section at alpha 0.5625 when the hold is full, and nothing without a working scoop. The pulse time is `state.flightTime`, so a pause holds it, and a non-finite time draws the mean. `scoopStatusOf` follows `dialFuelScoopStatus` in Oolite's order, so a skimming ship with a full hold shows the pulse. The render driver builds the facts from the live ship: the working scoop fact, `isSkimming` (the same question the text asks), a towed pod (`towedToPlayer`), and the hold's pods against the scoop's capacity. The probe publishes `hud.scoop`. The tests that counted eleven elements now count twelve.
- **Task 2 (TDD).** `MessageQueue.sustain(text, seconds)` renews a kept row in place or takes a row of its own (above a running countdown row). `displayCountdown` keeps its two guards and repeat time; when the bottom row is a live kept row it scrolls and takes the bottom, otherwise it writes over the bottom row as before. `sustain` neither reads nor changes the last shown message or the repeat times. The driver calls `sustain("Fuel scoop active.", 1)` on every frame where `isSkimming` is true, so the text and the indicator start and stop on the same frame.
- Documents: FIDELITY E-418 (faithful) and E-419 (divergence, quoting the new PROJECT.md row), the PROJECT.md rows (two amended, one added), the CHANGELOG, and the indicator todo moved to `todos/completed/`.

## Task Commits

1. **Task 1: the scoop indicator** - `8e448a34` (feat)
2. **Task 2: the kept skim text** - `ceb4ef81` (feat)

Task 2's tests were written first and were seen to fail (`queue.sustain is not a function`, 10 cases) before the implementation; both went into the one commit, as the plan's task layout has one commit per task.

## Verification

| Check                                                                            | Where  | Result                                                  |
| -------------------------------------------------------------------------------- | ------ | ------------------------------------------------------- |
| Targeted vitest of Task 1 and Task 2 (hud, hud-model, driver, guards, fidelity)  | local  | pass (61 files, 1088 tests, then 60 files, 1010 tests)  |
| FIDELITY excerpts verbatim against the pinned tree (`OOLITE_SRC`)                | local  | pass (24 tests, E-418 and E-419 included)               |
| lint (eslint and prettier), typecheck                                            | local  | pass                                                    |
| Full `test` service on `ceb4ef81`                                                | remote | exit 0: 545 files passed, 1 skipped; 18261 tests passed, 175 skipped; plus 348 tests in the second run of the service |
| `verify`                                                                         | remote | exit 0 (the same unit totals, the e2e smoke subset 33 passed) |
| `e2e` `hud.spec.ts` and `probe-shape.spec.ts` (after `npm run build:e2e`)        | remote | exit 0, 10 passed                                       |

Logs: `/tmp/wegolite-30/30-05-test.log`, `30-05-verify.log`, `30-05-e2e.log`.

## Guard mutations

Each was run once against a scratch copy under `/tmp` mounted read-only over the file, and the scratch was deleted.

- **Task 1.** The full-hold test placed before the active test in `scoopStatusOf` (`src/app/hud-model.ts`): `tests/hud/scoop-status.test.ts` fails 2 cases ("is active with a full hold: the pulse wins over the full hold" and "derives the state from the facts, in Oolite's order") and the driver test "counts the pods of the hold: full at the capacity, and the pulse wins over it" fails.
- **Task 2.** The new rule in `displayCountdown` (`src/render/hud/messages.ts`) switched off: "keeps the text on every frame of a skim of 20 s with a countdown of 15 s started in the middle" and "scrolls a kept row at the bottom up when a countdown is written, instead of writing over it" fail.

## Pins moved

None. `package.json`, `package-lock.json`, `tests/golden`, `tests/acceptance` and `src/content/generated` are unchanged against the base. The only fixture that moved is `tests/fixtures/probe-shape.json`, which the plan names: `"scoop": "string"` added to the seven `hud` blocks.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The towing test lives in `src/sim`, not in the render driver**
- **Found during:** Task 1 (the targeted run of `tests/guards`)
- **Issue:** The first version of `render-driver.ts` imported `PLAYER_ID` from `src/sim/world/ids` to find a pod towed to the player; `tests/guards/entity-id-scope.test.ts` forbids `src/app` from importing it.
- **Fix:** A new `towedToPlayer(world)` in `src/sim/combat/scoop.ts` (not in the plan's `files_modified`), with four unit cases in `tests/sim/combat/scoop.test.ts`; the driver calls it.
- **Files modified:** `src/sim/combat/scoop.ts`, `tests/sim/combat/scoop.test.ts`, `src/app/session/render-driver.ts`
- **Commit:** `8e448a34`

**2. [Rule 3 - Blocking] The default probe in `src/main.ts` needs the new key**
- **Found during:** Task 1 (typecheck)
- **Issue:** `WegoliteHudProbe.scoop` is required, and the title-screen probe in `src/main.ts` built the hud block without it.
- **Fix:** `scoop: "none"` in that block (not in `files_modified`).
- **Files modified:** `src/main.ts`
- **Commit:** `8e448a34`

**3. [Rule 1 - Bug in my own first draft] Two test helpers typed against `World | undefined`**
- **Found during:** Task 1 (typecheck)
- **Fix:** `worldOf` in the driver test returns a `World` (throws when the lifecycle has none).

**4. [Rule 3] Line cells of other FIDELITY rows**
- Edits to `draw.ts`, `hud-model.ts`, `render-driver.ts`, `probe.ts`, `probe-publisher.ts`, `scoop.ts`, `main.ts` and `messages.ts` moved lines that other rows cite. I remapped those cells with a line-diff script after each edit and after prettier, then checked the E-418 and E-419 cells by hand.

### Notes

- The Oolite text also shows at speed 0 (the block runs without the speed condition); ours follows `isSkimming` and so shows only while fuel flows. This is recorded in E-419 and in the PROJECT.md row.
- The scoop's loop sound (`updateFuelScoopSoundWithInterval:`) is not drawn or played; E-418 says so.
- DEATH-05 is shared with other plans of the phase, so I did not mark it complete in `REQUIREMENTS.md`; the ready-ids gate belongs to the orchestrator in this worktree flow.

## Issues Encountered

- The skill-gate hook demands the five skill files through the Read tool; a Bash `cat` was not enough.
- The pulse tests drive the clock with a plain number, not the wall clock, so a pause freezes the pulse and no test needs fake timers.

## Known Stubs

None. Two `placeholder` words in `src/render/hud/draw.ts` (the `ALT` and `MISS` comments) are older than this plan.

## Threat Flags

None. No new network endpoint, auth path, file access or schema at a trust boundary. The probe key `hud.scoop` is a read-only string for browser specs.

## Notes for later plans

- 30-06 and later can add a kept text with `messages.sustain(text, seconds)` on every frame it should show (the plan's warning uses `sustain("Cabin overheating", 4)` once). Kept texts must be short, since they are not wrapped.
- `HUD_ELEMENTS` now has twelve entries; any test that counts them expects twelve.
- A new row in FIDELITY that cites `render-driver.ts` or `messages.ts` by line must be remapped again after later edits.

## Self-Check: PASSED

- `tests/hud/scoop-status.test.ts`: FOUND
- `.planning/todos/completed/2026-12-13-hud-fuel-scoop-status-indicator.md`: FOUND
- Commit `8e448a34`: FOUND
- Commit `ceb4ef81`: FOUND
- `git rev-list --count 749cd335..HEAD` measured 2, matching `commits: 2`
