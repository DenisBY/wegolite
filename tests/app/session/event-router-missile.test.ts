// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The path from a missile's events to the explosion layer (Phase 35, CBT-22,
 * D-06, D-06a, D-07, D-08).
 *
 * The real router with the real dock-feedback subscriber over a recording double
 * of the scene's explosion layer: a detonation asks for the detonation look,
 * every other end for the break-up look, a launch for the textures, and no arm
 * reads an id, a velocity or the world.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createDockFeedbackFlow,
  createEventRouter,
} from "../../../src/app/session/event-router.js";
import { ExplosionCatalogueSchema } from "../../../src/content/schemas/explosion.js";
import type { SystemScene } from "../../../src/render/system-scene.js";
import type { SimEvent } from "../../../src/sim/events.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import { vec } from "../../../src/sim/math.js";
import type { Vec3 } from "../../../src/sim/math.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();

const SHIP_SETTING = ExplosionCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/explosions.json", "utf8")),
).find((record) => record.key === "oolite-default-ship-explosion");

const FLIGHT_TIME = 12.5;

/** The traffic content of a rig: with the ship setting, without it, or none. */
type Traffic = "setting" | "no setting" | "off";

/** Every call on the explosion layer, in order: the method, then its arguments. */
type Calls = unknown[][];

function recordingScene(calls: Calls): SystemScene {
  const record =
    (method: string) =>
    (...args: unknown[]): void => {
      calls.push([method, ...args]);
    };
  return {
    explosions: {
      add: record("add"),
      addCollapse: record("addCollapse"),
      addMissileBurst: record("addMissileBurst"),
      loadMissileBurst: record("loadMissileBurst"),
    },
  } as unknown as SystemScene;
}

interface Rig {
  readonly ctx: SessionState;
  readonly calls: Calls;
  readonly messages: unknown[][];
  readonly dispatch: (event: SimEvent) => void;
}

/** The real router with the real dock-feedback subscriber over a recording layer. */
function rig(traffic: Traffic = "setting"): Rig {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = initFlightState(lave.layout);
  ctx.core.state.flightTime = FLIGHT_TIME;
  const calls: Calls = [];
  ctx.core.scene = recordingScene(calls);
  ctx.core.npcTraffic = (
    traffic === "off"
      ? undefined
      : traffic === "setting"
        ? { explosion: SHIP_SETTING }
        : {}
  ) as SessionState["core"]["npcTraffic"];
  const messages: unknown[][] = [];
  const noop = (): undefined => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: noop,
    damageFlow: noop,
    hudMessages: noop,
    dockFeedback: createDockFeedbackFlow(ctx, {
      messages: {
        enqueue: (...args: unknown[]) => {
          messages.push(args);
        },
      },
    }),
    hyperspaceFlow: noop,
  });
  return {
    ctx,
    calls,
    messages,
    dispatch: (event) => {
      router.dispatch(event);
    },
  };
}

const POSITION = vec(100, -20, 3000);
const FORWARD = vec(0, 0.6, -0.8);

const launched: SimEvent = {
  kind: "missileLaunched",
  missile: 102,
  shooter: 101,
  target: 103,
};

function detonated(position: Vec3, forward: Vec3): SimEvent {
  return { kind: "missileDetonated", missile: 102, position, forward };
}

function destroyed(position: Vec3, forward: Vec3): SimEvent {
  return { kind: "missileDestroyed", position, forward };
}

const ENDS = [
  ["missileDetonated", "detonation", detonated],
  ["missileDestroyed", "breakup", destroyed],
] as const;

describe("a missile's events reach the explosion layer (D-06, D-07)", () => {
  it.each(ENDS)(
    "%s adds one burst of the %s look: two vectors, the look and the time, no id and no velocity",
    (_kind, look, event) => {
      const { calls, dispatch } = rig();
      dispatch(event(POSITION, FORWARD));
      expect(calls).toStrictEqual([
        ["addMissileBurst", POSITION, FORWARD, look, FLIGHT_TIME],
      ]);
    },
  );

  it("asks for the textures at a launch and draws nothing", () => {
    const { calls, dispatch } = rig();
    dispatch(launched);
    expect(calls).toStrictEqual([["loadMissileBurst"]]);
  });

  it("gives two ends of one step two bursts, in the order of their events", () => {
    const { calls, dispatch } = rig();
    const other = vec(-700, 40, 90);
    dispatch(destroyed(other, FORWARD));
    dispatch(detonated(POSITION, FORWARD));
    expect(calls).toStrictEqual([
      ["addMissileBurst", other, FORWARD, "breakup", FLIGHT_TIME],
      ["addMissileBurst", POSITION, FORWARD, "detonation", FLIGHT_TIME],
    ]);
  });

  it("reads the live scene and the flight time at the call", () => {
    const { ctx, calls, dispatch } = rig();
    const later: Calls = [];
    ctx.core.scene = recordingScene(later);
    if (ctx.core.state !== undefined) ctx.core.state.flightTime = 40;
    dispatch(launched);
    dispatch(detonated(POSITION, FORWARD));
    expect(calls).toEqual([]);
    expect(later).toStrictEqual([
      ["loadMissileBurst"],
      ["addMissileBurst", POSITION, FORWARD, "detonation", 40],
    ]);
  });

  it.each(["no setting", "off"] as const)(
    "needs no compiled ship explosion setting (traffic content: %s)",
    (traffic) => {
      const { calls, dispatch } = rig(traffic);
      dispatch(launched);
      dispatch(detonated(POSITION, FORWARD));
      dispatch(destroyed(POSITION, FORWARD));
      expect(calls.map(([method]) => method)).toEqual([
        "loadMissileBurst",
        "addMissileBurst",
        "addMissileBurst",
      ]);
    },
  );

  it("shows no message", () => {
    const { messages, dispatch } = rig();
    dispatch(launched);
    dispatch(detonated(POSITION, FORWARD));
    dispatch(destroyed(POSITION, FORWARD));
    expect(messages).toEqual([]);
  });

  it("reads no id of the event and nothing of the world", () => {
    const { ctx, calls, dispatch } = rig();
    const forbidden = (name: string): PropertyDescriptor => ({
      get: () => {
        throw new Error(`the router read ${name}`);
      },
    });
    Object.defineProperty(
      ctx.core,
      "worldLifecycle",
      forbidden("the world lifecycle"),
    );
    const sealed = (event: SimEvent, ids: readonly string[]): SimEvent =>
      ids.reduce<SimEvent>(
        (copy, id) => Object.defineProperty(copy, id, forbidden(id)),
        { ...event },
      );
    expect(() => {
      dispatch(sealed(launched, ["missile", "shooter", "target"]));
      dispatch(sealed(detonated(POSITION, FORWARD), ["missile"]));
    }).not.toThrow();
    expect(calls).toHaveLength(2);
  });

  it("does nothing, and does not throw, without a scene or before a flight", () => {
    const { ctx, calls, messages, dispatch } = rig();
    ctx.core.scene = undefined;
    const all = [
      launched,
      detonated(POSITION, FORWARD),
      destroyed(POSITION, FORWARD),
    ];
    expect(() => {
      for (const event of all) dispatch(event);
      // A session that has not flown yet: no scene and no flight state.
      ctx.core.state = undefined;
      for (const event of all) dispatch(event);
    }).not.toThrow();
    expect(calls).toEqual([]);
    expect(messages).toEqual([]);
  });
});
