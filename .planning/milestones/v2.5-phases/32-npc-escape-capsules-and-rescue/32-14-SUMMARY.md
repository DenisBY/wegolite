---
phase: 32-npc-escape-capsules-and-rescue
plan: 14
subsystem: sim-world
tags: [escape-capsule, abandonment, ejection, step-options, acceptance, measure, fidelity]

requires:
  - phase: 32
    provides: "32-07: shouldAbandon, abandonShip and CombatOptions.ejection; 32-05/32-06: the capsule and its shuttle AI; 32-08: the capsule tow; 32-09: the police self-destruct; 32-12: crewContentOf; 32-13: the hint and FIDELITY rows E-451 to E-455"
provides:
  - "AiStepContent.crew and combat.ejection in buildStepOptions: the one switch of the NPC abandonment, on in the app whenever the crew tables exist"
  - "The Node twin's crew tables (tests/helpers/ai-world.ts), so the traffic twin abandons as the app does"
  - "tests/sim/world/ejection-switch.test.ts: the switch end to end on the twin"
  - "The companion ejection run: tests/measure/ejection-staging.ts, ejection-staging.measure.ts, ejection-soak-rules.ts, ejection-soak.measure.ts (a hand run in no gate, named in AGENTS.md)"
  - "FIDELITY E-195 closed for the ejection; PROJECT.md Key Decisions row for the switch"
affects: [phase-32-verification, 33]

plan_head_before: 0014d8cc294a440c83181f19c1fd75f7e51c561b
plan_head_after: 49f590b2973fcd0f62a88fa9dfc8874b95eb9160

actuals:
  tokens: 65500
  tasks: 4
  commits: 8

tech-stack:
  added: []
  patterns:
    - "A measurement whose rules are committed before it runs: staging proofs first, the rules file alone, then the run"
    - "Pass-through vi.mock wrappers with importOriginal as recording seams (shouldAbandon, applyLedger, debrisAdmitted, retireShip)"
    - "A static body's position is read through WorldView.body(id), never through world.store"

key-files:
  created:
    - tests/sim/world/ejection-switch.test.ts
    - tests/measure/ejection-staging.ts
    - tests/measure/ejection-staging.measure.ts
    - tests/measure/ejection-soak-rules.ts
    - tests/measure/ejection-soak.measure.ts
  modified:
    - src/app/session/step-options.ts
    - src/app/session/sim-driver.ts
    - tests/helpers/ai-world.ts
    - tests/app/session/step-options.test.ts
    - tests/app/session/sim-driver.test.ts
    - tests/sim/world/population/debris-reserve.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - AGENTS.md

key-decisions:
  - "The NPC abandonment has one switch: buildStepOptions sets combat.ejection only when the AI content carries the crew tables; no golden, twin hash or pin moved"
  - "The companion run's first remote run failed two floors (7 of 8 abandonments, 0 placed capsules docked); the cause of the docking miss was a defect in the staging module (the station centre read as the origin); the model consensus authorised one correction cycle, and the one rerun passed every floor"
  - "The rules file has two commits by that authorisation: the second changes only STAGING_COMMIT; every floor, schedule and the rotation are byte-identical"
  - "Only the trader mother class is proven; escort and defender have no pair, and the staged attacker of a pirate or a police ship flees outnumbered, so the self-destruct floor is a reading carried by tests/sim/world/self-destruct.test.ts"

patterns-established:
  - "Companion run for an event the traffic run cannot force: stage the cause, judge every instance that occurs by pre-committed cohort rules"

requirements-completed: [AI-10, AI-17, LAW-05]

