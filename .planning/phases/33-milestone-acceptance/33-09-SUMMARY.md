---
phase: 33-milestone-acceptance
plan: 09
subsystem: records
tags: [fidelity, changelog, provenance, key-decisions, todos]

requires:
  - phase: 33-03
    provides: six Chromium shards in CI
  - phase: 33-07
    provides: 33-COMPARISON.md and its (empty) list of established divergences
  - phase: 33-08
    provides: the first CI run on six shards
provides:
  - FIDELITY rows E-458 to E-462 with their excerpts
  - three Key Decisions rows (the capsule from behind the station, the Oolite comparison, three known differences that wait with a todo)
  - an Unreleased CHANGELOG checked entry by entry against the code
  - the tables of the records check of v2.5 (below)
affects: [33-10, milestone-completion]

actuals:
  tokens: 83715
  tasks: 3
  commits: 3
plan_head_before: 87e1b3b00d2c9c44a75c12e92a42a3e5df9ac070
plan_head_after: 26c76c57f394d44891d7a74c5ebe04ca167cc7dc

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/33-milestone-acceptance/33-09-SUMMARY.md
  modified:
    - FIDELITY.md
    - .planning/PROJECT.md
    - CHANGELOG.md
    - docs/PERFORMANCE.md
    - tools/oolite-reference/README.md
    - .planning/todos/completed/2026-11-14-measure-oolite-reference-in-docker.md
    - .planning/todos/pending/2026-12-05-station-queue-congestion-deaths.md
    - .planning/todos/pending/2026-12-13-world-13-faithful-station-queue.md
    - .planning/todos/pending/2026-12-19-population-shuttles-shuttle-tree.md
    - .planning/todos/pending/2026-12-21-stand-in-dock-approach-from-behind.md
    - .planning/todos/pending/2026-12-22-capsule-landing-time-differs-from-oolite.md
    - .planning/todos/pending/2026-12-22-new-ship-destination-default.md

key-decisions:
  - "33-COMPARISON.md lists no established divergence on the current code, so the comparison adds no FIDELITY row; the Key Decisions row gives the first result and the result after the fix"
  - "Three differences from Oolite that had a todo but no FIDELITY row (LT bar colour, owner of a towed cargo pod, comms line of a ship that dies on the same tick) get rows that state the difference only; none is judged better than Oolite"
  - "The fix of plan 33-07 needs no CHANGELOG line: escape capsules themselves are unreleased"

patterns-established: []

requirements-completed: [QUAL-16]

coverage:
  - id: D1
    description: "The known capsule loss behind the station and WORLD-13's second deferral are recorded in FIDELITY, PROJECT.md, PERFORMANCE.md and four todos"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "tests/contract/fidelity.test.ts and npm run test:oolite-src (excerpt E-458 verbatim)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The shard count and the Oolite comparison are recorded, the reference-container todo is closed"
    requirement: QUAL-16
    verification:
      - kind: unit
        ref: "npx vitest run tests/contract tests/guards"
        status: pass
    human_judgment: false
  - id: D3
    description: "CHANGELOG, divergences and provenance of Phases 27 to 32 checked against the code, gaps closed"
    requirement: QUAL-16
    verification:
      - kind: other
        ref: "Tables 1 to 3 below; npm run assets:check"
        status: pass
    human_judgment: true
    rationale: "Whether a change is visible to a player, and whether rows E-459 to E-462 say the right thing, is a judgement; the reviewer models have not seen them"

duration: 22min
completed: 2026-12-22
status: complete
---

# Phase 33 Plan 09: The records of v2.5 Summary

**The capsule that is lost behind the station, the six CI shards and the comparison with headless Oolite are recorded; the check of the whole milestone's records found four differences from Oolite without a FIDELITY row and six CHANGELOG entries that were wrong or incomplete, and closed them.**

## Accomplishments

