// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI recorder (Phase 23, plan 23-03): the stub engine's host
 * cases, the byte-for-byte rerun of every committed fixture and the pin
 * refusal.
 *
 * The host cases run without the Oolite tree: they drive `ai-host.ts` through
 * its ship and group objects with a stub handler object, the way the scripts
 * do. The rerun and pin cases execute Oolite's own JavaScript and need the
 * pinned tree: run with `OOLITE_SRC` naming a directory built from the local
 * Oolite checkout at 7437f22 (`git archive 7437f22 src Resources`). Without it
 * they are reported as skipped (never passed), which is the state on the
 * remote test machine and in CI (no checkout there): CI replays the committed
 * files through `tests/oracles/ai/ai.self.test.ts` instead.
 */

import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  AI_ROLE_FILES,
  AI_SCRIPT_FILES,
  type ShipFacts,
  type StationFacts,
  type WorldFacts,
} from "../../tests/oracles/ai/schema.js";
import { createAiHost, type AiHost } from "./ai-host.js";
import {
  AI_SCENARIOS,
  AiPinError,
  fixtureText,
  recordAiScenario,
  writeFixture,
} from "./ai-record.js";

const OOLITE_SRC = process.env.OOLITE_SRC ?? "";
const NEEDS_TREE = OOLITE_SRC === "";

const FIXTURE_DIR = fileURLToPath(
  new URL("../../tests/oracles/ai/fixtures/", import.meta.url),
);

/** Every committed fixture, as its scenario id (`<role>/<name>`). */
function committedFixtureIds(): string[] {
  const ids: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (name.endsWith(".json") && name !== "manifest.json") {
        ids.push(relative(FIXTURE_DIR, path).replace(/\.json$/, ""));
      }
    }
  };
  walk(FIXTURE_DIR);
  return ids;
}

function ship(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return {
    id,
    role: "trader",
    primaryRole: "trader",
    name: `ship ${String(id)}`,
    scanClass: "CLASS_NEUTRAL",
    status: "STATUS_IN_FLIGHT",
    behaviour: "BEHAVIOUR_IDLE",
    position: [0, 0, id * 1000],
    velocity: [0, 0, 0],
    speed: 0,
    maxSpeed: 300,
    energy: 100,
    maxEnergy: 100,
    accuracy: 0,
    bounty: 0,
    isPirate: false,
    alertCondition: 1,
    scannerRange: 25600,
    entityPersonality: 0,
    hasHostileTarget: false,
    isFleeing: false,
    cargoSpaceCapacity: 0,
    cargoSpaceUsed: 0,
    cargoList: [],
    equipment: [],
    hasHyperspaceMotor: false,
    fuel: 0,
    homeSystem: 0,
    destinationSystem: 0,
    group: null,
    escorts: [],
    maxEscorts: 0,
    target: null,
    defenseTargets: [],
    aggressor: null,
    engine: {},
    ...overrides,
  };
}

function hostOf(
  ships: ShipFacts[],
  groups: WorldFacts["groups"] = [],
  {
    player,
    engineDraws = [],
    stations = [],
    roleCategories,
  }: {
    player?: number;
    engineDraws?: readonly [number, number[]][];
    stations?: StationFacts[];
    roleCategories?: NonNullable<WorldFacts["roleCategories"]>;
  } = {},
): AiHost {
  return createAiHost({
    facts: {
      ships,
      stations,
      ...(roleCategories === undefined ? {} : { roleCategories }),
      groups,
      planet: null,
      sun: null,
      witchpoint: [0, 0, 0],
      system: {
        id: 0,
        government: 0,
        economy: 0,
        isInterstellarSpace: false,
        neighbours: [],
      },
      player: {
        roleWeights: Array.from({ length: 8 }, () => "player-unknown" as const),
        score: 0,
        ...(player === undefined ? {} : { ship: player }),
      },
    },
    draws: new Map(),
    engineDraws: new Map(engineDraws),
  });
}

/** Bind a stub handler object that notes each `shipTargetLost` argument. */
function bindTargetLost(host: AiHost, id: number): unknown[] {
  const received: unknown[] = [];
  host.bind(id, {
    global: {
      shipTargetLost: (target: unknown): void => {
        received.push(target);
      },
    },
    start: () => undefined,
    wake: () => undefined,
    invoke: (name, args) => {
      if (name === "shipTargetLost") {
        received.push(args[0]);
      }
    },
  });
  return received;
}

