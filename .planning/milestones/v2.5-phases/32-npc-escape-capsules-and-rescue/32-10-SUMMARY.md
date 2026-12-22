---
phase: 32-npc-escape-capsules-and-rescue
plan: 10
subsystem: sim/law bounty, sim/combat kill credit, sim/world contacts and view, app HUD model, sim/ai priority law conditions, sim/npc proximity
tags: [hulk, escape-capsule, bounty, scanner, police, proximity, fidelity]

requires:
  - phase: 32-07
    provides: "abandonShip (hulk, CLASS_CARGO, no AI) and spawnCapsule with ESCAPE_CAPSULE_KEY"
  - phase: 32-06
    provides: "the view's escapeCapsule fact, which the AI zone reads instead of the capsule key"
  - phase: 32-08
    provides: "scoopIn and the tow state (STATUS_BEING_SCOOPED) a capsule can be in"
  - phase: 32-09
    provides: "npcHasEscapePod in the leaf pod-fit module; the stale E-368 reason to replace"
provides:
  - "killReward: a hulk pays its full bounty (10 decicredits per credit) and counts as a kill; a capsule pays a tenth, uncounted (collectBountyFor:, killIsCargo excludes a hulk)"
  - "NpcContactKind cargo: a CLASS_CARGO ship (a capsule, a hulk) is drawn as a cargo blip, before the hostility test"
  - "BodyView.hulk (a per-step view fact); isDerelict true for a hulk and a wreck; EQ_ESCAPE_POD answers through npcHasEscapePod"
  - "conditionScannerContainsEscapePods ported (oolite-priorityai.js:2177-2186); the reach manifest records it as a port; E-368 faithful"
  - "setProximityAlert: a ship is crewed unless it is a hulk; SHIPS_ARE_CREWED removed; E-69 no longer lists the crew divergence"
affects: [32-14 switch-on of combat.ejection (the first hulks in play), traffic acceptance once hulks exist]

actuals:
  tokens: 173711 # chars/4 over the realized diff before the SUMMARY: code, tests and manifest 63,122 chars (15,781); FIDELITY.md 631,720 chars (157,930), whose padded rows are rewritten whole for line-number moves
  tasks: 3
  commits: 4 # measured before the SUMMARY commit: git rev-list --count plan_head_before..HEAD

plan_head_before: 5e61954bf40f3c41e2ea75a8ce1c8b348e2da38d
plan_head_after: cae261774653c75854db5681128cfa9235fdcfe4

tech-stack:
  added: []
  patterns:
    - "A per-step view fact (hulk) beside escapeCapsule: optional, present only when true, so ship-view member pins exclude it"
    - "A crew gate is read from the alerted ship itself, not from the body it is offered"

key-files:
  created:
    - tests/sim/combat/kill-credit-hulk.test.ts
    - tests/sim/world/view-hulk.test.ts
    - tests/sim/npc/proximity-hulk.test.ts
  modified:
    - src/sim/law/bounty.ts
    - src/sim/combat/kill-credit.ts
    - src/sim/world/contacts.ts
    - src/app/hud-model.ts
    - src/sim/world/view.ts
    - src/sim/world/view-impl.ts
    - src/sim/ai/priority/helpers.ts
    - src/sim/ai/priority/conditions-law.ts
    - src/sim/ai/priority/trees.ts
    - src/sim/npc/proximity.ts
    - tools/ai-harness/ai-reach.ts
    - tools/ai-harness/ai-reach.test.ts
    - tests/oracles/ai/fixtures/manifest.json
    - tests/sim/law/bounty.test.ts
    - tests/sim/world/contacts.test.ts
    - tests/sim/world/view.test.ts
    - tests/ui/hud-model.test.ts
    - tests/sim/ai/priority/law.replay.test.ts
    - tests/sim/npc/proximity.test.ts
    - tests/e2e/capsule-collapse.spec.ts
    - tests/app/session/tick-parity.test.ts
    - tests/app/session/repop-session.test.ts
    - tests/app/session/flight-start-parity.test.ts
    - tests/e2e/traffic.spec.ts
    - tests/e2e/repopulation.spec.ts
    - FIDELITY.md