- **Task 1** (`b80305ab`): FIDELITY E-458 with its excerpt (`DockEntity.m:454-461`) and the Key Decisions row for D-01; the second deferral of WORLD-13 in PROJECT.md, E-343, `docs/PERFORMANCE.md` and four todos; the measured table in the todo on the approach from behind. `src/sim/world/departure.ts` is unchanged.
- **Task 2** (`2ad288af`): the shard row amended (four to six shards, D-05: longest shard 33.7 minutes before, 30.1 minutes on the first run with six); the Key Decisions row "Oolite comparison result, abandonment and capsules (QUAL-16, Phase 33)"; E-273 and E-455 brought up to date with plan 33-07; the todo of the Oolite reference container closed.
- **The list "Established divergences" of `33-COMPARISON.md` is empty on the current code**, so the comparison gave no new FIDELITY row. The Key Decisions row gives both results: first run, C3 off by 63.0 m and 74.1 m against tolerances of 60.6 m and 70.2 m; after `74933ee8` every scenario agrees. The journey times (82 s against 189 s, 102 s against 276 s) are in the row as a reading that no rule judged.
- **Task 3** (`26c76c57`): the three tables below, four FIDELITY rows, one Key Decisions row and the CHANGELOG corrections.

## Table 1: CHANGELOG

Line numbers are those of `CHANGELOG.md` at `26c76c57`. The first released heading is on line 122; nothing below it changed.

### The entries

| Line | Entry | Built by | Still holds at |
|---|---|---|---|
| 11 | The sun and the air heat the cabin; the ship burns up | 30-01, 30-02 | `tests/e2e/cabin-heat.spec.ts:273`, texts `src/ui/game-over.ts:95` and `:96` |
| 17 | Star glare | 28-04 | `src/render/bodies/star-glare.ts:44`, `tests/e2e/star-glare.spec.ts:277` |
| 19 | The planet and the sun are solid | 29-01, 29-02 | `tests/sim/combat/stellar.test.ts:99`, `tests/e2e/cabin-heat.spec.ts:446` |
| 23 | A burnt-out wreck explodes | 29-03, 32-05 | **corrected**: it still said "one slow cloud", which 32-05 changed; `src/app/session/event-router.ts:1361`, `tests/app/session/event-router-wreck.test.ts:346` |
| 26 | Heat Shielding at F3 from tech level 5 | 30-03 | `src/content/generated/equipment.json:197` (raw 4, shown as 5), `tests/app/session/heat-shield.scenario.test.ts:75` |
| 29 | Fuel Scoops collect fuel at the sun, 20 s for an empty tank | 30-04 | `tests/sim/heat-cadence.test.ts:122` (step 2,400 for the 70th tenth) |
| 32 | The scoop indicator | 30-05 | `src/app/hud-model.ts:267`, `tests/hud/scoop-status.test.ts:80` |
| 37 | "Fuel scoop active." stays while fuel flows | 30-05 | `src/app/session/render-driver.ts:878` |
| 40 | "Cabin overheating" at half of the gauge | 30-06, 30 WR-01 | `src/app/heat-warning.ts:26`, `src/app/session/render-driver.ts:889` |
| 45 | Other ships heat, burn and skim | 30-07 | `src/sim/combat/heat.ts:625`, `tests/sim/combat/npc-heat.test.ts:365` |
| 48 | Couriers skim the sun | 30-08, 30-09 | `tests/sim/npc/sun-skim.scenario.test.ts:173` |
| 50 | The ALT hint | 30-06 | `src/app/hints.ts:200`, `tests/app/session/render-driver.test.ts:3816` |
| 53 | The Escape Pod, the eject and the rescue | 31-03 to 31-06 | `src/content/generated/equipment.json:105` (10,000 decicredits), `tests/e2e/escape-pod.spec.ts:220` |
| 61 | The eject clears the legal status | 31-03 | `src/sim/player/escape-pod.ts:224`, `tests/sim/escape-pod.test.ts:358` |
| 63 | The two refusal lines | 31-05 | `src/app/session/event-router.ts:334`, `tests/e2e/escape-pod.spec.ts:380` |
| 65 | The ride: message rows only, forward view, pause | 31-06, 31-07 | **completed** with the browser's question before the page is closed (31-06, no entry had it); `src/app/session/render-driver.ts:960`, `src/app/leave-guard.ts:49` |
| 69 | Ships that lose a fight abandon ship | 32-07, 32-09, 32-14 | **completed** with the pay for a hulk (32-10, no entry had it); `tests/sim/world/ejection-switch.test.ts:73`, `tests/sim/combat/kill-credit-hulk.test.ts:58` |
| 74 | A capsule docks or lands | 32-06 | `src/sim/ai/priority/trees.ts:1321`, `tests/sim/ai/priority/shuttle.test.ts:328` |
| 76 | Scooping a capsule and the Docking Report | 32-08, 32-12 | **completed** with the message that names the crew (32-08, no entry had it); `src/app/session/event-router.ts:412`, `tests/e2e/capsule-rescue.spec.ts:177` |
| 81 | The capsule hint | 32-13 | `src/app/hints.ts:206`, `tests/e2e/capsule-hint.spec.ts:93` |
| 83 | The capsule's own explosion | 32-04 | `src/app/session/event-router.ts:1343`, `tests/e2e/capsule-collapse.spec.ts:180` |
| 86 | A jettisoned or dropped capsule flies off again | 32-11 | `src/sim/world/eject.ts:444`, `tests/sim/world/npc-dump-capsule.test.ts:39` |
| 92 | The CT and FUEL hints | 30-06 | `src/app/hints.ts:197` and `:199` |
| 95 | The CT bar's colours | 30-06 | `src/render/hud/draw.ts:1350`, `tests/hud/cabin-temp-bar.test.ts:44` |
| 98 | The disc and the corona close to the sun | 28-03 | `src/render/bodies/sun.ts:346` |
| 101 | The shimmer and the shift of hue | 28-05 | `src/render/bodies/sun-corona.ts:277` |
| - | "Burning wrecks now break up into Oolite's metal fragments" (Changed) | 32-05 | **removed**: no release ever drew a wreck explosion, so there was nothing to change; line 23 says it |
| 104 | "GalCop Fine" is now "Docking Report" | 32-12, 32 UAT | `index.html:1805`, `src/ui/docked.ts:148` |
| 111 | Stars no longer show through the sun | 28 WR-01 | `src/render/bodies/starfield.ts:95` |
| 113 | The station's name with traffic off | 29-01 | `tests/app/session/death-flow.test.ts:844` |
| 115 | The torus reads the live buoys | 29-03 | `tests/sim/torus.test.ts:551` |
| 117 | Nothing from before a docking reappears at the launch | 31-01, 29 IN-03 | **completed**: it named the laser shot only; the explosion had the same fault in v0.10.0 (`325f4a00` fixed it without an entry); `src/app/session/event-router.ts:1679` and `:1680`, `tests/app/session/event-router-wreck.test.ts:525` |
| 119 | Wrecks in busy systems | 32-03 | `src/sim/world/debris.ts:489`, `tests/sim/world/debris-cap.test.ts:223` |

