// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Self-test of the fixtures that a plan records before the port they are for
 * (Pitfall 2: a reachable function no fixture evaluates replays vacuously):
 * the three pirate fixtures of plan 23.1-02, the law fixtures of plan 25-04 and
 * the station fixtures of plan 25-06.
 * Each fixture must evaluate the functions the later plans port (for the
 * pirates 23.1-08 PatrolIsOver, 23.1-09 InCombatWithHostiles, 23.1-11
 * AcquireHostileCombatTarget and ForgetCargoDemand, 23.1-14 JoinTargetGroup;
 * for the law roles 25-07, 25-09 and 25-10; for the station 25-13) with the
 * result named here, and reach the branch its scenario was written for. Every value is read from the
 * recorded trace and facts, recorded by `tools/ai-harness/ai-record.ts` from
 * Oolite's scripts at pin 7437f22; nothing here reads Wegolite code.
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  AI_LAW_ROLES,
  AI_LIBRARY_FILE,
  AiFixtureSchema,
  AiManifestSchema,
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

describe("the police fixtures (plan 25-04): an offence near a patrol", () => {
  it("police/offence-player marks the clean player with 7, takes it as a defence target and announces it at priority 4", () => {
    const fixture = load("police/offence-player");
    expect(facts(fixture, 3).bounty).toBe(0);
    expect(fixture.facts.player.ship).toBe(3);
    expect(marks(fixture)).toEqual([[3, 7, "seen by police"]]);
    expect(offenceCalls(fixture)).toEqual([
      ["commsMessage", "addDefenseTarget"],
    ]);
    expect(comms(fixture, 1, "oolite_offenceDetected")).toEqual([[4, true]]);
    expect(lastWalk(fixture, 1).behaviour).toBe(
      "behaviourDestroyCurrentTarget",
    );
  });

  it("police/offence-npc marks the pirate only for the offence on the scanner, and the mark turns a fine into an attack", () => {
    const fixture = load("police/offence-npc");
    // Beyond the scanner, by a police ship, against the patrol: no reaction.
    expect(offenceCalls(fixture)).toEqual([[], [], [], ["addDefenseTarget"]]);
    expect(marks(fixture)).toEqual([[3, 32 | 7, "seen by police"]]);
    expect(
      distance(facts(fixture, 1).position, facts(fixture, 4).position),
    ).toBeGreaterThan(facts(fixture, 1).scannerRange);
    expect(
      walks(fixture, 1)
        .map((w) => w.behaviour)
        .slice(0, 2),
    ).toEqual([
      "behaviourFineCurrentTarget",
      "behaviourCommenceAttackOnCurrentTarget",
    ]);
  });

  it("police/offence-swapped marks the victim only when the roles ask for it and it fights", () => {
    const fixture = load("police/offence-swapped");
    const events = evals(
      fixture,
      1,
      "responseComponent_standard_offenceCommittedNearby",
    ).map((e) => e.args);
    expect(events).toEqual([
      [{ ref: "#2" }, { ref: "#3" }],
      [{ ref: "#4" }, { ref: "#5" }],
      [{ ref: "#6" }, { ref: "#7" }],
    ]);
    expect([3, 5, 7].map((id) => facts(fixture, id).hasHostileTarget)).toEqual([
      true,
      false,
      true,
    ]);
    expect(marks(fixture).map(([ship]) => ship)).toEqual([3, 4, 7]);
  });

  it("police/offence-npc-friendly-fire forgives a clean ship that aims at a pirate, and not an offender", () => {
    const fixture = load("police/offence-npc-friendly-fire");
    const [forgiven, seen] = evals(
      fixture,
      1,
      "responseComponent_standard_offenceCommittedNearby",
    );
    expect(forgiven?.calls).toEqual([
      { args: [{ ref: "#4" }], member: "addDefenseTarget", ship: 1 },
    ]);
    expect(seen?.calls.map((c) => c.member)).toEqual([
      "setBounty",
      "addDefenseTarget",
    ]);
    expect(marks(fixture)).toEqual([[2, 4 | 7, "seen by police"]]);
  });

  it("police/offence-player-friendly-fire draws at :998 on both sides, and the forgotten assist costs the player its mark", () => {
    const fixture = load("police/offence-player-friendly-fire");
    expect(draws(fixture, 1, "998:12")).toEqual([0.75, 0.25]);
    expect(comms(fixture, 1, "oolite_friendlyFire")).toHaveLength(2);
    expect(marks(fixture)).toEqual([[3, 7, "seen by police"]]);
  });

  it("police/offence-comms-priority announces attackers with the bounties 0, 7 and 8 at priority 4 (`bounty & 7 != 7` is never true)", () => {
    const fixture = load("police/offence-comms-priority");
    expect([3, 4, 5].map((id) => facts(fixture, id).bounty)).toEqual([0, 7, 8]);
    expect(
      comms(fixture, 1, "oolite_offenceDetected").map(([priority]) => priority),
    ).toEqual([4, 4, 4]);
    expect(marks(fixture).map(([ship, value]) => [ship, value])).toEqual([
      [3, 7],
      [4, 7],
      [5, 15],
    ]);
  });
});

