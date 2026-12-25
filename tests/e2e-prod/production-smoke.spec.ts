// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The production-bundle smoke (v2.4 milestone audit integration WARNING, quick
 * task 261212-do6).
 *
 * Every other browser spec runs the browser-test bundle (NPC traffic off by
 * default) and turns features on with `?test=1&...`. This one runs the bundle
 * players get, built by `npm run build` with vite.config.ts
 * (playwright.prod.config.ts), and opens `/` with no URL flag, so the session
 * takes the production defaults: traffic on, the priority AI on, repopulation
 * on. It proves the game boots to the title, a New Game launches from the
 * station into a populated system, the AI's tables load, and the run is clean.
 *
 * Evidence is the probe (`window.__wegolite`, which every bundle publishes; only
 * its `test` member is hook-only) and the page's own requests, never a pixel
 * (D-08).
 *
 * The settings are seeded with `launchSeen: true`, written by the production
 * `saveSettings`, before the first navigation. It is a player setting, not a URL
 * flag or a build define, and touches neither traffic, AI nor repopulation;
 * without it the first launch cannot be skipped and alone takes about 70 s on CI.
 *
 * The priority AI is observed through the network: the role-to-AI table
 * (auto-ai-map) and the role categories are split into their own chunks, which
 * `loadSessionContent` fetches only with traffic and the AI both on
 * (src/app/session/start-session.ts). The probe does not expose the AI setting.
 *
 * The population is read from `probe.sim.entities` against a floor that a
 * traffic-off world cannot reach (`POPULATED_FLOOR`). A ship on the scanner is
 * not asserted: in a 300 s remote sample of this bundle (2026-12-12) no NPC came
 * within scanner range of Lave's station in 180 s of straight-line flight from
 * the launch, so the scanner is no evidence of traffic in a short run.
 *
 * Repopulation is not observed directly: the repopulator's first group needs
 * over 70 s of game time (tests/e2e/repopulation.spec.ts). Without the hook it
 * is `traffic && ai`, pinned by tests/app/session/test-flags.test.ts, and its
 * arming and firing in the production combination by
 * tests/app/session/repop-session.test.ts; this spec proves both of its inputs
 * in the shipped bundle.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { watchConsole, watchNetwork } from "../e2e/helpers/guards.js";
import { getProbe, press, waitForReady } from "../e2e/helpers/probe.js";
import { startNewGame } from "../e2e/helpers/title.js";
import { FLIGHT_START_INVALID } from "../../src/app/session/flight-start.js";
import { MISSILE_LAUNCH_SEAM_INVALID } from "../../src/app/session/missile-launch-seam.js";
import { SETTINGS_KEY, defaults } from "../../src/settings/schema.js";
import { saveSettings } from "../../src/settings/store.js";

/** One inner probe or DOM wait; a correctness bound, not a performance claim. */
const SLOW = 60_000;

/**
 * The chunks `loadSessionContent` fetches with traffic on (the NPC catalogue),
 * and with traffic and the AI on (the two AI tables). The check is positive, so
 * a renamed chunk fails it loudly; it cannot pass vacuously.
 */
const TRAFFIC_CHUNKS: readonly { name: string; pattern: RegExp }[] = [
  { name: "the NPC catalogue", pattern: /^\/assets\/ships-npc-[^/]+\.js$/ },
  {
    name: "the role-to-AI table",
    pattern: /^\/assets\/auto-ai-map-[^/]+\.js$/,
  },
  {
    name: "the role categories",
    pattern: /^\/assets\/role-categories-[^/]+\.js$/,
  },
];

/**
 * The live NPC entities a populated Lave must exceed right after the launch.
 *
 * Baseline: a traffic-off world at Lave in flight has 0 (`probe.sim.entities`
 * never counts the five static entities or the player; tests/e2e/tick-hook.spec.ts
 * pins 0 after a launch and 600 ticks with traffic off). The populated Lave has
 * 28: tests/e2e/traffic.spec.ts pins 28 for the hook's traffic world, and the
 * shipped bundle had 28 at launch in the remote runs of 2026-12-12. The floor is
 * the baseline plus 10: no traffic-off world, nor a stray entity or a single
 * small group, reaches it, while it leaves room below 28 for a population whose
 * draws or AI change its exact count.
 */
const TRAFFIC_OFF_ENTITIES = 0;
const POPULATED_FLOOR = TRAFFIC_OFF_ENTITIES + 10;

/**
 * Warnings from our own code or the renderer library (the journeys' rule in
 * guards.ts). `expectCleanRun` is not used: its engine-warning allowlist pins
 * the 4173 origin.
 */
const OWN_WARNING = /Wegolite|THREE\./;

/** A DOM `Storage` over a map, so the production writer can build the blob in Node. */
class MemoryStorage implements Storage {
  [name: string]: unknown;
  readonly #items = new Map<string, string>();

