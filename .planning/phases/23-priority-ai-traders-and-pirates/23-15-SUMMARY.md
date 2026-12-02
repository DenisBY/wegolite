---
phase: 23-priority-ai-traders-and-pirates
plan: 15
subsystem: sim/ai priority comms and sim/world comms delivery
tags: [priority-ai, oolite-port, comms, d-09, d-16, d-23, fast-check]
requires:
  - phase: 23-06
    provides: writeShared and the closed cross-ship set (crp personality)
  - phase: 23-07
    provides: the comms-windows and distress oracle fixtures
  - phase: 23-08
    provides: the comm entries (lastCommSent, lastCommHeard), crp, setMessageExpiryTick, the replay harness
  - phase: 23-11
    provides: commsMessageReceived mapped [n, a], the per-think drain and the tick budget
  - phase: 23-35
    provides: ShipControl.broadcastDistressMessage and the distress gate that reads the message expiry
provides:
  - "src/sim/ai/priority/comms.ts: communicate, COMMS_SETTINGS, getCommunication, communicationPersonalities, entityCommsParams, commsEntityRef, COMMS_ENTITY_PARAM_NAMES, noteCommsHeard, setCommunicationsRole, broadcastAttackMessage, broadcastDistressMessage"
  - "src/sim/world/comms.ts: broadcastComms, flushPlayerComms, isCommsKey, commsParamsOf, COMMS_KEY_PATTERN and the param bounds"
  - "ShipControl.commsMessage(id, key, params)"
  - "World.playerComms (transient, never hashed or snapshotted) and MAX_PLAYER_COMMS; stepWorld and drainAiEventsNow emit it as commsMessage sim events"
affects: [23-12, 23-13, 23-20, 23-22, 23-23, 23-33]
actuals:
  tokens: 18900 # chars/4 over the realized diff (75777 chars)
  tasks: 3
  commits: 6
plan_head_before: cc4e158e0e4a9e47318ebae5b620478e2358c0ac
plan_head_after: 11cd4f37f5fc404814ff7316e2ba660ddd6f326c
tech-stack:
  added: []
  patterns:
    - "Comms as data: Oolite's $commsSettings as a frozen role/personality/key table of compiled keys; the sim sends keys and params, never text"
    - "Entity params as #<id> references the app resolves within the tick"
    - "A transient world queue (playerComms) flushed into sim events by every step that can run AI code"
key-files:
  created:
    - src/sim/ai/priority/comms.ts
    - src/sim/world/comms.ts
    - tests/sim/world/comms.test.ts
    - tests/sim/ai/priority/comms.replay.test.ts
    - .planning/todos/pending/2026-12-02-comms-entity-params-in-the-hud.md
  modified:
    - src/sim/world/control.ts
    - src/sim/world/control-impl.ts
    - src/sim/world/world.ts
    - src/sim/world/step.ts
    - src/sim/world/snapshot.ts
    - tests/sim/world/control.test.ts
    - tests/sim/ai/test-pilot.test.ts
    - tests/sim/ai/flight-script.test.ts
    - tests/guards/priority-ai-unspawned.test.ts
key-decisions:
  - "lastCommSent and lastCommHeard are ticks compared as tick / 120 s against the windows, with the constructor's 0 meaning tick 0, exactly as the oracle's clock (which starts at 0) records; so a priority 2 or 3 message is held back in a session's first 10 s and a priority 4 one in its first 60 s, where Oolite's large game clock holds nothing back (open item below)"
  - "entityCommsParams gives oolite_entityClass, oolite_entityName and oolite_entityCrew the entity's reference #<id>: the sim holds no names; the HUD resolves them (todo 2026-12-02-comms-entity-params-in-the-hud.md, tripwire on the first priority spawn)"
  - "setCommunicationsRole takes the role script's oolite_personalityMatchesLeader as an argument (null for none): a tree constant set just before the call and read nowhere else, so it is not stored"
  - "The NPC event is commsMessageReceived with the sender in a and no n: plan 23-11 maps the handler's (message, sender) to [n, a], and no priority response reads the message (:5024-5037)"
  - "The sender's message expiry is set whenever the player is strictly within SCANNER_MAX_RANGE, as Oolite's broadcastMessage does; the player's sim event is skipped when docked (receiveCommsMessage's status gate), read as the player's alert condition 0 (unreachable in play: the world is not stepped while docked)"
  - "The $commsAllowed witchspace gate is not ported: stepSim never steps the world on the jump tick or in the tunnel, so no AI runs while Oolite's flag is false; the same jump-step rule settles 23-13's open question about a commsMessage batched with hyperspaceJumped"
  - "The entityPersonality pick (:518-535) is out of reach: every role lists at most one personality; a test pins that and the port takes the first"
