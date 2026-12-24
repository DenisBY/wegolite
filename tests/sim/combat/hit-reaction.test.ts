// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The ledger's hit-reaction stage (Phase 21, pitfall C6): one `HitReaction` per
 * applied laser record, in ledger order, the lethal record included and
 * flagged. Scrape (collision) records produce none. The stage reads the applied
 * record, posts nothing and changes no state, so every existing hash and event
 * list stays as it was.
 *
 * Plan 23-21: `resolveShots` turns the reactions into Oolite's AI events
 * (`respondToAttackFrom:becauseOf:`, `ShipEntity.m:2647-2695`, after the owner
 * filter and the energy test of `takeEnergyDamage`, `:11454-11465`,
 * `:11481-11483`; the player's side, `PlayerEntity.m:5630-5632`) and posts the
 * near miss `shipBeingAttackedUnsuccessfully` (`ShipEntity.m:10225-10235`,
 * `:10437-10451`). The world-level cases observe the events a listening AI
 * module receives, and, for priority ships, the primary aggressor and found
 * target the engine writes at delivery (plan 23-11).
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createTestPilotAi } from "../../../src/sim/ai/pilots/test-pilot.js";
import {
  PRIORITY_TABLES,
  createPriorityAi,
} from "../../../src/sim/ai/priority.js";
import { makePriorityAi } from "../../../src/sim/ai/priority/engine.js";
import { applyHandlers } from "../../../src/sim/ai/priority/handlers.js";
import {
  foundTarget,
  primaryAggressor,
} from "../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiEvent,
  AiModule,
} from "../../../src/sim/ai/types.js";
import { npcLaserRay } from "../../../src/sim/combat/aim.js";
import type { NpcWeapon } from "../../../src/sim/combat/aim.js";
import { applyLedger } from "../../../src/sim/combat/ledger.js";
import type { HitReaction, HitRecord } from "../../../src/sim/combat/ledger.js";
import { DEFAULT_LASER_MOUNTS } from "../../../src/sim/combat/mounts.js";
import { createPlayerCombatState } from "../../../src/sim/combat/state.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { ShotRequest } from "../../../src/sim/combat/step.js";
import type { PlayerDeathCause, SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import type { Quat, Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  STATION_NAV_BUOY_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { realHullTable } from "../../helpers/hull-table.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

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

function apply(
  world: World | undefined,
  records: readonly HitRecord[],
  options: { combat?: boolean } = {},
): {
  reactions: HitReaction[];
  events: SimEvent[];
  lethal: ReturnType<typeof applyLedger>;
} {
  const reactions: HitReaction[] = [];
  const events: SimEvent[] = [];
  const combat =
    options.combat === false ? undefined : createPlayerCombatState();
  const lethal = applyLedger(
    world,
    true,
    player(),
    combat,
    records,
    events,
    undefined,
    undefined,
    reactions,
  );
  return { reactions, events, lethal };
}

describe("the hit-reaction stage", () => {
  it("records one laser hit on a surviving ship with its aggressor and remaining energy", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const victim = ship(world, 40);

    const { reactions } = apply(world, [record(victim, attacker, 15)]);

    expect(reactions).toEqual([
      {
        victim,
        aggressor: attacker,
        kind: "laser",
        lethal: false,
        energyRemaining: 25,
        amount: 15,
      },
    ]);
  });

  it("records both laser hits that kill a clean ship, the second flagged lethal, with one lethal hit reported", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const victim = ship(world, 10);

    const { reactions, events, lethal } = apply(world, [
      record(victim, attacker, 6),
      record(victim, attacker, 6),
    ]);

    expect(reactions).toEqual([
      {
        victim,
        aggressor: attacker,
        kind: "laser",
        lethal: false,
        energyRemaining: 4,
        amount: 6,
      },
      {
        victim,
        aggressor: attacker,
        kind: "laser",
        lethal: true,
        energyRemaining: 0,
        amount: 6,
      },
    ]);
    expect(lethal).toEqual([{ victim, killer: attacker }]);
    expect(events.filter((event) => event.kind === "shipHit")).toHaveLength(2);
  });

  it("records only the lethal hit of a ship doomed by it: later records on it are skipped (ShipEntity.m:11420-11421)", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const victim = ship(world, 5);

    const { reactions } = apply(world, [
      record(victim, attacker, 9),
      record(victim, attacker, 9),
      record(victim, attacker, 9),
    ]);

    expect(reactions).toEqual([
      {
        victim,
        aggressor: attacker,
        kind: "laser",
        lethal: true,
        energyRemaining: 0,
        amount: 9,
      },
    ]);
  });

  it("keeps ledger order across victims", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const first = ship(world, 100);
    const second = ship(world, 100);

    const { reactions } = apply(world, [
      record(second, attacker, 1),
      record(first, attacker, 2),
      record(second, PLAYER_ID, 3),
    ]);

    expect(reactions.map((r) => [r.victim, r.aggressor])).toEqual([
      [second, attacker],
      [first, attacker],
      [second, PLAYER_ID],
    ]);
  });

  it("records a pod as a victim too", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const pod = ship(world, 10, "cargo");

    const { reactions } = apply(world, [record(pod, attacker, 4)]);

    expect(reactions).toHaveLength(1);
    expect(reactions[0]?.victim).toBe(pod);
    expect(reactions[0]?.energyRemaining).toBe(6);
  });

  it("produces no reaction for a scrape record, which still applies", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const victim = ship(world, 40);

    const { reactions, events } = apply(world, [
      record(victim, attacker, 15, "scrape"),
    ]);

    expect(reactions).toEqual([]);
    expect(world.store.get(victim)?.energy).toBe(25);
    expect(events).toHaveLength(1);
  });

  it("flags a laser hit that is lethal after a scrape took the first share", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const victim = ship(world, 10);

    const { reactions } = apply(world, [
      record(victim, attacker, 6, "scrape"),
      record(victim, attacker, 6),
    ]);

    expect(reactions).toEqual([
      {
        victim,
        aggressor: attacker,
        kind: "laser",
        lethal: true,
        energyRemaining: 0,
        amount: 6,
      },
    ]);
  });

  it("records a laser hit on the player, lethal when it empties the bank", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);
    const survive = createPlayerCombatState();
    survive.fwdShield = 0;
    survive.energy = 50;
    const doomed = createPlayerCombatState();
    doomed.fwdShield = 0;
    doomed.energy = 5;
    const run = (combat: typeof survive): HitReaction[] => {
      const reactions: HitReaction[] = [];
      const outcome: { playerDeath?: PlayerDeathCause } = {};
      applyLedger(
        world,
        true,
        player(),
        combat,
        [record(PLAYER_ID, attacker, 20)],
        [],
        undefined,
        outcome,
        reactions,
      );
      return reactions;
    };

    expect(run(survive)).toEqual([
      {
        victim: PLAYER_ID,
        aggressor: attacker,
        kind: "laser",
        lethal: false,
        energyRemaining: 30,
        amount: 20,
      },
    ]);
    expect(run(doomed)).toEqual([
      {
        victim: PLAYER_ID,
        aggressor: attacker,
        kind: "laser",
        lethal: true,
        energyRemaining: 0,
        amount: 20,
      },
    ]);
  });

  it("records laser hits on the station and on a buoy (Phase 25 needs the station's offence)", () => {
    const world = createWorld(1);
    const attacker = ship(world, 50);

    const { reactions } = apply(world, [
      record(MAIN_STATION_ID, attacker, 15),
      record(WITCHPOINT_BUOY_ID, PLAYER_ID, 15),
    ]);

    expect(reactions.map((r) => [r.victim, r.aggressor, r.lethal])).toEqual([
      [MAIN_STATION_ID, attacker, false],
      [WITCHPOINT_BUOY_ID, PLAYER_ID, false],
    ]);
    expect(reactions[0]?.energyRemaining).toBe(world.staticHealth.station);
    expect(reactions[1]?.energyRemaining).toBe(world.staticHealth.witchpoint);
  });

  it("records nothing for unapplied records and for an empty ledger", () => {
    const world = createWorld(1);
    const victim = ship(world, 10);
    const wreck = ship(world, 10, "wreckage");

    expect(apply(world, []).reactions).toEqual([]);
    expect(apply(undefined, [record(victim, 1, 5)]).reactions).toEqual([]);
    expect(
      apply(
        world,
        [
          record(victim, 1, Number.NaN),
          record(victim, 1, 0),
          record(victim, 1, -3),
          record(9999, 1, 5),
          record(wreck, 1, 5),
          record(PLAYER_ID, 1, 5),
        ],
        { combat: false },
      ).reactions,
    ).toEqual([]);
  });

  it("changes no event, lethal list or state when a sink is passed", () => {
    const records = (a: number, b: number): HitRecord[] => [
      record(b, a, 6),
      record(b, a, 6),
      record(a, PLAYER_ID, 3, "scrape"),
      record(MAIN_STATION_ID, a, 15),
      record(PLAYER_ID, a, 20),
    ];
    const build = (): { world: World; a: number; b: number } => {
      const world = createWorld(5);
      const a = ship(world, 50);
      const b = ship(world, 10);
      return { world, a, b };
    };
    const withSink = build();
    const without = build();
    const combatWith = createPlayerCombatState();
    const combatWithout = createPlayerCombatState();
    const eventsWith: SimEvent[] = [];
    const eventsWithout: SimEvent[] = [];
    const outcomeWith: { playerDeath?: PlayerDeathCause } = {};
    const outcomeWithout: { playerDeath?: PlayerDeathCause } = {};

    const lethalWith = applyLedger(
      withSink.world,
      true,
      player(),
      combatWith,
      records(withSink.a, withSink.b),
      eventsWith,
      undefined,
      outcomeWith,
      [],
    );
    const lethalWithout = applyLedger(
      without.world,
      true,
      player(),
      combatWithout,
      records(without.a, without.b),
      eventsWithout,
      undefined,
      outcomeWithout,
    );

    expect(eventsWith).toEqual(eventsWithout);
    expect(lethalWith).toEqual(lethalWithout);
    expect(outcomeWith).toEqual(outcomeWithout);
    expect(combatWith).toEqual(combatWithout);
    expect(hashWorld(initFlightState(layout), withSink.world)).toBe(
      hashWorld(initFlightState(layout), without.world),
    );
  });
});

