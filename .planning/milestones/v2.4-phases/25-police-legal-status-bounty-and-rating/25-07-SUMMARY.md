---
phase: 25-police-legal-status-bounty-and-rating
plan: 07
subsystem: simulation
tags: [priority-ai, police, bounty-hunter, defence-ship, replay, lamps, primary-role]

requires:
  - phase: 25-03
    provides: "ShipControl.markTargetForFines and Entity.markedForFines"
  - phase: 25-04
    provides: "the police, hunter and defence fixtures and the deferred-25 manifest status"
  - phase: 25-06
    provides: "the station role in the harness and its manifest entries"
provides:
  - "LAW_CONDITIONS, LAW_BEHAVIOURS and LAW_CONFIGURATIONS, every function replayed against its recorded evaluations"
  - "homeStation, the waypoint generator witchpointPatrol and templateLeadHuntingMission"
  - "TREE_CONSTANTS of the five law trees, with the new field escortRole"
  - "Entity.lightsActive (hash, snapshot, sanitiser), ShipControl.setLights and ShipControl.setPrimaryRole"
  - "WorldView.stationTarget, which answers none until plan 25-12"
affects: [25-09, 25-10, 25-12, 25-13]

actuals:
  tokens: 40000 # chars/4 over the realized diff (160,323 bytes), this SUMMARY not included
  tasks: 3
  commits: 6 # git rev-list --count a1f9d577..51f3a3cb (the SUMMARY commit follows)
plan_head_before: a1f9d577c6bdf144c9e024bee681aeccd1b13b23
plan_head_after: 51f3a3cb2da3f6b0703037a33e35c4b69fa9bfc9

tech-stack:
  added: []
  patterns:
    - "The reach tool relabels a deferred-25 entry to port through the list NOW_PORTED; the manifest is never edited by hand"
    - "The eval replay applies the law's recorded writes (bounty, fines mark, primary role, escort-group leader) before it evaluates"

key-files:
  created:
    - src/sim/ai/priority/behaviours-law.ts
    - src/sim/ai/priority/conditions-law.ts
    - src/sim/ai/priority/configurations-law.ts
    - tests/sim/ai/priority/law.replay.test.ts
  modified:
    - src/sim/ai/priority/behaviours.ts
    - src/sim/ai/priority/configurations.ts
    - src/sim/ai/priority/flags.ts
    - src/sim/ai/priority/helpers.ts
    - src/sim/ai/priority/templates.ts
    - src/sim/ai/priority/waypoints.ts
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/entity.ts
    - src/sim/world/sanitize.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - tools/ai-harness/ai-reach.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/guards/ai-reachability.test.ts
    - tests/sim/ai/priority/eval-replay.ts
    - tests/sim/ai/priority/replay.ts

key-decisions:
  - "An absent lightsActive is a ship with dark lamps: the police hulls' flashers start off (shipdata.plist:3893), so a world without lit lamps hashes and snapshots as before"
  - "setPrimaryRole accepts the empty role, because a ship can have one and a refused escort must get it back"
  - "The shared replay helpers of the pirate behaviours moved into eval-replay.ts instead of being copied"

patterns-established:
  - "A function with no recorded eval of its own (homeStation, the template, the generator) is proven through its callers and by unit tests of the branches no fixture separates"

requirements-completed: [AI-04, AI-05]

coverage:
  - id: D1
    description: "Every recorded evaluation of the law conditions, behaviours and configurations replays with the same result, draws, writes and comms"
    requirement: AI-04
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/law.replay.test.ts#every law function over the police, hunter and defence fixtures"
        status: pass
    human_judgment: false
  - id: D2
    description: "The home station, the mothership's hostile target and the escort offer"
    requirement: AI-05
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/law.replay.test.ts#homeStation (:901-935)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "The witchpoint patrol flies Oolite's four points with z mirrored and goes home past its distance"
    requirement: AI-04
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/waypoints.replay.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "A world in which no ship lights its lamps hashes and snapshots as before"
    verification:
      - kind: unit
        ref: "tests/sim/world/v5-hash.test.ts, tests/sim/world/snapshot-codec.test.ts, tests/sim/world/sanitize.test.ts"
        status: pass
    human_judgment: false

