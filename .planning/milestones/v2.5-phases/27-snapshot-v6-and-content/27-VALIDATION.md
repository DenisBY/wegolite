---
phase: "27"
slug: "snapshot-v6-and-content"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-14"
---

# Phase 27 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. The per-task map is filled from the ten plans
> and their SUMMARYs; the phase gate is `round2/GATE.md`.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with fast-check; Playwright (browsers baked into the image); `sha256sum` and `diff` against the committed baseline for the pin checks |
| **Config file** | `vitest.config.ts` (projects `unit`, `guards`, `lint-probes`), `vitest.acceptance.config.ts`, `vitest.acceptance-collisions.config.ts`, `vitest.acceptance-traffic.config.ts`; `playwright.config.ts` for `tests/e2e/budget.spec.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` on the remote via `~/.claude/scripts/wegolite-remote-run.sh`; `verify` and `verify-full` on the remote |
| **Content gate** | `docker compose run --rm assets npm run assets:check` (content drift) for every content plan |
| **Manual runs (remote)** | `npm run test:acceptance`, `npm run test:acceptance:collisions`, `npm run test:acceptance:traffic`, `npm run test:oolite-src` with `OOLITE_SRC`, the first-load measurement in `tests/e2e/budget.spec.ts` |
| **Pin baseline** | `.planning/phases/27-snapshot-v6-and-content/baseline/` (goldens, content goldens, fixtures, hash literals, per-seed acceptance lines), recorded by 27-01 before any change |
| **Estimated runtime** | targeted file ~10-60 s; full unit suite on the remote ~10 min; `verify` ~13 min; `verify-full` ~44 min |

---

## Sampling Rate

- **After every task commit:** the targeted test file(s), plus `docker compose run --rm lint` and `typecheck`; `assets:check` for content tasks; `sha256sum -c baseline/goldens.sha256` for snapshot tasks.
- **After every plan wave:** the full Vitest suite on the remote (524 to 531 files, exit 0 at each wave).
- **After waves 3 and 7 (the bump and the catalogue change):** the 20-seed, collisions and traffic runs, each diffed against `baseline/*.lines` (27-06 round 1, 27-10 round 2).
- **Before `/gsd-verify-work`:** `verify-full` on the remote exits 0 (778fbe89); `test:oolite-src` exits 0 against the pinned tree.
- **Max feedback latency:** 120 seconds for a targeted run.

---

## Per-Task Verification Map

One row per task of the final plans. The command of a row is the `<automated>` line of that task; "remote" runs go through `~/.claude/scripts/wegolite-remote-run.sh`. Threat IDs are not tracked per task in this phase. Every cited test file was checked to exist in the repository.

