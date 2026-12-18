---
phase: "31"
slug: "player-escape-pod"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-18"
---

# Phase 31 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest (+ fast-check); Playwright for browser specs |
| **Config file** | `vitest.config.ts`; acceptance configs `vitest.acceptance*.config.ts`; `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` (on the remote test machine via the wrapper) |
| **Estimated runtime** | ~60 seconds targeted; full suite several minutes on the remote |

---

## Sampling Rate

- **After every task commit:** targeted `docker compose run --rm test npx vitest run <files>` + `docker compose run --rm typecheck` + `docker compose run --rm lint`
- **After every plan wave:** full `docker compose run --rm test` on the remote; `docker compose run --rm verify` for app/input/render waves
- **Before `/gsd-verify-work`:** `verify-full` on the remote, acceptance reruns (20-seed, collisions, traffic), `npm run test:oolite-src`
- **Max feedback latency:** ~120 seconds for targeted runs

---

## Per-Task Verification Map

Filled by the planner per task. Requirement → test map from RESEARCH.md § Validation Architecture:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| DEATH-02 | eject applies Oolite's order (mode, drift, speed 0, hold empty, legal 0, energy 25, shot timers 0, doppelganger) | unit (sim) | `docker compose run --rm test npx vitest run tests/sim/escape-pod.test.ts` | ❌ W0 | ⬜ pending |
| DEATH-02 | explosion on the 1,201st ride tick, rescue on the 1,381st, at 30/60/144 Hz replays | unit + cadence | same file + flight-cadence pattern | ❌ W0 | ⬜ pending |
| DEATH-02 | clock jump boundaries 43,200 and 729,000; multiples of 5,400; drawn from "rescue" | unit + property | `tests/sim/escape-pod-rescue-draws.test.ts` | ❌ W0 | ⬜ pending |
| DEATH-02 | rescue docks via the shared helper; ship, damaged items, credits, fuel kept; pod item removed | unit + app router | `tests/app/session/escape-pod-flow.test.ts` | ❌ W0 | ⬜ pending |
| DEATH-02 | doppelganger drifts unbraked, no AI, nil-safe | unit (world) | `tests/sim/world/doppelganger.test.ts` | ❌ W0 | ⬜ pending |
| DEATH-02 | F3 sells the pod; single instance | unit (outfitting) | `tests/sim/player/outfitting*.test.ts` (extend) | ✅ | ⬜ pending |
| DEATH-09 | refused docked, dead, launching, no pod, damaged pod | unit (sim) | `tests/sim/escape-pod.test.ts` | ❌ W0 | ⬜ pending |
| DEATH-09 | countdown cleared; torus off | unit (sim) | `tests/sim/escape-pod.test.ts` | ❌ W0 | ⬜ pending |
| DEATH-09 | Escape closing a screen never arms; paused never arms; 200 ms window; key repeat ignored | unit (input) | `tests/input/eject-double-press.test.ts` | ❌ W0 | ⬜ pending |
| DEATH-09 | escape state never saved; autosave only at rescue dock | unit (save controller) | `tests/app/session/save-controller.test.ts` (extend) | ✅ | ⬜ pending |
| DEATH-09 | no damage, collision, cabin heat in the pod | unit (combat/ledger) | `tests/sim/combat/ledger*.test.ts` (extend) | ✅ | ⬜ pending |
| DEATH-02/09 | browser: buy pod, launch, double Escape, ride, docked, pod gone, legal clean | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/escape-pod.spec.ts"` | ❌ W0 | ⬜ pending |
| FOUND-22 | `SaveControllerDeps` has no `syncEconomyProbe` | typecheck | `docker compose run --rm typecheck` | ✅ | ⬜ pending |
| all | tripwires updated and still failing on synthetic inputs | guard | `docker compose run --rm test npx vitest run tests/guards/` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/sim/escape-pod.test.ts`, `tests/sim/escape-pod-rescue-draws.test.ts`, `tests/sim/world/doppelganger.test.ts`
- [ ] `tests/input/eject-double-press.test.ts`
- [ ] `tests/app/session/escape-pod-flow.test.ts`
- [ ] `tests/e2e/escape-pod.spec.ts`
- [ ] `tests/guards/escape-pod-life-support-tripwire.test.ts`

No framework install needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The doppelganger and its explosion are visible from the pod | DEATH-02 | visual judgement of a rendered scene | Buy a pod, launch, double-press Escape, watch the fore view for ~10 s |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
