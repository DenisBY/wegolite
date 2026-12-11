// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { defineConfig } from "vitest/config";

/**
 * The traffic acceptance run (`npm run test:acceptance:traffic`, Phase 26,
 * plan 26-15).
 *
 * A copy of `vitest.acceptance-collisions.config.ts` with its own name and
 * include: it picks up only `tests/acceptance/**\/*.traffic.ts`, so this run
 * and the frozen runs never run each other's file. It is not a project of
 * `vitest.config.ts` and is in no gate; it has no coverage and no projects.
 */
export default defineConfig({
  // Restated from vitest.config.ts: a Vitest path that reaches the build-time
  // read sees the production default.
  define: {
    __WEGOLITE_TRAFFIC_DEFAULT__: "true",
  },
  test: {
    name: "acceptance-traffic",
    environment: "node",
    include: ["tests/acceptance/**/*.traffic.ts"],
  },
});
