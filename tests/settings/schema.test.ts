// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * The versioned settings schema and store (D-12/D-13, T-3-13, Pitfall 16).
 *
 * `localStorage` is attacker-controlled, so every rejection here is a security
 * assertion, not a formatting preference: unknown keys, unknown actions, an
 * oversized hint list, a non-boolean flag and a newer version must never become
 * live settings, and a `__proto__` key must never reach a prototype.
 */

import { describe, expect, it, vi } from "vitest";

import { DEFAULT_BINDINGS } from "../../src/input/actions.js";
import type { ActionId } from "../../src/input/actions.js";
import { bindAction, createBindingMap } from "../../src/input/bindings.js";
import {
  HINT_IDS,
  MAX_HINTS_SEEN,
  SETTINGS_CORRUPT_KEY,
  SETTINGS_KEY,
  SETTINGS_VERSION,
  defaults,
  mergeDefaults,
  migrateLegacyBindings,
  settingsProblem,
  validateSettings,
} from "../../src/settings/schema.js";
import {
  loadSettings,
  resetSettings,
  saveSettings,
} from "../../src/settings/store.js";

class FakeStorage implements Storage {
  private readonly data = new Map<string, string>();
  failGet = false;
  failSet = false;
  failRemove = false;

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    if (this.failGet) throw new Error("SecurityError");
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    if (this.failRemove) throw new Error("SecurityError");
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failSet) throw new Error("QuotaExceededError");
    this.data.set(key, value);
  }
}

function validBlob(): Record<string, unknown> {
  return {
    version: SETTINGS_VERSION,
    bindings: { rollRight: ["KeyL"] },
    hintsSeen: ["launch"],
    launchSeen: true,
  };
}

describe("defaults", () => {
  it("returns a fresh version-1 object with the researched default table", () => {
    const settings = defaults();

    expect(settings.version).toBe(1);
    expect(settings.hintsSeen).toEqual([]);
    expect(settings.launchSeen).toBe(false);
    expect(settings.bindings.rollRight).toEqual(["ArrowRight"]);
    expect(settings.bindings.pause).toEqual(["KeyP"]);
    expect(settings.bindings.targetStation).toEqual(["KeyQ"]);
    for (const [action, codes] of Object.entries(DEFAULT_BINDINGS)) {
      expect(
        settings.bindings[action as keyof typeof DEFAULT_BINDINGS],
      ).toEqual([...codes]);
    }
  });

  it("creates a null-prototype binding map", () => {
    expect(Object.getPrototypeOf(defaults().bindings)).toBeNull();
  });

  it("turns the focus-loss pause on", () => {
    expect(defaults().pauseOnFocusLoss).toBe(true);
  });
});

