---
phase: 23-priority-ai-traders-and-pirates
plan: 26
subsystem: testing
tags: [phase-gate, verify-full, qual-12, criterion-5, validation, fidelity]

requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: all 37 other Phase 23 plans, merged at 5046276c
  - phase: main
    provides: the suite timeout fix (f16cd328, 431b59b1, a496aa26, 34b14382), merged at 00828f6f
provides:
  - "Phase 23 gated green on the remote: verify-full exit 0 at 00828f6f, the frozen run 21 of 21, criterion 5's Node and browser twins"
  - "23-VALIDATION.md validated: every narrowed criterion mapped to named passing tests, nyquist_compliant true"
  - "The handover to 23.1: AI off, no fight hash, carry-overs, folded and created todos, requirement states"
  - "PROJECT.md Key Decisions row: escorts of a mother with no tree stay inert until Phase 23.1"
affects: [23.1, 25, 26]

actuals:
  tokens: 8500   # chars/4 over the committed diff of 23-VALIDATION.md and PROJECT.md (this SUMMARY excluded)
  tasks: 3
  commits: 7     # measured: git rev-list --count --first-parent 5046276c..HEAD after this SUMMARY's commit (6 before it, the main merge included; the plain count adds main's 6 merged commits)
plan_head_before: 5046276c96cc620a18805079b01e1a55f99a3393
plan_head_after: a32a58bd3e16a3ffb4279afdef8ca1e6d2d5eee5

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/23-priority-ai-traders-and-pirates/23-26-SUMMARY.md
  modified:
    - .planning/phases/23-priority-ai-traders-and-pirates/23-VALIDATION.md
    - .planning/PROJECT.md

key-decisions:
  - "The phase gate runs at 00828f6f, which is 5046276c with main merged in for the suite timeout fix; nothing under src/, tests/ or tools/ differs, so the frozen run and twins taken at 5046276c test the same code"
  - "No world was re-pinned in Phase 23: none of criterion 5's named moves needed a re-pin"
  - "Plan 23-24's pirate-escort narrowing gets its Key Decisions row at the gate, so 23.1 revisits it when the pirate trees land"

requirements-completed: [AI-02, AI-03, CBT-20, WORLD-09]

coverage:
  - id: D1
    description: "verify-full exits 0 on the remote at the phase HEAD"
    verification:
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm verify-full (exit=0 elapsed=2651s snapshot=00828f6f)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The frozen 20-seed run is 21 of 21 (QUAL-12)"
    verification:
      - kind: other
        ref: "~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance (exit=0 elapsed=118s snapshot=5046276c, same src/ as 00828f6f)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Criterion 5: the Phase 14 and 17 worlds replay byte-identically (Node twins and the remote browser twin); no world re-pinned in the phase"
    verification:
      - kind: integration
        ref: "docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts (8 files, 555 passed)"
        status: pass
      - kind: e2e
        ref: "tests/e2e/combat.spec.ts on the remote (2 passed alone at 5046276c; 2 of 2 inside verify-full at 00828f6f)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every narrowed criterion maps to named passing tests in 23-VALIDATION.md; every cited file exists; the fidelity contract passes on the pinned tree"
    verification:
      - kind: other
        ref: "rg -c '^nyquist_compliant: true$' 23-VALIDATION.md = 1; test -f on 53 cited files, none missing"
        status: pass
      - kind: unit
        ref: "tests/contract/fidelity.test.ts with OOLITE_SRC at /tmp/oolite-7437f22 (24 of 24)"
        status: pass
    human_judgment: false
  - id: D5
    description: "AI off in ordinary play; AI-13 and CBT-19 still Pending; the eleven folded todos accounted for"
    verification:
      - kind: other
        ref: "rg -n 'AI_DEFAULT = false' src/app/session/test-flags.ts (line 30); '| AI-13 | Phase 26 | Pending |' count 1; 11 folded todo rows in 23-VALIDATION.md"
        status: pass
    human_judgment: false

duration: 2h 20min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 26: The Phase Gate Summary

**Phase 23 is gated green on the remote: `verify-full` exits 0 at 00828f6f, the frozen run is 21 of 21, and criterion 5's Node and browser twins replay with no world re-pinned. `23-VALIDATION.md` maps every narrowed criterion to named passing tests (`nyquist_compliant: true`), and the handover to 23.1 is recorded.**

## Performance

