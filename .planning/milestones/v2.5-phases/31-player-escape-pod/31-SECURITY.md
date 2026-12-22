---
phase: "31"
slug: "player-escape-pod"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
block_on: "high"
register_authored_at_plan_time: true
created: "2026-12-19"
---

# Phase 31 — Security

> Threat register, accepted risks and audit trail. The register has 22 threats: T-31-01 to T-31-21, plus T-31-SC, which all eight plans repeat (29 plan rows). The gsd-security-auditor (Opus) audited it at ASVS L1, block_on: high. Phase start is 1d4b84fc. The audited tree is main at 5fe0b8eb (79 commits, merges split, the code-review fixes included); 1acd3d7c changes only 31-VALIDATION.md. Verdict: SECURED, 0 open. By severity: 1 high, 14 medium, 7 low.

## Threat register

| Threat ID | Plan(s) | Category | Component | Severity | Disposition | Mitigation | Status |
|---|---|---|---|---|---|---|---|
| T-31-01 | 01 | Tampering | a deps member removed from the wrong deps type, so a probe refresh silently stops | medium | mitigate | Removed from `SaveControllerDeps` only (src/app/session/save-controller.ts:67-88, e93d4e6e); station-controller.ts:105, hyperspace-controller.ts:96 and event-router.ts:270 keep their own member, wired at game-session.ts:278, :309; `tsc` passes on both configs; station-controller.test.ts:151, :313 and session-order.test.ts:405, :484 | closed |
| T-31-02 | 01 | Denial of service | the docked arm throws on a scene without the shot layer and stops the rest of the dock | low | mitigate | `SystemScene.shots` required by type (src/render/system-scene.ts:174); `ctx.core.scene?.shots.clear()` (event-router.ts:1470); `clear()` guarded by `disposed`; event-router-wreck.test.ts docking and no-scene cases (:395-399) | closed |
| T-31-03 | 02 | Tampering | a second docked setter that bypasses the dock path (pitfall 15) | medium | mitigate | `enterDocked` (src/sim/dock/enter.ts:33-68) is the one setter, called at flight/step.ts:454, dock/step.ts:208, dock/computer.ts:80; guard tests/guards/docked-entry.test.ts (7 tests) and tests/sim/dock-enter.test.ts; planted fault caught by 6 guard tests | closed |
| T-31-04 | 03 | Elevation of privilege | a forged eject command (test hook, replay) ejecting without a pod | medium | mitigate | The command has no payload (src/sim/commands.ts:59); the pod status comes only from `StepOptions.escapePod`, derived from the profile every step (sim-driver.ts:396, outfitting.ts:221-227); undefined counts as none (escape-pod.ts:166-170); escape-pod.test.ts:187-231; planted fault caught by 2 tests | closed |
| T-31-05 | 03 | Tampering | repeated ejects used to clear the legal status | medium | mitigate | A working pod is required (escape-pod.ts:166-170); the app removes the pod at `escapePodLaunched` (event-router.ts:615-620, 02c5469a); one eject per tick (sim.ts:210-235); silent in the pod (escape-pod.ts:159); escape-pod.test.ts:425, :187; event-router-eject.test.ts:60 | closed |
| T-31-06 | 03 | Denial of service | a non-finite or out-of-range clock advance from the draw | low | mitigate | `rescueDeltaForDraw` checks `Number.isFinite` and clamps to 0..127 steps (escape-pod.ts:88-92); tick key `ejectTick >>> 0` (:103); properties escape-pod-rescue-draws.test.ts:69, :86, :99; planted fault caught by 3 tests | closed |
| T-31-07 | 04 | Denial of service | the spawn on a full store or an exhausted id range throws inside the fixed step | medium | mitigate | `spawnDoppelganger` returns `NO_ENTITY` on any refusal (src/sim/world/doppelganger.ts:124; world.ts:1166-1174 does not throw); the eject then uses the nil drift (escape-pod.ts:216-219); doppelganger.test.ts:401, :419, :545; planted fault caught by 3 tests | closed |
| T-31-08 | 04 | Elevation of privilege | the abandoned ship's explosion pays the player a kill or a bounty | medium | mitigate | `killShip(world, live, NO_ENTITY, events)` with no debris context (doppelganger.ts:167); doppelganger.test.ts:465-488; planted fault caught by 2 tests | closed |
| T-31-09 | 04 | Tampering | a stale doppelganger id names an entity of the next world and explodes it | medium | mitigate | Cleared at docking (enter.ts:66), the jump (flight/step.ts:560), death (combat/death.ts:102), after the explosion (sim.ts:250) and by the sanitiser (flight/sanitize.ts:112-118); every reader goes through `liveDoppelgangerId` (liveness, record key, owner; doppelganger.ts:135-146); doppelganger.test.ts:300, :338, :525, :585; escape-pod.test.ts:1031-1092; planted fault caught by 6 tests | closed |
| T-31-10 | 05 | Spoofing | a held key's repeat or a stale first press read as a deliberate double press | medium | mitigate | Repeats return early (src/input/keyboard.ts:299); strict wall-clock deadline (:236-246); `clearAll`, context change and pause disarm (:453, :465, :479); eject-double-press.test.ts:46, :59, :91, :111, :187, :201; planted fault caught | closed |
| T-31-11 | 05 | Elevation of privilege | an eject counted while launching, paused or on a screen | medium | mitigate | `eject` bound only in `flight` (src/input/actions.ts:446); paused branch first (keyboard.ts:281-285); session gate `ejectAllowed` (start-session.ts:914); sim refuses outside flight (escape-pod.ts:159); eject-double-press.test.ts:111, :170, :230, :249; escape-pod.test.ts:187; planted fault caught by 2 tests | closed |
| T-31-12 | 05 | Tampering | a pod bought without its price, below its tech level or twice | medium | mitigate | No new purchase code: the pod joins `VISIBLE_EQUIPMENT_KEYS` and `SINGLE_INSTANCE_KEYS` (outfitting.ts:93, :119); `checkFit`/`canPurchase` (outfitting.ts:528-530, profile.ts:187-208); outfitting.test.ts:1734-1771; station-outfitting.test.ts:779, :823 | closed |
| T-31-13 | 06 | Tampering | a pod kept across the eject gives unlimited ejects and status resets | medium | mitigate | `commitProfile(withoutEscapePod(...))` at `escapePodLaunched` (event-router.ts:620; outfitting.ts:236-246); escape-pod-flow.test.ts:85, :202, :232 with a really committing `commitProfile`; planted fault caught by 4 tests | closed |
| T-31-14 | 06 | Tampering | a save written during the ride persists a half state, or the rescue saves twice | medium | mitigate | The eject arm does not save (event-router.ts:615-640); every mode but docked is refused (save-controller.ts:237; persistence/autosave.ts:101); one autosave in the docked arm (event-router.ts:612); escape-pod-flow.test.ts:150, :232, :492; planted fault caught | closed |
| T-31-15 | 06 | Repudiation | a reload during the ride restores a state that never existed | low | mitigate | The ride is never saved (T-31-14), so a reload restores the last docked slot; leave prompt in the pod (src/app/leave-guard.ts:49); escape-pod-flow.test.ts:512, :428 | closed |
| T-31-16 | 07 | Information disclosure | flight gauges or a stale HUD drawn during the ride mislead the player | low | mitigate | Rows only in the pod (render-driver.ts:958-962; hud.ts `MESSAGE_ELEMENTS`, `drawMessages`; draw.ts `drawHudMessages`); messages-only.test.ts:115-261; render-driver.test.ts:3910; tests/e2e/escape-pod.spec.ts; planted fault caught | closed |
| T-31-17 | 07 | Elevation of privilege | the spec's equipment grant reaches a production bundle | low | accept | AR-31-01. The phase adds no hook member (probe.ts gains only the `sim.doppelganger` boolean); the hook binds only under `testHookEnabled` (start-session.ts:1005; save-controller.ts:698); production smoke tests/e2e-prod/production-smoke.spec.ts:207, :242 | closed |
| T-31-18 | 08 | Repudiation | a divergence shipped without a row, or a row whose excerpt does not match Oolite | medium | mitigate | 16 new `### E-` rows in FIDELITY.md; tests/contract/fidelity.test.ts passes 24/24 with `OOLITE_SRC` at the pinned checkout 7437f22a (verbatim excerpts; each divergence names a PROJECT.md Key Decisions row, :405); stale pointers repointed in review rounds 2 and 3 | closed |
| T-31-19 | 04 | Information disclosure | an entity id reaches the app through the probe fact of the abandoned ship | low | mitigate | `doppelgangerAlive` returns a boolean (doppelganger.ts:178-183); tests/guards/entity-id-scope.test.ts passes (10 tests) | closed |
| T-31-20 | 05 | Tampering | a pod kept in the profile after an eject gives repeated ejects and legal-status resets, and the rescue autosaves it | medium | mitigate | As T-31-13 (event-router.ts:615-620, 02c5469a, the commit that wires the key); event-router-eject.test.ts:60; escape-pod-flow.test.ts:85, :232; planted fault caught by 4 tests | closed |
| T-31-21 | 07 | Information disclosure | the new probe field carries an entity id of the abandoned ship to the page | low | mitigate | Published as a boolean (probe-publisher.ts:605-607; probe.ts:447); tests/fixtures/probe-shape.json pins `"boolean"`; probe-publisher.test.ts:248; planted fault caught by 2 tests | closed |
| T-31-SC | 01-08 | Tampering | npm, pip and cargo installs | high | mitigate | `git log -m 1d4b84fc..5fe0b8eb` touches no package.json, lockfile, Dockerfile, compose file, .npmrc, .github/ file or other manifest; outside src, tests and .planning only CHANGELOG.md and FIDELITY.md change | closed |

