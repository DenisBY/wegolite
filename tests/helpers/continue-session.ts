// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A Continue of a save in a Node session that the keyboard flies (plan 26-14):
 * the production content load, parser, world anchor, sim driver and router,
 * with the keyboard's input state and the manual clock, and without the DOM.
 * It sets no engine state: what happens comes from the save, the world and the
 * keys the test holds.
 */

import { createLaunchSequence } from "../../src/app/launch-sequence.js";
import { createSessionState } from "../../src/app/session/context.js";
import type { SessionState } from "../../src/app/session/context.js";
import {
  createDamageFlow,
  createDeathFlow,
  createEventRouter,
} from "../../src/app/session/event-router.js";
import {
  applyFlightStart,
  loadFlightStartHold,
  parseFlightStart,
} from "../../src/app/session/flight-start.js";
import { createSimDriver } from "../../src/app/session/sim-driver.js";
import type { SimDriver } from "../../src/app/session/sim-driver.js";
import {
  SESSION_CONTENT_LOADERS,
  loadSessionContent,
} from "../../src/app/session/start-session.js";
import {
  ensureStationHulls,
  stationFor,
} from "../../src/app/session/station-install.js";
import { parseTestFlags } from "../../src/app/session/test-flags.js";
import { createSystemPopulate } from "../../src/app/session/traffic.js";
import {
  createWorldLifecycle,
  restoreWorldAnchor,
} from "../../src/app/session/world-lifecycle.js";
import type { System } from "../../src/content/types.js";
import { createBindingMap } from "../../src/input/bindings.js";
import { createInputState } from "../../src/input/keyboard.js";
import type {
  InputState,
  KeyboardInputSource,
} from "../../src/input/keyboard.js";
import {
  combatFromSave,
  profileFromSave,
  restoreFromSave,
} from "../../src/persistence/autosave.js";
import { equipmentAllowLists, parseSave } from "../../src/persistence/save.js";
import { createMessageQueue } from "../../src/render/hud/messages.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../src/sim/economy/market.js";
import type { SimEvent } from "../../src/sim/events.js";
import {
  PlayerController,
  ScriptedLaunchController,
} from "../../src/sim/flight/controller.js";
import { deriveSystemLayout } from "../../src/sim/world/layout.js";
import { GALAXY0 } from "../e2e/helpers/chart.js";
import { laveFixture } from "./lave.js";
import { saveAllowLists } from "./save-builders.js";
import { stationRecordsOf } from "./stations.js";

/** Every `?test=1` flag of a full-traffic session on the manual clock. */
const SESSION_URL = "?test=1&traffic=1&ai=1&repop=1&clock=manual";

/** An event the router was handed, with the tick that posted it. */
export interface TickEvent {
  readonly tick: number;
  readonly event: SimEvent;
}

/** A continued session. */
export interface ContinuedSession {
  readonly ctx: SessionState;
  readonly driver: SimDriver;
  readonly input: InputState;
  /** Every event so far, in order. */
  readonly events: readonly TickEvent[];
}

/**
 * Continue the save `raw` at the galaxy-0 system `system`. With `flight`, the
 * URL form of a flight-start descriptor, the docked Continue then starts in
 * flight through the seam (Phase 26.1, D-14), as a `?test=1&flight=...` session
 * does: the pose, the world resumed at the saved epoch and the hold loaded as a
 * launch loads it.
 */
export async function continueSession(
  system: System,
  raw: string,
  flight?: string,
): Promise<ContinuedSession> {
  const ctx = createSessionState({
    system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.runtime.testFlags = parseTestFlags(SESSION_URL);
  await loadSessionContent(ctx, SESSION_CONTENT_LOADERS, (reason) => {
    throw new Error(reason);
  });
  const records = stationRecordsOf();
  const { spec, dockGeometry } = stationFor(records, system);
  await ensureStationHulls(ctx, system.station);
  const parsed = parseSave(
    raw,
    saveAllowLists({
      ...equipmentAllowLists(ctx.core.equipmentCatalogue ?? []),
      systems: new Set(GALAXY0.map(({ id }) => id)),
      stations: new Set([spec.key]),
    }),
  );
  if (!parsed.ok) throw new Error(`the save does not parse: ${parsed.reason}`);
  const { save } = parsed;
  const layout = deriveSystemLayout(system, spec);
  const restored = restoreFromSave(save, layout, profileFromSave);
  const marketSeed =
    restored.market?.seed ??
    restored.marketSeed ??
    marketSeedForSystem(system.id);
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
  Object.assign(ctx.core, {
    state: restored.state,
    combat: combatFromSave(save),
    layout,
    config: laveFixture().config,
    stationRecords: records,
    stationDef: spec,
    stationKey: spec.key,
    dockGeometry,
    profile: restored.profile,
    marketSeed,
    market:
      restored.market ??
      generateMarket(system, ctx.core.commodities ?? [], marketSeed),
    worldLifecycle: lifecycle,
  } satisfies Partial<typeof ctx.core>);
  restoreWorldAnchor(
    lifecycle,
    save.epoch,
    marketSeed,
    restored.state.mode === "inFlight",
  );
  if (flight !== undefined) {
    applyFlightStart(
      restored.state,
      lifecycle,
      marketSeed,
      parseFlightStart(flight),
    );
    ctx.core.profile = loadFlightStartHold(
      ctx.core.profile,
      ctx.core.combat,
      ctx.core.commodities,
    );
  }

  const bindings = createBindingMap();
  ctx.runtime.bindings = bindings;
  const input = createInputState(bindings);
  ctx.runtime.input = input as KeyboardInputSource;
  const messages = createMessageQueue();
  const quiet = (): void => undefined;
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
  const events: TickEvent[] = [];
  const driver = createSimDriver(ctx, {
    pending: [],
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
  return { ctx, driver, input, events };
}
