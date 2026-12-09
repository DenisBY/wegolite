---
phase: quick-261209-mow
reviewed: 2026-12-09T00:00:00Z
depth: quick
files_reviewed: 18
files_reviewed_list:
  - CHANGELOG.md
  - FIDELITY.md
  - src/sim/ai/priority/behaviours.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/control.ts
  - src/sim/world/group-members.ts
  - src/sim/world/requests.ts
  - tests/guards/ai-reachability.test.ts
  - tests/oracles/ai/fixtures/manifest.json
  - tests/sim/ai/flight-script.test.ts
  - tests/sim/ai/priority/behaviours.replay.test.ts
  - tests/sim/ai/priority/escort.replay.test.ts
  - tests/sim/ai/priority/replay.ts
  - tests/sim/ai/priority/residuals.ts
  - tests/sim/ai/scenarios/escort.scenario.test.ts
  - tests/sim/ai/test-pilot.test.ts
  - tests/sim/world/control.test.ts
  - tools/ai-harness/ai-reach.ts
findings:
  critical: 0
  warning: 1
  info: 3
  total: 4
status: issues_found
---

# Quick task 261209-mow: Code Review Report

**Reviewed:** 2026-12-09
**Depth:** quick
**Files Reviewed:** 18
**Status:** issues_found

## Summary

Scope: `git diff f622e9df 98d79fd2` on the listed files. FIDELITY.md was read as a word diff,
because the table re-padding is whitespace only. At quick depth I ran the pattern scans
(secrets, dangerous calls, debug artefacts, empty catches, `as any`) on every added line. I
also read the four source changes against the Oolite pin (`oolite-priorityai.js:2995-3008`,
`:6081-6084`; `ShipEntity.m:5975-6047`, `:11926-11963`, `:12104-12136`).

The pattern scans found nothing. The single hit, in `control.ts`, is a false positive.

The port matches Oolite on the points checked:
- The clause fires only on `APPROACH_COORDINATES`, with `escortGroup.count > 1` and `docking_stage >= 2`, before the fly-to-range.
- The escort list is copied first.
- An escort leaves the group only when it shares the mother's group, through `addGroupMember`, which swap-removes as Oolite does.
- An owner that still names the mother is cleared.
- The delay is `i * 3 + 1.5`.
- Nothing repeats on a later think, because the escorts are derived from `ownerId`, which the release clears.

The `actor(id)` guard and the dead-mother refusal hold: `store.get` returns `undefined` for a dead id. `escortDock` is in `AI_EVENT_NAMES`, so the post is well formed. The two scope differences from Oolite are recorded: founder plain members (E-206) and apart-group membership (E-301). I found no stale reference to the old cut in `src/`, `tests/`, `tools/` or PROJECT.md.

The one warning is a process gap. The change measurably raised deaths in the soak, and that regression is recorded only in the SUMMARY, with no todo and no tripwire.

## Warnings

### WR-01: The soak regression from the release is reported but not tracked (no todo, no tripwire)

**File:** `.planning/quick/261209-mow-port-oolite-s-escort-release-at-docking-/261209-mow-SUMMARY.md:121-152` (cause: `src/sim/ai/priority/behaviours.ts:214-222`, `src/sim/world/requests.ts:468-485`)

**Issue:** Soak reading 1 (g0-s166) after this change, compared with the 25-15 baseline:
- Ships destroyed rose from 13 to 18.
- Station-mouth deaths (class 4) rose from 8 to 12.
- Docked departures fell from 37 to 33.
- A new kill class appeared: class 1b, gecko escort 111 rammed by its own just-released mother, boa 108, at stage 4, 2795 m out, at 903 m/s closing speed.

The SUMMARY gives the cause: released escorts now fly the corridor beside their mother, and with no `id_lock` (E-343) nothing queues them. It says the effect is "reported only".

The project rule for deferred fixes is a pending todo plus a guard test that fails on the first consumer (memory: "Deferred work tripwires"). Neither exists. The only related pending todo, `.planning/todos/pending/2026-12-05-station-queue-congestion-deaths.md`, does not mention released escorts, quick task 261209-mow, or the escort-against-mother collision. The soak's frozen D-28 shape still passes, so no gate will surface this again. The next change to the queue (WORLD-13) or to `id_lock` (E-343) has no recorded baseline to show whether it fixes the regression.

**Fix:** Do two things, without touching any frozen threshold or detector:
1. Add a pending todo, or extend the congestion todo, that names quick task 261209-mow, the 13 to 18 and 8 to 12 counts, the class-1b collision of escort 111 with boa 108 at stage 4, and WORLD-13 or E-343 as the fix site.
2. Make the tripwire concrete: a note in the soak measure's reading log, or a guard keyed to the E-343 row, that requires the class-1b and class-4 counts to be compared with this reading when either the queue or `id_lock` lands.

## Info

### IN-01: A dropped `escortDock` leaves a released escort unwoken, with its group and owner already cleared

**File:** `src/sim/world/requests.ts:469-485`

**Issue:** The group and owner writes happen first, then `postAiEvent` queues `escortDock`. If `world.aiQueue` is at `MAX_AI_QUEUE_LENGTH`, the event is dropped and counted in `aiDropped` (`world.ts:1215-1217`). The escort then keeps its current behaviour, such as formation on a mother it no longer has, until its next scheduled think. In Oolite `doScriptEvent` is synchronous and cannot be dropped. This is an edge case under queue saturation, and the soak's `aiDropped` check would show it.

**Fix:** None needed now. If it ever shows up, record it as a clause of the D-21 residual in FIDELITY.

### IN-02: A redundant re-lookup and an impossible-state guard in `dockEscortsFor`

**File:** `src/sim/world/requests.ts:470-473`

**Issue:** `escortIdsOf` maps `escortsOf`'s live `Entity[]` to ids, and the loop then calls `world.store.get(id)` again and guards `escort === undefined`. Nothing in the loop removes or kills a ship (`addGroupMember` and `postAiEvent` do neither), so the guard cannot fire.

**Fix:** Iterate over `escortsOf(world, mother)` directly. That array is already a copy, which preserves Oolite's "walk a copy" point, and the guard can go.

### IN-03: `Math.fround` around the delay is a no-op

**File:** `src/sim/world/requests.ts:482`

**Issue:** `i * 3 + 1.5` is exactly representable in float32 for any realistic escort index (well below 2^22), so `Math.fround` never changes the value. Nothing reads it: the handler ignores `n`. The call suggests a float32 rounding effect that does not exist.

**Fix:** Optional. Drop `Math.fround` and keep the comment that cites Oolite's `float delay`, or keep it and say in the comment that it is documentary.

---

_Reviewed: 2026-12-09_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: quick_
