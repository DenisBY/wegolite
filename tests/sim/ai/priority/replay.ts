// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The replay harness of the priority-AI port (Phase 23, plan 23-08): every
 * port plan (23-11 to 23-23, 23-33) replays one ported function, or a whole
 * start, against an oracle fixture recorded from Oolite's own scripts
 * (`tests/oracles/ai/`, plan 23-03).
 *
 * - `loadAiFixture` parses a fixture with `AiFixtureSchema`.
 * - `fakeView(fixture, tick)` answers every `WorldView` member from the
 *   fixture's facts (with the scenario's fact changes up to `tick` applied).
 *   It is typed `WorldView`, so a member a later plan adds fails typecheck
 *   here until that plan answers it.
 * - `recordingControl(fixture, options)` is a Proxy that records every
 *   control call, so a later `ShipControl` member needs no harness edit. A
 *   member the oracle recorded a return value for (`exitSystem`,
 *   `offerToEscort`) returns that value. A self-addressed event the oracle
 *   delivered nested in that call (`shipWitchspaceBlocked` from `exitSystem`,
 *   `helpRequestReceived` from `requestHelpFromGroup`, `escortAccepted` from
 *   `offerToEscort`, `shipTargetLost` from a target clear) is delivered to the
 *   replayed module's own `onEvent` on the same context before the call
 *   returns, as plan 23-11's inline sink does under D-21 (round-2 R2-H3).
 *   `scheduleWake` also applies the world's earlier-wins rule to the
 *   component when one is given.
 * - `scriptedRandom(fixture, ship)` returns the ship's recorded
 *   `Math.random()` values in order and counts them; the engine draws
 *   (`engineDraws`, `randf()` in the C) are never fed to it.
 * - `replayEval(fixture, at, fn)` restores a recorded eval entry's state (or
 *   starts from a given point), runs one function on a fresh context, and
 *   returns the result, the draws, the params and the calls for comparison.
 *   With `targetSets` (plan 23-22) a `setTarget` call is matched against the
 *   actor's recorded target sets and delivers the self-addressed events the
 *   oracle recorded right after each (round-2 R2-H3).
 * - `replayTimeline(fixture)` (plan 23-23) replays every ship with a ported
 *   tree through the whole fixture, tick by tick, under the world step's
 *   delivery rules, and compares each think with the oracle's (the
 *   comparison unit of review round 1; see its section below), returning
 *   the first divergence and the residual list.
 *
 * The oracle side never imports Wegolite code; this harness is the bridge.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  NO_ENTITY,
  type AiEquipmentKey,
  type BehaviourId,
  type EntityId,
  type ScanClass,
  BEHAVIOUR_IDS,
  SCAN_CLASSES,
} from "../../../../src/sim/world/ids.js";
import {
  AI_EVENT_NAMES,
  type AiComponent,
  type AiContext,
  type AiEvent,
  type AiEventName,
  type AiModule,
  type ParamValue,
} from "../../../../src/sim/ai/types.js";
import { BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours.js";
import { LAW_BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours-law.js";
import { PIRATE_BEHAVIOURS } from "../../../../src/sim/ai/priority/behaviours-pirate.js";
import {
  makePriorityAi,
  reconsider,
  reconsiderIn,
  reconsiderNow,
  setPriorities,
  startPriority,
  type PriorityCondition,
  type PriorityEntry,
  type PriorityList,
  type PriorityPathStep,
  type PriorityStep,
  type PriorityTables,
} from "../../../../src/sim/ai/priority/engine.js";
import { TREE_CONSTANTS } from "../../../../src/sim/ai/priority/flags.js";
import {
  pirateFreighterTreeFor,
  pirateInterceptorTreeFor,
  pirateStartBranch,
  policeTreeFor,
  SHUTTLE_TREE_ID,
  traderTreeFor,
} from "../../../../src/sim/ai/priority/trees.js";
import type { PirateStartBranch } from "../../../../src/sim/ai/priority/trees.js";
import {
  createPriorityAi,
  PRIORITY_TABLES,
} from "../../../../src/sim/ai/priority.js";
import { MAX_AI_TICK, wakeTickAfter } from "../../../../src/sim/ai/time.js";
import {
  assistedPolice,
  markOffender,
  mayRaiseBountyProperty,
  OFFENCE_ATTACKED_INNOCENT,
  OFFENCE_ATTACKED_POLICE,
  OFFENCE_SEEN_BY_POLICE,
} from "../../../../src/sim/law/legal-status.js";
import type {
  DockingInstructions,
  ScriptOffence,
  ShipControl,
} from "../../../../src/sim/world/control.js";
import { ESCAPE_CAPSULE_KEY } from "../../../../src/sim/world/capsule.js";
import { MAX_AI_INLINE_DEPTH } from "../../../../src/sim/world/limits.js";
import { readSharedParam } from "../../../../src/sim/world/view-impl.js";
import type {
  BodyView,
  CargoSpaceView,
  ShipStatus,
  ShipSystemsView,
  ShipView,
  StationAllegiance,
  SharedParamValues,
  SystemInfoView,
  WorldView,
  WormholeView,
} from "../../../../src/sim/world/view.js";
import {
  identity,
  length,
  rotate,
  scale,
  sub,
} from "../../../../src/sim/math.js";
import type { Vec3 } from "../../../../src/sim/math.js";
import type { LocationCode } from "../../../../src/sim/world/placement.js";
import {
  AiFixtureSchema,
  type AiFixture,
  type AiValue,
  type ShipFacts,
  type StationFacts,
  type TraceEntry,
} from "../../../oracles/ai/schema.js";
import {
  addDefenseTarget,
  cargoDemand,
  clearDefenseTargets,
  isPriorityBuilt,
  isStarted,
  playerRole,
  primaryAggressor,
  readEntry,
  readSlot,
  removeDefenseTarget,
  setCargoDemand,
  setPlayerRole,
  setPrimaryAggressor,
  setCacheEntry,
  setCachedOdds,
  setCachedPosition,
  setDockingClearPos,
  setHeldWormhole,
  setLtcacheEntry,
  setWormholeTargetUntil,
  wormholeTargetUntil,
  writeConstructorState,
  writeEntry,
  witchspaceDestinationEntry,
  witchspaceDestinationOf,
  writeSlot,
  type CacheEntryName,
  type CargoDemandField,
  type LtcacheEntryName,
  type PriorityEntryName,
} from "../../../../src/sim/ai/priority/state.js";

/** The fake view's player id: outside every fixture's ship and station ids. */
export const FAKE_PLAYER_ID = 0x7ffffff0;
/** The fake view's planet and sun ids. */
export const FAKE_PLANET_ID = 0x7ffffff1;
export const FAKE_SUN_ID = 0x7ffffff2;

/** Oolite's `SCANNER_MAX_RANGE` (`ShipEntity.h`). */
const SCANNER_MAX_RANGE = 25600;

/**
 * The statuses of a ship that has left the universe (dead, or docked and
 * retired). A ship that jumped out stays visible here, as Oolite keeps it
 * readable in `STATUS_ENTERING_WITCHSPACE`, although Wegolite's world retires
 * it at once (D-02; FIDELITY "Escort release when the leader dies"). The view
 * is Oolite's so the replay judges the port's decisions, not the stand-in
 * (Phase 23 gate test consensus Q2, 3 to 2).
 */
const GONE_STATUSES: readonly string[] = ["STATUS_DEAD", "STATUS_DOCKED"];

/** The recorded statuses a live ship of the view can carry (`WorldView.shipStatus`, plan 25-14). */
const LIVE_STATUSES: readonly ShipStatus[] = [
  "STATUS_IN_FLIGHT",
  "STATUS_LAUNCHING",
  "STATUS_EXITING_WITCHSPACE",
];

/**
 * The two kinds of member list the recording harness keeps as an
 * `OOShipGroup` array (`tools/ai-harness/ai-host.ts:96-130`): a facts
 * group's, from its record's `ships`, and a founder's escort list, from the
 * founder and its `escorts` fact.
 */
type MemberList =
  | { readonly kind: "facts-group"; readonly ships: readonly EntityId[] }
  | { readonly kind: "escort-list"; readonly founder: EntityId };

/**
 * `ids` without `id` as Oolite's `OOShipGroup removeShip:` leaves its array
 * (`OOShipGroup.m:268-296`, the harness's `GroupState.remove`): the last
 * member moves into the removed one's index. `ids` itself when it does not
 * hold `id`.
 */
export function swapRemoved(
  ids: readonly EntityId[],
  id: EntityId,
): readonly EntityId[] {
  const at = ids.indexOf(id);
  if (at < 0) return ids;
  const rest = ids.slice(0, -1);
  const last = ids[ids.length - 1];
  if (last !== undefined && at < rest.length) rest[at] = last;
  return rest;
}

/** A recorded `{ ref: "group:N" }` as N; NO_ENTITY for anything else (`null`, a group left). */
export function groupRefId(value: AiValue | undefined): EntityId {
  if (typeof value !== "object" || value === null || !("ref" in value)) {
    return NO_ENTITY;
  }
  const match = /^group:(\d+)$/.exec(value.ref);
  return match === null ? NO_ENTITY : Number(match[1]);
}

/** Parse a fixture under `tests/oracles/ai/fixtures/`, e.g. `core/first-wake`. */
export function loadAiFixture(id: string): AiFixture {
  const path = join(process.cwd(), "tests/oracles/ai/fixtures", `${id}.json`);
  return AiFixtureSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

// ---------------------------------------------------------------------------
// The view

/** The ship facts of `id` at `tick`: the scenario's changes up to it applied in order. */
export function shipFactsAt(
  fixture: AiFixture,
  id: number,
  tick: number,
): ShipFacts | undefined {
  const base = fixture.facts.ships.find((ship) => ship.id === id);
  if (base === undefined) return undefined;
  let facts: ShipFacts = base;
  for (const change of fixture.changes) {
    if (change.ship !== id || change.tick > tick) continue;
    const defined = Object.fromEntries(
      Object.entries(change).filter(
        ([key, value]) =>
          key !== "tick" && key !== "ship" && value !== undefined,
      ),
    );
    facts = { ...facts, ...defined };
  }
  return facts;
}

function vec3(v: readonly [number, number, number]): Vec3 {
  return { x: v[0], y: v[1], z: v[2] };
}

function scanClassOf(name: string): ScanClass {
  return (SCAN_CLASSES as readonly string[]).includes(name)
    ? (name as ScanClass)
    : "CLASS_NOT_SET";
}

function behaviourOf(name: string): BehaviourId {
  const bare = name.replace(/^BEHAVIOUR_/, "");
  return (BEHAVIOUR_IDS as readonly string[]).includes(bare)
    ? (bare as BehaviourId)
    : "IDLE";
}

const ALLEGIANCES: readonly StationAllegiance[] = [
  "galcop",
  "hunter",
  "neutral",
  "pirate",
  "thargoid",
];

/** What another ship reads of a station's script (`ai-host.ts`, plan 25-04). */
const STATION_SHARED: Partial<SharedParamValues> = {
  prole: "player-unknown",
};

/**
 * A `WorldView` over the fixture's facts at `tick`. Ship and station ids are
 * the fixture's; the player, planet and sun get the `FAKE_*` ids.
 *
 * The plan 23-34 members read the recorded facts: `alertCondition`,
 * `hasHostileTarget`, `isFleeing`, `maxEscorts`, the escorts and the defense
 * targets per ship (ids the view knows only), the facts groups' ships,
 * `player.roleWeights` and `player.score`. `sharedParam` reads the AI
 * components the replay holds (`components`, by ship id) under the world's
 * own rule (`readSharedParam`); a ship without one reads `undefined`.
 *
 * The plan 23-38 members: `ship(id).maxSpeed` is the facts' `maxSpeed`;
 * `threatAssessment` is the ship's recorded engine answer
 * (`engine.threatAssessment`, full or quick), the player's through
 * `facts.player.ship`; the planet, the sun and an unknown id answer 0, and a
 * ship or station without a recorded answer throws, naming the fixture and
 * the id, rather than guess. `roleInCategory` and `shipInRoleCategory` (with
 * the ship's primary role) read `facts.roleCategories`, false for a category
 * the facts do not list. `scanner(self, true)` skips `CLASS_CARGO` and
 * `CLASS_ROCK` bodies (`ShipEntity.m:8486-8526`).
 *
 * Plan 23-12: the player's ship among the facts (`facts.player.ship`) is the
 * view's `playerId`, a `player` body that `ship` does not answer (the real
 * view's rule), with its target as the ident target and its bounty as the
 * legal status. A ship whose status is `STATUS_DEAD` or `STATUS_DOCKED` has
 * left the universe and the view no longer sees it (a dead facts-group leader
 * reads none, the weak leader). A ship with escorts and no facts group
 * founds its escort group: its `groupId` is its own id, each escort's
 * `groupId` and `ownerId` are the mother's, and `groupLeader` and
 * `groupMembers` answer for that id (`ShipEntity.m:1588-1592`, Wegolite's
 * rule in `src/sim/world/requests.ts`). The view models neither the owner
 * nor the group of a facts-group mother's escorts (`motherOf` requires the
 * mother's `group` to be null); it lists them only in `escortsOf`.
 *
 * Plan 23.1-24 (owner decision 2026-12-05, "as in Oolite"; R13-M1):
 * `groupMembers` and `escortsOf` list their members in the recording
 * harness's order, which is Oolite's `OOShipGroup` array
 * (`tools/ai-harness/ai-host.ts:96-130`). The view replays two kinds of
 * member list at its tick (`harnessOrderOf`):
 * - a facts group's list starts from its record's `ships` and only loses
 *   ships: each change up to the tick that takes a ship to `STATUS_DEAD` or
 *   `STATUS_DOCKED` swap-removes it, the list's last member taking its index
 *   (`OOShipGroup.m:285`; `ai-host.ts:2462-2470`). Its members are the
 *   record's `ships` the view sees.
 * - an escort list belongs to every ship with an `escorts` fact, facts group
 *   or not (the harness builds an escort group for any founder and makes it
 *   the founder's group only when the founder has none,
 *   `ai-host.ts:1941-1968`). It starts as the founder followed by its
 *   `escorts`, is reset to the founder followed by the new escorts at each
 *   `escorts` change of the founder, and loses its gone ships by the same
 *   swap; within one change the reset comes before the status, as
 *   `applyChange` applies them (`ai-host.ts:2456-2470`). `escortsOf(id)` is
 *   that list without the founder, while the view sees `id`; a founder with
 *   no facts group reads it as its group, whose members are the ships
 *   `groupIdOf` places there.
 * A jumped ship stays listed (it is not gone; the harness keeps it).
 *
 * Plan 23-14 (D-15): `holdComposition` is the ship's `cargoList` fact (the
 * oracle takes the hold as a scenario fact) and `marketCommodity` the main
 * station's market entry.
 *
 * Plan 25-07: `markedForFines` is the ship's fact of that name, false when it
 * has none, a ship's `radius` its `collisionRadius`, 0 when it has none, and
 * its `ownerId` its `owner`, else the mother it escorts. A
 * station, which is a ship to Oolite's AI, answers from its own facts as a
 * group's leader, `stationTarget` (the main station's), `hasHostileTarget`,
 * `threatAssessment` (its recorded answer) and `sharedParam` (the player role
 * the recorder gives its script, `player-unknown`).
 */
export function fakeView(
  fixture: AiFixture,
  tick: number,
  components: ReadonlyMap<EntityId, AiComponent> = new Map(),
): WorldView {
  const facts = fixture.facts;
  // Plan 23-12: the player's ship among the facts is the view's player
  // (Oolite's `isPlayer`), else the fake id.
  const playerId = facts.player.ship ?? FAKE_PLAYER_ID;
  // A dead or docked ship has left the universe (Wegolite retires it), so
  // the view no longer sees it (plan 23-12).
  const ship = (id: EntityId): ShipFacts | undefined => {
    const f = shipFactsAt(fixture, id, tick);
    return f === undefined || GONE_STATUSES.includes(f.status) ? undefined : f;
  };
  const station = (id: EntityId): StationFacts | undefined =>
    facts.stations.find((s) => s.id === id);

  // Plan 23-12: a ship with escorts and no facts group shares its escort
  // group as its group (`ShipEntity.m:1588-1592`), Wegolite's rule that the
  // ship founds the group its escorts join (`groupId` its own id, each
  // escort's `ownerId` the mother; `src/sim/world/requests.ts`).
  const motherOf = (id: EntityId): EntityId => {
    const own = shipFactsAt(fixture, id, tick);
    if (own === undefined || own.group !== null) return NO_ENTITY;
    const mother = facts.ships.find(
      (s) =>
        shipFactsAt(fixture, s.id, tick)?.escorts.includes(id) === true &&
        shipFactsAt(fixture, s.id, tick)?.group === null,
    );
    return mother?.id ?? NO_ENTITY;
  };
  const foundsEscortGroup = (id: EntityId): boolean => {
    const own = shipFactsAt(fixture, id, tick);
    return own !== undefined && own.group === null && own.escorts.length > 0;
  };
  const groupIdOf = (id: EntityId, f: ShipFacts): EntityId =>
    f.group ?? (foundsEscortGroup(id) ? id : motherOf(id));

  /**
   * A member list in the recording harness's order at the view's tick
   * (Oolite's `OOShipGroup` array; see the doc above): the changes
   * `shipFactsAt` applies (`change.tick <= tick`), in fixture order, each
   * with its `escorts` reset of an escort list first and its gone status
   * second (`ai-host.ts:2456-2470`). An escort list that never had escorts
   * reads empty, as the harness builds no escort group for it.
   */
  const harnessOrderOf = (list: MemberList): readonly EntityId[] => {
    let members: readonly EntityId[] | undefined;
    if (list.kind === "facts-group") {
      members = [...list.ships];
    } else {
      const escorts =
        facts.ships.find((s) => s.id === list.founder)?.escorts ?? [];
      members = escorts.length > 0 ? [list.founder, ...escorts] : undefined;
    }
    for (const change of fixture.changes) {
      if (change.tick > tick) continue;
      if (
        list.kind === "escort-list" &&
        change.ship === list.founder &&
        change.escorts !== undefined &&
        (members !== undefined || change.escorts.length > 0)
      ) {
        members = [list.founder, ...change.escorts];
      }
      if (
        members !== undefined &&
        change.status !== undefined &&
        GONE_STATUSES.includes(change.status)
      ) {
        members = swapRemoved(members, change.ship);
      }
    }
    return members ?? [];
  };

  const shipView = (id: EntityId): ShipView | undefined => {
    const f = ship(id);
    if (f === undefined || id === playerId) return undefined;
    return {
      id,
      kind: "ship",
      scanClass: scanClassOf(f.scanClass),
      position: vec3(f.position),
      orientation: identity(),
      speed: f.speed,
      totalSpeed: f.speed,
      velocity: { x: 0, y: 0, z: -f.speed },
      radius: f.collisionRadius ?? 0,
      behaviour: behaviourOf(f.behaviour),
      targetId: f.target ?? NO_ENTITY,
      destination: vec3(f.position),
      desiredRange: 0,
      desiredSpeed: 0,
      bounty: f.bounty,
      role: f.primaryRole,
      groupId: groupIdOf(id, f),
      energy: f.energy,
      maxEnergy: f.maxEnergy,
      cargo: f.cargoSpaceUsed,
      accuracy: f.accuracy,
      escortSlot: 0,
      ownerId: f.owner ?? motherOf(id),
      maxSpeed: f.maxSpeed,
      // Plan 25-10: what a pod holds; an empty pod has no commodity.
      ...(typeof f.commodity === "string" ? { commodity: f.commodity } : {}),
      // Plan 32-06: the view's capsule fact, Oolite's primary role test
      // (`oolite-shuttleAI.js:37`).
      ...(f.primaryRole === ESCAPE_CAPSULE_KEY ? { escapeCapsule: true } : {}),
    };
  };

  const body = (id: EntityId): BodyView | undefined => {
    const s = shipView(id);
    if (s !== undefined) return s;
    const p = id === playerId ? ship(id) : undefined;
    if (p !== undefined) {
      return {
        id,
        kind: "player",
        scanClass: scanClassOf(p.scanClass),
        position: vec3(p.position),
        orientation: identity(),
        speed: p.speed,
        totalSpeed: p.speed,
        velocity: { x: 0, y: 0, z: -p.speed },
        radius: p.collisionRadius ?? 0,
      };
    }
    const st = station(id);
    if (st !== undefined) {
      const [w, x, y, z] = st.orientation;
      return {
        id,
        kind: "station",
        scanClass: scanClassOf(st.scanClass),
        position: vec3(st.position),
        orientation: { w, x, y, z },
        speed: 0,
        totalSpeed: 0,
        velocity: { x: 0, y: 0, z: 0 },
        radius: st.collisionRadius,
      };
    }
    if (id === FAKE_PLANET_ID && facts.planet !== null) {
      return {
        id,
        kind: "planet",
        scanClass: "CLASS_NO_DRAW",
        position: vec3(facts.planet.position),
        orientation: identity(),
        speed: 0,
        totalSpeed: 0,
        velocity: { x: 0, y: 0, z: 0 },
        radius: facts.planet.radius,
      };
    }
    if (id === FAKE_SUN_ID && facts.sun !== null) {
      return {
        id,
        kind: "sun",
        scanClass: "CLASS_NO_DRAW",
        position: vec3(facts.sun.position),
        orientation: identity(),
        speed: 0,
        totalSpeed: 0,
        velocity: { x: 0, y: 0, z: 0 },
        radius: facts.sun.radius,
      };
    }
    return undefined;
  };

  const allIds = (): EntityId[] => [
    ...facts.ships.map((s) => s.id),
    ...facts.stations.map((s) => s.id),
    ...(facts.planet === null ? [] : [FAKE_PLANET_ID]),
    ...(facts.sun === null ? [] : [FAKE_SUN_ID]),
  ];

  const within = (
    self: EntityId,
    range: number,
    strict: boolean,
    keep: (id: EntityId) => boolean = () => true,
  ) => {
    const from = body(self);
    if (from === undefined || !(range >= 0)) return [];
    return allIds()
      .filter((id) => id !== self && keep(id))
      .map((id) => {
        const other = body(id);
        return {
          id,
          d:
            other === undefined
              ? Infinity
              : length(sub(other.position, from.position)),
        };
      })
      .filter(({ d }) => (strict ? d < range : d <= range))
      .sort((a, b) => a.d - b.d || a.id - b.id)
      .map(({ id }) => id);
  };

  const roleInCategory = (role: string, category: string): boolean => {
    const categories = facts.roleCategories;
    if (categories === undefined || !Object.hasOwn(categories, category)) {
      return false;
    }
    return categories[category]?.includes(role) ?? false;
  };

  const threatAssessment = (id: EntityId, full: boolean): number => {
    const shipId =
      id === FAKE_PLAYER_ID || id === playerId ? facts.player.ship : id;
    const f = shipId === undefined ? undefined : ship(shipId);
    if (f === undefined && station(id) === undefined) return 0;
    const answer = (f ?? station(id))?.engine?.threatAssessment;
    if (answer === undefined) {
      throw new Error(
        `fakeView(${fixture.scenario.id}): no recorded threatAssessment for id ${String(id)}`,
      );
    }
    return full ? answer.full : answer.quick;
  };

  /**
   * Plan 23.1-07: `damageAssessment` is the ship's recorded engine answer
   * (`engine.damageAssessment`), so a replay compares against Oolite's own
   * count; a ship the view sees without a recorded answer throws, naming the
   * fixture and the id, rather than guess. The player, the stations, the
   * planet, the sun and an unknown id answer 0, the real view's rule.
   */
  const damageAssessment = (id: EntityId): number => {
    if (id === playerId) return 0;
    const f = ship(id);
    if (f === undefined) return 0;
    const answer = f.engine.damageAssessment;
    if (answer === undefined) {
      throw new Error(
        `fakeView(${fixture.scenario.id}): no recorded damageAssessment for id ${String(id)}`,
      );
    }
    return answer;
  };

  /**
   * Plan 23.1-08: `distanceTravelled` is the ship's recorded
   * `distanceTravelled` fact (the odometer Oolite's `conditionPatrolIsOver`
   * read); a ship the view sees without one throws, naming the fixture and
   * the id, rather than guess. The player, the stations, the planet, the sun
   * and an unknown id answer 0, the real view's rule.
   */
  const distanceTravelled = (id: EntityId): number => {
    if (id === playerId) return 0;
    const f = ship(id);
    if (f === undefined) return 0;
    if (f.distanceTravelled === undefined) {
      throw new Error(
        `fakeView(${fixture.scenario.id}): no recorded distanceTravelled for id ${String(id)}`,
      );
    }
    return f.distanceTravelled;
  };

  /**
   * Plan 23.1-08: `locationFromCode` answers the engine's recorded point for
   * the code (`facts.system.locations`, the recorder's `LURK_LOCATIONS`) and
   * never calls `random`: Oolite drew it from the engine's generator, not
   * the AI's `Math.random`, so the recorded draw sequence stays exact. A code
   * the recorder did not answer throws, naming the fixture and the code.
   */
  const locationFromCode = (code: LocationCode): Vec3 => {
    const point = facts.system.locations?.[code];
    if (point === undefined) {
      throw new Error(
        `fakeView(${fixture.scenario.id}): no recorded location for ${code}`,
      );
    }
    return vec3(point);
  };

  /**
   * Phase 30 (D-05): `heatInsulation` is the ship's recorded
   * `heatInsulation` fact, else 1, the pristine value every entity starts
   * with (Oolite's `conditionSunskimPossible` is false at 1;
   * `trader/sun-skim` records a courier's 6, plan 30-10).
   */
  const heatInsulation = (id: EntityId): number =>
    ship(id)?.heatInsulation ?? 1;

  /**
   * Phase 30 (D-05, plan 30-10): `randomSpatial` stands for Oolite's
   * `Vector3D.random()` and answers the engine's recorded vector
   * (`facts.system.randomVector`). It never calls `random`: Oolite drew the
   * vector from the engine's generator, not the AI's `Math.random`, so the
   * recorded draw sequence stays exact; only the real view takes a draw. A
   * fixture with no recorded vector throws, naming the fixture, as an
   * unanswered location code does.
   */
  const randomSpatial = (): Vec3 => {
    const at = facts.system.randomVector;
    if (at === undefined) {
      throw new Error(
        `fakeView(${fixture.scenario.id}): no recorded Vector3D.random() answer`,
      );
    }
    return vec3(at);
  };

  const isUnpowered = (id: EntityId): boolean => {
    const scanClass = body(id)?.scanClass;
    return scanClass === "CLASS_CARGO" || scanClass === "CLASS_ROCK";
  };

  const neighbour = (id: number) =>
    facts.system.neighbours.find((n) => n.id === id);

  /** A fresh list of the ids the view knows, in the facts' order. */
  const known = (ids: readonly EntityId[]): EntityId[] =>
    ids.filter((id) => body(id) !== undefined);

  /** A facts group's leader (weak: a dead one reads none), or the founder of an escort group. */
  const groupLeaderOf = (groupId: EntityId): EntityId => {
    const record = facts.groups.find((g) => g.id === groupId);
    const leader =
      record !== undefined
        ? (record.leader ?? NO_ENTITY)
        : foundsEscortGroup(groupId)
          ? groupId
          : NO_ENTITY;
    return ship(leader) === undefined && station(leader) === undefined
      ? NO_ENTITY
      : leader;
  };

  /** A facts group's stored leader, dead or retired included, or the founder of an escort group. */
  const groupRecordLeaderOf = (groupId: EntityId): EntityId => {
    const record = facts.groups.find((g) => g.id === groupId);
    if (record !== undefined) return record.leader ?? NO_ENTITY;
    return foundsEscortGroup(groupId) ? groupId : NO_ENTITY;
  };

  /**
   * A group's members the view sees, in the harness's order (Oolite's
   * `OOShipGroup` array): a facts group's list of its record's `ships`, or
   * for a founder with no facts group its escort list, keeping the ships
   * `groupIdOf` places in its group.
   */
  const groupMemberIdsOf = (groupId: EntityId): EntityId[] => {
    const record = facts.groups.find((g) => g.id === groupId);
    if (record !== undefined) {
      return known(
        harnessOrderOf({ kind: "facts-group", ships: record.ships }),
      );
    }
    if (groupId === NO_ENTITY || !foundsEscortGroup(groupId)) return [];
    return known(
      harnessOrderOf({ kind: "escort-list", founder: groupId }).filter((id) => {
        const f = shipFactsAt(fixture, id, tick);
        return f !== undefined && groupIdOf(id, f) === groupId;
      }),
    );
  };

  /**
   * A ship's escorts the view sees, in the harness's order: its escort list
   * without the founder; empty when the view does not see the ship.
   */
  const escortIdsOf = (id: EntityId): EntityId[] =>
    ship(id) === undefined
      ? []
      : known(
          harnessOrderOf({ kind: "escort-list", founder: id }).filter(
            (member) => member !== id,
          ),
        );

  /**
   * Whether the facts group `groupId` was added as a group (plan 25-12): its
   * leader founds an escort group whose ships are not the group's ships, so
   * the recording shows two groups. The facts carry no group identity beyond
   * the two lists, so a group whose ships are its leader's escort group reads
   * as one group, the merged form (FIDELITY E-206); no recorded fixture holds
   * a grouped ship with escorts of its own, so every recording answers false.
   */
  const addedAsGroupOf = (groupId: EntityId): boolean => {
    const record = facts.groups.find((g) => g.id === groupId);
    const leader = record?.leader ?? NO_ENTITY;
    if (leader === NO_ENTITY || !foundsEscortGroup(leader)) return false;
    const members = new Set(groupMemberIdsOf(groupId));
    const escortGroup = [leader, ...escortIdsOf(leader)];
    return (
      escortGroup.length !== members.size ||
      escortGroup.some((id) => !members.has(id))
    );
  };

  const view: WorldView = {
    tick,
    // The oracle harness's clock starts at 0, as in the recordings, so the
    // replays keep their recorded comms windows.
    commsClockStart: 0,
    playerId,
    isValid: (id) => body(id) !== undefined,
    body,
    ship: shipView,
    scan: (self, range) => within(self, range, false),
    mainStation: () =>
      facts.stations.find((s) => s.isMainStation)?.id ?? NO_ENTITY,
    mainPlanet: () => (facts.planet === null ? NO_ENTITY : FAKE_PLANET_ID),
    sun: () => (facts.sun === null ? NO_ENTITY : FAKE_SUN_ID),
    markedForFines: (id) => ship(id)?.markedForFines ?? false,
    playerStanding: () => ({
      legalStatus: ship(playerId)?.bounty ?? 0,
      kills: facts.player.score,
    }),
    groupLeader: groupLeaderOf,
    groupRecordLeader: groupRecordLeaderOf,
    // `checkScannerIgnoringUnpowered` (`ShipEntity.m:8486-8526`) skips a
    // `CLASS_CARGO` or `CLASS_ROCK` body before the range test and the cap.
    scanner: (self, ignoreUnpowered = false) =>
      within(
        self,
        SCANNER_MAX_RANGE,
        true,
        (id) => !(ignoreUnpowered && isUnpowered(id)),
      ).slice(0, 32),
    playerIdentTarget: () => ship(playerId)?.target ?? NO_ENTITY,
    stationTarget: () =>
      facts.stations.find((s) => s.isMainStation)?.target ?? NO_ENTITY,
    // Plan 25-14: a ship's recorded status at the view's tick (the changes
    // move a launching escort to STATUS_IN_FLIGHT), the main station active
    // (`Universe.m:1602`), any other body the view sees in flight.
    shipStatus: (id): ShipStatus => {
      if (body(id) === undefined) return "STATUS_DEAD";
      if (station(id)?.isMainStation === true) return "STATUS_ACTIVE";
      const recorded = ship(id)?.status;
      return LIVE_STATUSES.find((s) => s === recorded) ?? "STATUS_IN_FLIGHT";
    },
    systemInfo: (): SystemInfoView => ({
      systemId: facts.system.id,
      galaxy: 0,
      government: facts.system.government,
      economy: facts.system.economy,
    }),
    systemsInRange: (range) =>
      facts.system.neighbours
        .filter((n) => n.distance <= range)
        .map((n) => n.id)
        .sort((a, b) => a - b),
    distanceToSystem: (id) =>
      id === facts.system.id ? 0 : (neighbour(id)?.distance ?? -1),
    routeTo: (id) =>
      id === facts.system.id ? [id] : (neighbour(id)?.route ?? []),
    stationAllegiance: (id) => {
      const allegiance = station(id)?.allegiance;
      return ALLEGIANCES.find((a) => a === allegiance);
    },
    equipment: (id, key: AiEquipmentKey) =>
      ship(id)?.equipment.includes(key) ?? false,
    fuel: (id) => (ship(id)?.fuel ?? 0) * 10,
    damageAssessment,
    distanceTravelled,
    warhead: () => undefined,
    locationFromCode,
    heatInsulation,
    randomSpatial,
    hyperspaceMotor: (id) => ship(id)?.hasHyperspaceMotor ?? false,
    wormhole: () => undefined,
    cargoSpace: (id): CargoSpaceView => {
      const f = ship(id);
      if (f === undefined) return { capacity: 0, used: 0, available: 0 };
      return {
        capacity: f.cargoSpaceCapacity,
        used: f.cargoSpaceUsed,
        available: Math.max(0, f.cargoSpaceCapacity - f.cargoSpaceUsed),
      };
    },
    // Plan 23-14 (D-15): the hold is the scenario's `cargoList` fact, and the
    // market the main station's.
    holdComposition: (id) =>
      (ship(id)?.cargoList ?? []).map(({ commodity, quantity }) => ({
        commodity,
        quantity,
      })),
    marketCommodity: (commodity) => {
      const market = facts.stations.find((s) => s.isMainStation)?.market;
      const good =
        market !== undefined && Object.hasOwn(market, commodity)
          ? market[commodity]
          : undefined;
      return good === undefined
        ? undefined
        : {
            priceEconomic: good.price_economic,
            peakExport: good.peak_export,
            peakImport: good.peak_import,
          };
    },
    systems: (id): ShipSystemsView => {
      const f = ship(id);
      return f === undefined
        ? { home: -1, destination: -1 }
        : { home: f.homeSystem, destination: f.destinationSystem };
    },
    shipInRoleCategory: (id, category) => {
      const f = ship(id);
      return f !== undefined && roleInCategory(f.primaryRole, category);
    },
    roleInCategory,
    safeCourse: (_self, destination) => ({ ...destination }),
    courseHazard: () => NO_ENTITY,
    hasHostileTarget: (id) =>
      (ship(id) ?? station(id))?.hasHostileTarget ?? false,
    alertCondition: (id) => ship(id)?.alertCondition ?? 0,
    playerScore: () => facts.player.score,
    threatAssessment,
    // The AI fixtures record no weapon range (only the injector sites read
    // it, through the steering view): 0, no weapon recorded (plan 23.1-05).
    targetWeaponRange: () => 0,
    isFleeing: (id) => ship(id)?.isFleeing ?? false,
    defenseTargets: (id) => known(ship(id)?.defenseTargets ?? []),
    maxEscorts: (id) => ship(id)?.maxEscorts ?? 0,
    groupAddedAsGroup: addedAsGroupOf,
    groupMembers: groupMemberIdsOf,
    escortsOf: escortIdsOf,
    sharedParam: (target, key) =>
      station(target) === undefined
        ? readSharedParam(components.get(target), key)
        : STATION_SHARED[key],
    playerRoleWeights: () => [...facts.player.roleWeights],
  };
  return view;
}

// ---------------------------------------------------------------------------
// The control

/** One recorded control call. */
export interface ReplayCall {
  readonly member: string;
  readonly args: readonly unknown[];
}

export interface RecordingOptions {
  /** The actor. */
  readonly ship: number;
  /** The tick the calls happen at (the oracle's call entries are matched at it). */
  readonly tick: number;
  /** When given, `scheduleWake` applies the world's earlier-wins rule to it. */
  readonly ai?: AiComponent;
  /** Delivers a nested self-addressed event (the module's own `onEvent` on the same context). */
  readonly deliver?: (event: AiEvent) => void;
  /**
   * Plan 23-22 (round-2 R2-H3): match each `setTarget` call against the
   * actor's recorded `target` set entries at the tick, in order, and deliver
   * the self-addressed events the oracle recorded right after that entry
   * (the `shipTargetLost` of a script-side clear, `noteLostTarget` inside the
   * setter) before the call returns. The oracle records a set when it is
   * made, so its nested events follow it, where a call's precede its entry.
   */
  readonly targetSets?: boolean;
  /**
   * Plan 23-20: the trace index the nested-event window of the first matched
   * call starts after (the replayed eval's own index), so a self-addressed
   * event of an earlier tick is never taken as nested in this tick's call.
   * Unset: the window starts at the trace's beginning, as before.
   */
  readonly nestedFrom?: number;
}

export interface RecordingControl {
  readonly ctl: ShipControl;
  readonly calls: ReplayCall[];
}

/** The id an `AiValue` reference names, NO_ENTITY for anything else. */
export function refId(value: AiValue | undefined): EntityId {
  if (typeof value !== "object" || value === null || !("ref" in value)) {
    return NO_ENTITY;
  }
  const match = /^#(\d+)$/.exec(value.ref);
  if (match !== null) return Number(match[1]);
  if (value.ref === "player") return FAKE_PLAYER_ID;
  if (value.ref === "planet") return FAKE_PLANET_ID;
  if (value.ref === "sun") return FAKE_SUN_ID;
  return NO_ENTITY;
}

/**
 * Plan 23-20: a recorded `dockingInstructions` dictionary (`{ o: {...} }`
 * with an `ai_message`, `OOJSShip.m:3621-3637`) as the D-01 seam returns it
 * (`DockingInstructions`, `src/sim/world/control.ts`); undefined for any
 * other object.
 */
function dockingInstructionsOf(
  value: AiValue,
): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || !("o" in value)) {
    return undefined;
  }
  const o = value.o;
  const message = o["ai_message"];
  const destination = o["destination"];
  if (typeof message !== "string") return undefined;
  return {
    aiMessage: message,
    destination:
      typeof destination === "object" &&
      destination !== null &&
      "v" in destination
        ? vec3(destination.v)
        : { x: 0, y: 0, z: 0 },
    speed: typeof o["speed"] === "number" ? o["speed"] : 0,
    range: typeof o["range"] === "number" ? o["range"] : 0,
    matchRotation: o["match_rotation"] === true,
    dockingStage:
      typeof o["docking_stage"] === "number" ? o["docking_stage"] : 0,
  };
}

/** A recorded return value as the control returns it. */
function returnedValue(value: AiValue | undefined): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") return value;
  if ("ref" in value) return refId(value);
  const instructions = dockingInstructionsOf(value);
  if (instructions !== undefined) return instructions;
  throw new Error(
    `recordingControl: no conversion for the returned value ${JSON.stringify(value)}`,
  );
}

