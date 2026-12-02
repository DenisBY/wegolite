// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The comms string loader (DATA-17; plan 23-13, D-09).
 *
 * `generated/comms.json` is a shipped static asset, loaded as a `?raw` string
 * and `JSON.parse`d like `labels.ts`, and validated with the strict
 * `CommsStringsSchema` because its strings become HUD text. It is the only
 * importer of the compiled comms strings; the sim never reads them (comms text
 * is expanded in the UI only, PITFALLS C4 point 6).
 *
 * `parseComms` is exported so a Node test can exercise the same validation
 * against the committed bytes without `import.meta.glob`.
 */

import { CommsStringsSchema } from "./schemas/comms.js";
import type { CommsStrings } from "./schemas/comms.js";

const COMMS_PATH = "./generated/comms.json";

const lazyComms = import.meta.glob("./generated/comms.json", {
  query: "?raw",
  import: "default",
});

/** A missing or invalid generated comms record. */
export class CommsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CommsError";
  }
}

/**
 * Validate an untrusted comms record.
 *
 * @throws {CommsError} naming the first failing path or a non-record input.
 */
export function parseComms(value: unknown): CommsStrings {
  const result = CommsStringsSchema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where =
      issue === undefined || issue.path.length === 0
        ? "record"
        : issue.path.join(".");
    throw new CommsError(
      `Wegolite: the comms record is invalid at ${where}: ${
        issue === undefined ? "unknown issue" : issue.message
      }.`,
    );
  }
  return result.data;
}

let cachedComms: Promise<CommsStrings> | undefined;

/** Load and validate the committed comms record once. */
export function loadComms(): Promise<CommsStrings> {
  cachedComms ??= (async () => {
    const load = lazyComms[COMMS_PATH];
    if (load === undefined) {
      throw new CommsError(
        `Wegolite: expected the comms record at ${COMMS_PATH}, but it is missing.`,
      );
    }
    const parsed: unknown = JSON.parse(await load()) as unknown;
    return parseComms(parsed);
  })();
  return cachedComms;
}
