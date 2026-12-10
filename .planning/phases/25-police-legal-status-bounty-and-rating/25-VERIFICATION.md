---
phase: 25-police-legal-status-bounty-and-rating
verified: 2026-12-10T08:00:00Z
status: human_needed
score: 5/5 must-haves verified
covered_files:
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-01-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-01-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-02-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-02-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-03-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-03-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-04-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-04-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-05-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-05-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-06-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-06-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-07-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-07-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-08-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-08-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-09-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-09-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-10-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-10-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-11-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-11-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-12-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-12-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-13-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-13-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-14-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-14-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-15-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-15-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-16-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-16-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-17-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-17-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-18-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-18-SUMMARY.md
  - src/app/session/event-router.ts
  - src/render/bodies/npc-flashers.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/combat/kill-credit.ts
  - src/sim/law/bounty.ts
  - src/sim/law/contraband.ts
  - src/sim/law/dock-check.ts
  - src/sim/law/fine.ts
  - src/sim/law/legal-status.ts
  - src/sim/law/rating.ts
  - src/sim/world/offence.ts
  - src/sim/world/station-launch.ts
  - src/sim/world/station-responder.ts
  - src/ui/station-model.ts
covered_digest: "v4:sha256:9ca7bbf399f03d74cd63a7999b232519115faca74a9b1e100641d3664d5a5bd0"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Police Viper flashers lit in flight"
    expected: "Eight purple and magenta lights on each police Viper hull while the police AI has the lamps lit; they go out after the fight"
    why_human: "Pixels on a GPU: the sim and probe count (`world.npcFlashers`) are tested, the look is not"
  - test: "Fire on a trader near a patrol and watch the offence and the police response as played"
    expected: "The shot is seen: police turn on the player, the HUD line reads \"Legal status: Offender\", police comms appear, F5 shows Offender (7)"
    why_human: "Real-time feel and legibility of the combined HUD messages (M9) on a real display"
  - test: "Kill a wanted pirate"
    expected: "The bounty message with the new balance appears at the kill and the credits rise by 10 x bounty; the rating row on F5 advances at the tally thresholds"
    why_human: "Message timing and priority against the police comms and the D-03 line is visual"
  - test: "Dock as an offender the police marked for fines"
    expected: "A noticeable fined block at the top of docked Home with one of Oolite's three fine texts (and the short-money sentence when credits are short) until launch"
    why_human: "Presentation of the report block (D-05) is visual"
  - test: "p95 frame time with the flashers on, in a 30 s police fight on the remote GPU"
    expected: "p95 at or below 16.7 ms; settled draw calls within the 80-call budget"
    why_human: "Needs a GPU browser; the SwiftShader run proves only the draw-call count"
  - test: "HUD status line legibility"
    expected: "\"Legal status: Offender\" and \"Legal status: Fugitive\" are readable and do not hide the bounty or police lines"
    why_human: "Legibility is a visual judgement"
---

# Phase 25: Police, Legal Status, Bounty and Rating Verification Report

**Phase Goal:** The law works by Oolite's rules: attacks seen by police or the main station make the player an Offender or a Fugitive, police and light bounty hunters hunt offenders, the station marks offenders and launches police, kills of wanted ships pay their bounty at the kill and build the combat rating, offenders are fined on docking, fugitives are refused docking clearance, and standing survives save and load.
**Verified:** 2026-12-10
**Status:** human_needed
**Re-verification:** No, initial verification (no earlier VERIFICATION.md in the phase directory)

The codebase holds the phase goal. Every roadmap criterion traces to real code that is wired to its consumers, and the wired behaviour is proven by tests that ran green (the remote gates the orchestrator measured, plus the targeted runs I made). What is left is the visual and GPU items the orchestrator listed. They are not gaps, because the code for each exists and its non-visual parts are tested.

## Goal Achievement

