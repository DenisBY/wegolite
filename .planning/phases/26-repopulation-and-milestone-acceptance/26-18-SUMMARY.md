---
phase: 26-repopulation-and-milestone-acceptance
plan: 18
subsystem: testing
tags: [oolite-src, fidelity, key-decisions, acceptance, release-gate, security-audit]

requires:
  - phase: 26-repopulation-and-milestone-acceptance
    provides: "26-15's traffic run, 26-16's comparison (no port bug), 26-17's journey, 26-13's soak and the ceiling of 152"
provides:
  - "npm run test:oolite-src: every check that needs Oolite's source, refusing with exit 78 without OOLITE_SRC"
  - "tests/oolite-src-manifest.json and its guard tests/guards/oolite-src-manifest.test.ts"
  - "FIDELITY rows for the repopulator as a whole and for repopulation only in flight; the arrival effect added to E-272 and E-393"
  - "Key Decisions rows: Repopulation port, Traffic acceptance scenario and thresholds, Oolite comparison result, The repop test flag; three amendments"
  - "The security-audit todo completed; the final acceptance reruns recorded"
affects: [milestone-audit, gsd-audit-milestone, gsd-complete-milestone]

actuals:
  tokens: 53340
  tasks: 3
  commits: 5
plan_head_before: e7af62b1cd44292c7c65bfe2531b8ab192d22d76
plan_head_after: 18e1d93a

tech-stack:
  added: []
  patterns:
    - "A checked-in manifest of gated test files, held equal to a node:fs walk by a guard, run by a tsx runner that refuses with EX_CONFIG (78) before any test runs"

key-files:
  created:
    - tools/oolite-src-run.ts
    - tests/oolite-src-manifest.json
    - tests/guards/oolite-src-manifest.test.ts
    - .planning/todos/completed/2026-12-08-security-audit-test-gaps.md
    - .planning/phases/26-repopulation-and-milestone-acceptance/deferred-items.md
  modified:
    - package.json
    - FIDELITY.md
    - .planning/PROJECT.md
    - .planning/phases/26-repopulation-and-milestone-acceptance/26-16-SUMMARY.md

key-decisions:
  - "test:oolite-src exits 78 (EX_CONFIG) without OOLITE_SRC or when it names no directory, so a refusal cannot pass for a Docker or test failure; with the source it runs vitest over the manifest without coverage"
  - "The manifest is defined by the walk: *.test.ts under tests/ and tools/ whose text names OOLITE_SRC (eight files, two of them name it only in a comment), the guard's own file excluded"
  - "The repopulator-as-a-whole row and the only-in-flight row share E-391's excerpt (Universe.m:6410-6429) rather than opening a new one"
  - "The Phase 15 kill-notification row gets the D-13 amendment note it lacked (ROADMAP's 'Recorded decisions this milestone changes', Phase 23)"
  - "No re-measure of the ceiling: 26-16 changed no src/ file, and only a comment changed in src/ since the soak commit 248aa2ac"

requirements-completed: [QUAL-12, QUAL-13, WORLD-19, AI-13]

coverage:
  - id: D1
    description: "npm run test:oolite-src runs every OOLITE_SRC-gated test file and refuses with 78 without the source"
    requirement: "QUAL-13"
    verification:
      - kind: unit
        ref: "tests/guards/oolite-src-manifest.test.ts (6 tests)"
        status: pass
      - kind: other
        ref: "docker compose run --rm test npm run --silent test:oolite-src (exit 78)"
        status: pass
      - kind: other
        ref: "docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src (8 files, 1620 tests, exit 0)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every divergence of the milestone has its FIDELITY row with a verbatim excerpt; the Key Decisions rows of the phase exist and the ROADMAP amendments of Phases 21 to 25 are confirmed"
    requirement: "WORLD-19"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts through test:oolite-src (verbatim case included)"
        status: pass
    human_judgment: true
    rationale: "Completeness of the audit against research section 10 and 26-COMPARISON.md is a reading; the plan's human-check asks a person to confirm the lists below"
  - id: D3
    description: "Final reruns after the last change: frozen 20-seed run, traffic run and collisions variant 21 of 21 on the remote"
    requirement: "QUAL-12"
    verification:
      - kind: integration
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance (21 of 21, a9bf147e)"
        status: pass
      - kind: integration
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance:traffic (21 of 21, a9bf147e)"
        status: pass
      - kind: integration
        ref: "wegolite-remote-run.sh run --rm test npm run test:acceptance:collisions (21 of 21, a9bf147e)"
        status: pass
    human_judgment: false
  - id: D4
    description: "verify-full exits 0 on the remote"
    requirement: "AI-13"
    verification:
      - kind: e2e
        ref: "wegolite-remote-run.sh run --rm verify-full (a9bf147e): exit 1, 201 passed, 1 failed (law-docking.spec.ts:276, a pre-existing draw-dependent regex)"
        status: fail
    human_judgment: true
    rationale: "Release gate not green: one pre-existing Phase 25 spec fails on a Math.random draw (stop-and-report item 1); the orchestrator settles the test fix and the rerun"

