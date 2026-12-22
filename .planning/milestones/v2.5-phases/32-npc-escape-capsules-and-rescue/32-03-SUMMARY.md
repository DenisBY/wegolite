---
phase: 32-npc-escape-capsules-and-rescue
plan: 03
subsystem: sim/world debris
tags: [debris, wreckage, entity-cap, fidelity]

requires: []
provides:
  - "wreckAdmitted on DEBRIS_ENTITY_LIMIT (243 live admitted, 244 refused); WRECKAGE_ENTITY_LIMIT removed"
  - "FIDELITY E-74 and the PROJECT.md debris row rewritten; CHANGELOG Fixed line; todo 2026-12-11-wrecks-never-spawn-in-busy-systems completed"
  - "debris-reserve measurement rerun: W 21, reserve 104"
affects: [32-14 entity budget, traffic acceptance R6/R7]

actuals:
  tokens: 37000 # chars/4 over the realized diff (149,858 chars; the padded FIDELITY table rows dominate)
  tasks: 2
  commits: 1 # measured before the SUMMARY commit: git rev-list --count plan_head_before..HEAD

plan_head_before: 43962e54f540ed5276672c3243a92d70f80c60c3
plan_head_after: 1a051f71f8b656baca94a6cd9db8b9fb57497c21

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/todos/completed/2026-12-11-wrecks-never-spawn-in-busy-systems.md
  modified:
    - src/sim/world/debris.ts
    - tests/sim/world/debris-cap.test.ts
    - tests/sim/world/debris-cadence.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md

key-decisions:
  - "Wrecks share the 0.95 debris gate (D-05 option a): Oolite's 0.50 x 1,024 gate is not scaled to 128, because no stock Oolite system reaches it and the scaled gate refused every wreck in a busy system"
  - "The PROJECT.md debris row title became 'pods, plates and wreckage below 0.95 x 256'; FIDELITY E-73 and E-354, which quote that title, were updated with it"

patterns-established: []

requirements-completed: [AI-10]

coverage:
  - id: D1
    description: "A ship killed in a busy world (134 live) throws all its wrecks; at 243 live one wreck is admitted and the next refused, at 244 none, with the same draws"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/world/debris-cap.test.ts#throws every wreck in a busy world of 134 live, as in an empty one"
        status: pass
      - kind: unit
        ref: "tests/sim/world/debris-cap.test.ts#spawns a wreck at 243 live and refuses the next; spawns none at 244"
        status: pass
      - kind: unit
        ref: "tests/sim/world/debris-cadence.test.ts#sheds pieces at the cap identically at every cadence"
        status: pass
    human_judgment: false
  - id: D2
    description: "Worlds below 128 live draw, spawn and hash as before (goldens and combat suites unchanged); the three acceptance runs pass"
    verification:
      - kind: unit
        ref: "docker compose run --rm test npx vitest run tests/sim/world tests/sim/combat tests/golden tests/contract"
        status: pass
      - kind: integration
        ref: "wegolite-remote-run.sh run --rm test (full suite, 1a051f71)"
        status: pass
      - kind: integration
        ref: "npm run test:acceptance, test:acceptance:collisions, test:acceptance:traffic (remote, 1a051f71)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Debris reserve unchanged: W 21, reserve 104"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/debris-reserve.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "E-74, the PROJECT.md row, the CHANGELOG line and the todo move in the code's commit"
    verification:
      - kind: other
        ref: "git log -1 --name-only --no-renames 1a051f71; tests/contract/fidelity.test.ts"
        status: pass
    human_judgment: false

duration: 1h 12m
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 03: The wreck gate in busy systems Summary

**Wrecks now share the 0.95 x 256 debris gate (`wreckAdmitted` on `DEBRIS_ENTITY_LIMIT`: 243 live admitted, 244 refused), so a ship killed in a busy system such as Dizaoner (134 live) throws its burning wrecks; the reserve stays at W 21 and reserve 104.**

## Performance

- **Duration:** 1h 12m (about 50 min of it the remote full suite and the three acceptance runs)
- **Started:** 2026-12-20T05:21:09Z
- **Completed:** 2026-12-20T06:33:40Z
- **Tasks:** 2
- **Files modified:** 8 (one of them the todo, moved)

## Accomplishments

