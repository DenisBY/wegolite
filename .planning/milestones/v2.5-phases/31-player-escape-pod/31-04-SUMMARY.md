---
phase: 31-player-escape-pod
plan: 04
subsystem: sim-world
tags: [escape-pod, doppelganger, abandoned-ship, drift, proximity, world-view, guards, tdd, property-tests]

requires:
  - phase: 31-player-escape-pod plan 03
    provides: "ejectEscapePod, the pod block of stepSim behind the shared guard, ESCAPE_SEQUENCE_TICKS (1200), ESCAPE_RESCUE_TICKS (1380), the live forward shot timer as the ride clock"
  - phase: 31-player-escape-pod plan 02
    provides: "enterDocked, which already clears FlightState.doppelgangerId at the docking"
provides:
  - "src/sim/world/doppelganger.ts: DOPPELGANGER_SPEC_KEY, DOPPELGANGER_SPAWN, spawnDoppelganger, liveDoppelgangerId (the identity check), explodeDoppelganger, doppelgangerAlive"
  - "The eject spawns the abandoned cobra3-player ship at the pre-eject pose with the clamped forward velocity; the pod's drift adds that velocity"
  - "The explosion on tick E+1200 in the pod block of stepSim: one shipDestroyed with killer NO_ENTITY, no debris, the id cleared"
  - "stepShipDrift(world, dt, npc, doppelgangerId, tick): the abandoned ship is never braked and is left unmoved on its spawn tick"
  - "FlightState.doppelgangerId is NO_ENTITY after the explosion, the docking, the jump and the death"
  - "ESCAPE_CAPSULE_RADIUS_M (5.892836570739746) in src/sim/npc/stats.ts; stepView reports it for the player while the pod rides"
  - "The proximity pass keeps the pod's body in the chain list with canCollide false"
affects: [31-06, 31-07, 31-08]

actuals:
  tokens: 20500
  tasks: 3
  commits: 6
plan_head_before: 536cff005915b9b784a074a5ca012bf77a5397dd
plan_head_after: 00a49a3682a46a377f8ef97a688433aca4bb7d59

tech-stack:
  added: []
  patterns:
    - "An entity id held outside the world's own records is read only through one identity check (record key and owner), never bare"
    - "A spawn init that carries no cargo names no cargo member: the pod-kind guard reads a named member as a hold to fill"
    - "A one-entity exception in a world pass is passed in as an id that already went through the identity check, with a default that leaves the pass as it was"

key-files:
  created:
    - src/sim/world/doppelganger.ts
    - tests/sim/world/doppelganger.test.ts
    - tests/sim/escape-pod-cadence.test.ts
    - tests/contract/doppelganger-record.test.ts
  modified:
    - src/sim/player/escape-pod.ts
    - src/sim/sim.ts
    - src/sim/world/drift.ts
    - src/sim/world/step.ts
    - src/sim/flight/step.ts
    - src/sim/flight/state.ts
    - src/sim/combat/death.ts
    - src/sim/npc/stats.ts
    - src/sim/npc/proximity.ts
    - src/sim/world/view-impl.ts
    - tests/sim/escape-pod.test.ts
    - tests/sim/world/drift.test.ts
    - tests/sim/npc/proximity.test.ts
    - tests/guards/departure-path.test.ts
    - tests/guards/entity-id-scope.test.ts

key-decisions:
  - "The traffic sign is the cobra3-player row of options.npcFlight, not the presence of the table: a catalogue without the player's hull spawns nothing"
  - "The abandoned ship's spawn tick is player.tick + 1 at the eject, the tick the world step of the eject tick reads, and the drift pass holds it on that tick only"
  - "The explosion clears the id whether or not anything exploded, so a ship an NPC destroyed or a stale id is tried once and forgotten"
  - "The pod's proximity body keeps the Cobra's radius: with canCollide false no pair with it is tested, so the value is never read"
  - "The spawn init names no cargo member: the hold is empty by the spawn's default, and the pod-kind guard forbids a named cargo without a kind"

patterns-established:
  - "A behaviour that the tracer already has is pinned in the expansion task by a test plus a mutation that turns the test red, since it cannot show RED"

requirements-completed: [DEATH-02]

