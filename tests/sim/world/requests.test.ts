// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The group requests of plan 23-35: the help call, the distress call and the
 * escort offer, through the real `ShipControl` members in a real `stepWorld`
 * (so the actor's own events take plan 23-11's inline path) and through the
 * world functions with a real `WorldView`.
 *
 * Expected orders, gates and return values come from the C at pin 7437f22
 * (`ShipEntityAI.m:315-348`, `:641-760`; `ShipEntity.m:11905-11983`), never
 * from a run of the code under test. The ships run a synthetic module under
 * the priority key that declares `drainAfterThink`, whose `onEvent` records
 * each delivery and then runs the real priority `onEvent`, so plan 23-11's
 * engine effects apply at delivery.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createPriorityAi, priorityAi } from "../../../src/sim/ai/priority.js";
import {
  foundTarget,
  setDockInstruction,
  setFoundTarget,
  setLaunchEndTick,
  setMaxEscorts,
  setMessageExpiryTick,
  setPrimaryAggressor,
  writeConstructorState,
  writeEntry,
} from "../../../src/sim/ai/priority/state.js";
import {
  MAIN_STATION_ID,
  MAX_ENTITIES,
  PLAYER_ID,
} from "../../../src/sim/world/ids.js";
import {
  addGroupMember,
  ensureStationGroup,
} from "../../../src/sim/world/group-members.js";
import { MAX_WORLD_GROUPS } from "../../../src/sim/world/limits.js";
import { retireShip } from "../../../src/sim/world/retire.js";
import { sanitizeGroups } from "../../../src/sim/world/sanitize.js";
import {
  restoreWorld,
  snapshotWorld,
} from "../../../src/sim/world/snapshot.js";
import type { WorldSnapshot } from "../../../src/sim/world/snapshot.js";
import { rowSystemFacts } from "../../helpers/ai-facts.js";
import type { AiContext, AiEvent } from "../../../src/sim/ai/types.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { createRngState, rngNext } from "../../../src/sim/rng.js";
import {
  offerEscort,
  postDistress,
  postHelpRequest,
} from "../../../src/sim/world/requests.js";
import type { WorldView } from "../../../src/sim/world/view.js";
import { createWorldView } from "../../../src/sim/world/view-impl.js";
import { createShipControl } from "../../../src/sim/world/control-impl.js";
import { add, identity, sub, vec } from "../../../src/sim/math.js";
import type { Entity, SpawnInit } from "../../../src/sim/world/entity.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import type { NpcStepFacts } from "../../../src/sim/npc/stats.js";
import { createWorld, spawnEntity } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout } = laveFixture();

describe("requestHelpFromGroup (groupAttackTarget, ShipEntityAI.m:315-348)", () => {
  it("should post to the members in group order and handle the requester's own event at the call, never queued", () => {
    // Arrange: a three-ship group; the middle ship asks for help.
    const world = createWorld(1);
    const target = ship(world);
    const first = ship(world);
    const requester = ship(world);
    const last = ship(world);
    group(world, first.id, [first, requester, last]);
    requester.nav.targetId = target.id;
    const log = deliveries();
    let handledAtReturn: readonly string[] = [];
    let queuedAtReturn: readonly EntityId[] = [];

    // Act
    runTick(
      world,
      new Map([
        [
          requester.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            handledAtReturn = [...log.entries];
            queuedAtReturn = world.aiQueue
              .filter((e) => e.name === "helpRequestReceived")
              .map((e) => e.to);
          },
        ],
      ]),
      log,
    );

    // Assert
    const help = `helpRequestReceived(${String(requester.id)},${String(target.id)})`;
    expect(handledAtReturn).toEqual([`${String(requester.id)}:${help}`]);
    expect(queuedAtReturn).toEqual([first.id, last.id]);
    expect(log.entries).toEqual([
      `${String(requester.id)}:${help}`,
      `${String(first.id)}:${help}`,
      `${String(last.id)}:${help}`,
    ]);
  });

  it("should give each recipient the requester's target as its found target at delivery", () => {
    // Arrange
    const world = createWorld(1);
    const target = ship(world);
    const leader = ship(world);
    const requester = ship(world);
    const wingman = ship(world);
    group(world, leader.id, [leader, requester, wingman]);
    requester.nav.targetId = target.id;

    // Act
    runTick(world, helpFrom(requester.id), deliveries());

    // Assert
    expect(
      [leader, requester, wingman].map((s) => foundTarget(aiOf(s))),
    ).toEqual([target.id, target.id, target.id]);
  });

  it("should forward to the escorts of a member with a separate escort group, so a ship both enumerations reach gets two events", () => {
    // Arrange: group L holds L, M and E; E is M's escort, so M's escort group
    // (M and E) is not M's group.
    const world = createWorld(1);
    const target = ship(world);
    const leader = ship(world);
    const member = ship(world);
    const escort = ship(world, { ownerId: member.id, escortSlot: 0 });
    group(world, leader.id, [leader, member, escort]);
    leader.nav.targetId = target.id;
    let queuedAtReturn: readonly EntityId[] = [];

    // Act
    runTick(
      world,
      new Map([
        [
          leader.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            queuedAtReturn = world.aiQueue.map((e) => e.to);
          },
        ],
      ]),
      deliveries(),
    );

    // Assert: L inline; then M, E from M's escorts, E at its own position.
    expect(queuedAtReturn).toEqual([member.id, escort.id, escort.id]);
  });

  it("should not forward to the escorts of a member that founded its group, whose escort group is its group", () => {
    // Arrange: a trader leading its own group with two escorts.
    const world = createWorld(1);
    const target = ship(world);
    const trader = ship(world);
    const escortA = ship(world, { escortSlot: 0 });
    const escortB = ship(world, { escortSlot: 1 });
    escortA.ownerId = trader.id;
    escortB.ownerId = trader.id;
    group(world, trader.id, [trader, escortA, escortB]);
    escortB.nav.targetId = target.id;
    let queuedAtReturn: readonly EntityId[] = [];

    // Act
    runTick(
      world,
      new Map([
        [
          escortB.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            queuedAtReturn = world.aiQueue.map((e) => e.to);
          },
        ],
      ]),
      deliveries(),
    );

    // Assert
    expect(queuedAtReturn).toEqual([trader.id, escortA.id]);
  });

  it("should deliver a lone requester's event to itself at the call", () => {
    // Arrange
    const world = createWorld(1);
    const target = ship(world);
    const requester = ship(world);
    requester.nav.targetId = target.id;
    const log = deliveries();
    let atReturn: readonly string[] = [];
    let queuedAtReturn = -1;

    // Act
    runTick(
      world,
      new Map([
        [
          requester.id,
          (ctx: AiContext) => {
            ctx.ctl.requestHelpFromGroup(ctx.self);
            atReturn = [...log.entries];
            queuedAtReturn = world.aiQueue.length;
          },
        ],
      ]),
      log,
    );

    // Assert
    expect(atReturn).toEqual([
      `${String(requester.id)}:helpRequestReceived(${String(requester.id)},${String(target.id)})`,
    ]);
    expect(queuedAtReturn).toBe(0);
  });

  it("should post nothing for a requester without a valid target", () => {
    // Arrange: one without a target, one targeting a ship that died.
    const world = createWorld(1);
    const gone = ship(world);
    const idle = ship(world);
    const stale = ship(world);
    group(world, idle.id, [idle, stale]);
    stale.nav.targetId = gone.id;
    gone.dead = true;
    const log = deliveries();

    // Act
    runTick(world, helpFrom(idle.id, stale.id), log);

    // Assert
    expect(log.entries).toEqual([]);
  });

  it("should post nothing from a control built without a view", () => {
    // Arrange
    const world = createWorld(1);
    const target = ship(world);
    const requester = ship(world);
    requester.nav.targetId = target.id;

    // Act
    createShipControl(world, requester.id, 0).requestHelpFromGroup(
      requester.id,
    );

    // Assert
    expect(world.aiQueue).toEqual([]);
  });
});

