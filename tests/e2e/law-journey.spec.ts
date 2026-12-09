// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law of Phase 25 in the browser, in two journeys (LAW-07, D-07, D-03,
 * plan 25-18).
 *
 * The first is on the manual clock with the hook, traffic and the priority AI:
 * a docked save with 10 t of slaves, the question on Home, the launch at the
 * second press, and the status it costs on the HUD and on F5. The hook taints
 * the session, so nothing in it is saved.
 *
 * The second uses no test hook, so the game really saves (the second journey
 * of `loot-loop.spec.ts` is the model): the first press writes nothing, the
 * second starts the pre-roll without another question, and the save taken
 * before the launch still holds a clean status.
 *
 * The evidence is the DOM text and the probe, never a pixel (D-08).
 */

import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  press,
  waitForReady,
} from "./helpers/probe.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

/** The hook, traffic and the priority AI, on the manual clock. */
const JOURNEY_URL = "/?test=1&traffic=1&ai=1&clock=manual";

/** A correctness bound for one probe or DOM wait (the SwiftShader loop is slow). */
const SLOW = 30_000;
/** The launch handover is 240 ticks (two seconds); this is comfortably past it. */
const LAUNCH_TICKS = 300;

/**
 * The non-launch part of a journey: the first load, the reload with Continue,
 * and its waits on the DOM and the probe, each bounded by `SLOW`.
 */
const NON_LAUNCH_BUDGET_MS = 6 * SLOW;

const SLAVES_WARNING =
  "Restricted cargo: Slaves (10 t). Launching will make your legal status Offender (10). Press again to launch.";

/** A docked save at Lave with 10 t of slaves and a clean record. */
const SMUGGLER = dockedSaveAt("Lave", {
  cargo: [{ key: "slaves", quantity: 10 }],
});

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

/** Wait until the session loop has run at least `count` more frames. */
async function waitForFrames(page: Page, count: number): Promise<void> {
  const start = await page.evaluate(() => window.__wegolite?.frames ?? 0);
  await page.waitForFunction(
    (target) => (window.__wegolite?.frames ?? 0) >= target,
    start + count,
    { timeout: SLOW },
  );
}

/** Step `n` manual ticks, then let a frame publish the probe. */
async function advance(page: Page, n: number): Promise<void> {
  await page.evaluate(
    (count) => window.__wegolite?.test?.advanceTicks(count),
    n,
  );
  await waitForFrames(page, 2);
}

/** Continue `save` through the title screen into the station. */
async function continueDocked(
  page: Page,
  url: string,
  save: string,
): Promise<void> {
  await page.goto(url);
  await waitForReady(page);
  await writeRaw(page, save);
  await page.reload();
  await waitForReady(page);
  await page.click("#title-continue");
  await expect(page.locator("#docked")).toBeVisible({ timeout: SLOW });
}

/** The rows of an F5 page 1 in `mount`, as label and value pairs. */
async function statusRows(
  mount: Locator,
): Promise<ReadonlyMap<string, string>> {
  await expect(mount.locator('[data-status-page="1"]')).toBeVisible({
    timeout: SLOW,
  });
  const cells = await mount
    .locator("[data-status-fields] dt, [data-status-fields] dd")
    .allTextContents();
  const rows = new Map<string, string>();
  for (let index = 0; index + 1 < cells.length; index += 2) {
    rows.set(cells[index] ?? "", cells[index + 1] ?? "");
  }
  return rows;
}

const warning = (page: Page): Locator =>
  page.locator('[data-field="home-launch-warning"]');

test("a smuggler is asked before the launch, launches on the second press and flies as an offender", async ({
  page,
}) => {
  test.setTimeout(NON_LAUNCH_BUDGET_MS + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await continueDocked(page, JOURNEY_URL, SMUGGLER);
  await expect(warning(page)).toBeHidden();

  // The first press only asks (D-07).
  await page.click('button[data-action="launch"]');
  await advance(page, 1);
  await expect(warning(page)).toHaveText(SLAVES_WARNING);
  await expect(warning(page)).toHaveAttribute("role", "alert");
  expect((await getProbe(page)).mode).toBe("docked");

  // The second press launches; the status is the export check's (LAW-07).
  await page.click('button[data-action="launch"]');
  await advance(page, 1);
  await advance(page, LAUNCH_TICKS);
  expect((await getProbe(page)).mode).toBe("inFlight");
  await page.waitForFunction(
    (line) => (window.__wegolite?.hud.messageRows ?? []).includes(line),
    "Legal status: Offender",
    { timeout: SLOW },
  );

  await press(page, "F5");
  const flight = page.locator("#flight-status");
  expect((await statusRows(flight)).get("Legal Status")).toBe("Offender (10)");
  await press(page, "Escape");
  await expect(flight).toBeHidden();
  expect(errors).toEqual([]);
});

test("the question writes no save, and the save before the launch keeps the clean status", async ({
  page,
}) => {
  test.setTimeout(NON_LAUNCH_BUDGET_MS + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await continueDocked(page, "/", SMUGGLER);
  const committedBefore = await page.evaluate(
    () => window.__wegolite?.save?.committed,
  );
  const attemptsBefore = await page.evaluate(
    () => window.__wegolite?.save?.attempts,
  );

  await page.click('button[data-action="launch"]');
  await expect(warning(page)).toHaveText(SLAVES_WARNING, { timeout: SLOW });
  await waitForFrames(page, 10);
  expect((await getProbe(page)).mode).toBe("docked");
  expect(await page.evaluate(() => window.__wegolite?.save?.attempts)).toBe(
    attemptsBefore,
  );

  // The second press starts the pre-roll at once: Home goes away.
  await page.click('button[data-action="launch"]');
  await expect(page.locator("#docked")).toBeHidden({ timeout: SLOW });
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
  await page.waitForFunction(
    (before) => window.__wegolite?.save?.committed === (before ?? 0) + 1,
    committedBefore,
    { timeout: SLOW },
  );

  await page.reload();
  await waitForReady(page);
  await page.click("#title-continue");
  await expect(page.locator("#docked")).toBeVisible({ timeout: SLOW });
  await press(page, "F5");
  const docked = page.locator('#docked [data-station-panel="status"]');
  expect((await statusRows(docked)).get("Legal Status")).toBe("Clean");
  expect(errors).toEqual([]);
});
