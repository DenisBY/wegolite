---
phase: 26-repopulation-and-milestone-acceptance
verified: 2026-12-12T00:35:00Z
status: human_needed
score: 8/8 must-haves verified
covered_files:
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-01-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-01-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-02-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-02-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-03-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-03-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-04-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-04-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-05-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-05-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-06-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-06-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-07-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-07-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-08-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-08-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-09-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-09-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-10-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-10-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-11-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-11-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-12-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-12-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-13-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-13-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-14-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-14-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-15-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-15-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-16-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-16-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-17-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-17-SUMMARY.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-18-PLAN.md"
  - ".planning/phases/26-repopulation-and-milestone-acceptance/26-18-SUMMARY.md"
  - "src/app/session/save-controller.ts"
  - "src/sim/world/population/repopulate.ts"
  - "src/sim/world/step.ts"
  - "tests/acceptance/traffic-run.ts"
  - "tests/app/session/milestone.scenario.test.ts"
  - "tests/e2e/milestone-journey.spec.ts"
covered_digest: "v4:sha256:c8f584ea5e888a3889064cce21269662f817c966db486276f67f703d939c0afc"
behavior_unverified: 0
overrides_applied: 1
overrides:
  - must_have: "GPU frame p95 in a 30 s fight at 129 to 152 live is at most 16.7 ms (D14 / D-05 ceiling; plan 26-13 human-check)"
    reason: "Measured paced p95 is 16.8 ms, 0.1 ms over the rule. Recorded in docs/PERFORMANCE.md (Phase 26 repopulation soak, GPU frame sample) and PROJECT.md Key Decisions 'Repopulation ceiling (D-01, Phase 26)' as the 60 Hz interval on Chromium's 0.1 ms timer, not cost: no frame above 16.8 ms in 1,806, the empty title screen reads 16.7 and 16.8, the same fight unpaced reads 3.3 ms. The owner kept REPOPULATION_ENTITY_LIMIT at 152 on 2026-12-11."
    accepted_by: "owner (decision of 2026-12-11, recorded in PROJECT.md Key Decisions and docs/PERFORMANCE.md; carried here by the verifier, re-confirm at milestone audit)"
    accepted_at: "2026-12-11T00:00:00Z"
human_verification:
  - test: "Read FIDELITY.md against 26-COMPARISON.md and research section 10 item 1 (plan 26-18 human-check)"
    expected: "Every divergence listed in 26-COMPARISON.md and in research section 10 item 1 has a FIDELITY row; the 26-18 SUMMARY lists each ROADMAP amendment of Phases 21 to 25 with its evidence"
    why_human: "Completeness of an audit against a research list is a reading, not a grep. The verifier confirmed that rows E-203, E-321, E-375 and E-385 to E-401 exist exactly once and that tests/contract/fidelity.test.ts passes (24 passed, 1 skipped verbatim case that needs OOLITE_SRC), but not that the list is complete."
  - test: "Read the fast gate result for the code-review fix commit 8517d6e0 when it finishes (log /tmp/claude-1027/s/234518162634/scratchpad/verify-fix.log)"
    expected: "docker compose run --rm verify exits 0 at 8517d6e0"
    why_human: "The release gate ran green at cab5f92a; 8517d6e0 then changed src/app/session/save-controller.ts (one line: the Save skipped notice), tests, FIDELITY.md E-375 and a todo. The verifier re-ran the three affected test files (94 passed, 1 skipped) but the gate itself was still running when this report was written."
---

# Phase 26: Repopulation and Milestone Acceptance Verification Report

**Phase Goal:** The system stays alive and bounded for as long as the player flies, repopulated every 20 s by Oolite's rates, and the milestone's acceptance holds end to end: in an anarchy pirates attack unprompted, a destroyed pirate pays its bounty and leaves cargo to scoop, firing on a clean trader brings the police, determinism and the release gate hold with full traffic, and traffic is compared with headless Oolite
**Verified:** 2026-12-12
**Status:** human_needed
**Re-verification:** No, initial verification

