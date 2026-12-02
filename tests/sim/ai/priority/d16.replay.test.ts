// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The D-16, D-21 and D-22 replays (Phase 23 plan 23-33): the same-tick
 * fixtures in both id orders, the self-delivery fixtures and the two closed
 * cross-ship effects, each replayed whole (`replayTimeline`, `./replay.ts`)
 * with the escorts' tree, against the traces recorded from Oolite (pin
 * 7437f22). The residuals left are only the kinds D-21 names
 * (`./residuals.ts`), each classified here from the oracle's own order, and
 * FIDELITY.md's "AI event delivery order (D-16, D-21)" row quotes them.
 */

import { describe, expect, it } from "vitest";

import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  divergenceLine,
  escortTreeOf,
  loadAiFixture,
  oracleThinks,
  replayTimeline,
  residualProblems,
} from "./replay.js";
import type { Residual, TimelineResult } from "./replay.js";
import { D21_RESIDUAL_KINDS, RESIDUALS } from "./residuals.js";
import type { D21ResidualKind } from "./residuals.js";

/** D-16's same-tick pair: the requester and its group member wake on one tick, in both id orders. */
const SAME_TICK = [
  "group/help-same-tick-low-first",
  "group/help-same-tick-high-first",
] as const;

/**
 * D-21's self-delivery fixtures: a control call addresses an event to the
 * calling actor (`helpRequestReceived`, `escortAccepted`,
 * `shipWitchspaceBlocked`, and the script-side target clears'
 * `shipTargetLost`).
 */
const SELF_DELIVERY = [
  "group/help-self",
  "group/help-member-self",
  "escort/offer-accepted",
  "trader/jump-blocked",
  "trader/repels-attacker",
  "trader/attacked-while-docking",
] as const;

/** D-22's two closed cross-ship effects: the stand-down walk and the distraction. */
const D22 = ["trader/repels-attacker", "group/attacker-distracted"] as const;

describe("the same-tick pair in both id orders (D-16)", () => {
  it.each(SAME_TICK)(
    "should replay %s whole, both ships' thinks at the shared tick included",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(fixture);

      // Assert
      expect(divergenceLine(result)).toBe("none");
      expect(residualProblems(id, result, RESIDUALS)).toEqual([]);
      expect(result.compared).toHaveLength(oracleThinks(fixture).length);
      expect(
        result.compared
          .filter((t) => t.tick === 321)
          .map((t) => [t.kind, t.ship]),
      ).toEqual([
        ["wake", 1],
        ["wake", 2],
      ]);
    },
  );

  it("should leave one residual per order, from the requester to the other member", () => {
    // Act
    const [low, high] = SAME_TICK.map((id) => replay(loadAiFixture(id)));

    // Assert: the requester is the low id in one fixture, the high id in the
    // other; the member's handler runs in the drain in both.
    expect(low?.residuals).toEqual([
      { tick: 321, from: 1, to: 2, name: "helpRequestReceived" },
    ]);
    expect(high?.residuals).toEqual([
      { tick: 321, from: 2, to: 1, name: "helpRequestReceived" },
    ]);
  });
});

describe("events a ship addresses to itself are delivered at once (D-21)", () => {
  it.each(SELF_DELIVERY)(
    "should replay %s with every self-delivery inline and no self residual",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(fixture);

      // Assert
      expect(divergenceLine(result)).toBe("none");
      expect(result.queuedSelf).toEqual([]);
      expect(result.residuals.filter((r) => r.from === r.to)).toEqual([]);
      expect(residualProblems(id, result, RESIDUALS)).toEqual([]);
      expect(selfEventsOf(fixture).length).toBeGreaterThan(0);
    },
  );

  it.each(SELF_DELIVERY)(
    "should queue %s's self events when the inline delivery is dropped (mutation)",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(fixture, 0);

      // Assert
      expect(result.queuedSelf.length).toBeGreaterThan(0);
    },
  );

  it("should diverge on trader/jump-blocked's calls when shipWitchspaceBlocked is queued (mutation)", () => {
    // Act: the blocked jump's handler flies away from the blocker inside
    // exitSystem in Oolite (:5626-5643), before the behaviour's own calls end;
    // queued, it runs after them.
    const result = replay(loadAiFixture("trader/jump-blocked"), 0);

    // Assert
    expect(result.divergence).toMatchObject({
      tick: 2462,
      ship: 1,
      site: "calls",
    });
  });
});

