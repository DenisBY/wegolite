---
phase: 29-planet-and-sun-contact
plan: 02
subsystem: simulation
tags: [combat, collision, stellar, npc, landing, determinism, fidelity]

requires:
  - phase: 29-planet-and-sun-contact
    provides: "plan 29-01: the contact pass for the player and the ledger's stellar branch for ships, pods and plates"
  - phase: 23-npc-priority-ai
    provides: the LAND_ON_PLANET behaviour and stepLandings, which retires a landed ship
provides:
  - "stellarContacts(world, worldStepped, player, layout): contact of NPC ships, free pods and free plates with the planet and the sun"
  - "the landing exemption: a ship whose current behaviour is LAND_ON_PLANET is never destroyed by the planet"
  - "a planet branch of the fight runner, and a cadence test of the contact deaths"
affects: [29-03, 30-cabin-heat, 31-escape-capsules]

actuals:
  tokens: 61010
  tasks: 2
  commits: 2
plan_head_before: 8f5523eba4858423bc4097610cddefc77673cc34
plan_head_after: 8c9958a4df89e863825f2e915b124b001faa1673

tech-stack:
  added: []
  patterns:
    - "A new kill source joins the fight runner as a property of its own, with its own seed, so the older seeds generate what they did"

key-files:
  created:
    - tests/sim/combat/stellar.property.test.ts
    - tests/sim/world/stellar-cadence.test.ts
  modified:
    - src/sim/combat/stellar.ts
    - src/sim/sim.ts
    - src/sim/npc/behaviours/land.ts
    - src/sim/world/population/pirates.ts
    - tests/sim/combat/stellar.test.ts
    - tests/sim/combat/kill.property.test.ts
    - tests/sim/ai/scenarios/departures.scenario.test.ts
    - tests/sim/world/buoy-clearance.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-11-10-add-planet-and-sun-collision.md

key-decisions:
  - "A ship landing on the planet is never destroyed by it (Phase 29, D-01): PROJECT.md row added; the exemption reads the current behaviour only and never covers the sun"

patterns-established:
  - "canCollide is the contact pass's one filter; the pass lists no entity kinds"

requirements-completed: [DEATH-03, QUAL-16]

coverage:
  - id: D1
    description: "An NPC ship, a free pod or a free plate that touches the planet or the sun is destroyed on that tick, and nobody is credited or paid"
    requirement: DEATH-03
    verification:
      - kind: unit
        ref: "tests/sim/combat/stellar.test.ts#another body touches the planet / the sun"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/stellar.property.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/kill.property.test.ts#random fights across a planet's surface (DEATH-03, Phase 29)"
        status: pass
    human_judgment: false
  - id: D2
    description: "A landing ship lands on the station's side, the witchpoint side, the far side and the +y side; it dies at the sun, and at the planet once it avoids a collision"
    requirement: DEATH-03
    verification:
      - kind: integration
        ref: "tests/sim/ai/scenarios/departures.scenario.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/stellar.test.ts#a ship landing on the planet (D-01, D-02)"
        status: pass
    human_judgment: false
  - id: D3
    description: "No arrival or launch pose of the 2,048 systems and no planet launch of an NPC hull is in reach of a body"
    requirement: DEATH-03
    verification:
      - kind: unit
        ref: "tests/sim/world/buoy-clearance.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/combat/stellar.test.ts#should leave every hull of the NPC catalogue alone where it launches from the planet"
        status: pass
    human_judgment: false
  - id: D4
    description: "The contact deaths of an NPC ship and of the player fall on the same steps with the same hashes at 30, 60 and 144 Hz"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/sim/world/stellar-cadence.test.ts"
        status: pass
    human_judgment: false

duration: 31min
completed: 2026-12-16
status: complete
---

# Phase 29 Plan 02: NPC contact with the planet or the sun Summary

**NPC ships, free pods and free plates are destroyed on contact with the planet or the sun with nobody credited, while a ship whose current behaviour is LAND_ON_PLANET lands on every side of the planet.**

## Performance

- **Duration:** about 31 min, the remote suite included
- **Started:** 2026-12-16T11:52:49Z
- **Tasks:** 2 of 2
- **Files:** 14 (2 created, 12 modified, one of them moved)

## Accomplishments

