---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
plan: 11
subsystem: browser-spec-and-records
tags: [e2e, playwright, cabin-heat, sun-skim, air-friction, fidelity, records, re-pins]
status: complete

requires:
  - phase: 30-cabin-heat-heat-shielding-and-sun-skimming
    provides: the player's heat (30-01), the air (30-02), Heat Shielding (30-03), the skim (30-04), the scoop indicator and text (30-05), the warning, the CT colours and the hints (30-06), NPC heat (30-07), insulation (30-08), the couriers' route (30-09), the acceptance runs (30-10)
provides:
  - "tests/e2e/cabin-heat.spec.ts: the burn at the sun, the skim, the leaving and the air in the browser bundle (4 flights, about 40 s)"
  - "flightStartAt takes an optional fuel (tenths); a fixture without it keeps its bytes"
  - "the records of the phase agree with the code: FIDELITY ledger rows for the new constants, PROJECT.md Active entry and the row for the pins that moved once per cause, CHANGELOG"
affects: []

requirements-completed: [DEATH-05, DEATH-07, DEATH-08, CBT-13, AI-16, QUAL-15, QUAL-16]

actuals:
  tokens: 15210 # chars/4 over the diff f076d062..00fabc70 (60,842 chars)
  tasks: 2
  commits: 3

plan_head_before: f076d062dd10c9354c51e26afa4a6059a8cd6afb
plan_head_after: 00fabc70ada55c93e9f18f59fd7657a0d3ed6276
commits: 3

coverage:
  tests-added:
    - "tests/e2e/cabin-heat.spec.ts: 4 flights (burn, skim, leave, air)"
---

# Phase 30 Plan 11: Cabin Heat in the Browser, and the Phase's Records Summary

**One browser spec flies the burn at the sun, the skim, the leaving and the fast flight low over the planet through the real bundle, and the FIDELITY, PROJECT and CHANGELOG records now say what Phase 30 built, with every re-pin of the phase listed once per measured cause.**

## What was built

### Task 1 (tracer): the browser spec

Commit `6370a6f2`: `tests/e2e/cabin-heat.spec.ts` (new), `tests/e2e/helpers/save-fixtures.ts` (the optional `fuel`).

All four flights start through the flight-start seam (`?test=1&clock=manual&flight=...`) on the default traffic-off URL, and step with `advanceTicks`. A heat record on the player needs no world and no hulls, so no traffic is needed.

1. **The burn (DEATH-07, QUAL-15).** 1.02 sun radii from the sun's centre, speed 0, insulation 1. The cabin starts near 60 and rises monotonically. "Cabin overheating" is absent before 128 and present in the message rows at the first read at or above 128. It climbs above 230.4 (red alert) and stays under 256 while alive; F5 shows "Condition: Red". Then it steps to `mode == "dead"` with `death == {damage: "heat", culprit: "sun"}`, and the game-over screen cause line reads "Burned up near the sun".
2. **The skim (DEATH-05).** 1.10 radii, 350 m/s along the surface, fuel 60, Fuel Scoops. After 1 s: fuel an integer above 60 and below 70, scoop "active", "Fuel scoop active." in the rows. After 4 s: fuel exactly 70, scoop "ready". After 5 s: still 70 and the text is gone.
3. **Leaving.** Fuel 10. After 1 s the ship skims; it is moved to 3 sun radii; 2 s later the fuel equals the value kept, the scoop is "ready" and the text is gone.
4. **The air (DEATH-08, QUAL-16).** 4 km over the planet, level at 350 m/s, on the side away from the station. The ALT hint is in the rows once ("ALT: altitude — fly slowly near a planet, or the ship overheats"); after 3 s the cabin is above 100 and the hint is still counted once; 2 s later the hint is gone.

The spec runs in 79 s for the three files together (cabin-heat: 23.8 s, 4.3 s, 3.8 s and 2.9 s).

### Comments the phase made untrue

