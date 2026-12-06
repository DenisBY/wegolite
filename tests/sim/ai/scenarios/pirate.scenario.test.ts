// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Pirates fly their trees in a populated world with the AI on (Phase 23.1,
 * plan 23.1-17, AI-04, D-19; success criterion 2).
 *
 * The world is the Node twin of a `?test=1&ai=1` session in Riedquat
 * (`g0-s46`, an anarchy), stepped through `stepSim` with the options the sim
 * driver passes (`tests/helpers/ai-world.ts`). The pirates spawn with the trees
 * of the AI Oolite gives them (`priorityTreeOf`, the populator's `switchAI`
 * writes); nothing here commands a pirate. A scenario only places a trader or
 * the player near the largest pirate pack, or removes pack members. The
 * expected outcomes are Oolite's rules, not a run of this port:
 *
 * - the pack leader runs `templateLeadPirateMission` (`oolite-priorityai.js:
 *   6263-6296`): a scanned victim (`conditionScannerContainsPirateVictims`,
 *   `:2295-2304`) at good odds (`conditionCombatOddsGood`, `:1446-1451`) is
 *   robbed (`behaviourRobTarget`, `:3594-3702`): the demand is recorded with the
 *   group leader (`cargodemanded`, `:3664-3676`) and told to the victim
 *   (`cargodemand`, `:3678-3682`), the robber attacks and remembers the victim
 *   (`oolite_lastPirateVictim`, `:3690`);
 * - a losing trader that can pay pays (`conditionPiratesCanBePaidOff`,
 *   `:2131-2148`; `behaviourPayOffPirates`, `:3455-3462`): it marks itself paid
 *   (`cargodemandpaid`) and flees (`behaviourFleeCombat`);
 * - the robber reads the demand as met only from cargo it saw dropped
 *   (`conditionCargoDemandsMet`, `:2028-2086`, the `oolite_cargoDropped` count
 *   that only the `cargoDumpedNearby` response raises, `:4998-5008`). The NPC
 *   dump releases no pod before Phase 24 (FIDELITY E-325), so nothing posts
 *   `cargoDumpedNearby`, the demand stays unmet and the attack continues;
 * - a paid ship is no pirate victim (`:2302`, the `cargodemandpaid` term);
 * - the player is a victim like any ship that carries cargo (`:2295-2304`);
 * - a pack that has lost members is at attrition (`conditionGroupAttritionReached`,
 *   `:1460-1480`) and weaker, so where the whole pack robs, the depleted one
 *   finds the odds not good and does not attack. A pack already in combat
 *   does not read attrition: the freighter's combat entries
 *   (`oolite-pirateFreighterAI.js:49-110`, `conditionInCombat` then
 *   `behaviourDestroyCurrentTarget`) come before every branch entry, and its
 *   only in-combat exit is `conditionLosingCombat` (damage or terrible odds);
 *   attrition is read in the `away` branch only (`:147-150`). So the case
 *   shows the attrition decision where the tree takes it, before the attack.
 *
 * Outside the window W after the payment Oolite clears the robbery's state:
 * the trader's `conditionInCombat` deletes `cargodemandpaid` when it is not at
 * red alert (`:1500-1522`, `:1517-1520`), its `conditionInCombatWithHostiles`
 * whenever no hostile is near (`:1525-1570`, `:1568`), and the pirate's
 * `configurationForgetCargoDemand` (`:4794-4818`), a preconfiguration at
 * `:6272`, forgets the demand, after which `conditionCargoDemandsMet` answers
 * true (`:2036`, `:2075-2078`). The robbery case therefore asserts the unmet
 * demand and the dropped victim only inside W: the ticks after the payment on
 * which the robber still targets the trader, the trader is at red alert, the
 * trader is still marked paid and the leader still holds its demand.
 *
 * No world hash is pinned (D-19), and no ship is commanded to fire: pirates
 * steer to attack but request no shot before the switch-on (plan 23.1-20).
 */

import { describe, expect, it } from "vitest";