/** Oolite's handler name as Wegolite's event name (`shipBeingAttacked` is `shipAttacked`). */
function eventNameOf(name: string): AiEventName {
  const mapped = name === "shipBeingAttacked" ? "shipAttacked" : name;
  const found = AI_EVENT_NAMES.find((n) => n === mapped);
  if (found === undefined) {
    throw new Error(`recordingControl: no Wegolite event for ${name}`);
  }
  return found;
}

function isWakeTicks(ticks: unknown): ticks is number {
  return typeof ticks === "number" && Number.isSafeInteger(ticks) && ticks >= 1;
}

/**
 * The control of `options.ship` at `options.tick`: every call recorded; a
 * member with a recorded oracle return gives that value (matched in order per
 * member); the self-addressed events the oracle recorded nested in that call
 * are delivered through `options.deliver` before it returns.
 *
 * The oracle records a call after it returns (`ai-host.ts` `recordCall`), so
 * the events nested in it precede its entry. They are the self-addressed
 * (`from` = `to` = the ship) events between the previous consumed call entry
 * of the ship at this tick and this one, at the shallowest depth among them
 * (a deeper one was delivered inside a handler).
 */
export function recordingControl(
  fixture: AiFixture,
  options: RecordingOptions,
): RecordingControl {
  const calls: ReplayCall[] = [];
  const own: { index: number; entry: Extract<TraceEntry, { type: "call" }> }[] =
    [];
  fixture.trace.forEach((entry, index) => {
    if (
      entry.type === "call" &&
      entry.ship === options.ship &&
      entry.tick === options.tick &&
      entry.on === undefined
    ) {
      own.push({ index, entry });
    }
  });
  const consumed = new Set<number>();
  let lastIndex = options.nestedFrom ?? -1;
  // Plan 23-22: the actor's recorded target sets at the tick, in trace order.
  const targetSets: number[] = [];
  fixture.trace.forEach((entry, index) => {
    if (
      entry.type === "set" &&
      entry.member === "target" &&
      entry.ship === options.ship &&
      entry.tick === options.tick &&
      entry.on === undefined
    ) {
      targetSets.push(index);
    }
  });

  /**
   * The self-addressed `shipTargetLost` events recorded right after the target
   * set at `at` when it is a clear: only a clear runs `noteLostTarget` inside
   * the setter (`addTarget:` replaces a target silently, `ShipEntity.m:8658-8666`),
   * so any other self event there belongs to a later call.
   */
  const eventsAfterSet = (at: number): { events: AiEvent[]; last: number } => {
    const events: AiEvent[] = [];
    let last = at;
    const set = fixture.trace[at];
    if (set?.type !== "set" || set.value !== null) return { events, last };
    for (let i = at + 1; i < fixture.trace.length; i += 1) {
      const entry = fixture.trace[i];
      if (
        entry?.type !== "event" ||
        entry.name !== "shipTargetLost" ||
        entry.from !== options.ship ||
        entry.to !== options.ship
      ) {
        break;
      }
      const a = refId(entry.args[0]);
      events.push({
        to: options.ship,
        name: eventNameOf(entry.name),
        ...(a === NO_ENTITY ? {} : { a, b: a }),
      });
      last = i;
    }
    return { events, last };
  };

  const nestedEvents = (until: number): AiEvent[] => {
    const window = fixture.trace
      .slice(lastIndex + 1, until)
      .filter(
        (entry): entry is Extract<TraceEntry, { type: "event" }> =>
          entry.type === "event" &&
          entry.from === options.ship &&
          entry.to === options.ship,
      );
    if (window.length === 0) return [];
    const depth = Math.min(...window.map((entry) => entry.depth));
    return window
      .filter((entry) => entry.depth === depth)
      .map((entry) => {
        const a = refId(entry.args[0]);
        const b = refId(entry.args[1]);
        return {
          to: options.ship,
          name: eventNameOf(entry.name),
          ...(a === NO_ENTITY ? {} : { a }),
          ...(b === NO_ENTITY ? {} : { b }),
        };
      });
  };

  const call = (member: string, args: unknown[]): unknown => {
    calls.push({ member, args });
    if (options.targetSets === true && member === "setTarget") {
      const at = targetSets.find((index) => !consumed.has(index));
      if (at === undefined) return undefined;
      consumed.add(at);
      const nested = eventsAfterSet(at);
      lastIndex = Math.max(lastIndex, nested.last);
      for (const event of nested.events) options.deliver?.(event);
      return undefined;
    }
    const ai = options.ai;
    if (member === "scheduleWake" && ai !== undefined) {
      const [id, ticks] = args;
      if (id === options.ship && isWakeTicks(ticks)) {
        const wake = options.tick + ticks;
        if (wake <= 0xffffffff) {
          ai.wakeTick = ai.wakeTick === 0 ? wake : Math.min(ai.wakeTick, wake);
        }
      }
    }
    const match = own.find(
      ({ index, entry }) => !consumed.has(index) && entry.member === member,
    );
    if (match === undefined) return undefined;
    consumed.add(match.index);
    for (const event of nestedEvents(match.index)) options.deliver?.(event);
    lastIndex = match.index;
    return returnedValue(match.entry.returned);
  };

  const ctl = new Proxy({} as ShipControl, {
    get(_target, member) {
      if (typeof member !== "string") return undefined;
      return (...args: unknown[]) => call(member, args);
    },
  });
  return { ctl, calls };
}

