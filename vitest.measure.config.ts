// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { defineConfig } from "vitest/config";

/**
 * The non-gate measurements (Phase 23, plan 23-30, D-19): `npx vitest run
 * --config vitest.measure.config.ts`, run by hand on the remote test machine.
 *
 * Standalone on purpose, as `vitest.acceptance.config.ts` is: it is not a
 * project of `vitest.config.ts`, and its files are `*.measure.ts`, never
 * `*.test.ts`, so the default `npm test`, `verify` and `verify-full` never pick
 * a measurement up. It includes only `tests/measure/**\/*.measure.ts`, has no
 * coverage and no projects. A measurement reads the wall clock
 * (`performance.now()`), which only `tests/measure/**` may do; it records
 * numbers and is never a gate.
 */
export default defineConfig({
  // Restated from vitest.config.ts: a Vitest path that reaches the build-time
  // read sees the production default.
  define: {
    __WEGOLITE_TRAFFIC_DEFAULT__: "true",
  },
  test: {
    name: "measure",
    environment: "node",
    include: ["tests/measure/**/*.measure.ts"],
    // One measurement steps a populated world for many simulated minutes.
    testTimeout: 1_800_000,
  },
});
