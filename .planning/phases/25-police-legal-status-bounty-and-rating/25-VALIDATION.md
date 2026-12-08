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

One row per task of the final plans. The command of a row is the `<automated>` line of that task; "remote" runs go through `~/.claude/scripts/wegolite-remote-run.sh`. Threats without a task of their own are covered by the plan's threat table.

| Task | Wave | Requirements of the plan | Threats | Behavior | Runs | Test file exists | Status |
|------|------|--------------------------|---------|----------|------|------------------|--------|
| 25-01-01 | 1 | LAW-04, LAW-08 | T-25-01, T-25-03 | A pirate the player shoots down pays its bounty, counts as a kill and shows Oolite's line | Vitest, assets | ❌ created here: `tests/app/session/event-router-bounty.test.ts` | ⬜ pending |
| 25-01-02 | 1 | LAW-04, LAW-08 | T-25-02 | The credit matrix, one test per case | Vitest | ❌ created here: `tests/sim/combat/kill-credit.test.ts`, `tests/sim/law/bounty.test.ts` | ⬜ pending |
| 25-01-03 | 1 | LAW-04, LAW-08 | T-25-02 | The kill module's header, the determinism pins and the remote gates | Vitest, full suite (remote), verify (remote), acceptance (remote) | ✅ | ⬜ pending |
| 25-02-01 | 1 | LAW-01, AI-05 | - | One session logs what setBounty stores for fractional values | Oolite session | ✅ | ⬜ pending |
| 25-02-02 | 1 | LAW-01, AI-05 | T-25-04 | The same session hits a calm station three times and counts the launches | Oolite session | ✅ | ⬜ pending |
| 25-03-01 | 2 | LAW-01, LAW-02 | T-25-07, T-25-08 | A ship that thinks in stepSim reads the player's status, and the arrival halves it | Vitest, FIDELITY | ❌ created here: `tests/sim/law/player-law-view.test.ts`, `tests/sim/law/arrival.test.ts` | ⬜ pending |
| 25-03-02 | 2 | LAW-01, LAW-02 | T-25-06 | The closed law writes on ShipControl | Vitest | ✅ | ⬜ pending |
| 25-03-03 | 2 | LAW-01, LAW-02 | - | The property of three falls, the save proof and the corrected roadmap sentence | Vitest, full suite (remote), acceptance (remote) | ❌ created here: `tests/sim/law/legal-status.property.test.ts` | ⬜ pending |
| 25-04-01 | 2 | AI-04, AI-05 | T-25-09, T-25-10 | One police trace, "an offence by the player is seen", with a header-only change of the old fixtures | Vitest | ✅ | ⬜ pending |
| 25-04-02 | 2 | AI-04, AI-05 | - | The police scenarios | Vitest | ✅ | ⬜ pending |
| 25-04-03 | 2 | AI-04, AI-05 | - | The hunter and defence-ship scenarios | Vitest, full suite (remote) | ✅ | ⬜ pending |
| 25-05-01 | 3 | LAW-01, LAW-08 | T-25-13 | A mark in flight prints "Legal status: Offender" once, and F5 shows "Offender (7)" | Vitest, FIDELITY | ❌ created here: `tests/app/session/legal-status-line.test.ts` | ⬜ pending |
| 25-05-02 | 3 | LAW-01, LAW-08 | - | The line after a launch and an arrival, and silence after a Load | Vitest | ✅ | ⬜ pending |
| 25-05-03 | 3 | LAW-01, LAW-08 | - | The combat rating on F5 and at the game over, and the browser check | Vitest, full suite (remote), browser (remote), verify (remote) | ❌ created here: `tests/sim/law/rating.test.ts` | ⬜ pending |
| 25-06-01 | 3 | AI-05 | T-25-15 | One station trace, "an offence near the station raises the alert and launches a defender" | Vitest | ✅ | ⬜ pending |
| 25-06-02 | 3 | AI-05 | - | The station scenarios and the order question | Vitest, full suite (remote) | ✅ | ⬜ pending |
| 25-07-01 | 4 | AI-04, AI-05 | T-25-17 | The fine path replayed end to end: scan for a fineable offender, mark it, lamps off | Vitest | ❌ created here: `tests/sim/ai/priority/law.replay.test.ts` | ⬜ pending |
| 25-07-02 | 4 | AI-04, AI-05 | - | The scans, the distress response and the attack opening | Vitest | ✅ | ⬜ pending |
| 25-07-03 | 4 | AI-04, AI-05 | T-25-18 | The home station, the group's escort offer, the witchpoint patrol and the hunting template | Vitest, full suite (remote), acceptance (remote) | ✅ | ⬜ pending |
| 25-08-01 | 4 | LAW-02 | T-25-21, T-25-22 | A marked player docks, pays, and the save holds the paid state | Vitest, FIDELITY | ❌ created here: `tests/sim/law/fine.test.ts`, `tests/app/session/dock-fine.test.ts` | ⬜ pending |
| 25-08-02 | 4 | LAW-02 | T-25-20 | The report block on docked Home | Vitest, assets, full suite (remote), verify (remote) | ✅ | ⬜ pending |
| 25-09-01 | 5 | LAW-01, AI-05 | - | The offence handler, replayed and pinned | Vitest, FIDELITY | ✅ | ⬜ pending |
| 25-09-02 | 5 | LAW-01, AI-05 | - | Attacked police, the helper's reduction, the distress mark and the patrol report | Vitest, FIDELITY, full suite (remote) | ✅ | ⬜ pending |
| 25-10-01 | 6 | AI-04, AI-05 | - | The space-lane police tree replays every recorded police walk it can meet | Vitest, FIDELITY | ✅ | ⬜ pending |
| 25-10-02 | 6 | AI-04, AI-05 | - | The hunter and defence-ship trees | Vitest | ✅ | ⬜ pending |
| 25-10-03 | 6 | AI-04, AI-05 | - | Wingmen are accepted, an offender's escort shares its status, and a patrol flies in a stepped world | Vitest, FIDELITY, full suite (remote), acceptance (remote) | ❌ created here: `tests/sim/ai/scenarios/law-patrol.scenario.test.ts` | ⬜ pending |
| 25-11-01 | 7 | LAW-01 | - | The player shoots a clean trader near a police ship and is an Offender in the same tick | Vitest, FIDELITY | ❌ created here: `tests/sim/combat/offence-broadcast.test.ts` | ⬜ pending |
| 25-11-02 | 7 | LAW-01 | - | The rest of the rules: classes, owners, ranges, deaths, faults and order | Vitest, full suite (remote), acceptance (remote) | ✅ | ⬜ pending |
| 25-12-01 | 8 | AI-05 | T-25-32 | The station patrol's group has the station as its leader, from the populator to the AI's view | Vitest, FIDELITY | ✅ | ⬜ pending |
| 25-12-02 | 8 | AI-05 | T-25-30 | The four optional fields of the station record | Vitest | ❌ created here: `tests/sim/world/station-law-record.test.ts` | ⬜ pending |
| 25-12-03 | 8 | AI-05 | - | The threat of the station and the buoys | Vitest, FIDELITY, full suite (remote), browser (remote), acceptance (remote) | ✅ | ⬜ pending |
| 25-13-01 | 9 | AI-05, LAW-01 | T-25-33 | The player hits the station: Fugitive, red alert, a target and a decision to launch | Vitest, FIDELITY | ❌ created here: `tests/sim/world/station-responder.test.ts` | ⬜ pending |
| 25-13-02 | 9 | AI-05, LAW-01 | T-25-35 | Offences, distress calls, help requests and the decay, held to the traces; a hostile station makes the alert red (K8) | Vitest, FIDELITY | ✅ | ⬜ pending |
| 25-13-03 | 9 | AI-05, LAW-01 | T-25-36 | Close the manifest, record D-01 and D-02, correct the planning texts | Vitest, FIDELITY, verify (remote), acceptance (remote) | ❌ created here: `tests/guards/station-patrol-tripwire.test.ts` | ⬜ pending |
| 25-14-01 | 10 | AI-05 | - | A launch under way is known to everyone: the player's launch blocks the slot, and a launching ship reads as launching | Vitest | ✅ | ⬜ pending |
| 25-14-02 | 10 | AI-05 | T-25-37, T-25-39 | Both launch rules, the queue and the release | Vitest, FIDELITY | ❌ created here: `tests/sim/world/station-launch.test.ts` | ⬜ pending |
| 25-14-03 | 10 | AI-05 | - | The counter falls at a docking, the dockings are aborted, and the gates | Vitest, FIDELITY, browser (remote), verify (remote), acceptance (remote) | ✅ | ⬜ pending |
| 25-15-01 | 11 | AI-04, AI-05 | T-25-41 | A populated system's patrol hunts a fugitive player | Vitest | ❌ created here: `tests/sim/world/population/law-spawn.test.ts` | ⬜ pending |
| 25-15-02 | 11 | AI-04, AI-05 | T-25-41 | Hunters in an anarchy, the pilot term, the cadences and the re-pinned twins | Vitest, FIDELITY, browser (remote) | ✅ | ⬜ pending |
| 25-15-03 | 11 | AI-04, AI-05 | T-25-40 | The acceptance runs, the soak and the record | Vitest, browser (remote), verify (remote), acceptance (remote) | ✅ | ⬜ pending |
| 25-16-01 | 12 | LAW-03, LAW-02, LAW-01, AI-05 | T-25-45 | A Fugitive presses Shift+C and is refused, from the key to the message; every refusal rule | Vitest, FIDELITY, browser (remote) | ❌ created here: `tests/sim/law/dock-check.test.ts`, `tests/e2e/law-docking.spec.ts` | ⬜ pending |
| 25-16-02 | 12 | LAW-03, LAW-02, LAW-01, AI-05 | - | The fine roll, and the fined docking seen in the browser; two session cases: a patrol's mark is charged at a manual docking and saved, a seen offence makes an Offender with the HUD line | Vitest, FIDELITY, browser (remote) | ✅ | ⬜ pending |
| 25-16-03 | 12 | LAW-03, LAW-02, LAW-01, AI-05 | - | A ship that fights the player shows as hostile on the scanner, and hostile police flash | Vitest, FIDELITY, verify (remote), acceptance (remote) | ✅ | ⬜ pending |
| 25-17-01 | 13 | AI-05 | - | From shipdata to the screen: one lit Viper shows its eight lights | Vitest, assets | ❌ created here: `tests/render/npc-flashers.test.ts` | ⬜ pending |
| 25-17-02 | 13 | AI-05 | T-25-47 | Many ships, large distances, disposal and the probe | Vitest | ✅ | ⬜ pending |
| 25-17-03 | 13 | AI-05 | - | A police fight in the browser, the draw calls, and the record | Vitest, FIDELITY, browser (remote), verify (remote), acceptance (remote) | ❌ created here: `tests/e2e/police-flashers.spec.ts` | ⬜ pending |
| 25-18-01 | 14 | LAW-07 | - | Ten tonnes of slaves: the question, the second press, the status | Vitest, browser (remote) | ❌ created here: `tests/sim/law/contraband.test.ts`, `tests/app/launch-guard.test.ts`, `tests/app/session/launch-guard-flow.test.ts`, `tests/e2e/law-journey.spec.ts` | ⬜ pending |
| 25-18-02 | 14 | LAW-07 | T-25-50 | When the question is forgotten, the import check, and the record | Vitest, FIDELITY | ✅ | ⬜ pending |
| 25-18-03 | 14 | LAW-07 | - | The phase in one journey, and the release gate | Vitest, FIDELITY, verify-full (remote), acceptance (remote) | ✅ | ⬜ pending |

