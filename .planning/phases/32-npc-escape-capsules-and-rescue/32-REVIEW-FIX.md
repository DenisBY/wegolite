---
phase: 32
fixed_at: 2026-12-21
review_path: .planning/phases/32-npc-escape-capsules-and-rescue/32-REVIEW.md
external_findings: .planning/phases/32-npc-escape-capsules-and-rescue/.review-diagnostics/20261221-code-review/external-findings.md
iteration: 1
base: 51e09a3f
findings_in_scope: 17
fixed: 12
recorded_as_divergence: 2
not_a_bug: 1
report_only: 1
no_change: 1
skipped: 0
status: all_fixed
---

# Phase 32: Code Review Fix Report

**Fixed at:** 2026-12-21
**Sources:** `32-REVIEW.md` (WR-01, IN-01..IN-04) and the consolidated external findings EX-01..EX-12 of
`.review-diagnostics/20261221-code-review/external-findings.md`
**Base:** 51e09a3f. Oolite reference: `/home/opencode/git/oolite` at 7437f22.

Every finding was checked against the code and the Oolite checkout before any change. Each fix with a behaviour
change has a test that failed before the fix and passes after it (the failing value is given).

## Summary

| ID | Verdict | Commit | Test |
|---|---|---|---|
| EX-01 | fixed | 54c15433 | `tests/sim/world/abandon.test.ts` "should leave a pack it led leaderless, so a pack member appoints a new leader through its AI" |
| EX-02 | fixed | 4a05714b | `tests/sim/combat/tractor.test.ts` "should match the hauler's velocity against the pod's total velocity, its forward speed included" |
| EX-03 | fixed | 6bcf0acc | `tests/sim/world/corridor-side-effects.test.ts` "an escape capsule 90 % inside the docking lane" (free / towed) |
| EX-04 | recorded as divergence (E-456, unreviewed) | 3be88868 | none (no code change) |
| EX-05 | fixed | 0e95c095 | `tests/sim/world/population/repop-station.test.ts` "should launch the escorts still queued when their freighter abandoned her ship with no group and no owner" |
| EX-06 | fixed | 9bddf7c7 | `tests/sim/world/control.test.ts` "startSelfDestruct" (two cases) |
| EX-07 | report only | none | none (frozen rules) |
| EX-08 | fixed (FIDELITY wording) | 264c1bf8 | contract tests |
| EX-09 | recorded as divergence (E-457, unreviewed) | a94bf395 | none (no code change) |
| EX-10 | fixed (capsules); cargo-pod residual reported | 91ab8c0f | `tests/sim/combat/scoop-capsule.test.ts` "makes the player the owner of a capsule it tows, in place of the hulk that launched it" |
| EX-11 | fixed (doc) | 1f382d37 | none (doc only) |
| EX-12 | not a bug | none | none |
| WR-01 | fixed (shared constant; the guard already exists, measured) | 46b8598c | existing `crewRuleOf` cases of `tests/sim/world/abandon.test.ts` (mutation-checked) |
| IN-01 | fixed (comments) | b86f9e67 | none (comments only) |
| IN-02 | fixed (doc narrowed) | db9e198e | none (doc only) |
| IN-03 | no change (necessity finding) | none | none |
| IN-04 | fixed | 3432b228 | none (CHANGELOG) |

## Findings

### EX-01: an abandoning group leader stayed its group record's leader