describe("the reaction sink of resolveShots", () => {
  const VIPER_BEAM: NpcWeapon = {
    laser: "EQ_WEAPON_BEAM_LASER",
    offset: vec(0, -0.15000000596046448, 35.034400939941406),
  };
  const FACING_PLUS_Z: Quat = { w: 0, x: 0, y: 1, z: 0 };
  const OPTIONS: StepOptions = {
    combat: {
      mounts: DEFAULT_LASER_MOUNTS,
      hulls: realHullTable(),
      npcWeapons: new Map([["viper", { fore: VIPER_BEAM }]]),
    },
  };

  function spawnShipAt(
    world: World,
    specKey: string,
    position: ReturnType<typeof vec>,
    orientation: Quat,
  ): number {
    const result = spawnEntity(
      world,
      {
        kind: "ship",
        specKey,
        scanClass: "CLASS_NEUTRAL",
        position,
        orientation,
        radius: 30,
        maxEnergy: specKey === "adder" ? 85 : 180,
        ai: createTestPilotAi(1_000_000),
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
    return result.entity.id;
  }

  function lethalWorld(): {
    world: World;
    flight: FlightState;
    victim: number;
    killer: number;
    shots: ShotRequest[];
  } {
    const flight = initFlightState(layout);
    stepFlight(flight, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
    stepFlight(
      flight,
      layout,
      config,
      ZERO_INTENT,
      [{ kind: "skipLaunch" }],
      DT,
    );
    flight.position = vec(1e7, 0, 0);
    flight.orientation = identity();
    flight.speed = 0;
    const world = createWorld(7);
    const victim = spawnShipAt(world, "adder", vec(1e7, 0, -800), identity());
    const killer = spawnShipAt(
      world,
      "viper",
      vec(1e7, 0, -1500),
      FACING_PLUS_Z,
    );
    const victimEntity = world.store.get(victim);
    const killerEntity = world.store.get(killer);
    if (victimEntity === undefined || killerEntity === undefined) {
      throw new Error("spawn failed");
    }
    victimEntity.energy = 1;
    const ray = npcLaserRay(killerEntity, VIPER_BEAM);
    if (ray === null) throw new Error("no ray");
    return {
      world,
      flight,
      victim,
      killer,
      shots: [{ shooter: killer, ray, laser: "EQ_WEAPON_BEAM_LASER" }],
    };
  }

  it("passes the sink through: the lethal beam hit is recorded and flagged, and the events are those of a run without a sink", () => {
    const withSink = lethalWorld();
    const without = lethalWorld();
    const reactions: HitReaction[] = [];

    const eventsWith = resolveShots(
      withSink.world,
      true,
      withSink.flight,
      undefined,
      withSink.shots,
      OPTIONS,
      DT,
      layout,
      undefined,
      reactions,
    );
    const eventsWithout = resolveShots(
      without.world,
      true,
      without.flight,
      undefined,
      without.shots,
      OPTIONS,
      DT,
      layout,
    );

    expect(reactions).toEqual([
      {
        victim: withSink.victim,
        aggressor: withSink.killer,
        kind: "laser",
        lethal: true,
        energyRemaining: 0,
        amount: 6,
      },
    ]);
    expect(eventsWith).toEqual(eventsWithout);
    expect(
      eventsWith.filter((event) => event.kind === "shipDestroyed"),
    ).toHaveLength(1);
    expect(hashWorld(withSink.flight, withSink.world)).toBe(
      hashWorld(without.flight, without.world),
    );
  });
});

describe("the reaction sink is total on malformed ledgers", () => {
  const TARGET_CHOICES = 9;
  const AMOUNTS = [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -4,
    0,
    1,
    7,
    40,
    1e9,
  ] as const;

  function buildWorld(energies: readonly number[]): {
    world: World;
    ids: number[];
  } {
    const world = createWorld(3);
    const ids = energies.map((energy) => ship(world, energy));
    ids.push(ship(world, 20, "cargo"), ship(world, 20, "wreckage"));
    return { world, ids };
  }

  function targetOf(ids: readonly number[], choice: number): number {
    const table = [
      PLAYER_ID,
      MAIN_STATION_ID,
      WITCHPOINT_BUOY_ID,
      STATION_NAV_BUOY_ID,
      9999,
      Number.NaN,
      ...ids,
    ];
    return table[choice % table.length] ?? PLAYER_ID;
  }

  it("never throws, pushes one reaction per applied laser record and changes nothing else", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 120 }), {
          minLength: 1,
          maxLength: 4,
        }),
        fc.array(
          fc.record({
            kind: fc.constantFrom("laser", "scrape"),
            target: fc.integer({ min: 0, max: TARGET_CHOICES + 4 }),
            source: fc.integer({ min: 0, max: TARGET_CHOICES + 4 }),
            amount: fc.nat(AMOUNTS.length - 1),
          }),
          { maxLength: 16 },
        ),
        fc.integer({ min: 0, max: 256 }),
        (energies, specs, bank) => {
          const a = buildWorld(energies);
          const b = buildWorld(energies);
          const ledger = (ids: readonly number[]): HitRecord[] =>
            specs.map((spec, index) => {
              const base = AMOUNTS[spec.amount] as number;
              // A unique amount per valid record, so the events align.
              const amount =
                Number.isFinite(base) && base > 0 ? base + index * 1e-3 : base;
              return record(
                targetOf(ids, spec.target),
                targetOf(ids, spec.source),
                amount,
                spec.kind,
              );
            });
          const combatA = createPlayerCombatState();
          const combatB = createPlayerCombatState();
          combatA.energy = bank;
          combatB.energy = bank;
          const outcomeA: { playerDeath?: PlayerDeathCause } = {};
          const outcomeB: { playerDeath?: PlayerDeathCause } = {};
          const eventsA: SimEvent[] = [];
          const eventsB: SimEvent[] = [];
          const reactions: HitReaction[] = [];
          const recordsA = ledger(a.ids);

          const lethalA = applyLedger(
            a.world,
            true,
            player(),
            combatA,
            recordsA,
            eventsA,
            undefined,
            outcomeA,
            reactions,
          );
          const lethalB = applyLedger(
            b.world,
            true,
            player(),
            combatB,
            ledger(b.ids),
            eventsB,
            undefined,
            outcomeB,
          );

          // The sink changes nothing.
          expect(eventsA).toEqual(eventsB);
          expect(lethalA).toEqual(lethalB);
          expect(outcomeA).toEqual(outcomeB);
          expect(combatA).toEqual(combatB);
          expect(hashWorld(initFlightState(layout), a.world)).toBe(
            hashWorld(initFlightState(layout), b.world),
          );

          // One shipHit per applied record, in ledger order: pair them up.
          const expected: [number, number][] = [];
          let cursor = 0;
          for (const event of eventsA) {
            if (event.kind !== "shipHit") continue;
            while (cursor < recordsA.length) {
              const candidate = recordsA[cursor] as HitRecord;
              cursor += 1;
              if (
                Object.is(candidate.target, event.target) &&
                Object.is(candidate.source, event.source) &&
                Object.is(candidate.amount, event.amount)
              ) {
                if (candidate.kind === "laser") {
                  expected.push([candidate.target, candidate.source]);
                }
                break;
              }
            }
          }
          expect(reactions.map((r) => [r.victim, r.aggressor])).toEqual(
            expected,
          );

          // The lethal flag is set at most once per victim.
          const flagged = reactions
            .filter((r) => r.lethal)
            .map((r) => r.victim);
          expect(new Set(flagged).size).toBe(flagged.length);
        },
      ),
      { numRuns: 300 },
    );
  });
});

