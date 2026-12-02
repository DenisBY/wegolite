// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The HUD message path as the render driver runs it, and the check that a
 * message survives it whole (plan 23-31; todo
 * 2026-11-20-hud-message-word-wrap-like-oolite).
 *
 * Oolite never cuts a HUD message: `printLongText:` word-wraps it into extra
 * rows (`Universe.m:6403`, `GuiDisplayGen.m:736-794`). `throughHud` posts a
 * message to a fresh message queue, reads the queue's rows and builds the HUD
 * model from them, as `render-driver.ts` does each frame, and returns the
 * rows the model would draw. `cutsOf` names every way those rows fail to hold
 * the message whole; it is empty when nothing is cut.
 */

import { buildHudModel } from "../../src/app/hud-model.js";
import { HUD_MESSAGE_ROWS } from "../../src/render/hud/draw.js";
import {
  MESSAGE_DURATION_SECONDS,
  createMessageQueue,
} from "../../src/render/hud/messages.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import { laveFixture } from "./lave.js";

/** What the HUD model shows for one posted message. */
export interface HudMessageView {
  /** The drawn rows that hold text, top to bottom. */
  readonly rows: readonly string[];
  /** The model's `message`, which the probe publishes as `hud.message`. */
  readonly message: string;
}

/** Post `text` to a fresh queue and read it back through the HUD model. */
export function throughHud(text: string): HudMessageView {
  const fixture = laveFixture();
  const queue = createMessageQueue();
  queue.enqueue(text, MESSAGE_DURATION_SECONDS);
  const model = buildHudModel(
    initFlightState(fixture.layout),
    fixture.layout,
    fixture.config,
    queue.current(0),
    70,
    0,
    "",
    [],
    { messageRows: queue.rows(0, HUD_MESSAGE_ROWS) },
  );
  return {
    rows: model.messageRows
      .filter((row) => row.text !== "")
      .map((row) => row.text),
    message: model.message,
  };
}

const ELLIPSIS = "…";

/**
 * Every way `rows` fail to hold `text` whole: the rows, each without the
 * trailing space a wrapped row keeps (`printLongText:`'s `string1`), joined
 * with single spaces must read `text`, and no row may carry an ellipsis the
 * text does not have. Empty when nothing is cut.
 */
export function cutsOf(text: string, rows: readonly string[]): string[] {
  const cuts: string[] = [];
  const joined = rows.map((row) => row.trimEnd()).join(" ");
  if (joined !== text) {
    cuts.push(`the rows read "${joined}", not "${text}"`);
  }
  if (!text.includes(ELLIPSIS) && rows.some((row) => row.includes(ELLIPSIS))) {
    cuts.push(`a row of "${text}" carries an ellipsis`);
  }
  return cuts;
}