- **Duration:** about 2 h 20 min of wall time, including the halt and the resume. Most of it was remote runs: three `verify-full` runs, about 1 h 0 min together.
- **Started:** 2026-12-02T16:30Z (approx.)
- **Completed:** 2026-12-02T18:55Z
- **Tasks:** 3 of 3
- **Files modified:** 2 (plus this SUMMARY)

## Accomplishments

- The release gate, the frozen run and criterion 5's twins pass at the phase HEAD.
- The phase's re-pin list is matched to criterion 5's named moves, and it is empty.
- `23-VALIDATION.md` is rewritten as the validated map, with one row per criterion clause and 53 cited test files, all present.
- The fidelity contract passes 24 of 24 on the pinned tree, so no row is missing.
- The end state is recorded: AI off, no fight hash, the 23.1 carry-overs, eleven folded todos and nine created todos, each with its state, and the requirement states.
- One missing Key Decisions row is added (plan 23-24's pirate-escort narrowing).

## Gate Results (Task 1)

| Gate | Result |
|------|--------|
| `verify-full` at the phase HEAD | ✅ `exit=0 elapsed=2651s snapshot=00828f6f`. Unit stage: 421 files passed, 1 skipped (13,633 tests passed, 83 skipped, 555 s). Chromium e2e: 182 passed with 2 workers (32.2 min, `tests/e2e/combat.spec.ts` 2 of 2 among them). The last e2e stage: 2 passed. The remote load was 0.95 at the start, with no container but `wegolite-pw-mcp`. |
| `verify-full` before the timeout fix | ❌ `exit=1 elapsed=619s snapshot=5046276c`, then the rerun ❌ `exit=1 elapsed=525s`. Both stopped in the unit stage on timeouts only, a different set each time (7 files, then one `ai-zone` probe at 120 s). The eight files passed alone: 299 tests in 25 s, `exit=0 elapsed=28s`. |
| Frozen 20-seed run (QUAL-12) | ✅ `exit=0 elapsed=118s snapshot=5046276c`: **21 of 21** passed. |
| Criterion 5, Node twins (local Docker) | ✅ `tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts`: 8 files, 555 passed. |
| Criterion 5, browser twin (remote) | ✅ `combat.spec.ts` alone: 2 passed, `exit=0 elapsed=55s snapshot=5046276c`. Also 2 of 2 inside the green `verify-full`. |

**Why the first runs failed.** The unit suite timed out under its own parallel load on the remote. The ESLint-probe guards ran beside the unit files, so tests near their 5 s and 30 s limits overran. Main fixed this in test configuration only:

- `f16cd328`: the ESLint-probe guards run after the unit group, one file at a time.
- `431b59b1`: the source-text guards get a 30 s limit in their own project.
- `a496aa26`: the ESLint-probe guards run three files at a time.
- `34b14382`: they run one at a time again, and the unit limit becomes 15 s.

`vitest.config.ts` now has three projects: `unit`, `guards` and `lint-probes`, the last run after the unit group with no file parallelism. Main was merged in at `00828f6f`. `git diff 5046276c 00828f6f -- src tests tools` is empty, so the frozen run and the twins taken at `5046276c` tested the same code.

## Re-pins of the phase (criterion 5, R2-M10)

Every `23-*-SUMMARY.md` was read. **The list of world re-pins is empty**: no twin hash, flight-hash pin, v5 hash, debris golden or oracle fixture moved in Phase 23.

- **D-13 (plan 23-05):** nothing re-pinned. Only behavioural assertions of `tests/sim/world/kill.test.ts` changed, each with its measured cause.
- **Ident lock (plan 23-21):** no re-pin. The Node and browser twins pass unchanged.
- **E-80 (plan 23-02, conditional):** verdict SAME against real Oolite, with no code change.
- **Corridor side effects (plan 23-28, conditional):** no hash, snapshot, golden or twin moved.
- **E-150 (plan 23-29, conditional):** no golden or twin moved, because the debris twin's kill releases no wreck.

What the SUMMARYs otherwise call a re-pin is a guard count in `tests/guards/dead-mode-gates.test.ts` (plans 23-04, 23-18 and 23-29). Four other files changed on purpose, none of them a criterion-5 world:

- the content golden `comms.json` (plan 23-13);
- the content golden `ships-npc.json` (plan 23-37);
- the HUD text expectations of `hud.spec.ts` and `hyperspace.spec.ts` (plans 23-31 and 23-32).

## Task Commits

1. **Task 1: the release gate and the frozen run (tracer):**
   - `1c414b69` (docs): the runs at 5046276c.
   - `2843da7f` (docs): the halt on the timeouts.
   - `00828f6f` (merge of main with the timeout fix, as the orchestrator directed).
   - `b4eaa5bb` (docs): the green `verify-full` at 00828f6f.
2. **Task 2: criteria to evidence, and the fidelity contract on the pinned tree:** `a73e8541` (docs).
3. **Task 3: the end state, AI off, the carried items, the folded todos:** `a32a58bd` (docs).

The tracer feedback gate re-ran `verify-full` at 00828f6f, and it was green before Tasks 2 and 3.

## Files Created/Modified

- `.planning/phases/23-priority-ai-traders-and-pirates/23-VALIDATION.md`: holds the phase gate with its runs and the re-pin list. It also holds the per-criterion map, the moved rows, Wave 0 checked, the manual verifications with their results, the end state and the sign-off. Status is `validated`, with `nyquist_compliant: true` and `wave_0_complete: true`.
- `.planning/PROJECT.md`: one Key Decisions row, "Escorts of a mother with no tree stay inert until Phase 23.1 (Phase 23, D-19, plan 23-24)".

## Acceptance Criteria

- **Task 1:**
  - The `verify-full` exit line is `exit=0 elapsed=2651s snapshot=00828f6f`, and the acceptance run is 21 of 21: PASS.
  - The re-pin list is stated, and it is empty for worlds: PASS.
  - The criterion-5 Vitest command exits 0: PASS.
- **Task 2:**
  - `rg -c '^nyquist_compliant: true$' 23-VALIDATION.md` prints 1: PASS.
  - `test -f` succeeds for all 53 test files the map cites: PASS. The list:
    - `tests/app/session/`: `test-flags.test.ts`, `tick-parity.test.ts`, `traffic.test.ts`.
    - `tests/contract/fidelity.test.ts`.
    - `tests/e2e/combat.spec.ts`.
    - `tests/guards/`: `ai-reachability.test.ts`, `departure-path.test.ts`, `npc-missiles-tripwire.test.ts`, `on-event-handlers.test.ts`, `target-weapon-range-tripwire.test.ts`.
    - `tests/oracles/ai/ai.self.test.ts`.
    - `tests/oracles/npc/injector/`: `injector.self.test.ts`, `sites.self.test.ts`.
    - `tests/sim/ai/priority/`: `behaviours.replay`, `comms.replay`, `conditions-combat.replay`, `conditions-route.replay`, `configurations.replay`, `core.replay`, `d16.replay`, `engine.property`, `escort.replay`, `handlers`, `helpers.replay`, `responses.replay`, `trees.replay` and `wake.property` (each a `.test.ts` file).
    - `tests/sim/ai/priority-state.property.test.ts`.
    - `tests/sim/ai/scenarios/`: `departures`, `escort` and `trader` (each a `.scenario.test.ts` file).
    - `tests/sim/npc/`: `attack`, `docking-steer`, `idle-fallback`, `injector` and `land` (each a `.test.ts` file).
    - `tests/sim/world/`: `ai-cadence`, `ai-drain.property`, `corridor-side-effects`, `departure`, `flight-hash-pins`, `heat-death-blast`, `jump-out`, `kill`, `launch`, `mutual-kill-ai`, `requests`, `self-delivery`, `station-launch-record` and `wreck-lifetime.oolite` (each a `.test.ts` file), and `population/spawn-ai.test.ts`.
    - `tools/ai-harness/`: `ai-reach.test.ts`, `ai-record.test.ts`.
  - The fidelity contract passes 24 of 24 with `OOLITE_SRC` at `/tmp/oolite-7437f22`. That tree is byte-identical to `git archive 7437f22 src Resources` (`diff -r` clean): PASS.
- **Task 3:**
  - `rg -n "AI_DEFAULT = false"` matches line 30, and `export const AI_DEFAULT = true` matches nothing: PASS.
  - `| AI-13 | Phase 26 | Pending |` appears once, and so does `| CBT-19 | Phase 23.1 | Pending |`: PASS.
  - The eleven folded todos are listed with a state each (11 rows): PASS.

## Decisions Made

- **Gate snapshot.** The gate snapshot is 00828f6f, which is 5046276c with main's timeout fix merged. Nothing under `src/`, `tests/` or `tools/` differs, so the earlier frozen run and twin results stand.
- **Pirate-escort narrowing.** Plan 23-24 flagged that its decision had no Key Decisions row, so it now has one: escorts of a pirate mother stay inert until 23.1. Task 3 asks for a missing decision row; the row adds no new decision.
- **FIDELITY E-204.** Its divergence cell still says Wegolite has no NPC AI. It is left to 23.1 and recorded in the end state. Task 2 adds only the rows the contract walk finds, and the walk finds none. Plan 23-24 addressed the question to 23.1.

## Deviations from Plan

**1. [Gate failure, resolved outside the plan] `verify-full` timed out twice at 5046276c**
- **Found during:** Task 1, the tracer's `<verify>`.
- **Issue:** both runs failed in the unit stage on timeouts only, and the files passed alone.
- **Action:** halted as the plan says, with no code touched. The orchestrator fixed the suite configuration on main (`f16cd328`, `431b59b1`, `a496aa26`, `34b14382`) and directed a merge (`00828f6f`). `verify-full` then passed at the new HEAD.
- **Committed in:** `1c414b69`, `2843da7f`, `00828f6f`, `b4eaa5bb`.

**2. [Rule 2 - Missing record] The Key Decisions row for plan 23-24's escort narrowing**
- **Found during:** Task 3, reading plan 23-24's open questions.
- **Fix:** one PROJECT.md row.
- **Committed in:** `a32a58bd`.

**Total deviations:** 2. **Impact:** the gate needed a test-configuration fix from main. No code changed in this plan.

## Open questions for the model consensus

These were raised by executors and are not settled by this plan. They are not for the owner.

- **23-23 and 23-33:** the replay delivers the leaving ship's own `shipWillEnterWormhole` inline at `exitSystem`, but the D-02 stand-in never posts it to a ship that has left. Should the replay drop that delivery and record the difference against the D-02 row? Plan 23-33 kept it, because dropping it changes the leader's last handler set.
- **23-33:** the replay keeps a jumped leader visible in the view while the world retires it. No recorded escort decision depends on it, and FIDELITY records the difference. Confirm this as the pinned replay behaviour.
- **23-24:** no Node twin steps an AI-on populated world for long with `aiSystem` facts. Plan 23-30's scenarios and cadence test now step one for minutes. Is that coverage enough, or should 23.1 name a longer twin?
- **23-30:** escorts reach their mother's attacker through more than one entry of the escort tree, so the defence scenario does not pin the defensive entry itself. Should 23.1 add a unit test of that configuration?

Two records belong to 23.1, and neither is a test question. One is FIDELITY E-204's wording (plan 23-24). The other is the escort narrowing, which lapses for pirate mothers when the pirate trees land; it now has its Key Decisions row.

## Issues Encountered

`verify-full`'s unit stage timed out at 5046276c. Main fixed it, as above. Shortening the unit suite's long pole is now todo `2026-12-02-speed-up-the-unit-suite-long-pole.md`, after Phase 23 (owner).

## Known Stubs

None. This plan writes records only.

## Skills read

The five forced skills, the main checkout's copies, as the skill gate asks: `.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md` and `.claude/skills/render-skills-pointer/SKILL.md`. No task named an on-demand skill, and the plan writes no code.

## Next Phase Readiness

Phase 23 is complete:

- AI stays off in ordinary play.
- No fight hash is pinned.
- Phase 23.1 carries D-05, the D-09 flood, D-12's event, the slow-bump owner question, A5, the player's fleeing status, `oolite_cargoDropped` and WR-05.
- The `setWeapons` facing todo, the pirate-escort narrowing and the E-204 wording are recorded for 23.1.
- AI-02, AI-03, CBT-20 and WORLD-09 close with this plan.
- AI-13 (Phase 26) and CBT-19 (Phase 23.1) stay Pending.

The phase is ready for `/gsd-verify-work 23` and `/gsd-plan-phase 23.1`.

## Self-Check: PASSED

- Files exist: `.planning/phases/23-priority-ai-traders-and-pirates/23-VALIDATION.md` and `.planning/PROJECT.md`, both modified.
- Commits `1c414b69`, `2843da7f`, `00828f6f`, `b4eaa5bb`, `a73e8541` and `a32a58bd` are on this branch. `git rev-list --count --first-parent 5046276c..HEAD` was 6 before this SUMMARY's commit.
- STATE.md and ROADMAP.md were not touched by this plan. The ROADMAP.md change on the branch comes from main's merge.