describe("validateSettings", () => {
  it("accepts the allowlisted version-1 shape", () => {
    const settings = validateSettings(validBlob());

    expect(settings).not.toBeNull();
    if (settings === null) throw new Error("expected valid settings");
    expect(settings.version).toBe(1);
    expect(settings.bindings.rollRight).toEqual(["KeyL"]);
    expect(settings.hintsSeen).toEqual(["launch"]);
    expect(settings.launchSeen).toBe(true);
    expect(Object.getPrototypeOf(settings.bindings)).toBeNull();
  });

  it("rejects an unknown action and names the field", () => {
    const blob = validBlob();
    blob.bindings = { notAnAction: ["KeyA"] };

    expect(validateSettings(blob)).toBeNull();
    expect(settingsProblem(blob)).toContain("settings.bindings.notAnAction");
    expect(settingsProblem(blob)).toContain("unknown action");
  });

  it("rejects an unknown top-level key", () => {
    const blob = validBlob();
    blob.extra = true;

    expect(settingsProblem(blob)).toContain("settings.extra");
    expect(settingsProblem(blob)).toContain("unknown top-level key");
  });

  it("rejects a non-array binding value", () => {
    const blob = validBlob();
    blob.bindings = { rollRight: "KeyL" };

    expect(settingsProblem(blob)).toContain("settings.bindings.rollRight");
    expect(settingsProblem(blob)).toContain("expected an array");
  });

  it("rejects a non-string code", () => {
    const blob = validBlob();
    blob.bindings = { rollRight: ["KeyL", 42] };

    expect(settingsProblem(blob)).toContain("settings.bindings.rollRight[1]");
    expect(settingsProblem(blob)).toContain("non-empty string");
  });

  it("truncates a five-code array to the four-code cap", () => {
    const blob = validBlob();
    blob.bindings = {
      rollRight: ["KeyA", "KeyB", "KeyC", "KeyD", "KeyE"],
    };

    const settings = validateSettings(blob);
    expect(settings).not.toBeNull();
    expect(settings?.bindings.rollRight).toEqual([
      "KeyA",
      "KeyB",
      "KeyC",
      "KeyD",
    ]);
  });

  it("ignores a __proto__ binding key without touching a prototype", () => {
    const storage = new FakeStorage();
    storage.setItem(
      SETTINGS_KEY,
      '{"version":1,"bindings":{"__proto__":["KeyA"],"rollRight":["KeyL"]},"hintsSeen":[],"launchSeen":false}',
    );

    const settings = loadSettings(storage);

    expect(settings.bindings.rollRight).toEqual(["KeyL"]);
    expect(Object.getPrototypeOf(settings.bindings)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("rejects an unknown hint ID and names the index", () => {
    const blob = validBlob();
    blob.hintsSeen = ["notAHint"];

    expect(settingsProblem(blob)).toContain("settings.hintsSeen[0]");
    expect(settingsProblem(blob)).toContain("unknown hint");
  });

  it("accepts every allowlisted hint ID", () => {
    const blob = validBlob();
    blob.hintsSeen = [...HINT_IDS];

    expect(validateSettings(blob)?.hintsSeen).toEqual([...HINT_IDS]);
  });

  it("keeps a blob that holds only the six earlier hint IDs valid", () => {
    const blob = validBlob();
    const earlier = [
      "launch",
      "torus",
      "torusDisengage",
      "speed",
      "pitchRoll",
      "aegis",
    ];
    blob.hintsSeen = earlier;

    expect(validateSettings(blob)?.hintsSeen).toEqual(earlier);
  });

  it("accepts each gauge hint ID on its own and fits them under the cap", () => {
    for (const id of [
      "laserTemp",
      "shields",
      "energy",
      "cabinTemp",
      "fuel",
      "altitude",
    ]) {
      const blob = validBlob();
      blob.hintsSeen = [id];
      expect(validateSettings(blob)?.hintsSeen).toEqual([id]);
    }
    expect(HINT_IDS.length).toBeLessThanOrEqual(MAX_HINTS_SEEN);
  });

  it("keeps a blob that holds the eleven hint IDs of before the ALT hint valid (Phase 30)", () => {
    const blob = validBlob();
    const eleven = HINT_IDS.filter(
      (id) => id !== "altitude" && id !== "escapeCapsule",
    );
    blob.hintsSeen = [...eleven];

    expect(eleven).toHaveLength(11);
    expect(validateSettings(blob)?.hintsSeen).toEqual(eleven);
  });

  it("keeps a blob of the twelve hint IDs of before the capsule hint valid, and one with all thirteen whole (Phase 32)", () => {
    const twelve = HINT_IDS.filter((id) => id !== "escapeCapsule");
    const older = validBlob();
    older.hintsSeen = [...twelve];
    const all = validBlob();
    all.hintsSeen = [...HINT_IDS];

    expect(twelve).toHaveLength(12);
    expect(validateSettings(older)?.hintsSeen).toEqual(twelve);
    expect(HINT_IDS).toHaveLength(13);
    expect(validateSettings(all)?.hintsSeen).toEqual([...HINT_IDS]);
    expect(validateSettings(all)?.hintsSeen).toContain("escapeCapsule");
  });

  it("rejects more than sixteen hint IDs", () => {
    const blob = validBlob();
    blob.hintsSeen = Array.from({ length: 17 }, () => "launch");

    expect(settingsProblem(blob)).toContain("settings.hintsSeen");
    expect(settingsProblem(blob)).toContain("at most 16");
  });

  it("rejects a non-boolean launchSeen", () => {
    const blob = validBlob();
    blob.launchSeen = "yes";

    expect(settingsProblem(blob)).toContain("settings.launchSeen");
    expect(settingsProblem(blob)).toContain("boolean");
  });

  it("reads a blob without pauseOnFocusLoss as the toggle on", () => {
    const blob = validBlob();
    expect(blob).not.toHaveProperty("pauseOnFocusLoss");

    const settings = validateSettings(blob);
    expect(settings?.pauseOnFocusLoss).toBe(true);
  });

  it("keeps an explicit false for pauseOnFocusLoss", () => {
    const blob = validBlob();
    blob.pauseOnFocusLoss = false;

    expect(validateSettings(blob)?.pauseOnFocusLoss).toBe(false);
    expect(settingsProblem(blob)).toBeNull();
  });

  it("rejects a string pauseOnFocusLoss and names the field", () => {
    const blob = validBlob();
    blob.pauseOnFocusLoss = "false";

    expect(validateSettings(blob)).toBeNull();
    expect(settingsProblem(blob)).toContain("settings.pauseOnFocusLoss");
    expect(settingsProblem(blob)).toContain("expected a boolean");
  });

  it("rejects a null pauseOnFocusLoss the way launchSeen rejects null", () => {
    const blob = validBlob();
    blob.pauseOnFocusLoss = null;

    expect(validateSettings(blob)).toBeNull();
    expect(settingsProblem(blob)).toContain("settings.pauseOnFocusLoss");
  });

  it("rejects a version other than 1 and names the expected value", () => {
    const blob = validBlob();
    blob.version = 2;

    expect(settingsProblem(blob)).toContain("settings.version");
    expect(settingsProblem(blob)).toContain("expected 1");
  });
});

describe("mergeDefaults", () => {
  it("fills missing actions and keeps an explicit empty array", () => {
    const merged = mergeDefaults({
      version: 1,
      bindings: { rollRight: [], speedUp: ["KeyI"] },
      hintsSeen: ["speed"],
      launchSeen: false,
      pauseOnFocusLoss: true,
      quality: "standard",
      showFps: false,
    });

    expect(merged.bindings.rollRight).toEqual([]);
    expect(merged.bindings.speedUp).toEqual(["KeyI"]);
    expect(merged.bindings.rollLeft).toEqual(["ArrowLeft"]);
    // A blob written before plan 04-04 has no dockingComputer key; the merge
    // supplies the default so Shift+C works without a settings reset.
    expect(merged.bindings.dockingComputer).toEqual(["KeyC"]);
    expect(merged.hintsSeen).toEqual(["speed"]);
  });
});

describe("loadSettings", () => {
  it("returns defaults when the key is absent", () => {
    const settings = loadSettings(new FakeStorage());

    expect(settings.version).toBe(1);
    expect(settings.bindings.rollRight).toEqual(["ArrowRight"]);
  });

  it("returns defaults and backs up malformed JSON", () => {
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_KEY, "not json");

    const settings = loadSettings(storage);

    expect(settings.bindings.rollRight).toEqual(["ArrowRight"]);
    expect(storage.getItem(SETTINGS_CORRUPT_KEY)).toBe("not json");
  });

  it("returns defaults and backs up a shape-invalid blob", () => {
    const storage = new FakeStorage();
    const raw =
      '{"version":1,"bindings":{"notAnAction":["KeyA"]},"hintsSeen":[],"launchSeen":false}';
    storage.setItem(SETTINGS_KEY, raw);

    const settings = loadSettings(storage);

    expect(settings.bindings.rollRight).toEqual(["ArrowRight"]);
    expect(storage.getItem(SETTINGS_CORRUPT_KEY)).toBe(raw);
  });

  it("uses defaults for a newer version without downgrading the blob", () => {
    const storage = new FakeStorage();
    const raw =
      '{"version":2,"bindings":{"rollRight":["KeyL"]},"hintsSeen":[],"launchSeen":false}';
    storage.setItem(SETTINGS_KEY, raw);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const settings = loadSettings(storage);

    expect(settings.bindings.rollRight).toEqual(["ArrowRight"]);
    expect(storage.getItem(SETTINGS_KEY)).toBe(raw);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("never writes over a blob from a newer build", () => {
    // The session persists within seconds of starting (the first hint), so
    // the promise `loadSettings` makes is only kept if the writer refuses too.
    const storage = new FakeStorage();
    const raw =
      '{"version":2,"bindings":{"rollRight":["KeyL"]},"hintsSeen":[],"launchSeen":false}';
    storage.setItem(SETTINGS_KEY, raw);

    saveSettings({ ...defaults(), launchSeen: true }, storage);

    expect(storage.getItem(SETTINGS_KEY)).toBe(raw);
  });

  it("still writes over a current, an absent and an unreadable blob", () => {
    for (const stored of [
      null,
      "not json",
      JSON.stringify({ version: 1, bindings: {}, hintsSeen: [] }),
    ]) {
      const storage = new FakeStorage();
      if (stored !== null) storage.setItem(SETTINGS_KEY, stored);

      saveSettings({ ...defaults(), launchSeen: true }, storage);

      const written = JSON.parse(
        storage.getItem(SETTINGS_KEY) ?? "{}",
      ) as Record<string, unknown>;
      expect(written["version"]).toBe(1);
      expect(written["launchSeen"]).toBe(true);
    }
  });

  it("lets an explicit reset remove a newer blob", () => {
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_KEY, '{"version":2}');

    resetSettings(storage);

    expect(storage.getItem(SETTINGS_KEY)).toBeNull();
  });

  it("keeps pauseOnFocusLoss false across save and load", () => {
    const storage = new FakeStorage();
    saveSettings({ ...defaults(), pauseOnFocusLoss: false }, storage);

    const parsed = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    expect(parsed.version).toBe(1);
    expect(parsed.pauseOnFocusLoss).toBe(false);
    expect(loadSettings(storage).pauseOnFocusLoss).toBe(false);
  });

  it("loads a blob with no pauseOnFocusLoss key with the toggle on", () => {
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_KEY, JSON.stringify(validBlob()));

    expect(loadSettings(storage).pauseOnFocusLoss).toBe(true);
  });

  it("backs up a blob with a non-boolean pauseOnFocusLoss and uses defaults", () => {
    const storage = new FakeStorage();
    const raw = JSON.stringify({ ...validBlob(), pauseOnFocusLoss: 0 });
    storage.setItem(SETTINGS_KEY, raw);

    const settings = loadSettings(storage);

    expect(settings.pauseOnFocusLoss).toBe(true);
    expect(storage.getItem(SETTINGS_CORRUPT_KEY)).toBe(raw);
  });

  it("returns defaults when getItem throws", () => {
    const storage = new FakeStorage();
    storage.failGet = true;

    expect(() => loadSettings(storage)).not.toThrow();
    expect(loadSettings(storage).version).toBe(1);
  });

  it("returns defaults when the corrupt backup also throws", () => {
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_KEY, "not json");
    storage.failSet = true;

    expect(() => loadSettings(storage)).not.toThrow();
    expect(loadSettings(storage).bindings.rollRight).toEqual(["ArrowRight"]);
  });
});

describe("graphics quality", () => {
  it("defaults to standard", () => {
    expect(defaults().quality).toBe("standard");
  });

  it("reads a blob without quality as standard", () => {
    const blob = validBlob();
    expect(blob).not.toHaveProperty("quality");
    expect(validateSettings(blob)?.quality).toBe("standard");
  });

  it("keeps an explicit high", () => {
    const blob: Record<string, unknown> = validBlob();
    blob.quality = "high";
    expect(validateSettings(blob)?.quality).toBe("high");
  });

  it("rejects an unknown quality and names the field", () => {
    for (const value of ["ultra", "", 1, null, true]) {
      const blob: Record<string, unknown> = validBlob();
      blob.quality = value;
      expect(validateSettings(blob)).toBeNull();
      expect(settingsProblem(blob)).toContain("settings.quality");
    }
  });

  it("omits quality from a blob saved at standard", () => {
    const storage = new FakeStorage();
    saveSettings({ ...defaults(), quality: "standard" }, storage);
    const parsed = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    expect(parsed).not.toHaveProperty("quality");
    expect(loadSettings(storage).quality).toBe("standard");
  });

  it("keeps high across save and load", () => {
    const storage = new FakeStorage();
    saveSettings({ ...defaults(), quality: "high" }, storage);
    const parsed = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    expect(parsed.quality).toBe("high");
    expect(loadSettings(storage).quality).toBe("high");
  });

  it("backs up a blob with an unknown quality and uses defaults", () => {
    const storage = new FakeStorage();
    const raw = JSON.stringify({ ...validBlob(), quality: "ultra" });
    storage.setItem(SETTINGS_KEY, raw);
    expect(loadSettings(storage).quality).toBe("standard");
    expect(storage.getItem(SETTINGS_CORRUPT_KEY)).toBe(raw);
  });
});

// Quick task 261117-fpp, threat T-fpp-01: the same strict-optional rule as
// pauseOnFocusLoss, defaulting to off.
describe("show FPS", () => {
  it("defaults to off", () => {
    expect(defaults().showFps).toBe(false);
  });

  it("reads a blob without showFps as off", () => {
    const blob = validBlob();
    expect(blob).not.toHaveProperty("showFps");
    expect(validateSettings(blob)?.showFps).toBe(false);
  });

  it("keeps an explicit true", () => {
    const blob: Record<string, unknown> = validBlob();
    blob.showFps = true;
    expect(validateSettings(blob)?.showFps).toBe(true);
  });

  it("rejects a non-boolean showFps, null included, and names the field", () => {
    for (const value of ["yes", 1, null, {}, []]) {
      const blob: Record<string, unknown> = validBlob();
      blob.showFps = value;
      expect(validateSettings(blob)).toBeNull();
      expect(settingsProblem(blob)).toContain("settings.showFps");
    }
  });

  it("omits showFps from a blob saved with the counter off", () => {
    const storage = new FakeStorage();
    saveSettings({ ...defaults(), showFps: false }, storage);
    const parsed = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    expect(parsed).not.toHaveProperty("showFps");
    expect(loadSettings(storage).showFps).toBe(false);
  });

  it("keeps showFps true across save and load", () => {
    const storage = new FakeStorage();
    saveSettings({ ...defaults(), showFps: true }, storage);
    const parsed = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    expect(parsed.showFps).toBe(true);
    expect(loadSettings(storage).showFps).toBe(true);
  });

  it("backs up a blob with a non-boolean showFps and uses defaults", () => {
    const storage = new FakeStorage();
    const raw = JSON.stringify({ ...validBlob(), showFps: "yes" });
    storage.setItem(SETTINGS_KEY, raw);
    expect(loadSettings(storage).showFps).toBe(false);
    expect(storage.getItem(SETTINGS_CORRUPT_KEY)).toBe(raw);
  });
});

describe("saveSettings and resetSettings", () => {
  it("writes exactly one version-1 blob with no extra keys", () => {
    const storage = new FakeStorage();
    saveSettings(defaults(), storage);

    const raw = storage.getItem(SETTINGS_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw ?? "{}") as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual([
      "bindings",
      "hintsSeen",
      "launchSeen",
      "pauseOnFocusLoss",
      "version",
    ]);
    expect(parsed.version).toBe(1);
  });

  it("does not throw when setItem is denied", () => {
    const storage = new FakeStorage();
    storage.failSet = true;

    expect(() => saveSettings(defaults(), storage)).not.toThrow();
  });

  it("resetSettings removes the blob and returns defaults", () => {
    const storage = new FakeStorage();
    saveSettings(defaults(), storage);

    const settings = resetSettings(storage);

    expect(storage.getItem(SETTINGS_KEY)).toBeNull();
    expect(settings.bindings.rollRight).toEqual(["ArrowRight"]);
  });

  it("resetSettings does not throw when removeItem is denied", () => {
    const storage = new FakeStorage();
    storage.failRemove = true;

    expect(() => resetSettings(storage)).not.toThrow();
  });
});

describe("binding conflict and reset", () => {
  it("rejects a code already bound to another action and names it", () => {
    const map = createBindingMap();

    const result = bindAction(map, "rollLeft", "ArrowRight");

    expect(result).toEqual({ ok: false, conflict: "rollRight" });
    expect(map.rollRight).toEqual(["ArrowRight"]);
    expect(map.rollLeft).toEqual(["ArrowLeft"]);
  });

  it("rebinding replaces the action's old code", () => {
    const map = createBindingMap();

    expect(bindAction(map, "rollRight", "KeyL")).toEqual({ ok: true });
    expect(map.rollRight).toEqual(["KeyL"]);
  });
});

type Bindings = Partial<Record<ActionId, string[]>>;

describe("migrateLegacyBindings", () => {
  /** The exact pre-phase default table for the two actions that moved. */
  function legacy(extra: Bindings = {}): Bindings {
    return {
      pause: ["KeyP", "Escape"],
      targetStation: ["KeyR"],
      ...extra,
    };
  }

  function merged(bindings: Bindings) {
    return mergeDefaults({ ...defaults(), bindings }).bindings;
  }

  it("moves the exact legacy defaults and gives the new actions their keys", () => {
    const map = merged(legacy());

    expect(map.pause).toEqual(["KeyP"]);
    expect(map.targetStation).toEqual(["KeyQ"]);
    expect(map.ident).toEqual(["KeyR"]);
    expect(map.untarget).toEqual(["KeyU"]);
    expect(map.fire).toEqual(["KeyA"]);
    expect(map.eject).toEqual(["Escape"]);
    expect(map.viewFore).toEqual(["Digit1", "F1"]);
    expect(map.viewStarboard).toEqual(["Digit4", "F4"]);
  });

  it("keeps a customised KeyQ and leaves the target-station action unbound", () => {
    const map = merged(legacy({ compassCycle: ["KeyQ"] }));

    expect(map.compassCycle).toEqual(["KeyQ"]);
    expect(map.targetStation).toEqual([]);
    expect(map.ident).toEqual(["KeyR"]);
  });

  it("keeps a customised KeyU and leaves untarget unbound", () => {
    const map = merged(legacy({ hyperspace: ["KeyU"] }));

    expect(map.hyperspace).toEqual(["KeyU"]);
    expect(map.untarget).toEqual([]);
  });

  it("keeps a customised KeyA and leaves fire unbound", () => {
    const map = merged(legacy({ torus: ["KeyA"] }));

    expect(map.torus).toEqual(["KeyA"]);
    expect(map.fire).toEqual([]);
  });

  it("leaves a customised pause untouched and eject unbound", () => {
    const map = merged(legacy({ pause: ["KeyP", "Escape", "Space"] }));

    expect(map.pause).toEqual(["KeyP", "Escape", "Space"]);
    expect(map.eject).toEqual([]);
  });

  it("leaves a customised target-station key untouched", () => {
    const map = merged(legacy({ targetStation: ["KeyT"] }));

    expect(map.targetStation).toEqual(["KeyT"]);
    expect(map.ident).toEqual(["KeyR"]);
  });

  it("is idempotent across repeated merges", () => {
    const once = merged(legacy());
    const twice = mergeDefaults({ ...defaults(), bindings: once }).bindings;

    expect(twice).toEqual(once);
  });

  it("takes the new defaults for a blob without pause or targetStation", () => {
    const map = merged({ rollRight: ["KeyL"] });

    expect(map.rollRight).toEqual(["KeyL"]);
    expect(map.pause).toEqual(["KeyP"]);
    expect(map.targetStation).toEqual(["KeyQ"]);
  });

  it("does not move a target-station key the player picked on this build", () => {
    // A blob this build wrote carries ident, so KeyR on targetStation is a
    // deliberate choice (ident was unbound first), not the old default.
    const map = merged({ targetStation: ["KeyR"], ident: [] });

    expect(map.targetStation).toEqual(["KeyR"]);
    expect(map.ident).toEqual([]);
  });

  it("returns a fresh null-prototype copy and never mutates its input", () => {
    const input = legacy();
    const out = migrateLegacyBindings(input);

    expect(Object.getPrototypeOf(out)).toBeNull();
    expect(out).not.toBe(input);
    expect(input.pause).toEqual(["KeyP", "Escape"]);
    expect(input.targetStation).toEqual(["KeyR"]);
    expect(out.pause).not.toBe(input.pause);
  });

  it("migrates a stored v1 blob end to end through loadSettings", () => {
    const storage = new FakeStorage();
    storage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        version: SETTINGS_VERSION,
        bindings: { pause: ["KeyP", "Escape"], targetStation: ["KeyR"] },
        hintsSeen: [],
        launchSeen: true,
      }),
    );

    const loaded = loadSettings(storage);

    expect(loaded.bindings.pause).toEqual(["KeyP"]);
    expect(loaded.bindings.targetStation).toEqual(["KeyQ"]);
    expect(loaded.bindings.ident).toEqual(["KeyR"]);
  });
});

