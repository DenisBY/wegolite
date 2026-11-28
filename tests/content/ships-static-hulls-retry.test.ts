// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A static hull artifact whose lazy load fails once is fetched again on the
 * next ask (todo `2026-11-27-static-hull-load-retry`, Phase 22.2 plan 02).
 *
 * The shared and the Dodecahedron `?raw` artifacts are replaced by modules
 * whose `default` throws while a failure is armed (a dropped chunk fetch) and
 * otherwise returns the committed file's text. Every test imports the loaders
 * fresh (`vi.resetModules`), because the loaders keep their memo in module
 * state. The read count is the number of times the mocked module's `default`
 * was asked for.
 */

import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionState } from "../../src/app/session/context.js";
import { createSessionState } from "../../src/app/session/context.js";
import { targetNameMap } from "../../src/app/session/start-session.js";
import { hullTable } from "../../src/app/session/traffic.js";
import { StaticHullArtifactSchema } from "../../src/content/schemas/ship-static-hull.js";
import type { StaticHullArtifact } from "../../src/content/schemas/ship-static-hull.js";
import type { ShipHullCatalogue, System } from "../../src/content/types.js";

const SHARED = "ships-static-hulls.json";
const DODECAHEDRON = "ships-static-hulls-dodecahedron.json";

const chunk = vi.hoisted(() => ({
  /** How many of the next reads, of any file, fail. */
  failures: 0,
  reads: { shared: 0, dodecahedron: 0 },
}));

vi.mock("../../src/content/generated/ships-static-hulls.json?raw", () => ({
  get default(): string {
    chunk.reads.shared += 1;
    if (chunk.failures > 0) {
      chunk.failures -= 1;
      throw new Error("chunk fetch dropped");
    }
    return readFileSync(
      new URL(
        "../../src/content/generated/ships-static-hulls.json",
        import.meta.url,
      ),
      "utf8",
    );
  },
}));

vi.mock(
  "../../src/content/generated/ships-static-hulls-dodecahedron.json?raw",
  () => ({
    get default(): string {
      chunk.reads.dodecahedron += 1;
      if (chunk.failures > 0) {
        chunk.failures -= 1;
        throw new Error("chunk fetch dropped");
      }
      return readFileSync(
        new URL(
          "../../src/content/generated/ships-static-hulls-dodecahedron.json",
          import.meta.url,
        ),
        "utf8",
      );
    },
  }),
);

/** The committed artifact, parsed straight from disk (not through a loader). */
function committed(file: string): StaticHullArtifact {
  return StaticHullArtifactSchema.parse(
    JSON.parse(
      readFileSync(
        new URL(`../../src/content/generated/${file}`, import.meta.url),
        "utf8",
      ),
    ),
  );
}

const ships = JSON.parse(
  readFileSync(
    new URL("../../src/content/generated/ships-hulls.json", import.meta.url),
    "utf8",
  ),
) as ShipHullCatalogue;
const galaxy = JSON.parse(
  readFileSync(
    new URL("../../src/content/generated/systems/g0.json", import.meta.url),
    "utf8",
  ),
) as System[];

