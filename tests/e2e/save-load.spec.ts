// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The F2 Save/Load browser proof (SAVE-01, SAVE-04, SAVE-05).
 *
 * Every case boots the real app in a fresh Playwright context and waits on
 * `window.__wegolite`; no assertion reads a pixel. The screen is docked-only,
 * so the flight case launches first. IndexedDB is the only durable surface and
 * the isolation cases compare raw bytes across a failed load.
 *
 * Headless Chromium runs on SwiftShader, so every wait is a correctness wait on
 * the simulation probe with a generous bound.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  FIRST_LAUNCH_WAIT_MS,
  getProbe,
  START_WAIT_MS,
  waitForReady,
} from "./helpers/probe.js";
import {
  AUTOSAVE_KEY,
  SAVE_DB,
  SAVE_STORE,
  readRaw,
  writeRaw,
} from "./helpers/save-store.js";
import { dockedSaveAt } from "./helpers/save-fixtures.js";
import { SAVE_VERSION } from "../../src/persistence/save.js";
import { CORRUPT_SAVE_KEY } from "../../src/persistence/store.js";
import { formatClock } from "../../src/render/hud/format.js";
import {
  add,
  axisAngle,
  mul,
  normalize,
  normalizeVec,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";

test.setTimeout(360_000);

/** The authored Coriolis dock subentity offset and the Cobra's nose Z. */
const DOCK_OFFSET = 500.2561;
const COBRA_NOSE_Z = -43.4655;

/**
 * Place the ship at the dock mouth through the `?test=1` pose seam. This is the
 * same independent dock frame docking.spec and autosave.spec use, inlined here
 * rather than shared through a helper file.
 */
async function dockAtMouth(page: Page): Promise<void> {
  const probe = await getProbe(page);
  const station = probe.world?.station;
  const planet = probe.world?.planet;
  if (station === undefined || planet === undefined) {
    throw new Error("the probe has no station/planet world positions");
  }
  const stationVec = vec(station[0], station[1], station[2]);
  const planetVec = vec(planet[0], planet[1], planet[2]);
  const stationToPlanet = normalizeVec(sub(planetVec, stationVec));
  const mouth = add(stationVec, scale(stationToPlanet, DOCK_OFFSET));
  const qPort = quatFromUnitVectors(vec(0, 0, -1), stationToPlanet);
  const matched = normalize(axisAngle(1, 1, 0, Math.PI));
  const orientation = normalize(mul(qPort, matched));
  const k = rotate(qPort, vec(0, 0, -1));
  const position = add(mouth, scale(k, -COBRA_NOSE_Z - 90));

  await page.evaluate(
    (payload: { position: number[]; orientation: number[] }) => {
      const hook = window.__wegolite?.test;
      if (hook === undefined) throw new Error("the ?test=1 hook is missing");
      hook.setStationAngle(0);
      hook.setOrientation(
        payload.orientation[0] ?? 0,
        payload.orientation[1] ?? 0,
        payload.orientation[2] ?? 0,
        payload.orientation[3] ?? 0,
      );
      hook.setPosition(
        payload.position[0] ?? 0,
        payload.position[1] ?? 0,
        payload.position[2] ?? 0,
      );
      hook.setSpeed(0);
    },
    {
      position: [position.x, position.y, position.z],
      orientation: [orientation.w, orientation.x, orientation.y, orientation.z],
    },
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

/**
 * `docked`, a current docked save, as the format-6 in-flight save of the same
 * content (code review WR-T02): version 6, mode `inFlight`, a flight pose, one
 * held pod, the leg-anchor `nextEntityId` and the seed-only `marketSeed` in
 * place of the snapshot. The rack becomes its length, because format 6 saved a
 * count. Every other current key is a format-6 key, so the result is one format
 * 6's strict schema and semantic rules accepted.
 */
function format6InFlight(docked: string): string {
  const parsed: unknown = JSON.parse(docked);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("the docked fixture is not a JSON object");
  }
  const market: unknown = Reflect.get(parsed, "market");
  const seed: unknown =
    typeof market === "object" && market !== null
      ? Reflect.get(market, "seed")
      : undefined;
  if (typeof seed !== "number") {
    throw new Error("the docked fixture carries no market snapshot seed");
  }
  const rack: unknown = Reflect.get(parsed, "missiles");
  if (!Array.isArray(rack)) {
    throw new Error("the docked fixture carries no missile rack");
  }
  const fields = Object.entries(parsed).filter(([key]) => key !== "market");
  return JSON.stringify({
    ...Object.fromEntries(fields),
    version: 6,
    missiles: rack.length,
    mode: "inFlight",
    marketSeed: seed,
    flight: {
      position: [100, 200, -300],
      orientation: [1, 0, 0, 0],
      speed: 120,
      pitchRate: 0,
      rollRate: 0,
      torus: false,
    },
    nextEntityId: 140,
    pods: [{ commodity: "food", amount: 1 }],
  });
}

async function boot(page: Page, query = "/"): Promise<void> {
  await page.goto(query);
  await waitForReady(page);
}

async function startNewGame(page: Page): Promise<void> {
  await page.click("#title-start");
  await expect(page.locator("#title-confirm")).toBeHidden();
  await expect(page.locator("#docked")).toBeVisible({ timeout: START_WAIT_MS });
}

async function waitForMode(page: Page, mode: string): Promise<void> {
  await page.waitForFunction(
    (expected) => {
      const probe = window.__wegolite;
      return (
        probe !== undefined && probe.ready === true && probe.mode === expected
      );
    },
    mode,
    { timeout: FIRST_LAUNCH_WAIT_MS },
  );
}

async function waitForDocked(page: Page): Promise<void> {
  await waitForMode(page, "docked");
  await expect(page.locator("#docked")).toBeVisible();
}

/** Delete a raw value from the save database from outside the app. */
async function deleteRaw(
  page: Page,
  key: string = AUTOSAVE_KEY,
): Promise<void> {
  await page.evaluate(
    (payload: { key: string; db: string; store: string }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(payload.db, 1);
        request.onerror = () => {
          reject(new Error(`open failed: ${String(request.error)}`));
        };
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(payload.store)) {
            db.close();
            resolve();
            return;
          }
          const transaction = db.transaction(payload.store, "readwrite");
          transaction.objectStore(payload.store).delete(payload.key);
          transaction.oncomplete = () => {
            db.close();
            resolve();
          };
          transaction.onerror = () => {
            reject(new Error(`delete failed: ${String(transaction.error)}`));
          };
        };
      }),
    { key, db: SAVE_DB, store: SAVE_STORE },
  );
}

