---
phase: 25-police-legal-status-bounty-and-rating
verified: 2026-12-10T16:00:00Z
status: human_needed
score: 7/7 must-haves verified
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
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-19-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-19-SUMMARY.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-20-PLAN.md
  - .planning/phases/25-police-legal-status-bounty-and-rating/25-20-SUMMARY.md
  - index.html
  - src/app/session/context.ts
  - src/app/session/event-router.ts
  - src/app/session/save-controller.ts
  - src/render/bodies/npc-flashers.ts
  - src/sim/ai/priority/behaviours.ts
  - src/sim/ai/priority/comms.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/ai/priority/state.ts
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
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/ui/docked.ts
  - src/ui/station-model.ts
covered_digest: "v4:sha256:0d73b14e2374ccdada6ae72bb7af44d8e80dfe22f58833e79a0eed54fe02acb5"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 5/5
  gaps_closed:
    - "G-25-2: no police comms in a world's first 60 s (FIDELITY E-303 removed by plan 25-19)"
    - "G-25-4: the docked Home fine block did not stand out (red GalCop Fine block by plan 25-20)"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "Re-test of UAT item 2 in the live app: fire a short burst on a clean trader in sight of a patrol, right after a launch or a Continue"
    expected: "The status line reads Legal status: Offender, F5 shows Offender (15) (7 from the offence the police saw, | 8 from the police answering the trader's distress call, not Offender (7)), the police offence line and the trader's distress call are on the radio in the first seconds, the police turn on you, and the message mix on the HUD stays readable"
    why_human: "The sim and the traffic-on specs prove the status and the comms events; only a person on the real display sees whether the lines are legible and arrive in the first seconds as played (M9)"
  - test: "Re-test of UAT item 4 in the live app: dock at the main station as an offender the police marked for fines, once with too little money and once with enough"
    expected: "A red-framed GalCop Fine block at the top of docked Home (dark red tint, red corner marks, yellow sentences), with a red OFFENDER tag after a partial payment (and the short-money sentence), and a green CLEAN tag after a full one, until launch"
    why_human: "Computed styles are asserted in the browser; whether the block is noticeable enough is the owner's visual judgement (the reason UAT opened G-25-4)"
---

# Phase 25: Police, Legal Status, Bounty and Rating Verification Report

**Phase Goal:** The law works by Oolite's rules: attacks seen by police or the main station make the player an Offender or a Fugitive, police and light bounty hunters hunt offenders, the station marks offenders and launches police, kills of wanted ships pay their bounty at the kill and build the combat rating, offenders are fined on docking, fugitives are refused docking clearance, and standing survives save and load.
**Verified:** 2026-12-10
**Status:** human_needed
**Re-verification:** Yes, after the UAT gap closure (plans 25-19 and 25-20). The five roadmap truths of the first report were re-checked against the current code and kept; two gap-closure truths were added.

The phase goal holds in the code. The two UAT gaps are closed by code that exists, is wired to its consumers and is covered by tests that passed. What remains is the re-test of the two UAT items by a person on a real display. Nothing in the code is open.