describe("requestHelpFromGroup of the main station (plan 25-13, ShipEntityAI.m:315-348)", () => {
  it("should post to the station first and then to the ships of its group, with its record's target", () => {
    // Arrange: two ships in the station's group 3, a pirate as its target.
    const world = createWorld(1);
    const pirate = ship(world);
    const patrol = [ship(world), ship(world)];
    expect(ensureStationGroup(world)).toBe(true);
    for (const member of patrol)
      addGroupMember(world, MAIN_STATION_ID, member.id);
    world.station.target = pirate.id;

    // Act
    postHelpRequest(world, offerView(world), MAIN_STATION_ID);

    // Assert
    expect(world.aiQueue).toEqual(
      [MAIN_STATION_ID, ...patrol.map((p) => p.id)].map((to) => ({
        to,
        name: "helpRequestReceived",
        a: MAIN_STATION_ID,
        b: pirate.id,
      })),
    );
  });

  it("should post to the station alone when its group has no ship", () => {
    // Arrange
    const world = createWorld(1);
    const pirate = ship(world);
    world.station.target = pirate.id;

    // Act
    postHelpRequest(world, offerView(world), MAIN_STATION_ID);

    // Assert
    expect(world.aiQueue).toEqual([
      {
        to: MAIN_STATION_ID,
        name: "helpRequestReceived",
        a: MAIN_STATION_ID,
        b: pirate.id,
      },
    ]);
  });

  it("should post nothing without a live target", () => {
    // Arrange: no target, then a dead one.
    const world = createWorld(1);
    const gone = ship(world);
    gone.dead = true;

    // Act
    postHelpRequest(world, offerView(world), MAIN_STATION_ID);
    world.station.target = gone.id;
    postHelpRequest(world, offerView(world), MAIN_STATION_ID);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });
});

describe("the main station's help request in the world step (plan 25-13)", () => {
  it("should reach a ship of the station's group before that ship thinks in the same tick", () => {
    // Arrange: a red station with the player as its target, due at tick 1,
    // and a ship of group 3 whose think is due at tick 1 too.
    const world = createWorld(1);
    const member = ship(world);
    expect(ensureStationGroup(world)).toBe(true);
    addGroupMember(world, MAIN_STATION_ID, member.id);
    world.station.alert = 3;
    world.station.target = PLAYER_ID;
    world.station.wakeAt = 1;
    const player = initFlightState(layout);
    player.mode = "inFlight";
    player.tick = 1;
    player.position = add(layout.station.position, vec(0, 0, 4_000));
    const order: string[] = [];
    const registry: AiRegistry = {
      priority: {
        think: (ctx) => {
          order.push(`${String(ctx.self)}:think`);
        },
        onEvent: (ctx, event) => {
          order.push(describeEvent(event));
          priorityAi.onEvent?.(ctx, event);
        },
        drainAfterThink: true,
      },
    };

    // Act
    stepWorld(world, player, layout, 1 / 120, registry);

    // Assert
    expect(order).toEqual([
      `${String(member.id)}:helpRequestReceived(${String(MAIN_STATION_ID)},${String(PLAYER_ID)})`,
      `${String(member.id)}:think`,
    ]);
    expect(world.station.marks).toEqual([PLAYER_ID]);
  });
});

describe("broadcastDistressMessage near the main station (plan 25-13, StationEntity.m:645-646)", () => {
  it("should post the call to the main station, which has a crew, in its scan position", () => {
    // Arrange: the distress scene moved next to the station.
    const { world, player, sender, aggressor } = distressScene();
    const station = layout.station.position;
    const offset = sub(station, sender.position);
    for (const entity of world.store.live) {
      entity.position = add(entity.position, offset);
    }
    player.position = add(player.position, offset);
    sender.position = add(station, vec(0, 0, 3_000));
    const view = viewOf(world, player);

    // Act
    postDistress(world, view, sender.id, TICK);

    // Assert
    const scanned = view.scanner(sender.id, true);
    expect(scanned).toContain(MAIN_STATION_ID);
    expect(world.aiQueue.map((event) => event.to)).toEqual(
      scanned.filter(
        (id) => id === MAIN_STATION_ID || world.store.get(id)?.kind === "ship",
      ),
    );
    expect(world.aiQueue).toContainEqual({
      to: MAIN_STATION_ID,
      name: "distressMessageReceived",
      a: aggressor.id,
      b: sender.id,
    });
  });
});