describe("the police fixtures (plan 25-04): offenders on the scanner", () => {
  it("police/fine-offenders marks the player and the trader once each, with the lights off", () => {
    const fixture = load("police/fine-offenders");
    expect(
      results(fixture, 1, "conditionScannerContainsFineableOffender"),
    ).toEqual([true, true, false]);
    expect(targets(fixture, 1)).toEqual(["#3", "#2"]);
    expect(
      evals(fixture, 1, "behaviourFineCurrentTarget").map((e) =>
        e.calls.find((c) => c.member === "markTargetForFines"),
      ),
    ).toEqual([
      expect.objectContaining({ returned: true }),
      expect.objectContaining({ returned: true }),
    ]);
    expect(lights(fixture, 1).at(-1)).toBe(false);
  });

  it("police/fugitive attacks the bounty of 51 and not the one of 50, and keeps its target without a draw", () => {
    const fixture = load("police/fugitive");
    expect([2, 3].map((id) => facts(fixture, id).bounty)).toEqual([51, 50]);
    const found = evals(fixture, 1, "conditionScannerContainsFugitive");
    expect(found.map((e) => [e.result, e.draws.length])).toEqual([
      [true, 1],
      [true, 0],
    ]);
    expect(targets(fixture, 1)).toEqual(["#2", "#2"]);
    expect(lastWalk(fixture, 1).behaviour).toBe(
      "behaviourCommenceAttackOnCurrentTarget",
    );
    expect(comms(fixture, 1, "oolite_beginningFight")).toHaveLength(2);
  });

  it.each([
    [
      "police/serious-offender-corporate",
      7,
      true,
      "behaviourCommenceAttackOnCurrentTarget",
    ],
    ["police/serious-offender-anarchy", 0, false, "behaviourFineCurrentTarget"],
  ] as const)(
    "%s (government %i): a bounty of 20 is a serious offence: %s",
    (id, government, serious, behaviour) => {
      const fixture = load(id);
      expect(fixture.facts.system.government).toBe(government);
      expect(facts(fixture, 2).bounty).toBe(20);
      expect(
        results(fixture, 1, "conditionScannerContainsSeriousOffender"),
      ).toEqual([serious]);
      expect(lastWalk(fixture, 1).behaviour).toBe(behaviour);
    },
  );

  it("police/equal-offenders takes either of two equal offenders, by the offset the draw gives", () => {
    const fixture = load("police/equal-offenders");
    const at = (id: number) => facts(fixture, id).position;
    expect(facts(fixture, 3).bounty).toBe(facts(fixture, 4).bounty);
    for (const patrol of [1, 2]) {
      expect(distance(at(patrol), at(3))).toBe(distance(at(patrol), at(4)));
    }
    expect(scans(fixture, 1)).toEqual([["#3", "#2", "#4"]]);
    expect(scans(fixture, 2)).toEqual([["#3", "#1", "#4"]]);
    expect([targets(fixture, 1), targets(fixture, 2)]).toEqual([
      ["#3"],
      ["#4"],
    ]);
  });

  it("police/suspicious-ship follows a clean ship with a pirate's role on one side of the coin only", () => {
    const fixture = load("police/suspicious-ship");
    expect(facts(fixture, 3).bounty).toBe(0);
    expect(draws(fixture, 1, "2564:15")).toEqual([0.25]);
    expect(draws(fixture, 2, "2564:15")).toEqual([0.5]);
    expect(
      results(fixture, 1, "conditionScannerContainsSuspiciousShip"),
    ).toEqual([true]);
    expect(
      evals(fixture, 1, "configurationSetDestinationToScannedTarget")[0]?.sets,
    ).toContainEqual({
      member: "destination",
      ship: 1,
      value: { v: facts(fixture, 3).position },
    });
    expect(evals(fixture, 2, "conditionScannerContainsSuspiciousShip")).toEqual(
      [],
    );
  });

  it("police/empty-scanner draws for each scan of nothing and patrols", () => {
    const fixture = load("police/empty-scanner");
    expect(scans(fixture, 1)).toEqual([[]]);
    expect(draws(fixture, 1, "705:31")).toHaveLength(4);
    for (const fn of [
      "conditionScannerContainsFugitive",
      "conditionScannerContainsSeriousOffender",
      "conditionScannerContainsFineableOffender",
      "conditionScannerContainsSuspiciousShip",
    ]) {
      expect(results(fixture, 1, fn)).toEqual([false]);
    }
    expect(evals(fixture, 1, "configurationSetWaypoint")).toHaveLength(1);
  });

  it("police/lights turns the lights off for a fine and leaves them on in a fight", () => {
    const fixture = load("police/lights");
    const [fine, fight] = walks(fixture, 1);
    expect(fine?.behaviour).toBe("behaviourFineCurrentTarget");
    expect(fight?.behaviour).toBe("behaviourDestroyCurrentTarget");
    // Each think turns them on first; the fine is behind the second write.
    expect(lights(fixture, 1).slice(0, 3)).toEqual([true, false, true]);
    expect(evals(fixture, 1, "configurationLightsOff")).toHaveLength(1);
    expect(lights(fixture, 1).at(-1)).toBe(true);
  });
});

describe("the police fixtures (plan 25-04): calls for help, attacks and helpers", () => {
  it("police/distress-near writes 8 to the aggressor on the scanner and attacks it; a call against police is ignored", () => {
    const fixture = load("police/distress-near");
    expect(sets(fixture, "bounty")).toEqual([[3, 8]]);
    expect(marks(fixture)).toEqual([]);
    expect(
      results(fixture, 1, "conditionHasReceivedDistressCall").slice(0, 2),
    ).toEqual([false, true]);
    expect(targets(fixture, 1)).toEqual(["#3"]);
    expect(comms(fixture, 1, "oolite_distressResponseAggressor")).toEqual([
      [2, true],
    ]);
  });

  it("police/distress-far marks nobody, flies to the caller and forgets the call after 30 s", () => {
    const fixture = load("police/distress-far");
    expect(sets(fixture, "bounty")).toEqual([]);
    expect(results(fixture, 1, "conditionHasReceivedDistressCall")).toEqual([
      false,
      true,
      true,
      false,
    ]);
    const [respond] = evals(fixture, 1, "behaviourRespondToDistressCall");
    expect(respond?.sets).toContainEqual({
      member: "destination",
      ship: 1,
      value: { v: facts(fixture, 2).position },
    });
    expect(respond?.sets).toContainEqual({
      member: "desiredSpeed",
      ship: 1,
      value: 7 * facts(fixture, 1).maxSpeed,
    });
    expect(comms(fixture, 1, "oolite_distressResponseSender")).toHaveLength(2);
  });

  it("police/distress-swapped attacks the caller, the worse offender of the two", () => {
    const fixture = load("police/distress-swapped");
    expect(facts(fixture, 2).bounty).toBe(30);
    expect(sets(fixture, "bounty")).toEqual([[3, 8]]);
    expect(
      evals(fixture, 1, "behaviourRespondToDistressCall")[0]?.sets,
    ).toContainEqual({ member: "target", ship: 1, value: { ref: "#2" } });
  });

  it("police/attacked marks whoever aims at the patrol with 15", () => {
    expect(marks(load("police/attacked"))).toEqual([
      [2, 15, "attacked police"],
      [3, 64 | 15, "attacked police"],
    ]);
  });

  it("police/assisted takes a fifth off each new helper's bounty, the clean and the police excepted", () => {
    const fixture = load("police/assisted");
    expect(
      evals(
        fixture,
        1,
        "responseComponent_standard_shipAttackerDistracted",
      ).map((e) => e.args[0]),
    ).toEqual([2, 2, 3, 3, 4, 5, 2].map((id) => ({ ref: `#${String(id)}` })));
    // The last one starts from 6, the nearest integer to 5.6 (plan 25-02).
    expect(marks(fixture)).toEqual([
      [2, (7 * 4) / 5, "assisting police"],
      [3, (64 * 4) / 5, "assisting police"],
      [2, (6 * 4) / 5, "assisting police"],
    ]);
  });

  it("police/losing-combat flees below a quarter of its energy", () => {
    const fixture = load("police/losing-combat");
    expect(results(fixture, 1, "conditionLosingCombat")).toEqual([true]);
    expect(lastWalk(fixture, 1).behaviour).toBe("behaviourFleeCombat");
  });
});

