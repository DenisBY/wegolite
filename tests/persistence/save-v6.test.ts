// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The save schema v6 contract (Phase 24, D-02, SAVE-11; plan 24-01) and the
 * historical classification.
 *
 * The file began as the v4 suite (Phase 13, CBT-05; plan 13-06: `laserMounts`,
 * the laser fitted to each of the four facings) and moved with each bump: v5
 * (Phase 19, D-11, SAVE-09) added `damagedEquipment`, the damaged items in
 * damage order; v6 adds the legal status, the kill tally and `pods`, the
 * ordered cargo pods held in flight (index 0 the eject position, empty when
 * docked). Since Phase 19 there is no migration: every checked-in
 * historical save older than `SAVE_VERSION` is `corrupt`, and the goldens in
 * `tests/golden/save/` are the real saves that prove it. Expected values come
 * from the Cobra's stock fit (`forward_weapon_type = WEAPON_PULSE_LASER`, no
 * other facing) and from the decisions, never from running the code twice.
 */

import { readFileSync, readdirSync } from "node:fs";

import fc from "fast-check";
import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  combatFromSave,
  profileFromSave,
  snapshotForSave,
} from "../../src/persistence/autosave.js";
import {
  commodityAllowLists,
  MAX_SAVE_BERTHS,
  MAX_SAVE_CARGO_ENTRIES,
  MAX_SAVE_CARGO_QUANTITY,
  MAX_SAVE_CHARS,
  MAX_SAVE_CLOCK_DELTA,
  MAX_SAVE_CREDITS,
  MAX_SAVE_DAMAGED_EQUIPMENT,
  MAX_SAVE_EPOCH,
  MAX_SAVE_EQUIPMENT,
  MAX_SAVE_EQUIPMENT_KEY_CHARS,
  MAX_SAVE_FUEL,
  MAX_SAVE_MARKET_GOODS,
  MAX_SAVE_MISSILES,
  MAX_SAVE_NEXT_ENTITY_ID,
  MAX_SAVE_PODS,
  MAX_SAVE_STATION_KEY_CHARS,
  MAX_SAVE_SYSTEM_ID_CHARS,
  SAVE_VERSION,
  SaveV6Schema,
  encodeSave,
  equipmentAllowLists,
  isEncodedSaveValid,
  parseSave,
} from "../../src/persistence/save.js";
import type { SaveAllowLists, SaveInputs } from "../../src/persistence/save.js";
import { DEFAULT_LASER_MOUNTS, NO_LASER } from "../../src/sim/combat/mounts.js";
import type { LaserMounts } from "../../src/sim/combat/mounts.js";
import {
  MARKET_LIMIT,
  generateMarket,
  marketSeedForSystem,
} from "../../src/sim/economy/market.js";
import { CLOCK_START, initFlightState } from "../../src/sim/flight/state.js";
import { DAMAGEABLE_EQUIPMENT_KEYS } from "../../src/sim/player/outfitting.js";
import { applyEquipmentDamaged } from "../../src/sim/player/damage.js";
import { newProfile } from "../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../src/sim/player/profile.js";
import { loadEquipment } from "../../src/content/equipment.js";
import { createPlayerCombatState } from "../../src/sim/combat/state.js";
import type { PlayerCombatState } from "../../src/sim/combat/state.js";
import type { HoldPod } from "../../src/sim/economy/cargo.js";
import {
  MAX_BOUNTY,
  MAX_COMMODITY_KEY_LENGTH,
  MAX_KILL_TALLY,
  MAX_POD_AMOUNT,
} from "../../src/sim/world/limits.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { laveFixture } from "../helpers/lave.js";

const lave = laveFixture();
const catalogue = commoditiesFixture();
const LAVE_SEED = marketSeedForSystem("g0-s7");
const laveMarket = generateMarket(lave.system, catalogue, LAVE_SEED);

const ALLOW: SaveAllowLists = {
  equipment: new Set(["EQ_DOCK_COMP"]),
  damageableEquipment: new Set(["EQ_DOCK_COMP", "EQ_ADVANCED_COMPASS"]),
  systems: new Set(["g0-s7", "g0-s1"]),
  stations: new Set(["coriolis-station"]),
  ...commodityAllowLists(catalogue),
};

function snapshot(profile: PlayerProfile) {
  return snapshotForSave(
    initFlightState(lave.layout),
    profile,
    lave.system,
    { key: "coriolis-station" },
    laveMarket,
    catalogue,
    { epoch: 0, anchorNextEntityId: undefined },
    createPlayerCombatState(),
  );
}

describe("laser mounts and damaged equipment through a v6 save (tracer)", () => {
  it("a new game carries the Cobra's stock fit: a pulse laser fore, nothing elsewhere", () => {
    const mounts = newProfile().laserMounts;
    expect(mounts).toEqual(DEFAULT_LASER_MOUNTS);
    expect(mounts).toEqual({
      fore: "EQ_WEAPON_PULSE_LASER",
      aft: NO_LASER,
      port: NO_LASER,
      starboard: NO_LASER,
    });
    // Every profile owns its copy: no two share a mounts object.
    expect(mounts).not.toBe(DEFAULT_LASER_MOUNTS);
    expect(newProfile().laserMounts).not.toBe(mounts);
  });

  it("the version this build writes is 6", () => {
    expect(SAVE_VERSION).toBe(6);
  });

  it("a beam laser on aft survives encodeSave, parseSave and profileFromSave", () => {
    const mounts: LaserMounts = {
      fore: "EQ_WEAPON_PULSE_LASER",
      aft: "EQ_WEAPON_BEAM_LASER",
      port: NO_LASER,
      starboard: NO_LASER,
    };
    const profile: PlayerProfile = { ...newProfile(), laserMounts: mounts };
    const inputs = snapshot(profile);
    expect(inputs.laserMounts).toEqual(mounts);

    const encoded = encodeSave(inputs);
    expect(encoded.startsWith(`{"version":${String(SAVE_VERSION)},`)).toBe(
      true,
    );
    expect(isEncodedSaveValid(encoded, ALLOW)).toBe(true);

    const parsed = parseSave(encoded, ALLOW);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.version).toBe(SAVE_VERSION);
    expect(parsed.save.laserMounts).toEqual(mounts);

    const restored = profileFromSave(parsed.save);
    expect(restored.laserMounts).toEqual(mounts);
    // The restored profile owns a copy, not the parsed save's object.
    expect(restored.laserMounts).not.toBe(parsed.save.laserMounts);
    // A second snapshot of the restored profile is the same bytes.
    expect(encodeSave(snapshot(restored))).toBe(encoded);
  });

  it("one damaged docking computer survives snapshot, encode, parse and restore", () => {
    const profile: PlayerProfile = {
      ...newProfile(),
      equipment: ["EQ_CARGO_BAY"],
      damagedEquipment: ["EQ_DOCK_COMP"],
    };
    const allow: SaveAllowLists = {
      ...ALLOW,
      equipment: new Set([...ALLOW.equipment, "EQ_CARGO_BAY"]),
    };
    const inputs = snapshot(profile);
    expect(inputs.damagedEquipment).toEqual(["EQ_DOCK_COMP"]);

    const encoded = encodeSave(inputs);
    expect(encoded.startsWith(`{"version":${String(SAVE_VERSION)},`)).toBe(
      true,
    );
    expect(encoded).toContain('"damagedEquipment":["EQ_DOCK_COMP"]');

    const parsed = parseSave(encoded, allow);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const restored = profileFromSave(parsed.save);
    expect(restored.equipment).toEqual(["EQ_CARGO_BAY"]);
    expect(restored.damagedEquipment).toEqual(["EQ_DOCK_COMP"]);
    // The restored profile owns a copy, and a second snapshot is the same bytes.
    expect(restored.damagedEquipment).not.toBe(parsed.save.damagedEquipment);
    expect(encodeSave(snapshot(restored))).toBe(encoded);
  });
});

