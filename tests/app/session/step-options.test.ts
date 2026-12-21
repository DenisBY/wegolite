// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The player's internal-damage facts and their place in the step options
 * (Phase 19, plan 19-11, CBT-08, D-01, D-03).
 *
 * Node only, with the real compiled catalogues: `internalDamageFactsFor` is pure
 * and the roll's damageable set must be the one the F3 repair door repairs.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  buildStepOptions,
  internalDamageFactsFor,
} from "../../../src/app/session/step-options.js";
import type {
  AiStepContent,
  RepopulationStepContent,
  StepOptionsInput,
} from "../../../src/app/session/step-options.js";
import {
  debrisContentFrom,
  trafficContent,
} from "../../../src/app/session/traffic.js";
import { parseEquipment } from "../../../src/content/equipment.js";
import { DebrisCatalogueSchema } from "../../../src/content/schemas/ship-debris.js";
import type { NpcShip } from "../../../src/content/types.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../../src/sim/economy/market.js";
import { loadCargoPods } from "../../../src/sim/economy/cargo.js";
import { applyLedger } from "../../../src/sim/combat/ledger.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import { npcStepFactsFor } from "../../../src/sim/sim.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { createWorld } from "../../../src/sim/world/world.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import {
  consideredCount,
  internalDamageWork,
  rollInternalDamage,
} from "../../../src/sim/combat/internal-damage.js";
import type { InternalDamageFacts } from "../../../src/sim/combat/internal-damage.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  DAMAGEABLE_EQUIPMENT_KEYS,
  SINGLE_INSTANCE_KEYS,
} from "../../../src/sim/player/outfitting.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import { buildNeighbourhood } from "../../../src/sim/world/neighbourhood.js";
import {
  repopulatorRates,
  systemFactsFrom,
} from "../../../src/sim/world/population/plan.js";
import { commoditiesFixture } from "../../helpers/commodities.js";
import { committedCrewContent } from "../../helpers/crew-content.js";
import { galaxySystems } from "../../helpers/population-fixtures.js";
import { laveFixture } from "../../helpers/lave.js";
import { committedTrafficContent } from "../../helpers/tick-script.js";

const catalogue = parseEquipment(
  JSON.parse(
    readFileSync(
      new URL("../../../src/content/generated/equipment.json", import.meta.url),
      "utf8",
    ),
  ) as unknown,
);
const commodities = commoditiesFixture();
const lave = laveFixture();

/**
 * Every single-instance key a profile can hold in `equipment`, in
 * `SINGLE_INSTANCE_KEYS` iteration order (the six F3 keys plus the escape pod
 * and the heat shield, D-10, Phase 27).
 */
const SINGLE_INSTANCE_PROFILE_KEYS = [...SINGLE_INSTANCE_KEYS];

function holding(
  equipment: readonly string[],
  extra: { passengerBerths?: number; cargo?: Record<string, number> } = {},
) {
  return { ...newProfile(), equipment, ...extra };
}

describe("the player's law in the step facts (K5)", () => {
  it("should be the live combat state, so a later write is read", () => {
    // Arrange
    const combat = createPlayerCombatState();

    // Act
    const facts = npcStepFactsFor(undefined, combat);
    combat.standing.legalStatus = 12;
    combat.markedForFines = true;

    // Assert
    expect(facts.playerLaw?.standing.legalStatus).toBe(12);
    expect(facts.playerLaw?.markedForFines).toBe(true);
  });

  it("should be absent without a combat state", () => {
    expect(npcStepFactsFor(undefined, undefined)).toEqual({});
  });
});

/**
 * The stored hold after a launch (Phase 24, D-01): the launch moves the hold
 * into the combat state's pods (`loadCargoPods`, `PlayerEntity.m:410-418`) and
 * leaves the safe in the manifest; the facts carry only the capacity.
 */
