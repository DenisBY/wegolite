// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docked economy loop in the browser (ECON-01, ECON-02, ECON-04, ECON-09).
 *
 * Evidence is the probe and `textContent`, never a captured image. The tracer buys
 * one tonne of Food through the footer confirmation, proves the autosave, and
 * reloads into the same hold; the expansion proves the persisted seed and the
 * synchronous same-frame context switch.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { formatDecicredits } from "../../src/sim/player/profile.js";
import { marketSeedForSystem } from "../../src/sim/economy/market.js";
import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  waitForReady,
} from "./helpers/probe.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

test.setTimeout(180_000);

/**
 * Start a fresh game from the actual initial focus, keyboard only.
 *
 * The plan requires the whole station loop to be operable without a pointer, so
 * even the title is started with Tab/Enter. `#title-confirm` appears only when
 * boot found a clearable save; the accept control is focused programmatically
 * and activated with Enter (never clicked).
 */
async function startFromKeyboard(page: Page, url = "/?test=1"): Promise<void> {
  await page.goto(url);
  await waitForReady(page);
  for (let presses = 0; presses < 12; presses += 1) {
    const active = await page.evaluate(() => document.activeElement?.id ?? "");
    if (active === "title-start") break;
    await page.keyboard.press("Tab");
  }
  await expect(page.locator("#title-start")).toBeFocused();
  await page.keyboard.press("Enter");
  const confirm = page.locator("#title-confirm");
  if (await confirm.isVisible()) {
    await page.locator("#title-confirm-accept").focus();
    await page.keyboard.press("Enter");
  }
  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    { timeout: 30_000 },
  );
}

async function bootToHome(page: Page): Promise<void> {
  await startFromKeyboard(page);
}

/** Continue a saved game from the title with Tab/Enter only. */
async function continueFromKeyboard(page: Page): Promise<void> {
  await waitForReady(page);
  for (let presses = 0; presses < 12; presses += 1) {
    const active = await page.evaluate(() => document.activeElement?.id ?? "");
    if (active === "title-continue") break;
    await page.keyboard.press("Tab");
  }
  await expect(page.locator("#title-continue")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    { timeout: 30_000 },
  );
}

async function waitForScreen(page: Page, screen: string): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__wegolite?.station?.screen === expected,
    screen,
    { timeout: 30_000 },
  );
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

test("buys one tonne of Food, autosaves and reloads into the same hold", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToHome(page);

  const initial = await getProbe(page);
  expect(initial.economy?.marketSeed).toBe(marketSeedForSystem("g0-s7"));
  expect(initial.economy?.market).toHaveLength(17);
  const food = initial.economy?.market.find((row) => row.key === "food");
  expect(food).toEqual({ key: "food", price: 38, stock: 16 });
  expect(initial.economy?.credits).toBe(1000);

  const navigationBefore = await page.evaluate(
    () => performance.getEntriesByType("navigation").length,
  );

  await page.keyboard.press("Digit8");
  await waitForScreen(page, "market");
  await expect(page.locator("#station-screen")).toHaveAttribute(
    "data-screen",
    "market",
  );
  const foodRow = page.locator('tr[data-key="food"]');
  await expect(foodRow).toContainText("Food");
  await expect(foodRow).toContainText("3.8 ₢");
  await expect(foodRow).toContainText("16");

  // A zero-stock row is dimmed by CSS, not merely by a model flag: deleting the
  // rule must fail this assertion.
  const computersRow = page.locator('tr[data-key="computers"]');
  await expect(computersRow).toHaveClass(/dimmed/);
  await expect(computersRow).toHaveCSS("opacity", "0.6");

  await page.keyboard.press("ArrowRight");
  const price = food?.price ?? 38;
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    `Buy 1 t Food for ${formatDecicredits(price)}? [Y/N]`,
  );

  // The Digit8 path never navigates or reloads the page.
  expect(
    await page.evaluate(
      () => performance.getEntriesByType("navigation").length,
    ),
  ).toBe(navigationBefore);

  await page.keyboard.press("KeyY");
  await expect
    .poll(async () => (await getProbe(page)).economy?.cargo?.food)
    .toBe(1);
  const afterTrade = await getProbe(page);
  expect(afterTrade.economy?.credits).toBe(1000 - price);
  // Oolite's market-cash-and-load line (quick task 261118-cyo).
  await expect(page.locator('[data-field="market-cash-load"]')).toHaveText(
    `Cash: ${formatDecicredits(1000 - price)}. Load 1 of 20 t.`,
  );

  await page.waitForFunction(
    () => (window.__wegolite?.save?.committed ?? 0) >= 1,
    undefined,
    { timeout: 30_000 },
  );

  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await continueFromKeyboard(page);

  await page.keyboard.press("Digit8");
  await waitForScreen(page, "market");
  const restored = await getProbe(page);
  expect(restored.economy?.cargo?.food).toBe(1);
  expect(restored.economy?.credits).toBe(1000 - price);
  expect(
    restored.economy?.market.find((row) => row.key === "food")?.price,
  ).toBe(price);

  expect(errors).toEqual([]);
});

