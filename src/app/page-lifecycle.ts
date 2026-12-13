// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * A page restored from the back/forward cache starts again (D-10, Phase 26.1).
 *
 * `pagehide` tears the session down (and releases the tab's game lock), but a
 * back/forward-cache restore brings the same document back without running the
 * boot again, so the player would see a stopped game. The browser marks such a
 * restore with `pageshow` whose `persisted` is true (MDN
 * `PageTransitionEvent.persisted`); this listener then reloads the page.
 *
 * It takes no abort signal on purpose: `pagehide` aborts the boot's lifecycle
 * signal, and the restore's `pageshow` comes after that.
 */

/** Reload the page whenever it is shown from the back/forward cache. */
export function installPageShowReload(
  target: EventTarget,
  reload: () => void,
): void {
  target.addEventListener("pageshow", (event) => {
    if ("persisted" in event && event.persisted === true) reload();
  });
}
