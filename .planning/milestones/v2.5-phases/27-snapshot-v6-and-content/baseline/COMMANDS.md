# Phase 27 baseline: capture and comparison commands

Measured at the phase's starting code tree, before any Phase 27 code change (D-04, D-02). Plans 27-06 (round 1) and 27-10 (round 2) repeat exactly the commands below and compare against the files in this directory.

## Starting tree

- Last code commit (`git log -1 --format=%H -- src tests tools public scripts third_party package.json package-lock.json`): `0b54052900448009b69dbf1f333b4c7617e5e806`
- HEAD at capture (`git rev-parse HEAD`): `f4c76b66e8c497bd936446218efddb09733f1aa1`
- Code commits since b7ae1e79 (`git log --format='%h %s' b7ae1e79..HEAD -- src tests tools public scripts third_party`): none (no Phase 28 render commit exists yet either).
- Starting-tree checks, all passed at capture:
  - `git diff --quiet b7ae1e79 HEAD -- src/sim src/content src/persistence tools/oolite-ingest tools/ai-harness third_party scripts/vendor-oolite.sh tests/golden tests/acceptance tests/oracles tests/fixtures tests/measure package.json package-lock.json` exit 0
  - `git log --format='%h %s' b7ae1e79..HEAD -- src tests tools public scripts third_party package.json package-lock.json | rg '\(27-'` prints nothing
  - `rg -q 'export const WORLD_SNAPSHOT_VERSION = 5;' src/sim/world/snapshot.ts` exit 0

## Static capture (run from the repository root)

```bash
# Behaviour goldens (21 lines)
sha256sum $(git ls-files tests/golden/world tests/golden/hyperspace tests/golden/market tests/golden/save tests/golden/kinematic-probe.json) > baseline/goldens.sha256

# Content goldens (14 lines)
sha256sum $(git ls-files tests/golden/content) > baseline/content-goldens.sha256

# Hash-literal inventory (103 lines)
rg -o -N --with-filename "[\"'\`][0-9a-f]{8}[\"'\`]" tests src -g '*.ts' | LC_ALL=C sort > baseline/hash-literals.txt

# Recorded oracle fixtures (322 lines)
sha256sum $(git ls-files tests/oracles tests/fixtures/oolite-reference | rg -v '\.ts$') > baseline/fixtures.sha256
```

A round writes the same four files into its own directory (`round1/`, `round2/`) with the same commands (the `*.check` names in the plan are the same four outputs).

## Acceptance capture (remote test machine only, one at a time, in the foreground)

Commit first (the wrapper syncs the committed HEAD of the checkout it runs in), and use `set -o pipefail` so the wrapper's exit code survives `tee`:

```bash
set -o pipefail
mkdir -p /tmp/wegolite-27
/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance 2>&1 | tee /tmp/wegolite-27/<round>-acceptance.log
/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:collisions 2>&1 | tee /tmp/wegolite-27/<round>-collisions.log
/home/opencode/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:traffic 2>&1 | tee /tmp/wegolite-27/<round>-traffic.log
```

Each must exit 0 with 21 tests passed (as at c1fe4d92).

## Normalisation (identical for the three logs)

```bash
rg -o --no-filename '(ACCEPTANCE|TRAFFIC)(-[A-Z]+)+ .*' <log> | sed -E 's/"elapsedMs":[0-9.]+,//; s/,"elapsedMs":[0-9.]+//' | LC_ALL=C sort > <lines-file>
```

It keeps every per-seed, episode, death, totals and stale line, drops only the wall-clock `elapsedMs` key and keeps `finalHash`.

## Comparison rules

- `sha256sum -c --quiet baseline/goldens.sha256` exits 0 (no behaviour golden moved).
- `sha256sum -c --quiet baseline/content-goldens.sha256`: the bump plans (27-02 to 27-05) leave every file untouched; the catalogue plans (27-07 to 27-09) change only the files their SUMMARYs name.
- `sha256sum -c --quiet baseline/fixtures.sha256` exits 0 in round 1; in round 2 exactly `tests/oracles/population/fixtures/ship-facts.json` differs (re-recorded by plan 27-08).
- `comm -23 baseline/hash-literals.txt <round>/hash-literals.txt` prints nothing (every baseline line is still present; new lines from new tests are allowed).
- `diff -u baseline/<run>.lines <round>/<run>.lines` exits 0 for each of `acceptance`, `collisions` and `traffic`.

## Reach of the hash-literal inventory

- It sees quoted lower-case 8-hex-digit literals in `.ts` files under `tests` and `src`: the tick-parity and combat.spec twins, the flight-start parity hashes, the traffic and repopulation hashes, the populate and inert-isolation hashes and the v5-hash pin.
- `hashWorld` returns a zero-padded lower-case hex string (`src/sim/hash.ts:20`), so every hash pin has that shape. `rg -c "[\"'\`][0-9A-F]{8}[\"'\`]" tests src -g '*.ts'` finds no upper-case literal at the starting tree.
- `src/sim/cadence.test.ts` holds no 8-hex literal (it compares the rates with each other); it is checked by running it, which every later plan's remote full suite does.
- The only quoted 8-hex text in non-`.ts` test files lies in the behaviour goldens and the oracle and reference fixtures, which `goldens.sha256` and `fixtures.sha256` cover byte for byte.

## Baseline acceptance runs (starting tree)

All three ran once on the remote through the wrapper, one at a time, at the committed HEAD `60bd9ef7` (the Task 1 docs commit on top of `f4c76b66`; the code tree is the starting tree). Each exited 0 with 1 file and 21 tests passed. The normalisation needed no extension: no date, absolute path or other host-dependent value remains in the lines files, and no ANSI escape survived.

| Run | Command | Remote snapshot | Wrapper elapsed | Vitest duration | Result |
|-----|---------|-----------------|-----------------|-----------------|--------|
| 20-seed | `npm run test:acceptance` | 60bd9ef7 | 119 s | 115.11 s | exit 0, 21 passed |
| collisions | `npm run test:acceptance:collisions` | 60bd9ef7 | 121 s | 116.50 s | exit 0, 21 passed |
| traffic | `npm run test:acceptance:traffic` | 60bd9ef7 | 2341 s | 2338.91 s | exit 0, 21 passed |

Lines files: `acceptance.lines` (20 ACCEPTANCE-SEED + 1 ACCEPTANCE-TOTALS), `collisions.lines` (20 ACCEPTANCE-COLLISIONS-SEED + 1 ACCEPTANCE-COLLISIONS-TOTALS), `traffic.lines` (20 TRAFFIC-SEED with finalHash + 1 TRAFFIC-TOTALS).