import { configurationCheckScanner } from "../../../../src/sim/ai/priority/configurations.js";
import {
  conditionCargoDemandsMet,
  conditionCombatOddsGood,
  conditionGroupAttritionReached,
  conditionScannerContainsPirateVictims,
} from "../../../../src/sim/ai/priority/conditions-pirate.js";
import { getParameter } from "../../../../src/sim/ai/priority/engine.js";
import {
  cargoDemand,
  readEntry,
} from "../../../../src/sim/ai/priority/state.js";
import { TICKS_PER_SECOND } from "../../../../src/sim/ai/time.js";
import type { AiContext } from "../../../../src/sim/ai/types.js";
import { add, sub, vec } from "../../../../src/sim/math.js";
import { PLAYER_COLLISION_RADIUS_M } from "../../../../src/sim/npc/stats.js";
import { createRngState, rngNext } from "../../../../src/sim/rng.js";
import { npcStepFactsFor } from "../../../../src/sim/sim.js";
import { createShipControl } from "../../../../src/sim/world/control-impl.js";
import type { Entity } from "../../../../src/sim/world/entity.js";
import { NO_ENTITY, PLAYER_ID } from "../../../../src/sim/world/ids.js";
import type { BehaviourId, EntityId } from "../../../../src/sim/world/ids.js";
import { retireShip } from "../../../../src/sim/world/retire.js";
import {
  parseWorldSnapshot,
  restoreWorld,
  snapshotWorld,
} from "../../../../src/sim/world/snapshot.js";
import { createWorldView } from "../../../../src/sim/world/view-impl.js";
import type { WorldView } from "../../../../src/sim/world/view.js";
import type { World } from "../../../../src/sim/world/world.js";
import {
  aiWorldTwin,
  distanceBetween,
  escortsOf,
  parkPlayer,
  parkingIntent,
  placePlayerNear,
  treeOf,
} from "../../../helpers/ai-world.js";
import type { AiWorldTwin } from "../../../helpers/ai-world.js";

/** Riedquat, a galaxy-0 anarchy (government 0). */
const RIEDQUAT = "g0-s46";

/** The lifecycle epoch of every run here: its largest pack has six members. */
const EPOCH = 1;

/** Where a placed victim appears from the pack leader, inside scanner range. */
const VICTIM_METRES = 6_000;

/** Where the escorted trader waits first, beyond scanner range (25.6 km). */
const FAR_METRES = 60_000;

/** Where the player rests from the pack leader, inside scanner range. */
const PLAYER_METRES = 8_000;

/** Oolite's scanner range (`SCANNER_MAX_RANGE`, 25.6 km). */
const SCANNER_RANGE = 25_600;

/** The tick the depleted-pack runs bring the trader in: the pack has thought by then. */
const BRING_IN_TICK = 400;

/** Two simulated minutes: the bound of every wait here. */
const BOUND_TICKS = 2 * 60 * TICKS_PER_SECOND;

/**
 * How long an encounter is watched once the leader has taken the trader as
 * its target: a minute, several of the tree's reconsider periods.
 */
const WATCH_TICKS = 60 * TICKS_PER_SECOND;

/** One simulated minute: the span of the window W the robbery case watches. */
const WINDOW_BOUND_TICKS = 60 * TICKS_PER_SECOND;

/** Oolite's red alert (`ALERT_CONDITION_RED`, `ShipEntity.h:169-172`). */
const RED_ALERT = 3;

/** A scenario of this file runs many thousand world steps. */
const SCENARIO_TIMEOUT_MS = 180_000;

/**
 * The attack behaviours `performAttack` and the attack dispatcher move a ship
 * between (`ShipEntity.m:4030-4190`, the `behaviour_attack_*` family).
 */
const ATTACK_BEHAVIOURS: ReadonlySet<BehaviourId> = new Set<BehaviourId>([
  "ATTACK_TARGET",
  "ATTACK_FLY_TO_TARGET",
  "ATTACK_FLY_FROM_TARGET",
  "ATTACK_FLY_TO_TARGET_SIX",
  "ATTACK_FLY_TO_TARGET_TWELVE",
  "ATTACK_BREAK_OFF_TARGET",
  "ATTACK_SLOW_DOGFIGHT",
  "ATTACK_SNIPER",
  "ATTACK_BROADSIDE",
  "ATTACK_BROADSIDE_LEFT",
  "ATTACK_BROADSIDE_RIGHT",
  "CLOSE_TO_BROADSIDE_RANGE",
  "CLOSE_WITH_TARGET",
  "RUNNING_DEFENSE",
  "EVASIVE_ACTION",
]);

/** The flee behaviours `behaviourFleeCombat` sets (`performFlee`, `ShipEntity.m:4800-4838`). */
const FLEE_BEHAVIOURS: ReadonlySet<BehaviourId> = new Set<BehaviourId>([
  "FLEE_TARGET",
  "FLEE_EVASIVE_ACTION",
]);

