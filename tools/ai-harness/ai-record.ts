// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The priority-AI recorder (Phase 23, plan 23-03, ROADMAP "First plan"): run
 * Oolite's own `Resources/Scripts/oolite-priorityai.js` and the role AIs under
 * `Resources/AIs/` (pin 7437f22), unmodified, in `node:vm` against the stub
 * engine of `ai-host.ts`, and write what they did as strict fixtures under
 * `tests/oracles/ai/fixtures/`.
 *
 * `vm` is not a security boundary. It is used here only on the seven fixed,
 * pinned, GPL-licensed files of `AI_SCRIPT_SHA256`, read from the
 * operator-supplied `OOLITE_SRC` directory; every file is checked against its
 * recorded digest before any of them runs (`AiPinError`), so a tampered or
 * moved checkout never produces a fixture. Every entry into Oolite code goes
 * through `runInContext` with a positive integer `timeout`. Dev-only: nothing
 * under `src/` or `public/` imports this module, and the harness sentinel rides
 * on every vm global.
 *
 * Usage (the pinned tree: `git -C <oolite checkout> archive 7437f22 src
 * Resources | tar -x -C /tmp/oolite-7437f22`, mounted read-only):
 *
 *   docker compose run --rm -e OOLITE_SRC=/oolite \
 *     -v /tmp/oolite-7437f22:/oolite:ro test \
 *     npx tsx tools/ai-harness/ai-record.ts --out tests/oracles/ai/fixtures --all
 *
 * `--scenario <id>` records one scenario. The CLI prints the written paths.
 *
 * The output is one line of JSON with sorted object keys and a final newline
 * (the fixture directory is in `.prettierignore`), so a rerun with the same
 * `OOLITE_SRC` is byte-identical.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  AI_LIBRARY_FILE,
  AI_ORACLE_PIN,
  AI_ROLE_FILES,
  AI_SCRIPT_FILES,
  AiFixtureSchema,
  type AiFixture,
  type AiRole,
  type AiValue,
  type FactChange,
  type Injection,
  type ShipFacts,
  type StationFacts,
  type WorldFacts,
} from "../../tests/oracles/ai/schema.js";
import { createAiHost, type AiHost } from "./ai-host.js";
import {
  callInContext,
  createAiContext,
  deliverInContext,
  readPinnedAiScripts,
  runPinnedScript,
  type AiContext,
} from "./load.js";

export { AiPinError } from "./load.js";

type Fn = (...args: unknown[]) => unknown;

/** A scenario-defined function: its body and the semantics a replay re-implements. */
export interface SyntheticFunction {
  readonly semantics: string;
  readonly fn: Fn;
}

/** One recordable scenario: the world, its script and the ticks it runs. */
export interface AiScenario {
  readonly id: string;
  readonly role: AiRole;
  readonly description: string;
  readonly ticks: { readonly first: number; readonly last: number };
  readonly facts: WorldFacts;
  readonly changes: readonly FactChange[];
  readonly injections: readonly Injection[];
  readonly startTicks: readonly {
    readonly ship: number;
    readonly tick: number;
  }[];
  readonly draws: readonly {
    readonly ship: number;
    readonly values: readonly number[];
  }[];
  readonly engineDraws: readonly {
    readonly ship: number;
    readonly values: readonly number[];
  }[];
  readonly synthetic: Readonly<Record<string, SyntheticFunction>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** JSON with object keys sorted at every level, no whitespace. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) => {
    if (isRecord(inner) && !Array.isArray(inner)) {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(inner).sort()) {
        sorted[key] = inner[key];
      }
      return sorted;
    }
    return inner;
  });
}

// --- the world facts of the scenarios --------------------------------------

/** The scenarios' system (synthetic facts: an agricultural system, id 7). */
const SYSTEM: WorldFacts["system"] = {
  id: 7,
  government: 3,
  economy: 5,
  isInterstellarSpace: false,
  neighbours: [],
};

/**
 * A GalCop main station at the origin, its dock 500.2561 m along +z
 * (`shipdata.plist`, `oolite_coriolis_dock`). The market holds the
 * `trade-goods.plist` export/import peaks and `price_economic` of the goods
 * the scenarios carry. `collisionRadius` is not read on the modelled paths.
 */
