// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * One tab plays (D-05, plan 26.1-13).
 *
 * The ownership module runs over a fake lock manager that follows the Web
 * Locks rules the module relies on (MDN `LockManager.request`, W3C Web Locks):
 * one exclusive holder; `ifAvailable` answers `null` at once when the lock is
 * taken; `steal` rejects the holder's promise with an `AbortError` and is
 * granted ahead of any queue; a plain request waits in the queue until its
 * `signal` aborts it. Two ownership instances over one fake are two tabs.
 * Nothing here touches a DOM: the waiting tab's triggers are fake targets.
 */

import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RELOAD_WAIT_MS,
  TAB_LOCK_NAME,
  createTabOwnership,
  waitUntilOwner,
} from "../../src/app/tab-ownership.js";
import type {
  LockPort,
  LockRequest,
  TabOwnership,
} from "../../src/app/tab-ownership.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("createTabOwnership acquire", () => {
  it("should answer owner when the lock is free and hold it until dispose", async () => {
    // Arrange
    const locks = createFakeLocks();
    const tab = tabOver(locks);

    // Act
    const outcome = await tab.ownership.acquire();
    await settle();

    // Assert
    expect(outcome).toBe("owner");
    expect(await locks.tryIfAvailable()).toBe(false);
    tab.ownership.dispose();
    await settle();
    expect(await locks.tryIfAvailable()).toBe(true);
  });

  it("should answer elsewhere at once with one request when the lock is taken and the page was not reloaded", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    locks.log.length = 0;
    const second = tabOver(locks, { reloaded: false });

    // Act
    const outcome = await second.ownership.acquire();

    // Assert
    expect(outcome).toBe("elsewhere");
    expect(locks.log).toEqual([{ ifAvailable: true }]);
    expect(locks.pending()).toBe(0);
  });

  it("should wait for the old document on a reload and answer owner when its lock is released within the window", async () => {
    // Arrange
    const locks = createFakeLocks();
    const oldDocument = tabOver(locks);
    await oldDocument.ownership.acquire();
    const timer = createManualTimer();
    const reloaded = tabOver(locks, { reloaded: true, timer });

    // Act
    const pending = reloaded.ownership.acquire();
    await settle();
    oldDocument.ownership.dispose();
    const outcome = await pending;

    // Assert
    expect(outcome).toBe("owner");
    expect(timer.lastDelay()).toBe(RELOAD_WAIT_MS);
    expect(timer.active()).toBe(0);
    expect(await locks.tryIfAvailable()).toBe(false);
  });

  it("should answer unsupported when there is no lock manager", async () => {
    // Arrange
    const ownership = createTabOwnership(undefined, () => undefined, {
      reloaded: false,
      schedule: createManualTimer().schedule,
    });

    // Act
    const outcome = await ownership.acquire();

    // Assert
    expect(outcome).toBe("unsupported");
  });

  it.each([
    [
      "TimeoutError",
      new DOMException("The request timed out.", "TimeoutError"),
    ],
    ["AbortError", new DOMException("The request was aborted.", "AbortError")],
  ])(
    "should answer elsewhere when its own 5 s timer aborts the reload wait and the request rejects with a %s",
    async (_name, abortError) => {
      // Arrange
      vi.useFakeTimers();
      const locks = createFakeLocks({ abortError });
      await tabOver(locks).ownership.acquire();
      const onLost = vi.fn();
      const reloaded = tabOver(locks, {
        reloaded: true,
        timer: globalScheduler(),
        onLost,
      });

      // Act
      const pending = reloaded.ownership.acquire();
      await vi.advanceTimersByTimeAsync(RELOAD_WAIT_MS);
      const outcome = await pending;

      // Assert
      expect(outcome).toBe("elsewhere");
      expect(locks.pending()).toBe(0);
      expect(onLost).not.toHaveBeenCalled();
    },
  );

  it("should not give up on a reload before the 5 s window ends", async () => {
    // Arrange
    vi.useFakeTimers();
    const locks = createFakeLocks();
    const oldDocument = tabOver(locks);
    await oldDocument.ownership.acquire();
    const reloaded = tabOver(locks, {
      reloaded: true,
      timer: globalScheduler(),
    });

    // Act
    const pending = reloaded.ownership.acquire();
    await vi.advanceTimersByTimeAsync(RELOAD_WAIT_MS - 1);
    oldDocument.ownership.dispose();
    const outcome = await pending;

    // Assert
    expect(outcome).toBe("owner");
  });

  it.each([
    ["SecurityError", "SecurityError"],
    ["TimeoutError the module did not cause", "TimeoutError"],
    ["AbortError the module did not cause", "AbortError"],
  ])(
    "should answer unsupported when the first request rejects with a %s",
    async (_label, name) => {
      // Arrange
      const locks = createFakeLocks();
      locks.failNext(new DOMException("refused", name));
      const tab = tabOver(locks);

      // Act
      const outcome = await tab.ownership.acquire();

      // Assert
      expect(outcome).toBe("unsupported");
    },
  );

  it("should answer unsupported when the reload wait rejects before its timer fires", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const reloaded = tabOver(locks, { reloaded: true });
    const pending = reloaded.ownership.acquire();
    await settle();

    // Act
    locks.rejectQueued(new DOMException("refused", "AbortError"));
    const outcome = await pending;

    // Assert
    expect(outcome).toBe("unsupported");
  });

  it("should release a grant that lands after its timer fired and answer elsewhere", async () => {
    // Arrange
    const locks = createFakeLocks({ grantRacesAbort: true });
    const oldDocument = tabOver(locks);
    await oldDocument.ownership.acquire();
    const timer = createManualTimer();
    const onLost = vi.fn();
    const reloaded = tabOver(locks, { reloaded: true, timer, onLost });
    const pending = reloaded.ownership.acquire();
    await settle();

    // Act
    timer.fireAll();
    oldDocument.ownership.dispose();
    const outcome = await pending;
    await settle();

    // Assert
    expect(outcome).toBe("elsewhere");
    expect(await locks.tryIfAvailable()).toBe(true);
    expect(onLost).not.toHaveBeenCalled();
  });

  it("should release a grant that lands after dispose and answer elsewhere", async () => {
    // Arrange
    const locks = createFakeLocks({ grantRacesAbort: true });
    const oldDocument = tabOver(locks);
    await oldDocument.ownership.acquire();
    const reloaded = tabOver(locks, { reloaded: true });
    const pending = reloaded.ownership.acquire();
    await settle();

    // Act
    reloaded.ownership.dispose();
    oldDocument.ownership.dispose();
    const outcome = await pending;
    await settle();

    // Assert
    expect(outcome).toBe("elsewhere");
    expect(await locks.tryIfAvailable()).toBe(true);
  });

  it("should abort a pending reload wait on dispose without calling onLost", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const onLost = vi.fn();
    const reloaded = tabOver(locks, { reloaded: true, onLost });
    const pending = reloaded.ownership.acquire();
    await settle();

    // Act
    reloaded.ownership.dispose();
    const outcome = await pending;

    // Assert
    expect(outcome).toBe("elsewhere");
    expect(locks.pending()).toBe(0);
    expect(onLost).not.toHaveBeenCalled();
  });
});

