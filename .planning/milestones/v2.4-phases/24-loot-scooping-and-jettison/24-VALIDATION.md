---
phase: "24"
slug: "loot-scooping-and-jettison"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: validated
nyquist_compliant: true
wave_0_complete: true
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
| SAVE-11 | v6 schema accepts maxima, rejects v5, empty pods when docked, capacity in flight, no alias tolerance (24-01); refuses a `__proto__` pod key, an extra pod key, 36 pods with the cargo bay and duplicate Fuel Scoops (validate-phase) | unit | `docker compose run --rm test npx vitest run tests/persistence/save-v6.test.ts` | ✅ | ✅ green |
| SAVE-11 | in-flight save round-trips the ordered pod list and standing (24-01) | unit | `docker compose run --rm test npx vitest run tests/persistence/save-v6.test.ts` | ✅ | ✅ green |
| CBT-11 | pods load and merge as Oolite; the merge never exceeds capacity (property; 24-04) | unit/property | `docker compose run --rm test npx vitest run tests/sim/economy/cargo-pods.test.ts` | ✅ | ✅ green |
| CBT-11 | `canScoop` geometry, no scoop, damaged scoop, full hold (24-07) | unit | `docker compose run --rm test npx vitest run tests/sim/combat/scoop.test.ts` | ✅ | ✅ green |
| CBT-11 | tractor capture, lost contact at 250 m, no collision while tractored (24-07) | unit | `docker compose run --rm test npx vitest run tests/sim/combat/tractor.test.ts` | ✅ | ✅ green |
| CBT-11 | scooping world hash equal at 30/60/144 Hz (24-07) | cadence | `docker compose run --rm test npx vitest run tests/sim/world/scoop-cadence.test.ts` | ✅ | ✅ green |
| CBT-11 | Fuel Scoops at F3: buy, damage, repair (24-05) | unit | `docker compose run --rm test npx vitest run tests/ui/station-outfitting.test.ts` | ✅ | ✅ green |
| LAW-06 | jettison spacing, torus refusal, index-0 pod, eject velocity and reaction, broadcast, 30/60/144 Hz (24-08, 24-10) | unit | `docker compose run --rm test npx vitest run tests/sim/combat/jettison.test.ts tests/sim/combat/jettison-broadcast.test.ts` | ✅ | ✅ green |
| LAW-06 | D-04 confirmation state machine (3 s, 10 s, torus first, empty hold; 24-11) | unit | `docker compose run --rm test npx vitest run tests/app/jettison-guard.test.ts` | ✅ | ✅ green |
| LAW-06 | pirate demand, dumps, demand met, break-off (24-13) | integration | `docker compose run --rm test npx vitest run tests/sim/ai/priority/pay-off.test.ts` | ✅ | ✅ green |
| LAW-06 | fleeing CARGO branch reachable (24-08) | unit | `docker compose run --rm test npx vitest run tests/sim/combat/fleeing.property.test.ts` | ✅ | ✅ green |
| AI-12 | COLLECT_TARGET steering (24-14), NPC scoop into the hold (24-14), pirate salvage and dibs (24-15), per-ship scoop roll and kill-and-collect cadence (24-16) | unit | `docker compose run --rm test npx vitest run tests/sim/npc/collect.test.ts tests/sim/npc/npc-scoop.test.ts tests/sim/npc/salvage.test.ts tests/sim/npc/dibs.test.ts tests/sim/npc/has-scoop.test.ts tests/sim/npc/collect-cadence.test.ts` | ✅ | ✅ green |
| AI-12 | every body's `totalSpeed` in the AI view (a drifting pod is seen moving; 24-14) | unit | `docker compose run --rm test npx vitest run tests/sim/world/view.test.ts` | ✅ | ✅ green |
| AI-12 | NPC hold deltas: dump, scoop and release use one list (24-06, 24-12) | unit | `docker compose run --rm test npx vitest run tests/sim/world/npc-hold.test.ts tests/sim/world/npc-dump.test.ts` | ✅ | ✅ green |
| D-06 | pods, plates and wrecks within the mass radius block and are named; mass lock unchanged (24-03) | unit | `docker compose run --rm test npx vitest run tests/sim/world/ship-field.test.ts` | ✅ | ✅ green |
| D-07 | F5 model with live condition and merged manifest (24-09) | unit | `docker compose run --rm test npx vitest run tests/ui/station-status.test.ts` | ✅ | ✅ green |
| D-07b | both mounts render the same model identically; flight F5 opens and the world steps (24-09) | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/flight-status.spec.ts --project=chromium"` | ✅ | ✅ green |
| D-07b | one markup source, one renderer (24-02, 24-09) | guard | `docker compose run --rm test npx vitest run tests/guards/status-panel-single-source.test.ts` | ✅ | ✅ green |
| D-07b | no HTML write in `station.ts`, `status-panel.ts` or `flight-status.ts` (validate-phase) | guard | `docker compose run --rm test npx vitest run tests/guards/economy-purity.test.ts` | ✅ | ✅ green |
| Review fixes F1 to F7 | every good through scoop, save, dock and sale (F1); a pod in tow is not shot, identified or an alert (F2); the confirmation names the commodity (F3); a tow without facts is released (F4); a departed ship drops its queue (F5); room up to 200 pods (F6); the HUD names a pod that is gone at once (F7) | unit | `docker compose run --rm test npx vitest run tests/app/session/hold-pods.test.ts tests/sim/combat/step.test.ts tests/sim/combat/ident.test.ts tests/sim/npc/proximity.test.ts tests/app/jettison-guard.test.ts tests/app/session/jettison-flow.test.ts tests/sim/npc/npc-scoop.test.ts tests/sim/world/npc-dump.test.ts tests/sim/world/npc-hold.test.ts` | ✅ | ✅ green |
| QUAL-12 | `spawnTestPods` places pods only under ?test=1, taints, returns a boolean (24-17) | unit | `docker compose run --rm test npx vitest run tests/sim/ai/test-spawn.test.ts tests/app/session/probe-publisher.test.ts tests/app/probe-shape-compare.test.ts` | ✅ | ✅ green |
| QUAL-12 | anarchy draw calls with ten pods placed in view (24-17) | e2e (remote) | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/anarchy.spec.ts --project=chromium"` | ✅ | ✅ green |
| QUAL-12 | 20-seed acceptance (24-18: 21 of 21 at `e7e865c0`) | acceptance (remote, by hand) | `docker compose run --rm test npm run test:acceptance` | ✅ | ✅ green |
| CBT-11, LAW-06 | jettison, scoop and dock in one flight; the station's manifest shows the scooped pod (24-18) | e2e (remote) | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/loot-loop.spec.ts --project=chromium"` | ✅ | ✅ green |
| SAVE-11 | rotated pods come back from the arrival save in order, without the test hook (24-18) | e2e (remote) | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/loot-loop.spec.ts --project=chromium"` | ✅ | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `tests/persistence/save-v6.test.ts`
- [x] `tests/sim/economy/cargo-pods.test.ts` (fast-check property)
- [x] `tests/sim/combat/scoop.test.ts`, `tests/sim/combat/tractor.test.ts`, `tests/sim/combat/jettison.test.ts`
- [x] `tests/sim/world/scoop-cadence.test.ts`, `tests/sim/world/npc-hold.test.ts`
- [x] `tests/sim/npc/collect.test.ts`, `tests/sim/npc/npc-scoop.test.ts`, `tests/sim/npc/salvage.test.ts`, `tests/sim/npc/dibs.test.ts`, `tests/sim/npc/collect-cadence.test.ts`, `tests/sim/ai/priority/pay-off.test.ts`
- [x] `tests/app/jettison-guard.test.ts`
- [x] `tests/e2e/flight-status.spec.ts`, `tests/guards/status-panel-single-source.test.ts`

