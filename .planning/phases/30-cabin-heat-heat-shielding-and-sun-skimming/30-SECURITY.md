---
phase: "30"
slug: "cabin-heat-heat-shielding-and-sun-skimming"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
block_on: "high"
register_authored_at_plan_time: true
created: "2026-12-18"
---

# Phase 30 — Security

> Threat register, accepted risks and audit trail. 30 threats (T-30-01 to T-30-29, and T-30-SC, which all eleven plans repeat; 40 plan rows), audited by gsd-security-auditor (opus) at ASVS L1, block_on: high. Phase start 8b61dd32; audited tree: main at 300d9fb3 (the code review fixes merged at ff39cd3b included). Verdict: SECURED, 0 open. By severity: 11 high, 12 medium, 7 low.

## Threat register

| Threat ID | Plan(s) | Category | Component | Severity | Disposition | Mitigation | Status |
|---|---|---|---|---|---|---|---|
| T-30-01 | 01 | Denial of service | heat kernels: a NaN position, a zero distance, a missing planet or insulation 0 | high | mitigate | src/sim/combat/heat.ts:95, :142, :148, :161 (the old value is kept when the result is not finite), :181, :205-209, :224-228, :299, :592; src/sim/world/atmosphere.ts:46-58; `sanitizeCombat` at the start of every step (src/sim/combat/step.ts:314). Tests: tests/sim/combat/heat.property.test.ts:155, :168, :183, :198, and the non-finite cases of heat.test.ts. Planted fault (finite fallback removed): 5 tests fail | closed |
| T-30-02 | 01 | Elevation of privilege | a second death path, or a heat death that pays a reward | high | mitigate | src/sim/combat/ledger.ts:399-406 (one heat branch, `routeHeatDamage` then `playerDeathCause`, no event); the one `killPlayer` call is step.ts:1503. tests/guards/player-death-producer.test.ts and ship-hit-consumers.test.ts are unedited in the range and pass; tests/sim/combat/heat-death.test.ts:93. Planted faults: a `shipHit` in the heat branch fails 4 tests; a `killPlayer(` call in heat.ts fails the guard | closed |
| T-30-03 | 01 | Tampering | hashes re-pinned to make a test pass | high | mitigate | Only efaaec92 moves pins in plan 30-01 (three, with their browser copies); each pin's comment records the value with only the float32 change and only the sun change; 30-01-SUMMARY.md:141-151 (both changes off give the old values; Node equals the browser) | closed |
| T-30-04 | 02 | Tampering | heat carried through a save | low | accept | See Accepted risks (AR-30-01). save-controller.ts:238 and src/persistence/autosave.ts:101 refuse a state that is not docked; `dockReset` (src/sim/combat/state.ts:284-295); tests/sim/combat/state.test.ts:186 | closed |
| T-30-05 | 03 | Tampering | a forged profile with the shield twice, or fitted and damaged | low | mitigate | tests/persistence/save-v7.test.ts:531-559; src/sim/player/outfitting.ts:192-198 (`heatInsulationFor`, damaged wins, 1 or 2 only); outfitting.test.ts:1731-1767 | closed |
| T-30-06 | 03 | Elevation of privilege | a purchase that skips the price, tech level or single-instance rule | medium | mitigate | outfitting.ts only adds EQ_HEAT_SHIELD to `VISIBLE_EQUIPMENT_KEYS`; `checkFit` (:445) and `applyFit` (:576) unchanged. outfitting.test.ts:1677, :1686 and the second-purchase case; the F3 block of tests/ui/station-outfitting.test.ts | closed |
| T-30-07 | 03 | Denial of service | insulation 0 or NaN in the step options | medium | mitigate | heat.ts:224-228 (`playerInsulation`; every use goes through it, step.ts:378, :1433); heat.ts:142. Test: heat.property.test.ts:183 | closed |
| T-30-08 | 04 | Denial of service | endless skim loop | high | mitigate | heat.ts:351 (bound `units < room`, room at most capacity minus fuel, :289-303); the NPC loop at heat.ts:473; accumulator bounds in state.ts:453-461 and src/sim/world/sanitize.ts:856-862. Tests: heat.property.test.ts:246, :280, :560 | closed |
| T-30-09 | 04 | Tampering | fuel above the tank, or a fraction of a tenth | medium | mitigate | outfitting.ts:208-214 (`addScoopedFuel`: whole numbers, capped at 70; only caller event-router.ts:1291-1292). outfitting.test.ts:1646-1665. Planted fault (cap removed): 2 tests fail | closed |
| T-30-10 | 04 | Repudiation | live play and replay end with different fuel | medium | mitigate | One rule for both: event-router.ts:1292 and tests/helpers/tick-script.ts:386-388; fuel per fixed step (step.ts:362-372). Tests: tick-parity.test.ts:1750, tests/sim/heat-cadence.test.ts:248-263 | closed |
| T-30-11 | 05 | Tampering | a HUD question that writes simulation state | medium | mitigate | heat.ts:311-318 (`isSkimming` only reads), render-driver.ts:836; `towedToPlayer` only reads. Plan 30-05 touches no pinned hash; tick-parity passes | closed |
| T-30-12 | 05 | Denial of service | a NaN time or count in the draw | low | mitigate | src/render/hud/draw.ts:862-869 (finite pulse alpha), :883 (`scoopSections`). tests/hud/scoop-status.test.ts:91, :145, :351 | closed |
| T-30-13 | 05 | Information disclosure | the probe names the scoop state | low | accept | See Accepted risks (AR-30-02, reason corrected). src/app/session/probe-publisher.ts:715 publishes `hud.scoop` with no entity id | closed |
| T-30-14 | 06 | Tampering | a stored hint list with unknown ids or too many | low | mitigate | src/settings/schema.ts:37 (`MAX_HINTS_SEEN` 16), :205-209, :211-216 (an unknown id fails the whole blob, stricter than the plan says), :218. tests/settings/schema.test.ts:181, :224, :241 | closed |
| T-30-15 | 06 | Denial of service | the warning on every frame floods the message area | medium | mitigate | src/app/heat-warning.ts:53-67 (armed flag, ready again below 120); src/app/session/sim-driver.ts:440-462 asks once per fixed step (review fix WR-01); render-driver.ts:873-878 posts one line into one kept row. tests/app/heat-warning.test.ts:62 | closed |
| T-30-16 | 06 | Repudiation | a replaced session leaves the warning disarmed | medium | mitigate | save-controller.ts:688-690 and event-router.ts:1445-1447 reset `heatWarning` and `heatWarningPending`; context.ts:564-565. Tests: save-controller.test.ts:1284, death-flow.test.ts:502-509 | closed |
| T-30-17 | 07 | Elevation of privilege | a kill reward for a ship the sun burned | high | mitigate | ledger.ts:456-469 (NPC heat credits `NO_ENTITY`). tests/sim/combat/npc-heat.test.ts:178-195 and the paying control at :197; ledger.test.ts:844. Planted fault (credit the player): 4 tests fail | closed |
| T-30-18 | 07 | Denial of service | a NaN position, insulation 0 or a huge accumulator in one ship | high | mitigate | heat.ts:380-404, :455-482, :511-525, :588-593; sanitize.ts:818, :856-862, :912-934 (insulation at least 0.125); src/sim/world/snapshot.ts:2395-2405. Tests: heat.property.test.ts:522-598 | closed |
| T-30-19 | 08 | Denial of service | a top speed of 0 in 1000 / top speed | medium | mitigate | src/sim/world/population/kit.ts:543-555 (`sunSkimmerInsulation` writes nothing for a speed that is not finite and above 0; capped); callers spawn.ts:719, traders.ts:289. tests/sim/world/population/insulation.test.ts:277, :321 | closed |
| T-30-20 | 08 | Repudiation | nine pins moved at once hide a second cause | high | mitigate | Plan 30-07 changes no hash literal; b0713c4b moves exactly nine pins with their browser copies; 30-08-SUMMARY.md:93-109 (the only world-text difference is `;ins:6.000000`) | closed |
| T-30-21 | 08 | Repudiation | a failing acceptance run hidden by a rerun or a changed threshold | high | mitigate | tests/guards/frozen-harness.test.ts unedited and passing; no commit in the range touches tests/acceptance, tests/measure, tests/golden or src/content/generated, and none carries the Detector-change trailer; 30-08-SUMMARY.md:125-149 | closed |
| T-30-22 | 10 | Tampering | a moved or altered Oolite tree gives a wrong fixture | medium | mitigate | tools/ai-harness/load.ts:179-200 (digest check, `AiPinError`), called at ai-record.ts:4423. tools/ai-harness/ai-record.test.ts:1144-1186 against the pinned tree: every scenario, `trader/sun-skim` included, reruns byte for byte; a tampered trader AI throws | closed |
| T-30-23 | 09 | Denial of service | a destination that is not finite | medium | mitigate | src/sim/ai/priority/configurations.ts:693, :711 (no sun or own body: return before any draw or write). tests/sim/ai/priority/configurations.property.test.ts:85, :140, :181, :205. See Observations 3 | closed |
| T-30-24 | 09 | Tampering | a second draw, or another ship's stream, shifts later traffic | medium | mitigate | src/sim/world/view-impl.ts:471 (`randomSpatialFrom`: one draw seeds a local stream), :1160; configurations.ts:713 passes the ship's own stream; the property at :205 asserts one draw; the kill twins did not move in 881c7471 or 3274b5bc | closed |
| T-30-25 | 10 | Repudiation | a failing acceptance run hidden by a rerun or a changed threshold | high | mitigate | As T-30-21; 30-10-SUMMARY.md:86-103 and :153 (three runs at 88a5b7f6, 21 passed each; the comparison 72 passed) | closed |
| T-30-26 | 11 | Elevation of privilege | a new fixture option reaches the shipped bundle | low | accept | See Accepted risks (AR-30-03). The `fuel` option is only in tests/e2e/helpers/save-fixtures.ts:116-158; tests/e2e-prod/production-smoke.spec.ts:309-322 scans the production bundle for the seam's marker | closed |
| T-30-27 | 11 | Repudiation | records that contradict the code | low | mitigate | tests/contract/fidelity.test.ts 24/24 with `OOLITE_SRC` at the pinned tree (the verbatim case ran); 30-11-SUMMARY.md:56-61, :96-98; E-429 added by the review fix 252f2fa7 | closed |
| T-30-28 | 02 | Denial of service | a NaN air factor stored and heating the next step | medium | mitigate | atmosphere.ts:46-58 (0 for a missing, zero-radius or non-finite planet; capped at 1); heat.ts:259-261; state.ts:463-471. Tests: heat.property.test.ts:168, :198 | closed |
| T-30-29 | 09 | Repudiation | five pins re-pinned for the route hide another cause | high | mitigate | 881c7471 moves exactly five pins with their browser copies; 3274b5bc none; the kill twins did not move; 30-09-SUMMARY.md:115-127 (field-by-field world-text diff; Node equals the browser) | closed |
| T-30-SC | 01-11 | Tampering | npm, pip and cargo installs | high | mitigate | `git log -m 8b61dd32..HEAD` touches no package.json, package-lock.json, Dockerfile, compose file or .npmrc; outside src, tests, tools and .planning only CHANGELOG.md and FIDELITY.md change | closed |

