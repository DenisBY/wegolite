---
created: 2026-12-02T18:30:00.000Z
title: Shorten the unit suite's long pole (the content tool tests)
area: testing
severity: minor
resolves_phase: after 23
files:
  - tools/oolite-ingest/drift.test.ts
  - tools/oolite-ingest/convert/atlas.test.ts
  - tools/oolite-ingest/convert/texture-encode.test.ts
  - tools/oolite-ingest/convert/glb.test.ts
  - vitest.config.ts
  - compose.yaml
  - .github/workflows/verify.yml
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

The remote full suite now takes about 9.5 minutes (560-575 s at the Phase 23
gate). Its wall clock is set by single files, not by the number of tests:

| File | Time on the remote, full suite |
|---|---|
| `tools/oolite-ingest/drift.test.ts` | ~450 s |
| `tools/oolite-ingest/convert/atlas.test.ts` | ~263 s |
| `tools/oolite-ingest/convert/texture-encode.test.ts` | ~188 s |
| `tests/sim/npc/steering.property.test.ts` | ~134 s |
| `tools/oolite-ingest/convert/glb.test.ts` | ~107 s |

The other ~415 files finish in about 4-5 minutes on 15 workers, and the
`lint-probes` project (the five ESLint-probe guards, run one at a time after
the unit group since the Phase 23 gate) adds about 100 s after the longest
unit file.

`drift.test.ts` holds the negative proofs of the drift gate (DATA-08,
T-02-08): six cases, each copying `third_party/oolite` to a temp tree and
running the whole conversion (`checkAssets`) again, ~75 s per case.

## Solution (owner, 2026-12-02: do both, after Phase 23)

1. **Restructure `drift.test.ts`:** run the conversion once into a shared
   temp tree (`beforeAll`), then give each negative case its own cheap copy
   of the emitted output to corrupt, and call only the comparison step of
   `checkAssets` on it. Keep every negative proof (CHANGED bytes, MISSING,
   CHANGED GLB, EXTRA, CHANGED manifest hash, clean copy). Look for the same
   pattern in `atlas.test.ts` and `texture-encode.test.ts`.
2. **Move the content tool tests out of the everyday run:** put
   `tools/oolite-ingest/**` tests in their own Vitest project that `verify`
   and the default `test` service skip, and that `verify-full` and CI's
   `verify-checks` job run (and any change under `tools/oolite-ingest/**` or
   `third_party/oolite/**`). Record the gate change in AGENTS.md's Docker
   workflow section.

Measure the suite before and after on the remote (`wegolite-remote-run.sh run
--rm test`) and record both numbers. Keep the coverage thresholds honest:
check that moving the tool tests out of the default run does not drop a
`src/**` glob below its threshold.
