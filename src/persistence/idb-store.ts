// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The IndexedDB save adapter (D-13, D-14, T-04-26, T-04-28, T-04-48, T-04-51).
 *
 * Three properties are non-negotiable here:
 *
 * 1. **Commit, not request success.** A write resolves on the transaction's
 *    `oncomplete` and rejects on `onabort`/`onerror`. Resolving on the `put`
 *    request would let a reload race the transaction and lose the save.
 * 2. **One serialized queue.** Every operation chains onto a single promise, so
 *    a launch write, a purchase write and a New-game clear can never interleave
 *    transactions on the same key. A monotonic revision makes a late completion
 *    a no-op instead of an overwrite.
 * 3. **Never fatal, never destructive.** A private-mode, quota, blocked or
 *    version-mismatched database must leave the game running. In particular a
 *    `VersionError` (an existing database newer than v1) marks the store
 *    unavailable and is never repaired by `deleteDatabase`.
 *
 * The connection lifecycle (Phase 26.1, D-10 SAVE-R3): an open that does not
 * answer within `openTimeoutMs` (5 s by default) fails with the reason
 * "timeout", and a connection that opens after that is closed, so a stalled
 * database never leaves the boot waiting. A failed or timed-out open is
 * remembered for the session, never retried. A connection that did open
 * closes itself on `versionchange`, so another tab's schema upgrade is not
 * blocked, and a `close` event (the browser closed it, for example when the
 * user cleared site data) forgets it; either way the next operation opens a
 * fresh connection instead of failing on a dead one. A `close()` this module
 * calls fires no `close` event, so the versionchange handler forgets the
 * connection itself.
 *
 * The adapter is ~130 lines of glue because one object store needs no wrapper
 * dependency (`idb` and `fake-indexeddb` are both outside this plan).
 */

import {
  AUTOSAVE_KEY,
  CORRUPT_SAVE_KEY,
  SAVE_DB_NAME,
  SAVE_DB_VERSION,
  SAVE_STORE_NAME,
} from "./store.js";
import { decide } from "./cas.js";
import { boundCorruptBackup } from "./save.js";
import type { SaveReadResult, SaveStore, WriteResult } from "./store.js";

/** An open/transaction failure, carrying the short reason the probe reports. */
class StoreUnavailableError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "StoreUnavailableError";
  }
}

