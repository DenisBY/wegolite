// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { MAX_PIXEL_RATIO } from "../../src/render/exposure.js";

/** Collect console errors and page errors; asserted empty at each test's end. */
function guardErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

async function openReady(page: Page): Promise<void> {
  await page.goto("/");
  await page.waitForFunction(
    () => window.__wegolite?.ready === true,
    undefined,
    {
      timeout: 20_000,
    },
  );
}

// Read all four values inside one evaluate so the counter and the buffer
// dimensions describe the same rendered frame, never two separate samples.
function readBuffer(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("#view");
    if (!canvas) throw new Error('expected a <canvas id="view"> in the page');
    return {
      width: canvas.width,
      height: canvas.height,
      renders: window.__wegolite?.renders ?? 0,
      devicePixelRatio: window.devicePixelRatio,
    };
  });
}

// This regression discriminates against the CR-01 build: before the fix the
// probe publishes no `renders` field at all, so the boot assertion below fails
// immediately. A field published without the repaint stays at the boot value,
// so the first counter wait times out. Only a resize handler that actually
// draws a frame advances the probe's drawn-frame count.
test("resizing the window repaints at the new size and after restoring it", async ({
  page,
}) => {
  const errors = guardErrors(page);
  await openReady(page);

  const bootRenders = await page.evaluate(
    () => window.__wegolite?.renders ?? 0,
  );
  expect(bootRenders).toBeGreaterThan(0);

  await page.setViewportSize({ width: 900, height: 600 });
  await page.waitForFunction(
    (previous: number) => (window.__wegolite?.renders ?? 0) > previous,
    bootRenders,
    { timeout: 5_000 },
  );

  const resized = await readBuffer(page);
  expect(resized.renders).toBeGreaterThan(bootRenders);
  // The same cap and flooring `renderer.setPixelRatio` plus `setSize` apply.
  const resizedScale = Math.min(resized.devicePixelRatio, MAX_PIXEL_RATIO);
  expect(resized.width).toBe(Math.floor(900 * resizedScale));
  expect(resized.height).toBe(Math.floor(600 * resizedScale));

  // The user's "restore to original size" path: the same bug, so it must also
  // reallocate the buffer and repaint, not merely keep the previous frame.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(
    (previous: number) => (window.__wegolite?.renders ?? 0) > previous,
    resized.renders,
    { timeout: 5_000 },
  );

  const restored = await readBuffer(page);
  expect(restored.renders).toBeGreaterThan(resized.renders);
  const restoredScale = Math.min(restored.devicePixelRatio, MAX_PIXEL_RATIO);
  expect(restored.width).toBe(Math.floor(1280 * restoredScale));
  expect(restored.height).toBe(Math.floor(720 * restoredScale));

  // Asserted last so a rendering failure is reported before any noise.
  expect(errors).toEqual([]);
});

// The cap observed in a browser, not only through the factory double: a
// device ratio of 3 is above it on both routes (1.5 on the HDR route by the
// owner's 2026-11-30 decision, 2 per material).
test.describe("on a device pixel ratio above the cap", () => {
  test.use({ deviceScaleFactor: 3, viewport: { width: 900, height: 600 } });

  test("the 3D view's drawing buffer is the CSS size times MAX_PIXEL_RATIO", async ({
    page,
  }) => {
    const errors = guardErrors(page);
    await openReady(page);

    const buffer = await readBuffer(page);
    expect(buffer.devicePixelRatio).toBe(3);
    expect(buffer.width).toBe(Math.floor(900 * MAX_PIXEL_RATIO));
    expect(buffer.height).toBe(Math.floor(600 * MAX_PIXEL_RATIO));

    expect(errors).toEqual([]);
  });
});