/** Wait for a committed save count. */
async function waitForCommitted(page: Page, count: number): Promise<void> {
  await page.waitForFunction(
    (expected) => (window.__wegolite?.save?.committed ?? 0) >= expected,
    count,
    { timeout: 60_000 },
  );
}

interface DecodedSave {
  version: number;
  epoch: number;
  clockSeconds: number;
  credits: number;
  fuel: number;
  missiles?: string[];
  system: { id: string };
  station: { key: string };
  targetSystem?: string;
  market?: {
    systemId: string;
    seed: number;
    goods: { key: string; price: number; stock: number }[];
  };
}

/** The keys a new game's manual save holds in the current format, and no others. */
const CURRENT_SAVE_KEYS = [
  "cargo",
  "clockSeconds",
  "credits",
  "damagedEquipment",
  "epoch",
  "equipment",
  "fuel",
  "kills",
  "laserMounts",
  "legalStatus",
  "market",
  "missiles",
  "passengerBerths",
  "station",
  "system",
  "targetSystem",
  "version",
];

function decode(raw: string | null): DecodedSave {
  if (raw === null) throw new Error("the save record is absent");
  return JSON.parse(raw) as DecodedSave;
}

test("F2 opens the Save/Load screen only while docked and closes on Return/Escape", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await boot(page);
  await startNewGame(page);
  await waitForDocked(page);

  // Docked-only: nothing is shown before F2.
  await expect(page.locator("#save-load")).toBeHidden();
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  await expect(page.locator("#save-load-screen")).toBeFocused();

  // One slot line, three semantic rows and no second <footer>. A new game has
  // stored nothing yet, and the line names what is stored, never the live
  // session (Phase 26.1, D-10).
  await expect(page.locator('[data-field="save-load-slot"]')).toHaveText(
    "Autosave · No save",
  );
  for (const row of ["save", "load", "return"]) {
    await expect(page.locator(`[data-save-action="${row}"]`)).toBeVisible();
  }
  await expect(page.locator("#save-load footer")).toHaveCount(0);
  await expect(page.locator("footer")).toHaveCount(1);
  const probe = await getProbe(page);
  expect(probe.saveScreen?.open).toBe(true);
  expect(probe.saveScreen?.row).toBe("save");

  // Escape closes without pausing: Escape in saveScreen is Return, not pause.
  await page.keyboard.press("Escape");
  await expect(page.locator("#save-load")).toBeHidden();
  await expect(page.locator("#pause")).toBeHidden();
  expect((await getProbe(page)).paused).toBe(false);

  // The Return row closes it equally, and the station screen regains focus.
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  await page.click('[data-save-action="return"]');
  await expect(page.locator("#save-load")).toBeHidden();
  await expect(page.locator("#docked")).toBeVisible();
  await expect(page.locator("#station-screen")).toBeFocused();
  expect(errors).toEqual([]);
});

