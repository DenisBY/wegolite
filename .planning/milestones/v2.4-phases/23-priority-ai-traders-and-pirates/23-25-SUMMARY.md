---
phase: 23-priority-ai-traders-and-pirates
plan: 25
subsystem: testing
tags: [ai-13, reachability, manifest, idle-fallback, aiFaulted, d-18, d-19, fidelity, priority-ai]

requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: the reachability manifest (23-10), the port's frozen tables (23-12 to 23-23, 23-33), BEHAVIOUR_ROUTES, invoke and inline delivery (23-11, 23-35), the threat assessment and weapon mounts (23-37, 23-38)
provides:
  - tests/guards/ai-reachability.test.ts, the AI-13 guard for the trader and escort trees, with the D-18 producer scan
  - the idleFallback AiFaultSite and its emission at the write site in invoke
  - manifest statuses, producers and FIDELITY pointers final for Phase 23
  - FIDELITY E-194 amended and E-320 to E-337; PROJECT.md Phase 14 amendment and the recorded-cuts Key Decisions row
affects: [23-26, 23.1, 24, 25, 26]

actuals:
  tokens: 69000    # chars/4 over the realized diff (276,249 chars; about 115,000 of them are the padded FIDELITY table rows)
  tasks: 3
  commits: 4       # git rev-list --count 69b0aae2..2e19e184 (task commits; the SUMMARY commit follows)
plan_head_before: 69b0aae2b756fc814bcdea1f39aead6507d38f1a
plan_head_after: 2e19e184be1783129d1cf1191c21e73239a6b34d

tech-stack:
  added: []
  patterns:
    - "Write-site detection without stored state: invoke holds the behaviour id in a local around each call of a drainAfterThink module and reports only a routed-to-unrouted move"
    - "A guard that holds curated manifest labels to the source: an event's producer label must equal the src files that post it (name: \"<event>\") or make the outbound call"

key-files:
  created:
    - tests/guards/ai-reachability.test.ts
    - tests/sim/npc/idle-fallback.test.ts
  modified:
    - src/sim/events.ts
    - src/sim/world/step.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tools/ai-harness/ai-reach.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "The idleFallback report is an aiFaulted event with the AI kept, pushed by invoke after a non-throwing call of a drainAfterThink module that moved the ship from a routed id into an unrouted one; the steering's fallback is unchanged and nothing is stored on the entity or World"
  - "D-18 labels must equal the scanned producers both ways: a producer behind a none fails, and so does a label whose file no longer posts the event"
  - "getWaypointGenerator, setWaypointGenerator and expectWitchspace_shipTargetLost are unreached for traders and escorts (Oolite never runs them for these roles); dockEscorts is cut by the D-01 stand-in (E-265)"
  - "The new FIDELITY rows sit after E-195 in both sections, not at the table's end, so a parallel plan appending rows does not collide"
  - "One PROJECT.md Key Decisions row records the recorded cuts and divergences of the trader and escort reach; most new rows quote it"

patterns-established:
  - "Reachability rules as one pure function over (manifest, tables, routes, port source, FIDELITY ids, trees), each rule with a synthetic failing input"

requirements-completed: [AI-02, AI-03]

coverage:
  - id: D1
    description: "AI-13 reachability guard: port entries in their tables, no trader or escort entry deferred, every requested behaviour id routed or a recorded cut, every cut on an existing FIDELITY row, trees using registered functions only"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts#finds every port entry in its table, every requested id routed and every tree function registered"
        status: pass
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts#points every recorded cut at a FIDELITY row that exists"
        status: pass
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts#fails when a ported behaviour leaves BEHAVIOURS, naming it"
        status: pass
    human_judgment: false
  - id: D2
    description: "D-18: every event's producer label equals the src files that post it; a producer behind a none fails (offenceCommittedNearby, shipLaunchedEscapePod, patrolReportIn)"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts#labels every event with the src files that produce it today"
        status: pass
      - kind: unit
        ref: "tests/guards/ai-reachability.test.ts#fails when src calls patrolReportIn while the manifest says none"
        status: pass
    human_judgment: false
  - id: D3
    description: "No priority ship idles silently: aiFaulted { site: idleFallback } once per entry into an unrouted behaviour id; unflagged modules unchanged"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/npc/idle-fallback.test.ts"
        status: pass
      - kind: integration
        ref: "docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Recorded cuts and divergences in FIDELITY (E-194 amended, E-320 to E-337) with verbatim excerpts, and the PROJECT.md amendment"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "OOLITE_SRC=/tmp/oolite-7437f22 tests/contract/fidelity.test.ts"
        status: pass
    human_judgment: false

