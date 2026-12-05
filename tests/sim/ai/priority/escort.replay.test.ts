// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The escort tree against the oracle, whole (Phase 23 plan 23-33; AI-02
 * criterion 1, the escort half): the startup pair in both id orders and every
 * escort and group fixture replay through the priority module tick by tick
 * (`replayTimeline`, `./replay.ts`), think by think, under plan 23-23's
 * comparison unit. Every expected value comes from the fixtures, recorded by
 * running Oolite's `oolite-priorityai.js`, `oolite-traderAI.js` and
 * `oolite-escortAI.js` (pin 7437f22); none comes from running the port.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PRIORITY_TABLES } from "../../../../src/sim/ai/priority.js";
import {
  configurationAcquireDefensiveEscortTarget,
  configurationAcquireOffensiveEscortTarget,
} from "../../../../src/sim/ai/priority/configurations.js";
import type {
  PriorityList,
  PriorityStep,
  PriorityTables,
} from "../../../../src/sim/ai/priority/engine.js";
import { readSharedParam } from "../../../../src/sim/world/view-impl.js";
import {
  playerRole,
  playerRoleKnown,
} from "../../../../src/sim/ai/priority/state.js";
import {
  divergenceLine,
  escortTreeOf,
  loadAiFixture,
  nestedToOthers,
  oracleThinks,
  replayTimeline,
  residualProblems,
} from "./replay.js";
import type { TimelineExclusion, TimelineResult } from "./replay.js";
import { RESIDUALS } from "./residuals.js";

const FIXTURE_ROOT = join(process.cwd(), "tests/oracles/ai/fixtures");

/** The fixture families this file replays whole. */
const FAMILIES = ["escort", "group"] as const;

const IDS: readonly string[] = FAMILIES.flatMap((family) =>
  readdirSync(join(FIXTURE_ROOT, family))
    .filter((name) => name.endsWith(".json"))
    .map((name) => `${family}/${name.slice(0, -".json".length)}`)
    .sort(),
);

/**
 * The one think the replay does not hold against the oracle: a recorded
 * divergence. The escorts' later thinks depend on it, so they stop with it.
 */
const EXCLUSIONS: Readonly<Record<string, readonly TimelineExclusion[]>> = {
  "escort/escort-dock": [
    {
      ship: 1,
      tick: 273,
      stops: [2, 3],
      reason:
        "the docking mother's clearance releases its escorts in Oolite (behaviourDockWithStation, :2995-3004; dockEscorts, ShipEntity.m:12104-12136, posts escortDock to each); the D-01 stand-in replaces escort release on clearance (FIDELITY 'NPC docking stand-in (D-01)'), so no escortDock reaches the escorts and they keep formation",
    },
  ],
};

/** Replay a fixture whole with the escorts' tree and the pinned exclusions. */
function replay(id: string): TimelineResult {
  return replayTimeline(loadAiFixture(id), {
    treeOf: escortTreeOf,
    exclusions: EXCLUSIONS[id] ?? [],
  });
}