test("F2 is inert while paused and in flight", async ({ page }) => {
  // The old 300 s non-launch budget plus the first-launch wait (quick
  // 261121-bjl).
  test.setTimeout(300_000 + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  await boot(page);
  await startNewGame(page);
  await waitForDocked(page);

  // Paused: the input layer resolves only `pause`, and the open sink repeats
  // the guard, so no z-index-10 overlay appears beneath the pause overlay.
  await page.keyboard.press("KeyP");
  await page.waitForFunction(
    () => window.__wegolite?.paused === true,
    undefined,
    {
      timeout: 30_000,
    },
  );
  await expect(page.locator("#pause")).toBeVisible();
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeHidden();
  await page.keyboard.press("KeyP");
  await page.waitForFunction(
    () => window.__wegolite?.paused === false,
    undefined,
    {
      timeout: 30_000,
    },
  );

  // In flight: F2 is docked-only.
  await page.keyboard.press("Digit1");
  await waitForMode(page, "inFlight");
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeHidden();
  expect((await getProbe(page)).saveScreen?.open).toBe(false);
  expect(errors).toEqual([]);
});

test("a manual Save writes the one committed slot and the next Save asks before overwriting", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await boot(page);
  await startNewGame(page);
  await waitForDocked(page);

  expect((await getProbe(page)).save?.status).toBe("absent");
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  const saveStatus = page.locator('#save-load [data-footer-role="status"]');
  await expect(saveStatus).toHaveText("");
  const emptyStatusBox = await saveStatus.boundingBox();
  expect(emptyStatusBox).not.toBeNull();
  await expect(page.locator('[data-field="save-load-slot"]')).toHaveText(
    "Autosave · No save",
  );
  const clockBefore = Math.floor((await getProbe(page)).clock);

  // An absent slot writes immediately: no confirmation on the first Save.
  await page.keyboard.press("KeyS");
  await waitForCommitted(page, 1);
  const first = await getProbe(page);
  expect(first.save?.writes).toBe(1);
  expect(first.save?.committed).toBe(1);
  // New game consumed a clear revision, so the first save is revision 2; the
  // assertion below pins monotonic increments rather than the absolute value.
  const firstRevision = first.save?.revision ?? 0;
  expect(firstRevision).toBeGreaterThanOrEqual(1);
  expect(first.save?.lastClock).toBe(clockBefore);
  // The notice is set synchronously on commit, but the probe's saveScreen
  // snapshot refreshes once per frame; wait for the frame that carries it.
  await page.waitForFunction(
    () => (window.__wegolite?.saveScreen?.notice ?? "").startsWith("Saved at "),
    undefined,
    { timeout: 30_000 },
  );
  expect((await getProbe(page)).saveScreen?.notice).toMatch(/^Saved at /);
  await expect(page.locator('[data-field="save-load-slot"]')).toHaveText(
    `Autosave · Lave · ${formatClock(first.save?.lastClock ?? 0)}`,
  );

  // The manual blob is a canonical format-8 save: a docked state with one
  // market snapshot, the epoch of a new game and the Cobra's default laser
  // mounts, and no mode, pose, pods, seed-only market or entity counter.
  const manualRaw = await readRaw(page);
  const blob = decode(manualRaw);
  expect(blob.version).toBe(SAVE_VERSION);
  expect(blob.version).toBe(8);
  expect(Object.keys(blob).sort()).toEqual(CURRENT_SAVE_KEYS);
  expect(blob.epoch).toBe(0);
  expect(blob.system.id).toBe(first.systemId);
  expect(blob.clockSeconds).toBe(clockBefore);
  expect(blob.credits).toBe(first.economy?.credits);
  expect(blob.market?.systemId).toBe(first.systemId);
  expect(blob.market?.goods).toHaveLength(17);

  // The second Save asks before replacing the committed slot.
  await page.keyboard.press("KeyS");
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.confirming === true,
    undefined,
    { timeout: 30_000 },
  );
  await expect(page.locator("#save-load-confirm")).toBeVisible();
  await expect(page.locator("#save-load-confirm-cancel")).toBeFocused();
  await expect(saveStatus).toHaveText("Overwrite the autosave? [Y/N]");
  await expect(saveStatus).toHaveAttribute("data-status-tone", "confirm");
  const confirmStatusBox = await saveStatus.boundingBox();
  expect(confirmStatusBox).not.toBeNull();
  expect(
    Math.abs((confirmStatusBox?.height ?? 0) - (emptyStatusBox?.height ?? 0)),
  ).toBeLessThanOrEqual(1);

  // Cancel leaves the blob byte-identical and reports no new revision.
  const bytesBeforeCancel = await readRaw(page);
  await page.keyboard.press("KeyN");
  await expect(page.locator("#save-load-confirm")).toBeHidden();
  await expect(saveStatus).toHaveText("");
  await expect(saveStatus).toHaveAttribute("data-status-tone", "");
  const afterCancelStatusBox = await saveStatus.boundingBox();
  expect(
    Math.abs(
      (afterCancelStatusBox?.height ?? 0) - (emptyStatusBox?.height ?? 0),
    ),
  ).toBeLessThanOrEqual(1);
  expect(await readRaw(page)).toBe(bytesBeforeCancel);
  // The slot line keeps the stored save's text across the cancelled question.
  await expect(page.locator('[data-field="save-load-slot"]')).toHaveText(
    `Autosave · Lave · ${formatClock(first.save?.lastClock ?? 0)}`,
  );
  const afterCancel = await getProbe(page);
  expect(afterCancel.save?.committed).toBe(1);
  expect(afterCancel.save?.revision).toBe(firstRevision);

  // Confirm writes exactly one new revision at the same committed clock.
  await page.keyboard.press("KeyS");
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.confirming === true,
    undefined,
    { timeout: 30_000 },
  );
  await page.keyboard.press("KeyY");
  await waitForCommitted(page, 2);
  const confirmed = await getProbe(page);
  expect(confirmed.save?.committed).toBe(2);
  expect(confirmed.save?.revision).toBe(firstRevision + 1);
  expect(confirmed.save?.lastClock).toBe(clockBefore);
  await expect(page.locator("#save-load-confirm")).toBeHidden();

  // The manual shape is identical to an autosave from the same state: the
  // pre-launch anchor writes the same bytes because it uses the same encoder.
  const manualFinal = await readRaw(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("#save-load")).toBeHidden();
  await page.keyboard.press("Digit1");
  await waitForCommitted(page, 3);
  expect(await readRaw(page)).toBe(manualFinal);
  expect(errors).toEqual([]);
});

/** Wait for the overwrite dialog to open on the probe (never a fixed sleep). */
async function waitForConfirming(page: Page): Promise<void> {
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.confirming === true,
    undefined,
    { timeout: 30_000 },
  );
}

test("the overwrite dialog: mouse Cancel, mouse Accept and Enter on Cancel each resolve once (G-3)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await boot(page);
  await startNewGame(page);
  await waitForDocked(page);
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();

  // The absent slot writes at once; every Save below targets a committed slot.
  await page.keyboard.press("KeyS");
  await waitForCommitted(page, 1);

  // 1. Mouse Cancel closes the dialog without writing, and the next Save asks
  //    again rather than silently doing nothing.
  await page.keyboard.press("KeyS");
  await waitForConfirming(page);
  await page.click("#save-load-confirm-cancel");
  await expect(page.locator("#save-load-confirm")).toBeHidden();
  await expect(
    page.locator('#save-load [data-footer-role="status"]'),
  ).toHaveText("");
  await expect(page.locator("#save-load-screen")).toBeFocused();
  const afterMouseCancel = await getProbe(page);
  expect(afterMouseCancel.saveScreen?.confirming).toBe(false);
  expect(afterMouseCancel.save?.committed).toBe(1);
  const bytesBeforeAccept = await readRaw(page);
  const revisionBeforeAccept = afterMouseCancel.save?.revision ?? 0;

  // 2. Mouse Accept writes exactly one new revision and keeps focus inside the
  //    screen. The same docked state, with a frozen clock, encodes to the same
  //    bytes, and the revision is store metadata outside the blob.
  await page.keyboard.press("KeyS");
  await waitForConfirming(page);
  await page.click("#save-load-confirm-accept");
  await waitForCommitted(page, 2);
  await expect(page.locator("#save-load-confirm")).toBeHidden();
  await expect(page.locator("#save-load-screen")).toBeFocused();
  const afterAccept = await getProbe(page);
  expect(afterAccept.saveScreen?.confirming).toBe(false);
  expect(afterAccept.save?.committed).toBe(2);
  expect(afterAccept.save?.revision).toBe(revisionBeforeAccept + 1);
  expect(await readRaw(page)).toBe(bytesBeforeAccept);

  // 3. Enter follows the focused control: on the safe Cancel it cancels. The
  //    bytes stay identical and no revision commits.
  await page.keyboard.press("KeyS");
  await waitForConfirming(page);
  await expect(page.locator("#save-load-confirm-cancel")).toBeFocused();
  const bytesBeforeEnter = await readRaw(page);
  const beforeEnter = await getProbe(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("#save-load-confirm")).toBeHidden();
  await expect(page.locator("#save-load-screen")).toBeFocused();
  expect(await readRaw(page)).toBe(bytesBeforeEnter);
  const afterEnter = await getProbe(page);
  expect(afterEnter.saveScreen?.confirming).toBe(false);
  expect(afterEnter.save?.committed).toBe(beforeEnter.save?.committed);
  expect(afterEnter.save?.revision).toBe(beforeEnter.save?.revision);

  // Save is still live after the Enter cancel, and Y is the direct confirm.
  await page.keyboard.press("KeyS");
  await waitForConfirming(page);
  await page.keyboard.press("KeyY");
  await waitForCommitted(page, 3);
  await expect(page.locator("#save-load-confirm")).toBeHidden();
  const afterY = await getProbe(page);
  expect(afterY.save?.committed).toBe(3);
  expect(afterY.save?.revision).toBe((afterEnter.save?.revision ?? 0) + 1);
  expect(errors).toEqual([]);
});

