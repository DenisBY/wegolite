// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The in-flight mount of the F5 status component (Phase 24, D-07, D-07b).
 *
 * The panel exists only while the overlay is open: `open` clones the shared
 * template through `createStatusPanel` into `#flight-status` and `close`
 * removes it again, so the docked screens never share the page with a second
 * F5. `document` is touched only inside `createFlightStatus`, never at module
 * scope.
 */

import type { StatusModel } from "./station-model.js";
import { createStatusPanel } from "./status-panel.js";
import type { StatusPanel } from "./status-panel.js";

/** The overlay the session's flight-status controller drives. */
export interface FlightStatusMount {
  /** Build the panel, fill it and show the overlay. */
  open(model: StatusModel): void;
  /** Fill the open panel again; nothing while closed. */
  render(model: StatusModel): void;
  /** Remove the panel and hide the overlay. */
  close(): void;
  dispose(): void;
}

export function createFlightStatus(root: HTMLElement): FlightStatusMount {
  const overlay =
    root.id === "flight-status" ? root : root.querySelector("#flight-status");
  if (!(overlay instanceof HTMLElement)) {
    throw new Error('Wegolite: the "#flight-status" overlay is missing.');
  }
  const container = overlay;
  let panel: StatusPanel | undefined;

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
      container.append(panel.root);
      container.scrollTop = 0;
      container.hidden = false;
    },
    render(model) {
      panel?.render(model);
    },
    close,
    dispose: close,
  };
}
