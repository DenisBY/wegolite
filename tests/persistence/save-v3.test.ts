// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The world anchor of the save (Phase 11, SAVE-07, CONTEXT D-01 to D-08): the
 * lifecycle `epoch`. Since format 7 (Phase 26.1, D-02, D-10 SAVE-R6) the save
 * holds no entity counter: a docked save always wrote the fresh-world counter,
 * so it carried nothing, and the `nextEntityId` key is corrupt.
 *
 * The D-07 cross-check vector is pinned here: once the epoch is persisted, the
 * mix32 world-seed derivation is one-way, so its drift has to be caught from
 * literals that are independent of the code. The round trip, the bounds and the
 * writer gate run on a current-version blob from the shared builders
 * (`tests/helpers/save-builders.ts`). Expected values come from the decisions
 * and the PROJECT.md Key Decisions row, never from running the code twice.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import {
  createInertPopulate,
  trafficContent,
} from "../../src/app/session/traffic.js";
import {
  createWorldLifecycle,
  restoreWorldAnchor,
} from "../../src/app/session/world-lifecycle.js";
import type {
  Populate,
  WorldLifecycle,
} from "../../src/app/session/world-lifecycle.js";
import type { NpcShip } from "../../src/content/types.js";
import {
  queueAutosave,
  snapshotForSave,
} from "../../src/persistence/autosave.js";
import type { SaveWorldCounters } from "../../src/persistence/autosave.js";
import { MemorySaveStore } from "../../src/persistence/memory-store.js";
import {
  commodityAllowLists,
  MAX_SAVE_CHARS,
  MAX_SAVE_EPOCH,
  SAVE_VERSION,
  encodeSave,
  isEncodedSaveValid,
  parseSave,
} from "../../src/persistence/save.js";
import type { SaveAllowLists } from "../../src/persistence/save.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../src/sim/economy/market.js";
import { identity, vec } from "../../src/sim/math.js";
import { newProfile } from "../../src/sim/player/profile.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import { worldSeedFor } from "../../src/sim/rng.js";
import { serializeWorldSection } from "../../src/sim/world/serialize.js";
import { liveEntityCount, spawnEntity } from "../../src/sim/world/world.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { laveFixture } from "../helpers/lave.js";
import { plainRack } from "../helpers/missile-rack.js";
import { currentSave, saveInputs } from "../helpers/save-builders.js";

describe("world-seed cross-check vector (D-07), pinned before the first epoch write", () => {
  it("marketSeedForSystem(g0-s7) is 3545325333", () => {
    expect(marketSeedForSystem("g0-s7")).toBe(3545325333);
  });

  it("worldSeedFor(3545325333, 1) is 0x2b4e037c", () => {
    expect(worldSeedFor(3545325333, 1)).toBe(0x2b4e037c);
    expect(worldSeedFor(marketSeedForSystem("g0-s7"), 1)).toBe(0x2b4e037c);
  });

  it("the session's first launch from Lave builds the world with seed 0x2b4e037c", () => {
    const lifecycle = createWorldLifecycle({ traffic: false });
    lifecycle.begin(marketSeedForSystem("g0-s7"));
    expect(lifecycle.epoch).toBe(1);
    expect(lifecycle.world?.worldSeed).toBe(0x2b4e037c);
  });
});

const lave = laveFixture();
const catalogue = commoditiesFixture();
const LAVE_SEED = marketSeedForSystem("g0-s7");
const laveMarket = generateMarket(lave.system, catalogue, LAVE_SEED);

const ALLOW: SaveAllowLists = {
  equipment: new Set(["EQ_DOCK_COMP"]),
  damageableEquipment: new Set(["EQ_DOCK_COMP"]),
  systems: new Set(["g0-s7", "g0-s1"]),
  stations: new Set(["coriolis-station"]),
  ...commodityAllowLists(catalogue),
};

