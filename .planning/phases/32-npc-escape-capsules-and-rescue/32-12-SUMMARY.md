---
phase: 32-npc-escape-capsules-and-rescue
plan: 12
subsystem: sim/law settlement, app docked flow, ui docking report
tags: [escape-capsule, rescue, insurance, bounty, slaves, docking-report, rng-purpose]

requires:
  - phase: 32-02
    provides: "CrewContent with texts and systems, crewName, crewDescription"
  - phase: 32-04
    provides: "TEST_CAPSULE_CREWS and the ?test=1 hook spawnTestCapsules"
  - phase: 32-08
    provides: "HoldPod.crew through the scoop; crewContentOf(comms, galaxy)"
provides:
  - "RNG purpose settle (code 20); the purpose doc names the consumer of podfit (pod-fit.ts), abandon (abandon.ts), crew (crew-character.ts) and settle (law/rescue.ts)"
  - "src/sim/law/rescue.ts: settleRescuees (Oolite's processEscapePods branches) and settleDraw; records of kind insurance, bounty or slave, with other and variant together for the both-present branch"
  - "formatDecicreditAmount (number only, Oolite's OOStringFromDeciCredits(x, YES, NO)); formatDecicredits built on it, output unchanged"
  - "src/ui/rescue-report.ts: rescueLines from content.texts by Oolite's key names, templates verbatim"
  - "DockingReport { rescue, fine } and HomeDockingReport; the tag only with a fine; the card header Docking Report"
  - "the docked arm settles before unloadHold; a refused credit total keeps the crewed entries in the hold and out of the unload; StationFlowDeps.galaxy"
  - "tests/e2e/capsule-rescue.spec.ts"
affects: [32-13, 32-14]

actuals:
  tokens: 20300 # chars/4 over the realized diff (81,371 changed chars)
  tasks: 3
  commits: 4 # measured before the SUMMARY commit: git rev-list --count plan_head_before..HEAD

plan_head_before: 6cef87800868f0af9243b1f98dde6717014df3b2
plan_head_after: 667021802a214cf9a278aae42485fbd8837ae65e

tech-stack:
  added: []
  patterns:
    - "A refused money total is read from setCredits's identity (it returns its input), before any commit, because commitProfile refuses only an unchanged profile"
    - "A stateless keyed draw per docking and rescuee: forkSeed(worldSeed, PLAYER_ID, purpose) mixed with the tick and the index"

key-files:
  created:
    - src/sim/law/rescue.ts
    - src/ui/rescue-report.ts
    - tests/sim/law/rescue.test.ts
    - tests/sim/law/rescue.property.test.ts
    - tests/ui/rescue-report.test.ts
    - tests/ui/docked-report.test.ts
    - tests/app/session/event-router-rescue.test.ts
    - tests/e2e/capsule-rescue.spec.ts
  modified:
    - src/sim/rng.ts
    - src/sim/player/profile.ts
    - src/ui/station-model.ts
    - src/ui/docked.ts
    - src/app/session/context.ts
    - src/app/session/event-router.ts
    - src/app/game-session.ts
    - index.html
    - CHANGELOG.md
    - tests/sim/rng.test.ts
    - tests/app/session/dock-fine.test.ts
    - tests/ui/station-status.test.ts
    - tests/e2e/law-docking.spec.ts

key-decisions:
  - "The Home form of the report is { rescue, fine: HomeFineReport | null }: the tag text lives in the fine part, so a tag without a fine cannot be built"
  - "Without a live world, a flight state or a combat state (only a test session) the settlement does not run and the crewed entries stay in the hold"
  - "The settle stream's draws are uint32 values (rngNext x 2^32): draw 0 gives draw & 7, draw 1 the -alt variant, taken only in the both-present branch"

patterns-established:
  - "The docking report is one value with two parts, each writer keeping the other part"

requirements-completed: [LAW-05]

coverage:
  - id: D1
    description: "Docking settles every crewed hold entry by Oolite's four branches before the unload, the import check and the fine; the credits and Slaves tonnes go into one commit; a crew with neither gives one Slaves tonne and no penalty"
    requirement: LAW-05
    verification:
      - kind: unit
        ref: "tests/sim/law/rescue.test.ts (22 cases: every branch, government 7 at draw & 7 = 7 and 6, the reward = insurance case, empty holds, the import check)"
        status: pass
      - kind: unit
        ref: "tests/sim/law/rescue.property.test.ts (6 properties)"
        status: pass
      - kind: integration
        ref: "tests/app/session/event-router-rescue.test.ts (docked arm: order of commits, once per docking, keyed draw, refused total, the accepted cut purchase)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The rescue lines are Oolite's texts verbatim with the crew's name, description and number-only amounts (one currency sign, U+00A0 where the plist has it)"
    requirement: LAW-05
    verification:
      - kind: unit
        ref: "tests/ui/rescue-report.test.ts (13 cases)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The station home shows the Docking Report card: rescue lines first, then the fine, the tag only with a fine, no card with neither, 35 lines for a full hold, cleared at launch and load"
    requirement: LAW-05
    verification:
      - kind: unit
        ref: "tests/ui/docked-report.test.ts; tests/ui/station-status.test.ts; tests/app/session/dock-fine.test.ts"
        status: pass
      - kind: e2e
        ref: "tests/e2e/law-docking.spec.ts (remote, snapshot 66702180)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Browser journey: three test capsules scooped and docked give one rescue line, one capture line, no tag, the two payments and one Slaves tonne"
    requirement: LAW-05
    verification:
      - kind: e2e
        ref: "tests/e2e/capsule-rescue.spec.ts (remote, snapshot 66702180)"
        status: pass
    human_judgment: true
    rationale: "The card's look with rescue lines (a red frame keyed on the old fine design) is for the owner's eye at the phase UAT"