coverage:
  - id: D1
    description: "With traffic content loaded, the eject leaves the abandoned Cobra at the ship's pre-eject pose, neutral, with no AI, owned by the player, moving forward at the ship's speed clamped to its maximum; the pod's drift is that velocity plus 15 m/s up and minus 90 m/s forward"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should stand at the ship's pre-eject pose at the end of tick E, as a neutral Cobra with no AI that the player owns"
        status: pass
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should give the pod the abandoned ship's velocity plus 15 m/s up and minus 90 m/s forward"
        status: pass
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should drift at the ship's maximum speed when the torus drive carried the ship faster"
        status: pass
    human_judgment: false
  - id: D2
    description: "The abandoned ship drifts unbraked and is left unmoved on its spawn tick"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should stand 600 ticks of its velocity from the pre-eject position at the end of tick E+600, unbraked"
        status: pass
      - kind: unit
        ref: "tests/sim/world/drift.test.ts#the player's abandoned ship in the drift pass (Phase 31, DEATH-02)"
        status: pass
    human_judgment: false
  - id: D3
    description: "On tick E+1200 the abandoned ship explodes once with no killer, no wreck, no plate, no cargo, no reward and no status change; the id is cleared; the rescue stays on tick E+1380"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should still drift at the end of tick E+1199 and explode on tick E+1200, once, with nobody credited and nothing left behind"
        status: pass
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should post no reward and change neither the legal status nor the kill count, even for an abandoned ship with a bounty"
        status: pass
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should throw on tick E+1200 with a non-finite dt before the abandoned ship explodes"
        status: pass
    human_judgment: false
  - id: D4
    description: "With traffic off, a full store or a spent id range the eject works with no abandoned ship and the nil drift, and throws nothing"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#the eject with no abandoned ship (D-02, Oolite's `if (doppelganger)`)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/doppelganger.test.ts#should never throw, and should name the one ship it added or nothing, whatever it is given (T-31-07)"
        status: pass
    human_judgment: false
  - id: D5
    description: "A stale or foreign id explodes nothing, brakes nothing and reads as no abandoned ship; an abandoned ship another ship destroyed explodes no second time"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/sim/world/doppelganger.test.ts#should never destroy anything but a live cobra3-player ship the player owns, whatever id it is given (T-31-09)"
        status: pass
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should leave the drift of the other ship it names exactly as without the id"
        status: pass
      - kind: integration
        ref: "tests/sim/world/doppelganger.test.ts#should leave nothing to explode on tick E+1200 and post no second shipDestroyed"
        status: pass
      - kind: unit
        ref: "tests/sim/world/doppelganger.test.ts#doppelgangerAlive"
        status: pass
    human_judgment: false
  - id: D6
    description: "FlightState.doppelgangerId is NO_ENTITY after the docking, the jump and the death"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/escape-pod.test.ts#FlightState.doppelgangerId at the world boundaries"
        status: pass
    human_judgment: false
  - id: D7
    description: "The eject-to-rescue replay gives equal hashes at equal ticks at 30, 60 and 144 Hz, with the explosion on tick E+1200 and the rescue on tick E+1380 at every rate"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/escape-pod-cadence.test.ts#the escape sequence replays equally at 30, 60 and 144 Hz (DEATH-02)"
        status: pass
    human_judgment: false
  - id: D8
    description: "The spawn constants and the capsule's radius equal the compiled records; the record's likely cargo 15 is pinned and the abandoned ship's hold is empty"
    requirement: DEATH-02
    verification:
      - kind: unit
        ref: "tests/contract/doppelganger-record.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/world/doppelganger.test.ts#should carry no cargo and the cabin's temperature"
        status: pass
    human_judgment: false
  - id: D9
    description: "No ship takes a proximity alert from the pod, while the same approach to the ship in flight alerts; the NPCs' world view reports the capsule's radius while the pod rides and the Cobra's in flight"
    requirement: DEATH-02
    verification:
      - kind: integration
        ref: "tests/sim/npc/proximity.test.ts#the escape pod among the NPCs (Phase 31, DEATH-02)"
        status: pass
    human_judgment: false
  - id: D10
    description: "The NPC acceptance runs (20 seeds, collisions on, traffic) pass on the final source commit with no threshold or detector change"
    verification:
      - kind: other
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance | test:acceptance:collisions | test:acceptance:traffic, snapshot 00a49a36"
        status: pass
    human_judgment: false

duration: 113min
completed: 2026-12-18
status: complete
---

# Phase 31 Plan 04: The Abandoned Ship Summary

**The eject now leaves the player's Cobra behind as a real, AI-less `cobra3-player` ship that drifts on unbraked and explodes on tick E+1200 with no killer and no debris; the pod alerts no NPC and shows them the capsule's radius.**

## Performance