describe("a patrol added as one group (plan 25-12, ShipEntity.m:11959-11963, ShipEntityAI.m:315-348)", () => {
  it("should move a patrol ship that joins its leader to the end of the patrol, as Oolite's setGroup: and addShip: do", () => {
    // Arrange: s1, s2 and s3 join in that order.
    const { world, patrol } = joinedPatrol(3);

    // Act
    const members = offerView(world).groupMembers(patrol[0]);

    // Assert: [s0, s1, s2, s3] -> [s0, s3, s2, s1] -> [s0, s3, s1, s2] -> [s0, s2, s1, s3].
    expect(members).toEqual(at(patrol, [0, 2, 1, 3]));
  });

  it("should post from the leader to the patrol in its order and, after the leader, to the wingmen again", () => {
    // Arrange
    const { world, patrol } = joinedPatrol(3);

    // Act
    const to = helpRequestsFrom(world, patrol[0]);

    // Assert: each wingman twice, the leader once.
    expect(to).toEqual(at(patrol, [0, 1, 2, 3, 2, 1, 3]));
  });

  it("should post from a wingman to the leader's escort group as the wingmen joined, then to the wingmen again", () => {
    // Arrange
    const { world, patrol } = joinedPatrol(3);

    // Act
    const to = helpRequestsFrom(world, patrol[2]);

    // Assert
    expect(to).toEqual(at(patrol, [0, 1, 2, 3, 1, 2, 3]));
  });

  it("should post nothing from a wingman to a patrol ship that has not joined", () => {
    // Arrange: s3 has not joined.
    const { world, patrol } = joinedPatrol(2);

    // Act
    const to = helpRequestsFrom(world, patrol[1]);

    // Assert
    expect(to).toEqual(at(patrol, [0, 1, 2, 1, 2]));
  });

  it("should post once to each ship of an ordinary escort group", () => {
    // Arrange: a trader whose group is its escort group.
    const { world, mother, offerer } = offerScene();
    const second = ship(world, { role: "escort" });
    offerEscort(world, offerView(world), offerer.id, mother.id, TICK);
    offerEscort(world, offerView(world), second.id, mother.id, TICK);

    // Act
    const to = helpRequestsFrom(world, second.id);

    // Assert
    expect(to).toEqual([mother.id, offerer.id, second.id]);
  });
});

describe("broadcastDistressMessage (broadcastDistressMessageWithDumping:NO, ShipEntityAI.m:683-760)", () => {
  it("should post distressMessageReceived(a = aggressor, b = sender) to the scanned NPC ships in scan order", () => {
    // Arrange: two ships, a pod, a wreck and the player around the sender.
    const { world, player, sender, aggressor, near } = distressScene();
    const view = viewOf(world, player);

    // Act
    postDistress(world, view, sender.id, TICK);

    // Assert: the unpowered scan's ships, in its order; the pod is skipped
    // by the scan, the wreck has no crew and the player gets nothing from a
    // JS AI (:715).
    const ships = view
      .scanner(sender.id, true)
      .filter((id) => world.store.get(id)?.kind === "ship");
    expect(new Set(ships)).toEqual(
      new Set([aggressor.id, ...near.map((s) => s.id)]),
    );
    expect(world.aiQueue).toEqual(
      ships.map((to) => ({
        to,
        name: "distressMessageReceived",
        a: aggressor.id,
        b: sender.id,
      })),
    );
  });

  it("should release no cargo: the sender's cargo and the world's entities stay as they were (OOJSShip.m:3663)", () => {
    // Arrange: low energy, which would dump cargo with dumping on (:705).
    const { world, player, sender } = distressScene();
    sender.cargo = 3;
    sender.energy = 1;
    const view = viewOf(world, player);
    const entitiesBefore = world.store.live.map((e) => e.id);

    // Act
    postDistress(world, view, sender.id, TICK);

    // Assert
    expect(world.aiQueue.length).toBeGreaterThan(0);
    expect(sender.cargo).toBe(3);
    expect(world.store.live.map((e) => e.id)).toEqual(entitiesBefore);
  });

  it("should draw nothing and post nothing without a primary aggressor", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setPrimaryAggressor(aiOf(sender), 0);
    const streamBefore = sender.rng.combat;

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(sender.rng.combat).toBe(streamBefore);
    expect(world.aiQueue).toEqual([]);
  });

  it("should clear the sender's found target, aggressor or not (DESTROY(_foundTarget), :686)", () => {
    // Arrange
    const { world, player, sender, aggressor } = distressScene();
    setPrimaryAggressor(aiOf(sender), 0);
    setFoundTarget(aiOf(sender), aggressor.id);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(foundTarget(aiOf(sender))).toBe(0);
  });

  it("should suppress the call while 1 s of message time is left and the combat draw is below 0.5 (messageTime > 2 * randf(), :693)", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setMessageExpiryTick(aiOf(sender), TICK + 120);
    sender.rng.combat = seedWithFirstDraw((r) => r < 0.5);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });

  it("should let the call through while 1 s of message time is left and the combat draw is above 0.5", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setMessageExpiryTick(aiOf(sender), TICK + 120);
    sender.rng.combat = seedWithFirstDraw((r) => r > 0.5);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue.length).toBeGreaterThan(0);
  });

  it("should always suppress the call while 3 s of message time are left (2 * randf() < 2)", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    setMessageExpiryTick(aiOf(sender), TICK + 360);
    sender.rng.combat = seedWithFirstDraw((r) => r > 0.99);

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });

  it("should let the call through with no message expiry or a past one, whatever the draw, taking one combat draw", () => {
    for (const expiry of [0, TICK - 1, TICK]) {
      // Arrange
      const { world, player, sender } = distressScene();
      setMessageExpiryTick(aiOf(sender), expiry);
      const seed = seedWithFirstDraw((r) => r < 0.01);
      sender.rng.combat = seed;
      const reference = createRngState(seed);
      rngNext(reference);

      // Act
      postDistress(world, viewOf(world, player), sender.id, TICK);

      // Assert
      expect(world.aiQueue.length).toBeGreaterThan(0);
      expect(sender.rng.combat).toBe(reference.s);
    }
  });

  it("should post nothing for a sender with a bounty (only clean ships are heard, :728)", () => {
    // Arrange
    const { world, player, sender } = distressScene();
    sender.bounty = 5;

    // Act
    postDistress(world, viewOf(world, player), sender.id, TICK);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });

  it("should post nothing for a missing, dead or AI-less sender, or from a control built without a view", () => {
    // Arrange
    const { world, player, sender, near } = distressScene();
    const view = viewOf(world, player);
    const [plain] = near as [Entity, Entity];
    plain.ai = null;

    // Act
    postDistress(world, view, 99_999, TICK);
    postDistress(world, view, plain.id, TICK);
    createShipControl(world, sender.id, TICK).broadcastDistressMessage(
      sender.id,
    );
    sender.dead = true;
    postDistress(world, view, sender.id, TICK);

    // Assert
    expect(world.aiQueue).toEqual([]);
  });
});

