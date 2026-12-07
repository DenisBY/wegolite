// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-flight mount of the F5 status component (Phase 24, D-07, D-07b).
 *
 * The panel exists only while the overlay is open: `open` clones the shared
 * template through `createStatusPanel` into `#flight-status` and `close`
 * removes it again, so the docked screens never share the page with a second
 * F5. The container outlives those panels, so the clicks on the component's page
 * buttons are delegated from it, once per session (T-24-36). `document` is
 * touched only inside `createFlightStatus`, never at module scope.
 */

import type { StatusModel } from "./station-model.js";
import { createStatusPanel } from "./status-panel.js";
import type { StatusPanel } from "./status-panel.js";

/** The overlay the session's flight-status controller drives. */
export interface FlightStatusMount {
  /** Build the panel, fill it and show the overlay. */
  open(model: StatusModel): void;
  /**
   * Fill the open panel again when the content changed; nothing while closed.
   * The session calls it every frame, and `StatusPanel.render` builds the rows
   * anew, so an unchanged model must not reach it.
   */
  render(model: StatusModel): void;
  /** Remove the panel and hide the overlay. */
  close(): void;
  dispose(): void;
}

export interface FlightStatusOptions {
  /** The session's listener signal; its abort removes the two listeners. */
  readonly signal: AbortSignal;
  /** A click on one of the panel's two page buttons. */
  readonly onPage: (page: 1 | 2) => void;
}

/** The page button an event hit, if any. */
function pageButtonOf(event: Event): HTMLElement | null {
  return event.target instanceof Element
    ? event.target.closest<HTMLElement>("[data-station-subtab]")
    : null;
}

export function createFlightStatus(
  root: HTMLElement,
  { signal, onPage }: FlightStatusOptions,
): FlightStatusMount {
  const overlay =
    root.id === "flight-status" ? root : root.querySelector("#flight-status");
  if (!(overlay instanceof HTMLElement)) {
    throw new Error('Wegolite: the "#flight-status" overlay is missing.');
  }
  const container = overlay;
  let panel: StatusPanel | undefined;
  /** The shown model as text: it is plain data built anew every frame. */
  let shown = "";

  container.addEventListener(
    "click",
    (event) => {
      const page = pageButtonOf(event)?.dataset.stationSubtab;
      if (page === "1") onPage(1);
      else if (page === "2") onPage(2);
    },
    { signal },
  );
  // A pointer press must never move keyboard focus, as in the docked wiring.
  container.addEventListener(
    "mousedown",
    (event) => {
      if (pageButtonOf(event) !== null) event.preventDefault();
    },
    { signal },
  );

  function close(): void {
    panel?.root.remove();
    panel = undefined;
    container.hidden = true;
  }

  return {
    open(model) {
      close();
      panel = createStatusPanel(container.ownerDocument);
      panel.render(model);
      shown = JSON.stringify(model);
      container.append(panel.root);
      container.scrollTop = 0;
      container.hidden = false;
    },
    render(model) {
      if (panel === undefined) return;
      const next = JSON.stringify(model);
      if (next === shown) return;
      shown = next;
      panel.render(model);
    },
    close,
    dispose: close,
  };
}
