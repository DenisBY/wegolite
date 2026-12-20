// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Oolite's crew character, ported exactly (Phase 32, plan 32-02; LAW-05).
 *
 * A capsule's crew member is an `OOCharacter`: six seed bytes, an origin
 * system, a legal status and an insurance (`CrewRecord`, `./crew.ts`). Oolite
 * derives the legal status and the insurance from the seed in `basicSetUp`
 * (`OOCharacter.m:149-216`), but only after it has expanded the character's
 * name from the same legacy generator (`gen_rnd_number`,
 * `legacy_random.c:201-217`): the first name is a `%R` digram name, the
 * surname the `nom` table of `descriptions.plist`, and every array choice and
 * every `%R` name consumes draws. So the legal status and the insurance the
 * dock pays depend on how many draws the name took, and the sim replays the
 * name's expansion over the compiled tables. The string is discarded in the
 * sim; the UI (`src/ui/crew-name.ts`) calls the same walker and shows it.
 *
 * Then `castInRole` (`OOCharacter.m:218-283`) overrides the values for the
 * ship's role, drawing from Oolite's restored global generator, which
 * Wegolite replaces with the stateless `crew` stream keyed by the ship and the
 * tick (`makeCrew`). The crew is created lazily at abandonment (plan 32-07),
 * never at spawn, so no population stream moves.
 *
 * The expander here is the part of `OOStringExpander.m` the crew tables and
 * the system descriptions reach (`Expand`, `ExpandKey`, the array choice of
 * `ExpandStringKeyFromDescriptions`, the percent escapes and the deferred `%R`
 * pass), drawing only from the given legacy state, never from a sim stream,
 * a UI random or the platform's random. Content arrives as plain data
 * (`CrewContent`); this module imports no generated content and no schema
 * value.
 */

import { createRngState, forkSeed, mix32, rngNext } from "../rng.js";
import type { CrewRecord, CrewSeed } from "./crew.js";
import { MAX_CREW_LEGAL_STATUS, MAX_SYSTEM_INDEX } from "./limits.js";

// ---------------------------------------------------------------------------
// The legacy generator
// ---------------------------------------------------------------------------

/**
 * Oolite's `RNG_Seed` (`rnd_seed`): four bytes, advanced in place by
 * `genRndNumber`. Mutable on purpose: it is the generator's state.
 */
export interface LegacyRandomState {
  a: number;
  b: number;
  c: number;
  d: number;
}

/**
 * Oolite's `gen_rnd_number` (`legacy_random.c:201-217`), verbatim: advances
 * `state` and returns a byte 0..255.
 */
export function genRndNumber(state: LegacyRandomState): number {
  let x = (state.a * 2) & 0xff;
  let a = x + state.c;
  if (state.a > 127) a += 1;
  state.a = a & 0xff;
  state.c = x;
  a >>= 8; // the carry left from the sum above (C: a / 256)
  x = state.b;
  a = (a + x + state.d) & 0xff;
  state.b = a;
  state.d = x;
  return a;
}

/**
 * The name state of a seed: `seed_RNG_only_for_planet_description`
 * (`legacy_random.c:177-183`), `{a: seed.c, b: seed.d, c: seed.e, d: seed.f}`.
 * A system's `random_seed` gives its description state the same way
 * (`OOGenerateSystemDescription`, `OOStringExpander.m:220-224`).
 */
export function nameStateFor(seed: CrewSeed): LegacyRandomState {
  return { a: seed[2], b: seed[3], c: seed[4], d: seed[5] };
}

// ---------------------------------------------------------------------------
// The expander
// ---------------------------------------------------------------------------

/** A compiled description value: a string, or a list of alternatives. */
export type CrewText = string | readonly string[];

/**
 * Oolite's `kRecursionLimit` (`OOStringExpander.m:56-63`): a nested expansion
 * handed 0 returns its string as written, so a cyclic table terminates.
 */
