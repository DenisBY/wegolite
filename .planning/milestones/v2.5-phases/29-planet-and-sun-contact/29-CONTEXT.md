# Phase 29: Planet and Sun Contact - Context

**Gathered:** 2026-12-16
**Status:** Ready for planning

<domain>
## Phase Boundary

The planet and the sun become solid and lethal, as in Oolite, for the player and for NPC ships, and the game-over screen names the cause. Ships that are landing on the planet still land. Two small fixes ride along: a burnt-out wreck's explosion becomes visible, and the torus drive reads the live buoys.

Requirements: DEATH-03, QUAL-14, WORLD-30; QUAL-16 as the standing gate.

Out of scope: cabin heat, overheating and skimming (Phase 30), escape capsules (Phases 31 and 32), shuttles and their landings (not ported), fragment sprites for explosions (deferred, see Deferred Ideas), and any change to how NPC ships fly near the planet.

</domain>

<decisions>
## Implementation Decisions

### Landing on the planet (owner, 2026-12-16)
- **D-01:** Every ship that is landing on the planet lands safely. A ship whose **current** behaviour is `LAND_ON_PLANET` is never destroyed by the planet, on any side of it (option A of `29-RESEARCH.md` section 1.5).
  - Oolite destroys a lander on a small cap that faces the witchpoint, because of the order of a sorted list. This was measured in headless Oolite: 354 landers, 96 destroyed inside the cap, 258 landed outside it, none against the written prediction.
  - The difference is a FIDELITY row that names the measurement and the reason: Oolite's authors wrote the exemption on purpose (`OOPlanetEntity.m:706`), and the list order defeats it.
  - The exemption is for the planet alone. A ship in the same behaviour that touches the sun is destroyed.
  - ~~Only the current behaviour counts. A lander that has switched to `AVOID_COLLISION` dies on contact, as in Oolite.~~ Replaced by D-01a.
- **D-01a (owner, 2026-12-16, after the soak):** The planet also spares a ship that broke off its landing only to dodge another ship: current behaviour `AVOID_COLLISION` with `LAND_ON_PLANET` saved to resume. The rule that such a ship dies is Oolite's, but the outcome is not: in the same staged scenario 0 of 139 leaders died at the planet in Oolite, because a lander there keeps its thrust at 0, and 29 of 139 in ours (`29-SOAK-DIAGNOSIS.md`). Nothing else is spared: no other behaviour, no other saved behaviour, and the sun still destroys every ship. A follower (D-02) still dies. *(Added by the review, `2b171712`: the dodging ship must have an AI. One whose AI a fault removed can never end its dodge or land, so the planet destroys it.)*
- **D-02:** A ship that is not landing and touches the planet is destroyed, even when it only follows a leader that has just landed (seen once in 45 minutes of our traffic, `29-RESEARCH.md` section 1.4). The exemption is not widened to hide such crashes. The owner was told of this consequence before answering.

### The game-over line (owner, 2026-12-16)
- **D-03:** The cause reads "Crashed into the planet" and "Flew into the sun". Oolite's screen shows no cause at all, so the existing FIDELITY row on the game-over cause line is extended. Phase 30's overheating text must read differently; the cause line therefore covers every damage kind explicitly, with no default branch. `"heat"` is already a member of `DamageKind`, so it needs a case now; it gets today's general, name-free text ("Destroyed", not the collision wording) until Phase 30 gives it its own.
- **D-04:** The station's name on the game-over line is fixed in this phase: with NPC traffic off, a death against a station names that station, for all three kinds (todo `2026-11-28-game-over-station-name-traffic-off`). The pattern map found that the Coriolis is not named either, because the names are filled only with traffic on; the todo says otherwise.

### The burnt-out wreck's explosion (owner, 2026-12-16)
- **D-05:** All five wreck models show the same cloud when they explode: the compiled `oolite-wreckage-explosion` setting, with no flash. In Oolite three of the five show this cloud (two of them with fragments as well) and two show only fragments. A FIDELITY row records the difference for now. It needs the reviewer models' agreement in plan or code review, as the fidelity rule asks.
- **D-06 [deferred]:** The fragment sprites are a separate, later task (owner: "the cloud for now, the fragments as a separate task for later"). In Oolite they are decoration only: particles that cannot collide (`OOParticleSystem.m:92-95`) and are gone in under two seconds. Todo: `2026-12-16-explosion-fragment-sprites`.

