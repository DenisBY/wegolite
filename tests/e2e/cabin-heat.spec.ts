// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Cabin heat, the sun skim and the dive in the real browser bundle (Phase 30
 * plan 11; DEATH-05, DEATH-07, DEATH-08, CBT-13, QUAL-15, QUAL-16).
 *
 * Every flight starts at Lave through the `?test=1` flight-start seam on the
 * manual clock and is stepped with `advanceTicks`, so what the Node tests prove
 * about heat, fuel and air (`tests/sim/combat/heat-death.test.ts`,
 * `tests/app/session/sun-skim.scenario.test.ts`) also happens in the bundle a
 * player's browser runs: the session driver, the render driver's message rows,
 * the HUD's scoop state, the status page and the game-over page.
 *
 * - The sun: a ship left at 1.02 sun radii with speed 0 heats from 60 degrees,
 *   shows "Cabin overheating" once the cabin has passed half of the CT gauge,
 *   reads red on the status page above 0.9 of the gauge, and burns up with the
 *   culprit `sun` ("Burned up near the sun").
 * - The skim: a ship with Fuel Scoops at 1.10 sun radii flying along the
 *   surface at 350 m/s gains whole tenths up to a full tank with the scoop
 *   state `active` and "Fuel scoop active." in the rows; moved out to three
 *   radii it stops, and the text goes.
 * - The air: a level flight 4 km over the planet at 350 m/s heats the cabin, and
 *   the altitude hint comes once.
 * - The dive: a ship 700 m over the planet flying straight down at 350 m/s dies
 *   there with the culprit `planet` ("Crashed into the planet").
 *
 * Every wait reads a probe field or the DOM; no screenshot is taken and no
 * pixel is read (D-08). The times of the Node tests are not repeated: only the
 * order of the events and the bounds that a player sees. Every case asserts the
 * network guard and a console guard with no allowance for our own code.
 * `expectCleanRun` is not used, as in `tests/e2e/flight-start.spec.ts`: its
 * engine allowlist pins SwiftShader's ReadPixels stall hint to the bare origin,
 * and these sessions run under a query string.
 */

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import type { WegoliteDeathProbe } from "../../src/app/probe.js";
import {
  add,
  cross,
  normalizeVec,
  quatFromUnitVectors,
  scale,
  sub,
  vec,
} from "../../src/sim/math.js";
import type { Vec3 } from "../../src/sim/math.js";
import { watchConsole, watchNetwork } from "./helpers/guards.js";
import type { ConsoleProblems, NetworkOffence } from "./helpers/guards.js";
import { press, waitForReady } from "./helpers/probe.js";
import { flightStartAt, flightStartUrl } from "./helpers/save-fixtures.js";
import type { FixturePose } from "./helpers/save-fixtures.js";
import { writeRaw } from "./helpers/save-store.js";
import { laveFixture } from "../helpers/lave.js";

/** A correctness bound for a probe wait (the SwiftShader loop is slow). */
const SLOW = 30_000;

/** A flight is up to a few dozen steps of a few hundred ticks each. */
test.setTimeout(240_000);

/** The hooked URL on the manual clock: traffic off, nothing moves by itself. */
const HOOKED = "/?test=1&clock=manual";

/** One simulated second, at the fixed 120 Hz step. */
const SECOND = 120;

const WARNING = "Cabin overheating";
const SKIM_TEXT = "Fuel scoop active.";
const ALTITUDE_HINT =
  "ALT: altitude — fly slowly near a planet, or the ship overheats";

/** Half of the CT gauge, and the 0.9 of it at which the status turns red. */
const WARNING_LEVEL = 128;
const RED_LEVEL = 0.9 * 256;
/** The cabin temperature above which the ship burns. */
const BURN_LEVEL = 256;

const { layout } = laveFixture();
const SUN = layout.sun.position;
const SUN_RADIUS = layout.sun.radius;
/** From the sun to the planet: a direction with no station or traffic on it. */
const TOWARD_PLANET = normalizeVec(sub(layout.planet.position, SUN));

