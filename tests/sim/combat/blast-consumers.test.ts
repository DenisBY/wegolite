// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Who hears of a missile's blast (Phase 35, CBT-22, plan 35-10): the shield,
 * the hit event, the cause of a death, the credit of a kill, the offence and
 * the anger, each with the identity Oolite gives it
 * (`takeEnergyDamage:from:becauseOf:`, `ShipEntity.m:7639-7643`): the missile
 * is the source, its launcher answers for the hit.
 *
 * Every case steps the whole world and lets a missile ask for its end through
 * the real control (`stepWithEnds`). The police, the station and the launchers
 * run their real handlers; the registry only writes down what each ship hears.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createPriorityAi } from "../../../src/sim/ai/priority.js";
import {
  clearCache,
  defenseTargets,
} from "../../../src/sim/ai/priority/state.js";
import type { AiEvent, AiModule } from "../../../src/sim/ai/types.js";
import { playerLaserRay } from "../../../src/sim/combat/aim.js";
import type { ShotRequest } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import {
  add,
  length,
  normalizeVec,
  rotate,
  scale,
  sub,
  vec,
} from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
  WITCHPOINT_BUOY_ID,
} from "../../../src/sim/world/ids.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import {
  missilePoseOf,
  requestMissileEnd,
} from "../../../src/sim/world/missile-ends.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
import { committedCrewContent } from "../../helpers/crew-content.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  launchAndStep,
  missileWorld,
  placeMissile,
  stepMissiles,
  stepWithEnds,
} from "../../helpers/missile-scenario.js";
import type { MissileScene } from "../../helpers/missile-scenario.js";
import { FAR, npcScoopOptions } from "../../helpers/scoop-scenario.js";
import {
  FACING_PLUS_Z,
  hullRadius,
  layout,
  spawnShip,
} from "../npc/world-support.js";

/** One event a ship's AI received. */
interface Heard {
  readonly to: EntityId;
  readonly name: AiEvent["name"];
  readonly a: EntityId | undefined;
  readonly b: EntityId | undefined;
}

const { heard } = vi.hoisted(() => ({ heard: [] as Heard[] }));

/** The real modules, each writing down what its ship hears before it answers. */
vi.mock(
  import("../../../src/sim/ai/registry.js"),
  async (
    importOriginal,
  ): Promise<typeof import("../../../src/sim/ai/registry.js")> => {
    const { AI_REGISTRY } = await importOriginal();
    const recording = (module: AiModule): AiModule => ({
      ...module,
      onEvent: (ctx, event) => {
        const { name, a, b } = event;
        heard.push({ to: ctx.self, name, a, b });
        module.onEvent?.(ctx, event);
      },
    });
    return {
      AI_REGISTRY: {
        "test-pilot": recording(AI_REGISTRY["test-pilot"]),
        "flight-script": recording(AI_REGISTRY["flight-script"]),
        priority: recording(AI_REGISTRY.priority),
      },
    };
  },
);

beforeEach(() => {
  heard.length = 0;
});

/** `markAsOffender:` with "seen by police" (`oolite-priorityai.js:5172`). */
const SEEN = 7;

/** The desired range of the launch evasion (`oolite-priorityai.js:4378`). */
const EVADING = 100_000;

/** The free hull distance of a body in reach: it survives, and is not pushed. */
const GAP = 150;

const AHEAD = vec(0, 0, -1);
const BEHIND = vec(0, 0, 1);

/** Empty space, out of the station's aegis: only police ships hear there. */
const LANE = FAR;

/** 12 km from the main station, away from the planet: the station hears too. */
const BY_THE_STATION = add(
  layout.station.position,
  scale(
    normalizeVec(sub(layout.station.position, layout.planet.position)),
    12_000,
  ),
);

/** A place for a blast, with a police ship 4 km above it or without one. */
interface Place {
  readonly scene: MissileScene;
  /** Where the missile detonates. */
  readonly centre: Vec3;
  readonly police: Entity | undefined;
  /** Every missile's target unless a case names one: a clean trader, 8 km off. */
  readonly decoy: Entity;
}

interface PlaceOptions {
  readonly centre?: Vec3;
  readonly police?: boolean;
  readonly worldSeed?: number;
}

/** The player rests 2 km beside the blast; see `Place`. */
function place(options: PlaceOptions = {}): Place {
  const { centre = LANE, police: withPolice = true, worldSeed = 1 } = options;
  const base = missileWorld({ worldSeed });
  const { aiSystem } = npcScoopOptions();
  if (aiSystem === undefined) throw new Error("no AI facts");
  const shipKinds = aiSystem.shipKinds.map((kind) =>
    kind.specKey === "python-trader" ? { ...kind, hasEscapePod: 1 } : kind,
  );
  const scene: MissileScene = {
    ...base,
    options: { ...base.options, aiSystem: { ...aiSystem, shipKinds } },
  };
  scene.player.position = add(centre, vec(-2_000, 0, 0));
  let police: Entity | undefined;
  if (withPolice) {
    police = ship(scene, "viper", add(centre, vec(0, 4_000, 0)), "police");
    police.scanClass = "CLASS_POLICE";
    police.ai = createPriorityAi("police", scene.player.tick);
    // Its handlers work after its first think.
    stepMissiles(scene, 300);
  }
  const decoy = ship(scene, "python", add(centre, vec(8_000, 0, 0)), "trader");
  return { scene, centre, police, decoy };
}