describe("the police fixtures (plan 25-04): patrols and their groups", () => {
  it("police/station-patrol flies around the station that leads its group, reports in and returns to base", () => {
    const fixture = load("police/station-patrol");
    // The station is the leader and the first ship (StationEntity.m:649-651).
    expect(fixture.facts.groups).toEqual([
      expect.objectContaining({ leader: 100, ships: [100, 1] }),
    ]);
    // It copies the station's player role: no draw at :1200.
    expect(draws(fixture, 1, "1200:46")).toEqual([]);
    expect(
      new Set(results(fixture, 1, "conditionGroupLeaderIsStation")),
    ).toEqual(new Set([true]));
    expect(waypoints(fixture, 1)).toEqual([
      [0, 0, 25000],
      [0, -25000, 0],
    ]);
    expect(
      fixture.trace.filter(
        (e) => e.type === "call" && e.member === "patrolReportIn",
      ),
    ).toHaveLength(2);
    expect(results(fixture, 1, "conditionPatrolIsOver").at(-1)).toBe(true);
    expect(lastWalk(fixture, 1).behaviour).toBe("behaviourDockWithStation");
  });

  it("police/station-patrol-separated lets a patrol go twice the scanner range from its station", () => {
    const fixture = load("police/station-patrol-separated");
    expect(
      [1, 2].map((id) => results(fixture, id, "conditionGroupIsSeparated")),
    ).toEqual([[false], [true]]);
    expect(
      evals(fixture, 2, "configurationSetDestinationToGroupLeader"),
    ).toHaveLength(1);
  });

  it("police/witchpoint-patrol flies its four points in a ring, and beyond its distance to the main station", () => {
    const fixture = load("police/witchpoint-patrol");
    // A generator is no recorded function: configurationSetWaypoint calls the
    // one the script installed for this primary role, and records its points.
    expect(facts(fixture, 1).primaryRole).toBe("police-witchpoint-patrol");
    expect(evals(fixture, 1, "configurationSetWaypoint")).toHaveLength(6);
    expect(waypoints(fixture, 1)).toEqual([
      [15000, 0, 5000],
      [0, 15000, -5000],
      [-15000, 0, 5000],
      [0, -15000, -5000],
      [15000, 0, 5000],
      [0, 0, 300000],
    ]);
  });

  it("police/patrol-over returns to base near the planet and goes on elsewhere", () => {
    const fixture = load("police/patrol-over");
    expect(results(fixture, 1, "conditionMainPlanetNearby")[0]).toBe(true);
    expect(results(fixture, 2, "conditionMainPlanetNearby")[0]).toBe(false);
    expect(
      evals(fixture, 1, "configurationSelectRandomTradeStation"),
    ).toHaveLength(1);
    expect(evals(fixture, 2, "configurationSetWaypoint")).toHaveLength(1);
  });

  it("police/lost-leader appoints the ship with a witchspace drive and writes the leader's role", () => {
    const fixture = load("police/lost-leader");
    const appoint = evals(fixture, 2, "configurationAppointGroupLeader")[0];
    expect(appoint?.sets.map((s) => [s.member, s.ship, s.value])).toEqual([
      ["leader", 2, { ref: "#3" }],
      ["leader", 2, { ref: "#2" }],
      ["primaryRole", 2, "police"],
    ]);
    // The role lets it take the other one.
    expect(offers(fixture)).toEqual([[3, { ref: "#2" }, true]]);
  });

  it("police/lost-escort-leader makes a wingman the leader and gives it the leader's role", () => {
    const fixture = load("police/lost-escort-leader");
    expect(sets(fixture, "primaryRole")).toEqual([
      [2, "wingman"],
      [3, "wingman"],
      [3, "police"],
      [2, "wingman"],
    ]);
    expect(offers(fixture).at(-1)).toEqual([2, { ref: "#3" }, true]);
  });

  it("police/wingman-accepted offers once, as a wingman, and escorts", () => {
    const fixture = load("police/wingman-accepted");
    expect(facts(fixture, 1).maxEscorts).toBe(0);
    expect(evals(fixture, 2, "configurationEscortGroupLeader")).toHaveLength(2);
    expect(offers(fixture)).toEqual([[2, { ref: "#1" }, true]]);
    expect(sets(fixture, "primaryRole")).toEqual([[2, "wingman"]]);
    expect(results(fixture, 2, "conditionIsEscorting")).toEqual([true, true]);
    expect(lastWalk(fixture, 2).behaviour).toBe("behaviourEscortMothership");
  });

  it("police/wingman-refused takes its old role back and follows", () => {
    const fixture = load("police/wingman-refused");
    expect(offers(fixture)).toEqual([[2, { ref: "#1" }, false]]);
    expect(sets(fixture, "primaryRole")).toEqual([
      [2, "wingman"],
      [2, "police-witchpoint-patrol"],
    ]);
    expect(results(fixture, 2, "conditionIsEscorting")).toEqual([false]);
    expect(lastWalk(fixture, 2).behaviour).toBe("behaviourFollowGroupLeader");
  });

  it("police/group-separated sends a lost member to its leader before it offers itself", () => {
    const fixture = load("police/group-separated");
    expect(results(fixture, 2, "conditionGroupIsSeparated")).toEqual([true]);
    expect(offers(fixture)).toEqual([]);
    expect(
      evals(fixture, 2, "configurationSetDestinationToGroupLeader"),
    ).toHaveLength(1);
  });
});

