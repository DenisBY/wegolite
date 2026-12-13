// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/**
 * One tab plays (D-05, Phase 26.1 plan 13).
 *
 * Every tab of the origin asks for one exclusive Web Lock, `wegolite-game`,
 * before it builds the renderer or reads the save slot, and the tab that gets
 * it holds it for the life of the page. A second tab shows a screen saying the
 * game is open elsewhere; its button steals the lock, which rejects the first
 * tab's held request with an `AbortError` (W3C Web Locks): that rejection is how
 * the first tab learns it lost the game, stops its session and stops writing.
 *
 * Request rules (MDN `LockManager.request`):
 * - `acquire` asks with `ifAvailable`. On a miss, only a reload navigation makes
 *   one plain request with this module's own `AbortController` signal and a
 *   5 s timer, because a reload's old document may still hold the lock for a
 *   moment; any other navigation answers "elsewhere" at once, so a freshly
 *   opened tab never queues behind the playing tab.
 * - `retry` asks once with `ifAvailable` and never waits; `takeOver` asks with
 *   `steal`. `signal` is never combined with `steal` or `ifAvailable`
 *   (`NotSupportedError`).
 * - Every granted request holds the lock until `dispose`, whichever call made
 *   it. A grant that lands after this module gave up (its timer fired, or
 *   `dispose` ran) is released at once: MDN drops an aborted request only "if it
 *   was not already granted", so a grant can race the abort.
 * - A rejection before a grant is never a loss. Whether the reload wait timed
 *   out is decided by this module's own flag, never by the error's name; any
 *   other rejection of `acquire` answers "unsupported", so the tab plays as it
 *   would without the API.
 *
 * Secure-context limit: `navigator.locks` exists only in a secure context. On a
 * plain-HTTP LAN origin the caller passes `undefined`, `acquire` answers
 * "unsupported", and the tab plays with no single-tab guard (the save store's
 * compare-and-set is then the only protection).
 *
 * This module touches no global: the lock manager, the timer and the event
 * targets of `waitUntilOwner` are injected, so Node tests drive it with fakes.
 */

export const TAB_LOCK_NAME = "wegolite-game";

/** How long a reload waits for its old document's lock before giving up. */
export const RELOAD_WAIT_MS = 5_000;

/** The three request shapes this module makes; none combines two options. */
export type LockRequest =
  | { readonly ifAvailable: true }
  | { readonly steal: true }
  | { readonly signal: AbortSignal };

/** The part of `LockManager` this module uses. */
export interface LockPort {
  request(
    name: string,
    options: LockRequest,
    callback: (lock: object | null) => Promise<void> | undefined,
  ): Promise<unknown>;
}

export type AcquireOutcome = "owner" | "elsewhere" | "unsupported";
export type ClaimOutcome = "owner" | "elsewhere";

export interface TabOwnershipOptions {
  /** True when this document was loaded by a reload navigation. */
  readonly reloaded: boolean;
  /** Run `callback` after `ms`; the returned function cancels it. */
  readonly schedule: (callback: () => void, ms: number) => () => void;
}

export interface TabOwnership {
  acquire(): Promise<AcquireOutcome>;
  /** Ask once without waiting; never steals and never queues. */
  retry(): Promise<ClaimOutcome>;
  /** Steal the lock from the tab that holds it. */
  takeOver(): Promise<ClaimOutcome>;
  /** Release a held lock and abort a pending wait; idempotent, never a loss. */
  dispose(): void;
  /** True from the moment another tab stole the lock this tab held. */
  readonly lost: boolean;
}

/** How one request ended, as far as this module is concerned. */
type Asked = "granted" | "missed" | "released" | "rejected";