/** A populator that spawns three ships: the world's counter is 104. */
const populateThree: Populate = (world) => {
  for (let index = 0; index < 3; index += 1) {
    spawnEntity(
      world,
      {
        kind: "ship",
        specKey: "viper",
        scanClass: "CLASS_POLICE",
        position: vec(index * 10, 0, 0),
        orientation: identity(),
        radius: 1,
      },
      0,
    );
  }
};

/** A docked snapshot (format 7 saves nothing else) with the given counters. */
function snapshot(counters: SaveWorldCounters) {
  return snapshotForSave(
    initFlightState(lave.layout),
    { ...newProfile(), credits: 987 },
    lave.system,
    { key: "coriolis-station" },
    laveMarket,
    catalogue,
    counters,
    createPlayerCombatState(),
    "g0-s1",
  );
}

describe("the epoch anchor end to end (tracer)", () => {
  it("a docked save after the first launch from Lave records epoch 1, and a resume at it rebuilds the world seed", () => {
    const lifecycle = createWorldLifecycle({ traffic: false });
    lifecycle.begin(LAVE_SEED);
    lifecycle.end();

    const inputs = snapshot(lifecycle);
    expect(inputs.epoch).toBe(1);

    const encoded = encodeSave(inputs);
    expect(encoded.startsWith(`{"version":${String(SAVE_VERSION)},`)).toBe(
      true,
    );
    expect(encoded).toContain('"epoch":1');
    expect(encoded).not.toContain("nextEntityId");
    expect(isEncodedSaveValid(encoded, ALLOW)).toBe(true);

    const parsed = parseSave(encoded, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.version).toBe(SAVE_VERSION);
    expect(parsed.save.epoch).toBe(1);

    // D-07: the world seed follows from the saved market seed and the epoch.
    const marketSeed = parsed.save.market.seed;
    expect(marketSeed).toBe(LAVE_SEED);
    expect(worldSeedFor(marketSeed, parsed.save.epoch)).toBe(0x2b4e037c);

    const restored = createWorldLifecycle({ traffic: false });
    expect(restored.resetForRestore(parsed.save.epoch)).toBe(true);
    restored.resume(marketSeed, 0);
    expect(restored.world?.worldSeed).toBe(0x2b4e037c);
  });

  it("a docked save writes the lifecycle epoch, the same bytes with the world alive and after it ends", () => {
    const lifecycle = createWorldLifecycle({
      traffic: false,
      populate: populateThree,
    });
    lifecycle.begin(LAVE_SEED);
    expect(lifecycle.world?.store.nextId).toBe(104);

    const withWorld = snapshot(lifecycle);
    expect(withWorld.epoch).toBe(1);

    lifecycle.end();
    const withoutWorld = snapshot(lifecycle);
    expect(withoutWorld).toEqual(withWorld);
    expect(encodeSave(withoutWorld)).toBe(encodeSave(withWorld));
  });
});

