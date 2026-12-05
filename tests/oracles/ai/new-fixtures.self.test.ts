// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-test of the three pirate fixtures plan 23.1-02 records before the
 * pirate port (Pitfall 2: a reachable function no fixture evaluates replays
 * vacuously). Each fixture must evaluate the functions the later plans port
 * (23.1-08 PatrolIsOver, 23.1-09 InCombatWithHostiles, 23.1-11
 * AcquireHostileCombatTarget and ForgetCargoDemand, 23.1-14
 * JoinTargetGroup) with the result named here. Every value is read from the
 * recorded trace and facts, recorded by `tools/ai-harness/ai-record.ts` from
 * Oolite's scripts at pin 7437f22; nothing here reads Wegolite code.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  AiFixtureSchema,
  type AiFixture,
  type ShipFacts,
  type TraceEntry,
} from "./schema.js";

const NEW_PIRATE_FIXTURES = [
  "pirate/fighter-join-target-group",
  "pirate/repel-hostiles-after-demand",
  "pirate/interceptor-patrol-over",
] as const;

const TICKS_PER_SECOND = 120;

describe("the new pirate fixtures (plan 23.1-02)", () => {
  it.each(NEW_PIRATE_FIXTURES)(
    "should record %s with no cargo pod present",
    (id) => {
      // Arrange
      const fixture = load(id);

      // Act
      const pods = fixture.facts.ships.filter(
        (s) => s.scanClass === "CLASS_CARGO" || s.primaryRole === "cargopod",
      );

      // Assert
      expect(fixture.scenario.id).toBe(id);
      expect(fixture.inventory.missing).toEqual([]);
      expect(pods).toEqual([]);
    },
  );
});

describe("pirate/fighter-join-target-group", () => {
  const fixture = load("pirate/fighter-join-target-group");

  it("should find the pirate leader on the scanner of a fighter with no mothership", () => {
    // Act
    const hasMothership = results(fixture, 1, "conditionHasMothership");
    const leader = results(fixture, 1, "conditionScannerContainsPirateLeader");

    // Assert: the first think has no mothership (null: no group) and a leader.
    expect(hasMothership[0]).toBeNull();
    expect(leader[0]).toBe(true);
  });

  it("should join the leader's group through behaviourJoinTargetGroup", () => {
    // Arrange
    const freighter = facts(fixture, 2);

    // Act
    const join = evals(fixture, 1, "behaviourJoinTargetGroup")[0];

    // Assert
    expect(walks(fixture, 1)[0]?.behaviour).toBe("behaviourJoinTargetGroup");
    expect(join?.calls).toContainEqual(
      expect.objectContaining({
        member: "addShip",
        on: `group:${String(freighter.group)}`,
        args: [{ ref: "#1" }],
      }),
    );
    expect(join?.sets).toContainEqual({
      member: "group",
      ship: 1,
      value: { ref: `group:${String(freighter.group)}` },
    });
  });

  it("should think again 10 s after the join, now with a mothership", () => {
    // Arrange
    const [joined, next] = walks(fixture, 1);

    // Act
    const gap = (next?.tick ?? 0) - (joined?.tick ?? 0);

    // Assert: the entry's reconsider of 10 s (strict wake: one tick past).
    expect(gap).toBe(10 * TICKS_PER_SECOND + 1);
    expect(results(fixture, 1, "conditionHasMothership")[1]).toBe(true);
  });
});

