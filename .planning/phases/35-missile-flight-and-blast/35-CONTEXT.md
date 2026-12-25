# Phase 35: Missile Flight and Blast - Context

**Gathered:** 2026-12-24
**Status:** Ready for planning

<domain>
## Phase Boundary

A launched missile flies, homes, detonates and hurts as in Oolite, through the one damage ledger and the one kill path, for any launcher. It is drawn (hull, scanner blip, explosion) within 80 draw calls. Only tests launch one, so ordinary play stays as it is.

Out of this phase: the player's keys, the rack on the HUD and "Incoming missile." (36); E.C.M. pulses and the sale of hardened missiles (37); NPC loads, launches and E.C.M. (38); exhaust plumes (41).

Requirements: AI-06, CBT-22.

</domain>

<decisions>
## Implementation Decisions

### How a missile ends (owner, 2026-12-24)
- **D-01:** A missile whose target disappears while it homes detonates with full force, as in Oolite. Measured for a target removed or destroyed (4 of 4); a target that docks or jumps takes the same code path by source reading, and a probe of the first plan confirms it. If that probe shows otherwise, the measurement wins and the owner is told.
- **D-02:** No blast in Oolite's other cases: the target is beyond 32,000 m, or is lost before homing starts; the 30,000 m are spent; the missile is shot down, meets the planet or the sun, or touches a hull before its trigger; a standard missile is hit by an E.C.M. pulse. ROADMAP Phase 35 criterion 1 and AI-06 said "no blast when the target is gone"; that was a misreading, corrected in the commit of this file.
- **D-03 [informational]:** The guidance wakes 0 to 1 s after launch, so a missile fired from closer than about 600 m sometimes hits without exploding. This is Oolite's behaviour and is kept; the owner was told and did not object.

### The player's own blast (owner, 2026-12-24)
- **D-04:** The player's own ship being hit by the player's own blast is no offence, whoever is near. The damage stays. Every other clean victim (a ship, police, the main station) stays an offence as in Oolite. This diverges from Oolite, which runs the offence broadcast for the player with no owner filter (`PlayerEntity.m:5641-5644`) while `ShipEntity.m:11454-11478` filters an NPC. Reason: a new pilot would be wanted for firing at a pirate and could not tell why. One FIDELITY row; the reviewer models confirm it in plan review.
- **D-05:** An NPC launcher hit by its own blast does not react to itself, is no offender for it and earns no credit, as in Oolite. Our independent ships have no owner, so the present owner filter does not cover them (RESEARCH, correction 6).

### The explosion's look (owner, 2026-12-24)
- **D-06:** The missile gets an explosion of its own: **"Fireball"**, both looks, chosen by the owner from eight mockups (Opus 5.6 and Fable 5.2, four each). `35-EXPLOSION-MOCKUP.md` is the approved look: `createFireballDetonation` (39 sprites at peak, 2.3 s) and `createFireballBreakup` (16, 1.6 s). The numbers there are the look; the port may change the drawing, not the picture.
- **D-06a:** The explosion stays where the missile ended, in both looks. Oolite lets it fly on with the missile's velocity, about 750 m/s, past the target; our explosion layer does the same for ships. The scraps of the break-up still move forward as the mockup draws them. This belongs in the FIDELITY row of D-08.
- **D-07:** Two looks are needed: a detonation, and a missile that ends without a blast (shot down, broken up, out of range). The player must be able to tell them apart at a glance. Oolite's cloud at a detonation has size 97.5 m (3 x the blast radius of 32.5 m); it is the reference for scale, shown beside the designs.
- **D-08:** Bounds for the design and its port, carried from Phase 32 D-06b: render only (no new hashed state); drawn by the sprite mesh the capsule's collapse already uses, so about one draw call for all missiles together; no allocation per frame; textures load on first use; randomness is seeded in the renderer; no bloom. A salvo of four and its overdraw must hold the frame-time budget on the remote. One FIDELITY row, with reviewer agreement. The player's, the ships', the wrecks' and the capsule's explosions are not touched.