const MAIN_STATION: StationFacts = {
  id: 100,
  name: "Coriolis Station",
  allegiance: "galcop",
  isMainStation: true,
  scanClass: "CLASS_STATION",
  position: [0, 0, 0],
  orientation: [1, 0, 0, 0],
  port: [0, 0, 500.2561],
  portUp: [0, 1, 0],
  collisionRadius: 1000,
  bounty: 0,
  hasHostileTarget: false,
  target: null,
  market: {
    computers: { peak_export: 0, peak_import: 7, price_economic: 0.24 },
    food: { peak_export: 7, peak_import: 0, price_economic: 0.55 },
  },
};

/**
 * A plain trader on the far side of the station from its dock: inside scanner
 * range of the station (25,400 m), outside it from the dock (25,900 m), so the
 * docking request gets the pre-queue answer. Its hold carries computers, which
 * an agricultural market imports (`conditionCargoIsProfitableHere` is true).
 */
function trader(id: number, overrides: Partial<ShipFacts> = {}): ShipFacts {
  return {
    id,
    role: "trader",
    primaryRole: "trader",
    name: "Cobra Mark III",
    scanClass: "CLASS_NEUTRAL",
    status: "STATUS_IN_FLIGHT",
    behaviour: "BEHAVIOUR_IDLE",
    position: [0, 0, -25400],
    velocity: [0, 0, 0],
    speed: 0,
    maxSpeed: 350,
    energy: 256,
    maxEnergy: 256,
    accuracy: 5,
    bounty: 0,
    isPirate: false,
    alertCondition: 1,
    scannerRange: 25600,
    entityPersonality: 4242,
    hasHostileTarget: false,
    isFleeing: false,
    cargoSpaceCapacity: 20,
    cargoSpaceUsed: 10,
    cargoList: [{ commodity: "computers", quantity: 10 }],
    equipment: [],
    hasHyperspaceMotor: true,
    fuel: 7,
    homeSystem: 7,
    destinationSystem: 7,
    group: null,
    escorts: [],
    maxEscorts: 0,
    target: null,
    defenseTargets: [],
    aggressor: null,
    engine: {},
    ...overrides,
  };
}

function world(ships: ShipFacts[]): WorldFacts {
  return {
    ships,
    stations: [MAIN_STATION],
    groups: [],
    planet: { position: [0, 0, 400000], radius: 20000 },
    sun: { position: [0, 0, -900000], radius: 80000 },
    witchpoint: [0, 0, 0],
    system: SYSTEM,
    player: {
      roleWeights: [
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
        "player-unknown",
      ],
      score: 0,
    },
  };
}

/**
 * The draws of a trader's start and first wake: the constructor's
 * `playerRoleAssessment` (`:1200`, index 2 of eight), the `setPriorities` first
 * wake (`:578`, 0.5 s) and `configurationSelectRandomTradeStation` (`:4233`,
 * below 0.9: the main station).
 */
const TRADER_DRAWS: readonly number[] = [0.25, 0.5, 0.375];

const NO_SYNTHETIC: Readonly<Record<string, SyntheticFunction>> = {};

function scenario(
  fields: Omit<
    AiScenario,
    | "changes"
    | "injections"
    | "engineDraws"
    | "synthetic"
    | "startTicks"
    | "draws"
  > &
    Partial<
      Pick<
        AiScenario,
        | "changes"
        | "injections"
        | "engineDraws"
        | "synthetic"
        | "startTicks"
        | "draws"
      >
    >,
): AiScenario {
  const aiShips = fields.facts.ships.filter((s) => s.role !== "none");
  return {
    changes: [],
    injections: [],
    engineDraws: [],
    synthetic: NO_SYNTHETIC,
    startTicks: aiShips.map((s) => ({ ship: s.id, tick: fields.ticks.first })),
    draws: aiShips.map((s) => ({ ship: s.id, values: TRADER_DRAWS })),
    ...fields,
  };
}

// --- the scenarios ----------------------------------------------------------

export const AI_SCENARIOS: readonly AiScenario[] = [
  scenario({
    id: "trader/calm-dock",
    role: "trader",
    description:
      "A plain trader near a GalCop main station, no threats, its cargo profitable here: it starts, picks the main station on its first wake (templateReturnToBase falsebranch, behaviourReconsider), then takes the docking entry and calls requestDockingInstructions (the far-away pre-queue APPROACH answer, DockEntity.m:268-272).",
    ticks: { first: 0, last: 180 },
    facts: world([trader(1)]),
  }),
];

