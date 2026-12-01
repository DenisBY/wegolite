// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The speed bar changes colour with speed, as Oolite's `drawSpeedBar:` does
 * (`HeadUpDisplay.m:1883-1889`): green up to a quarter of top speed, yellow
 * above it, red above 0.80 of top speed. The surround stays green.
 */

import { describe, expect, it, vi } from "vitest";

import { buildHudModel } from "../../src/app/hud-model.js";
import {
  HUD_COLOR,
  HUD_LAYOUT,
  HUD_RED,
  HUD_SCANNER_NEUTRAL_COLOR,
  drawHud,
  speedBarColor,
} from "../../src/render/hud/draw.js";
import type { HudModel } from "../../src/render/hud/draw.js";
import { initFlightState } from "../../src/sim/flight/state.js";
import { laveFixture } from "../helpers/lave.js";

interface RectCall {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly style: string;
}

/** A 2D context that records every filled and stroked rectangle's style. */
function recordingContext() {
  const fills: RectCall[] = [];
  const strokes: RectCall[] = [];
  let offset: [number, number] = [0, 0];
  const stack: Array<[number, number]> = [];
  const context = {
    save: vi.fn(() => stack.push([...offset])),
    restore: vi.fn(() => {
      offset = stack.pop() ?? [0, 0];
    }),
    translate: vi.fn((dx: number, dy: number) => {
      offset = [offset[0] + dx, offset[1] + dy];
    }),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    ellipse: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((text: string) => ({
      width: text.length * 10,
      actualBoundingBoxAscent: 14,
    })),
    fillRect: vi.fn(function (
      this: { fillStyle: string },
      x: number,
      y: number,
      width: number,
      height: number,
    ) {
      fills.push({
        x: x + offset[0],
        y: y + offset[1],
        width,
        height,
        style: this.fillStyle,
      });
    }),
    strokeRect: vi.fn(function (
      this: { strokeStyle: string },
      x: number,
      y: number,
      width: number,
      height: number,
    ) {
      strokes.push({
        x: x + offset[0],
        y: y + offset[1],
        width,
        height,
        style: this.strokeStyle,
      });
    }),
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "middle",
  };
  return {
    context: context as unknown as CanvasRenderingContext2D,
    fills,
    strokes,
  };
}

/** Whether a rectangle lies inside the speed bar's layout box. */
function insideSpeedBox(call: RectCall): boolean {
  const box = HUD_LAYOUT.speed;
  return (
    call.x >= box.x - 1 &&
    call.y >= box.y - 1 &&
    call.x + call.width <= box.x + box.width + 1 &&
    call.y + call.height <= box.y + box.height + 1
  );
}

function modelAtSpeed(speed: number): HudModel {
  const fixture = laveFixture();
  const base = buildHudModel(
    initFlightState(fixture.layout),
    fixture.layout,
    fixture.config,
    "",
    70,
    0,
    "Diso",
    [],
  );
  return { ...base, bars: { ...base.bars, speed } };
}

describe("speedBarColor", () => {
  it.each([
    [0, HUD_COLOR],
    [0.25, HUD_COLOR],
    [0.2501, HUD_SCANNER_NEUTRAL_COLOR],
    [0.5, HUD_SCANNER_NEUTRAL_COLOR],
    [0.8, HUD_SCANNER_NEUTRAL_COLOR],
    [0.8001, HUD_RED],
    [1, HUD_RED],
  ])("colours dial speed %f as %s", (dialSpeed, colour) => {
    expect(speedBarColor(dialSpeed)).toBe(colour);
  });
});

describe("drawHud's speed bar", () => {
  it.each([
    [0.1, HUD_COLOR],
    [0.5, HUD_SCANNER_NEUTRAL_COLOR],
    [0.95, HUD_RED],
  ])(
    "fills the bar at speed %f in %s and keeps the green surround",
    (speed, colour) => {
      const { context, fills, strokes } = recordingContext();
      drawHud(context, modelAtSpeed(speed), 0);
      const barFills = fills.filter(insideSpeedBox);
      expect(barFills).toHaveLength(1);
      expect(barFills[0]?.style).toBe(colour);
      const surround = strokes.filter(insideSpeedBox);
      expect(surround).toHaveLength(1);
      expect(surround[0]?.style).toBe(HUD_COLOR);
    },
  );
});
