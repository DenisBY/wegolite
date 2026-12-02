// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * NPC comms on the HUD (plan 23-13, D-09).
 *
 * The sim's `commsMessage` carries the sender's id, a comms key and params;
 * the HUD names the sender from the world and the compiled catalogue, expands
 * the key from the compiled `comms.json` and posts Oolite's line
 * `"<displayName>:\n <text>"` for 4.5 s (`PlayerEntity.m:10440-10448`), only
 * in flight. The session content is loaded the way the boot loads it, the
 * router feeds the real message queue, and the rows are read back as the HUD
 * reads them.
 */

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
} from "../../../src/app/session/event-router.js";
import {
  SESSION_CONTENT_LOADERS,
  loadSessionContent,
} from "../../../src/app/session/start-session.js";
import { createWorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import type { MessageQueue } from "../../../src/render/hud/messages.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { EntityId } from "../../../src/sim/world/ids.js";
import { spawnEntity } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();

/** The sender's hull: a pirate's Sidewinder, named from the catalogue. */
const SENDER_KEY = "sidewinder";

describe("the commsMessage subscriber (tracer)", () => {
  it("should show the sender's name, then the wrapped pirate demand, for 4.5 s", async () => {
    // Arrange
    const h = await inFlight();
    const sender = h.spawnSender();

    // Act
    h.dispatch(
      comms(sender, "oolite-comms-makePirateDemand", {
        oolite_entityName: "Jameson",
        oolite_demandSize: "3",
      }),
    );

    // Assert
    const name = h.senderName();
    expect(h.texts(0)).toEqual([
      `${name}:`,
      "Your cargo or your life, Jameson. 3 barrels and we'll let ",
      "you go.",
    ]);
    expect(h.texts(4.49)).toHaveLength(3);
    expect(h.texts(4.5)).toEqual([]);
  });

  it("should draw the comms rows in the comms tone", async () => {
    // Arrange
    const h = await inFlight();
    const sender = h.spawnSender();

    // Act
    h.dispatch(comms(sender, "oolite-comms-surrender", {}));

    // Assert
    const rows = h.queue.rows(0, 10).filter((row) => row.text !== "");
    expect(rows.map((row) => row.tone)).toEqual(["comms", "comms"]);
  });

  it("should expand an entry of alternatives with the UI-side generator", async () => {
    // Arrange: the generator picks the first alternative of beg-for-mercy.
    const h = await inFlight(() => 0);
    const sender = h.spawnSender();

    // Act
    h.dispatch(comms(sender, "oolite-comms-surrender", {}));

    // Assert
    expect(h.texts(0)).toEqual([`${h.senderName()}:`, " No!"]);
  });

  it("should show nothing while docked", async () => {
    // Arrange
    const h = await inFlight();
    const sender = h.spawnSender();
    h.dock();

    // Act
    h.dispatch(comms(sender, "oolite-comms-surrender", {}));

    // Assert
    expect(h.texts(0)).toEqual([]);
  });

  it("should show nothing after the player's death", async () => {
    // Arrange
    const h = await inFlight();
    const sender = h.spawnSender();
    h.ctx.runtime.gameOver = true;

    // Act
    h.dispatch(comms(sender, "oolite-comms-surrender", {}));

    // Assert
    expect(h.texts(0)).toEqual([]);
  });

  it("should show nothing for a key the compiled strings do not hold", async () => {
    // Arrange
    const h = await inFlight();
    const sender = h.spawnSender();

    // Act
    h.dispatch(comms(sender, "oolite-comms-noSuchKey", {}));

    // Assert
    expect(h.texts(0)).toEqual([]);
  });

  it("should show nothing for a sender that is no longer in the world", async () => {
    // Arrange
    const h = await inFlight();

    // Act
    h.dispatch(comms(4_000, "oolite-comms-surrender", {}));

    // Assert
    expect(h.texts(0)).toEqual([]);
  });
});

// Helpers

function comms(
  from: EntityId,
  key: string,
  params: Readonly<Record<string, string>>,
): SimEvent {
  return { kind: "commsMessage", from, key, params };
}

/**
 * A booted session with traffic on, flying in Lave with a live world, whose
 * router posts into a real message queue. `random` is the comms generator.
 */
async function inFlight(random: () => number = () => 0.5) {
  const ctx: SessionState = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.runtime.testFlags = { ...ctx.runtime.testFlags, traffic: true };
  const failures: string[] = [];
  const content = await loadSessionContent(
    ctx,
    SESSION_CONTENT_LOADERS,
    (reason) => {
      failures.push(reason);
    },
  );
  if (content === undefined || failures.length > 0) {
    throw new Error(`the content load failed: ${failures.join("; ")}`);
  }
  ctx.core.state = { ...initFlightState(lave.layout), mode: "inFlight" };
  const lifecycle = createWorldLifecycle({ traffic: false });
  lifecycle.begin(7);
  ctx.core.worldLifecycle = lifecycle;

  const queue: MessageQueue = createMessageQueue();
  const router = createEventRouter(ctx, {
    stationFlow: () => undefined,
    damageFlow: () => undefined,
    hudMessages: createHudMessages(
      { messages: queue, commsRandom: random },
      ctx,
    ),
    dockFeedback: () => undefined,
    hyperspaceFlow: () => undefined,
  });

  return {
    ctx,
    queue,
    dispatch: (event: SimEvent): void => {
      router.dispatch(event);
    },
    dock: (): void => {
      if (ctx.core.state !== undefined) {
        ctx.core.state = { ...ctx.core.state, mode: "docked" };
      }
    },
    spawnSender: (): EntityId => {
      const world = lifecycle.world;
      if (world === undefined) throw new Error("no world");
      const spawned = spawnEntity(
        world,
        {
          kind: "ship",
          specKey: SENDER_KEY,
          scanClass: "CLASS_NEUTRAL",
          position: { x: 0, y: 0, z: 20_000 },
          orientation: { w: 1, x: 0, y: 0, z: 0 },
          radius: 50,
        },
        0,
      );
      if (!spawned.ok) throw new Error(`spawn refused: ${spawned.reason}`);
      return spawned.entity.id;
    },
    senderName: (): string => {
      const record = ctx.core.npcTraffic?.catalogue.find(
        (candidate) => candidate.key === SENDER_KEY,
      );
      if (record === undefined) throw new Error(`no ${SENDER_KEY} record`);
      return record.name;
    },
    /** The live rows at message-clock time `now`, top to bottom. */
    texts: (now: number): string[] =>
      queue
        .rows(now, 10)
        .map((row) => row.text)
        .filter((text) => text !== ""),
  };
}
