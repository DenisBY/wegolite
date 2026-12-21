// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The self-destruct of an abandoned police or defence hull (plan 32-09, AI-10,
 * D-01): `responseComponent_standard_shipLaunchedEscapePod`
 * (`oolite-priorityai.js:5579-5589`, pin 7437f22) says `oolite_eject`, which
 * has no template, and under `oolite_flag_selfDestructAbandonedShip` starts a
 * 10 s timer whose `ship.explode()` destroys the hull with no killer
 * (`OOJSShip.m:3123-3125`). The two trees that set the flag are the police
 * tree (`oolite-policeAI.js:37`) and the defence ship's
 * (`oolite-defenseShipAI.js:38`).
 *
 * The cases run the real priority trees in a populated Lave session emptied of
 * its ships (`aiWorldTwin`, `stepSim`), and stage the abandonment through the
 * combat step with the ejection facts (`resolveShots`, as plan 32-07's tests
 * do): low laser hits on the ship until its one-in-four roll passes.
 */

import { describe, expect, it } from "vitest";

import { priorityAi, createPriorityAi } from "../../../src/sim/ai/priority.js";
import { HANDLER_SETS } from "../../../src/sim/ai/priority/handlers.js";
import type { HandlerSetId } from "../../../src/sim/ai/priority/handlers.js";
import {
  isStarted,
  launchEndTick,
  readSlot,
} from "../../../src/sim/ai/priority/state.js";
import { AI_REGISTRY } from "../../../src/sim/ai/registry.js";
import { TICKS_PER_SECOND } from "../../../src/sim/ai/time.js";
import type { AiComponent } from "../../../src/sim/ai/types.js";
import type { HitReaction, HitRecord } from "../../../src/sim/combat/ledger.js";
import { resolveShots } from "../../../src/sim/combat/step.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import type { StepOptions } from "../../../src/sim/flight/step.js";
import { add, identity, vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { npcStepFactsFor, stepSim } from "../../../src/sim/sim.js";
import { DT } from "../../../src/sim/time.js";
import { shouldAbandon } from "../../../src/sim/world/abandon.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import type { Entity } from "../../../src/sim/world/entity.js";
import {
  MAIN_STATION_ID,
  NO_ENTITY,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import {
  SnapshotError,
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import { queueDefender } from "../../../src/sim/world/station-launch.js";
import { stepView } from "../../../src/sim/world/view-impl.js";
import { killEntity, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { aiWorldTwin } from "../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../helpers/ai-world.js";
import { committedCrewContent } from "../../helpers/crew-content.js";

/** Oolite's timer, `new Timer(..., 10)`, at the fixed 120 Hz step. */
const SELF_DESTRUCT_TICKS = 10 * 120;

/** How long a hulk without a timer is watched after its abandonment. */
const WATCH_TICKS = SELF_DESTRUCT_TICKS + 100;

const CREW = committedCrewContent();

describe("an abandoned police or defence hull (D-01)", () => {
  it.each([
    ["police", policeScene],
    ["defense-ship", defenderScene],
  ] as const)(
    "on the %s tree destroys itself 10 s after ejecting, with debris, no comms and no credit",
    (tree, scene) => {
      // Arrange: the ship after its first reconsideration, its handlers set.
      const { twin, ship } = scene();
      stepUntil(twin, () => handlerSetOf(ship) !== null, 30);
      expect(ship.ai?.params["tree"]).toBe(tree);
      const set = handlerSetOf(ship);
      expect(
        set === null ? undefined : HANDLER_SETS[set].shipLaunchedEscapePod,
      ).toBe("standard_shipLaunchedEscapePod");
      const source = spawnInert(twin, add(ship.position, vec(0, 0, 2_000)));
      const kills = twin.combat.standing.kills;

      // Act
      const { tick, events } = abandon(twin, ship, source);
      events.push(...stepTo(twin, tick + SELF_DESTRUCT_TICKS - 1));
      const aliveBefore = twin.world.store.get(ship.id) !== undefined;
      const before = new Set(twin.world.store.live.map((entity) => entity.id));
      const last = twin.step();
      events.push(...last);

      // Assert
      expect(ship.hulk).toBe(true);
      expect(ship.selfDestructTick).toBe(tick + SELF_DESTRUCT_TICKS);
      expect(aliveBefore).toBe(true);
      expect(twin.world.store.get(ship.id)).toBeUndefined();
      expect(
        last.filter(
          (event) => event.kind === "shipDestroyed" && event.id === ship.id,
        ),
      ).toEqual([expect.objectContaining({ killer: NO_ENTITY })]);
      const released = twin.world.store.live.filter(
        (entity) =>
          !before.has(entity.id) &&
          (entity.kind === "wreckage" || entity.kind === "cargo"),
      );
      expect(released.length).toBeGreaterThan(0);
      expect(commsFrom(events, ship.id)).toEqual([]);
      expect(events.filter((event) => event.kind === "killRewarded")).toEqual(
        [],
      );
      expect(twin.combat.standing.kills).toBe(kills);
    },
  );

  it("keeps the first timer when shipLaunchedEscapePod is delivered again", () => {
    // Arrange
    const { twin, ship } = policeScene();
    stepUntil(twin, () => handlerSetOf(ship) !== null, 30);
    const ai = copyAi(ship);
    const source = spawnInert(twin, add(ship.position, vec(0, 0, 2_000)));
    const { tick } = abandon(twin, ship, source);
    stepTo(twin, tick + 600);

    // Act: the police AI hears the launch a second time, 5 s later.
    priorityAi.onEvent?.(
      {
        self: ship.id,
        view: stepView(
          twin.world,
          twin.state,
          twin.layout,
          undefined,
          undefined,
        ),
        ctl: createShipControl(twin.world, ship.id, twin.state.tick),
        ai,
        random: () => 0.5,
      },
      { to: ship.id, name: "shipLaunchedEscapePod", a: source.id },
    );

    // Assert
    expect(ship.selfDestructTick).toBe(tick + SELF_DESTRUCT_TICKS);
  });

  it("gets no timer when the police ship abandons while still launching", () => {
    // Arrange: a station launch whose AI is paused until the launch ends.
    const { twin, ship } = defenderScene();
    const launching = ship.ai !== null && launchEndTick(ship.ai) !== 0;
    const source = spawnInert(twin, add(ship.position, vec(0, 0, 2_000)));

    // Act
    const { tick } = abandon(twin, ship, source);
    stepTo(twin, tick + WATCH_TICKS);

    // Assert
    expect(launching).toBe(true);
    expect(ship.hulk).toBe(true);
    expect(ship.selfDestructTick).toBeUndefined();
    expect(twin.world.store.get(ship.id)).toBe(ship);
  });

  it("gets no timer when a defender abandons after its launch and before its handlers are set", () => {
    // Arrange: the launch has ended and the start-up think's `setPriorities`
    // has cleared the handler set until the next reconsideration
    // (`oolite-priorityai.js:567-583`).
    const { twin, ship } = defenderScene();
    stepUntil(twin, () => ship.ai !== null && launchEndTick(ship.ai) === 0, 30);
    const ai = ship.ai;
    const interval =
      ai !== null &&
      readSlot(ai.params, "hs") === null &&
      isStarted(ai) &&
      launchEndTick(ai) === 0;
    const source = spawnInert(twin, add(ship.position, vec(0, 0, 2_000)));

    // Act
    const { tick } = abandon(twin, ship, source);
    stepTo(twin, tick + WATCH_TICKS);

    // Assert
    expect(interval).toBe(true);
    expect(ship.hulk).toBe(true);
    expect(ship.selfDestructTick).toBeUndefined();
    expect(twin.world.store.get(ship.id)).toBe(ship);
  });
});

describe("a trader's hulk (D-01)", () => {
  it("gets no timer and is still there 30 s later", () => {
    // Arrange
    const { twin, ship } = traderScene();
    const source = spawnInert(twin, add(ship.position, vec(0, 0, 2_000)));

    // Act
    const { tick } = abandon(twin, ship, source);
    stepTo(twin, tick + 30 * TICKS_PER_SECOND);

    // Assert
    expect(ship.hulk).toBe(true);
    expect(ship.selfDestructTick).toBeUndefined();
    expect(twin.world.store.get(ship.id)).toBe(ship);
  });

  it("is never the target of a police ship next to it", () => {
    // Arrange
    const { twin, ship } = traderScene();
    const source = spawnInert(twin, add(ship.position, vec(0, 0, 2_000)));
    abandon(twin, ship, source);
    const police = spawnPolice(twin, add(ship.position, vec(1_000, 0, 0)));

    // Act
    const targets = new Set<number>();
    for (let i = 0; i < 30 * TICKS_PER_SECOND; i += 1) {
      twin.step();
      targets.add(police.nav.targetId);
    }

    // Assert
    expect(handlerSetOf(police)).not.toBeNull();
    expect(targets.has(ship.id)).toBe(false);
  });
});

describe("the self-destruct timer across a save and a load", () => {
  it("explodes a police hulk saved 5 s after ejecting and loaded at its own tick, not 10 s after the load", () => {
    // Arrange: the hulk 5 s into its timer, saved and loaded.
    const { twin, ship } = policeScene();
    stepUntil(twin, () => handlerSetOf(ship) !== null, 30);
    const source = spawnInert(twin, add(ship.position, vec(0, 0, 2_000)));
    const { tick } = abandon(twin, ship, source);
    stepTo(twin, tick + SELF_DESTRUCT_TICKS / 2);
    const saved = hashWorld(twin.state, twin.world, twin.combat);
    const loaded = loadedCopy(twin);
    const due = loaded.world.store.get(ship.id)?.selfDestructTick;

    // Act
    const alive: boolean[] = [];
    const events: SimEvent[] = [];
    while (loaded.state.tick < tick + SELF_DESTRUCT_TICKS) {
      alive.push(loaded.world.store.get(ship.id) !== undefined);
      events.push(...loaded.step());
    }

    // Assert
    expect(loaded.hash).toBe(saved);
    expect(due).toBe(tick + SELF_DESTRUCT_TICKS);
    expect(alive.length).toBe(SELF_DESTRUCT_TICKS / 2);
    expect(alive.every((value) => value)).toBe(true);
    expect(loaded.world.store.get(ship.id)).toBeUndefined();
    expect(
      events.filter(
        (event) => event.kind === "shipDestroyed" && event.id === ship.id,
      ),
    ).toEqual([expect.objectContaining({ killer: NO_ENTITY })]);
  });

  it("refuses a save whose ship has a self-destruct tick and is no hulk", () => {
    // Arrange
    const { twin, ship } = traderScene();
    const snapshot = JSON.parse(JSON.stringify(snapshotWorld(twin.world))) as {
      entities: Record<string, unknown>[];
    };
    const saved = snapshot.entities.find((entity) => entity["id"] === ship.id);
    if (saved === undefined) throw new Error("the ship is not in the save");
    saved["selfDestructTick"] = twin.state.tick + 10;

    // Act / Assert
    expect(saved["hulk"]).toBe(false);
    expect(() => parseWorldSnapshot(snapshot)).toThrow(SnapshotError);
  });

  it("unsets the tick of a live ship that is no hulk, which stays alive past it", () => {
    // Arrange: state written past the decoder.
    const { twin, ship } = traderScene();
    const due = twin.state.tick + 10;
    ship.selfDestructTick = due;

    // Act
    twin.step();
    const afterOne = ship.selfDestructTick;
    stepTo(twin, due + TICKS_PER_SECOND);

    // Assert
    expect(afterOne).toBeUndefined();
    expect(ship.hulk).toBe(false);
    expect(twin.world.store.get(ship.id)).toBe(ship);
  });
});

// Helpers

interface Scene {
  readonly twin: AiWorldTwin;
  readonly ship: Entity;
}

/** A launched Lave session with every ship of its population removed. */
function emptyTwin(): AiWorldTwin {
  const twin = aiWorldTwin({
    arrange: (world) => {
      for (const entity of [...world.store.live]) killEntity(world, entity.id);
    },
  });
  // The kills commit in the first step.
  twin.step();
  return twin;
}

/** A police Viper on the police tree, 4 km ahead of the player. */
function policeScene(): Scene {
  const twin = emptyTwin();
  const ship = spawnPolice(twin, add(twin.state.position, vec(0, 0, -4_000)));
  return { twin, ship };
}

/**
 * A station defender queued alone against the player and released: the
 * station's defence ship, the police tree's CLASS_POLICE Viper on the
 * `defense-ship` tree, still launching.
 */
function defenderScene(): Scene {
  const twin = emptyTwin();
  const facts = twin.options.stationLaunch;
  if (facts === undefined) throw new Error("the twin has no launch facts");
  const view = stepView(
    twin.world,
    twin.state,
    twin.layout,
    undefined,
    undefined,
  );
  expect(
    queueDefender(twin.world, view, PLAYER_ID, facts, twin.state.tick),
  ).toBe("queued");
  const before = new Set(twin.world.store.live.map((entity) => entity.id));
  let ship: Entity | undefined;
  stepUntil(
    twin,
    () => {
      ship = twin.world.store.live.find((entity) => !before.has(entity.id));
      return ship !== undefined;
    },
    30,
  );
  if (ship === undefined) throw new Error("no ship launched");
  expect(ship.role).toBe("defense_ship");
  expect(ship.ownerId).toBe(MAIN_STATION_ID);
  return { twin, ship };
}

/** A Cobra trader on the trader tree after its first reconsideration. */
function traderScene(): Scene {
  const twin = emptyTwin();
  const ship = spawnRecordShip(
    twin,
    "cobra3-trader",
    add(twin.state.position, vec(0, 0, -4_000)),
    { role: "trader", ai: createPriorityAi("trader", twin.state.tick) },
  );
  stepUntil(twin, () => handlerSetOf(ship) !== null, 30);
  return { twin, ship };
}

function spawnPolice(twin: AiWorldTwin, position: Vec3): Entity {
  return spawnRecordShip(twin, "viper", position, {
    role: "police",
    ai: createPriorityAi("police", twin.state.tick),
  });
}

/** A ship with no AI, the source of the hits. */
function spawnInert(twin: AiWorldTwin, position: Vec3): Entity {
  return spawnRecordShip(twin, "adder", position, { role: "trader", ai: null });
}

/** A ship of the compiled record `key` at `position`, at rest. */
function spawnRecordShip(
  twin: AiWorldTwin,
  key: string,
  position: Vec3,
  extra: { readonly role: string; readonly ai: AiComponent | null },
): Entity {
  const record = twin.content.records.find((entry) => entry.key === key);
  if (record === undefined) throw new Error(`no ${key} record`);
  const result = spawnEntity(
    twin.world,
    {
      kind: "ship",
      specKey: record.key,
      scanClass:
        record.scanClass === "CLASS_POLICE" ? "CLASS_POLICE" : "CLASS_NEUTRAL",
      position,
      orientation: identity(),
      radius: record.radius,
      speed: 0,
      maxEnergy: record.maxEnergy,
      energyRechargeRate: record.energyRechargeRate,
      ...extra,
    },
    twin.state.tick,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** Whether `id` names a set of `HANDLER_SETS`. */
function isHandlerSetId(id: string): id is HandlerSetId {
  return Object.hasOwn(HANDLER_SETS, id);
}

/** The id of the ship's active handler set, or null. */
function handlerSetOf(ship: Entity): HandlerSetId | null {
  const ai = ship.ai;
  if (ai === null) return null;
  const id = readSlot(ai.params, "hs");
  return id !== null && isHandlerSetId(id) ? id : null;
}

/** A copy of the ship's AI record, as it is before the abandonment drops it. */
function copyAi(ship: Entity): AiComponent {
  const ai = ship.ai;
  if (ai === null) throw new Error("the ship has no AI");
  return structuredClone(ai);
}

/** The step options with the ejection facts (plan 32-14 sets them in play). */
function ejectionOptions(twin: AiWorldTwin): StepOptions {
  const combat = twin.options.combat;
  if (combat === undefined) throw new Error("the twin has no combat options");
  return { ...twin.options, combat: { ...combat, ejection: { crew: CREW } } };
}

/** The tick's NPC facts with a pod fitted to every kind. */
function ejectionNpc(twin: AiWorldTwin): NpcStepFacts {
  const facts = npcStepFactsFor(ejectionOptions(twin), twin.combat);
  const system = facts.system;
  if (system === undefined) throw new Error("the twin has no system facts");
  return {
    ...facts,
    system: {
      ...system,
      shipKinds: system.shipKinds.map((kind) => ({ ...kind, hasEscapePod: 1 })),
    },
  };
}

/**
 * Low laser hits on `ship` by `source` on the current tick, as many as it
 * takes for its abandon roll to pass (`shouldAbandon`'s roll is keyed by the
 * ship, the tick and the hit's ordinal); the tick and the combat step's events.
 */
function abandon(
  twin: AiWorldTwin,
  ship: Entity,
  source: Entity,
): { tick: number; events: SimEvent[] } {
  const tick = twin.state.tick;
  const npc = ejectionNpc(twin);
  const kinds = npc.system?.shipKinds;
  const capsule = twin.content.debris?.capsule;
  ship.energy = ship.maxEnergy / 10;
  const low: HitReaction = {
    victim: ship.id,
    aggressor: source.id,
    kind: "laser",
    lethal: false,
    energyRemaining: 1,
    amount: 0.25,
  };
  let count = 1;
  while (
    shouldAbandon(twin.world, ship, low, kinds, capsule, tick, count - 1) ===
    undefined
  ) {
    count += 1;
    if (count > 64) throw new Error("no hit of the tick rolls a pass");
  }
  const records: HitRecord[] = Array.from({ length: count }, () => ({
    kind: "laser",
    source: source.id,
    target: ship.id,
    amount: 0.25,
    sourcePosition: source.position,
  }));
  const events = resolveShots(
    twin.world,
    true,
    twin.state,
    twin.combat,
    [],
    ejectionOptions(twin),
    DT,
    twin.layout,
    AI_REGISTRY,
    undefined,
    records,
    npc,
  );
  expect(ship.hulk).toBe(true);
  return { tick, events };
}

/** Step until `done`, at most `seconds`. */
function stepUntil(
  twin: AiWorldTwin,
  done: () => boolean,
  seconds: number,
): void {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i += 1) {
    if (done()) return;
    twin.step();
  }
  if (!done()) throw new Error(`not within ${String(seconds)} s`);
}

/** Step until the twin's tick is `tick`; the events. */
function stepTo(twin: AiWorldTwin, tick: number): SimEvent[] {
  const events: SimEvent[] = [];
  while (twin.state.tick < tick) events.push(...twin.step());
  return events;
}

/** The comms messages `ship` sent among `events`. */
function commsFrom(events: readonly SimEvent[], ship: number): SimEvent[] {
  return events.filter(
    (event) => event.kind === "commsMessage" && event.from === ship,
  );
}

/** A loaded copy of the twin's session, stepped on its own. */
interface LoadedCopy {
  readonly state: FlightState;
  readonly world: World;
  /** `hashWorld` of the copy right after the load. */
  readonly hash: string;
  step(): SimEvent[];
}

/**
 * The twin's world saved through its JSON snapshot and loaded again
 * (`snapshotWorld`, `parseWorldSnapshot`, `restoreWorld`), with copies of the
 * player's flight and combat state; its steps take the twin's options.
 */
function loadedCopy(twin: AiWorldTwin): LoadedCopy {
  const json: unknown = JSON.parse(JSON.stringify(snapshotWorld(twin.world)));
  const world = restoreWorld(parseWorldSnapshot(json));
  const state = structuredClone(twin.state);
  const combat = structuredClone(twin.combat);
  const hash = hashWorld(state, world, combat);
  return {
    state,
    world,
    hash,
    step: () =>
      stepSim(
        state,
        world,
        twin.layout,
        twin.config,
        ZERO_INTENT,
        [],
        DT,
        twin.options,
        combat,
      ),
  };
}
