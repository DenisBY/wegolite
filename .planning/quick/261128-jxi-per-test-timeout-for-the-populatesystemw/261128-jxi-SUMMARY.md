---
quick_id: 261128-jxi
status: complete
date: 2026-11-28
commit: 1929b758
---

# Quick 261128-jxi: per-test timeout for the populateSystemWorld totality property

Todo `2026-11-28-spawn-totality-property-timeout` (closed).

- Measured on the remote test machine, snapshot a8544b3b: 934 ms alone; 4407 ms in a green full `verify` run; past the default 5000 ms in one failed run. No code change touched the test: CPU contention.
- Decision by three-model consensus (Fable, Opus, Sonnet), all option A (an explicit per-test bound, `numRuns` 200 kept, the global `testTimeout` unchanged); the value 30_000 by two of three (Opus voted 20_000). Options B (fewer runs) and C (a cheaper `solve`) were rejected: B halves the property's coverage and C was unprofiled.
- `tests/sim/world/population/spawn.test.ts`: the `it` takes `30_000` as its third argument with a comment naming the cause.
- Checks: the file passes in the container (28 tests), lint and typecheck clean.