### Observable Truths (the five ROADMAP success criteria)

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | A player who fires on or kills a clean ship in sight of police or the main station becomes an Offender, then a Fugitive, by Oolite's bit-flag rules, including the `bounty & 7 != 7` precedence as Oolite evaluates it (FIDELITY row, never silently fixed). F5 shows Clean, Offender or Fugitive; the status halves on each hyperspace arrival. | VERIFIED | `src/sim/world/offence.ts:99-123` broadcasts a laser hit to the police in range and to the main station inside its aegis, before the energy test (called from `src/sim/combat/step.ts:957,968,994`). The marks are in `src/sim/law/legal-status.ts` (`markOffender` ORs 7, 8, 15, 64 and never clears a bit). The `& 7 != 7` line is ported as Oolite evaluates it, always priority 4, at `src/sim/ai/priority/responses.ts:697-703`; I checked it against `oolite-priorityai.js:5161-5169`. FIDELITY E-366 records it as faithful, and a recorded oracle fixture pins priority 4 for statuses 0, 7 and 8 (`tests/oracles/ai/fixtures/police/offence-comms-priority.json`). Halving: `arriveInSystem` at `src/sim/combat/step.ts:231-234` (`halveOnArrival`, C integer division, `PlayerEntity.m:6887`). The word thresholds 1 and 51 match `OOConstToString.m:404-422`. F5 shows the word and number: `formatLegalStatus` at `src/ui/station-model.ts:643`, used for the "Legal Status" field at `:725`. |
| 2 | Police attack offenders and fugitives by legal status and government, matching traces recorded from Oolite's police AI. The main station raises its alert, marks offenders seen nearby and ships that hit it, and launches police. In an anarchy or a feudal system, light bounty hunters hunt offenders and collect salvage. | VERIFIED | The police, hunter and defence-ship trees are in `src/sim/ai/priority/trees.ts` (`policeTreeFor`, `hunter`, `defense-ship`), frozen against recorded fixtures: 30 police, 13 hunter, 8 defence and 18 or more station traces under `tests/oracles/ai/fixtures/`. The station is a scripted actor in `src/sim/world/station-responder.ts` (`hitMainStation`, `deliverStationEvent`, `thinkStation`, `raiseAlert`, `launchPolice`, `launchDefenseShips`, the 64 and 96 marks on a hit). Launches go through `src/sim/world/station-launch.ts` (the `launchFromStation` queue, with the A1 and A2 review fixes). Police and light hunters are switched on at the spawn (`src/sim/world/population/spawn.ts:188-254`, `hunter`; plan 25-15). Targeted runs I made: `law.replay`, `responses.replay`, `law-patrol.scenario` ("police fire at a fugitive player within a minute", "leave a clean player alone", "light hunters in a populated anarchy: kill a pirate with a bounty and scoop a pod", "attack a player of status 0: false", "leave an offender at half the threshold alone and attack a fugitive") all passed. The orchestrator's 20-seed and collisions-on acceptance runs passed 21 of 21 each. |
| 3 | Killing a ship with a bounty pays 10 x bounty at the moment of the kill with Oolite's message; the credit goes to the ship whose damage zeroed the target's energy, whatever the entity order; the player is paid only if alive. | VERIFIED | `src/sim/law/bounty.ts` `killReward`: `10 * bounty`, a tenth and no count for cargo, buoy and rock (`PlayerEntity.m:6071-6078`). `src/sim/combat/kill-credit.ts` `settleKill` takes the killer from the damage ledger (`src/sim/combat/ledger.ts`), not from entity ids, and pays only when `standing !== undefined`; `src/sim/combat/step.ts:1327-1337` passes `standing` as undefined when `outcome.playerDeath` is set, and reads every victim before any kill so a mark cannot change a payment by id order. The app grants the credits and prints Oolite's `bounty-awarded` (6 s) and `right-on-commander` every 256th kill (4 s): `src/app/session/event-router.ts:1133-1240`. The guard `tests/guards/kill-credit-consumers.test.ts` (13 tests) and `tests/sim/law/bounty.test.ts` passed in my run; the mutual-kill todo is in `.planning/todos/completed/`. |
| 4 | Counted kills raise the tally and F5 shows the rating Harmless to Elite. An offender the police marked for fines is fined on docking at the main station by Oolite's rule, and the tally and legal status survive save and load. | VERIFIED | Tally: `settleKill` increments `standing.kills` (capped at `MAX_KILL_TALLY`) only when `counted`. Rating: `src/sim/law/rating.ts` thresholds 8, 16, 32, 64, 128, 512, 2560, 6400 equal `OOConstToString.m:378-387` (0x08 to 0x1900); F5 shows it through `formatRating` (`src/ui/station-model.ts:619`, used at `:730`) and the game-over screen. Fine: `src/sim/law/fine.ts` `dockingFine` is `getFined` (`PlayerEntity.m:10450-10474`: 50 or 100 credits per point, everything taken and the status lowered by `status*credits/fine` when short). `payFine` in `src/app/session/event-router.ts:384-397` runs only for a player with the fines mark, only at docking, advances the clock a day, and shows the report on Home (D-05, D-06). The mark is set by the police tree's scan (`src/sim/world/control-impl.ts:646-654`) and by the fast-docking roll (`src/sim/sim.ts:376-396`), and cleared at arrival (`step.ts:233`). Save: `src/persistence/save.ts:372-373,928-929` keeps `legalStatus` and `kills` (save v6); `tests/persistence/save-v6.test.ts:211-223` round-trips `{legalStatus: 64, kills: 3}` through encode, parse and restore, with a property test at `:462-478`. A Load announces no status line (`save-controller.ts:573`). |
| 5 | The main station refuses docking instructions and the docking computer to a fugitive with Oolite's messages, while manual docking is never refused. | VERIFIED | `src/sim/law/dock-check.ts` `dockComputerVerdict`: red alert first, then the station search (a clean player from anywhere in the aegis, others within the scanner only), then "denied" for a status above 50 or a hostile station, as `PlayerEntityControls.m:4653-4711` does. It is called from `src/sim/dock/computer.ts:69` (Shift+C only). The texts are at `src/app/session/event-router.ts:271-272` ("Station refuses to issue docking instructions.", and the red-alert line worded "docking computer" by the owner's naming rule, FIDELITY row at line 358). No other path checks the legal status, so manual docking is untouched. `tests/sim/law/dock-check.test.ts` (24 tests) passed in my run. |

