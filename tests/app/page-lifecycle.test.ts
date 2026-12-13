// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** A page restored from the back/forward cache starts again (Phase 26.1, D-10). */

import { describe, expect, it, vi } from "vitest";

import { installPageShowReload } from "../../src/app/page-lifecycle.js";

describe("installPageShowReload", () => {
  it("should reload once when the page is shown from the back/forward cache", () => {
    // Arrange
    const target = new EventTarget();
    const reload = vi.fn();
    installPageShowReload(target, reload);

    // Act
    target.dispatchEvent(pageShow(true));

    // Assert
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("should do nothing when the page is shown by an ordinary load", () => {
    // Arrange
    const target = new EventTarget();
    const reload = vi.fn();
    installPageShowReload(target, reload);

    // Act
    target.dispatchEvent(pageShow(false));

    // Assert
    expect(reload).not.toHaveBeenCalled();
  });

  it("should still reload after the lifecycle signal that pagehide aborts has fired", () => {
    // Arrange
    const target = new EventTarget();
    const lifecycle = new AbortController();
    const reload = vi.fn();
    installPageShowReload(target, reload);
    target.addEventListener(
      "pagehide",
      () => {
        lifecycle.abort();
      },
      { signal: lifecycle.signal },
    );

    // Act
    target.dispatchEvent(new Event("pagehide"));
    target.dispatchEvent(pageShow(true));

    // Assert
    expect(lifecycle.signal.aborted).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

// Helpers

/** A `pageshow` event as the browser builds it (PageTransitionEvent.persisted). */
function pageShow(persisted: boolean): Event {
  return Object.assign(new Event("pageshow"), { persisted });
}
