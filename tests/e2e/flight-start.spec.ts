// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The browser half of the `?test=1` flight-start seam (Phase 26.1, D-14).
 *
 * A docked fixture written with `writeRaw`, Continued under
 * `?test=1&flight=...`, starts in flight at exactly the descriptor's pose, with
 * the install the old in-flight Continue took (the probe's restore record) and
 * an untainted session. Two controls Continue the same fixture docked: the URL
 * without the hook and the hooked URL without a descriptor. A docked fixture
 * with cargo starts with that cargo in pods, as after a launch. A malformed
 * descriptor fails the start on the boot failure surface, without a console
 * line. The Node proof that the seam equals the old in-flight Continue is
 * `tests/app/session/flight-start-parity.test.ts`; the production bundle's
 * scan is in `tests/e2e-prod/production-smoke.spec.ts`, and the last test here
 * is its positive control on the browser-test bundle.
 *
 * Every wait reads a probe field or the DOM; no pixel is read (D-08). Every
 * browser case asserts the network guard and a console guard with no
 * allowance for our own code: no console error, no page error and no warning
 * from Wegolite or Three.js. `expectCleanRun` is not used, as in
 * `tests/e2e/sun-glare.spec.ts`: its engine allowlist pins SwiftShader's
 * ReadPixels stall hint to the bare origin, and these sessions run under a
 * query string, where the engine prints that hint (remote run at 8cc6768b).
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { WegoliteProbe } from "../../src/app/probe.js";
import {
  FLIGHT_START_INVALID,
  formatFlightStart,
} from "../../src/app/session/flight-start.js";
import { systemByName } from "./helpers/chart.js";
import { watchConsole, watchNetwork } from "./helpers/guards.js";
import type { ConsoleProblems, NetworkOffence } from "./helpers/guards.js";
import { getProbe, waitForReady } from "./helpers/probe.js";
import {
  dockedSaveAt,
  flightStartAt,
  flightStartUrl,
} from "./helpers/save-fixtures.js";
import type { FixturePose } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";

/** A correctness bound for a probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;

/**
 * Up to two seeded Continues per test, each a load, a reload and the settle,
 * bounded by `SLOW`; no launch is played.
 */
test.setTimeout(6 * SLOW);

/** The hooked URL on the manual clock, so the installed pose does not move. */
const HOOKED = "/?test=1&clock=manual";

/**
 * A pose well outside the Lave station's corridor, with a unit orientation
 * that is not the identity (normalizing it changes no component) and a
 * nonzero speed, so the restore record proves every field.
 */
const POSE: FixturePose = {
  position: [-43_460.5, 53_368.25, -425_704.125],
  orientation: [0.5, 0.5, -0.5, 0.5],
  speed: 120,
};

const LAVE = systemByName("Lave");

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

/** Wait until the Continue has installed the in-flight session. */
async function waitInFlight(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      window.__wegolite?.mode === "inFlight" &&
      window.__wegolite.restore !== undefined &&
      window.__wegolite.economy !== undefined,
    undefined,
    { timeout: SLOW },
  );
}

/** Wait until the Continue has installed the docked session. */
async function waitDocked(page: Page): Promise<void> {
  await expect(page.locator("#docked")).toBeVisible({ timeout: SLOW });
  await page.waitForFunction(
    () => window.__wegolite?.mode === "docked",
    undefined,
    { timeout: SLOW },
  );
}

/**
 * The run was clean: no request left the origin or was not a GET, no console
 * error, no page error, no warning from our code or the renderer library.
 */
function expectClean(
  network: readonly NetworkOffence[],
  consoleProblems: ConsoleProblems,
): void {
  expect(
    network.map((offence) => `${offence.method} ${offence.url}`),
    "requests that left the origin or were not GET (D-17)",
  ).toEqual([]);
  expect(consoleProblems.errors, "console errors").toEqual([]);
  expect(consoleProblems.pageErrors, "uncaught page errors").toEqual([]);
  expect(
    consoleProblems.warnings.filter((entry) => /Wegolite|THREE\./.test(entry)),
    "warnings from Wegolite or Three.js",
  ).toEqual([]);
}