duration: 45min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 25: The AI-13 reachability guard and the no-silent-idle signal Summary

**A guard that holds every trader and escort entry of the reachability manifest to the port's tables, behaviour routes, FIDELITY rows and real event producers, an `aiFaulted { site: "idleFallback" }` report for a priority ship that enters an unrouted behaviour id, and 18 new FIDELITY rows for the recorded cuts and divergences.**

## Performance

- **Duration:** about 45 min
- **Started:** 2026-12-02T14:45Z (approximate)
- **Completed:** 2026-12-02T15:31Z
- **Tasks:** 3 of 3
- **Files modified:** 8 (2 created)

## Accomplishments

- **The guard (Task 1, tracer).** `tests/guards/ai-reachability.test.ts` is one pure `reachabilityViolations` over the manifest, the port's tables (`HELPERS` plus an explicit engine-core map, `COMBAT_CONDITIONS`, `ROUTE_CONDITIONS`, `CONFIGURATIONS`, `BEHAVIOURS`, `RESPONSES`, `HANDLER_SETS` for `responsesAdd*`, `TEMPLATES`), `BEHAVIOUR_ROUTES`, the port's comment-stripped source, FIDELITY.md and `PRIORITY_TABLES.trees`. Rules: a `port` entry in its table; no `deferred-23.1` entry (function, engine call or draw site) reached by the trader or escort role, and no pirate-only `port`; every id a `perform*` call can set (`ShipEntityAI.m:350-479`) and every id the port's own `perform(…, "X")` names routed or a cut with an existing row; every other `port` engine call written in the port; every cut on an existing FIDELITY row; tree functions registered and `port` or `cut`; no `RESPONSE_CUTS` response marked `port`. Vacuity floor: more than 100 trader entries and 100 ported entries, the trader tree more than 30 functions. One synthetic failing input per rule.
- **D-18 (Task 2).** The guard scans `src/` (comments excluded) for `name: "<event>"` and the outbound `patrolReportIn(`; a producer behind a `none` fails, and so does a stale label. The 14 labels plans 23-06 to 23-35 made real are now in the manifest.
- **No silent idle (Task 2).** `invoke` (`src/sim/world/step.ts`) holds `entity.nav.behaviour` before each think or event delivery of a `drainAfterThink` module and, after a call that did not throw, pushes `aiFaulted { id, site: "idleFallback" }` when the id moved from routed to unrouted. `AiFaultSite` gains `"idleFallback"` (appended). `steerShip` and `dispatch.ts` are untouched.
- **Cut rows (Task 3).** FIDELITY E-194 amended (the AI's missile and ECM reach and the threat assessment's ECM term) and E-320 to E-337; every manifest cut points at its row; the PROJECT.md Phase 14 row amended and a Key Decisions row "Priority AI recorded cuts and divergences of the trader and escort reach (Phase 23, AI-13, plan 23-25)" added.

## Task Commits

1. **Task 1: the reachability guard (tracer)** - `687aa310` (test)
2. **Task 2 RED: idle-fallback and D-18 tests** - `5b2ad2b7` (test)
3. **Task 2 GREEN: the signal and the producer labels** - `a2443c8f` (feat)
4. **Task 3: FIDELITY rows and the PROJECT amendment** - `2e19e184` (docs)

## Manifest changes (each a truth the port shows, T-23-51)

