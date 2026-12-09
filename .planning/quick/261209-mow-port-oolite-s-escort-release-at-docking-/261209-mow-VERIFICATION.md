---
phase: quick-261209-mow
verified: 2026-12-09T20:20:00Z
status: passed
score: 6/6 must-haves verified
covered_files:
  - .planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-PLAN.md
  - .planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-SUMMARY.md
  - CHANGELOG.md
  - FIDELITY.md
  - src/sim/ai/priority/behaviours.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/control.ts
  - src/sim/world/group-members.ts
  - src/sim/world/requests.ts
  - tests/sim/ai/priority/behaviours.replay.test.ts
  - tests/sim/ai/priority/escort.replay.test.ts
  - tests/sim/ai/scenarios/escort.scenario.test.ts
  - tests/sim/world/control.test.ts
covered_digest: "v4:sha256:e4bc771c00ef95467e0d4a57fb74916c38312f5fe78a45800f17948a0a0121a8"
behavior_unverified: 0
overrides_applied: 0
---

# Quick Task 261209-mow: Escort release at docking, Verification Report

**Goal:** Port Oolite's escort release at docking (`dockEscorts` on `APPROACH_COORDINATES` with `docking_stage >= 2`), restoring the E-265 cut, so escorts dock on their own.
**Verified:** 2026-12-09, merged HEAD 98d79fd2 (code identical to tested commit 9d8b1564 outside .planning)
**Status:** passed
**Re-verification:** No, initial verification

## Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | The docking mother releases her escorts on `APPROACH_COORDINATES` with stage >= 2 and an escort group > 1; nothing on APPROACH, BACK_OFF, stage < 2 or no escorts | VERIFIED | `behaviours.ts` release clause: `message === "APPROACH_COORDINATES" && escortGroupShips(ctx, self).length > 1 && instructions.dockingStage >= 2`, then `communicate("oolite_dockEscorts")`, `ctx.ctl.dockEscorts(self)`, then FLY_RANGE_FROM_DESTINATION. Matches `oolite-priorityai.js:2993-3003` literally (count > 1, `docking_stage >= 2`). Replay tests for the clause (stage-2 call, stage 1, APPROACH, BACK_OFF, no-escort, narrowed one-escort) pass. |
| 2 | `dockEscorts` semantics: copy of escorts in `escortsOf` order, group leave only through `addGroupMember`, owner cleared, `escortDock` with n = i*3+1.5, actor-guarded | VERIFIED | `dockEscortsFor` in `requests.ts` calls `escortIdsOf` first, leaves via `addGroupMember(world, NO_ENTITY, id)` only when the escort is in the mother's group, clears an owner naming her, posts `escortDock` with `Math.fround(i*3+1.5)`. `control-impl.ts` member returns when `actor(id)` is undefined. Matches `ShipEntity.m:12104-12136` (read in the Oolite checkout). World describe "dockEscorts" passes (control.test.ts). |
| 3 | `escort/escort-dock` replays whole, no excluded think, only measured fifo residuals | VERIFIED | The `escort/escort-dock` EXCLUSIONS entry is gone (gate count 0). `residuals.ts` pins exactly two `fifo` residuals (tick 273, 1 to 2 and 1 to 3 `escortDock`). `escort.replay.test.ts` passes in my local Docker run. |
| 4 | Populated Lave twin: release while the boa is live and outside the BACK_OFF ring; no escort forms up near the station after her capture; every escort docks with no kill, debris or credit | VERIFIED | `escort.scenario.test.ts` case "should be released while its mother is cleared to approach outside the BACK_OFF ring, then dock itself without a kill, debris or credit" passes locally (about 16 s). Distance threshold is Oolite's literal 1000 + 2 x station radius + boa radius. Executor measured the release at 6108.7 m against a ring of 2617 m. |
| 5 | No new saved, hashed or sanitised field, no snapshot change; manifest and reachability labels | VERIFIED | Source diff touches no state or snapshot file; `ownerId`/`groupId` are existing fields written through existing paths. `tests/guards/group-membership.test.ts` and `ai-reachability.test.ts` pass. Manifest: `engineCalls.dockEscorts.status === "port"` with no `fidelity`/`reason`; `events.escortDock.producer === ["src/sim/world/requests.ts"]`. |
| 6 | Records: FIDELITY E-265/E-300/E-301/E-206, PROJECT.md D-01 and AI-13 rows, CHANGELOG | VERIFIED | The old cut strings are gone (all HEAD=1 EXPECT=0 gates give 0). `261209-mow` appears 4x in FIDELITY.md, 2x in PROJECT.md. The E-206 row names it. The two-group residual (`setGroup:nil`, apart group) is recorded in the E-301 row and the timing in the D-01 row. `fidelity.test.ts` passes. CHANGELOG [Unreleased] Changed has "dock on their own". |

