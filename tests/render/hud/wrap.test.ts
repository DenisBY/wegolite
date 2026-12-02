// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The HUD message word wrap (plan 23-13, D-09, D-20; todo
 * 2026-11-20-hud-message-word-wrap-like-oolite step 1).
 *
 * `wrapMessage` ports Oolite's `printLongText:` (`GuiDisplayGen.m:736-794`):
 * split on `\n`, keep a line narrower than the area, else take words while
 * the row with its trailing space plus the next word stays narrower, never
 * cutting a word. The rule cases use a one-unit-per-character measure so the
 * expected rows can be read off by hand. The pirate demand is the line Oolite
 * pins at `descriptions.plist:653` (commit 7437f22), copied below as a fixture,
 * and the compiled comms entry must equal it.
 */

import { readFileSync } from "node:fs";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  MESSAGE_AREA_ADVANCES,
  measureMessageAdvances,
  wrapMessage,
} from "../../../src/render/hud/format.js";
import { createMessageQueue } from "../../../src/render/hud/messages.js";
import { parseComms } from "../../../src/content/comms.js";

/**
 * `git -C /home/opencode/git/oolite show 7437f22:Resources/Config/descriptions.plist`,
 * line 653, the value of `"oolite-comms-makePirateDemand"` (D-20: quoted from
 * the pin, not from the checkout's HEAD).
 */
const PINNED_PIRATE_DEMAND =
  "Your cargo or your life, [oolite_entityName]. [oolite_demandSize] barrels and we'll let you go.";

/** One unit per character: the expected rows can be counted by hand. */
const perChar = (text: string): number => text.length;

describe("wrapMessage", () => {
  it("should keep a line narrower than the area as one row", () => {
    // Arrange
    const text = "Target lost.";

    // Act
    const rows = wrapMessage(text, 20, perChar);

    // Assert
    expect(rows).toEqual(["Target lost."]);
  });

  it("should keep a line one unit narrower than the area and wrap one exactly as wide", () => {
    // Arrange
    const fits = "abcdefghi";
    const exact = "abcde fghi";

    // Act
    const one = wrapMessage(fits, 10, perChar);
    const two = wrapMessage(exact, 10, perChar);

    // Assert
    expect(one).toEqual(["abcdefghi"]);
    expect(two).toEqual(["abcde ", "fghi"]);
  });

  it("should take words while the row, its trailing space and the next word stay narrower", () => {
    // Arrange
    const text = "aa bb cc dd ee";

    // Act
    const rows = wrapMessage(text, 10, perChar);

    // Assert
    expect(rows).toEqual(["aa bb cc ", "dd ee"]);
  });

  it("should give a word wider than the area a row of its own without cutting it", () => {
    // Arrange
    const text = "aa verylongword bb";

    // Act
    const rows = wrapMessage(text, 10, perChar);

    // Assert
    expect(rows).toEqual(["aa ", "verylongword ", "bb"]);
  });

  it("should write the empty rest after a last word wider than the area as an empty row, as Oolite does", () => {
    // Arrange
    const text = "verylongword";

    // Act
    const rows = wrapMessage(text, 10, perChar);

    // Assert
    expect(rows).toEqual(["verylongword ", ""]);
  });

  it("should wrap each line of an embedded newline on its own", () => {
    // Arrange
    const text = "Sidewinder Scout Ship:\n Help! Anyone!";

    // Act
    const rows = wrapMessage(text, 40, perChar);

    // Assert
    expect(rows).toEqual(["Sidewinder Scout Ship:", " Help! Anyone!"]);
  });

  it("should keep a 59-glyph line on one row of the HUD and wrap a 60-glyph one", () => {
    // Arrange
    const fits = "x".repeat(54) + " yyyy";
    const exact = "x".repeat(55) + " yyyy";

    // Act
    const one = wrapMessage(
      fits,
      MESSAGE_AREA_ADVANCES,
      measureMessageAdvances,
    );
    const two = wrapMessage(
      exact,
      MESSAGE_AREA_ADVANCES,
      measureMessageAdvances,
    );

    // Assert
    expect(one).toEqual([fits]);
    expect(two).toEqual([`${"x".repeat(55)} `, "yyyy"]);
  });

  it("should wrap the pinned pirate demand into at least two HUD rows", () => {
    // Arrange
    const demand = PINNED_PIRATE_DEMAND.replace(
      "[oolite_entityName]",
      "Jameson",
    ).replace("[oolite_demandSize]", "3");

    // Act
    const rows = wrapMessage(
      demand,
      MESSAGE_AREA_ADVANCES,
      measureMessageAdvances,
    );

    // Assert
    expect(rows).toEqual([
      "Your cargo or your life, Jameson. 3 barrels and we'll let ",
      "you go.",
    ]);
  });

  it("should always end and keep the input's words in order", () => {
    fc.assert(
      fc.property(fc.string(), fc.double(), (text, width) => {
        // Act
        const rows = wrapMessage(text, width, measureMessageAdvances);

        // Assert
        expect(wordsOf(rows.join(" "))).toEqual(wordsOf(text));
      }),
    );
  });

  it("should never draw a row of two or more words wider than the area", () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z]{1,12}$/u)),
        fc.integer({ min: 1, max: 80 }),
        (words, width) => {
          // Arrange
          const text = words.join(" ");

          // Act
          const rows = wrapMessage(text, width, perChar);

          // Assert
          for (const row of rows) {
            if (wordsOf(row).length >= 2) {
              expect(row.trimEnd().length).toBeLessThan(width);
            }
          }
        },
      ),
    );
  });
});