describe("the stored hold after a launch (D-01)", () => {
  /** The combat state and profile a launch with `cargo` leaves. */
  function launchedWith(cargo: Record<string, number>) {
    const loaded = loadCargoPods(cargo, commodities);
    const combat = createPlayerCombatState();
    combat.hold = loaded.pods;
    combat.fwdShield = 0;
    combat.aftShield = 0;
    return { combat, profile: holding([], { cargo: { ...loaded.manifest } }) };
  }

  it("should show a pirate a hold of capacity 20 with 3 pods used after a launch with 3 t of Food", () => {
    // Arrange
    const { combat, profile } = launchedWith({ food: 3 });

    // Act
    const facts = npcStepFactsFor(
      {
        combat: {
          mounts: DEFAULT_LASER_MOUNTS,
          internalDamage: internalDamageFactsFor(profile, catalogue),
        },
      },
      combat,
    );

    // Assert
    expect(facts.playerHold).toEqual({ capacity: 20, held: 3 });
  });

  it("should never destroy the safe: 400 kg of gold in the manifest and no pod lose nothing to cargo damage", () => {
    // Arrange: 400 kg is within the 499 kg safe, so the launch makes no pod.
    const { combat, profile } = launchedWith({ gold: 400 });
    expect(combat.hold).toEqual([]);
    const facts = internalDamageFactsFor(profile, catalogue);
    /** One 64-point hit on `tick`; the number of pods it destroyed. */
    const lost = (
      tick: number,
      hold: { commodity: string; amount: number }[],
    ) => {
      const state = initFlightState(lave.layout);
      state.mode = "inFlight";
      state.position = vec(1e7, 0, 0);
      state.orientation = identity();
      state.tick = tick;
      combat.energy = 256;
      combat.hold = hold;
      const events: SimEvent[] = [];
      applyLedger(
        createWorld(1),
        true,
        state,
        combat,
        [
          {
            kind: "laser",
            target: PLAYER_ID,
            source: 9,
            amount: 64,
            sourcePosition: vec(1e7, 0, -2000),
          },
        ],
        events,
        facts,
      );
      return events.filter((event) => event.kind === "cargoDestroyed").length;
    };

    // Act
    let fromSafe = 0;
    let fromControlPod = 0;
    for (let tick = 0; tick < 2000; tick += 1) {
      fromSafe += lost(tick, []);
      fromControlPod += lost(tick, [{ commodity: "gold", amount: 1000 }]);
    }

    // Assert: the same dice destroy a held pod, never the safe.
    expect(fromSafe).toBe(0);
    expect(fromControlPod).toBeGreaterThan(0);
    expect({ ...profile.cargo }).toEqual({ gold: 400 });
  });
});