**Score:** 5/5 truths verified (0 present but behavior-unverified)

None of the five truths rests on presence alone. Each state-transition or ordering claim (the broadcast before the energy test, the kill credit by ledger, the halving, the fine order) has a test that exercised it and passed.

### Requirements Coverage

Every ID in the PLAN frontmatter appears in `REQUIREMENTS.md`, is checked off there, and is mapped to Phase 25 in its traceability table. No orphans.

| Requirement | Source plans | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| LAW-01 | 25-02, 03, 05, 09, 11, 13, 16 | Offence marks by Oolite's bit flags, F5 word | SATISFIED | Truth 1 |
| LAW-02 | 25-03, 08, 16 | Fine on docking, halving on arrival | SATISFIED | Truths 1 and 4 |
| LAW-03 | 25-16 | Station refuses a fugitive, manual docking never | SATISFIED | Truth 5 |
| LAW-04 | 25-01 | Bounty at the kill, by ledger credit, only if alive | SATISFIED | Truth 3 |
| LAW-08 | 25-01, 05 | Kill tally, rating on F5, survives save and load | SATISFIED | Truth 4 |
| LAW-07 | 25-18 | Contraband penalties at launch and docking | SATISFIED | `src/sim/law/contraband.ts`, the export check in the `launched` case and the import check in the `docked` case of `event-router.ts` (before the fine), the D-07 launch question (`src/app/launch-guard.ts`), FIDELITY E-382 and E-383; `tests/sim/law/contraband.test.ts` (12) passed |
| AI-05 | 25-02, 04, 06, 07, 09, 10, 12 to 17 | Police and the main station as an authority | SATISFIED | Truth 2 |
| AI-04 | 25-04, 07, 10, 15 | Light bounty hunters (completes the requirement after Phases 23.1 and 24) | SATISFIED | Truth 2; `spawn.ts` gives `hunter` its tree; the hunter fixtures replay |

