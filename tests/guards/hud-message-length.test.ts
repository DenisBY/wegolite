// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * HUD message wrap tripwire (plan 23-31; todo
 * 2026-11-20-hud-message-word-wrap-like-oolite, steps 3 and 4).
 *
 * Oolite never cuts a HUD message: `showGUIMessage:` hands it to
 * `printLongText:` (`Universe.m:6403`), which word-wraps a line wider than the
 * message area into extra rows (`GuiDisplayGen.m:736-794`). Until plan 23-13
 * Wegolite drew one row per message and clamped it to a character budget (55,
 * then 60, owner decisions 2026-11-20) with an ellipsis, and this guard
 * budgeted every message it could find against that limit. The queue wraps
 * since plan 23-13 and plan 23-31 removed the clamp, so the budget is gone:
 * the guard now checks the behaviour that replaced it, through the message
 * queue and the HUD model as the render driver runs them.
 *
 * - A message longer than one row reaches the HUD as several rows that,
 *   joined with single spaces, read the message, with no ellipsis.
 * - A single word wider than the row is shown whole on a row of its own, as
 *   Oolite overflows it rather than cut it.
 * - The check itself catches a cut: a synthetic one-row clamp, the HUD path
 *   before this plan, fails it. A clamp reintroduced anywhere on the queue or
 *   model path fails the first two cases.
 */

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseComms } from "../../src/content/comms.js";
import { parseLabels } from "../../src/content/labels.js";
import { NpcShipCatalogueSchema } from "../../src/content/schemas/ship-npc.js";
import { MAX_ENTITIES } from "../../src/sim/world/ids.js";
import { expandComms } from "../../src/ui/comms-text.js";
import { cutsOf, throughHud } from "../helpers/hud-message-path.js";

const WORD_WRAP_TODO = "2026-11-20-hud-message-word-wrap-like-oolite";

/** 120 characters: two full rows of the 60-advance message span. */
const LONG_MESSAGE =
  "Commander, station control reports a long queue at the docking slot; hold your position clear of the corridors and wait.";

/** One 70-character word: wider than the 60-advance row, so it cannot wrap. */
const OVERLONG_WORD =
  "Supercalifragilisticexpialidocious-hyperspace-countdown-interruption-x";

/** The cut this guard exists to catch: one row, clamped to 60 with an ellipsis. */
function syntheticClamp(text: string): readonly string[] {
  return text.length <= 60 ? [text] : [`${text.slice(0, 59)}…`];
}

describe(`HUD messages are never cut (plan 23-31, todo ${WORD_WRAP_TODO})`, () => {
  it("a 120-character message reaches the HUD whole over several rows", () => {
    expect(LONG_MESSAGE).toHaveLength(120);

    const view = throughHud(LONG_MESSAGE);

    expect(view.rows.length).toBeGreaterThan(1);
    expect(cutsOf(LONG_MESSAGE, view.rows)).toEqual([]);
  });

  it("a word wider than the row is shown whole on a row of its own", () => {
    expect(OVERLONG_WORD).toHaveLength(70);

    const view = throughHud(`Lost: ${OVERLONG_WORD} again`);

    expect(view.rows).toContain(`${OVERLONG_WORD} `);
    expect(cutsOf(`Lost: ${OVERLONG_WORD} again`, view.rows)).toEqual([]);
  });

  it("the pirate demand (descriptions.plist:653, D-20) with the longest ship name and the largest demand reaches the HUD whole", () => {
    // The compiled template, expanded as the UI expands it (plan 23-13).
    const strings = parseComms(
      JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
    );
    const rows = parseLabels(
      JSON.parse(readFileSync("src/content/generated/labels.json", "utf8")),
    ).systemDescription;
    // The victim's name: the longest compiled NPC name.
    const ships = NpcShipCatalogueSchema.parse(
      JSON.parse(readFileSync("src/content/generated/ships-npc.json", "utf8")),
    );
    const name = ships
      .map((ship) => ship.name)
      .reduce((a, b) => (b.length > a.length ? b : a));
    // behaviourRobTarget halves the demand until it is at most 5 t per
    // scooping ship of the group (oolite-priorityai.js:3658-3663), and no
    // group outnumbers the entity cap.
    const demand = String(5 * MAX_ENTITIES);
    const text = expandComms(
      "oolite-comms-makePirateDemand",
      { oolite_entityName: name, oolite_demandSize: demand },
      {
        strings,
        systemDescription: rows,
        systemName: "Lave",
        random: () => 0,
      },
    );
    if (text === undefined) throw new Error("no pirate demand template");
    expect(text).toBe(
      `Your cargo or your life, ${name}. ${demand} barrels and we'll let you go.`,
    );

    const view = throughHud(text);

    expect(view.rows.length).toBeGreaterThan(1);
    expect(cutsOf(text, view.rows)).toEqual([]);
  });

  it("the check fails on a synthetic HUD path that clamps a message to one row", () => {
    expect(cutsOf(LONG_MESSAGE, syntheticClamp(LONG_MESSAGE))).toHaveLength(2);
    expect(cutsOf(OVERLONG_WORD, syntheticClamp(OVERLONG_WORD))).toHaveLength(
      2,
    );
  });
});