- **Duration:** 113 min, of which about 50 min waited on the remote machine (its lock was shared with the parallel plan's runs, and the traffic acceptance run alone takes 33 min)
- **Started:** 2026-12-18T21:02:40Z
- **Completed:** 2026-12-18T22:55:00Z
- **Tasks:** 3 of 3
- **Files modified:** 19 (4 created, 15 modified)

## Accomplishments

- `src/sim/world/doppelganger.ts` holds the whole life of the abandoned ship: the spawn, one identity check (`liveDoppelgangerId`: a live ship of the `cobra3-player` record that the player owns), the explosion and the boolean `doppelgangerAlive` that plan 31-07 publishes.
- `ejectEscapePod` spawns the ship before the mode switch and the pose offset, so it stands where the ship stood, with velocity forward times `min(speed, config.maxSpeed)` and speed 0. The pod's drift is that velocity plus the launch impulse. With no `cobra3-player` row in `options.npcFlight`, or when the world refuses the spawn, the eject goes on with Oolite's nil-doppelganger drift.
- `stepSim` explodes the ship in the pod block, after the shared guard, when the live forward shot timer reaches 1,200, and clears the id whether or not anything exploded.
- `stepShipDrift` never brakes the abandoned ship and leaves it unmoved on its spawn tick; `stepWorld` passes the id through the identity check, so a stale id reaches the pass as none.
- The id is cleared at the jump (`stepFlight`) and at the death (`killPlayer`); the docking already cleared it.
- The proximity pass keeps the pod's body in the chain list with `canCollide` false, and `stepView` reports `ESCAPE_CAPSULE_RADIUS_M` for the player while the pod rides.

## Task Commits

1. **Task 1 (tracer): the abandoned ship drifts ahead and explodes on tick E+1200** - `18ba2586` (feat), `02e4b285` (fix, found by the tracer gate)
2. **Task 2: nil-safe, rewardless, cleared at every boundary, cadence-stable** - `6c4922cd` (test, RED), `67ad8344` (feat, GREEN)
3. **Task 3: NPCs see the pod as Oolite's** - `d572dca4` (test, RED), `00a49a36` (feat, GREEN)

**Plan metadata:** the docs commit that adds this file.

## Verification Results

All Vitest long sets and the acceptance runs ran on the remote machine through `wegolite-remote-run.sh`, which syncs the committed HEAD. Lint and typecheck ran locally in Docker.

| Check | Snapshot | Result |
| --- | --- | --- |
| Tracer gate, first run (`tests/sim tests/guards tests/golden tests/app/session/tick-parity.test.ts`) | `18ba2586` | exit 1: 1 failed of 342 files, 1 failed of 10,420 tests (`tests/guards/pod-kind-fallback.test.ts`) |
| Tracer gate, rerun after the fix | `02e4b285` | exit 0: 342 files passed; 10,418 tests passed, 2 skipped; 184 s |
| Full suite (`run --rm test`) | `00a49a36` | exit 0: 559 files passed, 1 skipped; 18,602 tests passed, 176 skipped; second project 1 file, 348 tests passed; 666 s |
| `npm run test:acceptance` (20 seeds) | `00a49a36` | exit 0: 21 tests passed; 90 s |
| `npm run test:acceptance:collisions` | `00a49a36` | exit 0: 21 tests passed; 95 s |
| `npm run test:acceptance:traffic` | `00a49a36` | exit 0: 21 tests passed, every seed with 0 violations in every rule; 1,958 s |
| `docker compose run --rm lint` | tree of `00a49a36` | exit 0 |
| `docker compose run --rm typecheck` | tree of `00a49a36` | exit 0 |
| Preservation gate (plan verification step 4, `PLAN_START=536cff00`) | `00a49a36` | exit 0: no change under `package.json`, `package-lock.json`, `tests/golden`, `src/content/generated`, `src/app`, `src/render`, `src/input`, `tests/guards/hull-wear-tripwire.test.ts` |

No hash, golden, twin or fixture moved. No threshold, detector or timeout was changed.

Task 3's `<verify>` set (`tests/sim/npc tests/sim/world tests/contract/doppelganger-record.test.ts tests/guards`) was not run as its own remote job: the full suite on the same snapshot is a superset of it. Locally the targeted part ran green (proximity, the contract test, all of `tests/guards`, `tests/sim/world/view.test.ts`, the doppelganger and escape-pod files: 53 files, 955 tests).

### Acceptance criteria

| Criterion | Result |
| --- | --- |
| `src/sim/world/doppelganger.ts` and `tests/sim/world/doppelganger.test.ts` exist | PASS |
| `src/sim/world/doppelganger.ts` is listed in `KILL_SHIP_FILES` of the departure-path guard; no "two callers" text remains | PASS |
| `tests/sim/escape-pod-cadence.test.ts` and `tests/contract/doppelganger-record.test.ts` exist | PASS |
| `rg -c 'doppelgangerId' src/sim/flight/step.ts` at least 1 | PASS (1) |
| `rg -c 'doppelgangerId' src/sim/combat/death.ts` at least 1 | PASS (1) |
| `rg -c 'export function doppelgangerAlive' src/sim/world/doppelganger.ts` is 1 | PASS (1) |
| `rg -c 'export const ESCAPE_CAPSULE_RADIUS_M' src/sim/npc/stats.ts` is 1 | PASS (1) |
| `rg -c 'ESCAPE_CAPSULE_RADIUS_M' src/sim/world/view-impl.ts` at least 1 | PASS (2) |
| `rg -c '"escapePod"' src/sim/npc/proximity.ts` is 1 | PASS (1) |
| The hull-wear tripwire is green with no edit | PASS |
| No quoted capsule record key under `src/sim` | PASS |

### Guard mutations

Each mutation was applied to the working tree, the named cases were seen to fail, and the file was restored from a copy outside the repository.

| Mutation | Cases that failed |
| --- | --- |
| M1: the abandoned ship braked by its row's thrust | the E+600 unbraked case; both drift-pass cases of `drift.test.ts` |
| M2: the spawn-tick hold removed | the pre-eject pose case; the E+600 case; the spawn-tick case of `drift.test.ts` |
| M3a: `explodeDoppelganger` checks liveness only | both stale-id explosion cases (another record, another owner) |
| M3b: the id not cleared in `stepSim` | the E+1200 case and both stale-id cases |
| M4: the bare id passed to `stepShipDrift` | the stale-id drift case |
| M5: the explosion moved above the shared guard | the non-finite dt case on tick E+1200 |
| A1: `doppelgangerAlive` reduced to "id is not NO_ENTITY" (the plan's mutation) | the NPC-kill case and both stale-id cases of `doppelgangerAlive` |
| A2: the spawn made whatever the catalogue holds | both no-abandoned-ship cases; the launch-drift case of `escape-pod.test.ts`; the non-vacuity case of the cadence file |
| A3: a refused spawn throws | the full-store and spent-id cases; the `spawnDoppelganger` property |
| A4: the explosion credits the player | the E+1200 case and the no-kill case |
| A5: `maxEnergy` 255 | the record contract case |
| A6: a hold of 5 given to the spawn | the empty-hold case |
| A7: the explosion one tick late | the cadence tick case and six cases of `doppelganger.test.ts` |
| B1: the pod's body pushed with `canCollide` true (the plan's mutation) | the no-alert case of `proximity.test.ts` |

## Decisions Made

- **The traffic sign is the record's row.** `options.npcFlight` holding a row whose `specKey` is `cobra3-player` is what allows the spawn. A table without that row spawns nothing, so the drift pass never meets an abandoned ship whose record it cannot read.
- **The id is cleared at the explosion in every case.** An abandoned ship an NPC destroyed, or a stale id, is tried once at tick E+1200 and forgotten, so no later tick tries again and the flight hash drops its `escape=` line on the same tick in every run.
- **The pod's proximity body keeps the Cobra's radius.** With `canCollide` false the chains eliminate the body and no pair with it is tested, so the radius is never read there; only the world view's radius changes.
- **No `cargo` member in the spawn init.** See the first deviation.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] The spawn init named `cargo: 0`, which the pod-kind guard refuses**
- **Found during:** the tracer feedback gate after Task 1
- **Issue:** the plan's action says the spawn passes "cargo 0". `tests/guards/pod-kind-fallback.test.ts` fails on any `spawnEntity` call under `src/sim` that names a `cargo` member without a `cargoKind`. Before the Task 1 commit only the departure-path guard file had been run locally, not all of `tests/guards`, so the remote gate was the first run that saw it.
- **Fix:** the member was removed; the hold is empty by the spawn's default. A comment at the spawn gives the Oolite reason. The gate did its job: no expansion task was committed before the rerun was green.
- **Files modified:** `src/sim/world/doppelganger.ts`
- **Verification:** all of `tests/guards` locally (49 files with the doppelganger file, 698 tests), then the tracer gate rerun on `02e4b285` (exit 0). The empty hold is pinned by "should carry no cargo and the cabin's temperature" and mutation A6.
- **Committed in:** `02e4b285`