// ---------------------------------------------------------------------------
// The random stream

export interface ScriptedRandom {
  readonly random: () => number;
  /** The values drawn so far, in order. */
  readonly drawn: readonly number[];
}

/**
 * The ship's recorded `Math.random()` values, from index `from`, in order;
 * throws when the script runs out (a draw the oracle never made).
 */
export function scriptedRandom(
  fixture: AiFixture,
  ship: number,
  from = 0,
): ScriptedRandom {
  const values = fixture.draws.find((d) => d.ship === ship)?.values ?? [];
  const drawn: number[] = [];
  let next = from;
  return {
    random: () => {
      const value = values[next];
      if (value === undefined) {
        throw new Error(
          `scriptedRandom: ship ${String(ship)} drew past its ${String(values.length)} recorded values`,
        );
      }
      next += 1;
      drawn.push(value);
      return value;
    },
    drawn,
  };
}

/** The ship's recorded draws with their sites, in order. */
export function drawSites(
  fixture: AiFixture,
  ship: number,
): { readonly value: number; readonly site: string }[] {
  return fixture.trace
    .filter(
      (entry): entry is Extract<TraceEntry, { type: "draw" }> =>
        entry.type === "draw" && entry.ship === ship,
    )
    .map(({ value, site }) => ({ value, site }));
}

// ---------------------------------------------------------------------------
// Restoring a recorded entry state

type EvalEntry = Extract<TraceEntry, { type: "eval" }>;

const LTCACHE_NAMES: Readonly<Record<string, LtcacheEntryName>> = {
  oolite_nearestStation: "nearestStation",
  oolite_homeStation: "homeStation",
  oolite_cruiseSpeed: "cruiseSpeed",
  oolite_fineThreshold: "fineThreshold",
  oolite_conditionCargoIsProfitableHere: "conditionCargoIsProfitableHere",
  oolite_conditionScannerContainsSalvageForGroup:
    "conditionScannerContainsSalvageForGroup",
  oolite_conditionSuppliesLow: "conditionSuppliesLow",
  oolite_considerWitchspaceFlee: "considerWitchspaceFlee",
  oolite_sentDistressMessage: "sentDistressMessage",
  oolite_witchspaceflee: "witchspaceflee",
  oolite_shipInRoleCategory: "shipInRoleCategory",
  oolite_assassinPlayer: "assassinPlayer",
};

const CACHE_NAMES: Readonly<Record<string, CacheEntryName>> = {
  oolite_conditionInCombat: "conditionInCombat",
  oolite_conditionCanScoopCargo: "conditionCanScoopCargo",
  oolite_friendlyStationExists: "friendlyStationExists",
};

const PARAM_ENTRY_NAMES: Readonly<Record<string, PriorityEntryName>> = {
  oolite_lastFleeing: "lastFleeing",
  oolite_lastAssist: "lastAssist",
  oolite_lastPirateVictim: "lastPirateVictim",
  oolite_scanResultSpecific: "scanResultSpecific",
  oolite_dockingStation: "dockingStation",
  oolite_groupPower: "groupPower",
  oolite_cargoDropped: "cargoDropped",
};

const PARAM_REF_KEYS = {
  oolite_rememberedTarget: "tgt",
  oolite_selectedStation: "stn",
  oolite_selectedPlanet: "pln",
} as const;

/** A recorded scalar as a packed number: refs as ids, booleans as 0/1, null as `unset`. */
function packedNumber(value: AiValue, unset: number): number {
  if (value === null) return unset;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value;
  if (typeof value === "object" && "ref" in value) return refId(value);
  throw new Error(`restore: no packed number for ${JSON.stringify(value)}`);
}

/**
 * A recorded wormhole reference (`{ ref: "wormhole:N" }`) as the non-zero
 * number N the `ws` slot holds; null as 0 (none). Wegolite's wormhole has no
 * entity id yet (plan 23-19 decides the encoding); only "held or not" is read.
 */
function wormholeRef(value: AiValue): number {
  if (value === null) return 0;
  if (typeof value === "object" && "ref" in value) {
    const match = /^wormhole:(\d+)$/.exec(value.ref);
    if (match !== null) return Number(match[1]);
  }
  throw new Error(`restore: no wormhole for ${JSON.stringify(value)}`);
}

/** A recorded vector as a `Vec3`; throws for anything else. */
function vectorOf(name: string, value: AiValue): Vec3 {
  if (typeof value !== "object" || value === null || !("v" in value)) {
    throw new Error(`restore: ${name} is not a vector`);
  }
  return vec3(value.v);
}

/**
 * Pack a recorded eval entry's state (`parameters`, `__cache`, `__ltcache`,
 * `playerRole`) into `ai`, which must be started. The `oolite_flag_*`
 * parameters, `oolite_friendlyRoles`, `oolite_escortRole` and
 * `oolite_leaderRole` are tree constants, never state, and are skipped, as are the names in `skip` (a scenario's synthetic
 * parameters); any other name the harness cannot pack throws, so a replay
 * never runs on silently dropped state.
 */
export function restoreEntryState(
  ai: AiComponent,
  entry: EvalEntry["entry"],
  skip: readonly string[] = [],
): void {
  const params = ai.params;
  for (const [name, value] of Object.entries(entry.parameters)) {
    if (
      name.startsWith("oolite_flag_") ||
      name === "oolite_friendlyRoles" ||
      name === "oolite_personalityMatchesLeader" ||
      name === "oolite_escortRole" ||
      name === "oolite_leaderRole" ||
      skip.includes(name)
    ) {
      continue;
    }
    const entryName = PARAM_ENTRY_NAMES[name];
    if (entryName !== undefined) {
      const unset =
        entryName === "groupPower" || entryName === "cargoDropped" ? -1 : 0;
      writeEntry(ai, entryName, packedNumber(value, unset));
      continue;
    }
    if (Object.hasOwn(PARAM_REF_KEYS, name)) {
      const key = PARAM_REF_KEYS[name as keyof typeof PARAM_REF_KEYS];
      writeSlot(params, key, value === null ? null : refId(value));
      continue;
    }
    if (name === "oolite_scanResults") {
      writeSlot(
        params,
        "scan",
        Array.isArray(value) ? value.map((v) => refId(v)) : null,
      );
      continue;
    }
    // Plan 23-14: the witchspace plan's destination and wormhole, packed into
    // `ws` ([entry tick, destination system, wormhole]; -1, -1 and 0 unset).
    // `oolite_witchspaceEntry` is plan 23-16's and stays skipped.
    if (
      name === "oolite_witchspaceDestination" ||
      name === "oolite_witchspaceWormhole"
    ) {
      const ws = [...(readSlot(params, "ws") ?? [-1, -1, 0])];
      if (name === "oolite_witchspaceDestination") {
        ws[1] =
          value === null
            ? witchspaceDestinationEntry(null)
            : witchspaceDestinationEntry(packedNumber(value, -1));
      } else {
        ws[2] = wormholeRef(value);
      }
      writeSlot(params, "ws", ws);
      continue;
    }
    // Plan 25-07: the distress trio, packed into `dist` ([sender, aggressor,
    // tick]); the script sets and unsets the three together (`:2602-2604`,
    // `:5055-5057`).
    if (
      name === "oolite_distressSender" ||
      name === "oolite_distressAggressor" ||
      name === "oolite_distressTimestamp"
    ) {
      if (value === null) continue;
      const dist = [...(readSlot(params, "dist") ?? [0, 0, 0])];
      if (name === "oolite_distressSender") dist[0] = refId(value);
      else if (name === "oolite_distressAggressor") dist[1] = refId(value);
      else dist[2] = Math.round(packedNumber(value, 0) * 120);
      writeSlot(params, "dist", dist);
      continue;
    }
    if (name === "oolite_playerFriendlyFireAlready") {
      writeSlot(params, "ff", typeof value === "boolean" ? value : null);
      continue;
    }
    throw new Error(`restore: no packed slot for the parameter ${name}`);
  }
  for (const [name, value] of Object.entries(entry.cache)) {
    if (name === "oolite_position") {
      setCachedPosition(ai, vectorOf(name, value));
      continue;
    }
    if (name === "oolite_oddsAssessment") {
      if (typeof value !== "number") {
        throw new Error(`restore: __cache.${name} is not a number`);
      }
      setCachedOdds(ai, value);
      continue;
    }
    const cacheName = CACHE_NAMES[name];
    if (cacheName === undefined) {
      throw new Error(`restore: no packed slot for __cache.${name}`);
    }
    setCacheEntry(ai, cacheName, packedNumber(value, -1));
  }
  for (const [name, value] of Object.entries(entry.ltcache)) {
    if (name === "oolite_dockingclearpos") {
      setDockingClearPos(ai, vectorOf(name, value));
      continue;
    }
    const ltName = LTCACHE_NAMES[name];
    if (ltName === undefined) {
      throw new Error(`restore: no packed slot for __ltcache.${name}`);
    }
    setLtcacheEntry(
      ai,
      ltName,
      packedNumber(value, ltName === "homeStation" ? 0 : -1),
    );
  }
  if (entry.playerRole !== undefined) {
    writeSlot(params, "prole", entry.playerRole);
    writeEntry(ai, "playerRoleKnown", 1);
  }
}