| Entry | Was | Now | Why |
| --- | --- | --- | --- |
| `functions.getWaypointGenerator` | port | unreached | read only by `configurationSetWaypoint` (`:4695`), pirate interceptor reach; owner Phase 23.1 |
| `functions.setWaypointGenerator` | port | unreached | no Oolite script calls it (OXP interface) |
| `functions.responseComponent_expectWitchspace_shipTargetLost` | port | unreached | installed only behind `oolite_flag_witchspacePursuit` (`:4917-4921`), set only by `Resources/AIs/oolite-assassinAI.js:48`; it is in `RESPONSE_CUTS` |
| `engineCalls.dockEscorts` | port | cut, E-265 | the D-01 stand-in replaces escort release on clearance (plan 23-20) |
| every other `cut` (22) | no row | `fidelity` set | E-194, E-320 to E-325, E-327 |
| 14 events | `none` | their `src/` producers | approachingPlanetSurface, commsMessageReceived, distressMessageReceived, escortAccepted, helpRequestReceived, shipAcceptedEscort, shipAttackedOther, shipAttackerDistracted, shipBeingAttacked, shipBeingAttackedUnsuccessfully, shipLaunchedFromStation, shipWitchspaceBlocked, wormholeSuggested; shipTargetLost gains `src/sim/world/control-impl.ts` |
| `events.escortDock` | owner "plan 23-20: behaviourDockWithStation calls dockEscorts" | none in v2.4 (D-01, E-265) | stale label (plan 23-20); the seed in `tools/ai-harness/ai-reach.ts` fixed too |
| `events.shipWillEnterWormhole` | owner plan 23-19 | none in v2.4 (D-02) | the leaving ship has left when Oolite would post it (`WormholeEntity.m:298`) |

There is no distress cargo-ejection cut in the manifest (plan 23-10 never listed one; JS calls `broadcastDistressMessageWithDumping:NO`, `OOJSShip.m:3663`), so nothing was deleted; the PROJECT row says so. The rerun with `OOLITE_SRC` regenerates the edited manifest byte for byte (curated fields are kept).

## Hand-offs folded, or why not

