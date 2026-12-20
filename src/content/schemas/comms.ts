// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The comms strings (DATA-17).
 *
 * The minimum of `descriptions.plist` the in-scope roles speak: the ten
 * `oolite-comms-*` message templates of the priority AI and every description
 * key they reach through `[name]` references (`beg-for-mercy`,
 * `distress-call`, `police-attack-warning`, `describe-pirate`, ...), and the
 * two HUD texts of a kill's reward (`bounty-awarded`, `right-on-commander`,
 * plan 25-01) and the sentence of a fine (`fined-@-credits`, plan 25-08),
 * and the texts of a scoop, the crew surname tables (`nom`), a crew
 * character's description and the rescue and capture rewards (plan 32-01).
 * Oolite's text is kept verbatim, a string or the authored list of alternatives.
 * Expansion (choosing an alternative, substituting a variable) happens in the
 * UI and never in the sim, and never draws from a sim stream (PITFALLS C4
 * point 6). `variables` lists the bracketed names (`[oolite_entityName]`) and
 * percent codes (`%H`, `%R`) that are not description keys: they are runtime
 * values the UI supplies and are never followed. Phases 22 and 23 read this
 * table; nothing imports it in Phase 21.
 *
 * `descriptionIndexes` lists the digit-only keys (`[7]`) as numbers. They are
 * not variables: Oolite expands a key made only of digits from row N of
 * `system_description` (`OOStringExpander.m` `ExpandKey` -> `ExpandDigitKey`),
 * picking one string of the row at random and expanding it again. The rows are
 * compiled as `labels.json` `systemDescription`, so `[7]` resolves through
 * `systemDescription[7]` ("beset", "plagued", ...), with the expansion rules of
 * the system description (TOOLS-WR-03).
 *
 * The compiled file is `{ descriptionIndexes, digrams?, entries, variables }`.
 * `entries` is an array of `{ key, value }` in code-unit order of `key`, never
 * an object keyed by description key (T-21-15). Every pattern is anchored and
 * every list and string is bounded.
 *
 * `digrams` (plan 23-13) is `descriptions.plist`'s `digrams` string, present
 * exactly when a reached string uses `%R`: Oolite expands `%R` to a random
 * name of one to four digrams of it (`OOStringExpander.m`
 * `OldRandomDigrams`), so the UI needs the table to expand the message.
 */

import { z } from "zod";

/** The most entries the subset may hold; the stock closure has 35. */
export const MAX_COMMS_ENTRIES = 64;

/**
 * The most alternatives one entry may list. The longest stock list is the
 * crew surname table `nom1` with 36 (`descriptions.plist`, plan 32-01).
 */
export const MAX_COMMS_ALTERNATIVES = 64;

/** The longest key accepted. */
export const MAX_COMMS_KEY_LENGTH = 96;

/** The longest string accepted. */
export const MAX_COMMS_TEXT_LENGTH = 512;

/** The most variables the subset may list. */
export const MAX_COMMS_VARIABLES = 64;

/**
 * The largest `system_description` row index a digit key may name: the table
 * has 36 rows (`LabelsSchema` `systemDescription`).
 */
export const MAX_COMMS_DESCRIPTION_INDEX = 35;

/**
 * A description key: letters, digits, `_`, `-` and `@` (`fined-@-credits`),
 * starting alphanumeric. An NPC's message cannot name a key with `@`
 * (`src/sim/world/comms.ts`).
 */
export const COMMS_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_@-]*$/;

/**
 * The longest `digrams` string accepted. The stock table has 88 characters
 * (44 pairs, `descriptions.plist`); `%R` reads only its first 64
 * (`OldRandomDigrams`' `& 0x3e`, `OOStringExpander.m:1144`).
 */
export const MAX_COMMS_DIGRAMS_LENGTH = 256;

/** A variable: a bracketed name (no nested brackets) or a `%` code letter. */
export const COMMS_VARIABLE_PATTERN = /^(?:\[[^[\]]{1,64}\]|%[A-Za-z])$/;

const CommsTextSchema = z.string().min(1).max(MAX_COMMS_TEXT_LENGTH);

/**
 * One alternative of a list. It may be empty: Oolite draws an empty
 * alternative as nothing, as the first of the surname suffixes `nom2` ("no
 * suffix", `descriptions.plist`, plan 32-01). A single-string value stays
 * non-empty.
 */
const CommsAlternativeSchema = z.string().max(MAX_COMMS_TEXT_LENGTH);

export const CommsEntrySchema = z.strictObject({
  key: z.string().max(MAX_COMMS_KEY_LENGTH).regex(COMMS_KEY_PATTERN),
  value: z.union([
    CommsTextSchema,
    z.array(CommsAlternativeSchema).min(1).max(MAX_COMMS_ALTERNATIVES),
  ]),
});

export const CommsStringsSchema = z
  .strictObject({
    descriptionIndexes: z
      .array(z.number().int().min(0).max(MAX_COMMS_DESCRIPTION_INDEX))
      .max(MAX_COMMS_DESCRIPTION_INDEX + 1)
      .refine(
        (indexes) =>
          indexes.every(
            (value, index) => index === 0 || (indexes[index - 1] ?? -1) < value,
          ),
        { message: "comms description indexes must be unique and ascending" },
      ),
    entries: z
      .array(CommsEntrySchema)
      .min(1)
      .max(MAX_COMMS_ENTRIES)
      .refine(
        (entries) =>
          new Set(entries.map((entry) => entry.key)).size === entries.length,
        { message: "comms keys must be unique" },
      )
      .refine(
        (entries) =>
          entries.every(
            (entry, index) =>
              index === 0 || (entries[index - 1]?.key ?? "") < entry.key,
          ),
        { message: "comms entries must be in code-unit order of key" },
      ),
    variables: z
      .array(z.string().regex(COMMS_VARIABLE_PATTERN))
      .max(MAX_COMMS_VARIABLES)
      .refine((variables) => new Set(variables).size === variables.length, {
        message: "comms variables must be unique",
      })
      .refine(
        (variables) =>
          variables.every(
            (variable, index) =>
              index === 0 || (variables[index - 1] ?? "") < variable,
          ),
        { message: "comms variables must be in code-unit order" },
      ),
    digrams: z
      .string()
      .min(2)
      .max(MAX_COMMS_DIGRAMS_LENGTH)
      .refine((digrams) => digrams.length % 2 === 0, {
        message: "comms digrams must be whole pairs",
      })
      .optional(),
  })
  .refine(
    (comms) => comms.variables.includes("%R") === (comms.digrams !== undefined),
    {
      message: "comms digrams must be present exactly when a string uses %R",
      path: ["digrams"],
    },
  );

export type CommsEntry = z.infer<typeof CommsEntrySchema>;
export type CommsStrings = z.infer<typeof CommsStringsSchema>;