describe("internalDamageFactsFor", () => {
  it("lists the items in profile.equipment order with their compiled probability", () => {
    const facts = internalDamageFactsFor(
      holding(["EQ_DOCK_COMP", "EQ_CARGO_BAY", "EQ_GAL_DRIVE"]),
      catalogue,
    );
    expect(facts.items).toEqual([
      { key: "EQ_DOCK_COMP", damageProbability: 1 },
      { key: "EQ_CARGO_BAY", damageProbability: 0 },
      { key: "EQ_GAL_DRIVE", damageProbability: 1 },
    ]);
  });

  it("gives a key the catalogue lacks probability 0 and keeps zero-probability keys listed (they add no slot)", () => {
    const facts = internalDamageFactsFor(
      holding(["EQ_NOT_IN_THE_CATALOGUE", "EQ_CARGO_BAY"]),
      catalogue,
    );
    expect(facts.items).toEqual([
      { key: "EQ_NOT_IN_THE_CATALOGUE", damageProbability: 0 },
      { key: "EQ_CARGO_BAY", damageProbability: 0 },
    ]);
  });

  it("reports the hold's capacity, not its free space", () => {
    const capacity = (
      equipment: readonly string[],
      passengerBerths: number,
      cargo: Record<string, number> = {},
    ): number =>
      internalDamageFactsFor(
        holding(equipment, { passengerBerths, cargo }),
        catalogue,
      ).capacityPods;
    expect(capacity([], 0)).toBe(20);
    expect(capacity(["EQ_CARGO_BAY"], 0)).toBe(35);
    expect(capacity([], 1)).toBe(15);
    // A full hold does not change the capacity.
    expect(capacity([], 0, { gold: 2700 })).toBe(20);
  });

  it("carries no pods: the roll and the pirates read the stored hold alone (D-01)", () => {
    const facts = internalDamageFactsFor(
      holding([], { cargo: { gold: 2700, food: 3 } }),
      catalogue,
    );
    expect(Object.keys(facts).sort()).toEqual(["capacityPods", "items"]);
  });

  it("never mutates the profile or the catalogue", () => {
    const profile = holding(["EQ_DOCK_COMP"], { cargo: { gold: 2700 } });
    const profileBefore = JSON.stringify(profile);
    const catalogueBefore = JSON.stringify(catalogue);
    internalDamageFactsFor(profile, catalogue);
    expect(JSON.stringify(profile)).toBe(profileBefore);
    expect(JSON.stringify(catalogue)).toBe(catalogueBefore);
  });

  it("D-03: the items above probability 0 are exactly the keys the repair door repairs", () => {
    const facts = internalDamageFactsFor(
      holding(SINGLE_INSTANCE_PROFILE_KEYS),
      catalogue,
    );
    const damageable = facts.items
      .filter((item) => item.damageProbability > 0)
      .map((item) => item.key);
    // The profile order is EQ_CARGO_BAY, EQ_FUEL_SCOOPS, EQ_ESCAPE_POD,
    // EQ_DOCK_COMP, ..., EQ_HEAT_SHIELD.
    const expected = SINGLE_INSTANCE_PROFILE_KEYS.filter((key) =>
      (DAMAGEABLE_EQUIPMENT_KEYS as readonly string[]).includes(key),
    );
    expect(damageable).toEqual(expected);
    expect([...damageable].sort()).toEqual(
      [...DAMAGEABLE_EQUIPMENT_KEYS].sort(),
    );
  });

  it("CR-01: the compiled bay is no damageable slot, so bay + docking computer is one slot", () => {
    // Hand-derived from PlayerEntity.m:6099-6137: capacity 35, considered
    // (35 + 21) * 95 / 100 = 53. Gate draw 0 passes at amount 32. A die of 51
    // reverses to 53 - 52 = 1, and Oolite's damageableCounter is 1 (the bay's
    // canBeDamaged is NO), so 1 < 1 fails: no pick draw, nothing damaged.
    const roll = (equipment: readonly string[], die: number) => {
      const facts = internalDamageFactsFor(holding(equipment), catalogue);
      expect(facts.capacityPods).toBe(35);
      expect(consideredCount(facts.capacityPods)).toBe(53);
      const queue = [0, (die + 0.5) / 53, 0.5];
      let draws = 0;
      const events: SimEvent[] = [];
      rollInternalDamage(
        32,
        internalDamageWork(facts, []),
        () => {
          const value = queue[draws];
          if (value === undefined) throw new Error("draw queue exhausted");
          draws += 1;
          return value;
        },
        events,
      );
      return { draws, events };
    };
    expect(roll(["EQ_CARGO_BAY", "EQ_DOCK_COMP"], 51)).toEqual({
      draws: 2,
      events: [],
    });
    expect(roll(["EQ_CARGO_BAY", "EQ_DOCK_COMP"], 52)).toEqual({
      draws: 3,
      events: [{ kind: "equipmentDamaged", key: "EQ_DOCK_COMP" }],
    });
    // The bay alone: no slot, so even reversed 0 draws no pick.
    expect(roll(["EQ_CARGO_BAY"], 52)).toEqual({ draws: 2, events: [] });
  });
});

describe("buildStepOptions and the internal-damage facts", () => {
  const input: StepOptionsInput = {
    fuel: 70,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };

  it("leaves the key out of combat when no facts are given", () => {
    const options = buildStepOptions(input);
    expect(options.combat).not.toHaveProperty("internalDamage");
  });

  it("places the given facts under combat, by identity", () => {
    const facts: InternalDamageFacts = {
      items: [{ key: "EQ_DOCK_COMP", damageProbability: 1 }],
      capacityPods: 20,
    };
    const options = buildStepOptions({ ...input, internalDamage: facts });
    expect(options.combat?.internalDamage).toBe(facts);
  });
});

describe("buildStepOptions and the heat insulation (CBT-13)", () => {
  const input: StepOptionsInput = {
    fuel: 70,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };

  it("leaves the fact out of combat when the caller has none", () => {
    expect(buildStepOptions(input).combat).not.toHaveProperty("heatInsulation");
  });

  it("places the given insulation under combat", () => {
    expect(
      buildStepOptions({ ...input, heatInsulation: 2 }).combat?.heatInsulation,
    ).toBe(2);
    expect(
      buildStepOptions({ ...input, heatInsulation: 1 }).combat?.heatInsulation,
    ).toBe(1);
  });
});

