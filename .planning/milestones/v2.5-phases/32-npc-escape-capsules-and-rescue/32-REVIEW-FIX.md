---
phase: 32
fixed_at: 2026-12-21
review_path: .planning/phases/32-npc-escape-capsules-and-rescue/32-REVIEW.md
external_findings: .planning/phases/32-npc-escape-capsules-and-rescue/.review-diagnostics/20261221-code-review/external-findings.md
iteration: 2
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

**Verdict:** fixed. **Commit:** 54c15433. (The fix below was replaced in the second pass; see its EX-01.)
**Evidence:** Oolite's `abandonShip` (`ShipEntity.m:11589-11632`) calls `setGroup:nil`, and `setGroup:`
(`ShipEntity.m:5975-5989`) clears the group's leader when the group is not the ship's escort group
(`_escortGroup != _group`). Wegolite's `abandonShip` removed the hulk from the member order but left
`GroupRecord.leader` naming it, so `view.groupLeader` kept returning the live hulk and a pack member's
`configurationAppointGroupLeader` (`oolite-priorityai.js:4747-4767`) never appointed another.
**Fix:** `leaveGroupLed` in `src/sim/world/abandon.ts` clears the record's leader when the abandoning ship leads it,
just before `addGroupMember(world, NO_ENTITY, ship.id)`. In the merged model (E-206) the escort-group case needs no
separate branch: there every other member is an escort that `abandonShip` releases in the same call
(`:11609-11624`), so nobody reads the leader. FIDELITY E-301 point (3) and the E-448 mechanic say so; the
`abandon.ts` references in E-447..E-450 follow the shifted lines.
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

**Verdict:** fixed (lone reviewer, confirmed). **Commit:** 0e95c095. (The fix below was replaced in the second
pass; see its EX-05.)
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
capsule that was towed, let go, and then vanished for another reason passes as scooped. Nothing changed.
(Reason corrected in the second pass, after the fix review: the classification is code of the measure file
`tests/measure/ejection-soak.measure.ts`, not of its rules file `ejection-soak-rules.ts`, and neither is pinned by
the frozen-harness guard `tests/guards/frozen-harness.test.ts`, which covers the acceptance runs' harness, the
repopulation soak, and the Oolite comparison's thresholds and samples (`oolite-comparison-thresholds.ts`,
`oolite-repop-samples.ts`), so the `Detector-change-approved-by-owner` trailer does not apply to it. The change would tighten
the judgement, not loosen it. It stays a report because the companion run is the evidence of plan 32-14, whose
staging module says it does not change after the rules' commit and whose rules file is frozen from its first run by
its own header.) Suggested follow-up for the owner: classify by the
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
  were written by this fix pass; no reviewer model has agreed to them yet. (Superseded: agreed in the fix review, see "Fix review rounds 2 and 3".) Both quote PROJECT.md "World snapshot
  version 6: the one v2.5 field set, pristine-omit hashing" as the reason.
- The fixes themselves have not had a narrow re-review.

## Noticed, not changed

- Stale line references in comments that predate this pass: `tests/guards/dead-mode-gates.test.ts:118` and `:125`
  (`departure.ts:1013/:1313`, `combat/step.ts:1518-1519`), `tests/measure/ejection-staging.ts:421`
  (`departure.ts:809-830`), `tests/measure/ejection-soak-rules.ts:209` (`departure.ts:758-778`, now 759-779; the
  frozen rules file).
- The cargo-pod owner residual of EX-10 (above).

## Second pass (fix review of 2026-12-21)

The fix review (Opus, Fable, Codex, SubQ, DeepSeek) of the commits above returned EX-01 and EX-05 as incomplete,
two FIDELITY rows with wrong reasons, and five small items. Base `7f5495b3`; head `08517b37`. Worktree
`/home/opencode/git/wegolite/.claude/worktrees/agent-a13f007514860873d`, branch
`worktree-agent-a13f007514860873d`.

### EX-01: the first fix wrote a leader the codecs refuse

