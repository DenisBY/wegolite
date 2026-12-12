## Deferred Items

- `src/sim/world/view.ts:128` (the `WorldView.commsClockStart` doc) still says the world tick restarts at 0 at each launch, arrival and in-flight Continue
  status: open
  **What:** the same false premise plan 26.1-04 corrected in PROJECT.md (the G-25-2 row). The world steps on the session tick, which starts at 0 at boot and at an F2 Load, and since D-09 every world is born on the tick it starts at. The comment's conclusion (a comms clock start of 0 would hold a fresh AI's messages back in a world begun soon after boot or a Load) still holds; only its stated reason is wrong.
  **Found by:** plan 26.1-04, Task 3 (outside its files; reported, not fixed, per the surgical-change rule). A natural home is the stale-comment sweep of D-10 or 26.1-11.