### Settled by the roadmap and the research (recorded so nobody reopens them)
- **D-07:** The contact rule: strict `dist2 < (r1 + r2)^2` on the body's own radius from the system layout, never the drawn atmosphere or corona. No swept test: Oolite has none, and flying through a body between two steps is impossible (`29-RESEARCH.md` section 4).
- **D-08:** The contact pass only queues `"stellar"` records for the damage ledger. The ledger's branch for that kind is lethal whatever the amount and skips the shields. There is one player death path, and `tests/guards/player-death-producer.test.ts` stays green unedited.
- **D-09:** The player's half of the pass runs without a world and with ship collisions switched off, and the ledger applies the player's record also on a tick that did not step the world. The only such tick in flight is the jump tick, which D-17 settles.
- **D-10:** The source of a `"stellar"` record is the body's own id (`PLANET_ID`, `SUN_ID`), not `NO_ENTITY`. Nobody is credited either way, and the game-over line must know which body it was. This replaces the wording in `.planning/research/PITFALLS.md` (pitfall 4); the ROADMAP scope note was corrected with this context.
- **D-11:** `canCollide(entity)` is the one filter for who can touch a body: wrecks and pods in tow pass through, other pods and plates are destroyed. Buoys are left out of the pass, and the FIDELITY row says so.
- **D-12:** The wreck's explosion is a render-only event with no id and no killer. `shipDestroyed` is not reused, and the token `explosionType` does not appear in `src/` (`tests/guards/capsule-explosion-tripwire.test.ts`).
- **D-13:** The torus drive's nearest surface and the dust effect in `src/app/session/render-driver.ts` read the same live buoys: a destroyed buoy is skipped, and a moved one counts where it is.
- **D-17 (review round 1, 2026-12-16):** A jump that completes on a tick wins over a contact on the same tick: the pass does not run when the tick's flight events hold `hyperspaceJumped`. The player is still at the departure pose on that tick, the app installs the arrival pose only afterwards and never moves a dead player, so the death would be shown in the wrong system. In Oolite too a contact that first exists on the jump's frame is never answered: the jump removes the old system before that frame's pairs are found (`PlayerEntity.m:2436`, `:6883`, `Universe.m:6609`).
- **D-18 (review round 1, 2026-12-16):** The contact is read after the world step and before the collision stage, because the collision response moves ships at once and could push a ship out of a shallow contact. Oolite finds all pairs of a frame first and answers them afterwards.
- **D-14:** The tripwire `tests/guards/v25-seams-tripwire.test.ts` is narrowed, not deleted: its "stellar" half retires with the contact pass, its "heat" half stays for Phase 30.

### Process steps and multi-rule decisions
- **D-15 [informational]:** Gates:
  - sim plans: `test`, `lint`, `typecheck`; the game-over text and the wreck signal: `verify`;
  - the three acceptance runs (`test:acceptance`, `:collisions`, `:traffic`) by hand on the remote, against their frozen thresholds;
  - `verify-full` on the remote at the phase gate, automatically; `npm run test:oolite-src` at the close;
  - one look in a real browser at both death screens from inside the planet and the sun (nobody has checked that the lines are readable there).
- **D-16 [informational]:** Re-pins of twin hashes and goldens follow the standing approval (cause measured, Node equal to browser). Other test decisions go to model consensus, not to the owner.

### Claude's Discretion
- File names, the plan split and the order, inside the decisions above.
- Whether a `"stellar"` record emits `shipHit` (the research recommends not).
- How the station's display name reaches the game-over line without the hull artifact (D-04).