function reasonOf(error: unknown): string {
  if (error instanceof StoreUnavailableError) return error.reason;
  if (error instanceof Error) return error.message;
  return String(error);
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/** The change a compare-and-set makes to the slot when `decide` allows it. */
type SlotChange =
  | { readonly kind: "write"; readonly json: string }
  | { readonly kind: "clear" };

export interface IndexedDbSaveStoreOptions {
  /** Injectable factory; defaults to the global `indexedDB`. */
  readonly factory?: IDBFactory | undefined;
  /** How long an open may take before it fails with "timeout" (D-10). */
  readonly openTimeoutMs?: number | undefined;
}

/** The default open timeout: long enough for a cold disk (D-10, SAVE-R3). */
const DEFAULT_OPEN_TIMEOUT_MS = 5_000;

export function createIndexedDbSaveStore(
  options: IndexedDbSaveStoreOptions = {},
): SaveStore {
  const factory =
    options.factory ??
    (typeof indexedDB === "undefined" ? undefined : indexedDB);
  const openTimeoutMs = options.openTimeoutMs ?? DEFAULT_OPEN_TIMEOUT_MS;

  let openPromise: Promise<IDBDatabase> | undefined;
  let connection: IDBDatabase | undefined;
  let disposed = false;
  let committedRevision = 0;
  // D-05: the slot content this session last accepted. Only `adopt`, a
  // committed write and a committed clear move it; `read` never does.
  let lastSeen: string | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (factory === undefined) {
        reject(new StoreUnavailableError("unavailable"));
        return;
      }

      let request: IDBOpenDBRequest;
      try {
        request = factory.open(SAVE_DB_NAME, SAVE_DB_VERSION);
      } catch {
        // A throwing `open` is a security/private-mode denial, not a bug.
        reject(new StoreUnavailableError("unavailable"));
        return;
      }

      // `blocked` and the timeout reject the open, but the request may still
      // fire `onsuccess` later; that connection must be closed or it leaks for
      // the session.
      let blocked = false;
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        reject(new StoreUnavailableError("timeout"));
      }, openTimeoutMs);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SAVE_STORE_NAME)) {
          db.createObjectStore(SAVE_STORE_NAME);
        }
      };
      request.onblocked = () => {
        clearTimeout(timer);
        blocked = true;
        reject(new StoreUnavailableError("blocked"));
      };
      request.onerror = () => {
        clearTimeout(timer);
        // T-04-51: a newer database is reported, never deleted or recreated.
        const name = request.error?.name;
        reject(
          new StoreUnavailableError(
            name === "VersionError" ? "version" : "unavailable",
          ),
        );
      };
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        if (blocked || timedOut || disposed) {
          db.close();
          if (disposed) reject(new StoreUnavailableError("disposed"));
          return;
        }
        db.onversionchange = () => {
          db.close();
          forget(db);
        };
        db.onclose = () => {
          forget(db);
        };
        connection = db;
        resolve(db);
      };
    });
  }

  /**
   * Drop a connection that closed, so the next operation opens a fresh one.
   * Only the current connection is forgotten: a late event from an older one
   * must not drop its successor.
   */
  function forget(db: IDBDatabase): void {
    if (connection !== db) return;
    connection = undefined;
    openPromise = undefined;
  }

  function getDatabase(): Promise<IDBDatabase> {
    // One shared promise per store: a failed or timed-out open is remembered
    // as unavailable for the rest of the session rather than retried on every
    // autosave. Only `forget` (a connection that did open and then closed)
    // clears it.
    openPromise ??= openDatabase();
    return openPromise;
  }

  /**
   * Serialize one operation. The runner never rejects: a failure becomes the
   * caller's fallback value, which is what keeps a full quota out of the frame
   * loop.
   */
  function enqueue<T>(
    run: () => Promise<T>,
    fallback: (reason: string) => T,
  ): Promise<T> {
    const result = queue.then(async () => {
      if (disposed) return fallback("disposed");
      try {
        return await run();
      } catch (error) {
        return fallback(reasonOf(error));
      }
    });
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function runTransaction(
    db: IDBDatabase,
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => void,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let transaction: IDBTransaction;
      try {
        transaction = db.transaction(SAVE_STORE_NAME, mode);
      } catch (error) {
        reject(asError(error));
        return;
      }

      // `oncomplete` is the durability boundary (T-04-48).
      transaction.oncomplete = () => {
        resolve();
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error("aborted"));
      };
      transaction.onerror = () => {
        reject(transaction.error ?? new Error("error"));
      };

      try {
        work(transaction.objectStore(SAVE_STORE_NAME));
      } catch (error) {
        try {
          transaction.abort();
        } catch {
          // Already aborting or finished; the original error is the report.
        }
        reject(asError(error));
      }
    });
  }

  /**
   * D-05: one readwrite transaction that gets the slot, decides with the
   * shared `decide`, then puts, deletes or aborts, all inside the get's
   * `onsuccess` (the transaction is still active there, and no await sits
   * between the check and the change). A stored value that is not a string is
   * never ours, so it counts as changed. Resolves "changed" when the slot moved
   * behind this session's back, "committed" otherwise (a clear of an empty slot
   * commits as a no-op). A `put` or `delete` that throws aborts the
   * transaction and rejects with its own error, as it did when it ran
   * synchronously in `runTransaction`, instead of escaping the event handler.
   */
  async function compareAndSet(
    db: IDBDatabase,
    operation: SlotChange,
  ): Promise<"committed" | "changed"> {
    let changed = false;
    let failure: unknown;
    try {
      await runTransaction(db, "readwrite", (store) => {
        const request = store.get(AUTOSAVE_KEY);
        request.onsuccess = () => {
          try {
            const value: unknown = request.result;
            if (value === undefined || value === null) {
              changed = apply(store, operation, undefined);
            } else if (typeof value === "string") {
              changed = apply(store, operation, value);
            } else {
              changed = true;
            }
          } catch (error) {
            failure = error;
          }
          if (changed || failure !== undefined) {
            try {
              store.transaction.abort();
            } catch {
              // Already aborting or finished; the marker is the report.
            }
          }
        };
      });
    } catch (error) {
      // The abort above rejects the transaction; the marker, not that
      // rejection, is the report. Any other rejection is the store's failure.
      if (failure !== undefined) throw asError(failure);
      if (changed) return "changed";
      throw error;
    }
    return "committed";
  }

  /** Put or delete when `decide` allows it; true when the slot changed. */
  function apply(
    store: IDBObjectStore,
    operation: SlotChange,
    current: string | undefined,
  ): boolean {
    if (operation.kind === "write") {
      if (decide("write", current, lastSeen) === "changed") return true;
      store.put(operation.json, AUTOSAVE_KEY);
      return false;
    }
    const decision = decide("clear", current, lastSeen);
    if (decision === "changed") return true;
    if (decision === "proceed") store.delete(AUTOSAVE_KEY);
    return false;
  }

  return {
    read(): Promise<SaveReadResult> {
      return enqueue<SaveReadResult>(
        async () => {
          const db = await getDatabase();
          const raw = await new Promise<string | null>((resolve, reject) => {
            let transaction: IDBTransaction;
            try {
              transaction = db.transaction(SAVE_STORE_NAME, "readonly");
            } catch (error) {
              reject(asError(error));
              return;
            }
            const request = transaction
              .objectStore(SAVE_STORE_NAME)
              .get(AUTOSAVE_KEY);
            request.onsuccess = () => {
              const value: unknown = request.result;
              if (value === undefined || value === null) resolve(null);
              else if (typeof value === "string") resolve(value);
              // We only ever write strings. Anything else is an untrusted shape
              // this build will not guess at; the caller treats it as absent.
              else reject(new Error("save-shape"));
            };
            request.onerror = () => {
              reject(request.error ?? new Error("read-failed"));
            };
            transaction.onabort = () => {
              reject(transaction.error ?? new Error("aborted"));
            };
          });
          return raw === null
            ? ({ kind: "absent" } as const)
            : ({ kind: "ok", raw } as const);
        },
        (reason) => ({ kind: "error", reason }),
      );
    },

    write(json: string, revision: number): Promise<WriteResult> {
      return enqueue<WriteResult>(
        async () => {
          if (revision <= committedRevision) {
            return { committed: false, revision, reason: "stale" };
          }
          const db = await getDatabase();
          const outcome = await compareAndSet(db, { kind: "write", json });
          if (outcome === "changed") {
            return { committed: false, revision, reason: "changed" };
          }
          committedRevision = revision;
          lastSeen = json;
          return { committed: true, revision };
        },
        (reason) => ({ committed: false, revision, reason }),
      );
    },

    clear(revision: number): Promise<WriteResult> {
      return enqueue<WriteResult>(
        async () => {
          if (revision <= committedRevision) {
            return { committed: false, revision, reason: "stale" };
          }
          const db = await getDatabase();
          const outcome = await compareAndSet(db, { kind: "clear" });
          if (outcome === "changed") {
            return { committed: false, revision, reason: "changed" };
          }
          committedRevision = revision;
          lastSeen = undefined;
          return { committed: true, revision };
        },
        (reason) => ({ committed: false, revision, reason }),
      );
    },

    adopt(raw: string | undefined): void {
      lastSeen = raw;
    },

    backupCorrupt(raw: string): Promise<void> {
      return enqueue<void>(
        async () => {
          const db = await getDatabase();
          await runTransaction(db, "readwrite", (store) => {
            store.put(boundCorruptBackup(raw), CORRUPT_SAVE_KEY);
          });
        },
        () => undefined,
      );
    },

    dispose(): void {
      disposed = true;
      const current = connection;
      connection = undefined;
      try {
        current?.close();
      } catch {
        // An already-closed connection is exactly the desired state.
      }
      // Close a connection that resolves after disposal, so no earlier open can
      // leave the database locked for the next page.
      void openPromise
        ?.then((db) => {
          db.close();
        })
        .catch(() => undefined);
    },
  };
}
