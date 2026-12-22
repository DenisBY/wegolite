---
phase: 33-milestone-acceptance
reviewed: 2026-12-22T06:36:00Z
depth: deep
diff_range: 06c17758..090a658c
files_reviewed: 38
files_reviewed_list:
  - .github/workflows/verify.yml
  - AGENTS.md
  - CHANGELOG.md
  - FIDELITY.md
  - README.md
  - compose.yaml
  - docs/PERFORMANCE.md
  - src/sim/world/capsule.ts
  - tests/contract/container-contract.test.ts
  - tests/e2e/autosave.spec.ts
  - tests/e2e/cabin-heat.spec.ts
  - tests/e2e/capsule-collapse.spec.ts
  - tests/e2e/capsule-rescue.spec.ts
  - tests/e2e/combat.spec.ts
  - tests/e2e/core-loop.spec.ts
  - tests/e2e/docking-traffic.spec.ts
  - tests/e2e/docking.spec.ts
  - tests/e2e/hyperspace.spec.ts
  - tests/e2e/loot-loop.spec.ts
  - tests/fixtures/oolite-reference/abandonment.json
  - tests/guards/dead-mode-gates.test.ts
  - tests/guards/frozen-harness.test.ts
  - tests/guards/station-approach-queue-tripwire.test.ts
  - tests/helpers/staged-abandonment.ts
  - tests/helpers/tick-script.ts
  - tests/measure/abandonment-reference.test.ts
  - tests/measure/abandonment-reference.ts
  - tests/measure/abandonment-stage.ts
  - tests/measure/abandonment-thresholds.test.ts
  - tests/measure/abandonment-thresholds.ts
  - tests/measure/abandonment.measure.ts
  - tests/sim/ai/priority/shuttle.test.ts
  - tests/sim/world/ai-cadence.test.ts
  - tests/sim/world/capsule.test.ts
  - tests/sim/world/ejection-switch.test.ts
  - tools/oolite-reference/README.md
  - tools/oolite-reference/steps/abandonment-staged.steps
  - tools/oolite-reference/steps/capsule-journey.steps
findings:
  critical: 0
  warning: 1
  info: 0
  total: 1
  necessity: 0
status: resolved
---

# Phase 33: Code Review Report

**Reviewed:** 2026-12-22
**Depth:** deep
**Range:** `git diff 06c17758..090a658c -- . ':!.planning'`
**Status:** issues_found (one LOW finding, non-blocking)

## Summary

The one production change is right for the path it was made for: an NPC that abandons ship. It also reaches two
relaunch paths, where Oolite does not start from the witchpoint. That difference is recorded in E-455, but the row
understates it (WR-01). No defect was found in the tests, the browser specs, the CI workflow or the frozen
instruments.

### Answers to the brief

**1. `src/sim/world/capsule.ts`**

| Path | Is the witchpoint Oolite's value? |
|---|---|
| NPC abandonment (`abandonShip`, `launchCapsule`) | Yes. `launchPodWithCrew:` makes a new ship and `dumpItem:` writes no `_destination` (`ShipEntity.m:2047-2072`, `:10907-10990`). Wegolite's witchpoint is the origin too (`layout.ts:194`). |
| Jettison or NPC dump of a scooped capsule (`ejectPod`, `launchCapsule`) | No. Oolite relaunches the same entity, which holds the tow point (`:3734`). See WR-01. |
| Release at a salvager's death (`releaseCrewedCapsule`) | No, for the same reason (`:7814-7879`). See WR-01. |
| The player's own pod ride | Not affected: it does not use `spawnCapsule`. |
| The `?test=1` hook | Not affected: the capsule has no AI and stays IDLE, so nothing reads the destination. |

- **Determinism, snapshot, sanitising:** no problem. The value is a constant, written before anything reads it, into
  a field that is already hashed, stored and checked. Each capsule gets its own vector.
- **Near the witchpoint:** the stretch lasts one second from rest at 5 m/s^2, so the capsule moves a few metres.
- **Interstellar space:** `oolite-shuttleAI.js` tests for it before the entry that flies to an unset destination, so
  that entry is not reached.

**2. Tests and guards.** No guard got weaker.

- `dead-mode-gates` changed in comments only; the line numbers in its table that I looked up match the code.
- `frozen-harness` gained two pins. `station-approach-queue-tripwire` changed in wording only.
- `ejection-switch` moved its helpers to `staged-abandonment.ts` unchanged.
- The new `ai-cadence` case demands one capsule under way and a hulk before it compares cadences, so it cannot pass
  on an empty run.
- `33-07-SUMMARY.md` shows both new destination tests failing on the code before the fix.

**3. Browser specs and CI.**

- The raised values are upper bounds on waits and whole-test timeouts; no assertion was loosened. A hang still fails,
  only later.
- `combat.spec.ts` waits at most 120 s for 30 frames, inside its 480 s test timeout.
- The nine-way matrix agrees in the workflow, the contract test, `compose.yaml`, `README.md` and `AGENTS.md`.
- Permissions, action SHAs, `fail-fast` and the aggregate job are unchanged.

**4. Frozen instruments.** Nothing found that would change a verdict or make a repeat fail. The fixture's totals for
C0, C1, C4 and C5 equal those in `33-COMPARISON.md`.