describe("createTabOwnership takeOver", () => {
  it("should steal the lock, answer owner and hold it until dispose", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const second = tabOver(locks);
    await second.ownership.acquire();

    // Act
    const outcome = await second.ownership.takeOver();
    await settle();

    // Assert
    expect(outcome).toBe("owner");
    expect(locks.log.at(-1)).toEqual({ steal: true });
    expect(await locks.tryIfAvailable()).toBe(false);
    second.ownership.dispose();
    await settle();
    expect(await locks.tryIfAvailable()).toBe(true);
  });

  it("should answer elsewhere without throwing when the steal rejects before its grant", async () => {
    // Arrange
    const locks = createFakeLocks();
    const tab = tabOver(locks);
    locks.failNext(new DOMException("refused", "InvalidStateError"));

    // Act
    const outcome = await tab.ownership.takeOver();

    // Assert
    expect(outcome).toBe("elsewhere");
  });
});

describe("createTabOwnership takeOver races", () => {
  it("should make one steal request for two calls in flight, answer owner to both and never lose", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const onLost = vi.fn();
    const second = tabOver(locks, { onLost });
    await second.ownership.acquire();
    locks.log.length = 0;

    // Act
    const answers = await Promise.all([
      second.ownership.takeOver(),
      second.ownership.takeOver(),
    ]);
    await settle();

    // Assert
    expect(answers).toEqual(["owner", "owner"]);
    expect(locks.log).toEqual([{ steal: true }]);
    expect(onLost).not.toHaveBeenCalled();
    expect(second.ownership.lost).toBe(false);
  });

  it("should answer owner with no request while this tab already holds the lock", async () => {
    // Arrange
    const locks = createFakeLocks();
    const onLost = vi.fn();
    const tab = tabOver(locks, { onLost });
    await tab.ownership.acquire();
    locks.log.length = 0;

    // Act
    const outcome = await tab.ownership.takeOver();
    await settle();

    // Assert
    expect(outcome).toBe("owner");
    expect(locks.log).toEqual([]);
    expect(onLost).not.toHaveBeenCalled();
  });

  it("should release a steal granted after dispose at once and answer elsewhere", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const second = tabOver(locks);
    await second.ownership.acquire();

    // Act
    const pending = second.ownership.takeOver();
    second.ownership.dispose();
    const outcome = await pending;
    await settle();

    // Assert
    expect(outcome).toBe("elsewhere");
    expect(await locks.tryIfAvailable()).toBe(true);
  });
});

