// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The compare-and-set decision for the save slot (Phase 26.1, D-05).
 *
 * The one-tab lock (`src/app/tab-ownership.ts`) is the first line; this is the
 * second, for a tab left open across a deploy or a browser without the lock
 * API. A session may replace or delete the slot only while it still holds the
 * blob this session last accepted (its boot read, a successful Load, or its
 * own committed write or clear). Anything else was written behind its back and
 * must not be overwritten or deleted.
 *
 * Both values may be absent: `current` when the slot holds nothing, `lastSeen`
 * when the session accepted an empty slot (or accepted nothing yet). Two
 * absences are equal, so a session that started on an empty slot may write
 * the first save; a slot another tab emptied (New game) is not refilled by a
 * session that last saw a save there, and a slot another tab filled is not
 * overwritten by a session that last saw it empty.
 *
 * The adapters call this inside the readwrite transaction that also puts or
 * deletes, so no other writer can slip between the check and the change.
 */

/** What a write or clear may do with the slot as it stands. */
export type CasDecision =
  /** The slot is as this session last accepted it: put or delete. */
  | "proceed"
  /** A clear of a slot that is already empty: nothing to do, a committed no-op. */
  | "done"
  /** The slot changed behind this session's back: commit nothing. */
  | "changed";

export function decide(
  operation: "write",
  current: string | undefined,
  lastSeen: string | undefined,
): "proceed" | "changed";
export function decide(
  operation: "clear",
  current: string | undefined,
  lastSeen: string | undefined,
): CasDecision;
export function decide(
  operation: "write" | "clear",
  current: string | undefined,
  lastSeen: string | undefined,
): CasDecision {
  if (operation === "clear" && current === undefined) return "done";
  return current === lastSeen ? "proceed" : "changed";
}