describe("the hunter fixtures (plan 25-04)", () => {
  it("hunter/fugitive attacks whatever the odds", () => {
    const fixture = load("hunter/fugitive");
    expect(results(fixture, 1, "conditionScannerContainsFugitive")).toEqual([
      true,
      true,
    ]);
    expect(evals(fixture, 1, "conditionCombatOddsBad")).toEqual([]);
    expect(lastWalk(fixture, 1).behaviour).toBe(
      "behaviourCommenceAttackOnCurrentTarget",
    );
  });

  it.each([
    [
      "hunter/huntable-good-odds",
      false,
      "behaviourCommenceAttackOnCurrentTarget",
    ],
    ["hunter/huntable-bad-odds", true, "behaviourApproachDestination"],
  ] as const)(
    "%s takes the offender as its target; bad odds: %s",
    (id, bad, behaviour) => {
      const fixture = load(id);
      expect(
        results(fixture, 1, "conditionScannerContainsHuntableOffender"),
      ).toEqual([true]);
      expect(targets(fixture, 1)).toEqual(["#2"]);
      expect(results(fixture, 1, "conditionCombatOddsBad")).toEqual([bad]);
      expect(lastWalk(fixture, 1).behaviour).toBe(behaviour);
    },
  );

  it.each([
    ["hunter/bounty-at-half-threshold", 16, false],
    ["hunter/bounty-above-half-threshold", 17, true],
  ] as const)(
    "%s: a bounty of %i against half of 50 - 6 x 3 is huntable: %s (AI-04, strictly greater)",
    (id, bounty, huntable) => {
      const fixture = load(id);
      expect(fixture.facts.system.government).toBe(3);
      expect(facts(fixture, 2).bounty).toBe(bounty);
      expect(
        results(fixture, 1, "conditionScannerContainsHuntableOffender"),
      ).toEqual([huntable]);
      expect(targets(fixture, 1)).toEqual(huntable ? ["#2"] : []);
    },
  );

  it("hunter/distress answers the call and marks nobody", () => {
    const fixture = load("hunter/distress");
    expect(results(fixture, 1, "conditionHasReceivedDistressCall")).toContain(
      true,
    );
    expect(targets(fixture, 1)).toEqual(["#3"]);
    expect(sets(fixture, "bounty")).toEqual([]);
    expect(marks(fixture)).toEqual([]);
  });

  it("hunter/offence-ignored marks neither an offence beside it nor one against it", () => {
    const fixture = load("hunter/offence-ignored");
    expect(offenceCalls(fixture)).toEqual([[]]);
    expect(
      evals(fixture, 1, "responseComponent_standard_shipBeingAttacked"),
    ).toHaveLength(1);
    expect(marks(fixture)).toEqual([]);
  });

  it("hunter/lead-mission-lone takes a waypoint and flies on, or returns from a patrol that is over", () => {
    const fixture = load("hunter/lead-mission-lone");
    expect(fixture.facts.groups).toEqual([]);
    expect(results(fixture, 1, "conditionIsGroupLeader")).toEqual([true, true]);
    expect(results(fixture, 1, "conditionHasWaypoint")).toEqual([false, true]);
    expect(results(fixture, 2, "conditionPatrolIsOver")).toEqual([true]);
    expect(
      evals(fixture, 2, "configurationSetDestinationToSelectedStation"),
    ).toHaveLength(1);
  });

  it("hunter/lead-mission-leader patrols at the cruise speed of a group", () => {
    const fixture = load("hunter/lead-mission-leader");
    expect(results(fixture, 1, "conditionIsGroupLeader")).toEqual([true]);
    expect(evals(fixture, 1, "configurationSetWaypoint")).toHaveLength(1);
    expect(
      sets(fixture, "desiredSpeed").find(([ship]) => ship === 1)?.[1],
    ).toBe(facts(fixture, 1).maxSpeed * 0.8);
  });

  it("hunter/follower follows near its leader and returns to it from beyond the scanner", () => {
    const fixture = load("hunter/follower");
    expect(walks(fixture, 2).map((w) => w.behaviour)).toEqual([
      "behaviourFollowGroupLeader",
      "behaviourFollowGroupLeader",
    ]);
    expect(draws(fixture, 2, "3354:37")).toHaveLength(2);
    expect(results(fixture, 3, "conditionGroupIsSeparated")).toEqual([
      true,
      true,
    ]);
    expect(scans(fixture, 3)).toEqual([]);
  });

  it("hunter/lost-leader appoints a leader and writes no role", () => {
    const fixture = load("hunter/lost-leader");
    expect(sets(fixture, "leader")).toEqual([[2, { ref: "#3" }]]);
    expect(sets(fixture, "primaryRole")).toEqual([]);
  });

  it("hunter/salvage-after-kill collects the filled pod and passes over the empty one", () => {
    const fixture = load("hunter/salvage-after-kill");
    expect([3, 4].map((id) => facts(fixture, id).commodity)).toEqual([
      "food",
      null,
    ]);
    expect(
      evals(fixture, 1, "responseComponent_standard_shipKilledOther"),
    ).toHaveLength(1);
    expect(scans(fixture, 1).at(-1)).toEqual(["#4", "#3"]);
    expect(targets(fixture, 1)).toEqual(["#2", "#3"]);
    expect(lastWalk(fixture, 1).behaviour).toBe("behaviourCollectSalvage");
  });

  it("hunter/empty-scanner finds nothing to hunt and patrols", () => {
    const fixture = load("hunter/empty-scanner");
    expect(scans(fixture, 1)).toEqual([[]]);
    expect(draws(fixture, 1, "705:31")).toHaveLength(2);
    expect(evals(fixture, 1, "configurationSetWaypoint")).toHaveLength(1);
  });
});