### Requirement-Level Map

| Requirement | Behavior | Test Type | Automated Command | File Exists | Status |
|-------------|----------|-----------|-------------------|-------------|--------|
| LAW-04 | Credit matrix of Q7, both id orders, player dead or alive | unit, property | `docker compose run --rm test npx vitest run tests/sim/combat/kill-credit.test.ts` | ❌ W0 | ⬜ pending |
| LAW-04 | No consumer of the credit outside the list | guard | `docker compose run --rm test npx vitest run tests/guards/kill-credit-consumers.test.ts` | ✅ | ⬜ pending |
| LAW-08 | Rating word by tally at each threshold and one below; monotone | unit, property | `docker compose run --rm test npx vitest run tests/sim/law/rating.test.ts` | ❌ W0 | ⬜ pending |
| LAW-08 | Tally and status survive save and load | integration | `docker compose run --rm test npx vitest run tests/persistence` | ✅ | ⬜ pending |
| LAW-01 | Marks by cause; falls only by halving, fine and 4/5 | property | `docker compose run --rm test npx vitest run tests/sim/law/legal-status.property.test.ts` | ❌ W0 | ⬜ pending |
| LAW-01 | One-volley kill of a clean ship before a witness marks 7; without a witness 0; out of scanner range 0 | scenario through `stepSim` | `docker compose run --rm test npx vitest run tests/sim/combat/offence-broadcast.test.ts` | ❌ W0 | ⬜ pending |
| LAW-01 | A clean trader shot in sight of a patrol, through the real driver and router: status 7 and one HUD line (25-16) | integration | `docker compose run --rm test npx vitest run tests/app/session/dock-fine.test.ts` | ❌ W0 | ⬜ pending |
| LAW-01 | Comms priority for bounties 0, 7 and 8 (the precedence) | replay | `docker compose run --rm test npx vitest run tests/sim/ai/priority/responses.replay.test.ts` | ✅ | ⬜ pending |
| LAW-01 | F5 word and number, docked and in flight | unit, e2e | `docker compose run --rm test npx vitest run tests/ui/station-status.test.ts` | ✅ | ⬜ pending |
| LAW-02 | Fine by government; short money; second docking in one system; not marked means not fined; the docking save holds the paid state; from a patrol's mark through `stepSim` to the save (25-16) | unit, integration | `docker compose run --rm test npx vitest run tests/sim/law/fine.test.ts tests/app/session/dock-fine.test.ts` | ❌ W0 | ⬜ pending |
| LAW-02 | Halving and clearing at arrival, in the arrival save | integration | `docker compose run --rm test npx vitest run tests/sim/law/arrival.test.ts` | ❌ W0 | ⬜ pending |
| LAW-03 | Refusal order and texts; manual docking at status 255 succeeds | unit | `docker compose run --rm test npx vitest run tests/sim/dock-computer.test.ts tests/sim/law/dock-check.test.ts` | ✅ / ❌ W0 | ⬜ pending |
| AI-05 | Police and defence trees equal the traces, and so does the station responder | replay | `docker compose run --rm test npx vitest run tests/sim/ai/priority/trees.replay.test.ts tests/sim/world/station-responder.test.ts` | ✅ / ❌ W0 | ⬜ pending |
| AI-05 | Calm station: hit 1 launches none, hit 2 up to 4, hit 3 up to 8 ships in total with the defence ships; defence cap 3; one distress call at most two defence ships; a death does not lower the count | scenario | `docker compose run --rm test npx vitest run tests/sim/world/station-responder.test.ts tests/sim/world/station-launch.test.ts` | ❌ W0 | ⬜ pending |
| AI-04 | Hunter tree equals the traces; hunts a huntable offender | replay, scenario | as AI-05 | ✅ | ⬜ pending |
| AI-13 | Every reached function is ported or cut | guard | `docker compose run --rm test npx vitest run tests/guards/ai-reachability.test.ts` | ✅ | ⬜ pending |
| LAW-07 | Penalty before `loadHold`; OR, not add; D-07 asks only when the number rises; both launch paths | unit, e2e | `docker compose run --rm test npx vitest run tests/sim/law/contraband.test.ts tests/app/launch-guard.test.ts tests/app/session/launch-guard-flow.test.ts`; `tests/e2e/law-journey.spec.ts` on the remote | ❌ W0 | ⬜ pending |
| QUAL-12 | 21 of 21 on the frozen run | acceptance, by hand on the remote | `docker compose run --rm test npm run test:acceptance` | ✅ | ⬜ pending |
| QUAL-12 | Equal world hash and event log at 30, 60 and 144 Hz with police in a fight | scenario | `docker compose run --rm test npx vitest run tests/sim/world/ai-cadence.test.ts` | ✅ | ⬜ pending |
| AI-05 | A ship that fights the player is hostile on the scanner; hostile police flash | unit | `docker compose run --rm test npx vitest run tests/sim/world/contacts.test.ts tests/ui/hud-model.test.ts tests/hud/projection.test.ts` | ✅ | ⬜ pending |
| Flashers, D14 | Lit Vipers drawn; at most 80 calls | e2e on the remote | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/police-flashers.spec.ts tests/e2e/anarchy.spec.ts"` | ❌ W0 / ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