const RECURSION_LIMIT = 100;

/**
 * Oolite's `kStackAllocationLimit` (`OOStringExpander.m:46-55`): each nested
 * `Expand` gets the budget less the length of the string that contains it, and
 * a string longer than its budget is returned as written.
 */
const SIZE_LIMIT = 0xffff;

/**
 * The single character a choice may return that deletes itself and the next
 * character of the string it is expanded into (`OOStringExpander.m:300-307`;
 * `descriptions.plist:207`, the `"\177"` of `system_description` row 1).
 */
const DELETE_NEXT = "\u007F";

/**
 * Whether an apostrophe starts a new word when a `%R` name is capitalised.
 * Oolite's Linux build capitalises with GNUstep's `capitalizedString`: the
 * first character of every whitespace-separated word upper case, the rest
 * lower case, so the apostrophe of the `A’` digram (`descriptions.plist:464`)
 * stays inside its word ("Rea’er"). `true` is the other reading ("Rea’Er"),
 * kept for plan 32-02's crew oracle, which measures which one Oolite gives.
 */
export const APOSTROPHE_STARTS_WORD = false;

/** Oolite's `capitalizedString` (see `APOSTROPHE_STARTS_WORD`). */
function capitalized(text: string, apostropheStartsWord: boolean): string {
  let out = "";
  let wordStart = true;
  for (const char of text) {
    if (/\s/u.test(char)) {
      out += char;
      wordStart = true;
    } else {
      out += wordStart ? char.toUpperCase() : char.toLowerCase();
      wordStart = apostropheStartsWord && char === "\u2019";
    }
  }
  return out;
}

/**
 * Oolite's `OldRandomDigrams` (`OOStringExpander.m:1134-1150`), the `%R` name:
 * `len = draw & 3`, then `len + 1` digrams of `digrams` at `draw & 0x3e`,
 * capitalised.
 */
export function percentRName(
  state: LegacyRandomState,
  digrams: string,
  apostropheStartsWord: boolean = APOSTROPHE_STARTS_WORD,
): string {
  const len = genRndNumber(state) & 3;
  let name = "";
  for (let i = 0; i <= len; i += 1) {
    const at = genRndNumber(state) & 0x3e;
    name += digrams.slice(at, at + 2);
  }
  return capitalized(name, apostropheStartsWord);
}

/**
 * One alternative of a list: `alternatives[draw % count]`
 * (`ExpandStringKeyFromDescriptions`, `OOStringExpander.m:715-718`). It draws
 * for every list, a one-element list and an empty alternative included.
 */
export function chooseAlternative(
  state: LegacyRandomState,
  alternatives: readonly string[],
): string {
  const draw = genRndNumber(state);
  return alternatives[draw % alternatives.length] ?? "";
}

/**
 * The deferred `%R` pass of one expansion context (`ExpandPercentR`,
 * `OOStringExpander.m:929-960`): when `text` holds `%R`, one name is drawn and
 * replaces every `%R`; otherwise nothing is drawn.
 */
export function replacePercentR(
  state: LegacyRandomState,
  digrams: string,
  text: string,
  apostropheStartsWord: boolean = APOSTROPHE_STARTS_WORD,
): string {
  if (!text.includes("%R")) return text;
  const name = percentRName(state, digrams, apostropheStartsWord);
  let out = text;
  do {
    out = out.split("%R").join(name);
  } while (out.includes("%R"));
  return out;
}

/**
 * What one expansion context reads: the legacy state it draws from, the
 * digram table of its `%R` name, how a bracketed key resolves and how a
 * percent escape other than `%R`, `%%`, `%[` and `%]` resolves.
 */
