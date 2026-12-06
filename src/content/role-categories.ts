// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The lazy role categories (DATA-17; Phase 23, plan 23-24).
 *
 * `generated/role-categories.json` is Oolite's `role-categories.plist`
 * compiled to an entry array. The priority AI reads it through the view
 * (`shipInRoleCategory`, `AiSystemFacts.roleCategories`). The glob is
 * non-eager, so Vite splits the file into its own chunk;
 * `src/app/session/start-session.ts` is the one importer and loads it only
 * when the session's AI flag is on (D-19: off in ordinary play until Phase
 * 23.1's switch-on, plan 23.1-20; on since), so a session with AI off never
 * fetches it.
 *
 * The file is loaded as a `?raw` string, parsed and validated against the
 * strict schema, so a malformed or extended table fails here with the path
 * named instead of reaching the AI.
 */

import { RoleCategoriesSchema } from "./schemas/role-categories.js";
import type { RoleCategories } from "./schemas/role-categories.js";

const ROLE_CATEGORIES_PATH = "./generated/role-categories.json";

const lazyRoleCategories = import.meta.glob(
  "./generated/role-categories.json",
  {
    query: "?raw",
    import: "default",
  },
);

/**
 * Validate an untrusted role-category table.
 *
 * @throws {Error} naming the first invalid path.
 */
export function parseRoleCategories(value: unknown): RoleCategories {
  const parsed = RoleCategoriesSchema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `Wegolite: ${ROLE_CATEGORIES_PATH} is not a valid role-category table: ${
        issue === undefined
          ? "invalid"
          : `${issue.path.join(".")}: ${issue.message}`
      }.`,
    );
  }
  return parsed.data;
}

let cachedRoleCategories: Promise<RoleCategories> | undefined;

/** Load, parse and validate the role categories once; later calls share the promise. */
export function loadRoleCategories(): Promise<RoleCategories> {
  cachedRoleCategories ??= (async () => {
    const load = lazyRoleCategories[ROLE_CATEGORIES_PATH];
    if (load === undefined) {
      throw new Error(
        `Wegolite: expected the role categories at ${ROLE_CATEGORIES_PATH}, but they are missing.`,
      );
    }
    return parseRoleCategories(JSON.parse(await load()) as unknown);
  })();
  return cachedRoleCategories;
}