describe("createTabOwnership retry races", () => {
  it("should answer elsewhere when the request rejects, and ask again on the next call", async () => {
    // Arrange
    const locks = createFakeLocks();
    const first = tabOver(locks);
    await first.ownership.acquire();
    const second = tabOver(locks);
    await second.ownership.acquire();
    first.ownership.dispose();
    await settle();
    locks.failNext(new DOMException("refused", "InvalidStateError"));

    // Act
    const rejected = await second.ownership.retry();
    const next = await second.ownership.retry();

    // Assert
    expect(rejected).toBe("elsewhere");
    expect(next).toBe("owner");
  });

  it("should release a grant that lands after dispose at once and answer elsewhere", async () => {
    // Arrange
    const locks = createFakeLocks();
    const tab = tabOver(locks);

    // Act
    const pending = tab.ownership.retry();
    tab.ownership.dispose();
    const outcome = await pending;
    await settle();

    // Assert
    expect(outcome).toBe("elsewhere");
    expect(await locks.tryIfAvailable()).toBe(true);
  });
});

describe("createTabOwnership retry", () => {
  it("should answer elsewhere and leave no request behind while another tab holds the lock", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const second = tabOver(locks);
    await second.ownership.acquire();
    locks.log.length = 0;

    // Act
    const outcome = await second.ownership.retry();

    // Assert
    expect(outcome).toBe("elsewhere");
    expect(locks.log).toEqual([{ ifAvailable: true }]);
    expect(locks.pending()).toBe(0);
  });

  it("should answer owner when the lock is free and hold it until dispose", async () => {
    // Arrange
    const locks = createFakeLocks();
    const first = tabOver(locks);
    await first.ownership.acquire();
    const second = tabOver(locks);
    await second.ownership.acquire();
    first.ownership.dispose();
    await settle();

    // Act
    const outcome = await second.ownership.retry();
    await settle();

    // Assert
    expect(outcome).toBe("owner");
    expect(await locks.tryIfAvailable()).toBe(false);
    second.ownership.dispose();
    await settle();
    expect(await locks.tryIfAvailable()).toBe(true);
  });
});