duration: 66min
completed: 2026-12-09
status: complete
---

# Phase 25 Plan 07: Law Functions of the Priority AI Summary

**The functions that the police, hunter and defence-ship scripts add to the library are ported and equal to their recorded evaluations; the lamps and the primary role are new writes on a ship.**

Nothing in the running game uses these functions yet: `TREE_IDS` and the spawning are unchanged. Plan 25-10 builds the trees. AI-04 and AI-05 are listed above because the plan's frontmatter names them; this plan delivers their leaves, not the visible behaviour.

## Performance

- **Duration:** about 66 min, with the wait for the remote machine
- **Started:** 2026-12-09T01:08Z
- **Completed:** 2026-12-09T02:14Z
- **Tasks:** 3 of 3
- **Files:** 35 changed

## Task Commits

| Task | RED | GREEN |
|------|-----|-------|
| 1: the fine path and the lamps (tracer) | `43789998` | `4e32669f` |
| 2: the scans, the distress response and the attack opening | `3589bdc7` | `c89d0740` |
| 3: the home station, the escort offer, the witchpoint patrol and the hunting template | `991ed212` | `51f3a3cb` |

## TDD Evidence

Each RED commit has stubs that typecheck; the tests failed on their assertions.

| Task | RED | GREEN |
|------|-----|-------|
| 1 | 14 of 26 law replay tests, and the new world tests | all pass |
| 2 | 35 of 70 law replay tests | all pass |
| 3 | 29 tests in the replay and control files | all pass |

Task 3's GREEN commit also changes two things in the tests of its RED commit:

- The refused escort's old role was typed as `police`. The fixture police/wingman-refused records `police-witchpoint-patrol`, which the test now expects.
- The replay ignored a leader set on `escort:N`. Fixture police/lost-escort-leader sets one at tick 3662, so the replay now applies it to the group of ship N.

## Remaining `deferred-25` Entries

As the manifest holds them after the last run of `ai-reach.ts`:

| Section | Owner | Entries |
|---------|-------|---------|
| functions | 25-10 | `conditionScannerContainsEscapePods` |
| functions | 25-13 | `behaviourStationLaunchDefenseShips`, `behaviourStationLaunchPatrol`, `behaviourStationLaunchSalvager`, `behaviourStationManageTraffic`, `behaviourStationRespondToDistressCall`, `conditionScannerContainsSalvage`, `configurationStationReduceAlertLevel`, `configurationStationValidateTarget`, `responsesAddStation`, and the eleven `responseComponent_station_*`: `cascadeWeaponDetected`, `commsMessageReceived`, `distressMessageReceived`, `helpRequestReceived`, `offenceCommittedNearby`, `shipAttackedOther`, `shipAttackedWithMissile`, `shipBeingAttacked`, `shipFiredMissile`, `shipKilledOther`, `shipTargetLost` |
| draw sites | 25-13 | `oolite-priorityai.js:5844:13`, `:5887:13` |
| engine calls | 25-13 | `decreaseAlertLevel`, `increaseAlertLevel`, `launchDefenseShip`, `launchPatrol`, `launchScavenger` |

The plan also expected the responses of 25-09 and the leader-role change of 25-10 here. They have no `deferred-25` entry: their functions are already ported and labelled `port`, and only branches of them are missing.

## Deviations from Plan

No behaviour differs from the plan.

### Files outside the plan's list

- `src/sim/ai/priority/behaviours.ts`: `isShipEntity` is exported.
- `src/sim/ai/priority/configurations.ts`: `headFor`, `stayPut` and `STATION_RANGE` are exported.
- `tests/sim/ai/priority/behaviours-pirate.replay.test.ts`: its shared helpers moved to `eval-replay.ts`, so that the law replay uses the same ones. Its tests are unchanged in what they check.

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The totality test did not know `homeStation`**
- **Found during:** Task 3, the first run of the verify command (1 of 1897 tests failed)
- **Fix:** a property for `homeStation`: it answers a known body or none, and the same twice.
- **File:** tests/sim/ai/priority/helpers.property.test.ts
- **Commit:** `51f3a3cb`

### Notes on the replay

