// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The read-only F5 status screen in flight, in the real DOM (Phase 24, D-07,
 * D-07b).
 *
 * The overlay holds a panel only while it is open, so a docked screen never
 * finds a second F5 in the page. The docked panel stays in the DOM in flight,
 * so every flight read is scoped to `#flight-status` and every docked read to
 * `#docked`. Every assertion reads the DOM or the probe, never a pixel (D-08).
 * The controller's refusals are Node tests
 * (`tests/app/session/flight-status-controller.test.ts`).
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  press,
  waitForReady,
} from "./helpers/probe.js";

// The non-launch budget plus one first-launch wait (quick 261120-ryc).
test.setTimeout(60_000 + FIRST_LAUNCH_WAIT_MS);

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

async function bootToHome(page: Page): Promise<void> {
  await page.goto("/?test=1");
  await waitForReady(page);
  await page.click("#title-start");
  await expect(page.locator("#docked")).toBeVisible();
}

async function launchToFlight(page: Page): Promise<void> {
  await page.click('button[data-action="launch"]');
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
}

/** Wait until the fixed-step tick passes the one it has now. */
async function expectWorldRunning(page: Page): Promise<void> {
  const tick = async (): Promise<number> =>
    (await getProbe(page)).sim?.tick ?? -1;
  const before = await tick();
  await expect.poll(tick).toBeGreaterThan(before);
}

test("F5 in flight shows one status panel over a running world, and Escape removes it", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToHome(page);

  const overlay = page.locator("#flight-status");
  await expect(overlay).toBeHidden();
  await expect(overlay.locator(".status-panel")).toHaveCount(0);

  await launchToFlight(page);
  await press(page, "F5");

  await expect(overlay).toBeVisible();
  await expect(overlay.locator(".status-panel")).toHaveCount(1);
  await expect(overlay.locator('[data-status-page="1"]')).toBeVisible();
  await expect(overlay.locator('[data-status-page="2"]')).toBeHidden();
  await expect(overlay.locator('[data-field="status-page"]')).toHaveText(
    "Page 1/2",
  );
  await expect(overlay.locator("[data-status-fields]")).toContainText("Lave");
  await expectWorldRunning(page);
  expect((await getProbe(page)).mode).toBe("inFlight");

  await press(page, "Escape");
  await expect(overlay).toBeHidden();
  await expect(overlay.locator(".status-panel")).toHaveCount(0);
  await expectWorldRunning(page);
  expect(errors).toEqual([]);
});
