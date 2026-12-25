// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The F3 outfitting row model (ECON-05, ECON-08, D-10..D-16).
 *
 * Pins Oolite's listing rule (`equipmentAllowed`, `PlayerEntity.m:8293-8302`):
 * only rows that can be fitted here appear, in D-11 order, and only an
 * unaffordable row is listed disabled ("Not enough credits"). Also pins the
 * fuel row's fill cost and visibility, the credits-independent row set, the
 * empty state, the unaffordable-row detail, the truthful
 * `REMOVAL_DESCRIPTIONS` override (missile full-value re-sale, berth no refund)
 * and D-15's whole-credit removal labels (`Remove Missile — 20 ₢`) versus the
 * decimal confirmation name.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { parseEquipment } from "../../src/content/equipment.js";
import type { Equipment } from "../../src/content/types.js";
import { formatDecicredits, newProfile } from "../../src/sim/player/profile.js";
import type { PlayerProfile } from "../../src/sim/player/profile.js";
import { applyEquipmentDamaged } from "../../src/sim/player/damage.js";
import {
  FUEL_CAPACITY,
  MAX_MISSILES,
  REPAIRABLE_EQUIPMENT_KEYS,
  VISIBLE_EQUIPMENT_KEYS,
  applyFit,
  applyRepair,
  checkFit,
  escapePodStatusFor,
  heatInsulationFor,
  missilePriceMap,
  providesCargoScoop,
  repairFitKey,
} from "../../src/sim/player/outfitting.js";
import type { FitContext } from "../../src/sim/player/outfitting.js";
import {
  OUTFITTING_EMPTY_TEXT,
  REPAIR_DETAIL_TEMPLATE,
  REPAIR_LABEL_TEMPLATE,
  buildOutfittingModel,
} from "../../src/ui/station-model.js";
import { commodityUnits, commoditiesFixture } from "../helpers/commodities.js";
import { laveFixture } from "../helpers/lave.js";
import { plainRack } from "../helpers/missile-rack.js";

const catalogue: readonly Equipment[] = parseEquipment(
  JSON.parse(
    readFileSync(
      new URL("../../src/content/generated/equipment.json", import.meta.url),
      "utf8",
    ),
  ) as unknown,
);

const units = commodityUnits(commoditiesFixture());
const laveTechLevelRaw = laveFixture().system.techLevelRaw;

function makeProfile(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return { ...newProfile(), ...overrides };
}

function build(
  profile: PlayerProfile = makeProfile(),
  techLevelRaw = laveTechLevelRaw,
  selectedKey = "EQ_CARGO_BAY",
) {
  return buildOutfittingModel(
    catalogue,
    profile,
    techLevelRaw,
    selectedKey,
    units,
  );
}

type Model = ReturnType<typeof buildOutfittingModel>;

function row(model: Model, key: string) {
  const found = model.rows.find((candidate) => candidate.key === key);
  if (found === undefined) throw new Error(`no row "${key}"`);
  return found;
}

describe("the listed row set (Oolite equipmentAllowed)", () => {
  it("lists only what can be fitted at Lave, in D-11 order then the lasers", () => {
    const model = build();
    expect(model.rows.map((entry) => entry.key)).toEqual([
      "EQ_CARGO_BAY",
      "EQ_MISSILE",
      "EQ_MISSILE_REMOVAL",
      "EQ_HEAT_SHIELD",
      // The stock fit has a fore pulse laser, so Remove Laser is listed.
      "EQ_WEAPON_NONE",
      "EQ_WEAPON_PULSE_LASER",
      "EQ_WEAPON_BEAM_LASER",
    ]);
    expect(model.emptyText).toBe("");
  });

  it("shows Fuel first when the tank is not full", () => {
    const model = build(makeProfile({ fuel: 34 }));

    expect(model.rows.map((entry) => entry.key)).toEqual([
      "EQ_FUEL",
      "EQ_CARGO_BAY",
      "EQ_MISSILE",
      "EQ_MISSILE_REMOVAL",
      "EQ_HEAT_SHIELD",
      "EQ_WEAPON_NONE",
      "EQ_WEAPON_PULSE_LASER",
      "EQ_WEAPON_BEAM_LASER",
    ]);
    expect(model.fuelVisible).toBe(true);
  });

  it("keeps the full D-11 order when every row is listed", () => {
    const model = build(
      makeProfile({ credits: 10_000_000, fuel: 34, passengerBerths: 1 }),
      10,
    );
    expect(model.rows.map((entry) => entry.key)).toEqual([
      "EQ_FUEL",
      "EQ_CARGO_BAY",
      "EQ_FUEL_SCOOPS",
      "EQ_ESCAPE_POD",
      "EQ_DOCK_COMP",
      "EQ_GAL_DRIVE",
      "EQ_ADVANCED_COMPASS",
      "EQ_ADVANCED_NAVIGATIONAL_ARRAY",
      "EQ_MISSILE",
      "EQ_PASSENGER_BERTH",
      "EQ_PASSENGER_BERTH_REMOVAL",
      "EQ_MISSILE_REMOVAL",
      "EQ_HEAT_SHIELD",
      "EQ_WEAPON_NONE",
      "EQ_WEAPON_PULSE_LASER",
      "EQ_WEAPON_BEAM_LASER",
      "EQ_WEAPON_MINING_LASER",
      "EQ_WEAPON_MILITARY_LASER",
    ]);
    expect(model.rows.every((entry) => entry.confirmable)).toBe(true);
  });

  it("omits Fuel at a full tank and prices the fill cost, never 2 dc", () => {
    const full = build(makeProfile({ fuel: 70 }));
    expect(full.fuelVisible).toBe(false);
    expect(full.rows.map((entry) => entry.key)).not.toContain("EQ_FUEL");

    const partial = build(makeProfile({ fuel: 34 }));
    const fuel = row(partial, "EQ_FUEL");
    expect(fuel.cost).toBe(72);
    expect(fuel.priceText).toBe("7.2 ₢");
    expect(fuel.label).toBe("Fuel");
    expect(fuel.name).toBe("Fuel");
  });

  it("omits each removal row at a zero count", () => {
    expect(build().rows.map((entry) => entry.key)).not.toContain(
      "EQ_PASSENGER_BERTH_REMOVAL",
    );
    expect(
      build(makeProfile({ missiles: plainRack(0) })).rows.map((e) => e.key),
    ).not.toContain("EQ_MISSILE_REMOVAL");
  });
});