test("F8 column headings sort the market and the keys follow the sorted order", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToHome(page);
  const probe = await getProbe(page);
  const goods = probe.economy?.market ?? [];
  expect(goods).toHaveLength(17);
  const catalogueOrder = goods.map((good) => good.key);
  // Oolite's price comparator, ascending; ties keep the catalogue order.
  const byPrice = goods
    .map((good, index) => ({ ...good, index }))
    .sort(
      (left, right) => left.price - right.price || left.index - right.index,
    );
  const ascending = byPrice.map((good) => good.key);
  const descending = goods
    .map((good, index) => ({ ...good, index }))
    .sort((left, right) => right.price - left.price || left.index - right.index)
    .map((good) => good.key);

  await page.keyboard.press("Digit8");
  await waitForScreen(page, "market");
  const rowKeys = () =>
    page
      .locator("[data-market-rows] tr")
      .evaluateAll((rows) =>
        rows.map((row) => (row as HTMLElement).dataset.key ?? ""),
      );
  const price = page.locator('th[data-column="price"]');
  expect(await rowKeys()).toEqual(catalogueOrder);
  await expect(price).toHaveAttribute("aria-sort", "none");

  await price.click();
  await expect.poll(rowKeys).toEqual(ascending);
  await expect(price).toHaveText("Price ▲");
  await expect(price).toHaveAttribute("aria-sort", "ascending");

  await price.click();
  await expect.poll(rowKeys).toEqual(descending);
  await expect(price).toHaveText("Price ▼");
  await expect(price).toHaveAttribute("aria-sort", "descending");

  await price.click();
  await expect.poll(rowKeys).toEqual(catalogueOrder);
  await expect(price).toHaveText("Price");
  await expect(price).toHaveAttribute("aria-sort", "none");

  // With Price ascending, Down moves to the next selectable row in that order.
  await price.click();
  await expect.poll(rowKeys).toEqual(ascending);
  const selectable = byPrice
    .filter((good) => good.stock > 0)
    .map((good) => good.key);
  const before = (await getProbe(page)).station?.selectedKey ?? "";
  const at = selectable.indexOf(before);
  expect(at).toBeGreaterThanOrEqual(0);
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(async () => (await getProbe(page)).station?.selectedKey)
    .toBe(selectable[(at + 1) % selectable.length]);

  expect(errors).toEqual([]);
});

test("F8 and F5 fit at 1280x720 without scrolling", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await bootToHome(page);

  const screen = page.locator("#station-screen");
  /** The element lies inside #station-screen and the screen does not scroll. */
  async function expectInside(selector: string): Promise<void> {
    const box = await page.locator(selector).boundingBox();
    const frame = await screen.boundingBox();
    expect(box, selector).not.toBeNull();
    expect(frame).not.toBeNull();
    if (box === null || frame === null) return;
    expect(box.y, selector).toBeGreaterThanOrEqual(frame.y);
    expect(box.y + box.height, selector).toBeLessThanOrEqual(
      frame.y + frame.height,
    );
    const scroll = await screen.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(scroll.scrollHeight, selector).toBeLessThanOrEqual(
      scroll.clientHeight,
    );
  }

  await page.keyboard.press("Digit8");
  await waitForScreen(page, "market");
  await expect(page.locator("[data-market-rows] tr")).toHaveCount(17);
  await expectInside("[data-market-rows] tr:last-child");
  await expectInside('[data-field="market-cash-load"]');
  await expectInside('[data-field="market-comment"]');
  // Restricted says what is forbidden; hover gives the rule and penalty (E-190).
  const slavesLegal = page.locator(
    '[data-market-rows] tr[data-key="slaves"] td:last-child',
  );
  await expect(slavesLegal).toHaveText("No export");
  await expect(slavesLegal).toHaveAttribute(
    "title",
    /^Legal to import, illegal to export\. Launching from the main station/,
  );
  await expect(page.locator('th[data-column="legal"]')).toHaveText(
    "Restricted",
  );
  await expect(page.locator('[data-field="market-cash-load"]')).toHaveText(
    "Cash: 100.0 ₢. Load 0 of 20 t.",
  );

  await page.keyboard.press("Digit5");
  await waitForScreen(page, "status");
  await expect(
    page.locator('[data-field="status-equipment-heading"]'),
  ).toBeVisible();
  await expectInside("[data-status-equipment] li:last-child");

  expect(errors).toEqual([]);
});

