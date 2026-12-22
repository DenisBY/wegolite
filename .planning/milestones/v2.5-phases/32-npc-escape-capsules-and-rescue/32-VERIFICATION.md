---
phase: 32-npc-escape-capsules-and-rescue
verified: 2026-12-21T15:20:00Z
status: passed
score: 5/5 must-haves verified
covered_files:
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-01-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-01-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-02-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-02-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-03-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-03-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-04-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-04-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-05-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-05-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-06-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-06-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-07-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-07-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-08-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-08-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-09-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-09-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-10-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-10-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-11-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-11-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-12-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-12-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-13-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-13-SUMMARY.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-14-PLAN.md"
  - ".planning/phases/32-npc-escape-capsules-and-rescue/32-14-SUMMARY.md"
  - "FIDELITY.md"
  - "index.html"
  - "src/app/session/event-router.ts"
  - "src/app/session/step-options.ts"
  - "src/content/generated/comms.json"
  - "src/sim/ai/priority/responses.ts"
  - "src/sim/ai/priority/trees.ts"
  - "src/sim/combat/scoop.ts"
  - "src/sim/combat/step.ts"
  - "src/sim/law/rescue.ts"
  - "src/sim/world/abandon.ts"
  - "src/sim/world/capsule.ts"
  - "src/sim/world/control-impl.ts"
  - "src/sim/world/crew-character.ts"
  - "src/sim/world/crew.ts"
  - "src/sim/world/eject.ts"
  - "src/sim/world/step.ts"
  - "src/ui/docked.ts"
  - "src/ui/rescue-report.ts"
  - "tests/ui/docked-report.test.ts"
covered_digest: "v4:sha256:52567feef00232d193c049b1980a70fb2768bd59a282bad8f1b1c3bda5acb52e"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 5/5
  gaps_closed: []
  gaps_remaining: []
  regressions: []
  human_items_resolved: 3
---

# Phase 32: NPC Escape Capsules and Rescue Verification Report

**Phase Goal:** NPC ships that are losing a fight abandon ship as in Oolite: the crew escapes in a capsule that flies to safety, the law destroys the empty hull, and the player can scoop the capsule and be paid for the rescue on docking
**Verified:** 2026-12-21T15:20:00Z (initial verdict 2026-12-21T12:45:00Z at be4ada68)
**Status:** passed
**Re-verification:** Yes, after the owner UAT and the Docking Report colour change (6c2f14ef)

All five roadmap success criteria hold in the code at HEAD 40a79683. Nothing failed. The initial verdict (be4ada68) was `human_needed` only for three owner UAT items; `32-UAT.md` (status complete, 3 passed, 0 issues) now records the owner's verdict on all three, so the human-verification section is empty. The initial verdict's remaining gates passed after it: `verify-full` on the remote at be4ada68 (exit 0; 234 Chromium e2e, the seam specs and the production smoke) and `npm run test:oolite-src` against the pinned tree 7437f22 (8 files, 1,629 tests, exit 0; run locally in Docker because the remote copy of the pinned tree is empty).

## Re-verification (2026-12-21, after the UAT)

**Change since the previous verdict** (`git diff be4ada68 HEAD -- . ':!.planning'`): commit 6c2f14ef (the Docking Report card is red only with a fine) and the wording of FIDELITY.md in e4260af0 (the reviewer records of E-456 and E-457 and E-301, already accepted in the initial report, Residual 1; a whole-file table re-padding makes the raw diff 870 lines, `--ignore-all-space` shows 5 rows). Files outside `.planning/`: `src/ui/docked.ts` (+3), `index.html`, `tests/ui/docked-report.test.ts` (+26), `tests/e2e/capsule-rescue.spec.ts` (+3), `CHANGELOG.md`, `FIDELITY.md`. No file under `src/sim/`, `src/content/`, `src/app/` or `tests/acceptance/` changed, so success criteria 1, 2, 3 (sim, settlement, texts), 4 (streams, budget) and 5 (acceptance harness, thresholds) rest on the code and evidence of the initial verdict unchanged.

**The colour change, verified in full.**

