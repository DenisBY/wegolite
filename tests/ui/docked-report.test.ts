// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking report card on the station home (D-05, D-11, plan 32-12): the
 * rescue lines first, in hold order, then the fine's lines, under "Docking
 * Report"; the legal-status tag only with a fine; no card with nothing to
 * show. The panel renders into element doubles (the unit project has no DOM),
 * whose `innerHTML` throws, so a line can reach the card only as text.
 */

import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseEquipment } from "../../src/content/equipment.js";
import {
  generateMarket,
  marketSeedForSystem,
} from "../../src/sim/economy/market.js";
import { newProfile } from "../../src/sim/player/profile.js";
import { createDockedPanel } from "../../src/ui/docked.js";
import { buildHomeModel } from "../../src/ui/station-model.js";
import type { DockingReport, HomeModel } from "../../src/ui/station-model.js";
import { commoditiesFixture } from "../helpers/commodities.js";
import { labelsFixture } from "../helpers/labels.js";
import { laveFixture } from "../helpers/lave.js";

const SYSTEM = laveFixture().system;
const COMMODITIES = commoditiesFixture();
const EQUIPMENT = parseEquipment(
  JSON.parse(readFileSync("src/content/generated/equipment.json", "utf8")),
);
const MARKET = generateMarket(
  SYSTEM,
  COMMODITIES,
  marketSeedForSystem(SYSTEM.id),
);

const RESCUE =
  "For rescuing Ma’ra Ceedi, a human colonial from Lave, their insurance pays 125.0\u00A0₢.";
const CAPTURE =
  "For capturing Erl Diso, a green frog from Lave, you’re paid a bounty of 400.0 ₢.";
const FINE = {
  lines: [
    "You have been fined 350.0 ₢, and made to pick up litter in the main hangar deck.",
    "Your legal status is now Offender.",
  ],
  status: "offender",
} as const;

