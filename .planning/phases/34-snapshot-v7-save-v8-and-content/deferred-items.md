# Phase 34: deferred items

Out-of-scope observations made while executing a plan. Nothing here was changed.

## From plan 34-06

Found while checking Oolite line references for `34-PHASE35-TABLES.md` against the checkout at pin `7437f22`. Both are comments in code that plan 34-06 did not touch; behaviour is not affected.

- `src/sim/world/ship-field.ts:256` cites `ShipEntity.m:12527` for `[ship mass]`. In the checkout the mass test is at `ShipEntity.m:12528`; `:12527` is the test for a docked player.
- `src/sim/world/departure.ts:1228` and `:1265` cite `:12525` for "the player doesn't block if docked". In the checkout that test is at `ShipEntity.m:12527`.
