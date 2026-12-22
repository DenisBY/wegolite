---
phase: 32-npc-escape-capsules-and-rescue
plan: 02
subsystem: sim-world
tags: [crew, oocharacter, legacy-random, string-expander, oracle, reference-container, insurance, snapshot]

requires:
  - phase: 32
    provides: "32-01: comms.json with nom and the eight tables it reaches, character-generic-description, the rescue and capture rewards and their -@-alt lists; the digram table"
  - phase: 27
    provides: "CrewRecord, isCrewRecord, crewHashText and the snapshot's parseCrew"
provides:
  - "src/sim/world/crew-character.ts: genRndNumber, nameStateFor, the shared expander (expandInContext, tableKeyResolver, deferred %R, the \\x7F rule), CrewContent and crewContentFrom, walkCrewName and crewNameWalk, NAME_ORDER / CRIMINAL_OPERAND_ORDER / APOSTROPHE_STARTS_WORD in CREW_RULES, basicSetUp, castInRole, crewSpecies, makeCrew with CrewOriginRule"
  - "CREW_INSURANCE_VALUES (0, 25, 125, 250, 500) replacing MAX_CREW_INSURANCE; isCrewRecord and parseCrew refuse any other insurance"
  - "src/ui/crew-name.ts: crewName and crewDescription"
  - "the crew home (src/sim/world/crew-character.ts) in the v2.5 seams tripwire"
  - "the crew oracle: tools/oolite-reference/steps/crew-characters.steps, the README section, tests/fixtures/oolite-reference/crew-characters.json (394 Oolite characters)"
affects: [32-08, 32-12, 32-13, 32-14]

actuals:
  tokens: 51300
  tasks: 4
  commits: 4

plan_head_before: 853d4a78a243284688e1edc7e4a54dae752b96d5
plan_head_after: 4753012ae8ebe0ab51853e71099a6403454df053

tech-stack:
  added: []
  patterns:
    - "An order C or GNUstep leaves open is a named rule constant (CREW_RULES) with both candidates implemented, so an oracle test can count the witnesses that tell them apart"
    - "A reference-container fixture carries the run's source header and a test that pins its witness counts"

key-files:
  created:
    - src/sim/world/crew-character.ts
    - src/ui/crew-name.ts
    - tests/helpers/crew-content.ts
    - tests/sim/world/crew-character.test.ts
    - tests/sim/world/crew-character.property.test.ts
    - tests/sim/world/crew-description-oracle.test.ts
    - tests/sim/world/crew-character.oolite.test.ts
    - tests/fixtures/oolite-reference/crew-characters.json
    - tools/oolite-reference/steps/crew-characters.steps
    - tests/ui/crew-name.test.ts
  modified:
    - src/sim/world/crew.ts
    - src/sim/world/limits.ts
    - src/sim/world/snapshot.ts
    - tests/sim/world/crew.test.ts
    - tests/sim/world/capsule-records.test.ts
    - tests/sim/world/snapshot-codec.test.ts
    - tests/sim/combat/state.test.ts
    - tests/guards/v25-seams-tripwire.test.ts
    - tools/oolite-reference/README.md

key-decisions:
  - "Crew name order measured in Oolite 1.93.1-255: first name first (344 of 344 human records; surname first 0), 157 witnesses"
  - "Criminal legal status operands measured left to right (55 witnesses; right to left gives 336 of 394)"
  - "GNUstep capitalizedString keeps the letter after the apostrophe of the A’ digram lower case (Bea’re), 39 witnesses"
  - "The \\x7F deletion rule lives in the shared production expander, not a test-only copy: galaxy-0 descriptions draw it (225 of 256 without it)"
  - "Galaxy-0 description oracle: 255 of 256 match; Aleusqu (220) pinned as a hand edit (Oolite commit de017b941 removed a generated doubled 'vicious')"

patterns-established:
  - "Crew draws come only from the stateless crew stream keyed by world seed, ship id and tick; the name state is the character seed's c d e f"

requirements-completed: [LAW-05, AI-10]