Commit `3cf5a94a`, comments only: `src/sim/combat/shields.ts` (the insulation is an argument, 1 or 2 with Heat Shielding, not "insulation 1") and `src/sim/world/entity.ts` (the fuel accumulator is shared by the burn and the skim now). No line moved, so no FIDELITY line cell needed a remap. The other hits of the search (`rg -n "Phase 30|F3 sells" src` and the stale-wording search) are true as they stand.

### Task 2: the records

Commit `00fabc70`.

- **FIDELITY.md.** The two cabin rows of the constants ledger now name insulation 1 without and 2 with Heat Shielding (and the heat divided by it). Four new ledger rows hold the constants the phase added, each with its Oolite lines and its pinning test: the sun temperature 1250 and the insulation factor 0.00175; air friction 0.5 and its cut-off 0.005; the skim proximity 0.75, 0.010 per metre and 0.1 m/s; the NPC tank 70, the charge-rate numbers (0.65, 3, 0.33) and the heavy hull heat (400,000 and 200,000). All 16 rows E-413 to E-428 exist, and each of E-413..E-428, E-45, E-46, E-196, E-203, E-321 and E-396 points at a line that holds its named symbol (checked with a script that prints the cited line of every row). "no NPC cabin heats until Phase 30" appears nowhere in FIDELITY.md.
- **PROJECT.md.** The Active entry names what Phase 30 delivered; the milestone's "deferred at scoping" line says the scoop indicator was taken in again (D-03); the row on compiled `heat_insulation` gains the plan 30-08 amendment (Phase 30 passes the courier's 6 and the sun-skimmer's value at spawn, not the compiled value); the rows of plans 30-01 to 30-10 are each there once (the replaced rows 'External cabin temperature is 0' and 'NPCs have no cabin temperature' already carry their dated supersede notes). New row **"Phase 30's pins moved once per cause (D-06, D-13)"**, listing the re-pins below.
- **CHANGELOG.md.** Earlier plans had written one entry for each player-visible thing; the burn entry now also names the two game-over lines.

## Re-pins of the phase, once per measured cause

Plans 30-02..30-07, 30-10 and this plan moved no pin. "Node only" means no browser copy exists.

| Plan | Cause (measured) | Pin | Old | New |
| ---- | ---------------- | --- | --- | --- |
| 30-01 | the player's cabin is a float32 and the sun term exists | `HASH_60_AFTER_KILL` (and `TWIN_HASH_60_AFTER_KILL` in combat.spec.ts) | 9c90e249 | e7cbdb18 |
| 30-01 | same | `DAMAGE_HASH_60_AFTER_KILL` (and its twin) | 62b24238 | 5574ee2d |
| 30-01 | same | `POPULATED_AI_HASH` (and the copy in traffic.spec.ts) | f454d865 | bef7e8f0 |
| 30-08 | insulation 6 on the couriers' mother ships (`;ins:6.000000`) | `POPULATED_AI_HASH` | bef7e8f0 | a14d03ec |
| 30-08 | same | `HASH_60_AFTER_KILL` (and twin) | e7cbdb18 | de08d4f8 |
| 30-08 | same | `DAMAGE_HASH_60_AFTER_KILL` (and twin) | 5574ee2d | 364cc94d |
| 30-08 | same | `REPOP_HASH` (and the copy in repopulation.spec.ts; REPOP_HASH did not move in 30-01) | 647b38b4 | 0ec035a1 |
| 30-08 | same | `PLAIN_HASH` (Node only) | c38eece1 | 6f092112 |
| 30-08 | same | flight-start death ram start / after 240 ticks (Node only) | 30e2f8a7 / 3b0ae2aa | b48004ad / e770c38a |
| 30-08 | same | flight-start Onisqu start / after 240 ticks (Node only) | 1a6bfe3c / ed6561f3 | 67a13a9c / e4d3e45b |
| 30-09 | couriers short of fuel head for the sun | `POPULATED_AI_HASH` (and the traffic.spec.ts copy) | a14d03ec | 885ccf0a |
| 30-09 | same | `REPOP_HASH` (and the repopulation.spec.ts copy) | 0ec035a1 | f4955389 |
| 30-09 | same | `PLAIN_HASH` (Node only) | 6f092112 | a63361a4 |
| 30-09 | same | death ram after 240 ticks (Node only) | e770c38a | 3fc856d8 |
| 30-09 | same | Onisqu after 240 ticks (Node only) | e4d3e45b | 88677759 |