| Task | Wave | Requirements of the plan | Behavior | Runs | Test file exists | Status |
|------|------|--------------------------|----------|------|------------------|--------|
| 27-01-T1 | 1 | FOUND-21 | Golden, content-golden and fixture checksums and the hash-literal inventory are recorded at the starting tree | `sha256sum -c`, line count | ✅ `.planning/phases/27-snapshot-v6-and-content/baseline/goldens.sha256`, `content-goldens.sha256`, `fixtures.sha256`, `hash-literals.txt` | ✅ green |
| 27-01-T2 | 1 | FOUND-21 | The per-seed lines of the 20-seed, collisions and traffic runs at the starting commit are committed, normalised, without timings | `rg -c` of the lines files (remote runs, each 21 passed) | ✅ `baseline/acceptance.lines`, `collisions.lines`, `traffic.lines` | ✅ green |
| 27-02-T1 | 2 | FOUND-21 | The world snapshot is v6 with the NPC cabin temperature end to end (hash, sanitiser, codec) and every v6 bound declared; a pristine world hashes as before | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/world/v6-hash.test.ts`, `tests/sim/world/v6-cadence.test.ts`, `tests/sim/world/v5-hash.test.ts`, `tests/sim/world/snapshot-codec.test.ts`, `tests/sim/world/sanitize.test.ts`, `tests/sim/world/spawn-refusal.test.ts`, `tests/sim/world/flight-hash-pins.test.ts` | ✅ green |
| 27-02-T2 | 2 | FOUND-21 | The capsule crew record exists on entities and held pods through hash, sanitiser and codec | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/world/crew.test.ts`, `tests/sim/world/v6-hash.test.ts`, `tests/sim/combat/state.test.ts` | ✅ green |
| 27-02-T3 | 2 | FOUND-21 | Per-ship NPC heat insulation (D-14 amendment) is in v6 and recorded in REQUIREMENTS, ROADMAP, PROJECT and FIDELITY in the same commit | Vitest (fidelity contract, census, traders and plan oracles), typecheck, lint, full suite (remote) | ✅ `tests/sim/world/v6-hash.test.ts`, `tests/sim/world/v6-cadence.test.ts`, `tests/contract/fidelity.test.ts`, `tests/sim/world/population/traders.oracle.test.ts`, `tests/sim/world/population/plan.oracle.test.ts`, `tests/sim/world/population/census.test.ts` | ✅ green |
| 27-03-T1 | 3 | FOUND-21 | The NPC fuel accumulator is one per-ship field with a separate injector flag; v5 hashes are unchanged | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/world/v6-hash.test.ts`, `tests/sim/world/v5-hash.test.ts`, `tests/sim/world/v5-cadence.test.ts`, `tests/sim/npc/injector.test.ts`, `tests/sim/world/view.test.ts`, `tests/sim/world/flight-hash-pins.test.ts` | ✅ green |
| 27-03-T2 | 3 | FOUND-21 | The hulk state, its self-destruct tick and the launched escape-pod count are in hash, sanitiser and codec, omitted while pristine | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/world/v6-hash.test.ts`, `tests/sim/world/v6-cadence.test.ts`, `tests/sim/world/snapshot-codec.test.ts`, `tests/sim/world/sanitize.test.ts`, `tests/sim/world/spawn-refusal.test.ts` | ✅ green |
| 27-04-T1 | 3 | FOUND-21 | The player's fuel accumulator and air-resistance factor are in the combat state, sanitiser, pristine check and hash | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/combat/v6-player-fields.test.ts`, `tests/sim/combat/state.test.ts`, `tests/app/session/flight-start-parity.test.ts`, `tests/app/session/tick-parity.test.ts` | ✅ green |
| 27-04-T2 | 3 | FOUND-21 | `FlightMode "escapePod"` and the doppelganger id are in type, sanitiser and hash only, with a first-producer tripwire and a player-side cadence replay | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/flight-escape-pod-mode.test.ts`, `tests/guards/escape-pod-mode-tripwire.test.ts`, `tests/guards/dead-mode-gates.test.ts`, `tests/sim/v6-player-cadence.test.ts`, `tests/sim/flight-drift.test.ts` | ✅ green |
| 27-05-T1 | 3 | FOUND-21, DATA-10 | `EQ_ESCAPE_POD` and `EQ_HEAT_SHIELD` are in the single-instance, damageable and save sets in equipment.plist order, not in the F3 sale list | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/player/damage.test.ts`, `tests/sim/player/damage.property.test.ts`, `tests/guards/damageable-equipment.test.ts`, `tests/persistence/save-v7.test.ts`, `tests/app/session/step-options.test.ts`, `tests/ui/station-outfitting.test.ts` | ✅ green |
| 27-05-T2 | 3 | FOUND-21, DATA-10 | The damage kind, death cause and docking source are widened, the four stateless RNG purposes are reserved, and the seams tripwire pins them | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/rng.test.ts`, `tests/guards/v25-seams-tripwire.test.ts`, `tests/sim/combat/`, `tests/app/session/tick-parity.test.ts` | ✅ green |
| 27-05-T3 | 3 | FOUND-21, DATA-10 | `ATMOSPHERE_DEPTH` lives in a sim module beside Oolite's mesosphere height; the renderer imports it; `verify` exits 0 on the remote | Vitest, typecheck, lint, verify (remote) | ✅ `tests/render/planet-quality.test.ts`, `tests/render/oolite-output.test.ts`, `tests/guards/` | ✅ green |
| 27-06-T1 | 4 | FOUND-21 | Goldens and hash literals equal the baseline after wave 3; the 20-seed and collisions lines equal the baseline (round 1) | `sha256sum -c`, `comm -23`, `diff -u`, remote runs | ✅ `baseline/goldens.sha256`, `baseline/acceptance.lines`, `baseline/collisions.lines`, `round1/acceptance.lines`, `round1/collisions.lines` | ✅ green |
| 27-06-T2 | 4 | FOUND-21 | The traffic run after the bump equals the baseline seed by seed (round 1) | `diff -u`, remote run | ✅ `baseline/traffic.lines`, `round1/traffic.lines` | ✅ green |
| 27-07-T1 | 5 | DATA-10 | The escape capsule model and its three textures are vendored from the pinned local checkout with `CHECKSUMS.sha256`, `ASSETS.md` and `NOTICE` rows | `sha256sum -c`, `rg`, `assets:check`, Vitest | ✅ `tests/compliance-assets.test.ts`, `tests/compliance.test.ts` | ✅ green |
| 27-07-T2 | 5 | DATA-10 | `has_escape_pod` and `heat_insulation` are compiled into every NPC record; FIDELITY E-195 and E-196 are rewritten in the same commit | `assets:check`, Vitest, typecheck, lint, full suite (remote) | ✅ `tools/oolite-ingest/convert/npc-ships.test.ts`, `tests/content/ships-npc.test.ts`, `tests/contract/fidelity.test.ts`, `tests/guards/npc-missiles-tripwire.test.ts`, `tests/sim/world/population/` | ✅ green |
| 27-08-T1 | 6 | DATA-10 | `cobra3-player` and `escape-capsule` are compiled with GLBs, hulls, provenance and ship facts; the capsule guard is revised in the same commit; `cobra3.glb` and the frozen thresholds file are untouched | `assets:check`, `git diff --quiet`, Vitest, typecheck, lint | ✅ `tools/oolite-ingest/convert/npc-ships.test.ts`, `tools/oolite-ingest/convert/glb.test.ts`, `tools/oolite-ingest/convert/ship-hulls.test.ts`, `tests/content/ships-npc.test.ts`, `tests/oracles/population/population.self.test.ts`, `tests/compliance-assets.test.ts` | ✅ green |
| 27-08-T2 | 6 | DATA-10 | Every downstream test that pins the NPC catalogue's size or keys follows the 31 compiled records, in one commit with T1 | Vitest, typecheck, lint, full suite (remote) | ✅ `tests/sim/ai/test-spawn.test.ts`, `tests/sim/npc/step-integration.test.ts`, `tests/sim/world/debris.test.ts`, `tests/sim/world/population/kit.test.ts`, `tests/app/session/traffic.test.ts`, `tests/app/session/start-session.test.ts`, `tests/e2e/npc-assets.spec.ts`, `tests/e2e/traffic.spec.ts` | ✅ green |
| 27-08-T3 | 6 | DATA-10 | The capsule and the doppelganger spawn and round-trip as plain ships; the capsule's explosion is fenced by a tripwire; the first load is measured on the remote | Vitest, typecheck, lint, first-load run (remote) | ✅ `tests/sim/world/capsule-records.test.ts`, `tests/guards/capsule-explosion-tripwire.test.ts`, `tests/e2e/budget.spec.ts` | ✅ green |
| 27-09-T1 | 7 | DATA-10 | The capsule is in the client catalogue; `oolite-wreckage-explosion` is compiled; the player ship record is checked | `assets:check`, Vitest, typecheck, lint, `verify` (remote) | ✅ `tests/content/ships-client.test.ts`, `tests/content/explosions.test.ts`, `tools/oolite-ingest/convert/explosions.test.ts`, `tests/content/player-ship.test.ts` | ✅ green |
| 27-09-T2 | 7 | DATA-10 | The traffic-off capsule exclusion is asserted in `budget.spec.ts`; both first-load ceilings and the prefetch are measured and recorded (9,000,260 and 9,032,818 of 9,437,184 bytes) | typecheck, lint, `rg`, browser (remote) | ✅ `tests/e2e/budget.spec.ts`, `docs/PERFORMANCE.md` | ✅ green |
| 27-10-T1 | 8 | FOUND-21, DATA-10 | After the catalogue change, the behaviour goldens, the pinned content-golden set and the hash literals hold; the 20-seed and collisions lines equal the baseline (round 2) | `sha256sum -c`, `comm -23`, `diff -u`, remote runs | ✅ `baseline/goldens.sha256`, `round2/content-goldens.check`, `round2/acceptance.lines`, `round2/collisions.lines` | ✅ green |
| 27-10-T2 | 8 | FOUND-21, DATA-10 | The traffic run equals the baseline; `verify-full` and `test:oolite-src` exit 0 and the gate record is written | `diff -u`, `rg`, verify-full (remote), `test:oolite-src` | ✅ `round2/traffic.lines`, `round2/GATE.md`, `tests/contract/fidelity.test.ts` | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

Requirement and success-criterion coverage:

| Item | Where it is verified | Class |
|------|----------------------|-------|
| FOUND-21 (v6 fields, pristine-omit, goldens and acceptance unchanged) | `tests/sim/world/v6-hash.test.ts`, `v6-cadence.test.ts`, `snapshot-codec.test.ts`, `sanitize.test.ts`, `tests/sim/combat/v6-player-fields.test.ts`, `tests/sim/v6-player-cadence.test.ts`, `tests/sim/flight-escape-pod-mode.test.ts`; baseline diffs in `round1/` and `round2/` | COVERED |
| DATA-10 (vendoring, provenance, catalogues, `has_escape_pod`, `heat_insulation`, player Cobra record) | `tests/compliance-assets.test.ts`, `tests/content/ships-npc.test.ts`, `ships-client.test.ts`, `player-ship.test.ts`, `tools/oolite-ingest/convert/npc-ships.test.ts`, `assets:check` | COVERED |
| SC1 (v6 snapshot, fields in sanitiser and hash, pristine omit, 30/60/144 Hz replay) | `tests/sim/world/v6-cadence.test.ts`, `tests/sim/v6-player-cadence.test.ts`, `tests/sim/world/v5-hash.test.ts` | COVERED |
| SC2 (goldens, pins and twin hashes unchanged; 20-seed, collisions, traffic unchanged) | `sha256sum`/`diff` against `baseline/`, `round1/`, `round2/`; `tests/sim/world/flight-hash-pins.test.ts` | COVERED (acceptance runs: Manual-Only) |
| SC3 (vendoring, catalogues, strict schema and golden, drift gate, first-load ceiling both ways) | `tests/compliance-assets.test.ts`, `tests/content/`, `assets:check`, `tests/e2e/budget.spec.ts` | COVERED |
| SC4 (ordinary play unchanged, F3 list unchanged, guards and E-195/E-196 revised in the same commit) | `tests/ui/station-outfitting.test.ts`, `tests/guards/capsule-explosion-tripwire.test.ts`, `tests/guards/escape-pod-mode-tripwire.test.ts`, `tests/contract/fidelity.test.ts`, `tests/guards/v25-seams-tripwire.test.ts` | COVERED |

Tasks mapped: 23 (10 plans). MISSING: 0. PARTIAL: 0.

---

## Wave 0 Requirements

- [x] `.planning/phases/27-snapshot-v6-and-content/baseline/` (goldens, content goldens, fixtures, hash literals, per-seed acceptance, collisions and traffic lines), committed before any change (ROADMAP "First plan", 27-01)
- [x] Existing Vitest, Playwright and `assets:check` infrastructure covers every task; new test files were written beside their tasks (`tests/sim/world/v6-hash.test.ts`, `v6-cadence.test.ts`, `crew.test.ts`, `tests/sim/combat/v6-player-fields.test.ts`, `tests/sim/flight-escape-pod-mode.test.ts`, `tests/sim/v6-player-cadence.test.ts`, `tests/guards/escape-pod-mode-tripwire.test.ts`, `tests/guards/v25-seams-tripwire.test.ts`, `tests/guards/capsule-explosion-tripwire.test.ts`, `tests/sim/world/capsule-records.test.ts`)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions / Recorded Result |
|----------|-------------|------------|-------------------------------------|
| Frozen 20-seed acceptance stays 21/21 and equals the baseline per seed | FOUND-21 | In no gate by decision (Phase 14 IN-04) | `npm run test:acceptance` on the remote; baseline, round 1 and round 2 all exit 0, 21 passed, `diff -u` empty |
| Collisions acceptance stays 21/21 and equals the baseline | FOUND-21 | In no gate by decision | `npm run test:acceptance:collisions` on the remote; same result at baseline, round 1 and round 2 |
| Traffic acceptance, 20 seeds, every `finalHash` equal | FOUND-21 | Long run (about 33 min), in no gate | `npm run test:acceptance:traffic` on the remote; same result at baseline, round 1 and round 2 (1988 s in round 2) |
| First load under 9,437,184 bytes, traffic off and on | DATA-10 | Browser measurement on the remote, recorded in `docs/PERFORMANCE.md` | `tests/e2e/budget.spec.ts` and `traffic.spec.ts` on the remote: 9,000,260 bytes (95.4 %) off, 9,032,818 bytes (95.7 %) on; prefetch 38,313,745 bytes in 24.3 s |
| Oolite source contract (FIDELITY excerpts incl. E-195/E-196, population fixtures, `ship-facts.json`) | DATA-10, FOUND-21 | Needs the pinned Oolite tree via `OOLITE_SRC` | `npm run test:oolite-src` against tree 7437f22: exit 0, 8 files, 1620 tests |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 120s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-12-14 (validate-phase: 23 tasks, 0 gaps; release gate verify-full green at 778fbe89)

## Validation Audit 2026-12-14

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