patterns-established:
  - "A comms key and params are validated once at the world boundary (broadcastComms); the AI zone trusts its own table"
requirements-completed: [AI-02]
coverage:
  - id: D1
    description: "communicate's throttle windows and lastCommSent/lastCommHeard reproduce the trader/comms-windows and group/distress oracle decisions"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/comms.replay.test.ts#communicate's windows (trader/comms-windows, :339-403)"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/comms.replay.test.ts#the distress helper (group/distress, :674-685)"
        status: pass
    human_judgment: false
  - id: D2
    description: "setCommunicationsRole draws at :492 and :543 as the oracle (pirate/fighter-follow-leader), takes a leader's personality, writes followers' through writeShared"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/ai/priority/comms.replay.test.ts#setCommunicationsRole (:478-555)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A distress call reaches every scanned NPC with an AI and the player in range as a commsMessage sim event; the sender's expiry runs 6 s; nothing out of range or docked"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/comms.test.ts#a distress call from communicate (tracer, D-09)"
        status: pass
      - kind: unit
        ref: "tests/sim/world/control.test.ts#commsMessage refuses a call not from the live actor and malformed comms (plan 23-15, T-23-30)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Delivery is total and bounded and the player comms queue is transient (fast-check, 200-300 runs each)"
    requirement: AI-02
    verification:
      - kind: unit
        ref: "tests/sim/world/comms.test.ts#broadcastComms"
        status: pass
      - kind: unit
        ref: "tests/sim/world/comms.test.ts#stepWorld and the player comms queue"
        status: pass
    human_judgment: false
duration: about 55 min
completed: 2026-12-02
status: complete
---

# Phase 23 Plan 15: NPC comms, sim side Summary

**Oolite's `communicate` throttle, the `$commsSettings` table and the comms role draws are ported as data and pure functions, and a message now travels from the AI through `ShipControl.commsMessage` to every scanned NPC as `commsMessageReceived` and to the player in scanner range as a `commsMessage` sim event, as keys and params only, with the sender's 6 s message expiry that plan 23-35's distress gate reads.**

## Performance

- **Duration:** about 55 min
- **Started:** about 2026-12-02T06:10Z (worktree base cc4e158e)
- **Completed:** 2026-12-02
- **Tasks:** 3 of 3
- **Files:** 14 (5 created, 9 modified)

## Accomplishments

- **`src/sim/ai/priority/comms.ts` (AI zone).**
  - `COMMS_SETTINGS`: `startUp`'s table (`oolite-priorityai.js:6674-6719`) as frozen role, personality and key records holding the compiled key each `[key]` template names, one line cited per row.
  - `getCommunication` (`:6746-6775`) with the `_` no-fallback rule; `communicationPersonalities` (`:6778-6788`).
  - `communicate` (`:339-403`): priority 2 needs 10 s since the last send, 3 needs 10 s since a send and a receive, 4 needs 60 s of both; an empty template sends nothing and keeps `lastCommSent`; an entity argument becomes `entityCommsParams` when it is a ship, else no params.
  - `noteCommsHeard`, `setCommunicationsRole` (draws `:492`, `:543`; leader read through `sharedParam(leader, "crp")`; followers written through `writeShared(..., "crp", "personality", ...)`), `entityCommsParams`, `broadcastAttackMessage` (`:661-671`), the JS `broadcastDistressMessage` helper (`:674-685`: once per long-term cache period, then `ctl.broadcastDistressMessage` and `oolite_makeDistressCall` at priority 2 while the aggressor is valid).
  - `comm` entries 0 and 1 are written one at a time through plan 23-08's accessors; entry 2 (`playerRoleKnown`) is never touched (pinned for both values).
- **`src/sim/world/comms.ts`.** `broadcastComms(world, view, sender, key, params, tick)`: the unpiloted-override broadcast (`ShipEntity.m:12373-12397`). The powered scan in its order; each scanned NPC with an AI gets `commsMessageReceived(a = sender)`; the player strictly within `SCANNER_MAX_RANGE` sets the sender's expiry to `tick + 720` and, unless docked, queues `{ from, key, params }`. No repeat suppression (`:12332` is the plist path), no cap of Wegolite's own. Keys must match `comms.json`'s key pattern (at most 96 characters); params must be a plain object of at most 8 entries, names alphanumeric-led, values at most 128 characters (T-23-30).
- **`ShipControl.commsMessage(id, key, params)`**: live actor and a view only, then `broadcastComms`.
- **`World.playerComms`**: transient; `stepWorld` flushes it into `commsMessage` events after the proximity pass, before the commit; `drainAiEventsNow` flushes what its handlers sent. Never hashed, never snapshotted (`restoreWorld` starts it empty).

