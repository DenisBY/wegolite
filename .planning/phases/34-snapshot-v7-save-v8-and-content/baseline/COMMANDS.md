# Phase 34 baseline: capture and comparison commands

Measured at the phase's starting code tree, before any Phase 34 code change (D-08, D-02). Plans 34-07 (round 1) and 34-14 (round 2) repeat exactly the commands below and compare against the files in this directory.

## Starting tree

- Last code commit (`git log -1 --format=%H -- src tests tools public scripts third_party package.json package-lock.json`): `bf06ea643beaf222a0c1b8a165296b8b1918243d`
- HEAD at capture (`git rev-parse HEAD`): `74f48a636b73ecab90d2848c4b7dbe178e51dfe4`
- Starting-tree checks, both exit 0 at capture:

```bash
git diff --quiet 9a6bd43e HEAD -- src tools public scripts third_party tests/golden tests/acceptance tests/oracles tests/fixtures tests/measure tests/helpers package.json package-lock.json
rg -q 'export const WORLD_SNAPSHOT_VERSION = 6;' src/sim/world/snapshot.ts
```

## Static capture (run from the repository root)

`OUT` is the directory of the capture: `baseline` here, `round1` or `round2` in a later round.

```bash
P=.planning/phases/34-snapshot-v7-save-v8-and-content
OUT=$P/baseline
```

```bash
# Behaviour goldens (21 lines)
sha256sum $(git ls-files tests/golden/world tests/golden/hyperspace tests/golden/market tests/golden/save tests/golden/kinematic-probe.json) > $OUT/goldens.sha256

# Content goldens (14 lines)
sha256sum $(git ls-files tests/golden/content) > $OUT/content-goldens.sha256

# Recorded fixtures (334 lines)
sha256sum $(git ls-files tests/oracles tests/fixtures/oolite-reference | rg -v '\.ts$') > $OUT/fixtures.sha256

# Hash-literal inventory (157 lines)
rg -N --with-filename "[\"'\`][0-9a-f]{8}[\"'\`]" tests src -g '*.ts' | LC_ALL=C sort > $OUT/hash-literals.txt
```

A round does not rewrite the three checksum files. It checks the baseline's files, and keeps the complete output with the exit status as the last line:

```bash
for f in goldens content-goldens fixtures; do
  (sha256sum -c "$P/baseline/$f.sha256" 2>/dev/null; echo "exit=$?") > "$OUT/$f.check"
done
```

The inventory command is repeated as it stands, into the round's own `hash-literals.txt`.

## Acceptance capture (remote test machine only, one at a time, in the foreground)

Commit first (the wrapper syncs the committed HEAD of the checkout it runs in), and use `set -o pipefail` so the wrapper's exit status survives `tee`. `<round>` is `baseline`, `round1` or `round2`.

```bash
set -o pipefail
mkdir -p /tmp/wegolite-34
~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance 2>&1 | tee /tmp/wegolite-34/<round>-acceptance.log
~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:collisions 2>&1 | tee /tmp/wegolite-34/<round>-collisions.log
~/.claude/scripts/wegolite-remote-run.sh run --rm test npm run test:acceptance:traffic 2>&1 | tee /tmp/wegolite-34/<round>-traffic.log
```

The traffic run takes about 36 minutes, longer than a foreground shell call of an agent may last; an agent starts that one command as a background task and waits for it to end. Each run must exit 0 with 21 tests passed.

## Normalisation (identical for the three logs)

```bash
rg -o --no-filename '(ACCEPTANCE|TRAFFIC)(-[A-Z]+)+ .*' <log> | sed -E 's/"elapsedMs":[0-9.]+,//; s/,"elapsedMs":[0-9.]+//' | LC_ALL=C sort > <lines-file>
```

It keeps every marker line (per seed and totals), drops only the wall-clock `elapsedMs` key and keeps `finalHash`.

## Comparison rules

Run from the repository root, with `P` and `OUT` as above.

- `sha256sum -c --quiet $P/baseline/goldens.sha256` exits 0 in both rounds (no behaviour golden moved).
- `sha256sum -c --quiet $P/baseline/fixtures.sha256` exits 0 in both rounds (no recorded fixture moved).
- `LC_ALL=C comm -23 $P/baseline/hash-literals.txt $OUT/hash-literals.txt` exits 0 and prints nothing, both files being there and not empty. New lines from new tests are allowed. A moved, renamed or reworded line shows and has to be explained.
- `diff -u $P/baseline/<run>.lines $OUT/<run>.lines` exits 0 for each of `acceptance`, `collisions` and `traffic`.
- `sha256sum -c --quiet $P/baseline/content-goldens.sha256` verifies whole in round 1. In round 2 exactly `tests/golden/content/ships.json` and `tests/golden/content/ships-npc.json` fail.

## Baseline runs (starting tree)

All three ran once on the remote through the wrapper, one at a time, at the snapshot `f6162a5c` (the commit of the static capture on top of `74f48a63`; the code tree is the starting tree, and the starting-tree checks passed again before the first run). Each exited 0 with 1 file and 21 tests passed. The normalisation needed no extension: no date, absolute path, escape sequence or other host-dependent value remains in the lines files.

| Run | Command | Snapshot | Wrapper elapsed | Vitest duration | Result |
|-----|---------|----------|-----------------|-----------------|--------|
| 20-seed | `npm run test:acceptance` | `f6162a5c` | 109 s | 100.71 s | exit 0, 21 passed |
| collisions | `npm run test:acceptance:collisions` | `f6162a5c` | 111 s | 105.90 s | exit 0, 21 passed |
| traffic | `npm run test:acceptance:traffic` | `f6162a5c` | 2174 s | 2167.51 s | exit 0, 21 passed |

Lines files: `acceptance.lines` (20 ACCEPTANCE-SEED and 1 ACCEPTANCE-TOTALS), `collisions.lines` (20 ACCEPTANCE-COLLISIONS-SEED and 1 ACCEPTANCE-COLLISIONS-TOTALS), `traffic.lines` (20 TRAFFIC-SEED with `finalHash` and 1 TRAFFIC-TOTALS).

## What the hash-literal inventory sees

The lines of `.ts` files under `tests` and `src` that hold a quoted lower-case 8-hex-digit literal, each whole and with its file. Hash text in other files lies in the behaviour goldens and the recorded fixtures, which `goldens.sha256` and `fixtures.sha256` cover byte for byte.