One correction to the first report and to the UAT: in the UAT scene of item 2 (a clean trader shot in sight of a patrol) the player's status is Offender (15), not Offender (7). 7 comes from the offence the police saw, and 8 from the police answering the trader's distress call (`oolite-priorityai.js:5036-5059`, `:5123-5176`; `25-RESEARCH.md:425`; `.planning/debug/player-offence-marked-15-not-7.md`). The old "Offender (7)" expectation was wrong, and the human items below carry the corrected one.

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | --- | --- | --- |
| 1 | A player who fires on or kills a clean ship in sight of police or the main station becomes an Offender, then a Fugitive, by Oolite's bit-flag rules, including the `bounty & 7 != 7` precedence as Oolite evaluates it (FIDELITY row, never silently fixed). F5 shows Clean, Offender or Fugitive; the status halves on each hyperspace arrival. | VERIFIED | Unchanged since the first report: `src/sim/world/offence.ts` broadcasts a laser hit to the police in range and to the main station before the energy test; `src/sim/law/legal-status.ts` ORs the marks and never clears a bit; the `& 7 != 7` line is ported as Oolite evaluates it (`responses.ts:697-703`, FIDELITY E-366); halving in `arriveInSystem` (`step.ts:231-234`); F5 word and number through `formatLegalStatus` (`station-model.ts`). The value in the UAT scene is 15 = 7 \| 8, pinned by `tests/sim/combat/offence-broadcast.test.ts` ("should leave the player at 15 with the offence and distress lines on the radio ...", expected `SEEN \| 8`), which passed in my run. See truth 6. |
| 2 | Police attack offenders and fugitives by legal status and government, matching traces recorded from Oolite's police AI. The main station raises its alert, marks offenders seen nearby and ships that hit it, and launches police. In an anarchy or a feudal system, light bounty hunters hunt offenders and collect salvage. | VERIFIED | The police, hunter and defence-ship trees (`src/sim/ai/priority/trees.ts`) stay frozen against the recorded fixtures: `git diff a7066e29 HEAD -- tests/oracles` is empty (exit 0). The station responder and launch queue (`station-responder.ts`, `station-launch.ts`) and the spawn switch-on (`population/spawn.ts`) are unchanged by the gap plans. After plan 25-19 `responses.replay.test.ts` (74 tests) and `comms.replay.test.ts` (21 tests) passed in my run, so the recorded police traces still match with the comms clock seam in place. Remote: both acceptance runs 21/21 at `68076186`. |
| 3 | Killing a ship with a bounty pays 10 x bounty at the moment of the kill with Oolite's message; the credit goes to the ship whose damage zeroed the target's energy, whatever the entity order; the player is paid only if alive. | VERIFIED | Unchanged: `src/sim/law/bounty.ts`, `src/sim/combat/kill-credit.ts` (`settleKill` takes the killer from the damage ledger), the app's `bounty-awarded` and `right-on-commander` messages in `event-router.ts`. None of these files is touched by the gap plans. The full remote unit suite (16 361 passed at `68076186`) holds their tests. UAT item 3 passed in the live app. |
| 4 | Counted kills raise the tally and F5 shows the rating Harmless to Elite. An offender the police marked for fines is fined on docking at the main station by Oolite's rule, and the tally and legal status survive save and load. | VERIFIED | Tally, rating, fine and save code unchanged (`rating.ts`, `fine.ts`, `save.ts` keeps `legalStatus` and `kills`). The only change on the fine path is the presentation of its report (truth 7); `payFine` still charges `dockingFine` and runs only for a marked player. `dock-fine.test.ts` (29 tests) passed in my run. Plan 25-20 touched the Load path (`save-controller.ts:571` resets the report to null) and the remote `save-load` spec passed with it (12 passed with `law-docking`, then `verify` exit 0 at `646b3cb8`). `dockReport` is session state outside the save, so the save format is untouched (no `dockReport` in `src/persistence`). |
| 5 | The main station refuses docking instructions and the docking computer to a fugitive with Oolite's messages, while manual docking is never refused. | VERIFIED | Unchanged: `src/sim/law/dock-check.ts` `dockComputerVerdict`, called only from `src/sim/dock/computer.ts`. The browser spec "a fugitive's Shift+C 10 km from the station is refused, and the ship stays in flight" still exists in `tests/e2e/law-docking.spec.ts:135`. |
| 6 | (G-25-2, plan 25-19) A fresh AI's comms are never held back at the start of a world: a police ship that sees the player fire on a clean ship two seconds into a world puts Oolite's offence line on the radio in the hit tick; the UAT scene leaves the player at Offender (15) with both the offence line and the trader's distress call on the radio; every comms window still holds after a real send; every oracle comms replay is unchanged. | VERIFIED | Mechanism in code: `WorldView.commsClockStart` is a required member (`src/sim/world/view.ts:131`); `createWorldView` sets `COMMS_CLOCK_START_TICKS = 60 * TICKS_PER_SECOND` (`view-impl.ts:121`, `:897`), the only non-test use. `communicate` and `noteCommsHeard` read and store the comms clock `tick + commsClockStart` with no clamp (`comms.ts:216-218`, `:250-256`, `:268`, `:285`); `lastCommSent` and `lastCommHeard` have no other reader in `src/`. Every hand-built test view sets `commsClockStart: 0` (five files), so the replays keep the harness clock of the recordings. The Oolite window values (10 s, 10 s, 60 s) are unchanged in `communicate`. Tests that passed in my run: `offence-broadcast.test.ts` (the 2 s offence line, the UAT scene at `SEEN \| 8` with `oolite-comms-offenceDetected` and `oolite-comms-makeDistressCall` in the hit tick, the residual-(4) pin of three lines), `comms.test.ts` (tick-0 send and the 1 199/1 200-tick hold seeded from `COMMS_CLOCK_START_TICKS`), `view.test.ts` (`commsClockStart` is 60 s in the production view), `comms.replay.test.ts`, `responses.replay.test.ts`, and `tick-parity.test.ts` (32 tests, `POPULATED_AI_HASH` unchanged, so no pin moved). Remote: full unit suite 16 361 passed, acceptance 21/21 and 21/21, five traffic-on specs passed (all at `68076186`). D-09 soak listener: 1 message, at most 1 in a 4.5 s window, no flood; its only failure is the frozen `d28OutsideShape` check already recorded by plan 25-15. Records: FIDELITY E-303 now `faithful` with its excerpt kept; E-300 residual (4), comms heard late, with its scanner-range condition; PROJECT.md Key Decisions row "A fresh AI's comms are never held back at the start of a world (G-25-2, Phase 25)"; CHANGELOG `Fixed` bullet ("right after a launch"). Stored comms times are in no save (no `lastComm` or AI state in `src/persistence`), so the clock start has no persistence effect. |
| 7 | (G-25-4, plan 25-20) After a fine, docked Home shows the owner's variant E block: red frame and corner marks (#ff3b3b), dark red tint (rgba(60, 0, 0, 0.78)), a header "GalCop Fine" with a legal-status tag taken from the same report value as the sentences (CLEAN, green, after a full payment; OFFENDER or FUGITIVE, red, otherwise); the sentences stay yellow; the block is hidden with no fine, stays across station screens, is gone after the launch and after a Load; text reaches the DOM through `textContent` only. | VERIFIED | `payFine` stores one `FineReport` (lines plus `legalStatusWord(due.status)`) or null (`event-router.ts:291`, `:401`, `:408`; `context.ts:226`, `:504`; `save-controller.ts:571`). `buildHomeModel` adds `tagText` from `legalStatusLabel` in capitals (`station-model.ts:1395-1410`, `:1628`). `setHome` writes the tag through `textContent`, sets `data-legal-status` from the closed union and one `p` per line through `textContent`, and re-renders only when the report changed (`docked.ts:127-150`). `index.html` has the block's header (`GalCop Fine`, `home-report-tag`), the owner's red values on `.home-card.home-report` (specificity 0,2,0 over `.home-card`, no `!important`), the corner marks, the header, and one red tag rule `.home-report .home-report-tag:not([data-legal-status="clean"])` (`:666-691`, markup `:1750-1765`); `.home-card` sets no `display`, so `hidden` still hides the block. Tests that passed in my run: `dock-fine.test.ts` (29 tests: CLEAN after a full payment, the word of the D-06 sentence after a partial one, null for no fine, after the launch and after a Load) and `station-status.test.ts` (41 tests: the tag text and null pass through). The browser spec `tests/e2e/law-docking.spec.ts` asserts the owner's values as computed styles for OFFENDER (frame, tint, corner marks, header and tag colours, yellow sentences), the green CLEAN tag in the plain tag colours with the credits after a full payment (3 000), and the hidden block after a clean docking; remote result as the orchestrator measured it: law-docking and save-load 12 passed at `85a7ac94`, law-docking 4 passed at `4ac3e108`, `verify` exit 0 at `646b3cb8`. I did not re-run the browser specs locally. FUGITIVE has no browser case by design (a docking roll never marks a fugitive); its word is proven by the session tests and its look is the one shared red rule. Records: PROJECT.md D-05 row amended under its unchanged title, FIDELITY row re-pointed to `docked.ts:139`, CHANGELOG `Changed` bullet. |

