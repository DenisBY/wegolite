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

import { describe, expect, it } from "vitest";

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