### Changes in the SUMMARY files that are not one entry each

| Change | Where recorded | Entry |
|---|---|---|
| Phase 27: snapshot v6, compiled records, the equipment keys | 27-01 to 27-10 | none needed, nothing a player sees; `src/sim/world/snapshot.ts:178` |
| Candidate shimmer and its flag | 28-06, 28-07 | none needed, never shipped (28-07 removed it); shimmer in `CHANGELOG.md:101` |
| A docked session clears the partial fuel unit | 30-02 | none needed, below a tenth of a light year; `FIDELITY.md:409` |
| Laser hits warm other ships | 30-07 | `CHANGELOG.md:45` |
| The eject sets the hyperspace target back to the current system | 31-06 | part of the eject "as in Oolite", `CHANGELOG.md:53`; `FIDELITY.md:435` |
| A cargo pod in tow at the eject may still be scooped | 31 EX-01 | `CHANGELOG.md:53` |
| The rescue line leaves out the hold when it was empty | 31 R2-02 | detail of `CHANGELOG.md:53`; `src/app/session/event-router.ts:361` |
| A hulk and a capsule are cargo blips on the scanner | 32-10 | the capsule hint says what to do with one, `CHANGELOG.md:81` |
| A new capsule turns toward its goal 1 to 2 s later | 33-07 | **agreed, no entry**: escape capsules are themselves unreleased, so no released behaviour changed; `src/sim/world/capsule.ts:145` is in the function that was fixed |

## Table 2: decisions and divergences

Row numbers are those of `FIDELITY.md` at `26c76c57`; each cited source line was opened too.