Score: 6/6. The remote evidence clause of truth 6 (full suite, both acceptance runs, e2e, soak reading 1) was not rerun here (instruction). The SUMMARY lists remote exit lines at 9d8b1564: full suite 16295 passed, acceptance 21/21 twice, e2e 6 passed, soak passed. I take them as reported, not independently re-observed.

## Behavioral Spot-Checks (local Docker, merged HEAD)

| Check | Command | Result |
|-------|---------|--------|
| Targeted set from the plan plus fidelity contract | `docker compose run --rm test npx vitest run tests/sim/world/control.test.ts tests/sim/ai/priority tests/sim/ai/flight-script.test.ts tests/sim/ai/test-pilot.test.ts tests/guards/ai-reachability.test.ts tests/guards/group-membership.test.ts tests/oracles/ai/ai.self.test.ts tests/sim/ai/scenarios/escort.scenario.test.ts tests/contract/fidelity.test.ts` | 39 files passed, 2056 tests passed, 1 skipped |
| Typecheck | `docker compose run --rm typecheck` | no tsc error, exit 0 |
| Prettier on every changed file | `prettier --check` in the lint container | all matched files use Prettier code style |
| Plan gates (8 rg gates, manifest node gate, Task 2 gates) | rg / node | all at expected values (1,1,1,1,0,0,0,0; manifest ok; Task 2 gates 0,0,0,0,0,>=2,>=2,>=1,>=1,1) |

## Key Links

| From | To | Status |
|------|----|--------|
| `behaviours.ts` `ctx.ctl.dockEscorts(self)` | `control-impl.ts` dockEscorts member | WIRED |
| `control-impl.ts` | `requests.ts` `dockEscortsFor(world, id)` | WIRED |
| `requests.ts` | `group-members.ts` `addGroupMember(world, NO_ENTITY, id)` | WIRED |
| `requests.ts` | `postAiEvent` `name: "escortDock"` | WIRED |
| `replay.ts` `RECORDED_CALL_EVENTS.dockEscorts` | oracle fixture `escort-dock.json` | WIRED |
| `ai-reachability.test.ts` `ENGINE_CALL_PORTS.dockEscorts` | manifest | WIRED |

## Anti-Patterns

No TBD/FIXME/XXX in the changed source. No stubs: `dockEscortsFor` writes real state and posts real events. Tests derive expected values from Oolite rules (n = 1.5, 4.5, swap-remove order) and the oracle fixture, not from the port's output.

## Notes (not gaps)

- `docker compose run --rm lint` fails on `prettier --check .` for 280 files. All are untracked `.planning/**/.review-diagnostics/` dirs and `.claude/worktrees/**` fixtures, none touched by this task. The files the task changed are clean. Environment artifact, not a task defect.
- The SUMMARY reports a new corridor collision (escort 111 against boa 108 at stage 4) and 12 class-4 deaths, all inside the D-28 shape. It was reported, not fixed, as the plan said. This is a follow-up for a faithful queue (WORLD-13) or the `id_lock` port (E-343), not a blocker for this goal.
- The release comes at the stand-in's first stage-4 answer (about 6.1 km out), earlier than Oolite's stage-2 answer. This is the locked CONTEXT decision and is recorded as an E-265 clause.

## Human Verification Required

None.

## Gaps Summary

No gaps. The port matches Oolite's trigger and engine semantics, is wired end to end, has behavioral tests that fail without the change (RED run recorded in the SUMMARY), and its documentation records are in place.

---

_Verified: 2026-12-09_
_Verifier: Claude (gsd-verifier)_