describe("listed and hidden rows", () => {
  const model = build();
  const rich = { credits: 1_000_000 };
  const keys = (built: Model) => built.rows.map((entry) => entry.key);

  it("hides every item above Lave's raw tech level", () => {
    for (const key of [
      "EQ_FUEL_SCOOPS",
      "EQ_DOCK_COMP",
      "EQ_GAL_DRIVE",
      "EQ_ADVANCED_COMPASS",
      "EQ_ADVANCED_NAVIGATIONAL_ARRAY",
      "EQ_PASSENGER_BERTH",
    ]) {
      expect(keys(model)).not.toContain(key);
      expect(keys(build(makeProfile(rich)))).not.toContain(key);
    }
  });

  it("hides a full pylon set, an owned item, a hold with no room and the berth bound", () => {
    // A new Cobra carries three missiles on four pylons, as in Oolite.
    expect(row(model, "EQ_MISSILE").reason).toBe("");
    expect(
      keys(build(makeProfile({ ...rich, missiles: plainRack(4) }))),
    ).not.toContain("EQ_MISSILE");
    expect(
      keys(build(makeProfile({ ...rich, equipment: ["EQ_CARGO_BAY"] }), 11)),
    ).not.toContain("EQ_CARGO_BAY");
    expect(
      keys(build(makeProfile({ ...rich, cargo: { food: 20 } }), 11)),
    ).not.toContain("EQ_PASSENGER_BERTH");
    expect(
      keys(build(makeProfile({ ...rich, passengerBerths: 7 }), 11)),
    ).not.toContain("EQ_PASSENGER_BERTH");
  });

  it("keeps an unaffordable item listed, dimmed and non-confirmable", () => {
    const unaffordable = row(model, "EQ_CARGO_BAY");
    expect(unaffordable).toMatchObject({
      enabled: false,
      dimmed: true,
      confirmable: false,
      reason: "Not enough credits",
    });

    const enabled = row(model, "EQ_MISSILE_REMOVAL");
    expect(enabled.enabled).toBe(true);
    expect(enabled.dimmed).toBe(false);
    expect(enabled.confirmable).toBe(true);
    expect(enabled.reason).toBe("");
  });

  it("never lets credits change which rows are listed", () => {
    const bare = {
      fore: "EQ_WEAPON_NONE",
      aft: "EQ_WEAPON_NONE",
      port: "EQ_WEAPON_NONE",
      starboard: "EQ_WEAPON_NONE",
    } as const;
    const profiles: readonly Partial<PlayerProfile>[] = [
      {},
      { fuel: 34 },
      { missiles: plainRack(4) },
      { passengerBerths: 1 },
      { passengerBerths: 7 },
      { cargo: { food: 20 } },
      { laserMounts: bare },
    ];
    for (const techLevelRaw of [0, 3, 4, 10]) {
      for (const overrides of profiles) {
        const broke = keys(
          build(makeProfile({ ...overrides, credits: 0 }), techLevelRaw),
        );
        const wealthy = keys(
          build(
            makeProfile({ ...overrides, credits: 10_000_000 }),
            techLevelRaw,
          ),
        );
        expect(broke).toEqual(wealthy);
      }
    }
  });
});

describe("the empty list", () => {
  it("reads Oolite's empty line with no detail at raw TL 0 and a full tank", () => {
    const model = build(makeProfile(), 0);
    expect(model.rows).toEqual([]);
    expect(model.emptyText).toBe("No equipment available for purchase.");
    expect(model.emptyText).toBe(OUTFITTING_EMPTY_TEXT);
    expect(model.detail).toBeNull();
  });

  it("pins the empty line to the vendored descriptions.plist verbatim", () => {
    const plist = readFileSync(
      join(process.cwd(), "third_party/oolite/Config/descriptions.plist"),
      "utf8",
    );
    let value: string | undefined;
    for (const line of plist.split("\n")) {
      const match = /^\s*"([^"]+)"\s*=\s*"(.*)";\s*$/.exec(line);
      if (match?.[1] === "equip-no-equipment-available-for-purchase") {
        value = match[2];
      }
    }
    expect(value).toBe(OUTFITTING_EMPTY_TEXT);
  });
});

