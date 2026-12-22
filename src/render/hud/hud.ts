// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The HUD canvas lifecycle (D-05, D-08, Pitfall 10).
 *
 * One `<canvas id="hud">` over the WebGL canvas, `pointer-events: none` and
 * `aria-hidden`. The backing store is the CSS size times a DPR capped at 2; the
 * design space is a fixed 1920x1080 and is scaled *uniformly* with centred
 * offsets, so an ultrawide window letterboxes rather than stretching.
 *
 * HUD-ANCHOR option B (owner 2026-11-18, quick task 261118-cyn): Oolite's HUD
 * reaches the window's bottom edge, where Wegolite's fixed document disclaimer
 * sits. Each `resize()` measures the disclaimer's height
 * (`documentFooterHeight`), converts the part of it that covers the design
 * space into design units, and `drawHud` lifts the HUD block (all but the
 * crosshair, the ident frame and the clock) by it, so the block rests on the
 * disclaimer's top edge. It is read on resize, never per frame.
 */

import {
  drawHud,
  drawHudMessages,
  HUD_DESIGN_HEIGHT,
  HUD_DESIGN_WIDTH,
  HUD_ELEMENTS,
  HUD_LAYOUT,
} from "./draw.js";
import type { HudElementId, HudModel } from "./draw.js";
import type { MessageRow } from "./messages.js";

/** What `drawMessages` draws: the message rows and nothing else (D-04). */
const MESSAGE_ELEMENTS: readonly HudElementId[] = ["message"];

const MAX_DEVICE_PIXEL_RATIO = 2;

export type HudBounds = Readonly<
  Record<string, readonly [number, number, number, number]>
>;

export interface Hud {
  resize(): void;
  draw(model: HudModel): void;
  /**
   * Draw the message rows alone (Phase 31, D-04): the escape pod's ride, where
   * Oolite hides the HUD but keeps the message area.
   */
  drawMessages(rows: readonly MessageRow[]): void;
  /**
   * The elements the last draw drew: every HUD element, or the rows alone.
   * While the canvas is hidden (docked, dead) no draw runs and it reads every
   * HUD element, as it did before the pod's rows-only draw, so a docking after
   * the rescue reads as any other docking.
   */
  readonly elements: readonly string[];
  readonly designScale: number;
  readonly letterbox: readonly [number, number];
  /** The HUD-ANCHOR lift in design units (0 with no disclaimer). */
  readonly lift: number;
  readonly bounds: HudBounds;
  readonly drawn: boolean;
  dispose(): void;
}

function buildBounds(): HudBounds {
  const bounds: Record<string, readonly [number, number, number, number]> = {};
  for (const [id, rect] of Object.entries(HUD_LAYOUT)) {
    bounds[id] = [rect.x, rect.y, rect.width, rect.height];
  }
  return bounds;
}

/**
 * The document disclaimer's height in CSS px (`body > footer`, the element
 * whose height `trackDocumentFooterHeight` in `src/main.ts` publishes as
 * `--document-footer-height`). It is measured here rather than read from the
 * custom property: a window resize reaches `resize()` before the footer's
 * ResizeObserver updates the property, and the forced layout of
 * `getBoundingClientRect` is exact at that moment. 0 with no footer.
 */
export function documentFooterHeight(): number {
  if (typeof document === "undefined") return 0;
  const footer = document.querySelector<HTMLElement>("body > footer");
  if (footer === null) return 0;
  const height = footer.getBoundingClientRect().height;
  return Number.isFinite(height) && height > 0 ? height : 0;
}

/**
 * The HUD-ANCHOR lift in design units: the part of a disclaimer `footerCss`
 * CSS px high that covers the design space, from the bottom letterbox margin
 * `offsetY` device px up, at `dpr` device px per CSS px and `scale` device px
 * per design unit.
 */
export function hudLift(
  footerCss: number,
  dpr: number,
  offsetY: number,
  scale: number,
): number {
  if (
    !Number.isFinite(footerCss) ||
    !Number.isFinite(dpr) ||
    !Number.isFinite(offsetY) ||
    !Number.isFinite(scale) ||
    scale <= 0
  ) {
    return 0;
  }
  return Math.max(0, (footerCss * dpr - offsetY) / scale);
}

function requireContext2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error(
      "Wegolite: the HUD canvas has no 2D rendering context; the flight HUD cannot be drawn.",
    );
  }
  return context;
}

export function createHud(canvas: HTMLCanvasElement): Hud {
  const context = requireContext2d(canvas);
  const bounds = buildBounds();

  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let lift = 0;
  let drawn = false;
  let elements: readonly HudElementId[] = HUD_ELEMENTS;
  let watchedDpr = 0;
  let dprQuery: MediaQueryList | undefined;

  function applyTransform(): void {
    context.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  }

  function onDprChange(): void {
    resize();
  }

  function watchDpr(dpr: number): void {
    if (dpr === watchedDpr) return;
    watchedDpr = dpr;
    dprQuery?.removeEventListener("change", onDprChange);
    // A DPR change without a resize event (moving between displays) must still
    // reallocate the backing store; the media query is the only browser signal.
    if (typeof window.matchMedia !== "function") return;
    dprQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
    dprQuery.addEventListener("change", onDprChange);
  }

  function resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    // A minimised or hidden window reports zero; resizing to it would compute
    // an empty backing store and a zero scale.
    if (width === 0 || height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    scale = Math.min(
      canvas.width / HUD_DESIGN_WIDTH,
      canvas.height / HUD_DESIGN_HEIGHT,
    );
    offsetX = (canvas.width - HUD_DESIGN_WIDTH * scale) / 2;
    offsetY = (canvas.height - HUD_DESIGN_HEIGHT * scale) / 2;
    lift = hudLift(documentFooterHeight(), dpr, offsetY, scale);
    applyTransform();
    watchDpr(dpr);
  }

  function draw(model: HudModel): void {
    // A 0x0 backing store has no transform to draw with; skip the frame rather
    // than set a zero scale (Pitfall 10).
    if (canvas.width === 0 || canvas.height === 0) return;
    applyTransform();
    drawHud(context, model, lift);
    elements = HUD_ELEMENTS;
    drawn = true;
  }

  function drawMessages(rows: readonly MessageRow[]): void {
    if (canvas.width === 0 || canvas.height === 0) return;
    applyTransform();
    drawHudMessages(context, rows, lift);
    elements = MESSAGE_ELEMENTS;
    drawn = true;
  }

  function dispose(): void {
    dprQuery?.removeEventListener("change", onDprChange);
    dprQuery = undefined;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawn = false;
  }

  return {
    resize,
    draw,
    drawMessages,
    get elements(): readonly string[] {
      return canvas.hidden ? HUD_ELEMENTS : elements;
    },
    get designScale(): number {
      return scale;
    },
    get letterbox(): readonly [number, number] {
      return [offsetX, offsetY];
    },
    get lift(): number {
      return lift;
    },
    get bounds(): HudBounds {
      return bounds;
    },
    get drawn(): boolean {
      return drawn;
    },
    dispose,
  };
}
