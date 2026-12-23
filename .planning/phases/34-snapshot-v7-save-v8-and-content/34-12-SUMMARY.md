---
phase: 34-snapshot-v7-save-v8-and-content
plan: 12
subsystem: content
tags: [npc-catalogue, missile, ecm, exhaust, content-build, schema, fidelity]

requires:
  - phase: 34 plan 11
    provides: ExhaustPlumeSchema and exhaustExtra
  - phase: 34 plans 03 to 09
    provides: the final line numbers of the source files that FIDELITY.md cites
provides:
  - "hasEcm, missileLaunchPosition and exhaust on all 31 NPC records (50 fields), data only"
  - "MISSILE_ASSUMED_ABSENT_KEYS: missile_role and missile_load_time fail the build with a reason of their own"
  - "The 67 FIDELITY.md cells into the phase's files, and three prose references, at their code again"
affects: [34-14, phase-38, phase-41]

estimate:
  tokens: 75000
  tasks: 3
actuals:
  tokens: 24168
  tasks: 3
  commits: 3
plan_head_before: 75a98acd0a91d6c43b25983eed20dc97f6ee2954
plan_head_after: 51eff7ec0fa21f148a92dcc98fa5cb86bd73d760

tech-stack:
  added: []
  patterns:
    - "A key that would change behaviour nothing ports is refused through a list whose message names that behaviour"

key-files:
  created: []
  modified:
    - src/content/schemas/ship-npc.ts
    - tools/oolite-ingest/convert/npc-ships.ts
    - src/content/generated/ships-npc.json
    - src/content/generated/manifest.json
    - tests/golden/content/ships-npc.json
    - tools/oolite-ingest/convert/npc-ships.test.ts
    - tests/content/ships-npc.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md

key-decisions:
  - "A missing or illegal missile_launch_position fails the build instead of taking Oolite's replacement point"
  - "The launch position is bounded to 1000 m per axis, a defensive bound like the one of the plumes"

requirements-completed: [DATA-19]

coverage:
  - id: D1
    description: "All 31 NPC records carry the E.C.M. chance, the missile launch position and the exhaust plumes of shipdata.plist"
    requirement: DATA-19
    verification:
      - kind: unit
        ref: "tests/content/ships-npc.test.ts#carries Oolite's has_ecm chance on every generated record"
        status: pass
      - kind: unit
        ref: "tools/oolite-ingest/convert/npc-ships.test.ts#compiles each record's launch position and plumes as shipdata.plist authors them"
        status: pass
    human_judgment: false
  - id: D2
    description: "The build refuses a missing or illegal launch position, a bad chance or plume, missile_role and missile_load_time, and names the key"
    requirement: DATA-19
    verification:
      - kind: unit
        ref: "tools/oolite-ingest/convert/npc-ships.test.ts#E.C.M. chance, launch position and exhaust as data (DATA-19, plan 34-12)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The fields are data only; no behaviour golden, fixture or hash literal moved"
    requirement: DATA-19
    verification:
      - kind: unit
        ref: "tests/guards/v26-seams-tripwire.test.ts, tests/guards/npc-missiles-tripwire.test.ts"
        status: pass
      - kind: other
        ref: "sha256sum -c of the baseline goldens and fixtures; comm of the hash-literal inventory"
        status: pass
      - kind: unit
        ref: "full Vitest suite on test-machine at 51eff7ec"
        status: pass
    human_judgment: false
  - id: D4
    description: "Each of the 67 FIDELITY.md cells names the line of its mechanic"
    verification:
      - kind: other
        ref: "the cell loop of Task 3: cells 67 stale 0"
        status: pass
      - kind: unit
        ref: "tests/contract/fidelity.test.ts"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-23
status: complete
---

# Phase 34 Plan 12: NPC Missile and Exhaust Facts Summary

**Every NPC record now carries Oolite's E.C.M. chance, missile launch position and exhaust plumes as data that nothing reads yet, and the 67 FIDELITY cells into this phase's files point at their code again.**

## Performance

- **Started:** 2026-12-23T18:45Z
- **Completed:** 2026-12-23T19:10Z
- **Duration:** 25 min, 12 of them the remote run
- **Tasks:** 3
- **Files modified:** 9
- **Start commit (`$START`):** `75a98acd0a91d6c43b25983eed20dc97f6ee2954`

`actuals.tokens` counts FIDELITY.md by its changed words. The raw diff is about ten times larger, because each table row there is one padded line of several thousand characters.

## Accomplishments