### Locked decisions (25-CONTEXT.md)

| Decision | Honoured | Evidence |
| --- | --- | --- |
| D-01 station launches police in both cases | Yes | `launchPolice` and `launchDefenseShips` in `station-responder.ts`, queue in `station-launch.ts` |
| D-02 patrol replacement waits for Phase 26 | Yes | FIDELITY row at line 355; todo `2026-12-08-station-patrol-replacement.md` is still pending |
| D-03 HUD line on a status change | Yes | `announceLegalStatus`, `event-router.ts:901-915`; FIDELITY "Legal status line" |
| D-04 F5 word and number | Yes | `formatLegalStatus`; FIDELITY "Legal status number on F5" |
| D-05 / D-06 fine report block, short-money sentence | Yes | `fineReport`, `event-router.ts:290-310`; FIDELITY lines 343-344 |
| D-07 launch question | Yes | `src/app/launch-guard.ts`; FIDELITY E-383 |
| D-08 red-alert refusal | Yes | `dock-check.ts`; FIDELITY line 358 |
| Folded todos | Yes | Seven closed ones are in `todos/completed/`; only the Phase 26 patrol todo stays pending |

### Fidelity rule

The divergences I looked for each have a FIDELITY.md row: the `& 7 != 7` precedence (E-366), the status line (D-03), the F5 number (D-04), the fine report and its extra sentence (D-05, D-06), the red-alert refusal (D-08), the launch question (E-383), the patrol-replacement cut, the launch-queue cap (E-384), the escort-release group (E-206) and the residual repeated draw (E-376). The two PROJECT.md Key Decisions rows I checked (D-07 and the launch queue) are present, according to the plan summaries. No divergence without a row was found.

### Anti-Pattern Scan

I scanned the 89 files that `src/` gained since the first Phase 25 plan for `TBD`, `FIXME`, `XXX`, `TODO`, `HACK`, `PLACEHOLDER`, "not yet implemented" and "coming soon". There were no matches, so the debt-marker gate does not fire. The review (`25-REVIEW.md`) had three info findings and no warning or blocker; all three, plus the fable point, are fixed (`25-REVIEW-FIX.md`, A1 to A4).

### Behavioral Spot-Checks

Run locally in Docker, targeted files only. The full suite ran on the remote.

| Behavior | Command | Result | Status |
| --- | --- | --- | --- |
| Law arithmetic, the status rules, bounty, fine, rating, contraband, dock check, kill-credit guard, leader-role tripwire, AI reachability, the station launch queue | `docker compose run --rm test npx vitest run tests/sim/law tests/guards/kill-credit-consumers.test.ts tests/guards/leader-role-tripwire.test.ts tests/guards/ai-reachability.test.ts tests/sim/world/station-launch.test.ts` | 12 files, 179 tests passed | PASS |
| Police, hunter and station behaviour against the recorded Oolite traces; a stepped patrol and a populated anarchy; the dock fine; the HUD status line; the single-source F5 guard | `docker compose run --rm test npx vitest run tests/sim/ai/priority/law.replay.test.ts tests/sim/ai/priority/responses.replay.test.ts tests/sim/ai/scenarios/law-patrol.scenario.test.ts tests/app/session/dock-fine.test.ts tests/app/session/legal-status-line.test.ts tests/guards/status-panel-single-source.test.ts` | 6 files, 239 tests passed | PASS |

### Gates measured by the orchestrator (not re-run)