/** A parked clean ship whose AI hears everything and does nothing. */
function ship(
  { world }: MissileScene,
  specKey: string,
  position: Vec3,
  role: string,
  energy = 1_000,
): Entity {
  const parked = spawnShip(world, {
    specKey,
    position,
    orientation: FACING_PLUS_Z,
    radius: hullRadius(specKey),
    steered: true,
  });
  parked.role = role;
  parked.maxEnergy = energy;
  parked.energy = energy;
  return parked;
}

/** Where a body of `radius` stands, `GAP` metres off the blast to `side`. */
const inReach = (centre: Vec3, side: Vec3, radius: number): Vec3 =>
  add(centre, scale(side, radius + GAP));

/** A clean trader in the blast's reach, behind the missile unless told. */
function traderInReach({ scene, centre }: Place, side = BEHIND): Entity {
  const at = inReach(centre, side, hullRadius("python-trader"));
  return ship(scene, "python-trader", at, "trader");
}

/** The player in the blast's reach, with the missile right behind the ship. */
function playerInReach({ scene, centre }: Place): void {
  scene.player.position = inReach(centre, AHEAD, 60);
}

/** A clean NPC that launches, 3 km ahead of the blast. */
const npcLauncher = ({ scene, centre }: Place): Entity =>
  ship(scene, "adder", add(centre, vec(0, 0, -3_000)), "trader");

/**
 * A missile of `launcherId` at the blast's place, flying to -Z. It is set down
 * last, and then the officer as well, as if it had just reconsidered there: a
 * handler measures from the place of the last reconsideration.
 */
function missileOf(
  { scene, centre, police, decoy }: Place,
  launcherId: EntityId,
  {
    targetId = decoy.id,
    position = centre,
  }: { readonly targetId?: EntityId; readonly position?: Vec3 } = {},
): Entity {
  const missile = placeMissile(
    scene,
    { position, nose: AHEAD, speed: 750 },
    { launcherId, targetId, missileKey: "EQ_MISSILE" },
  );
  if (police?.ai) {
    police.position = add(centre, vec(0, 4_000, 0));
    clearCache(police.ai);
  }
  return missile;
}

/** Forget what was heard so far, and let `missiles` detonate in one step. */
function detonate(
  { scene }: Place,
  ...missiles: readonly Entity[]
): SimEvent[] {
  heard.length = 0;
  return stepWithEnds(
    scene,
    new Map(missiles.map(({ id }) => [id, "detonate"])),
  );
}

const ofKind = <K extends SimEvent["kind"]>(
  events: readonly SimEvent[],
  kind: K,
): Extract<SimEvent, { kind: K }>[] =>
  events.filter(
    (event): event is Extract<SimEvent, { kind: K }> => event.kind === kind,
  );

const hitTargets = (events: readonly SimEvent[]): EntityId[] =>
  ofKind(events, "shipHit").map(({ target }) => target);

const heardOf = (name: AiEvent["name"]): Heard[] =>
  heard.filter((event) => event.name === name);

/** What the police heard: who hit whom. */
const offences = () =>
  heardOf("offenceCommittedNearby").map(({ a, b }) => ({ by: a, on: b }));

const legalStatus = ({ scene }: Place): number =>
  scene.combat.standing.legalStatus;

/** The defence targets of a ship, whether or not they still live. */
const defenceTargetsOf = (officer: Entity | undefined): readonly EntityId[] =>
  officer?.ai == null ? [] : defenseTargets(officer.ai, () => true);

