// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * One tab plays, in a real browser (Phase 26.1, plan 13, D-05).
 *
 * Two pages of one browser context share the origin's Web Lock and its
 * IndexedDB slot, as two tabs do. The decisions themselves (the request
 * outcomes, the reload wait, the waiting tab's triggers) are covered in
 * `tests/app/tab-ownership.test.ts`; this spec shows the lock is wired to the
 * live boot.
 *
 * Evidence (no pixel is read, D-08):
 * - a page is *booted* when its probe is ready (`waitForReady`) and
 *   `#tab-elsewhere` is hidden;
 * - a page is *still waiting* when `window.__wegolite` is undefined (nothing
 *   publishes the probe before the boot does) and `#tab-elsewhere` is visible.
 *   The title screen is never evidence: it is visible in the static markup,
 *   under the z-30 one-tab screen.
 *
 * Navigation: a waiting or halted tab's top-level await never settles, and
 * whether `load` waits for it is not established, so every `goto` and `reload`
 * here waits for `domcontentloaded` and the case then waits on the DOM and the
 * probe. Every page runs on the bare origin, so the console guard's engine
 * allowlist applies unchanged.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  expectCleanRun,
  watchConsole,
  watchNetwork,
} from "./helpers/guards.js";
import { getProbe, waitForReady } from "./helpers/probe.js";
import { startNewGame } from "./helpers/title.js";

/** A correctness bound for a probe or DOM wait (the SwiftShader loop is slow). */
const SLOW = 30_000;

const SCREEN = "#tab-elsewhere";
const PLAY_HERE = "#tab-elsewhere-play";

async function expectBooted(page: Page): Promise<void> {
  await waitForReady(page);
  await expect(page.locator(SCREEN)).toBeHidden();
}

async function expectStillWaiting(page: Page): Promise<void> {
  await expect(page.locator(SCREEN)).toBeVisible({ timeout: SLOW });
  await expect(page.locator(SCREEN)).toContainText(
    "Wegolite is open in another tab. Only one tab can play at a time.",
  );
  expect(await page.evaluate(() => window.__wegolite === undefined)).toBe(true);
}

async function expectMoved(page: Page): Promise<void> {
  await expect(page.locator(SCREEN)).toBeVisible({ timeout: SLOW });
  await expect(page.locator(SCREEN)).toContainText(
    "Wegolite moved to another tab.",
  );
}

async function openBooted(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expectBooted(page);
}

async function newGameDocked(page: Page): Promise<void> {
  await startNewGame(page);
  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    { timeout: SLOW },
  );
}

/** Count every `getContext` call on any canvas of the page, from its first script on. */
async function countCanvasContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let calls = 0;
    const original: unknown = Reflect.get(
      HTMLCanvasElement.prototype,
      "getContext",
    );
    if (typeof original !== "function") return;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      writable: true,
      value: function (this: HTMLCanvasElement, ...args: unknown[]): unknown {
        calls += 1;
        return Reflect.apply(original, this, args);
      },
    });
    Object.defineProperty(window, "__canvasContextCalls", {
      configurable: true,
      get: () => calls,
    });
  });
}

async function canvasContextCalls(page: Page): Promise<number> {
  const calls = await page.evaluate((): unknown =>
    Reflect.get(window, "__canvasContextCalls"),
  );
  if (typeof calls !== "number") throw new Error("the counter is missing");
  return calls;
}

/** True when the origin's game lock is held by some document. */
async function gameLockHeld(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const snapshot = await navigator.locks.query();
    return (snapshot.held ?? []).some((lock) => lock.name === "wegolite-game");
  });
}

test("a second tab waits without a renderer, takes the game over, and the first tab stops", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(6 * SLOW);
  const network = watchNetwork(context, baseURL ?? "");
  const consoleA = watchConsole(page);
  await openBooted(page);
  await newGameDocked(page);
  const before = await getProbe(page);
  expect({
    save: before.save !== undefined,
    sim: before.sim !== undefined,
  }).toEqual({ save: true, sim: true });

  const second = await context.newPage();
  const consoleB = watchConsole(second);
  await countCanvasContexts(second);
  await second.goto("/", { waitUntil: "domcontentloaded" });
  await expectStillWaiting(second);
  expect(await canvasContextCalls(second)).toBe(0);

  await second.locator(PLAY_HERE).click();
  await expectBooted(second);
  expect(await canvasContextCalls(second)).toBeGreaterThan(0);

  await expectMoved(page);
  const after = await page.evaluate(() => ({
    save: window.__wegolite?.save !== undefined,
    sim: window.__wegolite?.sim !== undefined,
  }));
  expect(after).toEqual({ save: false, sim: false });
  expectCleanRun(network, consoleA);
  expectCleanRun(network, consoleB);
});

test("the moved screen covers the pause overlay, and its button takes the game back", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(8 * SLOW);
  const network = watchNetwork(context, baseURL ?? "");
  const consoleA = watchConsole(page);
  await openBooted(page);
  await newGameDocked(page);
  await page.keyboard.press("KeyP");
  await expect(page.locator("#pause")).toBeVisible();

  const second = await context.newPage();
  const consoleB = watchConsole(second);
  await second.goto("/", { waitUntil: "domcontentloaded" });
  await expectStillWaiting(second);
  await second.locator(PLAY_HERE).click();
  await expectBooted(second);
  await expectMoved(page);
  await expect(page.locator("#pause")).toBeVisible();

  // A real click: it fails if the pause overlay or anything else covers the
  // button. The button reloads the page once its take-over settles.
  const reloaded = page.waitForEvent("domcontentloaded");
  await page.locator(PLAY_HERE).click();
  await reloaded;
  await expectBooted(page);
  await expectMoved(second);
  expectCleanRun(network, consoleA);
  expectCleanRun(network, consoleB);
});

test("ten reloads in a row of the only tab never show the screen", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(12 * SLOW);
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await openBooted(page);
  expect(await gameLockHeld(page)).toBe(true);

  for (let reload = 1; reload <= 10; reload += 1) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expectBooted(page);
    expect(await gameLockHeld(page), `the lock after reload ${reload}`).toBe(
      true,
    );
  }
  expectCleanRun(network, consoleProblems);
});
