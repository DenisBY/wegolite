// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire: the docking stand-in has no approach queue, and the soak explains
 * the resulting station-mouth deaths by that gap (plan 23.1-03, D-28; owner
 * decision keep-divergence 2026-12-05; FIDELITY E-343, written by plan
 * 23.1-18; todo `.planning/todos/pending/2026-12-05-station-queue-congestion-deaths.md`).
 *
 * Oolite serialises the final approach. `dockingInstructionsForShip:` hands a
 * ship its next corridor stage only while `id_lock[stage]`, `[stage + 1]` and
 * `[stage + 2]` are free, and otherwise answers `HOLD_POSITION`
 * (`DockEntity.m:367-400` at pin 7437f22). The Wegolite stand-in (D-01, FIDELITY
 * E-265, `src/sim/world/departure.ts`) keeps the stage table but drops
 * `shipsOnApproach`, `id_lock` and `HOLD_POSITION`, so two ships can share the
 * last stages. Plan 23.1-03 measured what that costs on the populated soak:
 * three docking ships died at the mouth in 31 final approaches over 45.2 min
 * (g0-s166 epoch 2). The owner kept the divergence and first placed the
 * faithful queue (WORLD-13) in milestone v2.5, then deferred it again on
 * 2026-12-13 (S10) with no milestone set.
 *
 * Seam: the station's answer to a docking request, `requestDockingInstructions`
 * on `ShipControl` (the WORLD-09 seam the priority AI calls, backed by the
 * exported `dockingInstructionsFor`). This is the narrowest place a queue is
 * observable: whatever shape the port of WORLD-13 takes, it must make the
 * station refuse a stage whose `id_lock` window another ship holds, and it
 * cannot do that without changing this answer. The test is behavioural: it
 * asks the real stand-in with two ships, and does not read source text.
 *
 * The scene: ship A holds stage 9 (the last one, in the slot); ship B has
 * reached the stage-6 point and asks for its next stage. Oolite checks
 * `id_lock[7..9]`, finds A on 9 and answers `HOLD_POSITION` with docking stage
 * -1. The stand-in hands B stage 7. When this guard fails, the queue has
 * landed: remove FIDELITY E-343 and its Key Decisions row, the soak's
 * class-4 (station-mouth) allowance, the todo above, and this guard.
 */

import { describe, expect, it } from "vitest";

import { createPriorityAi } from "../../src/sim/ai/priority.js";
import { dockInstruction } from "../../src/sim/ai/priority/state.js";
import { portFrame } from "../../src/sim/dock/port-frame.js";
import { add, scale } from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { createShipControl } from "../../src/sim/world/control-impl.js";
import type { DockingInstructions } from "../../src/sim/world/control.js";
import { dockingPortOf } from "../../src/sim/world/departure.js";
import type { Entity } from "../../src/sim/world/entity.js";
import { MAIN_STATION_ID } from "../../src/sim/world/ids.js";
import { createWorld, spawnEntity } from "../../src/sim/world/world.js";
import type { World } from "../../src/sim/world/world.js";
import { dockingFacts } from "../helpers/docking-port.js";
import { laveFixture } from "../helpers/lave.js";

const RULE =
  "the docking stand-in now holds a ship back while another holds the stages ahead (an approach queue, WORLD-13): " +
  "remove FIDELITY E-343 and its Key Decisions row, the soak's class-4 station-mouth allowance, " +
  "the todo .planning/todos/pending/2026-12-05-station-queue-congestion-deaths.md and this guard";

const { layout } = laveFixture();
const FRAME = portFrame(layout, 0);

/** The Cobra Mk III trader's compiled collision radius (`ships-npc.json`). */
const TRADER_RADIUS = 72.69734954833984;

function along(distance: number): Vec3 {
  return add(FRAME.origin, scale(FRAME.k, distance));
}

function spawnTrader(world: World, position: Vec3): Entity {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "cobra3-trader",
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      radius: TRADER_RADIUS,
      speed: 0,
      ai: createPriorityAi("trader", 1_000_000_000),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

function requestFrom(world: World, ship: Entity): DockingInstructions | null {
  const port = dockingPortOf(layout, 0, dockingFacts());
  if (port === undefined) throw new Error("the Lave port facts are incomplete");
  return createShipControl(
    world,
    ship.id,
    0,
    undefined,
    port,
  ).requestDockingInstructions(ship.id, MAIN_STATION_ID);
}

/**
 * Walk `ship` up the corridor, moving it onto each answer's point, until the
 * station hands it `stage`, and return that answer. The ship is left on the
 * previous stage's point and now holds `stage`.
 */
function walkUntilHanded(
  world: World,
  ship: Entity,
  stage: number,
): DockingInstructions {
  let answer = requestFrom(world, ship);
  for (let step = 0; step < 10 && answer !== null; step += 1) {
    if (answer.dockingStage === stage) return answer;
    ship.position = answer.destination;
    answer = requestFrom(world, ship);
  }
  throw new Error(`the stand-in never handed stage ${String(stage)}`);
}

/** The fields of an answer the guard reads; a ported queue may widen `aiMessage`. */
interface AnswerShape {
  readonly aiMessage: string;
  readonly dockingStage: number;
}

/**
 * The violation of one answer to B's request: null while the stand-in still
 * hands out stage 7 past a ship on stage 9 (no queue), the rule otherwise.
 */
function queueViolation(answer: AnswerShape | null): string | null {
  if (
    answer?.aiMessage === "APPROACH_COORDINATES" &&
    answer.dockingStage === 7
  ) {
    return null;
  }
  return `${RULE} (B was answered ${answer === null ? "nothing" : `${answer.aiMessage} with stage ${String(answer.dockingStage)}`})`;
}

describe("tripwire: the docking stand-in has no approach queue (D-28, E-343, WORLD-13)", () => {
  it("hands ship B stage 7 although ship A holds stage 9, where Oolite's id_lock answers HOLD_POSITION", () => {
    const world = createWorld(1);
    const a = spawnTrader(world, along(5_000));
    const b = spawnTrader(world, along(5_500));

    walkUntilHanded(world, a, 9);
    b.position = walkUntilHanded(world, b, 6).destination;
    // A holds stage 9 (the slot); B holds stage 6 and sits on its point.
    if (a.ai === null || b.ai === null) throw new Error("a trader has no AI");
    expect(dockInstruction(a.ai)?.stage).toBe(9);
    expect(dockInstruction(b.ai)?.stage).toBe(6);

    expect(queueViolation(requestFrom(world, b))).toBeNull();
  });

  it("fires on Oolite's held answer, so a ported queue trips it", () => {
    // Oolite's held answer: `OOMakeDockingInstructions(station, ship->position,
    // 0, 100, @"HOLD_POSITION", nil, NO, -1)` (`DockEntity.m:400`).
    const hold: AnswerShape = { aiMessage: "HOLD_POSITION", dockingStage: -1 };
    expect(queueViolation(hold)).toContain("E-343");
    expect(queueViolation(null)).toContain(
      "2026-12-05-station-queue-congestion-deaths.md",
    );
  });
});