coverage:
  - id: D1
    description: "genRndNumber, the name state and the shared name walker (one %R per context, a draw for every array choice, %H free, the recursion limit) reproduce Oolite's crew names; the sim and the UI walk the same draws"
    requirement: "LAW-05"
    verification:
      - kind: test
        ref: "tests/sim/world/crew-character.test.ts"
        status: pass
      - kind: test
        ref: "tests/sim/world/crew-character.property.test.ts"
        status: pass
      - kind: test
        ref: "tests/ui/crew-name.test.ts"
        status: pass
    human_judgment: false
  - id: D2
    description: "The shared expander reproduces Oolite's own galaxy-0 system descriptions (255 of 256, one hand edit pinned)"
    requirement: "LAW-05"
    verification:
      - kind: test
        ref: "tests/sim/world/crew-description-oracle.test.ts"
        status: pass
    human_judgment: false
  - id: D3
    description: "basicSetUp, castInRole (every role branch) and makeCrew's draw order, origin rule and bounty OR"
    requirement: "AI-10"
    verification:
      - kind: test
        ref: "tests/sim/world/crew-character.test.ts#castInRole"
        status: pass
      - kind: test
        ref: "tests/sim/world/crew-character.test.ts#makeCrew"
        status: pass
    human_judgment: false
  - id: D4
    description: "The name order, the + operand order and capitalizedString measured against 394 of Oolite's own characters, every record reproduced"
    requirement: "LAW-05"
    verification:
      - kind: test
        ref: "tests/sim/world/crew-character.oolite.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "A crew insurance outside 0, 25, 125, 250, 500 is refused by isCrewRecord, the hold pod path and the snapshot loader"
    requirement: "AI-10"
    verification:
      - kind: test
        ref: "tests/sim/world/crew.test.ts"
        status: pass
      - kind: test
        ref: "tests/sim/world/snapshot-codec.test.ts#BAD_CREWS"
        status: pass
      - kind: test
        ref: "tests/sim/combat/state.test.ts#isHeldPod"
        status: pass
    human_judgment: false

duration: 100min
completed: 2026-12-20
status: complete
---

# Phase 32 Plan 02: Crew character Summary

**Oolite's OOCharacter ported onto a keyed crew stream: one shared name walker for sim and UI, basicSetUp and castInRole exact, insurance held to Oolite's five values, and the three orders C leaves open measured against 394 of Oolite's own characters (every one reproduced).**

## Performance

- **Started:** 2026-12-20T07:40:00Z
- **Completed:** 2026-12-20
- **Tasks:** 4
- **Files modified:** 19

## Accomplishments

- `src/sim/world/crew-character.ts`: `gen_rnd_number`, the name state, Oolite's string expander for the crew keys (deferred `%R`, array choices that always draw, `%H`, the `\x7F` rule, the recursion and size limits), `basicSetUp`, `castInRole` and `makeCrew` with its draw order (origin byte only when drawn, six seed bytes, then the role's draws) and the bounty OR.
- `src/ui/crew-name.ts`: `crewName` through the same walker, and `crewDescription` ("a human colonial from Lave") with no draw.
- `CREW_INSURANCE_VALUES` replaces `MAX_CREW_INSURANCE`; `isCrewRecord`, the hold pod path and the snapshot's `parseCrew` refuse any other value (threat T-32-04).
- The description oracle (255 of 256 galaxy-0 descriptions) and the crew oracle (394 of 394 Oolite characters).

## Task Commits

1. **Task 1: crew character with the shared name walker** - `e933c297` (feat)
2. **Task 2: expander against Oolite's galaxy-0 descriptions, sim/UI property** - `e207816a` (test)
3. **Task 3: castInRole branches, crewDescription, insurance set** - `04761c55` (feat)
4. **Task 4: crew oracle in the reference container** - `4753012a` (test)

## Crew oracle

For plan 32-13's FIDELITY row. Measured on Oolite 1.93.1-255 (Linux build) in the reference container, 2026-12-20, through `ship.setCrew({ origin, random_seed: "a b c d e f" })` with no role, read back through `ship.crew[0]`. 394 records: 320 human by government (40 per government 0 to 7), 50 non-human, 24 witness seeds chosen by a scratch run of the port; 344 human in total.

