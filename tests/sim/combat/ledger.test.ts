// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The damage ledger (FOUND-19, D-12, D-13): `applyLedger` unit cases.
 *
 * The ledger lowers energy and reports the victims that reached 0, credited to
 * the first lethal record's source; it never marks anything dead (`killShip`
 * does, `tests/sim/world/kill.test.ts`) and never kills the player itself: a
 * lethal player record only sets `outcome.playerDeath` for `killPlayer`.
 */

import { describe, expect, it } from "vitest";

import {
  internalDamageSeed,
  internalDamageWork,
  rollInternalDamage,
} from "../../../src/sim/combat/internal-damage.js";
import type {
  InternalDamageFacts,
  InternalDamagePod,
} from "../../../src/sim/combat/internal-damage.js";
import { applyLedger } from "../../../src/sim/combat/ledger.js";
import type { HitReaction, HitRecord } from "../../../src/sim/combat/ledger.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import type { PlayerDeathCause, SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { identity, vec } from "../../../src/sim/math.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLANET_ID,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  SUN_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

function player(): FlightState {
  const state = initFlightState(layout);
  state.mode = "inFlight";
  state.position = vec(1e7, 0, 0);
  state.orientation = identity();
  return state;
}

function ship(
  world: World,
  energy: number,
  kind: "ship" | "cargo" | "wreckage" = "ship",
): number {
  const result = spawnEntity(
    world,
    {
      kind,
      specKey:
        kind === "ship" ? "adder" : kind === "cargo" ? "barrel" : "alloy",
      scanClass: "CLASS_NEUTRAL",
      position: vec(1e7, 0, -2000),
      orientation: identity(),
      radius: 30,
      maxEnergy: energy,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

function record(
  target: number,
  source: number,
  amount: number,
  kind: Exclude<HitRecord["kind"], "blast"> = "laser",
): HitRecord {
  return { kind, target, source, amount, sourcePosition: vec(1e7, 0, -2000) };
}

function energyOf(world: World, id: number): number {
  const entity = world.store.get(id);
  if (entity === undefined) throw new Error(`no entity ${id}`);
  return entity.energy;
}

function temperatureOf(world: World, id: number): number {
  const entity = world.store.get(id);
  if (entity === undefined) throw new Error(`no entity ${id}`);
  return entity.temperature;
}

/** `run` with the mass lookup that `resolveShots` builds from the NPC facts. */
function hitWithMasses(
  world: World,
  records: readonly HitRecord[],
  massOf: (id: number) => number,
): void {
  applyLedger(
    world,
    true,
    player(),
    createPlayerCombatState(),
    records,
    [],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    massOf,
  );
}

function run(
  world: World | undefined,
  records: readonly HitRecord[],
  options: { stepped?: boolean; combat?: boolean } = {},
): { lethal: ReturnType<typeof applyLedger>; events: SimEvent[] } {
  const events: SimEvent[] = [];
  const combat =
    options.combat === false ? undefined : createPlayerCombatState();
  const lethal = applyLedger(
    world,
    options.stepped ?? true,
    player(),
    combat,
    records,
    events,
  );
  return { lethal, events };
}

describe("applyLedger", () => {
  it("reports a lethal NPC record and writes the energy floored at 0", () => {
    const world = createWorld(1);
    const id = ship(world, 10);
    const { lethal, events } = run(world, [record(id, PLAYER_ID, 15)]);
    expect(lethal).toEqual([{ victim: id, killer: PLAYER_ID }]);
    expect(energyOf(world, id)).toBe(0);
    expect(events).toEqual([
      {
        kind: "shipHit",
        target: id,
        source: PLAYER_ID,
        amount: 15,
        shield: false,
      },
    ]);
  });

  it("marks nothing dead", () => {
    const world = createWorld(1);
    const id = ship(world, 10);
    run(world, [record(id, PLAYER_ID, 15)]);
    expect(world.store.get(id)?.dead).toBe(false);
  });

  it("gives one shipHit and one LethalHit for two records on one victim: the doomed victim takes no later record (ShipEntity.m:11420-11421)", () => {
    const world = createWorld(1);
    const a = ship(world, 100);
    const b = ship(world, 100);
    const victim = ship(world, 10);
    const { lethal, events } = run(world, [
      record(victim, a, 15),
      record(victim, b, 15),
    ]);
    expect(events).toEqual([
      { kind: "shipHit", target: victim, source: a, amount: 15, shield: false },
    ]);
    expect(lethal).toEqual([{ victim, killer: a }]);
    expect(energyOf(world, victim)).toBe(0);
  });

  it("still applies a later record on another victim after a doomed one", () => {
    const world = createWorld(1);
    const a = ship(world, 100);
    const doomed = ship(world, 10);
    const other = ship(world, 50);
    const { events } = run(world, [
      record(doomed, a, 15),
      record(doomed, a, 15),
      record(other, a, 15),
    ]);
    expect(
      events.flatMap((e) => (e.kind === "shipHit" ? [e.target] : [])),
    ).toEqual([doomed, other]);
    expect(energyOf(world, other)).toBe(35);
  });

  it("gives a buoy doomed earlier in the call no later shipHit either", () => {
    const world = createWorld(1);
    const { lethal, events } = run(world, [
      record(STATION_NAV_BUOY_ID, PLAYER_ID, 1e12),
      record(STATION_NAV_BUOY_ID, PLAYER_ID, 15),
    ]);
    expect(lethal).toEqual([
      { victim: STATION_NAV_BUOY_ID, killer: PLAYER_ID },
    ]);
    expect(events.filter((e) => e.kind === "shipHit")).toHaveLength(1);
  });

  it("credits the second source when the first record is not lethal", () => {
    const world = createWorld(1);
    const a = ship(world, 100);
    const b = ship(world, 100);
    const victim = ship(world, 20);
    const { lethal } = run(world, [
      record(victim, a, 6),
      record(victim, b, 15),
    ]);
    expect(lethal).toEqual([{ victim, killer: b }]);
    expect(energyOf(world, victim)).toBe(0);
  });

  it("gives a mutual A to B and B to A two LethalHits, each crediting the other", () => {
    const world = createWorld(1);
    const a = ship(world, 5);
    const b = ship(world, 5);
    const { lethal } = run(world, [record(b, a, 6), record(a, b, 6)]);
    expect(lethal).toEqual([
      { victim: a, killer: b },
      { victim: b, killer: a },
    ]);
    expect(world.store.get(a)?.dead).toBe(false);
    expect(world.store.get(b)?.dead).toBe(false);
  });

  it("sums the damage of queued records in order", () => {
    const world = createWorld(1);
    const victim = ship(world, 100);
    const { lethal, events } = run(world, [
      record(victim, PLAYER_ID, 15),
      record(victim, PLAYER_ID, 15),
      record(victim, PLAYER_ID, 6),
    ]);
    expect(lethal).toEqual([]);
    expect(energyOf(world, victim)).toBe(64);
    expect(events).toHaveLength(3);
  });

  it("returns the lethal hits sorted by victim id", () => {
    const world = createWorld(1);
    const first = ship(world, 5);
    const second = ship(world, 5);
    const { lethal } = run(world, [
      record(second, PLAYER_ID, 15),
      record(first, PLAYER_ID, 15),
    ]);
    expect(lethal.map((hit) => hit.victim)).toEqual([first, second]);
  });

  it("routes a lethal player record through the shields, floors the bank at 0 and sets the death outcome with the source's key", () => {
    const world = createWorld(1);
    const adder = ship(world, 100);
    const combat = createPlayerCombatState();
    combat.fwdShield = 0;
    combat.energy = 5;
    const events: SimEvent[] = [];
    const outcome: { playerDeath?: PlayerDeathCause } = {};
    const lethal = applyLedger(
      world,
      true,
      player(),
      combat,
      [record(PLAYER_ID, adder, 100)],
      events,
      undefined,
      outcome,
    );
    // The ledger marks no ship dead for the player: the list stays empty.
    expect(lethal).toEqual([]);
    expect(combat.energy).toBe(0);
    expect(outcome.playerDeath).toEqual({ damage: "laser", culprit: "adder" });
    expect(events).toEqual([
      {
        kind: "shipHit",
        target: PLAYER_ID,
        source: adder,
        amount: 100,
        shield: false,
      },
    ]);
  });

  it("without an outcome the same record keeps the old result: the floor and the array", () => {
    const world = createWorld(1);
    const combat = createPlayerCombatState();
    combat.fwdShield = 0;
    combat.energy = 5;
    const events: SimEvent[] = [];
    const lethal = applyLedger(
      world,
      true,
      player(),
      combat,
      [record(PLAYER_ID, 999, 100)],
      events,
    );
    expect(lethal).toEqual([]);
    expect(combat.energy).toBe(0);
    expect(events).toEqual([
      {
        kind: "shipHit",
        target: PLAYER_ID,
        source: 999,
        amount: 100,
        shield: false,
      },
    ]);
  });

  it("kills when the damage past the shield equals the bank (Oolite energy <= 0.0, QUAL-11)", () => {
    const world = createWorld(1);
    const adder = ship(world, 100);
    // The forward shield takes 4 of the 9; the 5 past it equal the bank of 5.
    const equal = createPlayerCombatState();
    equal.fwdShield = 4;
    equal.energy = 5;
    const outcome: { playerDeath?: PlayerDeathCause } = {};
    applyLedger(
      world,
      true,
      player(),
      equal,
      [record(PLAYER_ID, adder, 9)],
      [],
      undefined,
      outcome,
    );
    expect(equal.energy).toBe(0);
    expect(outcome.playerDeath).toEqual({ damage: "laser", culprit: "adder" });

    // One short of the bank leaves the player alive with 1 energy.
    const short = createPlayerCombatState();
    short.fwdShield = 4;
    short.energy = 5;
    const none: { playerDeath?: PlayerDeathCause } = {};
    applyLedger(
      world,
      true,
      player(),
      short,
      [record(PLAYER_ID, adder, 8)],
      [],
      undefined,
      none,
    );
    expect(short.energy).toBe(1);
    expect(none.playerDeath).toBeUndefined();
  });

  it("never kills when the shield absorbs all of the damage, also at bank 0 (QUAL-11)", () => {
    const world = createWorld(1);
    const adder = ship(world, 100);
    const combat = createPlayerCombatState();
    combat.fwdShield = 50;
    combat.energy = 0;
    const events: SimEvent[] = [];
    const outcome: { playerDeath?: PlayerDeathCause } = {};
    applyLedger(
      world,
      true,
      player(),
      combat,
      [record(PLAYER_ID, adder, 50)],
      events,
      undefined,
      outcome,
    );
    expect(outcome.playerDeath).toBeUndefined();
    expect(combat.fwdShield).toBe(0);
    expect(combat.energy).toBe(0);
    expect(events).toMatchObject([{ kind: "shipHit", shield: true }]);
  });

  it("lets the shield take a player hit and reports shield true", () => {
    const world = createWorld(1);
    const combat = createPlayerCombatState();
    const events: SimEvent[] = [];
    applyLedger(
      world,
      true,
      player(),
      combat,
      [record(PLAYER_ID, 999, 6)],
      events,
    );
    expect(events).toMatchObject([{ kind: "shipHit", shield: true }]);
    expect(combat.energy).toBe(256);
  });

  it("routes a scrape on the player through the shield on the source's side, with no cabin heat, and a scrape past the bank sets the death outcome (CBT-18)", () => {
    const world = createWorld(1);
    // The source is 2,000 m ahead: the forward shield takes it first.
    const combat = createPlayerCombatState();
    const events: SimEvent[] = [];
    const lethal = applyLedger(
      world,
      true,
      player(),
      combat,
      [record(PLAYER_ID, 999, 20, "scrape")],
      events,
    );
    expect(lethal).toEqual([]);
    expect(combat.fwdShield).toBe(108);
    expect(combat.aftShield).toBe(128);
    expect(combat.energy).toBe(256);
    expect(combat.cabinTemp).toBe(60);
    expect(events).toEqual([
      {
        kind: "shipHit",
        target: PLAYER_ID,
        source: 999,
        amount: 20,
        shield: true,
      },
    ]);

    // A scrape far above shield and energy floors the energy at 0, unheated,
    // and names the nav buoy as the culprit.
    const outcome: { playerDeath?: PlayerDeathCause } = {};
    const lethal2 = applyLedger(
      world,
      true,
      player(),
      combat,
      [record(PLAYER_ID, STATION_NAV_BUOY_ID, 1000, "scrape")],
      events,
      undefined,
      outcome,
    );
    expect(lethal2).toEqual([]);
    expect(combat.energy).toBe(0);
    expect(combat.cabinTemp).toBe(60);
    expect(outcome.playerDeath).toEqual({ damage: "scrape", culprit: "buoy" });
  });

  it("a laser on the player still heats the cabin (routeDamage)", () => {
    const world = createWorld(1);
    const combat = createPlayerCombatState();
    applyLedger(
      world,
      true,
      player(),
      combat,
      [record(PLAYER_ID, 999, 300, "laser")],
      [],
    );
    expect(combat.cabinTemp).toBeGreaterThan(60);
  });

  it("a scrape on a ship lowers its energy as a laser record does", () => {
    const world = createWorld(1);
    const id = ship(world, 10);
    const { lethal, events } = run(world, [
      record(id, PLAYER_ID, 15, "scrape"),
    ]);
    expect(lethal).toEqual([{ victim: id, killer: PLAYER_ID }]);
    expect(energyOf(world, id)).toBe(0);
    expect(events).toMatchObject([
      { kind: "shipHit", target: id, shield: false },
    ]);
  });

  it("skips a player record when there is no combat state", () => {
    const world = createWorld(1);
    const { lethal, events } = run(world, [record(PLAYER_ID, 101, 6)], {
      combat: false,
    });
    expect(lethal).toEqual([]);
    expect(events).toEqual([]);
  });

  it("skips a missing, dead or wreckage target; the station only absorbs, a buoy holds the damage, cargo takes it", () => {
    const world = createWorld(1);
    const dead = ship(world, 10);
    world.store.kill(dead);
    const cargo = ship(world, 10, "cargo");
    const wreck = ship(world, 10, "wreckage");
    const { lethal, events } = run(world, [
      record(9999, PLAYER_ID, 15),
      record(dead, PLAYER_ID, 15),
      record(MAIN_STATION_ID, PLAYER_ID, 15),
      record(WITCHPOINT_BUOY_ID, PLAYER_ID, 15),
      record(STATION_NAV_BUOY_ID, PLAYER_ID, 15),
      record(cargo, PLAYER_ID, 15),
      record(wreck, PLAYER_ID, 15),
    ]);
    // Plan 18-15 (D-07): a pod or plate takes the ship energy path.
    expect(lethal).toEqual([{ victim: cargo, killer: PLAYER_ID }]);
    // Plan 18-04: the station is a static target (A6): one shipHit, no write.
    // Plan 18-05: each buoy takes the hit into its static health.
    expect(events).toEqual(
      [MAIN_STATION_ID, WITCHPOINT_BUOY_ID, STATION_NAV_BUOY_ID, cargo].map(
        (target) => ({
          kind: "shipHit",
          target,
          source: PLAYER_ID,
          amount: 15,
          shield: false,
        }),
      ),
    );
    expect(world.staticHealth).toEqual({
      station: 25000,
      witchpoint: 235,
      navBuoy: 235,
    });
    expect(energyOf(world, cargo)).toBe(0);
    // A wreck is never a target (ShipEntity.m:1858-1868): its lifetime stays.
    expect(energyOf(world, wreck)).toBe(10);
  });

  it("a pod or plate at energy 1 is collected by one pulse, credited to an NPC shooter", () => {
    const world = createWorld(1);
    const npc = ship(world, 85);
    const pod = ship(world, 1, "cargo");
    const { lethal, events } = run(world, [record(pod, npc, 15)]);
    expect(lethal).toEqual([{ victim: pod, killer: npc }]);
    expect(events).toEqual([
      { kind: "shipHit", target: pod, source: npc, amount: 15, shield: false },
    ]);
    expect(Object.is(energyOf(world, pod), 0)).toBe(true);
    // The ledger marks nothing dead.
    expect(world.store.get(pod)?.dead).toBe(false);
  });

  it("skips amounts that are NaN, Infinity, 0 and -1", () => {
    const world = createWorld(1);
    const victim = ship(world, 10);
    const { lethal, events } = run(
      world,
      [Number.NaN, Number.POSITIVE_INFINITY, 0, -1].map((amount) =>
        record(victim, PLAYER_ID, amount),
      ),
    );
    expect(lethal).toEqual([]);
    expect(events).toEqual([]);
    expect(energyOf(world, victim)).toBe(10);
  });

  it("skips NPC targets when the world was not stepped or is missing", () => {
    const world = createWorld(1);
    const victim = ship(world, 10);
    const records = [record(victim, PLAYER_ID, 15)];
    expect(run(world, records, { stepped: false })).toEqual({
      lethal: [],
      events: [],
    });
    expect(energyOf(world, victim)).toBe(10);
    expect(run(undefined, records)).toEqual({ lethal: [], events: [] });
  });

  it("credits NO_ENTITY for a missing source and for a source equal to the victim", () => {
    const world = createWorld(1);
    const orphan = ship(world, 5);
    const selfHit = ship(world, 5);
    const { lethal } = run(world, [
      record(orphan, 9999, 15),
      record(selfHit, selfHit, 15),
    ]);
    expect(lethal).toEqual([
      { victim: orphan, killer: NO_ENTITY },
      { victim: selfHit, killer: NO_ENTITY },
    ]);
  });

  it("treats a non-finite stored energy as 0 and still floors at 0", () => {
    const world = createWorld(1);
    const victim = ship(world, 10);
    (world.store.get(victim) as { energy: number }).energy = Number.NaN;
    const { lethal } = run(world, [record(victim, PLAYER_ID, 6)]);
    expect(lethal).toEqual([{ victim, killer: PLAYER_ID }]);
    expect(energyOf(world, victim)).toBe(0);
  });
});

/**
 * Contact with the planet or the sun (DEATH-03, Phase 29): the entity half of
 * the branch, with hand-built records as the pass queues them, amount 0. The
 * player's half runs through the pass in `stellar.test.ts`.
 */
describe("applyLedger stellar records", () => {
  it("should collect a ship and a pod once each, with nobody credited and no hit event", () => {
    const world = createWorld(1);
    const trader = ship(world, 100);
    const pod = ship(world, 1, "cargo");

    const { lethal, events } = run(world, [
      record(trader, PLANET_ID, 0, "stellar"),
      record(pod, SUN_ID, 0, "stellar"),
      record(trader, SUN_ID, 0, "stellar"),
    ]);

    expect(lethal).toEqual([
      { victim: trader, killer: NO_ENTITY },
      { victim: pod, killer: NO_ENTITY },
    ]);
    expect(events).toEqual([]);
    expect([energyOf(world, trader), energyOf(world, pod)]).toEqual([0, 0]);
    // The ledger marks nothing dead.
    expect(world.store.get(trader)?.dead).toBe(false);
  });

  it("should keep the killer of an earlier lethal laser record of the same call", () => {
    const world = createWorld(1);
    const victim = ship(world, 10);

    const { lethal } = run(world, [
      record(victim, PLAYER_ID, 15),
      record(victim, PLANET_ID, 0, "stellar"),
    ]);

    expect(lethal).toEqual([{ victim, killer: PLAYER_ID }]);
  });

  it("should kill a pod in tow: the pass decided who touched, the ledger asks for the kind only", () => {
    const world = createWorld(1);
    const pod = ship(world, 1, "cargo");
    const entity = world.store.get(pod);
    if (entity === undefined) throw new Error("no pod");
    entity.nav.behaviour = "TRACTORED";

    const { lethal } = run(world, [record(pod, PLANET_ID, 0, "stellar")]);

    expect(lethal).toEqual([{ victim: pod, killer: NO_ENTITY }]);
  });

  it("should skip a wreck, a buoy, the station and a missing id", () => {
    const world = createWorld(1);
    const wreck = ship(world, 10, "wreckage");
    const buoyHealth = { ...world.staticHealth };

    const result = run(
      world,
      [wreck, STATION_NAV_BUOY_ID, MAIN_STATION_ID, 9999].map((target) =>
        record(target, PLANET_ID, 0, "stellar"),
      ),
    );

    expect(result).toEqual({ lethal: [], events: [] });
    expect(energyOf(world, wreck)).toBe(10);
    expect(world.staticHealth).toEqual(buoyHealth);
  });

  it("should do nothing to a ship on a tick that did not step the world, or with no world", () => {
    const world = createWorld(1);
    const trader = ship(world, 100);
    const records = [record(trader, PLANET_ID, 0, "stellar")];

    expect(run(world, records, { stepped: false })).toEqual({
      lethal: [],
      events: [],
    });
    expect(run(undefined, records)).toEqual({ lethal: [], events: [] });
    expect(energyOf(world, trader)).toBe(100);
  });

  it("should skip the player when there is no combat state", () => {
    expect(
      run(undefined, [record(PLAYER_ID, SUN_ID, 0, "stellar")], {
        combat: false,
      }),
    ).toEqual({ lethal: [], events: [] });
  });
});

describe("applyLedger heat records", () => {
  it("should drain both shields alike and kill by the bank, naming the body", () => {
    const { combat, outcome } = burn([heat(600, SUN_ID)]);

    expect([combat.fwdShield, combat.aftShield, combat.energy]).toEqual([
      0, 0, 0,
    ]);
    expect(outcome.playerDeath).toEqual({ damage: "heat", culprit: "sun" });
  });

  it("should name no culprit when no body is the source", () => {
    const { outcome } = burn([heat(600, NO_ENTITY)]);

    expect(outcome.playerDeath).toEqual({ damage: "heat" });
  });

  it("should not kill while the bank holds, and kill when it reaches 0 exactly", () => {
    // 2 * 128 of shield, then 256 of energy.
    expect(burn([heat(511, SUN_ID)]).combat.energy).toBe(1);
    expect(burn([heat(511, SUN_ID)]).outcome).toEqual({});
    expect(burn([heat(512, SUN_ID)]).outcome.playerDeath?.damage).toBe("heat");
  });

  it("should post no hit, make no reaction and roll no internal damage", () => {
    for (let tick = 0; tick < 50; tick += 1) {
      const { combat, events, reactions } = burn([heat(400, SUN_ID)], tick);

      expect(combat.energy).toBe(112);
      expect(events).toEqual([]);
      expect(reactions).toEqual([]);
      expect(combat.hold).toEqual([{ commodity: "food", amount: 1 }]);
    }
  });

  it("should ignore heat after a lethal laser hit of the same call, and the other way round", () => {
    const laser = record(PLAYER_ID, NO_ENTITY, 600);

    expect(burn([laser, heat(600, SUN_ID)]).outcome.playerDeath).toEqual({
      damage: "laser",
    });
    const heatFirst = burn([heat(600, SUN_ID), laser]);
    expect(heatFirst.outcome.playerDeath).toEqual({
      damage: "heat",
      culprit: "sun",
    });
    expect(heatFirst.events).toEqual([]);
  });

  it("should skip the player when there is no combat state", () => {
    expect(run(undefined, [heat(600, SUN_ID)], { combat: false })).toEqual({
      lethal: [],
      events: [],
    });
  });

  function heat(amount: number, source: number): HitRecord {
    return record(PLAYER_ID, source, amount, "heat");
  }

  /** One ledger call on a new ship with a pod and an item that always breaks. */
  function burn(records: readonly HitRecord[], tick = 0) {
    const combat = createPlayerCombatState();
    combat.hold = [{ commodity: "food", amount: 1 }];
    const flight = player();
    flight.tick = tick;
    const events: SimEvent[] = [];
    const reactions: HitReaction[] = [];
    const outcome: { playerDeath?: PlayerDeathCause } = {};
    applyLedger(
      createWorld(1),
      true,
      flight,
      combat,
      records,
      events,
      { items: [{ key: "k_ecm", damageProbability: 1 }], capacityPods: 20 },
      outcome,
      reactions,
    );
    return { combat, events, outcome, reactions };
  }
});

describe("applyLedger records on the player (Phase 31, D-05)", () => {
  /** One ledger call of `records` on a ship with 3 energy and no shields. */
  function hit(mode: FlightState["mode"], records: readonly HitRecord[]) {
    const combat = createPlayerCombatState();
    combat.fwdShield = 0;
    combat.aftShield = 0;
    combat.energy = 3;
    combat.hold = [{ commodity: "food", amount: 1 }];
    const before = structuredClone(combat);
    const flight = player();
    flight.mode = mode;
    const events: SimEvent[] = [];
    const reactions: HitReaction[] = [];
    const outcome: { playerDeath?: PlayerDeathCause } = {};
    const lethal = applyLedger(
      createWorld(1),
      true,
      flight,
      combat,
      records,
      events,
      { items: [{ key: "k_ecm", damageProbability: 1 }], capacityPods: 20 },
      outcome,
      reactions,
    );
    return { combat, before, events, reactions, outcome, lethal };
  }

  const RECORDS: readonly (readonly [string, HitRecord])[] = [
    ["laser", record(PLAYER_ID, NO_ENTITY, 600)],
    ["scrape", record(PLAYER_ID, NO_ENTITY, 600, "scrape")],
    ["heat", record(PLAYER_ID, SUN_ID, 600, "heat")],
    ["stellar", record(PLAYER_ID, PLANET_ID, 0, "stellar")],
  ];

  it.each(RECORDS)(
    "should apply no %s record to a player in the escape pod",
    (_kind, lethalRecord) => {
      const { combat, before, events, reactions, outcome, lethal } = hit(
        "escapePod",
        [lethalRecord],
      );

      expect(combat).toEqual(before);
      expect(events).toEqual([]);
      expect(reactions).toEqual([]);
      expect(outcome).toEqual({});
      expect(lethal).toEqual([]);
    },
  );

  it.each(RECORDS)(
    "should kill a player in flight with the same %s record",
    (_kind, lethalRecord) => {
      const { combat, outcome } = hit("inFlight", [lethalRecord]);

      expect(combat.energy).toBe(0);
      expect(outcome.playerDeath).toBeDefined();
    },
  );
});

describe("applyLedger laser heat on NPC ships (AI-16, ShipEntity.m:11432-11440)", () => {
  it("should warm a ship by half the damage without a mass lookup", () => {
    const world = createWorld(1);
    const id = ship(world, 500);

    run(world, [record(id, PLAYER_ID, 100)]);

    expect(temperatureOf(world, id)).toBe(110);
  });

  it("should divide the heat by the ship's insulation", () => {
    const world = createWorld(1);
    const id = ship(world, 500);
    world.store.get(id)!.heatInsulation = 6;

    run(world, [record(id, PLAYER_ID, 100)]);

    expect(temperatureOf(world, id)).toBe(Math.fround(60 + 50 / 6));
  });

  it("should read the mass from the lookup: a hull above 400,000 warms less", () => {
    const world = createWorld(1);
    const id = ship(world, 500);

    hitWithMasses(world, [record(id, PLAYER_ID, 100)], () => 800_000);

    expect(temperatureOf(world, id)).toBe(85);
  });

  it("should take the light hull's factor for a mass of 0", () => {
    const world = createWorld(1);
    const id = ship(world, 500);

    hitWithMasses(world, [record(id, PLAYER_ID, 100)], () => 0);

    expect(temperatureOf(world, id)).toBe(110);
  });

  it("should stop at 256 and never go above", () => {
    const world = createWorld(1);
    const id = ship(world, 5_000);
    world.store.get(id)!.temperature = 250;

    run(world, [record(id, PLAYER_ID, 100), record(id, PLAYER_ID, 100)]);

    expect(temperatureOf(world, id)).toBe(256);
  });

  it("should warm a ship that the hit kills too", () => {
    const world = createWorld(1);
    const id = ship(world, 10);

    const { lethal } = run(world, [record(id, PLAYER_ID, 100)]);

    expect(lethal).toEqual([{ victim: id, killer: PLAYER_ID }]);
    expect(temperatureOf(world, id)).toBe(110);
  });

  it("should warm nobody with a scrape, and no pod with a laser", () => {
    const world = createWorld(1);
    const scraped = ship(world, 500);
    const pod = ship(world, 500, "cargo");

    run(world, [
      record(scraped, PLAYER_ID, 100, "scrape"),
      record(pod, PLAYER_ID, 100),
    ]);

    expect(temperatureOf(world, scraped)).toBe(60);
    expect(temperatureOf(world, pod)).toBe(60);
  });
});

describe("applyLedger heat records on ships (AI-16, Phase 30, D-09)", () => {
  it("should lower the energy and post no hit while the ship holds", () => {
    const world = createWorld(1);
    const id = ship(world, 10);

    const { lethal, events } = run(world, [record(id, SUN_ID, 4, "heat")]);

    expect(energyOf(world, id)).toBe(6);
    expect(lethal).toEqual([]);
    expect(events).toEqual([]);
  });

  it("should credit nobody, whatever the record's source", () => {
    for (const source of ["sun", "player", "ship"] as const) {
      const world = createWorld(1);
      const burning = ship(world, 10);
      const shooter = ship(world, 10);
      const id =
        source === "sun" ? SUN_ID : source === "player" ? PLAYER_ID : shooter;

      const { lethal } = run(world, [record(burning, id, 10, "heat")]);

      expect(lethal, source).toEqual([{ victim: burning, killer: NO_ENTITY }]);
    }
  });

  it("should make no reaction", () => {
    const world = createWorld(1);
    const id = ship(world, 10);
    const reactions: HitReaction[] = [];

    applyLedger(
      world,
      true,
      player(),
      createPlayerCombatState(),
      [record(id, PLAYER_ID, 20, "heat")],
      [],
      undefined,
      undefined,
      reactions,
    );

    expect(reactions).toEqual([]);
  });

  it("should count a doomed ship once and skip a later laser on it", () => {
    const world = createWorld(1);
    const id = ship(world, 10);

    const { lethal, events } = run(world, [
      record(id, SUN_ID, 20, "heat"),
      record(id, SUN_ID, 20, "heat"),
      record(id, PLAYER_ID, 15),
    ]);

    expect(lethal).toEqual([{ victim: id, killer: NO_ENTITY }]);
    expect(events).toEqual([]);
  });

  it("should heat no pod, plate or wreck, and nothing on a world that was not stepped", () => {
    const world = createWorld(1);
    const pod = ship(world, 1, "cargo");
    const wreck = ship(world, 1, "wreckage");
    const cobra = ship(world, 10);

    run(world, [
      record(pod, SUN_ID, 5, "heat"),
      record(wreck, SUN_ID, 5, "heat"),
    ]);
    run(world, [record(cobra, SUN_ID, 5, "heat")], { stepped: false });

    expect(energyOf(world, pod)).toBe(1);
    expect(energyOf(world, wreck)).toBe(1);
    expect(energyOf(world, cobra)).toBe(10);
  });
});

describe("applyLedger laser heat and the insulation (CBT-13)", () => {
  /** One laser hit that overflows a spent shield, at the given insulation. */
  function hit(insulation?: number) {
    const combat = createPlayerCombatState();
    combat.fwdShield = 0;
    const events: SimEvent[] = [];
    const args = [
      undefined,
      true,
      player(),
      combat,
      [record(PLAYER_ID, NO_ENTITY, 40)],
      events,
      undefined,
      undefined,
      undefined,
      undefined,
    ] as const;
    if (insulation === undefined) applyLedger(...args);
    else applyLedger(...args, insulation);
    return { combat, events };
  }

  it("should heat by half as much with insulation 2 and change nothing else", () => {
    const bare = hit(1);
    const shielded = hit(2);

    expect(bare.combat.cabinTemp).toBe(80);
    expect(shielded.combat.cabinTemp).toBe(70);
    expect(shielded.combat.energy).toBe(bare.combat.energy);
    expect(shielded.combat.fwdShield).toBe(bare.combat.fwdShield);
    expect(shielded.combat.aftShield).toBe(bare.combat.aftShield);
    expect(shielded.events).toEqual(bare.events);
  });

  it("should heat like insulation 1 when none is passed", () => {
    expect(hit().combat.cabinTemp).toBe(hit(1).combat.cabinTemp);
  });

  it("should heat both hits of one call by half when the first breaks the shield", () => {
    const facts: InternalDamageFacts = {
      items: [{ key: "EQ_HEAT_SHIELD", damageProbability: 1 }],
      capacityPods: 20,
    };
    const hits = [
      record(PLAYER_ID, NO_ENTITY, 40),
      record(PLAYER_ID, NO_ENTITY, 40),
    ];
    // Spent shields, so each hit overflows: 40 * 0.5 / 2 = 10 degrees a hit.
    const callAt = (tick: number, insulation: number) => {
      const combat = createPlayerCombatState();
      combat.fwdShield = 0;
      combat.aftShield = 0;
      const flight = player();
      flight.tick = tick;
      const events: SimEvent[] = [];
      applyLedger(
        createWorld(1),
        true,
        flight,
        combat,
        hits,
        events,
        facts,
        undefined,
        undefined,
        undefined,
        insulation,
      );
      return { combat, events };
    };
    // The first tick whose roll after the first hit breaks the shield.
    let tick = 0;
    while (
      !callAt(tick, 2).events.some((event) => event.kind === "equipmentDamaged")
    ) {
      tick += 1;
      if (tick > 500) throw new Error("vacuity guard: the shield never breaks");
    }

    const { combat, events } = callAt(tick, 2);

    // The break comes after the first hit, and the second still heats by half.
    expect(events.map((event) => event.kind)).toEqual([
      "shipHit",
      "equipmentDamaged",
      "shipHit",
    ]);
    expect(combat.cabinTemp).toBe(80);
    // Not vacuous: at insulation 1 both hits heat in full.
    expect(callAt(tick, 1).combat.cabinTemp).toBe(100);
  });
});

/**
 * Internal damage on the player's records (CBT-08, D-01, plan 19-04): the
 * ledger's roll against an oracle that calls the 19-02 module directly on ONE
 * stream (`() => rngNext(rng)` over one `RngState`, never a state per call).
 */
describe("applyLedger internal damage", () => {
  const KEYS = ["k_ecm", "k_scoop", "k_pod", "k_unit"] as const;
  const FACTS: InternalDamageFacts = {
    items: KEYS.map((key) => ({ key, damageProbability: 1 })),
    capacityPods: 20,
  };
  /** A stored hold of three pods (Phase 24, D-01: the facts carry none). */
  const THREE_PODS: readonly InternalDamagePod[] = [
    { commodity: "food", amount: 1 },
    { commodity: "food", amount: 1 },
    { commodity: "food", amount: 1 },
  ];

  function bareCombat(shield = 0) {
    const combat = createPlayerCombatState();
    combat.fwdShield = shield;
    combat.aftShield = shield;
    return combat;
  }

  function runDamage(
    records: readonly HitRecord[],
    tick: number,
    facts: InternalDamageFacts | undefined,
    options: {
      world?: World | undefined;
      shield?: number;
      /** The stored hold (D-01); the roll's pods come from it. */
      hold?: { commodity: string; amount: number }[];
    } = {},
  ): SimEvent[] {
    const events: SimEvent[] = [];
    const flight = player();
    flight.tick = tick;
    const world = "world" in options ? options.world : createWorld(1);
    const combat = bareCombat(options.shield ?? 0);
    if (options.hold !== undefined) combat.hold = options.hold;
    applyLedger(world, true, flight, combat, records, events, facts);
    return events;
  }

  function hit(amount: number): SimEvent {
    return {
      kind: "shipHit",
      target: PLAYER_ID,
      source: 9,
      amount,
      shield: false,
    };
  }

  /** The events of the ledger, built by hand: one stream, one work copy. */
  function oracle(
    tick: number,
    facts: InternalDamageFacts,
    applied: readonly number[],
    pods: readonly InternalDamagePod[] = [],
  ): SimEvent[][] {
    const rng = createRngState(
      internalDamageSeed(createWorld(1).worldSeed, tick),
    );
    const work = internalDamageWork(
      facts,
      pods.map((pod) => ({ ...pod })),
    );
    return applied.map((amount) => {
      const out: SimEvent[] = [];
      rollInternalDamage(amount, work, () => rngNext(rng), out);
      return out;
    });
  }

  function firstTick(
    predicate: (tick: number) => boolean,
    limit: number,
  ): number {
    for (let tick = 0; tick < limit; tick += 1) {
      if (predicate(tick)) return tick;
    }
    throw new Error("vacuity guard: no tick found");
  }

  it("rolls after a laser hit that leaves energy: shipHit, then the oracle's events", () => {
    const tick = firstTick(
      (t) =>
        oracle(t, FACTS, [96])[0]?.some(
          (e) => e.kind === "equipmentDamaged",
        ) === true,
      200,
    );
    const expected = oracle(tick, FACTS, [96])[0] ?? [];
    const events = runDamage([record(PLAYER_ID, 9, 96)], tick, FACTS);
    expect(events).toEqual([hit(96), ...expected]);
    expect(events[1]?.kind).toBe("equipmentDamaged");
    expect(KEYS).toContain((events[1] as { key: string }).key);
  });

  it("draws nothing for a laser hit that empties the bank (energy <= 0)", () => {
    // The same tick would roll for a scrape of the same size (below).
    const tick = firstTick(
      (t) => (oracle(t, FACTS, [320])[0]?.length ?? 0) > 0,
      200,
    );
    expect(runDamage([record(PLAYER_ID, 9, 320)], tick, FACTS)).toEqual([
      hit(320),
    ]);
  });

  it("still rolls for a scrape that brings the energy to 0", () => {
    const tick = firstTick(
      (t) => (oracle(t, FACTS, [320])[0]?.length ?? 0) > 0,
      200,
    );
    const expected = oracle(tick, FACTS, [320])[0] ?? [];
    const events = runDamage(
      [record(PLAYER_ID, 9, 320, "scrape")],
      tick,
      FACTS,
    );
    expect(events).toEqual([hit(320), ...expected]);
    expect(expected.length).toBeGreaterThan(0);
  });

  /** The lethal record of the two cases below, with the death outcome kept. */
  function runLethal(
    kind: Exclude<HitRecord["kind"], "blast">,
    tick: number,
  ): { events: SimEvent[]; outcome: { playerDeath?: PlayerDeathCause } } {
    const events: SimEvent[] = [];
    const outcome: { playerDeath?: PlayerDeathCause } = {};
    const flight = player();
    flight.tick = tick;
    applyLedger(
      createWorld(1),
      true,
      flight,
      bareCombat(0),
      [record(PLAYER_ID, 9, 320, kind)],
      events,
      FACTS,
      outcome,
    );
    return { events, outcome };
  }

  it("a lethal scrape still rolls its internal damage on the death tick", () => {
    // Wegolite's kept gate, NOT Oolite's result for equipment: Oolite's
    // `getDestroyedBy:` removes every item of equipment (`PlayerEntity.m:6220`)
    // before the scrape's roll loop (`PlayerEntity.m:5746-5752`), so only cargo
    // can still be destroyed there. The roll here can post an `equipmentDamaged`
    // on the death tick, an artefact that is never saved (a dead state is never
    // saved). Recorded in 20-10's DIV-8 row.
    const tick = firstTick(
      (t) => (oracle(t, FACTS, [320])[0]?.length ?? 0) > 0,
      200,
    );
    const expected = oracle(tick, FACTS, [320])[0] ?? [];
    const { events, outcome } = runLethal("scrape", tick);
    expect(outcome.playerDeath).toEqual({ damage: "scrape" });
    expect(expected.length).toBeGreaterThan(0);
    expect(events).toEqual([hit(320), ...expected]);
  });

  it("a lethal laser rolls nothing: the player is dead, as in Oolite (PlayerEntity.m:5683-5697)", () => {
    // The same tick rolls for a scrape of the same size (the case above).
    const tick = firstTick(
      (t) => (oracle(t, FACTS, [320])[0]?.length ?? 0) > 0,
      200,
    );
    const { events, outcome } = runLethal("laser", tick);
    expect(outcome.playerDeath).toEqual({ damage: "laser" });
    expect(events).toEqual([hit(320)]);
  });

  it("draws nothing for a hit the shield absorbed entirely", () => {
    for (let tick = 0; tick < 50; tick += 1) {
      expect(
        runDamage([record(PLAYER_ID, 9, 96)], tick, FACTS, { shield: 256 }),
      ).toEqual([{ ...hit(96), shield: true }]);
    }
  });

  it("is the pre-change output without facts or without a world", () => {
    for (let tick = 0; tick < 50; tick += 1) {
      expect(runDamage([record(PLAYER_ID, 9, 96)], tick, undefined)).toEqual([
        hit(96),
      ]);
      expect(
        runDamage([record(PLAYER_ID, 9, 96)], tick, FACTS, {
          world: undefined,
        }),
      ).toEqual([hit(96)]);
    }
  });

  it("shares one stream and one work copy between the records of a call", () => {
    const one: InternalDamageFacts = {
      items: [{ key: "k_ecm", damageProbability: 1 }],
      capacityPods: 20,
    };
    let damagedTicks = 0;
    let naiveDoubles = 0;
    for (let tick = 0; tick < 4000; tick += 1) {
      const [first, second] = oracle(tick, one, [96, 96]);
      const events = runDamage(
        [record(PLAYER_ID, 9, 96), record(PLAYER_ID, 9, 96)],
        tick,
        one,
      );
      expect(events).toEqual([
        hit(96),
        ...(first ?? []),
        hit(96),
        ...(second ?? []),
      ]);
      const damaged = events.filter((e) => e.kind === "equipmentDamaged");
      expect(damaged.length).toBeLessThanOrEqual(1);
      if (damaged.length === 1) damagedTicks += 1;
      // A fresh work copy per record would damage the one item twice.
      const rng = createRngState(
        internalDamageSeed(createWorld(1).worldSeed, tick),
      );
      let count = 0;
      for (let i = 0; i < 2; i += 1) {
        const out: SimEvent[] = [];
        rollInternalDamage(
          96,
          internalDamageWork(one, []),
          () => rngNext(rng),
          out,
        );
        count += out.filter((e) => e.kind === "equipmentDamaged").length;
      }
      if (count === 2) naiveDoubles += 1;
    }
    expect(damagedTicks).toBeGreaterThan(0);
    expect(naiveDoubles).toBeGreaterThan(0);
  });

  it("reads the stream from where a capped first record stopped (E-167)", () => {
    const records = [
      record(PLAYER_ID, 9, 8224, "scrape"),
      record(PLAYER_ID, 9, 64, "scrape"),
    ];
    for (let tick = 0; tick < 20; tick += 1) {
      const [first, second] = oracle(tick, FACTS, [8224, 64], THREE_PODS);
      // The pods ride in the stored hold (D-01, R3-3); the facts carry none.
      const hold = THREE_PODS.map((pod) => ({ ...pod }));
      const events = runDamage(records, tick, FACTS, { hold });
      expect(events).toEqual([
        hit(8224),
        ...(first ?? []),
        hit(64),
        ...(second ?? []),
      ]);
      // The capped first record uses up the damageable things.
      expect((first ?? []).length).toBeGreaterThan(0);
      // Every pod the roll destroyed has left the stored hold.
      const destroyed = [...(first ?? []), ...(second ?? [])].filter(
        (event) => event.kind === "cargoDestroyed",
      ).length;
      expect(hold).toHaveLength(THREE_PODS.length - destroyed);
    }
  });
});
