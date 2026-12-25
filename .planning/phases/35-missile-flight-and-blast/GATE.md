# Phase 35 gate record

Plan 35-16. The finished phase is held against the state before it: the lists and lines of Phase 34 (`baseline/`, `round2/`) and the phase's own starting list (`round/phase-start.sha256`, taken at `d9877bea`).

The last commit that changed code is `cbf24ac2`. The review's documentation commits after it changed `FIDELITY.md` and nothing else outside `.planning/`. The rows at `cfae6e99` and at `66722a6f` ran on the same files outside `.planning/`: `66722a6f` adds only the comparison files of Task 1.

Remote runs went to test-machine through `~/.claude/scripts/wegolite-remote-run.sh`, one at a time; "local" marks a run on dev-host. Commands are `docker compose` arguments unless written otherwise. The duration of a remote run is the wrapper's elapsed time.

## Checks

| name | command | commit | snapshot | duration | exit | result |
|---|---|---|---|---|---|---|
| vitest | `run --rm test` | cfae6e99 | cfae6e99 | 722 s | exit 0 | 632 files passed, 1 skipped; 21046 passed, 184 skipped; second project 348 passed |
| goldens | `sha256sum -c baseline/goldens.sha256` | cfae6e99 | local | not measured | exit 0 | 21 of 21 verify (`round/goldens.check`) |
| content-goldens | `sha256sum -c baseline/content-goldens.sha256` | cfae6e99 | local | not measured | exit 1 | expected: 12 verify, `ships.json` and `ships-npc.json` fail as in Phase 34, the output is equal to Phase 34's (`round/content-goldens.check`) |
| fixtures | `sha256sum -c baseline/fixtures.sha256` | cfae6e99 | local | not measured | exit 1 | expected: 333 verify, only `tests/oracles/ai/fixtures/manifest.json` fails (`round/fixtures.check`) |
| phase-start | `sha256sum -c round/phase-start.sha256` | cfae6e99 | local | not measured | exit 1 | expected: 489 of 492 verify, the three files below fail (`round/phase-start.check`) |
| hash-literals | inventory and `comm -23` (Phase 34 `baseline/COMMANDS.md`) | cfae6e99 | local | not measured | exit 0 | 157 lines, identical to the baseline: none gone, none new |
| acceptance | `run --rm test npm run test:acceptance` | cfae6e99 | cfae6e99 | 107 s | exit 0 | 21 passed; the 21 lines equal Phase 34 `round2` |
| collisions | `run --rm test npm run test:acceptance:collisions` | cfae6e99 | cfae6e99 | 112 s | exit 0 | 21 passed; the 21 lines equal Phase 34 `round2` |
| traffic | `run --rm test npm run test:acceptance:traffic` | 66722a6f | 66722a6f | 2286 s | exit 0 | 21 passed; the 21 lines equal Phase 34 `round2`, the 20 final hashes included |
| companion | `run --rm test npx vitest run --config vitest.measure.config.ts tests/measure/ejection-staging.measure.ts tests/measure/ejection-soak.measure.ts` | 66722a6f | 66722a6f | 566 s | exit 1 | expected: 1 failed, 6 passed, 4 skipped (11), the one miss `placedDocked`; every line but the last equals Phase 34's record (`round/companion.txt`) |
| verify-full | `run --rm verify-full` | 66722a6f | 66722a6f | 3214 s | exit 0 | lint, typecheck, `assets:check`; 21046 and 348 unit tests; `check:dist`; 244 Chromium, 2 seam and 4 production smoke tests passed, none flaky |
| oolite-src | `run --rm -e OOLITE_SRC=/oolite -v /tmp/oolite-7437f22:/oolite:ro test npm run test:oolite-src` | 66722a6f | local | 44 s | exit 0 | 8 files, 1629 passed, against Oolite `7437f22a` (1116 files of `src` and `Resources`); the verbatim check of the `FIDELITY.md` excerpts is one of them |

The companion run's floors and its two final hashes (`869269d6` for Dizaoner, `68b4c193` for Lave) are those of Phase 34. The floor `placedDocked` belongs to Phase 38.

## The three changed files

Against the phase's starting state.

| File | What changed | Why | Plan |
|---|---|---|---|
| `tests/oracles/ai/fixtures/manifest.json` | the `owner` and `producer` labels of `shipAttackedWithMissile` and `shipFiredMissile` | the launch of a missile now produces both events | 35-17 |
| `tests/fixtures/probe-shape.json` | the members `launchTestMissile`, `missileCounts` and `stageTestBursts` in the two hook states | the test hook of the browser-test bundle | 35-08, 35-22 |
| `tests/measure/ejection-staging.measure.ts` | the type of `SeenReaction.kind`, `"laser"` to `"laser" \| "blast"` | `HitReaction.kind` was widened; no threshold and no detector changed | 35-05 |

Two fixtures are new and in none of the lists: `tests/fixtures/oolite-reference/missile-flights.json` and `missile-blast.json`. No behaviour golden moved and no hash was re-pinned.

## Probe verdicts (35-PROBES.md)

- Verdict dock: confirmed
- Verdict jump: confirmed
- Verdict far: confirmed
- Verdict planet: confirmed
- Verdict sun: confirmed

## Render cost

Draw calls of `anarchy.spec.ts` (plan 35-15), budget 80:

| Reading | Draw calls | Triangles |
|---|---|---|
| Full anarchy | 42 | 94 551 |
| After the kill, with debris and explosion | 45 | 95 245 |
| The same with ten cargo pods | 45 | 96 805 |
| Full anarchy, four missiles in flight | 44 | 59 143 |
| Full anarchy, four missiles in flight, both looks | 45 | 59 239 |

Frame times on the test machine's GPU (plan 35-23, snapshot `6b666c55`; not measured again here):

| Reading | p95 | Longest | Criterion |
|---|---|---|---|
| Four detonations, 30 s | 4.00 ms | 11.10 ms | p95 at most 16.7 ms |
| The same scene without a burst | 4.00 ms | 8.90 ms | baseline |
| First detonation of a session | 4.10 ms | 7.70 ms | longest at most 50 ms |
| Warm-up, the 3 s after the textures are asked for | 4.10 ms | 107.20 ms | none: the shader compile moved here from the first burst |

## Browser times against the 60 % rule

The two new specs, as they ran in this `verify-full`. A CI runner is 2.5 times slower at the median and 4.4 times at the slowest one seen (35-15).

| Spec | Longest test | Timeout | Share here | At 2.5 times | At 4.4 times |
|---|---|---|---|---|---|
| `missile.spec.ts` | pictures of both looks, 1.2 min | 900 s | 8 % | 20 % | 35 % |
| `missile-stage.spec.ts` | its one test, 32.8 s | 300 s | 11 % | 27 % | 48 % |

## By-hand reruns

For the standing todo `2026-11-16-phase-14-review-followups`: the 20-seed, collisions, traffic and companion runs were all rerun on test-machine. Their results are the rows `acceptance`, `collisions`, `traffic` and `companion` above. No threshold or detector changed.

## Todos that stay pending

- `2026-11-16-phase-14-review-followups`: standing.
- `2026-11-16-ci-e2e-timeout-margins`: standing.
- `2026-11-25-missiles-and-ecm`: closes in Phase 38.
- `2026-11-26-npc-variant-family-instancing`
- `2026-12-19-explosion-designs-for-later`
- `2026-12-22-new-ship-destination-default`

## CI on the draft pull request

Pending: Task 3, run by the orchestrator.