describe("ai-host: script-side target clear (round-2 R2-H3)", () => {
  it("a valid target runs noteLostTarget and delivers one shipTargetLost to the ship itself", () => {
    const host = hostOf([
      ship(1, { target: 2, defenseTargets: [2, 3], aggressor: 2 }),
      ship(2, { role: "none" }),
      ship(3, { role: "none" }),
    ]);
    const received = bindTargetLost(host, 1);
    const one = host.entity(1);

    host.withShip(1, () => {
      one.target = null;
    });

    const events = host.trace.filter((e) => e.type === "event");
    expect(events).toEqual([
      {
        type: "event",
        from: 1,
        to: 1,
        name: "shipTargetLost",
        args: [{ ref: "#2" }],
        depth: 1,
      },
    ]);
    expect(received).toEqual([host.entity(2)]);
    expect(one.target).toBeNull();
    expect(one.defenseTargets).toEqual([host.entity(3)]);
    expect(one.AIPrimaryAggressor).toBeNull();
  });

  it("keeps an aggressor that is not the lost target", () => {
    const host = hostOf([
      ship(1, { target: 2, aggressor: 3 }),
      ship(2, { role: "none" }),
      ship(3, { role: "none" }),
    ]);
    bindTargetLost(host, 1);
    host.entity(1).target = null;
    expect(host.entity(1).AIPrimaryAggressor).toBe(host.entity(3));
  });

  it("an invalid target only clears, with no event", () => {
    const host = hostOf([
      ship(1, { target: 2, defenseTargets: [2], aggressor: 2 }),
      ship(2, { role: "none", status: "STATUS_DEAD" }),
    ]);
    const received = bindTargetLost(host, 1);
    const one = host.entity(1);

    one.target = null;

    expect(host.trace.filter((e) => e.type === "event")).toEqual([]);
    expect(received).toEqual([]);
    expect(one.target).toBeNull();
  });
});

describe("ai-host: lazy escort group (round-4 R4-M3)", () => {
  it("a lone ship's escort group holds the ship itself and is the same object on every read", () => {
    const host = hostOf([ship(1)]);
    const lone = host.entity(1);
    const group = lone.escortGroup as Record<string, unknown>;

    expect(group).not.toBeNull();
    expect(group.ships).toEqual([lone]);
    expect(group.count).toBe(1);
    expect(group.leader).toBe(lone);
    expect(group.name).toBe("escort group");
    expect(lone.escortGroup).toBe(group);
  });

  it("a leader's escort group lists the leader first, then its escorts, and counts the leader", () => {
    const host = hostOf([
      ship(1, { escorts: [2, 3], maxEscorts: 2 }),
      ship(2),
      ship(3),
    ]);
    const group = host.entity(1).escortGroup as Record<string, unknown>;

    expect(group.ships).toEqual([
      host.entity(1),
      host.entity(2),
      host.entity(3),
    ]);
    expect(group.count).toBe(3);
    expect(host.entity(1).maxEscorts).toBe(2);
  });
});

describe("ai-host: shared leader group (round-5 R5-M1)", () => {
  const facts = (): AiHost =>
    hostOf(
      [
        ship(1, { escorts: [2, 3] }),
        ship(2),
        ship(3),
        ship(4, { group: 9 }),
        ship(5, { group: 9 }),
        ship(6),
        ship(7, { group: 9, escorts: [8] }),
        ship(8),
      ],
      [{ id: 9, name: "convoy", leader: 4, ships: [4, 5, 7] }],
    );

  it("a leader with escorts and no group id reads one object as its group and its escort group, shared by its escorts", () => {
    const host = facts();
    // An escort read first must not make a second object.
    const escortGroup = host.entity(2).group as Record<string, unknown>;
    const leader = host.entity(1);

    expect(leader.group).toBe(escortGroup);
    expect(leader.escortGroup).toBe(escortGroup);
    expect(host.entity(3).group).toBe(escortGroup);
    const contains = escortGroup.containsShip as (s: unknown) => boolean;
    expect(contains(host.entity(2))).toBe(true);
    expect(contains(host.entity(4))).toBe(false);
  });

  it("ships sharing a facts group id share one object, separate from any escort group", () => {
    const host = facts();
    const convoy = host.entity(4).group;

    expect(host.entity(5).group).toBe(convoy);
    expect(convoy).not.toBe(host.entity(1).escortGroup);
    expect(convoy).not.toBe(host.entity(4).escortGroup);
    expect((convoy as Record<string, unknown>).leader).toBe(host.entity(4));
    // The two-group case: a leader with its own group keeps it; its escort
    // follows its escort group (`ShipEntity.m:1748`).
    expect(host.entity(7).group).toBe(convoy);
    expect(host.entity(7).escortGroup).not.toBe(convoy);
    expect(host.entity(8).group).toBe(host.entity(7).escortGroup);
  });

  it("a lone ship reads its group as null", () => {
    expect(facts().entity(6).group).toBeNull();
  });

  it("the shared group stays after the escorts leave", () => {
    const host = facts();
    const group = host.entity(1).group;
    host.applyChange({ tick: 1, ship: 1, escorts: [] });
    expect(host.entity(1).group).toBe(group);
    expect((group as Record<string, unknown>).count).toBe(1);
  });

  it("records addShip and removeShip as calls and removes the ship's group", () => {
    const host = facts();
    const convoy = host.entity(4).group as Record<string, unknown>;
    const addShip = convoy.addShip as (s: unknown) => unknown;
    const removeShip = convoy.removeShip as (s: unknown) => unknown;
    const contains = convoy.containsShip as (s: unknown) => boolean;

    host.withShip(4, () => {
      expect(addShip(host.entity(6))).toBe(true);
    });
    expect(contains(host.entity(6))).toBe(true);
    host.withShip(4, () => {
      expect(removeShip(host.entity(5))).toBe(true);
    });
    expect(contains(host.entity(5))).toBe(false);
    expect(host.entity(5).group).toBeNull();
    expect(
      host.trace.flatMap((e) =>
        e.type === "call" ? [[e.member, e.on, e.ship, e.returned]] : [],
      ),
    ).toEqual([
      ["addShip", "group:9", 4, true],
      ["removeShip", "group:9", 4, true],
    ]);
  });
});