describe("labels, names and prices", () => {
  it("labels missiles with the pylon count and hides the price suffix from the name", () => {
    const missile = row(build(), "EQ_MISSILE");

    expect(missile.label).toBe("Missile (3/4)");
    // At 4/4 the row is hidden (pylons full), so pin the empty count instead.
    expect(
      row(build(makeProfile({ missiles: plainRack(0) })), "EQ_MISSILE").label,
    ).toBe("Missile (0/4)");
    expect(missile.name).toBe("Missile");
    expect(missile.multiCount).toBe(3);
    expect(missile.cost).toBe(300);
    expect(missile.priceText).toBe("30.0 ₢");
  });

  it("uses D-15 whole-credit labels for the removal rows", () => {
    const missileRemoval = row(build(), "EQ_MISSILE_REMOVAL");
    expect(missileRemoval.label).toBe("Remove Missile — 20 ₢");
    expect(missileRemoval.name).toBe("Remove Missile");
    expect(missileRemoval.priceText).toBe("20 ₢");
    expect(missileRemoval.cost).toBe(200);

    const berthRemoval = row(
      build(makeProfile({ passengerBerths: 1 })),
      "EQ_PASSENGER_BERTH_REMOVAL",
    );
    expect(berthRemoval.label).toBe("Remove Passenger Berth — 100 ₢");
    expect(berthRemoval.name).toBe("Remove Passenger Berth");
    expect(berthRemoval.priceText).toBe("100 ₢");
  });
});

describe("a rack with hardened missiles (D-13, before their sale in Phase 37)", () => {
  const rich = { credits: 1_000_000 };

  it("counts every pylon in use, whatever its type, and keeps the removal fee as the price text", () => {
    const model = build(
      makeProfile({
        ...rich,
        missiles: ["EQ_MISSILE", "EQ_HARDENED_MISSILE", "EQ_MISSILE"],
      }),
    );

    const missile = row(model, "EQ_MISSILE");
    expect(missile.label).toBe("Missile (3/4)");
    expect(missile.multiCount).toBe(3);
    const removal = row(model, "EQ_MISSILE_REMOVAL");
    expect(removal.priceText).toBe("20 ₢");
    expect(removal.confirmable).toBe(true);
  });

  it("hides the missile row at four hardened missiles, and refuses the purchase with pylonsFull", () => {
    const profile = makeProfile({
      ...rich,
      missiles: Array.from(
        { length: MAX_MISSILES },
        () => "EQ_HARDENED_MISSILE" as const,
      ),
    });
    const missile = catalogue.find((entry) => entry.key === "EQ_MISSILE");
    if (missile === undefined) throw new Error("no EQ_MISSILE");

    const keys = build(profile).rows.map((entry) => entry.key);
    expect(keys).not.toContain("EQ_MISSILE");
    expect(keys).toContain("EQ_MISSILE_REMOVAL");
    expect(
      checkFit(profile, missile, {
        techLevelRaw: laveTechLevelRaw,
        fuelCapacity: FUEL_CAPACITY,
        missileCapacity: MAX_MISSILES,
        availablePods: 20,
        missilePrices: missilePriceMap(catalogue),
      }),
    ).toEqual({ ok: false, reason: "pylonsFull" });
  });

  it("offers no hardened missile for sale", () => {
    const model = build(makeProfile({ ...rich, missiles: [] }), 15);

    expect(model.rows.map((entry) => entry.key)).not.toContain(
      "EQ_HARDENED_MISSILE",
    );
  });
});

describe("detail pane", () => {
  it("shows the full catalogue detail for an unaffordable selected row", () => {
    const cargoBay = catalogue.find((entry) => entry.key === "EQ_CARGO_BAY");
    if (cargoBay === undefined) throw new Error("no EQ_CARGO_BAY");
    const model = build(makeProfile(), laveTechLevelRaw, "EQ_CARGO_BAY");

    expect(model.detail).not.toBeNull();
    expect(model.detail?.title).toBe(cargoBay.name);
    expect(model.detail?.description).toBe(cargoBay.description);
    expect(model.detail?.priceText).toBe(formatDecicredits(cargoBay.price));
    expect(model.detail?.priceText).toBe("400.0 ₢");
  });

  it("states the full catalogue-value re-sale for missile removal", () => {
    const model = build(makeProfile(), laveTechLevelRaw, "EQ_MISSILE_REMOVAL");

    expect(model.detail?.description).toContain("full catalogue value");
    expect(model.detail?.description).not.toContain("No refund is paid");
  });

  it("states No refund is paid for berth removal", () => {
    const model = build(
      makeProfile({ passengerBerths: 1 }),
      laveTechLevelRaw,
      "EQ_PASSENGER_BERTH_REMOVAL",
    );

    expect(model.detail?.description).toContain("No refund is paid");
  });

  it("is null when the selected key has no visible row", () => {
    expect(
      build(makeProfile(), laveTechLevelRaw, "EQ_PASSENGER_BERTH_REMOVAL")
        .detail,
    ).toBeNull();
  });
});

