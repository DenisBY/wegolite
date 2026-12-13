---
phase: 23-priority-ai-traders-and-pirates
plan: 13
subsystem: ui
tags: [hud, comms, word-wrap, canvas2d, content, fidelity]
status: complete

requires:
  - phase: 23-priority-ai-traders-and-pirates
    provides: "plan 23-01 (phase split, D-09 flood measurement carried to 23.1), plan 23-02, plan 23-09 (wave ordering only); the reserved commsMessage sim event (src/sim/events.ts)"
provides:
  - "wrapMessage (src/render/hud/format.ts): Oolite's printLongText: word wrap, measured in whole glyph advances against the 60-advance message span"
  - "MessageQueue wraps every posted message into rows sharing the message's time, with an optional \"comms\" tone; createMessageQueue takes { rows, wrap }"
  - "commsMessage routed to hudMessages: sender named from the world and the catalogue, text expanded in the UI, \"<name>:\\n <text>\" for 4.5 s in green, only in flight"
  - "expandComms (src/ui/comms-text.ts) and the comms loader (src/content/comms.ts, SessionCore.comms, boot load)"
  - "comms.json carries descriptions.plist's digrams table when a string uses %R"
  - "FIDELITY E-258..E-262, PROJECT.md Key Decisions row, todo 2026-12-01-comm-log-window.md"
affects: [23-15, 23-31, 23-32, 23.1]

actuals:
  tokens: 22750
  tasks: 2
  commits: 4
plan_head_before: f4d9509e36aee7bc9232557cb8ab53259bd457b6
plan_head_after: 44561301

tech-stack:
  added: []
  patterns:
    - "HUD text measured in whole monospace glyph advances (integers), so wrap comparisons are exact"
    - "Comms text expanded only in the UI from compiled content with an injected UI-side generator"

key-files:
  created:
    - src/content/comms.ts
    - src/ui/comms-text.ts
    - tests/render/hud/wrap.test.ts
    - tests/app/session/event-router-comms.test.ts
    - tests/ui/comms-text.test.ts
    - .planning/todos/pending/2026-12-01-comm-log-window.md
  modified:
    - src/render/hud/format.ts
    - src/render/hud/messages.ts
    - src/render/hud/draw.ts
    - src/app/hud-model.ts
    - src/app/session/event-router.ts
    - src/app/session/context.ts
    - src/app/session/start-session.ts
    - src/content/schemas/comms.ts
    - src/content/generated/comms.json
    - src/content/generated/manifest.json
    - tools/oolite-ingest/convert/comms.ts
    - tools/oolite-ingest/convert/comms.test.ts
    - tests/golden/content/comms.json
    - tests/content/ai-map.test.ts
    - tests/app/session-order.test.ts
    - FIDELITY.md
    - CHANGELOG.md
    - .planning/PROJECT.md

key-decisions:
  - "The wrap width is the plan's 60-glyph span (x 830.4 to 1665.6), measured in whole glyph advances; Oolite's strict < is kept, so a line of exactly 60 glyphs wraps; recorded as a FIDELITY divergence (Oolite's message_gui is 252 units, 567 design px)"
  - "Comms rows are drawn in Oolite's text_comms_color (green) through a MessageRow tone"
  - "%R is expanded from descriptions.plist's digrams table, now compiled into comms.json when a string uses %R"
  - "A comms event whose sender is no longer in the world (store.live) is not shown"

patterns-established:
  - "MessageQueue options object { rows, wrap } with the HUD's wrap as the default"

requirements-completed: [AI-02]

duration: 85min
completed: 2026-12-02
---

# Phase 23 Plan 13: HUD word wrap and NPC comms Summary

**Oolite's `printLongText:` word wrap on the HUD message rows, and NPC comms shown as Oolite's player receives them (`"<name>:\n <text>"`, 4.5 s, green, only in flight) with the text expanded in the UI from the compiled `comms.json`; the comm log window is recorded as absent.**

## Performance

- **Duration:** about 85 min (including two queued remote `verify` runs)
- **Completed:** 2026-12-02
- **Tasks:** 2 of 2
- **Files modified:** 24 (6 created)

## Accomplishments

- `wrapMessage(text, maxWidth, measure)` ports `GuiDisplayGen.m:736-794`: split on `\n`, keep a line narrower than the area, else take words while the row with its trailing space plus the next word stays narrower; a word wider than the area is never cut; the empty rest after an overlong last word is an empty row, as in Oolite. Two guards end the inputs on which Oolite recurses without end.
- `MessageQueue.enqueue` wraps every message (all ten existing enqueue sites and `render-driver.ts:917` wrap without edits); each row scrolls the area and carries the message's time; the repeat rule compares whole messages.
- `commsMessage` is routed to `hudMessages`: the sender is named from the world entity's spec key (catalogue name, then compiled target name, then the key), the key is expanded by `expandComms` (params, entries with a UI-side random pick, digit keys from `system_description`, `%H`, `%R`), and `"<name>:\n <text>"` is posted for 4.5 s with the comms tone; nothing while docked or after death.
- The pirate demand is quoted from the pin (`descriptions.plist:653` at 7437f22) as a test fixture; the compiled `oolite-comms-makePirateDemand` equals it, and it wraps into two HUD rows.
- FIDELITY E-258 to E-262 (excerpts checked verbatim against `git archive 7437f22` with `OOLITE_SRC`), a PROJECT.md Key Decisions row, the comm log todo, and CHANGELOG Added and Changed lines.