**5. `CHANGELOG.md` and `FIDELITY.md`.** The changed CHANGELOG lines I traced to code (hulk and capsule rewards,
scoop messages, leaving during the pod ride, explosions cleared at docking) are true. One FIDELITY statement is false
(WR-01).

### What was run and what was not

- Run in Docker: the ten changed or new unit test files, 207 tests, all passed. `playwright test --list` for the nine
  shards, which starts no test. One scratch reproduction for WR-01, deleted afterwards.
- Not run: the judged measure, any browser spec, `verify`.
- Not read in full: `abandonment-reference.test.ts` and `abandonment-thresholds.test.ts` (run only), and the raw
  fixture (totals recomputed only).
- Still open by `AGENTS.md`: the companion ejection run after the change to `capsule.ts`. `33-07-SUMMARY.md` assigns it
  to plan 33-10.

## Warnings

### WR-01: A relaunched capsule can fly a detour of minutes that E-455 describes as "the first seconds"

**Severity:** LOW (WARNING)
**File:** `src/sim/world/capsule.ts:156`; the statement is in `FIDELITY.md:450` (E-455)

**Issue:** `spawnCapsule` now gives the witchpoint to relaunched capsules as well. In its first approach the shuttle
AI does more than turn toward that point. `behaviourApproachDestination` also checks the course to it
(`src/sim/ai/priority/behaviours.ts:312-347`). If the station is in the way within scanner range, or the planet within
three radii, it stores a waypoint. The waypoint outlives the one-second stretch: at the next think it replaces the
real destination until the capsule reaches it.

E-455 says that the two capsules "move differently for the first seconds after a relaunch". It mentions that a
blocked course may add a waypoint, but not that this can last minutes. The comment on `spawnCapsule` gives Oolite's
launch as the reason and does not mention the relaunch paths.

**Concrete case:** a salvager with a rescued crew aboard is destroyed 10 km from Lave's station, on the side away from
the witchpoint. The released capsule chooses the planet, but first flies to a point 6.4 km away.

**Evidence:** `releaseCrewedCapsule` called on an empty Lave twin, capsule at rest, 12 simulated minutes, world epochs
1 and 2:

| Place | Start destination: witchpoint (now) | Start destination: own position (before `74933ee8`) |
|---|---|---|
| 10 km behind the station, seen from the witchpoint | waypoint 6,409 m away, held for 167.1 s, in both epochs | no waypoint, in both epochs |
| 1.2 planet radii from the centre, far side from the witchpoint | waypoint 49,392 m away, still held at the end | the same |
| 1.2 planet radii from the centre, station side | no waypoint | no waypoint |

The Oolite side is read from the source, not measured. The scooped entity keeps the hauler's tractor point
(`ShipEntity.m:3734`). When the relaunch follows soon after the scoop, that point is close by and the station is not
in the way. A capsule scooped long before may have a distant tow point, so its own position is not always Oolite's
value either.

**Fix:** correct the record; no code change is needed. In E-455, replace "for the first seconds after a relaunch" with:

> for the first seconds after a relaunch, or for minutes when the station or the planet blocks the course to the
> witchpoint: the capsule then takes a waypoint and flies there first (measured at Lave: 167 s for a capsule released
> 10 km behind the station)

Add a sentence to the comment on `spawnCapsule`: "A capsule relaunched from a hold starts there too, where Oolite's
keeps its tow point (FIDELITY E-455)."

If the detour itself is unwanted, the two relaunch callers can set the capsule's own position again, which was their
behaviour before this phase. That needs no new state field.

---

VERDICT: NON-BLOCKING. The production change matches Oolite for abandonment, and the one finding is an understated, already recorded difference on the relaunch paths.

_Reviewer: Claude (gsd-code-reviewer)_

FINDINGS: 1

## Disposition (orchestrator, 2026-12-22)

Four reviewers read the range: Opus (this report), Codex, SubQ and DeepSeek. No one found anything blocking.

| Finding | By | Disposition |
|---|---|---|
| WR-01, the witchpoint also reached relaunched capsules | Opus, DeepSeek | fixed in code, not in words: `a81d9e29` moves the write to `abandonShip`; the judged measure repeated with the same result |
| The shuttle test did not pin the second between the choice and the next think | Codex | fixed in `a81d9e29` |
| The cadence scenario could compare a stopped clock | Codex | fixed in `a81d9e29` |
| none | SubQ | - |

## Review of the later fixes (2026-12-22)

`a81d9e29` (the fix of WR-01) and `a634221b` (two frame waits) came after the range above and had a narrow review of their own by Opus, Codex, DeepSeek and SubQ. No one found a defect in the code.

| Finding | By | Disposition |
|---|---|---|
| LOW: no test holds the destination of a relaunched capsule on a relaunch path; moving the write into `launchCapsule` would pass all tests | Opus (proven with a scratch variant), Codex, SubQ | todo `2026-12-22-v2.5-test-gaps`; the code is right today, and a new test file would need another CI round |
| MEDIUM: in `traffic.spec.ts` the single waits add up to more than the whole test's timeout | Codex | no change: that was so before the commit (Opus), the whole-test timeout is the intended limit, and the test took 288 s of its 900 s on CI run 5 |
