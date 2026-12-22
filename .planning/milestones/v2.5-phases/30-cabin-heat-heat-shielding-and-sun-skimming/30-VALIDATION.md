---
phase: "30"
slug: "cabin-heat-heat-shielding-and-sun-skimming"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-17"
---

# Phase 30 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. The source is `30-RESEARCH.md`, "Validation
> Architecture". The plans cut differently from its "Proposed cut into plans": eleven plans in eleven waves, so that
> each fits one executor, the indicator after the skim (30-05), and each cadence scenario in the plan whose rule it
> proves. The table below follows the plans.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with fast-check; Playwright (browsers baked into the image) |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <files of the task>` |
| **Full suite command** | `docker compose run --rm test`, on the remote test machine; `verify` (remote) for the HUD, hint, text and F3 plans |
| **Phase gate** | `verify-full` on the remote, `npm run test:oolite-src`, the three acceptance runs on the remote |

---

## Sampling Rate

- **After every task commit:** the targeted files of the task, `lint` and `typecheck`
- **After every plan wave:** the full suite on the remote; `verify` after 30-01 to 30-06 and 30-08, which all change `src/app/`, `src/render/` or `src/ui/`; the browser twins of each re-pinned hash after 30-01, 30-08 and 30-09
- **After the NPC heat and insulation (30-07 and 30-08, the last task of 30-08):** the 20-seed, collisions and traffic acceptance runs on the remote; they also cover 30-01 to 30-06
- **After the NPC route plan (30-09, as the first task of 30-10, before anything is built on the route):** the same three runs again and `tests/measure/oolite-comparison.measure.ts`
- **After the closing plan (30-11):** the new browser spec on the remote
- **Before `/gsd-verify-work`:** the phase gate above is green

---

## Per-Task Verification Map

"Wave 0" means that the task writes the test file before the code it tests. A task id is plan and task number. Every
plan also keeps `T-30-SC` (no installs).

| Task ID | Plan | Wave | Requirement | Threat Ref | Behaviour | Test type | Where | Exists | Status |
|---------|------|------|-------------|------------|-----------|-----------|-------|--------|--------|
| 30-01-T1 | 01 | 1 | DEATH-07 | T-30-01, T-30-03 | The cabin step gives the numbers measured in Oolite at 1.1 R; the gauge and the red alert follow it; nothing on the tick of a jump; the three player pins move with a measured cause | unit, twin | `tests/sim/combat/heat.test.ts`, `tests/sim/combat/step.test.ts`, `tests/app/session/tick-parity.test.ts` | Wave 0, extend | green |
| 30-01-T2 | 01 | 1 | DEATH-07 | T-30-01, T-30-02 | Held at 1.1 R through the real flight step until dead: alert, both shields equally, then energy, one `playerDestroyed`, no credit, no equipment loss; the source rule with no planet body, and a cabin above 256 carried through a jump | unit | `tests/sim/combat/heat-death.test.ts`, `tests/sim/combat/ledger.test.ts`, `tests/sim/combat/heat.test.ts` | Wave 0, extend | green |
| 30-01-T2 | 01 | 1 | DEATH-07 | T-30-02 | Two cause lines by place, and "Destroyed" where no hot body is near (D-04) | unit | `tests/ui/game-over.test.ts` | extend | green |
| 30-02-T1 | 02 | 2 | DEATH-08 | T-30-28 | A dive at 350 m/s burns, at 50 m/s does not; no friction above 4,950 m, the edge itself pinned in float32; a ship that pulled up out of the air still names the planet | unit | `tests/sim/combat/heat-death.test.ts`, `tests/sim/combat/heat.test.ts` | extend | green |
| 30-02-T1 | 02 | 2 | DEATH-07 | T-30-04 | A continued docked session hashes like its reload (partial fuel unit and air factor reset) | unit | `tests/sim/combat/state.test.ts` | extend | green |
| 30-02-T2 | 02 | 2 | DEATH-07, DEATH-08, QUAL-16 | T-30-01, T-30-28 | Total on malformed input, equal to a float32 reference, no clamp at 60 for the player; equal hash at 30, 60 and 144 Hz for a burn in the air | property, cadence | `tests/sim/combat/heat.property.test.ts`, `tests/sim/heat-cadence.test.ts` | Wave 0 | green |
| 30-03-T1 | 03 | 3 | CBT-13 | T-30-06 | F3 lists the shield, with every pinned list in the same commit; buying it gives insulation 2 to all three heat terms | unit, scenario, browser | `tests/sim/player/outfitting.test.ts`, `tests/ui/station-outfitting.test.ts`, `tests/app/session/step-options.test.ts`, `tests/app/session/heat-shield.scenario.test.ts`, `tests/e2e/station.spec.ts` | extend, Wave 0 | green |
| 30-03-T2 | 03 | 3 | CBT-13 | T-30-05, T-30-06 | Price, tech level, sale and repair; a damaged shield gives insulation 1 within one step | unit, scenario | `tests/ui/station-outfitting.test.ts`, `tests/app/session/heat-shield.scenario.test.ts` | extend | green |
| 30-04-T1 | 04 | 4 | DEATH-05 | T-30-08, T-30-09 | Zone edge, rate, full tank, damaged scoop, speed 0, one event per whole tenth; skimmed fuel allows a jump that was refused | unit, scenario | `tests/sim/combat/heat.test.ts`, `tests/app/session/event-router-heat.test.ts`, `tests/app/session/sun-skim.scenario.test.ts` | Wave 0 | green |
| 30-04-T2 | 04 | 4 | DEATH-05, QUAL-16 | T-30-08, T-30-10 | The accumulator ends between 0 and 1, both included; live play equals the Node replay; equal hash and equal fuel at 30, 60 and 144 Hz for a skim | property, cadence | `tests/sim/combat/heat.property.test.ts`, `tests/sim/heat-cadence.test.ts` | extend | green |
| 30-05-T1 | 05 | 5 | DEATH-05 | T-30-11, T-30-12, T-30-13 | The indicator: four states, active wins over a full hold, pulse by game time, active for a towed pod; the HUD set counts twelve; the new probe key stands in the shape fixture | unit, browser | `tests/hud/scoop-status.test.ts`, `tests/ui/hud-model.test.ts`, `tests/e2e/hud.spec.ts`, `tests/e2e/probe-shape.spec.ts` | Wave 0, extend | green |
| 30-05-T2 | 05 | 5 | DEATH-05 | T-30-12 | `sustain` keeps a row alive and a countdown never writes over it; the skim text stays for the whole skim and goes within a second; text and indicator agree at speed 0 | unit | `tests/hud/messages.test.ts`, `tests/app/session/render-driver.test.ts` | extend | green |
| 30-06-T1 | 06 | 6 | DEATH-07 | T-30-15, T-30-16 | The warning: at half of the gauge, once per approach, not for laser heat, armed again below 120 and after docking, readable for 4 s beside the skim text and a running jump countdown; the colours of the CT bar | unit | `tests/app/heat-warning.test.ts`, `tests/app/session/render-driver.test.ts`, `tests/hud/cabin-temp-bar.test.ts` | Wave 0, extend | green |
| 30-06-T2 | 06 | 6 | QUAL-15, DEATH-07 | T-30-14 | Three hint texts; no ALT hint at the sun (D-08) | unit | `tests/app/hints.test.ts`, `tests/sim/combat/alert.test.ts` | extend | green |
| 30-07-T1 | 07 | 7 | AI-16 | T-30-17, T-30-18 | NPC clamp at exactly 60; burns without credit; no air; no pin moves | unit | `tests/sim/combat/npc-heat.test.ts`, `tests/sim/combat/ledger.test.ts`, `tests/sim/world/v6-cadence.test.ts` | Wave 0, extend | green |
| 30-07-T2 | 07 | 7 | AI-16, QUAL-16 | T-30-18 | Lasers stop at 256; skims from an accumulator of 1.0 and leaves it between 0 and 1; total on malformed input; equal hash at 30, 60 and 144 Hz; no pin moves | unit, property, cadence | `tests/sim/combat/npc-heat.test.ts`, `tests/sim/combat/heat.property.test.ts`, `tests/sim/world/npc-heat-cadence.test.ts` | Wave 0, extend | green |
| 30-08-T1 | 08 | 8 | AI-16 | T-30-19, T-30-20 | Courier 6, sun-skimmer 1000 / top speed + 1, escorts 1; the new draw shifts no other ship; nine pins move with one cause | unit, twin | `tests/sim/world/population/insulation.test.ts`, `tests/sim/world/population/traders.oracle.test.ts`, `tests/app/session/repop-session.test.ts` | Wave 0, extend | green |
| 30-08-T2 | 08 | 8 | AI-16, QUAL-16 | T-30-21 | The three acceptance runs pass their frozen thresholds | by hand, remote | `npm run test:acceptance`, `:collisions`, `:traffic` | exists | green |
| 30-09-T1 | 09 | 9 | AI-16 | T-30-23, T-30-29 | First the two new view members, alone and without behaviour; then in the named scenario a courier turns to the sun and arrives cool enough; the condition at its bounds; five pins move with one cause | scenario, unit, twin | `tests/sim/world/view.test.ts`, `tests/sim/npc/sun-skim.scenario.test.ts`, `tests/sim/ai/priority/`, `tests/app/session/tick-parity.test.ts` | Wave 0, extend | green |
| 30-09-T2 | 09 | 9 | AI-16 | T-30-23, T-30-24 | It skims across, fills up and jumps; one draw of its own stream; no other ship's fuel or draws move; the cut E-321 is closed | scenario, unit, property | `tests/sim/npc/sun-skim.scenario.test.ts`, `tests/sim/ai/priority/`, `tests/guards/ai-reachability.test.ts` | extend | green |
| 30-10-T1 | 10 | 10 | AI-16, QUAL-16 | T-30-25 | The three acceptance runs again; the courier rows of the Oolite comparison agree | by hand, remote | `npm run test:acceptance`, `:collisions`, `:traffic`, `tests/measure/oolite-comparison.measure.ts` | exists | green |
| 30-10-T2 | 10 | 10 | AI-16, QUAL-16 | T-30-22 | Destinations and responses equal Oolite's recorded answers; a courier's escorts burn with nobody credited; equal hash at two step patterns | replay, scenario | `tests/sim/ai/priority/trees.replay.test.ts`, `tests/sim/ai/priority/conditions-route.replay.test.ts`, `tests/sim/ai/priority/configurations.replay.test.ts`, `tests/oracles/ai/fixtures/trader/sun-skim.json`, `tests/sim/npc/sun-skim.scenario.test.ts` | Wave 0, extend | green |
| 30-11-T1 | 11 | 11 | DEATH-05, DEATH-07, DEATH-08, QUAL-15 | T-30-26 | Gauge, warning, red alert, the death by heat, the skim with its indicator and text, and the dive, in the browser bundle | browser | `tests/e2e/cabin-heat.spec.ts` | Wave 0 | green |
| 30-11-T2 | 11 | 11 | all | T-30-27 | The records agree with the code, the list of re-pins once per cause included; the three looks below | contract, by eye | `tests/contract/fidelity.test.ts`, `tests/guards/` | exists | green |

---

## Wave 0 Requirements

No framework to install. The files marked "Wave 0" above are written by the task that needs them.

- [x] The remote test image is rebuilt and its `node_modules` volume dropped before the first remote run of the phase (30-01, Task 1): it dates from 7 December with Vitest 5.1.1, while the lockfile asks for 5.1.2. Done: every remote run of the phase shows `RUN v5.1.2` (30-01-SUMMARY.md)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions | Result (2026-12-18) |
|----------|-------------|------------|-------------------|--------------------|
| The planet below 5 km has no holes, flicker or hard jump, and speed can be judged | DEATH-08 | a matter of how a picture looks | `30-RESEARCH.md` section 7: Lave, Standard and High, at 40, 10, 5, 2, 1 and 0.3 km, done by the main agent in the remote browser | Done at the default graphics setting only (Standard and High not compared): no holes, triangle edges or flicker, no jump at the 500 m shell; the ALT hint showed. Below about 5 km the surface has no visible detail, so speed is judged only from the dust and the ALT bar: an owner question (D-16), not a gap |
| The scoop indicator reads well beside the scanner | DEATH-05 | its place is calculated, not seen | same session: no scoop, ready, towing a pod, skimming, hold full | Ready (3 sun radii) and active (1.10 and 1.02 radii) seen and readable; towing a pod and hold full not seen (unit tests in `tests/hud/scoop-status.test.ts` cover them) |
| The warning and the skim text are readable together | DEATH-07, DEATH-05 | readability in a real picture | same session, during a skim at Lave | Done at 1.02 radii: both lines readable over the sun, CT bar yellow |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** 2026-12-18, by the orchestrator: every file of the map was found in the tree, and all of them ran in `verify-full` at `a51c3264` (exit 0: 18,476 unit, 348 second-project and 228 Chromium tests, the production smoke and the seam specs); `npm run test:oolite-src` passed at the same commit (1,621). The acceptance rows are green by their runs in plans 30-08 and 30-10 (21 passed each; the comparison 72). The looks are recorded above and in `30-VERIFICATION.md`.

## Validation Audit 2026-12-18

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
