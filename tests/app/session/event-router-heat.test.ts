// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The fuel of a sun skim on its way into the profile (DEATH-05, Phase 30,
 * D-11): one `fuelScooped` event is one tenth of a light year, the tank holds
 * 70, and the event says nothing to the pilot.
 */

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import {
  createDamageFlow,
  createEventRouter,
  createHudMessages,
} from "../../../src/app/session/event-router.js";
import { newProfile } from "../../../src/sim/player/profile.js";
import { laveFixture } from "../../helpers/lave.js";

describe("a fuelScooped event", () => {
  it("should add one tenth to the tank each time, without a message", () => {
    expect(scoop({ fuel: 0, events: 3 })).toEqual({
      fuel: 3,
      commits: 3,
      shown: [],
    });
  });

  it("should fill the last tenth and commit nothing once the tank is full", () => {
    expect(scoop({ fuel: 69, events: 2 })).toEqual({
      fuel: 70,
      commits: 1,
      shown: [],
    });
  });
});

// Helpers

/** What the router does with `events` tenths for a tank that holds `fuel`. */
function scoop(setup: { fuel: number; events: number }): {
  readonly fuel: number;
  readonly commits: number;
  readonly shown: readonly string[];
} {
  const ctx = createSessionState({
    system: laveFixture().system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.profile = { ...newProfile(), fuel: setup.fuel };
  const shown: string[] = [];
  const messages = {
    enqueue: (text: string) => {
      shown.push(text);
    },
    clearPrevious: () => {
      shown.push("cleared");
    },
  };
  let commits = 0;
  const none = (): void => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: none,
    // The identity check of the station controller's `commitProfile`.
    damageFlow: createDamageFlow(ctx, {
      commitProfile: (next) => {
        if (next === ctx.core.profile) return false;
        ctx.core.profile = next;
        commits += 1;
        return true;
      },
      messages,
    }),
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  for (let count = 0; count < setup.events; count += 1) {
    router.dispatch({ kind: "fuelScooped" });
  }
  return { fuel: ctx.core.profile.fuel, commits, shown };
}
