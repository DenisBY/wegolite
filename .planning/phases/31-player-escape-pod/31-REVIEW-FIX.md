---
phase: 31-player-escape-pod
fixed_at: 2026-12-19T05:03:36Z
review_path: .planning/phases/31-player-escape-pod/31-REVIEW.md
external_findings_path: .planning/phases/31-player-escape-pod/.review-diagnostics/20261219-code-review/external-findings.md
iteration: 1
findings_in_scope: 12
fixed: 12
skipped: 0
status: all_fixed
---

# Phase 31: Code Review Fix Report

**Fixed at:** 2026-12-19
**Source review:** `31-REVIEW.md` (WR-01, IN-01 to IN-07) and the external findings EX-01 to EX-04 (Codex, Fable, SubQ; `.review-diagnostics/20261219-code-review/external-findings.md`, untracked)
**Iteration:** 1
**Scope:** all (`--all`): the warning, every info item and the four external findings

**Summary:**

- Findings in scope: 12
- Fixed: 12 (WR-01 and EX-01 to EX-03 change behaviour; the rest are records, wording, a type and a diagnostic)
- Skipped: 0

Every finding was checked against the code and against Oolite at 7437f22 before the fix. Each fix is its own commit; WR-01 and IN-05 have a follow-up commit each.

## Fixed Issues

| Finding | Status | Commit(s) | Note |
| ------- | ------ | --------- | ---- |
| WR-01 | fixed | `74d97325`, `6a1caa7f` | The proximity pass now gives the pod the capsule's radius |
| EX-01 | fixed: requires human verification | `e40b7afd` | A pod in tow at the eject is still pulled, scooped or let go (Oolite's behaviour) |
| EX-02 | fixed | `40c133fc` | The abandoned ship takes no heat step on its spawn tick |
| EX-03 | fixed | `4de7523a` | A second refused double press prints its line again |
| EX-04 | fixed | `73ad0b68` | E-438 records the missing roll; the `"rescue"` purpose doc no longer lists it |
| IN-01 | fixed | `4674a65c` | E-437 names the disarming breaks and records them as a divergence |
| IN-02 | fixed | `13a68be1` | Wording: the rescue docks on the last tick of the fade |
| IN-03 | fixed | `0457c58f` | The dt check names its caller |
| IN-04 | fixed | `ff7d0d66` | `dt` and the start position travel as one `PodTickFacts` |
| IN-05 | fixed | `bbaf9f87`, `9d41aa80` | E-404 points at the autosave; the other moved pointers are refreshed |
| IN-06 | fixed: requires human verification | `1464657b` | A hidden HUD reports every element again |
| IN-07 | fixed | `20af6ea9` | The CHANGELOG entries say what the player sees |

### WR-01: the pod kept the 72.7 m hull radius in the proximity pass

**Files modified:** `src/sim/npc/stats.ts`, `src/sim/npc/proximity.ts`, `src/sim/world/view-impl.ts`, `tests/sim/npc/proximity.test.ts`, `tests/guards/dead-mode-gates.test.ts`
**Commits:** `74d97325`, `6a1caa7f`
**Verified:** the finding is right. The pass clears every alert before it tests a pair, and in the pod no pair with the player is chained, so the alert lookup's `PLAYER_ID` case (the reviewer's scenario) cannot be reached in the pod. The radius can still be observed elsewhere. The player's body also goes into the collision chains, and Oolite's z walk starts at the head of the list whatever its filter (`Universe.m:6738-6775`, transliterated in `collision-chain.ts`). A pod at the head of the list therefore opens the first chain with its own extent. With the hull's 72.7 m that extent could chain two ships that the capsule's 5.9 m does not reach; Oolite uses the capsule's radius after `setMesh:` (`OOEntityWithDrawable.m:53`).
**Applied fix:** a new `playerCollisionRadius(mode)` in `npc/stats.ts` is the one source of the player's size for the NPCs. `stepView`, the proximity body and (in EX-01) the tractor's range all read it. The new test puts the pod at the head of the z list, far up Wegolite's z (the lists sort on Oolite's z, Wegolite's -z). It has two cases. A pair whose own extents overlap is alerted, the control. A pair that only the hull's extent would bridge is not alerted. The second case fails on the old code: it was run against a temporarily reverted `proximity.ts`. The flight-mode gate guard pins `npc/stats.ts`, a new file that compares a mode literal. The pin carries a review: every mode other than the pod keeps the Cobra's size.

### EX-01: a pod in tow at the eject stayed TRACTORED for the whole ride

**Files modified:** `src/sim/sim.ts`, `src/sim/world/step.ts`, `tests/sim/combat/tractor.test.ts`
**Commit:** `e40b7afd`
**Verified against Oolite 7437f22:**