describe("the offence of a blast", () => {
  it.each([
    { name: "alone in reach is no offence (D-04)", trader: false },
    {
      name: "with a clean trader in reach is one, on the trader",
      trader: true,
    },
  ])("the player's own blast on the player $name", ({ trader }) => {
    const play = place({ centre: BY_THE_STATION });
    playerInReach(play);
    const bystander = trader ? traderInReach(play) : undefined;
    const missile = missileOf(play, PLAYER_ID);
    const { combat, world } = play.scene;
    const before = combat.aftShield;

    const events = detonate(play, missile);

    expect(hitTargets(events)).toContain(PLAYER_ID);
    expect(combat.aftShield).toBeLessThan(before);
    if (bystander === undefined) {
      expect(offences()).toEqual([]);
      expect(legalStatus(play)).toBe(0);
      expect(defenceTargetsOf(play.police)).toEqual([]);
      expect(world.station.marks).toEqual([]);
    } else {
      expect(offences()).toEqual([{ by: PLAYER_ID, on: bystander.id }]);
      expect(legalStatus(play)).toBe(SEEN);
      expect(defenceTargetsOf(play.police)).toEqual([PLAYER_ID]);
      expect(world.station.marks).toEqual([PLAYER_ID]);
    }
  });

  it("an NPC's blast on the clean player is its launcher's offence, and the launcher is not told that it hit", () => {
    const play = place();
    playerInReach(play);
    const launcher = npcLauncher(play);
    const missile = missileOf(play, launcher.id);

    detonate(play, missile);

    expect(offences()).toEqual([{ by: launcher.id, on: PLAYER_ID }]);
    expect(launcher.bounty).toBe(SEEN);
    expect(defenceTargetsOf(play.police)).toEqual([launcher.id]);
    expect(legalStatus(play)).toBe(0);
    expect(heardOf("shipAttackedOther")).toEqual([]);
  });

  it.each(["trader", "police"])(
    "the player's blast on a clean ship in front of the police marks the player: %s",
    (role) => {
      const play = place();
      const victim = traderInReach(play);
      if (role === "police") {
        victim.role = role;
        victim.scanClass = "CLASS_POLICE";
        // It would hear its own case and ignore it.
        victim.ai = null;
      }
      const missile = missileOf(play, PLAYER_ID);

      detonate(play, missile);

      expect(offences()).toEqual([{ by: PLAYER_ID, on: victim.id }]);
      expect(legalStatus(play)).toBe(SEEN);
      expect(defenceTargetsOf(play.police)).toEqual([PLAYER_ID]);
    },
  );

  it.each(["the player", "an NPC"])(
    "%s is marked by the main station with 64, and with 96 for a second blast",
    (who) => {
      const { station } = layout;
      const out = normalizeVec(sub(BY_THE_STATION, station.position));
      const centre = add(station.position, scale(out, station.radius + GAP));
      const play = place({ centre, police: false });
      play.scene.player.position = add(centre, scale(out, 2_000));
      const launcher = ship(
        play.scene,
        "adder",
        add(centre, scale(out, 5_000)),
        "trader",
      );
      const npc = who === "an NPC";
      const status = () => (npc ? launcher.bounty : legalStatus(play));
      const marks: number[] = [];

      for (let i = 0; i < 2; i += 1) {
        const missile = missileOf(play, npc ? launcher.id : PLAYER_ID);
        const events = detonate(play, missile);
        expect(hitTargets(events)).toContain(MAIN_STATION_ID);
        marks.push(status());
      }

      expect(marks).toEqual([64, 96]);
      // The other one is clean.
      expect(npc ? legalStatus(play) : launcher.bounty).toBe(0);
    },
  );

  it.each([
    { name: "alone in reach is no offence", trader: false },
    {
      name: "with a clean trader in reach is one, on the trader",
      trader: true,
    },
  ])(
    "an NPC's own blast on its launcher $name, and the launcher does not turn on itself (D-05)",
    ({ trader }) => {
      const play = place();
      const { scene, centre } = play;
      const at = inReach(centre, AHEAD, hullRadius("adder"));
      const launcher = ship(scene, "adder", at, "trader");
      const bystander = trader ? traderInReach(play) : undefined;
      const missile = missileOf(play, launcher.id);

      detonate(play, missile);

      expect(launcher.energy).toBeLessThan(launcher.maxEnergy);
      const toItself = heard.filter(
        ({ to, a }) => to === launcher.id && a === launcher.id,
      );
      expect(toItself).toEqual([]);
      expect(heardOf("shipAttacked").map(({ to }) => to)).toEqual(
        bystander === undefined ? [] : [bystander.id],
      );
      expect(offences()).toEqual(
        bystander === undefined ? [] : [{ by: launcher.id, on: bystander.id }],
      );
      expect(launcher.bounty).toBe(bystander === undefined ? 0 : SEEN);
    },
  );

  it.each([
    { name: "its launcher's own escort is no attack", owned: true },
    { name: "a stranger is one", owned: false },
  ])("an NPC's blast on $name", ({ owned }) => {
    const play = place();
    const launcher = npcLauncher(play);
    const victim = traderInReach(play);
    if (owned) victim.ownerId = launcher.id;
    const missile = missileOf(play, launcher.id);

    detonate(play, missile);

    expect(victim.energy).toBeLessThan(victim.maxEnergy);
    expect(offences()).toEqual(
      owned ? [] : [{ by: launcher.id, on: victim.id }],
    );
    expect(heardOf("shipAttacked").map(({ to }) => to)).toEqual(
      owned ? [] : [victim.id],
    );
    expect(heardOf("shipAttackedOther").map(({ to }) => to)).toEqual(
      owned ? [] : [launcher.id],
    );
    expect(launcher.bounty).toBe(owned ? 0 : SEEN);
  });

  it.each([
    { name: "a capsule and a wreck is no offence", trader: false },
    { name: "a capsule, a wreck and a trader is one", trader: true },
  ])("the player's blast on $name", ({ trader }) => {
    const play = place();
    const bodies = [
      capsule(play, vec(1, 0, 0)).id,
      wreck(play, vec(-1, 0, 0)).id,
      ...(trader ? [traderInReach(play).id] : []),
    ];
    const missile = missileOf(play, PLAYER_ID);

    const events = detonate(play, missile);

    expect(hitTargets(events).sort((a, b) => a - b)).toEqual(bodies);
    expect(offences()).toEqual(
      trader ? [{ by: PLAYER_ID, on: bodies[2] }] : [],
    );
    expect(legalStatus(play)).toBe(trader ? SEEN : 0);
  });
});

