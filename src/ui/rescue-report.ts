// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The docking report's rescue lines (Phase 32, D-11, plan 32-12).
 *
 * Oolite appends one text per settled crew member to the docking report
 * (`processEscapePods`, `PlayerEntityContracts.m:100-129` at 7437f22), its key
 * chosen by the branch: `rescue-reward-for-@@-@-credits` for an insurance
 * payment, `capture-reward-for-@@-@-credits` for a bounty, and their `-@-alt`
 * lists for a crew with both insurance and a legal status
 * (`descriptions.plist:2127-2136`). Each `%@` takes, in order, the crew's
 * name, its short description and the amount paid, and an `-alt` text also
 * the other amount. Amounts are numbers only (`OOStringFromDeciCredits(x, YES,
 * NO)`): the templates carry their own ₢ signs, kept verbatim, and the first
 * capture alternative's second amount has none. A slave gives no line.
 *
 * The templates come from `content.texts` (`crewContentFrom`, plan 32-02).
 * Each line drops the template's trailing newline: the card shows one line
 * per paragraph. Pure: no DOM, no clock, no draw (the `-alt` choice is the
 * record's `variant`).
 */

import { formatDecicreditAmount } from "../sim/player/profile.js";
import type { SettlementRecord } from "../sim/law/rescue.js";
import type { CrewContent, CrewText } from "../sim/world/crew-character.js";
import { crewDescription, crewName } from "./crew-name.js";

/** Oolite's placeholder for one argument. */
const PLACEHOLDER = /%@/gu;

/** The text of `value`: itself, or the list entry `variant % count`. */
function chosen(value: CrewText, variant: number): string {
  if (typeof value === "string") return value;
  return value[variant % value.length] ?? "";
}

/** `template` with its `%@` filled in order and its trailing newline dropped. */
function filled(template: string, values: readonly string[]): string {
  let next = 0;
  return template
    .replace(PLACEHOLDER, () => values[next++] ?? "")
    .replace(/\n$/u, "");
}

/**
 * The report lines of `records`, in order, one per rescued or captured crew
 * member. `systemName` is the current system's name, used only for a name's
 * `%H`; the origin's name comes from `content.systems`.
 */
export function rescueLines(
  records: readonly SettlementRecord[],
  content: CrewContent,
  systemName: string,
): string[] {
  const lines: string[] = [];
  for (const record of records) {
    if (record.kind === "slave") continue;
    const who = [
      crewName(record.crew, content, systemName),
      crewDescription(record.crew, content),
      formatDecicreditAmount(record.paid),
    ];
    if ("variant" in record) {
      const key =
        record.kind === "insurance"
          ? "rescue-reward-for-@@-@-credits-@-alt"
          : "capture-reward-for-@@-@-credits-@-alt";
      lines.push(
        filled(chosen(content.texts[key], record.variant), [
          ...who,
          formatDecicreditAmount(record.other),
        ]),
      );
    } else {
      const key =
        record.kind === "insurance"
          ? "rescue-reward-for-@@-@-credits"
          : "capture-reward-for-@@-@-credits";
      lines.push(filled(chosen(content.texts[key], 0), who));
    }
  }
  return lines;
}