/** One value of the vendored `descriptions.plist`, or `undefined`. */
function plistValue(key: string): string | undefined {
  const plist = readFileSync(
    join(process.cwd(), "third_party/oolite/Config/descriptions.plist"),
    "utf8",
  );
  let value: string | undefined;
  for (const line of plist.split("\n")) {
    const match = /^\s*"([^"]+)"\s*=\s*"(.*)";/.exec(line);
    if (match?.[1] === key) value = match[2];
  }
  return value;
}

/** The raw tech levels of the galaxy-0 systems the repair cases use. */
const TIBEDIED_RAW = 8;
const LELEER_RAW = 7;
const RIINUS_RAW = 9;

describe("the repair row (Phase 19, D-07 to D-09)", () => {
  const rich = (overrides: Partial<PlayerProfile> = {}) =>
    makeProfile({ credits: 1_000_000, ...overrides });

  it("replaces the purchase row at the same position, priced at half", () => {
    const sound = build(rich(), RIINUS_RAW);
    const damaged = build(
      rich({ damagedEquipment: ["EQ_DOCK_COMP"] }),
      RIINUS_RAW,
    );
    const soundKeys = sound.rows.map((entry) => entry.key);
    const damagedKeys = damaged.rows.map((entry) => entry.key);
    expect(soundKeys).toContain("EQ_DOCK_COMP");
    expect(damagedKeys).not.toContain("EQ_DOCK_COMP");
    expect(damagedKeys.indexOf("EQ_DOCK_COMP@repair")).toBe(
      soundKeys.indexOf("EQ_DOCK_COMP"),
    );
    expect(damagedKeys).toHaveLength(soundKeys.length);

    const repair = row(damaged, "EQ_DOCK_COMP@repair");
    expect(repair.label).toBe("Repair: Docking Computers");
    expect(repair.name).toBe("Docking Computers");
    expect(repair.cost).toBe(7_500);
    expect(repair.priceText).toBe("750.0 ₢");
    expect(repair.verb).toBe("Repair");
    expect(repair.owned).toBe(false);
    expect(repair.multiCount).toBeNull();
    expect(repair.confirmable).toBe(true);
    expect(repair.reason).toBe("");
  });

  it("gives every other row the Buy verb", () => {
    const model = build(rich({ fuel: 34 }), RIINUS_RAW);
    for (const entry of model.rows) expect(entry.verb).toBe("Buy");
  });

  it("lists the repair at Tibedied (raw 8) where the item itself is not for sale", () => {
    const sound = build(rich(), TIBEDIED_RAW);
    expect(sound.rows.map((entry) => entry.key)).not.toContain("EQ_DOCK_COMP");
    const damaged = build(
      rich({ damagedEquipment: ["EQ_DOCK_COMP"] }),
      TIBEDIED_RAW,
    );
    expect(damaged.rows.map((entry) => entry.key)).toContain(
      "EQ_DOCK_COMP@repair",
    );
  });

  it("lists neither row at Leleer (raw 7) and no repair at Lave (raw 4)", () => {
    for (const raw of [LELEER_RAW, laveTechLevelRaw]) {
      const keys = build(
        rich({ damagedEquipment: ["EQ_DOCK_COMP"] }),
        raw,
      ).rows.map((entry) => entry.key);
      expect(keys).not.toContain("EQ_DOCK_COMP");
      expect(keys).not.toContain("EQ_DOCK_COMP@repair");
    }
  });

  it("lists a damaged Galactic Hyperdrive at Riinus (raw 9) for 2500.0 credits", () => {
    const model = build(
      rich({ damagedEquipment: ["EQ_GAL_DRIVE"] }),
      RIINUS_RAW,
    );
    const repair = row(model, "EQ_GAL_DRIVE@repair");
    expect(repair.label).toBe("Repair: Galactic Hyperdrive");
    expect(repair.priceText).toBe("2500.0 ₢");
    // One level lower: the drive (TL 10) is repairable at raw 9, not at raw 8.
    expect(
      build(
        rich({ damagedEquipment: ["EQ_GAL_DRIVE"] }),
        TIBEDIED_RAW,
      ).rows.map((entry) => entry.key),
    ).not.toContain("EQ_GAL_DRIVE@repair");
  });

  it("keeps an unaffordable repair listed, dimmed and not confirmable", () => {
    const model = build(
      makeProfile({ credits: 7_499, damagedEquipment: ["EQ_DOCK_COMP"] }),
      TIBEDIED_RAW,
    );
    const repair = row(model, "EQ_DOCK_COMP@repair");
    expect(repair.enabled).toBe(false);
    expect(repair.dimmed).toBe(true);
    expect(repair.reason).toBe("Not enough credits");
    expect(repair.confirmable).toBe(false);
    // Exactly the price is enough.
    const exact = build(
      makeProfile({ credits: 7_500, damagedEquipment: ["EQ_DOCK_COMP"] }),
      TIBEDIED_RAW,
    );
    expect(row(exact, "EQ_DOCK_COMP@repair").confirmable).toBe(true);
  });

  it("lists no repair row for an undamaged item or a key outside the repairable set", () => {
    const model = build(
      rich({ damagedEquipment: ["EQ_CARGO_BAY", "EQ_ECM"] }),
      RIINUS_RAW,
    );
    expect(model.rows.some((entry) => entry.key.endsWith("@repair"))).toBe(
      false,
    );
  });

  it("lists the repair row of a damaged escape pod, which F3 now lists", () => {
    // D-10 (Phase 27): the pod is damageable, and the repair door offers only
    // items F3 lists; its row arrived with its F3 sale in Phase 31, as the
    // heat shield's did with its sale in Phase 30.
    const model = build(
      makeProfile({
        credits: 10_000_000,
        damagedEquipment: ["EQ_ESCAPE_POD"],
      }),
      15,
    );
    expect(model.rows.map((entry) => entry.key)).toContain(
      repairFitKey("EQ_ESCAPE_POD"),
    );
  });

  it("pins the label and detail templates to the vendored descriptions.plist", () => {
    expect(plistValue("equip-repair-@")).toBe(REPAIR_LABEL_TEMPLATE);
    expect(plistValue("upgradeinfo-@-price-is-for-repairing")).toBe(
      REPAIR_DETAIL_TEMPLATE,
    );
    // The label is the template applied to Oolite's wrapped name, trimmed
    // (`PlayerEntity.m:8377`), for every repairable item F3 lists.
    const listed: ReadonlySet<string> = new Set(VISIBLE_EQUIPMENT_KEYS);
    for (const key of REPAIRABLE_EQUIPMENT_KEYS.filter((repairable) =>
      listed.has(repairable),
    )) {
      const item = catalogue.find((entry) => entry.key === key);
      if (item === undefined) throw new Error(`no ${key}`);
      const rendered = REPAIR_LABEL_TEMPLATE.replace(
        "%@",
        () => ` ${item.name} `,
      ).trim();
      const model = build(
        makeProfile({ credits: 10_000_000, damagedEquipment: [key] }),
        15,
      );
      expect(row(model, repairFitKey(key)).label).toBe(rendered);
      expect(rendered).toBe(`Repair: ${item.name}`);
    }
  });

  it("shows the item description followed by the repair note for the selected repair row", () => {
    const item = catalogue.find((entry) => entry.key === "EQ_DOCK_COMP");
    if (item === undefined) throw new Error("no EQ_DOCK_COMP");
    const model = build(
      rich({ damagedEquipment: ["EQ_DOCK_COMP"] }),
      TIBEDIED_RAW,
      "EQ_DOCK_COMP@repair",
    );
    expect(model.detail).toEqual({
      title: "Docking Computers",
      description: `${item.description} (Price is for repairing the existing system).`,
      priceText: "750.0 ₢",
    });
  });
});