export interface ExpansionContext {
  readonly state: LegacyRandomState;
  readonly digrams: string;
  /**
   * The raw text a bracketed key names, after its choice (which draws from
   * `state`), or `undefined` when nothing answers to the key (Oolite then keeps
   * the `[` as written and scans on).
   */
  readonly resolveKey: (
    key: string,
    state: LegacyRandomState,
  ) => string | undefined;
  /** The text of a percent escape, or `undefined` to keep it as written. */
  readonly percent: (code: string) => string | undefined;
  /** See `APOSTROPHE_STARTS_WORD`. */
  readonly apostropheStartsWord: boolean;
}

/** The mutable flag of one expansion (`OOStringExpansionContext.hasPercentR`). */
interface ExpansionRun {
  hasPercentR: boolean;
}

/**
 * A resolver over a table of compiled texts: a string is returned as it is, a
 * list picks one alternative (`chooseAlternative`), an unknown key gives
 * `undefined`.
 */
export function tableKeyResolver(
  table: ReadonlyMap<string, CrewText>,
): (key: string, state: LegacyRandomState) => string | undefined {
  return (key, state) => {
    const value = table.get(key);
    if (value === undefined) return undefined;
    return typeof value === "string" ? value : chooseAlternative(state, value);
  };
}

/**
 * Expand one string as its own context (`OOExpandDescriptionString`): the
 * string (or, with `asKey`, the text its key names, `kOOExpandKey`), then the
 * deferred `%R` pass when a `%R` escape was met.
 */
export function expandInContext(
  context: ExpansionContext,
  text: string,
  asKey: boolean,
): string {
  const run: ExpansionRun = { hasPercentR: false };
  const intermediate = asKey
    ? expandKeyText(context, run, text, SIZE_LIMIT, RECURSION_LIMIT)
    : expand(context, run, text, SIZE_LIMIT, RECURSION_LIMIT);
  // Oolite formats a nil expansion as "(null)"; the crew tables always answer.
  const result = intermediate ?? "";
  return run.hasPercentR
    ? replacePercentR(
        context.state,
        context.digrams,
        result,
        context.apostropheStartsWord,
      )
    : result;
}

/** `ExpandStringKey` for a key the context resolves (`:563-604`). */
function expandKeyText(
  context: ExpansionContext,
  run: ExpansionRun,
  key: string,
  sizeLimit: number,
  recursionLimit: number,
): string | undefined {
  const raw = context.resolveKey(key, context.state);
  return raw === undefined
    ? undefined
    : expand(context, run, raw, sizeLimit, recursionLimit);
}

/** Oolite's `Expand` (`OOStringExpander.m:235-335`). */
function expand(
  context: ExpansionContext,
  run: ExpansionRun,
  text: string,
  sizeLimit: number,
  recursionLimit: number,
): string {
  const size = text.length;
  if (size > sizeLimit || recursionLimit === 0) return text;
  const innerSize = sizeLimit - size;
  const innerRecursion = recursionLimit - 1;
  if (size === 0) return text;

  let result: string | undefined;
  let copyStart = 0;
  for (let idx = 0; idx < size - 1; idx += 1) {
    const char = text[idx];
    let replacement: string | undefined;
    let replaceLength: number;
    if (char === "[") {
      const key = expandBracket(
        context,
        run,
        text,
        idx,
        innerSize,
        innerRecursion,
      );
      replacement = key.text;
      replaceLength = key.length;
    } else if (char === "%") {
      replaceLength = 2;
      replacement = percentEscape(context, run, text[idx + 1] ?? "");
    } else {
      continue;
    }
    if (replacement === undefined) continue;
    if (replacement === DELETE_NEXT && replaceLength < size) {
      replaceLength += 1;
      replacement = "";
    }
    if (copyStart === 0 && replaceLength === size) return replacement;
    result = (result ?? "") + text.slice(copyStart, idx) + replacement;
    idx += replaceLength - 1;
    copyStart = idx + 1;
  }
  return result === undefined ? text : result + text.slice(copyStart);
}

