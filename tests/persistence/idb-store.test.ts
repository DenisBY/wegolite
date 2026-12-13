// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The IndexedDB save store after `dispose` (Phase 26.1, plan 13, D-05).
 *
 * A tab that loses the game to another tab disposes its store. A write it
 * would still queue must then commit nothing and open nothing. Node has no
 * `indexedDB`, so a store built with no factory opens nothing here either way:
 * without `dispose` its write resolves "unavailable", with it "disposed".
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { createIndexedDbSaveStore } from "../../src/persistence/idb-store.js";

describe("createIndexedDbSaveStore dispose", () => {
  it("should resolve a write queued just before dispose as not committed, reason disposed", async () => {
    // Arrange
    const store = createIndexedDbSaveStore();

    // Act
    const queued = store.write('{"version":7}', 1);
    store.dispose();
    const result = await queued;

    // Assert
    expect(result).toEqual({
      committed: false,
      revision: 1,
      reason: "disposed",
    });
  });

  it("should resolve a write made after dispose as not committed, reason disposed", async () => {
    // Arrange
    const store = createIndexedDbSaveStore();
    store.dispose();

    // Act
    const result = await store.write('{"version":7}', 2);

    // Assert
    expect(result).toEqual({
      committed: false,
      revision: 2,
      reason: "disposed",
    });
  });

  it("should report the missing database, not disposal, for a write on a live store", async () => {
    // Act
    const result = await createIndexedDbSaveStore().write('{"version":7}', 3);

    // Assert
    expect(result).toEqual({
      committed: false,
      revision: 3,
      reason: "unavailable",
    });
  });
});

/**
 * The open timeout and the connection lifecycle (Phase 26.1, plan 15, D-10
 * SAVE-R3), over a hand-written fake factory: no `fake-indexeddb`. The fake
 * answers only what the adapter uses: `open` with its request events, and a
 * connection whose readonly `get` finds an empty slot. A connection that was
 * closed throws on `transaction`, as a real one does.
 */
describe("createIndexedDbSaveStore open timeout and connection lifecycle", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("should resolve a read with reason timeout when the open never answers", async () => {
    // Arrange
    vi.useFakeTimers();
    const factory = new FakeFactory({ answer: false });
    const store = createIndexedDbSaveStore({ factory: factory.asFactory() });

    // Act
    const read = track(store.read());
    await vi.advanceTimersByTimeAsync(4_999);
    const before = read.settled;
    await vi.advanceTimersByTimeAsync(1);

    // Assert: still waiting just before the 5 s default, then the timeout.
    expect(before).toBe(false);
    expect(read.settled).toBe(true);
    expect(read.value).toEqual({ kind: "error", reason: "timeout" });
  });

  it("should close a connection that opens after the timeout", async () => {
    // Arrange
    vi.useFakeTimers();
    const factory = new FakeFactory({ answer: false });
    const store = createIndexedDbSaveStore({
      factory: factory.asFactory(),
      openTimeoutMs: 100,
    });
    const read = track(store.read());
    await vi.advanceTimersByTimeAsync(100);
    expect(read.settled).toBe(true);

    // Act
    const late = factory.succeed(0);

    // Assert
    expect(late.closed).toBe(true);
  });

  it("should remember a timed-out open instead of opening again", async () => {
    // Arrange
    vi.useFakeTimers();
    const factory = new FakeFactory({ answer: false });
    const store = createIndexedDbSaveStore({
      factory: factory.asFactory(),
      openTimeoutMs: 100,
    });
    const first = track(store.read());
    await vi.advanceTimersByTimeAsync(100);
    expect(first.settled).toBe(true);

    // Act
    const second = track(store.read());
    await vi.advanceTimersByTimeAsync(0);

    // Assert
    expect(second.value).toEqual({ kind: "error", reason: "timeout" });
    expect(factory.opens).toBe(1);
  });

  it("should remember a failed open instead of opening again", async () => {
    // Arrange
    const factory = new FakeFactory({ answer: false });
    const store = createIndexedDbSaveStore({ factory: factory.asFactory() });
    const first = store.read();
    await vi.waitFor(() => {
      expect(factory.opens).toBe(1);
    });
    factory.fail(0);
    await first;

    // Act
    const second = await store.read();

    // Assert
    expect(second).toEqual({ kind: "error", reason: "unavailable" });
    expect(factory.opens).toBe(1);
  });

  it("should close the connection on versionchange and open a fresh one for the next operation", async () => {
    // Arrange
    const factory = new FakeFactory({ answer: true });
    const store = createIndexedDbSaveStore({ factory: factory.asFactory() });
    expect(await store.read()).toEqual({ kind: "absent" });
    const first = factory.connection(0);

    // Act
    first.dispatch("versionchange");
    const next = await store.read();

    // Assert
    expect(first.closed).toBe(true);
    expect(next).toEqual({ kind: "absent" });
    expect(factory.opens).toBe(2);
  });

  it("should open a fresh connection after the browser closed the old one", async () => {
    // Arrange
    const factory = new FakeFactory({ answer: true });
    const store = createIndexedDbSaveStore({ factory: factory.asFactory() });
    expect(await store.read()).toEqual({ kind: "absent" });
    const first = factory.connection(0);

    // Act: the browser closes the connection (storage cleared), which fires
    // `close` on it.
    first.closed = true;
    first.dispatch("close");
    const next = await store.read();

    // Assert
    expect(next).toEqual({ kind: "absent" });
    expect(factory.opens).toBe(2);
  });

  it("should keep using an open connection while nothing closed it", async () => {
    // Arrange
    const factory = new FakeFactory({ answer: true });
    const store = createIndexedDbSaveStore({ factory: factory.asFactory() });

    // Act
    await store.read();
    await store.read();

    // Assert
    expect(factory.opens).toBe(1);
  });
});