## Trust boundaries

- **Session wiring and sim events into the save controller and the render layers.** This covers the deps object and `docked` emptying the render state (31-01).
- **Docking paths into the docked state, and the sim into the save.** The save accepts only a docked state (31-02, 31-03, 31-06).
- **App commands and the profile into the sim.** This covers the eject command and `StepOptions.escapePod`, derived from the live profile (31-03, 31-05).
- **The player's step into the world store.** This covers the abandoned ship, the kill path and an entity id held across world boundaries (31-04).
- **The keyboard into the input state, and the F3 purchase into the profile** (31-05).
- **The page lifecycle,** meaning a reload during the ride (31-06).
- **The render driver to the HUD canvas, and the test hooks to the session** (31-07).
- **FIDELITY.md and the quoted CC BY-NC-SA Oolite source** (31-08).

## Accepted risks

- **AR-31-01 (T-31-17): the test equipment grant ships in the production bundle.** The plan gave two reasons, and the first is wrong.
  - *What the plan said:* the hook exists only under the browser-test flag, and the production smoke proves it is absent.
  - *What is actually true:* `?test=1` is a URL flag that every bundle reads (src/app/session/test-flags.ts:78; start-session.ts:565). So `grantEquipment` is in the production bundle, and it works there when the URL carries the flag. The production smoke proves only that the plain URL exposes no hook. Only the flight-start seam is compiled out.
  - *The second reason holds:* this phase adds no hook.
  - *Why the risk stays low and accepted:* the grant is bounded: a catalogue key, single-instance, not damaged, at most 64 keys (probe-publisher.ts:429-447). Every grant taints the session (src/app/probe.ts:785-790), and a tainted profile is never saved (save-controller.ts:384, :437, :466). The game is single-player and local, with no backend.