describe("a pirate robbery in an anarchy, as far as it goes before NPC cargo release (Phase 24, R1-H3)", () => {
  it(
    "should write the demand on the pack leader (cargodemanded) and on the victim (cargodemand)",
    () => {
      // Arrange, Act
      const run = robbery();

      // Assert: the leader robs, so the demand is its own and the victim's.
      expect(run.atDemand.leaderDemanded).toBeGreaterThan(0);
      expect(run.atDemand.victimDemand).toBe(run.atDemand.leaderDemanded);
      expect(run.atDemand.leaderTarget).toBe(run.trader);
      expect(run.atDemand.lastPirateVictim).toBe(run.trader);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should have the trader pay (cargodemandpaid set, cargodemand cleared) and flee",
    () => {
      // Arrange, Act
      const run = robbery();

      // Assert
      expect(run.payTick).toBeGreaterThan(run.demandTick);
      expect(run.atPay.paid).toBe(1);
      expect(run.atPay.demand).toBe(-1);
      expect(FLEE_BEHAVIOURS.has(run.atPay.behaviour)).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should keep attacking the paid trader with the demand unmet, because cargo release is Phase 24",
    () => {
      // Arrange, Act
      const run = robbery();

      // Assert: W holds at least one tick, so the check is not vacuous.
      expect(run.window.length).toBeGreaterThan(0);
      for (const tick of run.window) {
        // Nothing posts `cargoDumpedNearby` (E-325), so `oolite_cargoDropped`
        // never rises and the demand is never met.
        expect(tick.demandsMet, `tick ${String(tick.tick)}`).toBe(false);
        expect(
          ATTACK_BEHAVIOURS.has(tick.leaderBehaviour),
          `tick ${String(tick.tick)}: ${tick.leaderBehaviour}`,
        ).toBe(true);
      }
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should drop the paid trader from a second pirate's victim scan, which matched it before the payment",
    () => {
      // Arrange, Act
      const run = robbery();

      // Assert: the probing pirate is not the robber, and remembers no victim,
      // so only the `cargodemandpaid` term (:2302) can tell the two apart.
      for (const probe of [run.beforePayment, run.insideWindow]) {
        expect(probe.prober).not.toBe(run.leader);
        expect(probe.lastPirateVictim).toBe(NO_ENTITY);
        expect(probe.traderInScan).toBe(true);
      }
      expect(run.beforePayment.paid).toBe(-1);
      expect(run.beforePayment.matches).toBe(true);
      expect(run.beforePayment.selected).toBe(run.trader);
      expect(run.insideWindow.paid).toBe(1);
      expect(run.insideWindow.matches).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

describe("pirate packs in a world (success criterion 2)", () => {
  it(
    "should pick the player, carrying cargo within scanner range, as its victim unprompted and attack",
    () => {
      // Arrange: the player parks with 20 t of food in the hold, then rests
      // near the largest pack. It never fires.
      const twin = aiWorldTwin({
        systemId: RIEDQUAT,
        epoch: EPOCH,
        playerCargo: { food: 20 },
      });
      parkPlayer(twin);
      const leader = largestPackLeader(twin.world);
      placePlayerNear(twin, leader.position, PLAYER_METRES);
      const before = live(twin).cargoSpace(PLAYER_ID);
      let demandAt = -1;
      let targetedEarlier = false;

      // Act
      for (let i = 0; i < BOUND_TICKS && demandAt < 0; i += 1) {
        twin.step();
        if (cargoDemand(aiOf(leader), "cargodemanded") > 0) {
          demandAt = twin.state.tick;
        } else if (leader.nav.targetId === PLAYER_ID) {
          targetedEarlier = true;
        }
      }

      // Assert
      expect(twin.system.government).toBe(0);
      expect(before.used).toBeGreaterThan(0);
      expect(
        distanceBetween(leader.position, twin.state.position),
      ).toBeLessThan(SCANNER_RANGE);
      expect(demandAt).toBeGreaterThan(0);
      expect(targetedEarlier).toBe(false);
      expect(leader.nav.targetId).toBe(PLAYER_ID);
      expect(readEntry(aiOf(leader), "lastPirateVictim")).toBe(PLAYER_ID);
      expect(ATTACK_BEHAVIOURS.has(leader.nav.behaviour)).toBe(true);
    },
    SCENARIO_TIMEOUT_MS,
  );

  it(
    "should break off the robbery with a pack that has lost members (GroupAttritionReached, CombatOddsGood false) where the whole pack attacks",
    () => {
      // Arrange, Act: the same encounter twice, an escorted trader brought
      // within scanner range of the largest pack once it has thought; the
      // second time members are first removed until attrition holds.
      const whole = escortedEncounter(false);
      const depleted = escortedEncounter(true);

      // Assert: the whole pack judges the odds good and robs the trader.
      expect(whole.seen).toBeDefined();
      expect(whole.seen?.oddsGood).toBe(true);
      expect(whole.demanded).toBe(true);
      expect(whole.attacked).toBe(true);
      // The depleted pack sees the same trader (it takes it as its target)
      // and finds itself at attrition with the odds not good: no demand, no
      // attack, its behaviour is the tree's next choice.
      expect(depleted.removed).toBeGreaterThan(0);
      expect(depleted.seen).toBeDefined();
      expect(depleted.seen?.attrition).toBe(true);
      expect(depleted.seen?.oddsGood).toBe(false);
      expect(depleted.demanded).toBe(false);
      expect(depleted.attacked).toBe(false);
    },
    SCENARIO_TIMEOUT_MS,
  );
});

// Helpers

/** What one tick of the window W showed. */
interface WindowTick {
  readonly tick: number;
  readonly demandsMet: boolean;
  readonly leaderBehaviour: BehaviourId;
}

/** A victim-scan probe from a second pirate of the pack, on a world copy. */
interface VictimProbe {
  readonly tick: number;
  readonly prober: EntityId;
  readonly lastPirateVictim: number;
  readonly traderInScan: boolean;
  /** The trader's `cargodemandpaid` on the copy (-1 unset). */
  readonly paid: number;
  readonly matches: boolean;
  /** `oolite_scanResultSpecific` after the condition. */
  readonly selected: number;
}

/** What the robbery run saw. */
interface RobberyRun {
  readonly leader: EntityId;
  readonly trader: EntityId;
  readonly demandTick: number;
  readonly atDemand: {
    readonly leaderDemanded: number;
    readonly victimDemand: number;
    readonly leaderTarget: EntityId;
    readonly lastPirateVictim: number;
  };
  readonly payTick: number;
  readonly atPay: {
    readonly paid: number;
    readonly demand: number;
    readonly behaviour: BehaviourId;
  };
  readonly beforePayment: VictimProbe;
  readonly insideWindow: VictimProbe;
  readonly window: readonly WindowTick[];
}

let cachedRobbery: RobberyRun | undefined;

/**
 * The robbery, run once for the four cases: the first trader with cargo is
 * placed `VICTIM_METRES` from the largest pack's leader as the world begins;
 * the player parks (the twin's idle player would fly into the buoy). The run
 * records the demand, the payment, two victim-scan probes and every tick of W.
 */
function robbery(): RobberyRun {
  cachedRobbery ??= runRobbery();
  return cachedRobbery;
}

function runRobbery(): RobberyRun {
  const picked: Entity[] = [];
  const twin = aiWorldTwin({
    systemId: RIEDQUAT,
    epoch: EPOCH,
    arrange: (world) => {
      const leader = largestPackLeader(world);
      const trader = world.store.live.find(
        (ship) => treeOf(ship) === "trader" && ship.cargo > 0,
      );
      if (trader === undefined) throw new Error("the world holds no trader");
      trader.position = add(leader.position, vec(0, 0, VICTIM_METRES));
      picked.push(leader, trader);
    },
  });
  const [leader, trader] = picked;
  if (leader === undefined || trader === undefined) {
    throw new Error("nothing was arranged");
  }
  let index = 0;
  const step = (): void => {
    twin.step(parkingIntent(index));
    index += 1;
  };

  // The demand.
  while (cargoDemand(aiOf(leader), "cargodemanded") <= 0) {
    if (index >= BOUND_TICKS) throw new Error("the pack never robbed");
    step();
  }
  const demandTick = twin.state.tick;
  const atDemand = {
    leaderDemanded: cargoDemand(aiOf(leader), "cargodemanded"),
    victimDemand: cargoDemand(aiOf(trader), "cargodemand"),
    leaderTarget: leader.nav.targetId,
    lastPirateVictim: readEntry(aiOf(leader), "lastPirateVictim"),
  };
  // The positive control, after every other reading of this tick.
  const beforePayment = probeVictimScan(twin, leader, trader);

  // The payment.
  while (cargoDemand(aiOf(trader), "cargodemandpaid") !== 1) {
    if (index >= BOUND_TICKS || trader.dead) {
      throw new Error("the trader never paid");
    }
    step();
  }
  const payTick = twin.state.tick;
  const atPay = {
    paid: cargoDemand(aiOf(trader), "cargodemandpaid"),
    demand: cargoDemand(aiOf(trader), "cargodemand"),
    behaviour: trader.nav.behaviour,
  };

  // The window W.
  const window: WindowTick[] = [];
  let insideWindow: VictimProbe | undefined;
  for (let i = 0; i < WINDOW_BOUND_TICKS && !trader.dead; i += 1) {
    step();
    if (trader.dead || !twin.world.store.get(trader.id)) break;
    const view = live(twin);
    const inWindow =
      leader.nav.targetId === trader.id &&
      view.alertCondition(trader.id) === RED_ALERT &&
      cargoDemand(aiOf(trader), "cargodemandpaid") === 1 &&
      cargoDemand(aiOf(leader), "cargodemanded") > 0;
    if (!inWindow) continue;
    window.push({
      tick: twin.state.tick,
      demandsMet: conditionCargoDemandsMet(contextOf(twin.world, view, leader)),
      leaderBehaviour: leader.nav.behaviour,
    });
    insideWindow ??= probeVictimScan(twin, leader, trader);
  }
  if (insideWindow === undefined) throw new Error("W held no tick");

  return {
    leader: leader.id,
    trader: trader.id,
    demandTick,
    atDemand,
    payTick,
    atPay,
    beforePayment,
    insideWindow,
    window,
  };
}

/**
 * `conditionScannerContainsPirateVictims` from a pack member other than the
 * leader (the robber), on a restored copy of the live world: the member's scan
 * is refreshed as its tree does (`configurationCheckScanner`) before the
 * condition, so the offset draw of `checkScannerWithPredicate` and its
 * `oolite_scanResultSpecific` writes never touch the live run.
 */
function probeVictimScan(
  twin: AiWorldTwin,
  leader: Entity,
  trader: Entity,
): VictimProbe {
  const copy = copyOf(twin.world);
  const prober = copy.store.live.find(
    (ship) =>
      ship.groupId === leader.id &&
      ship.id !== leader.id &&
      treeOf(ship) === "pirate-fighter",
  );
  if (prober === undefined) throw new Error("the pack has no second pirate");
  const view = viewOf(twin, copy);
  const ctx = contextOf(copy, view, prober);
  const lastPirateVictim = readEntry(ctx.ai, "lastPirateVictim");
  configurationCheckScanner(ctx);
  const traderInScan = (getParameter(ctx, "scan") ?? []).includes(trader.id);
  const paid = view.sharedParam(trader.id, "cd")?.cargodemandpaid ?? -1;
  const matches = conditionScannerContainsPirateVictims(ctx);
  return {
    tick: twin.state.tick,
    prober: prober.id,
    lastPirateVictim,
    traderInScan,
    paid,
    matches,
    selected: readEntry(ctx.ai, "scanResultSpecific"),
  };
}

/** What the escorted encounter saw. */
interface Encounter {
  /** Pack members removed before the trader came in. */
  readonly removed: number;
  /** The leader's conditions, on a world copy, on the first tick it targeted the trader. */
  readonly seen:
    { readonly attrition: boolean; readonly oddsGood: boolean } | undefined;
  readonly demanded: boolean;
  readonly attacked: boolean;
}

/**
 * The largest pack and the first escorted trader: the trader and its escorts
 * wait `FAR_METRES` from the leader until `BRING_IN_TICK` (the leader has
 * remembered its group's size, `oolite_groupPower`), then, after removing pack
 * members until `conditionGroupAttritionReached` holds when `deplete`, they
 * are moved `VICTIM_METRES` from it. The run then watches the leader.
 */
function escortedEncounter(deplete: boolean): Encounter {
  const picked: Entity[] = [];
  const twin = aiWorldTwin({
    systemId: RIEDQUAT,
    epoch: EPOCH,
    arrange: (world) => {
      const leader = largestPackLeader(world);
      const trader = world.store.live.find(
        (ship) =>
          treeOf(ship) === "trader" && escortsOf(world, ship).length > 0,
      );
      if (trader === undefined) {
        throw new Error("the world holds no escorted trader");
      }
      moveGroup(world, trader, add(leader.position, vec(0, 0, FAR_METRES)));
      picked.push(leader, trader);
    },
  });
  const [leader, trader] = picked;
  if (leader === undefined || trader === undefined) {
    throw new Error("nothing was arranged");
  }
  for (let i = 0; i < BRING_IN_TICK; i += 1) twin.step(parkingIntent(i));

  let removed = 0;
  if (deplete) {
    const remembered = readEntry(aiOf(leader), "groupPower");
    if (remembered <= 0) throw new Error("the leader remembers no group");
    const members = twin.world.store.live.filter(
      (ship) => ship.groupId === leader.id && ship.id !== leader.id,
    );
    for (const member of members) {
      if (members.length + 1 - removed < remembered * 0.75) break;
      retireShip(twin.world, member.id, "jumped");
      removed += 1;
    }
  }
  moveGroup(twin.world, trader, add(leader.position, vec(0, 0, VICTIM_METRES)));

  let seen: Encounter["seen"];
  let demanded = false;
  let attacked = false;
  let until = BOUND_TICKS;
  for (let i = BRING_IN_TICK; i < until && !leader.dead; i += 1) {
    if (seen !== undefined && demanded && attacked) break;
    twin.step(parkingIntent(i));
    if (cargoDemand(aiOf(leader), "cargodemanded") > 0) demanded = true;
    if (
      leader.nav.targetId === trader.id &&
      ATTACK_BEHAVIOURS.has(leader.nav.behaviour)
    ) {
      attacked = true;
    }
    if (seen === undefined && leader.nav.targetId === trader.id) {
      const copy = copyOf(twin.world);
      const view = viewOf(twin, copy);
      const self = copy.store.get(leader.id);
      if (self === undefined) throw new Error("the leader is gone");
      seen = {
        attrition: conditionGroupAttritionReached(contextOf(copy, view, self)),
        oddsGood: conditionCombatOddsGood(contextOf(copy, view, self)),
      };
      until = Math.min(BOUND_TICKS, i + WATCH_TICKS);
    }
  }
  return { removed, seen, demanded, attacked };
}

/** Move a ship and its escorts so that the ship stands at `to`. */
function moveGroup(
  world: World,
  ship: Entity,
  to: ReturnType<typeof vec>,
): void {
  const delta = sub(to, ship.position);
  for (const member of [ship, ...escortsOf(world, ship)]) {
    member.position = add(member.position, delta);
  }
}

/** The pirate freighter leading the most pack fighters. */
function largestPackLeader(world: World): Entity {
  const fighters = (leader: Entity): number =>
    world.store.live.filter(
      (ship) =>
        ship.groupId === leader.id &&
        ship.id !== leader.id &&
        treeOf(ship) === "pirate-fighter",
    ).length;
  const leaders = world.store.live
    .filter((ship) => String(treeOf(ship)).startsWith("pirate-freighter-"))
    .sort((a, b) => fighters(b) - fighters(a));
  const [largest] = leaders;
  if (largest === undefined || fighters(largest) < 1) {
    throw new Error("the world holds no pirate pack");
  }
  return largest;
}

/** A restored copy of `world`, through the snapshot codec. */
function copyOf(world: World): World {
  return restoreWorld(
    parseWorldSnapshot(JSON.parse(JSON.stringify(snapshotWorld(world)))),
  );
}

/** The view a step of `world` would build, with the step's facts. */
function viewOf(twin: AiWorldTwin, world: World): WorldView {
  const facts = npcStepFactsFor(
    twin.options,
    twin.combat,
    { player: twin.state, layout: twin.layout, world },
    twin.config,
  );
  return createWorldView(
    world,
    twin.state,
    twin.layout,
    PLAYER_COLLISION_RADIUS_M,
    undefined,
    facts,
  );
}

/** The live world's view. */
function live(twin: AiWorldTwin): WorldView {
  return viewOf(twin, twin.world);
}

/** The context the AI of `entity` thinks in, on its own copied random stream. */
function contextOf(world: World, view: WorldView, entity: Entity): AiContext {
  const stream = createRngState(entity.rng.ai);
  return {
    self: entity.id,
    view,
    ctl: createShipControl(world, entity.id, view.tick, view),
    ai: aiOf(entity),
    random: () => rngNext(stream),
  };
}

function aiOf(entity: Entity): NonNullable<Entity["ai"]> {
  const ai = entity.ai;
  if (ai === null) throw new Error(`entity ${String(entity.id)} has no AI`);
  return ai;
}