// Helpers

/** Watch a promise without awaiting it, so a test can see it is still pending. */
function track<T>(promise: Promise<T>): {
  readonly settled: boolean;
  readonly value: T | undefined;
} {
  const state: { settled: boolean; value: T | undefined } = {
    settled: false,
    value: undefined,
  };
  void promise.then((value) => {
    state.settled = true;
    state.value = value;
  });
  return state;
}

/** A request whose events the fake fires; the adapter assigns the handlers. */
class FakeRequest<T> {
  result: T | undefined;
  error: DOMException | null = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onblocked: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

/** A connection: an empty slot, and the two lifecycle events. */
class FakeConnection {
  closed = false;
  onversionchange: (() => void) | null = null;
  onclose: (() => void) | null = null;
  readonly objectStoreNames = { contains: (): boolean => true };

  close(): void {
    this.closed = true;
  }

  /** Fire `versionchange` or `close` on this connection. */
  dispatch(type: "versionchange" | "close"): void {
    if (type === "versionchange") this.onversionchange?.();
    else this.onclose?.();
  }

  transaction(): {
    onabort: (() => void) | null;
    error: DOMException | null;
    objectStore: () => { get: () => FakeRequest<undefined> };
  } {
    if (this.closed) {
      throw new DOMException(
        "The database connection is closing.",
        "InvalidStateError",
      );
    }
    return {
      onabort: null,
      error: null,
      objectStore: () => ({
        get: () => {
          const request = new FakeRequest<undefined>();
          void Promise.resolve().then(() => request.onsuccess?.());
          return request;
        },
      }),
    };
  }
}

/** The factory: counts opens and answers them now or when the test says. */
class FakeFactory {
  private readonly requests: FakeRequest<FakeConnection>[] = [];

  constructor(private readonly options: { readonly answer: boolean }) {}

  get opens(): number {
    return this.requests.length;
  }

  /** The adapter takes an `IDBFactory`; the fake stands in for it by design. */
  asFactory(): IDBFactory {
    return this as unknown as IDBFactory;
  }

  open(): FakeRequest<FakeConnection> {
    const request = new FakeRequest<FakeConnection>();
    const index = this.requests.length;
    this.requests.push(request);
    if (this.options.answer) {
      void Promise.resolve().then(() => this.succeed(index));
    }
    return request;
  }

  /** Answer open `index` with a fresh connection. */
  succeed(index: number): FakeConnection {
    const request = this.requests[index];
    if (request === undefined) throw new Error(`no open ${String(index)}`);
    const connection = new FakeConnection();
    request.result = connection;
    request.onsuccess?.();
    return connection;
  }

  /** Fail open `index` the way a denied database does. */
  fail(index: number): void {
    const request = this.requests[index];
    if (request === undefined) throw new Error(`no open ${String(index)}`);
    request.error = new DOMException("denied", "UnknownError");
    request.onerror?.();
  }

  /** The connection open `index` resolved with. */
  connection(index: number): FakeConnection {
    const connection = this.requests[index]?.result;
    if (connection === undefined)
      throw new Error(`no connection ${String(index)}`);
    return connection;
  }
}
