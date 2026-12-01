---
phase: "23"
slug: "priority-ai-traders-and-pirates"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-01"
---

# Phase 23 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Source: `23-RESEARCH.md` § Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.1 + fast-check 4.11.0; Playwright 1.65.1 for opt-in browser smoke |
| **Config file** | `vitest.config.ts`; `vitest.acceptance.config.ts`; new `vitest.measure.config.ts` (Wave 0) |
| **Quick run command** | `docker compose run --rm test npx vitest run tests/oracles/ai tests/sim/ai` |
| **Full suite command** | `~/.claude/scripts/wegolite-remote-run.sh run --rm test` (local fallback: `docker compose run --rm test`) |
| **Estimated runtime** | ~60 s quick; full suite on the remote machine |

---

## Sampling Rate

- **After every task commit:** targeted Vitest file(s) + `docker compose run --rm lint` + `docker compose run --rm typecheck`
- **After every plan:** full `test` on the remote; `verify` on the remote for browser-facing plans; the frozen 20-seed run by hand for plans touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json` (QUAL-12)
- **Before `/gsd-verify-work`:** `verify-full` on the remote must be green
- **Max feedback latency:** ~120 s for the targeted run

---

## Per-Task Verification Map

| Req | Behavior | Test Type | Automated Command | File Exists | Status |
|-----|----------|-----------|-------------------|-------------|--------|
| AI-02 | Port matches oracle traces (walk, params, draws, wakes) for all six roles | replay | `docker compose run --rm test npx vitest run tests/oracles/ai` | ❌ W0 | ⬜ pending |
| AI-02 | Recorder reruns byte-for-byte from the pinned tree | integration | `docker compose run --rm -v /tmp/oolite-7437f22:/oolite:ro -e OOLITE_SRC=/oolite test npx vitest run tools/ai-harness/ai-record.test.ts` | ❌ W0 | ⬜ pending |
| AI-02 | AI state survives a snapshot round trip; totality | property | `docker compose run --rm test npx vitest run tests/sim/ai/priority-state.property.test.ts` | ❌ | ⬜ pending |
| AI-02 | Populated fight hashes equal at 30/60/144 Hz | determinism | `docker compose run --rm test npx vitest run tests/sim/world/world-cadence.test.ts` | ✅ extend | ⬜ pending |
| AI-03 | Trader route, flee, help call, dock, jump; escorts keep formation and defend | scenario | `docker compose run --rm test npx vitest run tests/sim/ai/scenarios` | ❌ | ⬜ pending |
| WORLD-09 | Dock at 90 %, jump with escorts, land, launch with occupancy wait; no `shipDestroyed`, debris or credit | scenario | `docker compose run --rm test npx vitest run tests/sim/world/departure.test.ts` | ❌ W0 | ⬜ pending |
| WORLD-09 | Departure paths stay apart | guard | `docker compose run --rm test npx vitest run tests/guards/departure-path.test.ts` | ✅ update | ⬜ pending |
| CBT-19 | Fore and aft fire through the gate; running defense | oracle + scenario | `docker compose run --rm test npx vitest run tests/oracles/npc tests/sim/npc` | ✅ extend | ⬜ pending |
| CBT-19 | No NPC with missiles reaches an AI | guard | `docker compose run --rm test npx vitest run tests/guards/npc-missiles-tripwire.test.ts` | ✅ extend | ⬜ pending |
| CBT-20 | Injector speed and fuel burn at Oolite's sites | fixture + scenario | `docker compose run --rm test npx vitest run tests/sim/npc/injector.test.ts` | ❌ | ⬜ pending |
| AI-13 | Every requestable behaviour routed or a recorded cut; no silent idle | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ❌ W0 | ⬜ pending |
| AI-04 (staged) | Victim by odds, rob demand, attack, break off when losing | replay + scenario | `docker compose run --rm test npx vitest run tests/oracles/ai` | ❌ | ⬜ pending |
| QUAL-12 | Frozen 20-seed run 21/21 | acceptance (manual, remote) | `~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance` | ✅ | ⬜ pending |
| Criterion 5 | Phase 14/17 worlds byte-identical | replay | `docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts` | ✅ | ⬜ pending |
| Browser | Traffic-on specs unaffected until switch-on; anarchy smoke after | e2e (remote) | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/population-anarchy.spec.ts"` | ✅ extend | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/oracles/ai/{schema,codec}.ts`, `ai.self.test.ts`, `fixtures/manifest.json` — AI-02, AI-13
- [ ] `tools/ai-harness/ai-host.ts`, `ai-record.ts`, `ai-record.test.ts` — AI-02
- [ ] `vitest.measure.config.ts` + `tests/measure/` — D-05, M5, D-09 measurements
- [ ] `tests/guards/ai-reachability.test.ts` — AI-13
- [ ] `tests/sim/world/departure.test.ts` — WORLD-09

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Frozen 20-seed acceptance stays 21/21 | QUAL-12 | Out of every gate by decision D12 | Run on the remote after each touching plan; record in the plan SUMMARY |
| Wreck lifetime and slow-bump jam against real Oolite | E-80, slow-bump todo | Needs the headless Oolite reference container | `tools/oolite-reference/run-remote.sh` scenarios; record numbers in the plan SUMMARY |
| Entity-cap soak, per-tick cost, comms per minute | D-05, M5, D-09 | Measurements on the remote machine, not pass/fail tests | `vitest.measure.config.ts` runs on the remote; record in SUMMARY and `docs/PERFORMANCE.md` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
