// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority AI's comms against the oracle (plan 23-15, D-09): the
 * `communicate` windows (`trader/comms-windows`), the distress helper
 * (`group/distress`) and the comms role draws (`pirate/fighter-follow-leader`),
 * recorded by running Oolite's own `oolite-priorityai.js` (pin 7437f22).
 *
 * Every send and suppress decision, every `commsMessage` template and every
 * draw site comes from a fixture's trace; `lastCommSent` and `lastCommHeard`
 * are the ticks of the oracle's last send and last heard message. The
 * synthetic checks (follower writes, the inanimate attack key, the player-role
 * flag) take their expected values from the Oolite source lines they cite.
 */

import { describe, expect, it } from "vitest";

import {
  broadcastAttackMessage,
  broadcastDistressMessage,
  communicate,
  communicationPersonalities,
  COMMS_SETTINGS,
  entityCommsParams,
  noteCommsHeard,
  setCommunicationsRole,
} from "../../../../src/sim/ai/priority/comms.js";
import {
  commsPersonality,
  commsRole,
  lastCommHeard,
  lastCommSent,
  ltcacheEntry,
  playerRoleKnown,
  readEntry,
  setCommsPersonality,
  setCommsRole,
  setLastCommSent,
  setPlayerRoleKnown,
  setPrimaryAggressor,
} from "../../../../src/sim/ai/priority/state.js";
import type { AiComponent, AiContext } from "../../../../src/sim/ai/types.js";
import type { EntityId } from "../../../../src/sim/world/ids.js";
import type { AiFixture } from "../../../oracles/ai/schema.js";
import {
  drawSites,
  fakeView,
  loadAiFixture,
  recordingControl,
  replayEval,
  scriptedRandom,
  startedComponent,
} from "./replay.js";
import type { ReplayCall } from "./replay.js";

/** One comms decision of the oracle, at the tick of the entry before it. */
interface CommsDecision {
  readonly tick: number;
  readonly ship: number;
  readonly key: string;
  readonly priority: number;
  readonly sent: boolean;
}

/** A step of a comms timeline: a decision, or a message the ship heard. */
type CommsStep =
  | ({ readonly kind: "decision" } & CommsDecision)
  | { readonly kind: "heard"; readonly tick: number; readonly ship: number };

/** The oracle's comms decisions and heard messages, in trace order, with their ticks. */
function commsSteps(fixture: AiFixture): CommsStep[] {
  const steps: CommsStep[] = [];
  let tick = fixture.ticks.first;
  for (const entry of fixture.trace) {
    if ("tick" in entry) tick = entry.tick;
    if (entry.type === "comms") {
      steps.push({
        kind: "decision",
        tick,
        ship: entry.ship,
        key: entry.key,
        priority: entry.priority,
        sent: entry.sent,
      });
    } else if (
      entry.type === "event" &&
      entry.name === "commsMessageReceived"
    ) {
      steps.push({ kind: "heard", tick, ship: entry.to });
    }
  }
  return steps;
}

/** The compiled keys the oracle's `commsMessage` calls name, `[key]` unwrapped, in order. */
function oracleTemplates(fixture: AiFixture, ship: number): string[] {
  return fixture.trace.flatMap((entry) => {
    if (entry.type !== "call" || entry.member !== "commsMessage") return [];
    if (entry.ship !== ship) return [];
    const [template] = entry.args;
    if (typeof template !== "string") return [];
    return [template.replace(/^\[(.*)\]$/, "$1")];
  });
}

/** A context of `ship` at `tick` over `ai`, recording its control calls. */
function contextAt(
  fixture: AiFixture,
  ship: number,
  tick: number,
  ai: AiComponent,
  components: ReadonlyMap<EntityId, AiComponent> = new Map(),
): { ctx: AiContext; calls: ReplayCall[] } {
  const control = recordingControl(fixture, { ship, tick });
  return {
    ctx: {
      self: ship,
      view: fakeView(fixture, tick, components),
      ctl: control.ctl,
      ai,
      random: () => {
        throw new Error("comms windows draw nothing");
      },
    },
    calls: control.calls,
  };
}