The kill twins did not move in 30-09. The current values were read back from the repository at the end of this plan (tick-parity, repop-session, flight-start-parity, combat.spec, traffic.spec, repopulation.spec): 885ccf0a, de08d4f8, 364cc94d, f4955389, a63361a4, b48004ad, 3fc856d8, 67a13a9c, 88677759. No pin moved in this plan.

`git diff --name-only 72a6ff36 -- package.json package-lock.json tests/golden tests/acceptance src/content/generated` prints nothing: no golden, acceptance threshold, dependency or generated content moved in the phase.

## Verification

| Check | Result |
| ----- | ------ |
| `docker compose run --rm lint` (after the comment commit and after the records commit) | exit 0 |
| `docker compose run --rm typecheck` | exit 0 |
| `tests/guards` and `tests/contract/fidelity.test.ts` with `OOLITE_SRC` set to a `git archive 7437f22 src Resources/Scripts Resources/Shaders` tree, so the verbatim excerpt check ran | 48 files, 691 tests passed |
| `! rg -q 'no NPC cabin heats until Phase 30' FIDELITY.md` | true |
| `rg -c '^### E-4(1[3-9]\|2[0-8]) ' FIDELITY.md` | 16 |
| `rg -q 'pins moved once per cause' .planning/PROJECT.md` | exit 0 |
| Remote `e2e`: `npm run build:e2e && npx playwright test --project=chromium tests/e2e/cabin-heat.spec.ts tests/e2e/hud.spec.ts tests/e2e/probe-shape.spec.ts`, snapshot 6370a6f2 | exit 0, 79 s, 14 passed |
| Remote full `test` service, snapshot `00fabc70` (the commit with all code, test and record changes) | exit 0, 636 s: 551 files passed, 1 skipped, 18,469 tests passed, 176 skipped; second project 348 passed |

Logs are in `/tmp/wegolite-30/` (`30-11-e2e1.log`, `30-11-remote-test.log`, `30-11-guards.log`, `30-11-mut1.log`, `30-11-mut2.log`).

### Guard mutations (Task 1)

Each was a scratch copy under `/tmp` mounted read-only over the source file in an `e2e` container (`npm run build:e2e && npx playwright test --project=chromium tests/e2e/cabin-heat.spec.ts`); the repository was not edited. Both ran on the local Docker, not on the remote, because a mount over a source file needs the live container. The scratch files are deleted.

1. **Outside temperature held at 0** (`outsideTemperature` returns 0 in `src/sim/combat/heat.ts`): the burn flight fails ("Expected: >= 128, Received: 60" at the warning step); the skim, leaving and air flights pass (3 passed, 1 failed).
2. **The skim's fuel event not posted** (the `fuelScooped` push removed in `src/sim/combat/step.ts`): the skim flight fails ("Expected: > 60, Received: 60") and the leaving flight fails ("it skims", expected above 10, received 10); the burn and air flights pass (2 passed, 2 failed).

## Deviations from Plan

None in the plan's own scope. Notes:

- **Commit trailer.** The brief names `Co-Authored-By: Claude Opus 5.5`; this agent is Claude Sonnet 5.5 and the harness reminder says so, so the three commits carry the Sonnet 5.5 trailer (plan 30-06 did the same).
- **Mutation proofs ran locally** (see above), not through the remote wrapper.
- **From plan 30-10, still open for the owner:** the escorted boa is not moved to 1.35 radii; 30-10 asked "please confirm this reading of the plan".

## Pending with the orchestrator (D-16, not done here)

The Playwright MCP was not available to this agent (connection refused), and the three looks are the orchestrator's. `verify-full` on the remote and `npm run test:oolite-src` also stay with the orchestrator.

