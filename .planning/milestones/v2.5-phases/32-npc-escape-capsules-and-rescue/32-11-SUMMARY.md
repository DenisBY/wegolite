---
phase: 32-npc-escape-capsules-and-rescue
plan: 11
subsystem: sim/world eject, NPC dump and death release; sim/combat jettison
tags: [escape-capsule, jettison, npc-dump, salvage, death-release, shuttle-ai, crew]

requires:
  - phase: 32-04
    provides: "spawnCapsule, CapsuleModel, DebrisContent.capsule"
  - phase: 32-06
    provides: "createShuttleAi and the createShuttleAi( guard rule"
  - phase: 32-07
    provides: "launchCapsule(world, dumper, source, crew, model, tick, stream, ai, owner), the crew branch of dumpItem:"
  - phase: 32-08
    provides: "HoldPod.crew through scoopUp, stowCaptures and npcHoldScoop; currentHold returning crewed entries"
provides:
  - "ejectPod's crew branch: a hold entry with a crew leaves as an escape capsule through launchCapsule with EjectSource.capsule, createShuttleAi(tick + 1) and owner NO_ENTITY, then podEjected and the cargo-dumped broadcast"
  - "EjectSource.capsule (optional): the capsule model a crewed entry needs; absent, ejectPod refuses such an entry before any draw"
  - "releaseCrewedCapsule(world, model, crew, piece, tick) in src/sim/world/eject.ts: the salvager-death release through spawnCapsule at the scatter pose"
  - "CapsuleRelaunch and releaseDebris's optional relaunch parameter; releaseDebris's hold typed (HoldPod | null)[]"
  - "stepPlayerJettison and dumpOneNpcPod choose the capsule model for a crewed front entry; killShip passes releaseCrewedCapsule"
  - "src/sim/world/eject.ts on the createShuttleAi( guard list with its flag story"
affects: [32-12 docking settlement, 32-13 FIDELITY row on the relaunched capsule's speed, 32-14 switch-on, phase verifier]

actuals:
  tokens: 161900 # chars/4 over the realized diff: code and tests 49,094 chars (12,300); FIDELITY.md 598,607 chars (149,600), whose padded rows are rewritten whole for 27 line-number moves
  tasks: 2
  commits: 4 # measured before the SUMMARY commit: git rev-list --count plan_head_before..HEAD

plan_head_before: 6cef87800868f0af9243b1f98dde6717014df3b2
plan_head_after: 852bfed553b375eb9341899e2631c3f2bcf9ab49

tech-stack:
  added: []
  patterns:
    - "A leaf module (debris.ts) takes a spawn function as a parameter from its caller (kill.ts) instead of importing the module that owns it, so the module graph stays acyclic"

key-files:
  created:
    - tests/sim/combat/jettison-capsule.test.ts
    - tests/sim/world/npc-dump-capsule.test.ts
    - tests/sim/world/salvager-death-capsule.test.ts
  modified:
    - src/sim/world/eject.ts
    - src/sim/combat/jettison.ts
    - src/sim/world/npc-dump.ts
    - src/sim/world/debris.ts
    - src/sim/world/kill.ts
    - tests/guards/priority-ai-unspawned.test.ts
    - FIDELITY.md (line references only)

key-decisions:
  - "The capsule model reaches ejectPod as an added optional EjectSource.capsule, not as a replacement of EjectSource.model: the crew branch is selected by the pod (pod.crew), so a crewless pod keeps exactly its old source and path"
  - "CapsuleRelaunch takes (world, model, crew, piece, tick), the helper's own signature, so kill.ts passes releaseCrewedCapsule itself and debris.ts reads the capsule model from its own content"
  - "A refused crewed jettison: no capsule model returns no event (as a missing pod model), the debris gate returns jettisonRefused cap; the entry stays with its crew in both"

patterns-established:
  - "Every relaunch of a scooped capsule builds createShuttleAi(tick + 1) in src/sim/world/eject.ts and uses NO_ENTITY, Wegolite's self-owner"

requirements-completed: [AI-17, LAW-05]

coverage:
  - id: D1
    description: "The player's jettison of a scooped capsule relaunches it as an escape capsule with a copy of its crew, a fresh shuttle AI, no owner, CLASS_CARGO, at 100 m/s along the eject normal plus the ship's speed, nose along the normal, with podEjected and the cargo-dumped broadcast"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison-capsule.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A crewed jettison with no capsule model sends no event, one at the debris cap sends jettisonRefused cap; the entry stays with its crew in both"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison-capsule.test.ts#a refused jettison of a scooped escape capsule"
        status: pass
    human_judgment: false
  - id: D3
    description: "An NPC's dump of a salvaged capsule relaunches it the same way; with no capsule model the dump does nothing and the entry stays"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/world/npc-dump-capsule.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "A salvager destroyed with a scooped capsule releases it as a flying capsule at the scatter pose a pod would have had, every other piece unchanged; without a capsule model it is a pod of slaves"
    requirement: "AI-17"
    verification:
      - kind: unit
        ref: "tests/sim/world/salvager-death-capsule.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "Crewless jettisons, dumps and death releases are unchanged (same hashes, draws and spawns with or without the capsule model); no golden moved"
    verification:
      - kind: unit
        ref: "tests/sim/combat/jettison-capsule.test.ts#should hash the same, tick by tick, as without the capsule model"
        status: pass
      - kind: unit
        ref: "tests/golden (local and the remote full suite)"
        status: pass
    human_judgment: false

duration: 165min
completed: 2026-12-21
status: complete
---

# Phase 32 Plan 11: The relaunch of a scooped escape capsule Summary

**A scooped escape capsule in any hold now leaves it as a flying escape capsule again: the player's jettison and an NPC's dump throw it out through `ejectPod`'s crew branch (plan 32-07's `launchCapsule`, a fresh shuttle AI, no owner, the cargo-dumped broadcast), and a salvager destroyed with one aboard releases it as a capsule at the scatter pose a pod would have had. Crewless jettisons, dumps and death releases are unchanged.**