**Verdict:** fixed. **Commit:** 54c15433.
**Evidence:** Oolite's `abandonShip` (`ShipEntity.m:11589-11632`) calls `setGroup:nil`, and `setGroup:`
(`ShipEntity.m:5975-5989`) clears the group's leader when the group is not the ship's escort group
(`_escortGroup != _group`). Wegolite's `abandonShip` removed the hulk from the member order but left
`GroupRecord.leader` naming it, so `view.groupLeader` kept returning the live hulk and a pack member's
`configurationAppointGroupLeader` (`oolite-priorityai.js:4747-4767`) never appointed another.
**Fix:** `leaveGroupLed` in `src/sim/world/abandon.ts` clears the record's leader when the abandoning ship leads it,
just before `addGroupMember(world, NO_ENTITY, ship.id)`. In the merged model (E-206) the escort-group case needs no
separate branch: there every other member is an escort that `abandonShip` releases in the same call
(`:11609-11624`), so nobody reads the leader. FIDELITY E-301 point (3) and the E-448 mechanic say so; the
`abandon.ts` references in E-439..E-442 follow the shifted lines.
**Test:** the trader leads followers on the `pirate` tree; after it abandons, a follower runs the real
`configurationAppointGroupLeader` and the record becomes `{leader: <follower>, memberOrder: [...]}`. Before the fix:
the leader stayed the hulk (101 where 104 was expected).

### EX-02: the tractor matched velocity against the pod's drift only

**Verdict:** fixed (lone reviewer, confirmed). **Commit:** 4a05714b.
**Evidence:** `behaviour_tractored:` (`ShipEntity.m:3743-3748`) uses `[self velocity]`, which is drift plus
`v_forward * flightSpeed` (`:11158-11166`). `tractorStep` used the pod's drift alone, which is wrong for a moving
escape capsule (a cargo pod has speed 0 and was not affected).
**Fix:** `tractorStep` (`src/sim/combat/scoop.ts`) takes the pod's total velocity (`shipVelocity(pod)`) for the
matching term and still writes the drift.
**Test:** a pod at speed 50, 100 m below the point, mass 1000, dt 0.5: velocity (0, 62.5625, 15.625), speed 50.
Before the fix: z was 0 where 15.625 was expected. `scoop-capsule.test.ts:170-172` still computes its expectation
through `tractorStep`; the new unit test checks the formula independently.

### EX-03: the departure pass could take a towed capsule in as docked

**Verdict:** fixed (lone reviewer, confirmed). **Commit:** 6bcf0acc.
**Evidence:** Oolite checks the docking corridor only inside the collision chain (`CollisionRegion.m:314-338`), and
a ship being scooped is not a collider (`ShipEntity.m:1858-1863`). `captureDockingShips` in
`src/sim/world/departure.ts` tested every live entity. Cargo pods were already excluded by the collision gate at
`collide.ts:520`.
**Fix:** `captureDockingShips` skips an entity that `canCollide` refuses. FIDELITY `departure.ts` references follow.
**Test:** a capsule 90 % inside the lane, matched to the port: the free capsule docks, the towed one does not.
Before the fix: the towed capsule docked.

### EX-04: a scooped capsule relaunched at full energy

