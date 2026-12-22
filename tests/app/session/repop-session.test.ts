// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Repopulation in a session (Phase 26, WORLD-19, plan 26-12): the Node twin of
 * `tests/e2e/repopulation.spec.ts`. Both continue the same docked save at
 * Onisqu, an anarchy, and start in flight through the flight-start seam (Phase
 * 26.1, D-14), with `?test=1&traffic=1&ai=1&repop=1`, and step to
 * `FIRST_CREATED_FIRE_TICK`, the first fire at the system's own rates that
 * creates a group; the spec repeats the constants below and must read the same
 * world hash. The player rests 2,000 km off the lanes, where no ship reaches it,
 * so the flight outlives the wait.
 */

import { describe, expect, it } from "vitest";

import { createLaunchSequence } from "../../../src/app/launch-sequence.js";
import { createSessionState } from "../../../src/app/session/context.js";
import type { SessionState } from "../../../src/app/session/context.js";
import {
  createDamageFlow,
  createDeathFlow,
  createEventRouter,
} from "../../../src/app/session/event-router.js";
import {
  applyFlightStart,
  loadFlightStartHold,
  parseFlightStart,
} from "../../../src/app/session/flight-start.js";
import { createSimDriver } from "../../../src/app/session/sim-driver.js";
import type { SimDriver } from "../../../src/app/session/sim-driver.js";
import {
  SESSION_CONTENT_LOADERS,
  loadSessionContent,
} from "../../../src/app/session/start-session.js";
import {
  ensureStationHulls,
  stationFor,
} from "../../../src/app/session/station-install.js";
import { repopulationFactsFor } from "../../../src/app/session/step-options.js";
import { parseTestFlags } from "../../../src/app/session/test-flags.js";
import { createSystemPopulate } from "../../../src/app/session/traffic.js";
import {
  createWorldLifecycle,
  restoreWorldAnchor,
} from "../../../src/app/session/world-lifecycle.js";
import type { WorldLifecycle } from "../../../src/app/session/world-lifecycle.js";
import { STATION_RECORDS } from "../../../src/content/stations.js";
import type { KeyboardInputSource } from "../../../src/input/keyboard.js";
import {
  combatFromSave,
  profileFromSave,
  restoreFromSave,
} from "../../../src/persistence/autosave.js";
import {
  encodeSave,
  equipmentAllowLists,
  parseSave,
} from "../../../src/persistence/save.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import type { Command } from "../../../src/sim/commands.js";
import { marketSeedForSystem } from "../../../src/sim/economy/market.js";
import type { RepopulatedGate, SimEvent } from "../../../src/sim/events.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../../src/sim/flight/controller.js";
import type { FlightState } from "../../../src/sim/flight/state.js";
import { wakeTickAfter } from "../../../src/sim/ai/time.js";
import {
  createRngState,
  forkSeed,
  mix32,
  rngNext,
  worldSeedFor,
} from "../../../src/sim/rng.js";
import { deriveSystemLayout } from "../../../src/sim/world/layout.js";
import { planForGate } from "../../../src/sim/world/population/repop-plans.js";
import { hashWorld } from "../../../src/sim/world/serialize.js";
import { liveEntityCount } from "../../../src/sim/world/world.js";
import type { World } from "../../../src/sim/world/world.js";
import { GALAXY0, systemByName } from "../../e2e/helpers/chart.js";
import {
  dockedSaveAt,
  flightStartAt,
} from "../../e2e/helpers/save-fixtures.js";
import type { FixturePose } from "../../e2e/helpers/save-fixtures.js";
import { laveFixture } from "../../helpers/lave.js";
import {
  canonicalMarketOf,
  saveAllowLists,
  saveInputs,
} from "../../helpers/save-builders.js";
import { stationRecordsOf } from "../../helpers/stations.js";

const onisqu = systemByName("Onisqu");

/** The session's URL flags in the spec, with and without repopulation. */
const PLAIN_URL = "?test=1&traffic=1&ai=1&clock=manual";
const REPOP_URL = `${PLAIN_URL}&repop=1`;

/** The spec's start: at rest 2,000 km off the lanes of Onisqu. */
const POSE: FixturePose = {
  position: [2_000_000, 0, 0],
  orientation: [1, 0, 0, 0],
  speed: 0,
};
const { save: SAVE, flight: FLIGHT } = flightStartAt("Onisqu", POSE);

