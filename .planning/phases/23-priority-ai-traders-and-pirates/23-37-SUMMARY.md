---
phase: 23-priority-ai-traders-and-pirates
plan: 37
subsystem: content-npc-catalogue
tags: [content-build, npc-catalogue, priority-ai, threat-assessment, tripwire, oolite-fidelity]

requires:
  - phase: 23-04
    provides: "AiShipKind, AiShipKindRecord, aiShipKindsFrom, AiSystemFacts.shipKinds (src/sim/npc/stats.ts), tests/helpers/ai-facts.ts"
  - phase: 23-34
    provides: "the WorldView facts plumbing the threat assessment of plan 23-38 reads through"
provides:
  - "NpcShip.weaponFacings (weapon_facings masked with 15) and NpcShip.turretCount (ball_turret subentities) on every compiled record; MAX_TURRET_COUNT = 64"
  - "countTurrets(entry) in tools/oolite-ingest/convert/npc-ships.ts"
  - "AiShipKind.weaponFacings, .turretCount, .weapons (LaserMounts per facing) and .missileCapacity, with Oolite's defaults for a value outside its domain"
  - "the missiles tripwire's one exemption: one maxMissiles read in src/sim/npc/stats.ts, with a positive witness"
  - "the todo .planning/todos/pending/2026-12-02-set-weapons-weapon-facings.md (resolves_phase 23.1)"
affects: [23-38, 23-24, 23-25, 23.1]

actuals:
  tokens: 13700 # chars/4 over the realized diff (54920 chars, SUMMARY excluded)
  tasks: 2
  commits: 3
plan_head_before: cc4e158e0e4a9e47318ebae5b620478e2358c0ac
plan_head_after: ec2d909ec6fea638473ba027defd20b8a774b9bd

tech-stack:
  added: []
  patterns:
    - "A per-kind hull fact travels compiled record -> aiShipKindsFrom (structural record, no cast) -> AiSystemFacts.shipKinds, never into entity or snapshot state (D-08, D-24)"
    - "A token tripwire exemption is one path and a counted number of reads, with a positive witness and a mutation that widens the count"

key-files:
  created:
    - .planning/todos/pending/2026-12-02-set-weapons-weapon-facings.md
  modified:
    - src/content/schemas/ship-npc.ts
    - tools/oolite-ingest/convert/npc-ships.ts
    - tools/oolite-ingest/convert/npc-ships.test.ts
    - src/content/generated/ships-npc.json
    - src/content/generated/manifest.json
    - tests/golden/content/ships-npc.json
    - tests/content/ships-npc.test.ts
    - src/sim/npc/stats.ts
    - tests/helpers/ai-facts.ts
    - tests/guards/npc-missiles-tripwire.test.ts
    - .planning/todos/pending/2026-11-25-missiles-and-ecm.md

key-decisions:
  - "turretCount is read from the typed catalogue projection entry.shipDef.subentities (type === 'ball_turret'), which ships.ts already resolves through like_ship and in which the legacy string form is refused"
  - "AiShipKind.weapons reuses the LaserMounts type (Readonly<Record<Facing, MountKey>>) rather than declaring a parallel one; aiShipKindsFrom does not re-gate the weapons by weaponFacings, because the converter already does"
  - "weaponFacings in aiShipKindsFrom: any integer is masked with 15 (so -1 reads 15, as Oolite's signed read masks it); a non-integer reads 15. missileCapacity: non-finite or not positive reads 0, a fraction is floored, capped at SHIPENTITY_MAX_MISSILES (32, a local constant, since the sim cannot import the converter's)"

patterns-established:
  - "missileScan(files) returns { violations, allowedReads }: the exempted module's first maxMissiles line is allowed, any missiles read there and every further read is a violation naming plan 23-37 and the todo"

requirements-completed: [AI-02]

