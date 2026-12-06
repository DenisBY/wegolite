---
phase: "24"
slug: "loot-scooping-and-jettison"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-06"
---

# Phase 24 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Seeded from `24-RESEARCH.md` § Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.1 (Node environment), fast-check 4.11.0, Playwright 1.65.1 |
| **Config file** | `vitest.config.ts` (projects `unit`, `guards`, `lint-probes`), `vitest.acceptance.config.ts`, the Playwright config |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` (on the remote machine); `docker compose run --rm verify-full` (remote, phase gate) |
| **Estimated runtime** | targeted file ~30-90 s; full unit suite several minutes on the remote |

---

## Sampling Rate

- **After every task commit:** the targeted Vitest file(s), plus `docker compose run --rm typecheck` and `docker compose run --rm lint` (local)
- **After every plan wave:** the full `test` suite on the remote; `verify` for browser-facing waves
- **Before `/gsd-verify-work`:** `verify-full` on the remote green, the 20-seed acceptance run by hand, the entity-cap soak rule re-applied
- **Max feedback latency:** ~120 seconds for a targeted run

---

## Per-Task Verification Map

Filled in by the planner and the executors per task. Requirement-level map from the research:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| SAVE-11 | v6 schema accepts maxima, rejects v5, empty pods when docked, capacity in flight, no alias tolerance | unit | `docker compose run --rm test npx vitest run tests/persistence/save-v6.test.ts` | ❌ W0 | ⬜ pending |
| SAVE-11 | in-flight save round-trips the ordered pod list and standing | unit | `docker compose run --rm test npx vitest run tests/persistence/autosave.test.ts` | ✅ extend | ⬜ pending |
| CBT-11 | pods load and merge as Oolite; the merge never exceeds capacity (property) | unit/property | `docker compose run --rm test npx vitest run tests/sim/economy/cargo-pods.test.ts` | ❌ W0 | ⬜ pending |
| CBT-11 | `canScoop` geometry, no scoop, damaged scoop, full hold | unit | `docker compose run --rm test npx vitest run tests/sim/combat/scoop.test.ts` | ❌ W0 | ⬜ pending |
| CBT-11 | tractor capture, lost contact at 250 m, no collision while tractored | unit | `docker compose run --rm test npx vitest run tests/sim/combat/tractor.test.ts` | ❌ W0 | ⬜ pending |
| CBT-11 | scooping world hash equal at 30/60/144 Hz | cadence | `docker compose run --rm test npx vitest run tests/sim/world/scoop-cadence.test.ts` | ❌ W0 | ⬜ pending |
| CBT-11 | Fuel Scoops at F3: buy, damage, repair | unit | `docker compose run --rm test npx vitest run tests/ui/station-outfitting.test.ts` | ✅ extend | ⬜ pending |
| LAW-06 | jettison spacing, torus refusal, index-0 pod, eject velocity and reaction, broadcast | unit | `docker compose run --rm test npx vitest run tests/sim/combat/jettison.test.ts` | ❌ W0 | ⬜ pending |
| LAW-06 | D-04 confirmation state machine (3 s, 10 s, torus first, empty hold) | unit | `docker compose run --rm test npx vitest run tests/app/jettison-guard.test.ts` | ❌ W0 | ⬜ pending |
| LAW-06 | pirate demand, dumps, demand met, break-off | integration | `docker compose run --rm test npx vitest run tests/sim/ai/priority/pay-off.test.ts` | ❌ W0 | ⬜ pending |
| LAW-06 | fleeing CARGO branch reachable | unit | `docker compose run --rm test npx vitest run tests/sim/combat/fleeing.test.ts` | ✅ extend | ⬜ pending |
| AI-12 | COLLECT_TARGET steering (24-14), NPC scoop into the hold (24-14), pirate salvage and dibs (24-15), kill-and-collect cadence (24-16) | unit | `docker compose run --rm test npx vitest run tests/sim/npc/collect.test.ts tests/sim/npc/npc-scoop.test.ts tests/sim/npc/salvage.test.ts tests/sim/npc/dibs.test.ts tests/sim/npc/collect-cadence.test.ts` | ❌ W0 | ⬜ pending |
| AI-12 | every body's `totalSpeed` in the AI view (a drifting pod is seen moving; 24-14) | unit | `docker compose run --rm test npx vitest run tests/sim/world/view.test.ts` | ✅ extend | ⬜ pending |
| AI-12 | NPC hold deltas: dump, scoop and release use one list | unit | `docker compose run --rm test npx vitest run tests/sim/world/npc-hold.test.ts` | ❌ W0 | ⬜ pending |
| D-06 | pods, plates and wrecks within the mass radius block and are named; mass lock unchanged | unit | `docker compose run --rm test npx vitest run tests/sim/world/ship-field.test.ts` | ✅ extend | ⬜ pending |
| D-07 | F5 model with live condition and merged manifest | unit | `docker compose run --rm test npx vitest run tests/ui/station-status.test.ts` | ✅ extend | ⬜ pending |
| D-07b | both mounts render the same model identically; flight F5 opens and the world steps | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/flight-status.spec.ts"` | ❌ W0 | ⬜ pending |
| D-07b | one markup source, one renderer | guard | `docker compose run --rm test npx vitest run tests/guards/status-panel-single-source.test.ts` | ❌ W0 | ⬜ pending |
| QUAL-12 | `spawnTestPods` places pods only under ?test=1, taints, returns a boolean (24-17) | unit | `docker compose run --rm test npx vitest run tests/sim/ai/test-spawn.test.ts tests/app/probe-shape-compare.test.ts` | ✅ extend | ⬜ pending |
| QUAL-12 | anarchy draw calls with ten pods placed in view (24-17) | e2e (remote) | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/anarchy.spec.ts"` | ✅ | ⬜ pending |
| QUAL-12 | 20-seed acceptance | acceptance (remote, by hand) | `npm run test:acceptance` in the container | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/persistence/save-v6.test.ts`
- [ ] `tests/sim/economy/cargo-pods.test.ts` (fast-check property)
- [ ] `tests/sim/combat/scoop.test.ts`, `tests/sim/combat/tractor.test.ts`, `tests/sim/combat/jettison.test.ts`
- [ ] `tests/sim/world/scoop-cadence.test.ts`, `tests/sim/world/npc-hold.test.ts`
- [ ] `tests/sim/npc/collect.test.ts`, `tests/sim/npc/npc-scoop.test.ts`, `tests/sim/npc/salvage.test.ts`, `tests/sim/npc/dibs.test.ts`, `tests/sim/npc/collect-cadence.test.ts`, `tests/sim/ai/priority/pay-off.test.ts`
- [ ] `tests/app/jettison-guard.test.ts`
- [ ] `tests/e2e/flight-status.spec.ts`, `tests/guards/status-panel-single-source.test.ts`

Framework install: none (existing infrastructure).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 20-seed NPC acceptance run | QUAL-12 | By decision it is in no gate; runs by hand on the remote | Run `npm run test:acceptance` in the container on the remote after plans touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`; record in the plan SUMMARY |
| Entity-cap soak rule re-applied | QUAL-12 / C12 | Long measurement on the remote | Re-run the 23.1 soak rule before the fight goldens are pinned if the populated fight changed |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120 s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