/** A traffic-on session as the boot leaves it: the shared artifact merged. */
function trafficSession(): SessionState {
  const system = galaxy.find((entry) => entry.station === "dodecahedron");
  if (system === undefined) throw new Error("no dodecahedron system in g0");
  const shared = committed(SHARED);
  const ctx = createSessionState({
    system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.runtime.testFlags = { ...ctx.runtime.testFlags, traffic: true };
  ctx.core.hulls = hullTable(ships, shared.hulls);
  ctx.core.targetNames = targetNameMap(shared.names);
  return ctx;
}

/** The loaders, imported fresh so each test starts with empty memos. */
async function freshLoaders() {
  vi.resetModules();
  return import("../../src/content/ships-static-hulls.js");
}

beforeEach(() => {
  chunk.failures = 0;
  chunk.reads.shared = 0;
  chunk.reads.dodecahedron = 0;
});

describe("loadStationHulls after a failed read", () => {
  it("rejects the first ask and resolves the artifact on the second", async () => {
    const { loadStationHulls } = await freshLoaders();
    chunk.failures = 1;

    await expect(loadStationHulls("dodecahedron")).rejects.toThrow(
      "chunk fetch dropped",
    );
    const artifact = await loadStationHulls("dodecahedron");

    expect(
      artifact.hulls.some((hull) => hull.key === "dodecahedron-station"),
    ).toBe(true);
    expect(chunk.reads.dodecahedron).toBe(2);
  });

  it("keeps sharing a load that succeeded: one promise, one read", async () => {
    const { loadStationHulls } = await freshLoaders();

    const first = loadStationHulls("dodecahedron");
    const second = loadStationHulls("dodecahedron");
    await first;
    const third = loadStationHulls("dodecahedron");

    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(chunk.reads.dodecahedron).toBe(1);
  });
});

describe("loadStaticHulls after a failed read", () => {
  it("rejects the first ask and resolves the artifact on the second", async () => {
    const { loadStaticHulls } = await freshLoaders();
    chunk.failures = 1;

    await expect(loadStaticHulls()).rejects.toThrow("chunk fetch dropped");
    const artifact = await loadStaticHulls();

    expect(artifact.hulls.some((hull) => hull.key === "coriolis-station")).toBe(
      true,
    );
    expect(chunk.reads.shared).toBe(2);
  });

  it("keeps sharing a load that succeeded: one promise, one read", async () => {
    const { loadStaticHulls } = await freshLoaders();

    const first = loadStaticHulls();
    await first;
    const second = loadStaticHulls();

    expect(second).toBe(first);
    expect(chunk.reads.shared).toBe(1);
  });

  it("clears the Coriolis station load too: it reads the file again", async () => {
    const { loadStaticHulls, loadStationHulls } = await freshLoaders();
    chunk.failures = 1;

    await expect(loadStaticHulls()).rejects.toThrow("chunk fetch dropped");
    const station = await loadStationHulls("coriolis");

    expect(station.hulls.some((hull) => hull.key === "coriolis-station")).toBe(
      true,
    );
    expect(chunk.reads.shared).toBe(2);
  });

  it("clears the shared load when the Coriolis station load failed", async () => {
    const { loadStaticHulls, loadStationHulls } = await freshLoaders();
    chunk.failures = 1;

    await expect(loadStationHulls("coriolis")).rejects.toThrow(
      "chunk fetch dropped",
    );
    const shared = await loadStaticHulls();

    expect(shared.hulls.some((hull) => hull.key === "coriolis-station")).toBe(
      true,
    );
    expect(chunk.reads.shared).toBe(2);
  });
});

describe("ensureStationHulls with the real loader", () => {
  it("leaves the session as it was after a failed load, then merges the hull and name on the next ask", async () => {
    const { ensureStationHulls } = await (async () => {
      vi.resetModules();
      return import("../../src/app/session/station-install.js");
    })();
    const ctx = trafficSession();
    const hullsBefore = ctx.core.hulls;
    const namesBefore = ctx.core.targetNames;
    chunk.failures = 1;

    await expect(ensureStationHulls(ctx, "dodecahedron")).rejects.toThrow(
      "chunk fetch dropped",
    );
    expect(ctx.core.hulls).toBe(hullsBefore);
    expect(ctx.core.targetNames).toBe(namesBefore);
    expect(ctx.core.hulls?.has("dodecahedron-station")).toBe(false);

    await ensureStationHulls(ctx, "dodecahedron");

    expect(ctx.core.hulls?.has("dodecahedron-station")).toBe(true);
    const named = committed(DODECAHEDRON).names.find(
      (entry) => entry.key === "dodecahedron-station",
    );
    expect(named).toBeDefined();
    expect(ctx.core.targetNames?.get("dodecahedron-station")).toBe(named?.name);
  });
});