/** A unit vector at right angles to `radial`, along the surface. */
function alongSurface(radial: Vec3): Vec3 {
  const reference = Math.abs(radial.y) < 0.9 ? vec(0, 1, 0) : vec(1, 0, 0);
  return normalizeVec(cross(radial, reference));
}

/**
 * A pose at `position` whose nose points along `nose`, flying at `speed`: the
 * ship's nose is its local minus Z (`src/render/sync.ts`).
 */
function poseAt(position: Vec3, nose: Vec3, speed: number): FixturePose {
  const q = quatFromUnitVectors(vec(0, 0, -1), nose);
  return {
    position: [position.x, position.y, position.z],
    orientation: [q.w, q.x, q.y, q.z],
    speed,
  };
}

/** `radii` sun radii from the sun's centre, on the planet's side. */
function sunPosition(radii: number): Vec3 {
  return add(SUN, scale(TOWARD_PLANET, radii * SUN_RADIUS));
}

/** Left still at 1.02 sun radii: the ship has nothing but the sun to heat it. */
const SUN_REST = poseAt(sunPosition(1.02), vec(0, 0, -1), 0);

/** Along the surface at 1.10 sun radii and 350 m/s, inside the skim zone. */
const SKIM = poseAt(sunPosition(1.1), alongSurface(TOWARD_PLANET), 350);

/**
 * Level 4 km over the planet at 350 m/s, on the side away from the station:
 * below the 4,013 m under which level flight in the air burns the ship at Lave
 * (plan 30-02), so the cabin heats at once.
 */
const DIVE_RADIAL = normalizeVec(
  sub(layout.planet.position, layout.station.position),
);
const AIR = poseAt(
  add(layout.planet.position, scale(DIVE_RADIAL, layout.planet.radius + 4_000)),
  alongSurface(DIVE_RADIAL),
  350,
);

/**
 * Straight down on the planet from 700 m over it at 350 m/s: contact comes at
 * step 215 (measured in Node, 2026-12-21). From 2,000 m and higher the ship
 * burns up in the air first, which is another story.
 */
const CRASH = poseAt(
  add(layout.planet.position, scale(DIVE_RADIAL, layout.planet.radius + 700)),
  scale(DIVE_RADIAL, -1),
  350,
);

/** Wait until the session loop has run at least `count` more frames. */
async function waitForFrames(page: Page, count: number): Promise<void> {
  const start = await page.evaluate(() => window.__wegolite?.frames ?? 0);
  await page.waitForFunction(
    (target) => (window.__wegolite?.frames ?? 0) >= target,
    start + count,
    { timeout: SLOW },
  );
}