## Task Commits

1. **Task 1: one NPC comms message from sim event to wrapped HUD rows (tracer)** - `3ffe02a7` (feat)
2. **Task 2: the records: comm log absent, comms on the HUD** - `e5199a90` (docs)
3. **Follow-up: FIDELITY pointers moved to the lines the HUD changes shifted** - `dcd53250` (docs)
4. **Fix: entity ids kept out of the router, ASSETS.md hash of the new comms.json** - `44561301` (fix)

## Decisions Made

- **Wrap width.** The plan names the message area as the 60-glyph span (x 830.4 to 1665.6). Oolite's own `message_gui` is 252 units (567 design px) of a proportional font, about 41 characters; the plan's width keeps every existing line of up to 59 glyphs on one row (the e2e specs match whole lines such as "Witchspace jump aborted: too close to Coriolis Station"). Recorded as a divergence in FIDELITY E-258 and the PROJECT.md row; plan 23-31, which retires the clamp, is the natural place to revisit it.
- **Strict test kept.** Oolite wraps when `width < area` fails, so a line of exactly 60 glyphs wraps: "Too wide for the slot - roll 90 degrees to match the opening" now shows as two rows (CHANGELOG Changed). The docking e2e spec matches `row.includes("Too wide for the slot")` and still passes.
- **Whole advances, not px.** In px, 56 x 13.92 + 4 x 13.92 falls just under 60 x 13.92 in floating point, so the wrap measures in glyph advances (integers) of the monospace font that `hudFont` pins.
- **Sender name.** The plan's "fallback the role's display name" is implemented as the existing `identName` chain (catalogue name, compiled target name, spec key). A sender no longer in `store.live` has no name and its message is not shown.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Fidelity] Comms rows drawn in Oolite's comms colour**
- **Found during:** Task 1
- **Issue:** `addCommsMessage:` writes in `text_comms_color` (`hud.plist` `greenColor`, `Universe.m:6379`); the plan did not mention it, and the HUD drew every row yellow.
- **Fix:** `MessageRow.tone?: "comms"`, `HUD_COMMS_COLOR` in `draw.ts`, the tone passed through `hud-model.ts` (both files outside `files_modified`).
- **Commit:** `3ffe02a7`

**2. [Rule 3 - Blocking] `%R` needs Oolite's digram table**
- **Found during:** Task 1
- **Issue:** `oolite-comms-thanksForHelp` and `police-attack-warning` use `%R`, which Oolite expands from `descriptions.plist` `digrams` (`OldRandomDigrams`); the table was not compiled, so the text could not be expanded.
- **Fix:** `comms.json` carries `digrams` exactly when a reached string uses `%R` (schema refine, converter, converter tests, golden, regenerated content and manifest; `assets:check` reports no differences).
- **Commit:** `3ffe02a7`

**3. [Rule 3 - Blocking] No app loader for `comms.json`**
- **Found during:** Task 1
- **Issue:** Nothing loaded the comms strings (Phase 21 left them unimported, and `tests/content/ai-map.test.ts` asserted no importer).
- **Fix:** `src/content/comms.ts` (`loadComms`, `parseComms`), `SessionCore.comms`, the boot content load; the ai-map guard now allows exactly that one loader.
- **Commit:** `3ffe02a7`

**4. [Rule 3 - Blocking] Routing pins**
- **Issue:** `tests/app/session-order.test.ts` pins the routing table (25 kinds) and the reserved kinds that pass through.
- **Fix:** 26 kinds with `commsMessage: ["hudMessages"]`; the reserved-kind loop skips `commsMessage`.
- **Commit:** `3ffe02a7`

**5. [Rule 1 - Bug] FIDELITY pointers shifted by the edits**
- **Fix:** 13 Wegolite cells in `messages.ts`, `draw.ts`, `event-router.ts` and `hud-model.ts` moved to the lines that hold the same code.
- **Commit:** `dcd53250`

**6. [Rule 1 - Bug] Two full-suite guards failed on the first remote `verify`**
- **Found during:** Task 2 (remote `verify` of `e5199a90`, exit 1: 2 failed, 12401 passed)
- **Issue:** `tests/guards/entity-id-scope.test.ts`: the router named the `EntityId` type outside `src/sim`; `tests/compliance-assets.test.ts`: ASSETS.md still held the old SHA-256 of `comms.json`.
- **Fix:** `commsSenderName` takes the `commsMessage` event and reads `event.from` during the dispatch (no `EntityId` import; the id is never stored, per-world id scope D-06); the ASSETS.md row has the new hash and names the `digrams` field; the FIDELITY pointers into `event-router.ts` follow the shifted lines.
- **Commit:** `44561301`