| Gate | Result |
| --- | --- |
| Full Vitest suite on the remote at `3fc1eff9` (code identical to HEAD) | exit 0; 487 files passed, 1 skipped; 16,353 tests passed, 173 skipped. It holds every earlier phase's tests, so it is the regression gate |
| Frozen 20-seed acceptance run | 21 of 21 |
| Collisions-on acceptance run | 21 of 21 |
| `verify-full` in plan 25-18 (`94d7accc`) | exit 0; unit suite green, Chromium 197 passed, seams 2 passed |
| Security (`25-SECURITY.md`) | 52 of 52 threats closed |
| Nyquist validation (`25-VALIDATION.md`) | validated, compliant |

### Data-flow and wiring notes (Level 3 and 4)

- The offence flows from the laser hit (`step.ts`) through `broadcastOffence`, the police and station handlers, `ctl.markOffender` and the live `PlayerLaw` standing, to the HUD line, F5 and the save. Every hop is real code; no hardcoded or static stand-ins were found.
- The kill flows from the ledger's killer through `settleKill`, the `killRewarded` event and the app's `grantCredits`, to the credits and the message.
- The fine flows from the police mark through `markedForFines` and `payFine` to the profile credits and the Home report.
- `legalStatusChanged`, reserved and unused at the start of the phase, now has a producer (`src/sim/sim.ts:296`) and a consumer (`event-router.ts:888`).

### Anti-regression note

No earlier phase VERIFICATION.md was re-read in full. The remote full suite (all earlier phases' tests, 16,353 passing) and the two acceptance runs stand as the regression evidence.

## Human Verification Required

These need a person on a GPU browser. The code for each exists and its non-visual parts are tested, so none is a gap.

### 1. Police Viper flashers in flight

**Test:** Fly into a system with police, make yourself an offender, and look at a police Viper.
**Expected:** Eight purple and magenta lights on the hull while the police AI has the lamps lit; they go out after the fight.
**Why human:** Pixels on a GPU. Draw-call counts and the probe's `world.npcFlashers` are tested.

### 2. Offence and police response as played

**Test:** Fire on a trader near a patrol.
**Expected:** Police turn on you, the HUD reads "Legal status: Offender", the police comms show, F5 shows "Offender (7)".
**Why human:** Real-time feel and the legibility of the HUD message mix (M9).

### 3. Killing a wanted pirate

**Test:** Kill a pirate with a bounty.
**Expected:** The bounty line with the new balance appears at the kill, the credits rise by 10 x bounty, and the F5 rating row advances at the thresholds.
**Why human:** Message timing and priority is visual.

### 4. A fined docking

**Test:** Dock at the main station as an offender the police marked.
**Expected:** A noticeable fined block at the top of Home, with one of Oolite's three fine texts, until launch.
**Why human:** Presentation (D-05).

### 5. p95 frame time with flashers on

**Test:** A 30 s police fight on the remote GPU browser.
**Expected:** p95 at or below 16.7 ms and settled draw calls within the 80-call budget (plan 25-17 recorded the draw-call side only, on SwiftShader).
**Why human:** Needs the GPU.

### 6. HUD status line legibility

**Test:** Watch "Legal status: Offender" and "Legal status: Fugitive" appear in flight.
**Expected:** Readable, and not hiding the bounty or police lines.
**Why human:** Visual judgement.

## Gaps Summary

No gaps. All five roadmap criteria and all eight requirement IDs are satisfied in the code, wired end to end and covered by tests that passed. The status is `human_needed` only because of the six visual and GPU items above, as the orchestrator anticipated.

Minor observations, not gaps:

- A rare residual (FIDELITY E-376): after a police role that no record carries, a second police call in the same tick can repeat a draw. The vendored data never lacks a role, and the row records it.
- Interstellar space (Oolite sets the government to 1 there for the fine) has no counterpart because Wegolite has no interstellar space; `dock-check.ts` says so for the fine roll.

---

_Verified: 2026-12-10_
_Verifier: Claude (gsd-verifier)_
_Skills read: principle-test-behavior-not-implementation, render-skills-pointer, typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline (the first part of each SKILL.md)_
