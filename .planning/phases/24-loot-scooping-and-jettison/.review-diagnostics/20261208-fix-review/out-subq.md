## Method

I read the whole fix range (`d816cb4d..8ee8bfd1`, 8 commits, 54 files), the triage at `d816cb4d` and the fixer's report at `f4db5f16`, then checked each of F1–F7 against the code at `8ee8bfd1`, its tests, and the Oolite sources at pin `7437f22` (`ShipEntity.m`, `Universe.m`, `PlayerEntity.m`, `OOJSShip.m`, `trade-goods.plist`). I did not run the suite; the fix report records a green full run at `88ddd41c`. F1–F4, F6 and F7 verify as described; F5's record is one case short (below).

## Findings

**LOW — E-356's destroyed-ship exception list is incomplete**

- Evidence: `FIDELITY.md:134` (E-356) at 8ee8bfd1 says a destroyed ship's queued pods are dropped because in Oolite "they normally find an empty hold, because the break-up releases it (`ShipEntity.m:7825`), but near the entity limit or at under 8 frames a second it is not released (`:7939`, `:7986-7989`)". The release call at `ShipEntity.m:7989` is inside `if (!suppressExplosion && ([self isVisible] || HPdistance2([self position], [PLAYER position]) < SCANNER_MAX_RANGE2))` (`ShipEntity.m:7930`), and `isVisible` is `cam_zero_distance <= no_draw_distance` (`ShipEntity.m:1443-1445`), a range well beyond scanner range for most ships. So a ship destroyed while neither visible nor within scanner range of the player also keeps its hold, and the retained ship's delayed `dumpCargo` calls still add their pods (`OOJSShip.m:2186-2188`, `ShipEntity.m:10866-10990`).
- Failure scenario: an NPC trader far across the system (outside no-draw distance and scanner range), with queued pay-off dumps, is destroyed. Its hold is not released, and the remaining pods appear at its last position, although the record implies the two named cases are the only exceptions.
- Fix: name the visibility/scanner condition in the E-356 sentence (and the PROJECT.md row at `:425`), or prefix the two named cases with "e.g.".

## Points

**J1 — keep Wegolite's behaviour.** Oolite's outcome is an artifact of `performSelector:afterDelay:` retaining a ship that has already been removed from the universe, not a rule of the game. Matching it would require a departed ship's hold, pose and dump schedule to stay alive outside the world and to survive snapshots, i.e. a ghost emitter, and the pods would appear at a stale position with the removed ship's velocity. The divergence is recorded (E-356), pinned by a test, and sits next to the already-recorded real-time-timer divergence, so the fidelity cost is one row on one behaviour. I agree with the triage's decision. The honest counterpoint: Oolite's outcome is player-visible loot, so if the owner rates fidelity above the artifact argument, draining the queue at retire (ejecting the remaining pods at once at the ship's last pose) would reproduce the observable result without ghost state. On balance, keep.

**J2 — accurate for what it names, not exhaustive.** `ShipEntity.m:7825` does empty the hold (`[cargo removeAllObjects]`), and `:7939`/`:7986-7989` are indeed the entity-limit and below-8-FPS cases where the release is skipped. But `:7930` adds a third case (ship neither visible nor within scanner range of the player), so the sentence's exception list is one case short; that is the LOW above. The conclusion it supports (the queued pods of a destroyed ship are dropped in Wegolite) is right.

## Verdict

NON-BLOCKING: 0 HIGH, 0 MEDIUM, 1 LOW.

FINDINGS: 1