coverage:
  - id: D1
    description: "With the crew tables in the AI content the session's step options carry combat.ejection; without them, with a one-system galaxy, without comms or with the AI off they do not; the driver rebuilds the tables only for a new comms table or galaxy list"
    requirement: "AI-10"
    verification:
      - kind: unit
        ref: "tests/app/session/step-options.test.ts#the NPC abandonment's crew tables (Phase 32, AI-10)"
        status: pass
      - kind: unit
        ref: "tests/app/session/sim-driver.test.ts#the crew tables of the NPC abandonment (Phase 32, AI-10)"
        status: pass
    human_judgment: false
  - id: D2
    description: "On the twin a pod-fitted trader hit low on energy at a tick that passes the roll launches one capsule flying the shuttle tree and becomes a hulk; a tick that fails the roll, or no crew tables, launches nothing; 600 steps keep R1, R3 and R4"
    requirement: "AI-10"
    verification:
      - kind: unit
        ref: "tests/sim/world/ejection-switch.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "The debris reserve rule with one capsule more per worst kill still gives POPULATION_DEBRIS_RESERVE (104)"
    requirement: "AI-10"
    verification:
      - kind: unit
        ref: "tests/sim/world/population/debris-reserve.test.ts#should keep the reserve with one escape capsule more per worst kill"
        status: pass
    human_judgment: false
  - id: D4
    description: "Companion run on Dizaoner and Lave, two runs each of 72,000 ticks: R1 to R8 hold, every hulk follows its cohort's rule (survival, or self-destruct at exactly T + 1,200 with no killer and no credit), a placed capsule docks and one lands, 9 hit-triggered abandonments"
    requirement: "AI-17"
    verification:
      - kind: other
        ref: "tests/measure/ejection-soak.measure.ts (remote hand run at 49f590b2, exit 0; the first run at 3dac7e5c exited 1 on a harness defect)"
        status: pass
    human_judgment: true
    rationale: "A hand run in no gate; its first run failed and one authorised correction cycle preceded the pass, so the reader should see both results"
  - id: D5
    description: "The three acceptance runs with the abandonment on: 20-seed, collisions and traffic exit 0; three traffic seeds see one capsule each"
    requirement: "AI-17"
    verification:
      - kind: other
        ref: "npm run test:acceptance, test:acceptance:collisions, test:acceptance:traffic (remote hand runs at 3dac7e5c)"
        status: pass
    human_judgment: false
  - id: D6
    description: "FIDELITY E-195 records that NPC ships are fitted with pods by the has_escape_pod roll and abandon by Oolite's test; PROJECT.md records the switch"
    requirement: "LAW-05"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts"
        status: pass
    human_judgment: false

duration: 165min
completed: 2026-12-21
status: complete
---

# Phase 32 Plan 14: Switch the NPC abandonment on and prove it in a companion run Summary

**NPC ships that carry an escape pod now abandon ship in the app (one switch, `combat.ejection`, set by `buildStepOptions` when the crew tables exist); the companion ejection run failed two floors on its first run because of a defect in its own staging module, and passed every floor on the one rerun the model consensus authorised.**

## Performance

- **Duration:** about 2 h 45 min, most of it remote runs
- **Tasks:** 4
- **Files modified:** 15 (5 created)
- **Commits:** 8 (measured, `0014d8cc..49f590b2`)

## Accomplishments

- `AiStepContent.crew` and `combat.ejection`: the driver builds the crew tables with `crewContentOf(comms, galaxy)` and caches them by the comms table and the galaxy list. With no tables (one-system galaxy, no comms, AI off) nothing abandons.
- The Node twin carries the same tables, so `trafficTwin` and `aiWorldTwin` abandon as the app does. `aiStepContent` is exported from `tests/helpers/ai-world.ts`; the pinned functions are untouched.
- `tests/sim/world/ejection-switch.test.ts` (7 cases): a staged hit on Lave's trader 101 at tick 8 launches one capsule that flies the shuttle tree and leaves a hulk; tick 5 launches nothing; no crew tables launches nothing.
- The debris reserve holds with a capsule counted (W + 1 = 22 still gives 104). FIDELITY E-195 is closed for the ejection. PROJECT.md row 381 is amended and a Key Decisions row records the switch.
- The companion ejection run exists, is named in AGENTS.md's hand-run paragraph, and passed on its rerun. This run, not the traffic run, carries SC2's evidence.

## Task Commits

1. **Task 1 (tracer): the switch** - `057197fa` (feat)
2. **Task 2: debris reserve, E-195, PROJECT.md** - `d108942a` (test)
3. **Fix: Oolite line references in the switch test** - `45248a44` (test)
4. **Task 3.1: staging module and proofs (S)** - `0a16104a` (test)
5. **Task 3.2: rules file alone (R)** - `6a0a83d4` (test)
6. **Task 3.3-3.4: companion run and AGENTS.md** - `3dac7e5c` (test)
7. **Correction: station centre in the staging (S2)** - `298be87e` (fix)
8. **Correction: rules name the corrected staging commit (R2)** - `49f590b2` (test)

Task 4 changed no file.

## The companion ejection run

Command, both times: `/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/ejection-staging.measure.ts tests/measure/ejection-soak.measure.ts`

### First run: FAILED (snapshot `3dac7e5c`, exit 1, 478 s)

