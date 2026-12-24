---
phase: "35"
slug: "missile-flight-and-blast"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-24"
---

# Phase 35 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Seeded from the "Validation Architecture" of `35-RESEARCH.md`; the planner binds each row to a task.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with fast-check (unit, oracle, property, full world), Playwright (browser, production smoke) |
| **Config file** | the existing Vitest and Playwright configs |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` on the remote test machine; `verify-full` at the phase gate |

---

## Sampling Rate

- **After every task commit:** the touched test files, `lint`, `typecheck`
- **After every plan wave:** the full Vitest suite on the remote test machine
- **After the ledger plan:** one early 20-seed run, expected unmoved
- **Before `/gsd-verify-work`:** `verify-full` on the remote, the by-hand acceptance reruns, `npm run test:oolite-src`

---

## Per-Requirement Verification Map

| Requirement | Behavior | Test Type | Test File | File Exists | Status |
|-------------|----------|-----------|-----------|-------------|--------|
| AI-06 | homing equals the recorded flights, within tolerances fixed before the port | oracle | `tests/sim/npc/missile-track.oracle.test.ts` | ❌ W0 | ⬜ pending |
| AI-06 | each end, with or without a blast (D-01, D-02) | full world | `tests/sim/world/missile-ends.test.ts` | ❌ W0 | ⬜ pending |
| AI-06 | first wake 0 to 1 s, evasion, reconsider | unit | `tests/sim/ai/priority/missile-tree.test.ts` | ❌ W0 | ⬜ pending |
| AI-06 | launch drain, refusals, full store | unit | `tests/sim/world/missile-launch.test.ts` | ❌ W0 | ⬜ pending |
| CBT-22 | the formula against the 30 measured victims | oracle | `tests/sim/combat/blast.oracle.test.ts` | ❌ W0 | ⬜ pending |
| CBT-22 | salvo, self-hit (D-04, D-05), orphan, each identity | full world | `tests/sim/combat/blast-consumers.test.ts` | ❌ W0 | ⬜ pending |
| CBT-22 | each `kind` gate | full world | `tests/sim/world/missile-gates.test.ts` | ❌ W0 | ⬜ pending |
| CBT-22 | E.C.M. answer, both missile types | unit | `tests/sim/ai/priority/missile-tree.test.ts` | ❌ W0 | ⬜ pending |
| CBT-22 | the two lines of the game-over screen (D-09) | unit | the existing game-over and death-cause tests | extend | ⬜ pending |
| both | equal hash at 30, 60 and 144 Hz, and after a restore in flight | property | `tests/sim/world/missile-cadence.test.ts` | ❌ W0 | ⬜ pending |
| both | hull, blip, both looks of the explosion (D-06, D-07) | browser | `tests/e2e/missile.spec.ts` | ❌ W0 | ⬜ pending |
| both | anarchy with missiles in flight, at most 80 draw calls | browser, on the remote | `tests/e2e/anarchy.spec.ts` | extend | ⬜ pending |
| both | the test launch is absent in production | smoke | `tests/e2e-prod/production-smoke.spec.ts` | extend | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Number fixtures from the recordings under `tests/fixtures/oolite-reference/`: about 6 flights thinned to every tenth frame, 200 consecutive one-step pairs, 30 blast rows. The logs stay outside the repository.
- [ ] A helper that puts a missile into a full world for the player or an NPC.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 20-seed, collisions, traffic and companion ejection runs | both | in no gate, by decision | run each on the remote test machine, record the result in the SUMMARY; the first three unmoved, the companion run misses only its known floor |
| Frame time of a salvo of four | CBT-22 (D-08) | needs the remote GPU | measure on the remote, record beside `docs/PERFORMANCE.md` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