No truth failed. The phase goal is achieved in the code and by tests I ran or read. Status is `human_needed` only because two harvested or pending checks need a person: the plan 26-18 FIDELITY-completeness reading and the closing fast gate on the last commit. One owner-accepted deviation (the paced GPU p95) is carried as an override.

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | SC1: every 20 s the system gains witchpoint arrivals and station launches at Oolite's rates, matching recorded fixtures of Oolite's repopulator, deterministically from forked streams; a soak stays under a committed ceiling and entity-cap rule | PASSED (override) for the ceiling's GPU clause, otherwise VERIFIED | `src/sim/world/population/repopulate.ts` (262 lines) arms a `PopulatorClock` from the world seed, fires on the first tick strictly past 20 s, walks 30 gates in script order, each with a stateless forked draw (`repop-streams.ts`), and admits a group whole or not at all under `hasRoomFor` (`repop-room.ts`, limit 152). Station gates go to the main station's launch queue, planet gates launch from the planet. `stepWorld` calls `repopulate` before its length snapshot (`src/sim/world/step.ts`, "The repopulation clock"). I ran the oracle tests against Oolite's recorded fixtures: `repop-rates.oracle.test.ts` (8) and `repop-gates.oracle.test.ts` (13) pass, as do `repop-clock.test.ts` (16) and `repop-cadence.test.ts` (2). The soak (plan 26-13, `docs/PERFORMANCE.md`, PROJECT.md "Repopulation ceiling (D-01, Phase 26)") measured Onisqu at 137 peak live and Dizaoner at 168, with a p99 `stepSim` of at most 3.287 ms; no stop rule fired and the value 152 is recorded with its data. The paced GPU p95 reads 16.8 ms against the 16.7 ms rule; it is recorded openly in both documents, with the owner's keep-152 decision of 2026-12-11. See the override and Deviations below. |
| 2 | SC2: in an anarchy pirates attack the player unprompted; a destroyed pirate pays its bounty and leaves cargo to scoop; firing on a clean trader makes the player an Offender attacked by police; each a Vitest scenario, and one opt-in browser journey plays the story | VERIFIED | I ran `tests/app/session/milestone.scenario.test.ts` (7 tests pass) and its twin `milestone-journey.twin.test.ts` (17 pass, 1 skipped). Assertions are behavioural: the attacker takes the clean player (legal status 0, 0 player shots) within a tick budget; the kill pays `10 * bounty` credits and counts one kill; the pod's contents are scooped into the hold; the trader hit makes status "offender" and a police ship spawned after the offence attacks. `tests/e2e/milestone-journey.spec.ts` runs two legs, each a Continue of a production-written in-flight save, with the keys played through the browser. Both legs and `repopulation.spec.ts` are in the remote `verify-full` run (202 passed). The story is two legs (far from the station, then near it), not one continuous session; the spec header says why. |
| 3 | SC3: with full traffic and combat the world hash is equal at 30, 60 and 144 Hz; the traffic acceptance scenario, in its own file, runs 20 seeds against thresholds committed first, asserts no faulted AI and no silent idle fallback; the frozen run is 21 of 21 after the last touching plan | VERIFIED | `repop-cadence.test.ts` "should hash and log the same over two runs and at 30, 60 and 144 Hz" passes (I ran it, 85 s). `tests/acceptance/thresholds-traffic.ts` has exactly one commit (`167fb8c0`, before any run) and is SHA-pinned in `tests/guards/frozen-harness.test.ts` (42 tests pass). `traffic-run.ts` rules R1 to R8 include no `aiFaulted` at any of three sites and an idle-window rule; `traffic-run.test.ts` (42 pass) plants a fault for each rule. Reruns at a9bf147e (26-18, logs in `/tmp/26-18-executor/`): frozen run 21/21, traffic run 21/21, collisions variant 21/21. `src/` has not changed in `src/sim/` since, only `save-controller.ts` in 8517d6e0. |
| 4 | SC4: traffic composition and behaviour rates are compared against headless Oolite against thresholds committed first, and the result is recorded | VERIFIED | `26-COMPARISON.md`: scripts hashed inside the image against the checkout at 7437f22; 20 composition runs per system plus 20 arrival runs; T1 to T4 and T6 agree, T5 has 5 rows that differ, each classed with a pending todo; no port bug found. `tests/measure/oolite-comparison-thresholds.ts` has two commits, both before the Wegolite comparison run: the second (`779f092c`) adds a category exclusion (pods, missiles, capsules, wreckage) that both sides share, agreed by two models, not a numeric loosening. The unexplained differences are recorded openly and not hidden; see Warnings. |
| 5 | SC5: the release gate holds (`verify-full` exits 0 on the remote machine) and every divergence has its FIDELITY.md row | VERIFIED, with a human reading outstanding | `/tmp/claude-1027/s/234518162634/scratchpad/verify-full.log`: `exit=0 ... snapshot=cab5f92a`, "202 passed" Chromium e2e, seams 2 passed. FIDELITY.md holds E-203, E-321, E-375 and E-385 to E-401, each once. The one earlier failure (the multi-word species regex in `law-docking.spec.ts`) was a test-only defect fixed in `c4d2470a`. Completeness against research section 10 stays a human reading (item 1 below). |
| 6 | Plan 26-01: thresholds and soak rules are committed before the run they judge and are pinned so they cannot move silently | VERIFIED | Commits `167fb8c0` and `a4411983` precede 26-15 and 26-16; `frozen-harness.test.ts` passes; the code-review follow-up (8517d6e0) widened the pin to three more `ai-world.ts` exports. |
| 7 | AI-13: every behaviour a ported tree can request exists natively or is a recorded cut; no ported ship falls back to idle silently; acceptance runs assert no faulted AI | VERIFIED | `tests/guards/ai-reachability.test.ts` (29 pass) rejects `deferred-23.1` and `deferred-25` statuses; the only remaining deferrals are recorded cuts (AI-10 and AI-14, out of v2.4). The traffic run's R1 and R5 enforce the no-fault and no-idle rules in every seed (traffic run: every rule at 0 in every seed). |
| 8 | Repopulation is on in ordinary play, not only in tests | VERIFIED | `src/app/session/test-flags.ts`: `repop` is true exactly when traffic and AI are on, with `?test=1&repop=1` as the hook override; `step-options.ts:511` adds `repopulation: repopulationFactsFor(...)` to the step options; `sim-driver.ts` builds the content (`repopulationStepContent`). `tests/app/session/repop-session.test.ts` and `repopulation.spec.ts` cover it. |