key-decisions:
  - "The hulk branch of killReward runs before the class switch, so a CLASS_CARGO hulk is never paid as cargo"
  - "The police capsule scan calls conditionCanScoopCargo first, as Oolite does; it caches its false answer into __cache like Oolite's oolite_conditionCanScoopCargo, which moves five twin hashes (re-pinned under the standing v2.5 approval); no golden or replay moved"
  - "The proximity crew gate reads self.hulk directly: Oolite's crew test is on the alerted ship, so ProximityBody (the other body) needs nothing new"

requirements-completed: [AI-10]

coverage:
  - id: D1
    description: "A destroyed hulk pays its full bounty and counts; a capsule pays a tenth and does not; firing on either is no offence"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/combat/kill-credit-hulk.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/law/bounty.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "A hulk and a capsule are drawn as cargo blips on the scanner"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/world/contacts.test.ts#gives a hulk and an escape capsule, both CLASS_CARGO ships, the cargo kind"
        status: pass
      - kind: unit
        ref: "tests/ui/hud-model.test.ts"
        status: pass
      - kind: e2e
        ref: "tests/e2e/capsule-collapse.spec.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "The AI's view knows a hulk (isDerelict, EQ_ESCAPE_POD), and the police capsule scan is Oolite's predicate"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/world/view-hulk.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/ai/priority/law.replay.test.ts"
        status: pass
      - kind: unit
        ref: "tools/ai-harness/ai-reach.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "A hulk gets no proximity alert; a live ship and a capsule do"
    requirement: AI-10
    verification:
      - kind: unit
        ref: "tests/sim/npc/proximity-hulk.test.ts"
        status: pass
      - kind: unit
        ref: "tests/sim/npc/proximity.test.ts#alerts an ordinary ship, which has a crew, and not a crewless hulk in the same place (6116)"
        status: pass
    human_judgment: false

duration: 122min
completed: 2026-12-21
status: complete
---

# Phase 32 Plan 10: Hulks and capsules in the bounty, the scanner, the AI's view and the proximity rule Summary

**A hulk is paid in full and counted, a capsule pays a tenth; both are cargo blips; the AI's view has `hulk`, `isDerelict` and `EQ_ESCAPE_POD` read it, the police capsule scan is Oolite's predicate (false for every stock police hull, which cannot scoop), and a hulk gets no proximity alert.**

## Performance

- **Started:** 2026-12-21T00:56:21Z
- **Duration:** 122 min (about 75 min of it remote runs)
- **Completed:** 2026-12-21T02:58:00Z
- **Tasks:** 3 of 3
- **Files modified:** 29 (3 created)

## Accomplishments