/** An in-flight snapshot of a fresh profile with the given combat state. */
function inFlightSnapshot(
  combat: Pick<PlayerCombatState, "standing" | "hold">,
): SaveInputs {
  const state = initFlightState(lave.layout);
  state.mode = "inFlight";
  return snapshotForSave(
    state,
    newProfile(),
    lave.system,
    { key: "coriolis-station" },
    laveMarket,
    catalogue,
    { epoch: 0, anchorNextEntityId: undefined },
    combat,
  );
}

describe("held pods and the standing through a v6 save (tracer, D-02)", () => {
  it("an in-flight save with one held pod and a standing restores both through snapshot, encode, parse and combatFromSave", () => {
    // Arrange
    const live = createPlayerCombatState();
    live.standing = { legalStatus: 64, kills: 3 };
    live.hold = [{ commodity: "food", amount: 1 }];

    // Act
    const encoded = encodeSave(inFlightSnapshot(live));
    const parsed = parseSave(encoded, ALLOW);

    // Assert
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.save.mode).toBe("inFlight");
    const restored = combatFromSave(parsed.save);
    expect(restored.standing).toEqual({ legalStatus: 64, kills: 3 });
    expect(restored.hold).toEqual([{ commodity: "food", amount: 1 }]);
    // Every other field is per-flight and starts pristine.
    expect({ ...restored, standing: undefined, hold: undefined }).toEqual({
      ...createPlayerCombatState(),
      standing: undefined,
      hold: undefined,
    });
  });

  it("a held pod of 1,000,000 g round-trips unchanged", () => {
    const live = createPlayerCombatState();
    live.hold = [{ commodity: "gem_stones", amount: 1_000_000 }];

    const parsed = parseSave(encodeSave(inFlightSnapshot(live)), ALLOW);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(combatFromSave(parsed.save).hold).toEqual([
      { commodity: "gem_stones", amount: 1_000_000 },
    ]);
  });

  it("the snapshot copies the hold: a later change to the live hold does not reach the saved inputs", () => {
    const live = createPlayerCombatState();
    live.hold = [{ commodity: "food", amount: 1 }];

    const inputs = inFlightSnapshot(live);
    live.hold.push({ commodity: "gold", amount: 5 });
    live.standing.kills = 9;

    expect(inputs.pods).toEqual([{ commodity: "food", amount: 1 }]);
    expect(inputs.kills).toBe(0);
  });

  it("the restored hold is a copy: changing it leaves the parsed save alone", () => {
    const live = createPlayerCombatState();
    live.hold = [{ commodity: "food", amount: 1 }];
    const parsed = parseSave(encodeSave(inFlightSnapshot(live)), ALLOW);
    if (!parsed.ok) throw new Error("the control save did not parse");

    const restored = combatFromSave(parsed.save);
    restored.hold.push({ commodity: "gold", amount: 5 });

    expect(parsed.save.pods).toEqual([{ commodity: "food", amount: 1 }]);
  });
});

/**
 * The v6 semantics of the held pods (D-02, T-24-01, T-24-03): the same bytes
 * go through the reader (`parseSave`) and the writer gate
 * (`isEncodedSaveValid`), which share `validateSaveSemantics`.
 */