describe("the defence-ship fixtures (plan 25-04)", () => {
  /** The ships whose full threat counts in the odds of #1. */
  const counted = (fixture: AiFixture): number[] =>
    fixture.trace.flatMap((e) =>
      e.type === "call" && e.member === "threatAssessment" ? [e.ship] : [],
    );

  it("defence/repel counts the station near the target in the odds and fights on", () => {
    const fixture = load("defence/repel");
    expect(distance([0, 0, 0], facts(fixture, 2).position)).toBeLessThan(
      facts(fixture, 1).scannerRange,
    );
    expect(counted(fixture)).toEqual([1, 100, 2]);
    expect(results(fixture, 1, "conditionCombatOddsTerrible")[0]).toBe(false);
    expect(lastWalk(fixture, 1).behaviour).toBe("behaviourRepelCurrentTarget");
  });

  it("defence/repel-without-station does not count a station 60 km away and flees", () => {
    const fixture = load("defence/repel-without-station");
    expect(counted(fixture)).toEqual([1, 2]);
    expect(results(fixture, 1, "conditionCombatOddsTerrible")[0]).toBe(true);
    expect(lastWalk(fixture, 1).behaviour).toBe("behaviourFleeCombat");
  });

  it.each([
    ["defence/mothership-attacking", true, "behaviourRepelCurrentTarget"],
    ["defence/mothership-attacking-fleeing", false, "behaviourDockWithStation"],
  ] as const)(
    "%s: the station that leads the group attacks a hostile target: %s",
    (id, attacking, behaviour) => {
      const fixture = load(id);
      const [station] = fixture.facts.stations;
      expect(station).toMatchObject({ target: 2, hasHostileTarget: true });
      expect(fixture.facts.groups[0]).toMatchObject({
        leader: 100,
        ships: [100, 1],
      });
      expect(
        results(fixture, 1, "conditionMothershipIsAttackingHostileTarget"),
      ).toEqual([attacking]);
      expect(lastWalk(fixture, 1).behaviour).toBe(behaviour);
    },
  );

  it("defence/attacked marks offenders as the police do", () => {
    expect(marks(load("defence/attacked"))).toEqual([
      [2, 7, "seen by police"],
      [2, 15, "attacked police"],
    ]);
  });

  it("defence/home-dock docks at the station that owns it", () => {
    const fixture = load("defence/home-dock");
    expect(facts(fixture, 1).owner).toBe(100);
    expect(results(fixture, 1, "conditionHomeStationNearby")).toEqual([true]);
    expect(
      evals(fixture, 1, "configurationSetHomeStationForDocking"),
    ).toHaveLength(1);
    expect(lastWalk(fixture, 1).behaviour).toBe("behaviourDockWithStation");
  });

  it("defence/home-approach finds its home station through the group and flies to it", () => {
    const fixture = load("defence/home-approach");
    expect(facts(fixture, 1).owner).toBeNull();
    expect(results(fixture, 1, "conditionHomeStationNearby")).toEqual([false]);
    expect(results(fixture, 1, "conditionHomeStationExists")).toEqual([true]);
    expect(
      evals(fixture, 1, "configurationSetDestinationToHomeStation")[0]?.sets,
    ).toContainEqual({ member: "desiredRange", ship: 1, value: 15000 });
  });

  it("defence/no-home-station falls back to any friendly station, near or far", () => {
    const fixture = load("defence/no-home-station");
    for (const id of [1, 2]) {
      expect(results(fixture, id, "conditionHomeStationExists")).toEqual([
        false,
      ]);
    }
    expect(lastWalk(fixture, 1).behaviour).toBe("behaviourDockWithStation");
    expect(lastWalk(fixture, 2).behaviour).toBe("behaviourApproachDestination");
  });
});

const PATROL = "behaviourStationLaunchPatrol";
const FIGHT = "behaviourStationLaunchDefenseShips";
const ANSWER_CALL = "behaviourStationRespondToDistressCall";
/** The draws of the station's attacked handler: an accident, a target switch. */
const ACCIDENT_DRAW = "5844:13";
const SWITCH_DRAW = "5887:13";

describe("the station fixtures (plan 25-06): an offence near the station", () => {
  it("station/offence-player marks the clean player with 7, goes from green to red and launches a defence ship at the next evaluation", () => {
    const fixture = load("station/offence-player");
    expect(facts(fixture, 3).bounty).toBe(0);
    expect(marks(fixture)).toEqual([[3, 7, "seen by police"]]);
    expect(states(fixture)).toEqual([
      [0, 1, null, []],
      [61, 1, null, []],
      [120, 3, 3, [3]],
      [193, 3, 3, [3]],
      [794, 3, 3, [3]],
    ]);
    expect(stationCalls(fixture, /AlertLevel$|^launch/)).toEqual([
      [61, "launchPatrol"],
      [120, "increaseAlertLevel"],
      [120, "increaseAlertLevel"],
      [193, "launchDefenseShip"],
      [794, "launchDefenseShip"],
    ]);
  });

  it("station/offence-at-red marks the second offender and keeps the target", () => {
    const fixture = load("station/offence-at-red");
    expect(marks(fixture)).toEqual([[4, 23, "seen by police"]]);
    expect(stateAt(fixture, 120)).toEqual([120, 3, 3, [3, 4]]);
    expect(wakeTicks(fixture)).toEqual([61, 193]);
  });

  it("station/offence-beyond-scanner is ignored", () => {
    const fixture = load("station/offence-beyond-scanner");
    expect(distance([0, 0, 0], facts(fixture, 3).position)).toBeGreaterThan(
      25600,
    );
    expectIgnored(fixture);
  });

  it("station/offence-swapped marks the fighting pirate that was hit, not the trader", () => {
    const fixture = load("station/offence-swapped");
    expect(marks(fixture)).toEqual([[3, 7, "seen by police"]]);
    expect(stateAt(fixture, 120)).toEqual([120, 3, 3, [3]]);
  });

  it("station/offence-npc-friendly-fire takes the pirate as a defence target, marks nobody and stays calm", () => {
    const fixture = load("station/offence-npc-friendly-fire");
    expect(marks(fixture)).toEqual([]);
    expect(stateAt(fixture, 120)).toEqual([120, 1, null, [3]]);
    expect(wakeTicks(fixture)).toEqual([61]);
  });

  it("station/offence-by-police marks a police ship as any other", () => {
    const fixture = load("station/offence-by-police");
    expect(facts(fixture, 3).scanClass).toBe("CLASS_POLICE");
    expect(marks(fixture)).toEqual([[3, 7, "seen by police"]]);
    expect(stateAt(fixture, 120)).toEqual([120, 3, 3, [3]]);
  });
});

describe("the station fixtures (plan 25-06): a hit on the station", () => {
  it("station/attacked-by-player goes from green to red, takes the player and reconsiders", () => {
    const fixture = load("station/attacked-by-player");
    expect(states(fixture)).toEqual([
      [0, 1, null, []],
      [61, 1, null, []],
      [120, 3, 3, [3]],
      [193, 3, 3, [3]],
    ]);
    expect(stationWalks(fixture)).toEqual([PATROL, FIGHT]);
  });

  it("station/attacked-again changes nothing for a known attacker that is the target", () => {
    const fixture = load("station/attacked-again");
    expect(
      evals(fixture, 100, "responseComponent_station_shipBeingAttacked"),
    ).toHaveLength(2);
    expect(stateAt(fixture, 150)).toEqual([150, 3, 3, [3]]);
    expect(wakeTicks(fixture)).toEqual([61]);
    expect(draws(fixture, 100, SWITCH_DRAW)).toEqual([]);
  });

  it("station/attacked-accident-ignored draws above 0.1 and ignores the hit", () => {
    const fixture = load("station/attacked-accident-ignored");
    expect(draws(fixture, 100, ACCIDENT_DRAW)).toEqual([0.11]);
    expectIgnored(fixture);
  });

  it("station/attacked-accident-taken draws below 0.1 and attacks the trader", () => {
    const fixture = load("station/attacked-accident-taken");
    expect(draws(fixture, 100, ACCIDENT_DRAW)).toEqual([0.09]);
    expect(stateAt(fixture, 120)).toEqual([120, 3, 2, [2]]);
  });

  it("station/attacked-by-ally ignores a police ship's stray shot before the draw", () => {
    const fixture = load("station/attacked-by-ally");
    expect(draws(fixture, 100, ACCIDENT_DRAW)).toEqual([]);
    expect(comms(fixture, 100, "oolite_friendlyFire")).toEqual([[4, false]]);
    expectIgnored(fixture);
  });

  it.each([
    ["station/switch-kept", [0.21], 3],
    ["station/switch-taken", [0.19], 4],
    ["station/switch-fleeing", [], 4],
  ] as const)(
    "%s at red draws %j at :5887 and is left with the target #%i",
    (id, values, target) => {
      const fixture = load(id);
      expect(draws(fixture, 100, SWITCH_DRAW)).toEqual(values);
      expect(stateAt(fixture, 61)).toEqual([61, 3, 3, [3]]);
      expect(stateAt(fixture, 120)).toEqual([120, 3, target, [3, 4]]);
    },
  );

  it("station/attacked-player-unaimed does not take the clean player's hit at yellow for friendly fire", () => {
    const fixture = load("station/attacked-player-unaimed");
    expect(facts(fixture, 3)).toMatchObject({ bounty: 0, target: null });
    expect(stateAt(fixture, 61)).toEqual([61, 2, null, []]);
    expect(stateAt(fixture, 120)).toEqual([120, 3, 3, [3]]);
    expect(comms(fixture, 100, "oolite_friendlyFire")).toEqual([]);
  });
});