| Decision or divergence | FIDELITY row | Opened at |
|---|---|---|
| 27 D-07 one fuel accumulator for each ship | E-417, E-423 | `FIDELITY.md:411`, `:418` |
| 27 D-12 `has_escape_pod` and `heat_insulation` compiled | E-195, E-196 | `FIDELITY.md:240`, `:263` |
| 28 D-01, D-03, D-05, D-06 geometry, shimmer, 1 m floor | E-230, E-408, E-409 | `FIDELITY.md:301`, `:402`, `:403` |
| 28 D-02 hue offset | E-410 | `FIDELITY.md:404` |
| 28 D-04 no artefact seen, nothing fixed | none needed | `.planning/PROJECT.md:467` |
| 28-03 billboard basis | E-406 | `FIDELITY.md:400` |
| 28 D-07 star glare | E-407 | `FIDELITY.md:401` |
| 29 D-01, D-01a, D-02 a landing ship is spared | E-412 | `FIDELITY.md:406` |
| 29 D-03, D-04, 30 D-04 cause lines | E-175 | `FIDELITY.md:219` |
| 29 D-05, replaced by 32 D-08: wreck explosions | E-150, E-84 | `FIDELITY.md:126`, `:128` |
| 29 D-07 to D-11, D-18 the contact rule, buoys left out | E-411 | `FIDELITY.md:405` |
| 29 D-13 live buoys | E-32 | `FIDELITY.md:52` |
| 29 D-17, 30 D-14 the jump wins on its tick | no divergence: Oolite removes the old system first and updates no cabin while it enters witchspace (`PlayerEntity.m:2658`); skim in E-417 | `.planning/PROJECT.md:468`, `:473` |
| 30 D-01 warning line; CT bar's white flash | E-420, E-421 | `FIDELITY.md:414`, `:415` |
| 30 D-02 skim text | E-419 | `FIDELITY.md:413` |
| 30 D-03 scoop indicator | E-418 | `FIDELITY.md:412` |
| 30 D-05 NPC route to the sun | E-321 (closed), E-424, E-427, E-428 | `FIDELITY.md:242`, `:419`, `:422`, `:423` |
| 30 D-07, D-08 CT, FUEL and ALT hints | **added E-459**: PROJECT.md had the texts, FIDELITY did not | `FIDELITY.md:446`, `src/app/hints.ts:200` |
| 30 D-09, D-10 player and NPC heat | E-45, E-196, E-413, E-414, E-422, E-425 | `FIDELITY.md:65`, `:407`, `:408`, `:417`, `:420` |
| 30-02 partial unit and air factor at docking | E-415 | `FIDELITY.md:409` |
| 30-03 insulation read once for each step | E-416 | `FIDELITY.md:410` |
| 30 D-12 insulation is not inherited | E-426 | `FIDELITY.md:421` |
| 30 WR-02 geometry in double | E-429 | `FIDELITY.md:424` |
| 30-06 the LT bar stays green | **added E-460**: a todo, no row | `FIDELITY.md:416`, `src/render/hud/draw.ts:1270` |
| 31 D-01, D-02 abandoned ship's explosion; eject without one | E-430, E-438, E-440 | `FIDELITY.md:425`, `:433`, `:435` |
| 31 D-03 pause in the ride | E-431 | `FIDELITY.md:426` |
| 31 D-04 HUD hidden, forward view | E-116 | `FIDELITY.md:162` |
| 31 D-05 nothing touches the pod | E-443, E-444, E-445 | `FIDELITY.md:438`, `:439`, `:440` |
| 31 D-06, D-13 the clock advance and its draw | E-432, E-441, E-442 | `FIDELITY.md:427`, `:436`, `:437` |
| 31 D-07, D-08 rescue line, safe kept | E-433 | `FIDELITY.md:428` |
| 31 D-09, D-10 refusal lines, double press | E-434, E-437 | `FIDELITY.md:429`, `:432` |
| 31 D-11 no payout, no new ship | faithful, Key Decision D6 | `.planning/PROJECT.md:247` |
| 31 D-12 the rescue docks and saves | E-404 | `FIDELITY.md:398` |
| 31-03 the eject's place in the tick; target lost | E-435, E-436 | `FIDELITY.md:430`, `:431` |
| 32 D-01 only police hulks destroy themselves | E-320 | `FIDELITY.md:241` |
| 32 D-03 pay for a hulk and a capsule | E-357 | `FIDELITY.md:339` |
| 32 D-05 wreck gate | E-74 | `FIDELITY.md:108` |
| 32 D-06, D-06a the Collapse | E-446 | `FIDELITY.md:217` |
| 32 D-10 a relaunched capsule: speed, energy, temperature | E-455, E-456, E-353 | `FIDELITY.md:450`, `:451`, `:131` |
| 32 D-11 Docking Report | E-364 | `FIDELITY.md:346` |
| 32 D-12 the draws of the settlement | E-454 | `FIDELITY.md:449` |
| 32 D-13 capsule hint | E-451 | `FIDELITY.md:445` |
| 32-02 crew names, `%H` | E-452, E-453 | `FIDELITY.md:447`, `:448` |
| 32-06 no surface event | E-273 | `FIDELITY.md:336` |
| 32-06 lost behind the station | E-458 (Task 1) | `FIDELITY.md:333` |
| 32-07 crew at the abandonment, hulk, crew rules | E-447 to E-450, E-301 | `FIDELITY.md:441` to `:444`, `:135` |
| 32-10 police scan, crewless hulk | E-368, E-69 | `FIDELITY.md:350`, `:99` |
| 32 EX-09 abandoning during the launch | E-457 | `FIDELITY.md:454` |
| 32 EX-10 owner of a cargo pod in tow | **added E-461**: a todo, no row | `FIDELITY.md:452`, `src/sim/combat/scoop.ts:219` |
| 29 IN-04 comms line of a ship that dies on the tick | **added E-462**: a todo, no row | `FIDELITY.md:453`, `src/app/session/event-router.ts:885` |