There is no separate Wave 0. Each missing test file is written first in the task that needs it (`tdd="true"` or the tracer), so no task runs a command whose file does not exist yet.

- [ ] Harness host extensions and the fixtures `police/`, `hunter/`, `defence/` (25-04) and `station/` (25-06): AI-04, AI-05, LAW-01
- [ ] `tests/app/session/event-router-bounty.test.ts` (25-01 Task 1)
- [ ] `tests/sim/combat/kill-credit.test.ts` (25-01 Task 2)
- [ ] `tests/sim/law/bounty.test.ts` (25-01 Task 2)
- [ ] `tests/sim/law/player-law-view.test.ts` (25-03 Task 1)
- [ ] `tests/sim/law/arrival.test.ts` (25-03 Task 1)
- [ ] `tests/sim/law/legal-status.property.test.ts` (25-03 Task 3)
- [ ] `tests/app/session/legal-status-line.test.ts` (25-05 Task 1)
- [ ] `tests/sim/law/rating.test.ts` (25-05 Task 3)
- [ ] `tests/sim/ai/priority/law.replay.test.ts` (25-07 Task 1)
- [ ] `tests/sim/law/fine.test.ts` (25-08 Task 1)
- [ ] `tests/app/session/dock-fine.test.ts` (25-08 Task 1)
- [ ] `tests/sim/ai/scenarios/law-patrol.scenario.test.ts` (25-10 Task 3)
- [ ] `tests/sim/combat/offence-broadcast.test.ts` (25-11 Task 1)
- [ ] `tests/sim/world/station-law-record.test.ts` (25-12 Task 2)
- [ ] `tests/sim/world/station-responder.test.ts` (25-13 Task 1)
- [ ] `tests/guards/station-patrol-tripwire.test.ts` (25-13 Task 3)
- [ ] `tests/sim/world/station-launch.test.ts` (25-14 Task 2)
- [ ] `tests/sim/world/population/law-spawn.test.ts` (25-15 Task 1)
- [ ] `tests/sim/law/dock-check.test.ts` (25-16 Task 1)
- [ ] `tests/e2e/law-docking.spec.ts` (25-16 Task 1)
- [ ] `tests/render/npc-flashers.test.ts` (25-17 Task 1)
- [ ] `tests/e2e/police-flashers.spec.ts` (25-17 Task 3)
- [ ] `tests/sim/law/contraband.test.ts` (25-18 Task 1)
- [ ] `tests/app/launch-guard.test.ts` (25-18 Task 1)
- [ ] `tests/app/session/launch-guard-flow.test.ts` (25-18 Task 1)
- [ ] `tests/e2e/law-journey.spec.ts` (25-18 Task 1)
- [ ] Framework install: none needed

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| p95 frame time of a police fight with lights on | QUAL-12 | needs the remote machine's GPU | run the fight scene on the remote GPU Chromium and read the p95 (at most 16.7 ms) |
| The flashers sit on the Viper's hull, blink in purple and magenta and go out after the fight (25-17 Task 3) | AI-05 | a judgement of the look | GPU browser on the remote, a police fight |
| The docking report block and the launch warning read well on docked Home (25-08, 25-18) | LAW-02, LAW-07 | a judgement of wording and place | UAT: dock with a fine due; launch with slaves in the hold |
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