/** What a replay of a fixture's comms decisions saw. */
interface WindowsRun {
  readonly decisions: boolean[];
  readonly templates: string[];
  readonly lastSent: number;
  readonly lastHeard: number;
}

/**
 * Replay every comms decision of `ship` in `fixture` through `communicate`
 * with params `{}` (the scenario's synthetic calls) on one trader component,
 * and every heard message through `noteCommsHeard`.
 */
function replayWindows(fixture: AiFixture, ship: number): WindowsRun {
  const ai = startedComponent("replay", 0);
  setCommsRole(ai, "trader");
  const decisions: boolean[] = [];
  const templates: string[] = [];
  for (const step of commsSteps(fixture)) {
    if (step.ship !== ship) continue;
    const { ctx, calls } = contextAt(fixture, ship, step.tick, ai);
    if (step.kind === "heard") {
      noteCommsHeard(ctx);
      continue;
    }
    communicate(ctx, step.key, {}, step.priority);
    const sent = calls.filter((c) => c.member === "commsMessage");
    decisions.push(sent.length === 1);
    for (const call of sent) templates.push(String(call.args[1]));
  }
  return {
    decisions,
    templates,
    lastSent: lastCommSent(ai),
    lastHeard: lastCommHeard(ai),
  };
}

function oracleDecisions(fixture: AiFixture, ship: number): CommsDecision[] {
  return commsSteps(fixture).flatMap((s) =>
    s.kind === "decision" && s.ship === ship ? [s] : [],
  );
}

describe("communicate's windows (trader/comms-windows, :339-403)", () => {
  const fixture = loadAiFixture("trader/comms-windows");

  it("should send and suppress exactly as the oracle at priorities 2, 3 and 4", () => {
    // Act
    const run = replayWindows(fixture, 1);

    // Assert
    expect(run.decisions).toEqual(
      oracleDecisions(fixture, 1).map((d) => d.sent),
    );
  });

  it("should send the template the oracle sent each time", () => {
    // Act
    const run = replayWindows(fixture, 1);

    // Assert
    expect(run.templates).toEqual(oracleTemplates(fixture, 1));
    expect(run.templates).toHaveLength(4);
  });

  it("should end with lastCommSent and lastCommHeard at the oracle's last send and last heard message", () => {
    // Arrange
    const steps = commsSteps(fixture).filter((s) => s.ship === 1);
    const lastSend = steps
      .filter((s) => s.kind === "decision" && s.sent)
      .at(-1);
    const lastHeard = steps.filter((s) => s.kind === "heard").at(-1);

    // Act
    const run = replayWindows(fixture, 1);

    // Assert
    expect(run.lastSent).toBe(lastSend?.tick);
    expect(run.lastHeard).toBe(lastHeard?.tick);
    expect([run.lastSent, run.lastHeard]).toEqual([13282, 6000]);
  });
});

