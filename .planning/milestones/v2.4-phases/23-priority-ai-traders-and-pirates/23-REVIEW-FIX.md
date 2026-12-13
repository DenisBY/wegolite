---
phase: 23-priority-ai-traders-and-pirates
fixed_at: 2026-12-02T21:30:00Z
review_path: .planning/phases/23-priority-ai-traders-and-pirates/23-REVIEW.md
iteration: 1
findings_in_scope: 11
fixed: 9
skipped: 2
status: partial
---

# Phase 23: Gate Code Review Fix Report

**Fixed at:** 2026-12-02
**Source reviews:** the consolidated table of the Phase 23 gate review (F1 to F11):
sonnet (gsd-code-reviewer, `23-REVIEW.md`, WR-01 and IN-01 to IN-04), kimi-k3.1-pro
(AI core), step-5-preview (app, HUD, content); nemotron-3-ultra (world, combat, NPC)
reported nothing actionable.
**Reference:** Oolite at pin 7437f22, read with `git show 7437f22:<path>`.

**Summary:** 11 findings, all verified against the code and the pinned Oolite source; all 11
are real. 9 were fixed, one commit each (F1 to F9). F10 and F11 were left as the
consolidated table intended, with the reasons below. Nothing needed a new locked decision
or reversed a recorded D-xx decision. Two FIDELITY rows were added (E-338, E-339) and three
were amended (E-222, E-262, E-265).

## Dispositions

