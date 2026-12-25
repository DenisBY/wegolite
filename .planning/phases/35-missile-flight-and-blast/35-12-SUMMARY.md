---
phase: 35-missile-flight-and-blast
plan: 12
subsystem: simulation
status: complete
tags: [missile, ecm, ai, priority-ai, rng, blast, full-world-test, fidelity]

requires:
  - phase: 35-missile-flight-and-blast (35-01)
    provides: the verdict lines dock, jump, far, planet and sun
  - phase: 35-missile-flight-and-blast (35-09)
    provides: the missile's priority tree, its handler set and its responses
  - phase: 35-missile-flight-and-blast (35-10)
    provides: the reactions to a blast
  - phase: 35-missile-flight-and-blast (35-07)
    provides: the queue of ends, stepWithEnds and the order of the tick
provides:
  - "ecmProofAnswer(worldSeed, missile, tick, source): the answer of a hardened missile to one pulse, drawn from a stateless fork"
  - "WarheadView.ecmAnswer(source) and the type EcmAnswer"
  - "The handler of shipHitByECM in the missile's set; nothing posts the event before Phase 37"
  - "tests/sim/world/missile-ends.test.ts: 12 ends that a missile decides, for the player and an NPC, in a full world"
affects: [35-13, 35-21, 37]

estimate:
  tokens: 95000
  tasks: 2
actuals:
  tokens: 103154
  tasks: 2
  commits: 2
plan_head_before: 1b630c73a0f669d3ac9b0ccf3e0339470bf95a70
plan_head_after: d468c34cdfe06d1b66e52fec18a3b036e38b4f5e

tech-stack:
  added: []
  patterns:
    - "A row that expects no blast is followed by its twin with a detonation at the same place, so an empty scene cannot pass"
    - "A type that a view exposes is declared in view.ts, because the AI zone guard allows that file only two imports"

key-files:
  created:
    - src/sim/world/ecm-proof.ts
    - tests/sim/world/ecm-proof.test.ts
    - tests/sim/world/missile-ends.test.ts
  modified:
    - src/sim/rng.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/ai/priority/responses-missile.ts
    - src/sim/ai/priority/handlers.ts
    - src/sim/ai/types.ts
    - FIDELITY.md
    - tests/sim/ai/priority/missile-tree.test.ts
    - tests/sim/rng.test.ts
    - tests/guards/v26-seams-tripwire.test.ts
    - tests/guards/ai-reachability.test.ts

key-decisions:
  - "The answer to a pulse depends on the world seed, the missile, the tick and the source of the pulse, so two pulses in one step are two draws and no stored stream moves."

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "A standard missile ends without a blast at a pulse; a hardened one is unaffected in 90 %, detonates in 5 % and ends without a blast in 5 %"
    requirement: CBT-22
    verification:
      - kind: unit
        ref: "tests/sim/world/ecm-proof.test.ts"
        status: pass
      - kind: integration
        ref: "tests/sim/ai/priority/missile-tree.test.ts, the answer to an E.C.M. pulse"
        status: pass
    human_judgment: false
  - id: D2
    description: "After every pulse the missile looks at itself again after 0.1 + (10 - accuracy) / 10 s, or earlier when an earlier look was pending; before the homing a pulse does nothing"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "tests/sim/ai/priority/missile-tree.test.ts, the answer to an E.C.M. pulse"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every end that the missile decides happens once, with the exact blast damage or none, and leaves no trace, for the player and an NPC"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-ends.test.ts, the ends a missile decides (24 rows)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Two reasons to end in one step give one end, by the first request"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "tests/sim/world/missile-ends.test.ts, a missile with two reasons to end in one step ends once, by the first"
        status: pass
    human_judgment: false

duration: about 50 min
completed: 2026-12-25
---

# Phase 35 Plan 12: The answer to an E.C.M. pulse, and every end a missile decides Summary

**A missile answers an E.C.M. pulse as in Oolite, with a stateless draw for the hardened one, and 24 full-world rows prove every end that the missile's own AI decides**

## Performance

- **Duration:** about 50 min
- **Completed:** 2026-12-25
- **Tasks:** 2
- **Files:** 14 (3 new)
- **`$START`:** `1b630c73a0f669d3ac9b0ccf3e0339470bf95a70`

## Accomplishments

- `ecm-proof.ts` draws the answer of a hardened missile: 90 % unaffected, 5 % a detonation, 5 % an end without a blast. A standard missile always ends without a blast.
- The missile's handler set hears `shipHitByECM`. After every pulse the missile looks at itself again, an ignored pulse included. Before its first look and during the launch evasion it hears nothing (D-03).
- `missile-ends.test.ts` flies a missile of the player and of an NPC to each of 12 ends. A ship parked 100 m away takes the exact damage of the blast, or none.
- Nothing in `src/` posts the event. Phase 37 owns the pulse, and the seam guard still checks that.

## The expectations of the table

`35-PROBES.md` says:

> Verdict dock: confirmed
> Verdict jump: confirmed
> Verdict far: confirmed

So no row was left out, and plan 35-21 adds none here.

| End, for each launcher | Expected |
| --- | --- |
| gap to the target below 25 m | blast |
| target destroyed by a shot while the missile homes | blast (D-01) |
| target removed while the missile homes | blast (D-01) |
| target docked while the missile homes | blast (D-01, `dock` confirmed) |
| target jumped away while the missile homes | blast (D-01, `jump` confirmed) |
| hardened missile, a pulse answered with a detonation | blast |
| target moved beyond 32,000 m | no blast, at the next look (D-02, `far` confirmed) |
| target gone before the first look | no blast (D-02) |
| target gone during the launch evasion | no blast (D-02) |
| 30,000 m spent, really flown | no blast (D-02) |
| standard missile, a pulse | no blast |
| hardened missile, a pulse answered with destruction | no blast |