## Task Commits

1. **Task 1: one distress call from communicate to an NPC event and a player sim event (tracer)**: `9877aee7` (feat)
2. **Task 2: the throttle windows and the comms role against the traces**: `27a7a364` (test, RED), `bb8df04e` (feat, GREEN)
3. **Task 3: totality and bounds of comms delivery**: `97d1f077` (test; no fix was needed)
4. **Follow-up: the entity-param todo and the spawn tripwire pointer**: `067e45f4` (chore)
5. **Fix: the comms.json path out of the sim comments**: `11cd4f37` (fix)

## Verification

- **Task 1 verify (tracer):** `tests/sim/world/comms.test.ts` 8/8; the no-world-moves set (`tests/oracles/npc`, `tests/app/session/tick-parity.test.ts`, `tests/sim/world/hash.test.ts`) with control, step, `tests/sim/ai` and the ai-zone guard: 22 files, 1029 tests pass. The tracer gate re-ran the automated verify (interactive end-of-phase mode, automated-only verify) and continued.
- **Task 2 verify:** `comms.replay.test.ts` 21/21 and `control.test.ts` 78/78; typecheck exits 0.
- **Task 3 verify:** `comms.test.ts` and `step.test.ts` 57/57 (the properties run 300, 300 and 200 cases); lint exits 0.
- **Broader local runs (Docker):** `tests/sim/world`, `tests/sim/ai`, `tests/guards`, the comms router: 103 files, 3440 tests; `tests/oracles/ai` and `tests/content`: 499; `tests/app/session`: 863; `tests/sim/combat` and `tests/oracles/npc`: 1253; `tests/sim/npc` and `tests/persistence`: 1822; `tests/ui` and `tests/render`: 1031. All pass.
- **Full suite on the remote:** first run at snapshot `97d1f077` had one failure (`tests/content/ai-map.test.ts`, deviation 5: 386 files passed, 1 failed; 12711 tests passed, 1 failed). After the fix, snapshot `11cd4f37` = HEAD: `exit=0 elapsed=434s`.
- **QUAL-12 frozen 20-seed acceptance on the remote:** **21/21 passed** (`npm run test:acceptance`, snapshot `067e45f4`, `exit=0 elapsed=90s`). `11cd4f37` changes only two comments after it. Thresholds and detectors unchanged.
- **No world moved.** No twin hash, golden or oracle was re-pinned; nothing spawns a priority AI, and the comms queue is never hashed.
- **Acceptance criteria:** `src/sim/world/comms.ts` present; `commsMessage(` in `control.ts`: 2; the queued-entry hash case passes; the priority-3 mutation fails the replay; typecheck exits 0; the properties run at least 200 cases; the remote 20-seed run is 21/21.
- No CHANGELOG entry: nothing spawns a priority AI, so nothing user-visible changes.

### Mutations (made by hand, then restored from a copy; `git status` showed only the intended files)

- **Priority 3 ignores `lastCommHeard`** (`if (send < 10) return;`): "should send and suppress exactly as the oracle at priorities 2, 3 and 4" fails (Task 2 acceptance).
- **`flushPlayerComms` does not empty the queue**: three tests fail, among them the stepWorld property and the drainAiEventsNow case.

## TDD

`workflow.tdd_mode` is false, so the classifier gate was not run; the evidence is from the actual runs.

- **Task 2 RED (`27a7a364`)**: 13 of 21 replay tests failed on their assertions (for example the window decisions with `noteCommsHeard` a no-op, `lastCommSent` 10878 instead of 13282, no draws where the oracle drew `[0.5, 0.5, 0.5]`, no `broadcastDistressMessage` call). The helpers existed as signature-only scaffolding in the RED commit so the run failed on assertions, not on imports. Eight cases passed in RED: they pin rules Task 1's `communicate` and `entityCommsParams` already held (the template per send, the empty-template case, the one-personality tripwire, the distress decisions where every key has no template or is held back). Semantic assessment: the failures were the missing behaviour.
- **Task 2 GREEN (`bb8df04e`)**: 21/21 replay tests and 78/78 control tests pass.
- **Task 3 (`97d1f077`)**: the properties passed against the code as it stood; the mutation above shows they can fail.

## Decisions Made

See `key-decisions`. None needs a new locked decision.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `src/sim/world/snapshot.ts` builds the `World` literal**
- **Found during:** Task 1
- **Fix:** `restoreWorld` starts `playerComms: []`; nothing is parsed or written.
- **Committed in:** `9877aee7`