/**
 * The tick of the first fire with a `created` outcome, and the world there.
 * Measured by the search below: the fires at 1362, 3763 and 6164 pass no gate,
 * and the fourth creates the light pirate pack of gate 19 at the planet.
 */
const FIRST_CREATED_FIRE_TICK = 8565;
/**
 * Re-pinned in plan 30-08, Task 1 (the standing v2.5 approval, extended by
 * "Phase 30 extends the standing re-pin approval"), from "647b38b4" to
 * "0ec035a1". Cause, measured by switching the plan's two insulation writes
 * off (`kit.ts`, `traders.ts` and `spawn.ts` of the population as before the
 * task, which gives "647b38b4" and "c38eece1" again): the courier carries
 * Oolite's insulation 6 (`oolite-populator.js:1467`, D-05). Diffing the world
 * text at the tick against that run: the courier mother ship `e112`
 * (`role:"trader-courier"`) gains `;ins:6.000000`; no other field or line
 * moves. The browser row in `repopulation.spec.ts` follows it.
 *
 * Re-pinned in plan 30-09, Task 1 (the standing v2.5 approval), from "0ec035a1"
 * to "f4955389". Cause, measured by putting `conditions-route.ts` and
 * `configurations.ts` back as before the task (which gives "0ec035a1" and
 * "6f092112" again): a courier short of fuel flies to the sun
 * (`oolite-priorityai.js:1998-2006`, `:4662-4671`, D-05). Diffing the world text
 * at the tick against that run: only the courier mother ship `e112`
 * (`role:"trader-courier"`, fuel 14 tenths, `ins:6`) differs, in `p`, `q`,
 * `steer`, `nav` (the sun's centre at 1.125 sun radii instead of the station at
 * 15 km) and its `__cache` (its own cached position and `friendlyStationExists`,
 * which only the station branch sets); no other line moves. The browser row in
 * `repopulation.spec.ts` follows it.
 *
 * Re-pinned in plan 32-10, Task 2 (the standing v2.5 approval), from "f4955389"
 * to "109b5495". Cause, measured by answering the police capsule scan's scoop
 * check without the cache write (which gives "f4955389" and "a63361a4" again):
 * the police capsule scan asks `conditionCanScoopCargo` before its scan
 * (`oolite-priorityai.js:2179-2182`, plan 32-10, FIDELITY E-368), which caches
 * its false answer for a police hull without scoops as Oolite does
 * (`:2484-2497`; every recorded police fixture with an entry holds
 * `oolite_conditionCanScoopCargo: false`). Diffing the whole input of
 * `hashWorld` at the tick against that run: only the station patrol `e189`
 * differs, in one `__cache` slot (`conditionCanScoopCargo`, -1 to 0); no other
 * field or line moves. The browser row in `repopulation.spec.ts` follows it.
 */
const REPOP_HASH = "109b5495";
const LIVE_BEFORE_FIRE = 101;
const LIVE_AFTER_FIRE = 104;
/**
 * The same session without `repop=1` at the same tick. Re-pinned in plan
 * 30-08, Task 1, from "c38eece1" to "6f092112", with the cause of
 * `REPOP_HASH`: only `e112`'s `;ins:6.000000` differs. Node only: no browser
 * copy compares it. Re-pinned in plan 30-09, Task 1, from "6f092112" to
 * "a63361a4", with the cause of `REPOP_HASH` and the same fields of `e112`
 * alone (the whole input of `hashWorld` diffed). Node only. Re-pinned in plan
 * 32-10, Task 2, from "a63361a4" to "38ea483a", with the cause of
 * `REPOP_HASH` and the same slot of `e189` alone (the whole input of
 * `hashWorld` diffed). Node only.
 */
const PLAIN_HASH = "38ea483a";

/** The tick of the first fire of the world the save continues. */
const FIRST_FIRE_TICK = 1362;

/** The epoch of the Continue test's save, whose world seed is its own. */
const LATER_EPOCH = 3;
const STATION_KEY = STATION_RECORDS[onisqu.station].shipKey;

/** The most fires the search steps through; never widened to make it pass. */
const FIRE_BOUND = 10;

/**
 * The timeout of a run to `FIRST_CREATED_FIRE_TICK`, which takes 27 s alone.
 */