describe("pirate/repel-hostiles-after-demand", () => {
  const fixture = load("pirate/repel-hostiles-after-demand");
  const leader = 1;

  it("should record the demand with the leader, then forget it", () => {
    // Act
    const demanded = fixture.trace.filter(
      (e) =>
        e.type === "intership" &&
        e.ship === leader &&
        e.key === "cargodemanded",
    );

    // Assert: written while robbing, deleted by configurationForgetCargoDemand.
    expect(demanded.map((e) => "value" in e)).toEqual([true, false]);
    expect(
      evals(fixture, leader, "configurationForgetCargoDemand").length,
    ).toBeGreaterThan(0);
  });

  it("should find the cargo demands met once the demand is forgotten", () => {
    // Act
    const met = results(fixture, leader, "conditionCargoDemandsMet");

    // Assert
    expect(met.slice(0, 2)).toEqual([false, false]);
    expect(met).toContain(true);
  });

  it("should find hostiles in combat while removing a passive defense target mid-loop", () => {
    // Arrange
    const passive = 7;

    // Act
    const first = evals(fixture, leader, "conditionInCombatWithHostiles")[0];

    // Assert
    expect(first?.result).toBe(true);
    expect(first?.calls).toEqual([
      {
        args: [{ ref: `#${String(passive)}` }],
        member: "removeDefenseTarget",
        ship: leader,
      },
    ]);
    expect(facts(fixture, passive).hasHostileTarget).toBe(false);
  });

  it("should give the leader dts[0], out of scanner range, while a later aggressive defense target passed the test", () => {
    // Arrange: the defense targets set at the change, all from the facts.
    const change = fixture.changes.find(
      (c) => c.ship === leader && c.defenseTargets !== undefined,
    );
    const [first, second] = change?.defenseTargets ?? [];
    const self = facts(fixture, leader);
    const range = (id: number | undefined) =>
      distance(positionAt(fixture, leader), positionAt(fixture, id ?? 0));

    // Act
    const acquire = evals(
      fixture,
      leader,
      "configurationAcquireHostileCombatTarget",
    )[0];

    // Assert: two aggressive defense targets, the first out of range.
    expect(facts(fixture, first ?? 0).hasHostileTarget).toBe(true);
    expect(facts(fixture, second ?? 0).hasHostileTarget).toBe(true);
    expect(range(first)).toBeGreaterThan(self.scannerRange);
    expect(range(second)).toBeLessThan(self.scannerRange);
    // The current target (the robbed trader) is removed before the loop,
    // then Oolite assigns dts[0], not the dts[i] that passed.
    expect(acquire?.calls).toEqual([
      { args: [{ ref: "#4" }], member: "removeDefenseTarget", ship: leader },
    ]);
    const targets = acquire?.sets.filter((s) => s.member === "target");
    expect(targets).toEqual([
      { member: "target", ship: leader, value: null },
      { member: "target", ship: leader, value: { ref: `#${String(first)}` } },
    ]);
  });
});

describe("pirate/interceptor-patrol-over", () => {
  const fixture = load("pirate/interceptor-patrol-over");

  it.each([
    [1, 25000, 1, true],
    [2, 210000, 0, true],
    [3, 15000, 1, false],
  ] as const)(
    "should evaluate conditionPatrolIsOver for interceptor #%i (%i m travelled, damage %i) as %s",
    (ship, travelled, damage, over) => {
      // Arrange
      const interceptor = facts(fixture, ship);

      // Act
      const patrolIsOver = results(fixture, ship, "conditionPatrolIsOver");

      // Assert
      expect(interceptor.distanceTravelled).toBe(travelled);
      expect(interceptor.engine.damageAssessment).toBe(damage);
      expect(patrolIsOver[0]).toBe(over);
    },
  );
});

// Helpers

type EvalEntry = Extract<TraceEntry, { type: "eval" }>;
type WalkEntry = Extract<TraceEntry, { type: "walk" }>;

function load(id: string): AiFixture {
  const path = fileURLToPath(new URL(`./fixtures/${id}.json`, import.meta.url));
  return AiFixtureSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

function evals(fixture: AiFixture, ship: number, fn: string): EvalEntry[] {
  return fixture.trace.filter(
    (e): e is EvalEntry => e.type === "eval" && e.ship === ship && e.fn === fn,
  );
}

function results(fixture: AiFixture, ship: number, fn: string): unknown[] {
  return evals(fixture, ship, fn).map((e) => e.result);
}

function walks(fixture: AiFixture, ship: number): WalkEntry[] {
  return fixture.trace.filter(
    (e): e is WalkEntry => e.type === "walk" && e.ship === ship,
  );
}

function facts(fixture: AiFixture, id: number): ShipFacts {
  const ship = fixture.facts.ships.find((s) => s.id === id);
  if (ship === undefined)
    throw new Error(`no ship #${String(id)} in the facts`);
  return ship;
}

/** The ship's position after the scenario's last position change. */
function positionAt(
  fixture: AiFixture,
  id: number,
): readonly [number, number, number] {
  const moved = fixture.changes.filter(
    (c) => c.ship === id && c.position !== undefined,
  );
  return moved.at(-1)?.position ?? facts(fixture, id).position;
}

function distance(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