describe("the station fixtures (plan 25-06): green with an old target", () => {
  it.each([
    ["station/old-target-offence", [], 4],
    ["station/old-target-hit-kept", [0.21], 3],
    ["station/old-target-hit-switched", [0.19], 4],
  ] as const)(
    "%s stops at yellow, draws %j at :5887 and is left with the target #%i",
    (id, values, target) => {
      const fixture = load(id);
      expect(draws(fixture, 100, SWITCH_DRAW)).toEqual(values);
      expect(states(fixture)).toEqual([
        [0, 1, 3, [3]],
        [61, 1, 3, [3]],
        [120, 2, target, [3, 4]],
        [193, 1, target, [3, 4]],
      ]);
      // Two steps asked for, one taken.
      expect(
        stationCalls(fixture, /^increaseAlertLevel$/).map(([tick]) => tick),
      ).toEqual([120, 120]);
      expect(stationWalks(fixture)).toEqual([PATROL, PATROL]);
    },
  );
});

describe("the station fixtures (plan 25-06): calls for help", () => {
  it("station/distress stays yellow, launches twice in 20 s and is green at 40 s with the target still set", () => {
    const fixture = load("station/distress");
    expect(marks(fixture)).toEqual([[3, 28, "attacked innocent"]]);
    expect(states(fixture)).toEqual([
      [0, 1, null, []],
      [61, 1, null, []],
      [120, 1, null, []],
      [193, 2, 3, [3]],
      [2594, 2, 3, [3]],
      [4995, 1, 3, [3]],
    ]);
    expect(stationCalls(fixture, /^launchDefenseShip$/)).toEqual([
      [193, "launchDefenseShip"],
      [2594, "launchDefenseShip"],
    ]);
    expect(stationWalks(fixture)).toEqual([
      PATROL,
      ANSWER_CALL,
      ANSWER_CALL,
      PATROL,
    ]);
    expect(fixture.ticks.last / TICKS_PER_SECOND).toBeGreaterThanOrEqual(45);
  });

  it("station/distress makes the aggressor a defence target through the station's own help request", () => {
    const fixture = load("station/distress");
    const [answer] = evals(fixture, 100, ANSWER_CALL);
    const [help] = evals(
      fixture,
      100,
      "responseComponent_station_helpRequestReceived",
    );
    expect(help?.args).toEqual([{ ref: "#100" }, { ref: "#3" }]);
    expect(help?.calls.map((c) => c.member)).toContain("addDefenseTarget");
    expect(answer?.calls.map((c) => c.member)).toContain(
      "requestHelpFromGroup",
    );
  });

  it("station/distress-then-offence stays yellow, takes the new offender and no fight entry runs", () => {
    const fixture = load("station/distress-then-offence");
    expect(marks(fixture)[1]).toEqual([4, 23, "seen by police"]);
    expect(stateAt(fixture, 600)).toEqual([600, 2, 4, [3, 4]]);
    expect(stateAt(fixture, 673)).toEqual([673, 2, 3, [3, 4]]);
    expect(stationWalks(fixture)).toEqual([PATROL, ANSWER_CALL, ANSWER_CALL]);
  });

  it("station/distress-then-hit stays yellow, goes through the target switch (oolite-priorityai.js:5877-5892) and no fight entry runs", () => {
    const fixture = load("station/distress-then-hit");
    expect(draws(fixture, 100, SWITCH_DRAW)).toEqual([0.19]);
    expect(stateAt(fixture, 600)).toEqual([600, 2, 4, [3, 4]]);
    expect(stateAt(fixture, 673)).toEqual([673, 2, 3, [3, 4]]);
    expect(stationWalks(fixture)).toEqual([PATROL, ANSWER_CALL, ANSWER_CALL]);
  });

  it("station/distress-beyond-scanner answers the caller and launches nothing", () => {
    const fixture = load("station/distress-beyond-scanner");
    expect(marks(fixture)).toEqual([]);
    expect(comms(fixture, 100, "oolite_distressResponseSender")).toEqual([
      [3, false],
    ]);
    expect(stateAt(fixture, 193)).toEqual([193, 1, null, []]);
    expect(stationWalks(fixture)).toEqual([PATROL, ANSWER_CALL]);
    expect(stationCalls(fixture, /^launchDefenseShip$/)).toEqual([]);
  });

  it("station/distress-sender-beyond-scanner marks the aggressor and drops the call", () => {
    const fixture = load("station/distress-sender-beyond-scanner");
    expect(marks(fixture)).toEqual([[3, 28, "attacked innocent"]]);
    expect(stationWalks(fixture)).toEqual([PATROL, PATROL]);
  });

  it("station/distress-swapped attacks the caller, the worse offender of the two", () => {
    const fixture = load("station/distress-swapped");
    expect(marks(fixture)).toEqual([[2, 8, "attacked innocent"]]);
    expect(stateAt(fixture, 193)).toEqual([193, 2, 3, [3]]);
  });

  it("station/distress-expired drops a call that the fight held back for more than 30 s", () => {
    const fixture = load("station/distress-expired");
    expect(stationWalks(fixture)).not.toContain(ANSWER_CALL);
    expect(results(fixture, 100, "conditionHasReceivedDistressCall")).toEqual([
      false,
    ]);
    expect(states(fixture).slice(-2)).toEqual([
      [4400, 2, null, []],
      [5001, 1, null, []],
    ]);
  });

  it("station/distress-police-aggressor is ignored", () => {
    expectIgnored(load("station/distress-police-aggressor"));
  });

  it("station/help-request takes the target of a group member and reconsiders nothing", () => {
    const fixture = load("station/help-request");
    expect(stateAt(fixture, 120)).toEqual([120, 1, 3, [3]]);
    expect(wakeTicks(fixture)).toEqual([61]);
  });
});