describe("the held pods in a v6 save (D-02, T-24-01, T-24-03)", () => {
  /** A Cobra with the Large Cargo Bay: 35 pods, the most a hold can carry. */
  const BAY_ALLOW: SaveAllowLists = {
    ...ALLOW,
    equipment: new Set(["EQ_DOCK_COMP", "EQ_CARGO_BAY"]),
  };

  /** An in-flight blob from the production writer, holding `pods`. */
  function inFlightBlob(
    pods: readonly HoldPod[],
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    const combat = createPlayerCombatState();
    combat.hold = [...pods];
    const blob = JSON.parse(encodeSave(inFlightSnapshot(combat))) as Record<
      string,
      unknown
    >;
    return { ...blob, ...overrides };
  }

  function expectRead(
    blob: Record<string, unknown>,
    allow: SaveAllowLists = ALLOW,
  ): void {
    const raw = JSON.stringify(blob);
    expect(parseSave(raw, allow).ok).toBe(true);
    expect(isEncodedSaveValid(raw, allow)).toBe(true);
  }

  function expectCorrupt(
    blob: Record<string, unknown>,
    allow: SaveAllowLists = ALLOW,
  ): void {
    const raw = JSON.stringify(blob);
    expect(parseSave(raw, allow)).toEqual({ ok: false, reason: "corrupt" });
    expect(isEncodedSaveValid(raw, allow)).toBe(false);
  }

  const food = (count: number): HoldPod[] =>
    Array.from({ length: count }, () => ({ commodity: "food", amount: 1 }));

  it("a v5 blob (version 5, without the three v6 fields) is corrupt", () => {
    const v5: Record<string, unknown> = { ...validV6(), version: 5 };
    delete v5["legalStatus"];
    delete v5["kills"];
    delete v5["pods"];
    expect(parseSave(JSON.stringify(v5), ALLOW)).toEqual({
      ok: false,
      reason: "corrupt",
    });
  });

  it("a docked save holding one pod is corrupt; the same pod in flight is read", () => {
    expectRead(validV6());
    expectCorrupt(validV6({ pods: [{ commodity: "food", amount: 1 }] }));
    expectRead(inFlightBlob([{ commodity: "food", amount: 1 }]));
  });

  it("held pods fill the hold up to its capacity and not one pod beyond", () => {
    // A stock Cobra: 20 pods, no cargo bay, no berths.
    expectRead(inFlightBlob(food(20)));
    expectCorrupt(inFlightBlob(food(21)));
  });

  it("an in-flight manifest holds only the safe: any tonne, 500 kg or 500,000 g is corrupt (D-01, T-24-07)", () => {
    // The launch moves every tonne and everything above the safe into pods
    // (PlayerEntity.m:299-357), so a manifest above the safe would duplicate
    // cargo when the pods merge back at docking.
    const manifest = (key: string, quantity: number) => ({
      cargo: [{ key, quantity }],
    });
    expectCorrupt(inFlightBlob(food(5), manifest("food", 1)));
    expectCorrupt(inFlightBlob([], manifest("gold", 500)));
    expectCorrupt(inFlightBlob([], manifest("gem_stones", 500_000)));
    expectRead(inFlightBlob([], manifest("gold", 499)));
    expectRead(inFlightBlob([], manifest("platinum", 499)));
    expectRead(inFlightBlob([], manifest("gem_stones", 499_999)));
    expectRead(
      inFlightBlob(
        [{ commodity: "gold", amount: 1000 }],
        manifest("gold", 499),
      ),
    );
  });

  it("a docked manifest keeps the capacity rule: 20 t of food is read, 21 t is corrupt", () => {
    const docked = (quantity: number) =>
      validV6({ cargo: [{ key: "food", quantity }] });
    expectRead(docked(20));
    expectCorrupt(docked(21));
  });

  it("the Large Cargo Bay takes the hold to 35 pods", () => {
    const bay = { equipment: ["EQ_CARGO_BAY"] };
    expectRead(inFlightBlob(food(MAX_SAVE_PODS), bay), BAY_ALLOW);
    expectCorrupt(inFlightBlob(food(MAX_SAVE_PODS), bay));
  });

  it.each([
    ["an unknown commodity", { commodity: "spice", amount: 1 }],
    ["a zero amount", { commodity: "food", amount: 0 }],
    ["a ton pod of 2 t", { commodity: "food", amount: 2 }],
    ["a kilogram pod of 1,001 kg", { commodity: "gold", amount: 1001 }],
    [
      "a gram pod of 1,000,001 g",
      { commodity: "gem_stones", amount: 1_000_001 },
    ],
  ])("a held pod with %s is corrupt", (_name, pod) => {
    expectCorrupt(inFlightBlob([{ commodity: "food", amount: 1 }, pod]));
  });

  describe("a hostile pod or equipment list is refused for its own defect only (T-24-01, T-24-03)", () => {
    const FOOD: HoldPod = { commodity: "food", amount: 1 };

    it("a pod whose commodity is the text __proto__ is corrupt, even on an allow-list that names it", () => {
      // The allow-list is made to accept the key, so only the schema's key
      // alphabet can refuse it. The key arrives as a value in the JSON text.
      const hostile: SaveAllowLists = {
        ...ALLOW,
        commodities: new Map([...ALLOW.commodities, ["__proto__", "t"]]),
      };
      const raw = JSON.stringify(
        inFlightBlob([{ commodity: "__proto__", amount: 1 }]),
      );
      expect(raw).toContain('"commodity":"__proto__"');
      expectRead(inFlightBlob([FOOD]), hostile);
      expectCorrupt(
        inFlightBlob([{ commodity: "__proto__", amount: 1 }]),
        hostile,
      );
    });

    it("a pod carrying a key beyond commodity and amount is corrupt", () => {
      expectRead(inFlightBlob([FOOD]));
      // The writer would drop the key, so it is set on the blob afterwards.
      expectCorrupt(inFlightBlob([], { pods: [{ ...FOOD, owner: "npc" }] }));
    });

    it("36 pods are corrupt with the Large Cargo Bay fitted; 35 are read", () => {
      const bay = { equipment: ["EQ_CARGO_BAY"] };
      expectRead(inFlightBlob(food(35), bay), BAY_ALLOW);
      expectCorrupt(inFlightBlob(food(36), bay), BAY_ALLOW);
    });

    it("EQ_FUEL_SCOOPS listed twice is corrupt; once it is read", () => {
      const scoops: SaveAllowLists = {
        ...ALLOW,
        equipment: new Set(["EQ_DOCK_COMP", "EQ_FUEL_SCOOPS"]),
      };
      expectRead(inFlightBlob([], { equipment: ["EQ_FUEL_SCOOPS"] }), scoops);
      expectCorrupt(
        inFlightBlob([], { equipment: ["EQ_FUEL_SCOOPS", "EQ_FUEL_SCOOPS"] }),
        scoops,
      );
    });
  });

  it.each([
    ["1 t of Alloys (a scooped plate)", { commodity: "alloys", amount: 1 }],
    ["1 t of Alien Items", { commodity: "alien_items", amount: 1 }],
    ["1,000 kg of Gold", { commodity: "gold", amount: 1000 }],
    ["1 kg of Platinum", { commodity: "platinum", amount: 1 }],
    [
      "1,000,000 g of Gem-Stones",
      { commodity: "gem_stones", amount: 1_000_000 },
    ],
  ])("a held pod of %s is read", (_name, pod) => {
    expectRead(inFlightBlob([pod]));
  });

  it("encode, parse and encode give the same string for 0 to 35 held pods of any commodity", () => {
    const goods = [...ALLOW.commodities.entries()];
    const podArb = fc.constantFrom(...goods).chain(([commodity, unit]) =>
      fc
        .integer({
          min: 1,
          max: unit === "kg" ? 1000 : unit === "g" ? 1_000_000 : 1,
        })
        .map((amount): HoldPod => ({ commodity, amount })),
    );
    fc.assert(
      fc.property(
        fc.array(podArb, { maxLength: MAX_SAVE_PODS }),
        fc.integer({ min: 0, max: MAX_BOUNTY }),
        fc.integer({ min: 0, max: MAX_KILL_TALLY }),
        (pods, legalStatus, kills) => {
          const combat = createPlayerCombatState();
          combat.standing = { legalStatus, kills };
          combat.hold = pods;
          const inputs: SaveInputs = {
            ...inFlightSnapshot(combat),
            equipment: ["EQ_CARGO_BAY"],
          };
          const first = encodeSave(inputs);
          const parsed = parseSave(first, BAY_ALLOW);
          expect(parsed.ok).toBe(true);
          if (!parsed.ok) return;
          const restored = combatFromSave(parsed.save);
          const again = encodeSave({
            ...inputs,
            legalStatus: restored.standing.legalStatus,
            kills: restored.standing.kills,
            pods: restored.hold,
          });
          expect(again).toBe(first);
        },
      ),
    );
  });

  it.each([0, 1, MAX_SAVE_PODS])(
    "encode, parse and encode give the same string for %s held pods",
    (count) => {
      const combat = createPlayerCombatState();
      combat.hold = food(count);
      const inputs: SaveInputs = {
        ...inFlightSnapshot(combat),
        equipment: ["EQ_CARGO_BAY"],
      };
      const first = encodeSave(inputs);
      const parsed = parseSave(first, BAY_ALLOW);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.save.pods).toHaveLength(count);
      expect(encodeSave({ ...inputs, pods: parsed.save.pods })).toBe(first);
    },
  );
});

describe("the equipment allow-lists of the boot (D-03)", () => {
  it("over the compiled catalogue: damageable is the one damageable set, equipment is the F3 keys without the retired count keys", async () => {
    const catalogue = await loadEquipment();
    const lists = equipmentAllowLists(catalogue);
    expect([...lists.damageableEquipment].sort()).toEqual(
      [...DAMAGEABLE_EQUIPMENT_KEYS].sort(),
    );
    expect([...lists.equipment].sort()).toEqual(
      [
        "EQ_ADVANCED_COMPASS",
        "EQ_ADVANCED_NAVIGATIONAL_ARRAY",
        "EQ_CARGO_BAY",
        "EQ_DOCK_COMP",
        "EQ_FUEL_SCOOPS",
        "EQ_GAL_DRIVE",
      ].sort(),
    );
  });

  it("every installable key the roll could damage is in the damageable set (non-vacuous)", async () => {
    const catalogue = await loadEquipment();
    const lists = equipmentAllowLists(catalogue);
    const damaging = catalogue.filter(
      (item) => lists.equipment.has(item.key) && item.damageProbability > 0,
    );
    expect(damaging.map((item) => item.key)).toContain("EQ_DOCK_COMP");
    for (const item of damaging) {
      expect(lists.damageableEquipment.has(item.key)).toBe(true);
    }
  });

  it("a catalogue without an item leaves it out of both lists", () => {
    const lists = equipmentAllowLists([{ key: "EQ_CARGO_BAY" }]);
    expect([...lists.equipment]).toEqual(["EQ_CARGO_BAY"]);
    expect([...lists.damageableEquipment]).toEqual([]);
  });

  it.each([
    "EQ_ECM",
    "EQ_WEAPON_PULSE_LASER",
    "EQ_FUEL",
    "EQ_MISSILE",
    "EQ_PASSENGER_BERTH",
  ])(
    "under the production lists a blob with %s in equipment, or in damagedEquipment, is corrupt",
    async (key) => {
      const catalogue = await loadEquipment();
      const allow: SaveAllowLists = {
        ...ALLOW,
        ...equipmentAllowLists(catalogue),
      };
      expect(parseSave(JSON.stringify(validV6()), allow).ok).toBe(true);
      expect(
        parseSave(JSON.stringify(validV6({ equipment: [key] })), allow),
      ).toEqual({ ok: false, reason: "corrupt" });
      expect(
        parseSave(JSON.stringify(validV6({ damagedEquipment: [key] })), allow),
      ).toEqual({ ok: false, reason: "corrupt" });
    },
  );
});