/** An inert body in the blast's reach. */
function body(
  { scene, centre }: Place,
  side: Vec3,
  init: Pick<
    Parameters<typeof spawnEntity>[1],
    "kind" | "specKey" | "scanClass" | "role" | "maxEnergy"
  >,
): Entity {
  const spawned = spawnEntity(
    scene.world,
    {
      radius: 6,
      position: inReach(centre, side, 6),
      orientation: FACING_PLUS_Z,
      energyRechargeRate: 0,
      ...init,
    },
    scene.player.tick,
  );
  if (!spawned.ok) throw new Error(`spawn refused: ${spawned.reason}`);
  return spawned.entity;
}

const capsule = (play: Place, side: Vec3): Entity =>
  body(play, side, {
    kind: "ship",
    specKey: ESCAPE_CAPSULE_KEY,
    scanClass: "CLASS_CARGO",
    role: "escape-capsule",
    maxEnergy: 25,
  });

/** A wreck, whose energy is what it has left to burn. */
const wreck = (play: Place, side: Vec3, energy = 1_000): Entity =>
  body(play, side, {
    kind: "wreckage",
    specKey: "more-wreckage2",
    scanClass: "CLASS_NO_DRAW",
    maxEnergy: energy,
  });

/** The player's pulse laser, fired along the nose of `target` from behind it. */
function shotAt(target: Entity): ShotRequest {
  const laser = "EQ_WEAPON_PULSE_LASER";
  const { orientation } = target;
  const mount = playerLaserRay(vec(0, 0, 0), orientation, "fore", laser).origin;
  const nose = rotate(orientation, AHEAD);
  const from = sub(sub(target.position, scale(nose, 1_500)), mount);
  const ray = playerLaserRay(from, orientation, "fore", laser);
  return { shooter: PLAYER_ID, ray, laser };
}

describe("a ship that a blast leaves badly hurt", () => {
  /** Whether the trader is a hulk after a step with `shots` and a blast or none. */
  function abandons(
    worldSeed: number,
    { blast, shots, own }: { blast: boolean; shots: number; own: boolean },
  ): boolean {
    const play = place({ police: false, worldSeed });
    const { scene } = play;
    const { combat } = scene.options;
    if (combat?.debris === undefined) throw new Error("no debris");
    const withEjection: MissileScene = {
      ...scene,
      options: {
        ...scene.options,
        combat: {
          ...combat,
          debris: {
            ...combat.debris,
            capsule: {
              key: ESCAPE_CAPSULE_KEY,
              mass: 618.88,
              radius: 5.8928,
              maxEnergy: 25,
              energyRechargeRate: 2,
              heatInsulation: 1,
              scanClass: "CLASS_CARGO",
              thrust: 5,
              maxSpeed: 50,
            },
          },
          ejection: { crew: committedCrewContent() },
        },
      },
    };
    const trader = traderInReach(play, vec(1, 0, 0));
    const missile = missileOf(play, own ? trader.id : PLAYER_ID);
    // Below an eighth of the 1000 it had, before and after every hit.
    trader.energy = 110;
    stepWithEnds(
      withEjection,
      new Map([[missile.id, blast ? "detonate" : "selfDestruct"]]),
      Array.from({ length: shots }, () => shotAt(trader)),
    );
    expect(trader.dead).toBe(false);
    expect(trader.energy).toBeLessThan(110);
    return trader.hulk;
  }

  const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);

  it.each([
    { name: "a blast alone", shots: 0, own: false },
    { name: "its own blast", shots: 0, own: true },
    { name: "a blast after a laser hit", shots: 1, own: false },
  ])("abandons by the roll of a laser hit in the same place: $name", (hit) => {
    const byBlast = SEEDS.map((seed) =>
      abandons(seed, { ...hit, blast: true }),
    );
    const byLaser = SEEDS.map((seed) =>
      abandons(seed, { ...hit, blast: false, shots: hit.shots + 1 }),
    );

    expect(byBlast).toEqual(byLaser);
    expect(new Set(byBlast)).toEqual(new Set([true, false]));
  });
});

it("a missile that a blast hurts flies on as beside a missile that ends without one", () => {
  const run = (verb: "detonate" | "selfDestruct") => {
    const play = place({ police: false });
    const { scene, centre } = play;
    const launcher = npcLauncher(play);
    const target = ship(
      scene,
      "python",
      add(centre, vec(300, 0, -3_000)),
      "trader",
    );
    const other = missileOf(play, launcher.id);
    const missile = missileOf(play, launcher.id, {
      targetId: target.id,
      position: add(centre, vec(300, 0, 0)),
    });
    other.position = centre;
    heard.length = 0;
    stepWithEnds(scene, new Map([[other.id, verb]]));
    const { energy } = missile;
    const told = heard.filter(({ to }) => to === missile.id);
    const flight = Array.from({ length: 60 }, () => {
      stepMissiles(scene, 1);
      const { targetId, behaviour, desiredSpeed } = missile.nav;
      const { orientation } = missile;
      return { targetId, behaviour, desiredSpeed, orientation };
    });
    expect(missile.dead).toBe(false);
    expect(flight[0]?.targetId).toBe(target.id);
    return { energy, told, flight };
  };

  const hurt = run("detonate");
  const spared = run("selfDestruct");

  expect(spared.energy).toBe(5);
  expect(hurt.energy).toBeLessThan(4);
  expect(hurt.energy).toBeGreaterThan(0);
  expect(hurt.told).toEqual(spared.told);
  expect(hurt.told.filter(({ name }) => name === "shipAttacked")).toEqual([]);
  expect(hurt.flight).toEqual(spared.flight);
});