  get length(): number {
    return this.#items.size;
  }

  clear(): void {
    this.#items.clear();
  }

  getItem(key: string): string | null {
    return this.#items.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.#items.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.#items.delete(key);
  }

  setItem(key: string, value: string): void {
    this.#items.set(key, value);
  }
}

/** The settings blob of a player who has seen the launch, as the game writes it. */
function launchSeenSettings(): string {
  const storage = new MemoryStorage();
  saveSettings({ ...defaults(), launchSeen: true }, storage);
  const blob = storage.getItem(SETTINGS_KEY);
  if (blob === null) {
    throw new Error(`saveSettings wrote no ${SETTINGS_KEY} blob.`);
  }
  return blob;
}

/** Wait until the launch pre-roll runs (the sim still docked). */
async function waitForPreRoll(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const probe = window.__wegolite;
      return (
        probe !== undefined &&
        probe.ready === true &&
        probe.mode === "docked" &&
        probe.launch.preRolling
      );
    },
    undefined,
    { timeout: SLOW },
  );
}

/** Wait until the probe reads `mode`. */
async function waitForMode(page: Page, mode: string): Promise<void> {
  await page.waitForFunction(
    (expected) => {
      const probe = window.__wegolite;
      return (
        probe !== undefined && probe.ready === true && probe.mode === expected
      );
    },
    mode,
    { timeout: SLOW },
  );
}

test("the production bundle with no URL flag boots, launches into a system with traffic and the priority AI, and runs clean", async ({
  page,
  baseURL,
}) => {
  // A correctness bound: CI renders on SwiftShader 2.5 to 3 times slower than
  // the remote machine (todo 2026-11-16-ci-e2e-timeout-margins, 60 % rule).
  // The measured remote duration is the claim.
  test.setTimeout(240_000);
  if (baseURL === undefined) {
    throw new Error("playwright.prod.config.ts sets no baseURL.");
  }
  const origin = new URL(baseURL).origin;

  // a. Guards and recorders before any navigation.
  const network = watchNetwork(page.context(), baseURL);
  const consoleProblems = watchConsole(page);
  const responses: { path: string; status: number }[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === origin) {
      responses.push({ path: url.pathname, status: response.status() });
    }
  });
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: SETTINGS_KEY, value: launchSeenSettings() },
  );

  // b. The title, with no hook in the shipped bundle.
  await page.goto("/");
  await waitForReady(page);
  await expect(page.locator("#title-start")).toBeVisible({ timeout: SLOW });
  const title = await getProbe(page);
  expect(title.mode).toBe("menu");
  expect(title.test, "the shipped bundle exposes no test hook").toBeUndefined();

  // c. A New Game, docked, with the seeded launchSeen in effect.
  await startNewGame(page);
  await expect(page.locator("#docked")).toBeVisible({ timeout: SLOW });
  const docked = await getProbe(page);
  expect(docked.mode).toBe("docked");
  expect(
    docked.launch.seen,
    "the launchSeen seed took, so the launch can be skipped",
  ).toBe(true);

  // d. Launch, skip it in the pre-roll, and reach flight.
  await page.click('button[data-action="launch"]');
  await waitForPreRoll(page);
  await press(page, "Space");
  await waitForMode(page, "inFlight");

  // e. The production defaults in flight.
  const flight = await getProbe(page);
  const sim = flight.sim;
  if (sim === undefined) {
    throw new Error("probe.sim is absent in flight.");
  }
  expect(sim.traffic, "the production default has NPC traffic on").toBe(true);
  expect(sim.clock, "the production default runs the real-time clock").toBe(
    "realtime",
  );
  expect(sim.worldLive, "the production session has a live world").toBe(true);
  expect(
    sim.entities,
    "the production default populates the system",
  ).toBeGreaterThan(0);
  expect(
    flight.test,
    "the shipped bundle exposes no test hook",
  ).toBeUndefined();

  // f. A populated system: more live NPC entities than a traffic-off world.
  expect(
    sim.entities,
    "the production default populates Lave beyond a traffic-off world",
  ).toBeGreaterThan(POPULATED_FLOOR);

  // g. The traffic and AI chunks, fetched by the production session.
  for (const chunk of TRAFFIC_CHUNKS) {
    const fetched = responses.filter((response) =>
      chunk.pattern.test(response.path),
    );
    expect(
      fetched.length,
      `${chunk.name} fetched by the production session`,
    ).toBeGreaterThan(0);
    expect(
      fetched.map((response) => response.status),
      `${chunk.name} fetched by the production session`,
    ).toEqual(fetched.map(() => 200));
  }

  // h. A clean run: same-origin GETs only (D-17), no error, no own warning.
  expect(
    network.map((offence) => `${offence.method} ${offence.url}`),
    "requests that left the origin or were not GET (D-17)",
  ).toEqual([]);
  expect(consoleProblems.errors, "console errors").toEqual([]);
  expect(consoleProblems.pageErrors, "uncaught page errors").toEqual([]);
  expect(
    consoleProblems.warnings.filter((entry) => OWN_WARNING.test(entry)),
    "warnings from Wegolite or Three.js",
  ).toEqual([]);
});

