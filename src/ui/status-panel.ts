// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The F5 status and manifest component (Phase 24, D-07b).
 *
 * The one copy of the F5 markup is the inert `<template id="status-panel">` in
 * `index.html`; this module is its one renderer. Each mount (the docked
 * station today, the in-flight overlay later) clones the template through
 * `createStatusPanel` and fills it from the same `StatusModel`, so a change to
 * F5 is made once and shows everywhere. Station-only chrome (the tab strip,
 * the footer) stays outside the component.
 *
 * The component also builds its two page buttons (`STATUS_SUBTABS`) and owns
 * their `aria-pressed`, so every mount holds the same buttons. A mount wires
 * their clicks itself (the docked mount through `createStationNav`). The
 * buttons carry `tabindex="-1"`, so native Enter and Space cannot activate them
 * behind the semantic action layer (T-05-25).
 *
 * Every model string is written with `textContent`, never as markup (T-24-05).
 * `document` is touched only inside `createStatusPanel`, never at module scope.
 */

import type { LabelledField, StatusModel } from "./station-model.js";
import { STATUS_SUBTABS } from "./station-tabs.js";

/** One mounted F5 panel. */
export interface StatusPanel {
  /** The cloned component root (`.status-panel`); the caller appends it. */
  readonly root: HTMLElement;
  /** Fill both pages from the model and show `model.page`. */
  render(model: StatusModel): void;
  /** Show one page and press its button. */
  setPage(page: 1 | 2): void;
}

const TEMPLATE_ID = "status-panel";

function requireNode(
  root: HTMLElement,
  selector: string,
  description: string,
): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Wegolite: the status panel is missing ${description}.`);
  }
  return element;
}

/** Append one label/value pair to a definition list. */
function appendField(list: HTMLElement, field: LabelledField): void {
  const doc = list.ownerDocument;
  const term = doc.createElement("dt");
  term.textContent = field.label;
  const value = doc.createElement("dd");
  value.textContent = field.value;
  list.append(term, value);
}

/**
 * Clone the F5 template and return the panel. A missing or malformed template
 * is a boot error: every mount must show the same F5.
 */
export function createStatusPanel(doc: Document): StatusPanel {
  const template = doc.getElementById(TEMPLATE_ID);
  if (!(template instanceof HTMLTemplateElement)) {
    throw new Error("Wegolite: the status panel template is missing.");
  }
  const root = template.content.firstElementChild?.cloneNode(true);
  if (
    !(root instanceof HTMLElement) ||
    !root.classList.contains("status-panel")
  ) {
    throw new Error("Wegolite: the status panel template is malformed.");
  }

  const subnav = requireNode(
    root,
    '[data-station-subnav="status"]',
    "the page buttons",
  );
  const pageText = requireNode(
    root,
    '[data-field="status-page"]',
    "the page indicator",
  );
  const pageOne = requireNode(
    root,
    '[data-status-page="1"]',
    "the page-1 block",
  );
  const pageTwo = requireNode(
    root,
    '[data-status-page="2"]',
    "the page-2 block",
  );
  const fields = requireNode(root, "[data-status-fields]", "the field list");
  const equipment = requireNode(
    root,
    "[data-status-equipment]",
    "the equipment list",
  );
  const equipmentHeading = requireNode(
    root,
    '[data-field="status-equipment-heading"]',
    "the equipment heading",
  );
  const manifestCargo = requireNode(
    root,
    '[data-field="manifest-cargo"]',
    "the manifest cargo line",
  );
  const manifestCabins = requireNode(
    root,
    '[data-field="manifest-cabins"]',
    "the manifest cabins line",
  );
  const manifestRows = requireNode(
    root,
    "[data-manifest-rows]",
    "the manifest list",
  );
  const manifestEmpty = requireNode(
    root,
    '[data-field="manifest-empty"]',
    "the manifest empty line",
  );

  // The two page buttons, the same markup the station nav built before
  // (review round 4 R4-6): never focusable, `aria-pressed` set per page.
  const pageButtons = STATUS_SUBTABS.map((entry) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.dataset.stationSubtab = String(entry.page);
    button.textContent = entry.label;
    button.setAttribute("aria-pressed", "false");
    return { page: entry.page, button };
  });
  subnav.replaceChildren(...pageButtons.map((entry) => entry.button));

  function setPage(page: 1 | 2): void {
    pageOne.hidden = page !== 1;
    pageTwo.hidden = page !== 2;
    for (const entry of pageButtons) {
      const pressed = entry.page === page ? "true" : "false";
      if (entry.button.getAttribute("aria-pressed") !== pressed) {
        entry.button.setAttribute("aria-pressed", pressed);
      }
    }
  }

  function render(model: StatusModel): void {
    pageText.textContent = model.pageText;
    fields.replaceChildren();
    for (const field of model.fields) appendField(fields, field);
    equipment.replaceChildren();
    for (const name of model.equipment) {
      const item = doc.createElement("li");
      item.textContent = name;
      equipment.append(item);
    }
    // Oolite's "Equipment:" heading (`status-equipment`) heads a non-empty list.
    equipmentHeading.hidden = model.equipment.length === 0;
    manifestCargo.textContent = model.cargoText;
    manifestCabins.textContent = model.cabinsText;
    manifestRows.replaceChildren();
    for (const row of model.manifest) {
      const item = doc.createElement("li");
      item.dataset.key = row.key;
      item.textContent = row.text;
      manifestRows.append(item);
    }
    manifestEmpty.textContent = model.emptyText;
    setPage(model.page);
  }

  return { root, render, setPage };
}
