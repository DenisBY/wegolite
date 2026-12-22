---
phase: 33-milestone-acceptance
plan: 05
subsystem: testing
tags: [oolite-reference, measure, escape-capsule]

requires:
  - phase: 33-06
    provides: the frozen instruments and the ledger
provides:
  - tests/fixtures/oolite-reference/abandonment.json, the judged Oolite numbers of C0 to C6, pinned
  - the table of the thirteen sessions in 33-RUNS.md
  - the section "Abandonment and capsules (Phase 33)" of the reference README
affects: [33-07, 33-10]

actuals:
  tasks: 3
key-files:
  created: [tests/fixtures/oolite-reference/abandonment.json]
  modified:
    - tests/measure/abandonment-reference.test.ts
    - tests/guards/frozen-harness.test.ts
    - tools/oolite-reference/README.md
    - .planning/phases/33-milestone-acceptance/33-RUNS.md
requirements-completed: []
duration: 90 min
completed: 2026-12-22
status: complete
---

# Phase 33 Plan 05: The Judged Oolite Sample Summary

**Thirteen Oolite sessions, all valid at the first attempt, derived into a pinned fixture before any judged Wegolite number exists**

The orchestrator ran this plan inline in the main checkout.

## Task Commits

1. **Task 1: the thirteen sessions** - one commit per session, `docs(33-05): record Oolite session <id>`, `f3f77c2d` to `f4cd0102`
2. **Task 2: the fixture and its pin** - `0c437867`
3. **Task 3: the README section** - `6894f4d8`

## Result

- Three sessions of type A and ten of type B are valid; none was void, none "gone", none replaced. The hashes of the eight instruments were checked right before each start and again after the last one. `derive.mjs --check-all` exits 0, so no two sessions share a C1a sequence.
- The tool commit differs between sessions because each ledger row is a commit of its own; `tools/` did not change between them (`tool_tree=clean` in all).
- The largest frame step is at the clamp of 0.25 s in every session. The contract notes this and voids nothing.
- The README's numbers were computed from the fixture by script and compared case by case with the table.
- No verdict was formed. Oolite's numbers were seen only after the fixture had been derived; the Wegolite side had been frozen before.

## Verification

- hash check: 8 OK; `--check-all`: exit 0
- `vitest run tests/measure/abandonment-reference.test.ts tests/guards/frozen-harness.test.ts`: 74 passed
- `lint` and `typecheck`: exit 0
- the fixture holds no path of this machine and no log text

## Deviations from Plan

None in substance. The sessions ran from a script outside the repository that does the check, the session, the ledger row and the commit in this order and would have stopped at the first session that does not count.

## Next Phase Readiness

- Plan 33-07 runs the judged Wegolite epochs against the fixture and writes `33-COMPARISON.md`, to which the README already points.
- Not run in this plan: the full unit suite and `verify`.