/**
 * The bundle this config's webServer built (`npm run build -- --outDir
 * node_modules/.wegolite-prod`, playwright.prod.config.ts).
 */
const PROD_ASSETS = join(
  process.cwd(),
  "node_modules",
  ".wegolite-prod",
  "assets",
);

/**
 * The leading text of every flight-start seam failure: a string literal that
 * ships whenever the seam does. Imported from the seam itself, the source the
 * positive control in tests/e2e/flight-start.spec.ts reads too, so the two can
 * never look for different text (code review WR-T03).
 */
const FLIGHT_START_MARKER = FLIGHT_START_INVALID;

/**
 * A string the production bundle must ship (the boot failure of src/main.ts),
 * so a scan of the wrong files cannot pass.
 */
const SHIPPED_MARKER = "Wegolite: galaxy 0 has no Lave record";

// Phase 26.1, D-14: the production bundle compiles the `?test=1` flight-start
// seam out (vite.config.ts defines __WEGOLITE_FLIGHT_START__ false), so its
// marker is in no JavaScript file. Source maps are not scanned: they carry the
// public source by design (tests/e2e/hyperspace-failure.spec.ts). The positive
// control on the browser-test bundle is in tests/e2e/flight-start.spec.ts.
test("the production bundle contains no flight-start seam", () => {
  const files = readdirSync(PROD_ASSETS)
    .filter((name) => name.endsWith(".js"))
    .map((name) => join(PROD_ASSETS, name));
  const code = files.map((file) => readFileSync(file, "utf8"));

  // Vacuity guards: there are bundles, and they are the game's.
  expect(files.length).toBeGreaterThan(0);
  expect(code.some((text) => text.includes(SHIPPED_MARKER))).toBe(true);

  expect(
    files.filter((_, index) => code[index]?.includes(FLIGHT_START_MARKER)),
    "JavaScript files that carry the flight-start seam",
  ).toEqual([]);
});

/** The hook members of the missile tests, which only the test bundles have. */
const MISSILE_HOOK_MEMBERS: readonly string[] = [
  "launchTestMissile",
  "stageTestBursts",
  "missileCounts",
];

// Phase 35, plan 35-08: the missile test launch is compiled out the same way
// (vite.config.ts defines __WEGOLITE_MISSILE_LAUNCH__ false). Two texts prove
// it: the seam's warning, and the name of the hook member, which both of its
// registrations would ship, because property names are not shortened (the name
// of another member is the control). The staged bursts and the counts of plan
// 35-22 are behind the same define, so their names prove the same. The positive
// control on the browser-test bundle is in plan 35-15's spec, which launches a
// missile through the hook.
test("the production bundle contains no missile test launch", () => {
  const files = readdirSync(PROD_ASSETS)
    .filter((name) => name.endsWith(".js"))
    .map((name) => join(PROD_ASSETS, name));
  const code = files.map((file) => readFileSync(file, "utf8"));

  // Vacuity guards: these are the game's bundles, with the hook's member names.
  for (const shipped of [SHIPPED_MARKER, "spawnTestCapsules"]) {
    expect(
      code.some((text) => text.includes(shipped)),
      shipped,
    ).toBe(true);
  }

  for (const marker of [MISSILE_LAUNCH_SEAM_INVALID, ...MISSILE_HOOK_MEMBERS]) {
    expect(
      files.filter((_, index) => code[index]?.includes(marker)),
      `JavaScript files that carry "${marker}"`,
    ).toEqual([]);
  }
});

// `?test=1` works on the deployed site, so the URL flag alone would hand the
// launch to every visitor (T-35-23).
test("the production bundle's test hook has no missile launch", async ({
  page,
}) => {
  // The bound of the boot test above, for the same slow CI renderer.
  test.setTimeout(240_000);
  await page.goto("/?test=1");
  await waitForReady(page);
  await startNewGame(page);
  await page.waitForFunction(
    () => window.__wegolite?.test !== undefined,
    undefined,
    { timeout: SLOW },
  );

  const members = await page.evaluate(() =>
    Object.keys(window.__wegolite?.test ?? {}),
  );

  expect(members).toContain("advanceTicks");
  expect(
    members.filter((member) => MISSILE_HOOK_MEMBERS.includes(member)),
    "missile members of the production hook",
  ).toEqual([]);
});
