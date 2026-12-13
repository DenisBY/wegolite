// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-memory save store's compare-and-set (Phase 26.1, D-05).
 *
 * The same rule as the IndexedDB adapter: a write or clear changes the slot
 * only while it still holds what the session last accepted, which starts at
 * the store's initial content and moves only with `adopt`, a committed write
 * and a committed clear. `writeFromAnotherTab` is the external writer.
 */

import { describe, expect, it } from "vitest";

import { MemorySaveStore } from "../../src/persistence/memory-store.js";

const BOOT_SAVE = '{"version":7,"credits":1000}';
const OTHER_TAB_SAVE = '{"version":7,"credits":2500}';
const SESSION_SAVE = '{"version":7,"credits":1040}';

describe("MemorySaveStore write", () => {
  it("should commit a write over the save it started with", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });

    // Act
    const result = await store.write(SESSION_SAVE, 1);

    // Assert
    expect(result).toEqual({ committed: true, revision: 1 });
    expect(store.raw).toBe(SESSION_SAVE);
  });

  it("should commit a session's successive writes", async () => {
    // Arrange
    const store = new MemorySaveStore();
    await store.write(BOOT_SAVE, 1);

    // Act
    const result = await store.write(SESSION_SAVE, 2);

    // Assert
    expect(result.committed).toBe(true);
    expect(store.raw).toBe(SESSION_SAVE);
  });

  it("should report changed and keep the other tab's save", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });
    store.writeFromAnotherTab(OTHER_TAB_SAVE);

    // Act
    const result = await store.write(SESSION_SAVE, 1);

    // Assert
    expect(result).toEqual({
      committed: false,
      revision: 1,
      reason: "changed",
    });
    expect(store.raw).toBe(OTHER_TAB_SAVE);
    expect(store.writes).toEqual([]);
  });

  it("should still report changed after the session only read the other tab's save", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });
    store.writeFromAnotherTab(OTHER_TAB_SAVE);
    await store.read();

    // Act
    const result = await store.write(SESSION_SAVE, 1);

    // Assert
    expect(result.reason).toBe("changed");
    expect(store.raw).toBe(OTHER_TAB_SAVE);
  });

  it("should commit once the session adopted the other tab's save", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });
    store.writeFromAnotherTab(OTHER_TAB_SAVE);
    store.adopt(OTHER_TAB_SAVE);

    // Act
    const result = await store.write(SESSION_SAVE, 1);

    // Assert
    expect(result.committed).toBe(true);
    expect(store.raw).toBe(SESSION_SAVE);
  });

  it("should not refill a slot another tab emptied", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });
    store.writeFromAnotherTab(undefined);

    // Act
    const result = await store.write(SESSION_SAVE, 1);

    // Assert
    expect(result.reason).toBe("changed");
    expect(store.raw).toBeNull();
  });
});

describe("MemorySaveStore clear", () => {
  it("should clear the save it started with", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });

    // Act
    const result = await store.clear(1);

    // Assert
    expect(result).toEqual({ committed: true, revision: 1 });
    expect(store.raw).toBeNull();
  });

  it("should commit a clear of a slot another tab emptied as a no-op", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });
    store.writeFromAnotherTab(undefined);

    // Act
    const result = await store.clear(1);

    // Assert
    expect(result).toEqual({ committed: true, revision: 1 });
    expect(store.raw).toBeNull();
  });

  it("should report changed and keep a save another tab wrote", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });
    store.writeFromAnotherTab(OTHER_TAB_SAVE);

    // Act
    const result = await store.clear(1);

    // Assert
    expect(result).toEqual({
      committed: false,
      revision: 1,
      reason: "changed",
    });
    expect(store.raw).toBe(OTHER_TAB_SAVE);
  });

  it("should let the session write the first save after its own clear", async () => {
    // Arrange
    const store = new MemorySaveStore({ raw: BOOT_SAVE });
    await store.clear(1);

    // Act
    const result = await store.write(SESSION_SAVE, 2);

    // Assert
    expect(result.committed).toBe(true);
    expect(store.raw).toBe(SESSION_SAVE);
  });
});