describe("createTabOwnership lost", () => {
  it("should call onLost once and set lost when another tab steals the held lock", async () => {
    // Arrange
    const locks = createFakeLocks();
    const onLost = vi.fn();
    const first = tabOver(locks, { onLost });
    await first.ownership.acquire();
    const second = tabOver(locks);
    await second.ownership.acquire();
    const before = first.ownership.lost;

    // Act
    await second.ownership.takeOver();
    await settle();

    // Assert
    expect(before).toBe(false);
    expect(first.ownership.lost).toBe(true);
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it("should never call onLost when the holder releases the lock through dispose", async () => {
    // Arrange
    const locks = createFakeLocks();
    const onLost = vi.fn();
    const tab = tabOver(locks, { onLost });
    await tab.ownership.acquire();

    // Act
    tab.ownership.dispose();
    await settle();

    // Assert
    expect(onLost).not.toHaveBeenCalled();
    expect(tab.ownership.lost).toBe(false);
  });

  it("should never combine signal with steal or ifAvailable in any request", async () => {
    // Arrange
    const locks = createFakeLocks();
    const first = tabOver(locks);
    await first.ownership.acquire();
    const second = tabOver(locks, { reloaded: true });
    const waiting = second.ownership.acquire();
    await settle();
    second.ownership.dispose();
    await waiting;
    const third = tabOver(locks);
    await third.ownership.acquire();
    await third.ownership.retry();
    await third.ownership.takeOver();

    // Act
    const combined = locks.log.filter(
      (request) =>
        "signal" in request && ("steal" in request || "ifAvailable" in request),
    );

    // Assert
    expect(locks.log.some((request) => "signal" in request)).toBe(true);
    expect(locks.log.some((request) => "steal" in request)).toBe(true);
    expect(combined).toEqual([]);
  });
});

describe("waitUntilOwner", () => {
  it("should resolve once the button's take-over is granted", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    const harness = createWaitHarness(ownership);
    ownership.takeOverAnswers.push("owner");

    // Act
    harness.click();
    await settle();

    // Assert
    expect(harness.resolved()).toBe(true);
    expect(ownership.takeOvers).toBe(1);
  });

  it("should stay pending with the button armed when a take-over answers elsewhere", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    const harness = createWaitHarness(ownership);
    ownership.takeOverAnswers.push("elsewhere", "owner");

    // Act
    harness.click();
    await settle();
    const afterFirst = harness.resolved();
    harness.click();
    await settle();

    // Assert
    expect(afterFirst).toBe(false);
    expect(harness.resolved()).toBe(true);
    expect(ownership.takeOvers).toBe(2);
  });

  it("should start exactly one retry on a visibilitychange while the page is visible", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    const harness = createWaitHarness(ownership);
    harness.document.visibilityState = "visible";

    // Act
    harness.document.dispatchEvent(new Event("visibilitychange"));
    await settle();

    // Assert
    expect(ownership.retries).toBe(1);
  });

  it("should start no retry on a visibilitychange to hidden", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    const harness = createWaitHarness(ownership);
    harness.document.visibilityState = "hidden";

    // Act
    harness.document.dispatchEvent(new Event("visibilitychange"));
    await settle();

    // Assert
    expect(ownership.retries).toBe(0);
  });

  it("should start exactly one retry on a focus of the window", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    const harness = createWaitHarness(ownership);

    // Act
    harness.window.dispatchEvent(new Event("focus"));
    await settle();

    // Assert
    expect(ownership.retries).toBe(1);
  });

  it.each(["pointerdown", "keydown"])(
    "should retry on the first %s only, and never on the input events after it",
    async (type) => {
      // Arrange
      const ownership = createScriptedOwnership();
      const harness = createWaitHarness(ownership);

      // Act
      harness.document.dispatchEvent(new Event(type));
      await settle();
      harness.document.dispatchEvent(new Event("pointerdown"));
      harness.document.dispatchEvent(new Event("keydown"));
      await settle();

      // Assert
      expect(ownership.retries).toBe(1);
    },
  );

  it("should never retry on a timer", async () => {
    // Arrange
    vi.useFakeTimers();
    const ownership = createScriptedOwnership();
    createWaitHarness(ownership);

    // Act
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    // Assert
    expect(ownership.retries).toBe(0);
    expect(ownership.takeOvers).toBe(0);
  });

  it("should resolve when a retry answers owner, and afterwards make no request on any trigger or click", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    const harness = createWaitHarness(ownership);
    ownership.retryAnswers.push("owner");
    harness.window.dispatchEvent(new Event("focus"));
    await settle();
    const resolvedAfterRetry = harness.resolved();

    // Act
    harness.window.dispatchEvent(new Event("focus"));
    harness.document.visibilityState = "visible";
    harness.document.dispatchEvent(new Event("visibilitychange"));
    harness.click();
    await settle();

    // Assert
    expect(resolvedAfterRetry).toBe(true);
    expect(ownership.retries).toBe(1);
    expect(ownership.takeOvers).toBe(0);
  });

  it("should never steal or queue a lock request from a trigger, over the real ownership", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const waiting = tabOver(locks);
    await waiting.ownership.acquire();
    const harness = createWaitHarness(waiting.ownership);
    locks.log.length = 0;

    // Act
    harness.window.dispatchEvent(new Event("focus"));
    await settle();
    harness.document.visibilityState = "visible";
    harness.document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    harness.document.dispatchEvent(new Event("keydown"));
    await settle();

    // Assert
    expect(locks.log).toEqual([
      { ifAvailable: true },
      { ifAvailable: true },
      { ifAvailable: true },
    ]);
    expect(locks.pending()).toBe(0);
    expect(harness.resolved()).toBe(false);
  });
});