duration: 1h40m
completed: 2026-12-11
status: complete
---

# Phase 26 Plan 18: Milestone close-out Summary

**`npm run test:oolite-src` now runs all eight Oolite-source test files (1620 tests) and exits 78 without `OOLITE_SRC`. The FIDELITY and Key Decisions audit of the milestone is closed, and the security-audit todo is completed. The frozen, traffic and collisions runs are 21 of 21 after the last change. verify-full failed on one pre-existing, draw-dependent Phase 25 spec, reported below.**

## Performance

- **Duration:** 1h40m
- **Started:** 2026-12-11T21:52:25Z
- **Completed:** 2026-12-11T23:32:26Z (the remote runs ended after midnight)
- **Tasks:** 3 of 3
- **Files modified:** 10 (with this SUMMARY and the 26-16 correction)

## Accomplishments

- One named command for the Oolite-source checks (security item 7), with a manifest held to the walk by a guard.
- FIDELITY: two new rows and the arrival effect recorded; every Phase 26 row confirmed with its cited line.
- Key Decisions: four new rows, the "Pods never expire" amendment, the D-12 row extended to arrivals, and the missing D-13 note on the Phase 15 kill-notification row.
- The final acceptance reruns, and the stale verifications of Phases 22, 23, 23.1, 24 and 25 rerun.

## Task Commits

1. **Task 1 (tracer, tdd): one command for the Oolite-source checks**: `c1159992` (test, RED), `8912d04b` (feat, GREEN), `e66fde43` (docs, the todo moved to completed)
2. **Task 2: FIDELITY, Key Decisions, CHANGELOG and provenance audit**: `a9bf147e` (docs)
3. **Task 3: final reruns, release gate, stale verifications**: `18e1d93a` (docs)

**Plan metadata:** the commit that adds this SUMMARY. `commits: 5` is measured before it (`git rev-list --count e7af62b1..18e1d93a`); with it the plan has 6.

## TDD Gate Compliance

- **RED** `c1159992`: the guard and a signature-only stub runner. `docker compose run --rm test npx vitest run tests/guards/oolite-src-manifest.test.ts` exit 1, 6 of 6 failed on their assertions: the manifest equality and FIDELITY cases on the missing manifest, the planted-tree case on `expected [] to deeply equal [ 'tests/a.test.ts', … ]`, the parse case on `expected [Function] to throw`, and both runner cases on `expected +0 to be 78`. Semantic assessment: every target ran and failed on its planned assertion; no load, syntax or discovery failure.
- **GREEN** `8912d04b`: 6 of 6 pass. No refactor commit.
- `workflow.tdd_mode` is false, so the classifier record was not required. The RED evidence above is the run's own output.
- **Tracer gate (auto mode):** the verify was rerun end to end before Task 2: guard exit 0, refusal exit 78, pinned-tree run exit 0 (8 files, 1620 tests, 0 skipped).

## Task 1: the command