// --- recording --------------------------------------------------------------

/** Turn a recorded value back into the object the script receives. */
function materialise(
  host: AiHost,
  value: AiValue,
  functions: (name: string) => unknown,
): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => materialise(host, item, functions));
  }
  if ("ref" in value) {
    const id = /^#(\d+)$/.exec(value.ref)?.[1];
    if (id === undefined) {
      throw new Error(`cannot materialise ${value.ref}`);
    }
    return host.entity(Number(id));
  }
  if ("fn" in value) {
    return functions(value.fn);
  }
  if ("o" in value) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value.o)) {
      out[key] = materialise(host, inner, functions);
    }
    return out;
  }
  if ("v" in value || "u" in value || "num" in value) {
    throw new Error("scenario values carry no vectors or special numbers");
  }
  return value;
}

function runInjection(
  host: AiHost,
  role: AiContext,
  injection: Injection,
): void {
  const { ship, op } = injection;
  const controllerCall = (name: string, args: readonly unknown[]): void => {
    role.global.__harnessEvent = { name, args };
    callInContext(
      role,
      "this.oolite_priorityai[__harnessEvent.name].apply(this.oolite_priorityai, __harnessEvent.args)",
    );
  };
  const controller = host.controller(ship);
  const method = (name: string): unknown =>
    isRecord(controller) ? controller[name] : undefined;
  switch (op.kind) {
    case "setPriorities":
      host.inject(ship, op, () => {
        controllerCall("setPriorities", [materialise(host, op.list, method)]);
      });
      return;
    case "reconsiderIn":
      host.inject(ship, op, () => {
        controllerCall("reconsiderIn", [op.delta]);
      });
      return;
    case "reconsiderNow":
      host.inject(ship, op, () => {
        controllerCall("reconsiderNow", []);
      });
      return;
    case "event":
      host.inject(ship, op, () => undefined);
      host.deliver(
        "engine",
        ship,
        op.name,
        op.args.map((arg) => materialise(host, arg, method)),
      );
      return;
    default: {
      const exhaustive: never = op;
      throw new Error(`unknown injection ${String(exhaustive)}`);
    }
  }
}

/** Record one scenario from the pinned tree at `oolitesrc` and validate it. */
export function recordAiScenario(
  oolitesrc: string,
  definition: AiScenario,
): AiFixture {
  const scripts = readPinnedAiScripts(oolitesrc);
  const host = createAiHost({
    facts: definition.facts,
    draws: new Map(definition.draws.map((d) => [d.ship, d.values])),
    engineDraws: new Map(definition.engineDraws.map((d) => [d.ship, d.values])),
  });
  const pinned = (
    file: string,
  ): NonNullable<ReturnType<typeof scripts.get>> => {
    const script = scripts.get(file);
    if (script === undefined) {
      throw new Error(`${file} was not read`);
    }
    return script;
  };

  const library = createAiContext("library", host.globals, host.draw);
  runPinnedScript(library, pinned(AI_LIBRARY_FILE));
  // The engine runs a world script's startUp; the library's builds its comms table.
  callInContext(library, "this.startUp()");
  const synthetic: Record<string, Fn> = {};
  for (const [name, item] of Object.entries(definition.synthetic)) {
    synthetic[name] = item.fn;
  }
  host.installLibrary(library.global, synthetic);

  const roles = new Map<number, AiContext>();
  for (const ship of definition.facts.ships) {
    if (ship.role === "none") {
      continue;
    }
    const context = createAiContext(
      `ship-${String(ship.id)}`,
      { ...host.globals, ship: host.entity(ship.id) },
      host.draw,
    );
    runPinnedScript(context, pinned(AI_ROLE_FILES[ship.role]));
    roles.set(ship.id, context);
    host.bind(ship.id, {
      global: context.global,
      start: () => {
        callInContext(context, "this.aiStarted()");
      },
      wake: () => {
        callInContext(context, "this.aiAwoken()");
      },
      invoke: (name, args) => {
        deliverInContext(context, name, args);
      },
    });
  }

  const ids = host.aiShipIds();
  for (
    let tick = definition.ticks.first;
    tick <= definition.ticks.last;
    tick += 1
  ) {
    host.setTick(tick);
    for (const change of definition.changes) {
      if (change.tick === tick) {
        host.applyChange(change);
      }
    }
    for (const id of ids) {
      if (definition.startTicks.some((s) => s.ship === id && s.tick === tick)) {
        host.start(id);
      }
    }
    for (const injection of definition.injections) {
      if (injection.tick === tick) {
        const role = roles.get(injection.ship);
        if (role === undefined) {
          throw new Error(
            `injection into ship ${String(injection.ship)} without an AI`,
          );
        }
        runInjection(host, role, injection);
      }
    }
    for (const id of ids) {
      host.wakeIfDue(id);
    }
  }

  const missing = [...host.missing].sort();
  if (missing.length > 0) {
    throw new Error(
      `${definition.id}: the stub engine could not answer ${missing.join(", ")}`,
    );
  }
  const fixture = {
    header: {
      pin: AI_ORACLE_PIN,
      scripts: AI_SCRIPT_FILES.map((file) => {
        const script = pinned(file);
        return { file, sha256: script.sha256, lines: script.lines };
      }),
    },
    scenario: {
      id: definition.id,
      role: definition.role,
      description: definition.description,
      synthetic: Object.fromEntries(
        Object.entries(definition.synthetic).map(([name, item]) => [
          name,
          item.semantics,
        ]),
      ),
    },
    ticks: definition.ticks,
    facts: definition.facts,
    changes: definition.changes,
    injections: definition.injections,
    startTicks: definition.startTicks,
    draws: definition.draws,
    engineDraws: definition.engineDraws,
    trace: host.trace,
    inventory: { missing },
  };
  // Through JSON first, so the validated value is exactly what the file holds.
  return AiFixtureSchema.parse(JSON.parse(stableJson(fixture)) as unknown);
}

