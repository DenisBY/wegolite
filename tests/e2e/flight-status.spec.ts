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
import type { Locator, Page } from "@playwright/test";

import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  press,
  START_WAIT_MS,
  waitForReady,
} from "./helpers/probe.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import type { FlightStartOptions } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

void ({
  // @ts-expect-error a flight-start fixture takes no cargo, so its options take none
  cargo: [{ key: "food", quantity: 1 }],
} satisfies FlightStartOptions);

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
  await expect(page.locator("#docked")).toBeVisible({ timeout: START_WAIT_MS });
}

async function launchToFlight(page: Page): Promise<void> {
  await page.click('button[data-action="launch"]');
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
}

/** Continue a docked fixture save through the title screen. */
async function continueDocked(page: Page, save: string): Promise<void> {
  await page.goto("/?test=1");
  await waitForReady(page);
  await writeRaw(page, save);
  await page.reload();
  await waitForReady(page);
  await page.click("#title-continue");
  await expect(page.locator("#docked")).toBeVisible({ timeout: START_WAIT_MS });
}

/** The texts of every `selector` node in the mount, read in one step. */
function textsOf(mount: Locator, selector: string): Promise<string[]> {
  return mount.evaluate(
    (root, nodes) =>
      [...root.querySelectorAll(nodes)].map((node) => node.textContent ?? ""),
    selector,
  );
}

/** The labelled rows, `[label, value]`, in page order. */
async function rowsOf(mount: Locator): Promise<(readonly [string, string])[]> {
  const cells = await textsOf(
    mount,
    "[data-status-fields] dt, [data-status-fields] dd",
  );
  const rows: (readonly [string, string])[] = [];
  for (let index = 0; index + 1 < cells.length; index += 2) {
    rows.push([cells[index] ?? "", cells[index + 1] ?? ""]);
  }
  return rows;
}

/** The page buttons: text and pressed state, in page order. */
function pageButtonsOf(mount: Locator): Promise<(string | null)[][]> {
  return mount
    .locator(".station-subnav button")
    .evaluateAll((buttons) =>
      buttons.map((button) => [
        button.textContent,
        button.getAttribute("aria-pressed"),
      ]),
    );
}

const TEXT_PROPERTIES = [
  "font-size",
  "line-height",
  "color",
  "font-family",
  "margin-bottom",
];
const BUTTON_PROPERTIES = [
  "padding",
  "border-bottom-color",
  "background-color",
  "color",
  "font-size",
];
/** The F5 nodes whose computed styles must not depend on the mount. */
const STYLED_NODES: readonly (readonly [string, readonly string[]])[] = [
  ["[data-status-fields] dt", TEXT_PROPERTIES],
  ["[data-status-fields] dd", TEXT_PROPERTIES],
  ["[data-status-equipment]", TEXT_PROPERTIES],
  ['.station-subnav button[aria-pressed="true"]', BUTTON_PROPERTIES],
  ['.station-subnav button[aria-pressed="false"]', BUTTON_PROPERTIES],
];

function computed(
  node: Locator,
  properties: readonly string[],
): Promise<Record<string, string>> {
  return node.evaluate((element, names) => {
    const style = getComputedStyle(element);
    return Object.fromEntries(
      names.map((name) => [name, style.getPropertyValue(name)]),
    );
  }, properties);
}

async function stylesOf(mount: Locator): Promise<Record<string, unknown>> {
  // Off the buttons, so no hover style is read.
  await mount.page().mouse.move(0, 0);
  const styles: Record<string, unknown> = {};
  for (const [selector, properties] of STYLED_NODES) {
    styles[selector] = await computed(
      mount.locator(selector).first(),
      properties,
    );
  }
  return styles;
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
  // The session refreshes the panel every frame, but unchanged rows stay the
  // same nodes, so a text selection survives and nothing is rebuilt.
  const row = await overlay
    .locator("[data-status-fields] dd")
    .first()
    .elementHandle();
  await expectWorldRunning(page);
  expect(await row?.evaluate((node) => node.isConnected)).toBe(true);
  expect((await getProbe(page)).mode).toBe("inFlight");

  await press(page, "Escape");
  await expect(overlay).toBeHidden();
  await expect(overlay.locator(".status-panel")).toHaveCount(0);
  await expectWorldRunning(page);
  expect(errors).toEqual([]);
});

test("F5 shows the legal status with its number and the combat rating of the save", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await continueDocked(
    page,
    dockedSaveAt("Lave", { legalStatus: 7, kills: 8 }),
  );

  await press(page, "F5");

  const docked = page.locator('#docked [data-station-panel="status"]');
  await expect(docked.locator('[data-status-page="1"]')).toBeVisible();
  const rows = await rowsOf(docked);
  expect(rows).toContainEqual(["Legal Status", "Offender (7)"]);
  expect(rows).toContainEqual(["Rating", "Mostly Harmless   (8)"]);
  expect(errors).toEqual([]);
});