describe("buildStepOptions and the escape pod (DEATH-09)", () => {
  const input: StepOptionsInput = {
    fuel: 70,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };

  it("leaves the pod status out when the caller has none", () => {
    expect(buildStepOptions(input)).not.toHaveProperty("escapePod");
  });

  it("passes the given pod status through to the step", () => {
    expect(buildStepOptions({ ...input, escapePod: "working" }).escapePod).toBe(
      "working",
    );
    expect(buildStepOptions({ ...input, escapePod: "damaged" }).escapePod).toBe(
      "damaged",
    );
    expect(buildStepOptions({ ...input, escapePod: "none" }).escapePod).toBe(
      "none",
    );
  });
});

describe("buildStepOptions and the sun skim (DEATH-05)", () => {
  const input: StepOptionsInput = {
    fuel: 12,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };

  it("should leave the fact out of combat when the caller has no scoop fact", () => {
    expect(buildStepOptions(input).combat).not.toHaveProperty("skim");
  });

  it.each([true, false])(
    "should carry the fuel, the tank of 70 tenths and a scoop that works: %s, without a jump target",
    (working) => {
      const options = buildStepOptions({
        ...input,
        scoop: { working, capacityPods: 20 },
      });

      expect(options.hyperspace).not.toHaveProperty("target");
      expect(options.combat?.skim).toEqual({ working, fuel: 12, capacity: 70 });
    },
  );
});

/**
 * Lave's first-generation stock per commodity, in catalogue order, pinned from
 * `generateMarket` at the system's first-generation seed (plan 21-15), equal to
 * the stock column of the committed `tests/golden/market/lave.json`.
 */
const LAVE_STOCK: readonly number[] = [
  16, 15, 20, 19, 28, 15, 37, 0, 10, 27, 0, 47, 58, 11, 21, 9, 0,
];

describe("buildStepOptions and the pod market (plan 21-15, CBT-11 pod clause)", () => {
  const input: StepOptionsInput = {
    fuel: 70,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };
  const npc = JSON.parse(
    readFileSync("src/content/generated/ships-npc.json", "utf8"),
  ) as NpcShip[];
  const records = DebrisCatalogueSchema.parse(
    JSON.parse(readFileSync("src/content/generated/ships-debris.json", "utf8")),
  );
  const goodsContent = debrisContentFrom(npc, records, commodities);
  if (goodsContent === undefined) throw new Error("no debris content");
  const plainContent = debrisContentFrom(npc, records);
  if (plainContent === undefined) throw new Error("no debris content");

  /** The oracle: the first-generation stock per key, from the market itself. */
  const stockOf = (system: typeof lave.system) =>
    generateMarket(
      system,
      commodities,
      marketSeedForSystem(system.id),
    ).goods.map((good) => ({ key: good.key, quantity: good.stock }));

  it("adds the current system's first-generation stock per key as combat.debris.market", () => {
    const options = buildStepOptions({ ...input, debris: goodsContent });
    expect(options.combat?.debris?.market).toEqual(stockOf(lave.system));
    expect(options.combat?.debris?.goods).toBe(goodsContent.goods);
    expect(options.combat?.debris?.hulls).toBe(goodsContent.hulls);
    // The input content is never mutated.
    expect(goodsContent).not.toHaveProperty("market");
  });

  it("pins Lave's market: every good in catalogue order, each stock 0..127", () => {
    const market = buildStepOptions({ ...input, debris: goodsContent }).combat
      ?.debris?.market;
    if (market === undefined) throw new Error("no market");
    expect(market.map((entry) => entry.key)).toEqual(
      commodities.map((good) => good.key),
    );
    for (const entry of market) {
      expect(Number.isInteger(entry.quantity)).toBe(true);
      expect(entry.quantity).toBeGreaterThanOrEqual(0);
      expect(entry.quantity).toBeLessThanOrEqual(127);
    }
    expect(market.map((entry) => entry.quantity)).toEqual(LAVE_STOCK);
  });

  it("is derived once per system and content: the same object for repeated calls", () => {
    const a = buildStepOptions({ ...input, debris: goodsContent });
    const b = buildStepOptions({ ...input, debris: goodsContent });
    expect(a.combat?.debris).toBe(b.combat?.debris);
    expect(Object.isFrozen(a.combat?.debris)).toBe(true);
    expect(Object.isFrozen(a.combat?.debris?.market)).toBe(true);
  });

  it("gives another system its own market", () => {
    const other = { ...lave.system, id: "tibedied", economy: 3 };
    const options = buildStepOptions({
      ...input,
      system: other,
      debris: goodsContent,
    });
    expect(options.combat?.debris?.market).toEqual(stockOf(other));
    expect(options.combat?.debris?.market).not.toEqual(
      buildStepOptions({ ...input, debris: goodsContent }).combat?.debris
        ?.market,
    );
  });

  it("keys the cache by id and economy: a same-id system with another economy gets its own market (review APP-IN-02)", () => {
    const shifted = {
      ...lave.system,
      economy: (lave.system.economy + 4) % 8,
    };
    expect(stockOf(shifted)).not.toEqual(stockOf(lave.system));
    // Warm the cache for Lave first, then ask for the same id.
    buildStepOptions({ ...input, debris: goodsContent });
    const options = buildStepOptions({
      ...input,
      system: shifted,
      debris: goodsContent,
    });
    expect(options.combat?.debris?.market).toEqual(stockOf(shifted));
  });

  it("is a function of the system and its seed only, never of the live market or the profile", () => {
    const equipped = buildStepOptions({
      ...input,
      equipment: new Set(["EQ_FUEL_SCOOPS"]),
      fuel: 3,
      debris: goodsContent,
    });
    expect(equipped.combat?.debris?.market).toEqual(stockOf(lave.system));
  });

  it("passes content without goods through unchanged (anonymous pods)", () => {
    const options = buildStepOptions({ ...input, debris: plainContent });
    expect(options.combat?.debris).toBe(plainContent);
    expect(buildStepOptions(input).combat).not.toHaveProperty("debris");
  });

  it("the live session's input and the Node replay's build equal combat.debris for Lave", () => {
    // The session builds its content from the loaded catalogues
    // (start-session.ts); the replay reads the committed files with the strict
    // schemas (tests/helpers/tick-script.ts). One builder, equal options.
    const live = trafficContent(npc, { debris: records, commodities });
    const replay = committedTrafficContent();
    const liveOptions = buildStepOptions({
      ...input,
      ...(live.debris === undefined ? {} : { debris: live.debris }),
    });
    const replayOptions = buildStepOptions({
      ...input,
      ...(replay.debris === undefined ? {} : { debris: replay.debris }),
    });
    expect(replayOptions.combat?.debris).toEqual(liveOptions.combat?.debris);
    expect(
      replayOptions.combat?.debris?.market?.map((entry) => entry.quantity),
    ).toEqual(LAVE_STOCK);
  });
});

