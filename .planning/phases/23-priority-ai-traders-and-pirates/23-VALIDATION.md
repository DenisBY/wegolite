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

## Phase Gate (plan 23-26)

Phase HEAD: `00828f6f`, which is `5046276c` (all 37 other plans merged) with main merged in for the suite timeout fix (`f16cd328`, `431b59b1`, `a496aa26`, `34b14382`: `vitest.config.ts` splits the run into the `unit`, `guards` and `lint-probes` projects, the five ESLint-probe guards last and one file at a time). Nothing under `src/`, `tests/` or `tools/` changed between the two, so the runs at `5046276c` below test the same code. The gate plan changes records only.

| Gate | Command | Result |
|------|---------|--------|
| Release gate | `~/.claude/scripts/wegolite-remote-run.sh run --rm verify-full` | ✅ `exit=0 elapsed=2651s snapshot=00828f6f`: unit stage 421 files passed, 1 skipped (13,633 tests passed, 83 skipped, 555 s); Chromium e2e 182 passed with 2 workers (32.2 min, `tests/e2e/combat.spec.ts` 2 of 2 among them); the last e2e stage 2 passed |
| Release gate, before the timeout fix | same | ❌ `exit=1 elapsed=619s snapshot=5046276c`: unit stage, 7 failed of 422 files, every one a timeout (`damaged-equipment-in-use`, `entity-shadows-tripwire`, `tools-determinism`, `tick-flyers`, `tick-parity` populated case and `glb.test.ts` at their 5 s or 30 s limits; `sim-purity` on the guard probe lock); the e2e stage was not reached |
| Release gate, its rerun before the fix | same | ❌ `exit=1 elapsed=525s snapshot=5046276c`: unit stage, 1 failed of 13,716 tests (13,632 passed, 83 skipped; 420 files passed): `tests/guards/ai-zone.test.ts` "depth 1: a value import from the flight step module" timed out at 120 s (the file took 155 s); remote load 0.94 at the start, no other container; the e2e stage was not reached |
| The timed-out files alone (diagnosis) | `~/.claude/scripts/wegolite-remote-run.sh run --rm -T test npx vitest run <the 8 files>` | ✅ `exit=0 elapsed=28s snapshot=5046276c`: 8 files, 299 passed in 25 s; the `ai-zone` probe that hit 120 s in the suite took 15 s |
| Frozen 20-seed run (QUAL-12) | `~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance` | ✅ `exit=0 elapsed=118s snapshot=5046276c`: **21 of 21** passed (epochs 1 to 20 and the file) |
| Criterion 5, Node twins | `docker compose run --rm test npx vitest run tests/oracles/npc tests/app/session/tick-parity.test.ts tests/sim/world/flight-hash-pins.test.ts` | ✅ exit 0: 8 files, 555 passed in 6.5 s |
| Criterion 5, browser twin | `~/.claude/scripts/wegolite-remote-run.sh run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts"` | ✅ `exit=0 elapsed=55s snapshot=5046276c`: 2 passed |

**Gate verdict: green.** `verify-full` exits 0 on the remote at the phase HEAD `00828f6f`, run automatically with no owner checkpoint. The two runs at `5046276c` failed in the unit stage on timeouts only, a different set each time; the eight files passed alone (diagnosis row), and the suite timeout fix on main (`f16cd328`, `431b59b1`, `a496aa26`, `34b14382`, test configuration only) removed the contention. The frozen run is 21 of 21 and criterion 5's Node and browser twins pass on the same code.

### Re-pins of the phase (criterion 5, round-2 R2-M10)

Every SUMMARY of the phase was read for re-pins. **No world was re-pinned in Phase 23**: no twin hash, flight-hash pin, v5 hash, debris golden or oracle fixture moved, so none of criterion 5's named moves was needed as a re-pin:

| Named move | Plan | Outcome |
|------------|------|---------|
| D-13 kill-time notification | 23-05 | No twin hash, flight-hash pin, v5 hash or oracle moved; only behavioural assertions of `tests/sim/world/kill.test.ts` changed, each with its measured cause (a third-party holder learns one update later; the killer's target is cleared in the kill tick) |
| Ident lock in `targetTargetsSelf` | 23-21 | No re-pin: the Node tick-parity twin and the browser combat twin pass unchanged (no pinned world has a heated attacker under the player's lock) |
| Wreck heat drain (E-80, conditional) | 23-02 | Verdict SAME against real Oolite: no code change, no re-pin |
| NPC corridor side effects (D-01, D-04, conditional) | 23-28 | No hash, snapshot, golden or twin moved; no re-pin |
| Burnt-out wreck's blast (E-150, D-06, conditional) | 23-29 | No debris golden or twin moved (the debris twin releases no wreck at its kill, so the zero push writes nothing) |

What the SUMMARYs call a "re-pin" otherwise is a source-scan guard count, not a pinned world: `tests/guards/dead-mode-gates.test.ts` gained a reviewed entry for each new flight-mode comparison (plan 23-04, `src/sim/world/view-impl.ts: 0`; plan 23-18, `src/sim/world/departure.ts: 1`; plan 23-29, `src/sim/world/step.ts: 0`), as the guard asks of the plan that adds a gate. Four files outside criterion 5's worlds changed on purpose, each with its cause in its SUMMARY: the content goldens `tests/golden/content/comms.json` (plan 23-13: the digrams table compiled when a string uses `%R`) and `tests/golden/content/ships-npc.json` (plan 23-37: `weapon_facings` and the turret count compiled, frozen run 21 of 21), and the HUD text expectations of `tests/e2e/hud.spec.ts` and `tests/e2e/hyperspace.spec.ts` (plans 23-31 and 23-32: Oolite's word wrap and witch-blocked string). The owner-approved follow-up after 23-18 (`fix(23-18): weigh wrecks in the launch occupancy test as Oolite does`) moved no pin either: the criterion-5 replays and `verify-full` above ran on a tree that contains it.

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
