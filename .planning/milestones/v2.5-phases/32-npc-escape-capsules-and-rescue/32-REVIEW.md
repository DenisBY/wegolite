---
phase: 32-npc-escape-capsules-and-rescue
reviewed: 2026-12-21T07:25:22Z
depth: standard
files_reviewed: 72
files_reviewed_list:
  - CHANGELOG.md
  - FIDELITY.md
  - src/app/game-session.ts
  - src/app/hints.ts
  - src/app/hud-model.ts
  - src/app/probe.ts
  - src/app/session/context.ts
  - src/app/session/crew-content.ts
  - src/app/session/event-router.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/app/session/sim-driver.ts
  - src/app/session/step-options.ts
  - src/app/session/traffic.ts
  - src/content/schemas/comms.ts
  - src/content/schemas/ship-debris.ts
  - src/render/bodies/collapse.ts
  - src/render/bodies/explosions.ts
  - src/settings/schema.ts
  - src/sim/ai/priority.ts
  - src/sim/ai/priority/conditions-law.ts
  - src/sim/ai/priority/configurations.ts
  - src/sim/ai/priority/flags.ts
  - src/sim/ai/priority/helpers.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/ai/priority/trees.ts
  - src/sim/ai/test-spawn.ts
  - src/sim/ai/types.ts
  - src/sim/combat/collide.ts
  - src/sim/combat/jettison.ts
  - src/sim/combat/kill-credit.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/scoop.ts
  - src/sim/combat/step.ts
  - src/sim/events.ts
  - src/sim/law/bounty.ts
  - src/sim/law/rescue.ts
  - src/sim/npc/escort.ts
  - src/sim/npc/proximity.ts
  - src/sim/npc/stats.ts
  - src/sim/player/profile.ts
  - src/sim/rng.ts
  - src/sim/sim.ts
  - src/sim/world/abandon.ts
  - src/sim/world/capsule.ts
  - src/sim/world/contacts.ts
  - src/sim/world/control-impl.ts
  - src/sim/world/control.ts
  - src/sim/world/crew-character.ts
  - src/sim/world/crew.ts
  - src/sim/world/debris.ts
  - src/sim/world/departure.ts
  - src/sim/world/drift.ts
  - src/sim/world/eject.ts
  - src/sim/world/escort-order.ts
  - src/sim/world/kill.ts
  - src/sim/world/limits.ts
  - src/sim/world/npc-dump.ts
  - src/sim/world/npc-hold.ts
  - src/sim/world/pod-fit.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/step.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/ui/crew-name.ts
  - src/ui/docked.ts
  - src/ui/rescue-report.ts
  - src/ui/station-model.ts
  - tests/measure/ejection-soak-rules.ts
  - tests/measure/ejection-soak.measure.ts
  - tests/measure/ejection-staging.measure.ts
  - tests/measure/ejection-staging.ts
findings:
  critical: 0
  warning: 1
  info: 4
  total: 5
  necessity: 1
status: issues_found
---

# Phase 32: Code Review Report

**Reviewed:** 2026-12-21T07:25:22Z
**Depth:** standard
**Files Reviewed:** 72
**Status:** issues_found

## Summary

I reviewed the diff `43962e54..HEAD` for the 72 listed files at standard depth, and checked it against the
Oolite checkout (pin 7437f22) wherever the code claims to port something. The core of the phase holds up
against the source:

- The abandonment test and hand-off (`abandon.ts`, `combat/step.ts` `postHitReaction`) match
  `takeEnergyDamage:`/`abandonShip`/`launchEscapeCapsule` (ShipEntity.m:11454-11638, 10808-10853). That includes
  the owner-filter placement, the `energy > 0` branch, the `&&` short-circuit before the `ranrot & 3` draw, the
  crew legal-status OR, and the escort release.
- `castInRole`, `basicSetUp` and the expander (`crew-character.ts`) match OOCharacter.m:149-283 and
  OOStringExpander.m:160-335. `OOExpandWithSeed` does not reseed without `kOOExpandReseedRNG`, so the name walk
  really does feed the legal-status and insurance draws.
