// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The browser-test bundle (Phase 12, WORLD-16, owner decision 1).
 *
 * This is the production config with three defines changed:
 * `__WEGOLITE_TRAFFIC_DEFAULT__` is `"false"`, so a plain session (no
 * `?test=1`) has no NPC traffic and the plain browser specs, including the
 * cold-start budget spec, run unchanged. `?test=1&traffic=1` opts a session in.
 * `__WEGOLITE_FLIGHT_START__` is `"true"`, so a `?test=1&flight=...` Continue
 * can start in flight from a docked fixture (Phase 26.1, D-14).
 * `__WEGOLITE_MISSILE_LAUNCH__` is `"true"`, so the `?test=1` hook can launch a
 * missile (Phase 35, plan 35-08).
 *
 * It keeps the default `dist/` output so the Playwright webServer
 * (`vite preview`) serves it. It is never deployed: the Pages workflow and the
 * `preview` service run `npm run build`, the production bundle with traffic on.
 * tests/contract/container-contract.test.ts pins that split.
 */

import { mergeConfig } from "vite";

import base from "./vite.config.js";

export default mergeConfig(base, {
  define: {
    __WEGOLITE_TRAFFIC_DEFAULT__: "false",
    // D-14: the browser specs start in flight through the flight-start seam.
    __WEGOLITE_FLIGHT_START__: "true",
    // Plan 35-08: the browser specs launch missiles through the test launch.
    __WEGOLITE_MISSILE_LAUNCH__: "true",
  },
});