test("a future or unreadable slot is refused and never overwritten", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await boot(page);
  const futureRaw = JSON.stringify({
    version: SAVE_VERSION + 1,
    future: true,
  });
  await writeRaw(page, futureRaw);

  await page.reload();
  await waitForReady(page);
  await startNewGame(page);
  await waitForDocked(page);
  expect((await getProbe(page)).save?.status).toBe("future");

  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  await expect(page.locator('[data-field="save-load-notice"]')).toHaveText(
    /read-only/,
  );
  await page.keyboard.press("KeyS");
  await page.waitForFunction(
    () => (window.__wegolite?.save?.attempts ?? 0) >= 1,
    undefined,
    { timeout: 30_000 },
  );
  const futureProbe = await getProbe(page);
  expect(futureProbe.save?.writes).toBe(0);
  expect(futureProbe.save?.committed).toBe(0);
  expect(futureProbe.save?.skipReason).toBe("future");
  expect(await readRaw(page)).toBe(futureRaw);
  await expect(page.locator("#save-load")).toBeVisible();

  // An unreadable (non-save) blob is equally untouchable.
  await page.keyboard.press("Escape");
  await expect(page.locator("#save-load")).toBeHidden();
  const unreadableRaw = "this is not a wegolite save";
  await writeRaw(page, unreadableRaw);
  await page.reload();
  await waitForReady(page);
  await startNewGame(page);
  await waitForDocked(page);
  expect((await getProbe(page)).save?.status).toBe("unreadable");

  await page.keyboard.press("F2");
  await expect(page.locator('[data-field="save-load-notice"]')).toHaveText(
    /read-only/,
  );
  await page.keyboard.press("KeyS");
  await page.waitForFunction(
    () => (window.__wegolite?.save?.attempts ?? 0) >= 1,
    undefined,
    { timeout: 30_000 },
  );
  const unreadableProbe = await getProbe(page);
  expect(unreadableProbe.save?.writes).toBe(0);
  expect(unreadableProbe.save?.committed).toBe(0);
  expect(unreadableProbe.save?.skipReason).toBe("unreadable");
  expect(await readRaw(page)).toBe(unreadableRaw);
  expect(errors).toEqual([]);
});

test("an in-session Load restores the saved docked session without reloading", async ({
  page,
}) => {
  const errors = collectErrors(page);
  // `?test=1` mutates the live profile so the load must put the saved one back.
  await boot(page, "/?test=1");
  await startNewGame(page);
  await waitForDocked(page);

  await page.keyboard.press("F2");
  // The screen opens on the next loop frame, and S is a Save only once it is
  // open: a docked loop is quick enough for a back-to-back S to arrive first.
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyS");
  await waitForCommitted(page, 1);
  const savedRaw = await readRaw(page);
  const saved = decode(savedRaw);

  // Mutate after the save: the load must discard this live state.
  const mutatedCredits = saved.credits + 50_000;
  await page.evaluate((credits) => {
    window.__wegolite?.test?.setCredits(credits);
  }, mutatedCredits);
  await page.waitForFunction(
    (credits) => window.__wegolite?.economy?.credits === credits,
    mutatedCredits,
    { timeout: 30_000 },
  );
  // A page reload would drop this marker: Load must not navigate.
  await page.evaluate(() => {
    (window as unknown as { __loadMarker?: string }).__loadMarker = "alive";
  });

  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    (credits) => {
      const probe = window.__wegolite;
      return (
        probe !== undefined &&
        probe.ready === true &&
        probe.mode === "docked" &&
        probe.economy?.credits === credits
      );
    },
    saved.credits,
    { timeout: 60_000 },
  );

  const after = await getProbe(page);
  expect(after.mode).toBe("docked");
  expect(after.systemId).toBe(saved.system.id);
  expect(after.clock).toBe(saved.clockSeconds);
  expect(after.economy?.credits).toBe(saved.credits);
  expect(after.restore?.mode).toBe("docked");
  expect(after.restore?.clock).toBe(saved.clockSeconds);
  // SAVE-06: the restored market is the persisted snapshot verbatim, all 17
  // goods with the same key, price and stock — the seed is never re-run.
  const savedMarket = (saved.market?.goods ?? []).map((good) => ({
    key: good.key,
    price: good.price,
    stock: good.stock,
  }));
  expect(savedMarket).toHaveLength(17);
  expect(after.economy?.market).toEqual(savedMarket);
  expect(after.saveScreen?.open).toBe(false);
  expect(after.chart?.open).toBe(false);
  // Load is read-only: the blob is byte-identical and the page never reloaded.
  expect(await readRaw(page)).toBe(savedRaw);
  expect(
    await page.evaluate(
      () => (window as unknown as { __loadMarker?: string }).__loadMarker,
    ),
  ).toBe("alive");
  await expect(page.locator("#save-load")).toBeHidden();
  await expect(page.locator("#docked")).toBeVisible();

  // A reload after the in-session Load returns the same snapshot from the same
  // untouched bytes: Load never re-encoded or re-seeded them.
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForDocked(page);
  const reloaded = await getProbe(page);
  expect(reloaded.mode).toBe("docked");
  expect(reloaded.systemId).toBe(saved.system.id);
  expect(reloaded.economy?.market).toEqual(savedMarket);
  expect(await readRaw(page)).toBe(savedRaw);
  expect(errors).toEqual([]);
});