coverage:
  - id: D1
    description: "Every compiled NPC record carries weaponFacings and turretCount, equal to the hand-written golden read from the vendored shipdata through like_ship; the drift gate reports no difference"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tools/oolite-ingest/convert/npc-ships.test.ts#compiles weaponFacings, Oolite's masked weapon_facings, and hands it to the AI's kind facts (plan 23-37)"
        status: pass
      - kind: unit
        ref: "tools/oolite-ingest/convert/npc-ships.test.ts#the turret count (plan 23-37, OOShipRegistry.m:1419, ShipEntity.m:6076-6087)"
        status: pass
      - kind: unit
        ref: "tools/oolite-ingest/convert/npc-ships.test.ts#compiles %s to the hand-written worked example"
        status: pass
      - kind: other
        ref: "docker compose run --rm assets npm run assets:check"
        status: pass
    human_judgment: false
  - id: D2
    description: "aiShipKindsFrom gives each roster hull its weapon facings, turret count, weapons per facing and missile capacity, with Oolite's defaults for a value outside its domain"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/content/ships-npc.test.ts#the AI's kind facts of the compiled catalogue (aiShipKindsFrom, plan 23-37)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The missiles tripwire allows exactly one maxMissiles read in src/sim/npc/stats.ts and still fails, naming the todo, on a second read there, a missiles read there and a read elsewhere in scope"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/guards/npc-missiles-tripwire.test.ts#NPCs carry no missiles in v2.4 (tripwire, CBT-19)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The setWeapons facing divergence is recorded as a todo for Phase 23.1 with its first consumer"
    verification: []
    human_judgment: true
    rationale: "A planning note; its accuracy against Oolite (ShipEntity.m:3137-3166, OOJSShip.m:1755-1778, oolite-populator.js:2217-2273) is a reading judgment, not a test"

duration: 23min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 37: Threat-assessment hull facts in the NPC catalogue and the AI's kind facts Summary

**The compiled NPC catalogue now carries Oolite's `weapon_facings` mask and ball-turret count. `aiShipKindsFrom` hands them, with the four facing weapons and the `max_missiles` capacity, to the AI's per-kind facts, which is everything plan 23-38's `ShipThreatAssessment` port needs. The missiles tripwire allows exactly that one capacity read.**

## Performance

- **Duration:** 23 min
- **Started:** 2026-12-02T06:33:01Z
- **Completed:** 2026-12-02T06:56:23Z
- **Tasks:** 2
- **Files modified:** 12 (two regenerated content files, two todo notes)

## Accomplishments

- `NpcShipSchema` has `weaponFacings` (0..15) and `turretCount` (0..`MAX_TURRET_COUNT` = 64). The converter compiles the mask it already computed and counts `type = ball_turret` subentities. The golden has 44 fields and per-example values.
- `AiShipKind` has `weaponFacings`, `turretCount`, `weapons` (fore/aft/port/starboard `MountKey`) and `missileCapacity`. The compiled `NpcShip` satisfies `AiShipKindRecord` without a cast (typecheck of `aiShipKindsFrom(await loadNpcCatalogue())`).
- The missiles tripwire has one recorded exemption (the path `src/sim/npc/stats.ts`, one `maxMissiles` line), a positive witness and three synthetic failing inputs. Every NPC still spawns with zero missiles.
- The `setWeapons` facing divergence is a todo for 23.1. Its first consumer is CBT-19's aft branches, behind `tests/guards/aft-weapon-tripwire.test.ts`.

## Task Commits

1. **Task 1: weapon facings and turret count, vendored shipdata to kind facts (tracer)**: `0061ec91` (feat)
2. **Task 2: missile capacity, tripwire exemption, setWeapons todo**: TDD
   - RED `9596f447` (test)
   - GREEN `ec2d909e` (feat)
   - no REFACTOR

## Files Created/Modified