- `hasEcm` is a probability in 0..1, 0 when absent. `missileLaunchPosition` is required, and Oolite's illegal case (on the axis, not ahead of the origin) fails the build. `exhaust` holds one to four plumes; an empty or missing list fails through the schema as `<ship>.exhaust`.
- `missile_role` and `missile_load_time` fail the build with a message about the launched missile, not the steering port.
- The test reads the launch position and the plumes from the raw plist with its own walk of the `like_ship` chain. One case gives `viper` values of its own over its template.
- FIDELITY E-194 and a new PROJECT.md row record the data, the refusals and the two changed content goldens. No FIDELITY row says that Wegolite draws no exhaust plumes, so none was changed or added; Phase 41 owes it.

## Task Commits

1. **Task 1: Compile the three fields and refuse what would change the timing** - `2233dad9` (feat)
2. **Task 2: The records in FIDELITY.md and PROJECT.md** - `e1e2cd90` (docs)
3. **Task 3: Point the FIDELITY cells at their code again** - `51eff7ec` (docs)

## Verification

| Check | Result |
|-------|--------|
| Task 1 verify (four test files, then `assets:check`) | 248 tests passed; no differences |
| Records with all three fields; fields in the golden; `"missile_role"` in the converter | 31; 50; 1 |
| Baseline `content-goldens` | exactly two failed lines, `ships.json` and `ships-npc.json` |
| Task 2 verify (`fidelity.test.ts`) | 23 passed, 1 skipped (it needs `OOLITE_SRC`) |
| Task 3 verify | `cells 67 stale 0`; `fidelity.test.ts` 23 passed, 1 skipped; `goldens` and `fixtures` verify |
| Hash-literal inventory against the baseline | no line gone, 157 lines in both |
| `lint` | exit 0 at `51eff7ec` |
| `typecheck`, `assets:check` | exit 0 at `51eff7ec` |
| Full Vitest suite on test-machine | snapshot `51eff7ec`, exit 0, 727 s: 612 files passed and 1 skipped, 20200 tests passed and 184 skipped; second run 1 file, 348 passed |

Two temporary breaks of the converter, never committed, each failed exactly one case: accepting the zero launch position, and dropping `missile_load_time` from the refused keys.

No browser test or acceptance run was made: no simulation or browser code changed. The generated catalogue is one of the files after which AGENTS.md asks for the acceptance reruns; round 2 in plan 34-14 (D-07) covers it.

## The FIDELITY cells

- 59 of the 67 cells got a new number; 8 were right already. With line numbers and padding removed, FIDELITY.md before and after the commit is identical.
- Where the text stands on several lines, the row decided: E-13 line 574 (`checkFit`), E-217 line 97 (the F3 list), E-187 line 561 and E-215 line 1686 (the values, not the interface members), E-185 line 1066 and E-189 line 1022 (both in `navigateByKey`), E-405 line 435 (the accepted trade).
- Prose references into `src/sim/world/step.ts`, each read in the file:
  - E-151, `269-289`: the drift pass of `stepWorld`, from its comment to `stepBuoyDrift`.
  - E-370, `493-497`: the `catch` of `runStation`, which drops the target and the wake and reports `aiFaulted`.
  - E-461, `718` and `753`: `releaseTow` for a pod in reach of a full hold, the player's and an NPC's.

## Decisions Made

The two key decisions above.

## Deviations from Plan

- **One older source note of the golden was reworded.** The note of plan 21-05 said that `has_ecm` and `has_escape_pod` are not compiled. Both are now, so it names the plans that compiled them. This is within "the source notes that name them".

**Total deviations:** 1 note, no auto-fix. **Impact:** none.

## Issues Encountered

No advisor model was available in this session.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- **Plan 34-14:** the content-golden baseline fails for `ships.json` and `ships-npc.json`, as `baseline/COMMANDS.md` expects for round 2.
- **A later change to one of the table's source files** moves the cells again, and the contract test does not see it. Task 3's loop finds it.
- **Phase 38** reads `hasEcm` and `missileLaunchPosition`, **Phase 41** `exhaust`. Rule (k) of `tests/guards/v26-seams-tripwire.test.ts` fails on the first use of the last two outside `src/content/`, rule (j) on `hasEcm`.
- STATE.md, ROADMAP.md and REQUIREMENTS.md were not touched.

## Self-Check: PASSED

- FOUND: the nine modified files
- FOUND: commits 2233dad9, e1e2cd90, 51eff7ec
- `commits: 3` is `git rev-list --count 75a98acd..51eff7ec`, read from the ledger file

---
*Phase: 34-snapshot-v7-save-v8-and-content*
*Completed: 2026-12-23*