/**
 * Oolite's `ExpandKey` (`OOStringExpander.m:349-399`): the bracketed key at
 * `idx`, its balancing `]`, the key up to a first `|`. Operators after the bar
 * only format numbers and draw nothing; no crew or description text uses one,
 * so they are not applied.
 */
function expandBracket(
  context: ExpansionContext,
  run: ExpansionRun,
  text: string,
  idx: number,
  sizeLimit: number,
  recursionLimit: number,
): { readonly text: string | undefined; readonly length: number } {
  let end = idx + 1;
  let balance = 1;
  let firstBar = 0;
  for (; end < text.length && balance > 0; end += 1) {
    const char = text[end];
    if (char === "]") balance -= 1;
    else if (char === "[") balance += 1;
    else if (char === "|" && firstBar === 0) firstBar = end;
  }
  if (balance !== 0) return { text: undefined, length: 0 };
  const length = end - idx;
  const keyLength = firstBar !== 0 ? firstBar - idx - 1 : length - 2;
  if (keyLength === 0) return { text: undefined, length };
  const key = text.slice(idx + 1, idx + 1 + keyLength);
  return {
    text: expandKeyText(context, run, key, sizeLimit, recursionLimit),
    length,
  };
}

/** Oolite's `ExpandPercentEscape` (`OOStringExpander.m:863-925`). */
function percentEscape(
  context: ExpansionContext,
  run: ExpansionRun,
  code: string,
): string | undefined {
  switch (code) {
    case "R":
      // Replaced after everything else, once per context (`ExpandPercentR`).
      run.hasPercentR = true;
      return "%R";
    case "%":
    case "[":
    case "]":
      return code;
    default:
      return context.percent(code);
  }
}

// ---------------------------------------------------------------------------
// The crew content
// ---------------------------------------------------------------------------

/** One system of the current galaxy as the crew reads it. */
export interface CrewSystem {
  /** The system's name (`KEY_NAME`). */
  readonly name: string;
  /** The government, 0 (anarchy) to 7 (corporate state). */
  readonly government: number;
  /** The singular inhabitant text (`KEY_INHABITANT`), e.g. "Human Colonial". */
  readonly inhabitant: string;
}

/**
 * The compiled texts the crew's description and rescue lines read, by
 * `descriptions.plist` key (`:2122, 2127-2135`), compiled by plan 32-01.
 */
export const CREW_TEXT_KEYS = [
  "character-generic-description",
  "rescue-reward-for-@@-@-credits",
  "capture-reward-for-@@-@-credits",
  "rescue-reward-for-@@-@-credits-@-alt",
  "capture-reward-for-@@-@-credits-@-alt",
] as const;

export type CrewTextKey = (typeof CREW_TEXT_KEYS)[number];

/**
 * The texts by key, verbatim. The description is one string: Oolite expands
 * it with the species and planet as overrides and no draw (`OOCharacter.m:182`).
 */
export type CrewTexts = Readonly<
  Record<Exclude<CrewTextKey, "character-generic-description">, CrewText>
> & { readonly "character-generic-description": string };

/**
 * What the crew character reads, as plain data: the name tables reachable from
 * `nom`, the digram table, the 256 systems of the current galaxy (index =
 * system index) and the description and reward texts verbatim.
 */
export interface CrewContent {
  readonly names: ReadonlyMap<string, CrewText>;
  readonly digrams: string;
  readonly systems: readonly CrewSystem[];
  readonly texts: CrewTexts;
}

/** One compiled comms entry, as `comms.json` holds it. */
export interface CrewTextEntry {
  readonly key: string;
  readonly value: CrewText;
}

/** The root of the surname tables (`descriptions.plist:935`). */
const SURNAME_KEY = "nom";

/** The systems of a galaxy. */
const GALAXY_SYSTEMS = MAX_SYSTEM_INDEX + 1;

/** The shortest digram table `%R` can read: offsets up to `0x3e` plus a pair. */
const MIN_DIGRAMS_LENGTH = 0x3e + 2;

