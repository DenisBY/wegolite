// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The behaviours against the oracle (Phase 23 plan 23-20): every recorded
 * `eval` of a ported behaviour in the trader, escort, group and core fixtures
 * is replayed from its recorded entry state (`./eval-replay.ts`) and compared
 * with the oracle's record of it: the draws, the parameter writes, the ship
 * sets (target, destination, desired range and speed), the control calls
 * (perform, docking instructions, exit system, wormhole, help, distress,
 * escort offers, comms), the defense targets, the course checks, the handler
 * set the behaviour left and the wake. A self-addressed event the oracle
 * delivered inside a control call is delivered to the priority module at that
 * call (D-21); a target clear runs plan 23-35's script-side clear and
 * `standDownEscorts` plan 23-06's walk (the actor first), each delivering the
 * actor's own `shipTargetLost` at the call. Every expected value comes from
 * the fixtures, recorded by running Oolite's `oolite-priorityai.js` (pin
 * 7437f22); none comes from running the port.
 *
 * The world-level check docks a ship from 5 km out through `stepWorld` and the
 * D-01 stand-in under a synthetic tree whose only entry is the behaviour.
 */

import { describe, expect, it } from "vitest";

import {
  createPriorityAi,
  PRIORITY_TABLES,
} from "../../../../src/sim/ai/priority.js";
import { BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours.js";
import type { Behaviour } from "../../../../src/sim/ai/priority/behaviours.js";
import { communicationPersonalities } from "../../../../src/sim/ai/priority/comms.js";
import {
  makePriorityAi,
  setPriorities,
} from "../../../../src/sim/ai/priority/engine.js";
import { HANDLER_SETS } from "../../../../src/sim/ai/priority/handlers.js";
import {
  readEntry,
  readSlot,
  setCommsPersonality,
  setCommsRole,
  setLastCommHeard,
  setLastCommSent,
  setLtcacheEntry,
  WS_DESTINATION_MINUS_ONE,
  writeEntry,
  writeSlot,
} from "../../../../src/sim/ai/priority/state.js";
import type {
  AiComponent,
  AiContext,
  AiEvent,
  AiModule,
} from "../../../../src/sim/ai/types.js";
import { initFlightState } from "../../../../src/sim/flight/state.js";
import { portFrame } from "../../../../src/sim/dock/port-frame.js";
import { add, scale } from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import { DT } from "../../../../src/sim/time.js";
import type {
  DockingInstructions,
  ShipControl,
} from "../../../../src/sim/world/control.js";
import { NO_ENTITY } from "../../../../src/sim/world/ids.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import { stepWorld } from "../../../../src/sim/world/step.js";
import type { AiRegistry } from "../../../../src/sim/world/step.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import { createWorld, spawnEntity } from "../../../../src/sim/world/world.js";
import type { AiFixture, AiValue } from "../../../oracles/ai/schema.js";
import { dockingFacts } from "../../../helpers/docking-port.js";
import { laveFixture } from "../../../helpers/lave.js";
import {
  decodeRecorded,
  evalsOf,
  loadFixtures,
  oolitePark,
  parametersOf,
  recordedControlCalls,
  replayRecorded,
  replayedControlCalls,
  treeForEntry,
} from "./eval-replay.js";
import type {
  EvalEntry,
  IndexedEval,
  OoliteState,
  OoliteValue,
  RecordedReplay,
} from "./eval-replay.js";
import { refId, shipFactsAt } from "./replay.js";
import type { ReplayCall } from "./replay.js";

/** The families whose trees are ported (the pirate trees wait for Phase 23.1). */
const FAMILIES = ["trader", "escort", "group", "core"] as const;

const FIXTURES = loadFixtures(FAMILIES);

describe("behaviourDockWithStation against the oracle (Task 1, tracer)", () => {
  it.each(["trader/calm-dock", "trader/attacked-while-docking"])(
    "should reproduce the recorded eval of %s",
    (id) => {
      // Arrange
      const evals = behaviourEvals("behaviourDockWithStation", id);

      // Act
      const found = evals.flatMap((r) => differences(r));

      // Assert
      expect(evals).toHaveLength(1);
      expect(found).toEqual([]);
    },
  );

  it("should reproduce every recorded eval of the trader, escort, group and core fixtures", () => {
    // Arrange
    const evals = behaviourEvals("behaviourDockWithStation");

    // Act
    const found = evals.flatMap((r) => differences(r));

    // Assert
    expect(evals.length).toBeGreaterThanOrEqual(50);
    expect(found).toEqual([]);
  });

  it("should leave the docking handler set and fly to range on the stand-in's APPROACH", () => {
    // Arrange
    const [calm] = behaviourEvals(
      "behaviourDockWithStation",
      "trader/calm-dock",
    );
    if (calm === undefined) throw new Error("no calm-dock eval");

    // Act
    const { run, returned } = replayBehaviour(calm);

    // Assert
    expect(readSlot(run.ai.params, "hs")).toBe("docking");
    expect(replayedCalls(returned, calm.at.entry.ship)).toEqual([
      "requestDockingInstructions",
      "perform FLY_RANGE_FROM_DESTINATION",
    ]);
  });

  it("should forget the station, clear the target with its own shipTargetLost at the call and reconsider on a refusal", () => {
    // Arrange
    const [calm] = behaviourEvals(
      "behaviourDockWithStation",
      "trader/calm-dock",
    );
    if (calm === undefined) throw new Error("no calm-dock eval");
    const refused: DockingInstructions | null = answerWith("DOCKING_REFUSED");

    // Act
    const { run, log } = replayBehaviour(calm, { answer: refused });

    // Assert
    expect(readEntry(run.ai, "dockingStation")).toBe(NO_ENTITY);
    expect(log).toEqual([
      "setTarget 100",
      "requestDockingInstructions",
      "setTarget 0",
      "event shipTargetLost 100",
      "response standard_shipTargetLost",
      "scheduleWake",
      "scheduleWake",
    ]);
    expect(run.ai.wakeTick).toBe(tickAfter(134 / 120 + 0.6));
  });

  it("should idle and reconsider without the docking handlers when the station gives no answer", () => {
    // Arrange
    const [calm] = behaviourEvals(
      "behaviourDockWithStation",
      "trader/calm-dock",
    );
    if (calm === undefined) throw new Error("no calm-dock eval");

    // Act
    const { run, handlersBefore, returned } = replayBehaviour(calm, {
      answer: null,
    });

    // Assert
    expect(replayedCalls(returned, calm.at.entry.ship)).toEqual([
      "requestDockingInstructions",
      "perform IDLE",
    ]);
    expect(readSlot(run.ai.params, "hs")).toBe(handlersBefore);
    expect(run.ai.wakeTick).toBe(tickAfter(134 / 120 + 0.6));
  });
});

describe("behaviourDockWithStation releases a cleared mother's escorts (oolite-priorityai.js:2995-3008)", () => {
  /** The mother's (ship 1) clearance eval of escort/escort-dock at tick 273. */
  function clearance(): BehaviourEval {
    const [found, ...rest] = behaviourEvals(
      "behaviourDockWithStation",
      "escort/escort-dock",
    ).filter((r) => r.at.entry.ship === 1 && r.at.entry.tick === 273);
    if (found === undefined || rest.length > 0) {
      throw new Error("escort/escort-dock has no single clearance eval");
    }
    return found;
  }

  const RELEASED = [
    "requestDockingInstructions",
    "dockEscorts",
    "perform FLY_RANGE_FROM_DESTINATION",
  ];
  const KEPT = [
    "requestDockingInstructions",
    "perform FLY_RANGE_FROM_DESTINATION",
  ];

  it("should release the escorts, then fly to range, on the recorded APPROACH_COORDINATES at docking stage 2", () => {
    // Arrange
    const r = clearance();

    // Act
    const { returned } = replayBehaviour(r);

    // Assert
    expect(replayedCalls(returned, 1)).toEqual(RELEASED);
    expect(differences(r)).toEqual([]);
  });

  it.each([
    ["APPROACH_COORDINATES at docking stage 1", "APPROACH_COORDINATES", 1],
    ["APPROACH", "APPROACH", -1],
    ["BACK_OFF", "BACK_OFF", -1],
  ] as const)(
    "should release nothing and still fly to range on %s",
    (_name, message, stage) => {
      // Arrange
      const r = clearance();

      // Act
      const { returned } = replayBehaviour(r, {
        answer: stageAnswer(message, stage),
      });

      // Assert
      expect(replayedCalls(returned, 1)).toEqual(KEPT);
    },
  );

  it("should release nothing for a mother with no escorts (trader/calm-dock) on APPROACH_COORDINATES", () => {
    // Arrange
    const [calm] = behaviourEvals(
      "behaviourDockWithStation",
      "trader/calm-dock",
    );
    if (calm === undefined) throw new Error("no calm-dock eval");

    // Act
    const { returned } = replayBehaviour(calm, {
      answer: stageAnswer("APPROACH_COORDINATES", 4),
    });

    // Assert
    expect(replayedCalls(returned, calm.at.entry.ship)).toEqual(KEPT);
  });

  it("should release the one escort of a mother whose escort group is her and one escort", () => {
    // Arrange: the recorded world with ship 3 no longer the mother's escort.
    const r = clearance();
    const facts = r.fixture.facts;
    const narrowed: BehaviourEval = {
      ...r,
      fixture: {
        ...r.fixture,
        facts: {
          ...facts,
          ships: facts.ships.map((s) =>
            s.id === 1 ? { ...s, escorts: [2] } : s,
          ),
        },
      },
    };

    // Act
    const { returned } = replayBehaviour(narrowed);

    // Assert
    expect(replayedCalls(returned, 1)).toEqual(RELEASED);
  });
});

describe("a docking through the world step under the behaviour alone (D-01, WORLD-09)", () => {
  it("should dock a ship from 5 km out and retire it as docked with no shipDestroyed", () => {
    // Arrange
    const { layout } = laveFixture();
    const world = createWorld(23_20);
    const frame = portFrame(layout, 0);
    const start = add(
      add(frame.origin, scale(frame.k, 5000)),
      scale(frame.i, 400),
    );
    const ship = spawnTrader(world, start);
    const player = initFlightState(layout);
    const facts = dockingFacts();
    const registry = dockOnlyRegistry();
    const kinds: string[] = [];
    let removed = false;

    // Act
    for (let tick = 1; tick <= 120 * 300 && !removed; tick += 1) {
      player.tick = tick;
      player.stationAngle += layout.stationRollRadPerSec * DT;
      const events = stepWorld(world, player, layout, DT, registry, facts);
      kinds.push(...events.map((e) => e.kind));
      removed = events.some(
        (e) => e.kind === "entityRemoved" && e.id === ship.id,
      );
    }

    // Assert
    expect(removed).toBe(true);
    expect(world.store.get(ship.id)).toBeUndefined();
    expect(kinds).not.toContain("shipDestroyed");
  });
});

describe("the route, flight and help behaviours against the oracle (Task 2)", () => {
  it.each([
    ["behaviourApproachDestination", 3],
    ["behaviourEnterWitchspace", 16],
    ["behaviourFleeCombat", 6],
    ["behaviourLeaveVicinityOfDestination", 1],
    ["behaviourLeaveVicinityOfTarget", 1],
    ["behaviourPayOffPirates", 1],
    ["behaviourReconsider", 40],
    ["behaviourRepelCurrentTarget", 15],
  ])("should reproduce every recorded eval of %s", (name, atLeast) => {
    // Arrange
    expect(Object.keys(BEHAVIOURS)).toContain(name);
    const evals = behaviourEvals(name);

    // Act
    const found = evals.flatMap((r) => differences(r));

    // Assert
    expect(evals.length).toBeGreaterThanOrEqual(atLeast);
    expect(found).toEqual([]);
  });

  it("should apply the standard and scooping sets and fly to range: behaviourSunskim (:3705-3712)", () => {
    // Arrange
    expect(Object.keys(BEHAVIOURS)).toContain("behaviourSunskim");
    const [calm] = behaviourEvals(
      "behaviourDockWithStation",
      "trader/calm-dock",
    );
    if (calm === undefined) throw new Error("no calm-dock eval");

    // Act
    const { run, returned } = replayBehaviour(calm, {
      fn: behaviourNamed("behaviourSunskim"),
    });

    // Assert
    expect(readSlot(run.ai.params, "hs")).toBe("sunskim");
    expect(replayedCalls(returned, calm.at.entry.ship)).toEqual([
      "perform FLY_RANGE_FROM_DESTINATION",
    ]);
  });
});

describe("behaviourEnterWitchspace's engine calls (D-02, D-21)", () => {
  it("should deliver shipWitchspaceBlocked to its handler before a blocked exitSystem returns false (trader/jump-blocked)", () => {
    // Arrange
    const blocked = behaviourEvals(
      "behaviourEnterWitchspace",
      "trader/jump-blocked",
    ).find((r) => r.at.entry.tick === 2462);
    if (blocked === undefined) throw new Error("no blocked jump");

    // Act
    const { log } = replayBehaviour(blocked);

    // Assert
    const call = log.indexOf("exitSystem");
    const response = log.indexOf("response standard_shipWitchspaceBlocked");
    const returned = log.indexOf("exitSystem returned false");
    expect(call).toBeGreaterThanOrEqual(0);
    expect(response).toBeGreaterThan(call);
    expect(returned).toBeGreaterThan(response);
    expect(log.slice(returned + 1)).not.toContain("notifyGroupOfWormhole");
  });

  it("should clear its entry time and notify the group only when exitSystem returns true (trader/not-profitable-jump)", () => {
    // Arrange
    const jump = behaviourEvals(
      "behaviourEnterWitchspace",
      "trader/not-profitable-jump",
    ).find((r) => r.at.entry.tick === 2462);
    if (jump === undefined) throw new Error("no jump");

    // Act
    const { run, log } = replayBehaviour(jump);

    // Assert
    expect(log).toContain("exitSystem returned true");
    expect(log.indexOf("notifyGroupOfWormhole")).toBeGreaterThan(
      log.indexOf("exitSystem returned true"),
    );
    expect(park(run.ai)["oolite_witchspaceEntry"]).toBeNull();
  });
});

describe("behaviourEnterWitchspace with an explicit -1 destination (review finding F3)", () => {
  // Oolite's `destID == null` is false for -1 (`:3045`), so the trader takes
  // the jump branch; `ship.exitSystem(-1)` then fails its argument check
  // (`OOJSShip.m:3063-3067`) before any jump, and the entry time is kept.
  const jumpAt = (): BehaviourEval => {
    const jump = behaviourEvals(
      "behaviourEnterWitchspace",
      "trader/not-profitable-jump",
    ).find((r) => r.at.entry.tick === 2462);
    if (jump === undefined) throw new Error("no jump");
    return jump;
  };
  const withDestination = (entry: number): Behaviour => {
    return (ctx) => {
      const ws = readSlot(ctx.ai.params, "ws") ?? [-1, -1, 0];
      writeSlot(ctx.ai.params, "ws", [ws[0] ?? -1, entry, ws[2] ?? 0]);
      behaviourNamed("behaviourEnterWitchspace")(ctx);
    };
  };

  it("should take the jump branch and never jump for an explicit -1", () => {
    // Act
    const { run, log } = replayBehaviour(jumpAt(), {
      fn: withDestination(WS_DESTINATION_MINUS_ONE),
    });

    // Assert
    expect(readSlot(run.ai.params, "hs")).toBe("witchspaceJump");
    expect(run.calls.map((c) => c.member)).not.toContain("exitSystem");
    expect(log).not.toContain("notifyGroupOfWormhole");
    expect(park(run.ai)["oolite_witchspaceEntry"]).not.toBeNull();
  });

  it("should look for wormholes, without the jump branch, for no destination", () => {
    // Act
    const { run } = replayBehaviour(jumpAt(), { fn: withDestination(-1) });

    // Assert
    expect(run.calls.map((c) => c.member)).not.toContain("exitSystem");
    expect(readSlot(run.ai.params, "hs")).toBe("witchspaceTrackPlayer");
  });
});

describe("behaviourFleeCombat's witchspace flight (trader/losing-flees-witchspace)", () => {
  it("should call the argument-less exitSystem after 15 s and notify the group when it returns true", () => {
    // Arrange
    const flee = behaviourEvals(
      "behaviourFleeCombat",
      "trader/losing-flees-witchspace",
    ).find((r) => r.at.entry.tick === 1863);
    if (flee === undefined) throw new Error("no witchspace flee");

    // Act
    const { run, log } = replayBehaviour(flee);

    // Assert
    const exits = run.calls.filter((c) => c.member === "exitSystem");
    expect(exits.map((c) => c.args)).toEqual([[flee.at.entry.ship]]);
    expect(log.indexOf("notifyGroupOfWormhole")).toBeGreaterThan(
      log.indexOf("exitSystem returned true"),
    );
  });

  it("should not try the jump before its 15 s have passed", () => {
    // Arrange
    const early = behaviourEvals(
      "behaviourFleeCombat",
      "trader/losing-flees-witchspace",
    ).filter((r) => r.at.entry.tick < 1863);

    // Act
    const calls = early.flatMap((r) => replayBehaviour(r).run.calls);

    // Assert
    expect(early.length).toBeGreaterThanOrEqual(3);
    expect(calls.map((c) => c.member)).not.toContain("exitSystem");
  });
});

describe("behaviourRepelCurrentTarget standing its escorts down (trader/repels-attacker, D-22, R3-M5)", () => {
  it("should get its own shipTargetLost inside standDownEscorts and none inside the :3530 clear, with the oracle's wake", () => {
    // Arrange
    const repel = repelSuccess();

    // Act
    const { log } = replayBehaviour(repel);
    const found = differences(repel);

    // Assert
    expect(selfLossAttribution(log)).toEqual(oracleSelfLossAttribution(repel));
    expect(found).toEqual([]);
  });

  it("should fail the replay when the replayed standDownEscorts skips the actor (mutation)", () => {
    // Arrange
    const repel = repelSuccess();

    // Act
    const { log } = replayBehaviour(repel, { standDownSkipsActor: true });

    // Assert
    expect(selfLossAttribution(log)).not.toEqual(
      oracleSelfLossAttribution(repel),
    );
  });
});

describe("the self-addressed help request (D-21; group/help-self, group/help-member-self)", () => {
  it.each(["group/help-self", "group/help-member-self"])(
    "should run its own helpRequestReceived inside requestHelpFromGroup and leave the oracle's wake (%s)",
    (id) => {
      // Arrange
      const [repel] = behaviourEvals("behaviourRepelCurrentTarget", id);
      if (repel === undefined) throw new Error(`no repel in ${id}`);

      // Act
      const { log } = replayBehaviour(repel);
      const found = differences(repel);

      // Assert
      const help = log.indexOf("requestHelpFromGroup");
      const response = log.indexOf("response standard_helpRequestReceived");
      expect(help).toBeGreaterThanOrEqual(0);
      expect(response).toBeGreaterThan(help);
      expect(log.indexOf("perform")).toBeGreaterThan(response);
      expect(found).toEqual([]);
    },
  );
});

describe("the escort behaviours against the oracle (Task 3)", () => {
  it.each([
    ["behaviourEscortMothership", 12],
    ["behaviourOfferToEscort", 1],
    ["behaviourDestroyCurrentTarget", 2],
  ])("should reproduce every recorded eval of %s", (name, atLeast) => {
    // Arrange
    expect(Object.keys(BEHAVIOURS)).toContain(name);
    const evals = behaviourEvals(name);

    // Act
    const found = evals.flatMap((r) => differences(r));

    // Assert
    expect(evals.length).toBeGreaterThanOrEqual(atLeast);
    expect(found).toEqual([]);
  });

  it.each(["escort/mother-killed", "escort/mother-retired"])(
    "should escort in formation until the mother is gone (%s)",
    (id) => {
      // Arrange
      expect(Object.keys(BEHAVIOURS)).toContain("behaviourEscortMothership");
      const evals = behaviourEvals("behaviourEscortMothership", id);

      // Act
      const found = evals.flatMap((r) => differences(r));
      const performs = evals.flatMap((r) =>
        replayedCalls(replayBehaviour(r).returned, r.at.entry.ship),
      );

      // Assert
      expect(evals).toHaveLength(2);
      expect(found).toEqual([]);
      expect(performs).toEqual([
        "perform FORMATION_FORM_UP",
        "perform FORMATION_FORM_UP",
      ]);
    },
  );

  it("should rejoin the mothership with the escort set and FORMATION_FORM_UP, without a word", () => {
    // Arrange
    expect(Object.keys(BEHAVIOURS)).toContain("behaviourRejoinMothership");
    const [escort] = behaviourEvals(
      "behaviourEscortMothership",
      "escort/formation",
    );
    if (escort === undefined) throw new Error("no formation eval");

    // Act
    const { run, entered, returned } = replayBehaviour(escort, {
      fn: behaviourNamed("behaviourRejoinMothership"),
    });

    // Assert
    const self = escort.at.entry.ship;
    expect(readSlot(run.ai.params, "hs")).toBe("escort");
    expect(replayedSets(entered, self)).toEqual(["setDesiredRange 0"]);
    expect(replayedCalls(returned, self)).toEqual([
      "perform FORMATION_FORM_UP",
    ]);
    expect(entered.map((c) => c.member)).not.toContain("commsMessage");
  });

  it("should wait for the next scheduled reconsideration when the mother refuses the offer", () => {
    // Arrange
    expect(Object.keys(BEHAVIOURS)).toContain("behaviourOfferToEscort");
    const [offer] = behaviourEvals(
      "behaviourOfferToEscort",
      "escort/offer-accepted",
    );
    if (offer === undefined) throw new Error("no offer eval");

    // Act
    const accepted = replayBehaviour(offer);
    const refused = replayBehaviour(offer, { offer: false });

    // Assert
    expect(accepted.run.ai.wakeTick).toBe(expectedWake(offer));
    expect(refused.run.ai.wakeTick).toBe(
      wakeTickBefore(offer.fixture, offer.at.index, offer.at.entry.ship),
    );
    expect(refused.run.ai.wakeTick).not.toBe(accepted.run.ai.wakeTick);
  });
});

// Helpers

/** The `trader/repels-attacker` eval in which repelling succeeds (tick 61). */
function repelSuccess(): BehaviourEval {
  const repel = behaviourEvals(
    "behaviourRepelCurrentTarget",
    "trader/repels-attacker",
  ).find((r) => r.at.entry.tick === 61);
  if (repel === undefined) throw new Error("no successful repel");
  return repel;
}

/**
 * Where the replay delivered the actor's own `shipTargetLost`: the events
 * delivered inside each `standDownEscorts` call and each target clear, in
 * order (`["standDownEscorts", [events]]`, `["setTarget 0", [events]]`).
 */
function selfLossAttribution(log: readonly string[]): [string, string[]][] {
  const out: [string, string[]][] = [];
  for (const line of log) {
    if (line.startsWith("standDownEscorts")) out.push(["standDownEscorts", []]);
    else if (line === "setTarget 0") out.push(["setTarget 0", []]);
    else if (line.startsWith("event shipTargetLost"))
      out.at(-1)?.[1].push(line);
    else if (!line.startsWith("response") && line !== "scheduleWake") {
      out.push([line, []]);
    }
  }
  return out.filter(
    ([what]) => what === "standDownEscorts" || what === "setTarget 0",
  );
}

/**
 * The same attribution in the oracle's record: the actor's own target
 * clears in the eval's span, the first being the escort-group walk's entry
 * for the actor itself (`:3525`) and the last the `:3530` clear, each with
 * the self-addressed `shipTargetLost` events recorded right after it.
 */
function oracleSelfLossAttribution(r: BehaviourEval): [string, string[]][] {
  const self = r.at.entry.ship;
  const out: [string, string[]][] = [];
  const end = spanEnd(r);
  for (let i = r.at.index + 1; i < end; i += 1) {
    const entry = r.fixture.trace[i];
    if (
      entry?.type === "set" &&
      entry.member === "target" &&
      entry.ship === self &&
      entry.value === null
    ) {
      out.push([out.length === 0 ? "standDownEscorts" : "setTarget 0", []]);
    } else if (
      entry?.type === "event" &&
      entry.name === "shipTargetLost" &&
      entry.from === self &&
      entry.to === self
    ) {
      out
        .at(-1)?.[1]
        .push(`event shipTargetLost ${String(refId(entry.args[0]))}`);
    }
  }
  return out;
}

/** The replay's ids for Oolite's wormholes (`{ ref: "wormhole:N" }`): outside every fixture id. */
const WORMHOLE_BASE = 0x7fffff00;

/** The ticks per second of the oracle's clock (`clock.adjustedSeconds = tick / 120`). */
const TICKS_PER_SECOND = 120;

/** The first tick strictly past the clock time `seconds` (Oolite's `AIScriptWakeTime`). */
function tickAfter(seconds: number): number {
  let tick = Math.max(0, Math.floor(seconds * TICKS_PER_SECOND));
  while (tick / TICKS_PER_SECOND <= seconds) tick += 1;
  while (tick > 0 && (tick - 1) / TICKS_PER_SECOND > seconds) tick -= 1;
  return tick;
}

/** A recorded `{ ref: "wormhole:N" }` as N, null for anything else. */
function wormholeIndex(value: AiValue | undefined): number | null {
  if (typeof value !== "object" || value === null || !("ref" in value)) {
    return null;
  }
  const match = /^wormhole:(\d+)$/.exec(value.ref);
  return match === null ? null : Number(match[1]);
}

/** One recorded behaviour eval with its fixture. */
interface BehaviourEval {
  readonly fixture: AiFixture;
  readonly at: IndexedEval;
  readonly fn: Behaviour;
}

/** The ported behaviour of Oolite name `name`. */
function behaviourNamed(name: string): Behaviour {
  const found = Object.entries(BEHAVIOURS).find(([n]) => n === name)?.[1];
  if (found === undefined) throw new Error(`${name} is not in BEHAVIOURS`);
  return found;
}

/** The recorded evals of the behaviour `name` (every family, or one fixture). */
function behaviourEvals(name: string, fixtureId?: string): BehaviourEval[] {
  const fn = behaviourNamed(name);
  return FIXTURES.filter(
    (f) => fixtureId === undefined || f.scenario.id === fixtureId,
  ).flatMap((fixture) =>
    evalsOf(fixture, name)
      .filter((at) => at.entry.kind === "behaviour")
      .map((at) => ({ fixture, at, fn })),
  );
}

/** `params.hs` as the oracle's last `handlers` entry of the ship before `index` left it. */
function handlerSetAt(
  fixture: AiFixture,
  index: number,
  ship: number,
): string | null {
  let names: string[] | null = null;
  for (const entry of fixture.trace.slice(0, index)) {
    if (entry.type === "handlers" && entry.ship === ship) names = entry.names;
  }
  if (names === null) return null;
  const wanted = names
    .filter(
      (n) => n !== "aiAwoken" && n !== "shipDied" && n !== "shipKilledOther",
    )
    .map((n) => (n === "shipBeingAttacked" ? "shipAttacked" : n))
    .sort();
  if (wanted.length === 0) return null;
  for (const [id, set] of Object.entries(HANDLER_SETS)) {
    const keys = Object.keys(set).sort();
    if (JSON.stringify(keys) === JSON.stringify(wanted)) return id;
  }
  throw new Error(`no handler set has the names ${wanted.join(",")}`);
}

/**
 * The event names a handler set handles: two sets with the same names (the
 * standard set and the player-tracking witchspace set differ only in the
 * response one name maps to) are the same set in the oracle's record, which
 * names the events only.
 */
function handlerNames(id: string | null): string[] {
  const set =
    id === null
      ? undefined
      : Object.entries(HANDLER_SETS).find(([k]) => k === id)?.[1];
  return set === undefined ? [] : Object.keys(set).sort();
}

/** The ship's wake tick before `index`: its last `AIScriptWakeTime` write, 0 after a wake. */
function wakeTickBefore(
  fixture: AiFixture,
  index: number,
  ship: number,
): number {
  let wake = 0;
  for (const entry of fixture.trace.slice(0, index)) {
    if (entry.type === "wake" && entry.ship === ship) wake = 0;
    if (
      entry.type === "set" &&
      entry.ship === ship &&
      entry.on === undefined &&
      entry.member === "AIScriptWakeTime" &&
      typeof entry.value === "number"
    ) {
      wake = entry.value === 0 ? 0 : tickAfter(entry.value);
    }
  }
  return wake;
}

/** The ship's comms clock before `index`: its last sent message and its last heard one. */
function commsClockAt(
  fixture: AiFixture,
  index: number,
  ship: number,
): { sent: number; heard: number } {
  let tick = 0;
  let sent = 0;
  let heard = 0;
  for (const entry of fixture.trace.slice(0, index)) {
    if ("tick" in entry) tick = entry.tick;
    if (entry.type === "comms" && entry.ship === ship && entry.sent) {
      sent = tick;
    }
    if (
      entry.type === "eval" &&
      entry.ship === ship &&
      entry.fn === "responseComponent_standard_commsMessageReceived"
    ) {
      heard = tick;
    }
  }
  return { sent, heard };
}

/** The comms role the tree's role script sets (`oolite-traderAI.js:39-60`, `oolite-escortAI.js:34`). */
function commsRoleOf(tree: string): string {
  if (tree === "escort") return "escort";
  if (
    (tree === "trader-smuggler" || tree === "trader-courier") &&
    communicationPersonalities(tree).length > 0
  ) {
    return tree;
  }
  return "trader";
}

/** A recorded waypoint list as the flat `wp` slot, null for none. */
function waypointsOf(value: AiValue | undefined): number[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((v) =>
    typeof v === "object" && v !== null && "v" in v ? [...v.v] : [],
  );
}

/**
 * The end of the eval's span: the first entry at a later tick, a wake, an
 * injection or a walk (the next think of any ship).
 */
function spanEnd(r: BehaviourEval): number {
  for (let i = r.at.index + 1; i < r.fixture.trace.length; i += 1) {
    const entry = r.fixture.trace[i];
    if (entry === undefined) break;
    if ("tick" in entry && entry.tick > r.at.entry.tick) return i;
    if (
      entry.type === "wake" ||
      entry.type === "inject" ||
      entry.type === "walk"
    ) {
      return i;
    }
  }
  return r.fixture.trace.length;
}

/**
 * The wormhole each `{ ref: "wormhole:N" }` names: opened where its opener
 * (the sender of the first `wormholeSuggested` naming it) stood at the eval's
 * tick, never expiring within the replay.
 */
function wormholePositions(r: BehaviourEval): Map<EntityId, Vec3> {
  const holes = new Map<EntityId, Vec3>();
  for (const entry of r.fixture.trace) {
    if (entry.type !== "event" || entry.name !== "wormholeSuggested") continue;
    const index = wormholeIndex(entry.args[0]);
    if (index === null || entry.from === "engine") continue;
    const id = WORMHOLE_BASE + index;
    if (holes.has(id)) continue;
    const facts = shipFactsAt(r.fixture, entry.from, r.at.entry.tick);
    if (facts === undefined) continue;
    const [x, y, z] = facts.position;
    holes.set(id, { x, y, z });
  }
  return holes;
}

/** The recorded `checkCourseToDestination` answers of the actor, in order. */
function recordedCourses(entry: EvalEntry): EntityId[] {
  return entry.calls
    .filter(
      (c) => c.member === "checkCourseToDestination" && c.ship === entry.ship,
    )
    .map((c) => refId(c.returned));
}

/** Options of one behaviour replay beyond the recorded eval. */
interface ReplayBehaviourOptions {
  /**
   * The station's answer to give instead of the recorded one (a refusal the
   * D-01 stand-in never gives); null for no answer.
   */
  readonly answer?: DockingInstructions | null;
  /** The behaviour to run instead of the registered one (a mutation). */
  readonly fn?: Behaviour;
  /** The mother's answer to an escort offer instead of the recorded one. */
  readonly offer?: boolean;
  /** Plan 23-06's walk with the actor left out (the R3-M5 mutation). */
  readonly standDownSkipsActor?: boolean;
}

/** What one behaviour replay saw. */
interface BehaviourRun {
  readonly run: RecordedReplay<void>;
  /** The control calls, the events delivered at a call and the responses run, in order. */
  readonly log: readonly string[];
  readonly defenseBefore: readonly number[];
  readonly handlersBefore: string | null;
  readonly courseReads: number;
  /**
   * The actor's control calls as they were made (the oracle records a set
   * when it is made), with the actor's own target clear inside
   * `standDownEscorts` as the set Oolite makes at `:3525`.
   */
  readonly entered: readonly ReplayCall[];
  /** The control calls as they returned (the oracle records a call when it returns). */
  readonly returned: readonly ReplayCall[];
}

/**
 * Replay `r` through its behaviour on the module over `PRIORITY_TABLES`: the
 * entry state restored with the handler set, the wake, the comms clock and
 * the witchspace plan before it; the actor's target as its own `setTarget`
 * calls leave it, with plan 23-35's script-side clear (a valid target
 * cleared delivers the actor's `shipTargetLost` at the call) and plan
 * 23-06's `standDownEscorts` (the actor first, its own loss at the call);
 * the course checks answered as recorded.
 */
function replayBehaviour(
  r: BehaviourEval,
  options: ReplayBehaviourOptions = {},
): BehaviourRun {
  const { fixture, at } = r;
  const self = at.entry.ship;
  const log: string[] = [];
  const targets = new Map<EntityId, EntityId>();
  const holes = wormholePositions(r);
  const courses = recordedCourses(at.entry);
  let courseReads = 0;
  const entered: ReplayCall[] = [];
  const returned: ReplayCall[] = [];
  let current: AiContext | undefined;
  const module = loggingModule(log);
  const deliver = (event: AiEvent): void => {
    if (current === undefined) return;
    log.push(`event ${event.name} ${String(event.a ?? "")}`.trimEnd());
    module.onEvent?.(current, event);
  };
  const targetOfSelf = (view: WorldView): EntityId => {
    const own = targets.get(self);
    const target = own ?? view.ship(self)?.targetId ?? NO_ENTITY;
    return target !== NO_ENTITY && view.isValid(target) ? target : NO_ENTITY;
  };
  const wrapView = (view: WorldView): WorldView => ({
    ...view,
    ship: (id) => {
      const ship = view.ship(id);
      const target = targets.get(id);
      return ship === undefined || target === undefined
        ? ship
        : { ...ship, targetId: target };
    },
    hasHostileTarget: (id) =>
      targets.get(id) === NO_ENTITY ? false : view.hasHostileTarget(id),
    wormhole: (id) => {
      const position = holes.get(id);
      return position === undefined
        ? view.wormhole(id)
        : { id, position, expiryTime: Number.MAX_VALUE, destination: 0 };
    },
    courseHazard: () => {
      const answer = courses[courseReads] ?? NO_ENTITY;
      courseReads += 1;
      return answer;
    },
  });
  const wrapControl = (ctl: ShipControl): ShipControl =>
    new Proxy(ctl, {
      get(target, member) {
        if (typeof member !== "string") return undefined;
        const inner = Reflect.get(target, member) as (
          ...a: unknown[]
        ) => unknown;
        return (...args: unknown[]): unknown => {
          entered.push({ member, args });
          const result = call(member, args, inner, target);
          returned.push({ member, args });
          return result;
        };
        function call(
          member: string,
          args: unknown[],
          inner: (...a: unknown[]) => unknown,
          target: ShipControl,
        ): unknown {
          const view = current?.view;
          if (member === "setTarget" && args[0] === self) {
            const to = typeof args[1] === "number" ? args[1] : NO_ENTITY;
            log.push(`setTarget ${String(to)}`);
            Reflect.apply(inner, target, args);
            const lost = view === undefined ? NO_ENTITY : targetOfSelf(view);
            targets.set(self, to);
            if (to === NO_ENTITY && lost !== NO_ENTITY) {
              deliver({ to: self, name: "shipTargetLost", a: lost, b: lost });
            }
            return undefined;
          }
          if (member === "standDownEscorts" && args[0] === self) {
            const lost = typeof args[1] === "number" ? args[1] : NO_ENTITY;
            log.push(`standDownEscorts ${String(lost)}`);
            Reflect.apply(inner, target, args);
            if (
              options.standDownSkipsActor !== true &&
              view !== undefined &&
              lost !== NO_ENTITY &&
              targetOfSelf(view) === lost
            ) {
              entered.push({ member: "setTarget", args: [self, NO_ENTITY] });
              targets.set(self, NO_ENTITY);
              deliver({ to: self, name: "shipTargetLost", a: lost, b: lost });
            }
            return undefined;
          }
          log.push(member);
          const result = Reflect.apply(inner, target, args);
          if (member === "requestDockingInstructions" && "answer" in options) {
            return options.answer;
          }
          if (member === "offerToEscort" && options.offer !== undefined) {
            log.push(`${member} returned ${String(options.offer)}`);
            return options.offer;
          }
          if (typeof result === "boolean") {
            log.push(`${member} returned ${String(result)}`);
          }
          return result;
        }
      },
    });
  let defenseBefore: readonly number[] = [];
  let handlersBefore: string | null = null;
  const run = replayRecorded(
    fixture,
    at,
    (ctx) => {
      current = ctx;
      (options.fn ?? r.fn)(ctx);
    },
    {
      skip: ["oolite_witchspaceWormhole"],
      module: {
        think: () => undefined,
        onEvent: (_ctx, event) => {
          deliver(event);
        },
      },
      nestedFromEval: true,
      wrapView,
      wrapControl,
      arrange: (ai) => {
        arrangeFor(r)(ai);
        defenseBefore = [...(readSlot(ai.params, "def") ?? [])];
        handlersBefore = readSlot(ai.params, "hs");
      },
    },
  );
  return {
    run,
    log,
    defenseBefore,
    handlersBefore,
    courseReads,
    entered,
    returned,
  };
}

/** A module over `PRIORITY_TABLES` whose responses also log their runs into `log`. */
function loggingModule(log: string[]): AiModule {
  const responses = Object.fromEntries(
    Object.entries(PRIORITY_TABLES.responses).map(([id, fn]) => [
      id,
      (ctx: AiContext, args: Parameters<NonNullable<typeof fn>>[1]) => {
        log.push(`response ${id}`);
        fn?.(ctx, args);
      },
    ]),
  );
  return makePriorityAi({ ...PRIORITY_TABLES, responses });
}

/** Restore what the entry state does not hold: the handler set, the wake, the comms clock, the witchspace plan, the waypoints. */
function arrangeFor(r: BehaviourEval): (ai: AiComponent) => void {
  const { fixture, at } = r;
  const ship = at.entry.ship;
  const parameters = at.entry.entry.parameters;
  return (ai) => {
    writeSlot(ai.params, "hs", handlerSetAt(fixture, at.index, ship));
    ai.wakeTick = wakeTickBefore(fixture, at.index, ship);
    const role = commsRoleOf(treeForEntry(at.entry));
    setCommsRole(ai, role);
    const personality = communicationPersonalities(role)[0];
    if (personality !== undefined) setCommsPersonality(ai, personality);
    const clock = commsClockAt(fixture, at.index, ship);
    setLastCommSent(ai, clock.sent);
    setLastCommHeard(ai, clock.heard);
    const ws = [...(readSlot(ai.params, "ws") ?? [-1, -1, 0])];
    const entry = parameters["oolite_witchspaceEntry"];
    if (typeof entry === "number") ws[0] = Math.round(entry * TICKS_PER_SECOND);
    const hole = wormholeIndex(parameters["oolite_witchspaceWormhole"]);
    if (hole !== null) ws[2] = WORMHOLE_BASE + hole;
    writeSlot(ai.params, "ws", ws);
    const waypoints = waypointsOf(parameters["oolite_waypoints"]);
    if (waypoints !== null) writeSlot(ai.params, "wp", waypoints);
    const flee = at.entry.entry.ltcache["oolite_witchspaceflee"];
    if (typeof flee === "number") {
      setLtcacheEntry(
        ai,
        "witchspaceflee",
        Math.round(flee * TICKS_PER_SECOND),
      );
    }
  };
}

/** The decoded state with the witchspace entry (set or not), the held wormhole's index and the waypoints. */
function park(ai: AiComponent): OoliteState {
  const ws = readSlot(ai.params, "ws") ?? [-1, -1, 0];
  const hole = ws[2] ?? 0;
  return {
    ...oolitePark(ai),
    oolite_witchspaceEntry: (ws[0] ?? -1) === -1 ? null : 1,
    oolite_witchspaceWormhole:
      hole === 0 ? null : hole >= WORMHOLE_BASE ? hole - WORMHOLE_BASE : hole,
    oolite_waypoints: readSlot(ai.params, "wp"),
  };
}

/** The witchspace parameters and waypoints of the entry state as `park` decodes them. */
function beforeExtras(r: BehaviourEval): OoliteState {
  const parameters = r.at.entry.entry.parameters;
  const entry = parameters["oolite_witchspaceEntry"];
  return {
    oolite_witchspaceEntry: typeof entry === "number" ? 1 : null,
    oolite_witchspaceWormhole: wormholeIndex(
      parameters["oolite_witchspaceWormhole"],
    ),
    oolite_waypoints: waypointsOf(parameters["oolite_waypoints"]),
  };
}

/** `before` with the actor's own recorded parameter writes applied in order. */
function expectedParameters(
  before: OoliteState,
  entry: EvalEntry,
): { readonly state: OoliteState; readonly undecoded: string[] } {
  const next: Record<string, OoliteValue> = { ...before };
  const undecoded: string[] = [];
  for (const write of entry.params) {
    if (write.ship !== entry.ship) continue;
    if (!Object.hasOwn(next, write.key)) {
      undecoded.push(write.key);
      continue;
    }
    if (write.key === "oolite_witchspaceWormhole") {
      next[write.key] = wormholeIndex(write.value);
    } else if (write.key === "oolite_witchspaceEntry") {
      next[write.key] = write.value === null ? null : 1;
    } else if (write.key === "oolite_waypoints") {
      next[write.key] = waypointsOf(write.value);
    } else {
      next[write.key] = decodeRecorded(write.value);
    }
  }
  return { state: parametersOf(next), undecoded };
}

/** The ship-set members, as the control names them. */
const SET_MEMBERS: Readonly<Record<string, string>> = {
  target: "setTarget",
  destination: "setDestination",
  desiredRange: "setDesiredRange",
  desiredSpeed: "setDesiredSpeed",
};

/** The actor's recorded ship sets of the eval, in order (the wake excluded). */
function recordedSets(entry: EvalEntry): string[] {
  return entry.sets
    .filter((s) => s.ship === entry.ship && s.member !== "AIScriptWakeTime")
    .map((s) => {
      const member = SET_MEMBERS[s.member] ?? `set ${s.member}`;
      const value =
        s.member === "target"
          ? String(refId(s.value))
          : JSON.stringify(decodeRecorded(s.value));
      return `${member} ${value}`;
    });
}

/** The replay's ship sets of the actor in the same notation. */
function replayedSets(calls: readonly ReplayCall[], self: number): string[] {
  return calls.flatMap((c) => {
    if (c.args[0] !== self) return [];
    const value = c.args[1];
    switch (c.member) {
      case "setTarget":
        return [`setTarget ${String(value)}`];
      case "setDestination": {
        const v = value as Vec3;
        return [`setDestination ${JSON.stringify([v.x, v.y, v.z])}`];
      }
      case "setDesiredRange":
      case "setDesiredSpeed":
        return [`${c.member} ${JSON.stringify(value)}`];
      default:
        return [];
    }
  });
}

/** Oolite's `perform*` methods as the behaviours `ShipControl.perform` enters (`src/sim/npc/enter.ts`). */
const PERFORMS: Readonly<Record<string, string>> = {
  performAttack: "ATTACK_TARGET",
  performEscort: "FORMATION_FORM_UP",
  performFlee: "FLEE_TARGET",
  performFlyToRangeFromDestination: "FLY_RANGE_FROM_DESTINATION",
  performFaceDestination: "FACE_DESTINATION",
  performIdle: "IDLE",
  performLandOnPlanet: "LAND_ON_PLANET",
};

/**
 * The engine calls compared elsewhere: the defense targets (as the state they
 * leave), the threat and course reads (as view answers) and the comms (on
 * their own line).
 */
const NOT_CONTROL_CALLS = new Set([
  "addDefenseTarget",
  "removeDefenseTarget",
  "clearDefenseTargets",
  "threatAssessment",
  "checkCourseToDestination",
  "commsMessage",
]);

/** The control calls the actor made in the eval, as the oracle recorded them. */
function recordedCalls(entry: EvalEntry): string[] {
  return entry.calls.flatMap((c) => {
    if (c.ship !== entry.ship || NOT_CONTROL_CALLS.has(c.member)) return [];
    const perform = PERFORMS[c.member];
    if (perform !== undefined) return [`perform ${perform}`];
    if (c.member === "dumpCargo")
      return [`dumpCargo ${JSON.stringify(c.args[0])}`];
    return [c.member];
  });
}

/** The control members the replay compares with the oracle's calls. */
const REPLAYED_MEMBERS = new Set([
  "requestDockingInstructions",
  "exitSystem",
  "notifyGroupOfWormhole",
  "offerToEscort",
  "requestHelpFromGroup",
  "broadcastDistressMessage",
  "dockEscorts",
]);

/** The replay's control calls of the actor in the same notation. */
function replayedCalls(calls: readonly ReplayCall[], self: number): string[] {
  return calls.flatMap((c) => {
    if (c.args[0] !== self) return [];
    if (c.member === "perform") return [`perform ${String(c.args[1])}`];
    if (c.member === "dumpCargo") return [`dumpCargo ${String(c.args[1])}`];
    return REPLAYED_MEMBERS.has(c.member) ? [c.member] : [];
  });
}

/** `before` with the actor's recorded defense-target writes applied in order. */
function expectedDefense(
  before: readonly number[],
  entry: EvalEntry,
): number[] {
  let def = [...before];
  for (const call of entry.calls) {
    if (call.ship !== entry.ship) continue;
    const id = refId(call.args[0]);
    if (call.member === "addDefenseTarget" && !def.includes(id) && id !== 0) {
      def.push(id);
    } else if (call.member === "removeDefenseTarget") {
      def = def.filter((d) => d !== id);
    } else if (call.member === "clearDefenseTargets") {
      def = [];
    }
  }
  return def;
}

/** The wake the eval left: its last own `AIScriptWakeTime` write, else the wake before it. */
function expectedWake(r: BehaviourEval): number {
  const writes = r.at.entry.sets.filter(
    (s) => s.ship === r.at.entry.ship && s.member === "AIScriptWakeTime",
  );
  const last = writes.at(-1)?.value;
  return typeof last === "number"
    ? tickAfter(last)
    : wakeTickBefore(r.fixture, r.at.index, r.at.entry.ship);
}

/** What differs between one replayed behaviour and the oracle's record, one line per difference. */
function differences(
  r: BehaviourEval,
  options: ReplayBehaviourOptions = {},
): string[] {
  const { entry } = r.at;
  const self = entry.ship;
  const where = `${r.fixture.scenario.id} #${String(r.at.index)} ${entry.fn} ship ${String(self)} tick ${String(entry.tick)}`;
  const { run, defenseBefore, courseReads, entered, returned } =
    replayBehaviour(r, options);
  const out: string[] = [];
  const compare = (what: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      out.push(
        `${where}: ${what} ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
      );
    }
  };
  compare("draws", run.draws, entry.draws);
  const expected = expectedParameters(
    { ...run.before, ...beforeExtras(r) },
    entry,
  );
  compare("undecoded parameters", expected.undecoded, []);
  compare("parameters", parametersOf(park(run.ai)), expected.state);
  compare("sets", replayedSets(entered, self), recordedSets(entry));
  compare("calls", replayedCalls(returned, self), recordedCalls(entry));
  compare(
    "comms",
    replayedControlCalls(run.calls).filter((c) => c.startsWith("comms")),
    recordedControlCalls({
      ...entry,
      calls: entry.calls.filter((c) => c.ship === self),
    }).filter((c) => c.startsWith("comms")),
  );
  compare(
    "defense targets",
    [...(readSlot(run.ai.params, "def") ?? [])],
    expectedDefense(defenseBefore, entry),
  );
  compare("course reads", courseReads, recordedCourses(entry).length);
  compare("wake", run.ai.wakeTick, expectedWake(r));
  compare(
    "handlers after",
    handlerNames(readSlot(run.ai.params, "hs")),
    handlerNames(handlerSetAt(r.fixture, spanEnd(r), self)),
  );
  return out;
}

/** A station answer of the message `message` (one the D-01 stand-in never gives). */
function answerWith(message: string): DockingInstructions | null {
  const answer: unknown = {
    aiMessage: message,
    destination: { x: 0, y: 0, z: 0 },
    speed: 0,
    range: 0,
    matchRotation: false,
    dockingStage: 0,
  };
  return answer as DockingInstructions;
}

/**
 * A full station answer of `aiMessage` at `dockingStage`, at the recorded
 * clearance's destination, speed and range (`escort/escort-dock`, tick 273).
 */
function stageAnswer(
  aiMessage: DockingInstructions["aiMessage"],
  dockingStage: number,
): DockingInstructions {
  return {
    aiMessage,
    destination: { x: 0, y: 0, z: 5000 },
    speed: 100,
    range: 500,
    matchRotation: false,
    dockingStage,
  };
}

const TRADER = "cobra3-trader";
const TRADER_RADIUS = 72.69734954833984;

function spawnTrader(world: ReturnType<typeof createWorld>, position: Vec3) {
  const result = spawnEntity(
    world,
    {
      kind: "ship",
      specKey: TRADER,
      scanClass: "CLASS_NEUTRAL",
      position,
      orientation: { w: 1, x: 0, y: 0, z: 0 },
      radius: TRADER_RADIUS,
      speed: 0,
      ai: createPriorityAi("dockOnly", 0),
    },
    0,
  );
  if (!result.ok) throw new Error(`spawn refused: ${result.reason}`);
  return result.entity;
}

/**
 * A registry whose priority module runs a synthetic tree with one entry:
 * the main station as the docking station, then `behaviourDockWithStation`
 * (the trader tree's own docking entry, `oolite-traderAI.js`, reconsider 30).
 */
function dockOnlyRegistry(): AiRegistry {
  const module = makePriorityAi({
    ...PRIORITY_TABLES,
    trees: {
      dockOnly: [
        {
          preconfiguration: (ctx) => {
            writeEntry(ctx.ai, "dockingStation", ctx.view.mainStation());
          },
          behaviour: BEHAVIOURS.behaviourDockWithStation,
          reconsider: 30,
        },
      ],
    },
    treeStarts: {
      dockOnly: (ctx) => {
        setPriorities(ctx, "dockOnly");
      },
    },
  });
  return { priority: module };
}