## Unregistered flags

None.
- The 31-01 and 31-02 SUMMARYs report none, and plans 31-03 to 31-08 have no Threat Flags section.
- The phase's new surface all maps to registered threats: the eject key to T-31-10 and T-31-11, the probe field to T-31-19 and T-31-21, and the F3 pod row to T-31-12.
- The phase adds no storage, network or save-format surface.

## Observations (none blocking)

1. **T-31-17:** the plan's rationale is corrected above.
2. **T-31-05 and T-31-14:** each has two layers of protection.
   - A second eject in one tick is stopped by the one-eject-per-tick rule and again by the mode check.
   - A save during the ride is stopped because the eject arm does not save, and again by the not-docked refusal.
   - So a planted extra `autosave()` in the eject arm would not be caught by the write-count tests. Removing the refusal would be caught (escape-pod-flow.test.ts:492).
3. **T-31-03:** the docked-entry guard is a tripwire. It does not see object-literal docked states, such as `initFlightState` (state.ts:153) or the probe record at save-controller.ts:744. Its header says so.
4. **T-31-11:** the session's own `ejectAllowed` line (start-session.ts:914) has no unit test. Three things still cover it: the flow harness rebuilds the same predicate, the injected gate is tested, and the sim refuses an eject outside flight.

## What the audit ran

- **Targeted tests in local Docker:** 29 files, 1,181 tests passed. This includes tests/contract/fidelity.test.ts with `OOLITE_SRC` at the pinned tree, and typecheck on both configs.
- **Planted faults:** 12, each a scratch copy mounted read-only over one file. All were caught: T-31-03, -04, -06, -07, -08, -09, -10, -11, -13/-20, -14, -16 and -21.
- **Git checks** over the range, with merges split (`-m`).
- **Clean-up:** scratch deleted, no tracked file changed, no containers left.

## What the audit did not check

- **The slow suites:** the full suite, `verify`, `verify-full`, the browser specs and the production smoke. The orchestrator's remote runs cover them: `verify-full` at fa647eb0, and after the review fixes the full suite and `verify` at 0ba835ff and the escape-pod e2e at f1bad34e (31-VERIFICATION.md).
- **The codebase-memory tools** were not available to the auditor, who used `rg`, `git` and file reads instead.

## Security Audit 2026-12-19

| Metric | Count |
|---|---|
| Threats found | 22 |
| Closed | 22 |
| Open | 0 |
