---
phase: 27-snapshot-v6-and-content
plan: 03
subsystem: simulation (world entity, snapshot, hash, sanitiser, NPC flight)
tags: [snapshot-v6, pristine-omit, found-21, d-07, fuel-accumulator, hulk, escape-pod, fast-check]
status: complete

requires:
  - phase: 27-snapshot-v6-and-content
    provides: "27-02 snapshot v6 bump, NPC_START_FUEL_ACCUMULATOR, MAX_FUEL_ACCUMULATOR, MAX_ESCAPE_PODS, cleanV6Fields, V6_NUMBER_INIT_KEYS, the v6-hash and v6-cadence tests"
provides:
  - "Entity.hasInjectors and Entity.fuelAccumulator (the injector-state object and InjectorSnapshot removed; D-07)"
  - "Entity.hulk, Entity.selfDestructTick?, Entity.escapePodsLaunched with SpawnInit and EntitySnapshot counterparts"
  - "hash segments hulk:1, sd:, pods:, facc: in V6_ORDER; the inj: text unchanged"
  - "burnInjectorFuel on the per-ship accumulator, bit-identical to the old arithmetic"
affects: [27-04, 27-06, phase-30-npc-sun-skim, phase-32-capsule-rescue]

actuals:
  tokens: 13000
  tasks: 2
  commits: 4
plan_head_before: 5c24d8bacd365396dde00d06ac2bb2c13e13b2fb
plan_head_after: 1eaf317c160bd2eb8d037d348e98fa170fa3cff4

tech-stack:
  added: []
  patterns:
    - "One per-ship value printed by two mutually exclusive segments: inj: while hasInjectors (the v5 text and place), facc: otherwise and only off the pristine 1.0"
    - "A cross-field rule (a self-destruct tick only on a hulk) enforced at spawn (outOfDomain), at parse (range) and by the sanitiser (the tick unset)"

key-files:
  created: []
  modified:
    - src/sim/world/entity.ts
    - src/sim/world/world.ts
    - src/sim/world/sanitize.ts
    - src/sim/world/serialize.ts
    - src/sim/world/snapshot.ts
    - src/sim/world/view-impl.ts
    - src/sim/world/population/spawn.ts
    - src/sim/npc/flight.ts
    - tests/sim/world/v6-hash.test.ts
    - tests/sim/world/v6-cadence.test.ts
    - tests/sim/world/v5-hash.test.ts
    - tests/sim/world/v5-cadence.test.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/sim/world/sanitize.test.ts
    - tests/sim/world/spawn-refusal.test.ts
    - tests/sim/world/view.test.ts
    - tests/sim/world/damage-assessment.test.ts
    - tests/sim/npc/injector.test.ts
    - tests/sim/world/population/spawn.test.ts
    - tests/sim/ai/scenarios/trader.scenario.test.ts

key-decisions:
  - "The per-ship accumulator defaults to NPC_START_FUEL_ACCUMULATOR (1.0) for every spawned entity, with or without injectors (ShipEntity.m:557); the populator passes only hasInjectors from its draft boolean"
  - "The fuelAccumulator repair lives where the old injector repair was (cleanV5Fields, in place); the abandoned-ship repairs live in cleanV6Fields, hulk first so a tick is judged against the repaired flag"
  - "fuelAccumulator, selfDestructTick and escapePodsLaunched join V6_NUMBER_INIT_KEYS, so a wrong JS type is malformed through the existing loop; the range and cross-field rules are outOfDomain"

patterns-established:
  - "FieldCase.needs in v6-hash.test.ts: a field whose segment needs another printed first (sd needs hulk:1) is stripped together with it"

requirements-completed: [FOUND-21]