describe("regenerated inert world (SAVE-08, Phase 12)", () => {
  const npcTraffic = trafficContent(
    JSON.parse(
      readFileSync(
        new URL("../../src/content/generated/ships-npc.json", import.meta.url),
        "utf8",
      ),
    ) as NpcShip[],
  );

  /** A lifecycle over the real inert populate with the Lave layout, traffic as given. */
  function lifecycleWith(traffic: boolean): WorldLifecycle {
    return createWorldLifecycle({
      traffic,
      populate: createInertPopulate(
        () => npcTraffic,
        () => lave.layout,
      ),
    });
  }

  /**
   * A docked blob restored and its world resumed at the saved epoch without a
   * bump, as the `?test=1` flight-start seam does after a docked Continue:
   * the anchor sets the epoch, then `resume` builds the world from the saved
   * market seed.
   */
  function resumeFrom(raw: string, traffic: boolean): WorldLifecycle {
    const parsed = parseSave(raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error("the save did not parse");
    const restored = lifecycleWith(traffic);
    restoreWorldAnchor(restored, parsed.save.epoch);
    restored.resume(parsed.save.market.seed, 0);
    return restored;
  }

  /** A docked save of a lifecycle that began one world with `traffic`. */
  function savedAfterOneWorld(traffic: boolean): {
    readonly raw: string;
    readonly writer: WorldLifecycle;
  } {
    const writer = lifecycleWith(traffic);
    writer.begin(LAVE_SEED);
    const raw = encodeSave(snapshot(writer));
    expect(isEncodedSaveValid(raw, ALLOW)).toBe(true);
    return { raw, writer };
  }

  it("a docked save resumed at its epoch regenerates the same world the writer had", () => {
    const { raw, writer } = savedAfterOneWorld(true);
    expect(writer.world?.store.nextId).toBe(113);

    const restored = resumeFrom(raw, true);
    expect(restored.epoch).toBe(1);
    const world = restored.world;
    const fresh = writer.world;
    if (world === undefined || fresh === undefined) {
      throw new Error("expected regenerated and fresh worlds");
    }
    expect(world).not.toBe(fresh);
    expect(liveEntityCount(world)).toBe(12);
    expect(world.store.nextId).toBe(113);
    expect(serializeWorldSection(world)).toBe(serializeWorldSection(fresh));
  });

  it("a docked save keeps no world, and the reload restores the epoch only", () => {
    const { raw } = savedAfterOneWorld(true);
    const parsed = parseSave(raw, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.epoch).toBe(1);

    const restored = lifecycleWith(true);
    restoreWorldAnchor(restored, parsed.save.epoch);
    expect(restored.epoch).toBe(1);
    expect(restored.world).toBeUndefined();
    // The inert world is regenerated at the next launch, which bumps the epoch.
    restored.begin(LAVE_SEED);
    expect(restored.epoch).toBe(2);
    expect(restored.world?.store.nextId).toBe(113);
  });

  it("the reader's traffic setting decides the world: a save written with traffic off resumes 12 ships with traffic on", () => {
    const { raw } = savedAfterOneWorld(false);

    const restored = resumeFrom(raw, true);
    expect(restored.epoch).toBe(1);
    expect(restored.world).toBeDefined();
    if (restored.world === undefined) return;
    expect(liveEntityCount(restored.world)).toBe(12);
    expect(restored.world.store.nextId).toBe(113);
  });

  it("a save written with traffic on resumes an empty world with traffic off", () => {
    const { raw } = savedAfterOneWorld(true);

    const restored = resumeFrom(raw, false);
    expect(restored.world).toBeDefined();
    if (restored.world === undefined) return;
    expect(liveEntityCount(restored.world)).toBe(0);
    expect(restored.world.store.nextId).toBe(101);
  });
});

describe("the epoch bound (D-04; Phase 26.1, D-10 SAVE-R5)", () => {
  it("pins the bound one below the top live epoch", () => {
    expect(MAX_SAVE_EPOCH).toBe(0xfffffffd);
  });
});

function parseOf(value: Record<string, unknown>) {
  return parseSave(JSON.stringify(value), ALLOW);
}

describe("the epoch bound and the required fields (D-03, D-04)", () => {
  it("the control blob is accepted", () => {
    expect(parseOf(currentSave()).ok).toBe(true);
  });

  it.each([
    ["0", 0, true],
    ["0xfffffffd", 0xfffffffd, true],
    ["0xfffffffe", 0xfffffffe, false],
    ["0xffffffff", 0xffffffff, false],
    ["-1", -1, false],
    ["1.5", 1.5, false],
    ["2^32", 0x100000000, false],
    ['the string "1"', "1", false],
    ["null", null, false],
  ])("epoch %s", (_name, epoch, ok) => {
    const result = parseOf(currentSave({ epoch }));
    expect(result.ok).toBe(ok);
    if (!result.ok) expect(result.reason).toBe("corrupt");
    if (result.ok) expect(result.save.epoch).toBe(epoch);
  });

  it("an absent epoch is corrupt", () => {
    const blob = currentSave();
    delete blob.epoch;
    expect(parseOf(blob)).toEqual({ ok: false, reason: "corrupt" });
  });

  it.each([
    ["worldSeed", 1],
    ["entities", []],
    // Format 7 holds no entity counter (D-10 SAVE-R6).
    ["nextEntityId", 101],
    // The save carries the standing, never the per-flight rest of the combat
    // state, the held pods included (D-02).
    ["pods", []],
    ["fleeing", 0],
    ["fwdShield", 128],
    ["cargoCostBasis", {}],
  ])(
    "a blob carrying %s is corrupt (a save never carries world or per-flight state)",
    (key, value) => {
      expect(parseOf(currentSave({ [key]: value }))).toEqual({
        ok: false,
        reason: "corrupt",
      });
    },
  );

  it("every saved epoch can launch a world: the largest one restores and the next launch bumps it", () => {
    expect(parseOf(currentSave({ epoch: MAX_SAVE_EPOCH })).ok).toBe(true);
    expect(parseOf(currentSave({ epoch: MAX_SAVE_EPOCH + 1 })).ok).toBe(false);

    const lifecycle = createWorldLifecycle({ traffic: false });
    expect(lifecycle.resetForRestore(MAX_SAVE_EPOCH)).toBe(true);
    lifecycle.begin(LAVE_SEED, 0);
    expect(lifecycle.epoch).toBe(MAX_SAVE_EPOCH + 1);
    expect(lifecycle.world).toBeDefined();
  });
});

describe("the writer gate refuses an out-of-range epoch", () => {
  const inputs = (epoch: number) =>
    saveInputs({ epoch, missiles: plainRack(3) });

  it("epoch 0xffffffff is invalid-save and the stored bytes are untouched", async () => {
    const committed = encodeSave(inputs(7));
    const store = new MemorySaveStore({ raw: committed });

    const result = await queueAutosave(store, 2, inputs(0xffffffff), ALLOW);

    expect(result).toEqual({
      committed: false,
      revision: 2,
      reason: "invalid-save",
    });
    expect(store.raw).toBe(committed);
    expect(store.writes).toEqual([]);
  });

  it("epoch 0xfffffffe, the top live epoch, is invalid-save too", async () => {
    const store = new MemorySaveStore();
    const result = await queueAutosave(store, 1, inputs(0xfffffffe), ALLOW);
    expect(result).toEqual({
      committed: false,
      revision: 1,
      reason: "invalid-save",
    });
    expect(store.writes).toEqual([]);
  });

  it("the same inputs at epoch 0xfffffffd commit (the gate is the bound, not the call)", async () => {
    const store = new MemorySaveStore();
    const result = await queueAutosave(store, 1, inputs(MAX_SAVE_EPOCH), ALLOW);
    expect(result.committed).toBe(true);
    expect(store.raw).toContain('"epoch":4294967293');
  });
});

describe("classification: future, corrupt and the backup path", () => {
  // src/main.ts: reason "corrupt" is the only path to backupCorrupt (the
  // autosave.corrupt copy), and nothing reads the backup key back.
  it("the next version is future-version", () => {
    expect(parseOf(currentSave({ version: SAVE_VERSION + 1 }))).toEqual({
      ok: false,
      reason: "future-version",
    });
  });

  it("an oversized next-version blob is future-version and JSON.parse never runs", () => {
    const oversized = `${JSON.stringify(currentSave({ version: SAVE_VERSION + 1 }))}${" ".repeat(MAX_SAVE_CHARS)}`;
    expect(oversized.length).toBeGreaterThan(MAX_SAVE_CHARS);
    const parse = vi.spyOn(JSON, "parse");
    try {
      expect(parseSave(oversized, ALLOW)).toEqual({
        ok: false,
        reason: "future-version",
      });
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
  });

  it("a blob with epoch 0xffffffff is corrupt, the one reason that is backed up", () => {
    expect(parseOf(currentSave({ epoch: 0xffffffff }))).toEqual({
      ok: false,
      reason: "corrupt",
    });
  });
});