describe("the priority AI's system facts (plan 23-24, D-19)", () => {
  const input: StepOptionsInput = {
    fuel: 70,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };
  const galaxy0 = galaxySystems(0);
  const galaxy1 = galaxySystems(1);
  const content: AiStepContent = {
    galaxy: [...galaxy0, ...galaxy1],
    commodities: commoditiesFixture(),
    roleCategories: [{ category: "oolite-trader", roles: ["trader"] }],
    shipKinds: [],
  };

  it("should carry no aiSystem without the AI content (the AI flag off)", () => {
    // Act
    const options = buildStepOptions(input);

    // Assert
    expect(options).not.toHaveProperty("aiSystem");
  });

  it("should fill the arrival system's facts with the AI content", () => {
    // Act
    const facts = buildStepOptions({ ...input, ai: content }).aiSystem;

    // Assert
    expect(facts?.systemId).toBe(lave.system.systemIndex);
    expect(facts?.galaxy).toBe(lave.system.galaxy);
    expect(facts?.government).toBe(lave.system.government);
    expect(facts?.economy).toBe(lave.system.economy);
    expect(facts?.chart).toEqual(galaxy0);
    expect(facts?.goods).toEqual(content.commodities);
    expect(facts?.roleCategories).toBe(content.roleCategories);
    expect(facts?.shipKinds).toBe(content.shipKinds);
  });

  it("should give Lave's first-generation market as the AI's market", () => {
    // Act
    const facts = buildStepOptions({ ...input, ai: content }).aiSystem;

    // Assert: the same quantities the pod draw reads (plan 21-15).
    expect(facts?.market.map((entry) => entry.quantity)).toEqual(LAVE_STOCK);
  });

  it("should take the neighbourhood from the arrival's galaxy only", () => {
    // Act
    const facts = buildStepOptions({ ...input, ai: content }).aiSystem;

    // Assert: Lave's 7 LY neighbours in galaxy 0, none of galaxy 1.
    expect(
      facts?.neighbourhood.locals.map((local) => local.systemIndex),
    ).toEqual(
      buildNeighbourhood(galaxy0, lave.system.systemIndex).locals.map(
        (local) => local.systemIndex,
      ),
    );
    expect(facts?.neighbourhood.locals.length).toBeGreaterThan(0);
  });

  it("should derive each system's facts once per content object", () => {
    // Act
    const a = buildStepOptions({ ...input, ai: content }).aiSystem;
    const b = buildStepOptions({ ...input, ai: content }).aiSystem;

    // Assert
    expect(b).toBe(a);
  });
});