/** The pose fields of the restore record, without its clock. */
function restoredPose(probe: WegoliteProbe): unknown {
  const restore = probe.restore;
  if (restore === undefined) return undefined;
  return {
    mode: restore.mode,
    systemId: restore.systemId,
    position: restore.position,
    orientation: restore.orientation,
    speed: restore.speed,
  };
}

test("a hooked Continue of a docked fixture with a descriptor starts in flight at the exact pose, untainted", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  const { save, flight } = flightStartAt("Lave", POSE, "Diso");

  await continueAt(page, flightStartUrl(HOOKED, flight), save);
  await waitInFlight(page);

  const probe = await getProbe(page);
  expect({
    mode: probe.mode,
    restore: restoredPose(probe),
    tainted: probe.test?.tainted,
  }).toEqual({
    mode: "inFlight",
    restore: {
      mode: "inFlight",
      systemId: LAVE.id,
      position: POSE.position,
      orientation: POSE.orientation,
      speed: POSE.speed,
    },
    tainted: false,
  });
  expectClean(network, consoleProblems);
});

test("the same fixture Continues docked at Lave without the hook and without a descriptor", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  const { save, flight } = flightStartAt("Lave", POSE, "Diso");

  // The descriptor without `test=1` is ignored: no link starts in flight.
  await continueAt(page, flightStartUrl("/?clock=manual", flight), save);
  await waitDocked(page);
  const unhooked = await getProbe(page);
  expect({
    mode: unhooked.mode,
    restore: restoredPose(unhooked),
    hook: unhooked.test,
    market: unhooked.economy?.marketSystemId,
  }).toEqual({
    mode: "docked",
    restore: undefined,
    hook: undefined,
    market: LAVE.id,
  });

  // The hook without a descriptor is an ordinary docked Continue.
  await continueAt(page, HOOKED, save);
  await waitDocked(page);
  const plain = await getProbe(page);
  expect({
    mode: plain.mode,
    restore: restoredPose(plain),
    tainted: plain.test?.tainted,
    market: plain.economy?.marketSystemId,
  }).toEqual({
    mode: "docked",
    restore: undefined,
    tainted: false,
    market: LAVE.id,
  });
  expectClean(network, consoleProblems);
});

test("a seam start from a docked save with cargo holds that cargo in pods, as after a launch", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  const save = dockedSaveAt("Lave", {
    cargo: [{ key: "food", quantity: 2 }],
  });

  await continueAt(page, flightStartUrl(HOOKED, formatFlightStart(POSE)), save);
  await waitInFlight(page);

  const probe = await getProbe(page);
  const food = { commodity: "food", amount: 1 };
  // `cargo` publishes the manifest docking would produce (the safe plus every
  // held pod), so the two tonnes read once there: a hold loaded twice reads 4.
  expect({
    pods: probe.economy?.pods,
    food: probe.economy?.cargo["food"],
    holdPods: probe.economy?.holdPods,
  }).toEqual({ pods: [food, food], food: 2, holdPods: 2 });
  expectClean(network, consoleProblems);
});

test("a malformed descriptor fails the start on the boot failure surface, without a console line", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  const { save } = flightStartAt("Lave", POSE, "Diso");

  await continueAt(page, flightStartUrl(HOOKED, "1,2,3"), save);
  const failure = page.locator("#failure");
  await expect(failure).toBeVisible({ timeout: SLOW });
  await expect(failure).toContainText(
    `Wegolite could not start: ${FLIGHT_START_INVALID}`,
  );
  expect(await page.evaluate(() => window.__wegolite?.ready)).toBe(false);
  expectClean(network, consoleProblems);
});

/** Every `.js` file directly under `dir`. A missing directory throws, so a vacuous scan fails. */
function jsFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".js"))
    .map((name) => join(dir, name));
}

// The positive control of the production smoke's scan: the browser-test bundle
// this config serves (dist/, `npm run build:e2e`) carries the seam, so the same
// marker scan can see it. Source maps are not scanned: they carry the public
// source by design.
test("the browser-test bundle carries the flight-start seam (positive control)", () => {
  const files = jsFiles(join(process.cwd(), "dist", "assets"));
  expect(files.length).toBeGreaterThan(0);
  expect(
    files.some((file) =>
      readFileSync(file, "utf8").includes(FLIGHT_START_INVALID),
    ),
  ).toBe(true);
});