it("a missile that another launcher's blast hurts in its launch evasion keeps its target and its evasion (E-466)", () => {
  const run = (verb: "detonate" | "selfDestruct") => {
    const play = place({ police: false });
    const { scene, centre } = play;
    const launcher = npcLauncher(play);
    // Dead astern of the player's ship: its missile evades for 2 s first.
    const target = ship(
      scene,
      "python",
      add(scene.player.position, vec(0, 0, 4_000)),
      "trader",
    );
    const { missile } = launchAndStep(scene, {
      launcherId: PLAYER_ID,
      targetId: target.id,
      missileKey: "EQ_MISSILE",
    });
    const other = missileOf(play, launcher.id, {
      position: add(centre, vec(0, 5_000, 0)),
    });
    for (let i = 0; i < 240 && missile.nav.desiredRange !== EVADING; i += 1) {
      stepMissiles(scene, 1);
    }
    expect(missile.nav.desiredRange).toBe(EVADING);
    other.position = add(missile.position, vec(300, 0, 0));
    heard.length = 0;
    stepWithEnds(scene, new Map([[other.id, verb]]));
    const { energy } = missile;
    const told = heard.filter(({ to }) => to === missile.id);
    const flight = Array.from({ length: 300 }, () => {
      stepMissiles(scene, 1);
      const { targetId, desiredRange } = missile.nav;
      const { orientation } = missile;
      return { targetId, desiredRange, orientation };
    });
    expect(missile.dead).toBe(false);
    expect(new Set(flight.map(({ targetId }) => targetId))).toEqual(
      new Set([target.id]),
    );
    return { energy, told, flight };
  };

  const hurt = run("detonate");
  const spared = run("selfDestruct");

  expect(hurt.energy).toBeLessThan(spared.energy);
  expect(hurt.energy).toBeGreaterThan(0);
  expect(hurt.told).toEqual(spared.told);
  expect(hurt.flight).toEqual(spared.flight);
  // The evasion went on after the hit, and then ended.
  expect(hurt.flight[0]?.desiredRange).toBe(EVADING);
  expect(hurt.flight.at(-1)?.desiredRange).not.toBe(EVADING);
});

/** A dying target 8 km off, taken into the blast's reach behind the missile. */
function bringInReach({ centre, decoy }: Place): void {
  decoy.position = inReach(centre, BEHIND, decoy.radius);
  decoy.energy = 1;
}