describe("the escort and its leader start in both id orders and fly formation (Task 1, tracer)", () => {
  it.each([
    "group/startup-leader-first",
    "group/startup-escort-first",
    "escort/formation",
  ])("should replay %s whole with no divergence and no residual", (id) => {
    // Arrange
    const fixture = loadAiFixture(id);

    // Act
    const result = replayTimeline(fixture, { treeOf: escortTreeOf });

    // Assert
    expect(divergenceLine(result)).toBe("none");
    expect(result.residuals).toEqual([]);
    expect(result.compared.map((t) => [t.ship, t.kind, t.tick])).toEqual(
      fixture.trace.flatMap((e) =>
        e.type === "start" || e.type === "wake"
          ? [[e.ship, e.type, e.tick]]
          : [],
      ),
    );
  });

  it("should draw the escort's own role when it starts before its leader, and copy the leader's when it starts after", () => {
    // Arrange: the draws each fixture recorded per ship at the start.
    const leaderFirst = loadAiFixture("group/startup-leader-first");
    const escortFirst = loadAiFixture("group/startup-escort-first");

    // Act
    const draws = (fixtureId: string, ship: number) =>
      loadAiFixture(fixtureId).trace.filter(
        (e) => e.type === "draw" && e.ship === ship,
      ).length;
    const lf = replayTimeline(leaderFirst, { treeOf: escortTreeOf });
    const ef = replayTimeline(escortFirst, { treeOf: escortTreeOf });

    // Assert: leader-first, the escort (2) draws only its wake; escort-first,
    // the escort (1) draws its role and its wake.
    expect(draws("group/startup-leader-first", 2)).toBe(1);
    expect(draws("group/startup-escort-first", 1)).toBe(2);
    expect(lf.divergence).toBeNull();
    expect(ef.divergence).toBeNull();
    const roleOf = (r: TimelineResult, ship: number) => {
      const ai = r.components.get(ship);
      return ai === undefined ? undefined : playerRole(ai);
    };
    expect(roleOf(lf, 2)).toBe(roleOf(lf, 1));
    for (const r of [lf, ef]) {
      for (const ai of r.components.values()) {
        expect(playerRoleKnown(ai)).toBe(false);
      }
    }
  });

  it("should fail the escort-first start when sharedParam answers for a leader that has not started (mutation)", () => {
    // Arrange: a view rule that reads an unstarted component as started
    // (the D-23 guard dropped), through the components the replay holds.
    const fixture = loadAiFixture("group/startup-escort-first");
    const readShared: typeof readSharedParam = (ai, key) =>
      ai === undefined || ai === null
        ? undefined
        : readSharedParam(
            { ...ai, params: { ...ai.params, __ltcache: 0 } },
            key,
          );

    // Act
    const result = replayTimeline(fixture, {
      treeOf: escortTreeOf,
      readShared,
    });

    // Assert: the escort copies the leader's undecided role and makes the
    // leader draw, where the oracle's escort draws its own.
    expect(result.divergence).toMatchObject({ tick: 0, ship: 1 });
    expect(result.divergence?.site).toBe("cross-ship effects");
  });
});