- `launchEscapeCapsule` removes only `EQ_ESCAPE_POD` and empties the hold (`PlayerEntity.m:5899-5910`), so `hasScoop` still holds, and `dialFuelScoopStatus` is OKAY (`PlayerEntity.m:4437-4450`).
- The towed pod's own `behaviour_tractored:` runs on in the escape sequence (`ShipEntity.m:3729-3803`). In reach of the scoop it calls `[hauler scoopUp:self]`. Past `hauler->collision_radius + collision_radius + 250` it is let go, and after `setMesh:` the hauler's radius is the capsule's (`OOEntityWithDrawable.m:53`).
- The tractor point (`tractor_position`) is not changed by `setMesh:`.
- No new tow can start, because the pod has no collider.

The faithful behaviour can be reached cleanly, so it was preferred over releasing the tow at the eject. No FIDELITY row is needed.
**Applied fix:** `npcStepFactsFor` keeps `playerScoop` while the pod rides. `towPodToPlayer` measures the range with `playerCollisionRadius(state.mode)`. The regression tests eject with a pod in tow, and the scoop's position after the eject comes from a twin run. They check three cases:

1. A pod in reach of the scoop is scooped into the hold that the eject emptied: three pods before the eject, then `[food 1]`.
2. A pod 10 m past the capsule's reach, and 56.8 m inside the Cobra's, is let go.
3. The control: in flight, the same distance stays in tow.

Cases 1 and 2 fail on the old code.
**Human check:** a scooped pod now reaches the hold during the ride, and it arrives at the station through the ordinary docked unload. The CHANGELOG names this.

### EX-02: the abandoned ship took a heat step on its spawn tick E

**Files modified:** `src/sim/combat/heat.ts`, `src/sim/combat/step.ts`, `tests/sim/world/doppelganger.test.ts`
**Commit:** `40c133fc`
**Verified against Oolite 7437f22:** `Universe.m:6432-6440` copies the entity list before any update runs, and the doppelganger is added inside the player's update (`PlayerEntity.m:5843`), so its first `update:`, the temperature block with it, comes on the next frame.
**Applied fix:** `stepShipHeat` takes a `held` id and leaves that ship out. `resolveShotHits` passes the abandoned ship on its spawn tick through `abandonedOnItsSpawnTick`, the same `spawnTick === player.tick` test that the drift hold uses. The recharge and the weapon cooling need no hold, because they are no-ops for a fresh ship: its energy is full and its weapons are cold. The new test ejects through `stepSim` with the cabin at 137 degrees. The abandoned ship is at 137 at the end of tick E and cooler at the end of E+1. The old code fails the test.

### EX-03: a repeated refused eject could show nothing

**Files modified:** `src/app/session/event-router.ts`, `tests/app/session/event-router-eject.test.ts`, `FIDELITY.md` (E-434)
**Commit:** `4de7523a`
**Verified:** the line shows for 4 s, and the queue drops an identical text for 6 s (`Universe.m:6340-6355`). Precedent: Oolite's own refusals of a player action call `clearPreviousMessage` (the jump refusals, `PlayerEntity.m:6584-6586`), and so do Wegolite's hyperspace refusals.
**Applied fix:** the `ejectRefused` arm clears the last message before it enqueues the line. E-434 records this. The test shows the first line, then nothing at 5 s, then the line again after a second double press. It fails on the old code.

### EX-04: E-438 called the roll's line range faithful

**Files modified:** `FIDELITY.md` (E-438), `src/sim/rng.ts`
**Commit:** `73ad0b68`
**Verified:** `PlayerEntity.m:5840` rolls the doppelganger. E-430 already records that Wegolite draws no roll, while E-438, whose range covers `:5833-5844`, still said `faithful`.
**Applied fix:** E-438's Fidelity cell is now a divergence limited to the roll. It points to E-430 and quotes the Phase 31 decision. The `"rescue"` purpose doc names `rescueClockDelta` as the only consumer.

### IN-01: E-437 called the double press faithful

**Files modified:** `FIDELITY.md` (E-437)
**Commit:** `4674a65c`
**Verified:** `escapePodKey_pressed` never times out (`PlayerEntityControls.m:1443-1462`). Wegolite clears `ejectDeadline` in `clearAll`, `setContext` and `setPaused(true)`. Focus loss reaches them: `focusLost` pauses, or clears the input when pause-on-focus-loss is off, and a pointer-lock or fullscreen change clears the input.
**Applied fix:** the Mechanic cell names these breaks. The Fidelity cell is a divergence that covers only the breaks, under the PROJECT.md decision "Filter station input by mode and screen context, not by a global key handler", which already drops queued input on a pause and on a context change. In unbroken flight a late second press still only disarms, as in Oolite.

### IN-02: "docks when it has faded"

**Files modified:** `FIDELITY.md` (E-430), `src/sim/player/escape-pod.ts`, `tests/contract/escape-explosion-tail.test.ts`, `tests/app/session/escape-pod-explosion.test.ts`
**Commit:** `13a68be1`
**Applied fix:** the wording now says that the rescue docks on the last tick of the fade, with under 1 % of the cloud's alpha left. The timing is not changed: a 181-tick tail would move the cadence and its goldens to remove an effect that nobody can see.

### IN-03: `requireStepDt` named `stepFlight` when it threw from the pod block

