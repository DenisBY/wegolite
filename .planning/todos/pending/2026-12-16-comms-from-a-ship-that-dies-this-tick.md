---
created: 2026-12-16
title: A comms line sent on the sender's last tick is dropped
area: app
origin: Phase 29 code review, IN-04 (Codex)
files:
  - src/app/session/event-router.ts (commsSenderName, the commsMessage arm)
  - src/sim/combat/step.ts (commitWorld before the events are dispatched)
  - src/sim/events.ts (commsMessage)
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

A ship that sends a message and dies on the same tick loses the message: `commitWorld` removes it from the live store before the app
dispatches the tick's events, and `commsSenderName` then finds no sender and shows nothing. The comment at `commsSenderName` says that
the live list still holds such a ship; it does not. Oolite delivers a message when it is sent (`ShipEntity.m:12393`). The fault is
older than Phase 29: a ship killed by a laser or a collision does the same.

## Solution

Put the sender's spec key, and the keys of the ships that the params reference, on the `commsMessage` event when it is queued, and read
the names from them. Correct the comment. Add a test with a sender that dies on the tick it speaks.

## Triage

Can wait: one lost line in a rare tick. Take it with the next plan that edits the comms arm or the `commsMessage` event.