// ---------------------------------------------------------------------------
// Plan 23-21: hit reactions as AI events

/** One event a listening module received: recipient, name and `a`. */
interface Heard {
  readonly to: EntityId;
  readonly name: AiEvent["name"];
  readonly a: EntityId | null;
}

/** Far from the station and the planet. */
const FAR: Vec3 = vec(1e7, 0, 0);

/** A launched player in flight at `FAR`, nose to -Z, at rest. */
function flyingPlayer(): FlightState {
  const state = initFlightState(layout);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(state, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  state.position = FAR;
  state.orientation = identity();
  state.speed = 0;
  return state;
}

/** The real hull table, so injected beams hit or miss real hulls. */
const BEAM_OPTIONS: StepOptions = {
  combat: { mounts: DEFAULT_LASER_MOUNTS, hulls: realHullTable() },
};

interface ReactionScene {
  readonly world: World;
  readonly player: FlightState;
  readonly registry: AiRegistry;
}

interface ListeningScene extends ReactionScene {
  readonly heard: Heard[];
}

/**
 * A world whose ships carry the test-pilot key, served in the test registry by
 * a module that records every event it receives and does nothing else.
 */
function listeningScene(): ListeningScene {
  const heard: Heard[] = [];
  const module: AiModule = {
    think: () => undefined,
    onEvent: (ctx, event) => {
      heard.push({ to: ctx.self, name: event.name, a: event.a ?? null });
    },
  };
  return {
    world: createWorld(7),
    player: flyingPlayer(),
    registry: { "test-pilot": module },
    heard,
  };
}

/** A listening Adder at `offset` from `FAR`. */
function listener(
  world: World,
  offset: Vec3,
  extra: { maxEnergy?: number; ownerId?: EntityId } = {},
): EntityId {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "adder",
      scanClass: "CLASS_NEUTRAL",
      position: vec(FAR.x + offset.x, FAR.y + offset.y, FAR.z + offset.z),
      orientation: identity(),
      radius: 30,
      maxEnergy: extra.maxEnergy ?? 85,
      ai: createTestPilotAi(0),
      ...(extra.ownerId === undefined ? {} : { ownerId: extra.ownerId }),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

/** A laser (or scrape) damage record from `source` on `target`. */
function hitRecord(
  source: EntityId,
  target: EntityId,
  amount: number,
  kind: Exclude<HitRecord["kind"], "blast"> = "laser",
): HitRecord {
  return { kind, source, target, amount, sourcePosition: FAR };
}

/** One `resolveShots` tick with `records` as its damage and `shots` as its beams. */
function reactionTick(
  scene: ReactionScene,
  records: readonly HitRecord[],
  shots: readonly ShotRequest[] = [],
  combat?: ReturnType<typeof createPlayerCombatState>,
): SimEvent[] {
  return resolveShots(
    scene.world,
    true,
    scene.player,
    combat,
    shots,
    BEAM_OPTIONS,
    DT,
    layout,
    scene.registry,
    undefined,
    records,
  );
}

/**
 * A beam from `from` whose direction is turned `degrees` away from `to`, in
 * the plane of `to - from` and +X (the test geometry keeps `to - from` off the
 * X axis), so its cosine to the target direction is `cos(degrees)`.
 */
function beamTowards(
  shooter: EntityId,
  from: Vec3,
  to: Vec3,
  degrees: number,
): ShotRequest {
  const d = vec(to.x - from.x, to.y - from.y, to.z - from.z);
  const length = Math.hypot(d.x, d.y, d.z);
  const u = vec(d.x / length, d.y / length, d.z / length);
  // The unit vector perpendicular to u, towards +X.
  const p0 = vec(1 - u.x * u.x, -u.x * u.y, -u.x * u.z);
  const pLength = Math.hypot(p0.x, p0.y, p0.z);
  const p = vec(p0.x / pLength, p0.y / pLength, p0.z / pLength);
  const angle = (degrees * Math.PI) / 180;
  const forward = vec(
    u.x * Math.cos(angle) + p.x * Math.sin(angle),
    u.y * Math.cos(angle) + p.y * Math.sin(angle),
    u.z * Math.cos(angle) + p.z * Math.sin(angle),
  );
  const up = vec(
    forward.y * p.z - forward.z * p.y,
    forward.z * p.x - forward.x * p.z,
    forward.x * p.y - forward.y * p.x,
  );
  return {
    shooter,
    laser: "EQ_WEAPON_BEAM_LASER",
    ray: { origin: { ...from }, forward, right: p, up, range: 15_000 },
  };
}

function positionOf(world: World, id: EntityId): Vec3 {
  const entity = world.store.get(id);
  if (entity === undefined) throw new Error(`no entity ${String(id)}`);
  return entity.position;
}

describe("a laser hit as AI events (ShipEntity.m:2692-2694, :11454-11483)", () => {
  it("should tell the victim it was attacked and the attacker that it attacked, in that order", () => {
    // Arrange
    const scene = listeningScene();
    const attacker = listener(scene.world, vec(0, 1000, 0));
    const victim = listener(scene.world, vec(0, 2000, 0));

    // Act
    reactionTick(scene, [hitRecord(attacker, victim, 15)]);

    // Assert
    expect(scene.heard).toEqual([
      { to: victim, name: "shipAttacked", a: attacker },
      { to: attacker, name: "shipAttackedOther", a: victim },
    ]);
  });

  it("should post nothing for a lethal hit, which leaves only the kill notification behind", () => {
    // Arrange
    const scene = listeningScene();
    const attacker = listener(scene.world, vec(0, 1000, 0));
    const victim = listener(scene.world, vec(0, 2000, 0), { maxEnergy: 10 });

    // Act
    const events = reactionTick(scene, [hitRecord(attacker, victim, 15)]);

    // Assert
    expect(scene.heard).toEqual([
      { to: attacker, name: "shipKilledOther", a: victim },
    ]);
    expect(scene.world.aiQueue).toEqual([]);
    expect(
      events.filter((event) => event.kind === "shipDestroyed"),
    ).toHaveLength(1);
  });

  it("should give a 1-energy ship hit twice in one tick one shipHit, one shipDestroyed and no event after the lethal hit", () => {
    // Arrange
    const scene = listeningScene();
    const first = listener(scene.world, vec(0, 1000, 0));
    const second = listener(scene.world, vec(0, 3000, 0));
    const victim = listener(scene.world, vec(0, 2000, 0), { maxEnergy: 1 });

    // Act
    const events = reactionTick(scene, [
      hitRecord(first, victim, 15),
      hitRecord(second, victim, 15),
    ]);

    // Assert
    expect(
      events.filter(
        (event) => event.kind === "shipHit" && event.target === victim,
      ),
    ).toHaveLength(1);
    expect(
      events.filter(
        (event) => event.kind === "shipDestroyed" && event.id === victim,
      ),
    ).toHaveLength(1);
    expect(scene.heard).toEqual([
      { to: first, name: "shipKilledOther", a: victim },
    ]);
  });

  it("should post nothing for a hit by the victim's own owner (ShipEntity.m:11454-11465, :1749)", () => {
    // Arrange
    const scene = listeningScene();
    const mother = listener(scene.world, vec(0, 1000, 0));
    const escort = listener(scene.world, vec(0, 2000, 0), { ownerId: mother });
    const stranger = listener(scene.world, vec(0, 3000, 0));

    // Act: the mother's hit, then a stranger's, on the same escort.
    reactionTick(scene, [
      hitRecord(mother, escort, 5),
      hitRecord(stranger, escort, 5),
    ]);

    // Assert: only the stranger's hit is an attack.
    expect(scene.heard).toEqual([
      { to: escort, name: "shipAttacked", a: stranger },
      { to: stranger, name: "shipAttackedOther", a: escort },
    ]);
  });

  it("should post nothing for a scrape, which is no attack (ShipEntity.m:11636-11676)", () => {
    // Arrange
    const scene = listeningScene();
    const rammer = listener(scene.world, vec(0, 1000, 0));
    const victim = listener(scene.world, vec(0, 2000, 0));

    // Act
    reactionTick(scene, [hitRecord(rammer, victim, 5, "scrape")]);

    // Assert
    expect(scene.heard).toEqual([]);
    expect(scene.world.store.get(victim)?.energy).toBeLessThan(85);
  });

  it("should tell the attacker of the main station that it attacked it (StationEntity.m:1150-1153)", () => {
    // Arrange
    const scene = listeningScene();
    const attacker = listener(scene.world, vec(0, 1000, 0));

    // Act
    reactionTick(scene, [hitRecord(attacker, MAIN_STATION_ID, 15)]);

    // Assert
    expect(scene.heard).toEqual([
      { to: attacker, name: "shipAttackedOther", a: MAIN_STATION_ID },
    ]);
  });

  it.each([
    ["a hit the bank survives", 50],
    ["the hit that empties the bank", 5],
  ] as const)(
    "should tell an NPC that hit the player that it attacked it, for %s (PlayerEntity.m:5630-5632)",
    (_name, energy) => {
      // Arrange
      const scene = listeningScene();
      const attacker = listener(scene.world, vec(0, 0, -1000));
      const combat = createPlayerCombatState();
      combat.fwdShield = 0;
      combat.aftShield = 0;
      combat.energy = energy;

      // Act
      reactionTick(scene, [hitRecord(attacker, PLAYER_ID, 20)], [], combat);

      // Assert
      expect(scene.heard).toEqual([
        { to: attacker, name: "shipAttackedOther", a: PLAYER_ID },
      ]);
    },
  );
});

describe("a near miss as an AI event (ShipEntity.m:10225-10235, :10437-10451)", () => {
  it.each([
    ["4 degrees off, inside the 0.995 cone", 4, true],
    ["10 degrees off, outside the cone", 10, false],
  ] as const)(
    "should tell the shooter's target it was narrowly missed only when the beam was aimed at it: %s",
    (_name, degrees, told) => {
      // Arrange
      const scene = listeningScene();
      const shooter = listener(scene.world, vec(0, 0, -1000));
      const target = listener(scene.world, vec(0, 2000, -1000));
      const shooterEntity = scene.world.store.get(shooter);
      if (shooterEntity === undefined) throw new Error("no shooter");
      shooterEntity.nav.targetId = target;
      const shot = beamTowards(
        shooter,
        positionOf(scene.world, shooter),
        positionOf(scene.world, target),
        degrees,
      );

      // Act
      const events = reactionTick(scene, [], [shot]);

      // Assert: a miss, then the event or none.
      expect(events.filter((event) => event.kind === "shipHit")).toEqual([]);
      expect(scene.heard).toEqual(
        told
          ? [
              {
                to: target,
                name: "shipBeingAttackedUnsuccessfully",
                a: shooter,
              },
            ]
          : [],
      );
    },
  );

  it("should tell no one when the shooter has no target", () => {
    // Arrange
    const scene = listeningScene();
    const shooter = listener(scene.world, vec(0, 0, -1000));
    const ahead = listener(scene.world, vec(0, 2000, -1000));
    const shot = beamTowards(
      shooter,
      positionOf(scene.world, shooter),
      positionOf(scene.world, ahead),
      4,
    );

    // Act
    reactionTick(scene, [], [shot]);

    // Assert
    expect(scene.heard).toEqual([]);
  });

  it("should tell the ship the player has locked when the player's beam narrowly misses it", () => {
    // Arrange
    const scene = listeningScene();
    const locked = listener(scene.world, vec(0, 2000, -1000));
    const combat = createPlayerCombatState();
    combat.identTarget = locked;
    const shot = beamTowards(
      PLAYER_ID,
      scene.player.position,
      positionOf(scene.world, locked),
      4,
    );

    // Act
    reactionTick(scene, [], [shot], combat);

    // Assert
    expect(scene.heard).toEqual([
      { to: locked, name: "shipBeingAttackedUnsuccessfully", a: PLAYER_ID },
    ]);
  });
});

describe("a blast as AI events (ShipEntity.m:7639-7643, :11454-11483)", () => {
  /** A record of a blast that `responsible` answers for, by a missile that is gone. */
  function blastRecord(
    scene: ReactionScene,
    responsible: EntityId,
    target: EntityId,
  ): HitRecord {
    return {
      kind: "blast",
      source: 999,
      responsible,
      target,
      amount: 5,
      sourcePosition: FAR,
      targetPosition: positionOf(scene.world, target),
    };
  }

  it("should answer blasts after every laser hit and near miss, in ledger order, and change none of their events", () => {
    // Arrange: by id, a shooter that hits, one that misses its target closely
    // and a second one that hits, so the near miss stands between the hits.
    const run = (withBlasts: boolean) => {
      const scene = listeningScene();
      const { world } = scene;
      const [first, misser, second] = [
        listener(world, vec(0, 0, -1000)),
        listener(world, vec(4000, 0, -1000)),
        listener(world, vec(8000, 0, -1000)),
      ] as const;
      const victim = listener(world, vec(0, 5000, -1000));
      const missed = listener(world, vec(4000, 2000, -1000));
      const misserEntity = world.store.get(misser);
      if (misserEntity === undefined) throw new Error("no shooter");
      misserEntity.nav.targetId = missed;
      const near = beamTowards(
        misser,
        positionOf(world, misser),
        positionOf(world, missed),
        4,
      );
      const lasers = [
        hitRecord(first, victim, 5),
        hitRecord(second, victim, 5),
      ];
      // Launchers out of the order of their ids, ahead of the lasers.
      const blasts = [
        blastRecord(scene, second, missed),
        blastRecord(scene, first, victim),
      ];
      reactionTick(scene, withBlasts ? [...blasts, ...lasers] : lasers, [near]);
      return { heard: scene.heard, first, misser, second, victim, missed };
    };

    // Act
    const plain = run(false);
    const both = run(true);

    // Assert
    const { first, misser, second, victim, missed } = plain;
    expect(plain.heard).toEqual([
      { to: victim, name: "shipAttacked", a: first },
      { to: first, name: "shipAttackedOther", a: victim },
      { to: missed, name: "shipBeingAttackedUnsuccessfully", a: misser },
      { to: victim, name: "shipAttacked", a: second },
      { to: second, name: "shipAttackedOther", a: victim },
    ]);
    expect(both.heard).toEqual([
      ...plain.heard,
      { to: missed, name: "shipAttacked", a: second },
      { to: second, name: "shipAttackedOther", a: missed },
      { to: victim, name: "shipAttacked", a: first },
      { to: first, name: "shipAttackedOther", a: victim },
    ]);
  });
});

describe("the engine's writes at a hit for priority ships (plan 23-11's engine effect)", () => {
  interface Group extends ReactionScene {
    readonly mother: EntityId;
    readonly escorts: readonly [EntityId, EntityId];
  }

  /**
   * A mother and two escorts she owns (`ShipEntity.m:1749`), one group led by
   * the mother, each with a priority AI of a test tree whose start applies the
   * standard handler set; one `stepWorld` starts them.
   */
  function group(): Group {
    const world = createWorld(7);
    const player = flyingPlayer();
    const module = makePriorityAi({
      trees: { "hit-standard": [{ behaviour: () => undefined }] },
      treeStarts: {
        "hit-standard": (ctx) => {
          applyHandlers(ctx, "standard");
        },
      },
      handlerSets: PRIORITY_TABLES.handlerSets,
      responses: PRIORITY_TABLES.responses,
    });
    const registry: AiRegistry = { priority: module };
    const spawnAt = (offset: Vec3, ownerId: EntityId): EntityId => {
      const result = spawnEntity(
        world,
        {
          kind: "ship",
          specKey: "adder",
          scanClass: "CLASS_NEUTRAL",
          position: vec(FAR.x + offset.x, FAR.y + offset.y, FAR.z + offset.z),
          orientation: identity(),
          radius: 30,
          maxEnergy: 85,
          ai: createPriorityAi("hit-standard", player.tick),
          ownerId,
        },
        player.tick,
      );
      if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
      return result.entity.id;
    };
    const mother = spawnAt(vec(0, 0, -1000), NO_ENTITY);
    const first = spawnAt(vec(0, 2000, -1000), mother);
    const second = spawnAt(vec(0, -2000, -1000), mother);
    world.groups = [{ id: mother, leader: mother }];
    for (const id of [mother, first, second]) {
      const entity = world.store.get(id);
      if (entity === undefined) throw new Error("spawn failed");
      entity.groupId = mother;
    }
    stepWorld(world, player, layout, DT, registry);
    for (const id of [mother, first, second]) {
      expect(world.store.get(id)?.ai?.params["hs"]).toBe("standard");
    }
    return { world, player, registry, mother, escorts: [first, second] };
  }

  function aiOf(world: World, id: EntityId): AiComponent {
    const ai = world.store.get(id)?.ai;
    if (ai === undefined || ai === null) throw new Error("no AI");
    return ai;
  }

  it("should make the shooter the victim's aggressor and found target for friendly fire the response ignores", () => {
    // Arrange: one escort hits the other; neither owns the other.
    const scene = group();
    const [shooter, victim] = scene.escorts;

    // Act
    reactionTick(scene, [hitRecord(shooter, victim, 5)]);

    // Assert: the engine wrote both; the response took the hit for an ally's
    // stray shot (oolite-priorityai.js:5332-5340), so the victim took no target.
    const ai = aiOf(scene.world, victim);
    expect(primaryAggressor(ai)).toBe(shooter);
    expect(foundTarget(ai)).toBe(shooter);
    expect(scene.world.store.get(victim)?.nav.targetId).toBe(NO_ENTITY);
  });

  it("should leave an escort's aggressor and found target as they were after its mother's hit", () => {
    // Arrange
    const scene = group();
    const [escort] = scene.escorts;
    const before = aiOf(scene.world, escort);
    expect(primaryAggressor(before)).toBe(NO_ENTITY);
    expect(foundTarget(before)).toBe(NO_ENTITY);

    // Act
    reactionTick(scene, [hitRecord(scene.mother, escort, 5)]);

    // Assert: the hit applied, and wrote nothing.
    const ai = aiOf(scene.world, escort);
    expect(scene.world.store.get(escort)?.energy).toBeLessThan(85);
    expect(primaryAggressor(ai)).toBe(NO_ENTITY);
    expect(foundTarget(ai)).toBe(NO_ENTITY);
  });

  it("should make the mother an escort's aggressor and found target after her near miss aimed at it (no owner filter)", () => {
    // Arrange
    const scene = group();
    const [escort] = scene.escorts;
    const mother = scene.world.store.get(scene.mother);
    if (mother === undefined) throw new Error("no mother");
    mother.nav.targetId = escort;
    const shot = beamTowards(
      scene.mother,
      positionOf(scene.world, scene.mother),
      positionOf(scene.world, escort),
      4,
    );

    // Act
    const events = reactionTick(scene, [], [shot]);

    // Assert
    expect(events.filter((event) => event.kind === "shipHit")).toEqual([]);
    const ai = aiOf(scene.world, escort);
    expect(primaryAggressor(ai)).toBe(scene.mother);
    expect(foundTarget(ai)).toBe(scene.mother);
  });
});
