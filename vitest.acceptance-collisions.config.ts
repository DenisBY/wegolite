// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { defineConfig } from "vitest/config";

/**
 * The collisions-on 20-seed acceptance variant
 * (`npm run test:acceptance:collisions`, Phase 23.1 D-26).
 *
 * A copy of the frozen `vitest.acceptance.config.ts` with its own name and
 * include: it picks up only `tests/acceptance/**\/*.variant.ts`, so the frozen
 * run (`*.acceptance.ts`) and the variant never run each other's file. It is
 * not a project of `vitest.config.ts` and is in no gate; it has no coverage
 * and no projects.
 */
export default defineConfig({
  // Restated from vitest.config.ts: a Vitest path that reaches the build-time
  // read sees the production default.
  define: {
    __WEGOLITE_TRAFFIC_DEFAULT__: "true",
  },
  test: {
    name: "acceptance-collisions",
    environment: "node",
    include: ["tests/acceptance/**/*.variant.ts"],
  },
});
