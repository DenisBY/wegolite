---
phase: "26"
slug: "repopulation-and-milestone-acceptance"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: validated
nyquist_compliant: true
wave_0_complete: true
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

One row per task of the final plans. The command of a row is the `<automated>` line of that task; "remote" runs go through `~/.claude/scripts/wegolite-remote-run.sh`. Threats without a task of their own are covered by the plan's threat table.

| Task | Wave | Requirements of the plan | Threats | Behavior | Runs | Test file exists | Status |
|------|------|--------------------------|---------|----------|------|------------------|--------|
| 26-01-01 | 1 | QUAL-12, QUAL-13, AI-13, WORLD-19 | T-26-02 | The guard pins the SHA-256 of every frozen harness file, so a threshold or detector edit fails | Vitest, lint | ✅ `tests/guards/frozen-harness.test.ts` | ✅ green |
| 26-01-02 | 1 | QUAL-12, QUAL-13, AI-13, WORLD-19 | T-26-01 | The traffic acceptance thresholds, the idle window and the run floors are committed and pinned before any run | Vitest, typecheck | ✅ `tests/acceptance/thresholds-traffic.test.ts`, `tests/acceptance/thresholds-traffic.ts` | ✅ green |
| 26-01-03 | 1 | QUAL-12, QUAL-13, AI-13, WORLD-19 | T-26-01 | The Oolite comparison thresholds (T1 to T6) and the soak outcome rules are committed and pinned before any run | Vitest, typecheck, lint | ✅ `tests/measure/oolite-comparison-thresholds.ts`, `tests/measure/repop-soak-rules.ts` | ✅ green |
| 26-02-01 | 1 | WORLD-19 | T-26-03 | One system repopulator is recorded from real Oolite code: rates, three rolls, a decoded fixture | Vitest (OOLITE_SRC) | ✅ `tools/ai-harness/populator-record.test.ts`, `tests/oracles/population/repop.self.test.ts` | ✅ green |
| 26-02-02 | 1 | WORLD-19 | T-26-04 | Every frozen system, the isolated system and the cap and branch edges are recorded as fixtures | Vitest (OOLITE_SRC), typecheck, lint | ✅ `tests/oracles/population/repop.self.test.ts` | ✅ green |
| 26-03-01 | 1 | QUAL-12 | T-26-06 | A denormal destination gets a finite safe course, as Oolite's zero-length test does | Vitest, typecheck | ✅ `tests/sim/world/view-facts.property.test.ts` | ✅ green |
| 26-03-02 | 1 | QUAL-12 | T-26-05 | A tainted session cannot be written by the confirmed manual save | Vitest, typecheck, lint | ✅ `tests/app/session/save-controller.test.ts` | ✅ green |
| 26-03-03 | 1 | QUAL-12 | T-26-07 | The departure-path guard sees `store.kill(` outside the departure path, and the remote gates stay green | Vitest, lint, full suite (remote), acceptance (remote), verify-full (remote) | ✅ `tests/guards/departure-path.test.ts` | ✅ green |
| 26-04-01 | 2 | QUAL-13 | T-26-08, T-26-09 | One Oolite run on Qudira with the hashed probe scripts logs census, arrivals and buckets on the game clock | Oolite session (remote) | ✅ `tools/oolite-reference/steps/repop-anarchy.steps` | ✅ green |
| 26-04-02 | 2 | QUAL-13 | T-26-08 | Twenty Oolite runs per system and the arrival runs give the pinned sample numbers for T1 to T6 | Vitest, typecheck, lint, Oolite session (remote) | ✅ `tests/measure/oolite-repop-samples.test.ts` | ✅ green |
| 26-05-01 | 2 | WORLD-19 | T-26-10 | The rates replay equals Oolite's record for each frozen system, and the isolated system follows D-03 | Vitest, FIDELITY, Oolite source (OOLITE_SRC) | ✅ `tests/sim/world/population/repop-rates.oracle.test.ts` | ✅ green |
| 26-05-02 | 2 | WORLD-19 | T-26-11 | The repopulation streams are stateless per roll, gate and slot | Vitest, typecheck | ✅ `tests/sim/world/population/repop-streams.test.ts` | ✅ green |
| 26-05-03 | 2 | WORLD-19 | - | The 30 gates in Oolite's order replay draw for draw against every recorded roll and edge | Vitest, lint, full suite (remote), acceptance (remote) | ✅ `tests/sim/world/population/repop-gates.oracle.test.ts` | ✅ green |
| 26-06-01 | 3 | WORLD-19, QUAL-12 | - | The repopulation clock fires once through stepSim and ends in a repopulated event | Vitest, typecheck | ✅ `tests/sim/world/population/repop-clock.test.ts` (the tripwire guard named by the plan was retired in 26-11) | ✅ green |
| 26-06-02 | 3 | WORLD-19, QUAL-12 | T-26-29 | The app builds the repopulation facts and the twin opts in, with a safe default | Vitest, lint | ✅ `tests/app/session/step-options.test.ts` | ✅ green |
| 26-06-03 | 3 | WORLD-19, QUAL-12 | T-26-13 | Continue, arrival and snapshot cases keep the timer, and the timer has its FIDELITY row | Vitest, FIDELITY, full suite (remote), acceptance (remote) | ✅ `tests/sim/world/population/repop-clock.test.ts` | ✅ green |
| 26-07-01 | 3 | WORLD-19 | T-26-15 | One traffic entry round-trips through the hash line, the codec and the sanitizer | Vitest, typecheck | ✅ `tests/sim/world/snapshot-codec.test.ts` | ✅ green |
| 26-07-02 | 3 | WORLD-19 | T-26-15 | The two bounds, the rejection and repair rows and the hash cases hold | Vitest, lint, full suite (remote), acceptance (remote), verify-full (remote) | ✅ `tests/sim/world/snapshot-codec.test.ts`, `tests/sim/world/sanitize.test.ts`, `tests/sim/world/v5-hash.test.ts` | ✅ green |
| 26-08-01 | 4 | WORLD-19 | T-26-14 | One freighter arrives at the wormhole position on the first fire | Vitest, typecheck | ✅ `tests/sim/world/population/repopulate.test.ts` | ✅ green |
| 26-08-02 | 4 | WORLD-19 | T-26-12, T-26-14 | Every ported incoming gate, the returning packs, the caps and the D-01 ceiling hold | Vitest, lint | ✅ `tests/sim/world/population/repopulate.test.ts`, `tests/sim/world/population/repop-places.test.ts` | ✅ green |
| 26-08-03 | 4 | WORLD-19 | - | The FIDELITY and Key Decisions rows exist and the remote gates stay green | Vitest (FIDELITY contract), full suite (remote), acceptance (remote) | ✅ `tests/contract/fidelity.test.ts` | ✅ green |
| 26-09-01 | 5 | WORLD-19 | - | One outgoing freighter and its escorts are queued, survive a snapshot and launch one by one | Vitest, typecheck | ✅ `tests/sim/world/population/repop-station.test.ts` | ✅ green |
| 26-09-02 | 5 | WORLD-19 | T-26-16 | Every station gate, the launch writes, the sunskim hull, founders and the bound's refusal hold | Vitest, lint | ✅ `tests/sim/world/population/repop-station.test.ts`, `tests/sim/world/station-launch.test.ts` | ✅ green |
| 26-09-03 | 5 | WORLD-19 | - | The FIDELITY and Key Decisions rows exist and the remote gates stay green | Vitest (FIDELITY contract), full suite (remote), acceptance (remote) | ✅ `tests/contract/fidelity.test.ts` | ✅ green |
| 26-10-01 | 6 | WORLD-19 | T-26-17 | One independent pirate launches from the planet where Oolite's script puts it | Vitest, typecheck | ✅ `tests/sim/world/population/repop-planet.test.ts`, `tests/sim/world/population/repop-places.test.ts` | ✅ green |
| 26-10-02 | 6 | WORLD-19 | - | The pirate packs and the Aegis raiders launch from the planet, with their rows and remote gates | Vitest, FIDELITY, full suite (remote), acceptance (remote) | ✅ `tests/sim/world/population/repop-planet.test.ts` | ✅ green |
| 26-11-01 | 7 | AI-13, WORLD-19 | T-26-18 | A lost patrol is replaced through stepSim: start evaluation, calm step, queue, launch, group | Vitest, typecheck, lint, full suite (remote), browser (remote) | ✅ `tests/sim/ai/scenarios/patrol-replacement.scenario.test.ts` | ✅ green |
| 26-11-02 | 7 | AI-13, WORLD-19 | - | The manifest flip, its generator and the reachability guard's port call agree | Vitest (OOLITE_SRC) | ✅ `tests/guards/ai-reachability.test.ts`, `tests/oracles/ai/ai.self.test.ts` | ✅ green |
| 26-11-03 | 7 | AI-13, WORLD-19 | - | E-375 is closed, E-328 confirmed, E-370, E-374, E-384 amended and row 437 resolved | Vitest (FIDELITY contract), full suite (remote), browser (remote) | ✅ `tests/contract/fidelity.test.ts` | ✅ green |
| 26-12-01 | 8 | WORLD-19, QUAL-12 | T-26-19 | A `repop=1` browser session fires the repopulator and its Node twin agrees | Vitest, browser (remote) | ✅ `tests/app/session/repop-session.test.ts`, `tests/e2e/repopulation.spec.ts` | ✅ green |
| 26-12-02 | 8 | WORLD-19, QUAL-12 | T-26-20 | Ordinary play repopulates and Continue re-arms it, with the CHANGELOG entry | Vitest, full suite (remote), verify (remote), browser (remote) | ✅ `tests/app/session/repop-session.test.ts` | ✅ green |
| 26-13-01 | 9 | WORLD-19 | T-26-21 | The soak and the GPU frame sample are measured against the frozen rules | typecheck, soak (remote GPU) | ✅ `tests/measure/repop-soak.measure.ts` | ✅ green |
| 26-13-02 | 9 | WORLD-19 | - | The outcome is classified and recorded in the SUMMARY, with the D-01 decision handed to the owner on a stop class | rg check of the SUMMARY | n/a | ✅ green |
| 26-13-03 | 9 | WORLD-19 | T-26-22 | The ceiling constant, PERFORMANCE.md and the decision rows record the outcome | Vitest (FIDELITY contract), typecheck | ✅ `tests/contract/fidelity.test.ts` | ✅ green |
| 26-14-01 | 9 | QUAL-12, QUAL-13 | - | Full traffic, fire and repopulation hash the same at 30, 60 and 144 Hz | Vitest | ✅ `tests/sim/world/population/repop-cadence.test.ts` | ✅ green |
| 26-14-02 | 9 | QUAL-12, QUAL-13 | T-26-23 | The four milestone sentences hold as deterministic session scenarios | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/app/session/milestone.scenario.test.ts` | ✅ green |
| 26-15-01 | 10 | QUAL-12, AI-13 | T-26-24 | The traffic harness is pinned and one seed is judged end to end by every per-seed rule | Vitest, typecheck, traffic (remote) | ✅ `tests/acceptance/traffic-run.test.ts`, `tests/acceptance/traffic.traffic.ts`, `tests/guards/frozen-harness.test.ts` | ✅ green |
| 26-15-02 | 10 | QUAL-12, AI-13 | - | All 21 traffic cases pass on the remote and IN-05 is recorded | Vitest, traffic (remote) | ✅ `tests/acceptance/traffic.traffic.ts` | ✅ green |
| 26-16-01 | 10 | QUAL-13, WORLD-19 | - | Qudira's composition at 300 s is compared end to end against Oolite (T2) | typecheck, measure (remote) | ✅ `tests/measure/oolite-comparison.measure.ts` | ✅ green |
| 26-16-02 | 10 | QUAL-13, WORLD-19 | T-26-25 | T1 to T6 for both systems give the report and the D-02 classification | measure (remote), report file check | ✅ `tests/measure/oolite-comparison.measure.ts` | ✅ green |
| 26-16-03 | 10 | QUAL-13, WORLD-19 | - | Each clear port bug found by the comparison is fixed with a test, or none is recorded | Vitest, full suite (remote), acceptance (remote) | ✅ `tests/sim/` | ✅ green |
| 26-17-01 | 10 | QUAL-13 | - | Leg A begins: pose rules, frozen input segments, Node pre-measure, an in-flight save and an unprompted pirate attack | Vitest, typecheck, browser (remote) | ✅ `tests/app/session/milestone-journey.twin.test.ts`, `tests/e2e/milestone-journey.spec.ts` | ✅ green |
| 26-17-02 | 10 | QUAL-13 | T-26-26 | The rest of leg A and leg B at the station pass three times in a row inside the timeout shares | browser (remote, repeat-each=3) | ✅ `tests/e2e/milestone-journey.spec.ts` | ✅ green |
| 26-18-01 | 11 | QUAL-12, QUAL-13, WORLD-19, AI-13 | T-26-27 | One command runs the Oolite-source checks and fails without the source | Vitest, Oolite source (OOLITE_SRC) | ✅ `tests/guards/oolite-src-manifest.test.ts`, `tools/oolite-src-run.ts` | ✅ green |
| 26-18-02 | 11 | QUAL-12, QUAL-13, WORLD-19, AI-13 | T-26-28 | The FIDELITY, Key Decisions, CHANGELOG and provenance rows of the milestone are audited | Oolite source (OOLITE_SRC), FIDELITY, assets | ✅ `tests/oolite-src-manifest.json` | ✅ green |
| 26-18-03 | 11 | QUAL-12, QUAL-13, WORLD-19, AI-13 | - | The final reruns and the release gate pass and the audit is handed off | acceptance (remote), traffic (remote), collisions (remote), verify-full (remote) | n/a | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `tests/acceptance/thresholds-traffic.ts`, `vitest.acceptance-traffic.config.ts`, the comparison thresholds file (`tests/measure/oolite-comparison-thresholds.ts`) and the frozen header of `tests/measure/repop-soak.measure.ts`, committed before any run (ROADMAP "First plan")
- [x] `tests/guards/frozen-harness.test.ts` (security audit item 5)
- [x] `tests/oracles/population/repop/` fixtures, codec and self-test (actual paths: `tests/oracles/population/repop-fixtures/`, `repop-codec.ts`, `repop-schema.ts`, `repop.self.test.ts`)
- [x] `repop.oracle.test.ts` (actual: `tests/sim/world/population/repop-rates.oracle.test.ts` and `repop-gates.oracle.test.ts`), `repopulate.test.ts` (`tests/sim/world/population/repopulate.test.ts`), `launch.test.ts` (`tests/sim/world/station-launch.test.ts`; `tests/sim/world/launch.test.ts` also exists), `repop-cadence.test.ts` (`tests/sim/world/population/repop-cadence.test.ts`), `milestone.scenario.test.ts` (`tests/app/session/milestone.scenario.test.ts`), `tests/e2e/milestone-journey.spec.ts`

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

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-12-12 (validate-phase: 46 tasks, 0 gaps; release gate verify-full green at cab5f92a)

## Validation Audit 2026-12-12

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