describe("each consumer of a blast, with the missile behind the player and the launcher in front", () => {
  /** The player hit from behind by the missile of an NPC ahead. */
  function ambush() {
    const play = place();
    playerInReach(play);
    const launcher = npcLauncher(play);
    return { play, launcher, missile: missileOf(play, launcher.id) };
  }

  it("the struck shield is on the side of the missile", () => {
    const { play, missile } = ambush();
    const { combat } = play.scene;
    const { fwdShield, aftShield } = combat;

    detonate(play, missile);

    expect(combat.aftShield).toBeLessThan(aftShield);
    expect(combat.fwdShield).toBe(fwdShield);
  });

  it("the shipHit event names the missile as its source", () => {
    const { play, missile } = ambush();

    const events = detonate(play, missile);

    expect(ofKind(events, "shipHit")).toEqual([
      expect.objectContaining({ target: PLAYER_ID, source: missile.id }),
    ]);
  });

  it.each([
    { by: "the player", missile: "own" },
    { by: "an NPC", missile: "other" },
    { by: "a launcher that is gone", missile: "other" },
  ] as const)(
    "the cause of the player's death by a missile of $by is the $missile missile, by the launcher",
    ({ by, missile: whose }) => {
      const play = place();
      playerInReach(play);
      const launcher = npcLauncher(play);
      const id = by === "the player" ? PLAYER_ID : launcher.id;
      const missile = missileOf(play, id);
      if (by === "a launcher that is gone") remove(play, launcher);
      Object.assign(play.scene.combat, {
        fwdShield: 0,
        aftShield: 0,
        energy: 1,
      });

      const events = detonate(play, missile);

      expect(
        ofKind(events, "playerDestroyed").map(({ cause }) => cause),
      ).toEqual([{ damage: "blast", missile: whose }]);
    },
  );

  it.each(["the player", "an NPC"])(
    "the kill and the bounty go to the launcher: %s",
    (who) => {
      const play = place();
      const launcher = npcLauncher(play);
      const pirate = traderInReach(play);
      pirate.role = "pirate";
      pirate.bounty = 50;
      pirate.energy = 1;
      const killer = who === "the player" ? PLAYER_ID : launcher.id;
      const missile = missileOf(play, killer);

      const events = detonate(play, missile);

      expect(ofKind(events, "shipDestroyed")).toEqual([
        expect.objectContaining({ id: pirate.id, killer }),
      ]);
      const paid = who === "the player";
      expect(ofKind(events, "killRewarded")).toEqual(
        paid
          ? [
              {
                kind: "killRewarded",
                decicredits: 500,
                counted: true,
                kills: 1,
              },
            ]
          : [],
      );
      expect(play.scene.combat.standing.kills).toBe(paid ? 1 : 0);
      expect(heardOf("shipKilledOther").map(({ to, a }) => [to, a])).toEqual(
        paid ? [] : [[launcher.id, pirate.id]],
      );
    },
  );

  it("the offence and the station's mark go to the launcher", () => {
    const play = place({ centre: BY_THE_STATION });
    const launcher = npcLauncher(play);
    const trader = traderInReach(play);
    const missile = missileOf(play, launcher.id);

    detonate(play, missile);

    expect(offences()).toEqual([{ by: launcher.id, on: trader.id }]);
    expect(launcher.bounty).toBe(SEEN);
    expect(defenceTargetsOf(play.police)).toEqual([launcher.id]);
    expect(play.scene.world.station.marks).toEqual([launcher.id]);
    expect(play.scene.world.station.target).toBe(launcher.id);
  });

  it("the anger (shipAttacked) and the shipAttackedOther of an NPC victim name the launcher", () => {
    const play = place();
    const launcher = npcLauncher(play);
    const trader = traderInReach(play);
    const missile = missileOf(play, launcher.id);

    detonate(play, missile);

    const reactions = heard.filter(({ name }) => /^shipAttacked/.test(name));
    expect(reactions).toEqual([
      { to: trader.id, name: "shipAttacked", a: launcher.id, b: undefined },
      {
        to: launcher.id,
        name: "shipAttackedOther",
        a: trader.id,
        b: undefined,
      },
    ]);
  });

  it("the shipAttackedOther of the player as the victim is the missile's, and nobody hears it", () => {
    const { play, missile } = ambush();

    const events = detonate(play, missile);

    expect(hitTargets(events)).toEqual([PLAYER_ID]);
    expect(heardOf("shipAttackedOther")).toEqual([]);
  });
});

describe("a launching player in the reach of a blast", () => {
  /**
   * The player on the first tick of a launch in front of the blast of a missile
   * of `who`, with what is left of the shield and the bank behind it.
   */
  function launching(
    who: "the player" | "an NPC",
    left: { readonly aftShield: number; readonly energy: number },
  ) {
    const play = place({ centre: BY_THE_STATION });
    const { player, combat, world } = play.scene;
    playerInReach(play);
    const launcher = npcLauncher(play);
    const id = who === "the player" ? PLAYER_ID : launcher.id;
    const missile = missileOf(play, id);
    player.mode = "launching";
    player.launchElapsed = 0;
    Object.assign(combat, left);
    const from = player.position;
    requestMissileEnd(world, missile, true, missilePoseOf(missile));
    heard.length = 0;

    // The whole step of the game, which flies the launch too.
    const events = stepMissiles(play.scene, 1);

    expect(player.mode).toBe("launching");
    const { launchSpeed } = laveFixture().config;
    expect(length(sub(player.position, from))).toBeCloseTo(launchSpeed * DT, 6);
    return { play, combat, launcher, missile, events };
  }

  it.each([
    { who: "the player", offence: false },
    { who: "an NPC", offence: true },
  ] as const)(
    "loses shield and energy to a missile of $who; an offence: $offence",
    ({ who, offence }) => {
      const { play, combat, launcher, missile, events } = launching(who, {
        aftShield: 1,
        energy: 100,
      });

      expect(ofKind(events, "shipHit")).toEqual([
        expect.objectContaining({ target: PLAYER_ID, source: missile.id }),
      ]);
      expect(combat.aftShield).toBe(0);
      expect(combat.energy).toBeLessThan(100);
      expect(combat.energy).toBeGreaterThan(0);
      expect(offences()).toEqual(
        offence ? [{ by: launcher.id, on: PLAYER_ID }] : [],
      );
      expect(launcher.bounty).toBe(offence ? SEEN : 0);
      expect(legalStatus(play)).toBe(0);
      expect(play.scene.world.station.marks).toEqual(
        offence ? [launcher.id] : [],
      );
    },
  );

  it.each(["the player", "an NPC"] as const)(
    "is not killed by a missile of %s that empties the bank",
    (who) => {
      const { combat, events } = launching(who, { aftShield: 0, energy: 1 });

      expect(hitTargets(events)).toEqual([PLAYER_ID]);
      expect(combat.energy).toBe(0);
      expect(ofKind(events, "playerDestroyed")).toEqual([]);
    },
  );
});