/** Read a checked-in golden from tests/golden/save. */
function readGolden(name: string): string {
  return readFileSync(
    new URL(`../golden/save/${name}`, import.meta.url),
    "utf8",
  );
}

/**
 * The commodity keys the golden market snapshots carry (Alien Items included),
 * and the equipment the golden blobs mention: the golden files are validated
 * with the same reader the app uses, not a loosened one.
 */
const GOLDEN_ALLOW: SaveAllowLists = {
  damageableEquipment: new Set(DAMAGEABLE_EQUIPMENT_KEYS),
  equipment: new Set([
    "EQ_CARGO_BAY",
    "EQ_DOCK_COMP",
    "EQ_FUEL",
    "EQ_MISSILE",
    "EQ_MISSILE_REMOVAL",
    "EQ_PASSENGER_BERTH",
    "EQ_PASSENGER_BERTH_REMOVAL",
  ]),
  systems: new Set(["g0-s7", "g0-s1"]),
  stations: new Set(["coriolis-station"]),
  commodities: new Map([
    ["food", "t"],
    ["gold", "kg"],
    ["gem_stones", "g"],
  ]),
  marketGoods: new Set([
    "food",
    "textiles",
    "radioactives",
    "slaves",
    "liquor_wines",
    "luxuries",
    "narcotics",
    "computers",
    "machinery",
    "alloys",
    "firearms",
    "furs",
    "minerals",
    "gold",
    "platinum",
    "gem_stones",
    "alien_items",
  ]),
};

const STOCK_MOUNTS = {
  fore: "EQ_WEAPON_PULSE_LASER",
  aft: "EQ_WEAPON_NONE",
  port: "EQ_WEAPON_NONE",
  starboard: "EQ_WEAPON_NONE",
} as const;

/** The directory of the checked-in historical saves, read and never edited. */
const GOLDEN_DIR = new URL("../golden/save/", import.meta.url);

/** Every checked-in golden with the `version` it carries. */
function goldens(): ReadonlyArray<{
  readonly name: string;
  readonly version: number;
}> {
  return readdirSync(GOLDEN_DIR)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const parsed = JSON.parse(readGolden(name)) as Record<string, unknown>;
      const version = parsed["version"];
      if (typeof version !== "number") {
        throw new Error(`golden ${name} has no numeric version`);
      }
      return { name, version };
    });
}

// The eleven goldens are REGRESSION snapshots of real saves (the v1 shapes of
// Phases 4 and 5, the captured v2 writer blob, and the v2 to v4 steps generated
// once while the chain existed). They are read, never regenerated: with the
// chain gone they are the rejection fixtures, and each blob stays byte for byte
// what an older release wrote.
describe("every historical save older than SAVE_VERSION is corrupt (D-11)", () => {
  const all = goldens();

  it("reads every golden, none is newer than the current version, and at least one is older (not vacuous)", () => {
    expect(all.length).toBe(11);
    expect(all.every((golden) => golden.version <= SAVE_VERSION)).toBe(true);
    expect(
      all.filter((golden) => golden.version < SAVE_VERSION).length,
    ).toBeGreaterThanOrEqual(1);
  });

  for (const golden of all) {
    const older = golden.version < SAVE_VERSION;
    it(`${golden.name} (version ${String(golden.version)}) is ${older ? "corrupt, never unreadable" : "accepted"}`, () => {
      const result = parseSave(readGolden(golden.name), GOLDEN_ALLOW);
      if (older) {
        expect(result).toEqual({ ok: false, reason: "corrupt" });
      } else {
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.save).toStrictEqual(JSON.parse(readGolden(golden.name)));
      }
    });
  }
});

/** A valid docked v6 blob as a plain record, for the edge tables. */
function validV6(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    version: SAVE_VERSION,
    mode: "docked",
    clockSeconds: CLOCK_START + 600,
    credits: 1000,
    equipment: [],
    damagedEquipment: [],
    system: { id: "g0-s7" },
    station: { key: "coriolis-station" },
    marketSeed: 3545325333,
    epoch: 0,
    nextEntityId: 101,
    laserMounts: { ...STOCK_MOUNTS },
    legalStatus: 0,
    kills: 0,
    pods: [],
    ...overrides,
  };
}

function parseOf(value: Record<string, unknown>) {
  return parseSave(JSON.stringify(value), ALLOW);
}

describe("v6 refusals (T-13-10, T-13-11): a forged mount is corrupt", () => {
  it("the control blob is accepted", () => {
    const result = parseOf(validV6());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.save.laserMounts).toStrictEqual(STOCK_MOUNTS);
  });

  it.each([
    "EQ_WEAPON_PULSE_LASER",
    "EQ_WEAPON_BEAM_LASER",
    "EQ_WEAPON_MINING_LASER",
    "EQ_WEAPON_MILITARY_LASER",
    "EQ_WEAPON_NONE",
  ])("%s is a valid mount on every facing", (key) => {
    const result = parseOf(
      validV6({
        laserMounts: { fore: key, aft: key, port: key, starboard: key },
      }),
    );
    expect(result.ok).toBe(true);
  });

  const corruptMounts: ReadonlyArray<readonly [string, unknown]> = [
    ["an unknown mount string", { ...STOCK_MOUNTS, aft: "EQ_WEAPON_PLASMA" }],
    [
      "the Thargoid laser, which no player mount may hold",
      { ...STOCK_MOUNTS, port: "EQ_WEAPON_THARGOID_LASER" },
    ],
    ["a lowercase mount", { ...STOCK_MOUNTS, fore: "eq_weapon_pulse_laser" }],
    ["a number as a mount", { ...STOCK_MOUNTS, fore: 1 }],
    ["a null mount", { ...STOCK_MOUNTS, starboard: null }],
    ["an empty string mount", { ...STOCK_MOUNTS, fore: "" }],
    [
      "a missing facing",
      {
        fore: STOCK_MOUNTS.fore,
        aft: "EQ_WEAPON_NONE",
        port: "EQ_WEAPON_NONE",
      },
    ],
    ["an extra facing key", { ...STOCK_MOUNTS, top: "EQ_WEAPON_NONE" }],
    ["an array", ["EQ_WEAPON_PULSE_LASER"]],
    ["a string", "EQ_WEAPON_PULSE_LASER"],
    ["null", null],
    ["an empty object", {}],
  ];

  it.each(corruptMounts)("%s is corrupt", (_name, laserMounts) => {
    expect(parseOf(validV6({ laserMounts }))).toEqual({
      ok: false,
      reason: "corrupt",
    });
  });

  it("a v6 blob without laserMounts is corrupt", () => {
    const blob = validV6();
    delete blob.laserMounts;
    expect(parseOf(blob)).toEqual({ ok: false, reason: "corrupt" });
  });

  it("a blob that carries every current field under an older version is corrupt (no silent re-labelling)", () => {
    for (const version of [3, SAVE_VERSION - 1]) {
      expect(parseOf(validV6({ version }))).toEqual({
        ok: false,
        reason: "corrupt",
      });
    }
  });

  it("the boundary: the previous version is corrupt, SAVE_VERSION parses, SAVE_VERSION + 1 is future-version", () => {
    expect(parseOf(validV6({ version: SAVE_VERSION - 1 }))).toEqual({
      ok: false,
      reason: "corrupt",
    });
    expect(parseOf(validV6({ version: SAVE_VERSION })).ok).toBe(true);
    expect(parseOf(validV6({ version: SAVE_VERSION + 1 }))).toEqual({
      ok: false,
      reason: "future-version",
    });
  });

  it.each([
    "EQ_WEAPON_PULSE_LASER",
    "EQ_WEAPON_BEAM_LASER",
    "EQ_WEAPON_MINING_LASER",
    "EQ_WEAPON_MILITARY_LASER",
    "EQ_WEAPON_NONE",
    "EQ_WEAPON_THARGOID_LASER",
  ])(
    "%s inside equipment is double encoding: corrupt on read, refused on write, even when allow-listed",
    (key) => {
      // The key is on the allow-list on purpose: only FORBIDDEN_EQUIPMENT
      // refuses it, so a catalogue that listed a laser would still be safe.
      const allow: SaveAllowLists = {
        ...ALLOW,
        equipment: new Set([...ALLOW.equipment, key]),
      };
      const blob = validV6({ equipment: [key] });
      expect(parseSave(JSON.stringify(blob), allow)).toEqual({
        ok: false,
        reason: "corrupt",
      });
      expect(isEncodedSaveValid(JSON.stringify(blob), allow)).toBe(false);
    },
  );

  it("the writer gate refuses a mount the schema forbids, whatever the caller passed", () => {
    const forged = {
      ...baseInputs(),
      laserMounts: {
        ...STOCK_MOUNTS,
        aft: "EQ_WEAPON_PLASMA",
      } as unknown as LaserMounts,
    };
    expect(isEncodedSaveValid(encodeSave(forged), ALLOW)).toBe(false);
  });
});

