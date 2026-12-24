---
phase: "35"
slug: "missile-flight-and-blast"
status: draft
nyquist_compliant: true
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
- **Before the first source change (35-01 T1):** `round/phase-start.sha256`, the checksums of all goldens, oracles, fixtures, generated content and frozen harness files; compared in 35-07 T3 and 35-16 T1
- **After the ledger and the kill path are wired (35-07 T3):** one early 20-seed run, expected unmoved
- **Browser specs (35-06 T2, 35-08 T2, 35-22 T2, 35-15 T1 and T2):** run on the remote as a step of the task; the task's own command checks the row of the passed run in the plan's SUMMARY
- **Waves with parallel work on one behaviour (35-12 beside 35-13):** the rows run again with every gate open in 35-21 T1
- **Before `/gsd-verify-work`:** `verify-full` on the remote, the by-hand acceptance reruns, `npm run test:oolite-src`

---

## Per-Requirement Verification Map

| Requirement | Behavior | Test Type | Test File | Plan, Task | File Exists | Status |
|-------------|----------|-----------|-----------|------------|-------------|--------|
| AI-06 | homing equals the recorded flights, within tolerances fixed before the port | oracle | `tests/sim/npc/missile-track.oracle.test.ts` | 35-04 T2 (fixtures and tolerances 35-01 T3) | ❌ W0 | ⬜ pending |
| AI-06 | the ends the missile decides, with or without a blast (D-01, D-02) | full world | `tests/sim/world/missile-ends.test.ts` | 35-12 T2 (the dock and the jump row each follow their own verdict line of 35-01 T1; the change a contradiction needs is in 35-21 T1) | ❌ W0 | ⬜ pending |
| AI-06 | the ends decided from outside: shot down, a hull before the trigger, the planet, the sun (D-02) | full world | `tests/sim/world/missile-gates.test.ts`, `tests/sim/world/missile-killed.test.ts` | 35-21 T1 (laser, planet and sun first in 35-20 T1) | ❌ W0 | ⬜ pending |
| AI-06 | first wake 0 to 1 s, evasion (decided at the launch pose; also with a launcher that steers and has escorts), reconsider; the first flight from launch to blast | unit, full world | `tests/sim/ai/priority/missile-tree.test.ts`, `tests/sim/npc/escort-refresh.test.ts` | 35-09 T1 to T3; the missile is nobody's escort 35-02 T2; again with every gate open 35-21 T1 | ❌ W0 | ⬜ pending |
| AI-06 | launch drain, launch point, refusals, order, full store, events | full world, property | `tests/sim/world/missile-launch.test.ts` | 35-02 T1, T2; 35-17 T1, T2 | ❌ W0 | ⬜ pending |
| AI-06 | the fuse at 29 and 30 ticks, through every caller | full world | `tests/sim/world/missile-gates.test.ts` | 35-13 T1 (laser, planet), T2 (hull, ident, docking) | ❌ W0 | ⬜ pending |
| CBT-22 | the formula against the 30 measured victims | oracle | `tests/sim/combat/missile-blast.oracle.test.ts` | 35-05 T1 (fixtures 35-01 T3) | ❌ W0 | ⬜ pending |
| CBT-22 | two identities, the salvo rule, heat, wreckage and the set of spent missiles in the ledger | unit, property | `tests/sim/combat/missile-ledger.test.ts`, `tests/sim/combat/kill-credit.test.ts` | 35-05 T2 | ❌ W0 | ⬜ pending |
| CBT-22 | a missile that is shot down: laser gate, kill path, credit, wreckage, push | full world | `tests/sim/world/missile-killed.test.ts` | 35-20 T1, T2 | ❌ W0 | ⬜ pending |
| CBT-22 | the order of the tick, the queue of ends, one origin for blast, wreckage and push, one event per end | unit, full world, property | `tests/sim/world/missile-end-queue.test.ts` | 35-07 T1, T2 | ❌ W0 | ⬜ pending |
| CBT-22 | salvo, self-hit (D-04, D-05), each identity; a launcher that is gone, with the real handlers of police and station, the swap included | full world | `tests/sim/combat/blast-consumers.test.ts` | 35-10 T1, T2 | ❌ W0 | ⬜ pending |
| CBT-22 | each `kind` gate; a spent missile rams nobody; an end and the dock in one step | full world | `tests/sim/world/missile-gates.test.ts` | 35-13 T2; the seven of criterion 3 by name 35-21 T2 | ❌ W0 | ⬜ pending |
| CBT-22 | E.C.M. answer, both missile types | unit, full world | `tests/sim/world/ecm-proof.test.ts`, `tests/sim/ai/priority/missile-tree.test.ts`, `tests/sim/world/missile-ends.test.ts` | 35-12 T1, T2 | ❌ W0 | ⬜ pending |
| CBT-22 | the two lines of the game-over screen (D-09) | unit | `tests/ui/game-over.test.ts`, `tests/sim/combat/death.test.ts`, `tests/app/session/probe-publisher.test.ts` | 35-19 T1, T2 | extend | ⬜ pending |
| CBT-22 | both looks of the explosion: counts, times, tone (D-06 to D-08) | unit | `tests/render/missile-burst.test.ts`, `tests/render/missile-burst-tone.test.ts`, `tests/app/session/event-router-missile.test.ts` | 35-03 T1 to T3, 35-11 T1, T2 | ❌ W0 | ⬜ pending |
| both | equal hash at 30, 60 and 144 Hz, and after a restore in flight | property | `tests/sim/world/missile-cadence.test.ts` | 35-14 T1, T2 | ❌ W0 | ⬜ pending |
| both | the missile's facts and hulls in a session, nothing in the first load | unit, browser on the remote | `tests/app/session/missile-content.test.ts`, `tests/e2e/budget.spec.ts`, `tests/e2e/traffic.spec.ts` | 35-06 T1, T2 | ❌ W0 | ⬜ pending |
| AI-06 | a missile among the contacts, its blip in Oolite's colour | unit | `tests/sim/world/contacts.test.ts`, `tests/hud/projection.test.ts` | 35-18 T1, T2 | extend | ⬜ pending |
| both | staged bursts and counts on the test hook; the shader compiles in a browser | unit, browser on the remote | `tests/app/session/missile-launch-seam.test.ts`, `tests/render/npc-ships.test.ts`, `tests/e2e/missile-stage.spec.ts` | 35-22 T1, T2 | ❌ W0 | ⬜ pending |
| both | hull, blip, both looks of the explosion (D-06, D-07), four targets, the salvo rule, a hull hides a burst; each effect read from the counts | browser, on the remote | `tests/e2e/missile.spec.ts` | 35-15 T1 | ❌ W0 | ⬜ pending |
| both | anarchy with missiles in flight, at most 80 draw calls | browser, on the remote | `tests/e2e/anarchy.spec.ts` | 35-15 T2 | extend | ⬜ pending |
| both | the test launch, the staged bursts and the counts are absent in production; nobody else adds a launch request | guard, smoke | `tests/guards/missile-launch-seam.test.ts`, `tests/e2e-prod/production-smoke.spec.ts` | 35-08 T2, 35-22 T2 | extend | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Number fixtures from the recordings under `tests/fixtures/oolite-reference/`: about 6 flights thinned to every tenth frame, 200 consecutive one-step pairs, 30 blast rows. The logs stay outside the repository. (35-01 T3)
- [ ] A helper that puts a missile into a full world for the player or an NPC. (35-02 T1, `tests/helpers/missile-scenario.ts`)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 20-seed, collisions, traffic and companion ejection runs | both | in no gate, by decision | run each on the remote test machine, record the result in the SUMMARY; the first three unmoved, the companion run equal line for line to its record of Phase 34, its known miss included (35-16 T1, T2; the 20-seed run once early in 35-07 T3, the collisions run in 35-21 T2) |
| Frame time of four detonations at once (p95 at most 16.7 ms, at least five groups proven by the counts) and of the first burst (at most 50 ms) | CBT-22 (D-08) | needs the remote GPU | staged bursts on the remote, criteria committed first, results in `docs/PERFORMANCE.md` and `round/salvo-frames.txt`; the task's command checks both rows (35-23 T1, T2) |
| The two looks of the explosion are the chosen Fireball and can be told apart at a glance | CBT-22 (D-06, D-07) | the owner's judgement | the owner looks at the screenshots of 35-15 T1, or at the game, at the end of the phase |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
