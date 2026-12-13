---
created: 2026-12-12T00:20:00.000Z
title: Repopulation robustness follow-ups from the Phase 26 code review
source: Phase 26 code review (26-REVIEW.md, deepseek in .review-diagnostics/20261212-code-review/; fable review F-03, F-04, 2026-12-12)
area: world
severity: minor
files:
  - src/sim/world/population/repopulate.ts
  - src/app/session/step-options.ts
  - tests/guards/frozen-harness.test.ts
  - src/sim/world/station-launch.ts
  - src/sim/world/station-responder.ts
  - src/sim/world/sanitize.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Six items the reviews found that no ordinary game reaches today:

1. **One outcome for two causes** (26-REVIEW IN-01). `settleGate` reports `ceiling-skipped` for any group
   `spawnPlannedGroups` refuses after the ceiling check, so a refusal by the world's group or id bounds reads as a
   ceiling refusal. The 26-13 soak counts (8 of 35 in Dizaoner) and the 26-16 gate tallies read it as the ceiling;
   both are right today, as groups stayed below 28 of 256 and ids near 420.
2. **The repopulation clock at the end of its domain** (deepseek LOW 2). `nextTick` saturates at `MAX_UINT32`
   (`repopulate.ts:256-259`); a world at that tick, or a forged snapshot, fires every tick. About 414 days of
   flight, or crafted data the sanitizer accepts.
3. **Repopulation without the station's launch facts** (deepseek LOW 1). `step-options.ts` attaches the
   repopulation facts without requiring `ai.launchRecords`; without them station gates queue ships that never
   launch and count against the ceiling for good. The session and the twin always pass the records.
4. **A guard case that cannot fail** (26-REVIEW IN-03). "should see a one-character change" in
   `tests/guards/frozen-harness.test.ts` hashes a changed copy, so it never exercises the guard's comparison.
5. **Station launches at the world's 256 group records** (fable F-03). A mother released while
   `world.groups.length >= MAX_WORLD_GROUPS` founds no record, so her queued escorts get no `entry.group`;
   `liveMotherOf` (`station-launch.ts`) returns `NO_ENTITY` although she is alive, and the escorts launch
   ownerless. A patrol released when `ensureStationGroup` fails gets `groupId NO_ENTITY`, so `hasLivePatrol`
   and `hasPatrol` (`station-responder.ts`) miss it and the station queues another patrol at every calm
   evaluation until `launched` reaches 8. Needs 256 live group records; the soaks peaked at 28 and 32.
6. **A queued traffic entry's group is trusted from a snapshot** (fable F-04). The sanitizer and
   `parseStationPendingEntry` accept any `group` from `FIRST_DYNAMIC_ID` to `nextId - 1`; at release
   `liveGroupOf` joins whatever record has that id and `liveMotherOf` makes any live non-escort entity with
   that id the owner (even a pod). Duplicate `(roll, gate, member)` entries pass too. Player saves carry no
   world snapshot, so only test tooling can feed this.

## Solution

1. A distinct outcome (for example `bounds-skipped`) for a refusal past the ceiling check.
2. Stop the clock when `nextTick` cannot advance, or refuse ticks past `MAX_UINT32 - REPOPULATION_PERIOD_TICKS`.
3. Require the launch facts for the repopulation facts, or skip station gates without a port.
4. Test the comparison itself, or drop the case.
5. Carry the mother's entity id on the queue entry, apart from the group id; defer a patrol's release, as
   `storeFull` does, when the station group cannot be made.
6. Keep `group` only when a record with that id exists and names a ship; otherwise strip it as the stale-id
   branch does; refuse duplicate entries.

## Why not now

Items 1 to 3, 5 and 6 change `src/sim/world/**`, which needs the 20-seed and traffic acceptance reruns
(about 40 minutes on the remote) for paths no game reaches. Take them with the next change under `src/sim/world/population/`.