**Verdict:** recorded as divergence, FIDELITY **E-456, unreviewed**. **Commit:** 3be88868.
**Evidence:** Oolite keeps the scooped capsule as the same entity in the hold and relaunches it with its energy
(`ShipEntity.m:11343-11345`, `dumpItem:`, `reifyCargoPod:` at `Universe.m:3854-3860`). Wegolite holds a cargo
record with the crew and builds a new capsule at relaunch (`src/sim/world/capsule.ts:138`). Keeping the energy needs a
new hashed field in the hold record, which the closed v2.5 field set rules out (PROJECT.md "World snapshot version
6"). The capsule recharges at 2/s, so the two converge within 12.5 s.

### EX-05: a queued escort could take an abandoned mother

**Verdict:** fixed (lone reviewer, confirmed). **Commit:** 0e95c095.
**Evidence:** `setUpOneEscort:` (`ShipEntity.m:1748-1752`) puts a queued escort in its mother's escort group with her
as owner; `abandonShip` releases every escort (`:11609-11624`) and leaves the hulk no group. `liveMotherOf` in
`src/sim/world/station-launch.ts` returned the hulk, so the escort launched with the hulk as owner and joined its
old group.
**Fix:** `motherOf`/`liveMotherOf` treat a hulk as no mother; `releaseTraffic` gives such an escort no owner, no group
and founds no group for it. FIDELITY `station-launch.ts` references and two comment references in
`tests/measure/ejection-staging.ts` follow.
**Test:** escorts still queued when their freighter abandoned launch with no group and no owner. Before the fix:
groupId 130, ownerId 129 (the hulk).

### EX-06: the self-destruct deadline could wrap at uint32

**Verdict:** fixed. **Commit:** 9bddf7c7.
**Evidence:** every other absolute deadline saturates at `MAX_UINT32` (`blockLaunches`, `departure.ts`); the flight
clock does not wrap. `startSelfDestruct` in `src/sim/world/control-impl.ts` wrote `tick + SELF_DESTRUCT_TICKS`
unclamped.
**Fix:** `Math.min(MAX_UINT32, tick + SELF_DESTRUCT_TICKS)`.
**Test:** tick 5000 gives 6200; tick `MAX_UINT32 - 255` gives `MAX_UINT32`. Before the fix: 944.

### EX-07: the ejection soak counts an unexplained loss of a once-towed capsule as scooped

**Verdict:** report only (confirmed as a detector weakness, not a plain harness bug).
**Evidence:** in `tests/measure/ejection-soak.measure.ts:742-756` the `towed` flag stays true once set, and a later
disappearance of the capsule is classified `"scooped"` (`:754`); the judge at `:941-955` accepts `"scooped"`. So a
capsule that was towed, let go, and then vanished for another reason passes as scooped. This is a classification
rule of the companion run, whose rules are frozen (changing them needs the owner's
`Detector-change-approved-by-owner` trailer); nothing changed. Suggested follow-up for the owner: classify by the
tow state at the moment of the disappearance, not by "ever towed".

### EX-08: FIDELITY E-84 stated ten particles always

**Verdict:** fixed (wording). **Commit:** 264c1bf8.
**Evidence:** `OOExplosionCloudEntity.m:60-73` caps the plist count at 10 at a detail level up to shaders (25 above,
which Wegolite does not have); `src/render/bodies/explosions.ts:674-677` caps it at `EXPLOSION_MAX_PARTICLES` (10); the fragment settings
have count 5 (`src/content/generated/explosions.json`). The E-84 cell now says so.

### EX-09: a ship that abandons during its station launch loses its launching state

**Verdict:** recorded as divergence, FIDELITY **E-457, unreviewed**. **Commit:** a94bf395.
**Evidence:** Oolite's `abandonShip` writes no status, so the hulk stays `STATUS_LAUNCHING` until its launch end
(`ShipEntity.m:2355-2369`): no yaw, its launch roll and pitch, thrust towards desired speed 0; exempt from the
station hull and band scrape (`DockEntity.m:696`, `:718-720`) and scrape damage (`ShipEntity.m:11646-11649`); its
launch-end events reach the null AI. Wegolite keeps the launch end in the AI record (`launchEndTick`), which
`abandonShip` drops (`src/sim/world/abandon.ts:408`), so `isLaunching` (`departure.ts:791-792`) is false from
the abandonment and the hulk is idle at once. Readers that change: `step.ts:903` (flyLaunching),
`collide.ts:766` (corridor exemption), `proximity.ts:157`, `view-impl.ts:1074` (shipStatus), `requests.ts:287`.
Keeping the launch end outside the AI record needs a new hashed entity field, which the closed v2.5 field set rules
out.

### EX-10: a towed capsule kept the hulk as its owner

**Verdict:** fixed for escape capsules; a cargo-pod residual is reported. **Commit:** 91ab8c0f.
**Evidence:** `getTractoredBy:` sets the hauler as owner (`ShipEntity.m:11220`); the release sets the pod's owner to
itself (`:3787`). Wegolite's `scoopIn` (`src/sim/combat/scoop.ts`) did not write the owner, so a towed capsule still
named the hulk; `releaseTow` already cleared a capsule's owner.
**Fix:** `scoopIn` writes `pod.ownerId = haulerId` for an escape capsule. The release test in
`tests/sim/world/tow-capsule.test.ts` now starts from the hauler as owner (its old precondition, the hulk as owner
during the tow, was the bug).
**Test:** the player takes a capsule launched by a hulk in tow and becomes its owner. Before the fix: 4321 (the
hulk) where 100 (the player) was expected.
**Residual (not fixed, pre-existing since Phase 24):** Oolite's two `setOwner:` writes apply to cargo pods too; a
Wegolite cargo pod keeps its owner through a tow and its release (`tests/sim/world/tow-capsule.test.ts` "a cargo pod
let go of a tow" pins that). The owner of a pod is read by the laser kill's `byOwner` flag (`combat/ledger.ts:573`)
and the hit owner filter (`combat/step.ts:1196`). Out of the Phase 32 scope; recommend a todo with a FIDELITY row or
a port. The `scoopIn` comment names it.

### EX-11: `WorldView.equipment` still said EQ_ESCAPE_POD is false

**Verdict:** fixed (doc). **Commit:** 1f382d37.
**Evidence:** `view-impl.ts` answers `EQ_ESCAPE_POD` with `npcHasEscapePod` since Phase 32. The contract in
`src/sim/world/view.ts` now says so.

### EX-12: `capsuleOrientation`'s comment said the half turn is about X

**Verdict:** not a bug; no change.
**Evidence:** Oolite's `make_quaternion(qw, qx, qy, qz)` (`src/Core/OOQuaternion.h:96-104`) makes
`make_quaternion(0, 1, 0, 0)` w = 0, x = 1: a half turn about X. Wegolite's `quat(w, x, y, z)`
(`src/sim/math.ts:37`) takes the same order, so `quat(0, 1, 0, 0)` in `eject.ts` is the same half turn about X. The
reviewer read the four numbers as (x, y, z, w). The mirror claim holds too: conjugating a rotation by the z-mirror
maps axis n to M n, and M (1, 0, 0) = (1, 0, 0), with -pi equal to pi.

### WR-01: the station-launch crew rule copied a private tree name and relied on an escort-capacity marker

**Verdict:** fixed (shared constant). **Commit:** 46b8598c.
**Fix:** `src/sim/world/population/spawn.ts` exports `STATION_LAUNCH_TREE: TreeId`, and `abandon.ts` imports it instead
of its own copy. The marker comment names the tests that guard it. FIDELITY `abandon.ts` references follow.
**Guard:** no new test was needed. Measured by mutation: with `PATROL_MAX_ESCORTS` set to 0, the two "populator's
station patrol" cases of `crewRuleOf` in `tests/sim/world/abandon.test.ts` fail; with `STATION_LAUNCH_TREE` set to
another tree (`"trader"`), the four police/defence launch cases fail. A rename to a non-tree string fails the
typecheck.

### IN-01: the abandonment comments promised an admitted launch

**Verdict:** fixed (comments). **Commit:** b86f9e67.
**Evidence:** `shouldAbandon` checks the capsule model and the debris gate only; `spawnEntity` can still refuse
(a full store, a spent id range, an eject point outside the spawn domain) after `postHitReaction` delivered the
ship's events inline. The comments in `src/sim/combat/step.ts` (the hit-reaction doc) and `src/sim/world/abandon.ts`
(module header and `abandonShip`) now say that a later refusal leaves the ship as it was with its events already
delivered inline. FIDELITY `combat/step.ts` and `abandon.ts` references follow.

### IN-02: `spawnTestCapsules` is not all-or-nothing

**Verdict:** fixed (doc narrowed; the hook is test-only and taints the session). **Commit:** db9e198e.
The `probe.ts` hook contract and the `test-spawn.ts` doc now say a capsule refused after the first returns false and
keeps the capsules spawned before it.

### IN-03: crew-rule branches stock content cannot reach

**Verdict:** no change (necessity finding; the review says no change is required). Both branches are faithful to
Oolite's source; removing them or adding a content tripwire is left to the owner.

### IN-04: CHANGELOG lacked two user-visible changes

**Verdict:** fixed. **Commit:** 3432b228. Two `### Added` lines under `## [Unreleased]`: the capsule's own
"Collapse" explosion and the relaunch of a jettisoned, dumped or released scooped capsule with its crew.

The behaviour fixes EX-01, EX-02, EX-03, EX-05, EX-06 and EX-10 correct unreleased Phase 32 features already
described under `## [Unreleased]`, so they have no entries of their own.

## Checks

All in Docker. Local runs used this worktree; the remote runs used the wrapper
`/home/opencode/.claude/scripts/wegolite-remote-run.sh` on snapshot **3432b228** (the committed HEAD before this
report), so they ran on the remote test machine, not in this worktree.

Local (this worktree, per fix):

| Check | Result |
|---|---|
| each new test before its fix | failed as stated per finding (EX-01, EX-02, EX-03, EX-05, EX-06, EX-10) |
| `docker compose run --rm test npx vitest run tests/sim/world tests/sim/combat` (after EX-10) | exit 0, 6136 passed, 2 skipped |
| targeted files per fix (abandon, tractor, scoop-capsule, tow-capsule, corridor-side-effects, population, station-launch, control, self-destruct) | exit 0 |
| `docker compose run --rm test npx vitest run tests/contract` (after every FIDELITY change) | exit 0, 101 passed |
| the same with `OOLITE_SRC` (`git archive 7437f22` of the checkout, mounted read-only) | exit 0, fidelity 24/24 (verbatim excerpts E-456, E-457 included) |
| `docker compose run --rm typecheck` (final) | exit 0 |
| `npx prettier --write` on every changed file | no change needed |

Remote (snapshot 3432b228):

| Check | Exit | Result |
|---|---|---|
| `run --rm test` (full suite) | 0 | 602 files passed, 1 skipped; 19603 tests passed, 184 skipped; 649 s |
| `run --rm lint` | 0 | eslint clean, Prettier clean; 74 s |
| `run --rm verify` | 0 | unit 19603 passed, e2e smoke 33 passed; 899 s |
| `run --rm test npm run test:acceptance` | 0 | 21 passed; 20 seeds stuck 0, frozen 0, hull crossings 0, hash failures 0; totals station/intercept/flee arrivals 40/40/40 |
| `run --rm test npm run test:acceptance:collisions` | 0 | 21 passed; same totals |
| `run --rm test npm run test:acceptance:traffic` | 0 | 21 passed; R1..R8 and player violations 0 on every seed; totals witchpoint arrivals 12, station traffic launches 35, planet launches 41, ships destroyed 17; 2004 s |

## Re-pins

None. No twin hash, combat golden or debris golden moved: the full suite passed on the remote with every pin
unchanged. The inert-world pin, the acceptance thresholds and the detectors were not touched.

## Unreviewed

- FIDELITY **E-456** (EX-04, the relaunched capsule's energy) and **E-457** (EX-09, the hulk's lost launching state)
  were written by this fix pass; no reviewer model has agreed to them yet. Both quote PROJECT.md "World snapshot
  version 6: the one v2.5 field set, pristine-omit hashing" as the reason.
- The fixes themselves have not had a narrow re-review.

## Noticed, not changed

- Stale line references in comments that predate this pass: `tests/guards/dead-mode-gates.test.ts:118` and `:125`
  (`departure.ts:1013/:1313`, `combat/step.ts:1518-1519`), `tests/measure/ejection-staging.ts:421`
  (`departure.ts:809-830`), `tests/measure/ejection-soak-rules.ts:209` (`departure.ts:758-778`, now 759-779; the
  frozen rules file).
- The cargo-pod owner residual of EX-10 (above).

---

_Fixed: 2026-12-21_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
