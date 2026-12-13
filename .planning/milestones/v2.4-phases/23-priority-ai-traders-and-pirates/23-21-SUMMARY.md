---
phase: 23-priority-ai-traders-and-pirates
plan: 21
subsystem: sim/combat (hit reactions as AI events, the doomed-target skip) and sim/npc (the ident lock in targetTargetsSelf)
tags: [ai-02, ai-03, combat-events, shipAttacked, near-miss, ledger, ident-lock, oolite-port]
status: complete
requires:
  - phase: 23-04
    provides: WorldView.playerIdentTarget fed by NpcStepFacts.playerIdentTarget from stepSim
  - phase: 23-05
    provides: notifyKill (the kill notification the lethal cases leave behind)
  - phase: 23-11
    provides: the engine effect (aggressor and found target written at delivery, before the response), makePriorityAi, applyHandlers
  - phase: 23-22
    provides: PRIORITY_TABLES.responses (standard_shipBeingAttacked's friendly-fire branch, standard_shipAttackedOther)
  - phase: 23-28
    provides: resolveCollisions(…, dt) in resolveShots (built on as it is)
provides:
  - "resolveShots posts the AI events of hits and near misses (postCombatReactions): shipAttacked to a surviving victim, shipAttackedOther to its ship attacker, shipBeingAttackedUnsuccessfully to a near-missed primary target; the owner filter on hits only; a hit on the player tells its attacker"
  - "applyLedger skips every record on a ship, pod or buoy doomed earlier in the same call (no write, no shipHit, no HitReaction)"
  - "targetTargetsSelf reads WorldView.playerIdentTarget for the player"
  - "FIDELITY.md rows E-280 (hit reactions, divergence), E-281 (doomed skip), E-282 (near miss), E-283 (ident lock)"
  - "PROJECT.md: the Phase 14 cut 'the player never targeting an NPC' reversed; the Phase 15 ledger row's doomed-shipHit divergence removed"
affects: [23-22, 23-29, 23-30, 23-33, 23.1, 25]
actuals:
  tokens: 47300 # chars/4 over the realized diff (189,210 chars incl. four 6,092-char FIDELITY table rows), SUMMARY excluded
  tasks: 2
  commits: 4
plan_head_before: da61a065c7f895ac26086adb02791694e1a4d200
plan_head_after: ee9c4b9b
tech-stack:
  added: []
  patterns:
    - "Combat reactions merged in shot order: hit reactions (ledger order) and near misses (shot order) are both ascending in shooter id and posted in one merge, right after the ledger and before the kills"
    - "Events posted only to recipients with an AI, the only ones the drain delivers to, so worlds without AI keep an empty queue"
key-files:
  created:
    - tests/sim/npc/attack.test.ts
  modified:
    - src/sim/combat/step.ts
    - src/sim/combat/ledger.ts
    - src/sim/npc/behaviours/attack.ts
    - tests/sim/combat/hit-reaction.test.ts
    - tests/sim/combat/ledger.test.ts
    - tests/sim/combat/step.test.ts
    - tests/sim/combat/kill.property.test.ts
    - tests/sim/combat/npc-vs-npc.scenario.test.ts
    - tests/sim/npc/attack-dispatch.test.ts
    - FIDELITY.md
    - .planning/PROJECT.md
    - .planning/todos/completed/2026-11-17-skip-shiphit-for-a-doomed-target.md
    - .planning/todos/completed/2026-11-19-player-ident-lock-in-target-targets-self.md
key-decisions:
  - "A hit on the player posts shipAttackedOther to its NPC attacker even when lethal, because PlayerEntity's takeEnergyDamage posts it before the damage with no energy or owner test (PlayerEntity.m:5630-5632); the plan's 'a lethal hit posts neither' is ShipEntity's rule"
  - "A surviving static victim (the main station, a buoy, a buoy part) tells its ship attacker shipAttackedOther, since each is a ShipEntity in Oolite and the main station hands a hit below its energy to the ship path (StationEntity.m:1150-1153); statics have no AI to tell"
  - "The near miss reads the shooter's primary target as an NPC's nav.targetId or the player's ident lock, and the direction from the shooter's position (not the mount offset), as Oolite's both branches do"
  - "The doomed-target skip covers buoys and pods too (Oolite's dead return applies to any ShipEntity)"
  - "Reactions are posted after the ledger and before the kills, in shooter order; a victim killed by a later record of the same tick never handles the earlier shipAttacked (FIDELITY E-280, quoting the Phase 15 ledger decision)"
requirements-completed: [AI-02, AI-03]
duration: about 2 h
completed: 2026-12-02
---

# Phase 23 Plan 21: Hit reactions as AI events, the doomed-target skip and the player's ident lock Summary

**A laser hit the victim survives now tells the victim `shipAttacked` and its attacker `shipAttackedOther`, a beam aimed within Oolite's 0.995 cone at its shooter's target tells that target `shipBeingAttackedUnsuccessfully`, a ship doomed earlier in the tick takes no later hit, and an attacker the player has ident-locked keeps attacking when its weapon heats.**

## Performance

- **Duration:** about 2 h
- **Started:** 2026-12-02T12:29:05Z (worktree base da61a065)
- **Completed:** 2026-12-02
- **Tasks:** 2 of 2
- **Files:** 14 (1 created, 13 modified or moved)

## Accomplishments

- **Hit reactions as AI events (`src/sim/combat/step.ts`, `postCombatReactions`).** Right after `applyLedger` and before the kills, on a stepped tick, `resolveShots` posts:
  - for a laser hit the victim survives (energy above 0 after it, `ShipEntity.m:11481-11483`): `shipAttacked` to the victim with the attacker as `a`, then `shipAttackedOther` to the attacker with the victim as `a` (`:2692-2694`);
  - nothing for a lethal hit, a scrape, or a hit by the victim's own owner (`ownerId`, the owner filter of `:11454-11465`; escorts are owned by their mother, `:1749`);
  - for a hit on the player: `shipAttackedOther` to the NPC attacker, lethal or not (`PlayerEntity.m:5630-5632`, see Deviations);
  - for a surviving station, buoy or buoy part: `shipAttackedOther` to the ship attacker (statics have no AI);
  - for a beam that hits nothing but was aimed within `dot > 0.995` of its shooter's primary target (an NPC's `nav.targetId`, the player's ident lock): `shipBeingAttackedUnsuccessfully` to that target, with no owner filter (`:10225-10235`, `:10437-10451`).
  - Both lists are merged in shooter order. Events go only to recipients with an AI. No forgiveness draw is taken (`:2655` cited in the module header and the function doc). The aggressor and found target writes stay plan 23-11's engine effect at delivery.
  - The doc of `postCombatReactions` carries the Phase 25 note: the offence broadcast (`broadcastHitByLaserFrom:`, `:11478`) sits before the energy test, so it is never skipped for a lethal hit, and is skipped for a hit by the victim's owner, because the filter runs first.
- **The doomed-target skip (`src/sim/combat/ledger.ts`).** A record on a ship, pod or buoy that an earlier record of the same call brought to 0 is skipped: no write, no `shipHit`, no `HitReaction` (Oolite's dead return, `ShipEntity.m:11420-11421`). The buoy's old "doomed still shows" branch is gone. Two hits that kill a ship give one `shipHit` and one `shipDestroyed`. The todo `2026-11-17-skip-shiphit-for-a-doomed-target.md` moved to completed. `tests/guards/ship-hit-consumers.test.ts` is unchanged (no `shipHit` consumer is added).
- **The ident lock (`src/sim/npc/behaviours/attack.ts`).** `targetTargetsSelf(view, PLAYER_ID, self)` is `view.playerIdentTarget() === self` (`PlayerEntity.m:3739-3746`). The todo `2026-11-19-player-ident-lock-in-target-targets-self.md` moved to completed.
- **Records.**
  - PROJECT.md: the Phase 14 steering row now says the cut "the player never targeting an NPC" is reversed by plan 23-21. The Phase 15 ledger row says its second divergence (`shipHit` on a doomed ship) is gone, and names the new residual.
  - FIDELITY.md rows E-280 to E-283, inserted after the mutual-kill row, with their excerpts before the constants ledger:
    - E-280, hit reactions, `ShipEntity.m:11454-11473`. A divergence: events are posted after the ledger, so a victim killed by a later record of the same tick never handles the earlier `shipAttacked`, and a tick's hit events come before its kill notifications. It quotes the Phase 15 decision "Destroy a ship at zero energy through one damage ledger and one kill path".
    - E-281, the doomed skip, `:11418-11423`, faithful.
    - E-282, the near miss, `:10432-10451`, faithful.
    - E-283, the ident lock, `PlayerEntity.m:3739-3746`, faithful.
  - The cells were padded to the table's existing widths, so Prettier rewrote no other row.

## For plan 23-33's escort-release row (round-5 LOW, the optional item)

A lethal hit by the victim's own owner also skips `noteTargetDestroyed` in Oolite. The filter leaves `hunter` nil, and `if (hunter != nil) [hunter noteTargetDestroyed:self];` (`ShipEntity.m:11560-11561`) does not run. Wegolite's kill path (plan 23-05's `notifyKill`, `src/sim/world/kill.ts`) does not filter the owner. A mother that kills her own escort therefore gets `shipTargetLost` and `shipTargetDestroyed` when the escort was her target, where Oolite tells her nothing. Nothing in Phase 23 can reach this, because no ship of the trader and escort reach targets its own escort.

## Task Commits

1. **Task 1: hit reactions as AI events and the doomed-target skip (tracer)**: `6e1d40c9` (test, RED), `82d1212a` (feat, GREEN). The tracer gate re-ran the verify (3 files, 67 tests) before Task 2.
2. **Task 2: the ident lock in targetTargetsSelf**: `ffe5b178` (test, RED), `ee9c4b9b` (feat, GREEN; includes the PROJECT.md, FIDELITY.md and todo records).

## Verification

- **Task 1 verify:** hit-reaction, ledger and ship-hit-consumers pass: 67 tests.
- **The criterion-5 set** (`tests/oracles/npc`, `tick-parity`, `tests/sim/combat`, `tests/sim/npc`) passes after the fixes below.
- **A broader local run:** `tests/sim/combat`, `tests/sim/world`, `tests/sim/ai`, `tests/app/session` and `tests/guards` pass: 182 files, 5617 tests.
- **Task 2 verify:** `tests/sim/npc`, tick-parity and `tests/oracles/npc` pass: 44 files, 2113 tests. `tests/contract/fidelity.test.ts` passes: 23 tests, 1 skipped.
- **`tests/guards` locally, before the final remote run:** 38 files, 495 tests pass.
- **lint and typecheck:** full lint (eslint and `prettier --check .`) exits 0 after the last code change, and so does typecheck.
- **Full suite on the remote:**
  - First run at snapshot `ee9c4b9b`: 1 failure. The probe "Math.random() fails lint with no-restricted-properties" in `tests/guards/sim-determinism-bans.test.ts` timed out after 122 s. That is load (it passed locally in the guards run), so I reran once.
  - Rerun at snapshot `ee9c4b9b` (= HEAD): `Test Files 408 passed | 1 skipped (409)`, `Tests 13340 passed | 83 skipped (13423)`, `exit=0 elapsed=370s`.
- **Browser twin on the remote** (`npm run build:e2e && npx playwright test tests/e2e/combat.spec.ts`, snapshot `ee9c4b9b`): 2 passed, `exit=0`.
- **QUAL-12, the frozen 20-seed acceptance on the remote** (`npm run test:acceptance`, snapshot `ee9c4b9b`): **21/21 passed**, `exit=0 elapsed=93s`. Every seed has stuck 0, frozen 0, aiFaulted 0, aiDropped 0 and hashFailures 0. Thresholds and detectors are unchanged.
- **No re-pin.** No twin hash, debris golden or oracle moved: the Node tick-parity twin and the browser combat twin pass unchanged. No pinned world has a heated attacker under the player's lock. The hit events reach only test-pilot and flight-script modules, which ignore them.
- **Acceptance greps (at `ee9c4b9b`):**
  - `grep -c shipAttackedOther src/sim/combat/step.ts` gives 5;
  - `rg -c 2655 src/sim/combat/step.ts` gives 2;
  - `grep -c playerIdentTarget src/sim/npc/behaviours/attack.ts` gives 2;
  - both todos are in `.planning/todos/completed/`.
- **No CHANGELOG entry.** Nothing user-visible changes in ordinary play: populated ships have no AI, and AI and fire stay off until Phase 23.1.

### Mutations (made by hand, then reverted; the files were restored from copies, and `git status` showed only the intended changes)

- **M1, the energy test dropped:** the lethal-hit case and the two-hits-on-a-1-energy-ship case fail.
- **M2, the aggressor written only when the response handles the hit.** The engine effect is skipped for `shipAttacked`, so only a handling response could write it. The friendly-fire case fails (aggressor 0).
- **M3, the owner filter dropped:** the listening "hit by the victim's own owner" case fails, and so does the priority case "an escort's aggressor and found target as they were after its mother's hit".
- **M4, the owner filter also applied to near misses:** the case "the mother's near miss aimed at her escort" fails.
- **M5, the doomed-target skip dropped:** four cases fail (two in the ledger, two in hit-reaction). The buoy case stays green, because a buoy at 0 now takes the "destroyed before" skip, which gives the same result.
- **Task 2:** without the lock read, the locked `stepSim` case and the unit case fail (the RED run).

## TDD

`workflow.tdd_mode` is false, so the classifier gate was not run. The RED evidence comes from the actual runs:

- **Task 1 RED (`6e1d40c9`):** 11 of 28 hit-reaction cases and 3 ledger cases failed, each on its assertion. Examples:
  - `expected [] to deeply equal [ Array(2) ]` (no events posted yet);
  - `to have a length of 1 but got 2` (a doomed ship's second `shipHit`);
  - `expected +0 to be 102` (no aggressor written).
  - Some cases already passed and pin rules that must not change: the lethal hit posts nothing, a scrape posts nothing, a beam outside the cone tells no one, a shooter without a target tells no one, and the mother's hit on her escort writes nothing.
- **Task 2 RED (`ffe5b178`):** the locked unit case (`expected false to be true`) and the locked `stepSim` case (`expected 'ATTACK_FLY_FROM_TARGET' to be 'ATTACK_FLY_TO_TARGET'`) failed. The unlocked cases passed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Fidelity] A hit on the player tells its NPC attacker even when lethal**
- **Found during:** Task 1.
- **Issue:** The plan says a lethal hit posts neither event. That is the `ShipEntity` rule. The player's `takeEnergyDamage` posts `shipAttackedOther` to a ship attacker before the damage, with no energy or owner test (`PlayerEntity.m:5630-5632`).
- **Fix:** `postHitReaction` handles a player victim separately. Two test cases cover it, a surviving hit and an emptying one.
- **Commit:** `82d1212a`.

**2. [Rule 1 - Bug] Existing tests pinned the doubled `shipHit` on a doomed target**
- **Found during:** Task 1.
- **Issue:** Four tests expected the old double `shipHit`: `ledger.test.ts` (two records on one victim), the buoy cases in `step.test.ts` (two of them), `kill.property.test.ts` and `npc-vs-npc.scenario.test.ts`. `hit-reaction.test.ts` expected the doomed ship's later reactions.
- **Fix:** Each now expects the one hit that Oolite's dead return gives, with a comment naming plan 23-21.
- **Commits:** `6e1d40c9`, `82d1212a`.

**3. [Rule 1 - Stale doc] The `attack-dispatch.test.ts` case name**
- **Found during:** Task 2.
- **Issue:** The case name said the player "never targets an NPC".
- **Fix:** Renamed to the no-lock case. Its assertions are unchanged.
- **Commit:** `ee9c4b9b`.

**Total deviations:** 3 auto-fixed (1 fidelity, 2 stale tests or docs). **Impact:** none beyond the plan's intent. No world moved.

## Known Stubs

None.

## Open items

- `tests/guards/ship-hit-consumers.test.ts` keeps its rule, as the plan says, but its failure message still names the todo's old pending path. The skip it asks for has now landed. The commit that adds the first `shipHit` consumer should update the message along with the allow-list. This is recorded in the completed todo.
- The main station's friendly-fire filter (`StationEntity.m:1119-1124`, a ship of the station's group does no damage) is not ported. No Wegolite ship is in the station's group in Phase 23. Today it can change only `shipAttackedOther`, whose response does nothing.

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `.claude/skills/principle-type-system-discipline/SKILL.md`, `.claude/skills/principle-boundary-discipline/SKILL.md`, `.claude/skills/principle-test-behavior-not-implementation/SKILL.md`, `.claude/skills/render-skills-pointer/SKILL.md`; the `vitest` skill loaded through the Skill tool.

## Self-Check: PASSED

- Files: `tests/sim/npc/attack.test.ts`, both completed todos and this SUMMARY exist.
- Commits `6e1d40c9`, `82d1212a`, `ffe5b178` and `ee9c4b9b` are ancestors of HEAD.
