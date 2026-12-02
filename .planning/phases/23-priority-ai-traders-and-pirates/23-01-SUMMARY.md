---
phase: 23-priority-ai-traders-and-pirates
plan: 01
subsystem: planning, testing
tags: [roadmap, requirements, phase-split, guard-scanner, typescript-scanner, vitest]

requires: []
provides:
  - "Phase 23.1 (Pirates, Fire and the Switch-On) inserted in ROADMAP.md with goal, CBT-19, staged AI-04 and AI-13, criteria and carried-over items (D-19)"
  - "Phase 23 narrowed: CBT-19 and AI-04 moved, criterion 3 is CBT-20, criterion 5 names its two intended and three conditional re-pins"
  - "WORLD-09 and criterion 2 without 'at the witchpoint' (D-02); plumes removed (D-11)"
  - "CBT-19 mapped to Phase 23.1 in REQUIREMENTS.md (37 of 37 mapped)"
  - "PROJECT.md Key Decisions row for the split, D-02, criterion 5, D-13 and D-21 to D-24"
  - "withoutComments in tests/guards/source-scan.ts driven by ts.createScanner (WR-03), offsets and lines exact"
affects: [23-02, 23-05, 23-21, 23-24, 23-25, 23-26, 23-28, 23-29, 23.1, every tests/guards tripwire]

actuals:
  tokens: 10663
  tasks: 2
  commits: 3
plan_head_before: 1c04fdc8c116079c568b71b979e1153609f7edbe
plan_head_after: 5293c0856d84a388526f1d0323d1e3c39f30c47b

tech-stack:
  added: []
  patterns:
    - "Guard comment stripping by the TypeScript scanner: re-scan a slash as a regex after a non-operand token, re-scan template spans at a substitution's closing brace, blank comments to spaces"

key-files:
  created:
    - .planning/phases/23.1-pirates-fire-and-the-switch-on/.gitkeep
  modified:
    - .planning/ROADMAP.md
    - .planning/REQUIREMENTS.md
    - .planning/PROJECT.md
    - tests/guards/source-scan.ts
    - tests/guards/source-scan.test.ts
    - .planning/todos/pending/2026-11-19-guard-scanner-hardening.md

key-decisions:
  - "Phase 23 split; 23.1 inserted (D-19): pirates, NPC fire, fight measurements and the single switch-on (CBT-19) move to 23.1; AI stays off in ordinary play until then"
  - "withoutComments blanks comments to spaces (same length, same lines) instead of deleting them, so offsets and lineOf are exact"

patterns-established:
  - "A slash is a regex literal unless the previous significant token ends an operand (a name, a literal, `)`, `]`, `++`, `--`, a keyword used as a property name)"

requirements-completed: [AI-02]

coverage:
  - id: D1
    description: "Phase 23.1 inserted and Phase 23 narrowed in ROADMAP.md, CBT-19 re-mapped in REQUIREMENTS.md, the split recorded in PROJECT.md"
    verification:
      - kind: other
        ref: "Task 1 acceptance greps (grep -c '^### Phase 23.1:', '| CBT-19 | Phase 23.1 |', criterion 5 wording, no 'at the witchpoint', no plumes, D-05/D-09/D-12 and oolite_cargoDropped in 23.1, CBT-19 unchecked) and gsd-tools roadmap.get-phase 23.1 --pick found = true"
        status: pass
    human_judgment: true
    rationale: "Planning prose: the wording of the moved criteria and the carried-over items is a reading of D-19 that the phase verifier should confirm against 23-CONTEXT.md"
  - id: D2
    description: "withoutComments on the TypeScript scanner: regex literals with quotes or comment openers, template substitutions and division handled; lines and offsets exact"
    verification:
      - kind: unit
        ref: "tests/guards/source-scan.test.ts#withoutComments (8 cases, 15 tests in file)"
        status: pass
      - kind: unit
        ref: "docker compose run --rm test npx vitest run tests/guards + the 5 other importers of source-scan.ts (41 files, 676 tests)"
        status: pass
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm -T test at 5293c085 (361 files passed, 1 skipped; 11581 tests passed)"
        status: pass
    human_judgment: false

duration: 30min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 01: The Phase 23 / 23.1 split and the token-based guard scanner Summary

**Phase 23.1 inserted and Phase 23 narrowed (D-19, D-02, D-11, criterion 5 with its five named re-pins) in ROADMAP, REQUIREMENTS and PROJECT; `withoutComments` rebuilt on `ts.createScanner`, so a quote or `/*` in a regex literal no longer blinds a guard (WR-03)**

## Performance

- **Duration:** 30 min
- **Started:** 2026-12-02T01:46:56Z
- **Completed:** 2026-12-02T02:16:57Z
- **Tasks:** 2 of 2
- **Files modified:** 7 (one created)

