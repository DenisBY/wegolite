---
phase: quick-261209-mow
plan: 01
subsystem: sim/ai priority docking, sim/world escort release
tags: [ai, docking, escorts, fidelity, D-01, E-265]
status: complete
requires: [quick-261209-ode]
provides:
  - ShipControl.dockEscorts and dockEscortsFor (the engine's dockEscorts)
  - the release clause of behaviourDockWithStation
affects: [FIDELITY E-265, E-301, E-206, E-300, PROJECT.md D-01 and AI-13 rows, CHANGELOG]
tech-stack:
  added: []
  patterns: [actor-guarded cross-ship control member, group leave through addGroupMember only]
key-files:
  created: []
  modified:
    - src/sim/ai/priority/behaviours.ts
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/requests.ts
    - src/sim/world/group-members.ts
    - tests/sim/world/control.test.ts
    - tests/sim/ai/priority/behaviours.replay.test.ts
    - tests/sim/ai/priority/escort.replay.test.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/residuals.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/scenarios/escort.scenario.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/guards/ai-reachability.test.ts
    - tools/ai-harness/ai-reach.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
decisions:
  - "Escort release on docking clearance ported back (owner, 2026-12-09): literal Oolite trigger, APPROACH_COORDINATES with docking_stage >= 2 and an escort group of more than the mother; the stand-in's stage-4 first answer makes it come earlier (measured 6110 m out), recorded as an E-265 clause"
  - "escortDock is posted at once with n = i * 3 + 1.5; no timer, no saved, hashed or snapshot field"
metrics:
  duration: about 1 h
  completed: 2026-12-09
estimate:
  tokens: 180000
  tasks: 3
actuals:
  tokens: 14700
  tasks: 3
  commits: 3
plan_head_before: f622e9dfb7b7a078d2f968c366e1e27027853a10
plan_head_after: 9d8b1564
---

# Quick Task 261209-mow Plan 01: Port Oolite's escort release at docking Summary

A docking mother cleared with `APPROACH_COORDINATES` at docking stage 2 or more now releases her escorts through Oolite's `dockEscorts` (`ShipControl.dockEscorts` into `dockEscortsFor`): each escort leaves her group through `addGroupMember`, loses her as owner and gets `escortDock` (`n` = `i * 3 + 1.5`). `escort/escort-dock` replays whole with no excluded think, and the populated soak g0-s166 reading 1 now passes every frozen check: escort 124 survives and `d28OutsideShape` is 0.

## Commits

| Task | Commit | Type | What |
| --- | --- | --- | --- |
| 1 (RED) | `984fda92` | test | world `dockEscorts` cases, release-clause replays, whole `escort/escort-dock` replay, populated-twin scenario; failing |
| 1 (GREEN) | `ab8f4b79` | feat | the clause, `ShipControl.dockEscorts`, `dockEscortsFor`, replay control and call sets, two measured fifo residuals, manifest/seed/guard labels |
| 2 | `9d8b1564` | docs | FIDELITY E-265, E-301, E-206, E-300; PROJECT.md D-01 and AI-13 rows; CHANGELOG; `group-members.ts` header |
| 3 | this commit | docs | SUMMARY |

No twin re-pin commit: nothing moved.

**Tested commit:** `9d8b1564`. Every remote run below used that snapshot. The only commit after it is this SUMMARY (documentation only).

## RED run (local, `984fda92` working tree)

`docker compose run --rm test npx vitest run tests/sim/world/control.test.ts tests/sim/ai/priority/behaviours.replay.test.ts tests/sim/ai/priority/escort.replay.test.ts tests/sim/ai/scenarios/escort.scenario.test.ts`: `Tests 11 failed | 211 passed (222)`. Each failure came from the missing release.

- `ShipControl member set`: the control has no `dockEscorts` key.
- The 4 `dockEscorts (...)` world cases: `createShipControl(...).dockEscorts is not a function`.
- Scenario: `release?.motherLive` was false. The escorts' owners were cleared only after the boa was removed, so they were still owned when she was captured.
- `behaviourDockWithStation ... every recorded eval`: at `escort/escort-dock #114`, ship 1, tick 273, the calls lacked `dockEscorts`.
- Release on the recorded stage-2 answer, and the one-escort narrowed facts: `dockEscorts` was missing from the calls.
- `escort/escort-dock` whole replay: `tick 273 ship 2 wake: 7232 != 346`.
- The escort-dock comparison case: `[2, "wake", 346]` was not compared.

Four negative cases passed at RED, as they should. These were stage 1, `APPROACH`, `BACK_OFF`, and calm-dock with no escorts.

Typecheck was not run on the RED commit; it was expected to fail, because the member was not in the interface yet.

## GREEN (local, Docker)

- Targeted set of the plan's verify block, at `ab8f4b79` plus the residual pin: `Test Files 38 passed (38)`, `Tests 2033 passed (2033)`, exit 0.
- `docker compose run --rm typecheck`: clean. `docker compose run --rm lint`: `All matched files use Prettier code style!`
- All eight grep gates gave their expected values (1, 1, 1, 1, 0, 0, 0, 0). The manifest node gate exited 0.
- The first GREEN run failed only on the `escort/escort-dock` residual check. It measured exactly two residuals, `{tick 273, from 1, to 2, escortDock}` and `{tick 273, from 1, to 3, escortDock}`. Both are pinned in `tests/sim/ai/priority/residuals.ts` as `kind: "fifo"`. Cause: `dockEscorts` posts `escortDock` inside the mother's think (`doScriptEvent`, `ShipEntity.m:12130`), and Wegolite runs the escorts' handlers in the per-think FIFO drain (D-16). Nothing else was pinned.
- The timeline control's write `escorts: []` was enough. No `joins` mapping was needed, because the fixture's mother has no facts group.

## Release distance (Task 2 step 1)

A scratch script, `/tmp/261209-mow/measure.ts`, was run with `docker compose run --rm -v /tmp/261209-mow:/scratch test npx tsx /scratch/measure.ts`. It ran the epoch-25 Lave twin with the pirates removed.

- Ships: boa 105 (radius 58.5) with escorts mamba-escort 106 and sidewinder-escort 107. The station radius is 779.4.
- Release: tick 3734, boa live, **6108.7 m** from the station centre, recorded as 6110 m. The escorts were at 6278 m and 6384 m.
- The BACK_OFF ring: 2617.2 m.
- Removals: boa at tick 15872, escorts at 17925 and 18741.
- `shipDestroyed`: 0.

## Remote evidence (snapshot `9d8b1564`, run one at a time)

| Command | Result | Exit line |
| --- | --- | --- |
| `wegolite-remote-run.sh run --rm test` (full unit suite) | `Test Files 484 passed, 1 skipped (485)`, `Tests 16295 passed, 173 skipped (16468)` | `exit=0 elapsed=573s snapshot=9d8b1564` |
| `... run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts tests/e2e/traffic.spec.ts"` | `6 passed (2.4m)` | `exit=0 elapsed=150s snapshot=9d8b1564` |
| `... run --rm test npm run test:acceptance` | `Tests 21 passed (21)` | `exit=0 elapsed=99s snapshot=9d8b1564` |
| `... run --rm test npm run test:acceptance:collisions` | `Tests 21 passed (21)` | `exit=0 elapsed=104s snapshot=9d8b1564` |
| `... run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/soak.measure.ts -t "reading run 1"` | `Tests 1 passed, 8 skipped (9)` | `exit=0 elapsed=890s snapshot=9d8b1564` |

## Twin hashes

`docker compose run --rm test npx vitest run tests/app/session/tick-parity.test.ts` (local, `9d8b1564`): `Tests 32 passed (32)`. `POPULATED_AI_HASH` `d12b7c97` and every other twin hash held. The browser twin (`traffic.spec.ts`, inside the remote e2e run) passed on the same pin. Nothing was re-pinned, and `tests/app/session/tick-parity.test.ts` and `tests/e2e/traffic.spec.ts` are untouched.

## Soak reading 1 (g0-s166) against the 25-15 baseline

`SOAK-SUMMARY reading 1: ticks 432000, peak 167 live (raise rule >= 200), stepSim mean 2.016 ms p99 3.100 ms (budget 8.3), destroyed 18 {"2":0,"3":0,"4":12,"5":0,"1a":3,"1b":3}, hash 08892a96`

| Measure | 25-15 reading 1 (`a3cfb840`) | This run (`9d8b1564`) |
| --- | --- | --- |
| `d28OutsideShape` | 1 (fails) | **0** (passes) |
| Class 4 (station mouth) | 8 | 12, all inside the D-28 shape (stages 8 and 9) |
| Ships destroyed | 13 | 18 |
| Escort 124 | killed at tick 408768 (pre-queue `BACK_OFF` through the hull) | **survives** (not among the kills) |
| Peak live | 167 | 167 |
| `stepSim` mean / p99 | 1.941 / 2.881 ms | 2.016 / 3.100 ms |
| Final hash | `af9249c5` | `08892a96` |
| `aiFaulted`, `aiDropped`, repairs, non-finite, asleep, unaccounted | all clean | all clean (`asleep` [], `SOAK-LAUNCH` 0 exempted) |
| Departures (docked, jumped, landed) | 37, 4, 9 | 33, 4, 9 |

Released escorts among the kills:

- Class 4, all inside the shape: cobramk1 112 at stage 8, mamba-escort 150 at stage 8, cobramk1-alt 125 at stage 9.
- One kill outside class 4: gecko escort 111 died at tick 133530 (class 1b) in a collision with boa-mk2 108. Both ships were flying `AVOID_COLLISION` toward the station at stage 4, 2795 m from the centre, at a relative speed of 903 m/s. The boa later died at the station mouth (tick 160390, stage 9). This is the effect the plan expected: escorts now fly the corridor beside their mother, with no `id_lock` (E-343). It is reported here and was not fixed. No threshold or detector was touched.

The soak passed with exit 0. The run does not by itself show whether the extra class-4 deaths come from the release or from the changed trajectories. Every one of them is inside the D-28 shape.

## Deviations from Plan

1. **[Plan reading] World test scene for "outside the group".** The plan named an escort "owned by the mother but in another group" and one with no group. The test adds a third escort that the mother's group lists, at slot 2. This shows that the group-listed escort comes first and the other two continue the index by slot: n = 1.5, 4.5 and 7.5. The expected values come from `escort-order.ts`'s rule and Oolite's delay formula.
2. **FIDELITY.md table re-padded.** The E-301 cell grew past the table's widest Fidelity cell, so Prettier re-aligned every row of the table: 352 lines change, whitespace only. `git diff -w` shows 5 changed lines, which are the four rows and the separator. Plans 25-12 and 25-15 had the same re-pad.
3. **Release-distance measurement used `tsx`, not vitest.** The plan allowed either a scratch script or the scenario's value. A vitest run of a file under `/scratch` is outside the config's include, so the script ran with `npx tsx` in the `test` container. Nothing was added to the repository.

## Open items

- The apart-group residual of the release is recorded in FIDELITY E-301. For a mother whose escort group is apart from her own group (`addedAsGroup`), Oolite's `setGroup:nil` keeps the released escort in her group, while Wegolite's one `groupId` removes it from both.
- The founder half is recorded in E-206. Oolite's walk would also release plain members of a founder's group; Wegolite releases only the escorts she owns.
- A new corridor collision appeared in the soak: escort 111 against its boa, at stage 4. See above. The soak passes, so it is reported only. A faithful queue (WORLD-13) or an `id_lock` port (E-343) is where it would be addressed.

## Known Stubs

None.

## Threat Flags

None. The new cross-ship member is covered by T-261209-mow-01 (the `actor(id)` guard, pinned by the refusal case) and T-261209-mow-02 (the group writes go only through `addGroupMember`; `tests/guards/group-membership.test.ts` passes).

## Self-Check: PASSED

- The files listed above exist, and so does `src/sim/world/requests.ts` with `dockEscortsFor`.
- Commits `984fda92`, `ab8f4b79` and `9d8b1564` are ancestors of HEAD.