- `wreckAdmitted` (`src/sim/world/debris.ts:477`) compares `liveEntityCount(world)` with `DEBRIS_ENTITY_LIMIT`, once per wreck after its draws. `WRECKAGE_ENTITY_LIMIT` is deleted, and the module doc, `wreckAdmitted`'s doc and `spawnWreck`'s doc say why (E-74). The pinned `tests/measure/repop-soak-rules.ts` keeps its historic comment.
- `debris-cap.test.ts`: the threshold case names only the 0.95 limit. Two new cases: "throws every wreck in a busy world of 134 live, as in an empty one" and "spawns a wreck at 243 live and refuses the next; spawns none at 244". `victim.rng.combat` is the same in the 243, 244 and free worlds.
- Guard mutation: with `wreckAdmitted` restored to `< 0.5 * MAX_ENTITIES`, the 134-live and 243-live cases fail (2 failed, 5 passed). With the fix they pass again.
- FIDELITY E-74: the row (anchor `debris.ts:477`, Oolite `ShipEntity.m:8047`, the T1 wording with Dizaoner's 15 of 15 and 57 of 57) and a detail paragraph under its excerpt. PROJECT.md: the row's title and one Phase 32 sentence. CHANGELOG: an `[Unreleased]` Fixed line. The todo moved with a "Closed by plan 32-03" line. All of this is in commit `1a051f71`.

## Measurements (Task 2)

- `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts` on the committed tree printed `DEBRIS-RESERVE W=21 record=anaconda ceiling=21 reserve=104 limit=152`; 6 of 6 passed. That is W 21 and reserve 104, as expected. No tracked file changed.

## Verification

- Task 1 verify (local Docker): `vitest run tests/sim/world/debris-cap.test.ts tests/sim/world tests/sim/combat tests/golden tests/contract` passed 152 files: 5,562 tests passed and 3 skipped. `lint` (eslint and prettier --check) and `typecheck` exited 0.
- No golden, twin hash or fixture moved, so no re-pin was needed.
- Remote full Vitest suite (`wegolite-remote-run.sh run --rm test`, snapshot `1a051f71`): exit 0 in 692 s. 564 files passed and 1 was skipped; 18,702 tests passed and 176 were skipped. The second project passed 348 of 348.
- 20-seed acceptance (`npm run test:acceptance`, remote, `1a051f71`): exit 0, 21 of 21 passed, 105 s.
- Collisions-on acceptance (`npm run test:acceptance:collisions`, remote, `1a051f71`): exit 0, 21 of 21 passed, 112 s.
- Traffic acceptance (`npm run test:acceptance:traffic`, remote, `1a051f71`): exit 0, 21 of 21 passed (20 seeds plus run floors), 2,238 s. Totals: `{"witchpointArrivals":12,"stationTrafficLaunches":35,"planetLaunches":41,"shipsDestroyed":18,"thinksPerLivedPriorityShip":2}`.
- Preservation gate (`PLAN_START=43962e54`): exit 0. Nothing changed in `package.json`, `package-lock.json`, `src/sim/world/limits.ts`, `tests/acceptance`, `src/render` or `src/app`.

## Task Commits

1. **Task 1: a ship killed in a busy world throws its wrecks, with E-74, PROJECT.md, the CHANGELOG and the todo**: `1a051f71` (fix)
2. **Task 2: rerun the reserve measurement**: no commit (measurement only, recorded here)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Test asserting the old rule] `debris-cadence.test.ts` expected no wreck at 240 fillers**
- **Found during:** Task 1 (verify run)
- **Issue:** "sheds pieces at the cap identically at every cadence" asserted `counts.wrecks === 0`, with the comment "wreckage needs fewer than 128". Under the shared gate, the 240-filler kill admits the first four pieces of the release order (pods, then wrecks, then plates), and one of them is a wreck.
- **Fix:** the case now works out the count of each kind from the rule (`room = 244 - CAPPED_FILLERS`, filled in release order from the free kill's counts) and requires at least one wreck. The cross-cadence equality is unchanged.
- **Files modified:** `tests/sim/world/debris-cadence.test.ts`
- **Committed in:** `1a051f71`. So `git log -1 --name-only --no-renames` on the code's commit lists eight paths, not the seven in the plan's criterion. The extra path is this test, kept in the same commit so that no commit has a failing test.

**2. [Rule 3 - Contract test] FIDELITY E-73 and E-354 quote the PROJECT.md row title**
- **Found during:** Task 1
- **Issue:** `tests/contract/fidelity.test.ts` requires the PROJECT.md text that each divergence quotes to exist. E-73 (pods and plates) and E-354 (a dump into a full world) quoted the old title "... wreckage below 0.50 x 256".
- **Fix:** both quotes now use the new title "Debris is shed per piece at the entity cap: pods, plates and wreckage below 0.95 x 256". No other cell of those rows changed. The PROJECT.md row's outcome cell also names "Phase 32 plan 32-03".
- **Files modified:** `FIDELITY.md`, `.planning/PROJECT.md`
- **Committed in:** `1a051f71`

**3. [Plan criterion defect] `rg -c 'at 243 live and refuses the next; spawns none at 244'` prints 2, not 1**
- The existing pod case "spawns one pod at 243 live and refuses the next; spawns none at 244" already matched at HEAD: the count at `43962e54` was 1, not 0 as the criterion says. The new wreck case is the only added match, and `rg -c 'wreck at 243 live and refuses the next; spawns none at 244'` prints 1. The pod case was not renamed.

---

**Total deviations:** 2 auto-fixed (1 Rule 1, 1 Rule 3), plus 1 defect in a plan criterion.
**Impact on plan:** both fixes follow directly from the gate change. No scope creep.

## Issues Encountered

None.

## Known Stubs

None.

## Notes for later plans

- `docs/PERFORMANCE.md:383` still records what the Phase 26 soak saw ("None appeared in Dizaoner: it starts above the 128 entities of the 0.5 gate"). It is a dated measurement record and was left unchanged; the todo it names is now completed.
- The todo's frontmatter still lists `WRECKAGE_ENTITY_LIMIT` under `files:` (historic).

## Next Phase Readiness

Plan 32-14's entity budget can count wrecks under the debris gate. The remaining Phase 32 plans can go ahead.

## Self-Check: PASSED

- FOUND: `src/sim/world/debris.ts`, `tests/sim/world/debris-cap.test.ts`, `.planning/todos/completed/2026-12-11-wrecks-never-spawn-in-busy-systems.md`
- FOUND: commit `1a051f71` on this branch
- Acceptance criteria rerun: `WRECKAGE_ENTITY_LIMIT` in src/tests (except the pinned measure file) 0; `wreckAdmitted` on `DEBRIS_ENTITY_LIMIT` 1; `wreck at 127 live` absent; `wreckage below 0.50` absent from PROJECT.md; E-74 row with Dizaoner 1; todo moved; reserve W 21 / 104; no tracked file changed by Task 2.