test("a damaged item stays damaged after Continue and after an in-session Load", async ({
  page,
}) => {
  // The fixtures are production `encodeSave` blobs written with `writeRaw`, and
  // no `?test=1` hook is used, so the session stays untainted and can save
  // (research Pitfall 8).
  const damagedRaw = dockedSaveAt("Lave", {
    damagedEquipment: ["EQ_DOCK_COMP"],
  });
  const errors = collectErrors(page);
  await boot(page);

  // Continue from a damaged save: the damaged key comes back damaged.
  await writeRaw(page, damagedRaw);
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForDocked(page);
  await page.waitForFunction(
    () => window.__wegolite?.economy?.damagedEquipment !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  const continued = await getProbe(page);
  expect(continued.save?.status).toBe("valid");
  expect(continued.economy?.damagedEquipment).toEqual(["EQ_DOCK_COMP"]);
  expect(decode(damagedRaw).version).toBe(SAVE_VERSION);

  // Load from a different state: a session continued from a save that has the
  // docking computer installed and undamaged, so the Load is what damages it.
  await page.reload();
  await waitForReady(page);
  await writeRaw(page, dockedSaveAt("Lave", { equipment: ["EQ_DOCK_COMP"] }));
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForDocked(page);
  await page.waitForFunction(
    () => window.__wegolite?.economy?.damagedEquipment !== undefined,
    undefined,
    { timeout: 30_000 },
  );
  // The asserted precondition: nothing is damaged before the Load.
  expect((await getProbe(page)).economy?.damagedEquipment).toEqual([]);

  // A test-side write, not a hook call: the session stays untainted.
  await writeRaw(page, damagedRaw);
  await page.evaluate(() => {
    (window as unknown as { __loadMarker?: string }).__loadMarker = "alive";
  });
  await page.keyboard.press("F2");
  // L is a Load only once the screen is open (see the note on S above).
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    () => {
      const damaged = window.__wegolite?.economy?.damagedEquipment;
      return (
        window.__wegolite?.mode === "docked" &&
        damaged !== undefined &&
        damaged.length === 1
      );
    },
    undefined,
    { timeout: 60_000 },
  );
  const loaded = await getProbe(page);
  expect(loaded.economy?.damagedEquipment).toEqual(["EQ_DOCK_COMP"]);
  expect(loaded.save?.status).toBe("valid");
  // Load restores, it does not rewrite; and the page never reloaded.
  expect(await readRaw(page)).toBe(damagedRaw);
  expect(
    await page.evaluate(
      () => (window as unknown as { __loadMarker?: string }).__loadMarker,
    ),
  ).toBe("alive");
  expect(errors).toEqual([]);
});