- The mark. `setHome` in `src/ui/docked.ts:143-148` sets or removes `data-fined` on the report block inside the `reportKey !== shownReport` branch: set when `fine !== null`, removed when `fine === null`. `reportKey` includes `fine?.status`, `fine?.tagText`, `fine?.lines`, so a report that changes from a fine to rescues alone (or to none) changes the key, re-enters the branch and drops the mark; a rescues-only to fine report sets it. A `null` report gives key `""`, hides the block, and the branch removes the mark (`fine` is `null`). The initial markup (`index.html:1799-1803`) has no `data-fined`, so a first report with no fine is green.
- The CSS. Every red rule of the card is now behind `[data-fined]` (`index.html:706-724`: frame and tint, both corner marks, header border and text), at specificity (0,3,0) over the green `.home-card` (0,1,0) and `::before/::after` rules. The green values (`border #2f8a47`, `background rgba(0, 10, 4, 0.78)`, `index.html:655-661`) are what the card shows without the mark. `.home-report-tag:not([data-legal-status="clean"])` (`index.html:727`) is the tag's own red; the tag is hidden without a fine, so it never shows on a green card. `rg home-report` over `src/` and `index.html`: `.home-report` is used by this one card only, so there is no other use of the red style.
- Tests, behaviour not implementation. `tests/ui/docked-report.test.ts` (12, run locally in Docker, passed) drives `setHome` and reads the mark back: rescues alone give no mark, a fine alone and rescues with a fine give it, and a later report with no fine drops it (the fine-to-no-fine transition). Both polarities are paired, so the test can see the attribute either way. The binding of the attribute to the colours is asserted in the browser by computed styles (no pixels, D-08): `tests/e2e/capsule-rescue.spec.ts` asserts the green frame `rgb(47, 138, 71)` and the green background for a rescues-only report, and `tests/e2e/law-docking.spec.ts` (unchanged, the red values `rgb(255, 59, 59)`, `rgba(60, 0, 0, 0.78)`, header and tag colours for a fine, and the red frame with the green CLEAN tag) still covers the red side. Both specs exit 0 on the remote at 6c2f14ef (orchestrator evidence, not re-run here).
- Documents agree with the code. `FIDELITY.md` row E-364 (line 345) says the block has "a red frame with a fine, a green one without (G-25-4, plan 25-20; owner, 2026-12-21)", the tag "shown only with a fine", and lists `tests/ui/docked-report.test.ts`. Its code reference `src/ui/docked.ts:158` is the line of the `reportLines?.replaceChildren(...)` statement that renders the rescue lines before the fine's lines, the same statement the row described at `:155` before the three added lines, so the reference moved by exactly the change and is right. `PROJECT.md:442` (Key Decisions, "The fine is reported in a block on docked Home") ends with the 2026-12-21 amendment "the card is red only when there was a fine; a report of rescues alone keeps the green card, because a reward must not look like an alarm" and is consistent with the code. `CHANGELOG.md` (Unreleased, Changed) says "It is red and shows the legal-status tag only when you were fined; otherwise it is green." Plan 32-12's must-have (D-11: rescue lines first, tag only with a fine) is unchanged and its "keep the existing red styling for the fine" instruction still holds.
- Local checks at HEAD (Docker, targeted): `tests/ui/docked-report.test.ts` (12), `tests/ui/rescue-report.test.ts`, `tests/ui/station-footer.test.ts`, `tests/ui/game-over.test.ts`, `tests/compliance.test.ts`, `tests/guards/status-panel-single-source.test.ts` (the files that read `index.html`): 5 files, 75 tests passed; `docker compose run --rm typecheck` printed no error.

