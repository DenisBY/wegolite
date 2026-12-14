# Phase 27 gate record (round 2, plan 27-10)

Measured at the phase's final code commit `e6169313` (plan 27-09, `test(27-09): name the escape capsule inside the traffic-off NPC-asset check of budget.spec.ts`); every commit after it adds only files under `.planning/`. The commits that carried each remote run are named per row. `baseline/` and `round1/` mean those directories under `.planning/phases/27-snapshot-v6-and-content/`; the commands are the verbatim text of `baseline/COMMANDS.md`.

Outcome: every check passed with no difference from the baseline. Phase 27 moved no golden, pin, twin or acceptance result. Nothing was edited to make a check pass.

## Static checks (repository root, snapshot `efa259ac`)

| Check | Command | Result |
|-------|---------|--------|
| Behaviour goldens | `sha256sum -c baseline/goldens.sha256 > round2/goldens.check` | exit 0, 21 of 21 OK (round 1: 21 of 21 OK) |
| Content goldens | `sha256sum -c baseline/content-goldens.sha256 > round2/content-goldens.check` | exit 1 by design; FAILED: explosions.json, ships-hulls.json, ships-npc.json, ships.json (10 of 14 OK, `ship-bounds.json: OK`) (round 1: 14 of 14 OK) |
| Content golden set vs the pinned set | `comm -3 <(printf '%s\n' tests/golden/content/explosions.json tests/golden/content/ships-hulls.json tests/golden/content/ships-npc.json tests/golden/content/ships.json) <(sed -n 's/: FAILED.*$//p' round2/content-goldens.check \| LC_ALL=C sort)` | prints nothing: the changed set is exactly the pinned set, no expected golden unchanged, no unexpected change |
| Oracle fixtures | `sha256sum -c baseline/fixtures.sha256 > round2/fixtures.check` | exit 1 by design; 322 lines, exactly one FAILED: `tests/oracles/population/fixtures/ship-facts.json` (re-recorded by 27-08) (round 1: 322 of 322 OK) |
| Hash literals | `rg -o -N --with-filename "[\"'\`][0-9a-f]{8}[\"'\`]" tests src -g '*.ts' \| LC_ALL=C sort > round2/hash-literals.txt`; `comm -23 baseline/hash-literals.txt round2/hash-literals.txt` | 103 lines, file identical to the baseline, `comm -23` prints nothing (round 1: identical) |
| Re-pins | `rg -n -i 're-pin' .planning/phases/27-snapshot-v6-and-content/27-0*-SUMMARY.md` | only statements that no re-pin happened (27-01, 27-03, 27-04, 27-06) and the PROJECT.md row title "Standing re-pin approval for v2.5" (27-02); no SUMMARY records a re-pin |

Why the four content goldens changed (from the SUMMARYs, the set itself being the pinned one): `ships-npc.json` by 27-07 (the `hasEscapePod` and `heatInsulation` fields) and again by 27-08 (the `cobra3-player` and `escape-capsule` records); `ships-hulls.json` and `ships.json` by 27-08 (the `escape-capsule` hull and the `vendoredModelEntries` entry); `explosions.json` by 27-09 (`oolite-wreckage-explosion`). `ship-bounds.json` (only `cobra3` and `coriolis`) is unchanged, as 27-08 reported.

## Acceptance runs on the remote (one at a time, `set -o pipefail`, logs `/tmp/wegolite-27/round2-<run>.log`)

| Run | Command | Remote snapshot | Wrapper elapsed / Vitest duration | Result | Diff vs baseline | Round 1 |
|-----|---------|-----------------|-----------------------------------|--------|------------------|---------|
| 20-seed | `/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance` | `efa259ac` | 94 s / 91.63 s | exit 0, 21 passed | `diff -u baseline/acceptance.lines round2/acceptance.lines` prints nothing (21 lines) | identical, 94 s |
| collisions | `... run --rm test npm run test:acceptance:collisions` | `efa259ac` | 97 s / 95.69 s | exit 0, 21 passed | `diff -u baseline/collisions.lines round2/collisions.lines` prints nothing (21 lines) | identical, 99 s |
| traffic | `... run --rm test npm run test:acceptance:traffic` | `276b1ece` | 1988 s / 1986.03 s | exit 0, 21 passed | `diff -u baseline/traffic.lines round2/traffic.lines` prints nothing (20 TRAFFIC-SEED lines plus TRAFFIC-TOTALS, every `finalHash` equal) | identical, 1984 s |

The snapshots `efa259ac` and `276b1ece` are this plan's own evidence commits on top of the plan 27-09 tree; they add only files under `.planning/`, so the code tree of every run is the final code tree `e6169313`.

## Full gate and Oolite source contract

| Check | Command | Commit / snapshot | Duration | Result |
|-------|---------|-------------------|----------|--------|
| verify-full (remote, automatic, no owner checkpoint) | `/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm verify-full` | `778fbe89` | 2666 s | exit 0: Vitest 531 files passed (1 skipped), 17,517 tests passed (175 skipped); Chromium e2e 223 passed (32.0 m); seam specs (`test:e2e:seams`) 2 passed (48.2 s); production-bundle smoke (`test:e2e:prod`) 2 passed (5.9 s); no flaky test and no rerun |
| test:oolite-src (local Docker, pinned Oolite tree 7437f22) | `mkdir -p /tmp/oolite-7437f22 && git -C /home/opencode/git/oolite archive 7437f22a543c442830774dea0f2cad4e59c04cbb src Resources \| tar -x -C /tmp/oolite-7437f22`, then `docker compose run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src`; the temporary tree was removed afterwards | `778fbe89` worktree (run at `276b1ece`, no code change since) | 45.05 s | exit 0: 8 files, 1620 tests passed, including `tests/contract/fidelity.test.ts` "reproduces every excerpt verbatim at its cited lines of the pinned tree (OOLITE_SRC)" (24 tests) and `tools/ai-harness/populator-record.test.ts` (6 tests: every committed fixture and the neighbourhood table, edge draws and ship facts reproduced byte for byte, the committed sample, the repopulator systems and edges) |

The test:oolite-src result confirms that every FIDELITY row's Oolite quote, the rewritten E-195 and E-196 included, matches the pinned source, and that the re-recorded `ship-facts.json` and all other population fixtures reproduce byte for byte from the pinned tree.

## Carried from plan 27-09

- 60 % rule (D-13, todo `2026-11-16-ci-e2e-timeout-margins`): every measured wait is under 60 % of its timeout (the largest: the budget.spec.ts 30-frame settle wait at most 45 %, the traffic-on cold start 12.7 %, the traffic-prefetch drain 10.1 %); no timeout was changed.
- First-load: traffic off 9,000,260 bytes of the 9,437,184 bound (95.4 %), traffic on 9,032,818 bytes (95.7 %); traffic-prefetch 38,313,745 bytes in 24.3 s (31 GLBs, 136 texture responses).

## Standing todos (D-13)

`.planning/todos/pending/2026-11-16-phase-14-review-followups.md` and `.planning/todos/pending/2026-11-16-ci-e2e-timeout-margins.md` stay pending; neither was moved to completed.