test("an in-session Load of a docked save after a flight replaces the live session, its messages and the dock envelopes", async ({
  page,
}) => {
  // The old 300 s non-launch budget plus the first-launch wait (quick
  // 261121-bjl).
  test.setTimeout(300_000 + FIRST_LAUNCH_WAIT_MS);
  const errors = collectErrors(page);
  // `?test=1` is needed for the dock-mouth pose seam that puts a real message
  // in the queue before the Load (G-8). Without a mutation the hook is inert.
  await boot(page, "/?test=1");
  await startNewGame(page);
  await waitForDocked(page);

  // Produce a real docked blob: this is what the Load will install.
  await page.keyboard.press("F2");
  // The screen opens on the next loop frame, and S is a Save only once it is
  // open: a docked loop is quick enough for a back-to-back S to arrive first.
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyS");
  await waitForCommitted(page, 1);
  const stored = (await readRaw(page)) ?? "";
  const savedBlob = decode(stored);
  await page.evaluate(() => {
    (window as unknown as { __loadMarker?: string }).__loadMarker = "alive";
  });

  // G-8 step 1: F2 is docked-only, so a pre-load message has to be queued in
  // flight and then carried into a docked F2 screen. Close F2, launch, and wait
  // for the launch's pre-launch autosave to commit (it writes a docked blob, so
  // it must land before the `stored` rewrite below) and for a fresh message.
  const committedBeforeLaunch = (await getProbe(page)).save?.committed ?? 0;
  await page.keyboard.press("Escape");
  await expect(page.locator("#save-load")).toBeHidden();
  await page.keyboard.press("Digit1");
  await waitForMode(page, "inFlight");
  await page.waitForFunction(
    (before) => (window.__wegolite?.save?.committed ?? 0) > before,
    committedBeforeLaunch,
    { timeout: 60_000 },
  );
  await page.waitForFunction(
    () => (window.__wegolite?.messages ?? 0) >= 1,
    undefined,
    { timeout: 60_000 },
  );

  // G-8 step 2: dock through the pose seam, then change the credits so the
  // Load has a visible difference to undo. The mutation taints the session, so
  // the dock autosave is suppressed and cannot overwrite the slot.
  await dockAtMouth(page);
  await waitForMode(page, "docked");
  const mutatedCredits = savedBlob.credits + 50_000;
  await page.evaluate((credits) => {
    window.__wegolite?.test?.setCredits(credits);
  }, mutatedCredits);
  await page.waitForFunction(
    (credits) => window.__wegolite?.economy?.credits === credits,
    mutatedCredits,
    { timeout: 30_000 },
  );

  // G-8 step 3: every autosave trigger has passed, so rewrite the slot, open F2
  // and read the queued messages at the moment of the Load. The HUD is not
  // redrawn while docked, so the queue depth (not the HUD text) is what a
  // docked Load can be seen to empty.
  await writeRaw(page, stored);
  await page.keyboard.press("F2");
  // L is a Load only once the screen is open (see the note on S above).
  await expect(page.locator("#save-load")).toBeVisible();
  const beforeLoad = await getProbe(page);
  expect(beforeLoad.messages).toBeGreaterThanOrEqual(1);
  // A session begun with New game has no restore record; the Load adds one.
  expect(beforeLoad.restore).toBeUndefined();

  // G-8 step 4: Load the docked blob and prove the queued message is gone.
  expect(await readRaw(page)).toBe(stored);
  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    () =>
      window.__wegolite?.restore?.mode === "docked" &&
      window.__wegolite.messages === 0,
    undefined,
    { timeout: 60_000 },
  );

  const after = await getProbe(page);
  // The dock envelopes are replaced with the Load, so neither channel carries
  // the replaced session's bounce or scrape feedback.
  expect(after.dock?.shake ?? 0).toBe(0);
  expect(after.dock?.flash ?? 0).toBe(0);
  expect(after.mode).toBe("docked");
  expect(after.restore?.mode).toBe("docked");
  expect(after.restore?.systemId).toBe(savedBlob.system.id);
  expect(after.restore?.clock).toBe(savedBlob.clockSeconds);
  expect(after.economy?.credits).toBe(savedBlob.credits);
  // The Load installs the saved market verbatim.
  expect(after.economy?.market).toEqual(
    (savedBlob.market?.goods ?? []).map((good) => ({
      key: good.key,
      price: good.price,
      stock: good.stock,
    })),
  );
  expect(after.saveScreen?.open).toBe(false);
  // The station overlay is shown again and the blob is unchanged.
  await expect(page.locator("#docked")).toBeVisible();
  expect(await readRaw(page)).toBe(stored);
  expect(
    await page.evaluate(
      () => (window as unknown as { __loadMarker?: string }).__loadMarker,
    ),
  ).toBe("alive");

  // G-8 step 5: the ?test=1 hook must mutate the live state the Load installed,
  // not the pre-Load object.
  const afterLoadCredits = savedBlob.credits + 7;
  await page.evaluate((credits) => {
    const hook = window.__wegolite?.test;
    if (hook === undefined) {
      throw new Error("the ?test=1 hook is missing after the Load");
    }
    hook.setCredits(credits);
  }, afterLoadCredits);
  await page.waitForFunction(
    (credits) => window.__wegolite?.economy?.credits === credits,
    afterLoadCredits,
    { timeout: 30_000 },
  );
  expect(errors).toEqual([]);
});

test("a format-6 in-flight save and a format-7 docked save are reported on the title as ones that can't be continued", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await boot(page);

  // Control: the docked Lave save the old blob is built from loads as it is,
  // so only the version and the format-6 fields can make the old one corrupt.
  const docked = dockedSaveAt("Lave");
  await writeRaw(page, docked);
  await page.reload();
  await waitForReady(page);
  expect((await getProbe(page)).save?.status).toBe("valid");
  await expect(page.locator("#title-continue")).toBeVisible();
  await expect(page.locator("#title-incompatible")).toBeHidden();

  // A format-6 in-flight save that format 6 itself accepted (its schema at
  // aae5c7a8): the same docked content, version 6, mode inFlight, a flight
  // pose, a held pod, the leg-anchor counter and the seed-only market (format 6
  // took exactly one of `market` and `marketSeed`).
  const oldBlob = format6InFlight(docked);
  await writeRaw(page, oldBlob);
  await page.reload();
  await waitForReady(page);

  const probe = await getProbe(page);
  expect(probe.save?.status).toBe("corrupt");
  await expect(page.locator("#title-incompatible")).toBeVisible();
  await expect(page.locator("#title-incompatible")).toHaveText(
    "Your saved game was made by an older version of Wegolite or is damaged, so it can't be continued.",
  );
  await expect(page.locator("#title-continue")).toBeHidden();

  // The blob was backed up once before the title and is never loaded or
  // changed until the player accepts New game.
  expect(await readRaw(page)).toBe(oldBlob);
  expect(await readRaw(page, CORRUPT_SAVE_KEY)).toBe(oldBlob);

  // New game still asks before it deletes the slot.
  await page.click("#title-start");
  await expect(page.locator("#title-confirm")).toBeVisible();
  expect(await readRaw(page)).toBe(oldBlob);
  await page.click("#title-confirm-cancel");
  await expect(page.locator("#title-confirm")).toBeHidden();
  expect(await readRaw(page)).toBe(oldBlob);

  // A docked save the format-7 writer really wrote (D-12): the same sentence
  // and no Continue.
  const format7 = readFileSync(
    join(process.cwd(), "tests", "golden", "save", "v7-docked.json"),
    "utf8",
  );
  await writeRaw(page, format7);
  await page.reload();
  await waitForReady(page);
  const booted = await getProbe(page);
  expect(booted.save?.status).toBe("corrupt");
  await expect(page.locator("#title-incompatible")).toBeVisible();
  await expect(page.locator("#title-incompatible")).toHaveText(
    "Your saved game was made by an older version of Wegolite or is damaged, so it can't be continued.",
  );
  await expect(page.locator("#title-continue")).toBeHidden();
  expect(await readRaw(page)).toBe(format7);
  expect(await readRaw(page, CORRUPT_SAVE_KEY)).toBe(format7);

  // New game clears the slot, starts docked and saves in the current format;
  // the backup keeps the old text.
  await page.click("#title-start");
  await expect(page.locator("#title-confirm")).toBeVisible();
  await page.click("#title-confirm-accept");
  await waitForDocked(page);
  expect(await readRaw(page)).toBeNull();
  const committedBefore = (await getProbe(page)).save?.committed ?? 0;
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyS");
  await waitForCommitted(page, committedBefore + 1);
  expect(decode(await readRaw(page)).version).toBe(SAVE_VERSION);
  expect(await readRaw(page, CORRUPT_SAVE_KEY)).toBe(format7);
  expect(errors).toEqual([]);
});

