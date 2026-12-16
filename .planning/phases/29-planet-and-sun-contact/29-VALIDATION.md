---
phase: "29"
slug: "planet-and-sun-contact"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-16"
---

# Phase 29 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. The source is `29-RESEARCH.md`, "Validation
> Architecture"; the per-task map follows the plans 29-01 to 29-03.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest with fast-check; Playwright (browsers baked into the image) |
| **Config file** | `vitest.config.ts`, `playwright.config.ts` |
| **Quick run command** | `docker compose run --rm test npx vitest run <files of the task>` |
| **Full suite command** | `docker compose run --rm test`, on the remote test machine; `verify` for the game-over text and the wreck signal |
| **Phase gate** | `verify-full` on the remote, `npm run test:oolite-src`, the three acceptance runs on the remote |

---

## Sampling Rate

- **After every task commit:** the targeted files of the task, `lint` and `typecheck`
- **After every plan wave:** the full suite on the remote
- **Before `/gsd-verify-work`:** the phase gate above is green

---

## Per-Task Verification Map

The task id is `29-<plan>-<task>`. "Wave 0" means that the task writes the test file before the code it tests.

| Task | Plan | Wave | Requirement | Threat ref | Behaviour | Test type | Where | Exists | Status |
|------|------|------|-------------|------------|-----------|-----------|-------|--------|--------|
| 29-01-01 | 01 | 1 | DEATH-03 | T-29-01 | Strictly inside `(r1 + r2)^2` kills, exactly at it does not, for the planet and the sun | unit | `tests/sim/combat/stellar.test.ts` | Wave 0 | green |
| 29-01-01 | 01 | 1 | DEATH-03 | T-29-02, T-29-03 | Full shields and full energy still die on that tick; one death event; no bounce; tally, credits and legal status unchanged | unit | same | Wave 0 | green |
| 29-01-01 | 01 | 1 | DEATH-03 | T-29-01 | The player dies with no world and with collisions off; a jump that completes on that tick wins (D-17); a push by a collision does not undo a contact (D-18) | unit | same | Wave 0 | green |
| 29-01-01 | 01 | 1 | DEATH-03 | T-29-01 | The ledger collects a ship and a pod once with no credit, and skips a wreck, a missing id and an unstepped world | unit | `tests/sim/combat/ledger.test.ts` | extend | green |
| 29-01-01 | 01 | 1 | DEATH-03 | T-29-04 | Both cause lines (D-03), from the sim step to the overlay; every damage kind has a text | unit and types | `tests/ui/game-over.test.ts`, `tests/app/session/death-flow.test.ts` | extend | green |
| 29-01-01 | 01 | 1 | DEATH-03 | T-29-02 | One death producer; the tripwire still guards heat (D-14) | guard | `tests/guards/player-death-producer.test.ts` (unchanged), `tests/guards/v25-seams-tripwire.test.ts` (narrowed) | exists | green |
| 29-01-02 | 01 | 1 | DEATH-03 | T-29-04 | The station is named with traffic off, for all three kinds (D-04) | unit | `tests/app/session/death-flow.test.ts` | extend | green |
| 29-02-01 | 02 | 2 | DEATH-03 | T-29-06 | An NPC ship and a pod die with nobody credited; tally, bounty and legal status unchanged | unit | `tests/sim/combat/stellar.test.ts` | extend | green |
| 29-02-01 | 02 | 2 | DEATH-03 | T-29-07 | A lander lands on the pole facing the witchpoint, the far side and the equator (D-01) | scenario | `tests/sim/ai/scenarios/departures.scenario.test.ts` | extend | green |
| 29-02-01 | 02 | 2 | DEATH-03 | T-29-07 | In `AVOID_COLLISION` a ship dies at the planet unless its landing is saved and it has an AI; at the sun a lander dies; a follower dies (D-01, D-01a, D-02) | unit | `tests/sim/combat/stellar.test.ts` | extend | green |
| 29-02-01 | 02 | 2 | DEATH-03 | - | A wreck and a pod in tow pass through (D-11) | unit | same | extend | green |
| 29-02-01 | 02 | 2 | DEATH-03 | T-29-08 | Every catalogue hull clears the 250 m launch | content | same | extend | green |
| 29-02-02 | 02 | 2 | DEATH-03 | T-29-05 | Total on malformed input, independent of order | property | `tests/sim/combat/stellar.property.test.ts` | Wave 0 | green |
| 29-02-02 | 02 | 2 | DEATH-03 | T-29-05 | The kill path's boundary invariant holds with the planet inside a random fight | property | `tests/sim/combat/kill.property.test.ts` | extend | green |
| 29-02-02 | 02 | 2 | DEATH-03 | T-29-08 | No arrival and no launch pose of any system is in reach of a body | sweep | `tests/sim/world/buoy-clearance.test.ts` | extend | green |
| 29-02-02 | 02 | 2 | DEATH-03, QUAL-16 | - | Equal hash and death steps at 30, 60 and 144 Hz with contact deaths | cadence | `tests/sim/world/stellar-cadence.test.ts` | Wave 0 | green |
| 29-03-01 | 03 | 3 | QUAL-14 | T-29-10, T-29-11 | A burnt-out wreck of each model emits one explosion signal and no `shipDestroyed`; a pod emits neither | unit | `tests/sim/world/kill.test.ts`, `tests/sim/world/heat-death-blast.test.ts` | extend | green |
| 29-03-01 | 03 | 3 | QUAL-14 | T-29-09 | The router adds the wreckage cloud with no flash, from a wreck stepped to its burn-out | unit | `tests/app/session/event-router-wreck.test.ts` | Wave 0 | green |
| 29-03-02 | 03 | 3 | WORLD-30 | T-29-12 | A dead buoy is skipped, a moved one counts where it is, an untouched one gives the same number as before | unit | `tests/sim/torus.test.ts` | extend | green |
| 29-03-02 | 03 | 3 | WORLD-30 | T-29-12 | The dust effect reads the live buoys | unit | `tests/app/session/render-driver.test.ts` | extend | green |
| 29-03-03 | 03 | 3 | — | — | Comment-only corrections; no behaviour changes | lint, types, guards | `tests/guards`, `tests/contract/fidelity.test.ts` | unchanged | green |
| 29-03-04 | 03 | 3 | QUAL-16 | T-29-13 | The three acceptance runs pass their frozen thresholds | by hand, remote | `npm run test:acceptance`, `:collisions`, `:traffic` | exists | green |
| 29-03-04 | 03 | 3 | DEATH-03 | T-29-07 | Real pirates that go home are counted, landed against destroyed (a reading, not a gate) | by hand, remote | `tests/measure/soak.measure.ts`, with a class for these contacts since `8a487327` | exists | read: 13 landed, 0 destroyed; exit 1 on the known `d28OutsideShape` alone |

---

## Wave 0 Requirements

- [x] `tests/sim/combat/stellar.test.ts` (29-01-01)
- [x] `tests/sim/combat/stellar.property.test.ts` and `tests/sim/world/stellar-cadence.test.ts` (29-02-02)
- [x] `tests/app/session/event-router-wreck.test.ts`, the router test for the wreck's explosion signal (29-03-01)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The game-over lines are readable from inside the planet and inside the sun | DEATH-03 | A judgement by eye on a real GPU | Fly into each body in the remote browser, look at the death screen and record the result in text (PROJECT.md: no screenshot evidence) |
| The wreck's cloud reads as a second, slower explosion without a flash | QUAL-14 | A judgement by eye on a real GPU | With NPC traffic on, destroy a ship in the remote browser and watch the place for about five seconds |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** 2026-12-16, by the orchestrator: every row's test was found in the tree, and all of them ran in `verify-full` at `92a9694c` (exit 0). The manual checks are in `29-DEEP-VERIFY.md`; the readings are in the addendum of `29-03-SUMMARY.md`.
