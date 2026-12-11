// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** `test:oolite-src` (plan 26-18, security item 7). RED stub: not implemented yet. */

export const MANIFEST_PATH = "tests/oolite-src-manifest.json";
export const RUNNER_PATH = "tools/oolite-src-run.ts";
export const GATED_TEST_ROOTS: readonly string[] = ["tests", "tools"];

export function listGatedTestFiles(_args: {
  readonly root: string;
  readonly dirs: readonly string[];
  readonly exclude: readonly string[];
}): readonly string[] {
  return [];
}

export function manifestDrift(
  _manifest: readonly string[],
  _walked: readonly string[],
): { readonly missing: readonly string[]; readonly extra: readonly string[] } {
  return { missing: [], extra: [] };
}

export function parseManifest(_text: string): readonly string[] {
  return [];
}
