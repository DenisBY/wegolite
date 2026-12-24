// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig, type Plugin } from "vite";

/** The licence documents the built site must carry (QUAL-07). */
const COMPLIANCE_DOCUMENTS = ["NOTICE", "LICENSE", "ASSETS.md"] as const;

/**
 * Repository-root documents the built site carries beside the licence
 * documents: the changelog, which the footer links.
 */
const SHIPPED_DOCUMENTS = [...COMPLIANCE_DOCUMENTS, "CHANGELOG.md"] as const;

/**
 * Ships NOTICE, LICENSE and ASSETS.md inside the build output (QUAL-07, D-03,
 * research Pattern 1), and CHANGELOG.md beside them for the footer link.
 *
 * The sources are the repository-root files, resolved from this config file's
 * directory rather than `process.cwd()`. They are emitted as build assets, so
 * `dist/` carries byte-identical copies. They never go under `public/`: every
 * `public/` file needs an ASSETS.md row (tests/compliance-assets.test.ts), and a
 * licence document is not an asset.
 */
function shipComplianceDocs(): Plugin {
  const root = fileURLToPath(new URL(".", import.meta.url));
  return {
    name: "wegolite-compliance-docs",
    apply: "build",
    generateBundle() {
      for (const fileName of SHIPPED_DOCUMENTS) {
        this.emitFile({
          type: "asset",
          fileName,
          source: readFileSync(join(root, fileName)),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [shipComplianceDocs()],
  // Static hosting: every asset path is relative to index.html.
  base: "./",
  server: {
    // Vite defaults to `localhost`, which the container's published port
    // cannot reach. `strictPort` fails loudly instead of silently moving to
    // 5174 and breaking the documented URL.
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    watch: {
      // Opt-in only: polling is the WSL2/macOS workaround and costs CPU.
      usePolling: Boolean(process.env.VITE_USE_POLLING),
      // Agent worktrees under .claude/ carry their own index.html and
      // tsconfig.json. Watching them makes Vite treat each worktree edit as a
      // tsconfig change, clear the dep cache mid-optimize and leave
      // node_modules/.vite/deps half-written (504 Outdated Optimize Dep).
      ignored: ["**/.claude/**"],
    },
    // `allowedHosts` stays at its default (localhost + IP addresses). Setting
    // it to `true` is a DNS-rebinding footgun and is never needed here.
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
    strictPort: true,
  },
  build: {
    target: "es2022",
    // Deliberate: the source is GPL and public by design.
    sourcemap: true,
  },
  define: {
    // D-18: every shipped build compiles the test-fault read out entirely. Only
    // vite.seams.config.ts (the test-only build) defines this as "true".
    __WEGOLITE_TEST_SEAMS__: "false",
    // D-10: every deployed bundle has NPC traffic on for a session without
    // `?test=1`. Only the browser-test bundles (vite.e2e.config.ts and
    // vite.seams.config.ts) override this to "false" (WORLD-16).
    __WEGOLITE_TRAFFIC_DEFAULT__: "true",
    // D-14: the shipped bundle compiles the flight-start seam out; only the
    // browser-test and seams bundles turn it on (Phase 26.1).
    __WEGOLITE_FLIGHT_START__: "false",
    // Plan 35-08: the shipped bundle compiles the missile test launch out; only
    // the browser-test and seams bundles turn it on (Phase 35).
    __WEGOLITE_MISSILE_LAUNCH__: "false",
  },
});