**Score:** 8/8 truths verified (1 with an override on one clause), 0 present but behavior-unverified.

### Requirements Coverage

Plan frontmatter IDs across the 18 plans: WORLD-19, AI-13, QUAL-12, QUAL-13. All four appear in `REQUIREMENTS.md` (lines 19, 47, 68, 69) and in the traceability table mapped to Phase 26. No requirement is mapped to Phase 26 and missed by every plan (no orphan).

| Requirement | Source plans | Status | Evidence |
|-------------|--------------|--------|----------|
| WORLD-19 | 26-02, 05 to 13 and others | SATISFIED | Truths 1 and 8. |
| AI-13 | 26-01, 06, 11, 15, 18 and others | SATISFIED | Truth 7. |
| QUAL-12 | 26-01, 03, 14, 15, 18 and others | SATISFIED | Truth 3. |
| QUAL-13 | 26-01, 04, 16, 17, 18 and others | SATISFIED | Truths 2 and 4. |

Bookkeeping left to the orchestrator: `REQUIREMENTS.md` still shows these four as `[ ]` and "Pending", and the ROADMAP Phase 26 line is `[ ]`. Both change when the phase closes.

### Behavioral Spot-Checks (Docker, targeted)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Clock, rates, gates, cadence, three Hz equality, milestone stories, thresholds, traffic-run rules, frozen pins, AI reachability | `docker compose run --rm test npx vitest run --coverage.enabled=false` over 10 files (repop-clock, repop-rates.oracle, repop-gates.oracle, repop-cadence, milestone.scenario, milestone-journey.twin, frozen-harness, ai-reachability, thresholds-traffic, traffic-run) | 10 files, 271 passed, 1 skipped | PASS |
| The code-review fix does not break its neighbours | same, over `save-controller.test.ts`, `departure-path.test.ts`, `fidelity.test.ts` | 94 passed, 1 skipped (verbatim case needs `OOLITE_SRC`) | PASS |
| Release gate | orchestrator's `verify-full.log` at cab5f92a | `exit=0`, 505 unit files passed, 1 skipped, 202 e2e passed | PASS (log read, not rerun) |

