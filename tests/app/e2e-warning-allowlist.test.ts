// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The console guard's engine warning allowlist (code review WR-T01).
 *
 * The one allowed warning is SwiftShader's ReadPixels stall hint, reported on
 * the app's root page on the e2e origin. The engine prints it under a query
 * string too (`?test=1&flight=...`, 26.1-03), so a journey that moves onto
 * such a page must not fail on it, while any other page, origin or text still
 * does. The cases run `expectCleanRun`, the function every spec asserts.
 *
 * This file lives under `tests/app/`, not `tests/e2e/`, for the reason
 * `tests/app/e2e-budgets.test.ts` gives: Playwright would collect a
 * `*.test.ts` file beside the specs.
 */

import { describe, expect, it } from "vitest";

import { expectCleanRun } from "../e2e/helpers/guards.js";

const STALL =
  "[.WebGL-0x7b2c00a1c000]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels";
const LAST = " (this message will no longer repeat)";

/** Run the guard on a run whose only problem is `warning`. */
function checkWarning(warning: string): () => void {
  return () => {
    expectCleanRun([], { errors: [], warnings: [warning], pageErrors: [] });
  };
}

describe("ENGINE_WARNING_ALLOWLIST through expectCleanRun", () => {
  it.each([
    ["the bare origin", `${STALL} (http://127.0.0.1:4173/)`],
    [
      "the bare origin, last report",
      `${STALL}${LAST} (http://127.0.0.1:4173/)`,
    ],
    ["a test query", `${STALL} (http://127.0.0.1:4173/?test=1)`],
    [
      "a flight-start query",
      `${STALL}${LAST} (http://127.0.0.1:4173/?test=1&flight=-1200.5,0,3.5e4,0,0,0,1,120)`,
    ],
  ])("should allow the stall hint on %s", (_name, warning) => {
    expect(checkWarning(warning)).not.toThrow();
  });

  it.each([
    ["another port", `${STALL} (http://127.0.0.1:4174/?test=1)`],
    ["another host", `${STALL} (http://example.com:4173/?test=1)`],
    ["another path", `${STALL} (http://127.0.0.1:4173/other?test=1)`],
    ["a fragment", `${STALL} (http://127.0.0.1:4173/?test=1#x)`],
    ["no source", `${STALL} (no source)`],
    [
      "another engine warning on the same page",
      "[.WebGL-0x7b2c00a1c000]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): Something else (http://127.0.0.1:4173/?test=1)",
    ],
    [
      "a warning of our own code",
      `${STALL} Wegolite (http://127.0.0.1:4173/?test=1)`,
    ],
  ])("should refuse %s", (_name, warning) => {
    expect(checkWarning(warning)).toThrow();
  });
});
