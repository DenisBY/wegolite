// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The one-tab screen (D-05, Phase 26.1 plan 13).
 *
 * Shown by a tab that does not hold the game: either the game was already open
 * in another tab when this one loaded, or another tab took it over. One button,
 * "Play in this tab", in both cases. The screen is plain DOM built in the given
 * root, so a waiting tab needs no renderer. Its text is set with `textContent`
 * from the constants below, so there is no markup-injection surface. The root's
 * styles (`#tab-elsewhere` in `index.html`) keep it above every other overlay.
 */

export const ELSEWHERE_TEXT =
  "Wegolite is open in another tab. Only one tab can play at a time.";
export const MOVED_TEXT = "Wegolite moved to another tab.";
export const PLAY_HERE_LABEL = "Play in this tab";

export interface TabElsewhereScreen {
  /** The game is open in another tab. */
  showElsewhere(): void;
  /** Another tab took the game over from this one. */
  showMoved(): void;
  /** Set the button's handler, replacing any earlier one. */
  onPlayHere(handler: () => void): void;
  hide(): void;
}

export function createTabElsewhereScreen(
  root: HTMLElement,
): TabElsewhereScreen {
  const doc = root.ownerDocument;
  const message = doc.createElement("p");
  message.id = "tab-elsewhere-message";
  const button = doc.createElement("button");
  button.type = "button";
  button.id = "tab-elsewhere-play";
  button.textContent = PLAY_HERE_LABEL;
  root.replaceChildren(message, button);
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", message.id);

  let handler: (() => void) | undefined;
  button.addEventListener("click", () => {
    handler?.();
  });

  function show(text: string): void {
    message.textContent = text;
    root.hidden = false;
    button.focus();
  }

  return {
    showElsewhere(): void {
      show(ELSEWHERE_TEXT);
    },
    showMoved(): void {
      show(MOVED_TEXT);
    },
    onPlayHere(next): void {
      handler = next;
    },
    hide(): void {
      root.hidden = true;
    },
  };
}