function baseInputs(overrides: Partial<SaveInputs> = {}): SaveInputs {
  return {
    clockSeconds: CLOCK_START + 600,
    credits: 1000,
    equipment: [],
    damagedEquipment: [],
    cargo: [],
    fuel: 70,
    missiles: 3,
    passengerBerths: 0,
    mode: "docked",
    marketSeed: LAVE_SEED,
    systemId: "g0-s7",
    stationKey: "coriolis-station",
    epoch: 0,
    nextEntityId: 101,
    laserMounts: DEFAULT_LASER_MOUNTS,
    legalStatus: 0,
    kills: 0,
    pods: [],
    ...overrides,
  };
}

describe("classification: future versions stay inert", () => {
  it("the next version is future-version and is never classified as corrupt", () => {
    expect(parseOf(validV6({ version: SAVE_VERSION + 1 }))).toEqual({
      ok: false,
      reason: "future-version",
    });
  });

  it("an oversized next-version blob is future-version and JSON.parse never runs", () => {
    const oversized = `${JSON.stringify(validV6({ version: SAVE_VERSION + 1 }))}${" ".repeat(MAX_SAVE_CHARS)}`;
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

  it("a v6 blob with a forged mount is corrupt, the one reason that is backed up", () => {
    expect(
      parseOf(validV6({ laserMounts: { ...STOCK_MOUNTS, aft: "x" } })),
    ).toEqual({ ok: false, reason: "corrupt" });
  });
});

/**
 * The worst-case v6 save: every field at its bound, every string made only of
 * code units that JSON.stringify escapes to six characters (U+0000 to U+0007,
 * U+000B, U+000E to U+001F; U+0008, U+0009, U+000A, U+000C and U+000D escape to
 * two and are excluded), and four military lasers, the longest mount key.
 */
const SIX_CHAR_UNITS: readonly string[] = [
  ...Array.from({ length: 8 }, (_, index) => String.fromCharCode(index)),
  String.fromCharCode(0x0b),
  ...Array.from({ length: 18 }, (_, index) =>
    String.fromCharCode(0x0e + index),
  ),
];

function worstKey(index: number, length: number): string {
  let key = "";
  for (let at = 0; at < length; at += 1) {
    key += SIX_CHAR_UNITS[(index + at) % SIX_CHAR_UNITS.length] ?? "";
  }
  return key;
}

const WORST_CASE_INPUTS: SaveInputs = {
  clockSeconds: CLOCK_START + MAX_SAVE_CLOCK_DELTA,
  credits: MAX_SAVE_CREDITS,
  equipment: Array.from({ length: MAX_SAVE_EQUIPMENT }, (_, index) =>
    worstKey(index, MAX_SAVE_EQUIPMENT_KEY_CHARS),
  ),
  damagedEquipment: Array.from(
    { length: MAX_SAVE_DAMAGED_EQUIPMENT },
    (_, index) => worstKey(index + 1, MAX_SAVE_EQUIPMENT_KEY_CHARS),
  ),
  cargo: Array.from({ length: MAX_SAVE_CARGO_ENTRIES }, (_, index) => ({
    key: worstKey(index + 3, MAX_SAVE_EQUIPMENT_KEY_CHARS),
    quantity: MAX_SAVE_CARGO_QUANTITY,
  })),
  fuel: MAX_SAVE_FUEL,
  missiles: MAX_SAVE_MISSILES,
  passengerBerths: MAX_SAVE_BERTHS,
  mode: "inFlight",
  targetSystem: worstKey(5, MAX_SAVE_SYSTEM_ID_CHARS),
  market: {
    systemId: worstKey(7, MAX_SAVE_SYSTEM_ID_CHARS),
    seed: 0xffffffff,
    goods: Array.from({ length: MAX_SAVE_MARKET_GOODS }, (_, index) => ({
      key: worstKey(index + 9, MAX_SAVE_EQUIPMENT_KEY_CHARS),
      price: MAX_SAVE_CREDITS,
      stock: MARKET_LIMIT,
    })),
  },
  flight: {
    position: [-999999999.9999999, -999999999.9999999, -999999999.9999999],
    orientation: [
      -0.4999999999999999, -0.4999999999999999, -0.4999999999999999,
      -0.4999999999999999,
    ],
    speed: 999999.9999999999,
    pitchRate: -9.999999999999998,
    rollRate: -9.999999999999998,
    torus: false,
  },
  systemId: worstKey(11, MAX_SAVE_SYSTEM_ID_CHARS),
  stationKey: worstKey(13, MAX_SAVE_STATION_KEY_CHARS),
  epoch: MAX_SAVE_EPOCH,
  nextEntityId: MAX_SAVE_NEXT_ENTITY_ID,
  laserMounts: {
    fore: "EQ_WEAPON_MILITARY_LASER",
    aft: "EQ_WEAPON_MILITARY_LASER",
    port: "EQ_WEAPON_MILITARY_LASER",
    starboard: "EQ_WEAPON_MILITARY_LASER",
  },
  legalStatus: MAX_BOUNTY,
  kills: MAX_KILL_TALLY,
  // The pod key alphabet (`COMMODITY_KEY_PATTERN`) has no escaped character,
  // so the longest key is the worst case.
  pods: Array.from({ length: MAX_SAVE_PODS }, () => ({
    commodity: "z".repeat(MAX_COMMODITY_KEY_LENGTH),
    amount: MAX_POD_AMOUNT,
  })),
};

const WORST_CASE_ENCODED = encodeSave(WORST_CASE_INPUTS);

describe("worst-case v6 save", () => {
  it(`the schema bound (not a save that parses: the combined 64-key rule rejects 64 plus 16 keys) encodes under MAX_SAVE_CHARS (measured ${String(WORST_CASE_ENCODED.length)} characters), is schema-valid, and is not vacuous`, () => {
    expect(WORST_CASE_ENCODED.length).toBeLessThan(MAX_SAVE_CHARS);
    // The v6 figure the limit is sized against (50,274 at plan 24-01, 46,796
    // at v5): the limit keeps at least the v5 headroom of 28.6%.
    expect(WORST_CASE_ENCODED.length).toBeGreaterThanOrEqual(50_000);
    expect(
      (MAX_SAVE_CHARS - WORST_CASE_ENCODED.length) / MAX_SAVE_CHARS,
    ).toBeGreaterThanOrEqual((65_536 - 46_796) / 65_536);
    expect(SaveV6Schema.safeParse(JSON.parse(WORST_CASE_ENCODED)).success).toBe(
      true,
    );
    const parsed = JSON.parse(WORST_CASE_ENCODED) as Record<string, unknown>;
    expect((parsed["equipment"] as unknown[]).length).toBe(MAX_SAVE_EQUIPMENT);
    expect((parsed["damagedEquipment"] as unknown[]).length).toBe(
      MAX_SAVE_DAMAGED_EQUIPMENT,
    );
    // The four mount keys are part of what was measured.
    expect(
      (WORST_CASE_ENCODED.match(/EQ_WEAPON_MILITARY_LASER/gu) ?? []).length,
    ).toBe(4);
  });

  it("the combined 64-key rule rejects the schema bound: 64 plus 16 keys is not a save", () => {
    const allow: SaveAllowLists = {
      ...ALLOW,
      equipment: new Set(WORST_CASE_INPUTS.equipment),
      damageableEquipment: new Set(WORST_CASE_INPUTS.damagedEquipment),
    };
    expect(isEncodedSaveValid(WORST_CASE_ENCODED, allow)).toBe(false);
  });

  it("one key more than the damaged bound is refused by the schema", () => {
    const over = encodeSave({
      ...WORST_CASE_INPUTS,
      damagedEquipment: [
        ...WORST_CASE_INPUTS.damagedEquipment,
        worstKey(40, MAX_SAVE_EQUIPMENT_KEY_CHARS),
      ],
    });
    expect(SaveV6Schema.safeParse(JSON.parse(over)).success).toBe(false);
  });
});

/**
 * The two future-version checks of the v4 build's parser, transcribed verbatim
 * from the pre-Phase-19 `src/persistence/save.ts` with SAVE_VERSION 4: the
 * bounded 256-character sniff for an oversized blob and the post-parse
 * `typeof version === "number" && version > 4` check. The earlier suites applied
 * the same transcription to the v2 and v3 builds; only the constant differs.
 */
function olderBuildIsFuture(raw: string): boolean {
  const SAVE_VERSION_V4 = 4;
  const MAX_VERSION_SNIFF_CHARS = 256;
  const VERSION_SNIFF = /"version"\s*:\s*(\d{1,16})/;
  if (raw.length > 65_536) {
    const match = VERSION_SNIFF.exec(raw.slice(0, MAX_VERSION_SNIFF_CHARS));
    if (match === null) return false;
    const value = Number(match[1]);
    const version = Number.isSafeInteger(value) ? value : null;
    return version !== null && version > SAVE_VERSION_V4;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return false;
  }
  if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
    const version = (parsed as Record<string, unknown>)["version"];
    return typeof version === "number" && version > SAVE_VERSION_V4;
  }
  return false;
}

describe("older builds keep a v6 save inert", () => {
  const docked = encodeSave(baseInputs());
  const inFlight = encodeSave(WORST_CASE_INPUTS);
  const paddedWorst = `${WORST_CASE_ENCODED}${" ".repeat(MAX_SAVE_CHARS)}`;

  it.each([
    ["docked", docked],
    ["worst-case in flight", inFlight],
    ["worst case padded beyond MAX_SAVE_CHARS", paddedWorst],
  ])("the v4 build classifies a %s blob as future-version", (_name, raw) => {
    expect(raw.startsWith(`{"version":${String(SAVE_VERSION)},`)).toBe(true);
    expect(olderBuildIsFuture(raw)).toBe(true);
  });

  it("the frozen classifier does not call a v4 blob future (it is not vacuous)", () => {
    expect(
      olderBuildIsFuture(JSON.stringify({ ...validV6(), version: 4 })),
    ).toBe(false);
    expect(olderBuildIsFuture("not json")).toBe(false);
  });

  it("this build reads the padded worst case as unreadable, never corrupt", () => {
    expect(parseSave(paddedWorst, ALLOW)).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });
});

describe("the damaged-equipment list (SAVE-09)", () => {
  const allow: SaveAllowLists = {
    ...ALLOW,
    equipment: new Set([...ALLOW.equipment, "EQ_CARGO_BAY", "EQ_ECM"]),
    damageableEquipment: new Set([
      ...ALLOW.damageableEquipment,
      "EQ_CARGO_BAY",
    ]),
  };
  const parseWith = (value: Record<string, unknown>) =>
    parseSave(JSON.stringify(value), allow);

  it("a v6 blob without damagedEquipment is corrupt", () => {
    const blob = validV6();
    delete blob.damagedEquipment;
    expect(parseWith(blob)).toEqual({ ok: false, reason: "corrupt" });
  });

  it("the empty list (a new game) and a single damaged key round-trip", () => {
    for (const damagedEquipment of [[], ["EQ_DOCK_COMP"]]) {
      const encoded = encodeSave({ ...baseInputs(), damagedEquipment });
      const parsed = parseSave(encoded, allow);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.save.damagedEquipment).toEqual(damagedEquipment);
      expect(profileFromSave(parsed.save).damagedEquipment).toEqual(
        damagedEquipment,
      );
    }
  });

  it("the damage order survives encode, parse and restore (never re-sorted)", () => {
    const damagedEquipment = ["EQ_DOCK_COMP", "EQ_ADVANCED_COMPASS"];
    const encoded = encodeSave({ ...baseInputs(), damagedEquipment });
    expect(encoded).toContain(
      '"damagedEquipment":["EQ_DOCK_COMP","EQ_ADVANCED_COMPASS"]',
    );
    const parsed = parseSave(encoded, allow);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(profileFromSave(parsed.save).damagedEquipment).toEqual(
      damagedEquipment,
    );
    const reversed = encodeSave({
      ...baseInputs(),
      damagedEquipment: [...damagedEquipment].reverse(),
    });
    expect(reversed).not.toBe(encoded);
  });

  const refusals: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    ["an unknown key", { damagedEquipment: ["EQ_UNKNOWN"] }],
    ["a _DAMAGED key", { damagedEquipment: ["EQ_DOCK_COMP_DAMAGED"] }],
    [
      "a key outside the damageable set (EQ_ECM)",
      { damagedEquipment: ["EQ_ECM"] },
    ],
    ["a laser key", { damagedEquipment: ["EQ_WEAPON_PULSE_LASER"] }],
    ["a duplicate", { damagedEquipment: ["EQ_DOCK_COMP", "EQ_DOCK_COMP"] }],
    [
      "a key that is also installed",
      { equipment: ["EQ_DOCK_COMP"], damagedEquipment: ["EQ_DOCK_COMP"] },
    ],
    ["an empty string", { damagedEquipment: [""] }],
    ["a key over 64 characters", { damagedEquipment: ["E".repeat(65)] }],
    ["a non-array", { damagedEquipment: "EQ_DOCK_COMP" }],
    ["a non-string entry", { damagedEquipment: [1] }],
    [
      "more than 16 keys",
      {
        damagedEquipment: Array.from(
          { length: MAX_SAVE_DAMAGED_EQUIPMENT + 1 },
          (_, index) => `EQ_${String(index)}`,
        ),
      },
    ],
  ];

  it.each(refusals)("%s is corrupt", (_name, overrides) => {
    expect(parseWith(validV6(overrides))).toEqual({
      ok: false,
      reason: "corrupt",
    });
  });

  it("a forbidden key in the damaged list is corrupt even when allow-listed as damageable", () => {
    const forged: SaveAllowLists = {
      ...allow,
      damageableEquipment: new Set([...allow.damageableEquipment, "EQ_FUEL"]),
    };
    expect(
      parseSave(
        JSON.stringify(validV6({ damagedEquipment: ["EQ_FUEL"] })),
        forged,
      ),
    ).toEqual({ ok: false, reason: "corrupt" });
  });

  it("the combined bound: 64 keys in total pass, 65 are corrupt (reader and writer)", () => {
    const keys = Array.from(
      { length: 65 },
      (_, index) => `EQ_K${String(index)}`,
    );
    const wide: SaveAllowLists = {
      ...allow,
      equipment: new Set(keys),
      damageableEquipment: new Set(keys),
    };
    const at = (total: number): Record<string, unknown> =>
      validV6({
        equipment: keys.slice(0, total - 4),
        damagedEquipment: keys.slice(total - 4, total),
      });
    expect(parseSave(JSON.stringify(at(MAX_SAVE_EQUIPMENT)), wide).ok).toBe(
      true,
    );
    expect(parseSave(JSON.stringify(at(MAX_SAVE_EQUIPMENT + 1)), wide)).toEqual(
      { ok: false, reason: "corrupt" },
    );
    expect(
      isEncodedSaveValid(JSON.stringify(at(MAX_SAVE_EQUIPMENT)), wide),
    ).toBe(true);
    expect(
      isEncodedSaveValid(JSON.stringify(at(MAX_SAVE_EQUIPMENT + 1)), wide),
    ).toBe(false);
  });

  it("the writer gate refuses a damaged key the reader would refuse", () => {
    for (const key of ["EQ_ECM", "EQ_UNKNOWN"]) {
      expect(
        isEncodedSaveValid(
          encodeSave({ ...baseInputs(), damagedEquipment: [key] }),
          allow,
        ),
      ).toBe(false);
    }
    expect(
      isEncodedSaveValid(
        encodeSave({ ...baseInputs(), damagedEquipment: ["EQ_DOCK_COMP"] }),
        allow,
      ),
    ).toBe(true);
  });
});