test("launch and redock reuse the persisted seed, prices and stock", async ({
  page,
}) => {
  // The old 150 s non-launch budget plus the first-launch wait (quick
  // 261120-ryc).
  test.setTimeout(150_000 + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await bootToHome(page);

  const before = await getProbe(page);
  const seed = before.economy?.marketSeed;
  const rows = before.economy?.market ?? [];
  expect(seed).toBe(marketSeedForSystem("g0-s7"));
  expect(rows).toHaveLength(17);

  await page.keyboard.press("Digit1");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );

  const granted = await page.evaluate(() => {
    const hook = window.__wegolite?.test;
    if (hook === undefined) throw new Error("the ?test=1 hook is missing");
    return hook.grantEquipment("EQ_DOCK_COMP");
  });
  expect(granted).toBe(true);
  await page.waitForFunction(
    () => window.__wegolite?.test?.tainted === true,
    undefined,
    { timeout: 10_000 },
  );

  await page.keyboard.down("Shift");
  await page.keyboard.press("KeyC");
  await page.keyboard.up("Shift");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    { timeout: 30_000 },
  );

  const after = await getProbe(page);
  expect(after.dock?.lastClockDelta).toBe(1200);
  expect(after.economy?.marketSeed).toBe(seed);
  expect(after.economy?.market.map((row) => row.price)).toEqual(
    rows.map((row) => row.price),
  );
  // A `docked` event never regenerates the in-memory market.
  expect(after.economy?.market.map((row) => row.stock)).toEqual(
    rows.map((row) => row.stock),
  );
  // The station probe carries every field this plan asserts; an accidental
  // extra field would show up here.
  expect(Object.keys(after.economy ?? {}).sort()).toEqual([
    "capacityPods",
    "cargo",
    "credits",
    "damagedEquipment",
    "fuel",
    "holdPods",
    "lastTrade",
    "market",
    "marketSeed",
    "marketSystemId",
    "missiles",
    "passengerBerths",
    "pods",
  ]);

  expect(errors).toEqual([]);
});

test("dispatches Digit8 and the next key in one frame against the new context", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToHome(page);

  await page.evaluate(() => {
    const fire = (code: string): void => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }),
      );
    };
    fire("Digit8");
    fire("ArrowRight");
  });
  await waitForScreen(page, "market");
  await expect(
    page.locator('#docked [data-footer-role="status"]'),
  ).toContainText("Buy 1 t Food");

  await page.evaluate(() => {
    const fire = (code: string): void => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }),
      );
    };
    fire("Digit8");
    fire("Escape");
  });
  await waitForScreen(page, "home");

  expect(errors).toEqual([]);
});