describe("the NPC abandonment's crew tables (Phase 32, AI-10)", () => {
  const input: StepOptionsInput = {
    fuel: 70,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };
  const ai: AiStepContent = {
    galaxy: galaxySystems(0),
    commodities: commoditiesFixture(),
    roleCategories: [],
    shipKinds: [],
  };
  const crew = committedCrewContent();

  it("should carry the crew tables as combat.ejection when the AI content has them", () => {
    // Act
    const options = buildStepOptions({ ...input, ai: { ...ai, crew } });

    // Assert
    expect(options.combat?.ejection).toEqual({ crew });
    expect(options.combat?.ejection?.crew).toBe(crew);
  });

  it("should carry no combat.ejection without the AI content (the AI flag off)", () => {
    // Act
    const options = buildStepOptions(input);

    // Assert
    expect(options.combat).not.toHaveProperty("ejection");
  });

  it("should carry no combat.ejection when the AI content has no crew tables", () => {
    // Act
    const options = buildStepOptions({ ...input, ai });

    // Assert
    expect(options.combat).not.toHaveProperty("ejection");
    expect(options).toHaveProperty("aiSystem");
  });
});

describe("the repopulation facts (Phase 26, WORLD-19)", () => {
  const galaxy0 = galaxySystems(0);
  const ai: AiStepContent = {
    galaxy: galaxy0,
    commodities: commoditiesFixture(),
    roleCategories: [],
    shipKinds: [],
  };
  const population: RepopulationStepContent = {
    records: committedTrafficContent().populationRecords,
    autoAi: new Map([["trader", "oolite-traderAI.js"]]),
    lanes: lave.layout,
  };
  const base: StepOptionsInput = {
    fuel: 70,
    system: lave.system,
    target: undefined,
    stationMass: lave.layout.stationMass,
    equipment: new Set<string>(),
    dock: undefined,
    laserMounts: DEFAULT_LASER_MOUNTS,
  };
  const input: StepOptionsInput = { ...base, ai, population };

  it("should carry Lave's repopulator rates, records and AI table with repop, traffic and the AI on", () => {
    // Arrange
    const expected = repopulatorRates(
      systemFactsFrom(
        lave.system,
        buildNeighbourhood(galaxy0, lave.system.systemIndex),
        lave.layout,
      ),
    );

    // Act
    const facts = buildStepOptions({ ...input, repop: true }).repopulation;

    // Assert
    expect(facts?.rates).toEqual(expected);
    expect(facts?.system.systemIndex).toBe(lave.system.systemIndex);
    expect(facts?.records).toBe(population.records);
    expect(facts?.autoAi).toBe(population.autoAi);
  });

  it("should carry no repopulation facts by default", () => {
    // Act
    const options = buildStepOptions(input);

    // Assert
    expect(options).not.toHaveProperty("repopulation");
  });

  it("should carry no repopulation facts with repop off", () => {
    // Act
    const options = buildStepOptions({ ...input, repop: false });

    // Assert
    expect(options).not.toHaveProperty("repopulation");
  });

  it("should carry no repopulation facts with traffic off", () => {
    // Act
    const options = buildStepOptions({ ...base, ai, repop: true });

    // Assert
    expect(options).not.toHaveProperty("repopulation");
  });

  it("should carry no repopulation facts with the AI off", () => {
    // Act
    const options = buildStepOptions({ ...base, population, repop: true });

    // Assert
    expect(options).not.toHaveProperty("repopulation");
  });

  it("should hand the facts to the world step's NPC facts", () => {
    // Arrange
    const options = buildStepOptions({ ...input, repop: true });

    // Act
    const facts = npcStepFactsFor(options, undefined);

    // Assert
    expect(facts.repopulation).toBeDefined();
    expect(facts.repopulation).toBe(options.repopulation);
  });
});
