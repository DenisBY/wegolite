---
phase: "32"
slug: "npc-escape-capsules-and-rescue"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-19"
---

# Phase 32 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Seeded from `32-RESEARCH.md` § Validation Architecture before the discuss step; the planner fills the per-task map.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (+ fast-check), Playwright |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` (on the remote), `docker compose run --rm verify` for browser-facing plans |
| **Estimated runtime** | ~60 seconds targeted; the full suite on the remote |

---

## Sampling Rate

- **After every task commit:** the targeted test files of the task, `docker compose run --rm lint`, `docker compose run --rm typecheck`
- **After every plan wave:** the full unit suite on the remote; `verify` for render, UI and app plans
- **Before `/gsd-verify-work`:** remote `verify-full`, the three acceptance runs (20-seed, collisions, traffic) and `npm run test:oolite-src`
- **Max feedback latency:** 120 seconds for targeted runs

---

## Requirement → Test Map (from research)

| Req / SC | Behaviour | Type | Command | Exists? |
|----------|-----------|------|---------|---------|
| AI-10 | an abandoned police hull explodes 1,200 ticks after its ejection, no credit; a trader hulk persists | unit | `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts` | ❌ W0 |
| AI-10 | abandonment order: offence broadcast, shipAttacked, roll, capsule, hulk; later same-tick hits see a hulk | unit | same | ❌ W0 |
| AI-10 | energy thresholds and the 1-in-4 roll (property over draws) | property | same | ❌ W0 |
| AI-17 | shuttle tree matches Oolite fixtures | oracle | `docker compose run --rm test npx vitest run tests/oracles/ai` | ❌ fixtures |
| AI-17 | capsule docks via the stand-in or lands; no approaching-surface landing | integration | `docker compose run --rm test npx vitest run tests/sim/ai/priority/shuttle.test.ts` | ❌ W0 |
| AI-17 | reachability: `shipLaunchedEscapePod` produced | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ✅ (update) |
| LAW-05 | settlement branches, government draw, slave tonne before the import check | unit | `docker compose run --rm test npx vitest run tests/sim/law/rescue.test.ts` | ❌ W0 |
| LAW-05 | scoop widening, crew carried through the hold copies | unit | `docker compose run --rm test npx vitest run tests/sim/combat/scoop.test.ts` | ✅ (extend) |
| LAW-05 | hulk kill pays full bounty and is counted; capsule pays 0 | unit | `docker compose run --rm test npx vitest run tests/sim/law/bounty.test.ts` | ✅ (extend) |
| crew | `basicSetUp` vectors from the Oolite source | unit | `docker compose run --rm test npx vitest run tests/sim/world/crew.test.ts` | ✅ (extend) |
| names | name and description from seed are stable | unit | `docker compose run --rm test npx vitest run tests/ui/crew-name.test.ts` | ❌ W0 |
| render | capsule drawn, its explosion is a flash | browser | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test <spec>"` | ❌ W0 |
| docking report | several rescue lines shown | browser | same | ❌ W0 |
| budget | debris reserve W remeasured | unit | `docker compose run --rm test npx vitest run tests/sim/world/population/debris-reserve.test.ts` | ✅ |
| guards | capsule-explosion tripwire updated; docked entry; v2.5 seams | guard | `docker compose run --rm test npx vitest run tests/guards` | ✅ (update) |
| acceptance | 20-seed, collisions, traffic after the switch-on | acceptance | `npm run test:acceptance`, `test:acceptance:collisions`, `test:acceptance:traffic` (remote) | ✅ |

---

## Per-Task Verification Map

Filled by the planner.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/sim/world/abandon.test.ts` — AI-10
- [ ] `tests/sim/law/rescue.test.ts` — LAW-05
- [ ] `tests/sim/ai/priority/shuttle.test.ts` — AI-17
- [ ] `tests/ui/crew-name.test.ts` — LAW-05 crew names
- [ ] shuttle oracle fixtures recorded with `tools/ai-harness` — AI-17
- [ ] two browser specs (capsule draw and flash; rescue lines in the docking report)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| abandonment rate against headless Oolite | AI-10 | needs the reference container on the remote; compared in Phase 33 | `tools/oolite-reference/run-remote.sh` per its README |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