describe("migrateLegacyBindings digit aliases (quick 261125-gmc)", () => {
  function merged(bindings: Bindings) {
    return mergeDefaults({ ...defaults(), bindings }).bindings;
  }

  it("adds Digit6 to a chart and Digit2 to a Save/Load left at the old default", () => {
    const map = merged({ chart: ["F6"], saveLoad: ["F2"] });

    expect(map.chart).toEqual(["F6", "Digit6"]);
    expect(map.saveLoad).toEqual(["F2", "Digit2"]);
    expect(map.viewAft).toEqual(["Digit2", "F2"]);
  });

  it("leaves a customised chart binding alone", () => {
    const map = merged({ chart: ["KeyG"], saveLoad: [] });

    expect(map.chart).toEqual(["KeyG"]);
    expect(map.saveLoad).toEqual([]);
  });

  it("does not take a digit another action in the same mode holds", () => {
    const map = merged({ chart: ["F6"], stationMarket: ["F8", "Digit6"] });

    expect(map.chart).toEqual(["F6"]);
    expect(map.stationMarket).toEqual(["F8", "Digit6"]);
  });

  it("migrates a stored blob end to end through loadSettings", () => {
    const storage = new FakeStorage();
    const blob = { ...defaults(), bindings: { ...defaults().bindings } };
    blob.bindings.chart = ["F6"];
    blob.bindings.saveLoad = ["F2"];
    storage.setItem(SETTINGS_KEY, JSON.stringify(blob));

    const loaded = loadSettings(storage);

    expect(loaded.bindings.chart).toEqual(["F6", "Digit6"]);
    expect(loaded.bindings.saveLoad).toEqual(["F2", "Digit2"]);
  });
});