- `processEscapePods` (PlayerEntityContracts.m:61-145) matches `settleRescuees`, including the draw order of
  `government > (Ranrot() & 7) || …` before the `-alt` choice, the four branches and the amounts.
- `killReward`'s hulk branch matches `killIsCargo` (PlayerEntity.m:6071). `isPolice` is a scan-class test
  (ShipEntity.m:6332), so a police hulk is no police kill.
- The shuttle tree and `configurationSelectShuttleDestination` match oolite-shuttleAI.js:31-99 and
  oolite-priorityai.js:4269-4316. The self-destruct response matches :5579-5589.
- The crew branch of `dumpItem:` (ShipEntity.m:10906-10988) uses eject speed 100 for an NPC capsule, as the
  port does. The orientation and the antiparallel case are also correct.

Targeted container tests pass: `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts
tests/sim/world/eject-capsule.test.ts tests/sim/world/tow-capsule.test.ts tests/sim/law/rescue.test.ts
tests/sim/world/ejection-switch.test.ts` ran 112 tests, all passed.

I found no defect that breaks behaviour. The findings are:

- one maintainability warning: the station-launch crew rule depends on a duplicated private constant and an
  implicit marker, so it can go silently wrong;
- one invariant the comments claim but the code does not guarantee;
- one test-hook contract mismatch;
- one necessity note on branches that stock content cannot reach;
- CHANGELOG omissions.

The decided divergences (E-74, E-320, E-368, E-447 to E-455, the D-06 collapse, the D-13 hint) were not reopened.
The necessity rubric (`necessity-review.md`) was read.

## Narrative Findings (AI reviewer)

## Warnings

### WR-01: The station-launch crew rule depends on a copied private constant and an implicit "escort capacity 0" marker

**File:** `src/sim/world/abandon.ts:157-163`, `src/sim/world/abandon.ts:276-284`
**Issue:** `crewRuleOf` decides how a station launch's crew is cast in two places, and both depend on facts
owned by another module that nothing type-checks across the boundary:

1. `STATION_LAUNCH_TREE` is a second copy of the private literal `"defense-ship"` at
   `src/sim/world/population/spawn.ts:937` (the comment at abandon.ts:158-161 says so). The `TreeId` annotation
   only proves the string is *some* tree id. It does not prove it is the tree `buildStationLaunchShip` writes. If
   spawn.ts renames or splits that tree, every defender falls through to the last branch. That branch casts a
   ship of role `defense_ship` (spawn.ts:967) with `castInRole`'s default, which keeps `basicSetUp`'s values and
   so can give a criminal legal status, from a drawn origin. Defenders' capsules would then pay capture bounties.
   The `police`/125 crew of `StationEntity.m:1345-1346` would be lost, and no type or compile error would show it.
2. The station-patrol rule tells the launched patrol from the populator's by `maxEscorts(ship.ai) === 0`
   against 16 (`PATROL_MAX_ESCORTS`). The in-code comment at :277-279 admits that a change to the populator's
   capacity silently moves every populator patrol onto the launched-patrol rule.

Both are silent couplings in a rule whose output is a payout.
**Fix:** Export the station-launch tree id from `population/spawn.ts`, or define it once in `ai/priority/trees.ts`
next to `LAW_TREE_IDS`, and import it in both places. For the patrol, add a guard test that fails when the two
capacities become equal (e.g. assert `PATROL_MAX_ESCORTS !== 0` and that `stationLaunchSpawn` writes 0), so the
marker cannot drift unnoticed:

```ts
// src/sim/world/population/spawn.ts
export const STATION_LAUNCH_TREE: TreeId = "defense-ship";
// src/sim/world/abandon.ts
import { STATION_LAUNCH_TREE } from "./population/spawn.js";
```

## Info

### IN-01: `postHitReaction` delivers a hit's events inline before a launch that can still be refused

