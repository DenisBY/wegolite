// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The production-bundle smoke (v2.4 milestone audit integration WARNING, quick
 * task 261212-do6).
 *
 * This is the only browser run of the production bundle with its default flags:
 * every other Playwright path serves the browser-test bundle (NPC traffic off)
 * and turns features on with `?test=1&...`. It builds with the production npm
 * script `build` (vite.config.ts, so the shipped define is what is tested) and
 * only moves the output to node_modules/.wegolite-prod, never dist/: dist/ holds
 * the browser-test bundle that the default config serves and the seam spec reads
 * from disk. The output sits under node_modules/ for the seam bundle's reasons
 * (vite.seams.config.ts): it is gitignored and outside the SPDX walk, lint and
 * prettier.
 *
 * It has its own testDir and origin (127.0.0.1:4176), so ordinary, targeted and
 * fast-gate runs never build it. Run it with `npm run test:e2e:prod`.
 */

import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e-prod",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    // Spread the device descriptor first: it carries its own `viewport`.
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:4176",
    // D-08 forbids pixel diffing, so no traces or screenshots.
    trace: "off",
    screenshot: "off",
  },
  webServer: {
    // The production build with only its output directory moved, then served
    // from there. A full production build, as the seam config allows for.
    command:
      "npm run build -- --outDir node_modules/.wegolite-prod && npx vite preview --outDir node_modules/.wegolite-prod --host 127.0.0.1 --port 4176 --strictPort",
    url: "http://127.0.0.1:4176",
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