All 24 rows passed without a change to a source file. The plan had named the order inside the step as the risk for the rows with a vanished target; that order is right.

## The answer against the measurement

`35-PROBES.md` has no row for the pulse. The measured data is in `35-RESEARCH.md`, "Life of a missile in Oolite" (probe m2):

- Standard: 40 of 40 died at the first pulse, without a blast. The same here.
- Hardened: 89 ends in 831 pulses (10.7 %), 50 of them blasts (56 %). The rule of 10 % and one half lies about 0.7 and 1.1 standard errors from that, so the two agree.

## Task Commits

1. **Task 1: the answer to an E.C.M. pulse** - `219091ea` (feat)
2. **Task 2: every end the missile decides, in a full world** - `d468c34c` (test)

## Verification

All checks ran on test-machine, the targeted ones through the quick wrapper on the working tree.

| Check | Exit | Last result |
| --- | --- | --- |
| Task 1: the new test with `tests/sim/ai`, view and rng | 0 | 50 files, 1,860 tests passed |
| Task 1: lint, first run | 1 | formatting of two test files; corrected before the commit |
| Task 1: guards and fidelity contract, first two runs | 1 | 1 failed of 866: the AI zone guard, see Issues; corrected before the commit |
| Task 1, final state: all guards, the fidelity contract and the `<automated>` files | 0 | 57 files, 1,187 passed, 1 skipped |
| Task 1, final state: typecheck; lint | 0 | clean; clean |
| Task 2: the new test, first run | 1 | 2 failed of 32: the test asked `shipDestroyed` for a field `victim`, the event has `id`; corrected before the commit |
| Task 2: `missile-ends`, `missile-end-queue`, `blast-consumers`, all guards (both tripwires included), the fidelity contract | 0 | 55 files, 967 passed, 1 skipped |
| Task 2: lint; typecheck | 0 | clean; clean |
| Full Vitest suite, `run --rm test`, `snapshot=d468c34c` | 0 | 630 files and 20,919 tests passed, 1 file and 184 tests skipped (this plan adds no skip); the separate sun-close run 348 tests passed; `exit=0 elapsed=745s` |
| 20-seed run, `run --rm test npm run test:acceptance`, `snapshot=d468c34c` | 0 | 21 tests passed; `exit=0 elapsed=112s`; the 21 normalised lines equal `round/early-acceptance.lines` (`diff -u` prints nothing) |

The skipped test is the verbatim mode of the fidelity contract, which needs `OOLITE_SRC`.

Acceptance criteria: `"ecmproof"` once in `ecm-proof.ts`; `missile_shipHitByECM` twice in `handlers.ts`; the table has 24 rows (at least 22 asked) and asserts its length; `git diff $START -- tests/golden tests/oracles` and `git diff --stat $START -- src/sim/world/retire.ts` print nothing. No golden, twin hash, flight pin or frozen run was touched (D-10).

Not run here: the collisions, traffic and ejection runs. No browser test was run.

## TDD Gate Compliance

The plan is `type: execute` and wants every commit green, so test and code share a commit and there is no separate red commit. Red is shown by mutants instead.

- Task 1, seven mutants, each caught: no entry in the handler set, a new look only after an ignored pulse, no new look after an ignored pulse, the tick left out of the draw, the source left out of the draw, a standard missile that draws, the standard handler set of all ships that answers too.
- Task 2 added no source code, so its rows passed once the test's own error was corrected. Seven mutants of the missile's modules, each caught: a later request wins (3 rows), a vanished target counts as infinitely far (8), a lost target answers with a blast (2), an end without a blast detonates (8), the end keeps the moved pose (29), 40 km of range (2), a target beyond 32,000 m is still tracked (2). The unchanged code passed under the same runner.

## Decisions Made

- `EcmAnswer` is declared in `view.ts`, not in `ecm-proof.ts`; see Issues.
- The destroyed target is shot by the player in a real step, so its row covers the whole path of a kill.

## Deviations from Plan

1. **[Rule 3 - Blocking] `FIDELITY.md`:** eight rows cite lines of `view-impl.ts` that this plan moves. Their numbers were corrected in Task 1's commit; no other text changed.
2. **[Stale comments] `src/sim/ai/types.ts` and `tests/sim/rng.test.ts`:** both said that the event had no handler, or the draw no consumer. One comment each was corrected. Neither file is in the plan's list.
3. **[Evidence of the pulse]** The dispatch named the probe's record of the pulse in `35-PROBES.md`. It is in `35-RESEARCH.md`, and the comparison above uses that.
4. One end more than the plan's eleven: the plan's list, counted by its single cases, gives 12 per launcher.

## Issues Encountered

- `tests/guards/ai-zone.test.ts` allows `view.ts` to import only `ids.js` and `math.js`. An import of the type from `ecm-proof.ts` broke it, so the type moved to `view.ts`.

## Known Stubs

None. That nothing posts `shipHitByECM` is planned: Phase 37 posts it, and `v26-seams-tripwire.test.ts` fails on an earlier post.

## Next Phase Readiness

- **35-21:** both verdicts are confirmed, so `missile-ends.test.ts` and `retire.ts` stay as they are. The rows were run with the gates for hulls, ident, heat and docking closed; they have not been run together with plan 35-13.
- **Phase 37:** post `{ to: missile, name: "shipHitByECM", a: source }`. The source is part of the draw, so two pulses of one source in the same tick get the same answer.

## Self-Check: PASSED

The three new files exist, both commits are ancestors of HEAD, and the checks above were run.