- `src/content/schemas/ship-npc.ts`: the two fields and `MAX_TURRET_COUNT`, with their Oolite sources and consumer.
- `tools/oolite-ingest/convert/npc-ships.ts`: compiles `weaponFacings: facings` and `turretCount: countTurrets(entry)`. The header is updated.
- `src/content/generated/ships-npc.json`, `src/content/generated/manifest.json`: regenerated with `docker compose run --rm assets`.
- `tests/golden/content/ships-npc.json`: written by hand. It gains `fields` (44), `defaults.turretCount: 0`, both values in the 15 examples and a plan 23-37 `sources` line with the shipdata line numbers.
- `tools/oolite-ingest/convert/npc-ships.test.ts`:
  - 44 fields;
  - masked `weaponFacings` per key, a synthetic `weapon_facings = 17` through to `aiShipKindsFrom`, and the absent-key default 15;
  - turret count 0 on stock hulls, 1 for ball_turret plus flasher, 0 without subentities or without a type, and 3 for three turrets.
- `tests/content/ships-npc.test.ts`:
  - schema refusals: facings 16, -1 and 1.5; turret count -1, 65 and 1.5;
  - a missing field is refused;
  - the kind-fact block per key: facings, turrets, the asp, shuttle and anaconda weapons, missile capacities, and the domain fallbacks.
- `src/sim/npc/stats.ts`: `AiShipKind` and `AiShipKindRecord` gain the new fields, `aiShipKindsFrom` fills them, and `missileCapacityOf` and `SHIPENTITY_MAX_MISSILES` are added.
- `tests/helpers/ai-facts.ts`: the two `shipKinds` literals gain the new fields. The adder has facings 1, a fore pulse laser and capacity 1. test-ship has facings 15, no weapon and capacity 0.
- `tests/guards/npc-missiles-tripwire.test.ts`: `missileScan` with the exemption. The header names it.
- `.planning/todos/pending/2026-11-25-missiles-and-ecm.md`: a dated plan 23-37 note. The todo stays pending.
- `.planning/todos/pending/2026-12-02-set-weapons-weapon-facings.md`: new.

## Golden values (read from `third_party/oolite/Config/shipdata.plist` through `like_ship`)

The plan's expected values all held. No correction was needed:

| Example | weaponFacings |
|---|---|
| viper | 1 |
| adder | 1 |
| sidewinder | 1 |
| shuttle | 0 |
| gecko | 1 |
| cobramk1 | 3 |
| krait | 1 |
| mamba | 1 |
| moray | 15 |
| asp | 3 |
| anaconda | 15 |
| boa-mk2 | 15 |
| cobra3-pirate | 15 |
| morayMED | 1 |
| viper-interceptor | 1 |

- Every example has turret count 0. The only subentity type authored anywhere in the vendored shipdata is `flasher`.
- Across the 29 records, 11 hulls compile 1, 3 compile 3 (asp, cobramk1, cobramk1-alt), the shuttle compiles 0 and 14 compile 15.
- Missile capacities: anaconda 7, cobra3-trader 4, boa-mk2 5, gecko 1 (`max_missiles` absent, defaults to `missiles`, `ShipEntity.m:326`), krait 0.

## Mutations (acceptance)

| Mutation | Result |
|---|---|
| Converter facings unmasked (`& 15` replaced by `\| 0`) | The synthetic `weapon_facings = 17` test fails (`ContentError SCHEMA viper.weaponFacings: Too big: expected number to be <=15`). Restored. |
| `aiShipKindsFrom` defaults non-integer facings to 0 instead of 15 | "falls back to Oolite's default for a value outside its domain" fails (`NaN: expected +0 to be 15`). Restored. |
| Tripwire `CAPACITY_READS_ALLOWED = 2` | "fails on a second maxMissiles read in the kind facts' module" fails. Restored. |

## TDD Gate Compliance (Task 2)

- **RED** `9596f447`: 4 of 168 targeted tests failed on their planned assertions, 164 passed.
  - The anaconda capacity: `expected undefined to be 7`.
  - The capacity domain fallbacks.
  - The tripwire's positive witness: `expected [] to have a length of 1`.
  - The second-read case: the appended read was the first, so it was allowed.

  `gsd-tools check tdd-red-evidence` returned `RED_EVIDENCE_OK` (`target_test_failed`, TAP format). Semantic assessment: the target ran and failed on the missing `missileCapacity`. There was no load, syntax or fixture fault.