**Human-verification evidence (`32-UAT.md`, complete, 3 passed, 0 issues, 2026-12-21).** (1) Capsule hint wording: pass; note: the hint shows near any capsule, with or without Fuel Scoops, so the UAT test text "when Fuel Scoops are fitted" was imprecise (the code behaviour is unchanged and was not the owner's complaint). (2) Docking Report card frame: pass; the owner first saw the card in red with rewards only and asked for another colour, which is the change verified above (green without a fine, red with one); the owner then sent a screenshot of the green card without a typed verdict and it was recorded as a pass and the owner told so. This verdict rests on a screenshot reply, not on an explicit statement, and is the weakest of the three. (3) Collapse explosion look: pass.

**Recorded by the orchestrator afterwards.** `verify` at 6c2f14ef passed on the remote (exit 0; 19,611 unit tests and the 348 of the second run, 33 e2e, 973 s); it was still running when this re-verification was written. The remote specs `capsule-rescue` and `law-docking` at 6c2f14ef passed (exit 0). Nothing in this report depends on `verify` finishing, because the only change since be4ada68 is the UI colour and the changed spec is the one already run.

## Goal Achievement

### Observable Truths

| # | Truth (ROADMAP success criterion) | Status | Evidence |
| - | --------------------------------- | ------ | -------- |
| 1 | An NPC with an escape pod ejects a capsule by Oolite's energy trigger and chance per laser hit; the abandoned ship becomes an unpowered hulk that leaves its group and AI; an abandoned police ship or police-class defender destroys its hull 10 s after ejecting, other hulks drift; shooting the hulk still pays its bounty | VERIFIED | `shouldAbandon` (`src/sim/world/abandon.ts:142-165`) is Oolite's `ShipEntity.m:11569` test: energy < max/8, or < 64 and < 2x the damage; `npcHasEscapePod` (fuzzy roll in `pod-fit.ts`); `(draw & 3) == 0` from a stateless "abandon" fork keyed by ship, tick and hit ordinal. It is called from `postCombatReactions` (`src/sim/combat/step.ts:1210`) after the owner filter, and runs only when `combat.ejection` is set, which `buildStepOptions` does when the crew tables exist (`src/app/session/step-options.ts:536`; `crewContentOf` in `sim-driver.ts:232`). `abandonShip` (`abandon.ts:371-437`) follows `ShipEntity.m:11576-11638`: crew, `launchCapsule`, `hulk = true`, `shipLaunchedEscapePod` delivered inline before `ai = null`, IDLE, `CLASS_CARGO`, speed 0, leaves group and owner, releases escorts and queued escorts. The police and defence trees run `standardShipLaunchedEscapePod` (`responses.ts:760-764`), which calls `startSelfDestruct` (10 s = `SELF_DESTRUCT_TICKS`, `control-impl.ts:692-700`, saturating at uint32); `stepSelfDestructs` (`world/step.ts:575-592`) kills it with no killer. Hulk bounty: `settleKill` carries `hulk` through `killVictimOf` (`kill-credit.ts:48`) and `bounty.ts:55` pays full bounty and counts it. Targeted tests pass locally in Docker: `abandon.test.ts` (66), `hulk-motion.test.ts` (7), `escort-capsule.test.ts` (5), `bounty.test.ts`, `ejection-switch.test.ts` (7, includes the app's step options). Companion ejection run (remote, `49f590b2`): 9 abandonments, 6 police hulks destroyed at exactly T + 1,200 with no credit, trader-mother hulks persisted. |
| 2 | The capsule flies Oolite's shuttle AI to the main station or the planet and leaves the system there with its crew; no capsule or hulk shows a faulted AI or a silent idle in the traffic acceptance run | VERIFIED | `abandonShip` launches the capsule with `createShuttleAi(tick + 1)`. The `shuttle` priority list (`src/sim/ai/priority/trees.ts:1321-`) ports `oolite-shuttleAI.js:48-99` (flee combat, leave hostile station, dock when near else approach, land when near the planet, select a destination). `shuttle.test.ts` (8, local, 20 s) docks a capsule at the main station and lands one on the planet, leaving with no kill, hit or debris, and keeps a capsule near the planet flying to its station. The companion run (remote): one capsule docked (Lave 134), one landed (Lave 137), the rest scooped or destroyed, `cohort faults: none`, `handlerless hulks: none`, `seedBreaches R1 to R8: none`. Traffic run at HEAD (orchestrator evidence): exit 0, `shipsPerTree.shuttle` 1 in 3 of 20 seeds, 0 violations. |
| 3 | With Fuel Scoops the player scoops a capsule; on docking the rescue is settled by Oolite's rules (insurance, capture bounty, or one tonne of Slaves) with Oolite's rescue texts and a generated crew name | VERIFIED | Scoop: `scoop.ts` accepts a live capsule (`isEscapeCapsule`), keeps its crew in `HoldPod.crew` (copy, `scoop.ts:421-468`); the HUD line follows `ShipEntity.m:11321-11328` (`scoopedCrewLine`, `event-router.ts:384-430`). Docking: `settleHold` runs before `unloadHold` (`event-router.ts:537, 712-715`), the order of `PlayerEntity.m:6325-6340`. `settleRescuees` (`src/sim/law/rescue.ts:164`) is line for line `PlayerEntityContracts.m:61-135`: the four branches, `(5+government) x legal`, `10 x insurance`, capture when `government > (draw & 7)` or `reward >= insurance`, one tonne of Slaves otherwise, with the `-alt` amounts the right way round. Texts: `src/content/generated/comms.json` holds the `rescue-reward-for-*`, `capture-reward-for-*` (plain and `-alt`) and the three scoop texts, matching `descriptions.plist:542-544, 2127-2136`; `rescueLines` (`src/ui/rescue-report.ts`) fills them with a generated name and description (`crewName`, `crewDescription`). Local Docker tests pass: `rescue.test.ts` (22), `scoop-capsule.test.ts` (7), `rescue-report.test.ts` (13), `crew-character.test.ts`, `crew-name.test.ts`. Browser: `tests/e2e/capsule-rescue.spec.ts` scoops three capsules, docks, and asserts the two report lines, the credits, `cargo { slaves: 1 }` and an empty hold (passed in remote `verify`). |
| 4 | A destroyed capsule shows the "Collapse" explosion (recorded divergence, D-06); abandonment and crew draw only from new stateless keyed streams; the entity budget and debris reserve are recomputed with capsules and hulks; the stale "nothing ejects" FIDELITY rows are closed | VERIFIED (look: owner UAT test 3, pass) | Collapse: `src/render/bodies/collapse.ts` and `explosions.ts` (the capsule's collapse, D-06 amended), `tests/e2e/capsule-collapse.spec.ts`. Streams: `v25-seams-tripwire.test.ts` passes (the "abandon", "crew", "podfit" and "rescue" purposes each have exactly one consumer: `abandon.ts`, `crew-character.ts`, `pod-fit.ts`, `escape-pod.ts`; "settle" is keyed in `rescue.ts`), and no stored stream moves. Budget: `debris-reserve.test.ts` passes locally; `POPULATION_DEBRIS_RESERVE` stays 104 (W 21; with one capsule more per worst kill W 22 still gives 104, plan 32-14 task 2). The wreck gate now shares the 95 % debris gate (plan 32-03; the todo `2026-12-11-wrecks-never-spawn-in-busy-systems.md` is in `todos/completed`). `shouldAbandon` also asks `debrisAdmitted` before launching. FIDELITY: E-195 now states the pod fit and the abandonment; no row still says nothing ejects (rg over FIDELITY.md and src); new rows E-447 to E-457 record the divergences. |
| 5 | The 20-seed, collisions and traffic runs, rerun on the remote, pass against their frozen thresholds | VERIFIED (orchestrator evidence, not re-run here) | Given at HEAD be4ada68 (exit 0): `npm run test:acceptance` and `npm run test:acceptance:traffic` (1,953 s); at 08517b37 the collisions run and the companion ejection run. Plan 32-14 reports the same three at `3dac7e5c`. Frozen harness: `git log` shows no change to `tests/acceptance/**` or its thresholds since Phase 26 (`0b540529` is the last), and the frozen-harness guard is unchanged. Note: the 20-seed and collisions harnesses never set `combat.ejection` (by design, the harnesses are frozen); only the traffic twin abandons, so the abandonment evidence is the traffic run (3 shuttle capsules in 20 seeds) plus the companion ejection run. |

**Score:** 5/5 truths verified (0 present, behavior-unverified)

Every behavior-dependent truth (inline `shipLaunchedEscapePod` before the AI is nulled, hulk leaves group and owner, 10 s self-destruct without credit, hold-before-unload settlement) has a passing named behavioural test; none rests on symbol presence.

### Deferred Items

None. The residuals below are recorded by the phase itself and none is a success-criterion gap.

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `src/sim/world/abandon.ts` | Oolite's `abandonShip` and the energy test | VERIFIED | 437 lines, substantive, wired from `combat/step.ts:1210/1237` |
| `src/sim/world/capsule.ts`, `eject.ts` | Capsule model and launch | VERIFIED | `launchCapsule` used by `abandonShip`; `isEscapeCapsule` used by scoop and tow |
| `src/sim/world/crew-character.ts`, `crew.ts` | Crew character, name and description | VERIFIED | `makeCrew` called by `abandonShip`; `CrewRecord` carried through the hold |
| `src/sim/ai/priority/trees.ts` (`shuttle`), `responses.ts` | Shuttle AI and the escape-pod response | VERIFIED | Tree registered (`createShuttleAi`), self-destruct under `selfDestructAbandonedShip` |
| `src/sim/combat/scoop.ts` | Scoop of a capsule with its crew | VERIFIED | Crew copied into the hold record |
| `src/sim/law/rescue.ts` | `settleRescuees` | VERIFIED | Matches `processEscapePods`; called by `event-router.ts:544` |
| `src/ui/rescue-report.ts` | Rescue lines of the Docking Report | VERIFIED | Wired through `dockReportOf` into `ctx.core.dockReport` |
| `src/content/generated/comms.json` | Surname tables, rescue and scoop texts | VERIFIED | Texts match `descriptions.plist` |
| `src/render/bodies/collapse.ts` | Capsule Collapse explosion | VERIFIED (look: owner UAT test 3, pass) | Spec asserts probe, not pixels |
| `src/ui/docked.ts` (`data-fined`), `index.html` (`[data-fined]` rules) | Docking Report card red only with a fine | VERIFIED | Re-verification above; wired through `setHome`, covered by `docked-report.test.ts` and both e2e specs |
| `src/app/session/step-options.ts` | The switch `combat.ejection` | VERIFIED | Set only with crew tables |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `combat/step.ts` `postCombatReactions` | `abandonShip` | `shouldAbandon` stream | WIRED | `step.ts:1210-1248`, same-tick `shipAttacked` delivered inline first |
| `buildStepOptions` | `combat.ejection` | `ai.crew` from `crewContentOf` | WIRED | `step-options.ts:536`; `sim-driver.ts:232` |
| `abandonShip` | shuttle AI | `createShuttleAi(tick + 1)` into `launchCapsule` | WIRED | `abandon.ts:404` |
| `abandonShip` | police self-destruct | `deliverAiEventNow(shipLaunchedEscapePod)` then `standardShipLaunchedEscapePod` then `startSelfDestruct` then `stepSelfDestructs` | WIRED | event reaches the handler before `ai = null` |
| player scoop | hold with crew | `HoldPod.crew` | WIRED | `scoop.ts:421-468` |
| docking | settlement then report | `settleHold` before `unloadHold`; `dockReportOf` | WIRED | `event-router.ts:712-715`; spec `capsule-rescue` |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| Docking Report colour | `fine` of the `DockingReport` | `dockReportOf` through `setHome`, set and removed with the report key | Yes (fine from the docking fine, null without) | FLOWING |
| Docking Report rescue lines | `settled.records` | `settleRescuees(combat.hold, system.government, worldSeed, tick)` over holds filled by `scoop.ts` | Yes (crew from `makeCrew` at abandonment) | FLOWING |
| HUD scoop line | `crew` of the scooped body | capsule `crew` from `launchCapsule` | Yes | FLOWING |
| Capsule crew | `makeCrew(...)` | stateless "crew" stream and the compiled crew tables | Yes | FLOWING |

### Behavioral Spot-Checks (local, Docker, targeted)

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Abandon, hulk, switch, scoop, settlement, report | `docker compose run --rm test npx vitest run tests/sim/world/abandon.test.ts tests/sim/world/ejection-switch.test.ts tests/sim/world/eject-capsule.test.ts tests/sim/combat/scoop-capsule.test.ts tests/sim/law/rescue.test.ts tests/ui/rescue-report.test.ts tests/sim/world/escort-capsule.test.ts tests/sim/world/hulk-motion.test.ts` | 8 files, 139 tests passed | PASS |
| Bounty, reachability, debris reserve, stream tripwire | `... tests/sim/law/bounty.test.ts tests/guards/ai-reachability.test.ts tests/sim/world/population/debris-reserve.test.ts tests/guards/v25-seams-tripwire.test.ts` | 4 files, 65 tests passed | PASS |
| Shuttle AI dock and land, tow, capsule, crew, name | `... tests/sim/ai/priority/shuttle.test.ts tests/sim/world/tow-capsule.test.ts tests/sim/world/capsule.test.ts tests/sim/world/crew-character.test.ts tests/ui/crew-name.test.ts` | 5 files, 70 tests passed | PASS |

### Probe Execution

SKIPPED: the phase declares no `scripts/*/tests/probe-*.sh` probe.

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
| ----------- | ------------ | ----------- | ------ | -------- |
| AI-10 | 32-02, 32-03, 32-07, 32-09, 32-10, 32-14 | NPC escape pod ejection by Oolite's rules; hulk; police hull self-destruct after 10 s; other hulks drift | SATISFIED | Truth 1 |
| AI-17 | 32-01, 32-04, 32-05, 32-06, 32-07, 32-08, 32-11, 32-13, 32-14 | Escape capsule flies the shuttle AI to the main station or the planet and leaves the system there | SATISFIED | Truth 2 |
| LAW-05 | 32-01, 32-02, 32-08, 32-11, 32-12, 32-13, 32-14 | Scoop NPC capsules, reward on docking by Oolite's rules with Oolite's texts and generated names | SATISFIED | Truth 3 |

All three IDs of the phase appear in the PLAN frontmatter and in `.planning/REQUIREMENTS.md` (lines 35-37, marked `[x]`; traceability rows 103-105, "Complete"). The REQUIREMENTS.md "possible split" note (LAW-05 first, AI-10 and AI-17 second) did not apply: the phase ran unsplit. No orphaned requirement is mapped to Phase 32.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| (92 changed `src/`, `tools/`, `scripts/` files) | n/a | `TBD`, `FIXME`, `XXX` in added lines | none | 0 hits. The only `PLACEHOLDER` hit is the `%@` regex constant in `rescue-report.ts`, not a stub. |

No stub, empty implementation or hollow prop found in the phase's artifacts.

### Residuals Reported by the Phase (non-blocking, for the orchestrator's record)

1. FIDELITY rows E-456 (a scooped capsule relaunches at full energy) and E-457 (a ship that abandons during its station launch loses its launching state) were recorded by the second fix pass as divergences marked "unreviewed". Resolved by the orchestrator after this verdict: the fix review's rounds 2 and 3 of 2026-12-21 agreed to both rows, and each row's reviewer record now says so (32-REVIEW-FIX.md, "Fix review rounds 2 and 3").
2. EX-07 (report only): the ejection soak classifies a once-towed capsule that later disappears for any reason as "scooped". The classification sits in `tests/measure/ejection-soak.measure.ts`, which the frozen-harness guard does not pin; a follow-up would classify by the tow state at the moment of disappearance.
3. The `docked` floor of the companion run rests on one capsule in two worlds, as plan 32-14's design finding says; 6 of 9 capsules were scooped by NPCs. It passed, but is tight.
4. Open todo `2026-12-21-cargo-pod-owner-during-and-after-a-tow.md` (EX-10 residual for cargo pods, not capsules).
5. Plan 32-14 notes that the police self-destruct floor is not applied in the companion run (`SELF_DESTRUCT_FLOOR_APPLIES` false); it was observed anyway in 6 cases, and is unit-tested (`control.test.ts`, `abandon.test.ts`).

### Human Verification

None open. The three owner items of the initial verdict were walked through in `32-UAT.md` (complete, 3 passed, 0 issues): the capsule hint wording (D-13), the Docking Report card frame (accepted after the colour change; the verdict of that test is a screenshot reply, see the re-verification) and the Collapse look (D-06).

### Gaps Summary

No gaps. Every success criterion has code, wiring and behavioural tests that pass in Docker locally, and the remote acceptance, `verify`, `lint`, collisions and companion runs given by the orchestrator are green. `npm run test:oolite-src` and `verify-full` passed afterwards (see the summary above). The digest was refreshed with `verification.fingerprint` after e4260af0: of the covered files only FIDELITY.md changed since be4ada68, in the wording of E-301 and the reviewer records of E-456 and E-457 (Residual 1). The three owner UAT items are closed by `32-UAT.md`. Open for the orchestrator only: the result of `verify` at 6c2f14ef, still running when this was written. Digest refreshed with `verification.fingerprint` after adding `src/ui/docked.ts`, `index.html` and `tests/ui/docked-report.test.ts`.

---

_Verified: 2026-12-21T15:20:00Z (re-verification; initial 2026-12-21T12:45:00Z)_
_Verifier: Claude (gsd-verifier)_