6 passed, 1 failed, 4 skipped. Both world cases passed (R1 to R8, cohorts, capsule rules, equal hashes and staging). The floors case failed:

| Floor | Needed | Got |
| ----- | ------ | --- |
| hit-triggered abandonments | 8 | **7** (Dizaoner 3, Lave 4) |
| placed capsule retired `docked` | 1 | **0** |
| placed capsule retired `landed` | 1 | 2 |
| trader mother (the proven class) | 1 | 2 |
| survival hulk alive at T + 21,601 | 1 | 4 |
| self-destruct fully observed (reading) | - | 3 |

Cause of the docking miss: `stationCentre` in `tests/measure/ejection-staging.ts` read `world.store.get(view.mainStation())`. The main station is a static body and is not in the store, so the centre was the origin. Measured: Lave's station is at (-49474, 60752, -427652) and Dizaoner's at (37699, -102024, -810472). The soak therefore moved the station capsules to 3,000 m from the origin, 430 to 820 km from the station, and none docked. The same wrong centre fed the 51,200 m rule of `attackerFor`, the line `stageFight` places the attacker on, and `stageDefender`'s choice.

I stopped and reported. Nothing was changed or rerun before the decision.

### The authorised correction cycle

The model consensus (Opus, Codex, SubQ, DeepSeek; `.planning/phases/32-npc-escape-capsules-and-rescue/.review-diagnostics/20261221-vote-3214/`) decided: one correction cycle for the proven harness defect (4 of 4); the rotation and the floor of 8 stay as they are (3 of 4); the `docked` floor stays strict, since an NPC scooping a capsule is Oolite behaviour (4 of 4); stop after the one rerun whatever it gives (4 of 4).

- **S2 `298be87e`:** `stationCentre` reads `view.body(view.mainStation())?.position`, same fallback. The unused first parameter is renamed `_world` so the type check passes and no caller changes. Nothing else in the module changed; the stale `departure.ts:809-830` reference in `engageDefender`'s doc stays (true lines `:758-778`).
- **Proofs rerun (remote, `298be87e`, exit 0, 17 s):** 3 passed, 4 skipped, the same classes as before. Run with all seven cases unskipped locally: escort "no eligible victim", pirate and police flee at their first reconsideration, defender "no aggressor".
- **Pins:** none moved. The corrected centre changes no gate answer, because every pinned victim is far outside 51,200 m of the real station:

  | World | Class | Pair (old = new) | Victim from the origin | Victim from the station |
  | ----- | ----- | ---------------- | ---------------------- | ----------------------- |
  | Dizaoner | trader mother | 103 / 208 | 541,757 m | 282,587 m |
  | Dizaoner | pirate | 207 / 232 | 552,486 m | 269,335 m |
  | Dizaoner | police | 232 / 202 | 488,023 m | 346,651 m |
  | Lave | trader mother | 101 / 111 | 75,143 m | 362,902 m |
  | Lave | pirate | 120 / 127 | 50,813 m | 420,438 m |
  | Lave | police | 124 / 116 | about 340 km | 113,166 m |

  The trader mother proof's hit now reaches `shouldAbandon` at tick 3,439 (was 3,288), because the attacker is placed on a different line. The proofs file is unchanged. Its header still says "488 km" and "340 km" from the station for the police pairs; those were distances from the origin.
- **R2 `49f590b2`:** only `STAGING_COMMIT` changed. `PROVEN_CLASSES` (trader mother), `UNPROVEN_CLASSES` and `SELF_DESTRUCT_FLOOR_APPLIES` (false) are as re-derived. This is the rules file's second commit, the authorised deviation from the one-commit gate. S2 is an ancestor of R2, and R2 touches only the rules file.

### Rerun: PASSED (snapshot `49f590b2`, exit 0, 471 s)

7 passed, 4 skipped. Dizaoner 392 s, Lave 76 s.

| Floor | Needed | Got |
| ----- | ------ | --- |
| hit-triggered abandonments | 8 | 9 (Dizaoner 3, Lave 6) |
| placed capsule retired `docked` | 1 | 1 (Lave capsule 134, placed at 8,849, docked at 49,462) |
| placed capsule retired `landed` | 1 | 1 (Lave capsule 137, landed at 30,557) |
| trader mother | 1 | 2 |
| survival hulk alive at T + 21,601 | 1 | 2 |
| self-destruct fully observed (reading, floor not applied) | - | 6 |

Readings of the first run of each world:

| Reading | Dizaoner | Lave |
| ------- | -------- | ---- |
| `seedBreaches` R1 to R8 | none | none |
| final hash (both runs equal) | `7283d19e` | `03733180` |
| peak live entities | 154 | 35 |
| peak `occupiedRoom` | 154 | 35 |
| debris-gate refusals of capsules | 0 | 0 |
| abandonments, natural / staged | 0 / 3 | 0 / 6 |
| per class | trader mother 1, police 2 | trader mother 1, police 5 |
| cohort faults | none | none |
| handlerless hulks | none | none |
| capsules | 3 | 6 |
| `readings.shipsPerTree.shuttle` | 3 | 6 |

- **Staging rounds.** Dizaoner: trader mother 103/208 at 2,400; pirate 207/232 at 6,000; police 232/209 at 9,600; pirate 207/233 at 13,200, 16,800, 20,400, 24,000 and 27,600. Lave: trader mother 101/111 at 2,400; pirate 120 against 125, 124, 126, 127, 127, 128 at 6,000 to 24,000; nothing at 27,600 (pirate "no hostile attacker"). Escort was skipped in every round with "no eligible victim".
- **No pirate abandoned.** The police ship staged on the pirate was hit back and abandoned instead; those count as staged (the ship is one of a staged pair).
- **Defender.** Skipped at all five boundaries in both worlds: "no attacker that fights near the station".
- **Self-destruct cohort.** Six police hulks were destroyed at exactly T + 1,200 with no killer and no credit (Dizaoner 232 and 233; Lave 124, 126, 127, 128). One was exempt for an earlier end: Lave 125, abandoned at 8,813, destroyed at 9,312 by ship 121.
- **Capsule ends.** Dizaoner: 237 and 239 (both placed at the station) scooped at 13,839 and 19,077; 266 scooped at 48,472. Lave: 130 (placed at the station) destroyed at 29,439; 134 docked; 136 scooped at 13,151; 137 landed; 139 scooped at 24,681; 145 scooped at 30,170. Six of nine capsules were scooped by NPCs. The run does not print the scooper's tree or its distance from the station, and no assertion or print was added.

### Design finding for a future plan

The floor of 8 is structurally tight. The rotation stages only classes "with no abandonment yet", escort has no pod-fitted ship and the defender has no aggressor in either world, and no natural abandonment happened in 72,000 ticks with a parked player. That leaves about one staged abandonment per usable class per world. The rerun reached 9 only because police attackers staged on a pirate were hit back and abandoned. A capsule also needs about 34,000 ticks to dock from 3,000 m and is exposed to NPC scoops the whole time, so the `docked` floor rests on one capsule in two worlds.

## Verification

- **Tracer gate** (remote, `057197fa`): task verify exit 0 (162 files, 5,573 passed, 2 skipped, 119 s), lint exit 0, typecheck exit 0. Guard mutation: with the `ejection` spread removed, 8 cases fail across three files.
- **No golden, twin hash or pin moved.** No re-pin was made.
- **Task 2:** `tests/sim/world/population/debris-reserve.test.ts` and `tests/contract` pass; `DEBRIS-RESERVE W=21 ... reserve=104 limit=152`.
- **Guard mutations of the proofs** (local, once, each reverted): (a) the wrapper's push removed: the positive control fails and the trader mother proof fails hard on the unrecorded hit; (b) the ledger observer's copy removed: the positive control fails; (c) `unrecordedHits` exempting a dead victim: the unrecorded-hit check's dropped-record variant fails.
- **Soak instrumentation case:** Lave ship 101, tick 8, ordinal 0: refused at 244 live with the count +1; a stream at 243 with the count unchanged.
- **Acceptance** (remote, `3dac7e5c`; no `src/` change after `057197fa`, and only `tests/measure/**` changed after `3dac7e5c`, so no rerun by the consensus decision):
  - `npm run test:acceptance`: exit 0, 94 s, 21 tests.
  - `npm run test:acceptance:collisions`: exit 0, 99 s, 21 tests.
  - `npm run test:acceptance:traffic`: exit 0, 2,007 s, 21 tests, 0 violations in 20 seeds. `readings.shipsPerTree.shuttle` is 1 in `g0-s18` epochs 4, 8 and 9 and 0 in the other 17 seeds. SC2's traffic clause holds on its own; the companion run carries the evidence.