**Files modified:** `src/sim/flight/step.ts`, `src/sim/sim.ts`, `tests/sim/escape-pod.test.ts`
**Commit:** `0457c58f`
**Applied fix:** `requireStepDt(dt, caller: "stepFlight" | "stepSim")`. The pod block passes `"stepSim"`, and the eject's bad-dt test asserts `stepSim` in the message.

### IN-04: `dt` and `podStartPosition` were two independent optional parameters

**Files modified:** `src/sim/combat/ident.ts`, `src/sim/combat/step.ts`, `src/sim/sim.ts`
**Commit:** `ff7d0d66`
**Applied fix:** one optional `PodTickFacts { dt, startPosition }`. `stepSim` builds it in the pod block, `resolveShots` passes it on, and `updateIdentTarget` reads it. The compiler now refuses one value without the other. Behaviour is unchanged, and the ident and pod suites pass.

### IN-05: E-404 pointed at a stale line

**Files modified:** `FIDELITY.md`
**Commits:** `bbaf9f87` (E-404 to `event-router.ts:589`, the docking autosave), `9d41aa80`
**Applied fix:** `9d41aa80` refreshes the 45 Wegolite cells whose lines these fixes moved, in eleven files (the commit message says ten). Each cell was mapped from `39a20a2b` to HEAD through the diff hunks, and in every case the mapped line holds the same text as the cited one. No cited line was itself edited.

### IN-06: `probe.hud.elements` read `["message"]` while docked after the rescue

**Files modified:** `src/render/hud/hud.ts`, `tests/hud/messages-only.test.ts`
**Commit:** `1464657b`
**Decision:** the probe should behave as after any other docking, which is how it behaved before the phase. While the HUD canvas is hidden (docked or dead) no draw runs, and the `elements` getter reads `HUD_ELEMENTS`. A shown canvas still reports its last draw, which matches its pixels.
**Applied fix:** the getter reads `canvas.hidden`, the HUD's own canvas that the render driver hides. The test checks `["message"]` after the ride's draw, then `HUD_ELEMENTS` once the canvas is hidden, and fails on the old code.
**Human check:** the e2e spec's final "next launch draws the full HUD" poll now also passes while docked, so it no longer proves that a launch draw ran.

### IN-07: the CHANGELOG left out visible effects

**Files modified:** `CHANGELOG.md`
**Commit:** `20af6ea9`
**Applied fix:** the entries under `[Unreleased]` now describe the ride as the player sees it: the explosion ten seconds after the eject, and the pickup a second and a half later as it fades. They also add the legal status wiped by the eject (a fugitive arrives clean), the two refusal lines, that the ride can be paused, and that a pod already in the tractor beam may still be scooped (EX-01).

## Verification

The fixes were made and committed in the harness worktree that the orchestrator created (`worktree-agent-a85297187b2a98378`, from `39a20a2b`). No nested review-fix worktree was made, so there was no recovery sentinel either. Local checks ran in that worktree, in Docker:

- typecheck: clean.
- lint (eslint and prettier): clean.
- Targeted Vitest files for each fix.
- The 31 test files that mention the pod: 2,585 tests.
- `tests/guards`, `tests/sim/npc`, `tests/sim/world` and the pod suites: 6,654 tests. These found the guard pin, which was fixed in `6a1caa7f`.
- The FIDELITY contract against the pinned tree (`OOLITE_SRC`, 7437f22 archive): 24 of 24.

Each new test was also run against the reverted source and failed there.

The full suite and the gates ran on the remote test machine through `wegolite-remote-run.sh`, which syncs the committed HEAD:

| Command (`wegolite-remote-run.sh ...`) | Snapshot | Exit | Elapsed | Result |
| -------------------------------------- | -------- | ---- | ------- | ------ |
| `run --rm test` (full Vitest) | `9d41aa80` | 0 | 630 s | 564 files passed, 1 skipped; 18,697 tests passed, 176 skipped; second project 348 of 348 |
| `run --rm verify` (`src/app` and `src/render` changed) | `9d41aa80` | 0 | 870 s | lint, typecheck, content drift, the same unit counts, build, e2e smoke 33 of 33 |
| `run --rm test npm run test:acceptance` (20-seed NPC run) | `9d41aa80` | 0 | 91 s | 21 of 21; over 20 epochs stuck, frozen, frustration, stationSphere, unexcused hull crossings, repairs, aiFaulted, aiDropped and hashFailures are all 0; min hull clearance 41.4 m |
| `run --rm test npm run test:acceptance:collisions` | `9d41aa80` | 0 | 94 s | 21 of 21; the same counters are 0 over 20 epochs and no flyer died |
| `run --rm test npm run test:acceptance:traffic` | `9d41aa80` | 0 | 1,936 s | 21 of 21; 20 seeds, 0 violations (R1 to R8 and player) |
| `run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/escape-pod.spec.ts"` | `9d41aa80` | 0 | 72 s | 3 of 3 |

No twin hash or golden was re-pinned.

---

_Fixed: 2026-12-19_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
