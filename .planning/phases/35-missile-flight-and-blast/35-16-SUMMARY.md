---
phase: 35-missile-flight-and-blast
plan: 16
subsystem: testing
status: complete
tags: [phase-gate, acceptance, traffic, companion, verify-full, oolite-src, determinism]

requires:
  - phase: 35-missile-flight-and-blast (35-14, 35-21, 35-23 and the code review fixes)
    provides: the finished phase
  - phase: 34-snapshot-v7-save-v8-and-content
    provides: the checksum lists, the hash-literal inventory and the run lines of the state before
provides:
  - "GATE.md: every check of the phase gate with command, commit, snapshot, duration, exit status and result"
  - "round/: the comparison files of Phase 35"
affects: [36, 38]

estimate:
  tokens: 75000
  tasks: 3
actuals:
  tokens: 29606
  tasks: 2
  commits: 2
plan_head_before: cfae6e995da06d7bfc765f32027bdfea73381e78
plan_head_after: 2ef930bc5075ad06fc7da35367217ccc904556b1

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/35-missile-flight-and-blast/GATE.md
    - .planning/phases/35-missile-flight-and-blast/round/goldens.check
    - .planning/phases/35-missile-flight-and-blast/round/content-goldens.check
    - .planning/phases/35-missile-flight-and-blast/round/fixtures.check
    - .planning/phases/35-missile-flight-and-blast/round/phase-start.check
    - .planning/phases/35-missile-flight-and-blast/round/hash-literals.txt
    - .planning/phases/35-missile-flight-and-blast/round/acceptance.lines
    - .planning/phases/35-missile-flight-and-blast/round/collisions.lines
    - .planning/phases/35-missile-flight-and-blast/round/traffic.lines
    - .planning/phases/35-missile-flight-and-blast/round/companion.txt
  modified: []

key-decisions: []

requirements-completed: [AI-06, CBT-22]

coverage:
  - id: D1
    description: "The 20-seed, collisions and traffic runs give the lines of the state before this phase; no golden and no hash literal moved"
    requirement: AI-06
    verification:
      - kind: integration
        ref: "npm run test:acceptance, test:acceptance:collisions, test:acceptance:traffic; diff -u against Phase 34 round2"
        status: pass
    human_judgment: false
  - id: D2
    description: "Against the phase's starting list exactly three files have changed, each only as planned"
    requirement: AI-06
    verification:
      - kind: other
        ref: "sha256sum -c round/phase-start.sha256 and git diff of the three files"
        status: pass
    human_judgment: false
  - id: D3
    description: "The companion ejection run prints its earlier record, the known miss placedDocked included"
    requirement: CBT-22
    verification:
      - kind: integration
        ref: "diff of round/companion.txt against Phase 34 round2/companion.txt, last line excluded"
        status: pass
    human_judgment: false
  - id: D4
    description: "verify-full and the Oolite source check pass on the finished phase"
    requirement: CBT-22
    verification:
      - kind: e2e
        ref: "run --rm verify-full, snapshot 66722a6f"
        status: pass
      - kind: integration
        ref: "npm run test:oolite-src with Oolite 7437f22a"
        status: pass
    human_judgment: false

duration: 124 min
completed: 2026-12-25
---

# Phase 35 Plan 16: The gate of the phase Summary

**The finished phase leaves ordinary play where it was: the 20-seed, collisions, traffic and companion runs print their earlier lines, `verify-full` and the Oolite source check pass, and CI on the draft branch is still open.**

## Task 3 is open

This summary covers Tasks 1 and 2 only. **Task 3** (the scan of the range, the push to `ci/v2.6-draft` and the CI run) **was not started and nothing was pushed.** The orchestrator runs it from the main checkout. It then replaces the line under `## CI on the draft pull request` in `GATE.md`.

## Performance

- **Duration:** 124 min, nearly all of it remote runs
- **Started:** 2026-12-25T04:57:40Z
- **Completed:** 2026-12-25T07:01:41Z
- **Tasks:** 2 of 3 (see above)
- **Files:** 10 created, this summary not counted
- **`$START`:** `cfae6e995da06d7bfc765f32027bdfea73381e78`