test("a mixed missile rack survives Continue and a manual Save in pylon order", async ({
  page,
}) => {
  // The new-game rack is three plain missiles and the fixture's own default is
  // an empty one, so neither can pass for this rack; nor can its own reverse, or
  // the same missiles sorted by type.
  const rack = [
    "EQ_HARDENED_MISSILE",
    "EQ_MISSILE",
    "EQ_HARDENED_MISSILE",
    "EQ_HARDENED_MISSILE",
  ] as const;
  const errors = collectErrors(page);
  await boot(page);
  await writeRaw(page, dockedSaveAt("Lave", { missiles: rack }));
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForDocked(page);
  await page.waitForFunction(
    () => window.__wegolite?.economy?.missiles === 4,
    undefined,
    { timeout: 30_000 },
  );
  const before = (await getProbe(page)).save;
  if (before === undefined) throw new Error("the probe has no save state");

  // Save over the seeded slot: the question is answered with Y.
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyS");
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.confirming === true,
    undefined,
    { timeout: 30_000 },
  );
  await page.keyboard.press("KeyY");
  await waitForCommitted(page, before.committed + 1);
  const after = await getProbe(page);
  expect(after.save?.committed).toBe(before.committed + 1);
  expect(after.save?.revision).toBeGreaterThan(before.revision);

  // Only now is the slot the session's own write and not the seeded blob.
  expect(decode(await readRaw(page)).missiles).toEqual([...rack]);
  expect(errors).toEqual([]);
});

test("a failed Load shows the reason and leaves the session and bytes untouched", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await boot(page);
  await startNewGame(page);
  await waitForDocked(page);

  await page.keyboard.press("F2");
  // The screen opens on the next loop frame, and S is a Save only once it is
  // open: a docked loop is quick enough for a back-to-back S to arrive first.
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyS");
  await waitForCommitted(page, 1);
  const baseline = await getProbe(page);

  const corruptRaw = "this is not a wegolite save";
  await writeRaw(page, corruptRaw);
  await page.evaluate(() => {
    (window as unknown as { __loadMarker?: string }).__loadMarker = "alive";
  });
  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.notice === "Save could not be read",
    undefined,
    { timeout: 30_000 },
  );
  const afterCorrupt = await getProbe(page);
  expect(afterCorrupt.mode).toBe(baseline.mode);
  expect(afterCorrupt.systemId).toBe(baseline.systemId);
  expect(afterCorrupt.clock).toBe(baseline.clock);
  expect(afterCorrupt.economy?.credits).toBe(baseline.economy?.credits);
  expect(afterCorrupt.save?.status).toBe("valid");
  expect(afterCorrupt.save?.committed).toBe(baseline.save?.committed);
  expect(afterCorrupt.saveScreen?.open).toBe(true);
  expect(await readRaw(page)).toBe(corruptRaw);

  // A future-version blob is refused by the same classifier and kept.
  const futureRaw = JSON.stringify({
    version: SAVE_VERSION + 1,
    future: true,
  });
  await writeRaw(page, futureRaw);
  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    () =>
      window.__wegolite?.saveScreen?.notice ===
      "Save is from a newer version of Wegolite — cannot load",
    undefined,
    { timeout: 30_000 },
  );
  expect(await readRaw(page)).toBe(futureRaw);

  // An absent slot is a copy, not an error, and still changes nothing.
  await deleteRaw(page);
  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.notice === "No saved game to load",
    undefined,
    { timeout: 30_000 },
  );
  expect(await readRaw(page)).toBeNull();
  const after = await getProbe(page);
  expect(after.mode).toBe(baseline.mode);
  expect(after.systemId).toBe(baseline.systemId);
  expect(after.clock).toBe(baseline.clock);
  expect(after.economy?.credits).toBe(baseline.economy?.credits);
  expect(after.save?.committed).toBe(baseline.save?.committed);
  expect(
    await page.evaluate(
      () => (window as unknown as { __loadMarker?: string }).__loadMarker,
    ),
  ).toBe("alive");
  await expect(page.locator("#save-load")).toBeVisible();
  await expect(page.locator("#docked")).toBeVisible();
  expect(errors).toEqual([]);
});

/** The notice a session shows once its slot changed behind its back (D-05). */
const SLOT_CHANGED_NOTICE =
  "Your save was changed in another tab. Reload to continue from it.";

async function waitForStationScreen(page: Page, screen: string): Promise<void> {
  await page.waitForFunction(
    (expected) => window.__wegolite?.station?.screen === expected,
    screen,
    { timeout: 30_000 },
  );
}

/** Continue a docked Lave fixture written into the slot before the reload. */
async function continueDockedFixture(page: Page): Promise<void> {
  await boot(page);
  await writeRaw(page, dockedSaveAt("Lave"));
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await page.click("#title-continue");
  await waitForDocked(page);
}

/** Buy one tonne of the market's first good and wait until it is in the hold. */
async function buyOneFood(page: Page, expectedFood: number): Promise<void> {
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("KeyY");
  await page.waitForFunction(
    (expected) => (window.__wegolite?.economy?.cargo?.food ?? 0) === expected,
    expectedFood,
    { timeout: 30_000 },
  );
}

