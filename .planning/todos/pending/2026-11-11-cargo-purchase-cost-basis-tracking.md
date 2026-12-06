---
created: 2026-11-11T16:30:00.000Z
title: Track cargo purchase cost basis for profit/loss display
area: economy
severity: low
files:
  - src/sim/economy/trade.ts
  - src/persistence/save-schema.ts
  - src/ui/station-model.ts
  - src/ui/docked.ts
audit_acknowledged:
  milestone: v2.0
  at: 2026-11-13
---

## Problem

Currently `PlayerProfile.cargo` only records held commodity quantities (`Record<string, number>`). Because the purchase cost basis (total or average decicredits paid per commodity) is not stored in `PlayerProfile` or the save format, the Docked Home `Cargo Hold Manifest` and `F8 Market` screen can only compare the current station's local price against the static Galactic Average (`commodity.priceAverage`), rather than showing the commander's actual unrealized profit/loss relative to what they paid.

## Solution

- Track per-commodity purchase cost basis (e.g. total decicredits spent or weighted average purchase price in decicredits) in `PlayerProfile` when buying and proportionally reduce/clear it when selling in `src/sim/economy/trade.ts`.
- Persist the optional/versioned cost basis in the save schema (`src/persistence/save-schema.ts`) with backward-compatible fallback when loading older saves.
- Update `buildHomeModel` (`Cargo Hold Manifest`) and `buildMarketModel` (`F8 Market`) to display actual profit/loss per unit (and/or total) against purchase price when known, falling back to Galactic Average comparison for legacy saves.

## Owner note (2026-12-06, Phase 24 discussion)

The owner asked for the purchase price on the F5 screen, counting only bought cargo, not scooped cargo, and agreed
to do it as its own task after Phase 24 (not in the v6 bump; a later save bump is acceptable in the alpha). Design
points this adds, given Phase 24 D-01 (the whole hold becomes pods in flight, merged at docking):

- Each pod (and the kg/g safe) needs to know whether its units were bought or scooped, so the cost basis survives the
  launch-to-dock round trip and an in-flight save.
- A rule for mixed holdings is needed: when part of a commodity is sold or a pod is jettisoned and the hold holds both
  bought and scooped units, which units leave (proportional, bought first, or scooped first).
- Show it on the F5 manifest (docked and in flight) as the average price paid per unit; the F8 market column of the
  original idea may follow. Oolite has no such display (`manifest-cargo-quantity`, `descriptions.plist:1587`), so it
  needs a FIDELITY row.