describe("the two closed cross-ship effects (D-22)", () => {
  it.each(D22)("should replay %s whole up to its pinned residuals", (id) => {
    // Arrange
    const fixture = loadAiFixture(id);

    // Act
    const result = replay(fixture);

    // Assert
    expect(divergenceLine(result)).toBe("none");
    expect(residualProblems(id, result, RESIDUALS)).toEqual([]);
    expect(result.compared).toHaveLength(oracleThinks(fixture).length);
  });

  it("should replay repels-attacker's escorts too, their stand-down losses compared at the drain", () => {
    // Act
    const result = replay(loadAiFixture("trader/repels-attacker"));

    // Assert
    expect([...result.components.keys()].sort()).toEqual([1, 2, 3]);
    expect(result.unreplayed).toEqual([]);
  });

  it("should post the distraction to the attacked ship's old target (group/attacker-distracted)", () => {
    // Act
    const result = replay(loadAiFixture("group/attacker-distracted"));

    // Assert
    expect(result.residuals).toContainEqual({
      tick: 200,
      from: 1,
      to: 2,
      name: "shipAttackerDistracted",
    });
  });
});

describe("the residual list (D-16, D-21)", () => {
  it("should pin only the kinds D-21 names", () => {
    // Act
    const kinds = new Set(
      Object.values(RESIDUALS).flatMap((pins) => pins.map((p) => p.kind)),
    );

    // Assert
    for (const kind of kinds) expect(D21_RESIDUAL_KINDS).toContain(kind);
  });

  it("should classify every pinned residual as the oracle's own order shows it", () => {
    // Arrange
    const wrong = Object.entries(RESIDUALS).flatMap(([id, pins]) => {
      const fixture = loadAiFixture(id);

      // Act
      return pins.flatMap((pin, i) => {
        const nth = pins.slice(0, i).filter((p) => sameEvent(p, pin)).length;
        const kind = oracleKindOf(fixture, pin, nth);
        return kind === pin.kind
          ? []
          : [`${id} #${String(i)}: ${String(kind)}`];
      });
    });

    // Assert
    expect(wrong).toEqual([]);
  });
});

// Helpers

/** Replay a fixture whole with the escorts' tree, the inline depth given or the world's. */
function replay(fixture: AiFixture, inlineDepth?: number): TimelineResult {
  return replayTimeline(fixture, {
    treeOf: escortTreeOf,
    ...(inlineDepth === undefined ? {} : { inlineDepth }),
  });
}

/** The oracle's nested self-addressed events. */
function selfEventsOf(fixture: AiFixture): unknown[] {
  return fixture.trace.filter(
    (e) =>
      e.type === "event" &&
      e.depth >= 1 &&
      typeof e.from === "number" &&
      e.from === e.to,
  );
}

function sameEvent(a: Residual, b: Residual): boolean {
  return (
    a.tick === b.tick && a.from === b.from && a.to === b.to && a.name === b.name
  );
}

/**
 * The D-21 kind of the `nth` oracle event matching `pin`: `self-order` when
 * the sender's own nested self event follows it in the same think (Oolite
 * served the other ship first, Wegolite serves the sender inline first),
 * else `fifo`; null when the oracle has no such event.
 */
function oracleKindOf(
  fixture: AiFixture,
  pin: Residual,
  nth: number,
): D21ResidualKind | null {
  const thinks = oracleThinks(fixture);
  let tick = fixture.ticks.first;
  let seen = 0;
  for (let i = 0; i < fixture.trace.length; i += 1) {
    const e = fixture.trace[i];
    if (e === undefined) continue;
    if ("tick" in e) tick = e.tick;
    if (e.type !== "event" || e.depth < 1 || typeof e.from !== "number") {
      continue;
    }
    if (!sameEvent({ tick, from: e.from, to: e.to, name: e.name }, pin)) {
      continue;
    }
    if (seen < nth) {
      seen += 1;
      continue;
    }
    const think = thinks.find((t) => t.from <= i && i < t.to);
    const after = fixture.trace.slice(i + 1, think?.to ?? i + 1);
    return after.some(
      (x) =>
        x.type === "event" &&
        x.depth >= 1 &&
        x.from === pin.from &&
        x.to === pin.from,
    )
      ? "self-order"
      : "fifo";
  }
  return null;
}
