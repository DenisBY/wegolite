---
created: 2026-12-08T09:00:00.000Z
title: A market row without stock cannot be selected, unlike Oolite
area: ui
files:
  - src/ui/station-model.ts:334
  - src/app/session/station-controller.ts:152
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

On F8, Up, Down and a click skip a good that has no stock and of which the hold has none (`isMarketRowSelectable`). In
Oolite every listed row is selectable: the market filter is off by default and keeps every good
(`PlayerEntity.m:9570-9574`), each good gets a row without a stock test (`:9654-9698`), and the selectable range spans all
of them (`:9877`). Buying is then refused because there is nothing to buy.

For the player: the comment line of such a good cannot be read, for example that of Alien Items at any station, or of a
good they have just bought out and do not hold.

The rule comes from v1.0 (Phase 5, D-08). FIDELITY.md E-191 describes it and calls the row "faithful", which is wrong on
this point; it also still says "not traded here", which no good is any more (Phase 24 review, F1).

Found by the Phase 24 fix review (SubQ Savant, `#high`), checked in both sources. It is older than Phase 24, which only
changed the good Alien Items to follow the same rule.

## Solution

Make every row selectable, as Oolite does, and let `planBuy` refuse with `noStock`; the row can stay dimmed. Correct
E-191. If the rule is kept instead, it needs a divergence row with a reason.