describe("the distress helper (group/distress, :674-685)", () => {
  const fixture = loadAiFixture("group/distress");

  it("should reproduce every comms decision of both traders", () => {
    for (const ship of [1, 2]) {
      // Act
      const run = replayWindows(fixture, ship);

      // Assert
      expect(run.decisions).toEqual(
        oracleDecisions(fixture, ship).map((d) => d.sent),
      );
    }
  });

  it("should broadcast once, then try the distress call at priority 2, held back inside the first 10 s", () => {
    // Arrange: the hit at tick 130 made #3 the primary aggressor.
    const ai = startedComponent("replay", 0);
    setCommsRole(ai, "trader");
    setPrimaryAggressor(ai, 3);
    const { ctx, calls } = contextAt(fixture, 1, 130, ai);
    const expected = oracleDecisions(fixture, 1).find(
      (d) => d.tick === 130 && d.key === "oolite_makeDistressCall",
    );

    // Act
    broadcastDistressMessage(ctx);

    // Assert: the oracle's call, its comms decision, and the long-term flag
    // the next think's entry holds (`oolite_sentDistressMessage: true`).
    expect(calls.map((c) => c.member)).toEqual(["broadcastDistressMessage"]);
    expect(calls[0]?.args).toEqual([1]);
    expect(expected).toMatchObject({ priority: 2, sent: false });
    expect(ltcacheEntry(ai, "sentDistressMessage")).toBe(1);
  });

  it("should do nothing a second time while the long-term flag holds", () => {
    // Arrange
    const ai = startedComponent("replay", 0);
    setCommsRole(ai, "trader");
    setPrimaryAggressor(ai, 3);
    broadcastDistressMessage(contextAt(fixture, 1, 130, ai).ctx);
    const { ctx, calls } = contextAt(fixture, 1, 134, ai);

    // Act
    broadcastDistressMessage(ctx);

    // Assert
    expect(calls).toEqual([]);
  });

  it("should send the distress call naming the aggressor once its window has passed", () => {
    // Arrange: 20 s on, the sender's first send.
    const ai = startedComponent("replay", 0);
    setCommsRole(ai, "trader");
    setPrimaryAggressor(ai, 3);
    const { ctx, calls } = contextAt(fixture, 1, 2400, ai);

    // Act
    broadcastDistressMessage(ctx);

    // Assert
    expect(calls.map((c) => c.member)).toEqual([
      "broadcastDistressMessage",
      "commsMessage",
    ]);
    expect(calls[1]?.args).toEqual([
      1,
      "oolite-comms-makeDistressCall",
      {
        oolite_entityClass: "#3",
        oolite_entityName: "#3",
        oolite_entityCrew: "#3",
      },
    ]);
    expect(lastCommSent(ai)).toBe(2400);
  });

  it("should send no distress call without a primary aggressor", () => {
    // Arrange
    const ai = startedComponent("replay", 0);
    setCommsRole(ai, "trader");
    const { ctx, calls } = contextAt(fixture, 1, 2400, ai);

    // Act
    broadcastDistressMessage(ctx);

    // Assert
    expect(calls.map((c) => c.member)).toEqual(["broadcastDistressMessage"]);
  });
});

