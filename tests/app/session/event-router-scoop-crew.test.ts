// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The HUD lines of a scooped escape capsule (LAW-05, plan 32-08): Oolite
 * clears the previous message and, per crew member, shows for 4.5 s "You
 * captured {name}." when the crew has a legal status, else "You rescued
 * {name}." when it has insurance, else "You captured a slave."; no commodity
 * line (`ShipEntity.m:11317-11330`). The name is the crew's generated name.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createSessionState } from "../../../src/app/session/context.js";
import {
  createEventRouter,
  createHudMessages,
} from "../../../src/app/session/event-router.js";
import { CommoditySchema } from "../../../src/content/schemas/commodity.js";
import type { System } from "../../../src/content/schemas/system.js";
import { TEST_CAPSULE_CREWS } from "../../../src/sim/ai/test-spawn.js";
import type { CrewRecord } from "../../../src/sim/world/crew.js";
import { PLAYER_ID } from "../../../src/sim/world/ids.js";
import { crewName } from "../../../src/ui/crew-name.js";
import {
  committedComms,
  committedCrewContent,
  galaxy0Systems,
} from "../../helpers/crew-content.js";
import { laveFixture } from "../../helpers/lave.js";

const COMMODITIES = CommoditySchema.array().parse(
  JSON.parse(readFileSync("src/content/generated/commodities.json", "utf8")),
);
const CONTENT = committedCrewContent();
const GALAXY = galaxy0Systems();

const [INSURED, LEGAL, NEITHER] = TEST_CAPSULE_CREWS;

/** The name the HUD shows for `crew` while the player is at Lave. */
function nameOf(crew: CrewRecord): string {
  return crewName(crew, CONTENT, "Lave");
}

describe("the HUD lines of a scooped escape capsule", () => {
  it("says whom the player captured when the crew has a legal status", () => {
    const crew = LEGAL ?? fail();
    expect(crew.legalStatus).toBe(40);

    expect(shownFor(crew)).toEqual([
      "cleared",
      `You captured ${nameOf(crew)}. for 4.5 s`,
    ]);
  });

  it("says whom the player rescued when the crew is clean and insured", () => {
    const crew = INSURED ?? fail();
    expect(crew).toMatchObject({ legalStatus: 0, insuranceCredits: 125 });

    expect(shownFor(crew)).toEqual([
      "cleared",
      `You rescued ${nameOf(crew)}. for 4.5 s`,
    ]);
  });

  it("reads the legal status before the insurance", () => {
    const crew = { ...(INSURED ?? fail()), legalStatus: 5 };

    expect(shownFor(crew)).toEqual([
      "cleared",
      `You captured ${nameOf(crew)}. for 4.5 s`,
    ]);
  });

  it("says a slave was captured when the crew has neither", () => {
    expect(shownFor(NEITHER ?? fail())).toEqual([
      "cleared",
      "You captured a slave. for 4.5 s",
    ]);
  });

  it("names the crew with its generated name, which is not empty", () => {
    const shown = shownFor(INSURED ?? fail());
    const name = nameOf(INSURED ?? fail());

    expect(name.trim()).not.toBe("");
    expect(shown[1]).toContain(name);
    expect(shown[1]).not.toContain("[characterName]");
  });

  it("keeps an apostrophe in a name as it is", () => {
    const crew = crewWithApostrophe();
    const name = nameOf(crew);
    expect(name).toContain("\u2019");

    expect(shownFor({ ...crew, legalStatus: 3 })).toEqual([
      "cleared",
      `You captured ${name}. for 4.5 s`,
    ]);
  });

  it("falls back to the slave line without the 256 systems", () => {
    const oneSystem = [laveFixture().system];

    expect(shownFor(LEGAL ?? fail(), { galaxy: oneSystem })).toEqual([
      "cleared",
      "You captured a slave. for 4.5 s",
    ]);
    expect(shownFor(INSURED ?? fail(), { galaxy: undefined })).toEqual([
      "cleared",
      "You captured a slave. for 4.5 s",
    ]);
  });

  it("falls back to the slave line without the comms loaded", () => {
    expect(shownFor(LEGAL ?? fail(), { comms: false })).toEqual([
      "cleared",
      "You captured a slave. for 4.5 s",
    ]);
  });

  it("adds that the hold is full after a capsule that fills it", () => {
    expect(shownFor(INSURED ?? fail(), { holdFull: true })).toEqual([
      "cleared",
      `You rescued ${nameOf(INSURED ?? fail())}. for 4.5 s`,
      "Cargo hold full. for 4.5 s",
    ]);
  });

  it("still shows the commodity line for a pod with no crew", () => {
    expect(shownFor(undefined)).toEqual(["cleared", "1 ton Slaves for 4.5 s"]);
  });
});

// Helpers

function fail(): never {
  throw new Error("no test crew");
}

/** The first of a fixed run of seeds whose generated name holds "’". */
function crewWithApostrophe(): CrewRecord {
  for (let i = 0; i < 4096; i += 1) {
    const crew: CrewRecord = {
      seed: [
        i & 0xff,
        (i * 37) & 0xff,
        (i * 91 + 13) & 0xff,
        (i * 53 + 7) & 0xff,
        i >> 8,
        (i * 17 + 3) & 0xff,
      ],
      originSystem: 7,
      legalStatus: 0,
      insuranceCredits: 0,
    };
    if (nameOf(crew).includes("\u2019")) return crew;
  }
  throw new Error("no seed in the run gives a name with an apostrophe");
}

interface ShownInit {
  readonly galaxy?: readonly System[] | undefined;
  readonly comms?: boolean;
  readonly holdFull?: boolean;
}

/** What the HUD queue is told when the player scoops one tonne of slaves. */
function shownFor(
  crew: CrewRecord | undefined,
  init: ShownInit = {},
): string[] {
  const ctx = createSessionState({
    system: laveFixture().system,
    saveStatus: "absent",
    saveSkipReason: "",
  });
  ctx.core.commodities = COMMODITIES;
  if (init.comms !== false) ctx.core.comms = committedComms();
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
  const galaxy = "galaxy" in init ? init.galaxy : GALAXY;
  const router = createEventRouter(ctx, {
    stationFlow: none,
    damageFlow: none,
    hudMessages: createHudMessages(
      { messages, ...(galaxy === undefined ? {} : { galaxy }) },
      ctx,
    ),
    dockFeedback: none,
    hyperspaceFlow: none,
  });
  router.dispatch({
    kind: "cargoScooped",
    scooper: PLAYER_ID,
    commodity: "slaves",
    amount: 1,
    holdFull: init.holdFull ?? false,
    ...(crew === undefined ? {} : { crew }),
  });
  return shown;
}