- **23-04:** the course-hazard body set and the dropped `Ranrot()` jitter are E-336. `stationAllegiance`'s authored-allegiance and turret branches and its per-station cache: no row, because no Wegolite station carries either field and a main station answers `galcop` before the turret test, so nothing observable differs. The scanner's z order fixed at the first `scanner` call: no row, nothing moves within a think phase.
- **23-12:** `allied`, `isEscaping`, `respondToThargoids` and the forgetting branch of `ignorePlayerFriendlyFire` stay `port` (pinned from source lines; Oolite does run them for these roles). `conditionScannerContainsTraderSmugglerEnemy` stays `port`: the smuggler tree uses it, and "no recorded eval" is not Oolite never running it. The held-wormhole odds are E-334, the dead-leader `MothershipUnderAttack` E-335; Infinity or NaN odds are Oolite's own (stated in E-334, no divergence).
- **23-14:** `CanWitchspaceOut`, `MainPlanetNearby` and `SelectedStationNearMainPlanet` stay `port` (no fixture, but reachable). `InInterstellarSpace` E-323, `SunskimPossible` and `ReadyToSunskim` E-321, `WormholeNearby` E-322.
- **23-16:** `SetDestinationToMainPlanet`, `SetDestinationToSelectedStation` and `SetDestinationToWitchpoint` stay `port`. `LeaveEscortGroup` stays `port` (registered no-op; its only caller is out of reach, plan 23-33's escort-release row). The three cut configurations are E-321 and E-322.
- **23-20:** `behaviourSunskim` E-321, `dumpCargo` E-325, `dockEscorts` cut on E-265; the stale `escortDock` label fixed in the manifest and in `ai-reach.ts`.
- **23-22:** `RESPONSE_CUTS` is checked against the manifest (no cut response may be `port`), which moved `expectWitchspace_shipTargetLost` to unreached; `standard_playerWillEnterWitchspace` was already cut (E-327). `CUT_FLAGS` back E-320 (`selfDestructAbandonedShip`) and E-328 (`patrolStation`).
- **23-23:** the trees are read through `PRIORITY_TABLES.trees`; the entries no recorded walk reaches are covered by the guard's registration check, not by a status. The open question on the replayed `shipWillEnterWormhole` delivery is answered on the manifest side (its label now says D-02 posts none); the replay convention itself is left to the model consensus, as 23-23 asked.
- **23-33:** the escort configurations' unwalked target clears (`:4042`, `:4056`, `:4158`, `:4170`) are inside `port` configurations; no status change.
- **23-34:** the player never fleeing is E-329; the player's weapons always online is E-337. The per-ship scanner range: no row, because the content build refuses an authored `scanner_range` (plan 14-03), so every compiled ship has Oolite's default.
- **23-35:** the escort-offer legal copy is E-326. `escortRejected` not posted: no row, no priority-AI response listens (`oolite-priorityai.js:4895-4898`). The mother's `cruiseSpeed` write and the plist AI stack-depth test: no row, no reader in the reach and no JS-AI mother refused.
- **23-37, 23-38:** E-194 gains the ECM term; E-330 (stations and buoys), E-331 (lazy accuracy), E-332 (Thargoid role), E-333 (`setWeapons` aft override); the player-fleeing term is E-329.

## Verification

- Task 1: `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` 12 passed; with `tests/oracles/ai` and `tools/ai-harness/ai-reach.test.ts` under `OOLITE_SRC=/tmp/oolite-7437f22` (checked identical to `git archive 7437f22 src Resources` with `diff -rq`): 261 passed. The tracer gate reran it before Task 2.
- Task 1 mutation: deleting `behaviourFleeCombat` from `BEHAVIOURS` made the real check fail with `functions.behaviourFleeCombat (behaviour): port but in no port table` and `tree trader uses a function no port table registers` (before the stray-name message); restored by `git checkout`.
- Task 2: `tests/sim/npc/idle-fallback.test.ts tests/guards/ai-reachability.test.ts tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/step.test.ts tests/sim/world/self-delivery.test.ts`: 11 files, 637 passed (criterion-5 replays unmoved). `tests/sim/ai tests/sim/world tests/sim/combat tests/sim/npc tests/guards`: 200 files, 6535 passed, 2 skipped.
- Task 2 mutations (R2-M11): without the "before was routed" test, the stay-in, unrouted-to-unrouted and queued-handler cases fail; with a module-wide "already reported" memory, the re-entry and the steering-IDLE cases fail (and the shared memory leaks into later cases). Both reverted from a saved copy.
- Task 3: `tests/guards/ai-reachability.test.ts tests/contract/fidelity.test.ts tests/oracles/ai tools/ai-harness/ai-reach.test.ts` with `OOLITE_SRC`: 4 files, 293 passed (the verbatim excerpt check ran). `tests/guards tests/contract`: 42 files, 585 passed, 1 skipped.
- `docker compose run --rm lint` (full, after the last change): exit 0. `docker compose run --rm typecheck`: exit 0.
- Remote full suite (`wegolite-remote-run.sh run --rm -T test`, snapshot `2e19e184` = HEAD): exit 0 in 374 s; 415 files passed, 1 skipped; 13,561 tests passed, 83 skipped.
- QUAL-12, remote frozen 20-seed acceptance (`run --rm -T test npm run test:acceptance`, snapshot `2e19e184`): **21 of 21 passed**, exit 0 in 92 s.
- Acceptance criteria: the guard file exists; `idleFallback` appears 3 times in `src/sim/events.ts`; `23-25` appears 19 times in FIDELITY.md and twice in PROJECT.md.
- No twin hash, golden or fixture moved; no re-pin.

## TDD Gate Compliance

- **RED** `5b2ad2b7`: 8 of 30 failed. Target "a flagged module entering the idle fallback (AI-13) > should report one idleFallback at the think that moves the ship from a routed id to an unrouted one, and keep the ship on it" failed on `expected [] to deeply equal [ Array(1) ]`; classifier `RED_EVIDENCE_OK` (`target_test_failed`, JUnit). Second target "D-18: every event names its real producer > labels every event with the src files that produce it today" failed with the 14 stale labels; `RED_EVIDENCE_OK`. Semantic assessment: both targets ran and failed on their planned assertions for the intended reasons (no report emitted; labels behind real producers); every other failure was a sibling idle-fallback case on the same missing report; no load, syntax or fixture fault.
- **GREEN** `a2443c8f`: all targets pass.
- **REFACTOR:** none.
- Task 1 is a tracer of test code and data only (`test` commit); Task 3 is documentation and data (`docs` commit).

## Files Created/Modified

- `tests/guards/ai-reachability.test.ts` - the AI-13 guard and the D-18 producer scan.
- `tests/sim/npc/idle-fallback.test.ts` - the no-silent-idle cases.
- `src/sim/events.ts` - `AiFaultSite` gains `"idleFallback"`; the `aiFaulted` doc.
- `src/sim/world/step.ts` - the write-site report in `invoke`.
- `tests/oracles/ai/fixtures/manifest.json` - statuses, producers, owners, FIDELITY pointers.
- `tools/ai-harness/ai-reach.ts` - the `escortDock` seed label and the seed doc.
- `FIDELITY.md` - E-194 amended, E-320 to E-337.
- `.planning/PROJECT.md` - the Phase 14 amendment and the recorded-cuts row.

## Decisions Made

See `key-decisions`. No CHANGELOG entry: nothing a player sees changes (the AI stays off in ordinary play until Phase 23.1, and `aiFaulted` is an unrouted diagnostic).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Ordering] The real FIDELITY-pointer check landed with Task 3**
- **Found during:** Task 1
- **Issue:** the rows the cuts point at are Task 3's; the real check could not pass in Task 1.
- **Fix:** Task 1 shipped the rule with its synthetic inputs and kept it out of the real check; Task 3 added "points every recorded cut at a FIDELITY row that exists".
- **Commits:** `687aa310`, `2e19e184`