- **GREEN** `ec2d909e`: all 168 targeted tests pass, and typecheck is clean.
- **REFACTOR**: none.

## Verification

| Check | Result |
|---|---|
| Task 1 targeted Vitest (converter, content, inert-isolation, compliance-assets) | 4 files, 208 tests passed |
| Task 2 targeted Vitest (tripwire, content, converter) | 3 files, 168 tests passed |
| `docker compose run --rm assets npm run assets:check` | no differences, after each task |
| `docker compose run --rm typecheck` | exit 0 |
| `docker compose run --rm lint` | exit 0 (Prettier fixed one file before the Task 1 commit) |
| Inert and population pins (`tests/golden/world/inert-lave-epochs-1-20.json`, `inert-records-nine.json`, `population-census.json`) | unchanged, `git diff` empty |
| Remote full suite (`wegolite-remote-run.sh run --rm test`) | exit 0, elapsed 360 s, snapshot `ec2d909e` (= HEAD); 385 files passed, 1 skipped; 12695 tests passed, 83 skipped |
| Remote frozen 20-seed acceptance, QUAL-12 (`run --rm test npm run test:acceptance`) | exit 0, elapsed 90 s, snapshot `ec2d909e`; **21 of 21 passed** |

No entity field, world state, snapshot field or hash changed (D-08, D-24), and no twin was re-pinned.

## For plan 23-25

The E-194 consequence for the FIDELITY row: Oolite's full threat assessment adds 0.5 when the ship has ECM (`has_ecm`, a fuzzy roll at spawn, `ShipEntity.m:336-337`; `OOJSShip.m:3797-3916`). ECM is deferred with missiles (owner D16), and `has_ecm` is not compiled. So no NPC gets that 0.5, and the view answers `EQ_ECM` false.

The `setWeapons` facing divergence also needs its FIDELITY row (see the new todo).

## Decisions Made

See `key-decisions` in the frontmatter: the turret count from `shipDef.subentities`, `LaserMounts` reused, and the domain fallbacks.

## Deviations from Plan

**1. Turret-count converter tests landed in Task 1, not Task 2.** Task 2's behaviour list includes the synthetic ball_turret plus flasher entry and the no-subentities entry. They were written with the field in Task 1 (commit `0061ec91`), because Task 1 introduces `turretCount`. Task 2's TDD cycle then covers the missile capacity and the tripwire. No scope change.

**2. The tripwire amendment and the stats.ts read are in two commits (RED, GREEN), not one.** The plan says "in the same commit". The TDD cycle puts the guard's new tests in the RED commit and the read in the GREEN commit. The tripwire is green at every commit:
- at RED there is no read, and only the new positive-witness and second-read tests fail, as RED requires;
- at GREEN everything passes.

The guard never reports a violation on the tree.

**3. `ShipEntity.m` line citation.** The plan cites `:2901-2940` for `weaponTypeIDForFacing:strict:`. At the pin the method spans `:2906-2941`, and `weaponFacings` spans `:2901-2904`. The code comments cite the measured lines.

**Total deviations:** 3, all of ordering or citation. **Impact:** none on behaviour or scope.

## Known Stubs

None. `aiShipKindsFrom` still has no production caller, by design: plan 23-24 calls it from the app.

## Open questions

None.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work in this plan)
- the `vitest` skill (via the Skill tool), named by both tasks

## Next

Plan 23-38: port `ShipThreatAssessment` into the view over these kind facts.

## Self-Check: PASSED

- All 12 files in `key-files` exist.
- Commits `0061ec91`, `9596f447` and `ec2d909e` are ancestors of HEAD.
- The acceptance greps of both tasks were rerun and pass:
  - Task 1: schema 2 and 2, generated 29 and 29, golden 17, kind-fact test 9;
  - Task 2: `missileCapacity` 3, tripwire `23-37` 6, missiles todo 1, new todo present, `ShipEntity.m:3137` 1.
