// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The HUD message rows (FLGT-05, D-11; Oolite's message area since quick task
 * 261117-pij).
 *
 * The simulation emits events; the app maps them to strings and posts them
 * here with their duration. The model is Oolite's message area:
 *
 * - `hud.plist` `message_gui` is 140 px high with 14 px rows, so it holds ten
 *   rows (`MESSAGE_ROWS`).
 * - `printLongText` (`GuiDisplayGen.m:736-766`) writes at `currentRow`, which
 *   starts at the last row (`GuiDisplayGen.m:214`), so every new message
 *   scrolls the area up one row (`scrollUp`, `GuiDisplayGen.m:863-880`) and
 *   takes the bottom row with its own duration (`rowFadeTime`). The top row
 *   falls off.
 * - `drawGUI` (`GuiDisplayGen.m:1327-1336`) counts each row's time down while
 *   it is drawn, blanks the row when the time runs out (rows are never moved
 *   to close the gap) and multiplies the row's alpha by the time left during
 *   its last second.
 * - `addMessage:forCount:forceDisplay:` (`Universe.m:6340-6355`) drops a
 *   message equal to the last shown one while less than 6 s have passed since
 *   it was shown (`MESSAGE_REPEAT_SECONDS`); `clearPreviousMessage`
 *   (`Universe.m:6235-6240`) forgets the last shown message, so the next
 *   message shows whatever it is.
 * - `displayCountdownMessage:forCount:` (`Universe.m:6258-6267`) writes the
 *   hyperspace countdown (`displayCountdown`): only when the text differs from
 *   the last shown message AND its own repeat time
 *   (`countdown_messageRepeatTime`, kept apart from the 6 s one) has passed;
 *   it then sets that repeat time to `count` seconds ahead and writes the text
 *   into the bottom row without scrolling (`printLineNoScroll`,
 *   `GuiDisplayGen.m:797-812`) with a row time of `count`. The player's
 *   countdown update calls it on every frame with a count of 1 s
 *   (`PlayerEntity.m:3443-3450`), so each new count replaces the bottom row and
 *   fades over its second: the row pulses. The last shown message is shared
 *   with `enqueue`, as Oolite shares `currentMessage`.
 *
 * Wegolite choices: a row's countdown starts at its first read (`advance`,
 * `rows` or `current`), as Oolite counts a row down only while `drawGUI` draws
 * it. Oolite draws the message area on every screen, docked ones included
 * (`Universe.m:4735-4736`, `4810-4827`), so the render driver advances the
 * queue on every frame, docked or not drawn (quick task 261117-u3m). The clock
 * passed in is the session's message clock: the flight time plus the wall time
 * spent docked (the flight time stands still while docked), never `Date` or
 * `performance` read here, so a paused game freezes the rows instead of
 * expiring them. The 6 s repeat window runs on the clock of the queue's latest
 * read.
 *
 * Word wrap (plan 23-13): `showGUIMessage:` hands a scrolling message to
 * `printLongText:` (`Universe.m:6403`), which writes it as one row per wrapped
 * line, each with the message's time. `enqueue` does the same through
 * `wrapMessage` (`format.ts`), against the area width and with the font
 * measure the queue was created with (by default the HUD's own), so every
 * caller wraps without an edit. Each row scrolls the area up one row, as each
 * `printLongText:` row does (`scrollUp`, `GuiDisplayGen.m:753-754`), so a
 * message of n rows pushes n rows off the top. The repeat rule still compares
 * whole messages, as `addMessage:` does before it wraps. A countdown write is
 * never wrapped: `printLineNoScroll` writes one row as it is.
 *
 * Comms (D-09): `addCommsMessage:` (`Universe.m:6362-6389`) shares the repeat
 * rule and the wrap, and writes in `text_comms_color` instead of `text_color`;
 * a row posted with the `"comms"` tone carries it to the draw.
 *
 * A kept text (`sustain`, Phase 30, D-02, FIDELITY E-419): Oolite shows
 * "Fuel scoop active." for one second only, because `displayCountdownMessage:`
 * never repeats an unchanged text (`Universe.m:6258-6267`). Wegolite keeps it
 * on the screen for as long as fuel flows, so a caller renews the row on every
 * frame. A renewed row stays where it is; a new text takes the bottom row, or
 * the row above a running countdown, and scrolls the area as a message does.
 * That is the second divergence: a countdown write no longer goes over a kept
 * row but scrolls it up. Without kept rows nothing changes. A kept text is
 * short and is not wrapped. `sustain` leaves the last shown message and both
 * repeat times alone, so it silences no other message.
 */

import {
  MESSAGE_AREA_ADVANCES,
  measureMessageAdvances,
  wrapMessage,
} from "./format.js";
import type { MeasureText } from "./format.js";

/**
 * The colour class of a row: `"comms"` for an incoming comms message
 * (`text_comms_color`, green in the stock HUD). A row without a tone is an
 * ordinary message (`text_color`, yellow).
 */
export type MessageTone = "comms";

/**
 * One drawn message row: its text, its alpha (0 for a blank row) and, for a
 * comms row only, its tone.
 */
export interface MessageRow {
  readonly text: string;
  readonly alpha: number;
  readonly tone?: MessageTone;
}

/** How a queue wraps a posted message: the area width and the text measure. */
export interface MessageWrap {
  /** The area width the rows wrap against, in the measure's units. */
  readonly width: number;
  readonly measure: MeasureText;
}

/** The HUD's wrap: the 60-advance message span (x 830.4 to 1665.6) and the monospace measure. */
export const HUD_MESSAGE_WRAP: MessageWrap = {
  width: MESSAGE_AREA_ADVANCES,
  measure: measureMessageAdvances,
};

export interface MessageQueue {
  /**
   * Post `text` for `seconds` of message-clock time, wrapped into rows
   * (`printLongText:`): each row takes the bottom row and scrolls the others
   * up one, and every row of the message has its time. Ignored for empty text
   * or a non-finite or non-positive duration, and dropped when `text` equals
   * the last shown message within `MESSAGE_REPEAT_SECONDS` of it
   * (`Universe.m:6340-6355`, `:6369`). `tone` `"comms"` marks the rows as an
   * incoming comms message (`addCommsMessage:`).
   */
  enqueue(text: string, seconds: number, tone?: MessageTone): void;
  /**
   * Oolite's `displayCountdownMessage:forCount:` (`Universe.m:6258-6267`):
   * write `text` into the bottom row without scrolling the others
   * (`printLineNoScroll`, `GuiDisplayGen.m:797-812`), with a row time of
   * `seconds`, but only when `text` differs from the last shown message and
   * the countdown repeat time has passed; the write sets that repeat time
   * `seconds` ahead. Ignored for empty text or a non-finite or non-positive
   * duration.
   */
  displayCountdown(text: string, seconds: number): void;
  /**
   * Keep `text` on the screen: the caller renews it on every frame it should
   * show, and it fades within `seconds` of the last renewal (Phase 30, D-02,
   * FIDELITY E-419). A live kept row that shows `text` has its time and its end
   * set anew and stays in its place. Otherwise the area scrolls and the text
   * takes a row of its own: the bottom row, or the row above it when the
   * bottom row is a live countdown, so that the countdown goes on below it.
   * `displayCountdown` in turn scrolls a kept bottom row up instead of writing
   * over it. The text is not wrapped, so it must fit one row. Neither the last
   * shown message nor the repeat times are read or changed. Ignored for empty
   * text or a non-finite or non-positive duration.
   */
  sustain(text: string, seconds: number): void;
  /**
   * Forget the last shown message (`Universe.m:6235-6240`), so the next post
   * shows even when it repeats it. Every hyperspace refusal calls this first,
   * as `witchJumpChecklist` does (`PlayerEntity.m:6552-6600`).
   */
  clearPrevious(): void;
  /**
   * Set the queue clock to `now` (the session's message clock), start the
   * countdown of every row not read yet and blank every row whose time has
   * run out.
   */
  advance(now: number): void;
  /**
   * Advance to `now` and return the bottom `count` rows, top to bottom.
   * A blank row is empty text with alpha 0; a live row's alpha is the time it
   * has left, capped at 1 (`GuiDisplayGen.m:1334-1336`).
   */
  rows(now: number, count: number): readonly MessageRow[];
  /**
   * Blank every row, forget the last shown message and reset both repeat
   * times (G-8). An in-session Load calls this at install time: a row keyed
   * to the replaced session's clock would otherwise outlive the restored
   * clock, and the first countdown write after the Load must show.
   */
  clear(): void;
  /**
   * Advance to `now` and return the text of the lowest live row, the
   * newest message still shown; `""` when every row is blank.
   */
  current(now: number): string;
  /** The number of live (non-blank) rows. */
  readonly size: number;
}

/** Oolite's message area rows: `hud.plist` `message_gui` height 140 over row height 14. */
export const MESSAGE_ROWS = 10;

/** Oolite's repeat window (`messageRepeatTime = universal_time + 6.0`, `Universe.m:6353`). */
export const MESSAGE_REPEAT_SECONDS = 6;

/**
 * Wegolite's duration, in simulated seconds, for a message Oolite does not
 * have (first-use hints, launch, arrival and dock-feedback copy). A message
 * with an Oolite counterpart is posted with Oolite's own duration.
 */
export const MESSAGE_DURATION_SECONDS = 4;

interface Slot {
  text: string;
  duration: number;
  /** Set at the first read after posting; null until then. */
  expiresAt: number | null;
  tone: MessageTone | undefined;
  /** The row was written by `sustain`; cleared with the row. */
  kept: boolean;
  /** The row was written by `displayCountdown`; cleared with the row. */
  countdown: boolean;
}

function blankSlot(): Slot {
  return {
    text: "",
    duration: 0,
    expiresAt: null,
    tone: undefined,
    kept: false,
    countdown: false,
  };
}

/** What a queue is created with; every field has the HUD's default. */
export interface MessageQueueOptions {
  /** The number of rows the area holds; `MESSAGE_ROWS` by default. */
  readonly rows?: number;
  /** How a posted message is wrapped; `HUD_MESSAGE_WRAP` by default. */
  readonly wrap?: MessageWrap;
}

export function createMessageQueue(
  options: MessageQueueOptions = {},
): MessageQueue {
  const count = Math.max(1, Math.floor(options.rows ?? MESSAGE_ROWS));
  const wrap = options.wrap ?? HUD_MESSAGE_WRAP;
  const slots: Slot[] = Array.from({ length: count }, blankSlot);
  let lastShown: string | null = null;
  let repeatDeadline = -Infinity;
  /** Oolite's `countdown_messageRepeatTime`, apart from `repeatDeadline`. */
  let countdownRepeatDeadline = -Infinity;
  let clock = 0;

  function advance(now: number): void {
    if (!Number.isFinite(now)) return;
    clock = now;
    for (const slot of slots) {
      if (slot.text === "") continue;
      if (slot.expiresAt === null) {
        slot.expiresAt = now + slot.duration;
      } else if (now >= slot.expiresAt) {
        slot.text = "";
        slot.duration = 0;
        slot.expiresAt = null;
        slot.tone = undefined;
        slot.kept = false;
        slot.countdown = false;
      }
    }
  }

  function alphaOf(slot: Slot): number {
    if (slot.text === "") return 0;
    const left =
      slot.expiresAt === null ? slot.duration : slot.expiresAt - clock;
    return Math.min(1, Math.max(0, left));
  }

  return {
    enqueue(text: string, seconds: number, tone?: MessageTone): void {
      if (text === "") return;
      if (!Number.isFinite(seconds) || seconds <= 0) return;
      if (text === lastShown && clock < repeatDeadline) return;
      // A message of more rows than the area keeps its last rows, as
      // Oolite's scrolling does; the queue never holds more than `count`.
      for (const row of wrapMessage(text, wrap.width, wrap.measure)) {
        slots.shift();
        slots.push({
          text: row,
          duration: seconds,
          expiresAt: null,
          tone,
          kept: false,
          countdown: false,
        });
      }
      lastShown = text;
      repeatDeadline = clock + MESSAGE_REPEAT_SECONDS;
    },
    displayCountdown(text: string, seconds: number): void {
      if (text === "") return;
      if (!Number.isFinite(seconds) || seconds <= 0) return;
      if (text === lastShown || clock < countdownRepeatDeadline) return;
      lastShown = text;
      countdownRepeatDeadline = clock + seconds;
      const row: Slot = {
        text,
        duration: seconds,
        expiresAt: null,
        tone: undefined,
        kept: false,
        countdown: true,
      };
      if (slots[slots.length - 1]?.kept === true) {
        // A live kept row at the bottom scrolls up (E-419) ...
        slots.shift();
        slots.push(row);
      } else {
        // ... otherwise `printLineNoScroll` writes at `currentRow`, the bottom row.
        slots[slots.length - 1] = row;
      }
    },
    sustain(text: string, seconds: number): void {
      if (text === "") return;
      if (!Number.isFinite(seconds) || seconds <= 0) return;
      const live = slots.find((slot) => slot.kept && slot.text === text);
      if (live !== undefined) {
        live.duration = seconds;
        live.expiresAt = clock + seconds;
        return;
      }
      const row: Slot = {
        text,
        duration: seconds,
        expiresAt: null,
        tone: undefined,
        kept: true,
        countdown: false,
      };
      const bottomCounts = slots[slots.length - 1]?.countdown === true;
      slots.shift();
      if (bottomCounts) slots.splice(slots.length - 1, 0, row);
      else slots.push(row);
    },
    clearPrevious(): void {
      lastShown = null;
    },
    advance,
    rows(now: number, wanted: number): readonly MessageRow[] {
      advance(now);
      const n = Number.isFinite(wanted)
        ? Math.max(0, Math.min(slots.length, Math.floor(wanted)))
        : 0;
      return slots.slice(slots.length - n).map((slot): MessageRow => {
        const row = { text: slot.text, alpha: alphaOf(slot) };
        return slot.tone === undefined || slot.text === ""
          ? row
          : { ...row, tone: slot.tone };
      });
    },
    clear(): void {
      for (let i = 0; i < slots.length; i += 1) slots[i] = blankSlot();
      lastShown = null;
      repeatDeadline = -Infinity;
      countdownRepeatDeadline = -Infinity;
    },
    current(now: number): string {
      advance(now);
      for (let i = slots.length - 1; i >= 0; i -= 1) {
        const text = slots[i]?.text ?? "";
        if (text !== "") return text;
      }
      return "";
    },
    get size(): number {
      return slots.reduce((n, slot) => (slot.text === "" ? n : n + 1), 0);
    },
  };
}
