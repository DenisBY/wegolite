// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The HUD lines of a scoop (CBT-11, Phase 24 D-05, plan 24-07): Oolite clears
 * the previous message and shows `describeCommodity:amount:` for 4.5 s
 * (`ShipEntity.m:11337-11339`, `Universe.m:4008-4045`).
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
} from "../../../src/app/session/event-router.js";
import { CommoditySchema } from "../../../src/content/schemas/commodity.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { laveFixture } from "../../helpers/lave.js";

const COMMODITIES = CommoditySchema.array().parse(
  JSON.parse(readFileSync("src/content/generated/commodities.json", "utf8")),
);

describe("the HUD lines of a scoop", () => {
  it.each([
    { commodity: "food", amount: 1, line: "1 ton Food" },
    { commodity: "alloys", amount: 1, line: "1 ton Alloys" },
    { commodity: "food", amount: 2, line: "2 tons Food" },
    { commodity: "gold", amount: 1, line: "1 kilogram Gold" },
    { commodity: "gold", amount: 1000, line: "1000 kilograms Gold" },
    { commodity: "gem_stones", amount: 1, line: "1 gram Gem-Stones" },
    { commodity: "gem_stones", amount: 5, line: "5 grams Gem-Stones" },
  ])("should read $line", ({ commodity, amount, line }) => {
    expect(shownFor({ commodity, amount, holdFull: false })).toEqual([
      "cleared",
      `${line} for 4.5 s`,
    ]);
  });

  it("should add that the hold is full after the pod that fills it", () => {
    // descriptions.plist:547, PlayerEntity.m:5152-5157.
    expect(shownFor({ commodity: "food", amount: 1, holdFull: true })).toEqual([
      "cleared",
      "1 ton Food for 4.5 s",
      "Cargo hold full. for 4.5 s",
    ]);
  });
});

// Helpers

/** What the HUD queue is told when the player scoops a pod. */
function shownFor(pod: {
  commodity: string;
  amount: number;
  holdFull: boolean;
}): string[] {
  const ctx = createSessionState({
    system: laveFixture().system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.commodities = COMMODITIES;
  const shown: string[] = [];
  const messages = {
    enqueue: (text: string, seconds: number) => {
      shown.push(`${text} for ${String(seconds)} s`);
    },
    clearPrevious: () => {
      shown.push("cleared");
    },
  };
  const none = (): void => undefined;
  const router = createEventRouter(ctx, {
    stationFlow: none,
    damageFlow: none,
    hudMessages: createHudMessages({ messages }, ctx),
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  router.dispatch({ kind: "cargoScooped", scooper: PLAYER_ID, ...pod });
  return shown;
}