- `killReward` (`src/sim/law/bounty.ts`) pays a hulk `score` decicredits and counts it before the class switch, as `collectBountyFor:` does (`killIsCargo` excludes a hulk); `killVictimOf` passes the hulk flag. A capsule stays CLASS_CARGO: a tenth, uncounted (0 for the stock capsule).
- `npcContacts` gives a CLASS_CARGO ship the `cargo` kind before any other test (`ShipEntity.m:5654-5657`); `buildContacts` draws it as `{ id: "cargo", kind: "cargo" }`, the shape pods already use, so the probe shape is unchanged.
- `BodyView.hulk` on the body and ship views; `isDerelict` reads it (a hulk or a wreck, `OOJSShip.m:994`); `EQ_ESCAPE_POD` answers through `npcHasEscapePod` from the leaf `./pod-fit.js` (no import of `./abandon.js`).
- `conditionScannerContainsEscapePods`: false without a scoop (`conditionCanScoopCargo`, before the scan and its draw), else a capsule (the view's `escapeCapsule` fact) of CLASS_CARGO slower than the ship's top speed; a towed capsule counts (`isInSpace` includes STATUS_BEING_SCOOPED). Nothing in `src/sim/ai` imports `world/capsule.js` except the existing test spawner (`src/sim/ai/test-spawn.ts`, see Issues).
- `tools/ai-harness/ai-reach.ts`: `CAPSULE_SCAN` and its cut removed, the condition moved from `NOW_CUT` to `NOW_PORTED` (comment names plan 32-10); the manifest was regenerated on the pinned tree (`/tmp/oolite-7437f22`) and now records `port`. FIDELITY E-368 is `faithful`.
- `SHIPS_ARE_CREWED` replaced by `isCrewed(ship)` (`!ship.hulk`): `abandonShip` clears the crew and sets the hulk together (`ShipEntity.m:10834-10838`). FIDELITY E-69 keeps only the pair order and the inert-ship divergences.

## Task Commits

1. **Task 1 (tracer): hulks and capsules as cargo blips, a hulk's full bounty** - `81fab6a1` (feat)
2. **Task 2: the hulk and the capsule in the AI's view, the police capsule scan ported** - `4ddf0090` (feat)
3. **Task 3: no proximity alert for a crewless hulk** - `510f3c99` (feat)
4. **Re-pin (deviation, Task 2's effect): the twin hashes the police scoop-check cache moves** - `cae26177` (test)

## Verification

- Task 1 RED: 5 failures as expected; GREEN: `tests/sim/combat tests/sim/law tests/app tests/ui` and the new files, 156 files, 3825 passed, 1 skipped. Guard mutations (the hulk branch after the cargo class; the cargo branch removed from `npcContacts`): 4 failures as expected, reverted. The remote half of the spec mutation (the capsule-collapse spec with the cargo branch removed) was not run.
- Tracer gate (auto, end-of-phase): verify re-run passed; expansion continued.
- Task 2 RED: 5 failures; GREEN, with `OOLITE_SRC`: `tests/sim/world/view-hulk.test.ts tests/sim/ai/priority/law.replay.test.ts tests/sim/ai tests/sim/world/view.test.ts tools/ai-harness tests/oracles/ai tests/contract tests/guards tests/golden`: 114 files, 3409 passed. Guard mutations (`EQ_ESCAPE_POD` returning false; the speed test removed): 3 failures, reverted. Manifest status prints `port`.
- Task 3 RED: 2 failures; GREEN, with `OOLITE_SRC`: `tests/sim/npc tests/contract tests/golden` and both proximity files: 59 files, 1888 passed. Guard mutation (the hulk exemption removed): both hulk cases fail, reverted.
- Lint and typecheck exit 0 on the committed tree.
- `tests/golden`, the law replay and the oracle fixtures pass unchanged. Five twin hashes moved with Task 2 and were re-pinned in `cae26177` (see Deviations 5); Tasks 1 and 3 move no hash (no ship is a hulk until plan 32-14).
- Preservation gate with `PLAN_START=5e61954bf40f3c41e2ea75a8ce1c8b348e2da38d`: exit 0 at `cae26177`.
- Remote, first pass at `510f3c99`: the full suite failed on exactly the five twin pins of three files (`tick-parity.test.ts`, `repop-session.test.ts`, `flight-start-parity.test.ts`; 597 of 601 files passed); `capsule-collapse.spec.ts` and `capsule-rescue.spec.ts` passed (exit 0). The chain was stopped there and rerun after the re-pin.
- Remote, final pass at `cae26177`:
  - `run --rm test`: exit 0 (600 files passed, 1 skipped; 19,562 tests passed, 184 skipped).
  - `run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/capsule-collapse.spec.ts tests/e2e/capsule-rescue.spec.ts tests/e2e/traffic.spec.ts tests/e2e/repopulation.spec.ts"`: exit 0, 7 passed. The two capsule specs are the plan's; `traffic.spec.ts` and `repopulation.spec.ts` are the browser copies of the re-pinned hashes and reach the Node values.
  - `run --rm verify`: exit 0.
  - `run --rm test npm run test:acceptance`: exit 0 (21 passed).
  - `run --rm test npm run test:acceptance:collisions`: exit 0 (21 passed).
  - `run --rm test npm run test:acceptance:traffic`: exit 0 (21 passed, 20 `TRAFFIC-SEED` lines, 1,988 s).

## Decisions Made

- The proximity crew gate reads the alerted ship's own `hulk` flag; nothing new passes through `ProximityBody` (see Deviations).
- The crew rule is exact for the ships Wegolite steers: Oolite's other crewless ships (`unpiloted = yes`: asteroids, barrels, boulders, missiles, splinters, tharglets) are never steered here.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Plan wording] The crew gate is read from `self`, not through `ProximityBody`**
- **Found during:** Task 3
- **Issue:** The plan said to pass what the gate needs through `ProximityBody`, but `setProximityAlert:` tests the crew of the ship being alerted (`ShipEntity.m:6116`), which is the `Entity` argument; `ProximityBody` is the other body.
- **Fix:** `isCrewed(self)` reads `self.hulk`; `ProximityBody` is unchanged.
- **Files modified:** `src/sim/npc/proximity.ts`
- **Committed in:** `510f3c99`

**2. [Rule 2 - Test coverage] The capsule-collapse spec now counts cargo blips**
- **Found during:** Task 1
- **Issue:** The plan (R2-11) assumed both capsule specs read contacts; neither did. `tests/e2e/capsule-rescue.spec.ts` reads no contacts and was left unchanged.
- **Fix:** `tests/e2e/capsule-collapse.spec.ts` gained `cargoBlips(page)` and asserts one more cargo blip after the capsule spawns and the earlier count after its kill.
- **Committed in:** `81fab6a1`

**3. [Fidelity text, not reviewed] FIDELITY E-357 wording extended**
- **Found during:** Task 1
- **Issue:** E-357 (the kill reward) did not say how a hulk and a capsule are paid.
- **Fix:** Added "the full bounty and a counted kill for a hulk, which `killIsCargo` excludes, and a tenth, uncounted, for an escape capsule (D-03, plan 32-10)" and the new test file. The rule is Oolite's; this wording was not reviewed by the reviewer models.
- **Committed in:** `81fab6a1`

**4. [Rule 1 - Test title] `tests/sim/world/view.test.ts`**
- The case "should report no escape pod, ECM or missile for any ship" was renamed to say no escape pod only for a kind without a pod chance (its fixture kind has no `hasEscapePod`), and `SHIP_MEMBERS` excludes the optional `hulk` as it excludes `escapeCapsule`. Committed in `4ddf0090`.

FIDELITY line references moved with the edits (`hud-model.ts`, `kill-credit.ts`, `bounty.ts`, `view-impl.ts`, `conditions-law.ts`, `proximity.ts`); each moved reference was checked against the old line's text.

**5. [Rule 1 - Hash re-pin, owner-sanctioned under the standing v2.5 approval] Five twin hashes moved with the police capsule scan**
- **Found during:** the remote full suite after Task 3 (the local Task 2 run did not include `tests/app`).
- **Issue:** The plan said no hash may move. The ported scan asks `conditionCanScoopCargo` first (`oolite-priorityai.js:2179-2182`), which writes its false answer into the police ship's `__cache` (`:2484-2497`), a hashed slot. Oolite caches it too: every recorded police fixture with an entry holds `oolite_conditionCanScoopCargo: false`.
- **Measured cause:** answering the scoop check without the cache write gives every old value again; diffing the whole `hashWorld` input at each pin against that run, only the police ships' `conditionCanScoopCargo` slot moves (-1 to 0): `e124`..`e128` in the populated AI fight, `e189` in the repopulation twin, `e116` and `e179` in the two frozen flight-start records. No other field or line moves. The pod answer (`EQ_ESCAPE_POD`) was ruled out by the same method.
- **Re-pins:** `POPULATED_AI_HASH` 885ccf0a to e313afa8 (Node and `traffic.spec.ts`), `REPOP_HASH` f4955389 to 109b5495 (Node and `repopulation.spec.ts`), `PLAIN_HASH` a63361a4 to 38ea483a (Node only), the frozen `worldHash` values 3fc856d8 to 80de6e2e and 88677759 to 39283c27 (Node only). The browser copies ran on the remote with the new values (see Verification).
- **Committed in:** `cae26177`

**Total deviations:** 5 (3 Rule 1, 1 Rule 2, 1 unreviewed fidelity wording). **Impact:** none on scope; no CHANGELOG entry, because nothing in play changes until plan 32-14 makes hulks and capsules.

## Issues Encountered

- `rg -n 'world/capsule' src/sim/ai` is not empty: it finds `src/sim/ai/test-spawn.ts:54-55`, a test spawner that existed before this plan (it supplies `TEST_CAPSULE_CREWS`). No production module in the AI zone imports the capsule module, and lint's zone rule passes; the gate as written cannot print nothing without moving that helper, which is outside this plan's files.
- The `playwright-best-practices` skill was not loaded for the Task 1 spec edit.

## Next Phase Readiness

Plan 32-14 can switch on `combat.ejection`: a hulk is then paid, drawn, seen by the AI and exempt from proximity alerts as in Oolite.

## Skills read

typescript-best-practices, principle-type-system-discipline, principle-boundary-discipline, principle-test-behavior-not-implementation, render-skills-pointer (SKILL.md files under `.claude/skills/`), vitest (Skill tool).

---
*Phase: 32-npc-escape-capsules-and-rescue*
*Completed: 2026-12-21*

## Self-Check: PASSED

Files found: the three new test files and this SUMMARY. Commits found on HEAD: 81fab6a1, 4ddf0090, 510f3c99, cae26177.