**The ROADMAP list "Recorded decisions this milestone changes":** every item was amended.

| Item | Result | Opened at |
|---|---|---|
| 27: snapshot v5 to v6 | row "World snapshot version 6" | `.planning/PROJECT.md:463`, `src/sim/world/snapshot.ts:178` |
| 27: the guard against the capsule in the NPC catalogue | now requires the capsule's record | `tools/oolite-ingest/convert/npc-ships.test.ts:290` |
| 27: E-195, E-196 and their rows on "not compiled" | rewritten; the v2.4 decision rows carry dated amendments | `FIDELITY.md:240`, `:263`, `.planning/PROJECT.md:381`, `:382` |
| 28: E-230 rewritten, sun-proximity tripwire retired | row is the ported geometry; the test file is gone since 28-03 | `FIDELITY.md:301` |
| 30: `PLAYER_HEAT_INSULATION` at every reader | the insulation comes from the equipment; the constant is its base value and the default when none is passed | `src/sim/player/outfitting.ts:201` |
| 30: the CT hint | corrected | `src/app/hints.ts:197` |
| 31: "continue on insurance" | reworded | `.planning/PROJECT.md:93` |
| 32: the "nothing ejects" rows | closed, no such sentence left | `FIDELITY.md:240` |
| 32: `POPULATION_DEBRIS_RESERVE` recomputed | stays 104, measured again with a capsule counted | `src/sim/world/limits.ts:410`, `tests/sim/world/population/debris-reserve.test.ts:152` |

## Table 3: provenance

`git diff --name-status --diff-filter=A v0.10.0 HEAD -- public third_party src/content/generated tests/fixtures` gives 19 files, none under `src/content/generated`. No line was missing.

