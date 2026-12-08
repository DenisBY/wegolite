---
phase: "25"
slug: "police-legal-status-bounty-and-rating"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-08"
---

# Phase 25 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Seeded from `25-RESEARCH.md` § Validation Architecture.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.1 (Node environment), fast-check 4.11.0, Playwright 1.65.1 |
| **Config file** | `vitest.config.ts` (projects `unit`, `guards`, `lint-probes`), `vitest.acceptance.config.ts`, `vitest.acceptance-collisions.config.ts`, the Playwright config |
| **Quick run command** | `docker compose run --rm test npx vitest run <file>` |
| **Full suite command** | `docker compose run --rm test` (on the remote machine); `docker compose run --rm verify-full` (remote, phase gate) |
| **Estimated runtime** | targeted file ~30-90 s; full unit suite about 10 minutes on the remote |

---

## Sampling Rate

- **After every task commit:** the targeted Vitest file(s), plus `docker compose run --rm typecheck` and `docker compose run --rm lint` (local)
- **After every plan wave:** the full `test` suite on the remote; the frozen 20-seed run when the wave touched `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`, and its collisions-on variant when it touched `src/sim/combat/**` or the collision and avoidance code
- **Before `/gsd-verify-work`:** `verify-full` on the remote green
- **Max feedback latency:** ~120 seconds for a targeted run

---

## Per-Task Verification Map

The planner and the executors fill in the tasks. Requirement-level map from the research:

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| LAW-04 | Credit matrix of Q7, both id orders, player dead or alive | unit, property | `docker compose run --rm test npx vitest run tests/sim/combat/kill-credit.test.ts` | ❌ W0 | ⬜ pending |
| LAW-04 | No consumer of the credit outside the list | guard | `docker compose run --rm test npx vitest run tests/guards/kill-credit-consumers.test.ts` | ✅ | ⬜ pending |
| LAW-08 | Rating word by tally at each threshold and one below; monotone | unit, property | `docker compose run --rm test npx vitest run tests/sim/law/rating.test.ts` | ❌ W0 | ⬜ pending |
| LAW-08 | Tally and status survive save and load | integration | `docker compose run --rm test npx vitest run tests/persistence` | ✅ | ⬜ pending |
| LAW-01 | Marks by cause; falls only by halving, fine and 4/5 | property | `docker compose run --rm test npx vitest run tests/sim/law/legal-status.property.test.ts` | ❌ W0 | ⬜ pending |
| LAW-01 | One-volley kill of a clean ship before a witness marks 7; without a witness 0; out of scanner range 0 | scenario through `stepSim` | `docker compose run --rm test npx vitest run tests/sim/combat/offence-broadcast.test.ts` | ❌ W0 | ⬜ pending |
| LAW-01 | Comms priority for bounties 0, 7 and 8 (the precedence) | replay | `docker compose run --rm test npx vitest run tests/sim/ai/priority/responses.replay.test.ts` | ✅ | ⬜ pending |
| LAW-01 | F5 word and number, docked and in flight | unit, e2e | `docker compose run --rm test npx vitest run tests/ui/station-status.test.ts` | ✅ | ⬜ pending |
| LAW-02 | Fine by government; short money; second docking in one system; not marked means not fined | unit | `docker compose run --rm test npx vitest run tests/sim/law/fine.test.ts` | ❌ W0 | ⬜ pending |
| LAW-02 | Halving and clearing at arrival, in the arrival save | integration | `docker compose run --rm test npx vitest run tests/sim/law/arrival.test.ts` | ❌ W0 | ⬜ pending |
| LAW-03 | Refusal order and texts; manual docking at status 255 succeeds | unit | `docker compose run --rm test npx vitest run tests/sim/dock-computer.test.ts` | ✅ | ⬜ pending |
| AI-05 | Police, defence and station trees equal the traces | replay | `docker compose run --rm test npx vitest run tests/sim/ai/priority/trees.replay.test.ts` | ✅ | ⬜ pending |
| AI-05 | Calm station: hit 1 launches none, hit 2 up to 4, hit 3 up to 8; defence cap 3; a death does not lower the count | scenario | `docker compose run --rm test npx vitest run tests/sim/world/station-responder.test.ts` | ❌ W0 | ⬜ pending |
| AI-04 | Hunter tree equals the traces; hunts a huntable offender | replay, scenario | as AI-05 | ✅ | ⬜ pending |
| AI-13 | Every reached function is ported or cut | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ✅ | ⬜ pending |
| LAW-07 | Penalty before `loadHold`; OR, not add; D-07 asks only when the number rises; both launch paths | unit, e2e | `docker compose run --rm test npx vitest run tests/app/launch-guard.test.ts` | ❌ W0 | ⬜ pending |
| QUAL-12 | 21 of 21 on the frozen run | acceptance, by hand on the remote | `docker compose run --rm test npm run test:acceptance` | ✅ | ⬜ pending |
| QUAL-12 | Equal world hash at 30, 60 and 144 Hz with police and launches | scenario | `docker compose run --rm test npx vitest run tests/sim/world/launch.test.ts` | ✅ | ⬜ pending |
| Flashers, D14 | Lit Vipers drawn; at most 80 calls | e2e on the remote | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/anarchy.spec.ts"` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] Harness host extensions and the new fixtures (police, hunter, defence, station): covers AI-04, AI-05, LAW-01
- [ ] `tests/sim/law/` (new directory) with the status, fine, rating and arrival files: covers LAW-01, LAW-02, LAW-08
- [ ] `tests/sim/combat/kill-credit.test.ts` and `offence-broadcast.test.ts`: covers LAW-04, LAW-01
- [ ] `tests/sim/world/station-responder.test.ts`: covers AI-05
- [ ] `tests/app/launch-guard.test.ts`: covers LAW-07
- [ ] Framework install: none needed

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| p95 frame time of a police fight with lights on | QUAL-12 | needs the remote machine's GPU | run the fight scene on the remote GPU Chromium and read the p95 (at most 16.7 ms) |
| HUD rows stay readable in a fight (bounty, status line, police comms) | LAW-04, LAW-01 | a judgement of legibility | UAT: fight beside police, read the message rows |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
