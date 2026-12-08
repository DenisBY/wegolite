// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * Kill-credit consumer tripwire (Phase 17, D-10 and D-13.1; Phase 23 D-17;
 * rewritten by plan 25-01, D11).
 *
 * The credit of a kill is settled: it is the source of the damage record that
 * emptied the victim, and two ships that kill each other in one tick are
 * credited to each other, whatever their ids (the todo named below holds the
 * decision). Its consumers are the entries of `KILL_CREDIT_CONSUMERS`, each
 * with the test that covers it, a same-tick mutual kill included. Every other
 * file stays banned, so a new consumer is added here together with its test.
 *
 * It scans comment-stripped `src/**` for three things:
 *
 * - the AI kill notifications `shipTargetDestroyed` and `shipKilledOther`
 *   outside the two files that define and post them,
 * - the whole word `killer` outside the kill path and the consumers that read
 *   the credit. Every way to read the credit names the field: a property or
 *   index read, a destructuring pattern, an alias of the type. A local variable
 *   that is merely named `killer` is flagged too, which is the signal the guard
 *   wants to raise: a new file talking about a killer is where the credit gets
 *   consumed, and
 * - the player's settled reward, the event kind `killRewarded`, outside its
 *   definition and the consumers of it.
 *
 * D-17 (Phase 23, consensus): the priority AI handles `shipKilledOther` with
 * comms only (`responseComponent_standard_shipKilledOther`,
 * `oolite-priorityai.js:5544-5576`) and reads no credit. Dead killers get no
 * events: every kill of a tick is resolved before the one drain that delivers
 * the notifications, and a dead entity is skipped (`deliverAiEvent`), so in a
 * same-tick mutual kill neither killer is told, though each is credited. The
 * event name alone is therefore allowed in the one priority event file,
 * `src/sim/ai/priority/responses.ts` (`SHIP_KILLED_OTHER_FILES`);
 * `shipTargetDestroyed` and the word `killer` stay banned there, and every
 * other file, the handler sets and the composition root included, stays banned
 * for the name. The comms tripwire
 * (`tests/guards/comms-killed-template.test.ts`) fails before a kill message
 * could reach the player.
 *
 * It is a tripwire, not a proof: it cannot see a credit carried by a name other
 * than `killer`.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { lineOf, listSrcFiles, withoutComments } from "./source-scan.js";

const REPO_ROOT = process.cwd();

const KILL_CREDIT_TODO =
  ".planning/todos/completed/2026-11-18-mutual-kill-credit-symmetry.md";

/** The files that define or post the AI kill notifications. */
const KILL_EVENT_FILES: readonly string[] = [
  "src/sim/ai/types.ts",
  "src/sim/world/kill.ts",
];

/**
 * D-17: the files that may name `shipKilledOther` besides the kill-event files,
 * the event name only (`shipTargetDestroyed` and `killer` stay banned there).
 */
const SHIP_KILLED_OTHER_FILES: readonly string[] = [
  "src/sim/ai/priority/responses.ts",
];

/** The kill path: the files that find, record and hand on the kill credit. */
const KILL_PATH_FILES: readonly string[] = [
  "src/sim/world/kill.ts",
  "src/sim/combat/ledger.ts",
  "src/sim/combat/step.ts",
  "src/sim/events.ts",
];

/** The file that defines the player's reward event. */
const REWARD_EVENT_FILE = "src/sim/events.ts";

/** A file that may consume the credit, and what it may name. */
interface KillCreditConsumer {
  readonly path: string;
  readonly names: readonly ("killer" | "killRewarded")[];
  /** The test that covers it, a same-tick mutual kill included. */
  readonly coveredBy: string;
}

const KILL_CREDIT_CONSUMERS: readonly KillCreditConsumer[] = [
  {
    // `settleKill`: the player's tally and reward, the mark for a police ship.
    path: "src/sim/combat/kill-credit.ts",
    names: ["killer", "killRewarded"],
    coveredBy: "tests/app/session/event-router-bounty.test.ts",
  },
  {
    // The `killRewarded` arm of the damage flow: the credits and the HUD lines.
    path: "src/app/session/event-router.ts",
    names: ["killRewarded"],
    coveredBy: "tests/app/session/event-router-bounty.test.ts",
  },
];