test("F1/F3/F4/F5/F7/F8 cancel their browser defaults with a capture negative control", async ({
  page,
}) => {
  await bootToHome(page);
  // Pause first: a synthetic key must not open a screen or mutate anything.
  await page.keyboard.press("KeyP");
  await page.waitForFunction(
    () => window.__wegolite?.paused === true,
    undefined,
    { timeout: 10_000 },
  );

  type PreventedRecord = {
    plain: Record<string, boolean>;
    capturing: Record<string, boolean>;
    chord: Record<string, boolean>;
  };
  type FKeyWindow = Window & { __fkeyPrevented?: PreventedRecord };

  await page.evaluate(() => {
    const target = window as FKeyWindow;
    target.__fkeyPrevented = { plain: {}, capturing: {}, chord: {} };
    window.addEventListener("keydown", (event) => {
      const record = target.__fkeyPrevented;
      if (record === undefined) return;
      const bucket = event.ctrlKey
        ? record.chord
        : document.body.dataset.capture !== undefined
          ? record.capturing
          : record.plain;
      bucket[event.code] = event.defaultPrevented;
    });
  });

  // The assertion proves the page cancels the synthetic event. It does not
  // prove any real browser help-page behaviour for F1 or F4: that is untested.
  const codes = ["F1", "F3", "F4", "F5", "F7", "F8"];

  const plain = await page.evaluate((expectedCodes: string[]) => {
    for (const code of expectedCodes) {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          code,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    return { ...((window as FKeyWindow).__fkeyPrevented?.plain ?? {}) };
  }, codes);
  for (const code of codes) expect(plain[code]).toBe(true);

  // The negative control: while the Controls panel is capturing a rebind, the
  // same key must NOT be prevented. If the capture listener is deleted or made
  // unconditional, one of these two halves fails.
  await page.evaluate(() => {
    document.body.dataset.capture = "1";
  });
  const capturing = await page.evaluate((expectedCodes: string[]) => {
    for (const code of expectedCodes) {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          code,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
    return { ...((window as FKeyWindow).__fkeyPrevented?.capturing ?? {}) };
  }, codes);
  for (const code of codes) expect(capturing[code]).toBe(false);
  await page.evaluate(() => {
    delete document.body.dataset.capture;
  });

  // A browser chord (Ctrl+F5, a hard reload) is never blocked.
  const chord = await page.evaluate(() => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        code: "F5",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    return { ...((window as FKeyWindow).__fkeyPrevented?.chord ?? {}) };
  });
  expect(chord.F5).toBe(false);

  // No synthetic key reached an action while paused.
  const probe = await getProbe(page);
  expect(probe.paused).toBe(true);
  expect(probe.station?.screen).toBe("home");
});

test("F3 is a two-pane keyboard outfitting screen with a guarded two-state confirm", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await startFromKeyboard(page);

  const before = await getProbe(page);
  const committedBefore = before.save?.committed ?? 0;
  expect(before.economy?.credits).toBe(1000);
  expect(before.economy?.missiles).toBe(3);

  await page.keyboard.press("Digit3");
  await waitForScreen(page, "outfitting");
  await expect(page.locator("#station-screen")).toHaveAttribute(
    "data-screen",
    "outfitting",
  );

  // Opening a screen writes nothing: the probe's commit counter is unchanged.
  expect((await getProbe(page)).save?.committed).toBe(committedBefore);

  const row = (key: string) => page.locator(`[data-equipment-key="${key}"]`);

  // There is no Fuel row at a full tank.
  await expect(row("EQ_FUEL")).toHaveCount(0);

  // An item the commander cannot afford stays listed, dimmed, with its reason.
  await expect(row("EQ_CARGO_BAY")).toContainText("Large Cargo Bay");
  await expect(row("EQ_CARGO_BAY")).toContainText("Not enough credits");
  await expect(row("EQ_CARGO_BAY")).toHaveClass(/dimmed/);
  await expect(row("EQ_CARGO_BAY")).toHaveCSS("opacity", "0.6");

  // As in Oolite's equipmentAllowed, nothing above Lave's raw tech level 4 is
  // listed: Cargo Bay, Missile, Remove Missile, Heat Shielding, Remove Laser,
  // Pulse and Beam.
  for (const hidden of [
    "EQ_DOCK_COMP",
    "EQ_GAL_DRIVE",
    "EQ_ADVANCED_COMPASS",
    "EQ_ADVANCED_NAVIGATIONAL_ARRAY",
    "EQ_PASSENGER_BERTH",
    "EQ_WEAPON_MINING_LASER",
    "EQ_WEAPON_MILITARY_LASER",
  ]) {
    await expect(row(hidden)).toHaveCount(0);
  }
  await expect(
    page.locator("[data-outfitting-rows] [data-equipment-key]"),
  ).toHaveCount(7);
  await expect(page.locator('[data-field="outfitting-empty"]')).toBeHidden();

  // External Heat Shielding (Phase 30, CBT-13) is on sale at Lave, raw tech
  // level 4, below the two removal rows and above Remove Laser.
  await expect(row("EQ_HEAT_SHIELD")).toContainText("External Heat Shielding");
  await expect(row("EQ_HEAT_SHIELD")).toContainText("Not enough credits");
  await expect(row("EQ_HEAT_SHIELD")).toHaveClass(/dimmed/);

  // Three missiles on four pylons, as in Oolite: the fourth can be bought.
  await expect(row("EQ_MISSILE")).toContainText("Missile (3/4)");
  await expect(row("EQ_MISSILE")).not.toContainText("Pylons full");

  await expect(row("EQ_MISSILE_REMOVAL")).toContainText(
    "Remove Missile — 20 ₢",
  );
  await expect(row("EQ_MISSILE_REMOVAL")).not.toHaveClass(/dimmed/);

  // The first row is selected: Large Cargo Bay, with its disabled reason.
  // KeyY on the unaffordable row must not open a prompt, reach applyFit, or
  // write a save.
  await expect(row("EQ_CARGO_BAY")).toHaveClass(/selected/);
  await page.keyboard.press("KeyY");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "Not enough credits",
  );
  await expect(
    page.locator('#docked [data-footer-role="status"]'),
  ).toHaveAttribute("data-status-tone", "notice");
  let probe = await getProbe(page);
  expect(probe.economy?.credits).toBe(1000);
  expect(probe.save?.committed).toBe(committedBefore);

  // Two downs reach the Remove Missile row (Cargo Bay, Missile, Remove Missile).
  for (let presses = 0; presses < 2; presses += 1) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(row("EQ_MISSILE_REMOVAL")).toHaveClass(/selected/);
  await expect(
    page.locator('[data-field="outfitting-description"]'),
  ).toContainText("full catalogue value");
  await expect(page.locator('[data-field="outfitting-price"]')).toHaveText(
    "20 ₢",
  );

  // First Y opens the prompt; the second commits.
  await page.keyboard.press("KeyY");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "Buy Remove Missile for 20.0 ₢? [Y/N]",
  );
  await expect(row("EQ_MISSILE_REMOVAL")).toHaveClass(/selected/);

  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    () => window.__wegolite?.economy?.credits === 1700,
    undefined,
    { timeout: 30_000 },
  );
  probe = await getProbe(page);
  // 1000 - 200 fee + 3 x 300 trade-in = 1700 dc.
  expect(probe.economy?.credits).toBe(1700);
  expect(probe.economy?.missiles).toBe(0);
  await expect(row("EQ_MISSILE_REMOVAL")).toHaveCount(0);
  await expect(
    page.locator('[data-field="outfitting-description"]'),
  ).not.toContainText("full catalogue value");

  // Exactly one write for the accepted removal.
  await page.waitForFunction(
    (expected) => (window.__wegolite?.save?.committed ?? 0) === expected,
    committedBefore + 1,
    { timeout: 30_000 },
  );
  probe = await getProbe(page);
  expect(probe.save?.committed).toBe(committedBefore + 1);

  // The removal hides its own row, so the cursor clamps by position onto the
  // row now in its place, External Heat Shielding. Two ups reach the Large Cargo Bay
  // (Missile (0/4) is affordable at 1700 dc; the 4000 dc Cargo Bay is not), so
  // a third Y is a no-op: no prompt, no credits, no save. The key is applied on
  // a later loop frame, so let two pass before reading: an immediate read would
  // see the footer as it was before the press. The row is disabled, so the
  // status line shows its reason and never a [Y/N] prompt.
  await expect(row("EQ_HEAT_SHIELD")).toHaveClass(/selected/);
  await expect(page.locator('[data-field="outfitting-price"]')).toHaveText(
    "1500.0 ₢",
  );
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(row("EQ_CARGO_BAY")).toHaveClass(/selected/);
  const framesAtPress = (await getProbe(page)).frames;
  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    (since) => (window.__wegolite?.frames ?? 0) >= since + 2,
    framesAtPress,
    { timeout: 10_000 },
  );
  await expect(
    page.locator('#docked [data-footer-role="status"]'),
  ).not.toContainText("[Y/N]");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "Not enough credits",
  );
  await expect(
    page.locator('#docked [data-footer-role="status"]'),
  ).toHaveAttribute("data-status-tone", "notice");
  probe = await getProbe(page);
  expect(probe.station?.pending).toBeNull();
  expect(probe.economy?.credits).toBe(1700);
  expect(probe.economy?.missiles).toBe(0);
  expect(probe.save?.committed).toBe(committedBefore + 1);

  expect(errors).toEqual([]);
});

