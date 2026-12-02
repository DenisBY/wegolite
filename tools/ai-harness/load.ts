// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Loader of the AI harness: runs the pinned Oolite priority AI library and its
 * role AIs in `node:vm`, one context per script.
 *
 * `vm` is not a security boundary. It is used here only on fixed, pinned,
 * GPL-licensed files named below, read from an operator-supplied `OOLITE_SRC`
 * directory; no fixture, environment or network value is ever evaluated by
 * name. Two entry points:
 *
 * - `readPinnedAiScripts` (the priority-AI recorder, plan 23-03) reads the
 *   library and the six role AIs of `tests/oracles/ai/schema.ts` and checks the
 *   SHA-256 of every file against `AI_SCRIPT_SHA256` before returning any
 *   source, so nothing reaches `runInContext` from a tampered or moved
 *   checkout (`AiPinError`).
 * - `loadAiLibrary` (the AI-11 shuttle spike) reads the library and the shuttle
 *   AI without a digest check: it trusts the operator's own checkout, as it
 *   always has (dev-only, never bundled; `check:dist` guards that).
 *
 * Every entry into Oolite code (loading a file, `aiStarted`, every `aiAwoken`
 * wake, every delivered event) goes through `runInContext` with a positive
 * integer `timeout`, because the timeout covers only code run that way.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext, type Context } from "node:vm";

import {
  AI_ORACLE_PIN,
  AI_SCRIPT_FILES,
  AI_SCRIPT_SHA256,
} from "../../tests/oracles/ai/schema.js";
import type { StubHost } from "./host.js";

/** The only files the loader reads, relative to the `OOLITE_SRC` root. */
export const LIBRARY_FILE = "Resources/Scripts/oolite-priorityai.js";
export const ROLE_FILE = "Resources/AIs/oolite-shuttleAI.js";

/** Positive integer milliseconds for every entry into Oolite code. */
export const ENTRY_TIMEOUT_MS = 2000;

/** The one-line installer that routes a context's `Math.random` to the host draw. */
const RANDOM_INSTALLER =
  "Math.random = __harnessDraw; delete globalThis.__harnessDraw;";

export interface AiContext {
  readonly name: string;
  readonly context: Context;
  /** The context's global object (`this` at the top of its script). */
  readonly global: Record<string, unknown>;
  /** Every entry into this context, in order (loads and `callInContext`). */
  readonly entries: string[];
}

export interface LoadedAi {
  readonly library: AiContext;
  readonly role: AiContext;
}

/** Run `source` in `context` with the entry timeout, recording the entry. */
function enter(
  target: AiContext,
  source: string,
  label: string,
  filename: string,
): unknown {
  target.entries.push(label);
  return runInContext(source, target.context, {
    filename,
    timeout: ENTRY_TIMEOUT_MS,
  });
}

/** Evaluate a fixed expression such as `this.aiStarted()` inside `target`. */
export function callInContext(target: AiContext, expression: string): unknown {
  return enter(target, expression, expression, `harness:${target.name}`);
}

/** Make a context whose globals are the host members, each read counted. */
function makeContext(
  name: string,
  host: StubHost,
  extra: Readonly<Record<string, unknown>>,
): AiContext {
  const sandbox: Record<string, unknown> = {};
  const members: Record<string, unknown> = {
    ...host.globals,
    ...extra,
    __harnessDraw: host.draw,
  };
  for (const [key, value] of Object.entries(members)) {
    Object.defineProperty(sandbox, key, {
      configurable: true,
      enumerable: true,
      get(): unknown {
        host.inventory.globals.set(
          `${name}.${key}`,
          (host.inventory.globals.get(`${name}.${key}`) ?? 0) + 1,
        );
        return value;
      },
    });
  }
  const context = createContext(sandbox, { name });
  const target: AiContext = { name, context, global: sandbox, entries: [] };
  enter(target, RANDOM_INSTALLER, "install Math.random", `harness:${name}`);
  const global = enter(target, "this", "global", `harness:${name}`) as Record<
    string,
    unknown
  >;
  return { ...target, global };
}

function readPinned(root: string, relative: string): string {
  // Only the two fixed relative names above ever reach this join.
  return readFileSync(join(root, relative), "utf8");
}

/**
 * Load the library and the shuttle AI. The library context's global becomes
 * `worldScripts["oolite-libPriorityAI"]`; the role context's global is the
 * ship's `AIScript` (attached through `host.attach`).
 */