describe("waitUntilOwner in-flight rule", () => {
  it("should start no second retry for a trigger while a retry is in flight", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    ownership.holdAnswers = true;
    const harness = createWaitHarness(ownership);
    harness.window.dispatchEvent(new Event("focus"));
    await settle();

    // Act
    harness.window.dispatchEvent(new Event("focus"));
    harness.document.dispatchEvent(new Event("visibilitychange"));
    harness.document.dispatchEvent(new Event("keydown"));
    await settle();

    // Assert
    expect(ownership.retries).toBe(1);
  });

  it("should start no retry and no second steal while a take-over is in flight", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    ownership.holdAnswers = true;
    const harness = createWaitHarness(ownership);
    harness.click();
    await settle();

    // Act
    harness.window.dispatchEvent(new Event("focus"));
    harness.click();
    await settle();

    // Assert
    expect(ownership.retries).toBe(0);
    expect(ownership.takeOvers).toBe(1);
  });

  it("should make no steal for a click during a retry that answers owner", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    ownership.holdAnswers = true;
    const harness = createWaitHarness(ownership);
    harness.window.dispatchEvent(new Event("focus"));
    await settle();

    // Act
    harness.click();
    await settle();
    ownership.settleRetry("owner");
    await settle();

    // Assert
    expect(harness.resolved()).toBe(true);
    expect(ownership.takeOvers).toBe(0);
  });

  it("should steal once the retry in flight has answered elsewhere", async () => {
    // Arrange
    const ownership = createScriptedOwnership();
    ownership.holdAnswers = true;
    const harness = createWaitHarness(ownership);
    harness.window.dispatchEvent(new Event("focus"));
    await settle();
    harness.click();
    await settle();
    const stealsBeforeTheRetrySettled = ownership.takeOvers;

    // Act
    ownership.settleRetry("elsewhere");
    await settle();
    ownership.settleTakeOver("owner");
    await settle();

    // Assert
    expect(stealsBeforeTheRetrySettled).toBe(0);
    expect(ownership.takeOvers).toBe(1);
    expect(harness.resolved()).toBe(true);
  });

  it("should ask again on the next trigger after a rejected retry, over the real ownership", async () => {
    // Arrange
    const locks = createFakeLocks();
    await tabOver(locks).ownership.acquire();
    const waiting = tabOver(locks);
    await waiting.ownership.acquire();
    const harness = createWaitHarness(waiting.ownership);
    locks.failNext(new DOMException("refused", "InvalidStateError"));
    harness.window.dispatchEvent(new Event("focus"));
    await settle();
    locks.log.length = 0;

    // Act
    harness.window.dispatchEvent(new Event("focus"));
    await settle();

    // Assert
    expect(locks.log).toEqual([{ ifAvailable: true }]);
  });
});