test("a slot another tab changed is never overwritten: the session says so and keeps trading (D-05)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await continueDockedFixture(page);

  // Another tab's newer save, written from outside the app.
  const foreign = dockedSaveAt("Lave", { equipment: ["EQ_DOCK_COMP"] });
  await writeRaw(page, foreign);

  // A purchase asks for an autosave; the compare-and-set refuses it.
  await page.keyboard.press("Digit8");
  await waitForStationScreen(page, "market");
  await buyOneFood(page, 1);
  await page.waitForFunction(
    () => window.__wegolite?.save?.skipReason === "changed",
    undefined,
    { timeout: 30_000 },
  );
  expect(await readRaw(page)).toBe(foreign);
  const latched = await getProbe(page);
  expect(latched.save?.committed).toBe(0);
  expect(latched.save?.notice).toBe(SLOT_CHANGED_NOTICE);
  await expect(page.locator('#docked [data-footer-role="status"]')).toHaveText(
    SLOT_CHANGED_NOTICE,
  );

  // Still playable: the next purchase trades, and the slot stays the other
  // tab's save byte for byte.
  await buyOneFood(page, 2);
  await page.waitForFunction(
    (before) => (window.__wegolite?.save?.attempts ?? 0) > before,
    latched.save?.attempts ?? 0,
    { timeout: 30_000 },
  );
  const after = await getProbe(page);
  expect(after.save?.skipReason).toBe("changed");
  expect(after.save?.committed).toBe(0);
  expect(await readRaw(page)).toBe(foreign);
  expect(errors).toEqual([]);
});

test("a failed Load of a blob another tab wrote does not let the session overwrite it (D-05)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await continueDockedFixture(page);

  const corruptRaw = "this is not a wegolite save";
  await writeRaw(page, corruptRaw);
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    () => window.__wegolite?.saveScreen?.notice === "Save could not be read",
    undefined,
    { timeout: 30_000 },
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#save-load")).toBeHidden();

  // The Load read the blob but installed nothing, so it accepted nothing: the
  // purchase's autosave is refused rather than written over it.
  await page.keyboard.press("Digit8");
  await waitForStationScreen(page, "market");
  await buyOneFood(page, 1);
  await page.waitForFunction(
    () => window.__wegolite?.save?.skipReason === "changed",
    undefined,
    { timeout: 30_000 },
  );
  expect(await readRaw(page)).toBe(corruptRaw);
  expect((await getProbe(page)).save?.committed).toBe(0);
  expect(errors).toEqual([]);
});

test("a New game over a slot another tab changed stays on the title and says why (D-05)", async ({
  page,
}) => {
  const errors = collectErrors(page);
  await boot(page);
  await writeRaw(page, dockedSaveAt("Lave"));
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();

  // Another tab's newer save lands after this tab's boot read.
  const foreign = dockedSaveAt("Lave", { equipment: ["EQ_DOCK_COMP"] });
  await writeRaw(page, foreign);

  await page.click("#title-start");
  await expect(page.locator("#title-confirm")).toBeVisible();
  await page.click("#title-confirm-accept");

  // The clear found the slot changed: the title stays, with the line and no
  // button, and the other tab's save is untouched.
  await expect(page.locator("#title-changed")).toBeVisible();
  await expect(page.locator("#title-changed")).toHaveText(SLOT_CHANGED_NOTICE);
  await expect(page.locator("#title-screen")).toBeVisible();
  await expect(page.locator("#title-continue")).toBeHidden();
  await expect(page.locator("#title-start")).toBeHidden();
  await expect(page.locator("#title-incompatible")).toBeHidden();
  await expect(page.locator("#docked")).toBeHidden();
  expect(await readRaw(page)).toBe(foreign);

  // No session started: no flight state, and no frame loop across a wait.
  const stopped = await getProbe(page);
  expect(stopped.save?.skipReason).toBe("changed");
  expect(stopped.mode).toBe("menu");
  expect(stopped.frames).toBe(0);
  await page.waitForTimeout(1_000);
  const later = await getProbe(page);
  expect(later.mode).toBe("menu");
  expect(later.frames).toBe(0);
  expect(await readRaw(page)).toBe(foreign);

  // A reload reads the slot fresh and offers the other tab's save.
  await page.reload();
  await waitForReady(page);
  await expect(page.locator("#title-continue")).toBeVisible();
  await expect(page.locator("#title-start")).toBeVisible();
  await expect(page.locator("#title-changed")).toBeHidden();
  expect((await getProbe(page)).save?.status).toBe("valid");
  expect(await readRaw(page)).toBe(foreign);
  expect(errors).toEqual([]);
});

test("a Load after the changed latch saves again", async ({ page }) => {
  const errors = collectErrors(page);
  await continueDockedFixture(page);

  // Another tab's save, with credits of its own, lands behind the session.
  const foreignCredits = 54_321;
  const foreign = dockedSaveAt("Lave", { credits: foreignCredits });
  await writeRaw(page, foreign);

  // A purchase asks for an autosave; the compare-and-set latches.
  await page.keyboard.press("Digit8");
  await waitForStationScreen(page, "market");
  await buyOneFood(page, 1);
  await page.waitForFunction(
    () => window.__wegolite?.save?.skipReason === "changed",
    undefined,
    { timeout: 30_000 },
  );
  expect(await readRaw(page)).toBe(foreign);

  // F2 Load installs the other tab's save.
  await page.keyboard.press("F2");
  await expect(page.locator("#save-load")).toBeVisible();
  await page.keyboard.press("KeyL");
  await page.waitForFunction(
    (credits) => {
      const probe = window.__wegolite;
      return (
        probe?.mode === "docked" &&
        probe.economy?.credits === credits &&
        probe.saveScreen?.open === false
      );
    },
    foreignCredits,
    { timeout: 60_000 },
  );
  const loaded = await getProbe(page);
  expect(loaded.save?.skipReason).toBe("");
  expect(loaded.save?.notice).toBe("");
  await expect(
    page.locator('#docked [data-footer-role="status"]'),
  ).not.toHaveText(SLOT_CHANGED_NOTICE);

  // The next purchase writes against the loaded slot and commits.
  await page.keyboard.press("Digit8");
  await waitForStationScreen(page, "market");
  await buyOneFood(page, 1);
  await waitForCommitted(page, 1);
  const saved = await getProbe(page);
  expect(saved.save?.skipReason).toBe("");
  const raw = await readRaw(page);
  expect(raw).not.toBe(foreign);
  const written = decode(raw);
  expect(written.credits).toBe(saved.economy?.credits);
  expect(written.credits).toBeLessThan(foreignCredits);
  await expect(
    page.locator('#docked [data-footer-role="status"]'),
  ).not.toHaveText(SLOT_CHANGED_NOTICE);
  expect(errors).toEqual([]);
});