**Score:** 7/7 truths verified (0 present but behavior-unverified). Truths 1 to 5 are the roadmap contract; 6 and 7 are the gap-closure must-haves of plans 25-19 and 25-20.

None of the truths rests on presence alone. The state-transition and ordering claims (the offence broadcast before the energy test, the kill credit by ledger, the comms windows after a real send, the 7 \| 8 write order in the hit tick, the report's life cycle) each have a test that exercised them and passed.

### Requirements Coverage

Every ID in the PLAN frontmatter appears in `REQUIREMENTS.md`, is checked off there, and is mapped to Phase 25 in its traceability table (`AI-05`, `AI-04`, `LAW-01`, `LAW-02`, `LAW-03`, `LAW-04`, `LAW-08`, `LAW-07`: all "Complete"). The gap plans declare `AI-05, LAW-01` (25-19) and `LAW-02` (25-20). No orphaned requirement.

| Requirement | Source plans | Description | Status | Evidence |
| --- | --- | --- | --- | --- |
| LAW-01 | 25-02, 03, 05, 09, 11, 13, 16, 19 | Offence marks by Oolite's bit flags, F5 word | SATISFIED | Truths 1 and 6 |
| LAW-02 | 25-03, 08, 16, 20 | Fine on docking, halving on arrival | SATISFIED | Truths 1, 4 and 7 |
| LAW-03 | 25-16 | Station refuses a fugitive, manual docking never | SATISFIED | Truth 5 |
| LAW-04 | 25-01 | Bounty at the kill, by ledger credit, only if alive | SATISFIED | Truth 3 |
| LAW-08 | 25-01, 05 | Kill tally, rating on F5, survives save and load | SATISFIED | Truth 4 |
| LAW-07 | 25-18 | Contraband penalties at launch and docking | SATISFIED | `src/sim/law/contraband.ts` (unchanged); carried from the first report |
| AI-05 | 25-02, 04, 06, 07, 09, 10, 12 to 17, 19 | Police and the main station as an authority | SATISFIED | Truths 2 and 6 |
| AI-04 | 25-04, 07, 10, 15 | Light bounty hunters | SATISFIED | Truth 2 |

### Locked decisions and fidelity

D-01 to D-08 hold as in the first report; D-05 is amended by the owner on 2026-12-10 and the PROJECT.md row says so under its unchanged title. Every divergence has a FIDELITY row: E-303 is no longer a divergence (now faithful), the one new residual (E-300 (4), comms heard late: several police ships inside one another's scanner range each announce one offence in the same tick where Oolite shows one line, because Wegolite queues `commsMessageReceived` under D-16) is recorded with its condition and pinned by a test, and the red presentation of the fine block is Wegolite's own (row re-pointed). The FIDELITY contract test needs `OOLITE_SRC` for a full check; the executor recorded it passing, and I did not repeat it.

### Behavioral Spot-Checks (run locally in Docker, targeted files only)

| Behavior | Command | Result | Status |
| --- | --- | --- | --- |
| Offence line in a world's first seconds, UAT scene at 15, residual (4) pin, comms windows, view member, comms and response replays, the fine report, the Home model, the populated hash pin | `docker compose run --rm test npx vitest run tests/sim/combat/offence-broadcast.test.ts tests/sim/world/comms.test.ts tests/sim/world/view.test.ts tests/sim/ai/priority/comms.replay.test.ts tests/sim/ai/priority/responses.replay.test.ts tests/app/session/dock-fine.test.ts tests/ui/station-status.test.ts tests/app/session/tick-parity.test.ts` | 8 files, 396 tests passed | PASS |
| Types and style | `docker compose run --rm typecheck`, `docker compose run --rm lint` | both clean (eslint and prettier) | PASS |
| No oracle fixture changed since before the gap plans | `git diff --exit-code a7066e29 HEAD -- tests/oracles` | exit 0 | PASS |

### Gates measured by the orchestrator (not re-run by me)

| Gate | Result |
| --- | --- |
| Plan 25-19, full unit suite on the remote at `68076186` | exit 0; 487 files passed, 1 skipped; 16 361 tests passed, 173 skipped |
| Both acceptance runs (20-seed and collisions-on) at `68076186` | 21/21 each |
| Five traffic-on browser specs at `68076186` | passed (the populated Node=browser pin included) |
| D-09 soak listener at `68076186` | 1 message, max 1 in 4.5 s; only failure the frozen `d28OutsideShape` check recorded by plan 25-15 |
| Plan 25-20, `law-docking` and `save-load` specs | 12 passed (`85a7ac94`); `law-docking` 4 passed (`4ac3e108`) |
| Remote `verify` at `646b3cb8` (also covers 25-19's commits) | exit 0 |
| Security (`25-SECURITY.md`) | status verified, `threats_open: 0` (T-25-52 to T-25-56 included) |
| Nyquist validation (`25-VALIDATION.md`) | validated, compliant |

### Data-flow and wiring (Level 3 and 4)

- The comms clock flows from `createWorldView` (`commsClockStart`) through `commsClock(ctx)` into `communicate`, the stored `lastCommSent` and `lastCommHeard` entries, and the `commsMessage` control call to the player's radio events. Every hop is real code; the one production source of the offset is a module constant.
- The fine report flows from `due.status` and `due.fine` through `payFine`, the session's `dockReport`, `buildHomeModel` (`tagText`), `setHome` and the DOM block. The tag and the D-06 sentence read the same `legalStatusWord(due.status)`, so they cannot disagree.
- No hardcoded empty value or static stand-in was found on either path.

### Anti-Patterns

I scanned the 11 `src/` and `index.html` files that changed since the gap plans were planned (`eb83dac1..HEAD`) for `TBD`, `FIXME`, `XXX`, `TODO`, `HACK` and `PLACEHOLDER`: no matches, in the files or in the added lines, so the debt-marker gate does not fire. The review fixes of the first round (A1 to A4) stay in place.

### Probe Execution

No probe scripts are declared by this phase (`scripts/*/tests/probe-*.sh` is not used by it). Step 7c: not applicable.

## Human Verification Required

UAT items 1, 3, 5 and 6 passed in the live app and are not repeated. Two items need a person on the real display, because the code and tests for both exist and passed.

### 1. Re-test of UAT item 2 (the offence and the police response as played)

**Test:** In the live app, launch or Continue, fire a short burst on a clean trader with a patrol in sight, in the first seconds of the world.
**Expected:** The HUD line reads "Legal status: Offender"; F5 shows "Offender (15)" (7 from the offence the police saw, | 8 from the police answering the trader's distress call), not "Offender (7)"; the police offence line and the trader's distress call are on the radio in the first seconds; the police turn on you; the HUD message mix stays readable.
**Why human:** The Node twin and the traffic-on specs prove the status and the comms events. Legibility and timing on a real display are a visual judgement.

### 2. Re-test of UAT item 4 (the fine block)

**Test:** Dock at the main station as an offender the police marked for fines: once with too little money, once with enough.
**Expected:** A red-framed "GalCop Fine" block at the top of docked Home, with a dark red tint, red corner marks and yellow sentences. A red OFFENDER tag and the short-money sentence after a partial payment; a green CLEAN tag after a full one. The block stays until launch and is not shown after a clean docking.
**Why human:** The browser spec asserts the owner's colours as computed styles; whether the block is now noticeable is the owner's call (the reason the gap was opened).

## Gaps Summary

No gaps. All five roadmap criteria, both gap-closure truths and all eight requirement IDs are satisfied in the code, wired end to end and covered by tests that passed. The status is `human_needed` only because of the two re-tests above.

Minor observations, not gaps:

- E-300 residual (4): with several police ships inside one another's scanner range, one offence in one tick gives one radio line per ship where Oolite shows one. Recorded in FIDELITY, pinned by a test, not ported because it would run another ship's handler nested inside the sender's (D-16). If the radio feels noisy in the re-test of item 1, this is the known cause.
- E-376 (a rare repeated draw after a police role no record carries) and the missing interstellar space for the fine roll, from the first report, are unchanged and recorded.
- The soak's final world hash moved from `db51b3af` to `daf6ec0a` after plan 25-19; it is not a pinned value, and the plan records the cause (stored comms times on the comms clock, messages no longer held at a world's start).

---

_Verified: 2026-12-10_
_Verifier: Claude (gsd-verifier)_
_Skills read: principle-test-behavior-not-implementation, render-skills-pointer_
