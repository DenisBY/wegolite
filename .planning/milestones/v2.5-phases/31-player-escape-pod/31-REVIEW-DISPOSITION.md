---
phase: 31
review: 31-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "The pod keeps the ship's 72.7 m hull radius in the proximity pass's alert lookup, which contradicts FIDELITY E-443"
  - id: IN-01
    severity: info
    disposition: fixed
    title: "E-437 calls the double press faithful, but Wegolite also disarms it on pause, blur and context changes"
  - id: IN-02
    severity: info
    disposition: fixed
    title: "The rescue cuts the explosion one tick before its end; D-01 says when the explosion has faded"
  - id: IN-03
    severity: info
    disposition: fixed
    title: "requireStepDt names stepFlight when it throws from stepSim's pod block"
  - id: IN-04
    severity: info
    disposition: fixed
    title: "updateIdentTarget takes dt and podStartPosition as two independent optional parameters"
  - id: IN-05
    severity: info
    disposition: fixed
    title: "FIDELITY E-404 was amended in this phase, but its Wegolite cell still points to event-router.ts:523"
  - id: IN-06
    severity: info
    disposition: fixed
    title: "probe.hud.elements reports [\"message\"] while docked after a rescue"
  - id: IN-07
    severity: info
    disposition: fixed
    title: "The CHANGELOG leaves out effects the player can see"
  - id: EX-01
    severity: warning
    disposition: fixed
    title: "A cargo pod in tow at the eject stays TRACTORED for the whole ride"
  - id: EX-02
    severity: info
    disposition: fixed
    title: "The abandoned ship takes a heat/cooling step on its spawn tick E"
  - id: EX-03
    severity: info
    disposition: fixed
    title: "A repeated refused eject can show nothing"
  - id: EX-04
    severity: info
    disposition: fixed
    title: "The doppelganger's spawn roll is omitted but E-438 calls it faithful"
  - id: R2-01
    severity: warning
    disposition: fixed
    title: "The relaunch HUD poll in the escape-pod e2e spec passes while still docked"
  - id: R2-02
    severity: info
    disposition: fixed
    title: "The rescue line always says the hold cargo was lost, though a pod scooped during the ride survives"
  - id: R2-03
    severity: info
    disposition: fixed
    title: "The dust's sunlit test and the stellar contact still use the Cobra's radius in the pod"
  - id: R2-04
    severity: info
    disposition: fixed
    title: "Stale FIDELITY pointers after the fix round"
  - id: R3-01
    severity: info
    disposition: fixed
    title: "The relaunch poll does not check that the HUD canvas is shown"
  - id: R3-02
    severity: info
    disposition: fixed
    title: "Seven FIDELITY Wegolite pointers cite unrelated lines (wrong before Phase 31)"
open: 0
total: 18
recorded: 2026-12-19T07:00:00.000Z
---

# Phase 31: Code Review Disposition

**Round 1.** The gsd-code-reviewer (Opus) wrote `31-REVIEW.md`: 1 warning and 7 info. The external reviewers added four findings: Codex gpt-6.2-sol, Fable and SubQ, with DeepSeek CLEAN. They are recorded in `.review-diagnostics/20261219-code-review/external-findings.md`. A gsd-code-fixer fixed all twelve (`31-REVIEW-FIX.md`, round 1).

**Round 2** was a narrow review of the fix diff `39a20a2b..9d41aa80` by Opus, Codex, DeepSeek and SubQ. It found four more issues and none blocking; all are fixed (`31-REVIEW-FIX.md`, Round 2).

**Round 3** reviewed the round-2 fix diff `4c9df227..0ba835ff` (Codex, DeepSeek, SubQ). It found nothing blocking. The orchestrator fixed both of its issues, which touched a test and docs only, in `f1bad34e`. The review loop ends there.