The browser journey and the three acceptance runs were not rerun by me; the remote logs stand for them, as the brief says.

### Anti-Patterns Found

None blocking. I read the phase's gate, clock and traffic-run code and found no stub, empty handler or hardcoded result on the repopulation path. Debt markers (`TBD`, `FIXME`, `XXX`) in changed files were not exhaustively scanned beyond the files above; the code review (26-REVIEW.md, 0 critical, 1 warning fixed, 3 info of which 2 deferred to a todo with a stated reason) covered the 104 changed files.

### Warnings (not gaps)

1. **GPU p95, paced, 16.8 ms against a 16.7 ms rule.** Recorded in `docs/PERFORMANCE.md` and PROJECT.md, with the owner's decision. Judged: recorded, not hidden. Carried as an override above. The reasoning (a 60 Hz interval on a 0.1 ms timer, unpaced 3.3 ms) is plausible and has a control, but the rule as written is literally exceeded.
2. **Ceiling is not stressed in the judged world.** Onisqu never reached 152, so its 0 refusals do not test the ceiling; Dizaoner (not judged) refused 8 of 35 firing gates, and the owner accepted that cost. Recorded, not hidden.
3. **Three behaviour differences and five T5 rows are unexplained.** Courier destinations, smuggler behaviour, and Teanrebi pirates stay as measured differences with pending todos (`.planning/todos/pending/2026-12-11-repop-comparison-*.md`). T6's Wegolite side saw no pirate attack in 20 arrivals where Oolite saw 3 of 20; it passes by the committed threshold, and the phase's own text notes it. The in-Wegolite attack acceptance (truth 2) does not depend on this.
4. **Two review items deferred, not fixed:** repopulation without launch facts and the clock at `MAX_UINT32` (todo `2026-12-12-repopulation-robustness-followups.md`); no game reaches either today.
5. **Housekeeping from deferred-items.md:** 17 Phase 23.1 review logs are tracked in git (open, not a licence issue).

## Human Verification Required

### 1. FIDELITY completeness (plan 26-18 human-check)

**Test:** Read FIDELITY.md against `26-COMPARISON.md` and research section 10 item 1.
**Expected:** Every divergence listed in `26-COMPARISON.md` and in research section 10 item 1 has a FIDELITY row; the 26-18 SUMMARY lists each ROADMAP amendment of Phases 21 to 25 with its evidence.
**Why human:** Completeness of an audit against a research list is a reading. The cited rows exist and the fidelity contract test passes.

### 2. Fast gate at the final commit

**Test:** Read `verify-fix.log` when it finishes.
**Expected:** `docker compose run --rm verify` exits 0 at 8517d6e0.
**Why human:** The full release gate was green at cab5f92a. 8517d6e0 changed one line in `src/app/session/save-controller.ts` and tests, which I re-ran. The gate was still in progress.

## Gaps Summary

No gaps. No truth failed, no artifact is a stub, and every key link I traced (step to `repopulate`, session to `repopulationFactsFor`, gate to queue and planet launch, traffic rules to the runner) is wired and tested. The phase goal is achieved. The two items above need a person's confirmation before the phase is closed.

---

_Verified: 2026-12-12_
_Verifier: Claude (gsd-verifier)_
_Skills read: .claude/skills/principle-test-behavior-not-implementation/SKILL.md, .claude/skills/render-skills-pointer/SKILL.md_