- `stellarContacts` now takes the world. After the player it walks the live store in ascending id, only on a tick that stepped the world. `canCollide` is its one filter, and each target gets at most one record.
- The landing exemption (D-01) is one condition on the current behaviour, for the planet alone. It ignores the saved behaviour and the leader that a ship follows (D-02).
- The landing scenario runs for four directions. All four end at the surface with no `shipDestroyed`, no debris and no credit.
- The fight runner has a planet property of its own. `recordEvents` and `mutualKillsOf` are relaxed only there: within the planet's reach or, for a pod or plate, when a hit of that step may have destroyed it.
- FIDELITY has the new row and excerpt E-412. E-273, E-401 and the contact row say what the game does now. The planet-and-sun todo is closed.

## Task Commits

1. **Task 1 (tracer): destroy ships, pods and plates on contact, spare a lander** - `b79dc723` (feat)
2. **Task 2: hostile input, every system's poses, three frame rates** - `8c9958a4` (test)

Task 1's tests were written first. With only the signature changed, 16 of the 57 cases failed, all on assertions about the missing contact. All four landing directions passed at that point, because nothing destroyed a lander yet; mutation 1 below shows that they can fail. Task 1 is one commit, as the plan asks, so there is no separate RED commit. Task 2 adds tests only, and they found no defect in the code.

## Measurements

| Reading | Value |
|---------|-------|
| Landing tick, station's side | 3,348 |
| Landing tick, witchpoint side | 3,233 |
| Landing tick, far side | 3,017 |
| Landing tick, +y side | 3,136 |
| Pinned step of the Viper's death | 140 (its thrust brakes the 350 m/s drift) |
| Pinned step of the player's death | 205 (cause `stellar`, `planet`) |
| Taken by the planet in the fight property (50 runs) | 67 ships; 432 pods and plates |

The three new landing ticks equal the ones that the plan review measured.

## Verification

All runs are in Docker.

| Check | Result |
|-------|--------|
| Task 1 verify (tests, guards, fidelity contract, lint, typecheck), just before its commit | exit 0, 805 passed, 1 skipped |
| Task 1's tests again on `8c9958a4` | exit 0, 805 passed, 1 skipped |
| Task 2 verify (tests, lint, typecheck), just before its commit | exit 0, 27 passed |
| remote `test` on `8c9958a4` | exit 0 in 611 s: 17,943 passed, 175 skipped; its second Vitest run 348 passed |
| `npm run test:oolite-src` at the pinned tree `7437f22a` | exit 0, 1,620 passed |
| `git diff --name-only 0240c5c5 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` | prints nothing |

**No hash, golden or twin pin moved.**

### Guard mutations

Each ran once on a scratch copy; the copies are deleted.

| Mutation | Result |
|----------|--------|
| 1. The exemption removed from the pass | fails all four landing directions and two unit cases |
| 2. The entity half of the pass removed | the fight property fails with 0 ships and 0 pieces; the cadence test and the pass property fail too |
| 3. An edit of `death-cadence.test.ts` | `git diff --quiet 0240c5c5` exits 1 on the edited copy, 0 on the repository |
| 4. The exemption also reads the saved behaviour (extra check) | fails the AVOID_COLLISION case |
| 5. The exemption follows the leader (extra check) | fails the escort case |

The seeds 20261116, 20261604 and 20261709 and the floors of their properties are unchanged.

## Decisions Made

None beyond the plan. The PROJECT.md row "A ship landing on the planet is never destroyed by it (Phase 29, D-01)" records D-01 and D-02.

## Deviations from Plan

One, in the order of work: the tracer gate was not run between the two tasks. Task 1's verify passed on the same content just before its commit, and Task 2 was started on that result. Task 1's tests were run again only after Task 2's commit, and passed. Lint and typecheck were rerun with Task 2.

## Issues Encountered

None.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

Plan 29-03 can start. The three acceptance runs (`test:acceptance`, `:collisions`, `:traffic`) and the soak reading of real landers were not run here: they belong to plan 29-03.

DEATH-03 and QUAL-16 are not ticked in REQUIREMENTS.md; the orchestrator settles shared tracking after the merge.

## Self-Check: PASSED

Both created files and the moved todo exist, and both commits are ancestors of HEAD.