| F-id | Source | Verdict | Disposition | Commit |
|---|---|---|---|---|
| F1 | sonnet WR-01 | real | Fixed toward Oolite: the 90 % capture reads the pose alone, for any NPC ship in the lane or the band, with or without docking instructions (`DockEntity.m:711-713`, `:765-767`); still `retireShip(..., "docked")`, no kill, debris or credit, and the 6 s launch block. FIDELITY E-222 and E-265 no longer record the instruction gate. Tests: a ship without an instruction is pulled in on the same tick as one with it; an escort following its docking mother into the slot is pulled in after her. No pinned world moved: the full suite passed on the F1 snapshot (8c0cd477) with no re-pin. | 8c0cd477 |
| F2 | kimi | real | Fixed: `addWaypoint` keeps the newest 21 whole waypoints (63 numbers, under the 64-number param bound of D-24) instead of writing a 66-number list that `writeSlot` deleted. FIDELITY E-338 (divergence: Oolite's list has no bound) and the PROJECT.md "Priority AI recorded cuts and divergences" row. Test: 20 to 21 keeps all, 21 to 22 drops the oldest. | 11d595f5 |
| F3 | kimi | real | Fixed toward Oolite. Confirmed at the pin: `setWitchspaceRouteTo` writes an explicit -1 (`:1250`, `:1266`) and null (`:1276`); `infoForSystem(g, -1)` is valid (`kOOMinimumSystemID = -1`, `OOTypes.h:188`) with chart coordinates (0, 0) (`OOSystemDescriptionManager.m:470-475`), while null reads as system 0. The `ws` slot now stores null as -1 and Oolite's -1 as -2 (`WS_DESTINATION_MINUS_ONE`); the preselection measures -1 to the chart origin (`neighbourhood.distanceTo(-1)`). The review did not mention that `behaviourEnterWitchspace` also differs: `destID == null` is false for -1 (`:3045`), so Oolite takes the jump branch and `exitSystem(-1)` then fails its argument check (`OOJSShip.m:3063-3067`). The port now does the same, except that it does not call the control, so the JavaScript exception is not reproduced. That residual is recorded as FIDELITY E-339. Tests: null, -1 (kept, and drawn when the origin is out of reach) and a valid id; the route writes; the behaviour branch; `distanceTo(-1)`. No oracle fixture records an explicit -1, so the replay sweeps are unchanged. | 06f81e2a |
| F4 | sonnet IN-03 | real (latent) | Fixed: `postAiEvent`'s inline branch, and `inlineActorIs`, require the actor to be live, so a self event posted after the actor left the world (an exit through `retireShip`) is queued and dropped by the drain instead of running a handler on the gone ship. Test added. | 001dcea3 |
| F5 | step-5 | real | Fixed: `randomName` draws from at most the first 32 pairs (64 characters), as `gen_rnd_number() & 0x3e` reaches (`OOStringExpander.m:1144`); FIDELITY E-262 now says so and stays `faithful`; the comms schema comment gives the real table length (88 characters, 44 pairs). CHANGELOG `[Unreleased]` Fixed line. Test added. | d447fabf |
| F6 | step-5 | real | Fixed: the limit is Oolite's `kRecursionLimit = 100` (`OOStringExpander.m:56-63`), counted down from the template as `Expand` does (an expansion handed 0 returns its string as written, `:250-253`); the cited `kMaxRecursionLimit` does not exist and is gone. Test: a 100-link chain expands, a 101-link chain stops. Stock strings nest two levels, so no stock message changes. | dc21875e |
| F7 | step-5 | real | Fixed: when a key gives nothing (no balancing `]`, an empty or unknown key) the expander copies only the `[` and scans on from the next character (`OOStringExpander.m:296-300`, `:381-385`). The same Oolite rule also covers an unknown key that holds tokens: `[hello %H]` now becomes `[hello Lave]`, as in Oolite. Tests added; the existing "keeps an unknown key as written" case still holds. No stock string is affected. | 3f291776 |
| F8 | step-5 | real (latent) | Fixed: with no galaxy list, the AI step-content cache also keys on the current system, so the one-system chart follows a jump. Test added (the shipped app passes the galaxy and is unaffected). | 6676f7cc |
| F9 | sonnet IN-01 | real | Fixed (trivially safe): `src/sim/world/escort-order.ts` holds the escort order (live owned ships by escort slot, then id) and the group member order (ascending id); `view-impl.ts`, `departure.ts` and `control-impl.ts` call it, and the control keeps its same-AI-key filter over the shared order. Pure refactor: the sim, world and guard tests pass unchanged, and the 20-seed acceptance passed on this commit. The AI-side `escortGroupShips` (`helpers.ts`) reads the order through the view, so it uses the same source. | 2cb8a7cc |
| F10 | sonnet IN-02 | real | Left. `comms.json` is read only by the HUD's `commsMessage` path (`event-router.ts`), whose one producer is the priority AI, so an AI-off session never needs it: the finding is accurate. It was left because Phase 23.1 switches the AI on in ordinary play (D-19), after which every session loads the chunk. Gating it now would add a load path that 23.1 removes again. The stated robustness cost (a malformed chunk failing boot) is covered by the comms schema tests on the committed file and by the `assets:check` drift gate. Revisit only if 23.1 keeps AI off by default. | none |
| F11 | sonnet IN-04 | real | Left as the seam it is. The member body already names where the work happens (`control-impl.ts`: "the actor has left and `exitSystemFor` already gave its group and escorts their wormholes"), and the `ShipControl.notifyGroupOfWormhole` doc in `control.ts` says the same. No change was needed. | none |

## Notes

- **Decisions.** No fix needed a new locked decision. F1 follows D-01's own wording ("removed
  ... once it is 90 % inside, as Oolite's `pullInShipIfPermitted:` does"). Only the plan-level
  instruction gate went, and it was recorded as a divergence in E-265, not as a D-xx decision.
  F2 and F3 add recorded divergences under the existing PROJECT.md row "Priority AI recorded
  cuts and divergences of the trader and escort reach (Phase 23, AI-13, plan 23-25)".
- **For a reviewer's eye.** E-339 (F3) is a divergence on an upstream bug path: Oolite's
  `exitSystem(-1)` throws, and Wegolite skips the call. The project rule wants the reviewer
  models to agree on a divergence. This one keeps the ship's state equal to Oolite's and only
  leaves out the JavaScript error and its unwinding of the caller. A model check is suggested
  before 23.1 builds on it.
- **Encoding change (F3).** Oolite's explicit -1 is now -2 in the `ws` slot. Null stays -1, so
  worlds without an explicit -1 hash the same. No twin hash or golden moved, and nothing was
  re-pinned.
- **FIDELITY line anchors.** Line anchors into `departure.ts`, `collide.ts`, `view-impl.ts`,
  `behaviours.ts`, `conditions-route.ts` and `comms-text.ts` were moved with the code. One stale
  anchor was found: E-265's `control-impl.ts:499` pointed into `commsMessage` before F9. After
  F9 it points at `requestDockingInstructions` again.

## Verification

All checks ran in Docker. The local runs used the harness worktree of this fix branch; the
remote runs used `~/.claude/scripts/wegolite-remote-run.sh` from that worktree, which syncs the
committed HEAD.

- Targeted Vitest per finding (local): every new test was red before its fix and green after.
- `docker compose run --rm typecheck` (local): clean after the last code change.
- `docker compose run --rm lint` (local, full: eslint and prettier): clean after the last code
  change.
- FIDELITY contract with the pinned tree mounted (`OOLITE_SRC=/tmp/oolite-7437f22`): 24 of 24
  after each FIDELITY change.
- Full suite (remote): snapshot 8c0cd477 (after F1): 421 files passed, 1 skipped; 13,634 tests
  passed, 83 skipped. Snapshot 6676f7cc (code-final; only this report follows it): 421 files passed, 1 skipped; 13,647 tests passed, 83 skipped (the 13 new tests of F1 to F8 included).
- 20-seed acceptance (remote, QUAL-12): snapshot 2cb8a7cc, the last commit that touches
  `src/sim`: 21 of 21 passed.

---

_Fixed: 2026-12-02_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_

## Second fix review (2026-12-03)

The fix diff (`git diff 9f2b44b5 0dbf2b16`) was reviewed again, because the
first fix review had only one model (step-5) and F1/F3 are critical
simulation code that needs a Claude reviewer (sonnet floor):

- sonnet (simulation fixes F1-F4, F9): no finding. It checked the F1 capture
  weight on all 29 NPC hulls at the launch pose (no ship is pulled in on
  launch) and ran the sim, combat, dock, npc, AI and guard tests in Docker
  (213 files, all green).
- nvidia nemotron-3-ultra-550b (F1-F9, E-339): no finding; E-339 agreed.
- nvidia kimi-k3.1-pro (F1-F9, E-339): one low finding, fixed: the E-339 row
  in FIDELITY.md named `reconsiderNow` as a caller the exception unwinds, but
  `reconsiderNow` only reschedules the next think (`oolite-priorityai.js:459-465`);
  the row now names the real path (`_handlerAIAwoken` → `_reconsider` → the
  behaviour, `:71-77`, `:198-228`). E-339 agreed.

FIDELITY contract with the pinned tree mounted: 24 of 24.