- `tools/oolite-src-run.ts` (run by `tsx`): checks `OOLITE_SRC` is set and names a directory, else writes a message naming the variable and exits **78**; reads the manifest (zod: a non-empty, sorted array of unique paths); spawns `node node_modules/vitest/vitest.mjs run <files>` with stdio inherited; exits with its status. No coverage, so the coverage thresholds of a full run never judge a subset.
- `tests/oolite-src-manifest.json`, the walk's eight files: `tests/contract/fidelity.test.ts`, `tests/oracles/population/population.self.test.ts`, `tests/oracles/population/repop.self.test.ts`, `tests/sim/world/hash.test.ts`, `tools/ai-harness/ai-reach.test.ts`, `ai-record.test.ts`, `populator-record.test.ts`, `spike.test.ts`. No harness module (`ai-reach.ts`, `load.ts` and the rest) is in it. Two files name the variable only in a comment; they are in by the plan's rule, and they are quick.
- The guard checks five things. The manifest equals the walk. It holds the FIDELITY check and only `*.test.ts` files. A planted tree in the OS temp directory catches an extra name, a missing name and a non-test module, and a file outside `tests/` and `tools/` is not listed. The parse refuses an unsorted, duplicated, non-array or empty manifest. The runner, spawned without the variable or with a file path, exits 78 and names the variable.
- Usage at a phase close:
  `mkdir -p /tmp/oolite-7437f22 && git -C /home/opencode/git/oolite archive 7437f22 src Resources | tar -x -C /tmp/oolite-7437f22 && docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src`.

The security todo moved to `completed/` with a closing note: item 3 `a77319a3` and `68e2963f` (26-03), item 5 `492c9ee9` (26-01), item 7 `c1159992` and `8912d04b` (26-18), item 8 `3497f255` (26-03).

## Task 2: the audit

### FIDELITY.md (ids used still end at E-401; every `### E-NNN` heading unique, 359)

Added:

- **The repopulator as a whole** (faithful; `src/sim/world/step.ts:183`, E-391's `Universe.m:6410-6429`). It ties the parts to their rows and names the port's divergences.
- **Repopulation only in flight** (divergence; `src/sim/world/step.ts:182`, E-391). Oolite counts the timer down in every update and repopulates whatever the player's status, the start screen excepted, so it repopulates while docked. Wegolite has no world while docked. The row quotes "World lifecycle and epoch bump points".
- **Witchpoint arrival effect**: no Phase 22 row covered it. The Phase 23 D-12 row (E-272, NPC jump effects) is extended to repopulated arrivals, and E-393 now points at E-272.

Confirmed present, with the inventory item each covers:

| Inventory item (research section 10, plan Task 2) | Row(s) |
| --- | --- |
| Shuttle and generic-traffic cut | E-390 (its excerpt is the script's `/* Generic traffic */` block) |
| Cut gates: Thargoids, medium and heavy hunters, assassins | E-389 names them and points at E-203 (and E-390 for the shuttle) |
| Hermit-less launch places | E-378 (selectors `_tradeStation`, `_pirateLaunch` not taken with one station), E-399 (`_pirateLaunch` never a hermit, E-203) |
| Comparison differences recorded as divergences (26-COMPARISON 1, 2, 8) | E-321, E-203, E-399; differences 3 to 7 are measured differences with pending todos, not divergences |
| Safe-course fix (26-03) | E-385 `view-impl.ts:340` (`unitOr`) |
| Rates and gates, forked streams, D-03 (26-05) | E-386 `plan.ts:670`, E-389 `repop-table.ts:431`, E-388 `repop-streams.ts:81` (in `gateDraw`'s doc comment, two lines above it), E-387 `plan.ts:677` quoting "Isolated system's outgoing smugglers (D-03, Phase 26)" (replaces the "faithful quirk" of research section 10) |
| 20 s timer and call site (26-06) | E-391 `repopulate.ts:238` |
| Witchpoint arrivals, D-01 ceiling skip (26-08) | E-392 `repop-places.ts:83`, E-393 `spawn.ts:680`, E-394 `repop-room.ts:31` |
| launchIndependentShip with escorts, sunskim hull swap (E-321 sentence), queue bound 16 (26-09) | E-395 `station-launch.ts:265`, E-396 `traders.ts:261`, E-397 `station-launch.ts:436`, E-398 `limits.ts:350`; E-321 carries the `sunskim-trader` sentence |
| Planet launch, Aegis raiders, no escorts from the planet (26-10) | E-399 `repop-places.ts:159`, E-400 `pirates.ts:264`, E-401 `pirates.ts:538` |
| Patrol replacement, E-375 closed, E-328 confirmed (26-11) | E-375 `station-launch.ts:223` (faithful), E-328 `responses.ts:796` (divergence kept) |
| Ceiling value from the soak (26-13) | E-394 states 152, kept by the owner on 2026-12-11 |
| 26-16 | took no row and moved none |

Each cited `src/` line above was read: every one lands on the code its row describes.

### Key Decisions (PROJECT.md)

Added: "Repopulation port (WORLD-19, Phase 26)", "Traffic acceptance scenario and thresholds (QUAL-12, Phase 26)" (amended in Task 3 with the final run), "Oolite comparison result (QUAL-13, Phase 26)", "The repop test flag (Phase 26)".
Amended: "Pods never expire (Phase 24)" with the repopulation soak (137 and 168 peaks, pods 22 and 38, rule not fired); "NPC jump effects deferred (Phase 23, D-12)" extended to arrivals; "Kill notifications and events (D-04, D-05)" given its D-13 note (see below).
Already current: "Repopulation ceiling (D-01, Phase 26)", "Isolated system's outgoing smugglers (D-03, Phase 26)", "Station traffic queue bound (Phase 26)", "Entity cap after the AI fight soak" (applied again by 26-13), "The main station's patrol replacement waits for Phase 26" (resolved by 26-11).

### ROADMAP "Recorded decisions this milestone changes" (Phases 21 to 25)

| Phase | Amendment | Evidence |
| --- | --- | --- |
| 21 | Phase 14 content refusal lifted for `aft_weapon_type`; others re-checked | Row "Phase 14 NPC steering scope…", "Amended in Phase 21 (plan 21-05, DATA-17)", `a865268d` |
| 21 | World snapshot v4 to v5 | Row "World snapshot version 5: the one v2.4 field set…", `7bd81fa5`; the v4 row marked "superseded by the v5 snapshot row of plan 21-03", `f646a2c0` |
| 22 | Inert populator stays for the frozen run; the live session moves to the new populator | Rows "First inert populator (WORLD-15)…" ("from plan 22-14 the table serves only the frozen path") and "The live session populates through the system populator (WORLD-08)", `0c5c72ca` |
| 23 | Fuel-injection cut reversed (CBT-20) | Row "Phase 14 NPC steering scope…", "Amended in Phase 23 (CBT-20, D13, D-19)", `6a343fb1` |
| 23 | Kill-time `shipTargetLost` narrowed (D-13); Phase 15 criterion 1 edited in 23-05 | Row "Phase 23 split; 23.1 inserted (D-19…)" records D-13, `ce01d010`; code and `.planning/milestones/v2.3-ROADMAP.md` criterion 1 in `dbd862d7`. **Gap found:** the Phase 15 row "Kill notifications and events (D-04, D-05)" still stated the old rule with no amendment note; plan 26-18 added it (`a9bf147e`) |
| 23.1 | "The decision to fire comes from the engine and test pilots only" superseded by CBT-19; running-defense cut reversed | That row's "Superseded by plan 23.1-20 (2026-12-06)", `0e815e5a`; row "Phase 14 NPC steering scope…", "Amended by plans 23.1-16 and 23.1-22", `554c1cd8` |
| 24 | Save schema v6 supersedes v5 | Row "Save v6 (Phase 24, D-02, D-02a)", `516f9d8b` |
| 25 | D-10 asymmetric credit replaced by D11's symmetric credit | Row "Destroy a ship at zero energy…" ("until plan 25-01: since D11 each is credited to the other") and the mutual-kill row ("amended by Phase 25 plan 25-01"), `84dcc60e` |

### CHANGELOG, NOTICE, ASSETS

- `## [Unreleased]` already has 26-11's "The main station replaces its lost police patrol, one at a time." and 26-12's "The system is repopulated every 20 seconds…". 26-16 fixed nothing, and 26-03's fixes are internal or `?test=1`-only, so no entry was added. No version bump.
- No asset was added in Phase 26. `NOTICE` and `ASSETS.md` are unchanged since the phase base `15eec07b`.
- `git ls-files` lists no Oolite log, save or probe output. The new `tests/oracles/population/repop-fixtures/*.json` (26-02) hold derived rates and gate decisions with the script's digest, the same class as Phase 22's fixtures, which have no ASSETS row. `tools/oolite-reference/steps/repop-*.steps` are inputs to the reference container. The raw 26-04 logs stay outside the repository (`/home/opencode/oolite-probes/runs-26-04`).
- The verify (test:oolite-src with the pinned tree) passed after the edits: 8 files, 1620 tests, exit 0. The default fidelity contract: 23 passed, 1 skipped (the verbatim case).

## Task 3: the reruns and the gate

### Ceiling data still current (no re-measure)

26-16's "Behaviour changed after the soak" reads **None**: the comparison found no port bug and changed no `src/` file. Since the soak commit `248aa2ac` (and the GPU sample's `cbcb9226`), the only `src/` change is the comment of `REPOPULATION_ENTITY_LIMIT` in `src/sim/world/limits.ts` (`049c4105`). Since the journey commit `51180641`, none. So 26-13's soak and GPU readings and 26-17's journey still describe this code. `REPOPULATION_ENTITY_LIMIT` stays 152 by the owner's decision (2026-12-11), and `docs/PERFORMANCE.md` is unchanged. The journey also passed again inside verify-full (leg A 5.5 min, leg B 11.7 s), with fe8ee114's 1 s segment bound.

### Remote runs (wrapper, one at a time, snapshot `a9bf147e`)

| Run | Result |
| --- | --- |
| `npm run test:acceptance` (frozen 20 seeds) | **21 of 21**, exit 0, 91 s |
| `npm run test:acceptance:traffic` | **21 of 21**, exit 0, 2,003 s; every rule at 0 in every seed; floors 12 arrivals, 35 station launches, 41 planet launches, 17 kills, fewest thinks 2; all 20 final hashes equal 26-15's at `d6af0666` (no `src/` change between) |
| `npm run test:acceptance:collisions` | **21 of 21**, exit 0, 94 s |
| `verify-full` | **exit 1**: lint, typecheck, assets:check, unit suite (505 files passed, 1 skipped; 16,863 tests passed, 175 skipped), build and check:dist all green; Chromium e2e 201 passed, **1 failed**: `tests/e2e/law-docking.spec.ts:276` (stop-and-report item 1) |
| `law-docking.spec.ts --repeat-each=8` (diagnosis) | 31 passed, 1 failed (line 158's case, the same multi-word species) |

The lint step did not trip over `.claude/worktrees/` in either local or remote runs.

### Stale verifications (PITFALLS m7(a))

All five VERIFICATION files cite files this phase changed (22: 11 files, e.g. `population/spawn.ts`, `limits.ts`; 23: 33; 23.1: 21; 24: `save-controller.ts`, `step.ts`; 25: `station-launch.ts`, `station-responder.ts`, `view-impl.ts` and others). Their named automated checks, rerun locally at `a9bf147e`:

| Phase | Check | Result |
| --- | --- | --- |
| 22 | (names none) its cited tests: `tests/sim/rng.test.ts`, `tests/sim/world/population`, `tests/oracles/population` | pass: 24 files, 2,056 tests, 1 skipped (OOLITE_SRC), exit 0 |
| 23 | `npx vitest run tests/oracles/ai tests/sim/ai tools/ai-harness` | pass: 48 files, 2,160 tests, 171 skipped (OOLITE_SRC cases, which test:oolite-src ran), exit 0 |
| 23.1 | its two named file lists (13 files) | pass: 403 and 160 tests, exit 0 |
| 24 | `npx vitest run` (full suite) | pass inside verify-full: 505 files, 16,863 tests |
| 25 | its named list (8 files) | pass: 396 tests, exit 0 |

No failure, so no re-verification is requested. Typecheck and lint (also named by 23.1 and 25) passed locally and in verify-full.

## Decisions Made

See `key-decisions` above.

## Deviations from Plan

**1. [Rule 2 - Missing amendment] D-13 note on the Phase 15 kill-notification row**
- **Found during:** Task 2 (ROADMAP amendments check)
- **Issue:** ROADMAP's Phase 23 amendment (D-13) landed in the code, the v2.3 ROADMAP and the D-19 row. The Phase 15 row "Kill notifications and events (D-04, D-05)" still described the pre-D-13 rule ("`shipTargetLost` … to every live ship whose `nav.targetId` is the victim").
- **Fix:** added an "Amended in Phase 23 (D-13, plan 23-05, commit `dbd862d7`…)" note that states the current rule from `src/sim/world/kill.ts`'s header.
- **Committed in:** `a9bf147e`

**2. [Task 1, structure] Separate docs commit for the todo move** (`e66fde43`), so the closing note could name the GREEN commit.

**3. [Correction in passing, orchestrator's request]** `26-16-SUMMARY.md` frontmatter: `commits: 4` to `5` and `plan_head_after: ddccddf9` to `abec4029` (`git rev-list --count c668b7d6..abec4029` is 5). It is committed with this SUMMARY.

**Total deviations:** 1 auto-fixed (Rule 2) and 2 structural. **Impact:** documentation only; no code outside the plan's files.

## Stop-and-report items

1. **The release gate is not green, for a reason outside this plan.** verify-full at `a9bf147e` failed one case, `law-docking.spec.ts:276` "a fine paid in full docks with the green CLEAN tag…". The spec's regex `\S+oids` (lines 158 and 290) does not admit a multi-word species. The labels hold "talking tree", and the sentence is drawn with `Math.random` (`src/app/session/event-router.ts:339`), so the case fails on such a draw: "…clean up after the talking treeoids." The game is right; the test is too narrow. The spec dates from Phase 25 (`f72a77eb`, `78592daa`), and no Phase 26 commit touched it or that code. A repeated rerun gave 31 of 32. **Proposed fix (test only, for the orchestrator or the model consensus):** `\S+oids` to `[^.]+oids` in both regexes, or a fixed `commsRandom` for the spec; then rerun `verify-full`, or at least the spec with `--repeat-each`. Recorded in `deferred-items.md`.
2. **Tracked review logs (no licence impact):** 17 `.review-diagnostics/*.log` files of Phase 23.1 are in git, against the commit rules. Recorded in `deferred-items.md`; not removed here.

## Proposed AGENTS.md sentence (the owner's file, not edited)

In the paragraph on the 20-seed run, after the collisions variant: "The traffic run (`npm run test:acceptance:traffic`, `tests/acceptance/traffic.traffic.ts`, about 35 minutes) is in no gate either: rerun it the same way after any change under `src/sim/npc/**` or `src/sim/world/**`, or to the repopulation (`src/sim/world/population/repop*.ts`, `repopulate.ts`, `station-launch.ts`), and record the result in the plan's SUMMARY. Run `npm run test:oolite-src` with the pinned Oolite tree at every phase close; it refuses with exit 78 without `OOLITE_SRC`."

## Issues Encountered

- The first lint run flagged `no-useless-assignment` and prettier formatting in the two new TypeScript files. Fixed before the GREEN commit.

## User Setup Required

None.

## Next Phase Readiness

All 18 plans of Phase 26 have SUMMARYs. Next: settle stop-and-report item 1 and rerun verify-full, then phase verification, then **`/gsd-audit-milestone`** (PITFALLS m7(b)). This SUMMARY gives it the amendment list and the stale-verification reruns. After that, `/gsd-complete-milestone` (version bump and release heading).

## Known Stubs

None.

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `principle-type-system-discipline/SKILL.md`, `principle-boundary-discipline/SKILL.md`, `principle-test-behavior-not-implementation/SKILL.md`, `render-skills-pointer/SKILL.md`; `vitest` through the Skill tool.

## Self-Check: PASSED

- Files exist: `tools/oolite-src-run.ts`, `tests/oolite-src-manifest.json`, `tests/guards/oolite-src-manifest.test.ts`, `.planning/todos/completed/2026-12-08-security-audit-test-gaps.md`, `deferred-items.md`; the pending copy of the todo is gone.
- Commits on this branch: `c1159992`, `8912d04b`, `e66fde43`, `a9bf147e`, `18e1d93a`.
- Acceptance criteria: `rg -c "test:oolite-src" package.json` = 1; `fidelity.test.ts` in the manifest = 1; `ai-reach.ts"|load.ts"` in the manifest = 0; "Repopulation port (WORLD-19, Phase 26)" and "Oolite comparison result (QUAL-13, Phase 26)" in PROJECT.md = 1 each; "outgoing smuggler" in FIDELITY.md ≥ 1. Task 3's "verify-full exit 0" is **not** met (stop-and-report item 1); "21 of 21" is recorded for the frozen and the traffic run.
