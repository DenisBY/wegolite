// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The AI event drain is bounded, total and accounted (Phase 23 D-16, D-21;
 * threat T-23-22). Over arbitrary synthetic modules, flagged
 * (`drainAfterThink`) or not, whose thinks and handlers post arbitrary events
 * to themselves and to others, with up to `MAX_ENTITIES` ships:
 *
 * - `stepWorld` never throws and returns with an empty queue;
 * - over the tick and the `drainAiEventsNow` after it, every event handed to
 *   `postAiEvent` is either delivered once (inline or from the queue) or
 *   counted in `aiDropped`, and so is every event queued before the tick;
 * - at most `MAX_AI_EVENTS_PER_TICK` deliveries happen in the tick;
 * - no handler runs inside a second frame of its own ship (inline depth 1);
 * - the order of deliveries is a pure function of the program (two runs agree;
 *   fewer cases, because each runs the tick twice).
 *
 * Every generated program includes one handler that posts to its own ship on
 * every delivery, so each case exercises the depth cap and the pass cap.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type {
  AiComponent,
  AiContext,
  AiEvent,
  AiEventName,
  AiKey,
} from "../../../src/sim/ai/types.js";
import { ZERO_INTENT } from "../../../src/sim/flight/controller.js";
import { initFlightState } from "../../../src/sim/flight/state.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { stepFlight } from "../../../src/sim/flight/step.js";
import { identity, vec } from "../../../src/sim/math.js";
import { DT } from "../../../src/sim/time.js";
import { MAX_ENTITIES } from "../../../src/sim/world/ids.js";
import { MAX_AI_EVENTS_PER_TICK } from "../../../src/sim/world/limits.js";
import { drainAiEventsNow, stepWorld } from "../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../src/sim/world/step.js";
import {
  createWorld,
  postAiEvent,
  spawnEntity,
} from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { laveFixture } from "../../helpers/lave.js";

const { layout, config } = laveFixture();

/** A post's recipient: the posting ship itself, or the ship at an index. */
type Target =
  { readonly kind: "self" } | { readonly kind: "ship"; readonly index: number };

interface Post {
  readonly target: Target;
  readonly name: AiEventName;
}

/**
 * What one ship's module does: its key, what its think posts, what a delivery
 * posts (on the ship's first `handlerFuel` deliveries, so fan-outs stay
 * affordable while they can still exhaust the budget), and whether every
 * delivery, past the fuel too, posts one event to the ship itself.
 */
interface Program {
  readonly key: AiKey;
  readonly thinkPosts: readonly Post[];
  readonly handlerPosts: readonly Post[];
  readonly handlerFuel: number;
  readonly alwaysSelf: boolean;
}

const NAMES: readonly AiEventName[] = [
  "helpRequestReceived",
  "shipAttacked",
  "shipTargetLost",
  "commsMessageReceived",
];

const targetArb: fc.Arbitrary<Target> = fc.oneof(
  fc.constant<Target>({ kind: "self" }),
  fc.nat().map<Target>((index) => ({ kind: "ship", index })),
);

const postArb: fc.Arbitrary<Post> = fc.record({
  target: targetArb,
  name: fc.constantFrom(...NAMES),
});

const SELF_HELP: Post = {
  target: { kind: "self" },
  name: "helpRequestReceived",
};

const keyArb = fc.constantFrom<AiKey>("test-pilot", "flight-script");

const programArb: fc.Arbitrary<Program> = fc.record({
  key: keyArb,
  thinkPosts: fc.array(postArb),
  handlerPosts: fc.array(postArb),
  handlerFuel: fc.nat(),
  alwaysSelf: fc.boolean(),
});

/** A program whose think posts and whose handler posts to its own ship on every delivery. */
const selfPostingArb: fc.Arbitrary<Program> = fc.record({
  key: keyArb,
  thinkPosts: fc.array(postArb, { minLength: 1 }),
  handlerPosts: fc.array(postArb),
  handlerFuel: fc.nat(),
  alwaysSelf: fc.constant(true),
});

const caseArb = fc.record({
  ships: fc.integer({ min: 1, max: MAX_ENTITIES }),
  selfPosting: selfPostingArb,
  others: fc.array(programArb, { minLength: 1 }),
  queuedBefore: fc.array(
    fc.record({ index: fc.nat(), name: fc.constantFrom(...NAMES) }),
  ),
  afterTick: fc.array(
    fc.record({ index: fc.nat(), name: fc.constantFrom(...NAMES) }),
  ),
});

describe("the AI event drain over arbitrary synthetic modules", () => {
  it("should deliver or count every event, stay inside the tick budget and the inline depth, and empty the queue", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        // Arrange
        const programs = [c.selfPosting, ...c.others];

        // Act
        const run = runCase(c.ships, programs, c.queuedBefore, c.afterTick);

        // Assert
        expect(run.threw).toBe(false);
        expect(run.queueAfterStep).toBe(0);
        expect(run.queueAfterNow).toBe(0);
        expect(run.deliveriesInTick).toBeLessThanOrEqual(
          MAX_AI_EVENTS_PER_TICK,
        );
        expect(run.deepestOwnFrame).toBeLessThanOrEqual(1);
        expect(run.delivered + run.dropped).toBe(
          run.posted + c.queuedBefore.length,
        );
      }),
      { numRuns: 100 },
    );
  }, 120_000);

  it("should deliver in an order that is a pure function of the program", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        // Arrange
        const programs = [c.selfPosting, ...c.others];

        // Act
        const first = runCase(c.ships, programs, c.queuedBefore, c.afterTick);
        const second = runCase(c.ships, programs, c.queuedBefore, c.afterTick);

        // Assert
        expect(second.log).toEqual(first.log);
      }),
      { numRuns: 25 },
    );
  }, 120_000);
});

