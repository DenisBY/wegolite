// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The leave prompt in a real browser (Phase 26.1, plan 10, D-03).
 *
 * Nothing in flight is saved, so reloading or leaving the page while in flight
 * shows the browser's own `beforeunload` prompt; dismissing it keeps the
 * flight, accepting it leaves. Docked and on the title it asks nothing. The
 * decision itself is covered in `tests/app/leave-guard.test.ts`; this spec
 * shows the listener is wired to the live session.
 *
 * The flight starts through the `?test=1` flight-start seam (D-14) on the
 * manual clock, from a Continue of a docked fixture: a real session in mode
 * "inFlight" without the first-launch wait. Chromium shows the prompt only
 * after a user gesture, which the Continue click provides. Every wait reads a
 * probe field or the DOM; no pixel is read (D-08). Every case also asserts
 * that no console error and no uncaught page error was seen, across its
 * reloads (code review IN-T07).
 */

import { expect, test } from "@playwright/test";
import type { Dialog, Page } from "@playwright/test";

import { getProbe, waitForReady } from "./helpers/probe.js";
import {
  DEATH_RAM_POSE,
  flightStartAt,
  flightStartUrl,
} from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";
import { startNewGame } from "./helpers/title.js";

/** A correctness bound for a probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;

test.setTimeout(6 * SLOW);

/** The hooked URL on the manual clock, so the flight does not move. */
const HOOKED = "/?test=1&clock=manual";

/** Collect console errors and uncaught page errors, across reloads. */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

/** Write `save` before the boot reader runs, reload, and click Continue. */
async function continueAt(
  page: Page,
  url: string,
  save: string,
): Promise<void> {
  await page.goto(url);
  await waitForReady(page);
  await writeRaw(page, save);
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible({ timeout: SLOW });
  await page.click("#title-continue");
}

async function inFlight(page: Page): Promise<void> {
  const { save, flight } = flightStartAt("Lave", DEATH_RAM_POSE);
  await continueAt(page, flightStartUrl(HOOKED, flight), save);
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: SLOW },
  );
}

/** Record every dialog's type and answer it with `answer`. */
function answerDialogs(
  page: Page,
  answer: "dismiss" | "accept",
): readonly string[] {
  const types: string[] = [];
  page.on("dialog", (dialog: Dialog) => {
    types.push(dialog.type());
    void (answer === "accept" ? dialog.accept() : dialog.dismiss());
  });
  return types;
}

test("a reload in flight asks first; dismissing it keeps the flight, accepting it leaves", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await inFlight(page);

  // Dismiss: the page asks once and the session stays in flight. The reload is
  // started inside the page, because a cancelled `page.reload()` has no load
  // to wait for.
  const dismissed = answerDialogs(page, "dismiss");
  await page.evaluate(() => {
    location.reload();
  });
  await expect.poll(() => dismissed.length, { timeout: SLOW }).toBe(1);
  expect(dismissed).toEqual(["beforeunload"]);
  expect((await getProbe(page)).mode).toBe("inFlight");

  // Accept: the reload goes through and the title is back.
  page.removeAllListeners("dialog");
  const accepted = answerDialogs(page, "accept");
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-start")).toBeVisible({ timeout: SLOW });
  expect(accepted).toEqual(["beforeunload"]);
  expect(errors).toEqual([]);
});

test("a reload docked asks nothing", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/?test=1");
  await waitForReady(page);
  await startNewGame(page);
  await expect(page.locator("#docked")).toBeVisible({ timeout: SLOW });
  expect((await getProbe(page)).mode).toBe("docked");

  const seen = answerDialogs(page, "dismiss");
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-start")).toBeVisible({ timeout: SLOW });
  expect(seen).toEqual([]);
  expect(errors).toEqual([]);
});

test("a reload on the title asks nothing", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/?test=1");
  await waitForReady(page);
  await page.click("body");
  await expect(page.locator("#title-start")).toBeVisible({ timeout: SLOW });

  const seen = answerDialogs(page, "dismiss");
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-start")).toBeVisible({ timeout: SLOW });
  expect(seen).toEqual([]);
  expect(errors).toEqual([]);
});

test("a reload in flight with no dialog listener still proceeds to the title", async ({
  page,
}) => {
  // Playwright 1.65.1 (the pinned image) accepts a `beforeunload` dialog when
  // no dialog listener is registered, so the suite's in-flight reloads need no
  // shared helper. This case pins that default: an upgrade that changes it
  // fails here first.
  const errors = collectErrors(page);
  await inFlight(page);

  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-start")).toBeVisible({ timeout: SLOW });
  expect(errors).toEqual([]);
});