- **Name order: measured, first name first.** Human full matches (name, legal status, insurance): first name first 344 of 344, surname first 0 of 344. Witnesses (records whose legal status or insurance differs between the two orders): 157.
- **`+` operand order: measured, left to right.** Witnesses (criminal human records whose two orders differ): 55. Right to left reproduces 336 of 394.
- **`capitalizedString`: measured, no new word after `’`** (`Bea’re`, not `Bea’Re`). Witnesses: 39. A new word there reproduces 352 of 394.
- Descriptions and species match on all 394. No code changed in Task 4: the port's defaults were already the measured ones.
- **Description oracle:** 255 of 256 galaxy-0 descriptions match; 1 pinned exception (Aleusqu, system 220: the generator gives "vicious vicious shrews", as Oolite 1.76 did; Oolite commit de017b941 removed the doubled word from planetinfo.plist by hand).

## Plan-level verification

- Remote full Vitest suite (snapshot `4753012a`): exit 0, 570 files passed and 1 skipped, 19172 tests passed and 176 skipped (plus the separate project: 1 file, 348 tests passed).
- 20-seed acceptance (`npm run test:acceptance`, snapshot `4753012a`): exit 0, `tests/acceptance/npc-flight.acceptance.ts` 21 of 21 passed (epochs 1 to 20), 105.6 s.
- Traffic acceptance (`npm run test:acceptance:traffic`): snapshot `4753012a`, exit 0, `tests/acceptance/traffic.traffic.ts` 21 of 21 tests passed, 2242 s.
- Preservation gate (`git diff --name-only 853d4a78..HEAD -- package.json package-lock.json tests/golden src/content/generated src/sim/world/population src/app src/render`): empty. No hash or golden moved.
- Local: lint 0, typecheck 0; `tests/sim/world tests/sim/combat tests/golden tests/ui/crew-name.test.ts` 149 files, 5538 passed.
- Guard mutations, each failing as intended: no draw for a one-element list (4 walk tests), a test-first legal loop, a separate `%R` per occurrence, the `\x7F` rule removed (225 of 256 descriptions), the carry removed (200), capitalisation removed (231), and, run together, hunter's base insurance replaced by 0, `isCrewRecord` without the set and `parseCrew` back on a 0..1,000,000 bound (10 cases: 2 hunter, 5 `isCrewRecord`, 1 hold pod, 2 snapshot), and `NAME_ORDER` surname first (396 of 397 oracle cases).

## Decisions Made

See `key-decisions` in the frontmatter. The three open orders were settled by measurement with at least 39 witnesses each, so none is an assumption.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Shared test helper for the committed crew content**
- **Found during:** Task 1
- **Issue:** Five test files build `CrewContent` from the compiled comms and galaxy-0 data; the plan lists no helper.
- **Fix:** `tests/helpers/crew-content.ts` (`galaxy0Systems`, `committedComms`, `committedCrewContent`).
- **Commit:** `e933c297`

**2. [Rule 2 - Correctness] The `\x7F` rule in the shared production expander**
- **Found during:** Task 2
- **Issue:** The plan placed the `\x7F` deletion rule in the description oracle's test-only expander, but it belongs to Oolite's `Expand` loop, which the crew keys share.
- **Fix:** The rule lives in `expandInContext`; its mutation was run there (225 of 256 descriptions without it), plus a synthetic unit case.
- **Commit:** `e207816a`

**3. [Rule 2 - Testability] Extra exports**
- `crewNameWalk`, `legalAndInsuranceFrom`, `CharacterRules`/`CREW_RULES` and `crewSpecies` are exported so the property test, the UI module and the oracle can drive one rule set; `crewContentFrom` refuses a list `character-generic-description` and `CrewContent.texts` types it as one string (Oolite's is one string; a list would draw from the name state).
- **Commits:** `e933c297`, `04761c55`

None of these changed a planned behaviour.

## Issues Encountered

- The local scratch selector could not import `tests/helpers/crew-content.ts` under `tsx` (`import.meta.glob` in `src/content/comms.ts`); it read the generated JSON directly instead.

## Next Phase Readiness

- Plan 32-08 and 32-14 can call `makeCrew` with the content from `crewContentFrom`; plan 32-12 reads the reward texts from `content.texts`; plan 32-13 has the measured orders and counts above for its FIDELITY row.

## Self-Check: PASSED

All 10 created files exist; commits e933c297, e207816a, 04761c55 and 4753012a are ancestors of HEAD.
