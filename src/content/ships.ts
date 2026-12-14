// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The ship catalogue loader (DATA-02, FLGT-03, Pitfall 12).
 *
 * The client loads `generated/ships-client.json`: the three main stations
 * (Coriolis, Dodecahedron, Icosahedron; `stationSpecFor` in `stations.ts`
 * builds a station's spec from its entry), the player Cobra it reads now, the
 * navigation buoy, carried for its computed mass (Phase 12; owner decision
 * in plan 10-03), and the escape capsule, whose mass, radius and flight values
 * the player's escape pod reads in Phase 31 (plan 27-09; its model loads only
 * in the background, Phase 27 D-05). The compiler's complete
 * catalogue, `generated/ships.json`, is 194 entries and ~706 KB; it stays in the
 * repository for the golden and the tests and is not imported here, so it is
 * not in the bundle. The file is loaded as a `?raw` string and `JSON.parse`d
 * exactly like `systems.ts` does for the galaxy chunks; the chunk is code-split
 * and the promise is cached.
 *
 * One consequence: the save allow-list of station keys (`src/main.ts`) is built
 * from this catalogue's entries with a dock subentity, so it holds every
 * station key (`coriolis-station`, `dodecahedron-station`,
 * `icosahedron-station`; the buoy and the escape capsule have no dock).
 *
 * The player entry is `oolite_template_cobra3-player` **by key**, not by
 * `usable` or role: it is a template (`isTemplate: true`, `usable: false`) but
 * it is the only entry carrying the player's 350/32/1/2/20 t/70 flight stats.
 * `cobra3-trader` (300/30) and `cobra3-alternate` (300/32, 35 t) are not the
 * player ship.
 */

import type { CatalogEntry, ShipCatalogue } from "./schemas/ship.js";

const PLAYER_SHIP_KEY = "oolite_template_cobra3-player";
const SHIPS_PATH = "./generated/ships-client.json";

const lazyShips = import.meta.glob("./generated/ships-client.json", {
  query: "?raw",
  import: "default",
});

let cachedCatalogue: Promise<ShipCatalogue> | undefined;

/** Load and parse the committed catalogue once; later calls share the promise. */
export function loadShipCatalogue(): Promise<ShipCatalogue> {
  cachedCatalogue ??= (async () => {
    const load = lazyShips[SHIPS_PATH];
    if (load === undefined) {
      throw new Error(
        `Wegolite: expected the ship catalogue at ${SHIPS_PATH}, but it is missing.`,
      );
    }
    const parsed: unknown = JSON.parse(await load()) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error("Wegolite: the ship catalogue is not an entry array.");
    }
    return parsed as ShipCatalogue;
  })();
  return cachedCatalogue;
}

/**
 * Find one catalogue entry by key.
 *
 * @throws {Error} naming the key; a silent `undefined` would become a flight
 * config built from nothing.
 */
export function findShip(catalogue: ShipCatalogue, key: string): CatalogEntry {
  const entry = catalogue.find((candidate) => candidate.key === key);
  if (entry === undefined) {
    throw new Error(
      `Wegolite: the ship catalogue has no entry with key "${key}".`,
    );
  }
  return entry;
}

/** The player's Cobra Mk III template (350 u/s, thrust 32, 20 t). */
export function playerShip(catalogue: ShipCatalogue): CatalogEntry {
  return findShip(catalogue, PLAYER_SHIP_KEY);
}
