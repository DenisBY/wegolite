---
phase: "31"
slug: "player-escape-pod"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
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
| DEATH-02 | eject applies Oolite's order (mode, drift, speed 0, hold empty, legal 0, energy 25, shot timers 0, doppelganger) | unit (sim) | `docker compose run --rm test npx vitest run tests/sim/escape-pod.test.ts tests/sim/flight-escape-pod-mode.test.ts` | ✅ | ✅ green |
| DEATH-02 | explosion on tick E+1200, rescue on E+1380, at 30/60/144 Hz replays | unit + cadence | `docker compose run --rm test npx vitest run tests/sim/escape-pod.test.ts tests/sim/escape-pod-cadence.test.ts tests/app/session/escape-pod-explosion.test.ts` | ✅ | ✅ green |
| DEATH-02 | clock jump boundaries 43,200 and 729,000; multiples of 5,400; drawn from "rescue" | unit + property | `docker compose run --rm test npx vitest run tests/sim/escape-pod-rescue-draws.test.ts` | ✅ | ✅ green |
| DEATH-02 | rescue docks via the shared helper; ship, damaged items, credits, fuel kept; pod item removed; rescue line | unit + app router | `docker compose run --rm test npx vitest run tests/sim/dock-enter.test.ts tests/app/session/escape-pod-flow.test.ts tests/app/session/event-router-eject.test.ts` | ✅ | ✅ green |
| DEATH-02 | doppelganger drifts unbraked, no AI, nil-safe, no heat step on its spawn tick | unit (world) | `docker compose run --rm test npx vitest run tests/sim/world/doppelganger.test.ts` | ✅ | ✅ green |
| DEATH-02 | F3 sells the pod; single instance | unit (outfitting) | `docker compose run --rm test npx vitest run tests/sim/player/outfitting.test.ts tests/ui/station-outfitting.test.ts` | ✅ | ✅ green |
| DEATH-09 | refused docked, dead, launching, no pod, damaged pod | unit (sim) | `docker compose run --rm test npx vitest run tests/sim/escape-pod.test.ts` | ✅ | ✅ green |
| DEATH-09 | countdown cleared; torus off | unit (sim) | `docker compose run --rm test npx vitest run tests/sim/escape-pod.test.ts` | ✅ | ✅ green |
| DEATH-09 | Escape closing a screen never arms; paused never arms; 200 ms window; key repeat ignored | unit (input) | `docker compose run --rm test npx vitest run tests/input/eject-double-press.test.ts` | ✅ | ✅ green |
| DEATH-09 | escape state never saved; autosave only at rescue dock | unit (save controller, app flow) | `docker compose run --rm test npx vitest run tests/app/session/save-controller.test.ts tests/app/session/escape-pod-flow.test.ts` | ✅ | ✅ green |
| DEATH-09 | no damage, collision, cabin heat in the pod; NPCs see the capsule radius | unit (combat/ledger, npc) | `docker compose run --rm test npx vitest run tests/sim/combat/ledger.test.ts tests/sim/combat/stellar.test.ts tests/sim/npc/proximity.test.ts tests/sim/combat/tractor.test.ts` | ✅ | ✅ green |
| DEATH-02/09 | browser: buy pod, launch, double Escape, ride, docked, pod gone, legal clean; refusal; traffic timing | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/escape-pod.spec.ts"` | ✅ | ✅ green |
| FOUND-22 | `SaveControllerDeps` has no `syncEconomyProbe` | typecheck | `docker compose run --rm typecheck` | ✅ | ✅ green |
| all | tripwires updated and still failing on synthetic inputs | guard | `docker compose run --rm test npx vitest run tests/guards/` | ✅ | ✅ green |

Green evidence: remote full unit suite at `0ba835ff` (564 files, 18,701 tests, exit 0), remote `verify` at `0ba835ff`, escape-pod e2e 3/3 at `f1bad34e`, remote `verify-full` at `fa647eb0`; see 31-VERIFICATION.md.

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `tests/sim/escape-pod.test.ts`, `tests/sim/escape-pod-rescue-draws.test.ts`, `tests/sim/world/doppelganger.test.ts`
- [x] `tests/input/eject-double-press.test.ts`
- [x] `tests/app/session/escape-pod-flow.test.ts`
- [x] `tests/e2e/escape-pod.spec.ts`
- [x] `tests/guards/escape-pod-life-support-tripwire.test.ts`

No framework install needed.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The doppelganger and its explosion are visible from the pod | DEATH-02 | visual judgement of a rendered scene | Buy a pod, launch, double-press Escape, watch the fore view for ~10 s. Done 2026-12-19 by the orchestrator in the remote GPU browser (RTX 4060, hardware ANGLE): the burst shows in front of the pod after E+1200 and fades; passed (31-VERIFICATION.md). |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** validated 2026-12-19 (validate-phase, state A: 0 gaps)

## Validation Audit 2026-12-19

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