/**
 * The boot wiring in `src/main.ts` runs at module top level against the real
 * DOM, so it has no Node harness; its placement is pinned as source facts, as
 * `start-session.test.ts` pins the session's boot order.
 */
describe("main.ts tab ownership wiring", () => {
  const source = readFileSync("src/main.ts", "utf8");

  it("should register the pagehide release, with no signal, before the renderer boots", () => {
    // Arrange
    const release = source.indexOf("ownership.dispose()");
    const boot = source.indexOf("await bootApp(");

    // Act
    const listener = source.slice(
      source.lastIndexOf('"pagehide"', release),
      source.indexOf(");", release),
    );

    // Assert
    expect(release).toBeGreaterThan(0);
    expect(release).toBeLessThan(boot);
    expect(listener).toMatch(/^"pagehide"/);
    expect(listener).not.toContain("signal");
  });

  it.each([
    "await waitUntilOwner(",
    "await bootApp(",
    "await Promise.all(",
    "await saveStore.read(",
    "await saveStore.backupCorrupt(",
  ])("should check the lost flag after %s before the next await", (anchor) => {
    // Arrange
    const at = source.indexOf(anchor);
    const from = at + anchor.length;
    const nextAwait = source.indexOf("await ", from);

    // Act
    const between = source.slice(
      from,
      nextAwait === -1 ? undefined : nextAwait,
    );

    // Assert
    expect(at).toBeGreaterThan(0);
    expect(between).toContain("ownership.lost");
  });

  it("should check the lost flag after the wait before the waiting screen is hidden", () => {
    // Arrange
    const from = source.indexOf("await waitUntilOwner(");
    const hide = source.indexOf(".hide()", from);

    // Act
    const between = source.slice(from, hide);

    // Assert
    expect(hide).toBeGreaterThan(from);
    expect(between).toContain("ownership.lost");
  });

  it("should check the lost flag in the catch of the boot read and in both title handlers", () => {
    // Arrange
    const read = source.indexOf("await saveStore.read(");
    const catchAt = source.indexOf("} catch {", read);
    const catchEnd = source.indexOf('saveStatus = "unavailable"', catchAt);
    const onStart = source.indexOf("title.onStart(");
    const onContinue = source.indexOf("title.onContinue(");

    // Act
    const inCatch = source.slice(catchAt, catchEnd);
    const inStart = source.slice(
      onStart,
      source.indexOf("session.start(", onStart),
    );
    const inContinue = source.slice(
      onContinue,
      source.indexOf("session.start(", onContinue),
    );

    // Assert
    expect(inCatch).toContain("ownership.lost");
    expect(inStart).toContain("ownership.lost");
    expect(inContinue).toContain("ownership.lost");
  });

  it("should read the lost flag at exactly the eight sites", () => {
    // Act
    const sites = source.match(/ownership\.lost/g) ?? [];

    // Assert
    expect(sites).toHaveLength(8);
  });
});

// Helpers

/** Let every queued microtask (and the fake's asynchronous grants) run. */
async function settle(): Promise<void> {
  for (let index = 0; index < 50; index += 1) await Promise.resolve();
}