**2. [Rule 3 - Blocking] `broadcastComms` takes the view and the tick**
- **Issue:** the plan names `broadcastComms(world, sender, key, params)`; the scan, the player's position and the docked state come from the actor's view, and the expiry needs the tick.
- **Fix:** `broadcastComms(world, view, sender, key, params, tick)`, as plan 23-35's `postDistress` takes them.
- **Committed in:** `9877aee7`

**3. [Rule 3 - Blocking] The `ShipControl` fakes and the member record in Task 1**
- **Issue:** typecheck needs `commsMessage` in `tests/sim/ai/test-pilot.test.ts`, `tests/sim/ai/flight-script.test.ts` and `CONTROL_MEMBERS` as soon as the member exists, so they landed with Task 1 rather than Task 2.
- **Committed in:** `9877aee7`

**4. [Rule 2 - Missing critical] The entity params need a reference the HUD resolves**
- **Issue:** Oolite's entity params are names; the sim holds none, and the router of plan 23-13 substitutes params as text.
- **Fix:** `#<id>` references (`commsEntityRef`), a todo for the router, and the `priority-ai-unspawned` guard's message pointing at it (`tests/guards/priority-ai-unspawned.test.ts`, outside the file list).
- **Committed in:** `9877aee7`, `067e45f4`

**5. [Rule 1 - Bug] The comms.json path in two comments broke a guard**
- **Found during:** the remote full suite (snapshot `97d1f077`)
- **Issue:** `tests/content/ai-map.test.ts` allows exactly one file naming `generated/comms.json` (its loader); both new comms modules named the path in their header comments.
- **Fix:** the comments say "the compiled `comms.json`".
- **Committed in:** `11cd4f37`

**6. Timing: `entityCommsParams` landed with Task 1**, because `communicate` converts an entity argument through it.

**Total deviations:** 5 auto-fixed (3 blocking, 1 missing critical, 1 bug). **Impact:** no scope change.

## Known Stubs

None that a goal depends on. `entityCommsParams`' `#<id>` values are not resolved by the HUD yet (todo above); no priority ship spawns, so no such message is shown.

## Threat Flags

None new. T-23-30: keys and params validated in `broadcastComms` (tests in `control.test.ts` and the property). T-23-31: the throttle, the scanner's 32 cap, the tick budget and `MAX_PLAYER_COMMS`.

## Open items (for plan 23-33's FIDELITY rows and the owner's later review)

- **The session-start window.** Oolite's clock is the game clock, so a ship's `lastCommSent = 0` never holds a message back; Wegolite's tick starts at 0 per session, and the port, matching the oracle (whose clock also starts at 0), holds back priority 2 and 3 messages in a session's first 10 s and priority 4 ones in its first 60 s. A FIDELITY row is owed; it was not added here to keep the phase's excerpt numbering with plan 23-33.
- **The entity params.** `#<id>` until the HUD resolves them (todo); NPC crew names are not modelled.
- **A sender that dies in the tick it speaks.** The router drops a message whose sender has left the world (plan 23-13); the queue is flushed before the commit, but the router dispatches after the tick's second commit, so a sender killed by the shot resolution of the same tick loses its message. Rare (one tick); left as 23-13 described it.
- **The flood measurement** (D-09) is Phase 23.1's; `aiDropped` under a real comms fan-out is part of it (23-11's open question).

## User Setup Required

None.

## Next Phase Readiness

- Plan 23-12 calls `communicate`, `broadcastAttackMessage` and `broadcastDistressMessage` from its helpers table.
- Plan 23-22's `standard_commsMessageReceived` calls `noteCommsHeard` (the event carries the sender in `a`).
- Plan 23-23's tree starts call `setCommunicationsRole(ctx, role, pmatch)` with each role script's constant.
- Before any priority spawn: the entity-param todo.

## Skills read

- .claude/skills/typescript-best-practices/SKILL.md
- .claude/skills/principle-type-system-discipline/SKILL.md
- .claude/skills/principle-boundary-discipline/SKILL.md
- .claude/skills/principle-test-behavior-not-implementation/SKILL.md
- .claude/skills/render-skills-pointer/SKILL.md (no render work)
- On demand (Skill tool): `vitest`, `javascript-testing-expert`

## Self-Check: PASSED

- FOUND: src/sim/ai/priority/comms.ts, src/sim/world/comms.ts, tests/sim/world/comms.test.ts, tests/sim/ai/priority/comms.replay.test.ts, .planning/todos/pending/2026-12-02-comms-entity-params-in-the-hud.md
- FOUND (on this branch since cc4e158e): 9877aee7, 27a7a364, bb8df04e, 97d1f077, 067e45f4, 11cd4f37
