// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The message rows drawn alone (Phase 31, D-04).
 *
 * During the escape sequence Oolite skips the HUD (gauges, scanner, compass,
 * crosshairs) but draws the message area on every screen
 * (`Universe.m:4718-4736`). `drawHudMessages` draws the rows where `drawHud`
 * draws them, under the same HUD-ANCHOR lift, and nothing else.
 */

import { describe, expect, it, vi } from "vitest";

import { buildHudModel } from "../../src/app/hud-model.js";
import {
  HUD_DESIGN_HEIGHT,
  HUD_DESIGN_WIDTH,
  HUD_ELEMENTS,
  HUD_LAYOUT,
  HUD_MESSAGE_ROWS,
  drawHud,
  drawHudMessages,
} from "../../src/render/hud/draw.js";
import { createHud } from "../../src/render/hud/hud.js";
import type { Hud } from "../../src/render/hud/hud.js";
import type { MessageRow } from "../../src/render/hud/messages.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import { laveFixture } from "../helpers/lave.js";

interface TextCall {
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

interface Recording {
  readonly texts: TextCall[];
  readonly clears: Array<readonly number[]>;
  /** Every path, arc, rectangle and stroke call, by method name. */
  readonly shapes: string[];
}

/** A 2D context double that applies `translate` to what it records. */
function recorder(): {
  readonly context: CanvasRenderingContext2D;
  readonly recording: Recording;
} {
  const recording: Recording = { texts: [], clears: [], shapes: [] };
  let offset: [number, number] = [0, 0];
  const stack: Array<[number, number]> = [];
  const shape = (name: string) =>
    vi.fn(() => {
      recording.shapes.push(name);
    });
  const context = {
    save: vi.fn(() => stack.push([...offset])),
    restore: vi.fn(() => {
      offset = stack.pop() ?? [0, 0];
    }),
    translate: vi.fn((dx: number, dy: number) => {
      offset = [offset[0] + dx, offset[1] + dy];
    }),
    clearRect: vi.fn((...args: number[]) => recording.clears.push(args)),
    beginPath: shape("beginPath"),
    closePath: shape("closePath"),
    moveTo: shape("moveTo"),
    lineTo: shape("lineTo"),
    ellipse: shape("ellipse"),
    arc: shape("arc"),
    stroke: shape("stroke"),
    fill: shape("fill"),
    strokeRect: shape("strokeRect"),
    fillRect: shape("fillRect"),
    fillText: vi.fn((text: string, x: number, y: number) => {
      recording.texts.push({ text, x: x + offset[0], y: y + offset[1] });
    }),
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
  } as unknown as CanvasRenderingContext2D;
  return { context, recording };
}

const ROWS: readonly MessageRow[] = [
  { text: "Escape sequence active.", alpha: 1 },
  { text: "Rescue line", alpha: 0.5 },
];

const LIFT = 12;

/** The full HUD with the same rows, drawn under the same lift. */
function fullHud(lift: number): Recording {
  const fixture = laveFixture();
  const model = buildHudModel(
    initFlightState(fixture.layout),
    fixture.layout,
    fixture.config,
    "",
    70,
    0,
    "Diso",
    [],
    { messageRows: ROWS },
  );
  const { context, recording } = recorder();
  drawHud(context, model, lift);
  return recording;
}

describe("drawHudMessages (Phase 31, D-04)", () => {
  it("should clear the design space and draw only the two rows, where drawHud draws them under the same lift", () => {
    // Arrange
    const { context, recording } = recorder();

    // Act
    drawHudMessages(context, ROWS, LIFT);

    // Assert
    expect(recording.clears).toEqual([
      [0, 0, HUD_DESIGN_WIDTH, HUD_DESIGN_HEIGHT],
    ]);
    const full = fullHud(LIFT);
    const expected = ROWS.map((row) => {
      const drawn = full.texts.find((call) => call.text === row.text);
      expect(drawn, `drawHud draws "${row.text}"`).toBeDefined();
      return drawn;
    });
    expect(recording.texts).toEqual(expected);
  });

  it("should draw the newest row in the bottom band of the message area, lifted", () => {
    // Arrange
    const { context, recording } = recorder();
    const { message } = HUD_LAYOUT;
    const band = message.height / HUD_MESSAGE_ROWS;

    // Act
    drawHudMessages(context, ROWS, LIFT);

    // Assert: Oolite's message area, the newest row at the bottom.
    const newest = recording.texts.at(-1);
    expect(newest?.text).toBe("Rescue line");
    expect(newest?.x).toBeCloseTo(message.x + message.width / 2, 9);
    expect(newest?.y).toBeCloseTo(
      message.y + band * (HUD_MESSAGE_ROWS - 0.5) - LIFT,
      9,
    );
  });

  it("should draw no clock line, no Hyperspace line, no gauge, scanner, compass or crosshair", () => {
    // Arrange
    const { context, recording } = recorder();

    // Act
    drawHudMessages(context, ROWS, LIFT);

    // Assert
    expect(recording.texts.map((call) => call.text)).toEqual(
      ROWS.map((row) => row.text),
    );
    expect(recording.shapes).toEqual([]);
    // The full HUD draws all of these, so the double sees them.
    const full = fullHud(LIFT);
    expect(full.texts.some((call) => call.text.startsWith("Hyperspace:"))).toBe(
      true,
    );
    expect(full.shapes).toContain("arc");
    expect(full.shapes).toContain("moveTo");
  });

  it("should draw the plain rows with no lift", () => {
    // Arrange
    const lifted = recorder();
    const plain = recorder();

    // Act
    drawHudMessages(lifted.context, ROWS, LIFT);
    drawHudMessages(plain.context, ROWS);

    // Assert
    const full = fullHud(0);
    expect(plain.recording.texts).toEqual(
      ROWS.map((row) => full.texts.find((call) => call.text === row.text)),
    );
    expect(plain.recording.texts.map((call) => call.y - LIFT)).toEqual(
      lifted.recording.texts.map((call) => call.y),
    );
  });
});

describe("Hud.drawMessages and the elements it reports (Phase 31, D-04)", () => {
  /** A HUD over a canvas double with a backing store; no resize is needed to draw. */
  function hudOver(width: number): {
    readonly hud: Hud;
    readonly recording: Recording;
    readonly canvas: HTMLCanvasElement;
  } {
    const { context, recording } = recorder();
    Object.assign(context, { setTransform: vi.fn() });
    const canvas = {
      width,
      height: width === 0 ? 0 : HUD_DESIGN_HEIGHT,
      hidden: false,
      getContext: () => context,
    } as unknown as HTMLCanvasElement;
    return { hud: createHud(canvas), canvas, recording };
  }

  function model() {
    const fixture = laveFixture();
    return buildHudModel(
      initFlightState(fixture.layout),
      fixture.layout,
      fixture.config,
      "",
      70,
      0,
      "Diso",
      [],
      { messageRows: ROWS },
    );
  }

  it("should report the message rows alone after drawMessages and every element again after the next draw", () => {
    // Arrange
    const { hud, recording } = hudOver(HUD_DESIGN_WIDTH);

    // Act
    hud.draw(model());
    const flying = [...hud.elements];
    hud.drawMessages(ROWS);
    const riding = [...hud.elements];
    const ridingTexts = recording.texts.length;
    hud.draw(model());

    // Assert
    expect(flying).toEqual(HUD_ELEMENTS);
    expect(riding).toEqual(["message"]);
    expect(hud.elements).toEqual(HUD_ELEMENTS);
    expect(hud.drawn).toBe(true);
    expect(ridingTexts).toBeGreaterThan(0);
  });

  it("should report every element while the canvas is hidden after the ride, as after any docking", () => {
    // Arrange: the ride draws the rows alone, then the rescue docks and the
    // render driver hides the canvas, so no draw runs
    const { hud, canvas } = hudOver(HUD_DESIGN_WIDTH);
    hud.drawMessages(ROWS);
    const riding = [...hud.elements];

    // Act
    canvas.hidden = true;

    // Assert
    expect(riding).toEqual(["message"]);
    expect(hud.elements).toEqual(HUD_ELEMENTS);
  });

  it("should skip drawMessages on a 0x0 canvas, as draw does", () => {
    // Arrange
    const { hud, recording } = hudOver(0);

    // Act
    hud.drawMessages(ROWS);

    // Assert
    expect(hud.drawn).toBe(false);
    expect(recording.texts).toEqual([]);
  });
});