/** The largest government. */
const MAX_GOVERNMENT = 7;

/** A bracketed key, its name up to an operator bar. */
const BRACKET_KEY = /\[([^[\]|]+)[^[\]]*\]/gu;

function frozenText(value: CrewText): CrewText {
  return typeof value === "string" ? value : Object.freeze([...value]);
}

/** The keys a text references in brackets. */
function referencedKeys(value: CrewText): string[] {
  const texts = typeof value === "string" ? [value] : value;
  return texts.flatMap((text) =>
    [...text.matchAll(BRACKET_KEY)].map((match) => match[1] ?? ""),
  );
}

/**
 * Build the crew content from plain inputs: the compiled comms entries, the
 * digram table and the current galaxy's systems. Throws an `Error` naming what
 * is missing or out of range: the `nom` table, one of `CREW_TEXT_KEYS`, a
 * digram table shorter than 64 characters, a galaxy that is not 256 systems,
 * a government outside 0..7, or a `character-generic-description` that is a
 * list (Oolite's is one string; a list would draw from the name state).
 */
export function crewContentFrom(
  entries: readonly CrewTextEntry[],
  digrams: string | undefined,
  systems: readonly CrewSystem[],
): CrewContent {
  const byKey = new Map<string, CrewText>(
    entries.map((entry) => [entry.key, entry.value]),
  );
  const required = (key: string): CrewText => {
    const value = byKey.get(key);
    if (value === undefined) {
      throw new Error(`crew content: the comms entry "${key}" is missing`);
    }
    return frozenText(value);
  };
  required(SURNAME_KEY);
  const names = new Map<string, CrewText>();
  const pending = [SURNAME_KEY];
  for (let key = pending.pop(); key !== undefined; key = pending.pop()) {
    const value = byKey.get(key);
    if (value === undefined || names.has(key)) continue;
    names.set(key, frozenText(value));
    pending.push(...referencedKeys(value));
  }
  const description = required("character-generic-description");
  if (typeof description !== "string") {
    throw new Error(
      'crew content: "character-generic-description" must be one string',
    );
  }
  const texts: CrewTexts = {
    "character-generic-description": description,
    "rescue-reward-for-@@-@-credits": required(
      "rescue-reward-for-@@-@-credits",
    ),
    "capture-reward-for-@@-@-credits": required(
      "capture-reward-for-@@-@-credits",
    ),
    "rescue-reward-for-@@-@-credits-@-alt": required(
      "rescue-reward-for-@@-@-credits-@-alt",
    ),
    "capture-reward-for-@@-@-credits-@-alt": required(
      "capture-reward-for-@@-@-credits-@-alt",
    ),
  };
  if (digrams === undefined || digrams.length < MIN_DIGRAMS_LENGTH) {
    throw new Error(
      `crew content: the digram table must hold at least ${String(MIN_DIGRAMS_LENGTH)} characters`,
    );
  }
  if (systems.length !== GALAXY_SYSTEMS) {
    throw new Error(
      `crew content: a galaxy holds ${String(GALAXY_SYSTEMS)} systems, got ${String(systems.length)}`,
    );
  }
  const frozenSystems = systems.map((system, index) => {
    if (
      !Number.isInteger(system.government) ||
      system.government < 0 ||
      system.government > MAX_GOVERNMENT
    ) {
      throw new Error(
        `crew content: system ${String(index)} has government ${String(system.government)}`,
      );
    }
    return Object.freeze({
      name: system.name,
      government: system.government,
      inhabitant: system.inhabitant,
    });
  });
  return Object.freeze({
    names,
    digrams,
    systems: Object.freeze(frozenSystems),
    texts: Object.freeze(texts),
  });
}

/** The system at `index`; an index outside the galaxy throws a RangeError. */
function systemAt(content: CrewContent, index: number): CrewSystem {
  const system = content.systems[index];
  if (system === undefined) {
    throw new RangeError(`crew: no system ${String(index)} in the galaxy`);
  }
  return system;
}