## Trust boundaries

- **Stored data to the session:** the save blob in IndexedDB (docked only, decoded and validated by `src/persistence/`) and the settings blob (`src/settings/schema.ts`). The phase adds no save field; the settings blob gains one hint id.
- **The test hook (`?test=1`) to the session:** the flight-start seam and the probe's `test` member. The phase adds a fixture option to a test helper only.
- **The pinned Oolite tree to the AI harness:** recorded fixtures are made only from the digest-checked tree.
- **Session state to the simulation:** step options (insulation, skim facts) cross into `src/sim/` and are sanitised there.

## Accepted risks

- **AR-30-01 (T-30-04), heat carried through a save.** Saves are docked only, docking resets the cabin to 60 and the accumulator and air factor to 0, and the save format does not change. Checked: correct.
- **AR-30-02 (T-30-13), the probe names the scoop state.** The plan's reason said the probe exists only under `?test=1`; that is wrong: `window.__wegolite`, `hud.scoop` included, is published by every bundle (src/main.ts:509), and only its `test` member needs the hook. The risk stays low and accepted for the reason that holds: the value is what the drawn indicator already shows, and it carries no entity id.
- **AR-30-03 (T-30-26), a fixture option in the shipped bundle.** The option lives in a test helper and travels as an ordinary save field; the production smoke scans the bundle for the seam's marker. Checked: correct.