interface Schedulable {
  readonly schedule: (callback: () => void, ms: number) => () => void;
}

interface ManualTimer extends Schedulable {
  fireAll(): void;
  active(): number;
  lastDelay(): number | undefined;
}

/** A timer that fires only when the test says so. */
function createManualTimer(): ManualTimer {
  const callbacks = new Set<() => void>();
  let delay: number | undefined;
  return {
    schedule(callback, ms) {
      delay = ms;
      callbacks.add(callback);
      return () => {
        callbacks.delete(callback);
      };
    },
    fireAll() {
      const due = [...callbacks];
      callbacks.clear();
      for (const callback of due) callback();
    },
    active: () => callbacks.size,
    lastDelay: () => delay,
  };
}

/** The global timers, which `vi.useFakeTimers` replaces. */
function globalScheduler(): Schedulable {
  return {
    schedule(callback, ms) {
      const handle = setTimeout(callback, ms);
      return () => {
        clearTimeout(handle);
      };
    },
  };
}

interface TabOptions {
  readonly reloaded?: boolean;
  readonly timer?: Schedulable;
  readonly onLost?: () => void;
}

function tabOver(
  locks: LockPort,
  options: TabOptions = {},
): { ownership: TabOwnership } {
  return {
    ownership: createTabOwnership(locks, options.onLost ?? (() => undefined), {
      reloaded: options.reloaded ?? false,
      schedule: (options.timer ?? createManualTimer()).schedule,
    }),
  };
}

interface FakeLocksOptions {
  /** What a queued request the caller aborted rejects with. */
  readonly abortError?: Error;
  /** The grant wins the race against an abort (MDN: a granted request is not dropped). */
  readonly grantRacesAbort?: boolean;
}

interface FakeLocks extends LockPort {
  readonly log: LockRequest[];
  /** Queued plain requests not yet granted. */
  pending(): number;
  /** One `ifAvailable` probe: true when it was granted (and it is released at once). */
  tryIfAvailable(): Promise<boolean>;
  /** The next request rejects with `error` before any grant. */
  failNext(error: Error): void;
  /** Reject every queued request with `error`, as a broken implementation might. */
  rejectQueued(error: Error): void;
}

interface Holder {
  /** Take the lock away (a steal), rejecting the holder's promise. */
  take(error: unknown): void;
}

/** An in-memory lock manager for the one lock name the module uses. */
function createFakeLocks(options: FakeLocksOptions = {}): FakeLocks {
  const log: LockRequest[] = [];
  const queue: { grant(): void; reject(error: Error): void }[] = [];
  let holder: Holder | undefined;
  let nextFailure: { error: Error } | undefined;

  function pump(): void {
    if (holder !== undefined) return;
    queue.shift()?.grant();
  }

  function grant(
    callback: (lock: object | null) => unknown,
    resolve: (value: unknown) => void,
    reject: (error: unknown) => void,
  ): void {
    let settled = false;
    const entry: Holder = {
      take(error) {
        if (settled) return;
        settled = true;
        holder = undefined;
        reject(error);
      },
    };
    holder = entry;
    const finish = (complete: () => void): void => {
      if (settled) return;
      settled = true;
      if (holder === entry) holder = undefined;
      complete();
      pump();
    };
    queueMicrotask(() => {
      Promise.resolve(
        callback({ name: TAB_LOCK_NAME, mode: "exclusive" }),
      ).then(
        (value) => {
          finish(() => {
            resolve(value);
          });
        },
        (error: unknown) => {
          finish(() => {
            reject(error);
          });
        },
      );
    });
  }

  return {
    log,
    request(name, request, callback) {
      expect(name).toBe(TAB_LOCK_NAME);
      log.push(request);
      if (nextFailure !== undefined) {
        const { error } = nextFailure;
        nextFailure = undefined;
        return Promise.reject(error);
      }
      return new Promise((resolve, reject) => {
        if ("steal" in request) {
          holder?.take(new DOMException("The lock was stolen.", "AbortError"));
          grant(callback, resolve, reject);
          return;
        }
        if (holder === undefined && queue.length === 0) {
          grant(callback, resolve, reject);
          return;
        }
        if ("ifAvailable" in request) {
          queueMicrotask(() => {
            Promise.resolve(callback(null)).then(resolve, reject);
          });
          return;
        }
        const waiter = {
          grant: () => {
            grant(callback, resolve, reject);
          },
          reject,
        };
        queue.push(waiter);
        request.signal.addEventListener(
          "abort",
          () => {
            const index = queue.indexOf(waiter);
            if (index < 0 || options.grantRacesAbort === true) return;
            queue.splice(index, 1);
            reject(
              options.abortError ??
                new DOMException("The request timed out.", "TimeoutError"),
            );
          },
          { once: true },
        );
      });
    },
    pending: () => queue.length,
    async tryIfAvailable() {
      if (holder !== undefined || queue.length > 0) return false;
      let granted = false;
      grant(
        () => {
          granted = true;
          return undefined;
        },
        () => undefined,
        () => undefined,
      );
      await settle();
      return granted;
    },
    failNext(error) {
      nextFailure = { error };
    },
    rejectQueued(error) {
      for (const waiter of queue.splice(0)) waiter.reject(error);
    },
  };
}