describe("ai-host: scanner, witchspace exit (plan 23-07)", () => {
  it("checkScanner walks the z-chain: lower z nearest first, then higher z, inside the range", () => {
    const host = hostOf([
      ship(1, { position: [0, 0, 0] }),
      ship(2, { position: [0, 100, -500] }),
      ship(3, { position: [0, 100, -200] }),
      ship(4, { position: [0, 100, 300] }),
      ship(5, { position: [30000, 0, 100] }),
      ship(6, { position: [0, 0, 26000] }),
    ]);
    const check = host.entity(1).checkScanner as (p?: boolean) => unknown[];
    expect(host.withShip(1, () => check())).toEqual([
      host.entity(3),
      host.entity(2),
      host.entity(4),
    ]);
  });

  it("the unpowered scan skips cargo; the plain scan skips invalid targets", () => {
    const host = hostOf([
      ship(1, { position: [0, 0, 0] }),
      ship(2, { position: [0, 0, 100], scanClass: "CLASS_CARGO" }),
      ship(3, { position: [0, 0, 200], status: "STATUS_DOCKED" }),
    ]);
    const check = host.entity(1).checkScanner as (p?: boolean) => unknown[];
    expect(host.withShip(1, () => check(true))).toEqual([host.entity(3)]);
    expect(host.withShip(1, () => check(false))).toEqual([host.entity(2)]);
  });

  const jumpFacts = (blockerMass: number): AiHost => {
    const host = createAiHost({
      facts: {
        ships: [
          ship(1, {
            position: [0, 0, 0],
            hasHyperspaceMotor: true,
            fuel: 7,
            mass: 100000,
          }),
          ship(2, { role: "none", position: [0, 3000, 0], mass: blockerMass }),
        ],
        stations: [],
        groups: [],
        planet: null,
        sun: null,
        witchpoint: [0, 0, 0],
        system: {
          id: 7,
          government: 0,
          economy: 0,
          isInterstellarSpace: false,
          neighbours: [
            { id: 3, name: "In range", distance: 6, route: null },
            { id: 9, name: "Too far", distance: 7.5, route: null },
          ],
        },
        player: {
          roleWeights: Array.from(
            { length: 8 },
            () => "player-unknown" as const,
          ),
          score: 0,
        },
      },
      draws: new Map(),
      engineDraws: new Map(),
    });
    return host;
  };

  it("a blocker within 0.1 x mass of the squared distance blocks: the caller gets shipWitchspaceBlocked and false", () => {
    const host = jumpFacts(1e8);
    const received: unknown[] = [];
    host.bind(1, {
      global: { shipWitchspaceBlocked: () => undefined },
      start: () => undefined,
      wake: () => undefined,
      invoke: (name, args) => {
        received.push([name, args[0]]);
      },
    });
    const exit = host.entity(1).exitSystem as (id?: number) => unknown;
    expect(host.withShip(1, () => exit(3))).toBe(false);
    expect(received).toEqual([["shipWitchspaceBlocked", host.entity(2)]]);
    expect(host.entity(1).status).toBe("STATUS_IN_FLIGHT");
  });

  it("an unblocked jump to a listed destination in range leaves the universe; one beyond the tank returns false", () => {
    const host = jumpFacts(1000);
    const exit = host.entity(1).exitSystem as (id?: number) => unknown;
    expect(host.withShip(1, () => exit(9))).toBe(false);
    expect(host.withShip(1, () => exit(3))).toBe(true);
    expect(host.entity(1).status).toBe("STATUS_ENTERING_WITCHSPACE");
    expect(host.entity(1).fuel).toBe(1);
    expect((host.entity(1).target as Record<string, unknown>).isWormhole).toBe(
      true,
    );
  });
});

describe("ai-host: cross-ship handler call (plan 23-07, D-22)", () => {
  it("another ship's direct call of a handler runs inside the caller as a nested event", () => {
    const host = hostOf([ship(1), ship(2)]);
    const seen: unknown[] = [];
    host.bind(2, {
      global: {
        shipAttackerDistracted: (whom: unknown): void => {
          seen.push(whom);
        },
      },
      start: () => undefined,
      wake: () => undefined,
      invoke: () => undefined,
    });
    const script = host.entity(2).AIScript as Record<string, unknown>;
    host.withShip(1, () => {
      const handler = script.shipAttackerDistracted as (w: unknown) => void;
      handler(host.entity(1));
    });
    expect(seen).toEqual([host.entity(1)]);
    expect(host.trace.filter((e) => e.type === "event")).toEqual([
      {
        type: "event",
        from: 1,
        to: 2,
        name: "shipAttackerDistracted",
        args: [{ ref: "#1" }],
        depth: 1,
      },
    ]);
  });
});