- **`npm run test:oolite-src`** (local, pinned tree 7437f22): exit 0, 62 s, 8 files, 1,629 tests.
- **Plan gates** (remote, `3dac7e5c`): `run --rm test` exit 0, 659 s (602 files, 19,595 passed, 184 skipped); `run --rm verify` exit 0, 908 s. After the correction: ESLint on the four measure files and Prettier on the two changed ones exit 0, typecheck 0 errors.
- **Preservation gate:** empty. **Ancestry:** S `0a16104a` before R `6a0a83d4`; S2 `298be87e` before R2 `49f590b2`; R and R2 each touch only the rules file.

## Decisions Made

- One switch, in `buildStepOptions`, set only with the crew tables. The 20-seed and collisions harnesses never set `combat.ejection`; the traffic twin has it.
- PROJECT.md row 381 keeps its v2.4 title and gains an amendment sentence, because FIDELITY rows quote the title and the contract test checks it.
- An abandonment is "staged" when the ship is either ship of a staged pair; the plan left the definition open.
- A handlerless hulk is any hulk whose ship had no active `shipLaunchedEscapePod` handler, whatever its tree. None occurred.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Wrong Oolite line references in the switch test**
- **Found during:** Task 2
- **Issue:** the header and one doc line cited `ShipEntity.m:14131-14168`; the abandonment test is `:11569-11572`.
- **Fix:** references corrected.
- **Files modified:** `tests/sim/world/ejection-switch.test.ts`
- **Commit:** `45248a44`

**2. [Rule 1 - Bug] The staging module read the station centre from the entity store**
- **Found during:** Task 3, after the companion run's first run
- **Issue:** see "First run" above. My own defect, committed in `0a16104a`.
- **Fix:** by the model consensus's decision, one correction cycle (S2, proofs rerun, R2, one soak rerun).
- **Files modified:** `tests/measure/ejection-staging.ts`, `tests/measure/ejection-soak-rules.ts`
- **Commits:** `298be87e`, `49f590b2`

### Authorised deviations from the plan's gates

- **The rules file has two commits** (`6a0a83d4`, `49f590b2`); the plan's gate asks for one. Authorised by the vote, Q1.
- **The staging module changed after the rules commit** (`298be87e`). Authorised by the same vote; the change is the centre fix only.

### Other deviations

- **The first rules commit was amended once** (`9328ebb2` became `6a0a83d4`) before the soak file existed and before any run: the phrase "the primitive does not hold near the station" was split across two comment lines and the acceptance grep needs it on one. No rule changed.
- **A stale plan reference corrected in the rules file:** `src/sim/world/departure.ts:809-830` is now `:758-778`.
- **FIDELITY autosave row:** its reference moved from `sim-driver.ts:501` to `:527` (the driver grew by 17 lines).
- **`aiStepContent` exported** from the twin helper; the switch test's no-crew case needs it.
- **The tracer gate's re-run** was made on the remote at the tracer commit, not locally.
- **Lave was checked for the pirate and police classes** although Dizaoner has a pair for both; the plan names Lave only for a class Dizaoner has no pair for. Both worlds give the same answer.

### Left as found

- `tests/guards/dead-mode-gates.test.ts:106` and comments in `tests/helpers/tick-script.ts` cite `sim-driver.ts` lines that were already off and are now a further 17 lines off.
- The lines FIDELITY rows E-451 to E-455 reference did not shift; none of those files was touched.

## Known Stubs

None. The four `it.skip` cases of `tests/measure/ejection-staging.measure.ts` are the plan's accepted outcomes for unproven classes ("no pair", "the primitive does not hold"), each named in its title.

## Issues Encountered

- The companion run's first run failed (above).
- A scratch probe (local, not evidence) with the real station centre showed Lave's capsule 130 working down the docking corridor for about 34,000 ticks and being scooped by trader 138 at 761 m from the station. The consensus confirmed NPC scooping of a capsule as Oolite behaviour (`ShipEntity.m:10970-10973`, `oolite-priorityai.js:2367-2376`).

## Fidelity

No rule the plan states was changed, and no new divergence was introduced, so nothing here awaits a fidelity review.

## Next Phase Readiness

- Phase 32's code is complete and switched on; the phase is ready for its verification and for `verify-full` (the orchestrator's).
- Rerun the companion run by hand after any change named in AGENTS.md's paragraph.

**Skills read:** `.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`; the `vitest` and `javascript-testing-expert` skills through the Skill tool.

## Self-Check: PASSED

The six created files exist; commits 057197fa, d108942a, 45248a44, 0a16104a, 6a0a83d4, 3dac7e5c, 298be87e and 49f590b2 are ancestors of HEAD; `git rev-list --count` over the plan gives 8.