const KILL_CREDIT_RULE = `kill credit has a new consumer: add it to KILL_CREDIT_CONSUMERS with a test that covers a same-tick mutual kill (D11), see ${KILL_CREDIT_TODO}`;

interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** Whether the consumer list allows `path` to name `word`. */
function isConsumerOf(
  path: string,
  word: KillCreditConsumer["names"][number],
): boolean {
  return KILL_CREDIT_CONSUMERS.some(
    (consumer) => consumer.path === path && consumer.names.includes(word),
  );
}

/** Violations over `files`: `<path>:<line>: <rule>`; comments never count. */
function killCreditViolations(files: readonly SourceFile[]): string[] {
  const found: string[] = [];
  for (const { path, source } of files) {
    const cleaned = withoutComments(source);

    if (!KILL_EVENT_FILES.includes(path)) {
      for (const match of cleaned.matchAll(
        /\b(?:shipTargetDestroyed|shipKilledOther)\b/g,
      )) {
        if (
          match[0] === "shipKilledOther" &&
          SHIP_KILLED_OTHER_FILES.includes(path)
        ) {
          continue;
        }
        found.push(
          `${path}:${lineOf(cleaned, match.index)}: ${KILL_CREDIT_RULE}`,
        );
      }
    }

    if (path !== REWARD_EVENT_FILE && !isConsumerOf(path, "killRewarded")) {
      for (const match of cleaned.matchAll(/\bkillRewarded\b/g)) {
        found.push(
          `${path}:${lineOf(cleaned, match.index)}: ${KILL_CREDIT_RULE}`,
        );
      }
    }

    if (KILL_PATH_FILES.includes(path) || isConsumerOf(path, "killer")) {
      continue;
    }
    for (const match of cleaned.matchAll(/\bkiller\b/g)) {
      found.push(
        `${path}:${lineOf(cleaned, match.index)}: ${KILL_CREDIT_RULE}`,
      );
    }
  }
  return found;
}