/** Step `n` manual ticks, then let two frames publish the probe. */
async function advance(page: Page, n: number): Promise<void> {
  await page.evaluate(
    (count) => window.__wegolite?.test?.advanceTicks(count),
    n,
  );
  await waitForFrames(page, 2);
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

/** A flight at Lave from `pose`, started and waited for. */
async function startFlight(
  page: Page,
  pose: FixturePose,
  options: Parameters<typeof flightStartAt>[3] = {},
): Promise<void> {
  const { save, flight } = flightStartAt("Lave", pose, undefined, options);
  await continueAt(page, flightStartUrl(HOOKED, flight), save);
  await waitInFlight(page);
  await waitForFrames(page, 3);
}

/** What the probe shows after the last drawn frame. */
interface Reading {
  readonly mode: string;
  readonly cabin: number;
  readonly fuel: number;
  readonly scoop: string;
  readonly rows: readonly string[];
  readonly death: WegoliteDeathProbe["cause"] | undefined;
}

async function read(page: Page): Promise<Reading> {
  return page.evaluate(() => {
    const probe = window.__wegolite;
    return {
      mode: probe?.mode ?? "",
      cabin: probe?.combat?.cabinTemp ?? Number.NaN,
      fuel: probe?.economy?.fuel ?? Number.NaN,
      scoop: probe?.hud.scoop ?? "",
      rows: probe?.hud.messageRows ?? [],
      death: probe?.death?.cause,
    };
  });
}

/** The message rows as one line: a wrapped text reads whole, as `cutsOf` joins it. */
function joined(rows: readonly string[]): string {
  return rows
    .map((row) => row.trimEnd())
    .filter((row) => row !== "")
    .join(" ");
}

/** How often `text` stands in the message rows. */
function timesIn(text: string, rows: readonly string[]): number {
  return joined(rows).split(text).length - 1;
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

/** The value of the status page's field `label`, read from the live panel. */
async function statusField(page: Page, label: string): Promise<string> {
  return page.evaluate((wanted) => {
    const cells = [
      ...document.querySelectorAll(
        "#flight-status [data-status-fields] dt, #flight-status [data-status-fields] dd",
      ),
    ].map((node) => node.textContent ?? "");
    for (let index = 0; index + 1 < cells.length; index += 2) {
      if (cells[index] === wanted) return cells[index + 1] ?? "";
    }
    return "";
  }, label);
}

test("a ship left near the sun heats, is warned, turns red and burns up", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await startFlight(page, SUN_REST);

  let reading = await read(page);
  expect(reading.mode).toBe("inFlight");
  expect(reading.cabin, "the cabin starts cool").toBeCloseTo(60, 0);
  const seen = [reading.cabin];

  // The cabin rises, and the line comes once it has passed half of the gauge,
  // not before.
  for (let step = 0; step < 40 && reading.cabin < WARNING_LEVEL; step += 1) {
    expect(
      joined(reading.rows),
      `no warning at ${String(reading.cabin)}`,
    ).not.toContain(WARNING);
    await advance(page, reading.cabin < 100 ? 10 * SECOND : 2 * SECOND);
    reading = await read(page);
    seen.push(reading.cabin);
  }
  expect(reading.cabin).toBeGreaterThanOrEqual(WARNING_LEVEL);
  expect(reading.cabin).toBeLessThan(BURN_LEVEL);
  expect(joined(reading.rows)).toContain(WARNING);

  // Then it climbs to the red alert's level, still alive.
  for (let step = 0; step < 60 && reading.cabin <= RED_LEVEL; step += 1) {
    await advance(page, reading.cabin < 190 ? 10 * SECOND : 2 * SECOND);
    reading = await read(page);
    seen.push(reading.cabin);
  }
  expect(reading.cabin).toBeGreaterThan(RED_LEVEL);
  expect(reading.cabin).toBeLessThan(BURN_LEVEL);
  expect(reading.mode).toBe("inFlight");
  expect(reading.death).toBeUndefined();
  expect(seen, "the cabin only rose").toEqual([...seen].sort((a, b) => a - b));

  // The status page reads the live condition: red above 0.9 of the gauge.
  await press(page, "F5");
  await expect(page.locator("#flight-status")).toBeVisible({ timeout: SLOW });
  await expect
    .poll(() => statusField(page, "Condition"), { timeout: SLOW })
    .toBe("Red");
  await press(page, "Escape");
  await expect(page.locator("#flight-status")).toBeHidden({ timeout: SLOW });

  // Above 256 degrees the ship dies of the heat, and the sun is named.
  for (let step = 0; step < 30 && reading.mode !== "dead"; step += 1) {
    await advance(page, 2 * SECOND);
    reading = await read(page);
  }
  expect(reading.mode).toBe("dead");
  expect(reading.death).toEqual({ damage: "heat", culprit: "sun" });
  await expect(
    page.locator('#game-over [data-game-over-line="cause"]'),
  ).toHaveText("Burned up near the sun", { timeout: SLOW });

  expectClean(network, consoleProblems);
});

test("a ship with Fuel Scoops gains fuel at the sun, with the indicator and the text, until its tank is full", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await startFlight(page, SKIM, {
    equipment: ["EQ_FUEL_SCOOPS"],
    fuel: 60,
  });

  expect((await read(page)).fuel, "the tank starts at 6.0 LY").toBe(60);

  // After a second whole tenths are in the tank and the sign is up.
  await advance(page, SECOND);
  let reading = await read(page);
  expect(Number.isInteger(reading.fuel)).toBe(true);
  expect(reading.fuel).toBeGreaterThan(60);
  expect(reading.fuel).toBeLessThan(70);
  expect(reading.scoop).toBe("active");
  expect(joined(reading.rows)).toContain(SKIM_TEXT);

  // After four the tank is full, exactly, and the scoop is ready again.
  await advance(page, 3 * SECOND);
  reading = await read(page);
  expect(reading.fuel).toBe(70);
  expect(reading.scoop).toBe("ready");

  // It stays full, and the text is gone a second after the last tenth.
  await advance(page, SECOND);
  reading = await read(page);
  expect(reading.fuel).toBe(70);
  expect(reading.scoop).toBe("ready");
  expect(joined(reading.rows)).not.toContain(SKIM_TEXT);

  expectClean(network, consoleProblems);
});

