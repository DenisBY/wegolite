# Phase 24 fix review triage (orchestrator, 2026-12-08)

Diff d816cb4d..c99aa6b7 (F1 to F7 and their records). Reports: `out-opus.md` and `out-fable.md` (the whole diff),
`out-subq.md` and `out-subq-high.md` (at 8ee8bfd1), `out-deepseek.md` and `out-nemotron.md` (at 88ddd41c). Step-5 timed
out after 90 minutes without a report.

**Result: non-blocking, no further code change.** No reviewer found a HIGH. Nemotron called its review blocking for two
MEDIUMs, which are the second and third points below.

- **J1, the queue of a departed ship is dropped:** all six reports agree with keeping it. Opus adds that in Oolite such
  pods do not count for the pirates either, because the removed ship reaches nobody with its broadcast.
- **J2, E-356 and a destroyed ship** (deepseek LOW, nemotron MEDIUM, subq LOW): completed in 8ee8bfd1 and c99aa6b7. Opus
  and fable read the final text and find it accurate.
- **The "HIGH DEMAND" hint for Alien Items** (nemotron MEDIUM): it stays, by the owner's decision of 2026-12-08, recorded
  in the PROJECT.md row of F1.
- **F8 does not select a row without stock, and E-191 calls it faithful** (subq-high and opus, LOW): true and older than
  the phase. Todo `2026-12-08-market-row-without-stock-is-not-selectable.md`.
- **A tow can stay `TRACTORED` outside ordinary play** (fable LOW): not changed. Fable finds no way to it in production:
  the app always passes the scoop facts, no world snapshot is restored there, and only `scoopIn` sets the behaviour.
- **`canCollide` has no missile fuse clause** (fable, note): nothing spawns a missile yet. Added to the todo
  `2026-11-25-missiles-and-ecm.md`.
