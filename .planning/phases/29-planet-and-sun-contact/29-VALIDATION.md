---
phase: "29"
slug: "planet-and-sun-contact"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-16"
---

# Phase 29 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. The source is `29-RESEARCH.md`, "Validation
> Architecture"; the per-task map is filled once the plans exist.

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

| Requirement | Behaviour | Test type | Where | Exists |
|-------------|-----------|-----------|-------|--------|
| DEATH-03 | Strictly inside `(r1 + r2)^2` kills, exactly at it does not, for the planet and the sun | unit | `tests/sim/combat/stellar.test.ts` | Wave 0 |
| DEATH-03 | Full shields and full energy still die on that tick; one death event; no bounce | unit | same | Wave 0 |
| DEATH-03 | The player dies with no world, on an unstepped world, and with collisions off | unit | same | Wave 0 |
| DEATH-03 | An NPC ship and a pod die with nobody credited; tally, bounty and legal status unchanged | unit | same | Wave 0 |
| DEATH-03 | A lander goes from 40 m to `"landed"` on the pole facing the witchpoint, the far side and the equator; in `AVOID_COLLISION` it dies; at the sun it dies (D-01) | unit | same | Wave 0 |
| DEATH-03 | A wreck and a pod in tow pass through | unit | same | Wave 0 |
| DEATH-03 | Every catalogue hull clears the 250 m launch | content | the repopulation places test | extend |
| DEATH-03 | Total on malformed input, independent of order | property | `tests/sim/combat/stellar.property.test.ts` | Wave 0 |
| DEATH-03, QUAL-16 | Equal hash at 30, 60 and 144 Hz with a contact death | cadence | the existing cadence test | extend |
| DEATH-03 | Both cause lines (D-03); every damage kind has a text | unit and types | `tests/ui/game-over.test.ts`, `tests/app/session/death-flow.test.ts` | extend |
| DEATH-03 | The station is named with traffic off, for all three kinds (D-04) | unit | `tests/ui/game-over.test.ts` or the station install test | extend |
| DEATH-03 | One death producer | guard | `tests/guards/player-death-producer.test.ts` | unchanged |
| QUAL-14 | A burnt-out wreck of each model emits one explosion signal and no `shipDestroyed`; a pod emits neither | unit | `tests/sim/world/kill.test.ts` | extend |
| QUAL-14 | The router adds the wreckage cloud with no flash | unit | a router test beside `tests/app/session/event-router-*.test.ts` | Wave 0 |
| WORLD-30 | A dead buoy is skipped, a moved one counts where it is, an untouched one gives the same number as before | unit | `tests/sim/torus.test.ts` | extend |
| WORLD-30 | The dust effect reads the live buoys | unit | `tests/app/session/render-driver.test.ts` | extend |
| QUAL-16 | The three acceptance runs pass their frozen thresholds | by hand, remote | `npm run test:acceptance`, `:collisions`, `:traffic` | exists |

---

## Wave 0 Requirements

- [ ] `tests/sim/combat/stellar.test.ts` and `tests/sim/combat/stellar.property.test.ts`
- [ ] one router test for the wreck's explosion signal

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The game-over lines are readable from inside the planet and inside the sun | DEATH-03 | A judgement by eye on a real GPU | Fly into each body in the remote browser, look at the death screen, keep a screenshot |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