### Adjustments

- **`tests/sim/escape-pod.test.ts` changed in Task 1, not only in Task 2.** `ejectEscapePod` gained the required `config` parameter, so its six direct calls changed. The launch-drift case ("15 m/s up and 90 m/s back") now runs with traffic off and says so in its name: with traffic on the drift includes the abandoned ship's velocity, which is this plan's truth.
- **Task 2's RED covers two cases.** The jump clear and the death clear were red before their code. The other Task 2 behaviours (no spawn with traffic off, the refused spawns, no second explosion, no reward, the `doppelgangerAlive` window, the empty hold, the cadence replay, the record contract) were already true after Task 1, because the plan puts their code in the tracer's module. Their tests are shown to bite by mutations A1 to A7 instead.
- **The world-view radius case lives in `tests/sim/npc/proximity.test.ts`**, the test file Task 3 lists, beside the no-alert case.
- **`tests/guards/dead-mode-gates.test.ts` was not edited.** Its review paragraph names the proximity gate as `src/sim/npc/proximity.ts:375`; the gate is now on line 379, and the "rewrite" it announces for this plan is done. The file is outside Task 3's list and no pin moved, so the line reference is left for the plan that next edits that paragraph.

---

**Total deviations:** 1 auto-fixed (Rule 1), 4 adjustments.
**Impact on plan:** none on scope or behaviour. The abandoned ship carries no cargo either way.