describe("laser rows and the facing selection (CBT-05)", () => {
  const rich = (overrides: Partial<PlayerProfile> = {}) =>
    makeProfile({ credits: 1_000_000, ...overrides });

  it("lists the lasers after the visible rows with Oolite's names and prices", () => {
    // Raw TL 10, so the TL 10 mining and military lasers are listed too.
    const model = build(rich(), 10);

    expect(row(model, "EQ_WEAPON_PULSE_LASER").label).toBe("Pulse Laser");
    expect(row(model, "EQ_WEAPON_PULSE_LASER").priceText).toBe("400.0 ₢");
    expect(row(model, "EQ_WEAPON_BEAM_LASER").priceText).toBe("1000.0 ₢");
    expect(row(model, "EQ_WEAPON_MINING_LASER").priceText).toBe("800.0 ₢");
    expect(row(model, "EQ_WEAPON_MILITARY_LASER").priceText).toBe("6000.0 ₢");
    expect(row(model, "EQ_WEAPON_NONE").label).toBe("Remove Laser");
    expect(model.facingFor).toBeNull();
  });

  it("hides each laser above the raw tech level", () => {
    // Lave's raw tech level is 4: Pulse and Beam are fittable, Mining and Military are hidden.
    const model = build(rich());
    const keys = model.rows.map((entry) => entry.key);
    expect(row(model, "EQ_WEAPON_PULSE_LASER").confirmable).toBe(true);
    expect(row(model, "EQ_WEAPON_BEAM_LASER").confirmable).toBe(true);
    expect(keys).not.toContain("EQ_WEAPON_MINING_LASER");
    expect(keys).not.toContain("EQ_WEAPON_MILITARY_LASER");

    const high = build(rich(), 10);
    expect(row(high, "EQ_WEAPON_MILITARY_LASER").confirmable).toBe(true);
    const low = build(rich(), 3);
    expect(low.rows.map((entry) => entry.key)).not.toContain(
      "EQ_WEAPON_BEAM_LASER",
    );
  });

  it("a laser row is dimmed with 'Not enough credits' when no facing can afford it", () => {
    const model = build(makeProfile({ credits: 3_999 }));
    expect(row(model, "EQ_WEAPON_PULSE_LASER")).toMatchObject({
      confirmable: false,
      reason: "Not enough credits",
    });
  });

  it("lists Remove Laser only while some facing has a laser", () => {
    const bare = rich({
      laserMounts: {
        fore: "EQ_WEAPON_NONE",
        aft: "EQ_WEAPON_NONE",
        port: "EQ_WEAPON_NONE",
        starboard: "EQ_WEAPON_NONE",
      },
    });
    const keys = build(bare).rows.map((entry) => entry.key);
    expect(keys).not.toContain("EQ_WEAPON_NONE");
    expect(keys).toContain("EQ_WEAPON_PULSE_LASER");
    expect(build(rich()).rows.map((entry) => entry.key)).toContain(
      "EQ_WEAPON_NONE",
    );
  });

  it("opens the four facings keyed by the composite key, showing what is fitted", () => {
    const profile = rich({
      laserMounts: {
        fore: "EQ_WEAPON_PULSE_LASER",
        aft: "EQ_WEAPON_NONE",
        port: "EQ_WEAPON_MINING_LASER",
        starboard: "EQ_WEAPON_NONE",
      },
    });
    const model = buildOutfittingModel(
      catalogue,
      profile,
      laveTechLevelRaw,
      "EQ_WEAPON_BEAM_LASER@aft",
      units,
      "EQ_WEAPON_BEAM_LASER",
    );

    expect(model.facingFor).toBe("EQ_WEAPON_BEAM_LASER");
    expect(model.rows.map((entry) => entry.key)).toEqual([
      "EQ_WEAPON_BEAM_LASER@fore",
      "EQ_WEAPON_BEAM_LASER@aft",
      "EQ_WEAPON_BEAM_LASER@port",
      "EQ_WEAPON_BEAM_LASER@starboard",
    ]);
    expect(model.rows.map((entry) => entry.label)).toEqual([
      "Forward (Pulse Laser)",
      "Aft (None)",
      "Port (Mining Laser)",
      "Starboard (None)",
    ]);
    expect(model.rows.every((entry) => entry.confirmable)).toBe(true);
    expect(model.rows[1]?.name).toBe("Beam Laser (Aft)");
    expect(model.rows[1]?.cost).toBe(10_000);
    expect(model.detail).toEqual({
      title: "Beam Laser",
      description: "Beam Laser\nPlease select where to install this weapon.",
      priceText: "1000.0 ₢",
    });
  });

  it("disables Remove Laser on an empty facing with 'No laser fitted'", () => {
    const model = buildOutfittingModel(
      catalogue,
      rich(),
      laveTechLevelRaw,
      "EQ_WEAPON_NONE@fore",
      units,
      "EQ_WEAPON_NONE",
    );
    expect(model.rows[0]).toMatchObject({
      key: "EQ_WEAPON_NONE@fore",
      confirmable: true,
      cost: 0,
    });
    for (const entry of model.rows.slice(1)) {
      expect(entry).toMatchObject({
        confirmable: false,
        reason: "No laser fitted",
      });
    }
  });

  it("disables only the facings that cannot afford the laser", () => {
    // 4,000 dc: the military laser (60,000) is refused everywhere, the pulse is fine.
    const model = buildOutfittingModel(
      catalogue,
      makeProfile({ credits: 4_000 }),
      10,
      "EQ_WEAPON_PULSE_LASER@fore",
      units,
      "EQ_WEAPON_PULSE_LASER",
    );
    expect(model.rows.every((entry) => entry.confirmable)).toBe(true);

    const military = buildOutfittingModel(
      catalogue,
      makeProfile({ credits: 4_000 }),
      10,
      "EQ_WEAPON_MILITARY_LASER@fore",
      units,
      "EQ_WEAPON_MILITARY_LASER",
    );
    expect(military.rows.every((entry) => !entry.confirmable)).toBe(true);
    expect(military.rows[0]?.reason).toBe("Not enough credits");
  });

  it("falls back to the main list for a facing selection outside the allow-list", () => {
    for (const forged of ["EQ_ECM", "EQ_WEAPON_THARGOID_LASER", "", "nope"]) {
      const model = buildOutfittingModel(
        catalogue,
        rich(),
        laveTechLevelRaw,
        "EQ_CARGO_BAY",
        units,
        forged,
      );
      expect(model.facingFor).toBeNull();
      expect(model.rows.map((entry) => entry.key)).toContain("EQ_CARGO_BAY");
    }
  });
});