// ---------------------------------------------------------------------------
// One function, replayed

/** Where a replay starts: a recorded eval entry, or a given point. */
export type ReplayAt =
  | {
      readonly kind: "eval";
      readonly entry: EvalEntry;
      /** The scenario's synthetic parameter names, skipped by the restore. */
      readonly skip?: readonly string[];
      /** The index of the first scripted draw this function takes. */
      readonly drawFrom?: number;
      /** The tree id the component names (default "replay"). */
      readonly tree?: string;
    }
  | {
      readonly kind: "point";
      readonly ship: number;
      readonly tick: number;
      /** The component's params; default: a started component of the tree "replay". */
      readonly params?: Record<string, ParamValue>;
      readonly drawFrom?: number;
      readonly wakeTick?: number;
    };

export interface ReplayResult<T> {
  readonly result: T;
  readonly draws: readonly number[];
  readonly params: Record<string, ParamValue>;
  readonly calls: readonly ReplayCall[];
  readonly wakeTick: number;
  readonly ai: AiComponent;
}

/** A started priority component of the tree `tree` at `tick` (the constructor state written). */
export function startedComponent(tree: string, tick: number): AiComponent {
  const ai: AiComponent = {
    aiKey: "priority",
    params: { tree },
    wakeTick: 0,
    nextThinkTick: 0xffffffff,
  };
  writeConstructorState(ai, wakeTickAfter(tick, 60));
  return ai;
}

/**
 * Run `fn` once on a fresh context at `at`, with the ship's scripted random
 * stream; self-addressed events nested in a control call go to `module`'s
 * `onEvent` on the same context.
 */
export function replayEval<T>(
  fixture: AiFixture,
  at: ReplayAt,
  fn: (ctx: AiContext) => T,
  module?: AiModule,
  control: Pick<RecordingOptions, "targetSets" | "nestedFrom"> = {},
): ReplayResult<T> {
  const ship = at.kind === "eval" ? at.entry.ship : at.ship;
  const tick = at.kind === "eval" ? at.entry.tick : at.tick;
  let ai: AiComponent;
  if (at.kind === "eval") {
    ai = startedComponent(at.tree ?? "replay", tick);
    restoreEntryState(ai, at.entry.entry, at.skip);
  } else {
    ai =
      at.params === undefined
        ? startedComponent("replay", tick)
        : {
            aiKey: "priority",
            params: at.params,
            wakeTick: at.wakeTick ?? 0,
            nextThinkTick: 0xffffffff,
          };
    if (at.wakeTick !== undefined) ai.wakeTick = at.wakeTick;
  }
  const stream = scriptedRandom(fixture, ship, at.drawFrom ?? 0);
  const holder: { ctx?: AiContext } = {};
  const recording = recordingControl(fixture, {
    ship,
    tick,
    ai,
    deliver: (event) => {
      if (holder.ctx !== undefined) module?.onEvent?.(holder.ctx, event);
    },
    ...control,
  });
  const ctx: AiContext = {
    self: ship,
    view: fakeView(fixture, tick),
    ctl: recording.ctl,
    ai,
    random: stream.random,
  };
  holder.ctx = ctx;
  const result = fn(ctx);
  return {
    result,
    draws: stream.drawn,
    params: ai.params,
    calls: recording.calls,
    wakeTick: ai.wakeTick,
    ai,
  };
}

/** The recorded wake ticks of `ship`, in order. */
export function wakeTicks(fixture: AiFixture, ship: number): number[] {
  return fixture.trace
    .filter(
      (entry): entry is Extract<TraceEntry, { type: "wake" }> =>
        entry.type === "wake" && entry.ship === ship,
    )
    .map((entry) => entry.tick);
}

// ---------------------------------------------------------------------------
// A ship's wakes over a fixture's ticks

/** What a timeline run saw. */
export interface WakeTimeline {
  /** The ticks the module thought on: the start, then every wake. */
  readonly thinks: readonly number[];
  /** The ticks the ship woke on (the start excluded). */
  readonly wakes: readonly number[];
  readonly draws: readonly number[];
  readonly calls: readonly (ReplayCall & { readonly tick: number })[];
  readonly ai: AiComponent;
}

/**
 * Run one ship of `fixture` through `module` from its start tick to the
 * fixture's last tick, in the recorder's per-tick order (`schema.ts`): the
 * start (`ai.nextThinkTick` due), then `inject` for the tick (the scenario's
 * injected script calls, applied by the caller on the tick's context), then
 * the wake when `ai.wakeTick` is due (the world's rule, `step.ts`). One
 * scripted random stream runs through the whole timeline.
 */
export function wakeTimeline(
  fixture: AiFixture,
  ship: number,
  module: AiModule,
  ai: AiComponent,
  inject: (ctx: AiContext, tick: number) => void = () => undefined,
): WakeTimeline {
  const stream = scriptedRandom(fixture, ship);
  const thinks: number[] = [];
  const wakes: number[] = [];
  const calls: (ReplayCall & { tick: number })[] = [];
  for (let tick = fixture.ticks.first; tick <= fixture.ticks.last; tick += 1) {
    const holder: { ctx?: AiContext } = {};
    const control = recordingControl(fixture, {
      ship,
      tick,
      ai,
      deliver: (event) => {
        if (holder.ctx !== undefined) module.onEvent?.(holder.ctx, event);
      },
    });
    const ctx: AiContext = {
      self: ship,
      view: fakeView(fixture, tick),
      ctl: control.ctl,
      ai,
      random: stream.random,
    };
    holder.ctx = ctx;
    if (tick >= ai.nextThinkTick) {
      thinks.push(tick);
      module.think(ctx);
    }
    inject(ctx, tick);
    if (ai.wakeTick > 0 && tick >= ai.wakeTick) {
      ai.wakeTick = 0;
      wakes.push(tick);
      thinks.push(tick);
      module.think(ctx);
    }
    for (const c of control.calls) calls.push({ ...c, tick });
  }
  return { thinks, wakes, draws: stream.drawn, calls, ai };
}

// ---------------------------------------------------------------------------
// The whole timeline (plan 23-23)
//
// `replayTimeline(fixture)` replays every ship whose tree the tables hold
// through the whole fixture, tick by tick, under the world step's delivery
// rules, and compares each think with the oracle's (D-16, D-21; review round
// 1). The comparison unit is one think: the walk and the behaviour it chose,
// together with what the ship's own drain delivers (the inline
// self-deliveries of D-21 and the per-think drain of the events that think
// posted, D-16), against the oracle's same think and the handlers its
// synchronous nesting ran.
//
// - Per tick, in the recorder's order (`schema.ts`): the starts due (the
//   component's `nextThinkTick`), the scenario's injections, then the wakes
//   due, each in ascending ship id. Wegolite's step thinks starts and wakes in
//   one ascending pass; the two orders agree because no fixture has a start
//   and another ship's wake in one tick (the harness throws if one does).
// - Each think runs on the ship's own component and its one scripted random
//   stream; its events to itself go to its own `onEvent` at the post (inline,
//   one deep, `MAX_AI_INLINE_DEPTH`), every other event is queued, and after
//   the think the events it posted are delivered in FIFO passes (the per-think
//   drain), a replayed recipient's handler running on its own context.
// - The control stands in for the world. The world's own rules run for the
//   script-side target clear (plan 23-35: a valid target cleared posts the
//   ship's `shipTargetLost`) and for `standDownEscorts` (plan 23-06: the actor
//   first, then its escorts). Every other call that answers (docking
//   instructions, exit system, an escort offer) or posts events (help,
//   distress, comms, a wormhole) gives the oracle's recorded answer and posts
//   the events the oracle recorded inside that call, as `recordingControl`
//   does for one function.
// - The view is `fakeView` at the tick, with each ship's target as the
//   replay's own writes left it, the engine-side defense targets and
//   aggressor of a replayed ship on its component (seeded from the facts and
//   the fact changes, where Oolite's engine keeps them), and the course
//   checks answered as recorded.
//
// Per think it compares the walk path and behaviour, the draws (index and
// value of the ship's stream, the oracle's sites named on a difference), the
// ship sets, the ship calls, the cross-ship effects of its script, the
// decoded parameters with `oolite_intership` and the defense targets, the
// handler set, the wake tick, and the events it posted to other ships. An
// event the oracle delivered nested (depth 1 or more) to another ship, which
// Wegolite delivers in the drain after the think, is matched by tick, sender,
// recipient and name and returned as a residual; any other difference stops
// the replay at the first divergence, with its tick, ship and site.

/** The ticks per second of the oracle's clock (`clock.adjustedSeconds = tick / 120`). */
const ORACLE_TICKS_PER_SECOND = 120;

/** The first tick strictly past the clock time `seconds` (`AIScriptWakeTime`); 0 for 0. */
export function wakeTickOfSeconds(seconds: number): number {
  if (seconds === 0) return 0;
  let tick = Math.max(0, Math.floor(seconds * ORACLE_TICKS_PER_SECOND));
  while (tick / ORACLE_TICKS_PER_SECOND <= seconds) tick += 1;
  while (tick > 0 && (tick - 1) / ORACLE_TICKS_PER_SECOND > seconds) tick -= 1;
  return tick;
}

/** Oolite's `perform*` methods as `ShipControl.perform` enters them (`src/sim/npc/enter.ts`). */
const PERFORM_BEHAVIOURS: Readonly<Record<string, string>> = {
  performAttack: "ATTACK_TARGET",
  performEscort: "FORMATION_FORM_UP",
  performFlee: "FLEE_TARGET",
  performFlyToRangeFromDestination: "FLY_RANGE_FROM_DESTINATION",
  performFaceDestination: "FACE_DESTINATION",
  performIdle: "IDLE",
  performLandOnPlanet: "LAND_ON_PLANET",
  performTumble: "TUMBLE",
  performCollect: "COLLECT_TARGET",
};

/**
 * The engine calls the oracle records that are not compared as calls: the
 * view reads (`findNearestStation`, `threatAssessment`, `checkScanner`,
 * `checkCourseToDestination`, and the pirate reach's `hasEquipmentProviding`
 * and `damageAssessment`, plan 23.1-15, answered by the view), the defense-target
 * writes (compared as the state they leave), and `patrolReportIn`, the one
 * engine call Wegolite leaves out by recorded decision (FIDELITY E-328).
 */
const UNCOMPARED_CALLS: ReadonlySet<string> = new Set([
  "findNearestStation",
  "threatAssessment",
  "checkScanner",
  "checkCourseToDestination",
  "hasEquipmentProviding",
  "damageAssessment",
  "addDefenseTarget",
  "removeDefenseTarget",
  "clearDefenseTargets",
  "patrolReportIn",
]);

/**
 * The control members whose answer and posted events come from the oracle's
 * record (the call entry of the same name), with the events the world posts
 * inside each.
 */
const RECORDED_CALL_EVENTS: Readonly<Record<string, readonly string[]>> = {
  requestDockingInstructions: [],
  exitSystem: [
    "shipWitchspaceBlocked",
    "shipWillEnterWormhole",
    "wormholeSuggested",
  ],
  notifyGroupOfWormhole: ["wormholeSuggested"],
  offerToEscort: ["escortAccepted", "shipAcceptedEscort"],
  requestHelpFromGroup: ["helpRequestReceived"],
  broadcastDistressMessage: ["distressMessageReceived"],
  commsMessage: ["commsMessageReceived"],
  enterWormhole: [],
  dumpCargo: ["cargoDumpedNearby"],
  dockEscorts: ["escortDock"],
};

/** The ship-set members the oracle records, as the control names them. */
const SET_MEMBER_NAMES: Readonly<Record<string, string>> = {
  target: "setTarget",
  destination: "setDestination",
  desiredRange: "setDesiredRange",
  desiredSpeed: "setDesiredSpeed",
  lightsActive: "setLights",
  primaryRole: "setPrimaryRole",
};

/** A decoded value of the compared state. */
export type TimelineValue =
  number | boolean | string | readonly number[] | null;

/** A ship's compared state under Oolite's names. */
export type TimelineState = Readonly<Record<string, TimelineValue>>;

/** A scenario's synthetic parameters (`scenario.synthetic`), kept by the replay per ship. */
export type SyntheticScratch = Map<string, TimelineValue>;

/**
 * The functions an injected list names that the scenario defines
 * (`scenario.synthetic`), re-implemented by the test as the scenario says.
 */
export interface SyntheticFunctions {
  readonly conditions?: Readonly<
    Record<string, (ctx: AiContext, scratch: SyntheticScratch) => boolean>
  >;
  readonly steps?: Readonly<
    Record<string, (ctx: AiContext, scratch: SyntheticScratch) => void>
  >;
}

/**
 * A think the replay runs but does not hold against the oracle, with its
 * reason. The ship's later thinks depend on it, so they are not compared
 * either; the result lists the think's first difference, so a test can see
 * that it still differs.
 */
export interface TimelineExclusion {
  readonly ship: number;
  readonly tick: number;
  readonly reason: string;
  /**
   * Other replayed ships whose later thinks depend on the excluded think
   * (plan 23-33): they stop with it, their remaining thinks not compared.
   */
  readonly stops?: readonly number[];
}

/** A nested delivery to another ship that Wegolite makes in the drain after the think (D-16). */
export interface Residual {
  readonly tick: number;
  readonly from: number;
  readonly to: number;
  readonly name: string;
}

/** The first difference: where, and what differed. */
export interface Divergence {
  readonly tick: number;
  readonly ship: number;
  readonly site: string;
  readonly got: unknown;
  readonly want: unknown;
}

/** A think of the oracle's record. */
export interface OracleThink {
  readonly kind: "start" | "wake" | "inject";
  readonly ship: number;
  readonly tick: number;
  /** The trace index of the think's anchor (its start, wake or injection entry). */
  readonly from: number;
  /** The index of the next anchor (exclusive). */
  readonly to: number;
  readonly op?: InjectionOp;
}

export interface TimelineOptions {
  /** The tables (default `PRIORITY_TABLES`); a mutation passes its own. */
  readonly tables?: PriorityTables;
  /**
   * The tree a ship runs, undefined when this replay does not run its AI.
   * Default: a `trader` ship's `traderTreeFor(primaryRole)`.
   */
  readonly treeOf?: (ship: ShipFacts) => string | undefined;
  readonly synthetic?: SyntheticFunctions;
  readonly exclusions?: readonly TimelineExclusion[];
  /**
   * `walk` (default): the module's think as `makePriorityAi` runs it, with
   * the walk recorded for comparison; `module`: the module's own `think`,
   * whose walk is not observable (the walk is then not compared).
   */
  readonly think?: "walk" | "module";
  /**
   * The rule `sharedParam` reads another ship's component under (default the
   * world's own `readSharedParam`); a mutation passes a weaker one (plan 23-33).
   */
  readonly readShared?: typeof readSharedParam;
  /**
   * How deep a self-addressed event is delivered inline (D-21; default 1,
   * `MAX_AI_INLINE_DEPTH`); a mutation passes 0 to queue every one.
   */
  readonly inlineDepth?: number;
  /**
   * The frame the port runs in (plan 23.1-15). `oolite` (default): the
   * recorded world as it is, which the trader and escort reach cannot tell
   * apart from Wegolite's (their geometry turns over with the mirror).
   * `wegolite`: the recorded world with z negated (`layout.ts` rule 4,
   * `timelineView`), as the pirate reach needs (its forward axis, the
   * spacelane patrol's lane test and the station patrol's square do not turn
   * over), with every position the replay compares mirrored back to Oolite's.
   */
  readonly frame?: "oolite" | "wegolite";
}

/** An excluded think with its first difference (null when it now matches). */
export interface ExcludedThink {
  readonly exclusion: TimelineExclusion;
  readonly difference: Divergence | null;
}