// Helpers

interface Run {
  readonly threw: boolean;
  readonly queueAfterStep: number;
  readonly queueAfterNow: number;
  readonly delivered: number;
  readonly deliveriesInTick: number;
  readonly dropped: number;
  readonly posted: number;
  readonly deepestOwnFrame: number;
  readonly log: readonly string[];
}

/**
 * One tick of `ships` ships, ship i running `programs[i % programs.length]`,
 * with `queuedBefore` posted before the step and `afterTick` posted after it
 * and drained by `drainAiEventsNow`.
 */
function runCase(
  ships: number,
  programs: readonly Program[],
  queuedBefore: readonly { index: number; name: AiEventName }[],
  afterTick: readonly { index: number; name: AiEventName }[],
): Run {
  const player = launchedPlayer();
  const world = createWorld(51);
  const due = player.tick + 1;
  const ids: number[] = [];
  const programOf = new Map<number, Program>();
  for (let i = 0; i < ships; i += 1) {
    const program = programs[i % programs.length] as Program;
    const id = spawnShip(world, program.key, due, i);
    ids.push(id);
    programOf.set(id, program);
  }
  const recipient = (self: number, target: Target): number =>
    target.kind === "self" ? self : (ids[target.index % ids.length] as number);

  let posted = 0;
  let delivered = 0;
  let deepestOwnFrame = 0;
  const frames = new Map<number, number>();
  const handledBy = new Map<number, number>();
  const log: string[] = [];
  const post = (self: number, p: Post): void => {
    posted += 1;
    postAiEvent(world, { to: recipient(self, p.target), name: p.name });
  };
  const enter = (self: number): number => {
    const depth = frames.get(self) ?? 0;
    frames.set(self, depth + 1);
    return depth;
  };
  const leave = (self: number): void => {
    frames.set(self, (frames.get(self) ?? 1) - 1);
  };
  const think = (ctx: AiContext): void => {
    enter(ctx.self);
    log.push(`t${String(ctx.self)}`);
    for (const p of programOf.get(ctx.self)?.thinkPosts ?? [])
      post(ctx.self, p);
    leave(ctx.self);
  };
  const onEvent = (ctx: AiContext, event: AiEvent): void => {
    deepestOwnFrame = Math.max(deepestOwnFrame, enter(ctx.self));
    delivered += 1;
    log.push(`e${String(ctx.self)}:${event.name}`);
    const program = programOf.get(ctx.self);
    const handled = (handledBy.get(ctx.self) ?? 0) + 1;
    handledBy.set(ctx.self, handled);
    if (program?.alwaysSelf === true) post(ctx.self, SELF_HELP);
    if (program !== undefined && handled <= program.handlerFuel) {
      for (const p of program.handlerPosts) post(ctx.self, p);
    }
    leave(ctx.self);
  };
  const registry: AiRegistry = {
    "test-pilot": { think, onEvent, drainAfterThink: true },
    "flight-script": { think, onEvent },
  };

  for (const q of queuedBefore) {
    postAiEvent(world, {
      to: ids[q.index % ids.length] as number,
      name: q.name,
    });
  }
  let threw = false;
  stepFlight(player, layout, config, ZERO_INTENT, [], DT);
  try {
    stepWorld(world, player, layout, DT, registry);
  } catch {
    threw = true;
  }
  const deliveriesInTick = delivered;
  const queueAfterStep = world.aiQueue.length;
  for (const q of afterTick) {
    posted += 1;
    postAiEvent(world, {
      to: ids[q.index % ids.length] as number,
      name: q.name,
    });
  }
  drainAiEventsNow(world, player, layout, player.tick, [], registry);
  return {
    threw,
    queueAfterStep,
    queueAfterNow: world.aiQueue.length,
    delivered,
    deliveriesInTick,
    dropped: world.aiDropped,
    posted,
    deepestOwnFrame,
    log,
  };
}

function spawnShip(world: World, aiKey: AiKey, due: number, i: number): number {
  const ai: AiComponent = {
    aiKey,
    params: {},
    wakeTick: 0,
    nextThinkTick: due,
  };
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: "test-ship",
      scanClass: "CLASS_NEUTRAL",
      position: vec((i % 16) * 2000, Math.floor(i / 16) * 2000, 0),
      orientation: identity(),
      radius: 50,
      speed: 0,
      ai,
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity.id;
}

function launchedPlayer(): FlightState {
  const player = initFlightState(layout);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "launch" }], DT);
  stepFlight(player, layout, config, ZERO_INTENT, [{ kind: "skipLaunch" }], DT);
  return player;
}
