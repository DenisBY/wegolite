// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Tripwire of the todo `2026-11-30-title-screen-ship-visible` (Phase 22.3
 * plan 10, owner decision 2026-11-30; FIDELITY E-236).
 *
 * Oolite shows its demo ship on the title screen, lit by the demo light.
 * Wegolite draws the menu scene's Cobra, lit as Oolite's since plan 22.3-10,
 * behind `#title-screen`, an opaque full-viewport overlay over
 * `<canvas id="view">`, so players do not see the ship or its light, and its
 * light was pinned in Node only (`tests/render/menu-scene.test.ts`), with no
 * browser reading and no CHANGELOG line. This spec boots the game as a player
 * does and asks the browser whether the overlay still covers the canvas. The
 * first change that uncovers the title ship turns it red and leads to the
 * todo, which carries the browser reading of the title light.
 *
 * It is a behaviour check in the real DOM (D-08: no screenshot, no pixel
 * read). Its limits are stated in the todo: Chromium at the suite's viewport,
 * at boot only. Three injected styles give each reason a failing input, so a
 * pass is not a blind check.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { waitForReady } from "./helpers/probe.js";

const TODO = "2026-11-30-title-screen-ship-visible";

/** Boot as a player does and wait for the title's first drawn frame. */
async function bootToTitle(page: Page): Promise<void> {
  await page.goto("/");
  await waitForReady(page);
  // The title draws the menu scene through `renderActiveScene`, which sets
  // `probe.renders`; the session frame counter `frames` stays 0 here.
  await page.waitForFunction(() => {
    const probe = window.__wegolite;
    return (
      probe !== undefined &&
      probe.ready === true &&
      probe.renders >= 1 &&
      probe.mode === "menu"
    );
  });
}

/**
 * The reasons `#title-screen` does not cover `#view`, each a fixed string; an
 * empty list means the overlay is displayed, on top and opaque.
 */
async function titleOverlayCoverage(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const reasons: string[] = [];
    const overlay = document.getElementById("title-screen");
    const view = document.getElementById("view");

    let displayed = overlay !== null && !overlay.hidden;
    for (
      let element: Element | null = overlay;
      displayed && element !== null;
      element = element.parentElement
    ) {
      const style = getComputedStyle(element);
      if (
        style.display === "none" ||
        style.visibility !== "visible" ||
        Number(style.opacity) < 1
      ) {
        displayed = false;
      }
    }
    if (!displayed) reasons.push("overlay not displayed");

    if (view !== null) {
      const box = view.getBoundingClientRect();
      const points: [number, number][] = [
        [box.x + box.width / 2, box.y + box.height / 2],
        [box.x + box.width / 4, box.y + box.height / 4],
        [box.x + (3 * box.width) / 4, box.y + box.height / 4],
        [box.x + box.width / 4, box.y + (3 * box.height) / 4],
        [box.x + (3 * box.width) / 4, box.y + (3 * box.height) / 4],
      ];
      const covered = points.every(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        return overlay !== null && top !== null && overlay.contains(top);
      });
      if (!covered) reasons.push("overlay not on top");
    } else {
      reasons.push("overlay not on top");
    }

    /** The alpha of every CSS colour in `text` (`rgb`, `rgba`, `transparent`). */
    const alphas = (text: string): number[] => {
      const found: number[] = [];
      for (const match of text.matchAll(/rgba?\(([^)]*)\)|\btransparent\b/g)) {
        if (match[1] === undefined) {
          found.push(0);
          continue;
        }
        const parts = match[1].split(/[\s,/]+/).filter((part) => part !== "");
        const alpha = parts[3];
        found.push(
          alpha === undefined
            ? 1
            : alpha.endsWith("%")
              ? Number(alpha.slice(0, -1)) / 100
              : Number(alpha),
        );
      }
      return found;
    };
    if (overlay !== null) {
      const style = getComputedStyle(overlay);
      const colours =
        style.backgroundImage !== "none"
          ? alphas(style.backgroundImage)
          : alphas(style.backgroundColor);
      if (colours.length === 0 || colours.some((alpha) => alpha < 1)) {
        reasons.push("overlay not opaque");
      }
    } else {
      reasons.push("overlay not opaque");
    }
    return reasons;
  });
}

test.describe("the title overlay covers the menu scene (todo 2026-11-30-title-screen-ship-visible)", () => {
  test("the booted game's title overlay is displayed, on top of the canvas and opaque", async ({
    page,
  }) => {
    await bootToTitle(page);
    expect(
      await titleOverlayCoverage(page),
      `the title ship would now be visible: read the todo ${TODO} (show the ship as Oolite does, take the browser reading of the title light, add a CHANGELOG line)`,
    ).toEqual([]);
  });

  const INJECTED: readonly (readonly [string, string])[] = [
    ["#title-screen { display: none !important }", "overlay not displayed"],
    ["#view { position: relative; z-index: 10 }", "overlay not on top"],
    [
      "#title-screen { background: rgba(0, 0, 0, 0.5) !important }",
      "overlay not opaque",
    ],
  ];

  for (const [css, reason] of INJECTED) {
    test(`the check reports "${reason}" for the injected style ${css}`, async ({
      page,
    }) => {
      await bootToTitle(page);
      await page.addStyleTag({ content: css });
      expect(await titleOverlayCoverage(page)).toContain(reason);
    });
  }
});