export interface TimelineResult {
  readonly divergence: Divergence | null;
  readonly residuals: readonly Residual[];
  /**
   * The self-addressed events the drain delivered instead of the inline sink
   * (D-21: none, but for a handler's own self event past the inline depth cap;
   * plan 23-33).
   */
  readonly queuedSelf: readonly Residual[];
  /** The thinks compared, in order. */
  readonly compared: readonly OracleThink[];
  readonly excluded: readonly ExcludedThink[];
  /** The oracle's thinks the replay did not run: ships it does not replay, and thinks after an exclusion. */
  readonly unreplayed: readonly OracleThink[];
  /** The replayed ships' components after the run. */
  readonly components: ReadonlyMap<number, AiComponent>;
}

type InjectionOp = AiFixture["injections"][number]["op"];
type EventEntry = Extract<TraceEntry, { type: "event" }>;
type CallEntry = Extract<TraceEntry, { type: "call" }>;
type WalkEntry = Extract<TraceEntry, { type: "walk" }>;

/** The oracle's thinks, in trace order: each start, wake and injection with its span. */
export function oracleThinks(fixture: AiFixture): OracleThink[] {
  const anchors: number[] = [];
  fixture.trace.forEach((entry, index) => {
    if (
      entry.type === "start" ||
      entry.type === "wake" ||
      entry.type === "inject"
    ) {
      anchors.push(index);
    }
  });
  return anchors.flatMap((index, i): OracleThink[] => {
    const entry = fixture.trace[index];
    const to = anchors[i + 1] ?? fixture.trace.length;
    if (entry?.type === "inject") {
      return [
        {
          kind: "inject",
          ship: entry.ship,
          tick: entry.tick,
          from: index,
          to,
          op: entry.op,
        },
      ];
    }
    if (entry?.type === "start" || entry?.type === "wake") {
      return [
        {
          kind: entry.type,
          ship: entry.ship,
          tick: entry.tick,
          from: index,
          to,
        },
      ];
    }
    return [];
  });
}

/** The recorded event as Wegolite posts it (`RESPONSE_ARGUMENTS` read backwards). */
function eventFromEntry(
  to: number,
  name: string,
  args: readonly AiValue[],
): AiEvent {
  const event = eventNameOf(name);
  const [first, second] = args;
  if (event === "commsMessageReceived") {
    const sender = refId(second);
    return sender === NO_ENTITY
      ? { to, name: event }
      : { to, name: event, a: sender };
  }
  if (event === "shipTargetLost") {
    const lost = refId(first);
    return lost === NO_ENTITY
      ? { to, name: event }
      : { to, name: event, a: lost, b: lost };
  }
  if (typeof first === "number") return { to, name: event, n: first };
  const a = refId(first);
  const b = refId(second);
  return {
    to,
    name: event,
    ...(a === NO_ENTITY ? {} : { a }),
    ...(b === NO_ENTITY ? {} : { b }),
  };
}

function isVec3(value: unknown): value is Vec3 {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    "y" in value &&
    "z" in value &&
    typeof value.x === "number" &&
    typeof value.y === "number" &&
    typeof value.z === "number"
  );
}

/** Oolite's world and Wegolite's are mirror images in z (`layout.ts` rule 4). */
export function mirror(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: -v.z };
}

/** A recorded position as a list in the other frame. */
export function mirrorList(v: readonly number[]): number[] {
  const [x = 0, y = 0, z = 0] = v;
  return [x, y, -z];
}

/** `body` in the other frame: its position and velocity mirrored, its rotation seen in the mirror. */
export function mirrorBody<T extends BodyView>(body: T): T {
  const q = body.orientation;
  return {
    ...body,
    position: mirror(body.position),
    velocity: mirror(body.velocity),
    orientation: { w: q.w, x: -q.x, y: -q.y, z: q.z },
  };
}

/**
 * The timeline's view of the recorded world in Wegolite's frame (plan
 * 23.1-15): every pose, destination and location the port reads mirrored,
 * and every position it passes in mirrored back before the recorded world
 * answers. A ship's pose is its recorded orientation (`orientationOf`,
 * Oolite's `[w, x, y, z]`, identity when the facts give none) mirrored:
 * `fakeView` gives a ship the identity, which in Oolite's frame stands for
 * the recorded `[0, 0, 1, 0]` (Wegolite's forward, -z, is that ship's
 * Oolite forward), and has no meaning once mirrored.
 */
function timelineView(
  view: WorldView,
  orientationOf: (id: EntityId) => readonly number[] | undefined,
): WorldView {
  const pose = <T extends BodyView>(id: EntityId, body: T): T => {
    if (body.kind !== "ship") return mirrorBody(body);
    const [w = 1, x = 0, y = 0, z = 0] = orientationOf(id) ?? [];
    const orientation = { w, x, y, z };
    const nose = rotate(orientation, { x: 0, y: 0, z: 1 }); // Oolite's forward
    return mirrorBody({
      ...body,
      orientation,
      velocity: scale(nose, body.speed),
    });
  };
  return {
    ...view,
    body: (id) => {
      const body = view.body(id);
      return body === undefined ? undefined : pose(id, body);
    },
    ship: (id): ShipView | undefined => {
      const ship = view.ship(id);
      return ship === undefined
        ? undefined
        : { ...pose(id, ship), destination: mirror(ship.destination) };
    },
    locationFromCode: (code, random) =>
      mirror(view.locationFromCode(code, random)),
    // A reflection turns the sign of a cross product, so the vector that
    // `configurationSetDestinationToSunskimEnd` crosses with the mirrored
    // offset from the sun is minus the mirrored one (Phase 30, plan 30-10).
    randomSpatial: (random) => scale(mirror(view.randomSpatial(random)), -1),
    safeCourse: (self, destination, range) => {
      const course = view.safeCourse(self, mirror(destination), range);
      return course === undefined ? undefined : mirror(course);
    },
    courseHazard: (self, destination, range) =>
      view.courseHazard(self, mirror(destination), range),
  };
}

/** A recorded docking answer as the D-01 seam returns it; null for none. */
function dockingAnswer(value: AiValue | undefined): DockingInstructions | null {
  if (value === undefined || value === null) return null;
  const parsed = dockingInstructionsOf(value);
  if (parsed === undefined) {
    throw new Error(
      `replayTimeline: no docking answer in ${JSON.stringify(value)}`,
    );
  }
  const message = parsed["aiMessage"];
  const destination = parsed["destination"];
  const speed = parsed["speed"];
  const range = parsed["range"];
  const stage = parsed["dockingStage"];
  if (
    (message !== "APPROACH" &&
      message !== "BACK_OFF" &&
      message !== "APPROACH_COORDINATES") ||
    !isVec3(destination) ||
    typeof speed !== "number" ||
    typeof range !== "number" ||
    typeof stage !== "number"
  ) {
    throw new Error(
      `replayTimeline: the docking answer ${JSON.stringify(value)} is no D-01 answer`,
    );
  }
  return {
    aiMessage: message,
    destination,
    speed,
    range,
    matchRotation: parsed["matchRotation"] === true,
    dockingStage: stage,
  };
}

/** A recorded value under the compared state's decoding. */
function decodeValue(value: AiValue | undefined): TimelineValue {
  if (value === undefined || value === null) return null;
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.flatMap((v) =>
      typeof v === "object" && v !== null && "v" in v ? [...v.v] : [refId(v)],
    );
  }
  if ("ref" in value) {
    return /^wormhole:\d+$/.test(value.ref) ? true : refId(value);
  }
  if ("v" in value) return [...value.v];
  if ("u" in value) return null;
  if ("num" in value) return value.num === "-0" ? -0 : Number(value.num);
  throw new Error(`replayTimeline: no decoding for ${JSON.stringify(value)}`);
}

/** The parameters the compared state decodes, with their decoding of a recorded write. */
const DECODED_PARAMETERS: Readonly<
  Record<string, (value: AiValue | undefined) => TimelineValue>
> = {
  oolite_lastFleeing: decodeValue,
  oolite_lastAssist: decodeValue,
  oolite_selectedStation: decodeValue,
  oolite_dockingStation: decodeValue,
  oolite_scanResults: decodeValue,
  oolite_scanResultSpecific: decodeValue,
  oolite_waypoints: decodeValue,
  oolite_witchspaceDestination: decodeValue,
  // Kept in ticks (plan 23-20): exact, because both are tick / 120.
  oolite_witchspaceEntry: (value) =>
    typeof value === "number"
      ? Math.round(value * ORACLE_TICKS_PER_SECOND)
      : null,
  // Held or not: the replay's wormholes have no Oolite index.
  oolite_witchspaceWormhole: (value) =>
    value === undefined || value === null ? null : true,
  // The pirate reach (plan 23.1-15); positions in Oolite's frame.
  oolite_cargoDropped: decodeValue,
  oolite_groupPower: decodeValue,
  oolite_lastPirateVictim: decodeValue,
  oolite_pirateLurk: decodeValue,
  oolite_selectedPlanet: decodeValue,
  oolite_waypoint: decodeValue,
  oolite_waypointRange: decodeValue,
  // The distress call a ship heard (plan 25-10), its time in seconds.
  oolite_distressAggressor: decodeValue,
  oolite_distressSender: decodeValue,
  oolite_distressTimestamp: decodeValue,
};

/** The `oolite_intership` fields the compared state decodes. */
const INTERSHIP_FIELDS: readonly CargoDemandField[] = [
  "cargodemand",
  "cargodemanded",
  "cargodemandmet",
  "cargodemandpaid",
];

/**
 * The ship's compared state, decoded from its component; a position the
 * component holds in Wegolite's frame (`frame` `wegolite`) is mirrored back
 * to Oolite's.
 */
function decodedState(
  ai: AiComponent,
  scratch: SyntheticScratch,
  frame: "oolite" | "wegolite",
): TimelineState {
  const ref = (id: number): number | null => (id === 0 ? null : id);
  const unset = (value: number): number | null => (value === -1 ? null : value);
  const position = (v: readonly number[]): number[] =>
    frame === "wegolite" ? mirrorList(v) : [...v.slice(0, 3)];
  const waypoint = readSlot(ai.params, "wpcur");
  const lurk = readSlot(ai.params, "lurk");
  const ws = readSlot(ai.params, "ws") ?? [-1, -1, 0];
  const entry = ws[0] ?? -1;
  const destination = ws[1] ?? -1;
  const [sender = 0, aggressor = 0, distressTick] =
    readSlot(ai.params, "dist") ?? [];
  const state: Record<string, TimelineValue> = {
    oolite_lastFleeing: ref(readEntry(ai, "lastFleeing")),
    oolite_lastAssist: ref(readEntry(ai, "lastAssist")),
    oolite_selectedStation: ref(readSlot(ai.params, "stn") ?? 0),
    oolite_dockingStation: ref(readEntry(ai, "dockingStation")),
    oolite_scanResults: readSlot(ai.params, "scan"),
    oolite_scanResultSpecific: ref(readEntry(ai, "scanResultSpecific")),
    oolite_waypoints: readSlot(ai.params, "wp"),
    oolite_witchspaceDestination: witchspaceDestinationOf(destination),
    oolite_witchspaceEntry: entry === -1 ? null : entry,
    oolite_witchspaceWormhole: (ws[2] ?? 0) === 0 ? null : true,
    "intership.oolite_player_role": playerRole(ai),
    defenseTargets: [...(readSlot(ai.params, "def") ?? [])],
    oolite_cargoDropped: unset(readEntry(ai, "cargoDropped")),
    oolite_groupPower: unset(readEntry(ai, "groupPower")),
    oolite_lastPirateVictim: ref(readEntry(ai, "lastPirateVictim")),
    oolite_pirateLurk: lurk === null ? null : position(lurk),
    oolite_selectedPlanet: ref(readSlot(ai.params, "pln") ?? 0),
    oolite_waypoint: waypoint === null ? null : position(waypoint),
    oolite_waypointRange: waypoint === null ? null : (waypoint[3] ?? null),
    oolite_distressAggressor: ref(aggressor),
    oolite_distressSender: ref(sender),
    oolite_distressTimestamp:
      distressTick === undefined
        ? null
        : distressTick / ORACLE_TICKS_PER_SECOND,
  };
  for (const field of INTERSHIP_FIELDS) {
    const packed = cargoDemand(ai, field);
    state[`intership.${field}`] =
      packed === -1
        ? null
        : field === "cargodemandmet" || field === "cargodemandpaid"
          ? packed === 1
          : packed;
  }
  for (const [name, value] of scratch) state[name] = value;
  return state;
}

/** A recorded intership value as the compared state decodes it. */
function decodeIntership(
  key: string,
  value: AiValue | undefined,
): TimelineValue {
  if (value === undefined || value === null) return null;
  if (key === "cargodemandmet" || key === "cargodemandpaid") {
    return value === true || value === 1;
  }
  return decodeValue(value);
}

/** One ship's log of one think (and of the handlers its drain ran on it). */
interface ShipLog {
  walk: { path: readonly PriorityPathStep[]; behaviour: string } | null;
  readonly sets: string[];
  readonly calls: string[];
  readonly crossShip: string[];
  readonly drawFrom: number;
}

/** A replayed ship. */
interface Replayed {
  readonly id: number;
  readonly tree: string;
  readonly ai: AiComponent;
  readonly stream: ScriptedRandom;
  readonly trees: Record<string, PriorityList>;
  readonly module: AiModule;
  readonly scratch: SyntheticScratch;
  /** The oracle's state of the ship, from its recorded writes. */
  readonly expected: Record<string, TimelineValue>;
  expectedHandlers: readonly string[];
  expectedWake: number;
  /** The oracle's thinks of this ship, in order, and the next to compare. */
  readonly thinks: readonly OracleThink[];
  next: number;
  /** Excluded: the replay no longer runs the ship (its later thinks depend on the excluded one). */
  stopped: boolean;
  /** Jumped out: `exitSystem` answered true, and the world retired the ship (D-02). */
  departed: boolean;
}

interface Queued {
  readonly event: AiEvent;
  readonly from: number;
}

interface InlineSink {
  readonly actor: number;
  readonly deliver: (event: AiEvent) => void;
  depth: number;
}

/** The handler names of the set `hs` names, with the two fixed ones (`:567-583`). */
function handlerNamesOf(tables: PriorityTables, hs: string | null): string[] {
  const set =
    hs !== null && Object.hasOwn(tables.handlerSets, hs)
      ? tables.handlerSets[hs]
      : undefined;
  return [...Object.keys(set ?? {}), "aiAwoken", "shipDied"].sort();
}

/** A recorded handler list in Wegolite's event names. */
function recordedHandlerNames(names: readonly string[]): string[] {
  return names
    .map((n) => (n === "shipBeingAttacked" ? "shipAttacked" : n))
    .sort();
}

/** The default tree of a fixture ship: a trader's tree by its primary role. */
function defaultTreeOf(ship: ShipFacts): string | undefined {
  return ship.role === "trader" ? traderTreeFor(ship.primaryRole) : undefined;
}

/** A recorded `{ ref: "wormhole:N" }` as N, null for anything else. */
function wormholeRefIndex(value: AiValue | undefined): number | null {
  if (typeof value !== "object" || value === null || !("ref" in value)) {
    return null;
  }
  const match = /^wormhole:(\d+)$/.exec(value.ref);
  return match === null ? null : Number(match[1]);
}

/** Each recorded wormhole's opener: the sender of the first event that names it. */
function wormholeOpeners(fixture: AiFixture): Map<number, number> {
  const openers = new Map<number, number>();
  for (const entry of fixture.trace) {
    if (entry.type !== "event" || typeof entry.from !== "number") continue;
    for (const arg of entry.args) {
      const index = wormholeRefIndex(arg);
      if (index !== null && !openers.has(index)) {
        openers.set(index, entry.from);
      }
    }
  }
  return openers;
}

/** The oracle's target of a ship it does not replay just before `index` (facts, changes, recorded sets). */
function oracleTargetAt(
  fixture: AiFixture,
  index: number,
  tick: number,
  ship: number,
): number {
  let target = shipFactsAt(fixture, ship, tick)?.target ?? NO_ENTITY;
  for (const entry of fixture.trace.slice(0, index)) {
    if (
      entry.type === "set" &&
      entry.ship === ship &&
      entry.member === "target" &&
      entry.on === undefined
    ) {
      target = refId(entry.value);
    }
  }
  return target;
}

/** The function an injected entry field names (`{ fn }`). */
function fnName(field: AiValue | undefined): string | undefined {
  return typeof field === "object" && field !== null && "fn" in field
    ? field.fn
    : undefined;
}