### Folded Todos
- `2026-11-10-add-planet-and-sun-collision` (must): this is DEATH-03. Its buoy half was done in Phase 18.
- `2026-12-02-burnt-out-wreck-visible-explosion` (must): this is QUAL-14. Its "cloud and flash" is wrong; a wreck has no flash. Correct it when closing.
- `2026-11-20-torus-nearest-surface-live-buoys` (must): this is WORLD-30.
- `2026-11-28-game-over-station-name-traffic-off` (worth including, accepted by the owner on 2026-12-16): D-04.
- `2026-12-13-debris-universe-m-line-citations` (its own trigger fires: "fold it into any later plan that edits `debris.ts`"): comment-only, only if a plan edits that file.
- `2026-11-17-phase-16-review-info-items`, item IN-02 only (its own trigger fires: "reword with the next edit of `explosions.ts`"): comment-only, only if a plan edits that file. The todo stays open for its other items.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md`, Phase 29: goal, five success criteria, gate, pitfalls 3, 4, 5, 6 and 18.
- `.planning/REQUIREMENTS.md`: DEATH-03, QUAL-14, WORLD-30, QUAL-16.
- `.planning/PROJECT.md` Key Decisions: the fidelity rule; "NPC landing stand-in (Phase 23, D-03)".

### Research
- `.planning/phases/29-planet-and-sun-contact/29-RESEARCH.md`: the measurement, every path into contact distance, the ledger traps, the seams, the test map and the full todo triage.
- `.planning/research/PITFALLS.md`: pitfalls 3 to 6 and 18 (pitfall 4's `NO_ENTITY` is replaced by D-10).
- `.planning/research/ARCHITECTURE.md` section 3.1 (its "the planet is always e1" is false on the cap that faces the witchpoint).
- `/home/opencode/oolite-probes/phase-29-landing/`: the prediction, the probe and the runs, outside the repository.

### Fidelity rows touched
- `FIDELITY.md`: E-150 (a burnt-out wreck "draws nothing"), E-84 (explosion clouds), E-175 (the game-over screen), E-273 (landing), E-401 (planet-launched leaders have no escorts), and the torus row that reads the layout buoys.

### Oolite reference (read behaviour from the checkout)
- `/home/opencode/git/oolite/src/Core/CollisionRegion.m:284-343`: the contact test and who is asked.
- `/home/opencode/git/oolite/src/Core/Entities/OOPlanetEntity.m:700-712` and `OOSunEntity.m:221-235`: the bodies' answers.
- `/home/opencode/git/oolite/src/Core/Entities/ShipEntity.m:1994-1997, 4966-5000, 7956-7978, 11005-11007`: a ship's answer, the landing, the explosion types, the death.
- `/home/opencode/git/oolite/Resources/Config/explosions.plist:13-43` and `shipdata.plist:4232, 4560-4583`: the wreck's explosions.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `canCollide(entity)` (`src/sim/world/entity.ts`): the filter of D-11.
- `PLANET_ID`, `SUN_ID`, `NO_ENTITY` (`src/sim/world/ids.ts:37-39`).
- `ShipField.buoy(key)` (`src/sim/world/ship-field.ts`): `alive` and `offset`; the jump blockage already reads it.
- `oolite-wreckage-explosion` in `src/content/generated/explosions.json`: compiled, and it uses the texture that is already loaded.
- `stepLandings` (`src/sim/world/departure.ts`): retires a landed ship inside `stepWorld`, before the contact pass runs.

### Established Patterns
- `src/sim/` is pure, deterministic and total on malformed input; every new sim function has a property test.
- The simulation carries keys, never text; `src/ui/game-over.ts` turns a culprit key into a line.
- A death goes through the damage ledger and one `killPlayer` call in `src/sim/combat/step.ts`.

### Integration Points
- `src/sim/sim.ts`: the contact pass after the world step and before `resolveShots` (D-17, D-18); `src/sim/combat/step.ts` appends its records after the collision records, outside the collision stage's gates.
- `src/sim/combat/ledger.ts`: the `"stellar"` branch before the shields and before the check for a finite amount.
- `src/sim/combat/death.ts` and `src/ui/game-over.ts`: the culprit keys and the lines.
- `src/sim/events.ts`, `src/sim/world/kill.ts`, `src/app/session/traffic.ts`, `src/app/session/event-router.ts`: the wreck signal.
- `src/sim/flight/torus.ts`, `src/app/session/render-driver.ts`: the live buoys.

</code_context>

<specifics>
## Specific Ideas

The player should never see a ship that is landing blow up for no visible reason, and should see every wreck explode.

</specifics>

<deferred>
## Deferred Ideas

- Explosion fragment sprites (D-06): todo `2026-12-16-explosion-fragment-sprites`.
- Whether Oolite's own followers also dip into the planet after their leader lands was not measured. If the acceptance runs or a soak show a cluster of such deaths, measure it in the reference container before changing anything.

### Reviewed Todos (not folded)
All pending todos were sorted on 2026-12-15, one line and one reason each, in `29-RESEARCH.md` section 7. Two of them apply as standing rules and stay open: `2026-11-16-phase-14-review-followups` (the by-hand acceptance reruns) and `2026-11-16-ci-e2e-timeout-margins` (the 60 % rule for a new browser test). The rest can wait.

</deferred>

---

*Phase: 29-Planet and Sun Contact*
*Context gathered: 2026-12-16*