## Accomplishments

- **ROADMAP.md.** `gsd_run phase insert 23 "Pirates, Fire and the Switch-On"` created the 23.1 entry and its directory; the entry was then filled: goal (four pirate trees replayed against the Phase 23 traces, fore and aft fire through the fire gate with running defense and close-with-target, the fight measurements, one switch-on), Requirements CBT-19, Staged AI-04 and AI-13, Depends on Phase 23, the inherited 23-CONTEXT.md, criteria moved from Phase 23 (the pirate replay and the 30/60/144 Hz populated-fight hash, former criterion 3 whole, the ordinary-play clause, the QUAL-12 run), the carried-over items (D-05, D-09's flood measurement, D-12's sim event, the slow-bump question, the fight cost re-measure A5, the player's fleeing status `PlayerEntity.m:3075-3100`, `oolite_cargoDropped` at `oolite-priorityai.js:4813`; both citations checked at pin 7437f22), the superseded CBT-15 row and the running-defense reversal, the WR-05 todo, and the note that systems thin out until Phase 26.
- **Phase 23 narrowed.** Requirements AI-02, AI-03, CBT-20, WORLD-09 with "CBT-19 and the staged AI-04 moved to Phase 23.1 (D-19)"; goal without "in ordinary play", fire or pirates (traces of all six roles recorded, traders and escorts in Vitest scenarios); criterion 1 trader and escort replay plus round trip; criterion 2 "jumping out where the AI decides (D-02)"; criterion 3 = CBT-20; criterion 4 with the pirate entries "deferred to 23.1"; criterion 5 names the two intended moves (D-13 in 23-05, the ident lock in 23-21) and the three conditional ones (E-80 in 23-02, the corridor side effects in 23-28, E-150 in 23-29); a "Default" line for traffic on, AI off; the plumes clause removed (D-11); the M9 bullet replaced by D-09's rule; the aft-branch and decision-source bullets marked as moved.
- **ROADMAP milestone sections.** Milestone phase list, staged verification (AI-04, AI-13), "Recorded decisions this milestone changes" (fuel-injection reversal and D-13 stay in 23, fire-decision-source and running defense in 23.1), the execution-order table and the tripwire ordering rule, Coverage (23: 4, 23.1: 1) and Progress.
- **REQUIREMENTS.md.** WORLD-09 reads "jump out" with a D-02 note; `| CBT-19 | Phase 23.1 | Pending |`; staged notes and the coverage line (37 of 37); CBT-19 and AI-13 stay unchecked.
- **PROJECT.md.** One Key Decisions row "Phase 23 split; 23.1 inserted (D-19, 2026-12-01)" with D-19, D-02, criterion 5's named re-pins, D-13 (owner-approved, implemented by 23-05), D-21 to D-24, D-11 and the AI-off-until-23.1 rule.
- **Guard scanner (WR-03).** `withoutComments` walks `ts.createScanner` tokens, calls `reScanSlashToken` where an expression can start and `reScanTemplateToken` at a substitution's closing brace, and blanks comment text to spaces while keeping every line break. Every export and signature of `tests/guards/source-scan.ts` is unchanged.

## Task Commits

1. **Task 1: the split end to end (tracer)** - `ce01d010` (docs)
2. **Task 2: withoutComments on the TypeScript scanner** - RED `4c5ce046` (test), GREEN `5293c085` (fix)

## TDD Gate Compliance

- **RED** `4c5ce046`: five new cases failed on the old lexer on their planned `toContain` / `not.toContain` assertions (quote of each kind in a regex, `/*` in a regex class, template substitution comments); three cases (comment removal, division, line numbers) passed, as regression protection. The full-file TAP report was rejected by `gsd_run check tdd-red-evidence` as `invalid_record` only because Vitest's `tap-flat` prints multi-line `actual:` values unindented; the target-only rerun (`-t "regex literal whose class holds a comment opener"`, actual `"const re = /[ "`) returned `RED_EVIDENCE_OK` (`target_test_failed`). Semantic assessment: the target ran and failed because the hand-rolled lexer does not know regex literals; no load, syntax or fixture fault.
- **GREEN** `5293c085`: 15 of 15 in the file.
- **REFACTOR:** none (Prettier formatting folded into the GREEN commit).

## Verification

- `docker compose run --rm test npx vitest run tests/guards` plus the other importers of the scanner (`tests/app/session/death-flow`, `event-router-damage`, `tests/render/specular-tint`, `tests/sim/npc/constants`, `tools/ai-harness/dist-check`): 41 files, 676 tests passed.
- Old against new output, whitespace-normalised, over all 772 `.ts` files in `src`, `tests` and `tools` (scratch under `/tmp`): no difference in any `src/` or `tools/` file, no length or line-count change anywhere; 118 differing lines, all in test files where the old lexer had desynchronised (mostly on the `/\/\*[\s\S]*?\*\//` regexes in test helpers, which also left a stray quote after end of file); the new output is correct in each.
- `docker compose run --rm lint` exit 0 (after Prettier on `source-scan.ts`); `docker compose run --rm typecheck` exit 0.
- Full suite on the remote (`wegolite-remote-run.sh run --rm -T test`, snapshot 5293c085): 361 files passed, 1 skipped; 11,581 tests passed, 16 skipped; exit 0.
- `gsd-tools query roadmap.get-phase 23.1 --pick found` prints `true`.
- Every Task 1 acceptance grep: PASS (23.1 heading 1; CBT-19 row 1; "jumping out at the witchpoint" 0; "jump out at the witchpoint" 0; plumes in Phase 23 0; criterion 5 wording 1; E-150 clause 1; "Phase 23.1" in PROJECT.md 1; D-05/D-09/D-12 in 23.1 4; `oolite_cargoDropped` in 23.1 1; CBT-19 unchecked 1). Task 2: `createScanner` count 2.
- Frozen 20-seed run: not due (no `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` change).

## Decisions Made

- Comments are blanked to spaces of the same length (the old lexer deleted line comments and folded a block comment to one space). Offsets and columns now match the source too; no guard's verdict changed.
- A slash counts as division only after an operand end (names, literals, `)`, `]`, `++`, `--`, a keyword after `.` or `?.`); after `}`, after expression keywords (`return`, `typeof`, ...) and at a template substitution's start it begins a regex. A misjudged slash stays within its line, because the scanner ends an unterminated regex or string at the line break.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Consistency] Planning text that would have contradicted the split**
- **Found during:** Task 1
- **Issue:** Three ROADMAP passages outside the named edit list still placed moved work in Phase 23: the tripwire ordering rule (`fire-decision-source` "Phase 23"; the missiles guard "lands with CBT-19 in Phase 23"), Phase 23's "Decisions to settle" (the `MAX_ENTITIES` question, now D-05 in 23.1) and its Todos line (WR-05).
- **Fix:** Each now names Phase 23.1 (the missiles guard lands in Phase 23 with plan 23-24, before the 23.1 switch-on). The execution-order row of Phase 24 depends on 23.1 as well (its pirates come from there), and the Progress "Execution order" line lists 22.2, 22.3 and 23.1, which it lacked. No other phase's entry was touched.
- **Files modified:** .planning/ROADMAP.md
- **Committed in:** ce01d010

**2. [Rule 3 - Blocking] gsd `phase insert` side effect**
- **Found during:** Task 1
- **Issue:** The launcher also rewrote `.planning/state.json` (orchestrator-owned).
- **Fix:** Restored that one file (`git checkout -- .planning/state.json`); the created `.planning/phases/23.1-pirates-fire-and-the-switch-on/.gitkeep` is committed.
- **Committed in:** ce01d010

**3. [Rule 1 - Wording] "in ordinary play" in the Phase 23 goal**
- **Found during:** Task 1 acceptance
- **Issue:** The action asked the goal to say AI is off in ordinary play until 23.1, while the truth requires the goal to no longer contain "in ordinary play".
- **Fix:** The goal says the AI stays switched off outside the scenarios until 23.1's switch-on; the "traffic on, AI off" default is stated in a separate **Default** line.
- **Committed in:** ce01d010

**Total deviations:** 3 auto-fixed (2 Rule 1, 1 Rule 3). **Impact:** consistency only; no scope change.

## Issues Encountered

- Vitest's `tap-flat` reporter emits multi-line `actual:` values unindented, which the RED classifier rejects as malformed TAP; a single-line target rerun was used (see TDD Gate Compliance).

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

- The new tripwires of plans 23-05, 23-22, 23-24 and 23-25 can lean on `withoutComments`.
- Plan 23-26's gate must match every re-pin to criterion 5's named moves.
- WR-05 of `2026-11-19-guard-scanner-hardening.md` stays pending for Phase 23.1.

Skills read: typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (project, forced); vitest (on demand, named by Task 2).

## Self-Check: PASSED

- FOUND: .planning/phases/23.1-pirates-fire-and-the-switch-on/.gitkeep, tests/guards/source-scan.ts, tests/guards/source-scan.test.ts
- FOUND commits: ce01d010, 4c5ce046, 5293c085 (ancestors of HEAD)

---
*Phase: 23-priority-ai-traders-and-pirates*
*Completed: 2026-12-02*
