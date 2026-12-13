---
created: 2026-12-12T09:00:00.000Z
title: Save and load zone review findings (Fable whole-code review, after the v2.4 audit)
source: Fable review of the save/load zone at bd928525, 2026-12-12 (owner-approved whole-code reviews of critical zones)
area: persistence
severity: medium
files:
  - src/persistence/idb-store.ts
  - src/persistence/save.ts
  - src/persistence/autosave.ts
  - src/app/session/save-controller.ts
  - src/app/session/hyperspace-controller.ts
  - src/main.ts
  - FIDELITY.md
---

## Problem

The review found no HIGH defect; the round trip, the validator and the write ordering hold in single-tab
play. Six findings:

1. **SAVE-R1 (MEDIUM) — a second tab rolls the save back or deletes it.** `src/main.ts` reads the slot once at
   boot and Continue restores that object; `autosave` and `clearSaveForNewGame` trust the boot-time status;
   `idb-store.ts` `write` and `clear` are an unconditional `put` and `delete`. A tab left on the title screen
   while the player plays in another restores the old snapshot on Continue and overwrites the newer save at its
   first autosave; New game in a tab that booted with no save deletes a save made meanwhile without a
   confirmation; a tab open across a deploy overwrites a newer-version blob (breaks T-04-47).
2. **SAVE-R2 (MEDIUM, owner decision) — the in-flight arrival autosave replaces the only restore point, with no
   FIDELITY.md row.** Oolite never saves in flight: it autosaves only at launch from the main station
   (`PlayerEntityControls.m:4182-4184`) into a separate "(autosave)" commander file (`PlayerEntityLoadSave.m:92-110`),
   so a manual save is never overwritten. Wegolite keeps one slot (`store.ts:51`), writes it at launch, dock,
   purchase and on hyperspace arrival (`hyperspace-controller.ts:367`), and restores only standing and pods in
   flight (shields, energy and laser heat start pristine). After a jump the last docked save is gone; a player who
   dies in the destination can only continue there, fuel spent, same pirates. The decisions are PROJECT.md Key
   Decisions of Phase 6, taken before death (Phase 20) and firing pirates (Phase 23.1).
3. **SAVE-R3 (LOW) — the IndexedDB adapter has no timeout and no connection lifecycle.** A stalled `indexedDB.open`
   leaves the title buttons without handlers; a closed connection is never reopened (memoised open promise); no
   `onversionchange` close blocks a later schema upgrade in another tab.
4. **SAVE-R4 (LOW) — the F2 slot line shows the live session, not the stored save** (`save-controller.ts:676-682`):
   after New game it shows "Autosave · Lave · <clock>" while Load answers "No saved game to load".
5. **SAVE-R5 (LOW, hand-edited save only) — validator edges.** A subnormal quaternion is accepted (use
   `MIN_QUAT_NORM_SQ` from `limits.ts`); `epoch: 0xfffffffe` is accepted but `begin` refuses it, so every later
   launch gets no world silently (`MAX_SAVE_EPOCH` off by one, `save.ts:199-204`).
6. **SAVE-R6 (LOW) — schema surface without producer or consumer.** `marketSeed` has no writer since the v1
   migration was removed and lets a Load regenerate the market from an arbitrary seed; `nextEntityId` is written
   but never read (Phase 11 IN-01); stale migration comments in `autosave.ts:49-57`, `save-controller.ts:448`,
   `:558-561`.

Outside the zone, unverified: `pagehide` disposes the session without checking `event.persisted`
(`src/main.ts:492-501`), so a page restored from the back/forward cache could come back with a dead session.

## Solution

1. Re-read the slot on Continue and New game; make `write` and `clear` compare-and-set inside their readwrite
   transaction against the blob this session last read or wrote, and show "save changed in another tab";
   optionally a `navigator.locks` single-writer lock.
2. **Owner decision (2026-12-12, revised the same day from two slots): as in Oolite, no in-flight save.** Drop
   the hyperspace arrival autosave, so the slot always holds the last docked state; after a death or a reload the
   player is back at the last station. Owner's reason: a player usually jumps soon after leaving the station, so
   a second, in-flight slot buys little. Supersede the PROJECT.md Key Decisions rows "Autosave after a hyperspace
   arrival" and "Restore in-flight saves to the witchpoint" (Phase 6); decide whether the in-flight restore path
   stays for old saves or goes (alpha: old saves may break). Add FIDELITY.md rows for the autosave triggers that
   remain (launch, dock, purchase) against Oolite's launch-only autosave to a separate "(autosave)" file.
3. Race the boot read against a short timeout (`unavailable`); attach the title handlers independently;
   `db.onversionchange = () => db.close()`; on `onclose` drop the memoised connection.
4. Keep the stored blob's system and clock in `ctx.save` and render those, or "No save" when absent.
5. Reject `orientationLengthSquared < MIN_QUAT_NORM_SQ`; lower `MAX_SAVE_EPOCH` to `0xfffffffd` and fix the comment.
6. Remove `marketSeed` and its two restore fallbacks; consume `nextEntityId` as a consistency check or record why
   it stays; update the comments.

Gate: persistence changes need `verify-full` on the remote (AGENTS.md).

## Closed by Phase 26.1

- SAVE-R1 (a second tab rolls the save back or deletes it): plan 26.1-13 (one Web Lock, the second tab's take-over screen), 26.1-14 (compare-and-set on every write and clear, the latch) and 26.1-15 (the New-game stop, the Load that clears the latch, the take-over race).
- SAVE-R2 (the in-flight arrival autosave): plan 26.1-08 (the arrival writes nothing, every in-flight snapshot is refused), 26.1-09 (the launch, dock and purchase autosave FIDELITY rows and the PROJECT.md decision record) and 26.1-11 (the in-flight restore path is gone, save format 7), with 26.1-10 (the leave prompt in flight).
- SAVE-R3 (no open timeout, no connection lifecycle): plan 26.1-15 (the 5 s open timeout, `versionchange` and `close`).
- SAVE-R4 (the F2 slot line shows the live session): plan 26.1-08.
- SAVE-R5 (validator edges: the subnormal quaternion, the epoch bound): plan 26.1-11.
- SAVE-R6 (schema surface without a producer or consumer: `marketSeed`, `nextEntityId`): plan 26.1-11.
- The back/forward-cache `pagehide` note: plan 26.1-13 (a `pageshow` with `persisted` reloads).

Out of scope, left as they were: nothing in this todo.