**Verdict:** fixed again, with option (b). **Commit:** 7f1f59db.
**Evidence:** the first pass set `record.leader = NO_ENTITY`. `sanitizeGroups`, the snapshot parser and the hash
accept a group leader of a dynamic id only, so the cleared record was dropped at the next sanitise or restore, and
with it the rest of the pack's member order.
**Choice:** (a) would keep the write and widen `GroupRecord.leader` to `NO_ENTITY` in the sanitiser, the parser and
the hash: a new persisted value of a v6 field and three validators to change. (b) persists nothing new: the record
keeps the stored leader, and the view reads a live stored leader that is not a member of the group as none
(`groupLeader` and `groupRecordLeader`, `src/sim/world/view-impl.ts`). In Wegolite membership is `Entity.groupId`,
so "a live leader that is not a member" is exactly Oolite's leader that `removeShip:` cleared
(`OOShipGroup.m:277-278`, reached from `setGroup:nil`, `ShipEntity.m:5979-5980`). (b) is the smaller change and the
more faithful one, because it holds for any path that takes a leader out of its group, not only `abandonShip`.
A dead or retired leader keeps its old reading (weak reference, none in `groupLeader`, the stored id in
`groupRecordLeader`). `leaveGroupLed` and its call are gone.
**Docs:** E-301 point (3) and the Wegolite cell (`view-impl.ts:1002`), E-448 ("whose record keeps it as leader, read
as none once it is out of the group"), the `abandon.ts` header step 7, the `view.ts` docs, and the
`group-members.ts` doc and Residuals bullet.
**Test:** `tests/sim/world/abandon.test.ts`: the trader leads a pack; it abandons under a real hit, then the world
crosses `stepWorld`, `hashWorld` and a snapshot text round trip (`snapshotWorld`, `parseWorldSnapshot`,
`restoreWorld`), and only then a follower runs `configurationAppointGroupLeader` on the restored world; the record
becomes `{id: <trader>, leader: <second follower>, memberOrder: [<second>, <first>]}`, the second follower being
the one with a hyperspace motor. It fails on the first pass's code (`expected [] to
deeply equal [{ id: 101, leader: 104, … }]`: the record was dropped) and on the code before it (the leader stays
101). `tests/sim/world/view.test.ts` gains a case for a live leader that left its group (both reads) and the
`groupLeader is total` property gains memberships in its oracle; three existing fixtures whose leaders were not
members were made members.

### EX-05: the release of queued escorts did not outlive the hulk

**Verdict:** fixed again. **Commit:** 5b444367.
**Evidence:** the first pass inferred the release at launch time from a live hulk (`motherOf`). If the hulk was
destroyed before the escorts left, the dead-mother path ran and the first escort founded a group of its own, where
Oolite had released them all at the abandonment (`ShipEntity.m:11609-11624`).
**Fix:** `abandonShip` calls `releaseQueuedEscorts` (`src/sim/world/abandon.ts`): when the abandoning ship founded a
group of her own escorts (a record of her id without `addedAsGroup`, she not an escort herself), every queued
`traffic` entry naming her as its group takes the nil group. `releaseTraffic` launches such an entry with no group
and no owner and founds none. No field is added: the entry's existing `group` widens to `NO_ENTITY` in the
sanitiser, the snapshot parser and the hash token (`.0`), inside snapshot version 6. The first pass's `motherOf` and
hulk check are gone; `liveMotherOf` is back to its earlier form.
**Tests:** `tests/sim/world/population/repop-station.test.ts`: the queued-escort case now abandons through a real
laser hit (`resolveShots`, `shouldAbandon`, `abandonShip`) instead of a hand-built hulk; a new case destroys the hulk
and round-trips the world through its snapshot text before the remaining escorts launch through the step. Before the
fix the new case failed (`groupId: 135`, a founded group); the live-hulk case passes on both. A codec case in
`tests/sim/world/snapshot-codec.test.ts` prints the nil group (`pend:traffic.3.17.1.0`), sanitises it with no repair
and round-trips it with an equal hash.
**Docs:** E-448 names the queued release; the `abandon.ts` (E-447..E-450, E-457) and `station-launch.ts`
(E-375, E-376, E-384, E-395) references and the two comment references in `tests/measure/ejection-staging.ts` follow the
moved lines.
**Bound kept:** an escort queued with no group because the world was at `MAX_WORLD_GROUPS` when its mother was
queued is not linked to her and is not released; unchanged from before Phase 32.

### E-456: the relaunched capsule's energy

**Verdict:** row corrected. **Commit:** de650dd2.
The reason no longer says the save holds the player's hold: format 7 saves a docked state only and holds no pod
(`src/persistence/save.ts`). The energy would need a field of the hold entry (`HoldPod`,
`src/sim/economy/cargo.ts`), hashed and snapshotted on an NPC's hold (`Entity.holdScooped`, its hash segment in
`src/sim/world/serialize.ts`, `HoldPodSnapshot` in `src/sim/world/snapshot.ts`) and hashed on the player's in-flight
hold (`PlayerCombatState.hold`, `src/sim/combat/state.ts`). The 12.5 s convergence now carries its condition (no hit
on the capsule in between).

### E-457: a ship that abandons during its station launch

**Verdict:** row kept and corrected; not made faithful. **Commit:** 2798e8f8.
The thrust is now "halved and capped at 5" (`ShipEntity.m:11601-11603`; `hulkThrust`, `src/sim/world/drift.ts`).
**Could the hulk keep `launchEndTick` without a new field?** Only by keeping its AI component, which holds the launch
end (`src/sim/ai/priority/state.ts`). Every reader in `src/sim/` that tests `ai !== null` or `ai === null` (59 sites
in 23 files: the think loop, AI event delivery, the launch-end think and start-up events of
`src/sim/world/departure.ts:770-776`, the view) would then treat the hulk as a ship with an AI and need a hulk
exception, against Oolite's `nullAI.plist` switch (`ShipEntity.m:11597`) that the removal models. A launch end
anywhere else is a new entity field. The reason now says so. No code changed.

### Companion ejection run (once, after the code fixes)

`wegolite-remote-run.sh run --rm test npx vitest run --config vitest.measure.config.ts
tests/measure/ejection-staging.measure.ts tests/measure/ejection-soak.measure.ts`, snapshot 08517b37: **exit 0**,
7 passed, 4 skipped, 460 s (Dizaoner 385 s, Lave 73 s). Rules and staging unchanged.

| Floor | Needed | Got |
|---|---|---|
| hit-triggered abandonments | 8 | 9 (Dizaoner 3, Lave 6) |
| placed capsule retired `docked` | 1 | 1 (Lave 134, docked at 49,462) |
| placed capsule retired `landed` | 1 | 1 (Lave 137, landed at 30,949) |
| trader mother | 1 | 2 |
| survival hulk alive at the window | 1 | 2 |
| self-destruct fully observed (reading, floor not applied) | - | 6 |

R1 to R8 breaches none, cohort faults none, handlerless hulks none, debris-gate refusals 0, both runs of each world
equal. The floors equal the 32-14 rerun's. The final hashes moved from that rerun (snapshot 49f590b2: Dizaoner
`7283d19e` to `4e2df370`, Lave `03733180` to `237aad37`), and so did some capsule ends (Dizaoner 239 scooped at 15,381
instead of 19,077; Lave 137 landed at 30,949 instead of 30,557; Lave's later capsules have other ids). These hashes are
readings of the measure run, pinned nowhere (`rg` finds neither old value outside `.planning/`). Between the two
snapshots lie the first pass's behaviour fixes, among them EX-02 (the tractor matches a pod's whole velocity), which
changes when towed capsules are scooped. How much of the move each pass caused was not measured, because the run
was to be made once.

### LOW items

- **IN-02** (ca560609): `src/app/probe.ts` and `src/sim/ai/test-spawn.ts` now say the batch check covers the debris
  gate only; a later refusal (a pose outside the domain, a spent id range) keeps the capsules spawned before it.
- **E-147** (c04c91bd): the Wegolite cell points at the push gate, `player.mode === "inFlight"` in `debrisContext`
  (`src/sim/combat/step.ts:1376`), instead of `:1282`.
- **EX-07** (this commit): the reason above is corrected; the verdict "report only" stands.
- **EX-10 residual** (08517b37): `.planning/todos/pending/2026-12-21-cargo-pod-owner-during-and-after-a-tow.md`.
- **Reviewer status of E-456 and E-457** (in de650dd2 and 2798e8f8): each row now names the five reviewers of the
  Phase 32 fix review of 2026-12-21 for the parts they agreed to and marks the rewritten parts as not yet reviewed.
- **Prettier** (9f265da7): the column padding of the four FIDELITY rows this pass lengthened.

### Checks

Local (this worktree, Docker):

| Check | Result |
|---|---|
| EX-01 test on the first pass's code and on the code before it | failed as stated above |
| `tests/sim` and `tests/guards` after EX-01 | exit 0, 366 files, 11148 passed |
| EX-05 destroyed-hulk test on HEAD's `abandon.ts` and `station-launch.ts` | failed (`groupId: 135`) |
| population, station-launch, abandon, snapshot-codec, sanitize, `tests/contract`, `tests/guards` after EX-05 | exit 0, 84 files, 2970 passed, 2 skipped |
| `tests/contract` after every FIDELITY change | exit 0, 100 passed, 1 skipped |
| `tests/contract` with `OOLITE_SRC` (`git archive 7437f22 src Resources`, read-only) | exit 0, 101 passed |
| `docker compose run --rm typecheck` (final) | exit 0 |
| Prettier and ESLint on every changed file | exit 0 |

Remote (snapshot 08517b37, the committed HEAD before this report, so the runs used the remote test machine):

| Check | Exit | Result |
|---|---|---|
| `run --rm test` (full suite) | 0 | 602 files passed, 1 skipped; 19606 tests passed, 184 skipped; 651 s |
| `run --rm lint` | 0 | ESLint clean, Prettier clean; 74 s |
| `run --rm verify` | 0 | unit 19606 passed, e2e smoke 33 passed; 900 s |
| `run --rm test npm run test:acceptance` | 0 | 21 passed; 20 seeds stuck 0, frozen 0, hull crossings 0, hash failures 0; arrivals 40/40/40; 92 s |
| `run --rm test npm run test:acceptance:collisions` | 0 | 21 passed; no flyer deaths; same totals; 96 s |
| `run --rm test npm run test:acceptance:traffic` | 0 | 21 passed; R1..R8 and player 0 on all 20 seeds; witchpoint arrivals 12, station traffic launches 35, planet launches 41, ships destroyed 17 (as in the first pass); 1970 s |
| companion ejection run | 0 | see above |

### Re-pins

None. No twin hash, combat golden or debris golden moved: the full suite passed on the remote with every pin
unchanged. The inert-world pin, the acceptance thresholds and the detectors were not touched. The companion run's
final hashes moved, but they are pinned nowhere (see above).

### Not yet reviewed

- The EX-01 fix (option b) and the EX-05 fix, with their tests and the E-301 and E-448 wording.
- The rewritten reason and convergence condition of E-456, and the rewritten thrust and reason of E-457.
- The IN-02 doc, the E-147 reference, the corrected EX-07 reason and the cargo-pod todo.

---

_Fixed: 2026-12-21_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 2_

## Fix review rounds 2 and 3 (2026-12-21)

Round 2 reviewed the second pass (`git diff 7f5495b3 43a8ecf5`). Opus, Fable, SubQ and DeepSeek returned
NON-BLOCKING; Fable and Opus measured the new EX-01 test failing on both earlier versions and the EX-05
destroyed-hulk test failing on the first pass. Codex objected (HIGH on E-448's succession wording; MEDIUM on
`setPrimaryRole`'s raw leader read, on the unbounded abandonment search in `repop-station.test.ts`, and on earlier v6
snapshots with a released escort's positive group). Commit be4ada68 fixed:

- `setPrimaryRole` (`src/sim/world/control-impl.ts`) accepts only a leader that is still a member of the actor's group,
  as `WorldView.groupLeader` reads it; a new case in `tests/sim/world/control.test.ts` fails on the old guard.
- E-448 and the `abandon.ts` header: succession only for a ship that led its group, with Oolite's escort-group
  exception (`ShipEntity.m:5978`); E-301 point (3), E-450's fall-through reference, E-457's cost argument; the leader
  and released-escort comments; the capsule hook's batch doc; a bounded search in `repop-station.test.ts`; the EX-07
  reason above (the frozen-harness guard also pins the Oolite comparison's thresholds and samples).

Disposed, not fixed: the earlier-v6-snapshot point. World snapshots have no production caller outside
`src/sim/world/snapshot.ts`, save format 7 is docked-only, and the project is pre-release; Codex and SubQ agreed in
round 3.

Remote checks at be4ada68, all exit 0: `verify` (19,607 unit tests, 33 e2e), `lint`, `test:acceptance`,
`test:acceptance:traffic` (1,953 s). No re-pin.

Round 3 (Codex, SubQ) on be4ada68: NON-BLOCKING, G3 agreed by both; Codex's two LOW points on E-301 (a stale
`requests.ts` reference and "out of reach" before its counter-examples) were fixed with the reviewer records of E-456
and E-457.
