// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The lazy role-to-AI table (DATA-17; Phase 23, plan 23-24).
 *
 * `generated/auto-ai-map.json` is Oolite's `autoAImap.plist` compiled to an
 * entry array. The populator reads it to give a trader and its escorts their
 * priority AI (`PopulateOptions.ai`). The glob is non-eager, so Vite splits
 * the file into its own chunk; `src/app/session/start-session.ts` is the one
 * importer and loads it only when the session's AI flag is on (D-19: off in
 * ordinary play until Phase 23.1's switch-on, plan 23.1-20; on since), so a
 * session with AI off never fetches it.
 *
 * The file is loaded as a `?raw` string, parsed and validated against the
 * strict schema, so a malformed or extended table fails here with the path
 * named instead of reaching the populator.
 */

import { AutoAiMapSchema } from "./schemas/auto-ai-map.js";
import type { AutoAiMap } from "./schemas/auto-ai-map.js";

const AUTO_AI_MAP_PATH = "./generated/auto-ai-map.json";

const lazyAutoAiMap = import.meta.glob("./generated/auto-ai-map.json", {
  query: "?raw",
  import: "default",
});

/**
 * Validate an untrusted role-to-AI table.
 *
 * @throws {Error} naming the first invalid path.
 */
export function parseAutoAiMap(value: unknown): AutoAiMap {
  const parsed = AutoAiMapSchema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `Wegolite: ${AUTO_AI_MAP_PATH} is not a valid role-to-AI table: ${
        issue === undefined
          ? "invalid"
          : `${issue.path.join(".")}: ${issue.message}`
      }.`,
    );
  }
  return parsed.data;
}

let cachedAutoAiMap: Promise<AutoAiMap> | undefined;

/** Load, parse and validate the role-to-AI table once; later calls share the promise. */
export function loadAutoAiMap(): Promise<AutoAiMap> {
  cachedAutoAiMap ??= (async () => {
    const load = lazyAutoAiMap[AUTO_AI_MAP_PATH];
    if (load === undefined) {
      throw new Error(
        `Wegolite: expected the role-to-AI table at ${AUTO_AI_MAP_PATH}, but it is missing.`,
      );
    }
    return parseAutoAiMap(JSON.parse(await load()) as unknown);
  })();
  return cachedAutoAiMap;
}