### How D-06 and D-08 are read (orchestrator, 2026-12-24; technical, not a new owner decision)
- **A second mesh of the same kind.** The collapse's mesh holds 144 sprites and drops the rest silently; a salvo of four needs up to 160. The missile bursts therefore get their own mesh of the same kind, with one draw call for all of them, and the capsule's collapse is not edited. This keeps the aim of D-08.
- **The mockup's code is the look.** Its break-up flakes live up to 1.8 s, although its table and D-06 say 1.6 s; the code wins.
- **Depth test on**, so a burst behind a hull does not shine through it. The mockup has no hulls, so its picture is unchanged.
- **Textures load at the first launch**, which is still first use; at the first burst the 0.16 s flash could be lost.
- The reviewer models may object to any of these. The owner compares both looks with the mockup at UAT.

### Publishing for CI (owner, 2026-12-23, standing for v2.6)
- The v2.6 commits may go to the public branch `ci/v2.6-draft` with a draft pull request, after a scan of the whole range that finds nothing; `main` on GitHub stays untouched. Recorded in Phase 34's `round2/GATE.md`. No new question is needed.

### The game-over screen (owner, 2026-12-24)
- **D-09:** A player killed by a missile reads "Destroyed by a missile", or "Destroyed by your own missile" when the player launched it. The type of missile and the launcher's name are not shown. Wegolite's own text, beside the other cause lines (`src/ui/game-over.ts`); it extends the FIDELITY row of the game-over view. The cause carries no entity id, as today.

### In force from earlier phases
- **D-10 [informational]:** Phase 34's D-01 (standing re-pin approval), D-03 and D-04 (the three approved edits to frozen files), D-06 (a live missile counts toward the 152 limit), D-09 to D-11 (nothing in flight is saved; the typed rack; kind `"missile"`) and D-14 (no model in the first load) hold. No golden, twin hash or frozen run may move here, because none contains a missile: a move is a defect.

### Claude's Discretion
- Everything the research recommends and the owner was not asked: the blast uses the missile's pose before its move of the tick; the order laser, blasts by missile id, collisions; module layout; the shape of the blast record with its two identities; the plan split (12 plans in 6 waves, no phase split).
- Whether the cause line of D-09 also serves the rare death by the scrape of a missile that did not explode. Recommended: yes, the same two lines, instead of "Collided with Missile".
- Test, golden and tolerance questions go to model consensus, not to the owner.

### Folded Todos
Must include, by the triage of 2026-12-24:
- `2026-11-26-npc-variant-family-instancing`: Trigger fires (new render keys): re-measure, reword the trigger and its old budget of 50.
- `2026-12-22-new-ship-destination-default`: Check only: assert that the missile sets its own destination.
- `2026-11-25-missiles-and-ecm`: This phase is part of it; closes in Phase 38.
- `2026-11-16-phase-14-review-followups`: Standing: by-hand reruns recorded in the SUMMARY.
- `2026-11-16-ci-e2e-timeout-margins`: Standing: the new browser spec follows the 60 % rule.