duration: 55min
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 12: The rescue settlement and the Docking Report Summary

**Docking now settles each scooped escape capsule's crew as Oolite's `processEscapePods` does (insurance, bounty with the `draw & 7` test from a new `settle` RNG purpose, or one tonne of Slaves) before the unload, the import check and the fine, and the station home's former fine card, now "Docking Report", lists Oolite's rescue and capture lines first.**

## Performance

- **Duration:** about 55 min of work, plus the remote runs
- **Started:** 2026-12-20T21:51:57Z
- **Completed:** 2026-12-21 (the remote gates ran past midnight)
- **Tasks:** 3
- **Files modified:** 21

## Accomplishments

- `settleRescuees(hold, government, worldSeed, tick)` and `settleDraw` in `src/sim/law/rescue.ts`; purpose `settle` (20) in `src/sim/rng.ts`, whose doc now names every v2.5 purpose's consumer.
- `rescueLines` in `src/ui/rescue-report.ts`, reading the four reward keys from `content.texts`; `formatDecicreditAmount` for the number-only amounts.
- The docked arm: `settleHold` first; the refusal read from `setCredits`'s identity; one commit for credits and Slaves; the crewed entries leave `combat.hold` and the lines reach the report only after that commit; `unloadHold` merges only crewless entries. The refusal path's comment gives the 27.5 million decicredit bound and the accepted side effects (capacity, probe, launch, `sanitizeCombat` cut, docked save).
- `DockingReport { rescue, fine }` in the context, the station model and the card; the header "Docking Report"; the tag hidden without a fine; a CHANGELOG "Changed" line in the header's commit.

## Task Commits

1. **Task 1: settle and report (tracer)** - `59b23405` (feat)
2. **Task 2: the Docking Report card** - `718ef977` (test, RED), `193f3a26` (feat)
3. **Task 3: branches, properties, browser journey** - `66702180` (test)

## Verification

- Task 1: targeted tests, then `tests/sim/rng.test.ts tests/app/session tests/ui tests/sim/law tests/guards` (125 files, 2,679 tests) locally; typecheck and lint exit 0. Guard mutations, each failing a case: the settlement after `unloadHold` (the commit order), the refusal read from `commitProfile` (the rejected-total case with a slave crew), `unloadHold` merging every entry (the rejected-total and cut-purchase cases); `formatDecicredits` for the amounts fails every rescue-report case (two signs).
- Task 2: `tests/ui tests/app/session tests/guards` (116 files, 2,541 tests) locally; the header case was RED before `index.html` changed.
- Task 3: `tests/sim/law` (10 files, 123 tests); guard mutations `reward > insurance` (the equality case fails) and `government >= (draw & 7)` (the government-7 `== 7` case fails).
- Remote, snapshot `66702180`: `run --rm e2e ... capsule-rescue law-docking escape-pod loot-loop` 10 passed; `run --rm test` 592 files passed (19,494 tests), exit 0; `run --rm verify` exit 0 (unit 592 files, the e2e smoke 33 passed).
- Full lint locally: exit 0. Preservation gate (package files, goldens, acceptance, `src/sim/world`, `src/sim/combat`, `FIDELITY.md` untouched since `6cef8780`): passed.
- No acceptance rerun: nothing under `src/sim/npc/**`, `src/sim/world/**` or `src/sim/combat/**` changed.

## Decisions Made

See `key-decisions`. The Home report form keeps the fine as its own part, so the tag cannot exist without it.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `tests/ui/station-status.test.ts` used the old report shape**
- **Found during:** Task 1 (typecheck)
- **Issue:** the station model test built a `FineReport` as the home report input; the new `DockingReport` broke it.
- **Fix:** the two cases use `{ rescue: [], fine }`, and a new case pins rescue-only (no tag), rescue plus fine, and the empty report (null).
- **Committed in:** `59b23405`

**2. [Rule 2 - Correctness] the rejected-total test also holds a slave crew**
- **Found during:** Task 1 (guard mutation check)
- **Issue:** with only an insured crew, a refusal read from `commitProfile` passes too (the unchanged profile is refused anyway), so the plan's mutation would not fail.
- **Fix:** the rejected-total case holds an insured crew and a crew with neither, so the profile with the Slaves tonne is a new object and the mutation fails.
- **Committed in:** `59b23405`

**3. [Note] The innerHTML gate counts one pre-existing comment**
- `rg -c 'innerHTML' src/ui/docked.ts src/ui/rescue-report.ts` prints 1, not 0: the module doc of `src/ui/docked.ts:13` ("never `innerHTML`") is in the base `6cef8780`. No line writes `innerHTML`; the docked-report test's element double throws on any `innerHTML` write. The comment was left (surgical change).

**4. [Note] FIDELITY.md line references not refreshed**
- The changed files shift lines that some `FIDELITY.md` rows cite (`event-router.ts`, `station-model.ts`, `docked.ts`); several of those citations were already off at the base. The plan keeps `FIDELITY.md` in its preservation gate (plan 32-13 owns this wave's rows, including E-364's header wording), so the references are left for 32-13.

**Total deviations:** 2 auto-fixed (1 blocking, 1 correctness), 2 notes. **Impact:** none on behaviour.

## Issues Encountered

- Running `lint` and the guard tests at the same time on one checkout makes Prettier report a probe file the guards create and delete; run them one after the other.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

Plan 32-13 adds the FIDELITY rows for the `settle` draw and amends E-364 to the "Docking Report" card; plan 32-14's switch-on makes capsules reach the settlement in normal play.

## Self-Check: PASSED

All eight created files exist; the four task commits are ancestors of HEAD.
