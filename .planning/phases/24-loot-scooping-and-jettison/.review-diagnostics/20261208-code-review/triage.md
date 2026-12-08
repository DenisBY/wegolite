# Phase 24 code review triage (orchestrator, 2026-12-08)

Review commit f0cfb197, base a7808c15.

Sources: `24-REVIEW.md` (opus, all 94 files), `out-fable.md` (simulation and saves), `out-deepseek.md` (NPC slice),
`out-nemotron-full.md` (player slice; it wrote its report to `~/.opencode/plan/`, so the runner logged it as failed),
`out-step5.md` (world and save slice). Opus and fable did not see this file or the other reports.

## Accepted (to fix)

- **F1, a held pod of Alien Items blocks every save and cannot be sold** (opus CR-01, BLOCKER). Confirmed by reading
  both sides. NPC holds draw from all 17 goods, as in Oolite, so the player can scoop it. `src/main.ts:212` leaves it out
  of the save allow-list, so the save is refused; `planSell` refuses the sale; F5 does not list it. In Oolite it is
  ordinary cargo with a price and no stock (`trade-goods.plist:298-314`, `trySellingCommodity:`). The rule comes from
  v1.0 (Phase 2 D-13, Phase 5 D-08), when nothing could put it into the hold.
  Fix: an ordinary good everywhere. Every good is then tradeable, so the `tradeable` flag and the `notTradeable` refusal
  go. The save's cargo bound already takes 17 entries (`MAX_SAVE_CARGO_ENTRIES`), so `MAX_SAVE_CHARS` holds; its comments still say 16. A test takes every catalogue good through scoop, in-flight save and load, docking, docked save and
  load, and sale. A PROJECT.md Key Decisions row supersedes D-13 and D-08.
- **F2, a pod in tow can be shot, identified and raises proximity alerts** (fable, MEDIUM). Confirmed by reading both
  sides. Oolite's `canCollide` is NO for `STATUS_BEING_SCOOPED` (`ShipEntity.m:1858-1863`), and the laser
  (`Universe.m:5578`), the player's ident (`:5691`) and the collision filter (`:6729`) all ask it. Wegolite asks only in
  `gatherColliders` (`src/sim/combat/collide.ts:522`).
  Fix: one shared predicate for all of them. Check the other users of `canCollide` too (`Universe.m:5283`, `5348`,
  `5410`; `PlayerEntity.m:2921`) and apply it where Wegolite has the counterpart.
- **F3, the jettison confirmation can throw out another commodity than it named** (opus IN-01). Confirmed in
  `src/app/jettison-guard.ts`: only the tick of the first press is stored.
  Fix: store the commodity with it, and ask again when it changed.
- **F4, a tow without the hauler's scoop facts is never let go** (step-5, LOW). `towPodToNpc` returns when
  `npcScoopFacts` is undefined. Not ordinary play (a restore with the AI off). Fix: `releaseTow(pod)`.
- **F5, the queued pods of a ship that has left the world are not recorded** (deepseek, MEDIUM). Confirmed on both sides:
  `stepNpcDumps` walks the live ships; Oolite's delayed `dumpCargo` (`OOJSShip.m:2187`) retains the ship, and neither
  `dumpCargoItem:` nor `dumpItem:` asks whether it is still in the universe, so pods appear where it left.
  Decision: keep ours, because pods that appear out of empty space are a side effect of the timer; record it in E-356 and
  its PROJECT.md row, and pin it with a test. The review of the fix is asked whether it agrees.
- **F6, the AI sees room in an Anaconda that the scoop does not have** (deepseek, MEDIUM; opus and fable saw it and did
  not count it). `cargoSpace` (`src/sim/world/view-impl.ts`) reports room up to 250, `npcScoopFacts` refuses at 200.
  Fix: `available` counts to 200. `capacity` stays `maxCargo`, because the pirates' demand reads it. Add it to E-136.

## Not accepted

- **nemotron HIGH 1 (E-356 is visible under time acceleration).** Wegolite has no time acceleration (no such code in
  `src/`), and Oolite's factor is always 1.0 in deployment builds (`Universe.h:635`). deepseek and step-5 both judge the
  record accurate and the divergence clearly better.
- **nemotron HIGH 2 (a save over `MAX_SAVE_CHARS` locks the player out).** Its own report says that a legal state cannot
  reach the limit; deepseek and step-5 agree, and the writer refuses such a save (`isEncodedSaveValid`). Leaving an
  unreadable blob untouched is the documented rule from before this phase (`src/persistence/save.ts` header); the phase
  only raised the limit.
- **nemotron MEDIUM 1 (a tow can fill a hold past its capacity).** Wrong: `towPodToNpc` tests the hold at the capture and
  lets the pod go. Its own evidence says so.
- **nemotron MEDIUM 2 and 3, LOW 1 and 2.** Recorded divergences (E-221, E-136, E-354, E-356); no new fact.
- **step-5 question 1 (the comment of `MAX_NPC_DUMP_QUEUE`).** Fable checked the "at most 24 later calls" and finds it
  right; the bound holds either way.
- **fable question 1 (a refused jettison in a full world shows no line).** A design question. The soak peaks at 167 live
  entities and the refusal starts at 244, so it stays as recorded in E-354.
- **step-5 question 2 (two producers of the torus refusal).** No wrong outcome; the message queue absorbs the repeat.

## Points

- **P1 (E-356, the game clock):** accurate and clearly better (opus, fable, deepseek, step-5; nemotron disagrees on the
  ground rejected above). F5 completes the record.
- **P2 (E-136):** accurate, apart from F6.
- **P3 (`MAX_SAVE_CHARS`):** no legal state reaches it (all five).
- **P4 (the pod at the port):** all five find by reading that the station docks the pod in its corridor or destroys it by
  collision, as Oolite does (E-218, E-221). The pod of the browser test itself was not traced.