Worth including:
- `2026-12-19-explosion-designs-for-later`: its trigger fired and its "Fireball", retuned for a warhead, was chosen for the missile. The todo stays pending for "Decompression" and for other explosions.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` § Phase 35 (success criteria, scope note, reruns, gate, pitfalls) and § v2.6 (ordering rules).
- `.planning/REQUIREMENTS.md`: AI-06, CBT-22; LAW-10 completes in Phase 36.
- `.planning/phases/34-snapshot-v7-save-v8-and-content/34-CONTEXT.md`: the decisions named in D-10.
- `AGENTS.md`: Docker-only gates, acceptance reruns, frozen thresholds.

### Research
- `.planning/phases/35-missile-flight-and-blast/35-RESEARCH.md`: measured flight, blast, salvo, identities, tolerances, probes still open, plan estimate. Its "Open Questions, for the owner" are answered by D-01, D-04 and D-06 (with D-06a); its recommendation in question 3 was not taken.
- `.planning/phases/34-snapshot-v7-save-v8-and-content/34-PHASE35-TABLES.md`: every `kind` site and every consumer of a hit, with verdicts. The research corrects it in seven places.
- `.planning/research/PITFALLS.md`: pitfalls 2 to 7, 10 and 12. `.planning/research/ARCHITECTURE.md` sections 2.6 and 3.2.
- `/home/opencode/oolite-probes/phase-35/` (dev host, outside the repository): recordings and replay tools.

### Explosion precedent
- `.planning/phases/35-missile-flight-and-blast/35-EXPLOSION-MOCKUP.md`: **the approved look (D-06)**, its source and porting notes.
- `.planning/milestones/v2.5-phases/32-npc-escape-capsules-and-rescue/32-CONTEXT.md` D-06 to D-09a, and `32-EXPLOSION-MOCKUP.md` beside it: the procedure, the sprite list and shaders, "Fireball" and "Collapse".
- `src/render/bodies/collapse.ts`, `src/render/bodies/explosions.ts`; `FIDELITY.md` row "The escape capsule's explosion is the owner's Collapse"; `docs/PERFORMANCE.md` (80 draw calls).

### Oolite reference
- `/home/opencode/git/oolite/src/Core/Entities/ShipEntity.m`: 7599-7658 (blast), 9356-9466 (tracking), 10534-10691 (launch), 11418-11574 (a hit on a ship).
- `/home/opencode/git/oolite/src/Core/Entities/PlayerEntity.m:5599-5697` (a hit on the player).
- `/home/opencode/git/oolite/Resources/AIs/oolite-missileAI.js`, `/home/opencode/git/oolite/Resources/Scripts/oolite-priorityai.js`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `applySticks`, `applyAttitude`, `applyThrust`, `moveForward`, `stepShipDrift`: the replay against Oolite used the same steps.
- The priority engine (first wake, reconsider), `releaseDebris`, `creditedKiller`, `settleKill`, the victim order of `src/sim/combat/collide.ts`.
- `src/render/bodies/collapse.ts`: an instanced sprite mesh with the shader shapes a new design can use.

### Established Patterns
- `causeLine` in `src/ui/game-over.ts` switches over every damage kind with no default, so a new kind does not compile without its text.
- `playerDeathCause` (`src/sim/combat/death.ts`) names the culprit by spec key only; "own missile" needs a value of its own in the cause.
- A test-only hook folds out of the production bundle through a build-time define (`__WEGOLITE_FLIGHT_START__`).

### Integration Points
- `applyLedger` and `DamageKind` (`src/sim/combat/ledger.ts`), `resolveShots` (`src/sim/combat/step.ts`), `killShip` (`src/sim/world/kill.ts`), `stepWorld`, `canCollide` (`src/sim/world/entity.ts`).
- `src/app/session/event-router.ts` (explosions, game over), `src/app/npc-models.ts`, `src/app/hud-model.ts`.

</code_context>

<specifics>
## Specific Ideas

- The explosion must read as fire at once and must not be mistaken for the capsule's Collapse.
- Texts are for newcomers: say what happened, and that it was the player's own missile.

</specifics>

<deferred>
## Deferred Ideas

None came up in the discussion.

### Reviewed Todos (not folded)
Can wait, one line each:
- `2026-12-07-target-lost-on-destroyed-or-vanished-lock`: Phase 36.
- `2026-12-17-lt-bar-colours`: Phase 36.
- `2026-12-22-companion-run-docked-floor`: Phase 38, before the switch-on.
- `2026-12-01-ship-exhaust-plumes`: Phase 41.
- `2026-12-16-comms-from-a-ship-that-dies-this-tick`: Only with a change to the comms arm.
- `2026-12-16-repop-soak-contact-class`: When that soak is next run (Phase 38).
- `2026-12-19-player-explosion-burst-model`: Owner-approved look today.
- `2026-12-23-quirium-cascade-mine`: After v2.6.
- `2026-12-23-integrated-targeting-system`: Deferred (S6).
- `2026-12-23-energy-unit-and-shield-boosters`: Deferred (S1).
- `2026-11-17-ui-flight-hud-differences-from-oolite`: Own HUD task.
- `2026-12-19-population-shuttles-shuttle-tree`: Shuttles out of scope.
- `2026-12-21-cargo-pod-owner-during-and-after-a-tow`: With the next scooping change.
- `2026-12-05-side-laser-aim-term`: No side weapon.
- `2026-12-06-npc-player-alert-read-point`: Phase 36 touches the alert, not this phase.
- `2026-12-04-asteroids-mining-and-rock-hermits`: Other feature.
- `2026-11-26-npc-atlas-texture-memory`: Two small textures; no trigger.
- `2026-12-13-heat-and-damage-sparks`: Other effect.
- `2026-12-19-oolite-bloom`: Other effect.
- `2026-12-01-hyperspace-break-pattern-and-jump-rings`: Other effect.
- `2026-12-12-repopulation-robustness-followups`: Repopulation code unchanged.
- `2026-12-13-phase-26.1-review-followups`: Unrelated files.
- `2026-12-13-world-13-faithful-station-queue`: Deferred again.
- `2026-12-05-station-queue-congestion-deaths`: With WORLD-13.
- `2026-12-21-stand-in-dock-approach-from-behind`: With shuttles.
- `2026-12-22-capsule-landing-time-differs-from-oolite`: Capsules unchanged.
- `2026-12-09-station-salvager-with-scavengers`: Other feature.
- `2026-12-10-flown-docking-computer`: Other feature.
- `2026-12-11-repop-comparison-courier-destinations`: Traffic behaviour.
- `2026-12-11-repop-comparison-smuggler-behaviour`: Traffic behaviour.
- `2026-12-11-repop-comparison-station-freighter-draws`: Traffic behaviour.
- `2026-12-11-repop-comparison-teanrebi-pirates`: Traffic behaviour; look again after Phase 38.
- `2026-12-16-paused-frame-draws-the-previous-tick`: Frame loop unchanged.
- `2026-12-16-steps-after-failed-arrival`: Hyperspace unchanged.
- `2026-12-02-speed-up-the-unit-suite-long-pole`: Tooling.
- `2026-11-27-lint-type-assertions-and-source-text-tests`: Tooling.
- `2026-12-24-minimatch-11-0-10`: Dependency update.
- `2026-12-13-move-to-typescript-7`: Tooling.
- `2026-11-25-move-to-node-26-lts`: Tooling.
- `2026-11-25-osv-scanner-with-container-releases`: Tooling.
- `2026-11-21-planet-noise-polar-cap-one-off-ci-failure`: Watch only.
- `2026-12-01-scene-colour-capture-placement`: Test data, unrelated.
- `2026-11-17-phase-16-review-info-items`: No action due.
- `2026-11-20-divergence-e126-compass-cycle`: Compass.
- `2026-11-20-divergence-e138-player-drift-edges`: Player drift unchanged.
- `2026-11-21-damaged-equipment-in-use`: Equipment, Phase 37 may trip it.
- `2026-11-21-hull-wear-renovation-and-fuel-price`: Economy.
- `2026-11-22-home-screen-damaged-equipment-and-repair`: UI.
- `2026-11-18-outfitting-bargain-tech-days`: Economy.
- `2026-11-11-cargo-purchase-cost-basis-tracking`: UI.
- `2026-11-11-terminal-color-palette-setting`: UI.
- `2026-11-24-credits-glyph-legibility`: UI.
- `2026-11-27-hud-message-texts-and-localisation`: UI.
- `2026-12-01-comm-log-window`: UI.
- `2026-12-04-system-threat-level-on-data-screen`: UI.
- `2026-12-08-market-row-without-stock-is-not-selectable`: UI.
- `2026-11-29-entity-shadows`: Render, unrelated.
- `2026-11-30-title-screen-ship-visible`: Render, unrelated.
- `2026-12-01-hdr-canvas-backbuffer`: Render, unrelated.
- `2026-12-01-oolite-sky-star-sprites`: Render, unrelated.
- `2026-12-01-planet-sunlit-relief-normal-map`: Render, unrelated.
- `2026-12-09-light-mask-oolite-particle-blur`: Render, unrelated.
- `2026-12-13-atmosphere-sky-tint-and-fog`: Render, unrelated.
- `2026-12-18-low-altitude-speed-cue`: Render, unrelated.

</deferred>

---

*Phase: 35-missile-flight-and-blast*
*Context gathered: 2026-12-24*