### TDD notes

- **Task 2 RED** (`6c4922cd`): `RED_EVIDENCE_OK` for "should clear a forged id on the tick of a jump, and keep it on a refused one" (expected 0, actual 101, after the `hyperspaceJumped` assertion passed) and for "should clear a forged id at the player's death, and keep it where nobody dies" (expected 0, actual 101, after the mode assertion passed). Each was run alone with `-t` and `--reporter=tap-flat`. Semantic assessment: both targets ran and failed on the planned assertion; no load or fixture fault.
- **Task 3 RED** (`d572dca4`): `RED_EVIDENCE_OK` for the no-alert case (137 ticks with an alert, expected 0, after the in-flight control passed) and the radius case (72.69734954833984, expected 5.892836570739746, after the in-flight radius passed). The contract case failed on `expected undefined to be 5.892836570739746`. The no-alert assertion is `toHaveLength(0)` because the TAP adapter refuses a multi-line diff.
- The evidence records are under `.gsd/tdd-evidence/31-04/` (self-ignored, removed with the worktree).
- `workflow.tdd_mode` is false, so no plan-level gate applies.

## Issues Encountered

- The remote machine's lock was held by another caller's `verify` run when the acceptance runs were queued; they waited about 12 minutes and then ran on the intended snapshot.
- No advisor model was available in this session, so the advisor consults of the user's global instructions were not made.

## Notes for Later Plans

- **Plan 31-07** publishes `doppelgangerAlive(world, player)` from `src/sim/world/doppelganger.ts`. It is exported and has no caller under `src` yet.
- **Plan 31-06 (camera, HUD):** with traffic on the pod now drifts with the abandoned ship's velocity (at 200 m/s: 110 m/s forward and 15 m/s up), so the ship stays in front of the pod and falls behind it by 90 m/s only relative to the pod.
- The explosion's `shipDestroyed` event has killer `NO_ENTITY` and is among the tick's leading events (the pod block's events come first).
- `ejectEscapePod` takes `config` as its fifth argument. `stepShipDrift` takes two optional trailing arguments; a caller that omits them gets the pass as it was.
- From the eject to tick E+1200 the flight hash carries an `escape=<id>` line and the world section carries the abandoned ship as an ordinary entity.
- The D-01 FIDELITY row (no wreck, plates or blast from the explosion) is still owed by the plan that writes the phase's FIDELITY rows.

## User Setup Required

None.

## Next Phase Readiness

- `requirements.ready-ids` reports DEATH-02 blocked (shared with later plans of the phase), so `REQUIREMENTS.md` is not marked by this plan.
- No stub and no new threat surface: the plan adds no network, file or storage access. T-31-07 (a refused spawn), T-31-08 (no reward from the explosion) and T-31-09 (a stale id) are each covered by a test named above.
- `STATE.md` and `ROADMAP.md` are left to the orchestrator.

Skills read: `.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`; loaded through the Skill tool: `vitest`, `javascript-testing-expert`.

## Self-Check: PASSED

- Created files found: `src/sim/world/doppelganger.ts`, `tests/sim/world/doppelganger.test.ts`, `tests/sim/escape-pod-cadence.test.ts`, `tests/contract/doppelganger-record.test.ts`.
- Commits found in HEAD's history: `18ba2586`, `02e4b285`, `6c4922cd`, `67ad8344`, `d572dca4`, `00a49a36`.