describe("ai-host: escorts (plan 23-07)", () => {
  const categories = { "oolite-escort": ["escort"] };
  const escortHost = (maxEscorts: number): AiHost =>
    createAiHost({
      facts: {
        ships: [
          ship(1, { maxEscorts }),
          ship(2, { primaryRole: "escort" }),
          ship(3, { primaryRole: "escort" }),
        ],
        stations: [],
        groups: [],
        planet: null,
        sun: null,
        witchpoint: [0, 0, 0],
        system: {
          id: 0,
          government: 0,
          economy: 0,
          isInterstellarSpace: false,
          neighbours: [],
        },
        player: {
          roleWeights: Array.from(
            { length: 8 },
            () => "player-unknown" as const,
          ),
          score: 0,
        },
        roleCategories: categories,
      },
      draws: new Map(),
      engineDraws: new Map(),
    });

  it("offerToEscort is accepted up to maxEscorts and joins the mother's escort group", () => {
    const host = escortHost(1);
    const offer = (id: number): unknown =>
      host.withShip(id, () =>
        (host.entity(id).offerToEscort as (m: unknown) => unknown)(
          host.entity(1),
        ),
      );
    expect(offer(2)).toBe(true);
    expect(offer(3)).toBe(false);
    const group = host.entity(1).escortGroup as Record<string, unknown>;
    expect(group.ships).toEqual([host.entity(1), host.entity(2)]);
    expect(host.entity(2).group).toBe(group);
    expect(host.entity(1).group).toBe(group);
  });

  it("a killed mother leaves its escort group: the leader reads null", () => {
    const host = escortHost(2);
    for (const id of [2, 3]) {
      host.withShip(id, () =>
        (host.entity(id).offerToEscort as (m: unknown) => unknown)(
          host.entity(1),
        ),
      );
    }
    const group = host.entity(2).group as Record<string, unknown>;
    host.applyChange({ tick: 1, ship: 1, status: "STATUS_DEAD" });
    expect(group.leader).toBeNull();
    expect(group.ships).toEqual([host.entity(3), host.entity(2)]);
  });

  it("a ship.group write goes through setGroup: the ship reads the new group back, and null leaves it (plan 23.1-02)", () => {
    const host = escortHost(1);
    host.withShip(2, () =>
      (host.entity(2).offerToEscort as (m: unknown) => unknown)(host.entity(1)),
    );
    const group = host.entity(1).group as Record<string, unknown>;
    host.withShip(3, () => {
      host.entity(3).group = group;
    });
    expect(host.entity(3).group).toBe(group);
    expect(group.ships).toContain(host.entity(3));
    host.withShip(3, () => {
      host.entity(3).group = null;
    });
    expect(host.entity(3).group).toBeNull();
    expect(group.ships).not.toContain(host.entity(3));
  });
});

