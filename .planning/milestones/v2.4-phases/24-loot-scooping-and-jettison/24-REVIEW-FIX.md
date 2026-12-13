---
phase: 24-loot-scooping-and-jettison
fixed_at: 2026-12-08T07:17:00Z
review_path: .planning/phases/24-loot-scooping-and-jettison/24-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 24: Code Review Fix Report

**Fixed at:** 2026-12-08
**Source review:** `24-REVIEW.md`, scoped by `.review-diagnostics/20261208-code-review/triage.md` ("Accepted": F1 to F6; the rest is out of scope)
**Iteration:** 1

**Summary:**

- Findings in scope: 6
- Fixed: 6 (F5 changes records and a test only, as the triage decided)
- Skipped: 0
- Re-pins: none. No twin, world or debris hash moved.

**Where the work and the checks ran:** the orchestrator asked for commits directly on `main`, so the fixes were made in the main checkout and not in a review-fix worktree. The targeted checks ran locally in Docker on the working tree that became each commit. The full suite, the browser specs and the 20-seed run ran on the remote test machine against the committed HEAD.

## Verification

| Gate | Where | Result |
| --- | --- | --- |
| Full Vitest suite | remote, `88ddd41c` (last code commit) | exit 0: 463 files passed, 1 skipped; 14889 tests passed, 87 skipped; 479 s |
| Full Vitest suite | remote, `2b7ff9d5` (after F2) | exit 0: 463 files passed, 1 skipped; 14880 tests passed, 87 skipped |
| Chromium specs matching `loot-loop`, `jettison`, `station`, `station-fkeys`, `autosave`, `save-load`, `traffic` (the filters also select `station-tabs`, `stations` and `docking-traffic`) | remote, `88ddd41c` | exit 0: 86 passed |
| Frozen 20-seed NPC acceptance run | remote, `88ddd41c` | exit 0: 21 of 21 passed. Thresholds and detectors untouched |
| FIDELITY contract, verbatim mode (`OOLITE_SRC`) | local Docker | 24 of 24 for F1, F2, F3, F5 and F6; F4 does not touch FIDELITY.md |
| `lint`, `typecheck` | local Docker | clean for every fix. F1's typecheck ran before its last documentation edits; F2's covers the same code |
| `assets:check` | local Docker, F1 | no differences |

`verify-full` was not run here; the orchestrator runs it afterwards. The known flake in `tests/sim/world/view-facts.property.test.ts` did not occur.

Every behaviour fix (F1 to F4 and F6) has a test that failed before the fix. F5's test pins the existing behaviour and passed at once.

## Fixed Issues

### F1: A held pod of Alien Items blocks every save and cannot be sold

Source: CR-01 (opus).

**Commit:** `1a034f48` (29 files)

**Applied fix:**

- Alien Items are an ordinary good. The `tradeable` flag is gone from the converter, the schema and the generated content, and the `notTradeable` refusal from `src/sim/economy/trade.ts`.
- `commodityAllowLists` (`src/persistence/save.ts`) builds both save allow-lists over every good. `src/main.ts` and the tests use it.
- F5, F8 and the home screen no longer filter the good (`src/ui/station-model.ts`).
- A PROJECT.md Key Decisions row supersedes Phase 2 D-13 and Phase 5 D-08. The CHANGELOG has an entry.

**Test:** `tests/app/session/hold-pods.test.ts` takes each of the 17 goods through the scoop, the in-flight save and load, the dock, the docked save and load, F5 and F8, and the sale. Tests that pinned the old rule were updated, and the market filter in `tests/e2e/station.spec.ts` lost its exception for the good.

**Side effect:** Alien Items can now be one of the four market highlights on the docked home screen. On the first-generation markets this happens in 80 of the 256 systems of galaxy 0.

### F2: A pod in tow can be shot, identified and raises proximity alerts

Source: fable, MEDIUM.

**Commit:** `2b7ff9d5`
**Files modified:** `src/sim/world/entity.ts`, `src/sim/combat/collide.ts`, `src/sim/combat/step.ts`, `src/sim/combat/ident.ts`, `src/sim/npc/proximity.ts`, `src/sim/npc/collision-chain.ts`, `FIDELITY.md`, `CHANGELOG.md`, `tests/sim/combat/step.test.ts`, `tests/sim/combat/ident.test.ts`, `tests/sim/npc/proximity.test.ts`