test("the flight mount shows the docked F5: the same rows, buttons and styles, live and paged", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await continueDocked(
    page,
    dockedSaveAt("Lave", {
      equipment: ["EQ_CARGO_BAY"],
      cargo: [
        { key: "food", quantity: 2 },
        { key: "gold", quantity: 600 },
      ],
      legalStatus: 64,
      kills: 16,
    }),
  );

  const docked = page.locator('#docked [data-station-panel="status"]');
  await press(page, "F5");
  await expect(docked.locator('[data-status-page="1"]')).toBeVisible();
  const dockedRows = await rowsOf(docked);
  const dockedEquipment = await textsOf(docked, "[data-status-equipment] li");
  const dockedButtons = await pageButtonsOf(docked);
  const dockedStyles = await stylesOf(docked);
  const stationPadding = await computed(page.locator("#station-screen"), [
    "padding-left",
    "padding-top",
  ]);
  expect(dockedRows).toContainEqual(["Condition", "Docked"]);
  expect(dockedEquipment.length).toBeGreaterThan(0);
  expect(dockedButtons.map(([, pressed]) => pressed)).toEqual([
    "true",
    "false",
  ]);

  await press(page, "Escape");
  await launchToFlight(page);
  // The frame that shows the flight hint would show a status line too: the
  // status of the player's own save is no news.
  const hintFrame = await page.waitForFunction(
    () => {
      const text = (window.__wegolite?.hud.messageRows ?? []).join("\n");
      return text.includes("Arrows pitch") ? text : null;
    },
    undefined,
    { timeout: 30_000 },
  );
  expect(await hintFrame.jsonValue()).not.toContain("Legal status");
  await press(page, "F5");
  const flight = page.locator("#flight-status");
  await expect(flight).toBeVisible();

  // Only the condition differs: in flight it is the live alert.
  const flightRows = await rowsOf(flight);
  const withoutCondition = (rows: readonly (readonly [string, string])[]) =>
    rows.map(([label, value]) => [label, label === "Condition" ? "" : value]);
  expect(withoutCondition(flightRows)).toEqual(withoutCondition(dockedRows));
  expect(new Map(flightRows).get("Condition")).toMatch(/^(Green|Yellow|Red)$/);
  expect(await textsOf(flight, "[data-status-equipment] li")).toEqual(
    dockedEquipment,
  );
  expect(await pageButtonsOf(flight)).toEqual(dockedButtons);
  expect(await stylesOf(flight)).toEqual(dockedStyles);

  // An opaque layer above the scene, with the station screen's padding.
  expect(
    await computed(flight, [
      "position",
      "z-index",
      "background-color",
      "overflow-y",
      "padding-left",
      "padding-top",
    ]),
  ).toEqual({
    position: "absolute",
    "z-index": "10",
    "background-color": "rgb(0, 0, 0)",
    "overflow-y": "auto",
    ...stationPadding,
  });

  // F5 turns to the manifest and back. The gold beyond the safe is in a pod.
  const pageOne = flight.locator('[data-status-page="1"]');
  const pageTwo = flight.locator('[data-status-page="2"]');
  await press(page, "F5");
  await expect(pageTwo).toBeVisible();
  await expect(pageOne).toBeHidden();
  await expect(flight.locator("[data-manifest-rows] li")).toHaveText([
    "2 t × Food",
    "600 kg × Gold (1 TC)",
  ]);
  await expect(flight.locator('[data-field="manifest-cargo"]')).toHaveText(
    "Cargo 3 t (35 t)",
  );
  await press(page, "F5");
  await expect(pageOne).toBeVisible();

  // The page buttons click like the docked ones.
  const buttons = flight.locator(".station-subnav button");
  await buttons.nth(1).click();
  await expect(pageTwo).toBeVisible();
  await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(buttons.nth(0)).toHaveAttribute("aria-pressed", "false");

  // A real pointer press on a button moves no focus, so the keys keep working.
  const focused = await page.evaluateHandle(() => document.activeElement);
  await buttons.nth(0).hover();
  await page.mouse.down();
  expect(
    await page.evaluate((before) => document.activeElement === before, focused),
  ).toBe(true);
  await page.mouse.up();
  expect(
    await page.evaluate((before) => document.activeElement === before, focused),
  ).toBe(true);
  await expect(pageOne).toBeVisible();

  // F5 over the in-flight chart takes the chart's place, on page 1. The wait
  // for the chart keeps the two keys a frame apart.
  await press(page, "F6");
  await expect(page.locator("#chart")).toBeVisible();
  await expect(flight).toBeHidden();
  await press(page, "F5");
  await expect(flight).toBeVisible();
  await expect(page.locator("#chart")).toBeHidden();
  await expect(pageOne).toBeVisible();
  await expectWorldRunning(page);

  expect(errors).toEqual([]);
});

test("the page-button listeners end with the session (T-24-36)", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "the listeners are read through CDP, which only Chromium has",
  );
  await bootToHome(page);

  async function listenerCounts(): Promise<{
    click: number;
    mousedown: number;
  }> {
    const session = await page.context().newCDPSession(page);
    const { result } = await session.send("Runtime.evaluate", {
      expression: 'document.getElementById("flight-status")',
    });
    if (result.objectId === undefined) throw new Error("no #flight-status");
    const { listeners } = await session.send("DOMDebugger.getEventListeners", {
      objectId: result.objectId,
    });
    await session.detach();
    const count = (type: string): number =>
      listeners.filter((listener) => listener.type === type).length;
    return { click: count("click"), mousedown: count("mousedown") };
  }

  expect(await listenerCounts()).toEqual({ click: 1, mousedown: 1 });
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
  });
  expect(await listenerCounts()).toEqual({ click: 0, mousedown: 0 });
});