test("F3 at Diso (raw tech level 7) offers Fuel Scoops right after the Large Cargo Bay", async ({
  page,
}) => {
  const errors = collectErrors(page);
  // A fresh commander docked at Diso; Lave (raw 4) is below Fuel Scoops'
  // tech level 5, so the Lave F3 test above lists no such row.
  await page.goto("/?test=1");
  await waitForReady(page);
  await writeRaw(page, dockedSaveAt("Diso"));
  await page.reload();
  await continueFromKeyboard(page);

  await page.keyboard.press("Digit3");
  await waitForScreen(page, "outfitting");

  const rows = page.locator("[data-outfitting-rows] [data-equipment-key]");
  const keys = await rows.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-equipment-key")),
  );
  expect(keys.indexOf("EQ_FUEL_SCOOPS")).toBe(keys.indexOf("EQ_CARGO_BAY") + 1);

  // Oolite's price, 5,250 decicredits, in the Large Cargo Bay row's format,
  // and the starting 100 credits do not cover it.
  const scoops = page.locator(
    '[data-outfitting-rows] [data-equipment-key="EQ_FUEL_SCOOPS"]',
  );
  await expect(scoops).toContainText("Fuel Scoops");
  await expect(scoops).toContainText(formatDecicredits(5_250));
  await expect(scoops).toContainText("525.0");
  await expect(scoops).toContainText("Not enough credits");
  await expect(scoops).toHaveClass(/dimmed/);

  expect(errors).toEqual([]);
});

