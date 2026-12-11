---
phase: 26-repopulation-and-milestone-acceptance
plan: 02
subsystem: oracle (population / repopulator fixtures)
status: complete
tags: [oracle, fixtures, repopulation, ai-harness, WORLD-19]
requires: []
provides:
  - "recordRepopulation / writeRepopAll / --repopulate mode of tools/ai-harness/populator-record.ts"
  - "tests/oracles/population/repop-fixtures/: 35 system-*.json + 28 edge-*.json"
  - "repop-schema.ts (REPOP_GATES, keys, builders, selectors), repop-codec.ts (encode/decodeRepopFixture)"
  - "tests/helpers/repop-fixtures.ts loader for 26-05"
affects: [26-05, 26-06, 26-07, 26-08, 26-09, 26-10, 26-16]
tech-stack:
  added: []
  patterns:
    - "Repopulate-only host members behind an optional `repopulate` option, so the Phase 22 populate fixtures rerun byte-identical"
    - "Gate table checked against the pinned script text before every run"
    - "File form keeps the codec's fixed key order (rate tables in the script's literal order); compact one-line JSON, prettierignored"
key-files:
  created:
    - tests/oracles/population/repop-schema.ts
    - tests/oracles/population/repop-codec.ts
    - tests/oracles/population/repop.self.test.ts
    - tests/helpers/repop-fixtures.ts
    - tests/oracles/population/repop-fixtures/ (63 files)
  modified:
    - tools/ai-harness/populator-record.ts
    - tools/ai-harness/populator-host.ts
    - tools/ai-harness/populator-record.test.ts
    - .prettierignore
decisions:
  - "Repopulator fixtures keep the rate tables in the script's literal key order in the file itself (not sorted keys); the population fixtures' sorted-key form would contradict that requirement"
  - "Station launches in --repopulate mode are queued (uncounted) and role trader takes one native-sunskim draw; the populate host is unchanged"
  - "Edge cases run on the first frozen system whose rates are all finite and below the fixed draw 0.5 and whose moved gates have a positive rate (seed 1, so edge rates equal the system file's)"
requirements-completed: [WORLD-19]
metrics:
  duration: "about 1 h 45 min"
  completed: 2026-12-11
estimate_ref: { tokens: 110000, tasks: 2 }
actuals:
  tokens: 160000
  tasks: 2
  commits: 4
plan_head_before: 62af863737c8f7bd2a959054090a205f725e9c0d
plan_head_after: f65616261aeaea433b8debdaceb8a885ea649ca8
---

# Phase 26 Plan 02: Oolite's repopulator recorded as strict fixtures Summary

Oolite's own `systemWillRepopulate` (pinned `oolite-populator.js` 7437f22, digest-checked) now runs in the Phase 22 vm host through a `--repopulate` recorder mode. Its two rate tables and ten seeded rolls for each of the 35 frozen systems, plus 28 crafted cap, sub-branch, Aegis, shared-cap and native-sunskim edges, are committed as strict, byte-reproducible fixtures for 26-05 to replay.

`actuals.tokens` is chars/4 over the whole realised diff, and the generated fixture JSON (612 KB) is most of it. The hand-written code and tests come to about 24,000 tokens (96,670 chars).

## What was built

- **Contract (`repop-schema.ts`):**
  - The rate keys in the script's literal order, the 30 builders plus `launchShuttle` and the cut builders.
  - The four selectors with their `Math.random` lines.
  - `REPOP_GATES`: the 30 gates with line, direction, rate key, cap (20 capped under 11 distinct caps), strict sub-branch and builders.
  - Zod schemas for system and edge fixtures. A rate may be `+Infinity` or `NaN`.
- **Codec (`repop-codec.ts`):**
  - Events are compact tuples (`d`, `s`, `c`, `b`, `l`). A non-finite rate is written as a tagged `{"nonFinite": "+Infinity" | "NaN"}`.
  - It refuses an unknown key, a missing key, a raw non-finite rate and an unknown builder.
  - Encode and decode are exact inverses, and the recorder checks this on every file it writes.
- **Recorder (`populator-record.ts`):**
  - `recordRepopulation` runs `startUp` and `systemWillPopulate` from the seeded stream, then `systemWillRepopulate` once per roll. Every entry goes through `callInContext`, so it keeps the positive `ENTRY_TIMEOUT_MS` (T-26-04). The SHA-256 pin is checked first (T-26-03).
  - Each recorded draw carries its script line, its occurrence in the roll and its selector tag. The recorder also records cap reads, depth-0 builder calls (place, position, numeric arguments, cut flag), station launches and the native-sunskim draw.
  - Cut builders are recorded and not run.
  - `_repositionForLaunch` is a no-op. It takes engine draws only, never `Math.random`, and placement is not modelled.
  - Before any run, the gate table is checked against the pinned script text (gate, cap and sub-branch fragments, selector lines). Before the rate tables are read by the fixed arrays, their `Object.keys` order is checked.
  - `recordRepopEdges`, `writeRepopAll` and the CLI (`--repopulate --system/--seed/--rolls/--counts`, `--repopulate --all`).
- **Host (`populator-host.ts`):** only in repopulate mode:
  - `--counts` base counts are added to the live count, and each cap read is reported.
  - Station `launchShipWithRole` / `launchShuttle` follow `launchIndependentShip`: the ships are queued, so they are not counted. Role `trader` takes the `randf() < 0.1` sunskim draw. A trader gets bounty 0, plentiful cargo and fuel 70, and its escorts are set up.
  - `Vector3D.randomDirection` uses rejection sampling, as `OORandomUnitHPVector` does.
  - `locationFromCode("TRIANGLE")` follows `Universe.m:1828`, and the station members are stubbed.
  - Populate mode is untouched: the Phase 22 fixture rerun is still byte-identical.