- The test for the cut flags in `responses.property.test.ts` now covers `TREE_IDS` and not every entry of `TREE_CONSTANTS`, because the law constants exist before their trees. Plan 25-09 rewrites it.
- The law replay compares the caches for conditions and configurations only. The next recorded evaluation after a behaviour is nested in it, so it does not show the state the behaviour left.

## Checks

| Check | Commit or tree | Result |
|-------|----------------|--------|
| Task 1 verify command, run twice (tracer gate) | `4e32669f` | 47 files, 1936 tests passed; typecheck clean |
| Task 2 verify set | content of `c89d0740`, before one `Object.freeze` | 87 files, 3091 tests passed; typecheck clean. After the freeze: law replay 70 of 70, typecheck and eslint clean |
| `vitest run tests/sim/ai tests/sim/world/control.test.ts tests/guards` | content of `51f3a3cb` | 81 files, 1898 tests passed |
| `docker compose run --rm lint` | content of `51f3a3cb` | clean |
| `docker compose run --rm typecheck` | content of `51f3a3cb` | clean |
| `vitest run tools/ai-harness tests/oracles/ai tests/contract/fidelity.test.ts` with the pinned Oolite tree | content of `51f3a3cb` | 8 files, 916 tests passed |
| Full unit suite on the remote | `51f3a3cb` | exit 0; 472 files passed, 1 skipped; 15612 tests passed, 173 skipped |
| `npm run test:acceptance` on the remote | `51f3a3cb` | exit 0; 21 of 21, 90 s |

One lint run before the last one exited with 2. It ran at the same time as the guard tests, which create and delete a probe file (`src/sim/__purity_three_probe.ts`). The run alone is clean.

Not run, because the plan does not ask for them: `verify`, `verify-full`, browser specs, `test:acceptance:collisions` (no file under `src/sim/combat/` or of the avoidance code changed).

No twin hash and no golden was re-pinned.

Acceptance greps of Task 3: `witchpointPatrol` in waypoints.ts 1 (at least 1), `templateLeadHuntingMission` in templates.ts 3 (at least 2), `setPrimaryRole` in control.ts 1 (at least 1), `waypointsWitchpointPatrol` in the guard 2 (at least 1), `escortRole` in flags.ts 16 (at least 1).

## Threat Register

- **T-25-17:** `lightsActive` is in the strict key list, must be a boolean, and the sanitiser unsets anything else.
- **T-25-18:** `setPrimaryRole` writes only to the actor or the live leader of its group, and only a role that matches `ROLE_PATTERN` within `MAX_ROLE_LENGTH`.
- **T-25-19:** every law function is replayed before a tree uses it.

No new surface outside the register.

## Known Stubs

| Stub | File | Reason |
|------|------|--------|
| `stationTarget()` answers `NO_ENTITY` | src/sim/world/view-impl.ts | The station has no target yet. Plan 25-12 adds it; the replay's view answers the recorded one. |

## For Later Plans

- **25-09:** `recordedCrossShipOf` in the timeline replay does not translate the oracle's `setBounty` and `bounty` entries. Only `engineSideAt` of the eval replay applies them.
- **25-10:**
  - The five law entries (`police`, `police-station-patrol`, `police-witchpoint-patrol`, `hunter`, `defense-ship`) are in `TREE_CONSTANTS` and not in `TREE_IDS`.
  - Oolite's defence-ship script gives its constants only to a `CLASS_POLICE` ship (`oolite-defenseShipAI.js:34-39`). The constants here have no such condition.
  - `ROLE_PATTERN` allows no underscore, so `setPrimaryRole` refuses a role such as `defense_ship`.
  - `setPrimaryRole` already accepts the group leader as its target. The timeline replay records the write and does not apply it to the view, and `recordedCrossShipOf` has no translation for a leader's role.
- **25-12 and 25-13:** for the main station the real view answers no target, `hasHostileTarget` false and no shared `prole`. In Oolite the station's script has a player role.

## Self-Check: PASSED

- The four created files exist.
- The six commits are ancestors of HEAD.
- STATE.md, ROADMAP.md, REQUIREMENTS.md and the files of plan 25-08 are unchanged.
