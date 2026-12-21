---
phase: "33"
slug: "milestone-acceptance"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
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
| **Estimated runtime** | ~60 seconds targeted; the final runs about 85 to 90 minutes in sequence |

---

## Sampling Rate

- **After every task commit:** the task's targeted test files, `docker compose run --rm lint`, `docker compose run --rm typecheck`
- **After every plan wave:** the full unit suite on the remote; `verify` on the remote after the browser and CI-margin plan
- **Before `/gsd-verify-work`:** `verify-full`, `test:oolite-src`, `e2e-cross` and the three acceptance runs, once each at one commit (D-10)
- **Max feedback latency:** 120 seconds for targeted runs

---

## Requirement → Test Map (from research)

| Req / SC | Behaviour | Type | Command | Exists? |
|----------|-----------|------|---------|---------|
| QUAL-16 / SC1 | the world hash of a live NPC capsule scenario is equal at 30, 60 and 144 Hz | unit | `docker compose run --rm test npx vitest run tests/sim/world/ai-cadence.test.ts` | ❌ W0 |
| QUAL-16 / SC1 | the four other hazards (contact, sun heat, skimming, ejection) | unit | `docker compose run --rm test npx vitest run tests/sim/world/stellar-cadence.test.ts tests/sim/heat-cadence.test.ts tests/sim/world/npc-heat-cadence.test.ts tests/sim/escape-pod-cadence.test.ts` | ✅ |
| QUAL-16 / SC2 | die at the planet: cause `stellar` / `planet` and the line "Crashed into the planet" | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test cabin-heat"` (remote) | ❌ W0 |
| QUAL-16 / SC2 | the four other stories | browser | same, `cabin-heat escape-pod capsule-rescue` | ✅ |
| QUAL-16 / SC3 | the threshold functions; the new file is pinned before any run (D-07) | unit + guard | the new thresholds test and `docker compose run --rm test npx vitest run tests/guards/frozen-harness.test.ts` | ❌ W0 |
| QUAL-16 / SC3 | the comparison verdict per scenario | by hand (remote) | `npx vitest run --config vitest.measure.config.ts <new measure>` | ❌ |
| QUAL-16 / SC4 | the release gate at one commit | by hand (remote) | `verify-full`, `npm run test:oolite-src`, `e2e-cross`, `npm run test:acceptance`, `:collisions`, `:traffic` | ✅ |
| QUAL-16 / SC4 | CI margins on the real runners (D-04 to D-06) | CI | the draft pull request's `verify` run | ❌ |

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| filled by the planner | | | QUAL-16 | | | | | | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] the new thresholds file, its unit test and its pins
- [ ] the capsule staging helper shared by `ejection-switch.test.ts` and `ai-cadence.test.ts`

No framework install is needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The Oolite sessions and the reading of their logs | QUAL-16 / SC3 | the reference container must not enter a gate | `tools/oolite-reference/README.md`; derived numbers are committed, logs are not |
| The CI run on GitHub's runners | QUAL-16 / SC4 | needs a push; the owner approved a draft pull request (D-04) | read each spec's share of its timeout and the longest shard's time |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