describe("the docking report card", () => {
  beforeEach(() => {
    vi.stubGlobal("HTMLElement", ElementDouble);
    vi.stubGlobal("HTMLButtonElement", ButtonDouble);
    vi.stubGlobal("document", {
      createElement: (tag: string) => new ElementDouble(tag),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should show the rescue lines and no legal-status tag without a fine", () => {
    // Arrange
    const card = dockedCard();

    // Act
    card.render({ rescue: [RESCUE, CAPTURE], fine: null });

    // Assert
    expect(card.shown()).toBe(true);
    expect(card.lines()).toEqual([RESCUE, CAPTURE]);
    expect(card.tag()).toBeNull();
  });

  it("should show the fine's lines and its tag without a rescue", () => {
    const card = dockedCard();

    card.render({ rescue: [], fine: FINE });

    expect(card.lines()).toEqual(FINE.lines);
    expect(card.tag()).toEqual({
      text: "LEGAL STATUS: OFFENDER",
      status: "offender",
    });
  });

  it("should show the rescue lines, then the fine's, then the tag", () => {
    const card = dockedCard();

    card.render({ rescue: [RESCUE], fine: FINE });

    expect(card.lines()).toEqual([RESCUE, ...FINE.lines]);
    expect(card.tag()?.text).toBe("LEGAL STATUS: OFFENDER");
  });

  it("should show no card with neither", () => {
    const card = dockedCard();
    card.render({ rescue: [RESCUE], fine: FINE });

    card.render({ rescue: [], fine: null });

    expect(card.shown()).toBe(false);
    expect(card.lines()).toEqual([]);
    expect(card.tag()).toBeNull();
  });

  it("should hide the tag again when a later report has no fine", () => {
    const card = dockedCard();
    card.render({ rescue: [], fine: FINE });

    card.render({ rescue: [RESCUE], fine: null });

    expect(card.lines()).toEqual([RESCUE]);
    expect(card.tag()).toBeNull();
  });

  it.each([
    ["rescues alone", { rescue: [RESCUE], fine: null }, false],
    ["a fine alone", { rescue: [], fine: FINE }, true],
    ["rescues and a fine", { rescue: [RESCUE], fine: FINE }, true],
  ])(
    "should mark the card as a fine's only with one: %s",
    (_name, report, fined) => {
      const card = dockedCard();

      card.render(report);

      expect(card.fined()).toBe(fined);
    },
  );

  it("should drop the fine's mark when a later report has none", () => {
    const card = dockedCard();
    card.render({ rescue: [], fine: FINE });

    card.render({ rescue: [RESCUE], fine: null });

    expect(card.fined()).toBe(false);
  });

  it("should keep an apostrophe and the currency sign as they are", () => {
    const card = dockedCard();

    card.render({ rescue: [RESCUE], fine: null });

    expect(card.lines()[0]).toContain("Ma’ra");
    expect(card.lines()[0]).toContain("125.0\u00A0₢.");
  });

  it("should list all 35 lines of a full hold of crews, in order", () => {
    const rescue = Array.from(
      { length: 35 },
      (_, index) =>
        `For rescuing Crew ${String(index + 1)}, a human colonial from Lave, their insurance pays 125.0\u00A0₢.`,
    );
    const card = dockedCard();

    card.render({ rescue, fine: null });

    expect(card.lines()).toEqual(rescue);
  });
});

describe("the docking report card's header", () => {
  it("should read Docking Report", () => {
    const html = readFileSync("index.html", "utf8");
    const card =
      /data-field="home-report"[\s\S]*?<div class="home-card-header">\s*<span>([^<]*)<\/span>/u.exec(
        html,
      );

    expect(card?.[1]).toBe("Docking Report");
  });
});

// Helpers

/** An element double: text, attributes, children; `innerHTML` throws. */
class ElementDouble {
  textContent = "";
  hidden = false;
  className = "";
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  children: unknown[] = [];
  private readonly attributes = new Map<string, string>();
  private readonly fields = new Map<string, ElementDouble>();

  constructor(readonly tagName = "div") {}

  set innerHTML(_html: string) {
    throw new Error("a report line must not go through innerHTML");
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  replaceChildren(...nodes: unknown[]): void {
    this.children = nodes;
  }

  append(...nodes: unknown[]): void {
    this.children.push(...nodes);
  }

  addEventListener(): void {
    // The card's tests click nothing.
  }

  /** `[data-field="name"]` and `[data-action="name"]` of the doubles held. */
  querySelector(selector: string): ElementDouble | null {
    const match = /^\[data-(?:field|action)="([^"]+)"\]$/u.exec(selector);
    return match?.[1] === undefined
      ? null
      : (this.fields.get(match[1]) ?? null);
  }

  hold(name: string, element: ElementDouble): ElementDouble {
    this.fields.set(name, element);
    return element;
  }
}

class ButtonDouble extends ElementDouble {
  disabled = false;
}

interface DockedCard {
  render(report: DockingReport | null): void;
  shown(): boolean;
  fined(): boolean;
  lines(): string[];
  tag(): { readonly text: string; readonly status: string | null } | null;
}

/** The docked panel over doubles of its fields and of the report card. */
function dockedCard(): DockedCard {
  const root = new ElementDouble("section");
  for (const field of ["system", "credits", "ship", "fuel", "message"]) {
    root.hold(field, new ElementDouble("span"));
  }
  root.hold("launch", new ButtonDouble("button"));
  const block = root.hold("home-report", new ElementDouble());
  block.hidden = true;
  const tag = root.hold("home-report-tag", new ElementDouble("span"));
  const lines = root.hold("home-report-lines", new ElementDouble());
  const panel = createDockedPanel(root as unknown as HTMLElement);
  return {
    render(report) {
      panel.setHome?.(homeModel(report));
    },
    shown: () => !block.hidden,
    fined: () => block.getAttribute("data-fined") !== null,
    lines: () =>
      lines.children.map((child) =>
        child instanceof ElementDouble ? child.textContent : String(child),
      ),
    tag: () =>
      tag.hidden
        ? null
        : {
            text: tag.textContent,
            status: tag.getAttribute("data-legal-status"),
          },
  };
}

function homeModel(report: DockingReport | null): HomeModel {
  return buildHomeModel({
    profile: newProfile(),
    system: SYSTEM,
    targetSystem: undefined,
    labels: labelsFixture(),
    stationName: "Coriolis Station",
    equipment: EQUIPMENT,
    commodities: COMMODITIES,
    market: MARKET,
    report,
    launchWarning: "",
  });
}