## Performance

- **Duration:** 165 min (about 70 min of it waiting for the remote test machine's lock and the 33-minute traffic run)
- **Started:** 2026-12-20T21:51:21Z
- **Completed:** 2026-12-21T00:37:00Z
- **Tasks:** 2
- **Files modified:** 10 (5 source, 1 guard, 3 new tests, FIDELITY.md line references)

## Accomplishments

- `ejectPod` (`src/sim/world/eject.ts`): a pod with a crew takes the crew branch. It opens the same stateless `eject` fork per dumper and tick, calls `launchCapsule(world, dumper, source, crew, source.capsule, tick, stream, createShuttleAi(tick + 1), NO_ENTITY)` unchanged (contract R2-27: the caller builds the AI and picks the owner; no double recoil), then queues `podEjected` and sends the `cargoDumpedNearby` broadcast of `dumpCargoItem:` (`ShipEntity.m:10891-10900`). It draws the six jitter values and no tumble, and it draws no `abandon` or `crew` value. Without `source.capsule` a crewed pod is refused before any draw.
- `EjectSource.capsule?: CapsuleModel`: the capsule model is **added to `EjectSource`** (not selected in place of `model`). The branch is chosen by the pod (`pod.crew`), so a crewless pod keeps exactly its old source and path. The module doc says so and cites `:10958-10961` and `:10977-10983`.
- `stepPlayerJettison` passes `options?.combat?.debris?.capsule`. A crewed front entry with no capsule model returns no event and changes nothing. A refusal at the debris gate returns `jettisonRefused` with reason `cap` (R1-64). In both cases the entry stays in the hold with its crew.
- `dumpOneNpcPod` passes `content.capsule` and refuses (returns undefined, nothing changed) when a crewed front entry has none. A kind with no `aft_eject_position` puts the capsule one **capsule** radius behind the box, because Oolite's `jcr` is the radius of what leaves (`:10922`).
- **The death-release helper is `releaseCrewedCapsule(world, model, crew, piece, tick)`**, exported from `src/sim/world/eject.ts`. It spawns through `spawnCapsule`, which asks `debrisAdmitted` first, at the scatter position, velocity and orientation. It uses the model's `CLASS_CARGO`, stores a copy of the crew (the spawn copies it), builds `createShuttleAi(tick + 1)`, sets owner `NO_ENTITY` and temperature 0 (the ejecta temperature is not drawn, FIDELITY E-353).
- `releaseDebris` takes an optional last parameter, `relaunch?: CapsuleRelaunch`. In the pod loop a surviving entry takes the same survival draw and the same 13 `scatter` draws as before. An entry with a `crew` then goes to `relaunch` when one is given and `ctx.content.capsule` exists, and otherwise to `spawnCargoPiece` as a pod of slaves. The `hold` parameter is widened to `readonly (HoldPod | null)[]` through a type-only import of `HoldPod`. `killShip` passes `releaseCrewedCapsule`, so `debris.ts` has no runtime import of `eject.ts` or `capsule.ts` and the module graph stays acyclic (`tests/guards/import-cycles.test.ts` green).
- `src/sim/world/eject.ts` is on the `createShuttleAi(` guard list, with its flag story, in the commit of its first call (contract R1-22).

## For the phase verifier

- **The death release goes through `spawnCapsule`, not `launchCapsule`.** Plan 32-07's text names both relaunches as `launchCapsule` callers. Only the jettison and the NPC dump use `launchCapsule`. The death release has no eject point: Oolite's `releaseCargoPodsDebris` places the capsule at the scatter pose (`ShipEntity.m:7814-7879`), so `releaseCrewedCapsule` spawns it there (contract R2-27, round-2 ledger).
- **The relaunched capsule's flight speed** is the one the shared spawn sets (0, its drift velocity carrying the throw). A hold entry stores no flight speed, whereas Oolite's scooped capsule is the entity itself and keeps the speed it had in tow. Plan 32-13 owns the FIDELITY row for this.
- **"No owner"** is `NO_ENTITY`, Wegolite's self-owner (`formation.ts:51`). It is the equivalent of Oolite's `setOwner:jetto` / `setOwner:container`, so it needs no FIDELITY row (R1-65).

## Task Commits

1. **Task 1: the player jettisons a scooped capsule and it flies again (tracer)**: `e8da567a` (feat)
2. **Task 2: the NPC dump of a salvaged capsule and the salvager's death**: `9198f73f` (test, RED: 5 of 9 new cases failing on the Task 1 tree), `db08d272` (feat, GREEN), `852bfed5` (docs: the `jcr` line cited in a code comment, `:10922`; comment only, so the remote runs at `db08d272` still hold)

**Plan metadata:** the SUMMARY commit (docs).

## Files Created/Modified

- `src/sim/world/eject.ts`: the crew branch of `ejectPod`, `EjectSource.capsule`, the shared `announceDump` (event and broadcast), `releaseCrewedCapsule`, and the module doc.
- `src/sim/combat/jettison.ts`: the capsule model for a crewed front entry and the two refusals.
- `src/sim/world/npc-dump.ts`: the same for an NPC's dump, plus the capsule's `jcr` for a missing eject point.
- `src/sim/world/debris.ts`: `CapsuleRelaunch`, `releaseDebris`'s `relaunch` parameter and the crewed branch of its pod loop, `hold` as `HoldPod`.
- `src/sim/world/kill.ts`: passes `releaseCrewedCapsule`.
- `tests/guards/priority-ai-unspawned.test.ts`: `eject.ts` on `SHUTTLE_BUILDER_FILES` with its flag story; the rule text names the NPC dump.
- `tests/sim/combat/jettison-capsule.test.ts`: 9 cases through `stepSim` and the jettison stage.
- `tests/sim/world/npc-dump-capsule.test.ts`: 4 cases (the relaunch, the eject point worked out by hand, no model, crewless unchanged).
- `tests/sim/world/salvager-death-capsule.test.ts`: 5 cases (the capsule released, the same pose as the pod and every other piece unchanged, the same scatter velocity with no blast, no model gives a pod of slaves, a crewless hold unchanged).
- `FIDELITY.md`: 27 line references into `eject.ts`, `debris.ts`, `kill.ts` and `npc-dump.ts` follow the moved lines; no row's text changed.

## Verification

1. Task 1 verify on the committed Task 1 tree, with Task 2's edits set aside: jettison-capsule, jettison, jettison-broadcast, eject-capsule, abandon, `tests/guards` and `tests/golden` gave 54 files and 817 tests, all passed. Typecheck and lint exit 0.
2. Task 2 verify: the two new files plus `tests/sim/world`, `tests/sim/combat`, `tests/sim/ai`, `tests/guards` and `tests/golden` gave 254 files, 8,266 passed and 2 skipped. Typecheck exits 0. Lint first failed on Prettier formatting of the two new test files only. They were formatted, and `eslint` plus `prettier --check` on every changed file then pass.
3. Guard mutations, each run and each failing as the plan says:
   - crew branch removed from `ejectPod`: 4 relaunch cases fail;
   - missing-model path returning `jettisonRefused`: the no-event case fails;
   - `NO_ENTITY` replaced by the dumper's id: the no-owner case fails;
   - the crew test removed from the `releaseDebris` loop: 3 salvager-death cases fail (a barrel instead of a capsule).
4. Remote full suite at `db08d272`: exit 0. 590 files (1 skipped), 19,450 passed and 184 skipped, plus the second project's 348 passed.
5. Acceptance reruns on the remote at `db08d272`, one after the other (AGENTS.md: `src/sim/world/**` and `src/sim/combat/**` changed):
   - `npm run test:acceptance`: exit 0, 21 tests, 20 seeds, 93 s; stuck, frozen, frustration, stationSphere, hull crossings, repairs, aiFaulted, aiDropped and hashFailures all 0 in every seed.
   - `npm run test:acceptance:collisions`: exit 0, 21 tests, 97 s; no flyer deaths, stuck and frozen 0 in all 20 seeds.
   - `npm run test:acceptance:traffic`: exit 0, 21 tests, 20 seeds, 1,978 s; violations R1 to R8 and `player` all 0 in every seed.
6. Acceptance greps:
   - `debris?.capsule` appears once in `jettison.ts`;
   - `crew` appears 19 times in `eject.ts`;
   - `createShuttleAi(` appears twice in `eject.ts`;
   - `capsule` appears 8 times in `npc-dump.ts`;
   - `tests/sim/world/npc-dump-capsule.test.ts` exists;
   - the `debris.ts` import grep: see deviation 2.
7. Preservation gate (`PLAN_START=6cef8780`): `package.json`, `package-lock.json`, `tests/golden`, `tests/acceptance` and `src/app` are untouched. `FIDELITY.md` is listed, for line references only (deviation 1). No hash or golden moved, so there was no re-pin.

## Decisions Made

- The capsule model reaches `ejectPod` as an added `EjectSource.capsule`, and the pod's crew selects the branch. A crewless pod's source and path stay exactly as they were.
- `CapsuleRelaunch` has the helper's own signature `(world, model, crew, piece, tick)`, rather than the plan's example of scatter, crew and tick. `kill.ts` passes `releaseCrewedCapsule` itself, and `debris.ts` reads the capsule model from the content it already checks.
- `releaseDebris`'s `hold` is typed `HoldPod` through a type-only import, rather than giving `PodContents` an optional `crew`. `PodContents` stays the shape of what a pod or plate carries, and `currentHold` already returns `HoldPod`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] FIDELITY.md line references updated despite the preservation gate**
- **Found during:** Task 1 and Task 2
- **Issue:** the plan's preservation gate expects `FIDELITY.md` untouched. The orchestrator's brief says to update the FIDELITY references to lines this plan shifts, editing only the reference. The new doc comments and imports move lines that 27 references point at (2 into `eject.ts`, 20 into `debris.ts`, 4 into `kill.ts`, 1 into `npc-dump.ts`).
- **Fix:** each reference was mapped to its new line by a diff of the file. Only the line number changed, and every table row keeps its exact width (one padding space was dropped after the 3-digit `npc-dump.ts:114`). Prettier passes.
- **Files modified:** `FIDELITY.md`
- **Commits:** `e8da567a`, `db08d272`

**2. [Plan baseline] The `debris.ts` import criterion was already non-empty at HEAD**
- **Found during:** Task 2
- **Issue:** the criterion ``rg -n "from \"\./(eject|capsule)\.js\"" src/sim/world/debris.ts` prints nothing [HEAD=0]`` is wrong at HEAD. `debris.ts` already has `import type { CapsuleModel } from "./capsule.js";`, added by plan 32-04 for `DebrisContent.capsule`.
- **Fix:** none. The criterion's intent holds: there is no runtime import of `eject.js` or `capsule.js`, a type-only import is erased, and the import-cycles guard counts only runtime imports. This plan added no import from either module (only type imports of `HoldPod` and `CrewRecord`). The guard-mutation half holds: importing `releaseCrewedCapsule` from `./eject.js` would print a second line.

**3. [Rule 2 - Correctness] The NPC dump's fallback eject point uses the capsule's radius for a capsule**
- **Found during:** Task 2
- **Issue:** the plan names only `content.capsule` as the eject model. The fallback point for a kind without `aft_eject_position` used the pod's radius, whereas Oolite's default start is `boundingBox.min.z - jcr` with `jcr` the radius of what leaves (`ShipEntity.m:10922`, `:10933`).
- **Fix:** the fallback uses the radius of the model that leaves. A crewless pod is unchanged. Every compiled kind has an eject point, so this is not reachable with today's content.
- **Files modified:** `src/sim/world/npc-dump.ts`
- **Commit:** `db08d272`

---

**Total deviations:** 3 (1 brief-driven reference update, 1 plan-baseline correction, 1 Oolite-fidelity detail). **Impact:** none on behaviour beyond the plan. No FIDELITY row was added or reworded.

## Issues Encountered

- Task 2's edits were made while Task 1's first verify run read the bind-mounted tree. That run was discarded. Task 2's edits were set aside and Task 1's verify was rerun on the clean Task 1 state before its commit.
- At first I used the session scratchpad, which the orchestrator also uses, and a queued remote chain of mine would have appended to its `r-status` file. I stopped that chain while it was still waiting for the lock, so it never reached the remote and never wrote to the orchestrator's files. I moved my files to `/tmp/wegolite-3211` and reran the chain from there. The only file I removed there was my own empty `r-full.log`.

## Known Stubs

None.

## Threat Flags

None. T-32-27: the relaunch passes the hold's crew to `spawnCapsule`, which stores a copy. Its shape is validated by `isCrewRecord` at load (`cleanHoldDeltas`) and at spawn. T-32-28: the 0.5 s spacing and the debris gate apply to a crewed jettison, a refusal keeps the entry, and the death release asks the same gate through `spawnCapsule`.

## User Setup Required

None. No external service configuration is required.

## Next Phase Readiness

- Plan 32-12's docking settlement sees a crewed entry only while it stays in the hold. A jettisoned or dumped capsule leaves the hold, and a refused one keeps its crew.
- Plan 32-13 records the FIDELITY row on the relaunched capsule's speed (see "For the phase verifier").
- Plan 32-14's switch-on makes this reachable in play. Until then a crewed hold entry exists only through `combat.ejection` or the `?test=1` capsule hook. No CHANGELOG line was added, because nothing here is user-visible before that switch.

---
*Phase: 32-npc-escape-capsules-and-rescue*
*Completed: 2026-12-21*

## Self-Check: PASSED

The three new test files and `src/sim/world/eject.ts` exist; commits `e8da567a`, `9198f73f`, `db08d272` and `852bfed5` are ancestors of HEAD.
