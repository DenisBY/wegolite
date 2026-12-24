// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { configDefaults, defineConfig } from "vitest/config";

/** The guard files that run ESLint probes (see the `lint-probes` project). */
const LINT_PROBE_GUARDS = [
  "tests/guards/ai-zone.test.ts",
  "tests/guards/content-boundary.test.ts",
  "tests/guards/sim-determinism-bans.test.ts",
  "tests/guards/sim-purity.test.ts",
  "tests/guards/tools-determinism.test.ts",
];

/** The replay of the close-range sun captures (see the `sun-close-replay` project). */
const SUN_CLOSE_REPLAY = "tests/render/sun-close.oolite.test.ts";

export default defineConfig({
  // A Vitest path that reaches the build-time read sees the production default.
  define: {
    __WEGOLITE_TRAFFIC_DEFAULT__: "true",
    // The flight-start seam (Phase 26.1, D-14) is on, as in the browser-test
    // bundle; 26.1-03 reads it in start-session.ts.
    __WEGOLITE_FLIGHT_START__: "true",
    // The missile test launch (plan 35-08) is on, as in the browser-test
    // bundle; probe-publisher.ts and probe.ts read it.
    __WEGOLITE_MISSILE_LAUNCH__: "true",
  },
  test: {
    // D-19: v8 coverage over the three source globs. Thresholds are set only
    // from the measured baseline (see the per-glob comments below).
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      reportsDirectory: "test-results/coverage",
      include: [
        "src/sim/**/*.ts",
        "src/persistence/**/*.ts",
        "src/content/**/*.ts",
      ],
      exclude: [
        // D-20: IndexedDB is covered by the browser suite only; fake-indexeddb
        // is not added, so this file is excluded from unit coverage.
        "src/persistence/idb-store.ts",
        "src/content/generated/**",
        "**/*.test.ts",
        "**/*.d.ts",
      ],
      // Measured 2026-11-08 with `docker compose run --rm test` before any
      // threshold existed (v8, all workers merged; each glob is the sum of
      // covered over the sum of total). Floors of the measured percentages:
      //   src/sim/**           lines 93.5697  stmts 91.8507  funcs 97.7273  branches 86.9988
      //   src/sim/economy/**   lines 94.1176  stmts 91.7391  funcs 100.0000 branches 85.8025
      //   src/sim/hyperspace/** lines 97.7528 stmts 97.7778  funcs 100.0000 branches 92.5000
      //   src/persistence/**   lines 88.7500  stmts 87.0849  funcs 85.7143  branches 85.5140
      //   src/content/**       lines 66.8367  stmts 64.9289  funcs 57.1429  branches 53.3333
      thresholds: {
        "src/sim/**/*.ts": {
          lines: 93,
          statements: 91,
          functions: 97,
          branches: 86,
        },
        "src/sim/economy/**/*.ts": {
          lines: 94,
          statements: 91,
          functions: 100,
          branches: 85,
        },
        "src/sim/hyperspace/**/*.ts": {
          lines: 97,
          statements: 97,
          functions: 100,
          branches: 92,
        },
        "src/persistence/**/*.ts": {
          lines: 88,
          statements: 87,
          functions: 85,
          branches: 85,
        },
        "src/content/**/*.ts": {
          lines: 66,
          statements: 64,
          functions: 57,
          branches: 53,
        },
      },
    },
    // D-12: one Node-only project. Browser-mode Vitest arrives with the DOM
    // station screens in Phase 5; until then `e2e` is the only browser surface.
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          // `src/**/*.test.ts` (not `src/sim/**`): the reference scaffold's
          // narrower glob silently skipped src/render/camera-relative.test.ts,
          // which is FOUND-08's numeric half.
          include: [
            "src/**/*.test.ts",
            "tests/**/*.test.ts",
            "tools/**/*.test.ts",
          ],
          exclude: [
            ...configDefaults.exclude,
            "tests/guards/**",
            SUN_CLOSE_REPLAY,
          ],
          // Heavy simulation replays passed the 5 s default under the full
          // suite's load at the Phase 23 gate (tick-flyers 5.4 s); 15 s keeps
          // a hang visible while leaving room for slower CI runners.
          testTimeout: 15_000,
          sequence: { groupOrder: 0 },
        },
      },
      {
        // The close-range sun replay (Phase 28, rule T2) runs as the second
        // stage of `npm test`, without coverage: V8 coverage slows every
        // script of a worker, whatever `coverage.include` names, and the
        // replay about six times (82 s against 515 s, 2026-12-15).
        test: {
          name: "sun-close-replay",
          environment: "node",
          include: [SUN_CLOSE_REPLAY],
          testTimeout: 15_000,
          sequence: { groupOrder: 0 },
        },
      },
      {
        // The source-text guards scan the whole `src` tree, several times per
        // test for the probe cases. Under the full suite's load the larger
        // ones passed 5 s at the Phase 23 gate (5.3 s and 6.2 s), so they get
        // a wider limit sized for slower CI runners. They run with the unit
        // group.
        test: {
          name: "guards",
          environment: "node",
          include: ["tests/guards/**/*.test.ts"],
          exclude: [...configDefaults.exclude, ...LINT_PROBE_GUARDS],
          testTimeout: 30_000,
          sequence: { groupOrder: 0 },
        },
      },
      {
        // The guards that lint probe files through the real type-checked
        // ESLint config. Each builds a TypeScript program of the whole source
        // tree; run beside the ~400 other files they starved for CPU and hit
        // their timeouts (Phase 23 gate: 15 s alone, over 120 s in the
        // suite). They run after the unit group, one file at a time: three at
        // once was no faster (560 s against 573 s) and took ai-zone from 33 s to
        // 97 s, close to its 120 s probe limit. The unit group's longest file
        // (tools/oolite-ingest/drift.test.ts, ~450 s) sets when they start.
        test: {
          name: "lint-probes",
          environment: "node",
          include: [...LINT_PROBE_GUARDS],
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
