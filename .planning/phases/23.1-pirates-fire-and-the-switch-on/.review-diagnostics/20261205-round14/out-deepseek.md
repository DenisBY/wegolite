## Method

Reviewed only `git diff 5c9f902f 2c07fda3` for `.planning/phases/23.1-pirates-fire-and-the-switch-on` plus `.planning/ROADMAP.md`; read plans at `2c07fda3` and Wegolite source at `cf512823` via `git show`/`git grep`. Checked the split with `gsd-tools query phase-plan-index 23.1` on a `.planning`-only extract and `verify plan-structure` on both new plans. Verified every load-bearing Oolite claim at pin `7437f22` (`OOShipGroup.m`, `ShipEntity.m`, `Universe.m`, `oolite-priorityai.js`, `FIDELITY.md`). Simulated Oolite's swap-remove in Node against the plan's `leaveGroupsAtCommit` model, including the ascending-id ordering and the pinned hand cases.

## Round-13 fixes

- R13-H1 — FIXED. `leaveGroupsAtCommit` now mutates one working array in ascending-id order; pinned cases `[a,b,c,d,e]−{a,b}→[e,d,c]`, `[a,b,c,d]−{a,d}→[c,b]`, `−{b,d}→[a,c]` reproduce the swap-remove model, and the property test covers permutations.
- R13-M1 — FIXED. Escort order now derives from the mother's group (same `OOShipGroup`), matching `ShipEntity.m:5992-5997,6035-6046,11959-11961` and `OOShipGroup.m:159-167`; the fallback slot order is kept only for records without a group.
- R13-M2 — FIXED. Both death-twin browser specs are named, the mirror criterion is present, and the browser run is added.
- R13-M3 — FIXED. Task-boundary exit, `status: blocked` SUMMARY, and the remote clauses are present (the scenario hand-off itself is stale — new finding 1).
- R13-M4 — FIXED. Consensus rule for moved non-hash assertions is stated.
- R13-L1 — FIXED. Reuses `[keeper,mother,offerer]`.
- R13-L2 — FIXED. Engine leaves/owner reset/autorelease rows added (line off-by-one — new finding 8).
- R13-L3 — FIXED. Residual (c) plus harness criterion.
- R13-L4 — FIXED. Guards all `src`, dotted/bracket/`Object.assign` and mutation cases.
- R13-L5 — FIXED. VALIDATION rows use full verifies; 23.1-13 is wave 8.
- R13-L6 — FIXED. `toBe` identity.
- R13-L7 — FIXED. No-op only for the same group.
- R13-L8 — FIXED. Invariant/guard threat wording.
- R13-L9 — FIXED. Task 3 files listed.
- R13-L10 — FIXED. 16/22 wave text corrected.

## New findings

### 23.1-23-PLAN.md

**MEDIUM — Stale "owned by 23.1-12 in this wave" hand-off.** `23.1-23-PLAN.md:66,119` still says `tests/sim/ai/scenarios/**` belongs to 23.1-12 "in this wave". At `cf512823`, 23.1-12 is merged (`has_summary: true`), so a moved scenario assertion now forces a needless `status: blocked` SUMMARY and orchestrator hand-off in Task 3. Fix: allow direct edits (or update the parenthetical, including the view-impl/view.test prose) since the owner plan is already merged.

**LOW — "Highest id stores nothing" is over-broad.** `23.1-23-PLAN.md:215` is false for a non-ascending group: the canonical helper keeps and stores the still-non-ascending list. Fix: qualify "into an ascending group" / "when the join leaves the list ascending".

**LOW — Key Decisions row written before pin measurement.** `23.1-23-PLAN.md:257` writes the durable PROJECT.md row in step (1), including "the twin pins that moved, or none", before step (3) measures the pins; only the SUMMARY would be corrected. Fix: write/amend the row after step (3).

**LOW — Wrong `Universe.m` line.** `23.1-23-PLAN.md:337` (and the table) cites `Universe.m:6668` for the autorelease; at `7437f22` the autorelease is 6667 and 6668 is `= nil`. Fix: cite 6667.

### 23.1-24-PLAN.md

**MEDIUM — New fake-view branches are untested.** `23.1-24-PLAN.md:97` (escorts-change reset) and `:128` (`withRecordedGroups` swap) add paths in `replay.ts:513-527` and `conditions-pirate.replay.test.ts:228-246`, but no fixture has an `escorts` change and the only recorded group move (`pirate/fighter-join-target-group`) moves ship 1 from no group. The old-group swap is never exercised, so a mutation dropping either branch still passes. Fix: add a focused two-group move case and an escorts-change case (or a derived fixture).

**LOW — Facts-group membership wording contradicts the code.** `23.1-24-PLAN.md:97` says membership "stays the current derivation (`groupIdOf`)", but facts groups use `record.ships`; `pirate/fighter-leader-dies` ships carry `group:null`, so `groupIdOf` is `NO_ENTITY` and would empty group 9. Fix: split facts-group vs escort-group wording.

**LOW — `escortsOf` drops a facts-group mother's escorts.** `23.1-24-PLAN.md:97` defines the escort group as a founder with no facts group, while `replay.ts:636` returns `ship(id)?.escorts` for any ship, and truth 4 says membership is unchanged. No current fixture; the Oolite two-group case is FIDELITY E-206. Fix: fall back to the `escorts` fact, or add a test and a residual.

**LOW — `withRecordedGroups` swap leaves `ownerId` stale.** The move does not clear the ship's `ownerId` as `setGroup:`/`removeShip:` do (`ShipEntity.m:5975-5989`, `OOShipGroup.m:287-289`), so a moved escort still reads as its old mother's escort. No fixture hits it (ship 1 has `owner` null). Fix: clear/override the owner on the move or record the residual.

**LOW — Truth 2 misstates `escortsOf` at tick 200.** `23.1-24-PLAN.md:24` says `escortsOf` "reads the same array without the founder" for `escort/mother-killed` at tick 200, but the mother is gone at tick 200 and the behaviour says `escortsOf` is empty. Fix: state tick 199 = `[2,3]`, tick 200 = empty.

### .planning/ROADMAP.md

**LOW — Stale plan count.** `ROADMAP.md:622` says "10/24 plans executed", but `phase-plan-index 23.1` at `2c07fda3` marks 23.1-12 and 23.1-13 `has_summary: true`. Fix: use 12/24, or state the orchestrator count rule.

## Verdict

BLOCKING — 2 MEDIUM (one with a stale same-wave hand-off, one untested new fake-view branches) plus 8 LOW new findings; all 14 round-13 items are FIXED.

FINDINGS: 10