describe("ai-host: the legal status (plan 25-04)", () => {
  /** A patrol #1, a trader #2, a second police ship #3 and the player #4. */
  const lawHost = (more: Partial<ShipFacts> = {}): AiHost =>
    hostOf(
      [
        ship(1, { scanClass: "CLASS_POLICE", target: 2 }),
        ship(2, more),
        ship(3, { scanClass: "CLASS_POLICE" }),
        ship(4, { role: "none", scanClass: "CLASS_PLAYER", ...more }),
      ],
      [],
      { player: 4 },
    );
  const setBounty = (host: AiHost, id: number, ...args: unknown[]): unknown =>
    host.withShip(1, () =>
      (host.entity(id).setBounty as (...a: unknown[]) => unknown)(...args),
    );

  it.each([
    [(7 * 4) / 5, 6],
    [(64 * 4) / 5, 51],
    [2.5, 3],
    [0.4, 0],
    [15, 15],
  ])("setBounty(%d) stores %d, the nearest integer", (value, stored) => {
    const host = lawHost();
    setBounty(host, 2, value, "assisting police");
    expect(host.entity(2).bounty).toBe(stored);
    expect([...host.missing]).toEqual([]);
  });

  it("setBounty reaches a police ship and the player, and is recorded on the marked ship", () => {
    const host = lawHost();
    setBounty(host, 3, 7, "seen by police");
    setBounty(host, 4, 15, "attacked police");

    expect(host.entity(3).bounty).toBe(7);
    expect(host.entity(4).bounty).toBe(15);
    expect((host.globals.player as Record<string, unknown>).bounty).toBe(15);
    expect(
      host.trace.flatMap((e) =>
        e.type === "call" ? [[e.ship, e.member, e.args]] : [],
      ),
    ).toEqual([
      [3, "setBounty", [7, "seen by police"]],
      [4, "setBounty", [15, "attacked police"]],
    ]);
  });

  it.each([
    ["no reason", [7]],
    ["a reason that is no string", [7, 3]],
    ["a negative value", [-1, "seen by police"]],
    ["a value that is no number", ["seven", "seen by police"]],
  ])("setBounty with %s is a miss and writes nothing", (_what, args) => {
    const host = lawHost({ bounty: 5 });
    setBounty(host, 2, ...args);
    expect(host.entity(2).bounty).toBe(5);
    expect([...host.missing]).toEqual([
      "ship.setBounty (bad arguments: a JS error)",
    ]);
  });

  it("the bounty setter refuses a police ship any value but 0, and neither a trader nor the player", () => {
    const host = lawHost({ bounty: 3 });
    const write = (id: number, value: unknown): unknown => {
      host.withShip(1, () => {
        host.entity(id).bounty = value;
      });
      return host.entity(id).bounty;
    };
    expect(write(3, 8)).toBe(0);
    setBounty(host, 3, 7, "seen by police");
    expect(write(3, 8)).toBe(7);
    expect(write(3, 0)).toBe(0);
    expect(write(2, 11)).toBe(11);
    expect(write(4, 11)).toBe(11);
    expect(write(2, -4)).toBe(0);
    expect([...host.missing]).toEqual([]);
  });

  it("the fines mark takes an offender once, and neither a clean ship nor a missing target", () => {
    const mark = (host: AiHost): unknown =>
      host.withShip(1, () =>
        (host.entity(1).markTargetForFines as () => unknown)(),
      );
    const offender = lawHost({ bounty: 20 });
    expect(offender.entity(2).markedForFines).toBe(false);
    expect(mark(offender)).toBe(true);
    expect(offender.entity(2).markedForFines).toBe(true);
    expect(mark(offender)).toBe(false);

    const clean = lawHost();
    expect(mark(clean)).toBe(false);
    expect(clean.entity(2).markedForFines).toBe(false);

    const none = hostOf([ship(1)]);
    expect(mark(none)).toBe(false);
  });

  it("a ship's primary role and lights can be written, the player's role cannot", () => {
    const host = lawHost();
    const patrol = host.entity(1);
    expect(patrol.lightsActive).toBe(true);
    host.withShip(1, () => {
      patrol.primaryRole = "wingman";
      patrol.lightsActive = false;
    });
    expect(patrol.primaryRole).toBe("wingman");
    expect(patrol.lightsActive).toBe(false);
    expect([...host.missing]).toEqual([]);

    host.withShip(1, () => {
      host.entity(4).primaryRole = "wingman";
    });
    expect(host.entity(4).primaryRole).toBe("trader");
    expect(host.missing.size).toBe(1);
  });

  it("player.bounty without a player ship is a miss, not a clean record", () => {
    const host = hostOf([ship(1)]);
    void (host.globals.player as Record<string, unknown>).bounty;
    expect([...host.missing]).toEqual(["player.bounty (no player ship)"]);
  });

  it("a message the player hears holds the distress call back for at most 6 s (messageTime > 2 * randf())", () => {
    /** The distress calls #2 hears, `ticks` after #1 spoke in the open. */
    const heard = (ticks: number, playerZ: number): number => {
      const host = hostOf(
        [
          ship(1, { aggressor: 3 }),
          ship(2),
          ship(3, { role: "none" }),
          ship(4, { role: "none", position: [0, 0, playerZ] }),
        ],
        [],
        { player: 4, engineDraws: [[1, [0.5]]] },
      );
      let calls = 0;
      host.bind(2, {
        global: { distressMessageReceived: () => undefined },
        start: () => undefined,
        wake: () => undefined,
        invoke: (name) => {
          calls += name === "distressMessageReceived" ? 1 : 0;
        },
      });
      const one = host.entity(1);
      host.withShip(1, () => {
        (one.commsMessage as (m: string) => void)("hi");
      });
      host.setTick(ticks);
      host.withShip(1, () => {
        (one.broadcastDistressMessage as () => void)();
      });
      expect([...host.missing]).toEqual([]);
      return calls;
    };
    // 6 s count down to the draw's 1 s: silent before 5 s, sent from then on.
    expect(heard(599, 4000)).toBe(0);
    expect(heard(600, 4000)).toBe(1);
    // The player out of range heard nothing.
    expect(heard(1, 30000)).toBe(1);
  });
});

