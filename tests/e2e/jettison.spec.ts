// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Jettisoning cargo with the real keys (Phase 24, D-03 to D-05): the first
 * Shift+D asks, the second throws one pod out.
 *
 * It boots with traffic on, because the pod model an eject needs is loaded only
 * then. The windows and the messages are Node tests
 * (`tests/app/jettison-guard.test.ts`, `tests/app/session/jettison-flow.test.ts`).
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  press,
  START_WAIT_MS,
  waitForReady,
} from "./helpers/probe.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

const URL = "/?test=1&traffic=1";

// The non-launch budget plus one first-launch wait (quick 261120-ryc).
test.setTimeout(60_000 + FIRST_LAUNCH_WAIT_MS);

/** Continue a docked save with cargo through the title screen and launch. */
async function launchWithFood(page: Page, quantity: number): Promise<void> {
  await page.goto(URL);
  await waitForReady(page);
  await writeRaw(
    page,
    dockedSaveAt("Lave", { cargo: [{ key: "food", quantity }] }),
  );
  await page.reload();
  await waitForReady(page);
  await page.click("#title-continue");
  await expect(page.locator("#docked")).toBeVisible({ timeout: START_WAIT_MS });
  await page.click('button[data-action="launch"]');
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
}

/**
 * Hold Shift+D until the HUD shows `line`, then release both and let a frame
 * see them up, so the next call is a new press.
 */
async function pressJettisonUntil(page: Page, line: string): Promise<void> {
  await page.keyboard.down("Shift");
  await page.keyboard.down("KeyD");
  await page.waitForFunction(
    (text) => (window.__wegolite?.hud.messageRows ?? []).includes(text),
    line,
  );
  await page.keyboard.up("KeyD");
  await page.keyboard.up("Shift");
  const tick = async (): Promise<number> =>
    (await getProbe(page)).sim?.tick ?? -1;
  const released = await tick();
  await expect.poll(tick).toBeGreaterThan(released);
}

async function pods(page: Page): Promise<unknown> {
  return (await getProbe(page)).economy?.pods;
}

test("Shift+D asks first, and the second press throws one pod out", async ({
  page,
}) => {
  const food = { commodity: "food", amount: 1 };
  await launchWithFood(page, 3);
  await expect.poll(() => pods(page)).toEqual([food, food, food]);

  await pressJettisonUntil(page, "Press Shift+D again to jettison Food.");
  expect(await pods(page)).toEqual([food, food, food]);

  await pressJettisonUntil(page, "Food ejected.");
  await expect.poll(() => pods(page)).toEqual([food, food]);

  // The manifest page of the in-flight F5 shows what is left.
  const status = page.locator("#flight-status");
  await press(page, "F5");
  await expect(status.locator('[data-status-page="1"]')).toBeVisible();
  await press(page, "F5");
  await expect(status.locator("[data-manifest-rows] li")).toHaveText([
    "2 t × Food",
  ]);
});