/** An injected list (a `setPriorities` injection) as a priority list over the synthetic functions. */
function injectedList(
  value: AiValue,
  synthetic: SyntheticFunctions,
  scratch: SyntheticScratch,
  names: Map<PriorityStep, string>,
): PriorityList {
  if (!Array.isArray(value)) {
    throw new Error("replayTimeline: an injected list is not an array");
  }
  const condition = (
    field: AiValue | undefined,
  ): PriorityCondition | undefined => {
    const name = fnName(field);
    if (name === undefined) return undefined;
    const fn = synthetic.conditions?.[name];
    if (fn === undefined) {
      throw new Error(`replayTimeline: no synthetic condition ${name}`);
    }
    return (ctx) => fn(ctx, scratch);
  };
  const step = (field: AiValue | undefined): PriorityStep | undefined => {
    const name = fnName(field);
    if (name === undefined) return undefined;
    const fn = synthetic.steps?.[name];
    if (fn === undefined) {
      throw new Error(`replayTimeline: no synthetic step ${name}`);
    }
    const wrapped: PriorityStep = (ctx) => {
      fn(ctx, scratch);
    };
    names.set(wrapped, name);
    return wrapped;
  };
  return value.map((item): PriorityEntry => {
    if (typeof item !== "object" || item === null || !("o" in item)) {
      throw new Error("replayTimeline: an injected entry is not an object");
    }
    const o = item.o;
    const preconfiguration = step(o["preconfiguration"]);
    const notcondition = condition(o["notcondition"]);
    const cond = condition(o["condition"]);
    const configuration = step(o["configuration"]);
    const behaviour = step(o["behaviour"]);
    const reconsider = o["reconsider"];
    const t = o["truebranch"];
    const f = o["falsebranch"];
    return {
      ...(preconfiguration === undefined ? {} : { preconfiguration }),
      ...(notcondition === undefined ? {} : { notcondition }),
      ...(cond === undefined ? {} : { condition: cond }),
      ...(configuration === undefined ? {} : { configuration }),
      ...(behaviour === undefined ? {} : { behaviour }),
      ...(typeof reconsider === "number" ? { reconsider } : {}),
      ...(t === undefined
        ? {}
        : { truebranch: injectedList(t, synthetic, scratch, names) }),
      ...(f === undefined
        ? {}
        : { falsebranch: injectedList(f, synthetic, scratch, names) }),
    };
  });
}

/** A recorded scalar as a packed `cd` field (-1 unset). */
function packedField(value: AiValue): number {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return value;
  return -1;
}

/**
 * The script offences (`ScriptOffence`) as Oolite writes them: the reason the
 * script function `setBounty` gets, or the `bounty` property, and the bits.
 */
const SCRIPT_MARKS: Readonly<
  Record<ScriptOffence, { readonly by: string; readonly bits: number }>
> = {
  seenByPolice: { by: "seen by police", bits: OFFENCE_SEEN_BY_POLICE }, // :5169
  attackedPolice: { by: "attacked police", bits: OFFENCE_ATTACKED_POLICE }, // :5367
  attackedInnocent: {
    by: "the bounty property", // :5052
    bits: OFFENCE_ATTACKED_INNOCENT,
  },
};

/** Whether `entry` writes a legal status; its `ship` is the marked one. */
function isMark(entry: TraceEntry): boolean {
  return (
    (entry.type === "call" && entry.member === "setBounty") ||
    (entry.type === "set" && entry.member === "bounty")
  );
}

/** Who each entry of an oracle think belongs to: the thinker, or the ship whose nested handler ran it. */
function spanOwners(
  fixture: AiFixture,
  think: OracleThink,
): { owner: number; entry: TraceEntry }[] {
  const out: { owner: number; entry: TraceEntry }[] = [];
  let handler: number | null = null;
  for (let i = think.from; i < think.to; i += 1) {
    const entry = fixture.trace[i];
    if (entry === undefined) continue;
    if (entry.type === "event") {
      handler = entry.to === think.ship ? null : entry.to;
      continue;
    }
    const writer =
      entry.type === "intership"
        ? entry.by
        : "ship" in entry
          ? entry.ship
          : think.ship;
    if (handler !== null && writer === handler) {
      out.push({ owner: handler, entry });
      continue;
    }
    // Plan 25-10: a mark names the marked ship, so inside another ship's
    // handler its author is unknown here. No fixture records one.
    if (handler !== null && writer !== think.ship && isMark(entry)) {
      throw new Error(
        `spanOwners: ${fixture.scenario.id} marks a ship inside the nested handler of ship ${String(handler)}`,
      );
    }
    handler = null;
    out.push({ owner: think.ship, entry });
  }
  return out;
}

/**
 * The flags, friendly roles, `oolite_personalityMatchesLeader`,
 * `oolite_escortRole` and `oolite_leaderRole` a start recorded against the
 * tree's constants; null when equal.
 */
function treeConstantsDifference(
  fixture: AiFixture,
  think: OracleThink,
  tree: string,
): { got: unknown; want: unknown } | null {
  const flags: string[] = [];
  let friendly: readonly string[] | null = null;
  let personality: number | null = null;
  let escortRole: string | null = null;
  let leaderRole: string | null = null;
  for (const e of fixture.trace.slice(think.from, think.to)) {
    if (e.type !== "param" || e.ship !== think.ship) continue;
    if (e.key.startsWith("oolite_flag_") && e.value === true) {
      flags.push(e.key.slice("oolite_flag_".length));
    } else if (e.key === "oolite_friendlyRoles" && Array.isArray(e.value)) {
      friendly = e.value.map(String);
    } else if (
      e.key === "oolite_personalityMatchesLeader" &&
      typeof e.value === "number"
    ) {
      personality = e.value;
    } else if (e.key === "oolite_escortRole" && typeof e.value === "string") {
      escortRole = e.value;
    } else if (e.key === "oolite_leaderRole" && typeof e.value === "string") {
      leaderRole = e.value;
    }
  }
  const constants = Object.hasOwn(TREE_CONSTANTS, tree)
    ? TREE_CONSTANTS[tree]
    : undefined;
  const got = {
    flags: [...(constants?.flags ?? [])].sort(),
    friendlyRoles: constants?.friendlyRoles ?? null,
    personalityMatchesLeader: constants?.personalityMatchesLeader ?? null,
    escortRole: constants?.escortRole ?? null,
    leaderRole: constants?.leaderRole ?? null,
  };
  const want = {
    flags: flags.sort(),
    friendlyRoles: friendly,
    personalityMatchesLeader: personality,
    escortRole,
    leaderRole,
  };
  return JSON.stringify(got) === JSON.stringify(want) ? null : { got, want };
}

/** The ids of a decoded list value. */
function idsOf(value: TimelineValue | undefined): number[] {
  if (!Array.isArray(value)) return [];
  const ids: readonly number[] = value;
  return [...ids];
}

/**
 * The Wegolite group of a recorded group object: a facts group by its id, a
 * ship's escort group (`escort:N`) by the group of that ship, because the two
 * are one group in Wegolite (`adoptEscortGroup`, `src/sim/world/requests.ts`).
 */
function groupIdOfObject(fixture: AiFixture, on: string): number | null {
  const match = /^(group|escort):(\d+)$/.exec(on);
  if (match === null) return null;
  const id = Number(match[2]);
  if (match[1] === "group") return id;
  return fixture.facts.ships.find((s) => s.id === id)?.group ?? id;
}

/** The oracle's ship sets of a think in the control's notation. */
function recordedSetsOf(
  fixture: AiFixture,
  entries: readonly TraceEntry[],
  ship: number,
): string[] {
  return entries.flatMap((e) => {
    // Plan 23.1-15: `this.ship.group.leader = ...` (`:4749-4757`), the
    // control's `appointGroupLeader`.
    if (e.type === "set" && e.ship === ship && e.member === "leader") {
      const group = groupIdOfObject(fixture, e.on ?? "");
      return group === null
        ? []
        : [`appointGroupLeader ${String(group)} ${String(refId(e.value))}`];
    }
    if (e.type !== "set" || e.ship !== ship || e.on !== undefined) return [];
    // Plan 23.1-14: `this.ship.group = target.group` (`:3382`), the
    // control's `joinGroup`.
    if (e.member === "group") {
      return [`joinGroup ${String(groupRefId(e.value))}`];
    }
    const member = SET_MEMBER_NAMES[e.member];
    if (member === undefined) return [];
    const value =
      e.member === "target"
        ? String(refId(e.value))
        : e.member === "destination"
          ? JSON.stringify(decodeValue(e.value))
          : String(decodeValue(e.value));
    return [`${member} ${value}`];
  });
}

/** The oracle's ship calls of a think in the control's notation. */
function recordedCallsOf(
  entries: readonly TraceEntry[],
  ship: number,
): string[] {
  return entries.flatMap((e) => {
    if (e.type !== "call" || e.ship !== ship || e.on !== undefined) return [];
    if (UNCOMPARED_CALLS.has(e.member)) return [];
    const perform = PERFORM_BEHAVIOURS[e.member];
    if (perform !== undefined) return [`perform ${perform}`];
    if (e.member === "commsMessage") {
      const message = e.args[0];
      return [
        `commsMessage ${typeof message === "string" ? message : JSON.stringify(message)}`,
      ];
    }
    if (e.member === "dumpCargo")
      return [`dumpCargo ${JSON.stringify(e.args[0])}`];
    return [e.member];
  });
}

/** The oracle's cross-ship effects of a ship's script in a think, in the control's notation. */
function recordedCrossShipOf(
  entries: readonly TraceEntry[],
  ship: number,
): string[] {
  return entries.flatMap((e) => {
    // Plan 25-10: a legal status the script wrote on another ship, rounded as
    // the engine stores it (plan 25-02).
    if (e.type === "call" && e.ship !== ship && e.member === "setBounty") {
      const [status, reason] = e.args;
      return [
        `${String(e.ship)} ${typeof reason === "string" ? reason : JSON.stringify(reason)}: ${String(Math.round(Number(status)))}`,
      ];
    }
    if (e.type === "set" && e.ship !== ship && e.member === "bounty") {
      return [
        `${String(e.ship)} the bounty property: ${String(Number(e.value))}`,
      ];
    }
    // Plan 25-10: the role a new group leader gets (`:4764`).
    if (
      e.type === "set" &&
      e.ship !== ship &&
      e.on === undefined &&
      e.member === "primaryRole"
    ) {
      return [
        `${String(e.ship)}.setPrimaryRole ${String(decodeValue(e.value))}`,
      ];
    }
    if (e.type === "call" && e.ship !== ship && e.on === undefined) {
      return e.member === "removeDefenseTarget"
        ? [`${String(e.ship)}.removeDefenseTarget ${String(refId(e.args[0]))}`]
        : [];
    }
    if (
      e.type === "set" &&
      e.ship !== ship &&
      e.on === undefined &&
      e.member === "target"
    ) {
      return [`${String(e.ship)}.setTarget ${String(refId(e.value))}`];
    }
    if (e.type === "intership" && e.ship !== ship && e.by === ship) {
      return [
        `intership ${String(e.ship)}.${e.key}=${JSON.stringify(e.value ?? null)}`,
      ];
    }
    // Plan 23.1-11: the group's `oolite_cargoDropped` reset on another ship.
    if (
      e.type === "param" &&
      e.ship !== ship &&
      e.key === "oolite_cargoDropped"
    ) {
      return [`param ${String(e.ship)}.${e.key}=${JSON.stringify(e.value)}`];
    }
    return [];
  });
}

/**
 * Replay `fixture` whole (see the section header): every ship `treeOf` gives
 * a tree, from its start to the fixture's last tick, compared think by think.
 */