| Finding | Disposition | Commit | Note |
|---|---|---|---|
| WR-01 | fixed | `74d97325`, `6a1caa7f` | `playerCollisionRadius(mode)` in `src/sim/npc/stats.ts` is the one source of the player's size for the NPC view, the proximity pass and the tractor range: 5.9 m in the pod. The flight-mode gate guard pins the new file. |
| IN-01 | fixed | `4674a65c` | E-437 lists what disarms the double press (pause, context change, focus loss) and records it as a divergence. |
| IN-02 | fixed | `13a68be1` | Wording only: the rescue docks on the last tick of the fade, with under 1 % of the alpha left; timing unchanged. |
| IN-03 | fixed | `0457c58f` | `requireStepDt(dt, caller)` names `stepFlight` or `stepSim`. |
| IN-04 | fixed | `ff7d0d66` | `dt` and the start position travel together as one `PodTickFacts` value. |
| IN-05 | fixed | `bbaf9f87`, `9d41aa80` | E-404 points at the docking autosave line; 45 pointers the fixes shifted were remapped. |
| IN-06 | fixed | `1464657b` | While the HUD canvas is hidden, `hud.elements` reports every element, as after any docking. The weakened e2e poll is R2-01 and R3-01. |
| IN-07 | fixed | `20af6ea9` | The CHANGELOG names the explosion and pickup timing, the legal-status reset, the refusal lines, the pause and the scoop of a pod already in tow. |
| EX-01 | fixed | `e40b7afd` | As in Oolite (`ShipEntity.m:3729-3803`), a pod in tow at the eject keeps being pulled, is let go past the capsule's reach, and is scooped if it comes in reach. The pod starts no new tow, because the player has no collider in the pod. |
| EX-02 | fixed | `40c133fc` | The abandoned ship gets no heat step on its spawn tick. Oolite's frame copies its entity list before the player's update (`Universe.m:6432-6440`). |
| EX-03 | fixed | `4de7523a` | The refusal clears the repeat filter first, as Oolite's jump refusals do, so a second refused double press shows the line again. E-434 updated. |
| EX-04 | fixed | `73ad0b68` | E-438 records the missing roll as a divergence (pointing to E-430); the `"rescue"` purpose doc no longer lists the roll. |
| R2-01 | fixed | `55418991` | The relaunch poll waits for `mode: "inFlight"` with the full element set. Shown to fail on a deliberately broken draw (temporary local commit, not on the branch). |
| R2-02 | fixed | `c8b528b1` | `escapePodLaunched` carries `holdCargoLost`. The line is "Rescued after N. Escape pod and hold cargo lost." only when the eject emptied a non-empty hold, and "Rescued after N. Escape pod lost." otherwise. E-433 and the PROJECT.md row quoting the line were updated. Not saved; no pin moved. |
| R2-03 | fixed | `5e308a8e` | The dust's `playerSunlit` and `stellarContacts` read `playerCollisionRadius(mode)` (Oolite's `collision_radius` after `setMesh:`). Nothing changes without an eject. |
| R2-04 | fixed | `0ba835ff` | E-151, E-370 and E-69 named; E-53, E-54 and E-365 found on blank lines; nine `event-router.ts` pointers moved by R2-02. |
| R3-01 | fixed | `f1bad34e` | Codex: the poll also requires `#hud` to be shown, so a canvas left hidden in flight cannot pass on the hidden-canvas list. |
| R3-02 | fixed | `f1bad34e` | Codex, DeepSeek and SubQ: E-95, E-151, E-173 (both rows), E-360, E-310 and E-311 now cite the code they describe. These pointers were wrong before Phase 31 and had only been shifted since. |

## Evidence

- **Round 1** (snapshot `9d41aa80`, remote, all exit 0): full unit suite, 564 files / 18,697 tests; `verify`; `test:acceptance` 21/21; `test:acceptance:collisions` 21/21; `test:acceptance:traffic` 21/21 (20 seeds, 0 violations); escape-pod e2e 3/3. FIDELITY contract against pinned Oolite `7437f22`: 24/24.
- **Round 2** (snapshot `0ba835ff`, remote, all exit 0): full unit suite, 564 files / 18,701 tests; `verify`; escape-pod e2e 3/3; `test:acceptance:collisions` 21/21. Contract with `OOLITE_SRC`: 82/82.
- **Round 3** (`f1bad34e`): lint exit 0; the contract with `OOLITE_SRC` 82/82 (local Docker); escape-pod e2e 3/3 (remote). No `src` changed after `0ba835ff`.