coverage:
  - id: D1
    description: "D-07: one fuel accumulator per ship, the injector flag separate, the inj: text unchanged, facc: only off 1.0 without injectors"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/sim/world/v5-hash.test.ts (inj:1.000000, inj:0.000000 unchanged); tests/sim/world/v6-hash.test.ts#the per-ship fuel accumulator segment (D-07, plan 27-03)"
        status: pass
      - kind: property
        ref: "tests/sim/npc/injector.test.ts#the injector burn on the per-ship accumulator (D-07, plan 27-03)"
        status: pass
  - id: D2
    description: "Hulk state, self-destruct tick and launched pod count through spawn, sanitiser, hash and codec"
    requirement: FOUND-21
    verification:
      - kind: unit
        ref: "tests/sim/world/v6-hash.test.ts#the abandoned-ship segments (FOUND-21, plan 27-03); tests/sim/world/snapshot-codec.test.ts#the abandoned-ship state in the snapshot (FOUND-21, plan 27-03); tests/sim/world/spawn-refusal.test.ts#the abandoned-ship SpawnInit members (FOUND-21)"
        status: pass
      - kind: property
        ref: "tests/sim/world/sanitize.test.ts#sanitizeEntity on the abandoned-ship state (FOUND-21)"
        status: pass
  - id: D3
    description: "Nothing pinned moved (D-02)"
    verification:
      - kind: other
        ref: "sha256sum -c baseline/goldens.sha256 and baseline/fixtures.sha256; the hash-literal inventory; tests/sim/world/flight-hash-pins.test.ts; tests/sim/world/population/census.test.ts; remote full suite at cd3b12e5 and 1eaf317c"
        status: pass

duration: 33min
completed: 2026-12-13
---

# Phase 27 Plan 03: Per-ship fuel accumulator and the abandoned-ship state Summary

