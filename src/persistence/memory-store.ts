// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-memory save store (T-04-48, Pitfall: no `fake-indexeddb`).
 *
 * It implements the same commit/revision contract and the same compare-and-set
 * (D-05, `cas.ts`) as the browser adapter, so the autosave and restore paths
 * are proved in Node without a new dependency.
 * Playwright is the only place real IndexedDB is exercised.
 */

import { decide } from "./cas.js";
import { boundCorruptBackup } from "./save.js";
import type { SaveReadResult, SaveStore, WriteResult } from "./store.js";

export interface MemorySaveStoreOptions {
  /** Resolve writes as a swallowed failure instead of committing. */
  readonly failWrites?: boolean;
  /** Reject writes outright, so a caller must catch them. */
  readonly rejectWrites?: boolean;
  /** Start with a raw blob already stored (a previous session's save). */
  readonly raw?: string;
}

export class MemorySaveStore implements SaveStore {
  /** The raw blobs that actually committed, in order. */
  readonly writes: string[] = [];
  /** How many clears committed. */
  clears = 0;
  /** Every corrupt blob handed to `backupCorrupt`, in order. */
  readonly backups: string[] = [];
  /** The highest revision that was applied. */
  committedRevision = 0;

  private stored: string | null;
  /**
   * D-05: the slot content the session last accepted, starting at the initial
   * content (the boot read a session built on this store would adopt).
   */
  private lastSeen: string | undefined;
  private disposed = false;
  private readonly failWrites: boolean;
  private readonly rejectWrites: boolean;

  constructor(options: MemorySaveStoreOptions = {}) {
    this.failWrites = options.failWrites === true;
    this.rejectWrites = options.rejectWrites === true;
    this.stored = options.raw ?? null;
    this.lastSeen = options.raw;
  }

  /** The raw blob currently stored, for assertions. */
  get raw(): string | null {
    return this.stored;
  }

  read(): Promise<SaveReadResult> {
    if (this.disposed) {
      return Promise.resolve({ kind: "error", reason: "disposed" });
    }
    return Promise.resolve(
      this.stored === null
        ? { kind: "absent" }
        : { kind: "ok", raw: this.stored },
    );
  }

  write(json: string, revision: number): Promise<WriteResult> {
    if (this.disposed) {
      return Promise.resolve({
        committed: false,
        revision,
        reason: "disposed",
      });
    }
    if (this.rejectWrites) {
      return Promise.reject(new Error("save store rejected the write"));
    }
    if (this.failWrites) {
      return Promise.resolve({
        committed: false,
        revision,
        reason: "write-failed",
      });
    }
    if (revision <= this.committedRevision) {
      return Promise.resolve({ committed: false, revision, reason: "stale" });
    }
    if (
      decide("write", this.stored ?? undefined, this.lastSeen) === "changed"
    ) {
      return Promise.resolve({ committed: false, revision, reason: "changed" });
    }
    this.stored = json;
    this.lastSeen = json;
    this.writes.push(json);
    this.committedRevision = revision;
    return Promise.resolve({ committed: true, revision });
  }

  clear(revision: number): Promise<WriteResult> {
    if (this.disposed) {
      return Promise.resolve({
        committed: false,
        revision,
        reason: "disposed",
      });
    }
    if (revision <= this.committedRevision) {
      return Promise.resolve({ committed: false, revision, reason: "stale" });
    }
    if (
      decide("clear", this.stored ?? undefined, this.lastSeen) === "changed"
    ) {
      return Promise.resolve({ committed: false, revision, reason: "changed" });
    }
    // "done" (an already empty slot) commits as a no-op, like "proceed".
    this.stored = null;
    this.lastSeen = undefined;
    this.clears += 1;
    this.committedRevision = revision;
    return Promise.resolve({ committed: true, revision });
  }

  adopt(raw: string | undefined): void {
    this.lastSeen = raw;
  }

  /**
   * Test only: another tab (or a build left open across an update) replaces
   * the slot behind the session's back. The session's last-accepted blob does
   * not move, exactly as when a real external writer touches IndexedDB.
   */
  writeFromAnotherTab(raw: string | undefined): void {
    this.stored = raw ?? null;
  }

  backupCorrupt(raw: string): Promise<void> {
    if (!this.disposed) this.backups.push(boundCorruptBackup(raw));
    return Promise.resolve();
  }

  dispose(): void {
    this.disposed = true;
  }
}
