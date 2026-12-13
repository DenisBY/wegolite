---
phase: 27-snapshot-v6-and-content
plan: 02
subsystem: simulation (world snapshot, hash, sanitiser)
tags: [snapshot-v6, pristine-omit, found-21, crew-record, heat-insulation, fast-check]
status: complete

requires:
  - phase: 27-snapshot-v6-and-content
    provides: "27-01 baseline (goldens.sha256, hash-literals.txt, acceptance lines) that proves nothing moved"
provides:
  - "WORLD_SNAPSHOT_VERSION = 6 (a version-5 snapshot is refused)"
  - "Entity.temperature (pristine SHIP_MIN_CABIN_TEMP 60, segment tmp:)"
  - "Entity.heatInsulation (pristine DEFAULT_HEAT_INSULATION 1, bounds 0.125..1e7, segment ins:), the FOUND-21 amendment of D-14"
  - "src/sim/world/crew.ts: CrewRecord, isCrewRecord, crewHashText, copyCrew"
  - "Entity.crew (pristine null, segment crew:) and HoldPod.crew? (+<crew> suffix in the NPC and the player hold text)"
  - "every v6 bound in src/sim/world/limits.ts; MAX_INJECTOR_ACCUMULATOR renamed MAX_FUEL_ACCUMULATOR"
  - "V6_NUMBER_INIT_KEYS, cleanV6Fields, the v6 snapshot fields (EntitySnapshot.temperature/heatInsulation/crew, CrewSnapshot, HoldPodSnapshot.crew?)"
  - "PROJECT.md rows 'World snapshot version 6' (with the D-14 amendment), 'Standing re-pin approval for v2.5', 'Pre-release format rule'"
affects: [27-03, 27-04, 27-06, 27-07, 27-08, phase-30-npc-heat, phase-32-capsule-rescue]

actuals:
  tokens: 83000
  tasks: 3
  commits: 6
plan_head_before: a8031413650f81761122d646fed1f6f2c736f6ac
plan_head_after: 41fd4fa8fab25f71e258c93c73b620316fafdeb9

tech-stack:
  added: []
  patterns:
    - "v6 field layers: limits.ts bound -> Entity/SpawnInit -> isMalformedInit (V6_NUMBER_INIT_KEYS) + domainRefusal -> cleanV6Fields -> pristine-omit segment in V6_ORDER -> snapshot field (always written, exact keys)"
    - "an invalid crew on a pod is stripped before the pod check (stripInvalidPodCrew), so the pod survives"

key-files:
  created:
    - src/sim/world/crew.ts
    - tests/sim/world/crew.test.ts
    - tests/sim/world/v6-hash.test.ts
    - tests/sim/world/v6-cadence.test.ts
  modified:
    - src/sim/world/limits.ts
    - src/sim/world/entity.ts
    - src/sim/world/world.ts
    - src/sim/world/sanitize.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/combat/state.ts
    - src/sim/economy/cargo.ts
    - src/sim/world/population/table.ts
    - src/sim/combat/constants.ts
    - src/sim/ai/priority/conditions-route.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/sim/world/sanitize.test.ts
    - tests/sim/world/spawn-refusal.test.ts
    - tests/sim/combat/state.test.ts
    - .planning/PROJECT.md
    - .planning/REQUIREMENTS.md
    - .planning/ROADMAP.md
    - FIDELITY.md

key-decisions:
  - "The pristine heat insulation is the constant DEFAULT_HEAT_INSULATION (1), not a per-record lookup: every compiled record carries 1 and the hash path reads no catalogue; a value other than 1 is real per-ship state and prints ins:"
  - "No production spawn path passes heatInsulation, temperature or crew in Phase 27; the courier heatInsulation write stays a cut in POPULATOR_CUTS (only its reason changed)"
  - "The crew record stores only what Oolite's OOCharacter cannot re-derive: the six _genSeed bytes, origin system, legal status and insurance; name and species are generated in Phase 32"
  - "A SpawnInit.crew of the wrong JS shape is malformed; a right-shaped crew out of bounds, with a wrong seed length or an extra key is outOfDomain"

patterns-established:
  - "Pristine-omit v6 segment: exact comparison with the pristine value, so one ulp off prints"

requirements-completed: [FOUND-21]