**Applied fix:**

- One predicate, `canCollide` (`src/sim/world/entity.ts`, a port of `ShipEntity.m:1858-1876`), serves the collision gathering, the laser candidates, new ident locks and the collision chains behind the proximity alerts.
- An existing lock on a pod taken in tow stays. The lock upkeep shared its test with the acquisition (`isTargetableEntity`), so that test is unchanged and only the acquisition also asks `canCollide`. Oolite's `isValidTarget:` does not ask it either (`PlayerEntity.m:3595-3628`).

**The other users of `canCollide` in the triage have no counterpart here:**

- `Universe.m:5283`, `5348` and `5410` are the course checks. Wegolite's read only the planet, the sun and the main station (E-336).
- `PlayerEntity.m:2921` is the torus factor. Wegolite's reads only the five static bodies (E-32).

**Tests:**

- A shot passes a pod in tow and hits the ship behind it; a pod adrift stops it.
- Ident does not acquire a pod in tow, locks the ship behind it, and keeps a lock it had before the tow.
- A body heavy enough to alert raises no alert in tow. The committed cargo pod is below the 2,000 kg limit, so the test uses a heavier body.
- A pod in tow between two ships does not link their collision chains.

### F3: The jettison confirmation can throw out another commodity than it named

Source: IN-01 (opus).

**Commit:** `93ac32da`
**Files modified:** `src/app/jettison-guard.ts`, `FIDELITY.md`, `.planning/PROJECT.md`, `tests/app/jettison-guard.test.ts`, `tests/app/session/jettison-flow.test.ts`, `tests/app/session-order.test.ts`, `tests/app/session/save-controller.test.ts`

**Applied fix:** the guard stores the commodity with the arming press. A second press confirms only while that commodity is still next; otherwise it asks again by the new name and opens its own 3 s. E-355 and its PROJECT.md row say so.

**Tests:** the guard alone, and the key-to-hold flow for both cases: a pod scooped between the presses, and Shift+R between the presses.

**Unchanged:** once confirmed, the 10 s window still throws out whatever is next, as Oolite does on every press.

### F4: A tow without the hauler's scoop facts is never let go

Source: step-5, LOW.

**Commit:** `45c2d74f`
**Files modified:** `src/sim/world/step.ts`, `tests/sim/npc/npc-scoop.test.ts`

**Applied fix:** `towPodToNpc` calls `releaseTow(pod)` when `npcScoopFacts` is undefined.

**Test:** a pod in tow by a live ship, stepped without the AI facts, flies free after one tick.

### F5: The queued pods of a ship that has left the world are not recorded

Source: deepseek, MEDIUM.

**Commit:** `2f056b5b`
**Files modified:** `FIDELITY.md`, `.planning/PROJECT.md`, `src/sim/world/npc-dump.ts` (a comment), `tests/sim/world/npc-dump.test.ts`

**Applied fix:** E-356 and its PROJECT.md row record that the calls still queued when a ship docks, lands or jumps out are dropped with it, and why this is better than Oolite's pods out of empty space. No behaviour changes.

**Narrower than the triage:** the record names docking, landing and jumping, not destruction. When Oolite breaks a ship up it empties the hold first (`releaseCargoPodsDebris`, `ShipEntity.m:7825`), so a later call finds nothing to throw out. The exception is a universe near its entity limit, where Oolite throws out no debris and leaves the hold as it is (the `add_debris` test before `ShipEntity.m:7989`); the record and the commit message do not mention that case.

**Test:** a trader with two queued calls leaves the world as docked, jumped and landed; no further pod appears in 200 ticks.

### F6: The AI sees room in an Anaconda that the scoop does not have

Source: deepseek, MEDIUM.

**Commit:** `88ddd41c`
**Files modified:** `src/sim/world/view-impl.ts`, `src/sim/world/view.ts`, `FIDELITY.md`, `tests/sim/world/npc-hold.test.ts`

**Applied fix:** `cargoSpace` counts `available` to `MAX_ENTITY_CARGO` (200). `capacity` stays the kind's `max_cargo`. E-136 says so.

**Test:** an Anaconda of the committed content has room for 1 pod at 199 and for 0 at 200, with a capacity of 250, and its scoop facts agree.

---

_Fixed: 2026-12-08_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