test("F5 pages and direct section switching stay keyboard-only", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToHome(page);
  const before = await getProbe(page);
  const committedBefore = before.save?.committed ?? 0;

  await page.keyboard.press("Digit5");
  await waitForScreen(page, "status");
  await expect(page.locator("#station-screen")).toHaveAttribute(
    "data-screen",
    "status",
  );
  await expect(page.locator('[data-field="status-page"]')).toHaveText(
    "Page 1/2",
  );

  const statusFields = page.locator("[data-status-fields]");
  for (const text of [
    "Commander",
    "Jameson",
    "Ship",
    "Cobra Mark III",
    "Present System",
    "Lave",
    "Hyperspace System",
    // A new commander targets the start system, as Oolite's standard
    // scenario does (target_system_name Lave).
    "Lave",
    "Condition",
    "Docked",
    "Fuel",
    "7.0 Light Years",
    "Cash",
    "100.0 ₢",
    "Legal Status",
    "Clean",
    "Rating",
    // toContainText collapses whitespace: "Harmless   (0)" on the page.
    "Harmless (0)",
  ]) {
    await expect(statusFields).toContainText(text);
  }
  // The Hyperspace System value itself, not the Present System's "Lave".
  await expect(
    statusFields.locator('dt:text-is("Hyperspace System") + dd'),
  ).toHaveText("Lave");
  await expect(page.locator("[data-status-equipment]")).toContainText(
    "Missile ×3",
  );
  await expect(page.locator('[data-status-page="2"]')).toBeHidden();

  // Tab is page-next and is consumed: focus stays inside the station section.
  await page.keyboard.press("Tab");
  await page.waitForFunction(
    () => window.__wegolite?.station?.page === 2,
    undefined,
    { timeout: 10_000 },
  );
  await expect(page.locator('[data-field="status-page"]')).toHaveText(
    "Page 2/2",
  );
  await expect(page.locator('[data-status-page="2"]')).toBeVisible();
  // Oolite's manifest lines (quick task 261118-cyo): the cargo and cabin
  // lines, no goods and "No cargo carried." for a new commander.
  await expect(page.locator('[data-field="manifest-cargo"]')).toHaveText(
    "Cargo 0 t (20 t)",
  );
  await expect(page.locator('[data-field="manifest-cabins"]')).toHaveText(
    "Passenger Cabins 0 / 0",
  );
  await expect(page.locator("[data-manifest-rows] li")).toHaveCount(0);
  await expect(page.locator('[data-field="manifest-empty"]')).toHaveText(
    "No cargo carried.",
  );
  expect(
    await page.evaluate(
      () =>
        document
          .getElementById("station-screen")
          ?.contains(document.activeElement) ?? false,
    ),
  ).toBe(true);

  // PageUp returns to page 1; paging never mutates the profile or the save.
  await page.keyboard.press("PageUp");
  await page.waitForFunction(
    () => window.__wegolite?.station?.page === 1,
    undefined,
    { timeout: 10_000 },
  );
  await expect(page.locator('[data-field="status-page"]')).toHaveText(
    "Page 1/2",
  );
  let probe = await getProbe(page);
  expect(probe.economy?.credits).toBe(before.economy?.credits);
  expect(probe.economy?.cargo).toEqual(before.economy?.cargo);
  expect(probe.save?.committed).toBe(committedBefore);

  // KeyP pauses without leaving the section; KeyP resumes it.
  await page.keyboard.press("KeyP");
  await page.waitForFunction(() => window.__wegolite?.paused === true);
  probe = await getProbe(page);
  expect(probe.station?.screen).toBe("status");
  await page.keyboard.press("KeyP");
  await page.waitForFunction(() => window.__wegolite?.paused === false);
  expect((await getProbe(page)).station?.screen).toBe("status");

  // Digit1 is inert inside a section (it launches only from home).
  await page.keyboard.press("Digit1");
  await page.waitForTimeout(300);
  probe = await getProbe(page);
  expect(probe.mode).toBe("docked");
  expect(probe.station?.screen).toBe("status");

  // Direct switching between sections and Esc back to home, never pause.
  await page.keyboard.press("Digit3");
  await waitForScreen(page, "outfitting");
  await page.keyboard.press("Digit8");
  await waitForScreen(page, "market");
  await page.keyboard.press("Escape");
  await waitForScreen(page, "home");
  probe = await getProbe(page);
  expect(probe.paused).toBe(false);
  expect(probe.mode).toBe("docked");

  // One document footer, and the station footer never overlaps it.
  await expect(page.locator("footer")).toHaveCount(1);
  const footerBox = await page.locator("body > footer").boundingBox();
  const stationBox = await page
    .locator("#docked .station-footer")
    .boundingBox();
  expect(footerBox).not.toBeNull();
  expect(stationBox).not.toBeNull();
  if (footerBox !== null && stationBox !== null) {
    const overlaps =
      stationBox.y < footerBox.y + footerBox.height &&
      footerBox.y < stationBox.y + stationBox.height;
    expect(overlaps).toBe(false);
  }

  // The tab strip sits fully above the scrolling section and inside the
  // viewport, so it never covers a station row or the fixed footer.
  const navBox = await page.locator("#docked .station-nav").boundingBox();
  const sectionBox = await page.locator("#station-screen").boundingBox();
  expect(navBox).not.toBeNull();
  expect(sectionBox).not.toBeNull();
  if (navBox !== null && sectionBox !== null) {
    expect(navBox.y).toBeGreaterThanOrEqual(0);
    expect(navBox.y + navBox.height).toBeLessThanOrEqual(sectionBox.y + 1);
    expect(navBox.x).toBeGreaterThanOrEqual(0);
    expect(navBox.x + navBox.width).toBeLessThanOrEqual(1280);
  }

  expect(errors).toEqual([]);
});

test("real F3/F5/F8 presses never reload the page", async ({ page }) => {
  const errors = collectErrors(page);
  await bootToHome(page);

  type SentinelWindow = Window & { __stationSentinel?: string };
  await page.evaluate(() => {
    (window as SentinelWindow).__stationSentinel = "before";
  });

  const steps: [string, string][] = [
    ["F5", "status"],
    ["F3", "outfitting"],
    ["F8", "market"],
  ];
  for (const [key, screen] of steps) {
    await page.keyboard.press(key);
    await waitForScreen(page, screen);
    expect(
      await page.evaluate(
        () => (window as SentinelWindow).__stationSentinel ?? "",
      ),
    ).toBe("before");
  }

  // Secondary signals only: the capture `preventDefault` proof above is primary.
  expect(
    await page.evaluate(
      () => performance.getEntriesByType("navigation").length,
    ),
  ).toBe(1);
  expect(errors).toEqual([]);
});