describe("every escort and group fixture replays whole (Task 2)", () => {
  it("should have one case per fixture file under escort/ and group/", () => {
    // Arrange
    const files = FAMILIES.flatMap((family) =>
      readdirSync(join(FIXTURE_ROOT, family)).filter((n) =>
        n.endsWith(".json"),
      ),
    );

    // Assert
    expect(IDS).toHaveLength(files.length);
    expect(IDS.length).toBeGreaterThanOrEqual(20);
  });

  it.each(IDS)(
    "should replay %s think by think up to its pinned residuals",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(id);

      // Assert
      expect(divergenceLine(result)).toBe("none");
      expect(residualProblems(id, result, RESIDUALS)).toEqual([]);
      expect(result.queuedSelf).toEqual([]);
      expect(result.excluded.map((x) => x.exclusion)).toEqual(
        EXCLUSIONS[id] ?? [],
      );
      expect(result.compared.length).toBeGreaterThan(0);
      expect(
        result.compared.length +
          result.excluded.length +
          result.unreplayed.length,
      ).toBe(oracleThinks(fixture).length);
      // Every ship with an AI is replayed: no oracle think is left out but
      // the ones after an exclusion.
      expect(
        result.unreplayed.filter(
          (t) => !(EXCLUSIONS[id] ?? []).some((x) => t.tick > x.tick),
        ),
      ).toEqual([]);
    },
  );

  it("should still differ from the oracle at the excluded think of escort/escort-dock, at the escorts only", () => {
    // Act
    const result = replay("escort/escort-dock");

    // Assert: the mother's own think matches; the first difference is an
    // escort's wake, which Oolite's escortDock (released at 1.5 s) moved.
    const [excluded] = result.excluded;
    expect(result.excluded).toHaveLength(1);
    expect(excluded?.difference).toMatchObject({
      tick: 273,
      ship: 2,
      site: "wake",
    });
  });

  it("should pin a residual only where the oracle nested an event to another ship", () => {
    // Arrange
    const misplaced = Object.entries(RESIDUALS).flatMap(([id, pins]) => {
      const nested = nestedToOthers(loadAiFixture(id));

      // Act
      return pins.filter(
        (pin) =>
          !nested.some(
            (n) =>
              n.tick === pin.tick &&
              n.from === pin.from &&
              n.to === pin.to &&
              n.name === pin.name,
          ),
      );
    });

    // Assert
    expect(misplaced).toEqual([]);
  });

  it("should take the attacker from the mother's defense targets when her own target is none (escort/defensive-entry)", () => {
    // Arrange: the recorded world: the mother (#1) has no target, the
    // attacker (#4) targets her and is only in her defense targets.
    const fixture = loadAiFixture("escort/defensive-entry");
    const mother = fixture.facts.ships.find((s) => s.id === 1);
    const attacker = fixture.facts.ships.find((s) => s.id === 4);
    expect(mother?.target).toBeNull();
    expect(mother?.defenseTargets).toEqual([4]);
    expect(attacker?.target).toBe(1);

    // Act
    const result = replay("escort/defensive-entry");

    // Assert: in Oolite each escort's first think targets the attacker and
    // repels it; the replay reproduces those thinks with no divergence.
    const targetSets = fixture.trace.flatMap((e) =>
      e.type === "set" && e.member === "target" ? [[e.ship, e.value]] : [],
    );
    expect(targetSets).toEqual([
      [2, { ref: "#4" }],
      [3, { ref: "#4" }],
    ]);
    const walks = fixture.trace.flatMap((e) =>
      e.type === "walk" ? [[e.ship, e.behaviour]] : [],
    );
    expect(walks).toEqual([
      [2, "behaviourRepelCurrentTarget"],
      [3, "behaviourRepelCurrentTarget"],
    ]);
    expect(divergenceLine(result)).toBe("none");
    expect(
      result.compared.filter((t) => t.kind === "wake").map((t) => t.ship),
    ).toEqual([2, 3]);
  });

  it("should fail escort/defensive-entry when the defensive entry runs the offensive configuration (mutation)", () => {
    // Arrange: the escort tree with the defensive configuration replaced by
    // the offensive one, which takes the mother's (empty) target instead.
    const swap = (list: PriorityList): PriorityList =>
      list.map((entry) => {
        const configuration: PriorityStep | undefined =
          entry.configuration === configurationAcquireDefensiveEscortTarget
            ? configurationAcquireOffensiveEscortTarget
            : entry.configuration;
        return {
          ...entry,
          ...(configuration === undefined ? {} : { configuration }),
          ...(entry.truebranch === undefined
            ? {}
            : { truebranch: swap(entry.truebranch) }),
          ...(entry.falsebranch === undefined
            ? {}
            : { falsebranch: swap(entry.falsebranch) }),
        };
      });
    const escortTree = PRIORITY_TABLES.trees["escort"];
    expect(escortTree).toBeDefined();
    const tables: PriorityTables = {
      ...PRIORITY_TABLES,
      trees: {
        ...PRIORITY_TABLES.trees,
        escort: swap(escortTree ?? []),
      },
    };

    // Act
    const result = replayTimeline(loadAiFixture("escort/defensive-entry"), {
      treeOf: escortTreeOf,
      tables,
    });

    // Assert: the first escort's first think already differs.
    expect(result.divergence).toMatchObject({ tick: 31, ship: 2 });
  });

  it.each([
    ["escort/mother-killed", "STATUS_DEAD"],
    ["escort/mother-retired", "STATUS_DOCKED"],
  ])(
    "should leave the escort branch when the mother leaves the universe in %s",
    (id) => {
      // Arrange
      const fixture = loadAiFixture(id);

      // Act
      const result = replay(id);

      // Assert: after tick 200 each escort's walk no longer reaches
      // behaviourEscortMothership, as the oracle's.
      expect(result.divergence).toBeNull();
      const walks = fixture.trace.filter(
        (e) => e.type === "walk" && e.tick > 200 && e.ship !== 1,
      );
      expect(walks.length).toBeGreaterThan(0);
      for (const w of walks) {
        expect(w.type === "walk" ? w.behaviour : "").not.toBe(
          "behaviourEscortMothership",
        );
      }
    },
  );
});