it("an NPC that dies by its own blast is nobody's kill", () => {
  const play = place();
  const at = inReach(play.centre, AHEAD, hullRadius("adder"));
  const launcher = ship(play.scene, "adder", at, "trader");
  const missile = missileOf(play, launcher.id);
  launcher.energy = 1;

  const events = detonate(play, missile);

  expect(ofKind(events, "shipDestroyed")).toEqual([
    expect.objectContaining({ id: launcher.id, killer: NO_ENTITY }),
  ]);
  expect(ofKind(events, "killRewarded")).toEqual([]);
  expect(heardOf("shipKilledOther")).toEqual([]);
  expect(offences()).toEqual([]);
});

/** Take a ship out of the world, as if it had been destroyed in a step before. */
function remove({ scene: { world } }: Place, gone: Entity): void {
  killEntity(world, gone.id);
  world.store.commit();
}

describe("a blast whose launcher is gone", () => {
  /** Who judges: the police alone, the main station alone, or both. */
  const LAW = {
    police: { centre: LANE },
    station: { centre: BY_THE_STATION, police: false },
    both: { centre: BY_THE_STATION },
  } as const;

  /** The bounty of every living ship. */
  const bounties = ({ scene }: Place): ReadonlyMap<EntityId, number> =>
    new Map(
      scene.world.store.live
        .filter(({ kind, dead }) => kind === "ship" && !dead)
        .map(({ id, bounty }) => [id, bounty]),
    );

  /** `victim`, a clean pirate, fights `target`. */
  function fights(victim: Entity, target: Entity): void {
    victim.role = "pirate";
    victim.nav.targetId = target.id;
    victim.nav.behaviour = "ATTACK_TARGET";
  }

  /**
   * One blast on `victim`; the ships whose bounty it changed, with the new
   * one. The player is neither marked nor paid, and the next step runs.
   */
  function blast(
    play: Place,
    victim: EntityId,
    {
      arm,
      launcherLives = false,
      targetId,
    }: {
      /** Done when the missile is in place, so that nothing flies before. */
      readonly arm?: () => void;
      readonly launcherLives?: boolean;
      readonly targetId?: EntityId;
    } = {},
  ) {
    const { scene } = play;
    const launcher = npcLauncher(play);
    const missile = missileOf(
      play,
      launcher.id,
      targetId === undefined ? {} : { targetId },
    );
    arm?.();
    if (!launcherLives) remove(play, launcher);
    const before = bounties(play);

    const events = detonate(play, missile);

    expect(hitTargets(events)).toContain(victim);
    const marked = [...bounties(play)].filter(
      ([id, bounty]) => bounty !== before.get(id),
    );
    const answers = {
      marked,
      missile,
      launcher,
      events,
      police: defenceTargetsOf(play.police),
      station: [...scene.world.station.marks],
    };
    events.push(...stepMissiles(scene, 1));
    expect(ofKind(events, "aiFaulted")).toEqual([]);
    expect(ofKind(events, "killRewarded")).toEqual([]);
    expect(scene.combat.standing).toMatchObject({ legalStatus: 0, kills: 0 });
    return answers;
  }

  it("on a clean trader marks and pays nobody, and the police and the station are alarmed", () => {
    const play = place(LAW.both);
    const { scene, police } = play;
    const trader = traderInReach(play);
    trader.energy = 1;
    const later = scene.player.tick + 100_000;
    const arm = (): void => {
      if (police?.ai) police.ai.wakeTick = later;
    };
    const alert = scene.world.station.alert;

    const { marked, missile, events } = blast(play, trader.id, { arm });

    expect(offences()).toEqual([{ by: missile.id, on: trader.id }]);
    expect(marked).toEqual([]);
    expect(ofKind(events, "shipDestroyed")).toEqual([
      expect.objectContaining({ id: trader.id, killer: NO_ENTITY }),
    ]);
    expect(heardOf("shipKilledOther")).toEqual([]);
    expect(police?.ai?.wakeTick).toBeLessThan(later);
    expect(scene.world.station.alert).toBeGreaterThan(alert);
  });

  it.each(["police", "station", "both"] as const)(
    "on a clean pirate that fights a trader marks the pirate, seen by: %s",
    (law) => {
      const play = place(LAW[law]);
      const pirate = traderInReach(play);

      const { marked } = blast(play, pirate.id, {
        arm: () => {
          fights(pirate, play.decoy);
        },
      });

      expect(marked).toEqual([[pirate.id, SEEN]]);
    },
  );

  it.each(["police", "station"] as const)(
    "and so does the blast of a clean launcher that lives, seen by: %s",
    (law) => {
      const play = place(LAW[law]);
      const pirate = traderInReach(play);

      const { marked } = blast(play, pirate.id, {
        launcherLives: true,
        arm: () => {
          fights(pirate, play.decoy);
        },
      });

      expect(marked).toEqual([[pirate.id, SEEN]]);
    },
  );

  it.each(["police", "station"] as const)(
    "on a clean pirate that fights another pirate marks nobody, and the other pirate is a defence target of: %s",
    (law) => {
      const play = place(LAW[law]);
      const pirate = traderInReach(play);
      play.decoy.role = "pirate";

      const answers = blast(play, pirate.id, {
        // The missile itself is aimed at no pirate.
        targetId: ship(
          play.scene,
          "python",
          add(play.centre, vec(8_000, 2_000, 0)),
          "trader",
        ).id,
        arm: () => {
          fights(pirate, play.decoy);
        },
      });

      expect(answers.marked).toEqual([]);
      expect(answers[law]).toEqual([play.decoy.id]);
    },
  );

  it("on a clean trader is forgiven when the missile was aimed at a pirate, which becomes a defence target", () => {
    const play = place(LAW.both);
    play.decoy.role = "pirate";
    const trader = traderInReach(play);

    const { marked, police, station } = blast(play, trader.id);

    expect(marked).toEqual([]);
    expect(police).toEqual([play.decoy.id]);
    expect(station).toEqual([play.decoy.id]);
  });

  it("on the main station leaves no mark on anybody", () => {
    const { station } = layout;
    const out = normalizeVec(sub(BY_THE_STATION, station.position));
    const play = place({
      centre: add(station.position, scale(out, station.radius + GAP)),
    });

    const { marked, missile } = blast(play, MAIN_STATION_ID);

    expect(offences()).toEqual([{ by: missile.id, on: MAIN_STATION_ID }]);
    expect(marked).toEqual([]);
  });
});