The NPC fuel accumulator left the injector-state object and became one per-ship `Entity.fuelAccumulator` (Oolite's 1.0 for every ship) beside a separate `Entity.hasInjectors` flag, with the `inj:` text and the injector burn bit-identical; the hulk flag, its self-destruct tick and the launched escape-pod count joined snapshot v6 in every layer, pristine-omitted in `V6_ORDER`; nothing pinned moved.

Start commit: 5c24d8bacd365396dde00d06ac2bb2c13e13b2fb
Last code commit: 1eaf317c160bd2eb8d037d348e98fa170fa3cff4

## Performance

- **Started:** 2026-12-13T23:14:55Z
- **Completed:** 2026-12-13T23:48:03Z
- **Tasks:** 2 (both TDD)
- **Commits:** 4 (measured: `git rev-list --count 5c24d8ba..HEAD` before the SUMMARY commit)
- **Files changed:** 20

## Accomplishments

- Task 1 (D-07, pitfall 8): `InjectorState`, `Entity.injector`, `SpawnInit.injector`, `InjectorSnapshot` and `parseInjector` removed. `Entity.hasInjectors` (default false) and `Entity.fuelAccumulator` (default `NPC_START_FUEL_ACCUMULATOR`) replace them in spawn (malformed and outOfDomain checks), the sanitiser (a non-boolean flag becomes false, a bad accumulator 1), the hash (`inj:` exactly while `hasInjectors`, the v5 text and place; `facc:` as the last v6 segment only without injectors and off 1.0) and the codec (both always written, exact keys, so a v6 snapshot that still holds `injector` is refused as `unknown-key`). `canBurn`, `burnInjectorFuel`, `hasFuelInjection`, the `EQ_FUEL_INJECTION` branch and the low-fuel check read the new fields; the populator passes `hasInjectors: ship.injector` / `draft.injector`.
- Task 2 (FOUND-21): `Entity.hulk` (Oolite `isHulk`, with the `abandonShip` effects listed as Phase 32 hand-offs onto existing fields), `Entity.selfDestructTick?` (an absolute uint32 tick, only on a hulk; Phase 32 writes the abandonment tick plus 1,200, E-320) and `Entity.escapePodsLaunched` (0..`MAX_ESCAPE_PODS`), with the segments `hulk:1`, `sd:<tick>`, `pods:<n>` between `ins:` and `crew:`. Spawn refuses a tick without `hulk: true` and a pod count over 65 as outOfDomain; the parser refuses the same; the sanitiser unsets a tick on a non-hulk.

## Task Commits

1. **Task 1 RED: failing tests for the per-ship accumulator** - `16d03187` (test)
2. **Task 1 GREEN: the per-ship accumulator (D-07)** - `cd3b12e5` (feat)
3. **Task 2 RED: failing tests for the abandoned-ship state** - `33ea77f7` (test)
4. **Task 2 GREEN: hulk, self-destruct tick, launched pods** - `1eaf317c` (feat)

## TDD Gate Compliance

- Task 1: RED `16d03187` (tests only). The target "each v6 field alone prints exactly its segment (strip-and-rehash) > fuel accumulator 0.5 on a ship without injectors" failed on its assertion (`expected [] to deeply equal ['facc:0.500000']`). `gsd_run check tdd-red-evidence` returned RED_EVIDENCE_OK (JUnit report, 367 of 1985 tests failing, all assertion failures: the fixture replays read an undefined `fuelAccumulator`, and the v5 `inj:` cases print nothing). Semantic assessment: the target ran and failed for the planned reason, because the accumulator did not yet exist as a per-ship field. GREEN `cd3b12e5`.
- Task 2: RED `33ea77f7` (tests only). The target "each v6 field alone prints exactly its segment (strip-and-rehash) > an abandoned hulk" failed with `expected [] to deeply equal ['hulk:1']`; RED_EVIDENCE_OK (50 of 1533 failing). Semantic assessment: the target ran and failed because the hulk field did not exist. GREEN `1eaf317c` (it also carries a Prettier reflow of two RED test lines in `sanitize.test.ts`).
- No REFACTOR commits. The evidence is in `.gsd/tdd-evidence/27-03/` (ignored).

## Verification

- Task 1: the verify set plus the other edited tests (14 files, 2233 tests including `census.test.ts`, `flight-hash-pins.test.ts` and the trader scenario), typecheck and lint pass. Remote full suite at `cd3b12e5`: exit 0 (524 files passed, 1 skipped).
- Task 2: the verify set (6 files, 1594 tests), typecheck and lint pass. Remote full suite at `1eaf317c`: exit 0 (524 files passed, 1 skipped).
- `sha256sum -c --quiet baseline/goldens.sha256`: exit 0 after both tasks. `baseline/fixtures.sha256`: exit 0 (no recorded oracle fixture edited). The hash-literal `comm -23` check prints nothing. `git diff --quiet 5c24d8ba 1eaf317c -- src/sim/world/limits.ts`: no diff.
- Every acceptance criterion of both tasks was rerun and passed (the `rg -q` presence checks for `hasInjectors: boolean`, `fuelAccumulator` in flight.ts, `NPC_START_FUEL_ACCUMULATOR` in world.ts, `facc:`, `inj:1.000000` in v5-hash, `escapePodsLaunched`, `selfDestructTick` in snapshot.ts, `hulk:1` and `pods:`).
- The acceptance runs (20-seed, collisions, traffic) are not run here: plan 27-06 reruns all three on the merged wave HEAD, as the plan says.

## Decisions Made

See `key-decisions` above. No PROJECT.md or FIDELITY.md change: the plan calls for none, and E-320 (the self-destruct timer as a recorded cut until Phase 32) stays true, because nothing writes `selfDestructTick` in ordinary play.

## Deviations from Plan

None that change behaviour. Execution notes:

- `tests/sim/world/population/repop-planet.test.ts` (in `files_modified`) needed no edit: its `injector` reads are the populator's draft booleans, which stay as they are.
- `tests/sim/world/v6-cadence.test.ts` also sets `fuelAccumulator: 0.5` on its second ship (Task 2 asked for the hulk, a tick and pod counts), so the cadence replay covers every v6 entity field of the plan.
- The plan's prohibitions hold: no golden, pin or twin hash was re-pinned; no oracle fixture JSON was edited; no producer sets `hulk`, `selfDestructTick` or `escapePodsLaunched`; there is no new draw on `Entity.rng.combat` or `.ai`, and `ENTITY_RNG_PURPOSES` is untouched; `tests/guards/ai-reachability.test.ts` still keeps `shipLaunchedEscapePod` without a producer.

## Known Stubs

None. No producer writes the hulk, the tick or the pod count before Phase 32, and nothing moves the accumulator of a ship without injectors before Phase 30 (the sun skim): this is the plan's stated data-only scope.

## Threat Flags

None. The new parse and spawn surface is the one the threat register covers (T-27-06, T-27-07, T-27-08): exact keys, `fuelAccumulator` finite in 0..`MAX_FUEL_ACCUMULATOR`, `hasInjectors` and `hulk` booleans, the tick a uint32 only on a hulk, and the pod count an integer in 0..`MAX_ESCAPE_PODS`.

## Self-Check: PASSED

- FOUND: every file in key-files.modified; this SUMMARY
- FOUND (ancestors of HEAD): 16d03187, cd3b12e5, 33ea77f7, 1eaf317c
