// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * HUD text formatting (FLGT-05, D-06).
 *
 * Pure functions with explicit widths and no locale formatting: the HUD is drawn
 * on a canvas, so the same state must produce the same string on every machine.
 * `clock` follows Oolite's `%07d:%02d:%02d:%02d`; speed is displayed in LS
 * (1 LS = 1,000 game units/s) and fuel in tenths of a light year.
 */

const SECONDS_PER_DAY = 86_400;
const SECONDS_PER_HOUR = 3_600;
const SECONDS_PER_MINUTE = 60;

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

/** `2084004:05:59:59` — the Oolite ship clock. */
export function formatClock(clockSeconds: number): string {
  const total = Math.max(0, Math.floor(clockSeconds));
  const days = Math.floor(total / SECONDS_PER_DAY);
  const remainder = total - days * SECONDS_PER_DAY;
  const hours = Math.floor(remainder / SECONDS_PER_HOUR);
  const minutes = Math.floor(
    (remainder % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE,
  );
  const seconds = remainder % SECONDS_PER_MINUTE;
  return `${pad(days, 7)}:${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}`;
}

/** `0.350 LS` for the Cobra's 350 u/s top speed. */
export function formatSpeed(speed: number): string {
  return `${(speed / 1_000).toFixed(3)} LS`;
}

/** `7.0 LY` for the Cobra's 70 tenths of a light year. */
export function formatFuel(fuelTenths: number): string {
  return `${(fuelTenths / 10).toFixed(1)} LY`;
}

/**
 * One message row's character budget. The rows are drawn at 23.2 design px of
 * a font advancing 0.6 em (`HUD_MESSAGE_FONT_PX` and `NOMINAL_ADVANCE` in
 * `draw.ts`), 13.92 design px per glyph, centred on x = 1248 without clipping:
 * 60 glyphs are 835.2 px wide and span x 830.4 to 1665.6 of the 1920 px design
 * width. In the message band (y 517.5 to 832.5, lifted with the gauges) the
 * only other element in that span is the crosshair (x 888 to 1032), which the
 * rows covered at 55 already; the gauges start below the band, at y 852.75.
 * Oolite never truncates a message; `printLongText` word-wraps it into extra
 * rows (`Universe.m:6403`, `GuiDisplayGen.m:736-794`). Until that wrap is
 * ported (todo 2026-11-20-hud-message-word-wrap-like-oolite), every message
 * Wegolite writes stays within this budget, which
 * `tests/guards/hud-message-length.test.ts` enforces (owner decisions
 * 2026-11-20: raised from 54 to 55 so the witchpoint-beacon line fits, then to
 * 60 so the two docking bounce lines and the default pitch/roll hint fit whole).
 */
export const MAX_MESSAGE_CHARS = 60;

/**
 * Clamp a message to one line with an ellipsis on overflow.
 *
 * The sim never produces UI copy; the app owns the string, so this is the last
 * point before it is drawn. `maxChars` counts the ellipsis as one character.
 */
export function clampMessage(text: string, maxChars: number): string {
  if (maxChars <= 0) return "";
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

/**
 * The message rows' font size in design px at the nominal advance, and that
 * advance in em: the rows are drawn at 23.2 px of a font whose glyphs advance
 * 0.6 em, and `draw.ts` (`hudFont`) rescales the real font so the advance holds
 * on every machine (quick task 261118-cyn). `draw.ts` reads both from here.
 */
export const HUD_MESSAGE_FONT_PX = 23.2;
export const NOMINAL_ADVANCE = 0.6;

/**
 * The width the message rows wrap against, in glyph advances of the message
 * font (each 23.2 x 0.6 = 13.92 design px): the span the owner decisions of
 * 2026-11-20 gave the rows, x 830.4 to 1665.6 of 1920 (835.2 px). The wrap
 * measures in whole advances, not in px, so its sums are exact integers and a
 * line of exactly 60 glyphs compares equal to the area and, under Oolite's
 * strict test, wraps (in px, 56 x 13.92 + 4 x 13.92 falls just under
 * 60 x 13.92 in floating point). Oolite's own area is `hud.plist`
 * `message_gui` width 252 units (567 design px) of a proportional font;
 * Wegolite keeps the wider span, recorded in FIDELITY.md (plan 23-13).
 */
export const MESSAGE_AREA_ADVANCES = 60;

/** The drawn width of a text, in the units of the width it wraps against. */
export type MeasureText = (text: string) => number;

/**
 * The drawn width of `text` in glyph advances of the message font: the HUD
 * font is monospace and `hudFont` pins its advance, so the width is the code
 * point count, the same on every machine and without a canvas.
 */
export const measureMessageAdvances: MeasureText = (text) =>
  Array.from(text).length;

/** Oolite's `ScanTokensFromString`: the runs between whitespace, none empty. */
function tokensOf(text: string): string[] {
  return text.split(/\s+/u).filter((token) => token !== "");
}

/**
 * Oolite's `printLongText:` (`GuiDisplayGen.m:736-794`), the word wrap of a
 * scrolling HUD message (`Universe.m:6403`), as the rows it writes, top to
 * bottom.
 *
 * - A message holding `\n` is split there and each line is wrapped on its
 *   own, so an empty line is an empty row.
 * - A line narrower than `maxWidth` (strictly: `strsize.width <
 *   size_in_pixels.width`) is one row, kept as written.
 * - A wider line is cut into its whitespace-separated words. Words are taken
 *   while the row so far, with the space after each word, plus the next word
 *   is narrower than `maxWidth`; the row keeps the space after its last word,
 *   as Oolite's `string1` does. The rest, joined by single spaces, is wrapped
 *   again. The first word of a row is always taken, so a word wider than the
 *   area is never cut: it stands alone on its row and overflows it.
 * - When the words run out inside that loop (a last word wider than the
 *   area), the rest is the empty string, and Oolite writes it as an empty
 *   row; so does this port.
 *
 * Wegolite guards, for inputs on which Oolite would recurse without end: a
 * line too wide that holds no word at all (whitespace only, or the empty rest
 * when `maxWidth` is not above zero) is written as it is, once, and every
 * pass takes at least one word whatever `maxWidth` is (Oolite's loop starts at
 * width 0, which takes the first word only for a positive width). So the
 * function ends after at most one pass per word.
 */
export function wrapMessage(
  text: string,
  maxWidth: number,
  measure: MeasureText,
): string[] {
  const rows: string[] = [];
  for (const line of text.split("\n")) {
    let rest = line;
    for (;;) {
      if (measure(rest) < maxWidth) {
        rows.push(rest);
        break;
      }
      const words = tokensOf(rest);
      if (words.length === 0) {
        rows.push(rest);
        break;
      }
      // Oolite starts the loop at width 0, so for a positive width the first
      // word is always taken; the do-while takes it for any width.
      let row = "";
      let width: number;
      let next = 0;
      do {
        row += `${words[next] ?? ""} `;
        next += 1;
        width = measure(row);
        if (next < words.length) width += measure(words[next] ?? "");
      } while (width < maxWidth && next < words.length);
      rows.push(row);
      rest = words.slice(next).join(" ");
    }
  }
  return rows;
}
