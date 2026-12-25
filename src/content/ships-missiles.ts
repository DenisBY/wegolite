// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The lazy missile catalogue and the lazy missile hulls (DATA-19, D-11).
 *
 * The two missile records (flight and warhead figures, model, GLB path, mass
 * and collision radius) and the octree of each model live in generated files of
 * their own and are loaded only when something asks for them: the globs below
 * are non-eager, so Vite splits each file into a chunk that the first load
 * never fetches. The hulls are not part of the boot-time hull file (the
 * `ships-hulls` loader), which every session start fetches.
 *
 * Nothing imports this module until Phase 35. Its first consumer also owes the
 * prefetch of the catalogue, the hulls and the models while docked (D-14), so
 * that a first launch does not wait for them.
 *
 * The module name starts with `ships` on purpose, so the simulation's ESLint
 * denial of `**\/content/ships*` covers it: `src/sim` sees `MissileRecord` only
 * as a type, through `src/content/types.ts`.
 *
 * Each file is loaded as a `?raw` string, parsed, and validated against its
 * strict schema, so a malformed or extended record fails here with the path
 * named instead of reaching the sim.
 */

import { ShipHullCatalogueSchema } from "./schemas/ship-hull.js";
import type { ShipHullCatalogue } from "./schemas/ship-hull.js";
import {
  MISSILE_IDENTITIES,
  MissileCatalogueSchema,
} from "./schemas/ship-missile.js";
import type { MissileCatalogue } from "./schemas/ship-missile.js";

const MISSILES_PATH = "./generated/ships-missiles.json";
const MISSILE_HULLS_PATH = "./generated/ships-missile-hulls.json";

const lazyMissiles = import.meta.glob("./generated/ships-missiles.json", {
  query: "?raw",
  import: "default",
});
const lazyMissileHulls = import.meta.glob(
  "./generated/ships-missile-hulls.json",
  { query: "?raw", import: "default" },
);

/** The hull catalogue of exactly the two missiles, each once. */
const MissileHullsSchema = ShipHullCatalogueSchema.refine(
  (hulls) => {
    const keys = Object.keys(MISSILE_IDENTITIES);
    return (
      hulls.length === keys.length &&
      keys.every((key) => hulls.some((hull) => hull.key === key))
    );
  },
  {
    path: ["keys"],
    message: `expected exactly the hulls ${Object.keys(MISSILE_IDENTITIES).join(" and ")}`,
  },
);

let cachedCatalogue: Promise<MissileCatalogue> | undefined;
let cachedHulls: Promise<ShipHullCatalogue> | undefined;

/** Load, parse and validate the missile records once; later calls share the promise. */
export function loadMissileCatalogue(): Promise<MissileCatalogue> {
  cachedCatalogue ??= (async () => {
    const load = lazyMissiles[MISSILES_PATH];
    if (load === undefined) {
      throw new Error(
        `Wegolite: expected the missile records at ${MISSILES_PATH}, but they are missing.`,
      );
    }
    const parsed = MissileCatalogueSchema.safeParse(
      JSON.parse(await load()) as unknown,
    );
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(
        `Wegolite: ${MISSILES_PATH} is not a valid missile catalogue: ${
          issue === undefined
            ? "invalid"
            : `${issue.path.join(".")}: ${issue.message}`
        }.`,
      );
    }
    return parsed.data;
  })();
  return cachedCatalogue;
}

/** Load, parse and validate the missile hulls once; later calls share the promise. */
export function loadMissileHulls(): Promise<ShipHullCatalogue> {
  cachedHulls ??= (async () => {
    const load = lazyMissileHulls[MISSILE_HULLS_PATH];
    if (load === undefined) {
      throw new Error(
        `Wegolite: expected the missile hulls at ${MISSILE_HULLS_PATH}, but they are missing.`,
      );
    }
    const parsed = MissileHullsSchema.safeParse(
      JSON.parse(await load()) as unknown,
    );
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(
        `Wegolite: ${MISSILE_HULLS_PATH} is not a valid missile hull catalogue: ${
          issue === undefined
            ? "invalid"
            : `${issue.path.join(".")}: ${issue.message}`
        }.`,
      );
    }
    return parsed.data;
  })();
  return cachedHulls;
}
