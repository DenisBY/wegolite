---
phase: "30"
slug: "cabin-heat-heat-shielding-and-sun-skimming"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-17"
---

# Phase 30 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. The source is `30-RESEARCH.md`, "Validation
> Architecture"; the plan numbers follow its "Proposed cut into plans" and are corrected here if the planner cuts
> differently.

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
- **After every plan wave:** the full suite on the remote; `verify` after 30-01 to 30-05
- **After the NPC heat plan:** the 20-seed, collisions and traffic acceptance runs on the remote
- **After the NPC route plan:** the traffic run again, the sun scenario, and `tests/measure/oolite-comparison.measure.ts`
- **Before `/gsd-verify-work`:** the phase gate above is green

---

## Per-Task Verification Map

"Wave 0" means that the task writes the test file before the code it tests. Task ids and threat references are filled
in from the plans.

| Plan | Wave | Requirement | Behaviour | Test type | Where | Exists | Status |
|------|------|-------------|-----------|-----------|-------|--------|--------|
| 01 | 1 | DEATH-07 | Both temperature steps equal a float32 reference at the numbers measured in Oolite (RESEARCH 1.5); total on malformed input; no clamp at 60 for the player | unit, property | `tests/sim/combat/heat.test.ts`, `tests/sim/combat/heat.property.test.ts` | Wave 0 | pending |
| 01 | 1 | DEATH-07 | Held at 1.1 R through the real flight step until dead: alert, both shields equally, then energy, one `playerDestroyed`, no credit, no equipment loss | unit | `tests/sim/combat/heat-death.test.ts` | Wave 0 | pending |
| 01 | 1 | DEATH-08 | A dive at 350 m/s burns, at 50 m/s does not; nothing above 4950 m; an NPC feels no air | unit | `tests/sim/combat/heat-death.test.ts` | Wave 0 | pending |
| 01 | 1 | DEATH-07 | A continued docked session hashes like its reload (partial fuel unit and air factor reset) | unit | `tests/sim/combat/state.test.ts` | extend | pending |
| 01 | 1 | DEATH-07 | Two cause lines by place (D-04) | unit | `tests/ui/game-over.test.ts` | extend | pending |
| 02 | 1 | DEATH-05 | The indicator: four states, active wins over a full hold, pulse by game time, active for a towed pod | unit | `tests/ui/hud-model.test.ts`, `tests/hud/scoop-indicator.test.ts` | extend, Wave 0 | pending |
| 02 | 1 | DEATH-05, DEATH-07 | `sustain` keeps a row alive and a countdown never writes over it; without sustained rows a countdown behaves as before | unit | `tests/hud/messages.test.ts` | extend | pending |
| 03 | 2 | CBT-13 | Price, tech level, sale, repair; a damaged shield gives insulation 1 within one step; all three heat terms are divided | unit | `tests/sim/player/outfitting.test.ts`, `tests/app/session/step-options.test.ts` | extend | pending |
| 04 | 3 | DEATH-05 | Zone edge, rate, full tank, damaged scoop, speed 0, one event per whole tenth | unit | `tests/sim/combat/sun-skim.test.ts` | Wave 0 | pending |
| 04 | 3 | DEATH-05 | Live play equals the Node replay; skimmed fuel allows a jump that was refused | unit | `tests/app/session/flight-start-parity.test.ts`, `tests/sim/hyperspace.test.ts` | extend | pending |
| 05 | 4 | DEATH-07 | The warning: at half of the gauge, once per approach, not for laser heat, armed again below 120 and after docking, readable for 4 s beside the skim text and a running jump countdown | unit | `tests/app/session/heat-warning.test.ts`, `tests/hud/messages.test.ts` | Wave 0, extend | pending |
| 05 | 4 | DEATH-05 | The skim text stays for the whole skim and goes within a second; text and indicator agree at speed 0 | unit | `tests/hud/messages.test.ts`, `tests/ui/hud-model.test.ts` | extend | pending |
| 05 | 4 | QUAL-15, DEATH-07 | Three hint texts; no ALT hint at the sun (D-08) | unit | `tests/app/hints.test.ts` | extend | pending |
| 06 | 4 | AI-16 | NPC clamp at exactly 60; burns without credit; skims from an accumulator of 1.0; lasers stop at 256 | unit | `tests/sim/combat/npc-heat.test.ts` | Wave 0 | pending |
| 06 | 4 | AI-16 | Courier 6, sun-skimmer 4.333, escorts 1; the new draw shifts no other ship | unit | `tests/sim/world/population/traders.oracle.test.ts` | extend | pending |
| 06 | 4 | AI-16, QUAL-16 | The three acceptance runs pass their frozen thresholds | by hand, remote | `npm run test:acceptance`, `:collisions`, `:traffic` | exists | pending |
| 07 | 5 | AI-16 | Both conditions and both destinations equal Oolite's recorded answers; one draw per `SunskimEnd`, from the ship's own stream | replay, property | `tests/sim/ai/priority/` | extend | pending |
| 07 | 5 | AI-16 | In the named scenario a courier arrives, fills up and jumps; its escorts burn with nobody credited; no other ship's draws move | scenario | `tests/sim/npc/sun-skim.scenario.test.ts` | Wave 0 | pending |
| 07 | 5 | AI-16, QUAL-16 | The traffic run again; the courier rows of the Oolite comparison agree | by hand, remote | `npm run test:acceptance:traffic`, `tests/measure/oolite-comparison.measure.ts` | exists | pending |
| 08 | 6 | all, QUAL-16 | Equal hash at 30, 60 and 144 Hz, for a skim and an atmospheric burn | cadence | `tests/sim/heat-cadence.test.ts` | Wave 0 | pending |
| 08 | 6 | all | Gauge, red alert, sale and indicator in the browser; the HUD set counts twelve | browser | one new smoke spec, `tests/e2e/hud.spec.ts` | Wave 0, extend | pending |

---

## Wave 0 Requirements

No framework to install. The files marked "Wave 0" above are written by the task that needs them.

- [ ] The remote test image is rebuilt and its `node_modules` volume dropped before the first remote run of the phase: it dates from 7 December with Vitest 5.1.1, while the lockfile asks for 5.1.2

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The planet below 5 km has no holes, flicker or hard jump, and speed can be judged | DEATH-08 | a matter of how a picture looks | `30-RESEARCH.md` section 7: Lave, Standard and High, at 40, 10, 5, 2, 1 and 0.3 km, done by the main agent in the remote browser |
| The scoop indicator reads well beside the scanner | DEATH-05 | its place is calculated, not seen | same session: no scoop, ready, towing a pod, skimming, hold full |
| The warning and the skim text are readable together | DEATH-07, DEATH-05 | readability in a real picture | same session, during a skim at Lave |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