## Task Commits

1. **Task 1: the static comparison, the 20-seed run and the collisions run** - `66722a6f` (test)
2. **Task 2: the traffic run, the companion run, verify-full, the Oolite source check and the record** - `2ef930bc` (test)

## The runs

All on test-machine, one at a time.

| Run | Snapshot | Elapsed | Exit | Result |
|---|---|---|---|---|
| Full Vitest suite, before the long runs | `cfae6e99` | 722 s | 0 | 21046 passed, 184 skipped; second project 348 passed |
| 20-seed | `cfae6e99` | 107 s | 0 | 21 passed; lines equal Phase 34 `round2` |
| collisions | `cfae6e99` | 112 s | 0 | 21 passed; lines equal Phase 34 `round2` |
| traffic | `66722a6f` | 2286 s | 0 | 21 passed; lines equal Phase 34 `round2`, the 20 final hashes included |
| companion | `66722a6f` | 566 s | 1 (expected) | 1 failed, 6 passed, 4 skipped (11); the one miss `placedDocked`; `869269d6` Dizaoner, `68b4c193` Lave; equal line for line to Phase 34 |
| `verify-full` | `66722a6f` | 3214 s | 0 | 244 Chromium, 2 seam, 4 production smoke tests passed, none flaky |
| `test:oolite-src` (local) | `66722a6f` | 44 s | 0 | 8 files, 1629 passed |

## Verification

| Check | Exit | Result |
|---|---|---|
| Task 1 `<automated>`, as written | 0 | prints nothing |
| Task 2 `<automated>`, as written | 0 | prints nothing |
| `tests/guards` before each commit | 0, 0 | 51 files, 842 tests passed |

Acceptance criteria: `round/acceptance.lines` and `GATE.md` exist; the rows `traffic`, `verify-full` and `oolite-src` read `exit 0` and `companion` reads `exit 1`; the six todos named in the plan are in `.planning/todos/pending/`.

The inventory of hash literals holds the same 157 lines as Phase 34's baseline: none gone and none new. The goldens list verifies 21 of 21. The content and fixture lists fail exactly where the plan expects (`ships.json`, `ships-npc.json`, and the manifest).

## The three changed files

`git diff` from `d9877bea` (the manifest from `6de3a127`).

`tests/oracles/ai/fixtures/manifest.json`, the same two hunks for `shipAttackedWithMissile` and `shipFiredMissile`:

```diff
-      "owner": "cut: NPCs carry no missiles and fire no ECM (zero NPC missiles, FIDELITY E-194)",
-      "producer": "none",
+      "owner": "Phase 35 (AI-06): the launch of a missile; launches come only from tests until Phases 36 and 38",
+      "producer": [
+        "src/sim/world/missile-launch.ts"
+      ],
```

`tests/fixtures/probe-shape.json`, in both hook states, and no other line:

```diff
+      "launchTestMissile": "function",
+      "missileCounts": "function",
...
+      "stageTestBursts": "function",
```

`tests/measure/ejection-staging.measure.ts`, in `SeenReaction`, and no threshold:

```diff
-  readonly kind: "laser";
+  readonly kind: "laser" | "blast";
```

## Decisions Made

None - followed plan as specified.

## Deviations from Plan

None - Tasks 1 and 2 executed as written. No line differed, so the repeat at `6de3a127` was not needed.

## Issues Encountered

None.

## Known Stubs

None.

## Not run

- Task 3 (see above).
- `e2e-cross` (Firefox), which is outside the gate.
- The frame times of plan 35-23 and the draw calls of plan 35-15 are quoted in `GATE.md` from their summaries. The frame times were not measured again.

## Next Phase Readiness

- The phase gate is met except for CI on the draft branch.
- The two looks of the explosion still wait for the owner's judgement (35-15, 26 pictures).

## Self-Check: PASSED

The ten files exist, and `66722a6f` and `2ef930bc` are ancestors of HEAD.