describe("Fuel Scoops at F3 (Phase 24, CBT-11)", () => {
  /** Diso, a galaxy-0 system at raw tech level 7. */
  const DISO_RAW = 7;

  function catalogueItem(key: string): Equipment {
    const record = catalogue.find((candidate) => candidate.key === key);
    if (record === undefined) throw new Error(`no equipment "${key}"`);
    return record;
  }

  const fuelScoops = catalogueItem("EQ_FUEL_SCOOPS");

  function context(techLevelRaw: number): FitContext {
    return {
      techLevelRaw,
      fuelCapacity: FUEL_CAPACITY,
      missileCapacity: MAX_MISSILES,
      availablePods: 20,
      missilePrices: missilePriceMap(catalogue),
    };
  }

  const keys = (built: Model) => built.rows.map((entry) => entry.key);

  it("lists Fuel Scoops right after the Large Cargo Bay from raw tech level 5", () => {
    for (const raw of [5, DISO_RAW]) {
      const listed = keys(build(makeProfile(), raw));
      expect(listed.indexOf("EQ_FUEL_SCOOPS")).toBe(
        listed.indexOf("EQ_CARGO_BAY") + 1,
      );
    }
    expect(keys(build(makeProfile(), 4))).not.toContain("EQ_FUEL_SCOOPS");

    const scoops = row(build(makeProfile(), DISO_RAW), "EQ_FUEL_SCOOPS");
    expect(scoops.name).toBe("Fuel Scoops");
    expect(scoops.cost).toBe(5_250);
    expect(scoops.priceText).toBe("525.0 ₢");
    // The new commander's 100 credits do not cover it.
    expect(scoops.reason).toBe("Not enough credits");
  });

  it("is bought once: the bought row leaves the list and a second purchase is refused", () => {
    const rich = makeProfile({ credits: 1_000_000 });
    const bought = applyFit(rich, fuelScoops, context(DISO_RAW));
    expect(bought.credits).toBe(1_000_000 - 5_250);
    expect(providesCargoScoop(bought.equipment, bought.damagedEquipment)).toBe(
      true,
    );
    expect(keys(build(bought, DISO_RAW))).not.toContain("EQ_FUEL_SCOOPS");
    expect(applyFit(bought, fuelScoops, context(DISO_RAW))).toBe(bought);
  });

  it("shows damaged Fuel Scoops as a repair row, and the repair restores the scoop", () => {
    const rich = makeProfile({ credits: 1_000_000 });
    const bought = applyFit(rich, fuelScoops, context(DISO_RAW));
    const damaged = applyEquipmentDamaged(bought, "EQ_FUEL_SCOOPS");
    expect(damaged.damagedEquipment).toEqual(["EQ_FUEL_SCOOPS"]);
    expect(
      providesCargoScoop(damaged.equipment, damaged.damagedEquipment),
    ).toBe(false);

    const listed = build(damaged, DISO_RAW);
    expect(keys(listed)).not.toContain("EQ_FUEL_SCOOPS");
    const repair = row(listed, "EQ_FUEL_SCOOPS@repair");
    expect(repair.label).toBe("Repair: Fuel Scoops");
    expect(repair.cost).toBe(2_625);
    expect(repair.verb).toBe("Repair");
    expect(repair.confirmable).toBe(true);
    // One raw tech level lower than buying: Lave (raw 4) repairs it.
    expect(keys(build(damaged, laveTechLevelRaw))).toContain(
      "EQ_FUEL_SCOOPS@repair",
    );

    const repaired = applyRepair(damaged, fuelScoops, context(DISO_RAW));
    expect(repaired.credits).toBe(damaged.credits - 2_625);
    expect(
      providesCargoScoop(repaired.equipment, repaired.damagedEquipment),
    ).toBe(true);
    expect(
      keys(build(repaired, DISO_RAW)).some((key) =>
        key.startsWith("EQ_FUEL_SCOOPS"),
      ),
    ).toBe(false);
  });
});