export function createTabOwnership(
  locks: LockPort | undefined,
  onLost: () => void,
  options: TabOwnershipOptions,
): TabOwnership {
  let release: (() => void) | undefined;
  let abortWait: (() => void) | undefined;
  let retryInFlight: Promise<ClaimOutcome> | undefined;
  let takeOverInFlight: Promise<ClaimOutcome> | undefined;
  let disposed = false;
  let lost = false;

  /**
   * Make one request. A grant holds the lock until `dispose` when `keep()`
   * still says so; otherwise the callback returns at once, which releases it.
   * Every rejection is caught: before a grant it answers "rejected"; after one
   * it is a steal (an `AbortError`), which is the loss, or the page going away.
   */
  function ask(
    port: LockPort,
    request: LockRequest,
    keep: () => boolean,
  ): Promise<Asked> {
    return new Promise<Asked>((answer) => {
      let granted = false;
      let held: (() => void) | undefined;
      let pending: Promise<unknown>;
      try {
        pending = port.request(TAB_LOCK_NAME, request, (lock) => {
          if (lock === null) {
            answer("missed");
            return undefined;
          }
          granted = true;
          if (!keep()) {
            answer("released");
            return undefined;
          }
          answer("granted");
          return new Promise<void>((resolve) => {
            held = resolve;
            release = resolve;
          });
        });
      } catch {
        answer("rejected");
        return;
      }
      pending.then(
        () => undefined,
        (error: unknown) => {
          if (!granted) {
            answer("rejected");
            return;
          }
          if (release !== undefined && release === held) release = undefined;
          if (disposed || lost) return;
          if (error instanceof DOMException && error.name === "AbortError") {
            lost = true;
            onLost();
          }
        },
      );
    });
  }

  async function acquire(): Promise<AcquireOutcome> {
    if (locks === undefined) return "unsupported";
    const first = await ask(locks, { ifAvailable: true }, () => !disposed);
    if (first === "granted") return "owner";
    if (first === "rejected") return "unsupported";
    if (first === "released" || !options.reloaded || disposed) {
      return "elsewhere";
    }

    // A reload: wait up to RELOAD_WAIT_MS for the old document's lock.
    let gaveUp = false;
    const controller = new AbortController();
    const giveUp = (): void => {
      gaveUp = true;
      controller.abort();
    };
    const cancelTimer = options.schedule(giveUp, RELOAD_WAIT_MS);
    abortWait = giveUp;
    const second = await ask(
      locks,
      { signal: controller.signal },
      () => !gaveUp && !disposed,
    );
    cancelTimer();
    abortWait = undefined;
    if (second === "granted") return "owner";
    if (second === "rejected" && !gaveUp) return "unsupported";
    return "elsewhere";
  }

  /**
   * One claim at a time per kind: a call while one is in flight shares it, and
   * a call while this tab holds the lock answers "owner" with no request (a
   * second steal would take the lock from this tab's own first one and fire
   * its `onLost`). The in-flight slot clears however the claim settles.
   */
  function claim(
    request: LockRequest,
    inFlight: () => Promise<ClaimOutcome> | undefined,
    track: (pending: Promise<ClaimOutcome> | undefined) => void,
  ): Promise<ClaimOutcome> {
    if (release !== undefined) return Promise.resolve("owner");
    if (locks === undefined || disposed) return Promise.resolve("elsewhere");
    const running = inFlight();
    if (running !== undefined) return running;
    const pending = ask(locks, request, () => !disposed).then(
      (asked): ClaimOutcome => {
        track(undefined);
        return asked === "granted" ? "owner" : "elsewhere";
      },
    );
    track(pending);
    return pending;
  }

  function retry(): Promise<ClaimOutcome> {
    return claim(
      { ifAvailable: true },
      () => retryInFlight,
      (pending) => {
        retryInFlight = pending;
      },
    );
  }

  function takeOver(): Promise<ClaimOutcome> {
    return claim(
      { steal: true },
      () => takeOverInFlight,
      (pending) => {
        takeOverInFlight = pending;
      },
    );
  }

  return {
    acquire,
    retry,
    takeOver,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      abortWait?.();
      const held = release;
      release = undefined;
      held?.();
    },
    get lost(): boolean {
      return lost;
    },
  };
}

/** The two event targets a waiting tab listens on. */
export interface WaitTargets {
  /** Receives `focus`. */
  readonly window: EventTarget;
  /** Receives `visibilitychange`, `pointerdown` and `keydown`. */
  readonly document: EventTarget & {
    readonly visibilityState: DocumentVisibilityState;
  };
}

/**
 * The once-only continuation of a tab that answered "elsewhere".
 *
 * It holds no lock request while it waits. It asks once without waiting
 * (`retry`) only on the player's own triggers: the page becoming visible, the
 * window gaining focus, or the first pointer or key input on the document
 * (after which those two listeners go). It never retries on a timer, so it can
 * never take the game in the gap while the playing tab reloads. The button
 * (`onPlayHere`) steals the lock. The promise resolves once, when a retry or a
 * take-over gets the lock, and then every listener is removed.
 */
export function waitUntilOwner(
  ownership: Pick<TabOwnership, "retry" | "takeOver">,
  onPlayHere: (handler: () => void) => void,
  targets: WaitTargets,
): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    let retrying: Promise<ClaimOutcome> | undefined;
    let takingOver = false;
    const listeners = new AbortController();
    const firstInput = new AbortController();

    function finish(): void {
      if (done) return;
      done = true;
      listeners.abort();
      firstInput.abort();
      resolve();
    }

    // A trigger while a retry or a take-over is in flight starts nothing.
    function tryRetry(): void {
      if (done || retrying !== undefined || takingOver) return;
      const attempt = ownership.retry();
      retrying = attempt;
      void attempt.then((outcome) => {
        retrying = undefined;
        if (outcome === "owner") finish();
      });
    }

    // The button waits for a retry in flight and steals only if it answered
    // "elsewhere", so the tab never steals from itself; a second click while
    // the take-over runs does nothing.
    async function playHere(): Promise<void> {
      const pending = retrying;
      if (pending !== undefined && (await pending) === "owner") return;
      if (done) return;
      const outcome = await ownership.takeOver();
      takingOver = false;
      if (outcome === "owner") finish();
    }

    function onFirstInput(): void {
      firstInput.abort();
      tryRetry();
    }

    onPlayHere(() => {
      if (done || takingOver) return;
      takingOver = true;
      void playHere();
    });

    const { window: win, document: doc } = targets;
    doc.addEventListener(
      "visibilitychange",
      () => {
        if (doc.visibilityState === "visible") tryRetry();
      },
      { signal: listeners.signal },
    );
    win.addEventListener("focus", tryRetry, { signal: listeners.signal });
    doc.addEventListener("pointerdown", onFirstInput, {
      signal: firstInput.signal,
    });
    doc.addEventListener("keydown", onFirstInput, {
      signal: firstInput.signal,
    });
  });
}
