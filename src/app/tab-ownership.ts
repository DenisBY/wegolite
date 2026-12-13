// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (c) 2026 Wegolite contributors

/** RED stub (plan 26.1-13 Task 1): the API shape only; the behaviour follows. */

export const TAB_LOCK_NAME = "wegolite-game";
export const RELOAD_WAIT_MS = 5_000;

export type LockRequest =
  | { readonly ifAvailable: true }
  | { readonly steal: true }
  | { readonly signal: AbortSignal };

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
  readonly reloaded: boolean;
  readonly schedule: (callback: () => void, ms: number) => () => void;
}

export interface TabOwnership {
  acquire(): Promise<AcquireOutcome>;
  retry(): Promise<ClaimOutcome>;
  takeOver(): Promise<ClaimOutcome>;
  dispose(): void;
  readonly lost: boolean;
}

export function createTabOwnership(
  _locks: LockPort | undefined,
  _onLost: () => void,
  _options: TabOwnershipOptions,
): TabOwnership {
  return {
    acquire: () => Promise.resolve("unsupported"),
    retry: () => Promise.resolve("elsewhere"),
    takeOver: () => Promise.resolve("elsewhere"),
    dispose: () => undefined,
    lost: false,
  };
}

export interface WaitTargets {
  readonly window: EventTarget;
  readonly document: EventTarget & {
    readonly visibilityState: DocumentVisibilityState;
  };
}

export function waitUntilOwner(
  _ownership: Pick<TabOwnership, "retry" | "takeOver">,
  _onPlayHere: (handler: () => void) => void,
  _targets: WaitTargets,
): Promise<void> {
  return new Promise<void>(() => undefined);
}