// ---------------------------------------------------------------------------
// basicSetUp
// ---------------------------------------------------------------------------

/**
 * The order in which Oolite evaluates the two name parts of
 * `[NSString stringWithFormat:@"%@ %@", first, surname]`
 * (`OOCharacter.m:167-176`). C leaves argument evaluation order unspecified,
 * and both parts draw from the one name state, so the order decides which part
 * takes the first draws and, through the surname's draw count, the legal
 * status and insurance of about 45% of human seeds. The string always reads
 * first name, space, surname. Plan 32-02's crew oracle measures it.
 */
export type NameOrder = "first-name-first" | "surname-first";

export const NAME_ORDER: NameOrder = "first-name-first";

/**
 * The order in which the criminal legal status
 * `criminalTendency + criminalTendency * (draw & 3) + (draw & draw & 0x7f)`
 * (`OOCharacter.m:192`) draws its operands; C leaves the `+` operand order
 * unspecified. Plan 32-02's crew oracle measures it.
 */
export type CriminalOperandOrder = "left-to-right" | "right-to-left";

export const CRIMINAL_OPERAND_ORDER: CriminalOperandOrder = "left-to-right";

/** The orders the port fixes; a test may pass the other candidates. */
export interface CharacterRules {
  readonly nameOrder: NameOrder;
  readonly criminalOperands: CriminalOperandOrder;
  readonly apostropheStartsWord: boolean;
}

export const CREW_RULES: CharacterRules = Object.freeze({
  nameOrder: NAME_ORDER,
  criminalOperands: CRIMINAL_OPERAND_ORDER,
  apostropheStartsWord: APOSTROPHE_STARTS_WORD,
});

/**
 * Walk one crew name from `state` (`OOCharacter.m:167-176`): the first name is
 * its own `%R` context; a human's surname is the `nom` key's context, a
 * non-human's a second `%R` context. `%H` becomes `systemName` and draws
 * nothing. Returns "first surname" and leaves `state` after every draw.
 */
export function walkCrewName(
  content: CrewContent,
  state: LegacyRandomState,
  human: boolean,
  systemName: string,
  rules: CharacterRules = CREW_RULES,
): string {
  const context: ExpansionContext = {
    state,
    digrams: content.digrams,
    resolveKey: tableKeyResolver(content.names),
    percent: (code) => (code === "H" ? systemName : undefined),
    apostropheStartsWord: rules.apostropheStartsWord,
  };
  const firstName = (): string => expandInContext(context, "%R", false);
  const surname = (): string =>
    human
      ? expandInContext(context, SURNAME_KEY, true)
      : expandInContext(context, "%R", false);
  if (rules.nameOrder === "first-name-first") {
    const first = firstName();
    return `${first} ${surname()}`;
  }
  const last = surname();
  return `${firstName()} ${last}`;
}

/**
 * The species of a character (`OOCharacter.m:132-147`): `seed.f & 3` of 3
 * means the inhabitants of system `seed.e`, otherwise of the origin; the
 * singular inhabitant, lowercased and trimmed.
 */
export function crewSpecies(
  seed: CrewSeed,
  originSystem: number,
  content: CrewContent,
): string {
  const system = (seed[5] & 3) === 3 ? seed[4] : originSystem;
  return systemAt(content, system)
    .inhabitant.toLowerCase()
    .replace(/^[ \t]+|[ \t]+$/gu, "");
}

/** Whether a species gets a human name (`[species hasPrefix:@"human"]`). */
export function isHumanSpecies(species: string): boolean {
  return species.startsWith("human");
}

/**
 * The crew's name walk: the name state of `seed`, the species of
 * `originSystem`, the name, and the state after its draws. The sim calls it
 * with any system name and discards the name; the UI shows it.
 */
