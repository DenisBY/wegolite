---
phase: "33"
slug: "milestone-acceptance"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-21"
---

# Phase 33 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Seeded from `33-RESEARCH.md` § Validation Architecture and `33-CONTEXT.md`; the planner fills the per-task map.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (+ fast-check), Playwright |
| **Config file** | `vitest.config.ts`, `vitest.measure.config.ts`, `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` on the remote; `verify-full` on the remote at the gate |
| **Estimated runtime** | ~60 seconds targeted; the final runs about 98 minutes in sequence |

---

## Sampling Rate

- **After every task commit:** the task's targeted test files, `docker compose run --rm lint`, `docker compose run --rm typecheck`
- **After every plan wave:** the full unit suite on the remote, run by the orchestrator's post-merge step (no plan names it); `verify` on the remote after the browser and CI-margin plan
- **Before `/gsd-verify-work`:** `verify-full`, `test:oolite-src`, `e2e-cross` and the three acceptance runs, once each at one commit (D-10)
- **Max feedback latency:** 120 seconds for targeted runs

---

## Requirement → Test Map (from research)

| Req / SC | Behaviour | Type | Command | Exists? |
|----------|-----------|------|---------|---------|
| QUAL-16 / SC1 | the world hash of a live NPC capsule scenario is equal at 30, 60 and 144 Hz | unit | `docker compose run --rm test npx vitest run tests/sim/world/ai-cadence.test.ts` | ✅ |
| QUAL-16 / SC1 | the four other hazards (contact, sun heat, skimming, ejection) | unit | `docker compose run --rm test npx vitest run tests/sim/world/stellar-cadence.test.ts tests/sim/heat-cadence.test.ts tests/sim/world/npc-heat-cadence.test.ts tests/sim/escape-pod-cadence.test.ts` | ✅ |
| QUAL-16 / SC2 | die at the planet: cause `stellar` / `planet` and the line "Crashed into the planet" | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test cabin-heat"` (remote) | ✅ |
| QUAL-16 / SC2 | the four other stories | browser | same, `cabin-heat escape-pod capsule-rescue` | ✅ |
| QUAL-16 / SC3 | the threshold functions; the new file is pinned before any run (D-07) | unit + guard | the new thresholds test and `docker compose run --rm test npx vitest run tests/guards/frozen-harness.test.ts` | ✅ |
| QUAL-16 / SC3 | the comparison verdict per scenario | by hand (remote) | `npx vitest run --config vitest.measure.config.ts <new measure>` | ✅ |
| QUAL-16 / SC4 | the release gate at one commit | by hand (remote) | `verify-full`, `npm run test:oolite-src`, `e2e-cross`, `npm run test:acceptance`, `:collisions`, `:traffic` | ✅ |
| QUAL-16 / SC4 | CI margins on the real runners (D-04 to D-06) | CI | the draft pull request's `verify` run | ✅ |

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 33-01-01 | 01 | 1 | QUAL-16 | T-33-01, T-33-02 | the rules exist before any result | unit | `docker compose run --rm test npx vitest run tests/measure/abandonment-thresholds.test.ts` | ✅ (was W0) | ✅ green |
| 33-01-02 | 01 | 1 | QUAL-16 | T-33-01 | the rules cannot change unseen | guard | `docker compose run --rm test npx vitest run tests/guards/frozen-harness.test.ts` | ✅ | ✅ green |
| 33-02-01 | 02 | 1 | QUAL-16 | T-33-03, T-33-04 | the capsule scenario is not vacuous; pinned helper untouched | unit | `docker compose run --rm test npx vitest run tests/sim/world/ai-cadence.test.ts tests/sim/world/ejection-switch.test.ts` | ✅ (was W0) | ✅ green |
| 33-02-02 | 02 | 1 | QUAL-16 | - | - | browser (remote) | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test cabin-heat"` | ✅ (was W0) | ✅ green |
| 33-03-01 | 03 | 1 | QUAL-16 | T-33-05, T-33-06 | workflow permissions and pinned actions unchanged | contract | `docker compose run --rm test npx vitest run tests/contract/container-contract.test.ts tests/contract/readme.test.ts` | ✅ | ✅ green |
| 33-03-02 | 03 | 1 | QUAL-16 | - | - | guard | `docker compose run --rm test npx vitest run tests/guards/station-approach-queue-tripwire.test.ts tests/guards/dead-mode-gates.test.ts` | ✅ | ✅ green |
| 33-04-01 | 04 | 2 | QUAL-16 | T-33-07, T-33-08 | reference scripts equal the checkout; strict reader; launches captured on the ships' own scripts | unit + measure (smoke) | `docker compose run --rm test npx vitest run tests/measure/abandonment-reference.test.ts`, then `derive.mjs --out` on the smoke session and `npx vitest run --config vitest.measure.config.ts tests/measure/abandonment.measure.ts -t C1a` | ✅ (was W0) | ✅ green |
| 33-04-02 | 04 | 2 | QUAL-16 | T-33-08, T-33-09 | no probe or log in the repository | unit + log check | `docker compose run --rm test npx vitest run tests/measure/abandonment-reference.test.ts`, then `derive.mjs --check` on the smoke session | ✅ (33-04-01) | ✅ green |
| 33-04-03 | 04 | 2 | QUAL-16 | T-33-08 | a capsule is judged only from the start state of the contract; outcomes captured (four controls, smoke only) | unit + log check | as above on the type B smoke session, then `derive.mjs --out` | ✅ (33-04-01) | ✅ green |
| 33-06-01 | 06 | 3 | QUAL-16 | T-33-13 | staged on the smoke epoch and the smoke sessions only | measure (smoke) | `npx vitest run --config vitest.measure.config.ts tests/measure/abandonment.measure.ts -t "C0\|C1\|C2\|C3\|C6"` | ✅ (33-04) | ✅ green |
| 33-06-02 | 06 | 3 | QUAL-16 | T-33-13 | docked, landed, destroyed and scooped are told apart by their recorded reason | measure (smoke) | `npx vitest run --config vitest.measure.config.ts tests/measure/abandonment.measure.ts -t "C4\|C5\|controls"`, then the whole measure in the mode `smoke-confirmation` | ✅ (33-04) | ✅ green |
| 33-06-03 | 06 | 3 | QUAL-16 | T-33-13, T-33-25 | full-size rehearsal read for completeness only, raw output unread; eight instruments frozen before any judged number | log check + hash check | `derive.mjs --check` on both rehearsal sessions, `measure-exit=0` as the last line of the measure's output and seven distinct `REHEARSAL` scenarios, then eight lines in 33-RUNS.md and `sha256sum --check --strict` over them | ✅ (33-06-02) | ✅ green |
| 33-05-01 | 05 | 4 | QUAL-16 | T-33-10 | every session has a ledger row; instruments unchanged | by hand (remote) + log check | eight instrument lines in 33-RUNS.md and `sha256sum --check --strict` over them, then `derive.mjs --check-all` over the sessions | ✅ (33-06) | ✅ green |
| 33-05-02 | 05 | 4 | QUAL-16 | T-33-11, T-33-12 | fixture pinned in its own commit | unit + guard | `docker compose run --rm test npx vitest run tests/measure/abandonment-reference.test.ts tests/guards/frozen-harness.test.ts` | ✅ (33-04) | ✅ green |
| 33-05-03 | 05 | 4 | QUAL-16 | T-33-12 | - | text check + lint | `rg` for the section heading, `docker compose run --rm lint` | ✅ | ✅ green |
| 33-07-01 | 07 | 5 | QUAL-16 | T-33-14 | instruments unchanged; two identical runs of committed code | by hand (remote) | eight instrument lines in 33-RUNS.md and `sha256sum --check --strict` over them, then `npx vitest run --config vitest.measure.config.ts tests/measure/abandonment.measure.ts` | ✅ (33-06) | ✅ green |
| 33-07-02 | 07 | 5 | QUAL-16 | T-33-15 | verdicts only from pinned functions and unchanged instruments | hash check + text check + guard | eight instrument lines in 33-RUNS.md and `sha256sum --check --strict` over them, then `docker compose run --rm test npx vitest run tests/guards/frozen-harness.test.ts`, one row per scenario in 33-COMPARISON.md and its section "Established divergences" | ✅ | ✅ green |
| 33-07-03 | 07 | 5 | QUAL-16 | T-33-16 | conditional; the test is seen to fail without the fix; the whole judged measure runs again | unit | `docker compose run --rm test npx vitest run tests/sim/world tests/sim/ai/priority/shuttle.test.ts tests/guards` | ✅ | ✅ green |
| 33-08-01 | 08 | 6 | QUAL-16 | T-33-17 to T-33-20 | secrets scan before every push, over every object it makes reachable and every path, proven on six planted keys; branch only; `origin/main` unmoved | by hand (GitHub) | `gh pr list --head ci/v2.5-draft` shows a draft; `origin/main` is an ancestor of HEAD | - | ✅ green |
| 33-08-02 | 08 | 6 | QUAL-16 | T-33-17, T-33-20 | later pushes scanned as the first | CI | `gh pr checks ci/v2.5-draft`: job `verify` is SUCCESS | ✅ | ✅ green |
| 33-09-01 | 09 | 7 | QUAL-16 | T-33-21 | records match code and source | contract + source | `docker compose run --rm test npx vitest run tests/contract/fidelity.test.ts`, then `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src` | ✅ | ✅ green |
| 33-09-02 | 09 | 7 | QUAL-16 | T-33-21 | - | contract + guard | `docker compose run --rm test npx vitest run tests/contract tests/guards` | ✅ | ✅ green |
| 33-09-03 | 09 | 7 | QUAL-16 | T-33-22 | every added asset has its licence line | contract + source + assets | `docker compose run --rm test npx vitest run tests/contract tests/guards`, `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src`, `docker compose run --rm assets npm run assets:check` | ✅ | ✅ green |
| 33-10-01 | 10 | 8 | QUAL-16 | T-33-23 | one commit in every row | by hand (remote), then a check of the records | one `Frozen commit:` line; the wrapper's last line, exit 0 at the frozen commit, in the saved outputs of `test:oolite-src`, `test:acceptance`, `test:acceptance:collisions` and `e2e-cross` | ✅ | ✅ green |
| 33-10-02 | 10 | 8 | QUAL-16 | T-33-23, T-33-24 | frozen harness in the same gate | by hand (remote), then a check of the records | the same for all seven runs, the companion run, `test:acceptance:traffic` and `verify-full` included; `git diff` from the frozen commit succeeds and lists no file outside the phase records | ✅ | ⚠️ six of seven runs green; the companion run missed the floor `placedDocked` (exit 1), explained in 33-10-SUMMARY.md |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `tests/measure/abandonment-thresholds.ts`, its unit test and its pin (33-01)
- [x] `tests/helpers/staged-abandonment.ts`, shared by `ejection-switch.test.ts` and `ai-cadence.test.ts` (33-02)
- [x] `tests/measure/abandonment-reference.ts` with its test, and the measure's first scenario (33-04, task 1)

Each is created by the first task that needs it, with its test first; no separate Wave 0 plan exists.

No framework install is needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The Oolite sessions and the reading of their logs | QUAL-16 / SC3 | the reference container must not enter a gate | `tools/oolite-reference/README.md`; derived numbers are committed, logs are not |
| The verdicts of the comparison | QUAL-16 / SC3 | the measure prints a verdict and never fails on one | read 33-COMPARISON.md against `tests/measure/abandonment-thresholds.ts` |
| Whether the four existing cadence tests and the new one cover every new hazard (the unresolved edge row of QUAL-16) | QUAL-16 / SC1 | an assumption, flagged in 33-02 | the sun's contact has no case of its own because it runs the planet's contact code |
| The CI run on GitHub's runners | QUAL-16 / SC4 | needs a push; the owner approved a draft pull request (D-04) | read each spec's share of its timeout and the longest shard's time |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** validated 2026-12-22

## Validation Audit 2026-12-22

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