describe("ai-host: a station that leads a group (plan 25-04)", () => {
  const station = (overrides: Partial<StationFacts> = {}): StationFacts => ({
    id: 100,
    name: "Coriolis Station",
    allegiance: "galcop",
    isMainStation: true,
    scanClass: "CLASS_STATION",
    position: [0, 0, 0],
    orientation: [1, 0, 0, 0],
    port: [0, 0, 500],
    portUp: [0, 1, 0],
    collisionRadius: 1000,
    bounty: 0,
    hasHostileTarget: false,
    target: null,
    market: {},
    ...overrides,
  });
  /** The patrol #1 (and #2) in group 9 with the facts given. */
  const groupHost = (
    leader: number | null,
    ships: number[],
    stations: StationFacts[],
  ): AiHost =>
    hostOf(
      [ship(1, { group: 9 }), ship(2)],
      [{ id: 9, name: "station group", leader, ships }],
      { stations },
    );

  it("answers the members of its group: the group, no speed, its threat and the role it takes the player for", () => {
    const host = groupHost(
      100,
      [100, 1],
      [
        station({
          group: 9,
          engine: { threatAssessment: { full: 12.5, quick: 8 } },
        }),
      ],
    );
    const post = host.entity(100);
    const group = host.entity(1).group as Record<string, unknown>;
    expect(post.group).toBe(group);
    expect(group.leader).toBe(post);
    expect(group.ships).toEqual([post, host.entity(1)]);
    expect(post.maxSpeed).toBe(0);
    const script = post.AIScript as Record<string, Record<string, unknown>>;
    expect(script.oolite_intership?.oolite_player_role).toBe("player-unknown");
    expect(script.oolite_intership?.cargodemandpaid).toBeUndefined();
    const threat = post.threatAssessment as (full: boolean) => unknown;
    expect(host.withShip(1, () => [threat(true), threat(false)])).toEqual([
      12.5, 8,
    ]);
    expect([...host.missing]).toEqual([]);
  });

  it("answers nothing else: no threat without a fact, no controller, no write to its script, no group without one", () => {
    const host = groupHost(null, [1], [station()]);
    const post = host.entity(100);
    const script = post.AIScript as Record<string, Record<string, unknown>>;
    host.withShip(1, () => {
      (post.threatAssessment as (full: boolean) => unknown)(true);
      void script.oolite_priorityai;
      const intership = script.oolite_intership;
      if (intership !== undefined) {
        intership.cargodemanded = 3;
      }
      void post.group;
    });
    expect([...host.missing]).toEqual([
      "ship.threatAssessment (no engine answer)",
      "station.AIScript.oolite_priorityai",
      "station.AIScript.oolite_intership.cargodemanded (write)",
      "station.group (no group in the facts)",
    ]);
  });

  it.each([
    [
      "a station that is a member but not the leader",
      1,
      [1, 100],
      [station({ group: 9 })],
      /station #100 is a member but not its leader/,
    ],
    [
      "a station in a group without a leader",
      null,
      [100, 1],
      [station({ group: 9 })],
      /station #100 is a member but not its leader/,
    ],
    [
      "a leading station that is not the first ship",
      100,
      [1, 100],
      [station({ group: 9 })],
      /leader, station #100, is not its first ship/,
    ],
    [
      "a leading station that is not in the list",
      100,
      [1],
      [station({ group: 9 })],
      /leader, station #100, is not its first ship/,
    ],
    [
      "a second station",
      100,
      [100, 1, 101],
      [station({ group: 9 }), station({ id: 101, isMainStation: false })],
      /more than one station/,
    ],
    [
      "a leading station whose facts name no group",
      100,
      [100, 1],
      [station()],
      /station #100 does not name it as its group/,
    ],
    [
      "a station whose facts name a group it is not in",
      1,
      [1],
      [station({ group: 9 })],
      /station #100: it does not lead its group 9 as first ship/,
    ],
    [
      "a station whose facts name a group that is not there",
      1,
      [1],
      [station({ group: 8 })],
      /station #100: no facts group 8/,
    ],
  ] as const)("refuses %s", (_what, leader, ships, stations, message) => {
    expect(() => groupHost(leader, [...ships], [...stations])).toThrow(message);
  });

  it("a patrol reports in to a station and to nothing else", () => {
    const host = groupHost(100, [100, 1], [station({ group: 9 })]);
    const report = host.entity(1).patrolReportIn as (s: unknown) => unknown;
    expect(host.withShip(1, () => report(host.entity(100)))).toBeUndefined();
    expect([...host.missing]).toEqual([]);
    host.withShip(1, () => report(host.entity(2)));
    expect(host.missing.size).toBe(1);
  });
});

