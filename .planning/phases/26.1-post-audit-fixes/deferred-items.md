## Deferred Items

- `src/sim/world/view.ts:128` (the `WorldView.commsClockStart` doc) still says the world tick restarts at 0 at each launch, arrival and in-flight Continue
  status: resolved (plan 26.1-16)
  **What:** the same false premise plan 26.1-04 corrected in PROJECT.md (the G-25-2 row). The world steps on the session tick, which starts at 0 at boot and at an F2 Load, and since D-09 every world is born on the tick it starts at. The comment's conclusion (a comms clock start of 0 would hold a fresh AI's messages back in a world begun soon after boot or a Load) still holds; only its stated reason is wrong.
  **Found by:** plan 26.1-04, Task 3 (outside its files; reported, not fixed, per the surgical-change rule). A natural home is the stale-comment sweep of D-10 or 26.1-11.

- `tests/e2e/hyperspace.spec.ts:281` still asserts the format-6 `mode` key of the launch anchor
  status: resolved (plan 26.1-16)
  **What:** `expect(anchorBlob.mode).toBe("docked")` reads a key format 7 removed (plan 26.1-11), so "chart target, countdown, abort, refusal, arrival and reload" fails in the full Chromium suite with `Received: undefined`. The same stale read in `autosave.spec.ts` was fixed by 26.1-12 (it now reads `version`); this one sits in a spec outside the `verify` smoke subset, so no gate saw it. The fix is to assert `anchorBlob.version` is 7 (and drop `mode` from the local type).
  **Found by:** plan 26.1-13, the full Chromium suite at 7a22eee7 (outside its files; reported, not fixed, per the surgical-change rule). The assertion and the format-7 writer are both unchanged from the plan's base commit ff1fd804; this plan touches neither. A natural home is plan 26.1-16 before its `verify-full`.