it("two missiles of two launchers 100 m apart at one target give one blast and one credit", () => {
  const play = place({ police: false });
  const { scene, centre, decoy } = play;
  const first = npcLauncher(play);
  const second = ship(
    scene,
    "adder",
    add(centre, vec(500, 0, -3_000)),
    "trader",
  );
  // It outlives a blast, so a second one would hit it again.
  const witness = traderInReach(play, vec(0, 1, 0));
  const beside = add(centre, vec(100, 0, 0));
  const missile = missileOf(play, first.id);
  const other = missileOf(play, second.id, { position: beside });
  missile.position = centre;
  bringInReach(play);

  const events = detonate(play, missile, other);

  expect(
    ofKind(events, "missileDetonated").map(({ missile: id }) => id),
  ).toEqual([missile.id]);
  expect(ofKind(events, "missileDestroyed")).toHaveLength(1);
  const hits = ofKind(events, "shipHit").filter(
    ({ target }) => target === witness.id,
  );
  expect(hits.map(({ source }) => source)).toEqual([missile.id]);
  expect(ofKind(events, "shipDestroyed")).toEqual([
    expect.objectContaining({ id: decoy.id, killer: first.id }),
  ]);
  const credits = heardOf("shipKilledOther").filter(({ a }) => a === decoy.id);
  expect(credits.map(({ to }) => to)).toEqual([first.id]);
});

describe("bodies that are no ships in flight", () => {
  it("a capsule, a pod, a buoy, another missile and a wreck each get their hit", () => {
    const run = (verb: "detonate" | "selfDestruct") => {
      const { position, radius } = layout.witchpoint;
      const play = place({ centre: add(position, vec(0, 0, radius + GAP)) });
      const { scene, centre } = play;
      const burning = wreck(play, vec(0, -1, 0));
      const bodies = [
        WITCHPOINT_BUOY_ID,
        burning.id,
        capsule(play, vec(1, 0, 0)).id,
        body(play, vec(0, 1, 0), {
          kind: "cargo",
          specKey: "barrel",
          scanClass: "CLASS_CARGO",
          maxEnergy: 1,
        }).id,
      ];
      // The first one flies on while the second is launched, and a missile rams
      // the buoy ahead of the blast's place: so the one that detonates is last.
      const other = missileOf(play, PLAYER_ID, {
        position: add(centre, vec(0, 0, 300)),
      });
      const missile = missileOf(play, PLAYER_ID);
      const events = stepWithEnds(scene, new Map([[missile.id, verb]]));
      return {
        bodies: [...bodies, other.id],
        hit: hitTargets(events).sort((a, b) => a - b),
        left: burning.energy,
      };
    };

    const blast = run("detonate");
    const none = run("selfDestruct");

    expect(blast.hit).toEqual(blast.bodies);
    expect(none.hit).toEqual([]);
    // The wreck burns out sooner.
    expect(blast.left).toBeLessThan(none.left);
    expect(blast.left).toBeGreaterThan(0);
  });

  it.each(["the player", "an NPC"])(
    "a wreck that ends by a missile of %s gives nobody anything",
    (who) => {
      const run = (verb: "detonate" | "selfDestruct") => {
        const play = place();
        const launcher = npcLauncher(play);
        const burning = wreck(play, vec(1, 0, 0));
        const missile = missileOf(
          play,
          who === "the player" ? PLAYER_ID : launcher.id,
        );
        burning.energy = 10;
        heard.length = 0;
        const events = stepWithEnds(play.scene, new Map([[missile.id, verb]]));
        return { play, launcher, events };
      };

      const { play, launcher, events } = run("detonate");

      expect(ofKind(events, "wreckExploded")).toHaveLength(1);
      expect(ofKind(events, "killRewarded")).toEqual([]);
      expect(play.scene.combat.standing.kills).toBe(0);
      expect(heardOf("shipKilledOther")).toEqual([]);
      expect(offences()).toEqual([]);
      expect([legalStatus(play), launcher.bounty]).toEqual([0, 0]);
      // It is the blast that ended it.
      expect(ofKind(run("selfDestruct").events, "wreckExploded")).toEqual([]);
    },
  );
});