test("F8 opens no station screen in flight; F3 selects a view", async ({
  page,
}) => {
  // The old 150 s non-launch budget plus the first-launch wait (quick
  // 261120-ryc).
  test.setTimeout(150_000 + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await bootToHome(page);
  const before = await getProbe(page);

  await page.keyboard.press("Digit1");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );

  // The status key is not pressed here: in flight it opens the status overlay,
  // which flight-status.spec.ts covers (Phase 24, D-07).
  await page.keyboard.press("F8");
  // F3 is the port view in flight, so the view's change also proves that the
  // F8 pressed before it was handled.
  await page.keyboard.press("F3");
  await page.waitForFunction(() => window.__wegolite?.combat?.view === "port");

  const after = await getProbe(page);
  expect(after.mode).toBe("inFlight");
  expect(after.station?.screen).toBe("home");
  expect(after.economy?.cargo).toEqual(before.economy?.cargo);
  expect(errors).toEqual([]);
});

test("the whole station computer is keyboard-only, and every accepted action writes once", async ({
  page,
}) => {
  // The old 180 s file budget minus two 60 s launch waits plus two launch waits
  // (quick 261121-bjl).
  test.setTimeout(60_000 + 2 * FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await bootToHome(page);

  const start = await getProbe(page);
  expect(start.save?.committed).toBe(0);
  expect(start.economy?.credits).toBe(1000);
  expect(start.economy?.cargo).toEqual({});

  // F8: buy two tonnes of Food, then sell one back at the same unit price.
  await page.keyboard.press("Digit8");
  await waitForScreen(page, "market");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "Buy 2 t Food for 7.6 ₢? [Y/N]",
  );
  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    () =>
      (window.__wegolite?.economy?.cargo?.food ?? 0) === 2 &&
      (window.__wegolite?.save?.committed ?? 0) === 1,
    undefined,
    { timeout: 30_000 },
  );

  await page.keyboard.press("ArrowLeft");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "Sell 1 t Food for 3.8 ₢? [Y/N]",
  );
  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    () =>
      (window.__wegolite?.economy?.cargo?.food ?? 0) === 1 &&
      (window.__wegolite?.save?.committed ?? 0) === 2,
    undefined,
    { timeout: 30_000 },
  );
  const afterSell = await getProbe(page);
  expect(afterSell.economy?.credits).toBe(962);

  // Digit1 is inert while a section is open, even the market.
  await page.keyboard.press("Digit1");
  await page.waitForTimeout(300);
  const stillDocked = await getProbe(page);
  expect(stillDocked.mode).toBe("docked");
  expect(stillDocked.station?.screen).toBe("market");
  expect(stillDocked.save?.committed).toBe(2);

  // F3: one Y opens the prompt, one applies the removal, a third is inert.
  await page.keyboard.press("Digit3");
  await waitForScreen(page, "outfitting");
  // Lave lists Cargo Bay, Missile, then Remove Missile: two downs.
  for (let presses = 0; presses < 2; presses += 1) {
    await page.keyboard.press("ArrowDown");
  }
  await expect(
    page.locator('[data-equipment-key="EQ_MISSILE_REMOVAL"]'),
  ).toHaveClass(/selected/);
  await page.keyboard.press("KeyY");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "Buy Remove Missile for 20.0 ₢? [Y/N]",
  );
  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    () =>
      (window.__wegolite?.economy?.missiles ?? 3) === 0 &&
      (window.__wegolite?.save?.committed ?? 0) === 3,
    undefined,
    { timeout: 30_000 },
  );
  const afterRemoval = await getProbe(page);
  expect(afterRemoval.economy?.credits).toBe(1662);
  expect(afterRemoval.economy?.missiles).toBe(0);

  // The removal hides its row, so the cursor clamps onto Heat Shielding. Two ups
  // reach the Large Cargo Bay, which 1662 dc cannot pay for (4000 dc).
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator('[data-equipment-key="EQ_CARGO_BAY"]')).toHaveClass(
    /selected/,
  );
  await page.keyboard.press("KeyY");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "Not enough credits",
  );
  await expect(
    page.locator('#docked [data-footer-role="status"]'),
  ).toHaveAttribute("data-status-tone", "notice");
  const afterThirdY = await getProbe(page);
  expect(afterThirdY.economy?.credits).toBe(1662);
  expect(afterThirdY.save?.committed).toBe(3);

  // F5 pages, Escape returns home without pausing.
  await page.keyboard.press("Digit5");
  await waitForScreen(page, "status");
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => window.__wegolite?.station?.page === 2);
  await page.keyboard.press("PageUp");
  await page.waitForFunction(() => window.__wegolite?.station?.page === 1);

  await page.keyboard.press("Escape");
  await waitForScreen(page, "home");
  expect((await getProbe(page)).paused).toBe(false);

  // Pause: station keys are inert, Tab stays inside #pause, Enter resumes.
  await page.keyboard.press("KeyP");
  await page.waitForFunction(() => window.__wegolite?.paused === true);
  const pausedSnapshot = await getProbe(page);
  await expect(page.locator('[data-pause-action="resume"]')).toBeFocused();

  await page.keyboard.press("Digit8");
  await page.keyboard.press("KeyY");
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  const stillPaused = await getProbe(page);
  expect(stillPaused.paused).toBe(true);
  expect(stillPaused.station?.screen).toBe("home");
  expect(stillPaused.economy?.credits).toBe(pausedSnapshot.economy?.credits);
  expect(stillPaused.economy?.cargo).toEqual(pausedSnapshot.economy?.cargo);
  expect(stillPaused.save?.committed).toBe(pausedSnapshot.save?.committed);

  // Tab moves focus inside the overlay; Shift+Tab returns to Resume; Enter
  // activates the focused control and must not open a station panel.
  await page.keyboard.press("Tab");
  const focusInsidePause = await page.evaluate(() => {
    const pause = document.getElementById("pause");
    return pause !== null && pause.contains(document.activeElement);
  });
  expect(focusInsidePause).toBe(true);
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator('[data-pause-action="resume"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__wegolite?.paused === false);
  await waitForScreen(page, "home");
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    "",
  );
  expect((await getProbe(page)).save?.committed).toBe(3);

  // KeyP is also a clean resume with no replayed action.
  await page.keyboard.press("KeyP");
  await page.waitForFunction(() => window.__wegolite?.paused === true);
  await page.keyboard.press("KeyP");
  await page.waitForFunction(() => window.__wegolite?.paused === false);
  expect((await getProbe(page)).station?.screen).toBe("home");

  // Capture the pre-reload market and the launch write.
  const beforeLaunch = await getProbe(page);
  expect(beforeLaunch.economy?.market).toHaveLength(17);
  const seedBefore = beforeLaunch.economy?.marketSeed;
  const pricesBefore =
    beforeLaunch.economy?.market.map((row) => row.price) ?? [];
  const foodStockBefore = beforeLaunch.economy?.market.find(
    (row) => row.key === "food",
  )?.stock;
  expect(foodStockBefore).toBe(15);
  const committedBeforeLaunch = beforeLaunch.save?.committed ?? 0;

  // Digit1 launches only from home.
  await page.keyboard.press("Digit1");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
  await page.waitForFunction(
    (expected) => (window.__wegolite?.save?.committed ?? 0) === expected,
    committedBeforeLaunch + 1,
    { timeout: 60_000 },
  );

  // Reload: credits, hold and every price come back from the persisted seed.
  await page.reload();
  await waitForReady(page);
  await continueFromKeyboard(page);
  await page.keyboard.press("Digit8");
  await waitForScreen(page, "market");

  const reloaded = await getProbe(page);
  expect(reloaded.economy?.cargo?.food).toBe(1);
  expect(reloaded.economy?.credits).toBe(1662);
  expect(reloaded.economy?.marketSeed).toBe(seedBefore);
  expect(reloaded.economy?.market.map((row) => row.price)).toEqual(
    pricesBefore,
  );
  // The v2 restore prefers the persisted market snapshot, so the buy and sell
  // are visible after reload: 15 t, not the seed's fresh Lave stock of 16 t.
  expect(
    reloaded.economy?.market.find((row) => row.key === "food")?.stock,
  ).toBe(15);

  // Redock: a `docked` event reuses the in-memory market, so the restored
  // stock (15 t) survives the round trip too.
  await page.keyboard.press("Escape");
  await waitForScreen(page, "home");
  await page.keyboard.press("Digit1");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "inFlight",
    undefined,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
  const granted = await page.evaluate(() => {
    const hook = window.__wegolite?.test;
    if (hook === undefined) throw new Error("the ?test=1 hook is missing");
    return hook.grantEquipment("EQ_DOCK_COMP");
  });
  expect(granted).toBe(true);
  await page.waitForFunction(
    () => window.__wegolite?.test?.tainted === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.keyboard.down("Shift");
  await page.keyboard.press("KeyC");
  await page.keyboard.up("Shift");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    { timeout: 60_000 },
  );

  const redocked = await getProbe(page);
  expect(redocked.economy?.marketSeed).toBe(seedBefore);
  expect(redocked.economy?.market.map((row) => row.price)).toEqual(
    pricesBefore,
  );
  expect(
    redocked.economy?.market.find((row) => row.key === "food")?.stock,
  ).toBe(15);
  expect(redocked.economy?.cargo?.food).toBe(1);
  // There is no arrival counter, and no price was claimed to change.
  expect(Object.keys(redocked.economy ?? {})).not.toContain("arrival");
  expect(errors).toEqual([]);
});

test("the New-game confirmation is operable from the keyboard", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await bootToHome(page);

  // Commit a save, then boot again so New game must confirm.
  await page.keyboard.press("Digit1");
  await page.waitForFunction(
    (expected) => (window.__wegolite?.save?.committed ?? 0) >= expected,
    1,
    { timeout: 60_000 },
  );
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();

  for (let presses = 0; presses < 12; presses += 1) {
    const active = await page.evaluate(() => document.activeElement?.id ?? "");
    if (active === "title-start") break;
    await page.keyboard.press("Tab");
  }
  await expect(page.locator("#title-start")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#title-confirm")).toBeVisible();

  await page.locator("#title-confirm-accept").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForFunction(
    () => window.__wegolite?.save?.status === "absent",
    undefined,
    { timeout: 30_000 },
  );
  expect(errors).toEqual([]);
});