| File | Recorded at |
|---|---|
| `public/models/cobra3-player.glb` | `ASSETS.md:251`, `NOTICE:111` |
| `public/models/escape-capsule.glb` | `ASSETS.md:258`, `NOTICE:106` |
| `public/textures/oolite-particle-blur.png` | `ASSETS.md:318`, `NOTICE:73` |
| `public/textures/oolite-particle-fragments.png` | `ASSETS.md:321`, `NOTICE:76` |
| `public/textures/oolite-particle-fragments2.png` | `ASSETS.md:322`, `NOTICE:77` |
| `public/textures/oolite_escape_capsule_diffuse.webp` | `ASSETS.md:383`, `NOTICE:107` |
| `public/textures/oolite_escape_capsule_diffuse_emissive.png` | `ASSETS.md:301`, `NOTICE:109` |
| `public/textures/oolite_escape_capsule_normal.webp` | `ASSETS.md:384`, `NOTICE:108` |
| `public/textures/oolite_escape_capsule_specular.webp` | `ASSETS.md:385`, `NOTICE:108` |
| `third_party/oolite/Models/oolite_escape_capsule.dat` | `ASSETS.md:75`, `NOTICE:97` |
| `third_party/oolite/Textures/oolite-particle-blur.png` | `ASSETS.md:104` |
| `third_party/oolite/Textures/oolite-particle-fragments.png` | `ASSETS.md:107` |
| `third_party/oolite/Textures/oolite-particle-fragments2.png` | `ASSETS.md:108` |
| `third_party/oolite/Textures/oolite_escape_capsule_diffuse.png` | `ASSETS.md:148`, `NOTICE:98` |
| `third_party/oolite/Textures/oolite_escape_capsule_normal.png` | `ASSETS.md:149`, `NOTICE:99` |
| `third_party/oolite/Textures/oolite_escape_capsule_specular.png` | `ASSETS.md:150`, `NOTICE:99` |
| `tests/fixtures/oolite-reference/crew-characters.json` | `NOTICE:221` (Oolite's generated texts, CC BY-NC-SA 3.0) |
| `tests/fixtures/oolite-reference/abandonment.json` | `NOTICE:227` (measurements; its strings were listed: ids, hashes and state words, no Oolite text) |
| `tests/fixtures/oolite-reference/sun-close.json` | `NOTICE:227` (measurements) |

## Verification

All in local Docker. `OOLITE_SRC` is the pinned tree 7437f22.

| Task | Command | Result |
|---|---|---|
| 1 | the fidelity, tripwire and shuttle tests | exit 0, 34 passed, 1 skipped |
| 1 | `npm run test:oolite-src` | exit 0, 8 files, 1,629 passed |
| 1 | `lint` | exit 0 |
| 2 | `vitest run tests/contract tests/guards`, first run | **exit 1**, 1 failed, 789 passed, 1 skipped: a heading I had put in double quotes in E-273 was read as the quoted Key Decision |
| 2 | the same after the wording fix, `lint`, the search for the old todo path | exit 0, 790 passed, 1 skipped; nothing found |
| 3 | `vitest run tests/contract tests/guards` | exit 0, 790 passed, 1 skipped |
| 3 | `npm run test:oolite-src` | exit 0, 8 files, 1,629 passed (excerpts E-459 to E-462 included) |
| 3 | `lint` | exit 0 |
| 3 | `npm run assets:check` | exit 0, no differences |

Not run, because no code, spec or workflow changed: the full unit suite, `typecheck`, `verify`, `verify-full` and the browser specs. Plan 33-10 runs the release gate.

## Task Commits

1. Task 1: `b80305ab`
2. Task 2: `2ad288af`
3. Task 3: `26c76c57`

## Deviations from Plan

1. **Two todos outside `files_modified`** (Task 2): `2026-12-22-new-ship-destination-default.md` points at E-455, which plan 33-07's hand-over asked for, and `2026-12-22-capsule-landing-time-differs-from-oolite.md` names E-273.
2. **33-07-SUMMARY says that no FIDELITY row described the capsule's old first destination. That is wrong:** E-455 did, for a relaunched capsule. The row now says the witchpoint (read from both sources, not measured). The other SUMMARY was not edited.
3. **A third Key Decisions row** (Task 3), "Three known differences from Oolite wait with a todo". The contract test asks every divergence row to quote PROJECT.md, and no existing row fits a difference that nobody chose. The row says that Oolite stays the target; it decides nothing new.
4. **Task 2's verify failed once** (see the table); the text was fixed, not the test.

## Not reviewed

FIDELITY rows E-458 to E-462, the reworded E-273 and E-455, the three Key Decisions rows and the CHANGELOG changes have not been seen by the reviewer models.

## Seen and left alone

- `.planning/PROJECT.md:329` (how a wreck burns down) still calls the lifetime low-confidence and unmeasured; plan 23-02 measured it.
- `src/app/session/event-router.ts:882` says the live list still holds a ship that died this tick; the todo behind E-462 says it does not.
- `src/sim/npc/behaviours/land.ts` says that every ship nosed at the planet "drifts off for good"; a slow capsule comes back (E-273).
- `tests/measure/soak.measure.ts:250` still says that WORLD-13 is placed in v2.5 (a frozen harness file).
- Several old FIDELITY line cells point at unrelated lines, as the SUMMARYs of Phases 29 and 30 already say; the contract checks only that the line exists.
- `.planning/ROADMAP.md:492` names the closed reference-container todo as a triage candidate, and STATE.md mentions it (the orchestrator's files).

## Next Phase Readiness

Nothing blocks plan 33-10. `33-RUNS.md` and the CI margins todo were not touched. The station-queue tripwire, the soak's allowance and the WORLD-13 todos are in place.

## Self-Check: PASSED

Every cited project file and line exists, the three task commits are ancestors of HEAD, `git diff 06c17758 -- CHANGELOG.md` has no hunk below line 122, and STATE.md and ROADMAP.md are unchanged.