test("the fuel and the text stop when the ship leaves the sun", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await startFlight(page, SKIM, {
    equipment: ["EQ_FUEL_SCOOPS"],
    fuel: 10,
  });

  await advance(page, SECOND);
  let reading = await read(page);
  expect(reading.fuel, "it skims").toBeGreaterThan(10);
  expect(reading.scoop).toBe("active");
  expect(joined(reading.rows)).toContain(SKIM_TEXT);

  // Three radii out nothing flows: the hook places the ship, one tick lets
  // every fuel event of the skim reach the tank, and two seconds follow.
  const far = sunPosition(3);
  await page.evaluate(
    ({ x, y, z }) => window.__wegolite?.test?.setPosition(x, y, z),
    far,
  );
  await advance(page, 1);
  const kept = (await read(page)).fuel;
  expect(kept).toBeGreaterThan(10);
  expect(kept).toBeLessThan(70);

  await advance(page, 2 * SECOND);
  reading = await read(page);
  expect(reading.fuel, "no fuel comes in").toBe(kept);
  expect(reading.scoop).toBe("ready");
  expect(joined(reading.rows)).not.toContain(SKIM_TEXT);

  expectClean(network, consoleProblems);
});

test("a fast level flight low over the planet heats the cabin, and the altitude hint comes once", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await startFlight(page, AIR);

  // The hint is posted on the first frames, before the clock has moved, and
  // it is the one text of its kind in the rows.
  let reading = await read(page);
  expect(reading.cabin).toBeCloseTo(60, 0);
  expect(timesIn(ALTITUDE_HINT, reading.rows)).toBe(1);

  // After three seconds the air has heated the cabin well past 100 degrees.
  await advance(page, 3 * SECOND);
  reading = await read(page);
  expect(reading.mode).toBe("inFlight");
  expect(reading.cabin).toBeGreaterThan(100);
  expect(timesIn(ALTITUDE_HINT, reading.rows)).toBe(1);

  // Its four seconds are over, and it does not come again.
  await advance(page, 2 * SECOND);
  reading = await read(page);
  expect(reading.mode).toBe("inFlight");
  expect(timesIn(ALTITUDE_HINT, reading.rows)).toBe(0);

  expectClean(network, consoleProblems);
});

test("a ship that dives into the planet crashes, and the page says so", async ({
  page,
  context,
  baseURL,
}) => {
  const network = watchNetwork(context, baseURL ?? "");
  const consoleProblems = watchConsole(page);
  await startFlight(page, CRASH);

  let reading = await read(page);
  expect(reading.mode).toBe("inFlight");

  // Contact comes within two seconds; the bound leaves room, not a wait.
  for (let step = 0; step < 5 && reading.mode !== "dead"; step += 1) {
    await advance(page, SECOND);
    reading = await read(page);
  }
  expect(reading.mode).toBe("dead");
  expect(reading.death).toEqual({ damage: "stellar", culprit: "planet" });
  await expect(
    page.locator('#game-over [data-game-over-line="cause"]'),
  ).toHaveText("Crashed into the planet", { timeout: SLOW });

  expectClean(network, consoleProblems);
});