/**
 * The damaged-list contract at every boundary (SAVE-09, D-11, D-03).
 *
 * Every forged case runs the same bytes through the reader (`parseSave`, which
 * must say `corrupt`) and the writer gate (`isEncodedSaveValid`, which must say
 * no), so a forged snapshot never replaces a good blob. The lists are the
 * production `equipmentAllowLists` over the compiled catalogue, except in the
 * bound cases, which swap in synthetic keys (the production damageable set has
 * four keys, so the bound of 16 is headroom).
 */
describe("the damaged-list contract (SAVE-09, D-11)", () => {
  let production: SaveAllowLists;
  beforeAll(async () => {
    production = {
      ...ALLOW,
      ...equipmentAllowLists(await loadEquipment()),
    };
  });

  /** The same bytes are corrupt on read and refused on write. */
  function expectRefused(
    blob: Record<string, unknown>,
    allow: SaveAllowLists = production,
  ): void {
    const raw = JSON.stringify(blob);
    expect(parseSave(raw, allow)).toEqual({ ok: false, reason: "corrupt" });
    expect(isEncodedSaveValid(raw, allow)).toBe(false);
  }

  /** The same bytes are read and written. */
  function expectAccepted(
    blob: Record<string, unknown>,
    allow: SaveAllowLists = production,
  ): void {
    const raw = JSON.stringify(blob);
    expect(parseSave(raw, allow).ok).toBe(true);
    expect(isEncodedSaveValid(raw, allow)).toBe(true);
  }

  const synthetic = (prefix: string, count: number): string[] =>
    Array.from({ length: count }, (_, index) => `${prefix}${String(index)}`);

  it("the controls are accepted under the production lists (so no refusal below is vacuous)", () => {
    expectAccepted(validV6());
    expectAccepted(validV6({ damagedEquipment: ["EQ_DOCK_COMP"] }));
    expectAccepted(
      validV6({
        equipment: ["EQ_CARGO_BAY"],
        damagedEquipment: ["EQ_DOCK_COMP", "EQ_GAL_DRIVE"],
      }),
    );
  });

  it("the D-03 rows are real: EQ_ECM and EQ_WEAPON_PULSE_LASER are catalogue keys with damageProbability above 0 outside the damageable set", async () => {
    const items = await loadEquipment();
    for (const key of ["EQ_ECM", "EQ_WEAPON_PULSE_LASER"]) {
      const item = items.find((entry) => entry.key === key);
      expect(item?.damageProbability).toBeGreaterThan(0);
      expect(
        (DAMAGEABLE_EQUIPMENT_KEYS as readonly string[]).includes(key),
      ).toBe(false);
      expect(production.damageableEquipment.has(key)).toBe(false);
      expect(production.equipment.has(key)).toBe(false);
    }
  });

  describe("a forged damagedEquipment is corrupt on read and refused on write", () => {
    const forged: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
      [
        "17 keys",
        {
          damagedEquipment: synthetic(
            "EQ_FORGED_",
            MAX_SAVE_DAMAGED_EQUIPMENT + 1,
          ),
        },
      ],
      [
        "a key in both equipment and damagedEquipment",
        { equipment: ["EQ_DOCK_COMP"], damagedEquipment: ["EQ_DOCK_COMP"] },
      ],
      [
        "a key twice in damagedEquipment",
        { damagedEquipment: ["EQ_DOCK_COMP", "EQ_DOCK_COMP"] },
      ],
      [
        "EQ_DOCK_COMP_DAMAGED in damagedEquipment",
        { damagedEquipment: ["EQ_DOCK_COMP_DAMAGED"] },
      ],
      [
        "EQ_DOCK_COMP_DAMAGED in equipment",
        { equipment: ["EQ_DOCK_COMP_DAMAGED"] },
      ],
      [
        "a non-damageable catalogue key (EQ_CARGO_BAY) in damagedEquipment",
        { damagedEquipment: ["EQ_CARGO_BAY"] },
      ],
      ["EQ_ECM in damagedEquipment (D-03)", { damagedEquipment: ["EQ_ECM"] }],
      ["EQ_ECM in equipment (D-03)", { equipment: ["EQ_ECM"] }],
      [
        "EQ_WEAPON_PULSE_LASER in damagedEquipment (D-03)",
        { damagedEquipment: ["EQ_WEAPON_PULSE_LASER"] },
      ],
      [
        "EQ_WEAPON_PULSE_LASER in equipment (D-03)",
        { equipment: ["EQ_WEAPON_PULSE_LASER"] },
      ],
      ["an unknown key", { damagedEquipment: ["EQ_UNKNOWN"] }],
      ["an empty string", { damagedEquipment: [""] }],
      ["a 65-character key", { damagedEquipment: ["E".repeat(65)] }],
      ["a non-string entry", { damagedEquipment: [1] }],
      ["null", { damagedEquipment: null }],
      ["a string instead of an array", { damagedEquipment: "EQ_DOCK_COMP" }],
      ["an object instead of an array", { damagedEquipment: {} }],
    ];

    it.each(forged)("%s", (_name, overrides) => {
      expectRefused(validV6(overrides));
    });

    it("damagedEquipment missing", () => {
      const blob = validV6();
      delete blob.damagedEquipment;
      expectRefused(blob);
    });
  });

  describe("the bounds, over synthetic lists", () => {
    const damageKeys = synthetic("EQ_SYNTH_D", MAX_SAVE_DAMAGED_EQUIPMENT + 1);
    const equipmentKeys = synthetic("EQ_SYNTH_E", MAX_SAVE_EQUIPMENT + 1);
    const wide = (): SaveAllowLists => ({
      ...production,
      equipment: new Set(equipmentKeys),
      damageableEquipment: new Set(damageKeys),
    });

    it("16 distinct damaged keys are accepted and 17 are corrupt (the schema bound)", () => {
      expect(damageKeys).toHaveLength(17);
      expectAccepted(
        validV6({
          damagedEquipment: damageKeys.slice(0, MAX_SAVE_DAMAGED_EQUIPMENT),
        }),
        wide(),
      );
      expectRefused(validV6({ damagedEquipment: damageKeys }), wide());
    });

    it("equipment plus damagedEquipment of 64 is valid and 65 is corrupt", () => {
      const at = (total: number): Record<string, unknown> =>
        validV6({
          equipment: equipmentKeys.slice(0, total - MAX_SAVE_DAMAGED_EQUIPMENT),
          damagedEquipment: damageKeys.slice(0, MAX_SAVE_DAMAGED_EQUIPMENT),
        });
      expectAccepted(at(MAX_SAVE_EQUIPMENT), wide());
      expectRefused(at(MAX_SAVE_EQUIPMENT + 1), wide());
    });

    it("a blob of exactly MAX_SAVE_CHARS characters is parsed and one more character is unreadable", () => {
      const base = JSON.stringify(validV6());
      expect(base.length).toBeLessThan(MAX_SAVE_CHARS);
      // JSON.parse tolerates trailing whitespace, so the padded blob is the
      // same save at exactly the cap.
      const exact = `${base}${" ".repeat(MAX_SAVE_CHARS - base.length)}`;
      expect(exact.length).toBe(MAX_SAVE_CHARS);
      const at = parseSave(exact, production);
      expect(at.ok).toBe(true);
      if (at.ok) expect(at.save.damagedEquipment).toEqual([]);
      expect(isEncodedSaveValid(exact, production)).toBe(true);

      const over = `${exact} `;
      expect(over.length).toBe(MAX_SAVE_CHARS + 1);
      expect(parseSave(over, production)).toEqual({
        ok: false,
        reason: "unreadable",
      });
      expect(isEncodedSaveValid(over, production)).toBe(false);
    });
  });

  describe("the version boundary", () => {
    it.each([0, -1, 1, 2, 3, 4, 4.5, 5])(
      "version %s is corrupt on read and refused on write",
      (version) => {
        expectRefused(validV6({ version }));
        expectRefused(validV6({ version, damagedEquipment: ["EQ_DOCK_COMP"] }));
      },
    );

    it("the current version is read and written, and the next one is future-version", () => {
      expectAccepted(validV6({ version: SAVE_VERSION }));
      const future = JSON.stringify(validV6({ version: SAVE_VERSION + 1 }));
      expect(parseSave(future, production)).toEqual({
        ok: false,
        reason: "future-version",
      });
      expect(isEncodedSaveValid(future, production)).toBe(false);
    });

    it("a current-version blob relabelled as version 4 is corrupt, and a v6 blob with an extra key is corrupt", () => {
      expectRefused({ ...validV6(), version: 4 });
      expectRefused(validV6({ unexpected: true }));
    });

    it("every checked-in save older than SAVE_VERSION stays corrupt under the production lists", () => {
      const older = goldens().filter((golden) => golden.version < SAVE_VERSION);
      expect(older.length).toBeGreaterThan(0);
      for (const golden of older) {
        const raw = readGolden(golden.name);
        expect(parseSave(raw, production)).toEqual({
          ok: false,
          reason: "corrupt",
        });
        expect(isEncodedSaveValid(raw, production)).toBe(false);
      }
    });
  });

  describe("durability at the existing triggers (D-11, Pitfall 13)", () => {
    const installed: PlayerProfile = {
      ...newProfile(),
      equipment: ["EQ_DOCK_COMP"],
    };

    it("the profile before the damage carries the key as installed (non-vacuous)", () => {
      const inputs = snapshot(installed);
      expect(inputs.equipment).toEqual(["EQ_DOCK_COMP"]);
      expect(inputs.damagedEquipment).toEqual([]);
    });

    it("the next docked snapshot after applyEquipmentDamaged carries the damaged key, and the bytes round-trip", () => {
      const damaged = applyEquipmentDamaged(installed, "EQ_DOCK_COMP");
      expect(damaged).not.toBe(installed);
      const inputs = snapshot(damaged);
      expect(inputs.mode).toBe("docked");
      expect(inputs.equipment).toEqual([]);
      expect(inputs.damagedEquipment).toEqual(["EQ_DOCK_COMP"]);

      const encoded = encodeSave(inputs);
      expect(isEncodedSaveValid(encoded, production)).toBe(true);
      const parsed = parseSave(encoded, production);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(profileFromSave(parsed.save).damagedEquipment).toEqual([
        "EQ_DOCK_COMP",
      ]);
      expect(encodeSave(snapshot(profileFromSave(parsed.save)))).toBe(encoded);
    });

    it("the in-flight snapshot a hyperspace-arrival autosave writes carries the damaged key too", () => {
      const state = initFlightState(lave.layout);
      state.mode = "inFlight";
      const damaged = applyEquipmentDamaged(installed, "EQ_DOCK_COMP");
      const inputs = snapshotForSave(
        state,
        damaged,
        lave.system,
        { key: "coriolis-station" },
        laveMarket,
        catalogue,
        { epoch: 0, anchorNextEntityId: undefined },
        createPlayerCombatState(),
        "g0-s1",
      );
      expect(inputs.mode).toBe("inFlight");
      expect(inputs.damagedEquipment).toEqual(["EQ_DOCK_COMP"]);
      expect(inputs.equipment).toEqual([]);

      const encoded = encodeSave(inputs);
      expect(isEncodedSaveValid(encoded, production)).toBe(true);
      const parsed = parseSave(encoded, production);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.save.mode).toBe("inFlight");
      expect(parsed.save.damagedEquipment).toEqual(["EQ_DOCK_COMP"]);
    });

    it("the damage step only edits the profile: a refused key leaves the same profile", () => {
      expect(applyEquipmentDamaged(installed, "EQ_ECM")).toBe(installed);
      expect(applyEquipmentDamaged(newProfile(), "EQ_DOCK_COMP")).toEqual(
        newProfile(),
      );
    });
  });
});