**7. Additional test file** `tests/ui/comms-text.test.ts` for `expandComms` (one test file per code file).

**Total deviations:** 6 auto-fixed (1 fidelity, 3 blocking, 2 bugs or bookkeeping) plus one extra test file. **Impact:** the plan's scope is unchanged; the content change is additive (one optional field) and the HUD colour follows Oolite.

## Issues Encountered

- `@typescript-eslint/await-thenable` rejects `await fc.assert(...)` with fast-check 4's synchronous properties; the property tests call `fc.assert` without `await`, as the rest of the suite does.

## Interface notes for later plans

- **23-15:** a `commsMessage` whose `from` is no longer in `world.store.live` when the router sees it is dropped. If the player-comms queue is drained after the tick-end commit, a sender that dies in the same tick loses its message; draining before the commit, or carrying the sender's spec key, keeps it. The router looks the sender up in the live world at dispatch, so a `commsMessage` dispatched after a `hyperspaceJumped` of the same batch would read the new system's world (ids restart per world); emitting player comms before the jump event, or dropping them once a jump is in the batch, avoids a wrong name. Open question for 23-15, not settled here.
- **23-31:** `hud-model.ts` still clamps each row to 60 characters; after the wrap a row is at most 59 glyphs plus a trailing space, so only a single word wider than the area is still cut.
- **23-32:** the witch-blocked line with a long NPC name will now wrap instead of being cut.

## Verification

- Targeted Vitest (Docker, local): `tests/render/hud/wrap.test.ts`, `tests/app/session/event-router-comms.test.ts`, `tests/ui/comms-text.test.ts`, `tools/oolite-ingest/convert/comms.test.ts`, `tests/content/ai-map.test.ts`, `tests/app/session-order.test.ts`, `tests/hud/*`, `tests/ui/hud-model.test.ts`, `tests/app/session/start-session.test.ts`, `tests/guards/hud-message-length.test.ts`, `tests/app/session/event-router-ident.test.ts`, `tests/app/session/hyperspace-controller.test.ts`, `tests/app/hints.test.ts`: 20 files, 455 tests passed.
- `tests/contract/fidelity.test.ts` with `OOLITE_SRC` set to `git archive 7437f22 src Resources`: 24 passed, including the verbatim excerpt check.
- `docker compose run --rm lint`, `typecheck`: pass. `assets npm run assets:check`: no differences.
- Remote `verify` (fast gate): first run on `e5199a90` ended `exit=1 elapsed=440s snapshot=e5199a90` (2 failed, 12401 passed: the two guards fixed in `44561301`); rerun ended `exit=0 elapsed=568s snapshot=44561301` (unit: 377 files passed, 1 skipped; 12403 tests passed, 62 skipped; e2e smoke: 28 passed). The snapshot equals this branch's HEAD at the run.
- The frozen 20-seed acceptance run is not due: no file under `src/sim/**` or `ships-npc.json` changed.

## Acceptance criteria

- `grep -c "wrapMessage" src/render/hud/format.ts` = 1 (PASS, at least 1)
- `grep -c "commsMessage" src/app/session/event-router.ts` = 4 (PASS)
- The pinned line is a fixture string in `tests/render/hud/wrap.test.ts` citing `descriptions.plist:653` at 7437f22 (PASS)
- `test -f .planning/todos/pending/2026-12-01-comm-log-window.md` (PASS)
- `grep -c "comm_log_gui" FIDELITY.md` = 2 (PASS)

## Skills read

`.claude/skills/typescript-best-practices/SKILL.md`, `principle-type-system-discipline`, `principle-boundary-discipline`, `principle-test-behavior-not-implementation`, `render-skills-pointer` (Read tool); `vitest` and `javascript-testing-expert` (Skill tool). No three.js skill: the HUD is Canvas 2D.

## Threat Flags

None beyond the plan's register: T-23-26 (text from compiled content only, params substituted, never evaluated, Canvas 2D) and T-23-27 (the wrap ends on any input, checked by a property over arbitrary strings and widths, NaN included) are mitigated as planned.

## Next Phase Readiness

Plan 23-15's `commsMessage` events are shown as soon as they are emitted; plan 23-31 can retire the clamp; plan 23-32 can switch to Oolite's witch-blocked string.

## Self-Check: PASSED

- Created files present: src/content/comms.ts, src/ui/comms-text.ts, tests/render/hud/wrap.test.ts, tests/app/session/event-router-comms.test.ts, tests/ui/comms-text.test.ts, .planning/todos/pending/2026-12-01-comm-log-window.md
- Commits on this branch: 3ffe02a7, e5199a90, dcd53250, 44561301 (log f4d9509e..HEAD)