## Unregistered flags

None. The SUMMARYs of plans 30-03, 30-04, 30-05, 30-06, 30-09 and 30-11 report none; plans 30-01, 30-02, 30-07, 30-08 and 30-10 have no Threat Flags section. The review fixes add no input, storage or network surface.

## Observations (none blocking)

1. T-30-14: an unknown hint id makes the reader reject the whole stored blob, stricter than the plan's "keeps known ids only".
2. Pin accounting over the range: three commits change hash literals, efaaec92 (3 pins), b0713c4b (9) and 881c7471 (5); no other commit does, the review fixes included.
3. T-30-23: the properties use finite fixture positions; the configuration has no finite check of its own, and a NaN destination would be repaired by the world sanitizer (sanitize.ts:639-653) before the next step.
4. The re-pin and acceptance evidence for T-30-03, -20, -21, -25 and -29 is the SUMMARY tables; the raw logs under /tmp/wegolite-30 do not survive a reboot.

## What the audit ran

- Targeted tests in local Docker: 25 files, 1,281 tests passed, fidelity.test.ts and tools/ai-harness/ai-record.test.ts with `OOLITE_SRC` at the pinned tree.
- Five planted faults, each a scratch copy mounted read-only over one file; all were caught (T-30-01, two for T-30-02, T-30-17, T-30-09).
- Git checks over the range, merges split with `-m`. Scratch deleted, no tracked file changed.

## What the audit did not check

- The full suite, `verify`, `verify-full`, the browser specs and the production smoke (the orchestrator's `verify-full` at a51c3264 passed, 30-VERIFICATION.md).
- The acceptance and comparison runs were read from their SUMMARY records, not rerun.
- The codebase-memory tools were not available to the auditor, who used `rg` and file reads.

## Security Audit 2026-12-18

| Metric | Count |
|---|---|
| Threats found | 30 |
| Closed | 30 |
| Open | 0 |