describe("ai-host: a station that runs its script (plan 25-06)", () => {
  type ScriptFacts = NonNullable<StationFacts["script"]>;
  const station = (
    script: Partial<ScriptFacts> = {},
    overrides: Partial<StationFacts> = {},
  ): StationFacts => ({
    id: 100,
    name: "Coriolis Station",
    allegiance: "galcop",
    isMainStation: true,
    scanClass: "CLASS_STATION",
    position: [0, 0, 0],
    orientation: [1, 0, 0, 0],
    port: [0, 0, 500],
    portUp: [0, 1, 0],
    collisionRadius: 1000,
    bounty: 0,
    hasHostileTarget: false,
    target: null,
    market: {},
    group: 9,
    script: {
      role: "station",
      alertLevel: 1,
      primaryRole: "station",
      energy: 25000,
      maxEnergy: 25000,
      accuracy: 5,
      scannerRange: 25600,
      equipment: ["EQ_ECM"],
      defenseTargets: [],
      launches: {},
      ...script,
    },
    ...overrides,
  });
  const GROUP = [
    { id: 9, name: "station group", leader: 100, ships: [100] },
  ] satisfies WorldFacts["groups"];
  const bystander = (id: number): ShipFacts => ship(id, { role: "none" });
  /** The host, the station, its calls, and the events its script receives. */
  const actor = (
    facts: StationFacts,
    ships: ShipFacts[] = [bystander(2), bystander(3)],
  ): {
    host: AiHost;
    post: Record<string, unknown>;
    call: (member: string, ...args: unknown[]) => unknown;
    events: unknown[][];
  } => {
    const host = hostOf(ships, GROUP, { stations: [facts] });
    const events: unknown[][] = [];
    host.bind(100, {
      global: { alertConditionChanged: () => undefined },
      start: () => undefined,
      wake: () => undefined,
      invoke: (name, args) => {
        events.push([name, ...args]);
      },
    });
    const post = host.entity(100);
    const call = (member: string, ...args: unknown[]): unknown =>
      host.withShip(100, () =>
        (post[member] as (...a: unknown[]) => unknown)(...args),
      );
    return { host, post, call, events };
  };

  it("is an actor beside the ships, and a passive station is none", () => {
    expect(
      hostOf([ship(1), bystander(2)], GROUP, {
        stations: [station()],
      }).aiShipIds(),
    ).toEqual([1, 100]);
    const passive = station();
    delete passive.script;
    expect(
      hostOf([ship(1)], GROUP, { stations: [passive] }).aiShipIds(),
    ).toEqual([1]);
  });

  it("without a target it goes up and down one level at a time, between green and red", () => {
    const { host, post, call, events } = actor(station());
    const levels = [
      "increaseAlertLevel",
      "increaseAlertLevel",
      "increaseAlertLevel",
      "decreaseAlertLevel",
      "decreaseAlertLevel",
      "decreaseAlertLevel",
    ].map((member) => {
      call(member);
      return post.alertCondition;
    });
    expect(levels).toEqual([2, 3, 3, 2, 1, 1]);
    expect(events).toEqual([
      ["alertConditionChanged", 2, 1],
      ["alertConditionChanged", 3, 2],
      ["alertConditionChanged", 2, 3],
      ["alertConditionChanged", 1, 2],
    ]);
    expect([...host.missing]).toEqual([]);
  });

  it("with a target the second step up does nothing: its computed condition is red at yellow already", () => {
    const { post, call } = actor(station({}, { target: 2 }));
    expect(post.hasHostileTarget).toBe(false);
    call("increaseAlertLevel");
    expect([post.alertCondition, post.hasHostileTarget]).toEqual([2, true]);
    call("increaseAlertLevel");
    expect(post.alertCondition).toBe(2);
  });

  it("below a quarter of its energy it does not go up", () => {
    const { post, call } = actor(station({ energy: 6249 }));
    call("increaseAlertLevel");
    expect(post.alertCondition).toBe(1);
  });

  it("keeps each defence target once and at most 24 of them", () => {
    const ships = Array.from({ length: 25 }, (_, i) => bystander(i + 1));
    const { host, post, call } = actor(station(), ships);
    for (const { id } of [...ships.slice(0, 2), ...ships]) {
      call("addDefenseTarget", host.entity(id));
    }
    expect(post.defenseTargets).toEqual(
      ships.slice(0, 24).map(({ id }) => host.entity(id)),
    );
  });

  it("answers a launch from the facts and nothing without one", () => {
    const { host, call } = actor(
      station(
        {
          alertLevel: 3,
          launches: { launchDefenseShip: "launched", launchPatrol: "refused" },
        },
        { target: 2, hasHostileTarget: true },
      ),
    );
    expect(call("launchDefenseShip")).toEqual(expect.anything());
    expect(call("launchPatrol")).toBeNull();
    expect([...host.missing]).toEqual([]);
    call("launchScavenger");
    expect([...host.missing]).toEqual([
      "station.launchScavenger (no launch answer)",
    ]);
  });

  it("reports what the stub does not model: a defence ship without a target, an unknown read and an unknown write", () => {
    const { host, post, call } = actor(
      station({ launches: { launchDefenseShip: "launched" } }),
    );
    call("launchDefenseShip");
    host.withShip(100, () => {
      void post.entityPersonality;
      post.reactToAIMessage = 1;
    });
    expect([...host.missing]).toEqual([
      "station.launchDefenseShip (no target)",
      "station.entityPersonality",
      "station.reactToAIMessage (write)",
    ]);
  });

  it("refuses a station without a group and a hasHostileTarget that its target and level do not give", () => {
    const alone = station();
    delete alone.group;
    expect(() => hostOf([], [], { stations: [alone] })).toThrow(
      /it runs a script and leads no group/,
    );
    for (const wrong of [
      station({ alertLevel: 1 }, { target: 2, hasHostileTarget: true }),
      station({ alertLevel: 2 }, { target: 2, hasHostileTarget: false }),
      station({ alertLevel: 3 }, { hasHostileTarget: true }),
    ]) {
      expect(() =>
        hostOf([bystander(2)], GROUP, { stations: [wrong] }),
      ).toThrow(/hasHostileTarget is not what its target and alert level give/);
    }
  });
});