export function crewNameWalk(
  seed: CrewSeed,
  originSystem: number,
  content: CrewContent,
  systemName: string,
  rules: CharacterRules = CREW_RULES,
): { readonly name: string; readonly state: LegacyRandomState } {
  const state = nameStateFor(seed);
  const human = isHumanSpecies(crewSpecies(seed, originSystem, content));
  const name = walkCrewName(content, state, human, systemName, rules);
  return { name, state };
}

/** A character's legal status and insurance in whole credits. */
export interface CharacterValues {
  readonly legalStatus: number;
  readonly insuranceCredits: number;
}

/**
 * The insurance of index 0 to 3 in `basicSetUp` (`OOCharacter.m:201-212`) and
 * in `castInRole`'s trader branch (`:232-245`): 0, 125, 250, 500.
 */
function tieredInsurance(index: number): number {
  switch (index) {
    case 1:
      return 125;
    case 2:
      return 250;
    case 3:
      return 500;
    default:
      return 0;
  }
}

/**
 * The legal status and insurance draws of `basicSetUp`
 * (`OOCharacter.m:183-213`), from the name state after the name:
 * `legalIndex = draw & draw & 3`; the loop draws, then tests, so a pass at
 * index 3 still takes its draw; a criminal's status
 * `ct + ct * (draw & 3) + (draw & draw & 127)`; a clean character's insurance
 * by `draw & draw & 3`.
 */
export function legalAndInsuranceFrom(
  state: LegacyRandomState,
  government: number,
  criminalOperands: CriminalOperandOrder = CRIMINAL_OPERAND_ORDER,
): CharacterValues {
  const criminalTendency = government ^ 0x07;
  let legalStatus = 0;
  let legalIndex = genRndNumber(state) & genRndNumber(state) & 0x03;
  while ((genRndNumber(state) & 0x0f) < criminalTendency && legalIndex < 3) {
    legalIndex += 1;
  }
  if (legalIndex === 3) {
    let scale: number;
    let extra: number;
    if (criminalOperands === "left-to-right") {
      scale = genRndNumber(state) & 0x03;
      extra = genRndNumber(state) & genRndNumber(state) & 0x7f;
    } else {
      extra = genRndNumber(state) & genRndNumber(state) & 0x7f;
      scale = genRndNumber(state) & 0x03;
    }
    legalStatus = criminalTendency + criminalTendency * scale + extra;
  }
  let insuranceCredits = 0;
  if (legalStatus === 0) {
    insuranceCredits = tieredInsurance(
      genRndNumber(state) & genRndNumber(state) & 0x03,
    );
  }
  return { legalStatus, insuranceCredits };
}

/**
 * Oolite's `basicSetUp` (`OOCharacter.m:149-216`): the name walk, then the
 * legal status and insurance draws, all on the name state of `seed`, with the
 * criminal tendency of the origin system's government.
 */
export function basicSetUp(
  seed: CrewSeed,
  originSystem: number,
  content: CrewContent,
  rules: CharacterRules = CREW_RULES,
): CharacterValues {
  const { state } = crewNameWalk(seed, originSystem, content, "", rules);
  return legalAndInsuranceFrom(
    state,
    systemAt(content, originSystem).government,
    rules.criminalOperands,
  );
}

// ---------------------------------------------------------------------------
// castInRole and makeCrew
// ---------------------------------------------------------------------------

/**
 * Oolite's `castInRole` (`OOCharacter.m:218-283`) on the lowercased role:
 * `pirate*` legal `(0x08 | (a & b)) & 0x7f` and `base`'s insurance; `trader*`
 * legal 0 and 0, 125, 250 or 500 by `draw & 3`; `hunter*` legal 0 and 500 when
 * `draw & 3` is 3, else `base`'s insurance; `police*` 0 and 125; `miner` 0 and
 * 25; `passenger` 0 and 25, 125, 250 or 500 by `draw & 3`; `slave` 0 and 0;
 * `thargoid` 100 and 0; any other role keeps `base`. `draw` returns one byte
 * of the `crew` stream (Oolite: the restored global generator).
 */