type Claim = "owner" | "elsewhere";

interface ScriptedOwnership extends Pick<TabOwnership, "retry" | "takeOver"> {
  readonly retryAnswers: Claim[];
  readonly takeOverAnswers: Claim[];
  readonly retries: number;
  readonly takeOvers: number;
  /** While true, each call stays in flight until the test settles it. */
  holdAnswers: boolean;
  settleRetry(claim: Claim): void;
  settleTakeOver(claim: Claim): void;
}

/** An ownership stub that answers from scripts (default: elsewhere). */
function createScriptedOwnership(): ScriptedOwnership {
  const retryAnswers: Claim[] = [];
  const takeOverAnswers: Claim[] = [];
  const heldRetries: ((claim: Claim) => void)[] = [];
  const heldTakeOvers: ((claim: Claim) => void)[] = [];
  let retries = 0;
  let takeOvers = 0;
  const scripted: ScriptedOwnership = {
    retryAnswers,
    takeOverAnswers,
    holdAnswers: false,
    get retries() {
      return retries;
    },
    get takeOvers() {
      return takeOvers;
    },
    retry() {
      retries += 1;
      if (scripted.holdAnswers) {
        return new Promise<Claim>((resolve) => heldRetries.push(resolve));
      }
      return Promise.resolve(retryAnswers.shift() ?? "elsewhere");
    },
    takeOver() {
      takeOvers += 1;
      if (scripted.holdAnswers) {
        return new Promise<Claim>((resolve) => heldTakeOvers.push(resolve));
      }
      return Promise.resolve(takeOverAnswers.shift() ?? "elsewhere");
    },
    settleRetry(claim) {
      heldRetries.shift()?.(claim);
    },
    settleTakeOver(claim) {
      heldTakeOvers.shift()?.(claim);
    },
  };
  return scripted;
}

class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";
}

interface WaitHarness {
  readonly window: EventTarget;
  readonly document: FakeDocument;
  click(): void;
  resolved(): boolean;
}

function createWaitHarness(
  ownership: Pick<TabOwnership, "retry" | "takeOver">,
): WaitHarness {
  const targets = { window: new EventTarget(), document: new FakeDocument() };
  let handler: (() => void) | undefined;
  let resolved = false;
  void waitUntilOwner(
    ownership,
    (next) => {
      handler = next;
    },
    targets,
  ).then(() => {
    resolved = true;
  });
  return {
    ...targets,
    click: () => handler?.(),
    resolved: () => resolved,
  };
}