describe("the Escape Pod at F3 (Phase 31, DEATH-02)", () => {
  /** The pod's raw tech level; raw 5 is one below the sale. */
  const SALE_RAW = 6;
  const BELOW_SALE_RAW = 5;

  function catalogueItem(key: string): Equipment {
    const record = catalogue.find((candidate) => candidate.key === key);
    if (record === undefined) throw new Error(`no equipment "${key}"`);
    return record;
  }

  const escapePod = catalogueItem("EQ_ESCAPE_POD");

  function context(techLevelRaw: number): FitContext {
    return {
      techLevelRaw,
      fuelCapacity: FUEL_CAPACITY,
      missileCapacity: MAX_MISSILES,
      availablePods: 20,
      missilePrices: missilePriceMap(catalogue),
    };
  }

  const keys = (built: Model) => built.rows.map((entry) => entry.key);

  it("lists the pod right after Fuel Scoops for 1,000 credits from raw 6, and not at raw 5 or at Lave", () => {
    const listed = keys(build(makeProfile(), SALE_RAW));
    expect(listed.indexOf("EQ_ESCAPE_POD")).toBe(
      listed.indexOf("EQ_FUEL_SCOOPS") + 1,
    );
    expect(keys(build(makeProfile(), BELOW_SALE_RAW))).not.toContain(
      "EQ_ESCAPE_POD",
    );
    expect(keys(build(makeProfile()))).not.toContain("EQ_ESCAPE_POD");

    const pod = row(build(makeProfile(), SALE_RAW), "EQ_ESCAPE_POD");
    expect(pod.name).toBe("Escape Pod");
    expect(pod.cost).toBe(10_000);
    expect(pod.priceText).toBe("1000.0 ₢");
    // The new commander's 100 credits do not cover it.
    expect(pod.reason).toBe("Not enough credits");
    expect(pod.confirmable).toBe(false);
  });

  it("is bought once: the row leaves the list and a second purchase changes nothing", () => {
    const rich = makeProfile({ credits: 1_000_000 });
    const bought = applyFit(rich, escapePod, context(SALE_RAW));
    expect(bought.credits).toBe(1_000_000 - 10_000);
    expect(escapePodStatusFor(bought.equipment, bought.damagedEquipment)).toBe(
      "working",
    );
    expect(keys(build(bought, SALE_RAW))).not.toContain("EQ_ESCAPE_POD");
    expect(applyFit(bought, escapePod, context(SALE_RAW))).toBe(bought);
  });

  it("shows a damaged pod as a repair row from raw 5, and the repair fits it again", () => {
    const rich = makeProfile({ credits: 1_000_000 });
    const bought = applyFit(rich, escapePod, context(SALE_RAW));
    const damaged = applyEquipmentDamaged(bought, "EQ_ESCAPE_POD");
    expect(
      escapePodStatusFor(damaged.equipment, damaged.damagedEquipment),
    ).toBe("damaged");

    const listed = build(damaged, SALE_RAW);
    expect(keys(listed)).not.toContain("EQ_ESCAPE_POD");
    const repair = row(listed, "EQ_ESCAPE_POD@repair");
    expect(repair.label).toBe("Repair: Escape Pod");
    expect(repair.cost).toBe(5_000);
    expect(repair.verb).toBe("Repair");
    expect(repair.confirmable).toBe(true);
    expect(keys(build(damaged, BELOW_SALE_RAW))).toContain(
      "EQ_ESCAPE_POD@repair",
    );
    expect(keys(build(damaged, BELOW_SALE_RAW - 1))).not.toContain(
      "EQ_ESCAPE_POD@repair",
    );

    const repaired = applyRepair(damaged, escapePod, context(SALE_RAW));
    expect(repaired.credits).toBe(damaged.credits - 5_000);
    expect(
      escapePodStatusFor(repaired.equipment, repaired.damagedEquipment),
    ).toBe("working");
    expect(
      keys(build(repaired, SALE_RAW)).some((key) =>
        key.startsWith("EQ_ESCAPE_POD"),
      ),
    ).toBe(false);
  });
});