describe("ai-host: owner and commodity (plan 25-04)", () => {
  it("answer the facts, a null included, and are a miss without one", () => {
    const host = hostOf([
      ship(1, { owner: 2 }),
      ship(2, { owner: null, commodity: "food" }),
      ship(3, { commodity: null }),
    ]);
    expect(host.entity(1).owner).toBe(host.entity(2));
    expect(host.entity(2).owner).toBeNull();
    expect(host.entity(2).commodity).toBe("food");
    expect(host.entity(3).commodity).toBeNull();
    expect([...host.missing]).toEqual([]);

    void host.entity(3).owner;
    void host.entity(1).commodity;
    expect([...host.missing]).toEqual([
      "ship.owner (no fact)",
      "ship.commodity (no fact)",
    ]);
  });

  it("an accepted escort is owned by its mother, a refused one by itself (ShipEntityAI.m:641-675)", () => {
    const host = hostOf(
      [
        ship(1, { maxEscorts: 1 }),
        ship(2, { primaryRole: "escort" }),
        ship(3, { primaryRole: "escort", owner: 1 }),
      ],
      [],
      { roleCategories: { "oolite-escort": ["escort"] } },
    );
    for (const id of [2, 3]) {
      host.withShip(id, () =>
        (host.entity(id).offerToEscort as (m: unknown) => unknown)(
          host.entity(1),
        ),
      );
    }
    expect(host.entity(2).owner).toBe(host.entity(1));
    expect(host.entity(3).owner).toBeNull();
    expect([...host.missing]).toEqual([]);
  });
});

describe("ai-host: a patrol's escorts (plan 25-04)", () => {
  it.each([
    ["police", 0, 16],
    ["hunter", 0, 16],
    ["police", 1, 1],
    ["police-witchpoint-patrol", 0, 0],
  ])(
    "a leader with the role %s and an escort count of %i takes %i wingmen",
    (primaryRole, maxEscorts, taken) => {
      const wings = Array.from({ length: 17 }, (_, i) => i + 2);
      const host = hostOf(
        [
          ship(1, { primaryRole, maxEscorts }),
          ...wings.map((id) => ship(id, { primaryRole: "wingman" })),
        ],
        [],
        { roleCategories: { "oolite-escort": ["wingman"] } },
      );
      const accepted = wings.filter(
        (id) =>
          host.withShip(id, () =>
            (host.entity(id).offerToEscort as (m: unknown) => unknown)(
              host.entity(1),
            ),
          ) === true,
      );
      expect(accepted).toEqual(wings.slice(0, taken));
    },
  );
});

describe.skipIf(NEEDS_TREE)("recorder against the pinned tree", () => {
  it("every scenario has a committed fixture and nothing else is committed", () => {
    expect(committedFixtureIds().sort()).toEqual(
      AI_SCENARIOS.map((s) => s.id).sort(),
    );
  });

  it.each(AI_SCENARIOS.map((s) => s.id))("%s reruns byte for byte", (id) => {
    const out = mkdtempSync(join(tmpdir(), "ai-record-"));
    try {
      const path = writeFixture(OOLITE_SRC, out, id);
      const committed = readFileSync(join(FIXTURE_DIR, `${id}.json`), "utf8");
      expect(readFileSync(path, "utf8")).toBe(committed);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });

  it("refuses a tree whose role AI is not the pinned file", () => {
    const tree = mkdtempSync(join(tmpdir(), "ai-pin-"));
    try {
      for (const file of AI_SCRIPT_FILES) {
        mkdirSync(dirname(join(tree, file)), { recursive: true });
        copyFileSync(join(OOLITE_SRC, file), join(tree, file));
      }
      const tampered = join(tree, AI_ROLE_FILES.trader);
      writeFileSync(tampered, `${readFileSync(tampered, "utf8")}\n// edit\n`);
      const first = AI_SCENARIOS[0];
      if (first === undefined) {
        throw new Error("no scenarios");
      }
      let error: unknown;
      try {
        recordAiScenario(tree, first);
      } catch (caught: unknown) {
        error = caught;
      }
      expect(error).toBeInstanceOf(AiPinError);
      expect((error as AiPinError).file).toBe(AI_ROLE_FILES.trader);
    } finally {
      rmSync(tree, { recursive: true, force: true });
    }
  });

  it("the file form parses back to the recorded fixture", () => {
    const first = AI_SCENARIOS[0];
    if (first === undefined) {
      throw new Error("no scenarios");
    }
    const fixture = recordAiScenario(OOLITE_SRC, first);
    expect(JSON.parse(fixtureText(fixture))).toEqual(fixture);
  });
});