export function castInRole(
  role: string,
  seed: CrewSeed,
  base: CharacterValues,
  draw: () => number,
): CharacterValues {
  const lower = role.toLowerCase();
  if (lower.startsWith("pirate")) {
    return {
      legalStatus: (0x08 | (seed[0] & seed[1])) & 0x7f,
      insuranceCredits: base.insuranceCredits,
    };
  }
  if (lower.startsWith("trader")) {
    return { legalStatus: 0, insuranceCredits: tieredInsurance(draw() & 0x03) };
  }
  if (lower.startsWith("hunter")) {
    return {
      legalStatus: 0,
      insuranceCredits: (draw() & 0x03) === 3 ? 500 : base.insuranceCredits,
    };
  }
  if (lower.startsWith("police")) {
    return { legalStatus: 0, insuranceCredits: 125 };
  }
  switch (lower) {
    case "miner":
      return { legalStatus: 0, insuranceCredits: 25 };
    case "passenger": {
      const index = draw() & 0x03;
      return {
        legalStatus: 0,
        insuranceCredits: index === 0 ? 25 : tieredInsurance(index),
      };
    }
    case "slave":
      return { legalStatus: 0, insuranceCredits: 0 };
    case "thargoid":
      return { legalStatus: 100, insuranceCredits: 0 };
    default:
      return base;
  }
}

/**
 * Where a crew's origin system comes from: drawn (`Ranrot() & 255`, a ship
 * added by population, `Universe.m:1991-1995`) or the ship's home system (a
 * station launch or an escort, `ShipEntity.m:6870-6877`).
 */
export type CrewOriginRule =
  | { readonly kind: "drawn" }
  | { readonly kind: "home"; readonly system: number };

/** What `makeCrew` builds a crew member from. */
export interface CrewInput {
  readonly worldSeed: number;
  readonly shipId: number;
  readonly tick: number;
  /** The role the character is cast in (`castInRole`). */
  readonly role: string;
  /** The ship's legal status (its bounty), ORed into the crew's. */
  readonly bounty: number;
  readonly origin: CrewOriginRule;
}

/**
 * One crew member of a ship, drawn from the stateless `crew` stream keyed by
 * the ship and the tick: the origin (`draw & 255`, only when drawn), the six
 * seed bytes (`Ranrot() & 0xff` each, `OOCharacter.m:94-110`), then
 * `basicSetUp` on the seed, `castInRole`'s draws, and the ship's bounty ORed
 * into the legal status (`ShipEntity.m:10830-10831`). A home system outside
 * the galaxy throws a RangeError (a caller's programming error).
 */
export function makeCrew(input: CrewInput, content: CrewContent): CrewRecord {
  const stream = createRngState(
    mix32(forkSeed(input.worldSeed, input.shipId, "crew"), input.tick >>> 0),
  );
  const byte = (): number => Math.floor(rngNext(stream) * 256);
  const originSystem =
    input.origin.kind === "drawn" ? byte() : input.origin.system;
  systemAt(content, originSystem);
  const seed: CrewSeed = [byte(), byte(), byte(), byte(), byte(), byte()];
  const base = basicSetUp(seed, originSystem, content);
  const cast = castInRole(input.role, seed, base, byte);
  // A ship's bounty is at most MAX_BOUNTY (= MAX_CREW_LEGAL_STATUS, 2^16 - 1),
  // so the OR stays in range; a larger value is clamped, never thrown, so the
  // record bound holds.
  const bounty = Math.min(
    Math.max(0, Math.trunc(input.bounty)),
    MAX_CREW_LEGAL_STATUS,
  );
  return {
    seed,
    originSystem,
    legalStatus: cast.legalStatus | bounty,
    insuranceCredits: cast.insuranceCredits,
  };
}