export function replayTimeline(
  fixture: AiFixture,
  options: TimelineOptions = {},
): TimelineResult {
  const tables = options.tables ?? PRIORITY_TABLES;
  const treeOf = options.treeOf ?? defaultTreeOf;
  const synthetic = options.synthetic ?? {};
  const exclusions = options.exclusions ?? [];
  const mode = options.think ?? "walk";
  const readShared = options.readShared ?? readSharedParam;
  const inlineDepth = options.inlineDepth ?? MAX_AI_INLINE_DEPTH;
  const frame = options.frame ?? "oolite";
  /** A position the port wrote, in Oolite's frame for the comparison. */
  const toOolite = (v: Vec3): Vec3 => (frame === "wegolite" ? mirror(v) : v);
  const all = oracleThinks(fixture);
  const names = new Map<PriorityStep, string>(
    [
      ...Object.entries(BEHAVIOURS),
      ...Object.entries(PIRATE_BEHAVIOURS),
      ...Object.entries(LAW_BEHAVIOURS),
    ].map(([name, fn]) => [fn, name]),
  );
  // Plan 25-10: what the replayed scripts write on the recorded world (a
  // legal status, a fines mark, a primary role, an accepted escort) joins its
  // changes, so every later read sees it, in the same think too.
  const changes = [...fixture.changes];
  const world: AiFixture = { ...fixture, changes };
  /** Add `change` after every change up to its tick and before the later ones. */
  const write = (change: AiFixture["changes"][number]): void => {
    const later = changes.findIndex((c) => c.tick > change.tick);
    changes.splice(later < 0 ? changes.length : later, 0, change);
  };

  // The replayed ships.
  const ships = new Map<number, Replayed>();
  for (const facts of [...fixture.facts.ships].sort((a, b) => a.id - b.id)) {
    const tree = treeOf(facts);
    const start = fixture.startTicks.find((s) => s.ship === facts.id);
    if (tree === undefined || start === undefined) continue;
    const trees: Record<string, PriorityList> = { ...tables.trees };
    ships.set(facts.id, {
      id: facts.id,
      tree,
      ai: createPriorityAi(tree, start.tick, facts.maxEscorts),
      stream: scriptedRandom(fixture, facts.id),
      trees,
      module: makePriorityAi({ ...tables, trees }),
      scratch: new Map(),
      expected: {},
      expectedHandlers: ["aiAwoken", "shipDied"],
      expectedWake: 0,
      thinks: all.filter((t) => t.ship === facts.id),
      next: 0,
      stopped: false,
      departed: false,
    });
  }
  const components = new Map<number, AiComponent>(
    [...ships].map(([id, s]) => [id, s.ai]),
  );
  const unreplayed: OracleThink[] = all.filter((t) => !ships.has(t.ship));
  const compared: OracleThink[] = [];
  const residuals: Residual[] = [];
  const queuedSelf: Residual[] = [];
  const excluded: ExcludedThink[] = [];
  const hasAi = (id: number): boolean =>
    fixture.facts.ships.some((s) => s.id === id && s.role !== "none");

  // The world's side of the run.
  const targets = new Map<number, number>();
  // Plan 23.1-14: the groups the replayed ships joined (`joinGroup`), as
  // `setGroup:` leaves them (`ShipEntity.m:5975-5989`).
  const joins = new Map<number, number>();
  // Plan 23.1-15: the leaders the replayed ships appointed
  // (`appointGroupLeader`), by group.
  const leaders = new Map<number, number>();
  // Plan 23.1-15: the destination and desired range each replayed ship last
  // set, in the port's frame; Oolite's ship keeps them, so a later read in
  // the same or a later think sees them (`conditionNearDestination`, `:1945-1948`).
  const steering = new Map<
    number,
    { readonly destination?: Vec3; readonly desiredRange?: number }
  >();
  // The D-02 stand-in's wormholes (plan 23-19): a ship whose `exitSystem`
  // answers true leaves a wormhole named by its own id where it stood, which
  // its followers hold (plan 23-33). Oolite's `{ ref: "wormhole:N" }` is the
  // wormhole of the first ship that names it in an event; the replay never
  // lets it expire (no expiry is recorded).
  const holes = new Map<number, WormholeView>();
  const holeOpeners = wormholeOpeners(fixture);
  // A wormhole outlives the replay (its collapse tick lies past the end).
  const holeCollapseTick = fixture.ticks.last + 1 + 120 * 60;
  /**
   * The world's side of a `wormholeSuggested` (`suggestWormhole`,
   * `src/sim/world/departure.ts`): the follower's target is cleared with no
   * loss posted, its held-wormhole marker set and its copy of the wormhole
   * written, before the event is posted.
   */
  const suggestWormhole = (event: AiEvent): void => {
    const hole = event.a === undefined ? undefined : holes.get(event.a);
    const follower = ships.get(event.to);
    targets.set(event.to, NO_ENTITY);
    if (hole === undefined || follower === undefined) return;
    setWormholeTargetUntil(follower.ai, holeCollapseTick);
    setHeldWormhole(follower.ai, {
      ref: hole.id,
      destination: hole.destination,
      expiry: holeCollapseTick / ORACLE_TICKS_PER_SECOND,
      position: hole.position,
    });
  };
  const argsOf = (args: readonly AiValue[]): AiValue[] =>
    args.map((a) => {
      const opener = wormholeRefIndex(a);
      const id = opener === null ? undefined : holeOpeners.get(opener);
      return id === undefined ? a : { ref: `#${String(id)}` };
    });
  const queue: Queued[] = [];
  let inline: InlineSink | null = null;
  let current: OracleThink | undefined;
  let posted: Residual[] = [];
  const logs = new Map<number, ShipLog>();
  const logOf = (id: number): ShipLog => {
    const found = logs.get(id);
    if (found !== undefined) return found;
    const log: ShipLog = {
      walk: null,
      sets: [],
      calls: [],
      crossShip: [],
      drawFrom: ships.get(id)?.stream.drawn.length ?? 0,
    };
    logs.set(id, log);
    return log;
  };

  const targetOf = (id: number, tick: number): number => {
    const own = targets.get(id);
    if (own !== undefined) return own;
    if (ships.has(id) || current === undefined) {
      return shipFactsAt(world, id, tick)?.target ?? NO_ENTITY;
    }
    return oracleTargetAt(fixture, current.from, tick, id);
  };

  const post = (event: AiEvent, from: number): void => {
    const sink = inline;
    if (sink !== null && sink.actor === event.to && sink.depth < inlineDepth) {
      sink.depth += 1;
      try {
        sink.deliver(event);
      } finally {
        sink.depth -= 1;
      }
      return;
    }
    queue.push({ event, from });
  };

  /**
   * The view at `tick`: the facts, the replay's targets, the actor's
   * recorded course checks and scans (plan 23.1-15: Oolite's scan walks the
   * z-sorted list, `ShipEntity.m:8486-8526`, so equal distances keep its
   * order, not the id's).
   */
  const viewAt = (
    tick: number,
    actor: number,
    courses: number[],
    scans: number[][] = [],
  ): WorldView => {
    const recorded = fakeView(world, tick, components);
    const base =
      frame === "wegolite"
        ? timelineView(
            recorded,
            (id) => shipFactsAt(world, id, tick)?.orientation,
          )
        : recorded;
    const isStationBody = (id: EntityId): boolean =>
      base.body(id)?.kind === "station";
    return {
      ...base,
      sharedParam: (target, key) =>
        isStationBody(target)
          ? base.sharedParam(target, key)
          : readShared(components.get(target), key),
      wormhole: (id) => holes.get(id),
      ship: (id) => {
        const ship = base.ship(id);
        return ship === undefined
          ? undefined
          : {
              ...ship,
              targetId: targetOf(id, tick),
              groupId: joins.get(id) ?? ship.groupId,
              destination: steering.get(id)?.destination ?? ship.destination,
              desiredRange: steering.get(id)?.desiredRange ?? ship.desiredRange,
            };
      },
      groupLeader: (group) => leaders.get(group) ?? base.groupLeader(group),
      groupRecordLeader: (group) =>
        leaders.get(group) ?? base.groupRecordLeader(group),
      groupMembers: (group) => {
        let members = base.groupMembers(group);
        for (const [id, to] of joins) {
          const from = base.ship(id)?.groupId ?? NO_ENTITY;
          if (to === group && !members.includes(id)) {
            members = [...members, id];
          } else if (from === group && to !== group) {
            members = swapRemoved(members, id);
          }
        }
        return [...members];
      },
      hasHostileTarget: (id) =>
        isStationBody(id) || targetOf(id, tick) !== NO_ENTITY
          ? base.hasHostileTarget(id)
          : false,
      courseHazard: (self, destination, range) =>
        self === actor
          ? (courses.shift() ?? NO_ENTITY)
          : base.courseHazard(self, destination, range),
      scanner: (self, ignoreUnpowered) => {
        const scan = self === actor ? scans.shift() : undefined;
        return scan ?? base.scanner(self, ignoreUnpowered);
      },
    };
  };

  /** The context of replayed ship `s` at `tick` inside the oracle think `think`. */
  const contextOf = (
    s: Replayed,
    tick: number,
    think: OracleThink,
  ): AiContext => {
    const own: { index: number; entry: CallEntry }[] = [];
    for (let i = think.from; i < think.to; i += 1) {
      const entry = fixture.trace[i];
      if (
        entry?.type === "call" &&
        entry.ship === s.id &&
        entry.on === undefined
      ) {
        own.push({ index: i, entry });
      }
    }
    const consumed = new Set<number>();
    let windowFrom = think.from;
    const courses = own
      .filter(({ entry }) => entry.member === "checkCourseToDestination")
      .map(({ entry }) => refId(entry.returned));
    const scans = own
      .filter(({ entry }) => entry.member === "checkScanner")
      .map(({ entry }) =>
        Array.isArray(entry.returned)
          ? entry.returned.map((r) => refId(r))
          : [],
      );
    const view = viewAt(tick, s.id, courses, scans);
    const log = logOf(s.id);
    const isLive = (id: number): boolean => view.isValid(id);

    /** The oracle's answer to `member`, posting the events it recorded inside the call. */
    const recorded = (member: string): AiValue | undefined => {
      const match = own.find(
        ({ index, entry }) => !consumed.has(index) && entry.member === member,
      );
      if (match === undefined) return undefined;
      consumed.add(match.index);
      const wanted = RECORDED_CALL_EVENTS[member] ?? [];
      const window = fixture.trace
        .slice(windowFrom + 1, match.index)
        .filter(
          (e): e is EventEntry =>
            e.type === "event" && e.from === s.id && wanted.includes(e.name),
        );
      windowFrom = match.index;
      if (window.length > 0) {
        const depth = Math.min(...window.map((e) => e.depth));
        for (const e of window.filter((w) => w.depth === depth)) {
          const event = eventFromEntry(e.to, e.name, argsOf(e.args));
          if (event.name === "wormholeSuggested") suggestWormhole(event);
          post(event, s.id);
        }
      }
      return match.entry.returned;
    };

    /** `noteLostTarget` on `ship` (plans 23-06 and 23-35): the target cleared, its loss posted. */
    const loseTarget = (ship: number, lost: number): void => {
      targets.set(ship, NO_ENTITY);
      const other = ships.get(ship);
      if (other !== undefined) {
        removeDefenseTarget(other.ai, lost, isLive);
        if (primaryAggressor(other.ai) === lost) {
          setPrimaryAggressor(other.ai, NO_ENTITY);
        }
      }
      post({ to: ship, name: "shipTargetLost", a: lost, b: lost }, s.id);
    };

    const ctl: ShipControl = {
      setTarget: (id, target) => {
        if (id !== s.id || target === s.id) return;
        log.sets.push(`setTarget ${String(target)}`);
        if (target !== NO_ENTITY) {
          // `addTarget:` replaces a held wormhole (`control-impl.ts`).
          if (wormholeTargetUntil(s.ai) !== 0) {
            setWormholeTargetUntil(s.ai, 0);
          }
          targets.set(s.id, target);
          return;
        }
        // The script-side clear (plan 23-35): a valid target's loss is posted;
        // a held wormhole's (the marker, plan 23-19) is the target-less loss.
        const lost = targetOf(s.id, tick);
        if (lost !== NO_ENTITY && view.isValid(lost)) {
          if (wormholeTargetUntil(s.ai) !== 0) {
            setWormholeTargetUntil(s.ai, 0);
          }
          loseTarget(s.id, lost);
          return;
        }
        targets.set(s.id, NO_ENTITY);
        if (wormholeTargetUntil(s.ai) > tick) {
          setWormholeTargetUntil(s.ai, 0);
          post({ to: s.id, name: "shipTargetLost" }, s.id);
        }
      },
      setDestination: (id, destination) => {
        if (id !== s.id) return;
        steering.set(id, { ...steering.get(id), destination });
        const at = toOolite(destination);
        log.sets.push(`setDestination ${JSON.stringify([at.x, at.y, at.z])}`);
      },
      setDesiredRange: (id, range) => {
        if (id !== s.id) return;
        steering.set(id, { ...steering.get(id), desiredRange: range });
        log.sets.push(`setDesiredRange ${String(range)}`);
      },
      setDesiredSpeed: (id, speed) => {
        if (id === s.id) log.sets.push(`setDesiredSpeed ${String(speed)}`);
      },
      perform: (id, behaviour) => {
        if (id === s.id) log.calls.push(`perform ${behaviour}`);
      },
      scheduleWake: (id, ticks) => {
        if (id !== s.id || !isWakeTicks(ticks)) return;
        const wake = tick + ticks;
        s.ai.wakeTick =
          s.ai.wakeTick === 0 ? wake : Math.min(s.ai.wakeTick, wake);
      },
      fire: (id) => {
        if (id === s.id) log.calls.push("fire");
      },
      writeShared: (id, target, key, field, value) => {
        if (id !== s.id) return;
        const other = ships.get(target);
        if (key === "prole" && field === "role" && typeof value === "string") {
          log.crossShip.push(
            `intership ${String(target)}.oolite_player_role=${JSON.stringify(value)}`,
          );
          if (other !== undefined) setPlayerRole(other.ai, value);
          return;
        }
        // Plan 23.1-11: a group member's `oolite_cargoDropped` reset
        // (`:4813`), a parameter on the member, logged as the oracle's
        // `param` entry of that ship.
        if (key === "cd" && field === "cargoDropped" && value === 0) {
          log.crossShip.push(
            `param ${String(target)}.oolite_cargoDropped=${JSON.stringify(value)}`,
          );
          if (other !== undefined) setCargoDemand(other.ai, "cargoDropped", 0);
          return;
        }
        const cd = INTERSHIP_FIELDS.find((f) => f === field);
        if (key === "cd" && cd !== undefined) {
          log.crossShip.push(
            `intership ${String(target)}.${cd}=${JSON.stringify(value)}`,
          );
          if (other !== undefined) {
            setCargoDemand(other.ai, cd, packedField(value));
          }
          return;
        }
        log.crossShip.push(
          `writeShared ${String(target)}.${key}.${field}=${JSON.stringify(value)}`,
        );
      },
      standDownEscorts: (id, target) => {
        if (id !== s.id || target === NO_ENTITY) return;
        // Plan 23-06's walk: the actor first, then its escorts running an AI.
        const walked = [s.id, ...view.escortsOf(s.id).filter((e) => hasAi(e))];
        for (const ship of walked) {
          if (ship !== s.id) {
            log.crossShip.push(
              `${String(ship)}.removeDefenseTarget ${String(target)}`,
            );
          }
          const other = ships.get(ship);
          if (other !== undefined) {
            removeDefenseTarget(other.ai, target, isLive);
          }
          if (targetOf(ship, tick) !== target) continue;
          if (ship === s.id) log.sets.push("setTarget 0");
          else log.crossShip.push(`${String(ship)}.setTarget 0`);
          loseTarget(ship, target);
        }
      },
      noteDistraction: (id, whom) => {
        // The world's D-22 member (`control-impl.ts`), not a call Oolite
        // records (`:1062-1074` is script-side): the actor's target as it is
        // at the call, when a live ship, gets `shipAttackerDistracted`.
        if (id !== s.id || whom === NO_ENTITY) return;
        const current = targetOf(s.id, tick);
        if (current === NO_ENTITY || view.ship(current) === undefined) return;
        post({ to: current, name: "shipAttackerDistracted", a: whom }, s.id);
      },
      appointGroupLeader: (id, groupId, leader) => {
        // Plan 23.1-15: the oracle records the appointment as the group's
        // `leader` set (`:4749-4757`); the later thinks see the new leader.
        if (id !== s.id) return;
        log.sets.push(
          `appointGroupLeader ${String(groupId)} ${String(leader)}`,
        );
        leaders.set(groupId, leader);
      },
      joinGroup: (id, groupId) => {
        // Plan 23.1-14: the oracle records the join as the ship's `group`
        // set (`:3382`); the ship's later thinks see it in the group.
        if (id !== s.id) return;
        log.sets.push(`joinGroup ${String(groupId)}`);
        joins.set(s.id, groupId);
      },
      requestHelpFromGroup: (id) => {
        if (id !== s.id) return;
        recorded("requestHelpFromGroup");
        log.calls.push("requestHelpFromGroup");
      },
      broadcastDistressMessage: (id) => {
        if (id !== s.id) return;
        recorded("broadcastDistressMessage");
        log.calls.push("broadcastDistressMessage");
      },
      offerToEscort: (id) => {
        if (id !== s.id) return false;
        // An accepted offer puts the ship in the mother's escort group before
        // the events (`ShipEntity.m:11959-11972`).
        const offer = own.find(
          ({ index, entry }) =>
            !consumed.has(index) && entry.member === "offerToEscort",
        )?.entry;
        if (offer?.returned === true) {
          const mother = refId(offer.args[0]);
          const escorts = shipFactsAt(world, mother, tick)?.escorts ?? [];
          if (!escorts.includes(s.id)) {
            write({ tick, ship: mother, escorts: [...escorts, s.id] });
          }
        }
        const answer = recorded("offerToEscort") === true;
        log.calls.push("offerToEscort");
        return answer;
      },
      dockEscorts: (id) => {
        if (id !== s.id) return;
        // The release drops the escort group before the events
        // (`ShipEntity.m:12104-12136`; `tools/ai-harness/ai-host.ts`): the
        // view derives a founder's escorts' group and owner from it.
        write({ tick, ship: s.id, escorts: [] });
        recorded("dockEscorts");
        log.calls.push("dockEscorts");
      },
      commsMessage: (id, key) => {
        if (id !== s.id) return;
        recorded("commsMessage");
        log.calls.push(`commsMessage [${key}]`);
      },
      requestDockingInstructions: (id) => {
        if (id !== s.id) return null;
        const answer = dockingAnswer(recorded("requestDockingInstructions"));
        log.calls.push("requestDockingInstructions");
        return answer === null
          ? null
          : { ...answer, destination: toOolite(answer.destination) };
      },
      exitSystem: (id, destination) => {
        if (id !== s.id) return false;
        // The jump's wormhole is open before the events the call posts.
        const position = view.ship(s.id)?.position;
        if (position !== undefined) {
          holes.set(s.id, {
            id: s.id,
            position,
            expiryTime: holeCollapseTick / ORACLE_TICKS_PER_SECOND,
            destination: destination ?? -1,
          });
        }
        const answer = recorded("exitSystem") === true;
        log.calls.push("exitSystem");
        // The D-02 stand-in retires a ship that jumped (`retireShip(id,
        // "jumped")`): it thinks no more and hears nothing after this think.
        if (answer) s.departed = true;
        else holes.delete(s.id);
        return answer;
      },
      notifyGroupOfWormhole: (id) => {
        if (id !== s.id) return;
        recorded("notifyGroupOfWormhole");
        log.calls.push("notifyGroupOfWormhole");
      },
      enterWormhole: (id) => {
        if (id !== s.id) return;
        recorded("enterWormhole");
        log.calls.push("enterWormhole");
      },
      dumpCargo: (id, count) => {
        if (id !== s.id) return;
        recorded("dumpCargo");
        log.calls.push(`dumpCargo ${String(count)}`);
      },
      // Plan 25-10: the status Oolite's script would write, in the notation of
      // `recordedCrossShipOf`; the world takes it (`control-impl.ts`).
      markOffender: (id, target, offence) => {
        const marked = shipFactsAt(world, target, tick);
        if (id !== s.id || marked === undefined) return;
        const { by, bits } = SCRIPT_MARKS[offence];
        const bounty = markOffender(marked.bounty, bits);
        log.crossShip.push(`${String(target)} ${by}: ${String(bounty)}`);
        if (
          offence !== "attackedInnocent" ||
          mayRaiseBountyProperty(scanClassOf(marked.scanClass))
        ) {
          write({ tick, ship: target, bounty });
        }
      },
      reduceOffence: (id, target) => {
        const helper = shipFactsAt(world, target, tick);
        if (id !== s.id || helper === undefined) return;
        const bounty = assistedPolice(helper.bounty);
        log.crossShip.push(
          `${String(target)} assisting police: ${String(bounty)}`,
        );
        write({ tick, ship: target, bounty });
      },
      markTargetForFines: (id) => {
        if (id !== s.id) return false;
        const answer = recorded("markTargetForFines") === true;
        if (answer) {
          write({ tick, ship: targetOf(s.id, tick), markedForFines: true });
        }
        log.calls.push("markTargetForFines");
        return answer;
      },
      // Plan 25-07: `this.ship.lightsActive = on` (`:4837`, `:4843`).
      setLights: (id, on) => {
        if (id === s.id) log.sets.push(`setLights ${String(on)}`);
      },
      // Plan 25-07: `this.ship.primaryRole = role` (`:4783`, `:4787`), the
      // leader's as a cross-ship effect (`:4764`).
      setPrimaryRole: (id, target, role) => {
        if (id !== s.id) return;
        write({ tick, ship: target, primaryRole: role });
        if (target === s.id) log.sets.push(`setPrimaryRole ${role}`);
        else log.crossShip.push(`${String(target)}.setPrimaryRole ${role}`);
      },
      // Plan 32-09: the self-destruct timer of an abandoned hull (`:5586`);
      // no recorded oracle has a hulk, so it is only logged.
      startSelfDestruct: (id) => {
        if (id === s.id) log.calls.push("startSelfDestruct");
      },
      // Phase 35: the ends of a missile; no recorded oracle has one.
      detonate: (id) => {
        if (id === s.id) log.calls.push("detonate");
      },
      selfDestruct: (id) => {
        if (id === s.id) log.calls.push("selfDestruct");
      },
    };
    return { self: s.id, view, ctl, ai: s.ai, random: s.stream.random };
  };

  /** Run `call` on `s`'s context with the inline sink for `s` installed (`invoke`, `step.ts`). */
  const invoke = (
    s: Replayed,
    ctx: AiContext,
    call: (ctx: AiContext) => void,
  ): void => {
    const previous = inline;
    inline = {
      actor: s.id,
      deliver: (event) => {
        s.module.onEvent?.(ctx, event);
      },
      depth: 0,
    };
    try {
      call(ctx);
    } finally {
      inline = previous;
    }
  };

  /** Deliver the queued events from `from` on, in FIFO passes (the per-think drain, D-16). */
  const drain = (from: number, tick: number, think: OracleThink): void => {
    while (queue.length > from) {
      const batch = queue.splice(from);
      for (const { event, from: sender } of batch) {
        if (event.to !== sender && hasAi(event.to)) {
          posted.push({ tick, from: sender, to: event.to, name: event.name });
        } else if (event.to === sender) {
          queuedSelf.push({
            tick,
            from: sender,
            to: event.to,
            name: event.name,
          });
        }
        const s = ships.get(event.to);
        if (s === undefined || s.stopped || s.departed) continue;
        const ctx = contextOf(s, tick, think);
        invoke(s, ctx, (c) => s.module.onEvent?.(c, event));
      }
    }
  };

  /** `makePriorityAi`'s think (`engine.ts`), with its walk recorded. */
  const thinkOf = (s: Replayed, ctx: AiContext): void => {
    if (mode === "module") {
      s.module.think(ctx);
      return;
    }
    const ai = ctx.ai;
    if (isStarted(ai)) {
      ai.wakeTick = 0;
      const walk = reconsider(ctx, s.trees);
      if (walk !== null) {
        logOf(s.id).walk = {
          path: walk.path,
          behaviour: names.get(walk.behaviour) ?? "(unnamed)",
        };
      }
    } else if (isPriorityBuilt(ai)) {
      startPriority(ctx, tables.treeStarts);
    }
    ai.nextThinkTick = MAX_AI_TICK;
  };

  /** Apply one injected op on `s`'s context, as the scenario's world script did. */
  const inject = (s: Replayed, ctx: AiContext, op: InjectionOp): void => {
    switch (op.kind) {
      case "setPriorities": {
        // A new list keeps the parameters (Oolite's flags), so it takes the
        // place of the ship's own tree in its tables.
        const tree = readSlot(s.ai.params, "tree") ?? s.tree;
        s.trees[tree] = injectedList(op.list, synthetic, s.scratch, names);
        setPriorities(ctx, tree);
        return;
      }
      case "reconsiderIn":
        reconsiderIn(ctx, op.delta);
        return;
      case "reconsiderNow":
        reconsiderNow(ctx);
        return;
      case "event":
        s.module.onEvent?.(ctx, eventFromEntry(s.id, op.name, argsOf(op.args)));
        return;
      case "intership": {
        const field = INTERSHIP_FIELDS.find((f) => f === op.key);
        if (field === undefined) {
          throw new Error(`replayTimeline: no intership field ${op.key}`);
        }
        setCargoDemand(s.ai, field, packedField(op.value));
        return;
      }
      default: {
        const unreachable: never = op;
        throw new Error(`replayTimeline: ${JSON.stringify(unreachable)}`);
      }
    }
  };

  /** The engine-side facts a replayed ship keeps on its component, at the first tick or a change. */
  const seedEngineSide = (s: Replayed, tick: number): void => {
    const facts = shipFactsAt(world, s.id, tick);
    if (facts === undefined) return;
    const changed = fixture.changes.filter(
      (c) => c.ship === s.id && c.tick === tick,
    );
    const first = tick === fixture.ticks.first;
    if (first || changed.some((c) => c.defenseTargets !== undefined)) {
      const view = fakeView(world, tick);
      clearDefenseTargets(s.ai);
      for (const id of facts.defenseTargets) {
        addDefenseTarget(s.ai, id, (other) => view.isValid(other));
      }
      s.expected["defenseTargets"] = [...facts.defenseTargets];
    }
    if (first || changed.some((c) => c.aggressor !== undefined)) {
      setPrimaryAggressor(s.ai, facts.aggressor ?? NO_ENTITY);
    }
    if (changed.some((c) => c.target !== undefined)) targets.delete(s.id);
  };

  /** The oracle's state writes to `p` in a think, applied to its expected state; a difference or null. */
  const applyRecordedState = (
    p: Replayed,
    entries: readonly TraceEntry[],
    tick: number,
  ): Divergence | null => {
    for (const e of entries) {
      if (e.type === "param") {
        if (
          e.key.startsWith("oolite_flag_") ||
          e.key === "oolite_friendlyRoles" ||
          e.key === "oolite_personalityMatchesLeader" ||
          e.key === "oolite_escortRole" ||
          e.key === "oolite_leaderRole"
        ) {
          // Tree constants, held against the tree at its start.
          continue;
        }
        const decode = DECODED_PARAMETERS[e.key];
        if (decode !== undefined) p.expected[e.key] = decode(e.value);
        else if (p.scratch.has(e.key)) {
          p.expected[e.key] = decodeValue(e.value);
        } else {
          return {
            tick,
            ship: p.id,
            site: `parameter ${e.key} (not decoded)`,
            got: undefined,
            want: e.value,
          };
        }
      } else if (e.type === "intership") {
        p.expected[`intership.${e.key}`] = decodeIntership(e.key, e.value);
      } else if (e.type === "call" && e.on === undefined) {
        const def = idsOf(p.expected["defenseTargets"]);
        const target = refId(e.args[0]);
        if (
          e.member === "addDefenseTarget" &&
          target !== NO_ENTITY &&
          !def.includes(target)
        ) {
          p.expected["defenseTargets"] = [...def, target];
        } else if (e.member === "removeDefenseTarget") {
          p.expected["defenseTargets"] = def.filter((d) => d !== target);
        } else if (e.member === "clearDefenseTargets") {
          p.expected["defenseTargets"] = [];
        }
      } else if (
        e.type === "set" &&
        e.member === "target" &&
        e.on === undefined &&
        refId(e.value) === NO_ENTITY
      ) {
        // Plan 25-10: a cleared target leaves the defense targets too
        // (`noteLostTarget`), which Oolite does without a recorded call.
        const at = fixture.trace.indexOf(e);
        const lost = oracleTargetAt(fixture, at, tick, p.id);
        p.expected["defenseTargets"] = idsOf(
          p.expected["defenseTargets"],
        ).filter((d) => d !== lost);
      } else if (e.type === "handlers") {
        p.expectedHandlers = recordedHandlerNames(e.names);
      } else if (
        e.type === "set" &&
        e.member === "AIScriptWakeTime" &&
        e.on === undefined &&
        typeof e.value === "number"
      ) {
        p.expectedWake = wakeTickOfSeconds(e.value);
      }
    }
    return null;
  };

  /** Compare one think of `s` with the oracle's; the first difference, or null. */
  const compare = (
    s: Replayed,
    think: OracleThink,
    tick: number,
  ): Divergence | null => {
    const owners = spanOwners(fixture, think);
    const span = fixture.trace.slice(think.from, think.to);
    // The thinker, then every other replayed ship the think's drain reached,
    // the oracle's nesting ran a handler of, or the thinker wrote an
    // intership entry on (plan 23.1-15: a pirate's demand on its victim).
    const written = new Set(
      span.flatMap((e) =>
        e.type === "intership" && e.ship !== s.id ? [e.ship] : [],
      ),
    );
    const touched = [
      s.id,
      ...[...ships.keys()].filter(
        (id) =>
          id !== s.id &&
          (logs.has(id) ||
            owners.some((o) => o.owner === id) ||
            written.has(id)),
      ),
    ];
    for (const id of touched) {
      const p = ships.get(id);
      if (p === undefined) continue;
      const at = (site: string, got: unknown, want: unknown) =>
        JSON.stringify(got) === JSON.stringify(want)
          ? null
          : { tick, ship: id, site, got, want };
      const log = logOf(id);
      const mine = owners.filter((o) => o.owner === id).map((o) => o.entry);
      const draws = mine.flatMap((e) =>
        e.type === "draw"
          ? [{ index: e.index, value: e.value, site: e.site }]
          : [],
      );
      const differences = [
        at(
          `draws (oracle sites: ${draws.map((d) => d.site).join(", ") || "none"})`,
          p.stream.drawn
            .slice(log.drawFrom)
            .map((value, i) => ({ index: log.drawFrom + i, value })),
          draws.map(({ index, value }) => ({ index, value })),
        ),
        id === s.id && mode === "walk"
          ? at(
              "walk",
              log.walk,
              ((w: WalkEntry | undefined) =>
                w === undefined
                  ? null
                  : { path: w.path, behaviour: w.behaviour })(
                mine.find((e): e is WalkEntry => e.type === "walk"),
              ),
            )
          : null,
        at("sets", log.sets, recordedSetsOf(fixture, mine, id)),
        at("calls", log.calls, recordedCallsOf(mine, id)),
        at("cross-ship effects", log.crossShip, recordedCrossShipOf(mine, id)),
      ];
      const first = differences.find((d) => d !== null);
      if (first !== undefined && first !== null) return first;
      if (think.kind === "wake" && id === s.id) p.expectedWake = 0;
      const undecoded = applyRecordedState(
        p,
        span.filter((e) => "ship" in e && e.ship === id),
        tick,
      );
      if (undecoded !== null) return undecoded;
      const got = decodedState(p.ai, p.scratch, frame);
      for (const key of Object.keys(got)) {
        const d = at(`state ${key}`, got[key], p.expected[key] ?? null);
        if (d !== null) return d;
      }
      const handlers = at(
        "handlers",
        handlerNamesOf(tables, readSlot(p.ai.params, "hs")),
        p.expectedHandlers,
      );
      if (handlers !== null) return handlers;
      const wake = at("wake", p.ai.wakeTick, p.expectedWake);
      if (wake !== null) return wake;
      if (think.kind === "start" && id === s.id) {
        const d = treeConstantsDifference(fixture, think, p.tree);
        if (d !== null) return { tick, ship: id, site: "tree constants", ...d };
      }
    }
    // The nested deliveries to other ships, against the drain's.
    const nested = span
      .filter(
        (e): e is EventEntry =>
          e.type === "event" &&
          e.depth >= 1 &&
          typeof e.from === "number" &&
          e.from !== e.to &&
          ships.has(e.from),
      )
      .map((e) => ({
        tick,
        from: typeof e.from === "number" ? e.from : NO_ENTITY,
        to: e.to,
        name: eventNameOf(e.name),
      }));
    if (JSON.stringify(posted) !== JSON.stringify(nested)) {
      return {
        tick,
        ship: s.id,
        site: "events to other ships",
        got: posted,
        want: nested,
      };
    }
    return null;
  };

  /** One think of `s` (its kind and op as the run reached it), compared; a divergence or null. */
  const runThink = (
    s: Replayed,
    kind: OracleThink["kind"],
    tick: number,
    op?: InjectionOp,
  ): Divergence | null => {
    const think = s.thinks[s.next];
    if (think?.tick !== tick || think.kind !== kind) {
      return {
        tick,
        ship: s.id,
        site: "schedule",
        got: { tick, kind },
        want:
          think === undefined ? null : { tick: think.tick, kind: think.kind },
      };
    }
    s.next += 1;
    current = think;
    logs.clear();
    posted = [];
    logOf(s.id);
    const ctx = contextOf(s, tick, think);
    const watermark = queue.length;
    invoke(s, ctx, (c) => {
      if (op !== undefined) inject(s, c, op);
      else thinkOf(s, c);
    });
    drain(watermark, tick, think);
    const difference = compare(s, think, tick);
    const exclusion = exclusions.find(
      (x) => x.ship === s.id && x.tick === tick,
    );
    if (exclusion !== undefined) {
      excluded.push({ exclusion, difference });
      for (const stopped of [
        s,
        ...(exclusion.stops ?? []).map((id) => ships.get(id)),
      ]) {
        if (stopped === undefined || stopped.stopped) continue;
        stopped.stopped = true;
        unreplayed.push(...stopped.thinks.slice(stopped.next));
      }
      return null;
    }
    if (difference !== null) return difference;
    compared.push(think);
    residuals.push(...posted);
    return null;
  };

  const finish = (divergence: Divergence | null): TimelineResult => ({
    divergence,
    residuals,
    queuedSelf,
    compared,
    excluded,
    unreplayed,
    components,
  });

  const order = [...ships.values()];
  for (let tick = fixture.ticks.first; tick <= fixture.ticks.last; tick += 1) {
    for (const s of order) {
      // Plan 25-10: a ship that died or docked has left the universe.
      const status = shipFactsAt(world, s.id, tick)?.status ?? "";
      if (GONE_STATUSES.includes(status)) s.departed = true;
      if (!s.stopped && !s.departed) seedEngineSide(s, tick);
    }
    const live = order.filter((s) => !s.stopped && !s.departed);
    const starting = live.filter((s) => tick >= s.ai.nextThinkTick);
    const wakeDue = (s: Replayed): boolean =>
      s.ai.wakeTick > 0 && tick >= s.ai.wakeTick;
    if (
      starting.length > 0 &&
      live.some((s) => !starting.includes(s) && wakeDue(s))
    ) {
      throw new Error(
        `replayTimeline: tick ${String(tick)} starts one ship and wakes another; the step's one ascending pass and the recorder's order would differ`,
      );
    }
    for (const s of starting) {
      const d = runThink(s, "start", tick);
      if (d !== null) return finish(d);
    }
    for (const injection of fixture.injections) {
      if (injection.tick !== tick) continue;
      const s = ships.get(injection.ship);
      if (s === undefined || s.stopped || s.departed) continue;
      const d = runThink(s, "inject", tick, injection.op);
      if (d !== null) return finish(d);
    }
    for (const s of order) {
      if (s.stopped || s.departed || !wakeDue(s)) continue;
      const d = runThink(s, "wake", tick);
      if (d !== null) return finish(d);
    }
  }
  for (const s of order) {
    const missed = s.stopped ? undefined : s.thinks[s.next];
    if (missed !== undefined) {
      return finish({
        tick: missed.tick,
        ship: s.id,
        site: "schedule",
        got: null,
        want: { tick: missed.tick, kind: missed.kind },
      });
    }
  }
  return finish(null);
}

