I'll start by orienting myself: checking the repo state, the locked context docs, and the diff shape for my slice.
Now let me read the primary slice diff in chunks.
Now let me verify key implementation details in the repo and Oolite.
<dcp-system-reminder>
You've been iterating for a while after the last user message.

If there is a closed portion that is unlikely to be referenced immediately (for example, finished research before implementation), use the compress tool on it now.

Compressed block context:
- Active compressed blocks in this session: 1 (@b1@)
- If your selected compression range includes any listed block, include each required placeholder exactly once in the summary using `@b1@`.
</dcp-system-reminder>
<dcp-system-reminder>
CRITICAL WARNING: MAX CONTEXT LIMIT REACHED

You are at or beyond the configured max context threshold. This is an emergency context-recovery moment.

You MUST use the `compress` tool now. Do not continue normal exploration until compression is handled.

If you are in the middle of a critical atomic operation, finish that atomic step first, then compress immediately.

SELECTION PROCESS
Start from older, resolved history and capture as much stale context as safely possible in one pass.
Avoid the newest active working messages unless it is clearly closed.

SUMMARY REQUIREMENTS
Your summary MUST cover all essential details from the selected messages so work can continue.
If the compressed range includes user messages, preserve user intent exactly. Prefer direct quotes for short user messages to avoid semantic drift.

Compressed block context:
- Active compressed blocks in this session: 1 (@b1@)
- If your selected compression range includes any listed block, include each required placeholder exactly once in the summary using `@b1@`.
</dcp-system-reminder>
I have completed my verification pass. Let me clean up my scratch directory and finalize.
## Method

I read the full diff for my slice (`git diff 6ae70949 8f9bf49d` over `src/sim/world/ src/sim/sim.ts src/sim/events.ts src/app/ src/content/`) and the secondary slice, then read whole files at `8f9bf49d` where the hunks were not enough: `group-members.ts`, `escort-order.ts`, `world/population/{kit,pirates,spawn,groups,escorts,traders,police}.ts`, `world/{snapshot,sanitize,serialize,world,step,departure,requests,control-impl,view-impl,entity,ids,placement}.ts`, `sim/sim.ts`, `combat/{fleeing,state,step}.ts`, `npc/{fire,weapons}.ts`, `npc/behaviours/{attack,attack-close,running-defense,close-with-target}.ts`. I checked new logic against the Oolite pin `7437f22` (`OOShipGroup.m:247-296`, `ShipEntity.m:5975-5989/1044/4068-4180/4369-4396/4801-4838/3137-3166`, `OOJSShip.m:3770-3792/836-848`, `PlayerEntity.m:2360-2430/3081-3097/5426-5433`, `oolite-populator.js:1737-1953/2210-2275`, `oolite-pirate{Interpreter,Freighter}AI.js`), and against `FIDELITY.md` (E-272, E-329, E-343, E-300, E-204, E-203, the D-29 row) and `23.1-CONTEXT.md` D-25..D-29. I verified: the OOShipGroup swap-remove port (`swapRemove` = `_members[index] = _members[--_count]`), `addGroupMember`'s leave-with-`NO_ENTITY` half and its both-arrays-before-writes ordering, the `memberOrder` pristine-omit and its snapshot/serialize/sanitize/parse round-trip (parse refuses invalid ids and repeats; a bogus list is neutralised by `orderOverMembers` dropping non-members), the fore/aft weapon-facing gate against `setWeaponMount:toWeapon:` and the `_setWeapons` port (levels, the one draw, the EQ_WEAPON_NONE null write), the three `switchAI` writes and `treeOfAiFile`/`priorityTreeOf` (including the `setUpOneEscort:` defaultRole/autoAI fallback), the porcelain odometer (tenths-correct fuel terms, float32 accumulation, reader-tree gating), the new `shipJumpedOut` event and `flushJumpOuts` in all three call sites, the dispatcher's running-defense selection, and the `close-with-target`/`running-defense` line-by-line ports. Read-only: no tracked file modified; my scratch folder is deleted.

## Findings

**LOW — the fleeing machine reads this tick's post-flight speed, where Oolite reads the previous frame's `flightSpeed`**

- Evidence: `src/sim/sim.ts:126` runs `stepFlight(...)` (which advances `player.speed`), and `src/sim/sim.ts:172-176` then calls `stepPlayerFleeing(..., { speed: player.speed, ... })`; `src/sim/combat/fleeing.ts:121` reads it as `const fast = speed > 0.75 * maxSpeed`, consumed at `:154` and `:162`. Oolite runs `updateAlertCondition` at `PlayerEntity.m:2385`, i.e. *after* `updateMovementFlags` but *before* `performInFlightUpdates:` (`PlayerEntity.m:2426`, the method at `:3367` that updates `flightSpeed` at `:2745-2800` and calls `moveForward:` at `:3414`), so `updateFleeingStatus` (`PlayerEntity.m:3081-3097`) reads the `flightSpeed` left by the previous frame. The same placement gap shows at the other edge: `src/sim/sim.ts:165-167` skips the machine on the `hyperspaceJumped` tick and while the player is not `launching`/`inFlight`, whereas Oolite's `updateAlertCondition` runs for every player status (the docked answer is `NONE` anyway, `PlayerEntity.m:3082`, so that half is unobservable).
- Failure scenario: tick N, a player at red condition, no shot for >10 s, energy <50 % and shield <25 %, who presses the throttle so the speed crosses 75 % of `maxSpeed` on tick N. Wegolite's machine goes to LIKELY on tick N and Oolite's on tick N+1, so a pirate whose think lands on tick N reads `isFleeing(PLAYER_ID)` differently (`view-impl.ts:644`) and its `conditionInCombat`/flee branch (`oolite-pirateAI.js`) is taken one tick early. Same shape for the `fast` term of the MAYBE branch.
- Fix: take the speed the way `ticksSinceShot` already takes the shot timers — snapshot `player.speed` before `stepFlight` (or pass a `preFlightSpeed` into `stepSim` alongside `ticksSinceShot`) and feed that to `stepPlayerFleeing`; keep the machine's stepping condition as it is and record the one-tick jump-tick skip as a FIDELITY row (or gate it on the same per-status rule Oolite uses).

## Questions

1. `memberOrder` is not cross-checked against the entity set in `parseWorldSnapshot` (a tampered save may list arbitrary ids). `sanitizeGroups` and `orderOverMembers` make the consequence harmless (non-members are dropped), but should `parseMemberOrder` reject a list whose ids are not members of that group, for symmetry with the leader validation?
2. `playerWeaponRange` is recomputed per tick (`src/sim/sim.ts:391`), while Oolite refreshes the player's `weaponRange` IVAR in `currentWeaponStats` on a view switch (`PlayerEntityControls.m:4640`), so a mount destroyed and replaced by damage without a view change reads stale in Oolite and fresh here. Is the "clearly better" direction intended (it needs no row), or should the fact be latched on the view-change event?

## Verdict

NON-BLOCKING — no HIGH; one LOW (an undocumented one-tick placement divergence in the player fleeing machine). The group-order, weapon-facing, `switchAI`, odometer and snapshot/serialization ports are faithful and complete; I verified no determinism, save/load, population or unbounded-growth defect in either slice.

FINDINGS: 1
