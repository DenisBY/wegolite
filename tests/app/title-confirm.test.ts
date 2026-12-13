// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The New-game confirmation policy (G-04-3, T-04-60) and the incompatible-save
 * line (D-02, Phase 26.1).
 *
 * The predicate is the only place the boot status becomes a prompt. It must ask
 * exactly for the statuses `GameSession.clearSaveForNewGame` may delete
 * (`valid`, `corrupt`) and stay silent for the rest, so an untouchable blob can
 * never produce a prompt that promises a deletion which never happens.
 *
 * `shouldShowIncompatibleNotice` is the one decision `main.ts` calls to show
 * `#title-incompatible`: it is true for a corrupt slot (an older format or a
 * damaged blob, already backed up by boot) and for nothing else. The Vitest
 * unit project runs in Node with no DOM, so the title's element behaviour is
 * driven through small element doubles installed as the DOM globals.
 *
 * `#title-changed` (D-05) is the line a New game shows when its clear found
 * the save changed in another tab: it hides Continue, New game and the
 * incompatible-save line, so only a reload goes on.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SaveStatus } from "../../src/persistence/store.js";
import {
  createTitleScreen,
  shouldConfirmNewGame,
  shouldShowIncompatibleNotice,
} from "../../src/ui/title.js";

const CASES: ReadonlyArray<{ status: SaveStatus; expected: boolean }> = [
  { status: "valid", expected: true },
  { status: "corrupt", expected: true },
  { status: "absent", expected: false },
  { status: "future", expected: false },
  { status: "unreadable", expected: false },
  { status: "unavailable", expected: false },
];

describe("shouldConfirmNewGame", () => {
  it.each(CASES)(
    "returns $expected for the $status status",
    ({ status, expected }) => {
      expect(shouldConfirmNewGame(status)).toBe(expected);
    },
  );

  it("covers every SaveStatus at least once", () => {
    expect(new Set(CASES.map((entry) => entry.status)).size).toBe(6);
  });
});

const INCOMPATIBLE_CASES: ReadonlyArray<{
  status: SaveStatus;
  expected: boolean;
}> = [
  { status: "corrupt", expected: true },
  { status: "valid", expected: false },
  { status: "absent", expected: false },
  { status: "future", expected: false },
  { status: "unreadable", expected: false },
  { status: "unavailable", expected: false },
];

describe("shouldShowIncompatibleNotice", () => {
  it.each(INCOMPATIBLE_CASES)(
    "returns $expected for the $status status",
    ({ status, expected }) => {
      expect(shouldShowIncompatibleNotice(status)).toBe(expected);
    },
  );

  it("covers every SaveStatus at least once", () => {
    expect(new Set(INCOMPATIBLE_CASES.map((entry) => entry.status)).size).toBe(
      6,
    );
  });
});

/** An element double: a `hidden` flag, an event surface and a focus record. */
class ElementDouble extends EventTarget {
  hidden: boolean;

  constructor(hidden = false) {
    super();
    this.hidden = hidden;
  }

  focus(): void {}

  closest(): null {
    return null;
  }

  hasAttribute(): boolean {
    return false;
  }

  contains(): boolean {
    return false;
  }

  querySelectorAll(): never[] {
    return [];
  }
}

/** A button double: what `requireButton` accepts through `instanceof`. */
class ButtonDouble extends ElementDouble {}

/** The title root: answers the `#id` lookups the module makes, nothing else. */
class RootDouble extends ElementDouble {
  readonly elements = new Map<string, ElementDouble>();

  querySelector(selector: string): ElementDouble | null {
    return this.elements.get(selector.slice(1)) ?? null;
  }
}

function buildRoot(omit?: string): RootDouble {
  const root = new RootDouble();
  const entries: ReadonlyArray<readonly [string, ElementDouble]> = [
    ["title-start", new ButtonDouble()],
    ["title-continue", new ButtonDouble(true)],
    ["title-incompatible", new ElementDouble(true)],
    ["title-changed", new ElementDouble(true)],
    ["title-confirm", root],
    ["title-confirm-cancel", new ButtonDouble()],
    ["title-confirm-accept", new ButtonDouble()],
  ];
  for (const [id, element] of entries) {
    if (id !== omit) root.elements.set(id, element);
  }
  return root;
}

/** The module takes an `HTMLElement`; the double stands in for it by design. */
function asRoot(root: RootDouble): HTMLElement {
  return root as unknown as HTMLElement;
}

describe("the title incompatible-save line", () => {
  beforeEach(() => {
    vi.stubGlobal("HTMLElement", ElementDouble);
    vi.stubGlobal("HTMLButtonElement", ButtonDouble);
    vi.stubGlobal("window", new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("un-hides #title-incompatible for true and hides it again for false", () => {
    const root = buildRoot();
    const line = root.elements.get("title-incompatible");
    const title = createTitleScreen(asRoot(root));
    expect(line?.hidden).toBe(true);

    title.setIncompatibleNoticeVisible(true);
    expect(line?.hidden).toBe(false);

    title.setIncompatibleNoticeVisible(false);
    expect(line?.hidden).toBe(true);
    title.dispose();
  });

  it("throws when #title-incompatible is missing, as for the other title elements", () => {
    expect(() =>
      createTitleScreen(asRoot(buildRoot("title-incompatible"))),
    ).toThrow('"#title-incompatible"');
    expect(() => createTitleScreen(asRoot(buildRoot("title-start")))).toThrow(
      '"#title-start"',
    );
  });
});

describe("the title changed-save line (D-05)", () => {
  beforeEach(() => {
    vi.stubGlobal("HTMLElement", ElementDouble);
    vi.stubGlobal("HTMLButtonElement", ButtonDouble);
    vi.stubGlobal("window", new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps #title-changed hidden until showChangedNotice is called", () => {
    // Arrange
    const root = buildRoot();

    // Act
    const title = createTitleScreen(asRoot(root));

    // Assert
    expect(root.elements.get("title-changed")?.hidden).toBe(true);
    title.dispose();
  });

  it("shows #title-changed and hides Continue, New game and the incompatible line", () => {
    // Arrange
    const root = buildRoot();
    const title = createTitleScreen(asRoot(root));
    title.setContinueVisible(true);
    title.setIncompatibleNoticeVisible(true);

    // Act
    title.showChangedNotice();

    // Assert
    expect(root.elements.get("title-changed")?.hidden).toBe(false);
    expect(root.elements.get("title-continue")?.hidden).toBe(true);
    expect(root.elements.get("title-start")?.hidden).toBe(true);
    expect(root.elements.get("title-incompatible")?.hidden).toBe(true);
    title.dispose();
  });

  it("throws when #title-changed is missing", () => {
    expect(() => createTitleScreen(asRoot(buildRoot("title-changed")))).toThrow(
      '"#title-changed"',
    );
  });
});