describe("offerToEscort (suggestEscortTo:, acceptAsEscort:, canAcceptEscort:; ShipEntity.m:11905-11983)", () => {
  it("should accept, write owner, slot and group before any event, deliver escortAccepted inline, queue shipAcceptedEscort and return true", () => {
    // Arrange: a trader leading its own group with no escort yet.
    const { world, mother, offerer } = offerScene();
    group(world, mother.id, [mother]);
    const log = deliveries();
    let returned: boolean | undefined;
    let queuedAtReturn: readonly AiEvent[] = [];
    let seenInHandler: readonly unknown[] = [];

    // Act
    runTick(
      world,
      new Map([
        [
          offerer.id,
          (ctx: AiContext) => {
            returned = ctx.ctl.offerToEscort(ctx.self, mother.id);
            queuedAtReturn = [...world.aiQueue];
          },
        ],
      ]),
      log,
      escortFacts(),
      (ctx, event) => {
        if (event.name !== "escortAccepted") return;
        seenInHandler = [
          ctx.view.escortsOf(mother.id),
          world.store.get(ctx.self)?.groupId,
        ];
      },
    );

    // Assert
    expect(returned).toBe(true);
    expect(seenInHandler).toEqual([[offerer.id], mother.id]);
    expect(queuedAtReturn).toEqual([
      { to: mother.id, name: "shipAcceptedEscort", a: offerer.id },
    ]);
    expect(log.entries[0]).toBe(
      `${String(offerer.id)}:escortAccepted(${String(mother.id)})`,
    );
    expect([offerer.ownerId, offerer.steer.escortSlot]).toEqual([mother.id, 0]);
  });

  it("should give the lowest slot no live escort of the mother holds", () => {
    // Arrange: live escorts in slots 0 and 2.
    const { world, mother, offerer } = offerScene();
    escortIn(world, mother, 0);
    escortIn(world, mother, 2);

    // Act
    const accepted = offerEscort(
      world,
      offerView(world),
      offerer.id,
      mother.id,
      TICK,
    );

    // Assert
    expect(accepted).toBe(true);
    expect(offerer.steer.escortSlot).toBe(1);
  });

  it("should make a mother with no group adopt its escort group, the record inserted in ascending order", () => {
    // Arrange: the offerer leaves a group of its own; a second mother whose
    // id lies between two existing records.
    const { world, offerer } = offerScene();
    const low = ship(world);
    const mother = ship(world, { role: "trader" });
    setMaxEscorts(aiOf(mother), 4);
    const high = ship(world);
    group(world, offerer.id, [offerer]);
    group(world, low.id, [low]);
    group(world, high.id, [high]);
    expect(mother.groupId).toBe(0);

    // Act
    offerEscort(world, offerView(world), offerer.id, mother.id, TICK);

    // Assert
    expect([mother.groupId, offerer.groupId]).toEqual([mother.id, mother.id]);
    expect(world.groups.map((g) => g.id)).toEqual([
      offerer.id,
      low.id,
      mother.id,
      high.id,
    ]);
    expect(low.id < mother.id && mother.id < high.id).toBe(true);
    // A fresh record lists the mother first, then the offerer it took in
    // (Oolite's order, plan 23.1-23), stored as the offerer's id is lower.
    expect(world.groups.find((g) => g.id === mother.id)).toEqual({
      id: mother.id,
      leader: mother.id,
      memberOrder: [mother.id, offerer.id],
    });
  });

  it("should reuse a group record that already carries the mother's id, which a snapshot and the sanitiser keep (round-4 LOW)", () => {
    // Arrange: another ship keeps the record of the mother's id alive.
    const { world, mother, offerer } = offerScene();
    const keeper = ship(world);
    keeper.groupId = mother.id;
    world.groups = [{ id: mother.id, leader: keeper.id }];

    // Act
    offerEscort(world, offerView(world), offerer.id, mother.id, TICK);

    // Assert: the mother is appended after the keeper, then the offerer
    // (Oolite's order, plan 23.1-23; R13-L1).
    expect(world.groups).toEqual([
      {
        id: mother.id,
        leader: mother.id,
        memberOrder: [keeper.id, mother.id, offerer.id],
      },
    ]);
    world.aiQueue.length = 0; // the events are another case's
    const restored = restoreWorld(
      JSON.parse(JSON.stringify(snapshotWorld(world))) as WorldSnapshot,
    );
    expect(sanitizeGroups(restored)).toBe(0);
    expect(restored.groups).toEqual(world.groups);
  });

  it("should leave both without a group when the world holds MAX_WORLD_GROUPS records and none has the mother's id", () => {
    // Arrange
    const { world, mother, offerer } = offerScene();
    world.groups = Array.from({ length: MAX_WORLD_GROUPS }, (_, i) => ({
      id: 10_000 + i,
      leader: 10_000 + i,
    }));
    const before = [...world.groups];

    // Act
    const accepted = offerEscort(
      world,
      offerView(world),
      offerer.id,
      mother.id,
      TICK,
    );

    // Assert
    expect(accepted).toBe(true);
    expect([mother.groupId, offerer.groupId, offerer.ownerId]).toEqual([
      0,
      0,
      mother.id,
    ]);
    expect(world.groups).toEqual(before);
  });

  it("should take a grouped offerer out of its group when the world holds MAX_WORLD_GROUPS records and none has the mother's id (R14-L9)", () => {
    // Arrange: the offerer is first of a three-member group of the full set.
    const { world, mother, offerer } = offerScene();
    const second = ship(world);
    const third = ship(world);
    world.groups = Array.from({ length: MAX_WORLD_GROUPS }, (_, i) => ({
      id: 10_000 + i,
      leader: 10_000 + i,
    }));
    for (const member of [offerer, second, third]) member.groupId = 10_000;
    const ids = world.groups.map((g) => g.id);

    // Act
    const accepted = offerEscort(
      world,
      offerView(world),
      offerer.id,
      mother.id,
      TICK,
    );

    // Assert: Oolite's `setGroup:nil` swaps it out of [offerer, second, third].
    expect(accepted).toBe(true);
    expect([offerer.groupId, offerer.ownerId]).toEqual([0, mother.id]);
    expect(world.groups.map((g) => g.id)).toEqual(ids);
    expect(offerView(world).groupMembers(10_000)).toEqual([
      third.id,
      second.id,
    ]);
  });

  it("should answer true with no event and no write for a ship already in the mother's escort group, even a full one", () => {
    // Arrange: capacity 1, held by the offerer itself.
    const { world, mother, offerer } = offerScene();
    setMaxEscorts(aiOf(mother), 1);
    offerer.ownerId = mother.id;
    offerer.steer.escortSlot = 3;

    // Act
    const accepted = offerEscort(
      world,
      offerView(world),
      offerer.id,
      mother.id,
      TICK,
    );

    // Assert
    expect(accepted).toBe(true);
    expect(world.aiQueue).toEqual([]);
    expect([offerer.steer.escortSlot, offerer.groupId]).toEqual([3, 0]);
  });

  describe("refusals in the C's order, each false with no event", () => {
    const refusals: readonly (readonly [string, (s: OfferScene) => number])[] =
      [
        ["the offerer offers itself (:11929-11930)", (s) => s.offerer.id],
        [
          "the mother is dead (:11933)",
          (s) => {
            s.mother.dead = true;
            return s.mother.id;
          },
        ],
        [
          "the mother is retired (:11933)",
          (s) => {
            retireShip(s.world, s.mother.id, "docked");
            return s.mother.id;
          },
        ],
        [
          "the mother is still launching (:11933)",
          (s) => {
            setLaunchEndTick(aiOf(s.mother), TICK + 100);
            return s.mother.id;
          },
        ],
        [
          "the mother holds docking instructions (:11907)",
          (s) => {
            setDockInstruction(aiOf(s.mother), {
              stage: 1,
              matchRotation: 0,
              speed: 100,
              range: 500,
            });
            return s.mother.id;
          },
        ],
        [
          "the scan classes differ (:11911)",
          (s) => {
            s.offerer.scanClass = "CLASS_POLICE";
            return s.mother.id;
          },
        ],
        [
          "a clean mother meets an offerer with a bounty (:11915)",
          (s) => {
            s.offerer.bounty = 4;
            return s.mother.id;
          },
        ],
        [
          "the mother is an escort by primary role (:11919)",
          (s) => {
            s.mother.role = "escort";
            return s.mother.id;
          },
        ],
        [
          "the offerer is not an escort by primary role (:11921)",
          (s) => {
            s.offerer.role = "trader";
            return s.mother.id;
          },
        ],
        [
          "the escort group already holds maxEscorts escorts (:11955-11958)",
          (s) => {
            setMaxEscorts(aiOf(s.mother), 2);
            escortIn(s.world, s.mother, 0);
            escortIn(s.world, s.mother, 1);
            return s.mother.id;
          },
        ],
      ];

    for (const [name, arrange] of refusals) {
      it(`should refuse when ${name}`, () => {
        // Arrange
        const scene = offerScene();
        const mother = arrange(scene);
        const groupsBefore = [...scene.world.groups];

        // Act
        const accepted = offerEscort(
          scene.world,
          offerView(scene.world),
          scene.offerer.id,
          mother,
          TICK,
        );

        // Assert
        expect(accepted).toBe(false);
        expect(scene.world.aiQueue).toEqual([]);
        expect([scene.offerer.ownerId, scene.offerer.groupId]).toEqual([0, 0]);
        expect(scene.world.groups).toEqual(groupsBefore);
      });
    }

    it("should let canAcceptEscort decide before membership: a member of a mother holding docking instructions is refused", () => {
      // Arrange
      const { world, mother, offerer } = offerScene();
      offerer.ownerId = mother.id;
      setDockInstruction(aiOf(mother), {
        stage: 2,
        matchRotation: 0,
        speed: 100,
        range: 500,
      });

      // Act
      const accepted = offerEscort(
        world,
        offerView(world),
        offerer.id,
        mother.id,
        TICK,
      );

      // Assert
      expect(accepted).toBe(false);
    });

    it("should not count a docking station id without a stage as docking instructions (round-3 LOW)", () => {
      // Arrange
      const { world, mother, offerer } = offerScene();
      writeEntry(aiOf(mother), "dockingStation", MAIN_STATION_ID);

      // Act
      const accepted = offerEscort(
        world,
        offerView(world),
        offerer.id,
        mother.id,
        TICK,
      );

      // Assert
      expect(accepted).toBe(true);
    });

    it("should accept a clean escort for a mother with a bounty (only a clean mother is choosy, :11915)", () => {
      // Arrange
      const { world, mother, offerer } = offerScene();
      mother.bounty = 30;

      // Act
      const accepted = offerEscort(
        world,
        offerView(world),
        offerer.id,
        mother.id,
        TICK,
      );

      // Assert
      expect(accepted).toBe(true);
    });
  });

  describe("the capacity of a patrol leader (ShipEntity.m:11949-11958)", () => {
    it.each(["police", "hunter"])(
      "should let a %s with an escort count of 0 take 16 escorts and refuse the 17th",
      (role) => {
        // Arrange
        const { world, mother } = offerScene();
        mother.role = role;
        setMaxEscorts(aiOf(mother), 0);
        const offerers = Array.from({ length: 17 }, () =>
          ship(world, { role: "escort" }),
        );

        // Act
        const answers = offerers.map((s) =>
          offerEscort(world, offerView(world), s.id, mother.id, TICK),
        );

        // Assert: every accepted escort in a slot of its own.
        expect(answers).toEqual([...Array<boolean>(16).fill(true), false]);
        expect(
          offerers.slice(0, 16).map((s) => [s.ownerId, s.steer.escortSlot]),
        ).toEqual(Array.from({ length: 16 }, (_, slot) => [mother.id, slot]));
        expect(offerers[16]?.ownerId).toBe(0);
      },
    );

    it.each(["trader", "police-station-patrol", "police-witchpoint-patrol"])(
      "should let a %s with an escort count of 0 take none",
      (role) => {
        // Arrange
        const { world, mother, offerer } = offerScene();
        mother.role = role;
        setMaxEscorts(aiOf(mother), 0);

        // Act
        const accepted = offerEscort(
          world,
          offerView(world),
          offerer.id,
          mother.id,
          TICK,
        );

        // Assert
        expect(accepted).toBe(false);
      },
    );

    it("should keep the count a police ship was given", () => {
      // Arrange: a count of 1, held by one escort.
      const { world, mother, offerer } = offerScene();
      mother.role = "police";
      setMaxEscorts(aiOf(mother), 1);
      escortIn(world, mother, 0);

      // Act
      const accepted = offerEscort(
        world,
        offerView(world),
        offerer.id,
        mother.id,
        TICK,
      );

      // Assert
      expect(accepted).toBe(false);
    });

    it("should leave the mother with the count of 16 the first offer gave her, whatever role she takes later", () => {
      // Arrange
      const { world, mother, offerer } = offerScene();
      mother.role = "police";
      setMaxEscorts(aiOf(mother), 0);

      // Act
      offerEscort(world, offerView(world), offerer.id, mother.id, TICK);
      mother.role = "police-station-patrol";

      // Assert (`_maxEscortCount = MAX_ESCORTS`, :11952)
      expect(offerView(world).maxEscorts(mother.id)).toBe(16);
    });
  });

  describe("the legal status an offender's escort shares (ShipEntityAI.m:650-657)", () => {
    it("should give a clean escort of an offender an odd status from 1 to 15 by one draw of its combat stream", () => {
      const given = new Set<number>();
      for (let seed = 1; seed <= 400; seed += 1) {
        // Arrange
        const { world, mother, offerer } = offerScene();
        mother.bounty = 40;
        offerer.rng.combat = seed;
        const reference = createRngState(seed);
        const drawn = Math.floor(rngNext(reference) * 16);

        // Act
        const accepted = offerEscort(
          world,
          offerView(world),
          offerer.id,
          mother.id,
          TICK,
        );

        // Assert: `1 | (ranrot_rand() & 15)`.
        expect(accepted).toBe(true);
        expect(offerer.bounty).toBe(1 | drawn);
        expect(offerer.rng.combat).toBe(reference.s);
        expect(mother.bounty).toBe(40);
        given.add(offerer.bounty);
      }
      expect([...given].sort((a, b) => a - b)).toEqual([
        1, 3, 5, 7, 9, 11, 13, 15,
      ]);
    });

    it.each([
      { name: "a clean mother", mother: 0, offerer: 0 },
      { name: "an offerer with a status of its own", mother: 40, offerer: 4 },
    ])("should draw nothing and change nothing for $name", (status) => {
      // Arrange
      const scene = offerScene();
      scene.mother.bounty = status.mother;
      scene.offerer.bounty = status.offerer;
      const before = scene.offerer.rng.combat;

      // Act
      const accepted = offerEscort(
        scene.world,
        offerView(scene.world),
        scene.offerer.id,
        scene.mother.id,
        TICK,
      );

      // Assert
      expect(accepted).toBe(true);
      expect(scene.offerer.bounty).toBe(status.offerer);
      expect(scene.offerer.rng.combat).toBe(before);
    });

    it("should draw for a police escort and leave it clean (markAsOffender:, ShipEntity.m:11834-11841)", () => {
      // Arrange
      const { world, mother, offerer } = offerScene();
      mother.scanClass = "CLASS_POLICE";
      mother.bounty = 40;
      offerer.scanClass = "CLASS_POLICE";
      const reference = createRngState(offerer.rng.combat);
      rngNext(reference);

      // Act
      const accepted = offerEscort(
        world,
        offerView(world),
        offerer.id,
        mother.id,
        TICK,
      );

      // Assert
      expect(accepted).toBe(true);
      expect(offerer.bounty).toBe(0);
      expect(offerer.rng.combat).toBe(reference.s);
    });

    it("should share the status with a ship already in the escort group too, which acceptAsEscort: also answers YES for (:11946-11947)", () => {
      // Arrange
      const { world, mother, offerer } = offerScene();
      mother.bounty = 40;
      offerer.ownerId = mother.id;

      // Act
      offerEscort(world, offerView(world), offerer.id, mother.id, TICK);

      // Assert
      expect(offerer.bounty & 1).toBe(1);
      expect(world.aiQueue).toEqual([]);
    });

    it("should draw nothing for a refused offer", () => {
      // Arrange: full.
      const { world, mother, offerer } = offerScene();
      mother.bounty = 40;
      setMaxEscorts(aiOf(mother), 0);
      const before = offerer.rng.combat;

      // Act
      const accepted = offerEscort(
        world,
        offerView(world),
        offerer.id,
        mother.id,
        TICK,
      );

      // Assert
      expect(accepted).toBe(false);
      expect([offerer.bounty, offerer.rng.combat]).toEqual([0, before]);
    });

    it("should move the stored combat stream by one draw and leave the think's own stream alone in a stepped world", () => {
      // Arrange: the same offer to an offender and to a clean mother, in a
      // think that draws before and after it.
      const offer = (bounty: number) => {
        const scene = offerScene();
        scene.mother.bounty = bounty;
        const aiBefore = scene.offerer.rng.ai;

        // Act
        runTick(
          scene.world,
          new Map([
            [
              scene.offerer.id,
              (ctx: AiContext) => {
                ctx.random();
                ctx.ctl.offerToEscort(ctx.self, scene.mother.id);
                ctx.random();
              },
            ],
          ]),
          deliveries(),
          escortFacts(),
        );
        return { ...scene, aiBefore };
      };
      const offender = offer(40);
      const clean = offer(0);
      // The clean run's stream is where the copy's draw starts: the step has
      // a combat draw of its own before the think.
      const reference = createRngState(clean.offerer.rng.combat);
      const drawn = Math.floor(rngNext(reference) * 16);

      // Assert
      expect(clean.offerer.bounty).toBe(0);
      expect(offender.offerer.bounty).toBe(1 | drawn);
      expect(offender.offerer.rng.combat).toBe(reference.s);
      expect(offender.offerer.rng.ai).toBe(clean.offerer.rng.ai);
      expect(offender.offerer.rng.ai).not.toBe(offender.aiBefore);
    });
  });

  it("should keep a live owner on refusal and clear a dead one (setOwner:self, ShipEntityAI.m:671)", () => {
    // Arrange: two refused offerers, one owned by a live ship, one by a dead one.
    const { world, mother } = offerScene();
    mother.role = "escort";
    const liveOwner = ship(world);
    const deadOwner = ship(world);
    const kept = ship(world, { role: "escort", ownerId: liveOwner.id });
    const cleared = ship(world, { role: "escort", ownerId: deadOwner.id });
    deadOwner.dead = true;
    const view = offerView(world);

    // Act
    offerEscort(world, view, kept.id, mother.id, TICK);
    offerEscort(world, view, cleared.id, mother.id, TICK);

    // Assert
    expect([kept.ownerId, cleared.ownerId]).toEqual([liveOwner.id, 0]);
  });

  it("should refuse from a control built without a view, writing nothing", () => {
    // Arrange
    const { world, mother, offerer } = offerScene();

    // Act
    const accepted = createShipControl(world, offerer.id, TICK).offerToEscort(
      offerer.id,
      mother.id,
    );

    // Assert
    expect(accepted).toBe(false);
    expect(offerer.ownerId).toBe(0);
  });
});