// ---------------------------------------------------------------------------
// The escort replays' shared pieces (plan 23-33)

/**
 * The tree a fixture ship runs when the escorts are replayed too: a trader's
 * by its primary role (`traderTreeFor`), an escort's the `escort` tree
 * (`oolite-escortAI.js`); a ship with no AI none.
 */
export function escortTreeOf(ship: ShipFacts): string | undefined {
  if (ship.role === "trader") return traderTreeFor(ship.primaryRole);
  if (ship.role === "escort") return "escort";
  return undefined;
}

/**
 * The trees of a shuttle fixture's ships (plan 32-06): a ship running
 * `oolite-shuttleAI.js` flies the `shuttle` tree; a ship with no AI none.
 */
export function shuttleTreeOf(ship: ShipFacts): string | undefined {
  return ship.role === "shuttle" ? SHUTTLE_TREE_ID : undefined;
}

/**
 * The trees of a pirate fixture's ships (plan 23.1-15): each pirate script's
 * tree, the freighter's and interceptor's by their start branch (the
 * fixture's system is the current one; the facts give the fuel in light
 * years), a trader's by its role; every other ship unreplayed.
 */
export function pirateTreeOf(
  fixture: AiFixture,
): (ship: ShipFacts) => string | undefined {
  return (ship) => {
    const branch = (): PirateStartBranch =>
      pirateStartBranch({
        homeSystem: ship.homeSystem,
        destinationSystem: ship.destinationSystem,
        currentSystem: fixture.facts.system.id,
        fuel: Math.round(ship.fuel * 10),
      });
    switch (ship.role) {
      case "pirate":
        return "pirate";
      case "pirateFighter":
        return "pirate-fighter";
      case "pirateFreighter":
        return pirateFreighterTreeFor(branch());
      case "pirateInterceptor":
        return pirateInterceptorTreeFor(ship.primaryRole, branch());
      case "trader":
        return traderTreeFor(ship.primaryRole);
      default:
        return undefined;
    }
  };
}

/**
 * The trees of a law fixture's ships (plan 25-10): a police ship's by its
 * primary role, a hunter's and a defence ship's the one of its script, every
 * other ship's as in a pirate fixture.
 */
export function lawTreeOf(
  fixture: AiFixture,
): (ship: ShipFacts) => string | undefined {
  const others = pirateTreeOf(fixture);
  return (ship) => {
    switch (ship.role) {
      case "police":
        return policeTreeFor(ship.primaryRole);
      case "hunter":
        return "hunter";
      case "defence":
        return "defense-ship";
      default:
        return others(ship);
    }
  };
}

/** The first divergence on one line ("none" without one), so a failure names its tick, ship and site. */
export function divergenceLine(result: TimelineResult): string {
  const d = result.divergence;
  return d === null
    ? "none"
    : `tick ${String(d.tick)} ship ${String(d.ship)} ${d.site}: ${JSON.stringify(d.got)} != ${JSON.stringify(d.want)}`;
}

/** A residual with the reason the oracle's nesting and Wegolite's drain differ in order. */
export interface PinnedResidual extends Residual {
  readonly why: string;
}

/** What differs between a replay's residuals and the pinned list of its fixture (empty when equal). */
export function residualProblems(
  id: string,
  result: TimelineResult,
  pins: Readonly<Record<string, readonly PinnedResidual[]>>,
): string[] {
  const want = (pins[id] ?? []).map(({ tick, from, to, name }) => ({
    tick,
    from,
    to,
    name,
  }));
  return JSON.stringify(result.residuals) === JSON.stringify(want)
    ? []
    : [
        `${id}: residuals ${JSON.stringify(result.residuals)} != ${JSON.stringify(want)}`,
      ];
}

/** The oracle's events at depth 1 or more from one ship to another (a residual can only be one). */
export function nestedToOthers(fixture: AiFixture): Residual[] {
  let tick = fixture.ticks.first;
  const out: Residual[] = [];
  for (const entry of fixture.trace) {
    if ("tick" in entry) tick = entry.tick;
    if (
      entry.type === "event" &&
      entry.depth >= 1 &&
      typeof entry.from === "number" &&
      entry.from !== entry.to
    ) {
      out.push({ tick, from: entry.from, to: entry.to, name: entry.name });
    }
  }
  return out;
}