The descriptor for each pose is `<position>,<orientation>,0` in the form `x,y,z,w,qx,qy,qz,speed` (speed 0), used as `?test=1&clock=manual&flight=<descriptor>` on a Continue of a docked Lave save. Planet radius 41,160 m, sun radius 84,449.095459 m. "level" has the nose along the surface, "down" has the nose at the planet's centre. The positions are the radius plus the altitude from the planet's centre, along the named direction.

Planet orientation tails (`w,qx,qy,qz`): day level `0.9830748380151856,0,-0.18320442915338278,0`; day down `0.577145151368227,0.3255530014216063,-0.7489450697598123,0`; terminator level `0.565593790176637,0,-0.8246839785721718,0`; terminator down `0.18320442915338264,0,0.9830748380151855,0`; night level `0.18320442915338264,0,0.9830748380151855,0`; night down `0.8166415824902297,-0.23007809094279313,0.5293019911316916,0`.

Planet positions (`x,y,z`):

| Altitude | Day side | Terminator | Night side |
| -------- | -------- | ---------- | ---------- |
| 40 km | -70162.82254079725,-30498.521705595107,-479851.7719406084 | 29234.426823851823,0,-528471.9137803349 | 70162.82254079725,30498.521705595107,-425668.2280593916 |
| 10 km | -44227.82160161641,-19225.041528563896,-469837.5634854796 | 18428.206953034245,0,-500485.7455520198 | 44227.82160161641,19225.041528563896,-435682.4365145204 |
| 5 km | -39905.321445086265,-17346.12816572536,-468168.52874295815 | 16627.17030789798,0,-495821.384180634 | 39905.321445086265,17346.12816572536,-437351.47125704185 |
| 2 km | -37311.82135116818,-16218.780148022239,-467167.10789744527 | 15546.548320816222,0,-493022.7673578025 | 37311.82135116818,16218.780148022239,-438352.89210255473 |
| 1 km | -36447.32131986215,-15842.997475454531,-466833.300948941 | 15186.34099178897,0,-492089.89508352533 | 36447.32131986215,15842.997475454531,-438686.699051059 |
| 0.3 km | -35842.171297947934,-15579.949604657137,-466599.636084988 | 14934.195861469892,0,-491436.8844915313 | 35842.171297947934,15579.949604657137,-438920.363915012 |

Sun poses (nose along the surface = level, or at the sun's centre = facing), on the planet's side of the sun: orientation level `0.18320442915338264,0,0.9830748380151855,0`, facing `0.8166415824902297,-0.23007809094279313,0.5293019911316916,0`.

| Distance | Position |
| -------- | -------- |
| 1.02 R | -708808.4294185673,-308106.3230767414,-726450.191243701 |
| 1.1 R | -702967.9297651217,-305567.5625337407,-724195.0156549717 |
| 1.3 R | -688366.6806315074,-299220.661176239,-718557.0766831484 |
| 3 R | -564256.0629957862,-245271.9996374747,-670634.5954226503 |

The three looks (the plan's text):

1. **The planet below 5 km** on Standard and High, on the day side, the terminator and the night side, level and straight down at 40, 10, 5, 2, 1 and 0.3 km: no holes, no flicker, no triangle edges, and no hard jump at the 500 m shell. Note whether speed can be judged without the ALT bar; if it cannot, that is a new question for the owner, not work.
2. **The scoop indicator** in all states: none (no working scoops), ready, active (the pulse), full hold.
3. **The warning beside other texts:** skim until "Cabin overheating" shows, and once more with a hyperspace countdown running.

## Known Stubs

None.

## Threat Flags

None. The spec reads the probe and the DOM only; the only new test input is the optional `fuel` of a fixture.

## Self-Check: PASSED

- `tests/e2e/cabin-heat.spec.ts` found; `rg -q 'Burned up near the sun' tests/e2e/cabin-heat.spec.ts` exits 0.
- Commits `6370a6f2`, `3cf5a94a` and `00fabc70` are ancestors of HEAD.
- `.planning/config.json` and `.planning/state.json` were not staged; STATE.md and ROADMAP.md were not touched.
- No root-owned `dist/` or `test-results/` is left in the worktree (removed through a container); the scratch under `/tmp/wegolite-30/scr11` and the Oolite archive tree are deleted.