/** The exact bytes a fixture file holds: sorted-key compact JSON and a newline. */
export function fixtureText(fixture: AiFixture): string {
  const text = `${stableJson(fixture)}\n`;
  const back = AiFixtureSchema.parse(JSON.parse(text) as unknown);
  if (stableJson(back) !== stableJson(fixture)) {
    throw new Error(
      `${fixture.scenario.id}: the file form does not parse back to the fixture`,
    );
  }
  return text;
}

/** The path of a scenario's fixture under `outDir` (`<role>/<name>.json`). */
export function fixturePath(outDir: string, id: string): string {
  return join(outDir, `${id}.json`);
}

function scenarioById(id: string): AiScenario {
  const found = AI_SCENARIOS.find((s) => s.id === id);
  if (found === undefined) {
    throw new Error(`no scenario ${id}`);
  }
  return found;
}

/** Record scenario `id` and write it under `outDir`; returns the path. */
export function writeFixture(
  oolitesrc: string,
  outDir: string,
  id: string,
): string {
  const fixture = recordAiScenario(oolitesrc, scenarioById(id));
  const path = fixturePath(outDir, id);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, fixtureText(fixture));
  return path;
}

/** Record every scenario into `outDir`; returns the written paths. */
export function writeAll(oolitesrc: string, outDir: string): string[] {
  return AI_SCENARIOS.map((s) => writeFixture(oolitesrc, outDir, s.id));
}

function argument(args: readonly string[], flag: string): string | undefined {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
}

function main(args: readonly string[]): void {
  const oolitesrc = process.env.OOLITE_SRC ?? "";
  if (oolitesrc === "") {
    throw new Error("OOLITE_SRC must name a tree built from Oolite 7437f22");
  }
  const out = argument(args, "--out");
  if (out === undefined) {
    throw new Error("--out <dir> is required");
  }
  const ids = args.includes("--all")
    ? AI_SCENARIOS.map((s) => s.id)
    : [argument(args, "--scenario") ?? "trader/calm-dock"];
  for (const id of ids) {
    const fixture = recordAiScenario(oolitesrc, scenarioById(id));
    const path = fixturePath(resolve(out), id);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, fixtureText(fixture));
    process.stdout.write(`${path}\n`);
  }
}

const invoked = process.argv[1];
if (invoked !== undefined && import.meta.url === pathToFileURL(invoked).href) {
  try {
    main(process.argv.slice(2));
  } catch (error: unknown) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  }
}
