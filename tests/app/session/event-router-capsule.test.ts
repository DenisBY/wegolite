// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The path from a destroyed escape capsule to the explosion layer (Phase 32,
 * D-06 amended, D-06a).
 *
 * The real router over a recording double of the scene's explosion layer: a
 * `shipDestroyed` whose spec key is the capsule's draws the owner's collapse
 * and nothing else; every other spec key draws the default cloud and flash
 * exactly as before; with traffic off neither is drawn.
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
import { ESCAPE_CAPSULE_KEY } from "../../../src/sim/world/capsule.js";
import { laveFixture } from "../../helpers/lave.js";

const lave = laveFixture();

const SHIP_SETTING = ExplosionCatalogueSchema.parse(
  JSON.parse(readFileSync("src/content/generated/explosions.json", "utf8")),
).find((record) => record.key === "oolite-default-ship-explosion");

const FLIGHT_TIME = 12.5;

interface Rig {
  readonly added: unknown[][];
  readonly collapses: unknown[][];
  readonly dispatch: (event: SimEvent) => void;
}

/** The real router with the real dock-feedback subscriber over a recording layer. */
function rig(options: { traffic?: boolean } = {}): Rig {
  const ctx = createSessionState({
    system: lave.system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.state = initFlightState(lave.layout);
  ctx.core.state.flightTime = FLIGHT_TIME;
  const added: unknown[][] = [];
  const collapses: unknown[][] = [];
  ctx.core.scene = {
    explosions: {
      add: (...args: unknown[]) => {
        added.push(args);
      },
      addCollapse: (...args: unknown[]) => {
        collapses.push(args);
      },
    },
  } as unknown as SystemScene;
  ctx.core.npcTraffic = (options.traffic === false
    ? undefined
    : {
        explosion: SHIP_SETTING,
      }) as unknown as SessionState["core"]["npcTraffic"];
  const noop = (): undefined => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: noop,
    damageFlow: noop,
    hudMessages: noop,
    dockFeedback: createDockFeedbackFlow(ctx, {
      messages: { enqueue: noop },
    }),
    hyperspaceFlow: noop,
  });
  return { added, collapses, dispatch: (event) => router.dispatch(event) };
}

function destroyed(specKey: string, position: Vec3, velocity: Vec3): SimEvent {
  return {
    kind: "shipDestroyed",
    id: 101,
    position,
    radius: 5.892836570739746,
    specKey,
    killer: 0,
    velocity,
  };
}

describe("a destroyed escape capsule draws the collapse (D-06)", () => {
  it("calls addCollapse once with the event's position, the flight time and its velocity, and add never", () => {
    const { added, collapses, dispatch } = rig();
    const position = vec(100, -20, 3000);
    const velocity = vec(0, 0, 40);
    dispatch(destroyed(ESCAPE_CAPSULE_KEY, position, velocity));
    expect(collapses).toEqual([[position, FLIGHT_TIME, { velocity }]]);
    expect(added).toEqual([]);
  });

  it.each(["viper", "cargopod", "missile", "alloy"])(
    "draws the default cloud for %s exactly as before, and no collapse",
    (specKey) => {
      const { added, collapses, dispatch } = rig();
      const position = vec(1, 2, 3);
      const velocity = vec(4, 5, 6);
      dispatch(destroyed(specKey, position, velocity));
      expect(collapses).toEqual([]);
      expect(added).toEqual([
        [position, 5.892836570739746, SHIP_SETTING, FLIGHT_TIME, { velocity }],
      ]);
    },
  );

  it("draws nothing for a capsule or another ship with traffic off", () => {
    const { added, collapses, dispatch } = rig({ traffic: false });
    dispatch(destroyed(ESCAPE_CAPSULE_KEY, vec(0, 0, 0), vec(0, 0, 0)));
    dispatch(destroyed("viper", vec(0, 0, 0), vec(0, 0, 0)));
    expect(collapses).toEqual([]);
    expect(added).toEqual([]);
  });
});