**File:** `src/sim/combat/step.ts:1216-1244`, `src/sim/world/abandon.ts:20-23`, `src/sim/world/abandon.ts:365-376`
**Issue:** The comments promise that "`shouldAbandon` passes only when the launch will be admitted, so a hit that
does not abandon is answered through the queue exactly as without `ejection`". `shouldAbandon` checks only
`debrisAdmitted`. After it passes, `postHitReaction` delivers the victim's queued events and this hit's
`shipAttacked` inline (`deliverQueuedTo`, `deliverAiEventNow`). Only then does `launchCapsule` →
`spawnCapsule` → `spawnEntity` run, and it can still refuse: a full store, a spent id range, or a value outside
the spawn domain, such as an eject point beyond `MAX_ENTITY_MAGNITUDE` for a ship at the world's edge. On that
path `abandonShip` returns `undefined` and the ship stays a crewed ship. Its events were still answered inline and
out of queue order, which breaks the stated invariant. Deterministic and rare, but the claim is stronger than
the code.
**Fix:** Either reword both comments to "passes the debris gate; a later spawn refusal leaves the ship as it was
with its events delivered inline", or check spawnability up front (for example, compute the eject pose in
`shouldAbandon`'s caller and test it against the spawn domain) before any inline delivery.

### IN-02: `spawnTestCapsules` is not all-or-nothing as the hook contract says

**File:** `src/sim/ai/test-spawn.ts:597-634`, `src/app/probe.ts:527-541`
**Issue:** `WegoliteSimTestHook.spawnTestCapsules` documents "It is all or nothing: … a world without room for every
capsule spawns none and returns false". The implementation checks the debris gate for the whole batch up front.
It then spawns one capsule at a time and returns `false` at the first `NO_ENTITY`, leaving the capsules already
spawned in the world (its own doc admits only "when the first capsule is refused … leaves the world untouched").
A later refusal, such as a pose outside the domain 200-380 m further along the nose, gives `false` with a
partial spawn. A spec that branches on the boolean would then see stray capsules.
**Fix:** Validate every pose before spawning anything (the poses are computed up front anyway), or kill the
already-spawned ids on a later refusal. Alternatively, narrow the probe.ts doc to match.

### IN-03: Necessity (impossible-state guard): crew-rule branches that stock content cannot reach

**File:** `src/sim/world/abandon.ts:272-274`, `src/sim/world/abandon.ts:291-293`
**Category:** necessity
**Issue:** Two `crewRuleOf` results cannot occur with the compiled content:

- (a) `defense-ship` → `"hunter"`. `src/sim/ai/priority/flags.ts:248-255` records that every ship of that tree is a
  `police` or `interceptor` Viper of `CLASS_POLICE`, so `police` is always true.
- (b) The `wingman` branch. The only `wingman` role writers are the police tree's escort role (flags.ts:142),
  whose ships take the earlier tree branches, and `escortDefaultRole` (population/spawn.ts:231-233), which only
  picks an AI file while the entity's role stays `primaryRole` (spawn.ts:552). No `CLASS_POLICE` hull in
  `ships-npc.json` has escorts (viper, viper-interceptor and viper-pursuit all list 0).

The code's own comment says branch (b) is one "which no stock path produces (kept from the plan)". Both are faithful
to Oolite's source, and OXPs are out of scope. Info rather than Warning, because new compiled content could
make them reachable.
**Fix:** No change required. If they are kept, add a short guard test that names the content fact each branch
waits for, as the project's tripwire convention does, so the first content that reaches them is noticed.

### IN-04: CHANGELOG omits two user-visible changes of the phase

**File:** `CHANGELOG.md:68-79`, `CHANGELOG.md:95-100`
**Issue:** AGENTS.md requires every user-visible change under `## [Unreleased]`. The phase's entries cover
abandonment, capsule flight, scooping, the docking report, the hint, wreck fragments and the busy-system wrecks.
Two changes are missing:

- the escape capsule's own explosion, the owner's "Collapse" (D-06, `src/render/bodies/collapse.ts`). It is a
  visible look that differs from every other explosion;
- a scooped capsule jettisoned from the hold (or dumped by an NPC) flies off again as an escape capsule with its
  crew (D-10).

Hulks and capsules drawn as cargo on the scanner are arguably covered by "drifting hulk".
**Fix:** Add two lines under `### Added`, e.g. "An escape capsule that is destroyed collapses into a point and
bursts in cold white light." and "A scooped escape capsule you jettison flies off again with its crew."

---

_Reviewed: 2026-12-21T07:25:22Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