coverage:
  - id: D1
    description: "Snapshot v6 bump with the NPC cabin temperature, pristine-omitted from the hash"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/sim/world/v6-hash.test.ts; tests/sim/world/snapshot-codec.test.ts#the v6 entity fields in the snapshot (FOUND-21)"
        status: pass
  - id: D2
    description: "Capsule crew record on entities and held pods, through spawn, sanitiser, hash and codec"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/sim/world/crew.test.ts; tests/sim/world/v6-hash.test.ts#the held-pod crew suffix of an NPC hold (FOUND-21); tests/sim/combat/state.test.ts#the held pods' crew (FOUND-21)"
        status: pass
  - id: D3
    description: "Per-ship NPC heat insulation (FOUND-21 amendment, D-14) and its amendment records"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/sim/world/v6-hash.test.ts#the heat insulation segment (FOUND-21, D-14); tests/contract/fidelity.test.ts"
        status: pass
  - id: D4
    description: "Nothing pinned moved: goldens, flight pins, v5 hash pin, population oracles and census"
    verification:
      - kind: other
        ref: "sha256sum -c --quiet .planning/phases/27-snapshot-v6-and-content/baseline/goldens.sha256; tests/sim/world/v5-hash.test.ts; tests/sim/world/flight-hash-pins.test.ts"
        status: pass

duration: 46min
completed: 2026-12-13
---

# Phase 27 Plan 02: Snapshot v6 bump with temperature, crew and heat insulation Summary

World snapshot version 6 carries the NPC cabin temperature, the per-ship heat insulation and the capsule crew record (on entities and on held pods) through spawn refusal, the sanitiser, a pristine-omit hash segment each and the strict snapshot codec, with every v6 bound in `limits.ts`; nothing pinned moved.

## Performance

- **Started:** 2026-12-13T22:26:52Z
- **Tasks:** 3 (Task 1 tracer, Tasks 2 and 3 TDD)
- **Commits:** 6 (measured from the plan ledger: `git rev-list --count a8031413..HEAD`)
- **Files changed:** 23

## Accomplishments

- Task 1 (tracer): `WORLD_SNAPSHOT_VERSION` 5 to 6, `Entity.temperature` in every layer with the `tmp:` segment, the eleven v6 bounds in `limits.ts` (and the `MAX_FUEL_ACCUMULATOR` rename), the strip-and-rehash test `v6-hash.test.ts` (pristine text copied verbatim from `v5-hash.test.ts`) and the 30/60/144 Hz replay `v6-cadence.test.ts`; PROJECT.md rows "World snapshot version 6", "Standing re-pin approval for v2.5" and "Pre-release format rule".
- Task 2: `src/sim/world/crew.ts` and `Entity.crew` / `HoldPod.crew?` through spawn (malformed vs outOfDomain), sanitiser (invalid entity crew to null; invalid pod crew stripped, pod kept, in both the NPC hold and the player hold), the `crew:` segment and the `+<crew>` held-pod suffix (NPC `hold:` segment and the player combat `|hold:` part), and the codec (`CrewSnapshot`, `HoldPodSnapshot.crew?` written only when present, exact keys).
- Task 3: `Entity.heatInsulation` (pristine 1, bounds 0.125..1e7) with the `ins:` segment right after `tmp:`, and the D-14 amendment records in the same GREEN commit (REQUIREMENTS FOUND-21, ROADMAP criterion 1 with the player-side codec scope and the AI-16 bullet, PROJECT.md v6 / WORLD-08 / v2.4 NPC temperature rows, FIDELITY E-196, E-321 and the initial-population row, the cut reason in `population/table.ts`, the `PLAYER_HEAT_INSULATION` and `conditionSunskimPossible` docs at an unchanged line count).

## Task Commits

1. **Task 1: snapshot v6 bump with the NPC cabin temperature (tracer)** - `e1abdd86` (feat)
2. **Task 2 RED: failing crew tests** - `2dea02bd` (test)
3. **Task 2 GREEN: capsule crew on entities and held pods** - `002ad8fa` (feat)
4. **Task 3 RED: failing heat insulation tests** - `7d04fa99` (test)
5. **Task 3 GREEN: NPC heat insulation and the amendment records** - `a7f70a9d` (feat)
6. **Doc comment rewrap after Tasks 2 and 3** - `41fd4fa8` (style, comment text only)

## TDD Gate Compliance