**2. [Rule 1 - Bug] Stale or wrong statuses and labels in the manifest**
- **Found during:** Tasks 1 and 2 (the guard's first real run)
- **Issue:** four statuses and sixteen event labels did not match the port (table above).
- **Fix:** corrected; the rerun keeps them.
- **Commits:** `687aa310`, `a2443c8f`

**3. [Rule 2 - Missing critical] Hand-off rows beyond the plan's list**
- **Found during:** Task 3
- **Issue:** plans 23-04, 23-12 and 23-34 handed divergences to this plan that its frontmatter does not list.
- **Fix:** E-334 to E-337; the others are recorded above with the reason they need no row.
- **Commit:** `2e19e184`

**4. [Scope] `tools/ai-harness/ai-reach.ts` edited outside the file list**
- The dispatch asked for the stale `escortDock` producer label to be fixed; the seed lives there.

**Total deviations:** 4 (1 ordering, 1 bug, 1 missing critical, 1 scope). **Impact:** no behaviour change beyond the plan; the extra rows only record existing differences.

## Issues Encountered

- The worktree guard refused compound and heredoc commands with long payloads; edits went through scripts in the session scratchpad.
- The parallel plan 23-24 edits `src/sim/world/population/*`; E-333's Wegolite cell points at `src/sim/world/population/kit.ts:327` (`setWeapons`), which may need re-anchoring if that plan moves the function.

## Known Stubs

None. `BEHAVIOUR_CUTS` in the guard is empty by fact: every id the trader and escort reach requests is routed (COLLECT_TARGET is pirate reach, `deferred-23.1`).

## Threat Flags

None. T-23-51 is mitigated by the guard (statuses against the tables and FIDELITY, a synthetic input per rule, the changes listed above). T-23-52: the signal is an event only for `drainAfterThink` modules, from two locals in `invoke`, nothing hashed or stored; the criterion-5 replays and the 20-seed run are unmoved.

## Open questions

- Whether plan 23-23's replay should drop the leaving ship's recorded `shipWillEnterWormhole` delivery (its open question) stays with the model consensus; the manifest now records that Wegolite posts none (D-02).

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md
- vitest (on demand, Skill tool)

## Next Phase Readiness

Plan 23-26's gate can run the guard as criterion 4's Phase 23 part. Phase 23.1 flips the pirate entries from `deferred-23.1` and must route or cut COLLECT_TARGET; the Phase 26 acceptance can assert no `idleFallback` report.

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*

## Self-Check: PASSED

- Files found: tests/guards/ai-reachability.test.ts, tests/sim/npc/idle-fallback.test.ts.
- Commits found on HEAD (`git log 69b0aae2..HEAD`): 687aa310, 5b2ad2b7, a2443c8f, 2e19e184.
