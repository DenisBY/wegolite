// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The law of Phase 25 in the browser, in two journeys (LAW-07, D-07, D-03,
 * plan 25-18).
 *
 * The first is on the manual clock with the hook, traffic and the priority AI:
 * a docked save with 10 t of slaves, the question on Home, the launch at the
 * second press, and the status it costs on the HUD and on F5. Then the phase in
 * one flight (ROADMAP Phase 25, criteria 1, 2, 4 and 5): the player turns on the
 * station and fires three pulses into its hull; the HUD announces Fugitive, F5
 * shows the word with its number and the rating Harmless, the station launches
 * police against the player within its launch delay, and Shift+C is refused at
 * red alert. The hook taints the session, so nothing in it is saved.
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
import {
  add,
  normalizeVec,
  quat,
  quatFromUnitVectors,
  rotate,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import { LAUNCH_DELAY_TICKS } from "../../src/sim/world/limits.js";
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
/**
 * The first journey's flight after the launch adds six waits, each bounded by
 * `SLOW`: the turn, the three pulses with the HUD line, F5, the police delay,
 * the police read and Shift+C with its answer.
 */
const STATION_ATTACK_BUDGET_MS = 6 * SLOW;

/**
 * The pulse laser's period, 61 ticks (`tests/e2e/combat.spec.ts`): a cold
 * laser held for two periods and one tick fires three pulses.
 */
const PULSE_PERIOD_TICKS = 61;
const THREE_PULSES_TICKS = 2 * PULSE_PERIOD_TICKS + 1;

/**
 * How far from the station's centre the player turns on it, along the
 * station's local X: across the slot axis, so the beam meets the hull and not
 * the slot, and well inside the scanner.
 */
const SIDE_DISTANCE_M = 3_000;

/**
 * The bound on the police launch, from the last pulse: each hit that queues
 * police blocks the slot `LAUNCH_DELAY_TICKS` (6 s, `abortAllDockings`), the
 * queue releases one ship per tick after it, and one more delay covers a launch
 * the slot refused and retried. A bound, never a measured time.
 */
const POLICE_BOUND_TICKS = 2 * LAUNCH_DELAY_TICKS;

/** The scanner kinds of a police ship, at peace or fighting the player. */
const POLICE_KINDS: readonly string[] = ["police", "policeHostile"];

const SLAVES_WARNING =
  "Restricted cargo: Slaves (10 t). Launching will make your legal status Offender (10). Press again to launch.";

/** A docked save at Lave with 10 t of slaves and a clean record. */
const SMUGGLER = dockedSaveAt("Lave", {
  cargo: [{ key: "slaves", quantity: 10 }],
});

/** The same, with a docking computer, so Shift+C has a device to refuse. */
const SMUGGLER_WITH_COMPUTER = dockedSaveAt("Lave", {
  cargo: [{ key: "slaves", quantity: 10 }],
  equipment: ["EQ_DOCK_COMP"],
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

/** Wait until the HUD shows `text` on one of its message rows. */
async function waitForMessage(page: Page, text: string): Promise<void> {
  await page.waitForFunction(
    (line) => (window.__wegolite?.hud.messageRows ?? []).includes(line),
    text,
    { timeout: SLOW },
  );
}

/** The police ships on the scanner, read from the probe's contact kinds. */
async function policeContacts(page: Page): Promise<number> {
  const kinds = (await getProbe(page)).hud.contactKinds;
  return kinds.filter((kind) => POLICE_KINDS.includes(kind)).length;
}

/**
 * Put the ship at rest `SIDE_DISTANCE_M` from the station's centre along the
 * station's local X, its nose (local -Z) on the centre.
 */
async function faceStationHull(page: Page): Promise<void> {
  const world = (await getProbe(page)).world;
  if (world === undefined) throw new Error("the probe has no world");
  const [w, x, y, z] = world.stationOrientation;
  const station = vec(...world.station);
  const side = rotate(quat(w, x, y, z), vec(1, 0, 0));
  const position = add(station, scale(side, SIDE_DISTANCE_M));
  const nose = normalizeVec(sub(station, position));
  const orientation = quatFromUnitVectors(vec(0, 0, -1), nose);
  await page.evaluate(
    (pose) => {
      const hook = window.__wegolite?.test;
      if (hook === undefined) throw new Error("the ?test=1 hook is missing");
      hook.setOrientation(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
      hook.setPosition(pose.p[0], pose.p[1], pose.p[2]);
      hook.setSpeed(0);
    },
    {
      q: [orientation.w, orientation.x, orientation.y, orientation.z] as const,
      p: [position.x, position.y, position.z] as const,
    },
  );
  await waitForFrames(page, 2);
}

test("a smuggler is asked before the launch, flies as an offender, and becomes a fugitive by firing on the station", async ({
  page,
}) => {
  test.setTimeout(
    NON_LAUNCH_BUDGET_MS + STATION_ATTACK_BUDGET_MS + FIRST_LAUNCH_WAIT_MS,
  );
  const errors = collectErrors(page);
  await continueDocked(page, JOURNEY_URL, SMUGGLER_WITH_COMPUTER);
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

  // Three pulses into the station's hull (LAW-01, LAW-03): the station marks
  // the player 64, so the status passes 50 and the word becomes Fugitive.
  await faceStationHull(page);
  const policeBefore = await policeContacts(page);
  await page.keyboard.down("KeyA");
  await advance(page, THREE_PULSES_TICKS);
  await page.keyboard.up("KeyA");
  await waitForMessage(page, "Legal status: Fugitive");

  await press(page, "F5");
  const rows = await statusRows(flight);
  const status = /^Fugitive \((\d+)\)$/.exec(rows.get("Legal Status") ?? "");
  expect(
    status,
    `F5 Legal Status "${rows.get("Legal Status")}"`,
  ).not.toBeNull();
  // The export's 10 and the station's hit mark 64 are both in the number.
  expect(Number(status?.[1]) & (10 | 64)).toBe(10 | 64);
  // No kill yet: the rating Harmless with its tally, as Oolite writes it.
  expect(rows.get("Rating")).toBe("Harmless   (0)");
  await press(page, "Escape");
  await expect(flight).toBeHidden();

  // The station launches police against the player within its delay (D-01).
  await advance(page, POLICE_BOUND_TICKS);
  expect((await getProbe(page)).mode).toBe("inFlight");
  expect(await policeContacts(page)).toBeGreaterThan(policeBefore);

  // The station still fights the player: Shift+C is refused at red alert (D-08).
  await page.keyboard.down("Shift");
  await page.keyboard.press("KeyC");
  await page.keyboard.up("Shift");
  await advance(page, 1);
  await waitForMessage(page, "Red Alert! Cannot engage docking computer.");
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