describe("the station fixtures (plan 25-06): the way down from red", () => {
  it.each([
    ["station/stand-down-out-of-range", 794, null, []],
    ["station/stand-down-target-gone", 1262, null, []],
    ["station/stand-down-target-calm", 1262, 3, [3]],
  ] as const)(
    "%s is yellow at tick 661 and green at tick %i, with the target %j and no defence ship",
    (id, green, target, defenseTargets) => {
      const fixture = load(id);
      expect(states(fixture)).toEqual([
        [0, 3, 3, [3]],
        [61, 3, 3, [3]],
        [661, 2, target, defenseTargets],
        [green, 1, target, defenseTargets],
      ]);
      expect(stationWalks(fixture)).toEqual([FIGHT, FIGHT, PATROL]);
      // The launch of the fight itself, before the target goes at tick 120.
      expect(stationCalls(fixture, /^launchDefenseShip$/)).toEqual([
        [61, "launchDefenseShip"],
      ]);
    },
  );
});

describe("the station fixtures (plan 25-06): the calm entries", () => {
  it("station/calm-empty scans nothing with one draw, launches a patrol and rests 60 s", () => {
    const fixture = load("station/calm-empty");
    expect(scans(fixture, 100)).toEqual([[], []]);
    expect(draws(fixture, 100, "705:31")).toEqual([0.5, 0.5]);
    expect(stationCalls(fixture, /^launch/)).toEqual([
      [61, "launchPatrol"],
      [7262, "launchPatrol"],
    ]);
  });

  it("station/calm-foreign-patrol sees a patrol outside its group and launches another", () => {
    const fixture = load("station/calm-foreign-patrol");
    expect(scans(fixture, 100)).toEqual([["#3"]]);
    expect(facts(fixture, 3).primaryRole).toBe("police-station-patrol");
    expect(stationCalls(fixture, /^launch/)).toEqual([[61, "launchPatrol"]]);
  });

  it("station/calm-own-patrol runs the patrol entry and launches nothing", () => {
    const fixture = load("station/calm-own-patrol");
    expect(fixture.facts.groups[0]?.ships).toEqual([100, 3]);
    expect(stationWalks(fixture)).toEqual([PATROL]);
    expect(stationCalls(fixture, /^launch/)).toEqual([]);
  });

  it("station/calm-salvage launches a scavenger for the container", () => {
    const fixture = load("station/calm-salvage");
    expect(stationWalks(fixture)).toEqual(["behaviourStationLaunchSalvager"]);
    expect(stationCalls(fixture, /^launch/)).toEqual([[61, "launchScavenger"]]);
  });

  it("no station/ fixture reaches behaviourStationManageTraffic: the patrol entry before it has no condition", () => {
    expect(familyEvals("station", "behaviourStationManageTraffic")).toEqual([]);
    expect(familyEvals("station", PATROL).length).toBeGreaterThan(0);
  });
});

describe("the station fixtures (plan 25-06): the order of two offenders", () => {
  it.each([
    ["station/two-offenders-low-first", 3, 4],
    ["station/two-offenders-high-first", 4, 3],
  ] as const)(
    "%s: after the loss of #%i the other defence target #%i is not picked",
    (id, lost, other) => {
      const fixture = load(id);
      expect(states(fixture)).toEqual([
        [0, 1, null, []],
        [61, 1, null, []],
        [120, 3, lost, [lost]],
        [130, 3, lost, [3, 4]],
        [193, 3, lost, [3, 4]],
        [300, 3, null, [other]],
        [373, 2, null, [other]],
        [974, 1, null, [other]],
      ]);
      expect(targets(fixture, 100)).not.toContain(`#${String(other)}`);
      expect(stationCalls(fixture, /^launchDefenseShip$/)).toEqual([
        [193, "launchDefenseShip"],
      ]);
    },
  );
});

describe("the hunter and defence scripts' own functions", () => {
  it.each([
    ["hunter", "conditionScannerContainsHuntableOffender"],
    ["defence", "conditionMothershipIsAttackingHostileTarget"],
    ["defence", "conditionHomeStationNearby"],
    ["defence", "conditionHomeStationExists"],
  ])("%s fixtures record %s with both answers", (family, fn) => {
    const answers = familyEvals(family, fn).map((e) => e.result);
    expect(new Set(answers)).toEqual(new Set([true, false]));
  });

  it.each([
    "configurationSetDestinationToHomeStation",
    "configurationSetHomeStationForDocking",
  ])("defence fixtures record %s", (fn) => {
    expect(familyEvals("defence", fn).length).toBeGreaterThan(0);
  });
});