describe("External Heat Shielding at F3 (Phase 30, CBT-13)", () => {
  /** Lave is raw tech level 4; raw 3 is one below the sale. */
  const BELOW_SALE_RAW = 3;

  function catalogueItem(key: string): Equipment {
    const record = catalogue.find((candidate) => candidate.key === key);
    if (record === undefined) throw new Error(`no equipment "${key}"`);
    return record;
  }

  const heatShield = catalogueItem("EQ_HEAT_SHIELD");

  function context(techLevelRaw: number): FitContext {
    return {
      techLevelRaw,
      fuelCapacity: FUEL_CAPACITY,
      missileCapacity: MAX_MISSILES,
      availablePods: 20,
      missilePrices: missilePriceMap(catalogue),
    };
  }

  const keys = (built: Model) => built.rows.map((entry) => entry.key);

  it("lists the shield at Lave for 1,500 credits, after Remove Missile and before Remove Laser, and not at raw 3", () => {
    const listed = keys(build(makeProfile()));
    expect(listed.indexOf("EQ_HEAT_SHIELD")).toBe(
      listed.indexOf("EQ_MISSILE_REMOVAL") + 1,
    );
    expect(listed.indexOf("EQ_WEAPON_NONE")).toBe(
      listed.indexOf("EQ_HEAT_SHIELD") + 1,
    );
    expect(keys(build(makeProfile(), BELOW_SALE_RAW))).not.toContain(
      "EQ_HEAT_SHIELD",
    );

    const shield = row(build(makeProfile()), "EQ_HEAT_SHIELD");
    expect(shield.name).toBe("External Heat Shielding");
    expect(shield.cost).toBe(15_000);
    expect(shield.priceText).toBe("1500.0 ₢");
    // The new commander's 100 credits do not cover it.
    expect(shield.reason).toBe("Not enough credits");
    expect(shield.confirmable).toBe(false);
  });

  it("is bought once: the row leaves the list and a second purchase changes nothing", () => {
    const rich = makeProfile({ credits: 1_000_000 });
    const bought = applyFit(rich, heatShield, context(laveTechLevelRaw));
    expect(bought.credits).toBe(1_000_000 - 15_000);
    expect(heatInsulationFor(bought.equipment, bought.damagedEquipment)).toBe(
      2,
    );
    expect(keys(build(bought))).not.toContain("EQ_HEAT_SHIELD");
    expect(applyFit(bought, heatShield, context(laveTechLevelRaw))).toBe(
      bought,
    );
  });

  it("shows a damaged shield as a repair row from raw 3, and the repair restores the insulation", () => {
    const rich = makeProfile({ credits: 1_000_000 });
    const bought = applyFit(rich, heatShield, context(laveTechLevelRaw));
    const damaged = applyEquipmentDamaged(bought, "EQ_HEAT_SHIELD");
    expect(heatInsulationFor(damaged.equipment, damaged.damagedEquipment)).toBe(
      1,
    );

    const listed = build(damaged);
    expect(keys(listed)).not.toContain("EQ_HEAT_SHIELD");
    const repair = row(listed, "EQ_HEAT_SHIELD@repair");
    expect(repair.label).toBe("Repair: External Heat Shielding");
    expect(repair.cost).toBe(7_500);
    expect(repair.verb).toBe("Repair");
    expect(repair.confirmable).toBe(true);
    expect(keys(build(damaged, BELOW_SALE_RAW))).toContain(
      "EQ_HEAT_SHIELD@repair",
    );
    expect(keys(build(damaged, BELOW_SALE_RAW - 1))).not.toContain(
      "EQ_HEAT_SHIELD@repair",
    );

    const repaired = applyRepair(
      damaged,
      heatShield,
      context(laveTechLevelRaw),
    );
    expect(repaired.credits).toBe(damaged.credits - 7_500);
    expect(
      heatInsulationFor(repaired.equipment, repaired.damagedEquipment),
    ).toBe(2);
    expect(
      keys(build(repaired)).some((key) => key.startsWith("EQ_HEAT_SHIELD")),
    ).toBe(false);
  });
});
