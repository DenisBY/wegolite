---
phase: 25-police-legal-status-bounty-and-rating
fixed_at: 2026-12-10T01:28:34Z
review_path: .planning/phases/25-police-legal-status-bounty-and-rating/25-REVIEW.md
iteration: 1
findings_in_scope: 4
fixed: 4
skipped: 0
status: all_fixed
---

# Phase 25: Code Review Fix Report

**Fixed at:** 2026-12-10
**Source review:** `25-REVIEW.md`, scoped by `.review-diagnostics/20261209-code-review/triage.md` ("Accepted": A1 to A4; the rest is declined there with reasons)
**Iteration:** 1

**Summary:**

- Findings in scope: 4 (IN-01 to IN-03 from `25-REVIEW.md`, and one point from the fable review)
- Fixed: 4. A1 and A2 change code; A3 corrects a comment and records a divergence; A4 changes records only.
- Skipped: 0
- Re-pins: none. With the vendored launch records every role builds and every hull fits, so neither code fix changes a draw or a launch count in play, and no golden moved.

**Where the work and the checks ran:** the fixes were made on `main` in the main checkout. The targeted tests, lint and typecheck ran locally in Docker on the working tree that became each commit. The full suite and both acceptance runs ran on the remote test machine at `3fc1eff9`, the HEAD after the fixes, the security tests and the validation tests.

## Verification

| Gate | Where | Result |
| --- | --- | --- |
| `tests/sim/world/station-launch.test.ts` and the station, departure and police tests around it | local Docker, `0fece0eb` | 61 passed |
| `lint`, `typecheck` | local Docker | clean for every fix |
| Full Vitest suite | local Docker, `d09b7161` (run by the step-5 fix reviewer) | 487 files, 16,350 tests passed, no fixture edit. A local run, not the remote gate |
| Full Vitest suite | remote, `3fc1eff9` | exit 0: 487 files passed, 1 skipped; 16353 tests passed, 173 skipped; 526 s |
| Frozen 20-seed NPC acceptance run | remote, `3fc1eff9` | exit 0: 21 of 21 passed. Thresholds and detectors untouched |
| Collisions-on acceptance run | remote, `3fc1eff9` | exit 0: 21 of 21 passed |

## Fixed Issues

### A1: One missing role suppresses a whole police call

Source: IN-03 (opus), and a LOW from fable.

**Commit:** `cfd48d8a`
**Files modified:** `src/sim/world/station-launch.ts`, `tests/sim/world/station-launch.test.ts`

**Applied fix:** `queuePolice` reads `base = pendingLength(world)` once before the loop and keys each role draw by `base + i`. A role no record carries no longer makes every later iteration repeat the same draw, so the call can still queue the other role, as Oolite's fresh `Ranrot()` per iteration does (`StationEntity.m:1329-1341`). Without a skipped role each iteration either queues or ends the loop, so the key equals the old one and no draw changes.

**Test:** "should draw afresh after a role no record carries, so only that role's ships are missing": a launch-record list without one role still queues the other role in the same call.

**Residual, recorded:** after a skipped role, a second police call in the same tick can start at the first call's last key and repeat that draw (deepseek, fix review). It needs a role no record carries, which the vendored records never lack, and a fix needs a per-tick counter in the hashed station state. FIDELITY E-376 names it (`0fece0eb`).

### A2: A queued launch dropped without a launch still counts towards the caps

Source: IN-02 (opus), and LOW 1 from deepseek.

**Commit:** `7c0da442`, completed in `0fece0eb`
**Files modified:** `src/sim/world/station-launch.ts`, `src/sim/world/world.ts` (the `StationRecord.launched` doc), `tests/sim/world/station-launch.test.ts`

**Applied fix:** a new `dropUnlaunched` drops the head of the queue and lowers `world.station.launched` (floor 0). `releasePending` uses it when no ship can be built for the entry and when the dock refuses the launch for any reason other than `storeFull` or `idExhausted`. Oolite counts only a ship that was built and fits (`StationEntity.m:1344-1359`, `:1416-1428`).

**Tests:** both drop paths lower the counter (an entry no record can build, and a ship the dock refuses to launch for want of a hull box), and the counter never goes below 0.

### A3: The launch queue can fill in play, and a launch past it is dropped

Source: IN-01 (opus), and a comment point from fable.

**Commit:** `ba12b5b3`, completed in `0fece0eb`
**Files modified:** `src/sim/world/station-launch.ts` (the `enqueue` comment), `FIDELITY.md`, `.planning/PROJECT.md`

**Applied fix:**

- The `enqueue` comment no longer says that only a crafted snapshot fills the queue.
- New FIDELITY row E-384 and a PROJECT.md Key Decisions row record the divergence. Two police calls fill the queue to 8 (`MAX_STATION_PENDING`) in play. A launch past that is dropped only when dockings of police or defence ships have lowered the counter below the queue length. Oolite's queue has no cap. The cap is a format bound for the snapshot parser.

**Test:** none; this changes a comment and the records only.

### A4: A released wingman of a station patrol leaves the station's group

Source: fable, Q1.

**Commit:** `d09b7161`
**Files modified:** `FIDELITY.md`

**Applied fix:** the one-`groupId` row (E-206) now names this half as well. In Oolite, `dockEscorts` clears only the wingman's own escort group. The wingman stays in the station group's member list (`OOShipGroup addShip:` never sets the ship's group), so the station's help requests still reach it until it docks. Wegolite's single `groupId` cannot hold both groups. Records only.

---

_Fixed: 2026-12-10_
_Fixer: Claude (gsd-code-fixer for A1 to A4; the orchestrator for the follow-up `0fece0eb`)_
_Iteration: 1_