describe("setCommunicationsRole (:478-555)", () => {
  const PMATCH_SITE = "Resources/Scripts/oolite-priorityai.js:492:23";
  const FOLLOWER_SITE = "Resources/Scripts/oolite-priorityai.js:543:37";

  it("should draw at :492 then once per other ship at :543 for a pirate leader, as the oracle (pirate/fighter-follow-leader)", () => {
    // Arrange: the leader's draws after its :1184 player-role draw.
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const sites = drawSites(fixture, 1);
    const from = sites.findIndex((d) => d.site === PMATCH_SITE);
    const own = sites.slice(from, from + 3);

    // Act
    const run = replayEval(
      fixture,
      { kind: "point", ship: 1, tick: 0, drawFrom: from },
      (ctx) => {
        setCommunicationsRole(ctx, "pirate", 0.9);
      },
    );

    // Assert
    expect(own.map((d) => d.site)).toEqual([
      PMATCH_SITE,
      FOLLOWER_SITE,
      FOLLOWER_SITE,
    ]);
    expect(run.draws).toEqual(own.map((d) => d.value));
    expect(commsRole(run.ai)).toBe("pirate");
    expect(commsPersonality(run.ai)).toBe("generic");
    // The followers had not started (Oolite's AIScript.oolite_priorityai
    // was not yet set), so nothing is written.
    expect(run.calls.filter((c) => c.member === "writeShared")).toEqual([]);
  });

  it("should draw once at :492 for a follower and not at :543 (pirate/fighter-follow-leader, ship 2)", () => {
    // Arrange
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const sites = drawSites(fixture, 2);
    const from = sites.findIndex((d) => d.site === PMATCH_SITE);

    // Act
    const run = replayEval(
      fixture,
      { kind: "point", ship: 2, tick: 0, drawFrom: from },
      (ctx) => {
        setCommunicationsRole(ctx, "pirate", 0.9);
      },
    );

    // Assert
    expect(run.draws).toEqual([sites[from]?.value]);
    expect(sites[from + 1]?.site).not.toBe(FOLLOWER_SITE);
  });

  it("should draw nothing for a role script that sets no personality match (the trader)", () => {
    // Arrange
    const fixture = loadAiFixture("trader/comms-windows");
    const ai = startedComponent("replay", 0);
    const random = scriptedRandom(fixture, 1);
    const { ctx } = contextAt(fixture, 1, 0, ai);

    // Act
    setCommunicationsRole({ ...ctx, random: random.random }, "trader", null);

    // Assert
    expect(random.drawn).toEqual([]);
    expect([commsRole(ai), commsPersonality(ai)]).toEqual([
      "trader",
      "generic",
    ]);
  });

  it("should write the leader's personality to each started follower of the role, field by field, last ship first (:538-552)", () => {
    // Arrange: both followers have started with the pirate role.
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const followers = new Map<EntityId, AiComponent>(
      [2, 3].map((id) => {
        const component = startedComponent("replay", 0);
        setCommsRole(component, "pirate");
        return [id, component];
      }),
    );
    const ai = startedComponent("replay", 0);
    const { ctx, calls } = contextAt(fixture, 1, 0, ai, followers);
    const draws = [0.5, 0.2, 0.3];

    // Act
    setCommunicationsRole(
      { ...ctx, random: () => draws.shift() ?? 1 },
      "pirate",
      0.9,
    );

    // Assert
    expect(calls.filter((c) => c.member === "writeShared")).toEqual([
      { member: "writeShared", args: [1, 3, "crp", "personality", "generic"] },
      { member: "writeShared", args: [1, 2, "crp", "personality", "generic"] },
    ]);
    expect(draws).toEqual([]);
  });

  it("should write no follower whose draw fails or whose role differs", () => {
    // Arrange: #3 draws 0.95 against 0.9; #2 has the escort role.
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const two = startedComponent("replay", 0);
    setCommsRole(two, "escort");
    const three = startedComponent("replay", 0);
    setCommsRole(three, "pirate");
    const ai = startedComponent("replay", 0);
    const { ctx, calls } = contextAt(
      fixture,
      1,
      0,
      ai,
      new Map([
        [2, two],
        [3, three],
      ]),
    );
    const draws = [0.5, 0.95, 0.1];

    // Act
    setCommunicationsRole(
      { ...ctx, random: () => draws.shift() ?? 1 },
      "pirate",
      0.9,
    );

    // Assert
    expect(calls.filter((c) => c.member === "writeShared")).toEqual([]);
  });

  it("should take the leader's personality and return when the leader has the role and a personality of its own (:500-510)", () => {
    // Arrange: ship 2's leader #1 is a started pirate with the personality "x".
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const leader = startedComponent("replay", 0);
    setCommsRole(leader, "pirate");
    setCommsPersonality(leader, "x");
    const ai = startedComponent("replay", 0);
    const { ctx, calls } = contextAt(fixture, 2, 0, ai, new Map([[1, leader]]));
    const draws = [0.5];

    // Act
    setCommunicationsRole(
      { ...ctx, random: () => draws.shift() ?? 1 },
      "pirate",
      0.9,
    );

    // Assert
    expect(commsPersonality(ai)).toBe("x");
    expect(draws).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("should keep a personality the role lists without drawing", () => {
    // Arrange: a personality the role lists and not "generic" (:487); only
    // `_thargoid` has one ("thargoid", :6714).
    const fixture = loadAiFixture("pirate/fighter-follow-leader");
    const ai = startedComponent("replay", 0);
    setCommsPersonality(ai, "thargoid");
    const { ctx } = contextAt(fixture, 1, 0, ai);

    // Act
    setCommunicationsRole(ctx, "_thargoid", 0.9);

    // Assert: the throwing random of contextAt proves no draw.
    expect([commsRole(ai), commsPersonality(ai)]).toEqual([
      "_thargoid",
      "thargoid",
    ]);
  });

  it("should list at most one personality per role, so the entityPersonality pick (:521-535) stays unreachable", () => {
    // A tripwire: a second personality for a role needs Oolite's
    // `entityPersonality`, which Wegolite does not model yet.
    for (const role of Object.keys(COMMS_SETTINGS)) {
      expect(communicationPersonalities(role).length).toBeLessThanOrEqual(1);
    }
    expect(communicationPersonalities("trader")).toEqual(["generic"]);
    expect(communicationPersonalities("escort")).toEqual([]);
  });
});

describe("the comms helpers", () => {
  const fixture = loadAiFixture("trader/comms-windows");

  it("should give the three entity params as references to a ship, and none for no entity (:795-835)", () => {
    // Arrange
    const { ctx } = contextAt(fixture, 1, 0, startedComponent("replay", 0));

    // Act
    const params = entityCommsParams(ctx, 2);
    const none = entityCommsParams(ctx, 0);

    // Assert
    expect(params).toEqual({
      oolite_entityClass: "#2",
      oolite_entityName: "#2",
      oolite_entityCrew: "#2",
    });
    expect(none).toEqual({});
  });

  it("should name the attack key by the target's scan class (:661-671)", () => {
    // Arrange: `_thargoid`/`thargoid` is the only role with an attack key
    // (`oolite_continuingAttack`, :6715), so the key choice is observable.
    const ai = startedComponent("replay", 0);
    setCommsRole(ai, "_thargoid");
    setCommsPersonality(ai, "thargoid");
    const at = contextAt(fixture, 1, 20_000, ai);

    // Act: #2 is CLASS_NEUTRAL, the station #100 is not inanimate either.
    broadcastAttackMessage(at.ctx, 2, "continuing", 4);

    // Assert
    expect(at.calls.map((c) => c.args[1])).toEqual(["thargoid_curses"]);
  });

  it("should send nothing for an attack key with no template (beginning, :6681-6719)", () => {
    // Arrange
    const ai = startedComponent("replay", 0);
    setCommsRole(ai, "_thargoid");
    setCommsPersonality(ai, "thargoid");
    const at = contextAt(fixture, 1, 20_000, ai);

    // Act
    broadcastAttackMessage(at.ctx, 2, "beginning", 4);

    // Assert
    expect(at.calls).toEqual([]);
    expect(lastCommSent(ai)).toBe(0);
  });

  it("should leave lastCommSent as it was when the template is empty", () => {
    // Arrange
    const ai = startedComponent("replay", 0);
    setLastCommSent(ai, 5);
    const at = contextAt(fixture, 1, 20_000, ai);

    // Act: generic/generic has no makeDistressCall.
    communicate(at.ctx, "oolite_makeDistressCall", {}, 1);

    // Assert
    expect(at.calls).toEqual([]);
    expect(lastCommSent(ai)).toBe(5);
  });

  it("should leave comm entry 2 (playerRoleKnown) as it was after a send and a receive, for both values", () => {
    for (const known of [false, true]) {
      // Arrange
      const ai = startedComponent("replay", 0);
      setCommsRole(ai, "trader");
      setPlayerRoleKnown(ai, known);
      const at = contextAt(fixture, 1, 20_000, ai);

      // Act
      communicate(at.ctx, "oolite_makeDistressCall", {}, 2);
      noteCommsHeard(at.ctx);

      // Assert
      expect(at.calls.map((c) => c.member)).toEqual(["commsMessage"]);
      expect([
        readEntry(ai, "lastCommSent"),
        readEntry(ai, "lastCommHeard"),
      ]).toEqual([20_000, 20_000]);
      expect(playerRoleKnown(ai)).toBe(known);
    }
  });
});