- **Tests:**
  - `repop.self.test.ts` (25 cases, runs without the Oolite tree) checks:
    - the digest pin and the literal key order in every file;
    - the exact layout: the 35 frozen systems, taken from the population fixtures' system ids, and 28 edges;
    - ten rolls and no base counts per system file;
    - the g7-s162 `+Infinity` smuggler rate (D-03);
    - one draw per gate per roll, in script order;
    - selector tags exactly on the selector lines;
    - the edge semantics: cap − 1 builds; at the cap the gate refuses with no sub-branch draw; at the rate no cap is read; the strict sub-branches; Aegis; the shared cap (base 5: gate 3 builds and gate 4 reads 6, refused; base 4: both build); the sunskim edge;
    - the codec refusals.
  - `populator-record.test.ts` reruns the whole directory into a temp dir and compares the bytes and the file list.

## Verification evidence

| Check | Where | Result |
|---|---|---|
| Task 1 RED: `repop.self.test.ts` fails on "no fixture" | local Docker | 1 failed / 9 passed (expected RED) |
| Task 1 verify: `vitest run tools/ai-harness/populator-record.test.ts tests/oracles/population` with OOLITE_SRC | local Docker | exit 0, 1309 passed |
| Tracer gate rerun of the Task 1 verify after commit | local Docker | exit 0, 1309 passed |
| Task 2 RED: layout and edge tests fail | local Docker | 8 failed / 17 passed (expected RED) |
| Task 2 verify: `vitest run tools/ai-harness tests/oracles/population` with OOLITE_SRC | local Docker | exit 0, 7 files, 1578 passed; byte rerun of all 63 repop files passed |
| `docker compose run --rm typecheck` | local Docker | exit 0 |
| `docker compose run --rm lint` | local Docker | exit 0 |
| Acceptance | local | 35 `system-*.json`, 28 `edge-*.json`, `+Infinity` in `system-g7-s162.json`, `rg -c systemWillRepopulate` = 4, `git status --porcelain tests/oracles/population/fixtures` empty |
| Full suite `wegolite-remote-run.sh run --rm test` (snapshot 5d22b084) | remote | exit 0: 488 files passed, 1 skipped; 16390 tests passed, 174 skipped (the OOLITE_SRC reruns skip there, by design) |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Station launch stub, uncounted queued ships, native-sunskim draw, `--counts` and selector tags landed in Task 1**
- **Found during:** Task 1
- **Issue:** the tracer's rolls reach `station.launchShipWithRole`, `system.stations`, `Vector3D.randomDirection` and `locationFromCode("TRIANGLE")`. Without these stubs the run stops on a missing host member.
- **Fix:** I implemented them in Task 1. Task 2 added the edge table, `--all` and the full layout.
- **Commit:** 1d5a34dd

**2. [Rule 1 - Contract conflict] File form: literal key order and compact one-line JSON instead of "sorted keys and prettier formatting"**
- **Issue:** sorted keys contradict the required literal key order of the rate tables. The population fixtures this plan copies are also compact one-line JSON, listed in `.prettierignore`.
- **Fix:** the file is `JSON.stringify` of the codec output. The codec builds its keys in a fixed order (rate tables from the key arrays, base counts sorted), so a rerun is byte-identical. I added `tests/oracles/population/repop-fixtures` to `.prettierignore`, a file the plan does not list.
- **Commit:** 1d5a34dd

**3. [Rule 1] Tracer fixture `system-g0-s166.json` removed in Task 2**
- **Issue:** g0-s166 is not a frozen system, and the layout contract requires exactly the 35 frozen-system files.
- **Fix:** I removed it in the Task 2 commit.
- **Commit:** f6561626

**4. Root-owned output directory**
- The recorder runs as root in the container, so I ran `chown -R 1027:1027` on the fixture directory through the container. The repository has no ownership change. This matters only for cleaning up the worktree.

## Known limits (documented in code, not stubs)

The station launch stub does not model these:
- dock size (`fitsInDock:`);
- crew and scan class;
- the sunskimmer's fuel (`Ranrot() & 31`, which the populator overwrites) and its AI;
- the launch queue itself.

None of these changes a script draw, cap read or builder call.

## TDD Gate Compliance

- Task 1: RED `5c64e25d` (`test(26-02)`), failing on its assertion; GREEN `1d5a34dd` (`feat(26-02)`).
- Task 2: RED `99d4ed62` (`test(26-02)`), 8 failing assertions; GREEN `f6561626` (`feat(26-02)`).

## Commits

- 5c64e25d test(26-02): add the repopulator fixture contract and a failing self-test
- 1d5a34dd feat(26-02): record Oolite's repopulator with a --repopulate mode
- 99d4ed62 test(26-02): pin the repopulator fixture layout and edge semantics
- f6561626 feat(26-02): record every frozen system and the repopulator edges

## Self-Check: PASSED

- All created files exist: `repop-schema.ts`, `repop-codec.ts`, `repop.self.test.ts`, `tests/helpers/repop-fixtures.ts`, 35 + 28 fixture files.
- Commits 5c64e25d, 1d5a34dd, 99d4ed62 and f6561626 are ancestors of HEAD.