- Task 2: RED `2dea02bd` (test only; `crew.ts` was set aside so the RED run failed on assertions, not on a missing module: the target test "each v6 field alone prints exactly its segment (strip-and-rehash) > a crew record" failed with `expected [] to deeply equal [ 'crew:...' ]`); `gsd_run check tdd-red-evidence` returned RED_EVIDENCE_OK (JUnit report). GREEN `002ad8fa`.
- Task 3: RED `7d04fa99` (26 assertion failures, target "heat insulation 6 (Oolite's courier)"); RED_EVIDENCE_OK. GREEN `a7f70a9d`.
- No REFACTOR commits; `41fd4fa8` only rewraps two doc comments.
- Evidence lives in `.gsd/tdd-evidence/27-02/` (ignored by its own `.gitignore`).
- Plan note (REVIEWS R3-1): Task 3 step 9 says "ONE commit"; under the TDD flow the field and every amendment record land in the one GREEN commit, and the RED commit holds only failing tests.

## Verification

- Task 1 targeted set (9 files, 1508 tests), typecheck, lint: pass. Remote full suite at `e1abdd86`: exit 0 (523 files passed, 1 skipped).
- Task 2 targeted set (8 files, 1602 tests), typecheck, lint: pass. Remote full suite at `002ad8fa`: exit 0 (524 files passed, 1 skipped).
- Task 3 verify command (11 files, 1897 tests incl. the fidelity contract, the sun-proximity tripwire, the traders and plan oracles and the census), typecheck, lint: pass. Remote full suite at `a7f70a9d`: exit 0 (524 files passed, 1 skipped). `41fd4fa8` changes comment text only. A local run of `tests/sim/world`, `tests/contract` and `tests/guards` at `41fd4fa8` passed (138 files, 4672 tests).
- `sha256sum -c --quiet .planning/phases/27-snapshot-v6-and-content/baseline/goldens.sha256`: exit 0 after every task. `v5-hash.test.ts`, `flight-hash-pins.test.ts`, `hash.test.ts` and `inert-isolation.test.ts` pass unchanged. No baseline hash literal was lost (`comm -23` of `baseline/hash-literals.txt` against a fresh scan prints nothing). The traders and plan oracle tests are unchanged since `b7ae1e79`.
- The three acceptance runs are not rerun here: plan 27-06 (acceptance round 1) reruns them on the merged wave HEAD.

## Decisions Made

See `key-decisions` above. The heat insulation's pristine value is a constant rather than a record lookup (REVIEWS item 1 divergence, recorded in the plan's ledger), and every PROJECT.md wording cites D-14 and the "Pre-release format rule" row, never an owner approval (REVIEWS R2-2, R3-5).

## Deviations from Plan

One small deviation and some execution notes:

- (Deviation, TDD form) The plan asked that `crew.test.ts` either land in GREEN or fail on assertions in RED. It landed in the RED commit `2dea02bd`, where it fails to load because `crew.ts` does not exist yet; the RED gate's target test is in `v6-hash.test.ts` and fails on an assertion (RED_EVIDENCE_OK), and `crew.test.ts` passes from GREEN `002ad8fa` on. No effect on any shipped commit after GREEN.
- `stripInvalidPodCrew` is exported from `src/sim/combat/state.ts` beside `isHeldPod` so the NPC hold repair in `sanitize.ts` and the player `repairHold` share one rule (the plan asked for the same behaviour in both places).
- The PROJECT.md v6 row gained a full stop after "Reversibility: costly (a snapshot format)" so the appended D-14 amendment reads as its own sentence.

## Phase 32 hand-offs (REVIEWS item 26)

These sites copy a pod by field and would drop a crew; Phase 32 must carry `crew` through them when it creates crewed capsules:

- `src/sim/world/npc-hold.ts:87` (`entity.holdScooped.unshift({ commodity: pod.commodity, amount: pod.amount })`)
- `src/sim/combat/internal-damage.ts:190`
- `src/app/session/probe-publisher.ts:182`

(`rg -n "commodity: pod.commodity" src` finds exactly these three.)

## Known Stubs

None. No producer sets `temperature`, `heatInsulation` or `crew` in ordinary play by design (Phases 30 and 32 own the writers); this is the plan's stated scope, not a stub.

## Threat Flags

None. The new parser and spawn surface is the one the plan's threat register covers (T-27-03, T-27-04, T-27-05, T-27-29): exact keys, every number against its `limits.ts` bound, NaN/Infinity refused at spawn and parse and repaired by `cleanV6Fields` / `repairHold`.

## Self-Check: PASSED

- FOUND: src/sim/world/crew.ts, tests/sim/world/crew.test.ts, tests/sim/world/v6-hash.test.ts, tests/sim/world/v6-cadence.test.ts, this SUMMARY
- FOUND (ancestors of HEAD): e1abdd86, 2dea02bd, 002ad8fa, 7d04fa99, a7f70a9d, 41fd4fa8