Framework install: none (existing infrastructure).

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 20-seed NPC acceptance run | QUAL-12 | By decision it is in no gate; runs by hand on the remote | Run `npm run test:acceptance` in the container on the remote after plans touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`; record in the plan SUMMARY |
| Entity-cap soak rule re-applied | QUAL-12 / C12 | Long measurement on the remote | Re-run the 23.1 soak rule before the fight goldens are pinned if the populated fight changed |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120 s for a targeted Vitest run; the browser specs and the remote gates take longer
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** validation strategy signed off by the plan 24-18 executor on 2026-12-08, on `verify-full` at `c49cc38d` (exit 0), the 20-seed run at `e7e865c0` (21 of 21) and the soak at `9ab468b3` (the rule did not fire). This is not an owner decision. `validate-phase` ran afterwards, on 2026-12-08 (below).

## Validation Audit 2026-12-08

| Metric | Count |
|---|---|
| Gaps found | 2 |
| Resolved | 2 |
| Escalated | 0 |

**Gaps:**

- The guard against HTML writes read only `src/ui/station.ts`. It now reads the F5 renderer and the in-flight mount too, and a
  second test shows that it sees each kind of write in each file.
- Four hostile saves were refused by the code but pinned by no test. They are in `tests/persistence/save-v6.test.ts`, each next
  to the same save without the defect, which is read. Each test fails when its check is removed. The 36 pods are refused by two
  checks, so that test fails only when both are gone.

**What was checked:** the success criteria, the locked decisions and the review fixes against their tests, with the test bodies
read where a verdict depended on one. The must_haves of the 18 plans were not gone through one by one; `24-VERIFICATION.md` covers
the four criteria. No single test lets a pod drift for a long time: that pods never expire rests on the absence of any lifetime code,
a 60-tick check and the soak.
