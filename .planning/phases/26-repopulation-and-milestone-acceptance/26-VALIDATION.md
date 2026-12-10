---
phase: "26"
slug: "repopulation-and-milestone-acceptance"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-10"
---

# Phase 26 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Seeded from `26-RESEARCH.md`
> § Validation Architecture; the per-task map is filled from the plans.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.1 with fast-check 4.11.0; Playwright (browsers baked into the image) |
| **Config file** | `vitest.config.ts` (projects `unit`, `guards`, `lint-probes`), `vitest.acceptance.config.ts`, `vitest.acceptance-collisions.config.ts`, `vitest.measure.config.ts`; new `vitest.acceptance-traffic.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` on the remote via `~/.claude/scripts/wegolite-remote-run.sh`; `verify` / `verify-full` on the remote |
| **Manual runs (remote)** | `npm run test:acceptance` (frozen 20 seeds), new `npm run test:acceptance:traffic`, the soak `tests/measure/repop-soak.measure.ts`, new `npm run test:oolite-src` with `OOLITE_SRC` |
| **Estimated runtime** | targeted file ~10-60 s; full unit suite on the remote ~10 min; `verify` ~13 min |

---

## Sampling Rate

- **After every task commit:** the targeted test file(s), plus `docker compose run --rm lint` and `typecheck`.
- **After every plan wave:** the full Vitest suite on the remote; the frozen 20-seed run after each plan that touches `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`.
- **Before `/gsd-verify-work`:** `verify-full` on the remote exits 0; frozen run 21/21; traffic run green; `test:oolite-src` green.
- **Max feedback latency:** 120 seconds for a targeted run.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| (filled from the plans) | | | | | | | | | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/acceptance/thresholds-traffic.ts`, `vitest.acceptance-traffic.config.ts`, the comparison thresholds file and the frozen header of `tests/measure/repop-soak.measure.ts`, committed before any run (ROADMAP "First plan")
- [ ] `tests/guards/frozen-harness.test.ts` (security audit item 5)
- [ ] `tests/oracles/population/repop/` fixtures, codec and self-test
- [ ] `repop.oracle.test.ts`, `repopulate.test.ts`, `launch.test.ts`, `repop-cadence.test.ts`, `milestone.scenario.test.ts`, `tests/e2e/milestone-journey.spec.ts`

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Frozen 20-seed acceptance stays 21/21 | QUAL-12 | In no gate by decision (Phase 14 IN-04, Phase 23.1 D-27) | `npm run test:acceptance` on the remote after each [RERUN] plan; record in the SUMMARY |
| Traffic acceptance, 20 seeds | QUAL-12, AI-13 | Long run, in no gate | `npm run test:acceptance:traffic` on the remote |
| Repopulation soak and ceiling | WORLD-19 | Measurement on the remote GPU machine | `vitest.measure.config.ts tests/measure/repop-soak.measure.ts` |
| Comparison against headless Oolite | QUAL-13 | Needs the reference container on the remote | `tools/oolite-reference/run-remote.sh` with the probe, then the Wegolite runner; thresholds committed first |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