describe("the compiled pirate demand", () => {
  it("should equal the template pinned at descriptions.plist:653", () => {
    // Arrange
    const comms = parseComms(
      JSON.parse(readFileSync("src/content/generated/comms.json", "utf8")),
    );

    // Act
    const entry = comms.entries.find(
      (candidate) => candidate.key === "oolite-comms-makePirateDemand",
    );

    // Assert
    expect(entry?.value).toBe(PINNED_PIRATE_DEMAND);
  });
});

describe("createMessageQueue", () => {
  it("should post a wrapped message as one row per wrapped line, each with the message's time", () => {
    // Arrange
    const queue = createMessageQueue({
      rows: 4,
      wrap: { width: 10, measure: perChar },
    });

    // Act
    queue.enqueue("aa bb cc dd ee", 3);
    const shown = queue.rows(100, 4);
    const before = queue.rows(102.999, 4);
    const after = queue.rows(103, 4);

    // Assert
    expect(shown.map((row) => row.text)).toEqual([
      "",
      "",
      "aa bb cc ",
      "dd ee",
    ]);
    expect(before.map((row) => row.text)).toEqual(shown.map((row) => row.text));
    expect(after.every((row) => row.text === "")).toBe(true);
  });

  it("should scroll every row of a wrapped message into the area, dropping the oldest", () => {
    // Arrange
    const queue = createMessageQueue({
      rows: 3,
      wrap: { width: 10, measure: perChar },
    });
    queue.enqueue("older", 5);
    queue.enqueue("newer", 5);

    // Act
    queue.enqueue("aa bb cc dd ee", 5);

    // Assert
    expect(queue.rows(0, 3).map((row) => row.text)).toEqual([
      "newer",
      "aa bb cc ",
      "dd ee",
    ]);
  });

  it("should drop a repeat of the whole last message within 6 s", () => {
    // Arrange
    const queue = createMessageQueue({
      rows: 4,
      wrap: { width: 10, measure: perChar },
    });
    queue.enqueue("aa bb cc dd ee", 5);
    queue.advance(1);

    // Act
    queue.enqueue("aa bb cc dd ee", 5);

    // Assert
    expect(queue.size).toBe(2);
  });

  it("should mark comms rows with their tone and leave ordinary rows without one", () => {
    // Arrange
    const queue = createMessageQueue();

    // Act
    queue.enqueue("Target lost.", 3);
    queue.enqueue("Sidewinder Scout Ship:\n Help! Anyone!", 4.5, "comms");

    // Assert
    expect(queue.rows(0, 3)).toEqual([
      { text: "Target lost.", alpha: 1 },
      { text: "Sidewinder Scout Ship:", alpha: 1, tone: "comms" },
      { text: " Help! Anyone!", alpha: 1, tone: "comms" },
    ]);
  });

  it("should wrap with the HUD's own span by default", () => {
    // Arrange
    const queue = createMessageQueue();
    const text = `${"x".repeat(55)} yyyy`;

    // Act
    queue.enqueue(text, 4);

    // Assert
    expect(queue.rows(0, 2).map((row) => row.text)).toEqual([
      `${"x".repeat(55)} `,
      "yyyy",
    ]);
  });
});

// Helpers

/** The whitespace-separated words of `text` (Oolite's `ScanTokensFromString`). */
function wordsOf(text: string): string[] {
  return text.split(/\s+/u).filter((word) => word !== "");
}