const LONG_RUN_TIMEOUT_MS = 240_000;

interface Twin {
  readonly ctx: SessionState;
  readonly driver: SimDriver;
  readonly lifecycle: WorldLifecycle;
  readonly events: { readonly tick: number; readonly event: SimEvent }[];
}

/** What a Continue may be given beyond the URL and the save. */
interface ContinueOptions {
  /** The build's traffic default (`parseTestFlags`); true unless given. */
  readonly trafficDefault?: boolean;
  /** The flight-start descriptor: the docked Continue then starts in flight. */
  readonly flight?: string;
}

/**
 * Continue `raw` at Onisqu in a session with the URL `search`, wired as
 * start-up wires it: the session's own content load, populator, sim driver and
 * router, without the DOM. With `options.flight` the docked Continue starts in
 * flight through the seam, as a `?test=1&flight=...` session does. Every routed
 * event is recorded with its tick.
 */
async function continueSave(
  search: string,
  raw: string,
  { trafficDefault = true, flight }: ContinueOptions = {},
): Promise<Twin> {
  const ctx = createSessionState({
    system: onisqu,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.runtime.testFlags = parseTestFlags(search, trafficDefault);
  await loadSessionContent(ctx, SESSION_CONTENT_LOADERS, (reason) => {
    throw new Error(reason);
  });
  const records = stationRecordsOf();
  const { spec, dockGeometry } = stationFor(records, onisqu);
  await ensureStationHulls(ctx, onisqu.station);
  const allow = saveAllowLists({
    ...equipmentAllowLists(ctx.core.equipmentCatalogue ?? []),
    systems: new Set(GALAXY0.map((entry) => entry.id)),
    stations: new Set([spec.key]),
  });
  const parsed = parseSave(raw, allow);
  if (!parsed.ok) throw new Error(`the save does not parse: ${parsed.reason}`);
  const save = parsed.save;
  const layout = deriveSystemLayout(onisqu, spec);
  const restored = restoreFromSave(save, layout, profileFromSave);
  ctx.core.state = restored.state;
  ctx.core.combat = combatFromSave(save);
  ctx.core.layout = layout;
  ctx.core.config = laveFixture().config;
  ctx.core.stationRecords = records;
  ctx.core.stationDef = spec;
  ctx.core.stationKey = spec.key;
  ctx.core.dockGeometry = dockGeometry;
  ctx.core.profile = restored.profile;
  ctx.core.marketSeed = restored.market.seed;
  ctx.core.market = restored.market;
  const lifecycle = createWorldLifecycle({
    traffic: ctx.runtime.testFlags.traffic,
    populate: createSystemPopulate(
      () => ctx.core.npcTraffic,
      () => ctx.core.layout,
      () => ctx.core.system,
      () => GALAXY0,
      () => ctx.runtime.testFlags.ai,
    ),
  });
  ctx.core.worldLifecycle = lifecycle;
  restoreWorldAnchor(lifecycle, save.epoch);
  if (flight !== undefined) {
    applyFlightStart(
      restored.state,
      lifecycle,
      ctx.core.marketSeed,
      parseFlightStart(flight),
    );
    ctx.core.profile = loadFlightStartHold(
      ctx.core.profile,
      ctx.core.combat,
      ctx.core.commodities,
    );
  }
  ctx.runtime.input = {
    drainCommands: () => [],
    clearAll: () => undefined,
    frame: () => ({ pitch: 0, roll: 0, speed: 0, precision: false }),
  } as unknown as KeyboardInputSource;
  const pending: Command[] = [];
  const messages = createMessageQueue();
  const quiet = (): void => undefined;
  const events: { tick: number; event: SimEvent }[] = [];
  const inner = createEventRouter(ctx, {
    stationFlow: quiet,
    damageFlow: createDamageFlow(ctx, {
      commitProfile: (next) => {
        ctx.core.profile = next;
        return true;
      },
      messages,
    }),
    hudMessages: quiet,
    dockFeedback: quiet,
    hyperspaceFlow: quiet,
    deathFlow: createDeathFlow(ctx),
  });
  const driver = createSimDriver(ctx, {
    pending,
    galaxy: GALAXY0,
    player: new PlayerController(),
    scripted: new ScriptedLaunchController(),
    launchSequence: createLaunchSequence(() => 0),
    onPreRollStart: quiet,
    onLaunchWarning: quiet,
    router: {
      dispatch(event) {
        events.push({ tick: ctx.core.state?.tick ?? -1, event });
        inner.dispatch(event);
      },
    },
    messages,
    equipmentSet: () => new Set(ctx.core.profile.equipment),
    targetSystem: () => undefined,
    autosave: quiet,
    markHookMutation: quiet,
  });
  return { ctx, driver, lifecycle, events };
}

/** The live world; throws without one. */
function worldOf(twin: Twin): World {
  const { world } = twin.lifecycle;
  if (world === undefined) throw new Error("the session has no world");
  return world;
}

/** The live flight state; throws without one. */
function stateOf(twin: Twin): FlightState {
  const { state } = twin.ctx.core;
  if (state === undefined) throw new Error("the session has no state");
  return state;
}

/** What the browser hook's `worldHash()` reads. */
function sessionHash(twin: Twin): string {
  return hashWorld(stateOf(twin), worldOf(twin), twin.ctx.core.combat);
}

/** The session's fires so far, each with its tick. */
function firesOf(
  twin: Twin,
): { tick: number; gates: readonly RepopulatedGate[] }[] {
  return twin.events.flatMap(({ tick, event }) =>
    event.kind === "repopulated" ? [{ tick, gates: event.gates }] : [],
  );
}

/** `count` fixed steps with no input, with the manual clock or without it. */
function stepTicks(twin: Twin, count: number): void {
  for (let n = 0; n < count; n += 1) {
    twin.driver.stepOnce([], { pitch: 0, roll: 0, speed: 0, precision: false });
  }
}

/** Step to the tick before the next fire; the first step arms the clock. */
function stepToBeforeFire(twin: Twin): void {
  if (worldOf(twin).populator.nextTick === 0) stepTicks(twin, 1);
  stepTicks(twin, worldOf(twin).populator.nextTick - stateOf(twin).tick - 1);
}

/** The ships in the group that gate `gate` of roll `roll` plans at Onisqu. */
function plannedShips(twin: Twin, roll: number, gate: number): number {
  const { npcTraffic, layout, commodities } = twin.ctx.core;
  if (
    npcTraffic?.ai === undefined ||
    layout === undefined ||
    commodities === undefined
  ) {
    throw new Error("the session has no traffic content");
  }
  const { roleCategories, shipKinds, autoAiMap } = npcTraffic.ai;
  const facts = repopulationFactsFor(
    onisqu,
    { galaxy: GALAXY0, commodities, roleCategories, shipKinds },
    { records: npcTraffic.populationRecords, autoAi: autoAiMap, lanes: layout },
  );
  const plan = planForGate(facts, worldOf(twin).worldSeed, roll, gate);
  return plan?.ships.length ?? 0;
}

/** The repopulation clock's arming draw: the first value of roll 0's stream. */
function armingDraw(seed: number): number {
  return rngNext(createRngState(mix32(forkSeed(seed, 0, "repop"), 0)));
}

describe("a continued flight with repop=1", () => {
  it(
    "should create its first group at FIRST_CREATED_FIRE_TICK, with the spec's hash and ship count",
    { timeout: LONG_RUN_TIMEOUT_MS },
    async () => {
      // Arrange
      const twin = await continueSave(REPOP_URL, SAVE, { flight: FLIGHT });
      const isCreated = (gate: RepopulatedGate): boolean =>
        gate.outcome === "created";

      // Act
      let before = 0;
      let created: readonly RepopulatedGate[] = [];
      for (let n = 0; n < FIRE_BOUND && created.length === 0; n += 1) {
        stepToBeforeFire(twin);
        before = liveEntityCount(worldOf(twin));
        stepTicks(twin, 1);
        created = firesOf(twin).at(-1)?.gates.filter(isCreated) ?? [];
      }

      // Assert
      const fires = firesOf(twin);
      expect(created, JSON.stringify(fires)).not.toEqual([]);
      expect(fires.at(-1)?.tick).toBe(FIRST_CREATED_FIRE_TICK);
      expect(stateOf(twin).mode).toBe("inFlight");
      const group = created.reduce(
        (sum, { gate }) => sum + plannedShips(twin, fires.length, gate),
        0,
      );
      const after = liveEntityCount(worldOf(twin));
      expect(after - before).toBe(group);
      expect([before, after]).toEqual([LIVE_BEFORE_FIRE, LIVE_AFTER_FIRE]);
      expect(sessionHash(twin)).toBe(REPOP_HASH);
    },
  );

  it(
    "should keep the world it had before repopulation when the URL does not ask",
    { timeout: LONG_RUN_TIMEOUT_MS },
    async () => {
      // Arrange
      const twin = await continueSave(PLAIN_URL, SAVE, { flight: FLIGHT });

      // Act
      stepTicks(twin, FIRST_CREATED_FIRE_TICK);

      // Assert
      expect(firesOf(twin)).toEqual([]);
      expect(sessionHash(twin)).toBe(PLAIN_HASH);
    },
  );

  it("should not repopulate while docked", async () => {
    // Arrange
    const twin = await continueSave(REPOP_URL, dockedSaveAt("Onisqu"));

    // Act
    stepTicks(twin, FIRST_CREATED_FIRE_TICK);

    // Assert
    expect(stateOf(twin).mode).toBe("docked");
    expect(stateOf(twin).tick).toBe(FIRST_CREATED_FIRE_TICK);
    expect(firesOf(twin)).toEqual([]);
    expect(twin.lifecycle.world).toBeUndefined();
  });
});

describe("ordinary play", () => {
  it.each(["", "?repop=0"])(
    "should repopulate with traffic and the AI on, with the URL %j",
    { timeout: LONG_RUN_TIMEOUT_MS },
    async (search) => {
      // Arrange
      const twin = await continueSave(search, SAVE, { flight: FLIGHT });

      // Act
      stepTicks(twin, FIRST_FIRE_TICK);

      // Assert
      expect(firesOf(twin)).toEqual([{ tick: FIRST_FIRE_TICK, gates: [] }]);
    },
  );

  it.each(["", "?repop=1&traffic=1"])(
    "should not repopulate with traffic off in the build, with the URL %j",
    { timeout: LONG_RUN_TIMEOUT_MS },
    async (search) => {
      // Arrange
      const twin = await continueSave(search, SAVE, {
        trafficDefault: false,
        flight: FLIGHT,
      });

      // Act
      stepTicks(twin, FIRST_FIRE_TICK);

      // Assert
      expect(stateOf(twin).tick).toBe(FIRST_FIRE_TICK);
      expect(firesOf(twin)).toEqual([]);
    },
  );

  it(
    "should arm a Continue's clock afresh from its world's seed and keep the standing and the hold as pods",
    { timeout: LONG_RUN_TIMEOUT_MS },
    async () => {
      // Arrange: a docked save with the standing and 2 t of food, Continued
      // through the seam. The first session steps past its first fire; the
      // second is a fresh Continue of the same save, so its clock is armed from
      // its world's seed, not carried.
      const standing = { legalStatus: 7, kills: 21 };
      const raw = encodeSave(
        saveInputs({
          ...standing,
          cargo: [{ key: "food", quantity: 2 }],
          epoch: LATER_EPOCH,
          market: canonicalMarketOf(onisqu),
          systemId: onisqu.id,
          stationKey: STATION_KEY,
        }),
      );
      const first = await continueSave("", raw, { flight: FLIGHT });
      stepToBeforeFire(first);
      stepTicks(first, 1);
      expect(firesOf(first)).toHaveLength(1);

      // Act
      const second = await continueSave("", raw, { flight: FLIGHT });
      const pristine = { ...worldOf(second).populator };
      stepTicks(second, 1);

      // Assert
      const seed = worldSeedFor(marketSeedForSystem(onisqu.id), LATER_EPOCH);
      expect(pristine).toEqual({ nextTick: 0, rolls: 0 });
      expect(worldOf(second).populator).toEqual({
        nextTick: wakeTickAfter(1, 20 * armingDraw(seed)),
        rolls: 0,
      });
      const { combat } = second.ctx.core;
      expect(combat?.standing).toMatchObject(standing);
      // The launch rule: one 1 t pod per tonne of food (PlayerEntity.m:410-418).
      expect(combat?.hold).toEqual([
        { commodity: "food", amount: 1 },
        { commodity: "food", amount: 1 },
      ]);
      expect(second.ctx.core.profile.cargo).toEqual({});
    },
  );
});