describe("kill credit has no consumer outside the listed ones", () => {
  const APP = "src/app/session/x.ts";
  const violationsOf = (source: string, path = APP): string[] =>
    killCreditViolations([{ path, source }]);

  it("finds no other consumer anywhere in src today", () => {
    const files = listSrcFiles();

    // Vacuity floor: a broken walk must fail rather than pass on an empty list.
    expect(files.length).toBeGreaterThanOrEqual(100);
    for (const path of [
      ...KILL_EVENT_FILES,
      ...KILL_PATH_FILES,
      ...SHIP_KILLED_OTHER_FILES,
      ...KILL_CREDIT_CONSUMERS.map((consumer) => consumer.path),
    ]) {
      expect(files).toContain(path);
    }

    const found = killCreditViolations(
      files.map((path) => ({
        path,
        source: readFileSync(join(REPO_ROOT, path), "utf8"),
      })),
    );
    expect(found, found.join("\n")).toEqual([]);
  });

  it.each(KILL_CREDIT_CONSUMERS)(
    "has a test for $path, which names the credit it is listed for",
    ({ path, names, coveredBy }) => {
      const cleaned = withoutComments(
        readFileSync(join(REPO_ROOT, path), "utf8"),
      );

      expect(existsSync(join(REPO_ROOT, coveredBy)), coveredBy).toBe(true);
      for (const name of names) expect(cleaned).toContain(name);
    },
  );

  it("names the decided todo in its message", () => {
    const found = violationsOf("const who = event.killer;\n");

    expect(found).toEqual([`${APP}:1: ${KILL_CREDIT_RULE}`]);
    expect(found[0]).toContain(KILL_CREDIT_TODO);
    expect(existsSync(join(REPO_ROOT, KILL_CREDIT_TODO))).toBe(true);
  });

  it("allows the listed consumers what they are listed for, and no more", () => {
    const credit = "const who = hit.killer;\n";
    const reward = 'if (event.kind === "killRewarded") pay();\n';

    expect(violationsOf(credit, "src/sim/combat/kill-credit.ts")).toEqual([]);
    expect(violationsOf(reward, "src/app/session/event-router.ts")).toEqual([]);
    expect(violationsOf(credit, "src/app/session/event-router.ts")).toEqual([
      `src/app/session/event-router.ts:1: ${KILL_CREDIT_RULE}`,
    ]);
    expect(violationsOf(reward)).toEqual([`${APP}:1: ${KILL_CREDIT_RULE}`]);
  });

  it("reports every way to read the credit: property, optional property, index, destructuring, alias", () => {
    for (const source of [
      "const a = event.killer;\n",
      "const a = event?.killer;\n",
      "const a = event.\n  killer;\n",
      'const a = event["killer"];\n',
      "const { killer } = event;\n",
      "const { victim, killer: who } = event;\n",
      "events.map(({ killer }) => killer);\n",
      "const { victim: { killer } } = event;\n",
      "const k = event; const who = k[`killer`];\n",
      "type Credit = Event['killer'];\n",
    ]) {
      expect(violationsOf(source), source).not.toEqual([]);
    }
  });

  it("reports the AI kill notifications outside the two files that post them", () => {
    const pilot = [
      "switch (event.name) {",
      '  case "shipKilledOther":',
      "    break;",
      "}",
      "",
    ].join("\n");

    expect(violationsOf(pilot, "src/sim/ai/pilots/x.ts")).toEqual([
      `src/sim/ai/pilots/x.ts:2: ${KILL_CREDIT_RULE}`,
    ]);
    expect(violationsOf('const n = "shipTargetDestroyed";\n')).toHaveLength(1);
  });

  it("allows the kill path to read the credit and to name the events", () => {
    expect(
      violationsOf("const who = hit.killer;\n", "src/sim/combat/step.ts"),
    ).toEqual([]);
    expect(
      violationsOf(
        'postAiEvent(w, { name: "shipKilledOther" });\n',
        "src/sim/world/kill.ts",
      ),
    ).toEqual([]);
    // The kill-event allowlist is narrower than the credit-read allowlist.
    expect(
      violationsOf('const n = "shipKilledOther";\n', "src/sim/events.ts"),
    ).toHaveLength(1);
  });

  it("allows shipKilledOther in the priority responses only, under D-17", () => {
    const named =
      'const entry = { shipKilledOther: "standard_shipKilledOther" };\n';

    expect(violationsOf(named, "src/sim/ai/priority/responses.ts")).toEqual([]);
    for (const path of [
      "src/sim/ai/priority/handlers.ts",
      "src/sim/ai/priority.ts",
      "src/sim/ai/priority/engine.ts",
      "src/sim/world/step.ts",
    ]) {
      expect(violationsOf(named, path), path).toEqual([
        `${path}:1: ${KILL_CREDIT_RULE}`,
      ]);
    }
  });

  it("still bans shipTargetDestroyed and the credit in the priority responses", () => {
    const path = "src/sim/ai/priority/responses.ts";

    expect(
      violationsOf('const n = "shipTargetDestroyed";\n', path),
    ).toHaveLength(1);
    expect(violationsOf("const who = event.killer;\n", path)).toHaveLength(1);
    expect(violationsOf("const killer = 3;\n", path)).toHaveLength(1);
  });

  it("flags a local merely named killer, and passes the other words", () => {
    expect(violationsOf("const killer = 3;\n")).toHaveLength(1);
    expect(
      violationsOf(
        "const killers = 1; const killerX = 2; const bekiller = 3;\n",
      ),
    ).toEqual([]);
  });

  it("ignores the credit and the events named in comments", () => {
    const text = [
      "// reads event.killer and shipKilledOther",
      "/* const { killer } = event; shipTargetDestroyed */",
      "/**",
      " * hit.killer, event?.killer, event['killer']",
      " */",
      "export const ok = 1;",
      "",
    ].join("\n");

    expect(violationsOf(text)).toEqual([]);
  });

  it("reports at the line of the read", () => {
    const text = ["const a = 1;", "", "const who = event.killer;", ""].join(
      "\n",
    );

    expect(violationsOf(text)).toEqual([`${APP}:3: ${KILL_CREDIT_RULE}`]);
  });
});