describe("the group requests over arbitrary worlds (T-23-71)", () => {
  it("should never throw, never post to a dead ship, and post at most one event per enumeration position", () => {
    fc.assert(
      fc.property(arbitraryRequestWorld(), (spec) => {
        // Arrange
        const { world, ids } = buildRequestWorld(spec);
        const player = initFlightState(layout);
        player.mode = "inFlight";
        player.tick = TICK;
        const view = createWorldView(
          world,
          player,
          layout,
          0,
          undefined,
          escortFacts(),
        );
        const pool = [
          ...ids,
          0,
          -1,
          PLAYER_ID,
          MAIN_STATION_ID,
          99_999,
          2 ** 32,
          Number.NaN,
        ];

        for (const call of spec.calls) {
          const actor = pool[call.actor % pool.length] ?? 0;
          const other = pool[call.other % pool.length] ?? 0;
          const ctl = createShipControl(world, actor, TICK, view);
          world.aiQueue.length = 0;

          // Act
          let returned: unknown;
          expect(() => {
            if (call.kind === "help") ctl.requestHelpFromGroup(actor);
            else if (call.kind === "distress")
              ctl.broadcastDistressMessage(actor);
            else returned = ctl.offerToEscort(actor, other);
          }).not.toThrow();

          // Assert
          const recipients = world.aiQueue.map((e) => e.to);
          expect(
            recipients.every((to) => world.store.get(to) !== undefined),
          ).toBe(true);
          const perShip = new Map<number, number>();
          for (const to of recipients)
            perShip.set(to, (perShip.get(to) ?? 0) + 1);
          const most = Math.max(0, ...perShip.values());
          if (call.kind === "help") {
            // A member's own position plus its owner's forward.
            expect(most).toBeLessThanOrEqual(2);
            expect(recipients.length).toBeLessThanOrEqual(2 * MAX_ENTITIES);
          } else if (call.kind === "distress") {
            expect(most).toBeLessThanOrEqual(1);
            expect(recipients.length).toBeLessThanOrEqual(32);
          } else {
            expect(typeof returned).toBe("boolean");
            expect(recipients.length).toBeLessThanOrEqual(2);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});

// Helpers

/** A think script for the ship of its id. */
type ThinkScript = (ctx: AiContext) => void;

/** The deliveries a tick made, as `<to>:<name>(<a>,<b>)`. */
interface DeliveryLog {
  readonly entries: string[];
}

function deliveries(): DeliveryLog {
  return { entries: [] };
}

function describeEvent(event: AiEvent): string {
  const args = [event.a, event.b]
    .filter((v) => v !== undefined)
    .map(String)
    .join(",");
  return `${String(event.to)}:${event.name}(${args})`;
}

/**
 * A live ship with a started priority AI, 5 km from every other ship this
 * helper spawns and far from the station, so no proximity alert fires.
 */
function ship(world: World, overrides: Partial<SpawnInit> = {}): Entity {
  const ai = createPriorityAi("trader", 0);
  writeConstructorState(ai, 7200);
  const init: SpawnInit = {
    kind: "ship",
    specKey: "test-ship",
    scanClass: "CLASS_NEUTRAL",
    position: vec(world.store.nextId * 5000, 20_000, 30_000),
    orientation: identity(),
    radius: 50,
    speed: 0,
    ai,
    ...overrides,
  };
  const result = spawnEntity(world, init, 0);
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/** Put `members` in the group `id` (its record and every member's groupId). */
function group(world: World, id: EntityId, members: readonly Entity[]): void {
  for (const member of members) member.groupId = id;
  world.groups = [...world.groups, { id, leader: id }].sort(
    (a, b) => a.id - b.id,
  );
}

/**
 * Four ships added as one group led by the first (`system.addGroup`, the
 * record marked `addedAsGroup`), of which the next `joined` offered themselves
 * to the leader in id order.
 */
function joinedPatrol(joined: number): {
  world: World;
  patrol: readonly [EntityId, EntityId, EntityId, EntityId];
} {
  const world = createWorld(1);
  const leader = ship(world, { role: "trader" });
  setMaxEscorts(aiOf(leader), 4);
  const others = [0, 1, 2].map(() => ship(world, { role: "escort" }));
  const patrol = [leader, ...others];
  for (const member of patrol) member.groupId = leader.id;
  world.groups = [{ id: leader.id, leader: leader.id, addedAsGroup: true }];
  for (const member of others.slice(0, joined)) {
    offerEscort(world, offerView(world), member.id, leader.id, TICK);
  }
  const [s0, s1, s2, s3] = patrol.map((member) => member.id) as [
    EntityId,
    EntityId,
    EntityId,
    EntityId,
  ];
  return { world, patrol: [s0, s1, s2, s3] };
}

/** The ids at `indices` of `ids`. */
function at(ids: readonly EntityId[], indices: readonly number[]): EntityId[] {
  return indices.map((i) => ids[i] as EntityId);
}

/**
 * The recipients, in order, of the help request `requester` posts outside a
 * think (every event queued) against a fresh target.
 */
function helpRequestsFrom(world: World, requester: EntityId): EntityId[] {
  const target = ship(world);
  const self = world.store.get(requester);
  if (self === undefined) throw new Error("no requester");
  self.nav.targetId = target.id;
  world.aiQueue = [];
  postHelpRequest(world, offerView(world), requester);
  return world.aiQueue
    .filter((event) => event.name === "helpRequestReceived")
    .map((event) => event.to);
}

function aiOf(entity: Entity) {
  if (entity.ai === null) throw new Error("the ship has no AI");
  return entity.ai;
}

/** Each of `ids` asks its group for help in its think. */
function helpFrom(
  ...ids: readonly EntityId[]
): ReadonlyMap<EntityId, ThinkScript> {
  return new Map(
    ids.map((id) => [
      id,
      (ctx: AiContext) => ctx.ctl.requestHelpFromGroup(ctx.self),
    ]),
  );
}

/**
 * One world step at tick 1 with a test module under the priority key that
 * drains after its think (D-16, D-21): a ship's think runs its script, and
 * every delivery is logged and then handled by the real priority `onEvent`.
 */
function runTick(
  world: World,
  scripts: ReadonlyMap<EntityId, ThinkScript>,
  log: DeliveryLog,
  facts?: NpcStepFacts,
  inspect?: (ctx: AiContext, event: AiEvent) => void,
): void {
  const player = initFlightState(layout);
  player.tick = 1;
  const registry: AiRegistry = {
    priority: {
      think: (ctx) => {
        scripts.get(ctx.self)?.(ctx);
      },
      onEvent: (ctx, event) => {
        log.entries.push(describeEvent(event));
        inspect?.(ctx, event);
        priorityAi.onEvent?.(ctx, event);
      },
      drainAfterThink: true,
    },
  };
  stepWorld(world, player, layout, 1 / 120, registry, facts);
}

/** The tick of the distress cases. */
const TICK = 1000;

/**
 * A clean sender attacked by `aggressor`, with two more ships, a cargo pod, a
 * wreck and the player in flight, all within 2 km of it; its combat stream
 * gives a first draw below 0.01.
 */
function distressScene() {
  const world = createWorld(1);
  const sender = ship(world, { position: vec(0, 50_000, 0) });
  const aggressor = ship(world, { position: vec(500, 50_000, 300) });
  const near = [
    ship(world, { position: vec(-400, 50_000, -900) }),
    ship(world, { position: vec(900, 50_000, 1200) }),
  ];
  for (const [kind, scanClass, z] of [
    ["cargo", "CLASS_CARGO", -200],
    ["wreckage", "CLASS_NO_DRAW", 700],
  ] as const) {
    const result = spawnEntity(
      world,
      {
        kind,
        specKey: "test-ship",
        scanClass,
        position: vec(100, 50_000, z),
        orientation: identity(),
        radius: 5,
      },
      0,
    );
    if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  }
  setPrimaryAggressor(aiOf(sender), aggressor.id);
  sender.rng.combat = seedWithFirstDraw((r) => r < 0.01);
  const player = initFlightState(layout);
  player.mode = "inFlight";
  player.tick = TICK;
  player.position = vec(-700, 50_000, 400);
  return { world, player, sender, aggressor, near };
}

function viewOf(world: World, player: FlightState): WorldView {
  return createWorldView(world, player, layout);
}

/** The first seed whose first mulberry32 draw satisfies `accept`. */
function seedWithFirstDraw(accept: (r: number) => boolean): number {
  for (let seed = 1; seed < 1_000_000; seed += 1) {
    if (accept(rngNext(createRngState(seed)))) return seed;
  }
  throw new Error("no seed found");
}

/** A clean trader mother with room for four escorts and a clean escort offerer, both without a group. */
interface OfferScene {
  readonly world: World;
  readonly mother: Entity;
  readonly offerer: Entity;
}

function offerScene(): OfferScene {
  const world = createWorld(1);
  const mother = ship(world, { role: "trader" });
  setMaxEscorts(aiOf(mother), 4);
  const offerer = ship(world, { role: "escort" });
  return { world, mother, offerer };
}

/** A live escort of `mother` in formation slot `slot`. */
function escortIn(world: World, mother: Entity, slot: number): Entity {
  return ship(world, { role: "escort", ownerId: mother.id, escortSlot: slot });
}

/** The system facts with the `oolite-escort` role category. */
function escortFacts(): NpcStepFacts {
  const system = rowSystemFacts();
  return {
    system: {
      ...system,
      roleCategories: [
        ...system.roleCategories,
        { category: "oolite-escort", roles: ["escort", "wingman"] },
      ],
    },
  };
}

function offerView(world: World): WorldView {
  const player = initFlightState(layout);
  player.tick = TICK;
  return createWorldView(world, player, layout, 0, undefined, escortFacts());
}

/** One ship of an arbitrary request world, by index into the world's ships. */
interface ShipSpec {
  readonly group: number;
  readonly owner: number;
  readonly role: "escort" | "trader";
  readonly bounty: number;
  readonly target: number;
  readonly aggressor: number;
  readonly maxEscorts: number;
  readonly dead: boolean;
}

interface RequestCall {
  readonly kind: "help" | "distress" | "offer";
  readonly actor: number;
  readonly other: number;
}

function arbitraryRequestWorld() {
  return fc.record({
    ships: fc.array(
      fc.record({
        group: fc.nat(3),
        owner: fc.nat(6),
        role: fc.constantFrom("escort" as const, "trader" as const),
        bounty: fc.constantFrom(0, 0, 7),
        target: fc.nat(8),
        aggressor: fc.nat(8),
        maxEscorts: fc.nat(4),
        dead: fc.boolean(),
      }),
      { minLength: 1 },
    ),
    calls: fc.array(
      fc.record({
        kind: fc.constantFrom(
          "help" as const,
          "distress" as const,
          "offer" as const,
        ),
        actor: fc.nat(),
        other: fc.nat(),
      }),
      { minLength: 1 },
    ),
  });
}

/**
 * Ships within 3 km of each other, in groups founded by the ship of the
 * spec's index, owned, targeting and attacked by ships of the spec's indices
 * (the last index stands for the player), some of them dead.
 */
function buildRequestWorld(spec: {
  readonly ships: readonly ShipSpec[];
  readonly calls: readonly RequestCall[];
}): { world: World; ids: number[] } {
  const world = createWorld(1);
  const ships = spec.ships.map((_, i) =>
    ship(world, { position: vec(i * 300, 50_000, 0) }),
  );
  const ids = ships.map((s) => s.id);
  const pick = (index: number): number =>
    index === 0
      ? 0
      : index === 8
        ? PLAYER_ID
        : (ids[(index - 1) % ids.length] ?? 0);
  const founders = new Set<number>();
  spec.ships.forEach((s, i) => {
    const entity = ships[i];
    if (entity === undefined) return;
    entity.role = s.role;
    entity.bounty = s.bounty;
    entity.nav.targetId = pick(s.target);
    const owner = s.owner === 0 ? 0 : (ids[(s.owner - 1) % ids.length] ?? 0);
    entity.ownerId = owner === entity.id ? 0 : owner;
    setPrimaryAggressor(aiOf(entity), pick(s.aggressor));
    setMaxEscorts(aiOf(entity), s.maxEscorts);
    if (s.group !== 0) {
      const founder = ids[(s.group - 1) % ids.length] ?? 0;
      entity.groupId = founder;
      founders.add(founder);
    }
  });
  world.groups = [...founders]
    .sort((a, b) => a - b)
    .map((id) => ({ id, leader: id }));
  spec.ships.forEach((s, i) => {
    const entity = ships[i];
    if (entity !== undefined && s.dead) entity.dead = true;
  });
  return { world, ids };
}