describe("the police script's own functions", () => {
  // Reached by the police script and by no trader, escort or pirate script.
  const POLICE_FUNCTIONS = [
    "behaviourCommenceAttackOnCurrentTarget",
    "behaviourFineCurrentTarget",
    "behaviourRespondToDistressCall",
    "conditionCoinFlip",
    "conditionGroupLeaderIsStation",
    "conditionHasReceivedDistressCall",
    "conditionScannerContainsEscapePods",
    "conditionScannerContainsFineableOffender",
    "conditionScannerContainsFugitive",
    "conditionScannerContainsSeriousOffender",
    "conditionScannerContainsSuspiciousShip",
    "configurationEscortGroupLeader",
    "configurationLightsOff",
    "configurationLightsOn",
    "configurationSetDestinationToScannedTarget",
    "waypointsWitchpointPatrol",
  ];

  it.each(POLICE_FUNCTIONS.filter((fn) => fn.startsWith("condition")))(
    "%s is recorded with both answers, the pods' condition without a true one",
    (fn) => {
      const answers = familyEvals("police", fn).map((e) => Boolean(e.result));
      expect(answers).toContain(false);
      // No ship in these scenarios has scoops and no pod is there (AI-10).
      expect(answers.includes(true)).toBe(
        fn !== "conditionScannerContainsEscapePods",
      );
    },
  );

  // The waypoint generator is proved by police/witchpoint-patrol above.
  it.each(
    POLICE_FUNCTIONS.filter((fn) => /^(?:behaviour|configuration)/.test(fn)),
  )("%s is recorded in a police fixture", (fn) => {
    expect(familyEvals("police", fn).length).toBeGreaterThan(0);
  });

  it("are the manifest's functions that only the law roles reach", () => {
    const manifest = AiManifestSchema.parse(
      JSON.parse(
        readFileSync(
          fileURLToPath(new URL("./fixtures/manifest.json", import.meta.url)),
          "utf8",
        ),
      ),
    );
    expect(
      Object.entries(manifest.functions)
        .filter(
          ([, f]) =>
            f.roles.includes("police") &&
            f.roles.every((role) => AI_LAW_ROLES.includes(role)),
        )
        .map(([name]) => name)
        .sort(),
    ).toEqual(POLICE_FUNCTIONS);
  });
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

function lastWalk(fixture: AiFixture, ship: number): WalkEntry {
  const last = walks(fixture, ship).at(-1);
  if (last === undefined) throw new Error(`#${String(ship)} never walked`);
  return last;
}

/** Every evaluation of `fn` in the family's fixtures. */
function familyEvals(family: string, fn: string): EvalEntry[] {
  return readdirSync(
    fileURLToPath(new URL(`./fixtures/${family}/`, import.meta.url)),
  )
    .sort()
    .flatMap((name) => load(`${family}/${name.replace(/\.json$/, "")}`).trace)
    .filter((e): e is EvalEntry => e.type === "eval" && e.fn === fn);
}

/** Every `setBounty` call: the marked ship, the value and the reason. */
function marks(fixture: AiFixture): [number, unknown, unknown][] {
  return fixture.trace.flatMap((e): [number, unknown, unknown][] =>
    e.type === "call" && e.member === "setBounty"
      ? [[e.ship, e.args[0], e.args[1]]]
      : [],
  );
}

/** What the patrol #1 itself calls in each `offenceCommittedNearby`. */
function offenceCalls(fixture: AiFixture): string[][] {
  return evals(
    fixture,
    1,
    "responseComponent_standard_offenceCommittedNearby",
  ).map((e) => e.calls.filter((c) => c.ship === 1).map((c) => c.member));
}

/** Every write of the property `member`: the written ship and the value. */
function sets(fixture: AiFixture, member: string): [number, unknown][] {
  return fixture.trace.flatMap((e): [number, unknown][] =>
    e.type === "set" && e.member === member ? [[e.ship, e.value]] : [],
  );
}

function lights(fixture: AiFixture, ship: number): unknown[] {
  return sets(fixture, "lightsActive").flatMap(([id, value]) =>
    id === ship ? [value] : [],
  );
}

/** The targets `ship` takes, as references. */
function targets(fixture: AiFixture, ship: number): string[] {
  return sets(fixture, "target").flatMap(([id, value]) =>
    id === ship ? [refOf(value)] : [],
  );
}

/** Priority and outcome of each message `key` that `ship` sends or holds back. */
function comms(
  fixture: AiFixture,
  ship: number,
  key: string,
): [number, boolean][] {
  return fixture.trace.flatMap((e): [number, boolean][] =>
    e.type === "comms" && e.ship === ship && e.key === key
      ? [[e.priority, e.sent]]
      : [],
  );
}

/** The values `ship` draws at `line:column` of the library. */
function draws(fixture: AiFixture, ship: number, at: string): number[] {
  return fixture.trace.flatMap((e) =>
    e.type === "draw" &&
    e.ship === ship &&
    e.site === `${AI_LIBRARY_FILE}:${at}`
      ? [e.value]
      : [],
  );
}

/** What each `checkScanner` of `ship` returns, as references. */
function scans(fixture: AiFixture, ship: number): string[][] {
  return fixture.trace.flatMap((e) =>
    e.type === "call" &&
    e.ship === ship &&
    e.member === "checkScanner" &&
    Array.isArray(e.returned)
      ? [e.returned.map(refOf)]
      : [],
  );
}

/** Each `offerToEscort`: the offering ship, the mother and the answer. */
function offers(fixture: AiFixture): [number, unknown, unknown][] {
  return fixture.trace.flatMap((e): [number, unknown, unknown][] =>
    e.type === "call" && e.member === "offerToEscort"
      ? [[e.ship, e.args[0], e.returned]]
      : [],
  );
}

/** The points `ship` writes as its waypoint, to the metre. */
function waypoints(fixture: AiFixture, ship: number): number[][] {
  return fixture.trace.flatMap((e) => {
    if (
      e.type !== "param" ||
      e.ship !== ship ||
      e.key !== "oolite_waypoint" ||
      e.value === null ||
      typeof e.value !== "object" ||
      !("v" in e.value)
    ) {
      return [];
    }
    return [e.value.v.map((x) => Math.round(x) + 0)];
  });
}

/** Tick, raw alert level, target and defence targets, in this order. */
type StationRow = [number, number, number | null, number[]];

/** What the station #100 is left with after each entry into its script. */
function states(fixture: AiFixture): StationRow[] {
  return fixture.trace.flatMap((e): StationRow[] =>
    e.type === "stationState"
      ? [[e.tick, e.alertLevel, e.target, e.defenseTargets]]
      : [],
  );
}

function stateAt(fixture: AiFixture, tick: number): StationRow | undefined {
  return states(fixture).find((row) => row[0] === tick);
}

/** The behaviour of each evaluation of the station #100. */
function stationWalks(fixture: AiFixture): (string | null)[] {
  return walks(fixture, 100).map((w) => w.behaviour);
}

/** The ticks at which the station #100 evaluates its entries. */
function wakeTicks(fixture: AiFixture): number[] {
  return fixture.trace.flatMap((e) =>
    e.type === "wake" && e.ship === 100 ? [e.tick] : [],
  );
}

/** The event at tick 120 reached the calm, green station and left no trace. */
function expectIgnored(fixture: AiFixture): void {
  expect(marks(fixture)).toEqual([]);
  expect(stateAt(fixture, 120)).toEqual([120, 1, null, []]);
  expect(wakeTicks(fixture)).toEqual([61]);
}

/** The tick and name of each call of the station #100 that `members` matches. */
function stationCalls(fixture: AiFixture, members: RegExp): [number, string][] {
  return fixture.trace.flatMap((e): [number, string][] =>
    e.type === "call" && e.ship === 100 && members.test(e.member)
      ? [[e.tick, e.member]]
      : [],
  );
}

function refOf(value: unknown): string {
  return typeof value === "object" &&
    value !== null &&
    "ref" in value &&
    typeof value.ref === "string"
    ? value.ref
    : JSON.stringify(value);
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
