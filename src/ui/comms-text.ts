// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Comms text expansion (plan 23-13, D-09): a comms key and its params, as the
 * sim's `commsMessage` event carries them, to the text Oolite's player reads.
 *
 * The priority AI expands a comms template with its parameters
 * (`oolite-priorityai.js` `communicate`, `expandDescription`) and the player
 * receives the result (`PlayerEntity.m:10440-10448`). Wegolite keeps all text
 * out of the sim (PITFALLS C4 point 6), so the UI expands the key from the
 * compiled `comms.json` here, with the subset of Oolite's string expander
 * (`OOStringExpander.m`) that the compiled strings use:
 *
 * - `[name]`: a param named `name` first (overrides have top priority,
 *   `ExpandStringKey`), else the comms entry `name`, expanded again; an entry
 *   that lists alternatives picks one at random.
 * - `[7]`, a key of digits only: one random string of that row of
 *   `system_description` (`ExpandDigitKey`), expanded again.
 * - `%H`: the current system's name; `%%`, `%[` and `%]`: the character.
 * - `%R`: after everything else, every `%R` of the result becomes one random
 *   name of one to four digrams from the table's first 64 characters
 *   (`ExpandPercentR`, `OldRandomDigrams`).
 *
 * An unknown percent code is kept as written. A `[` whose key gives nothing
 * (no balancing `]`, an empty or unknown key) is copied and the scan goes on
 * from the next character, as Oolite's `Expand` does
 * (`OOStringExpander.m:296-300`, `:381-385`), so the keys and codes inside or
 * after it still expand. Expansion stops descending at Oolite's recursion
 * limit of 100 (`kRecursionLimit`, `OOStringExpander.m:56-63`), so a reference
 * cycle cannot loop. The random draws come from `random`, a UI-side generator:
 * never a sim stream, so the text cannot change the simulation.
 * Pure: no DOM, no clock.
 */

import type { CommsStrings } from "../content/schemas/comms.js";

/** What an expansion reads besides the key and its params. */
export interface CommsExpansion {
  readonly strings: CommsStrings;
  /** `labels.json` `systemDescription`: the rows a digit key names. */
  readonly systemDescription: readonly (readonly string[])[];
  /** The current system's name, for `%H`. */
  readonly systemName: string;
  /** A UI-side generator of numbers in [0, 1). */
  readonly random: () => number;
}

/**
 * Oolite's `kRecursionLimit` (`OOStringExpander.m:56-63`): the template is
 * expanded with it, each nested expansion with one less, and an expansion
 * handed 0 returns its string as written (`Expand`, `:250-253`).
 */
const RECURSION_LIMIT = 100;

/** A uniform index below `count` (> 0) from the UI-side generator. */
function pickIndex(random: () => number, count: number): number {
  const index = Math.floor(random() * count);
  return Math.min(count - 1, Math.max(0, Number.isFinite(index) ? index : 0));
}

function pick(random: () => number, values: readonly string[]): string {
  return values[pickIndex(random, values.length)] ?? "";
}

/**
 * The digram pairs `OldRandomDigrams` can reach: its offset is
 * `gen_rnd_number() & 0x3e` (`OOStringExpander.m:1144`), an even number 0 to
 * 62, so only the first 32 pairs (64 characters) of the table are used.
 */
const OLD_DIGRAM_PAIRS = 32;

/**
 * Oolite's `OldRandomDigrams` with the UI-side generator: one to four digrams
 * of the table's first 32 pairs, capitalised (`capitalizedString`).
 */
function randomName(digrams: string, random: () => number): string {
  const pairs = Math.min(OLD_DIGRAM_PAIRS, Math.floor(digrams.length / 2));
  if (pairs === 0) return "";
  const count = pickIndex(random, 4) + 1;
  let name = "";
  for (let i = 0; i < count; i += 1) {
    const at = pickIndex(random, pairs) * 2;
    name += digrams.slice(at, at + 2);
  }
  const lower = name.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** The index just past the `]` that balances the `[` at `start`, or -1. */
function closingBracket(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (char === "[") depth += 1;
    else if (char === "]") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

const DIGIT_KEY = /^[0-9]+$/u;

function expandText(
  text: string,
  params: Readonly<Record<string, string>>,
  expansion: CommsExpansion,
  recursionLimit: number,
): string {
  if (recursionLimit <= 0) return text;
  const inner = recursionLimit - 1;
  let out = "";
  let i = 0;
  while (i < text.length) {
    const char = text[i] ?? "";
    if (char === "[") {
      const end = closingBracket(text, i);
      const resolved =
        end === -1
          ? undefined
          : expandKey(text.slice(i + 1, end - 1), params, expansion, inner);
      if (resolved === undefined) {
        out += char;
        i += 1;
      } else {
        out += resolved;
        i = end;
      }
    } else if (char === "%" && i + 1 < text.length) {
      const code = text[i + 1] ?? "";
      if (code === "H") out += expansion.systemName;
      else if (code === "%" || code === "[" || code === "]") out += code;
      else out += `%${code}`;
      i += 2;
    } else {
      out += char;
      i += 1;
    }
  }
  return out;
}

function expandKey(
  key: string,
  params: Readonly<Record<string, string>>,
  expansion: CommsExpansion,
  recursionLimit: number,
): string | undefined {
  if (key === "") return undefined;
  if (DIGIT_KEY.test(key)) {
    const row = expansion.systemDescription[Number.parseInt(key, 10)];
    if (row === undefined || row.length === 0) return undefined;
    return expandText(
      pick(expansion.random, row),
      params,
      expansion,
      recursionLimit,
    );
  }
  if (Object.hasOwn(params, key)) return params[key];
  const entry = expansion.strings.entries.find(
    (candidate) => candidate.key === key,
  );
  if (entry === undefined) return undefined;
  const value =
    typeof entry.value === "string"
      ? entry.value
      : pick(expansion.random, entry.value);
  return expandText(value, params, expansion, recursionLimit);
}

/**
 * The text of comms `key` with `params`, or `undefined` when the compiled
 * strings have no such key (the sender's message cannot be shown).
 */
export function expandComms(
  key: string,
  params: Readonly<Record<string, string>>,
  expansion: CommsExpansion,
): string | undefined {
  if (!expansion.strings.entries.some((entry) => entry.key === key)) {
    return undefined;
  }
  const text = expandKey(key, params, expansion, RECURSION_LIMIT) ?? "";
  if (!text.includes("%R")) return text;
  const digrams = expansion.strings.digrams;
  if (digrams === undefined) return text;
  const name = randomName(digrams, expansion.random);
  return text.replaceAll("%R", name);
}
