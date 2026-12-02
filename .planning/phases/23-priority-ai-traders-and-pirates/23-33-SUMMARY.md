---
phase: 23-priority-ai-traders-and-pirates
plan: 33
subsystem: sim/ai (the priority AI's escort tree, its whole-timeline replays and the event-delivery record)
tags: [ai-02, ai-03, d-16, d-17, d-21, d-22, priority-ai, oolite-port, replay, escort-tree, fidelity]
requires:
  - phase: 23-23
    provides: replayTimeline (the per-think comparison unit, the residual list), TREES and TREE_STARTS for the trader trees
  - phase: 23-12
    provides: TREE_CONSTANTS with the escort tree id and its flag scanIgnoresUnpowered
  - phase: 23-34
    provides: groupLeader as Oolite's weak leader reference, sharedParam for started priority ships only
  - phase: 23-35
    provides: offerEscort, the script-side target clear and its held-wormhole loss
  - phase: 23-22
    provides: the D-17 FIDELITY row text
provides:
  - "src/sim/ai/priority/trees.ts: the escort tree (oolite-escortAI.js) and its start under the tree id escort; TREE_IDS and TreeId"
  - "tests/sim/ai/priority/escort.replay.test.ts: the startup pair in both id orders and every escort and group fixture replayed whole"
  - "tests/sim/ai/priority/d16.replay.test.ts: the D-16 same-tick pair, the D-21 self-delivery fixtures and the D-22 fixtures, with the inline-delivery mutation"
  - "tests/sim/ai/priority/residuals.ts: the measured D-16 residual list, each entry of a D-21 kind checked against the oracle's order"
  - "replayTimeline: the D-02 wormholes, noteDistraction as the world's D-22 member, exclusions that stop dependent ships, readShared, inlineDepth and queuedSelf"
  - "FIDELITY.md: rows AI event delivery order (D-16, D-21), Mutual kill in one tick, the comms throttle at the start of a world; the escort-release row amended; excerpts E-300 to E-303"
affects: [23-24, 23-25, 23-26, 23.1]
actuals:
  tokens: 35700 # chars/4 over the realized diff (142,825 chars of git diff 80b1c883..2eed82ea)
  tasks: 3
  commits: 3
plan_head_before: 80b1c883fc2cf5e829b6a514b6bf2bb63b699df3
plan_head_after: 2eed82ea
tech-stack:
  added: []
  patterns:
    - "A shared residual table (tests/sim/ai/priority/residuals.ts) with a D-21 kind per entry, the kind derived from the oracle's own order in a test, so a residual of a kind D-21 does not name cannot be pinned"
    - "The replay's world side mirrors the world's rules where the oracle records no call: the D-02 wormhole handed to followers, the held-wormhole clear, noteDistraction"
key-files:
  created:
    - tests/sim/ai/priority/escort.replay.test.ts
    - tests/sim/ai/priority/d16.replay.test.ts
    - tests/sim/ai/priority/residuals.ts
  modified:
    - src/sim/ai/priority/trees.ts
    - src/sim/ai/priority.ts
    - tests/sim/ai/priority/replay.ts
    - tests/sim/ai/priority/trees.replay.test.ts
    - FIDELITY.md
key-decisions:
  - "The escort start is the trader start's shape: playerRoleAssessment (the constructor's :63) with playerRoleKnown set back to false, setCommunicationsRole(escort) with no personality match chance, the flag as a tree constant, setPriorities(escort)"
  - "escort/escort-dock's clearance think (ship 1, tick 273) is an explicit exclusion that stops the two escorts with it: the D-01 stand-in replaces escort release on clearance, so no escortDock reaches them; the test asserts the mother's own think matches and the first difference is escort 2's wake"
  - "The D-21 residual kind self-order covers any recipient Oolite served before the sender's own self event in the same think (a group member, the mother of an escort offer, the target of a distraction, the escorts of a jump), as the oracle's order shows; D-21 words it for group members"
  - "Four FIDELITY rows, not three: the comms throttle at the start of a world, owed by plan 23-15, is recorded here as the orchestrator asked"
patterns-established:
  - "replayTimeline(fixture, { treeOf: escortTreeOf }) replays traders and escorts together; plan 23-24 and Phase 23.1 can pass their own treeOf"
requirements-completed: [AI-02, AI-03]
coverage:
  - id: D1
    description: "The escort tree and its start in TREES and TREE_STARTS; the leader-first and escort-first startup pair and escort/formation replay whole with no residual; a sharedParam that answers for an unstarted leader fails the escort-first start"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/escort.replay.test.ts#the escort and its leader start in both id orders and fly formation (Task 1, tracer)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every escort and group fixture (19) replays think by think up to its pinned residuals, escort/escort-dock's one exclusion explicit and still differing; the mother leaving the universe takes the escorts out of their escort branch"
    requirement: AI-03
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/escort.replay.test.ts#every escort and group fixture replays whole (Task 2)"
        status: pass
    human_judgment: false
  - id: D3
    description: "D-16 same-tick pair in both id orders, D-21 self-delivery (six fixtures, no self residual, inline-delivery mutation), D-22 stand-down and distraction, every residual of a D-21 kind"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/d16.replay.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "FIDELITY rows for event delivery (D-16, D-21), the escort release and acceptance, the D-17 mutual kill and the comms throttle at the start of a world, with verbatim excerpts E-300 to E-303"
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts (OOLITE_SRC at the pinned tree, 24 of 24, verbatim case run)"
        status: pass
    human_judgment: false
duration: about 30 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 33: The escort tree, its replays and the event-delivery record Summary

**Oolite's escort AI is frozen data under the tree id `escort` with its start in Oolite's order; the startup pair replays draw for draw in both id orders, all 19 escort and group fixtures and the D-16, D-21 and D-22 cases replay whole through the priority module (one D-01 exclusion), and the remaining event-order residuals, all of D-21's kinds, are pinned and recorded in FIDELITY.md with the escort-release, mutual-kill and comms-window rows.**

## Performance

- **Duration:** about 30 min
- **Started:** 2026-12-02T14:21:46Z
- **Completed:** 2026-12-02T14:51:11Z
- **Tasks:** 3 of 3
- **Files:** 8 (3 created, 5 modified)

## Accomplishments

- **The escort tree.** `TREES.escort` is `oolite-escortAI.js:37-121` line for line (the losing and mothership-combat entries, its own combat, the wormhole and formation entries, then docking, the escort offer, the friendly station, a jump out and the witchpoint). `TREE_STARTS.escort` runs the constructor's `playerRoleAssessment` and sets `playerRoleKnown` back to false (`oolite-priorityai.js:63`), then `setCommunicationsRole("escort")` (`:34`), the flag `scanIgnoresUnpowered` as plan 23-12's tree constant (`:35`) and `setPriorities` (`:37`). `TREE_IDS` and `TreeId` name the four tree ids. The trees' totality property (200 cases per tree) now covers the escort tree.
- **The startup pair.** `group/startup-leader-first` and `group/startup-escort-first` replay draw for draw: the escort that starts after its leader copies the leader's role through `sharedParam` without a draw (1 draw, its wake); the one that starts before its leader finds no started component and draws its own (2 draws). No port change was needed: plan 23-34's `sharedParam` answers only for a started priority ship.
- **Every escort and group fixture** (10 escort, 9 group) replays think by think through the whole module, one case per file (a count against the directories), with every ship that has an AI replayed. `escort/mother-killed` and `escort/mother-retired` take the escorts out of their escort branch; `escort/scan-ignores-pod` scans past the pod.
- **D-16, D-21, D-22** (`d16.replay.test.ts`): the same-tick pair in both id orders (both wakes at tick 321 compared, the residual running requester to member in each order); the six self-delivery fixtures with no self event left to the drain and no self residual; `trader/repels-attacker` now with its two escorts replayed (their drain-time `shipTargetLost` and `helpRequestReceived` handler runs compared against the oracle's nested ones) and `group/attacker-distracted`.
- **The residual list** (`residuals.ts`): 21 entries over 11 fixtures, each of a D-21 kind, the kind checked against the oracle's own order by a test (self-order when the sender's own self event follows it in the same think, else FIFO). No entry is of the steer-then-think kind: no recorded fixture isolates it.
- **FIDELITY.md:** the row "AI event delivery order (D-16, D-21)" (the measured lists quoted, the budget-dropped engine-side write, the unstarted ship's kept write, the depth-capped target clear as a 23.1 check, the start order); the escort-release row amended (Mechanic widened to escort acceptance, `offerToEscort`; faithful through the weak leader reference, `OOShipGroup.m:146-158`; the jumped leader; plan 23-35's escort-offer differences with the round-5 reason; plan 23-21's owner lethal hit); "Mutual kill in one tick" (D-17, plan 23-22's text); the comms throttle at the start of a world (plan 23-15). Excerpts E-300 to E-303, checked verbatim against the pinned tree.

## Task Commits

1. **Task 1: the escort and its leader start in both id orders and fly formation (tracer)** - `2f4624bd` (feat)
2. **Task 2: every escort and group fixture, and the D-16, D-21 and D-22 replays** - `634355ca` (test)
3. **Task 3: the event-delivery, escort-release and mutual-kill records** - `2eed82ea` (docs)

Tracer gate (Task 1): the tracer's verify (`escort.replay.test.ts`, 5 tests) and `tests/sim/ai/priority` with the AI-zone and unspawned guards (23 files, 767 tests) ran green before Task 2.

## The fixes the replays found

No divergence in a production module: the escort tree, its start and every port function it reaches matched the oracle on the first run once the replay could see the world's side. The replay harness needed four world rules it did not have yet (plan 23-23 had no escort or group fixture to need them):

| Fixture | First difference | Fix (in the harness, `tests/sim/ai/priority/replay.ts`) |
|---|---|---|
| `escort/wormhole-suggested`, `escort/witchspace-entry-requested` | tick 2462 ship 2 sets `[]` where the oracle flew to the wormhole; then its wake 7232 against 2535 | the D-02 stand-in's wormhole: an `exitSystem` that answers true opens a wormhole named by the jumper's id where it stood; Oolite's `{ ref: "wormhole:N" }` maps to its opener; a recorded `wormholeSuggested` makes the world's `suggestWormhole` writes (target cleared, held-wormhole marker, the follower's copy); the replay's `setTarget(0)` posts the target-less `shipTargetLost` for a held wormhole, as `control-impl.ts` does |
| `group/attacker-distracted` | tick 200 ship 1 calls held `noteDistraction`, which Oolite never records as a call (`:1062-1074` is script-side) | `noteDistraction` posts `shipAttackerDistracted` to the actor's current target when a live ship, the world's D-22 member |
| `group/attacker-distracted` | `parameter oolite_lastAssist (not decoded)` | `oolite_lastAssist` joins the decoded state |
| `escort/escort-dock` | tick 273 ship 2 wake 7232 against 346 | not a port fault: the recorded D-01 divergence (escort release on clearance); an explicit exclusion, which now stops the dependent escorts (`TimelineExclusion.stops`) |

No fixture was edited.

## Residuals (pinned, `tests/sim/ai/priority/residuals.ts`)

| Fixture | Tick | From to | Event | D-21 kind |
|---|---|---|---|---|
| `escort/mother-attacked` | 31 | 3 to 2 | `helpRequestReceived` | self-order |
| `escort/mother-attacking` | 31 | 3 to 2 | `helpRequestReceived` | self-order |
| `escort/offer-accepted` | 91 | 2 to 1 | `shipAcceptedEscort` | self-order |
| `escort/wormhole-suggested`, `escort/witchspace-entry-requested` | 2462 | 1 to 2, 1 to 3 (the jump) | `wormholeSuggested` | self-order |
| the same two | 2462 | 1 to 2, 1 to 3 (`notifyGroupOfWormhole`) | `wormholeSuggested` | fifo |
| `group/attacker-distracted` | 200 | 1 to 2 | `distressMessageReceived`, `shipAttackerDistracted` | self-order |
| `group/distress` | 130 | 1 to 2 | `distressMessageReceived` | fifo |
| `group/help-member-self` | 321 | 2 to 1 | `helpRequestReceived` | self-order |
| `group/help-member-self` | 321 | 2 to 3 | `helpRequestReceived` | fifo |
| `group/help-same-tick-low-first` | 321 | 1 to 2 | `helpRequestReceived` | fifo |
| `group/help-same-tick-high-first` | 321 | 2 to 1 | `helpRequestReceived` | fifo |
| `trader/repels-attacker` | 31 | 3 to 2 | `helpRequestReceived` | self-order |
| `trader/repels-attacker` | 61 | 1 to 2, 1 to 3 | `shipTargetLost` | fifo |

Every other escort and group fixture replays with an empty list. Each recipient's handler run in the drain matches the oracle's nested one, so every residual is a difference of order, not of outcome.

## Mutations

- A `sharedParam` that answers for a leader that has not started fails `group/startup-escort-first` at tick 0 ship 1, site "cross-ship effects" (the escort makes the unstarted leader draw a role and writes it), in the test.
- Self-addressed events queued instead of delivered inline (`inlineDepth: 0`): every one of the six self-delivery fixtures then shows queued self events (`queuedSelf` not empty), in the test; `trader/jump-blocked` also diverges at tick 2462 ship 1 on its calls (the `shipWitchspaceBlocked` handler's fly-away runs after the behaviour's calls), in the test. Worth knowing: for `helpRequestReceived` and the script-side `shipTargetLost`, a delivery in the drain right after the think leaves the same think-level result, because the handler only asks for an earlier wake and the earlier wake wins either way; that is why the D-21 cases also check that no self event reaches the drain.
- The residual kinds: a pinned kind that the oracle's order contradicts fails the classification test. Reading the oracle's order while writing the table moved `group/attacker-distracted`'s two entries and the jump's two `wormholeSuggested` from fifo to self-order (the sender's own self event follows them in Oolite); the test then passed on its first run.

## TDD Gate Compliance

- **Task 1** (tracer, `feat`): the escort tree and start went in with their test; the replays were green on the first run.
- **Task 2** (`tdd="true"`): RED was the first run of `escort.replay.test.ts` with one case per fixture, before any harness change: 11 of 28 failed on their planned assertions (for example `escort/wormhole-suggested` "tick 2462 ship 2 sets: [] != [setDestination ...]", `group/attacker-distracted` "tick 200 ship 1 calls: [broadcastDistressMessage, noteDistraction, requestHelpFromGroup] != [broadcastDistressMessage, requestHelpFromGroup]", and the residual lists not yet pinned). The run was not captured as a classifier record, so there is no `RED_EVIDENCE_OK` verdict; the semantic assessment is that each target ran and failed on its replay assertion for the intended reason (the world's side missing from the harness, or an unpinned residual). The fixes were all in the test harness, so Task 2 has one `test(23-33)` commit and no `feat`/`fix` commit: there was no production divergence to fix. This is a gate deviation, recorded here.
- **REFACTOR:** none.

## Files Created/Modified

- `src/sim/ai/priority/trees.ts` - the escort list and start, `TREE_IDS`, `TreeId`; header section on the escort tree.
- `src/sim/ai/priority.ts` - doc only: the tables hold the escort tree.
- `tests/sim/ai/priority/escort.replay.test.ts` - the tracer, the 19 whole replays, the exclusion, the mother-gone cases.
- `tests/sim/ai/priority/d16.replay.test.ts` - the D-16, D-21 and D-22 cases, the mutations, the residual-kind checks.
- `tests/sim/ai/priority/residuals.ts` - the pinned residual list with D-21 kinds.
- `tests/sim/ai/priority/replay.ts` - `readShared`, `inlineDepth`, `queuedSelf`, `TimelineExclusion.stops`, the wormholes, `noteDistraction`, `oolite_lastAssist`; `escortTreeOf`, `divergenceLine`, `residualProblems`, `nestedToOthers`, `PinnedResidual` exported.
- `tests/sim/ai/priority/trees.replay.test.ts` - the totality property over `TREE_IDS`; the cross-references to this plan's files.
- `FIDELITY.md` - three rows, the amended escort-release row, excerpts E-300 to E-303.

## Decisions Made

See `key-decisions`. No PROJECT.md row: every FIDELITY divergence row quotes an existing Key Decisions row ("(b) Update all entities, then think all, with AI events queued first in first out" for D-16; "NPC witchspace exit stand-in (Phase 23, D-02)" for the escort release, whose one in-reach difference is the jumped leader; "Kill notifications and events (D-04, D-05)" for D-17; "World lifecycle and epoch bump points" for the comms window, whose cause is the world tick starting at 0). No CHANGELOG entry: AI ships stay off in ordinary play until Phase 23.1's switch-on, so nothing a player sees changes.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] The replay had no world side for the escort and group fixtures**
- **Found during:** Task 2
- **Issue:** the wormhole fixtures, the distraction and an undecoded parameter failed in the harness, not in the port (table above).
- **Fix:** the four harness rules above, each mirroring the world's code (`departure.ts` `suggestWormhole`, `control-impl.ts` `setTarget` and `noteDistraction`).
- **Files modified:** `tests/sim/ai/priority/replay.ts`
- **Committed in:** `634355ca`

**2. [Rule 3 - Blocking] `escort/escort-dock` cannot replay whole**
- **Found during:** Task 2
- **Issue:** the plan expects every escort and group fixture to replay; this one records Oolite's escort release on docking clearance, which the D-01 stand-in replaces (a recorded divergence).
- **Fix:** an explicit exclusion of the mother's clearance think that stops the two escorts with it, tested to still differ there and only at the escorts.
- **Committed in:** `634355ca`

**3. [Rule 2 - Missing record] The comms throttle row of plan 23-15**
- **Found during:** Task 3 (named by the orchestrator)
- **Issue:** plan 23-15 owed a FIDELITY row for the session-start comms window and left it to this plan's excerpt numbering.
- **Fix:** the fourth row with excerpt E-303.
- **Committed in:** `2eed82ea`

**4. [Rule 2 - Scope note] A shared residual module**
- `tests/sim/ai/priority/residuals.ts` is not in the plan's file list: both new test files and the FIDELITY row read one table, so the pins live once.

---

**Total deviations:** 4 (2 blocking, 2 records). **Impact:** no production fix, no scope change beyond the owed comms row.

## Issues Encountered

- The worktree guard refuses heredocs and some compound shell commands; edits went through the Write and Edit tools and scripts in the scratchpad.
- No recorded fixture reaches the escort configurations' own target clears (`oolite-priorityai.js:4042`, `:4056`, `:4158`, `:4170`): every escort fixture's escort keeps an aggressive target or has none. The self-delivery list therefore holds the script-side clears of `trader/repels-attacker` and `trader/attacked-while-docking` and the escorts' held-wormhole clear (in the wormhole fixtures); an escort fixture with an ally or a passive ship as target would reach the four.

## Open questions (for the model consensus, not the owner)

- The replay still delivers the leaving ship's own `shipWillEnterWormhole` inline at `exitSystem` (plan 23-23's open question): the D-02 stand-in posts none to a ship that has left. Dropping it in the replay makes the leader's last think differ in its handler set, so it stays; the wormhole residuals pin the escorts' `wormholeSuggested` before it as self-order.
- The replay keeps a jumped leader visible in the view (the facts still list it in flight); the world retires it. No escort decision in the recorded fixtures depends on it (the escorts' entries before `conditionIsEscorting` read the mother as not in combat either way), and the FIDELITY row records the jumped-leader difference.

## Verification

- Local (Docker): `tests/sim/ai/priority`, `tests/oracles/ai`, `tests/guards/ai-zone.test.ts` and `tests/guards/priority-ai-unspawned.test.ts` (25 files, 1,054 tests); `tests/contract/fidelity.test.ts` with `OOLITE_SRC` at the pinned tree (24 of 24, the verbatim case run, `/tmp/oolite-7437f22` checked identical to a fresh `git archive 7437f22 src Resources`); `tests/guards` (38 files, 495 tests); `docker compose run --rm lint` (full, after the last change) and `typecheck` clean.
- Remote (`~/.claude/scripts/wegolite-remote-run.sh run --rm -T test`, snapshot `2eed82ea`, equal to the worktree HEAD of the last code commit): `exit=0`, 384 s; 413 files passed, 1 skipped; 13,530 tests passed, 83 skipped.
- QUAL-12: not applicable; no file under `src/sim/world/**`, `src/sim/npc/**` or `ships-npc.json` changed.
- No hash, snapshot, golden or fixture moved; no re-pin.

## Known Stubs

None.

## Threat Flags

None beyond the register. T-23-76: residuals only of D-21's kinds, each explained, its kind checked against the oracle's order, quoted in FIDELITY; self-deliveries match with none (mutation). T-23-77: the timeline replay compares draws, wakes, sets, calls, state and handlers per think for every escort and group fixture.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (forced, `.claude/skills/`); vitest and javascript-testing-expert (Skill tool).

## For later plans

- **23-24:** spawn an escort with `createPriorityAi("escort", dueTick)`; `escortTreeOf` in `replay.ts` shows the role to tree map the fixtures use.
- **23-25:** `TREES.escort` for the reachability tables. The escort configurations' target clears (`:4042`, `:4056`, `:4158`, `:4170`) have no recorded walk.
- **23-26:** criterion 1's escort half is `escort.replay.test.ts` and `d16.replay.test.ts`.
- **23.1:** the depth-capped target clear count (FIDELITY D-16 row); the escort-offer edges and the two-group case (escort-release row).

## Next Phase Readiness

The escort tree is in the tables and proven against every escort and group trace; plan 23-24 can spawn escorts with it.

## Self-Check: PASSED

- Files found: tests/sim/ai/priority/escort.replay.test.ts, tests/sim/ai/priority/d16.replay.test.ts, tests/sim/ai/priority/residuals.ts, src/sim/ai/priority/trees.ts.
- Commits found on HEAD (`git log 80b1c883..HEAD`, 3 before this SUMMARY): 2f4624bd, 634355ca, 2eed82ea.
- Acceptance re-run: the startup pair replays with empty residual lists and differs in its draws (1 against 2 for the escort); the unstarted-leader mutation fails at tick 0 ship 1; one case per escort and group fixture; the self-delivery mutation queues self events; typecheck and full lint clean; every Task 3 grep prints its expected count (1, 4, 1, then 1 for each row-scoped pattern).