export function loadAiLibrary(oolitePath: string, host: StubHost): LoadedAi {
  const library = makeContext("library", host, {});
  enter(
    library,
    readPinned(oolitePath, LIBRARY_FILE),
    `load ${LIBRARY_FILE}`,
    LIBRARY_FILE,
  );
  host.worldScripts["oolite-libPriorityAI"] = library.global;

  const role = makeContext("role", host, { ship: host.ship });
  enter(
    role,
    readPinned(oolitePath, ROLE_FILE),
    `load ${ROLE_FILE}`,
    ROLE_FILE,
  );
  host.attach(role);
  return { library, role };
}

/** Thrown when a pinned AI script on disk is not the file recorded at the pin. */
export class AiPinError extends Error {
  public readonly expected: string;
  public readonly actual: string;
  public readonly file: string;

  public constructor(expected: string, actual: string, file: string) {
    super(
      `${file} is not the pinned file: expected sha256 ${expected} (Oolite ${AI_ORACLE_PIN}), found ${actual}`,
    );
    this.name = "AiPinError";
    this.expected = expected;
    this.actual = actual;
    this.file = file;
  }
}

/** One pinned script read from the tree, its digest already checked. */
export interface PinnedScript {
  readonly file: string;
  readonly source: string;
  readonly sha256: string;
  readonly lines: number;
}

/**
 * Read the library and the six role AIs from `oolitesrc` and check each
 * against `AI_SCRIPT_SHA256`. Every file is checked before any source is
 * returned, so one tampered file stops the run before any `runInContext`.
 */
export function readPinnedAiScripts(
  oolitesrc: string,
): ReadonlyMap<string, PinnedScript> {
  const scripts = new Map<string, PinnedScript>();
  for (const file of AI_SCRIPT_FILES) {
    // Only the fixed relative names of AI_SCRIPT_SHA256 ever reach this join.
    const bytes = readFileSync(join(oolitesrc, file));
    const digest = createHash("sha256").update(bytes).digest("hex");
    const expected = AI_SCRIPT_SHA256[file] ?? "";
    if (digest !== expected) {
      throw new AiPinError(expected, digest, file);
    }
    const source = bytes.toString("utf8");
    const breaks = source.split("\n").length - 1;
    scripts.set(file, {
      file,
      source,
      sha256: digest,
      lines: source.endsWith("\n") ? breaks : breaks + 1,
    });
  }
  return scripts;
}

/**
 * Make a context whose globals are `members` (read-only accessors) plus a
 * writable `__harnessEvent` slot, with `Math.random` routed to `draw`.
 */
export function createAiContext(
  name: string,
  members: Readonly<Record<string, unknown>>,
  draw: () => number,
): AiContext {
  const sandbox: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(members)) {
    Object.defineProperty(sandbox, key, {
      configurable: true,
      enumerable: true,
      get: (): unknown => value,
    });
  }
  Object.defineProperty(sandbox, "__harnessDraw", {
    configurable: true,
    enumerable: false,
    writable: true,
    value: draw,
  });
  Object.defineProperty(sandbox, "__harnessEvent", {
    configurable: true,
    enumerable: false,
    writable: true,
    value: null,
  });
  const context = createContext(sandbox, { name });
  const target: AiContext = { name, context, global: sandbox, entries: [] };
  enter(target, RANDOM_INSTALLER, "install Math.random", `harness:${name}`);
  const global = enter(target, "this", "global", `harness:${name}`) as Record<
    string,
    unknown
  >;
  return { ...target, global };
}

/** Run one pinned script in `target` under its own file name (draw sites name it). */
export function runPinnedScript(target: AiContext, script: PinnedScript): void {
  enter(target, script.source, `load ${script.file}`, script.file);
}

/**
 * Deliver an engine event to the handler `name` on the context's global, the
 * way `doScriptEvent` does. `name` comes from the stub engine (its closed
 * event list, or a scenario injection whose name the schema restricts to
 * letters); the evaluated expression is fixed and the name and arguments ride
 * in `__harnessEvent`.
 */
export function deliverInContext(
  target: AiContext,
  name: string,
  args: readonly unknown[],
): unknown {
  target.global.__harnessEvent = { name, args };
  return enter(
    target,
    "this[__harnessEvent.name].apply(this, __harnessEvent.args)",
    `event ${name}`,
    `harness:${target.name}`,
  );
}
