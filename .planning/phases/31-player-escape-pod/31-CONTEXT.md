# Phase 31: Player Escape Pod - Context

**Gathered:** 2026-12-18
**Status:** Ready for planning (top-up research done, appended to 31-RESEARCH.md)

<domain>
## Phase Boundary

The player can survive the loss of the ship as in Oolite: buy an Escape Pod at F3, eject in flight with a double Escape press, ride the pod for Oolite's 10 s while the abandoned ship drifts away, see it explode, and wake up docked at the main station with the ship, the equipment (damaged items still damaged), the credits and the fuel, but without the cargo in the hold, the pod or the criminal record, and with the clock advanced by Oolite's rule. No insurance money and no new ship (S6). The pod is not a death.

Requirements: DEATH-02, DEATH-09, FOUND-22.

Out of scope (REQUIREMENTS.md): the "Life Support Failure!" game over (a tripwire only), scripted rescue-time overrides, the trumble reset, the player's role-memory loss; NPC capsules, hulks and crews (Phase 32).

</domain>

<decisions>
## Implementation Decisions

### The abandoned ship (owner, 2026-12-18)
- **D-01:** The abandoned ship's explosion is **visible**. On the tick where Oolite's timer ends (`shot_time > 10.0`, the 1,201st ride tick) the doppelganger explodes in front of the pod, and the rescue docking happens only **when the explosion has faded**. The ride is therefore 10 s plus the length of the explosion effect. The pod stays in its escape state during that tail: no damage, HUD hidden, no controls except pause (D-03).
  - Divergence: in Oolite the explosion happens in the same frame as `enterDock:`, and `breakPatternHide` (`Universe.m:3514-3518`) hides the whole scene while docking, so the player never sees it. Wegolite has no docking tunnel, and the owner wants the loss of the ship shown. It needs a FIDELITY row and the reviewer models' agreement in plan or code review.
  - The explosion is not a kill: nobody is credited, no kill or legal message, no bounty, no loot. Oolite's `becomeExplosion` also throws 0-4 wrecks and 0-2 alloy plates and pushes nearby ships; all of it is hidden in Oolite, and the recommended path (`killShip` with no debris context, top-up research) drops it. The D-01 FIDELITY row says so.
  - The tail length is a fixed number of ticks derived from the explosion effect's lifetime and pinned by a test, so the rescue tick stays deterministic and independent of the frame rate. The top-up research gives 180 ticks (the 1.5 s default ship explosion cloud): explosion on the 1,201st ride tick, rescue on the 1,381st.
  - Counting (erratum 2026-12-18, plan review round 1, finding #3): the plans count from the eject tick E, the `stepSim` tick that runs the eject command, and compare the start-of-tick forward shot timer with `>=`: the explosion on tick E+1200, the rescue on tick E+1380. With E as ride tick 1, those are the 1,201st and the 1,381st ride ticks above. This matches Oolite, whose eject frame already runs `doBookkeeping` and adds one frame to `forward_shot_time` before the `shot_time > 10.0` test (`PlayerEntity.m:2488-2491`, `:2678`).
- **D-02:** With traffic off (the browser-test bundle has no NPC catalogue, so no `cobra3-player` record) the eject works without a doppelganger, as Oolite's own nil-safe branch (`if (doppelganger)`). Browser specs that check the doppelganger or its explosion use `?test=1&traffic=1`. No model prefetch for the traffic-off case.

### The ride (owner, 2026-12-18)
- **D-03:** **Pause is allowed** during the ride and the explosion tail, and so is the existing pause on a hidden tab. Both simply wait. In Oolite the ride cannot be paused (`pollFlightControls` is not polled in `STATUS_ESCAPE_SEQUENCE`). FIDELITY row. No other control works in the pod.
- **D-04:** As in Oolite: the HUD (gauges, scanner, crosshairs) is hidden; message lines are still drawn; "Escape sequence active." shows for 4.5 s at the eject (`descriptions.plist:538`); the view is forward, so the player watches the ship drift away ahead.
- **D-05:** NPC beams **pass through** the pod: during the ride the player is not a shot target. No damage, no collision, no cabin heat. In Oolite a beam stops at the pod and does nothing. FIDELITY row ("the difference is a beam that goes on past a pod for at most a few seconds").
  - Erratum 2026-12-18 (plan review round 1, findings #1 and #2): the sentence "In Oolite a beam stops at the pod" is wrong. In the escape sequence the player's `canCollide` is NO (`PlayerEntity.m:2241-2255`); Oolite's beam loop takes only entities that can collide (`Universe.m:5576-5578`) and its collision regions skip them (`Universe.m:6726-6730`). So in Oolite the beam already passes through the pod, and no NPC gets a proximity alert from it. The decided behaviour is unchanged and is faithful: the FIDELITY row records it as `faithful`, not as a divergence, and the pod's proximity body gets `canCollide: false` (plan 31-04). No owner question was needed: the behaviour the owner chose is Oolite's.

### Rescue and the station (owner, 2026-12-18)
- **D-06:** The rescue clock jump is applied **whole on the rescue tick**, so the new date is right from the first docked tick (the station screen shows no date; F2 and the next flight's HUD do). The draw itself follows Oolite's order (at the eject, before the doppelganger's roll, from the stateless purpose `"rescue"`). In Oolite the jump runs gradually (`PlayerEntity.m:3110-3134`: 32 h per second above one day, then 2 h per second), mostly done within the ride, and the rest finishes on the station screen. Instant jumps have a precedent: the docking computer's 1,200 s. FIDELITY row, or an extension of the existing instant-jump row.
- **D-07:** **One newcomer line** after the rescue, on the station screen, for example "Rescued after N days. Cargo and escape pod lost." Oolite shows nothing. Exact words are settled in the plan and checked by the reviewers. Newcomer-text rule, FIDELITY row.
- **D-08:** Gold, platinum and gem-stones in the safe **survive**, as in Oolite: only the cargo pods in the hold (`combat.hold`) are lost; the manifest's safe amounts stay (`cargo.ts:175-190`, Oolite `PlayerEntity.m:299-357`). The DEATH-02 wording "cargo is lost" is to be read and written as "the cargo in the hold is lost" (REQUIREMENTS.md amended in the plan that implements it).

### The key and the purchase (owner, 2026-12-18)
- **D-09:** A double Escape **without a working pod prints a line**, on the double press only (a single Escape stays silent): "No escape pod fitted." without a pod, "Escape pod damaged." with a damaged one. Exact words are checked by the reviewers. Oolite does not even arm the key without a pod and prints nothing. FIDELITY row for the newcomer text. Consequence: the input layer detects the double press whatever the equipment, and the sim's refusal carries a reason that the app turns into the line. Every other refusal (docked, dead, launching, paused, on a screen) stays silent.
- **D-10:** The double press itself is Oolite's: two presses within 0.20 s of wall-clock time (`KEY_REPEAT_INTERVAL`), counted only on a flight view, never while paused, never on F5–F8 or any screen, never while launching. A held key does not repeat into a second press. A late second press only disarms, and a third press arms again. An Escape that closes a screen never counts as the first press. No extra confirmation.

### Settled before this discussion (recorded so nobody reopens them)
- **D-11:** The pod is not a death: no `killPlayer`, no game-over flow. There is no insurance payout and no new ship (S6). The PROJECT.md Active line "continue on insurance" is reworded to the faithful behaviour in this phase (ROADMAP).
- **D-12:** The escape state is never saved (`snapshotOrRefusal` refuses every mode but docked). The rescue arrives through one shared docked-entry helper used by the manual, computer and rescue docking, never through a second `mode = "docked"` setter. The ordinary docked path autosaves (FIDELITY row "Autosave on docking", amended to name the rescue).
- **D-13:** New draws come only from the stateless purpose `"rescue"`, never from `"eject"`. No new hashed field and no snapshot version bump (FOUND-21); the ride timer is Oolite's forward shot timer, `combat.shotTicks.fore`. `hull-wear-tripwire` stays green with no edits (the doppelganger copies no trade-in factor), and no step name contains the token "autopilot".

### Process steps and multi-rule decisions
- **D-14 [informational]:** A top-up research before planning, on what this discussion opened or the research left as assumptions:
  - D-01: what the doppelganger's explosion is in Wegolite (which explosion effect a `cobra3-player` hull draws, its lifetime in ticks, whether it leaves debris or wreckage, and whether Oolite's `becomeExplosion` on the doppelganger spawns any); how the explosion is triggered without a kill credit or a kill message; what happens when the doppelganger was already destroyed or despawned before 10 s (Oolite calls `becomeExplosion` on whatever `foundTarget` still is); whether the tail also applies when there is no doppelganger;
  - D-09: the shape of the refusal (event and reason) and where the two lines print;
  - D-10: whether an Escape that leaves browser fullscreen or pointer lock reaches the page at all;
  - D-07: where on the station screen the rescue line shows and that the station clock text formats a jump of several days (research A4);
  - research assumptions A1-A6 (`31-RESEARCH.md`, Assumptions Log).
- **D-15 [informational]:** Gates as in the ROADMAP and the research: sim plans `test`, `lint`, `typecheck`; input, F3, HUD and the save guards `verify`; `verify-full` on the remote at the phase gate, automatically; `npm run test:oolite-src` at the close. The 20-seed and collisions acceptance runs are repeated by hand on the remote after the plans that change world or combat code, and the traffic run after any change under `src/sim/world/**` or `src/sim/npc/**`. Each result goes in the plan's SUMMARY. Thresholds and detectors are frozen.
- **D-16 [informational]:** Re-pins follow the standing approval for v2.5: the cause is measured and Node equals the browser. Test and golden questions go to the model consensus, not to the owner.

### Claude's Discretion
- The pod's F3 position: right after Fuel Scoops, Oolite's order; price 1,000 Cr and tech level 6 from the compiled data.
- Eject is refused while launching (Oolite polls it only in flight and in the countdown). The refusal is silent.
- Closing the tab during the ride: the existing leave prompt, as in flight. A reload returns to the last docked save.
- The player's body radius during the ride for NPC range and avoidance reads: the capsule's, as a pinned numeric constant (research Q9; mind `capsule-explosion-tripwire`).
- "Fuel scoop active." in the pod: it follows Phase 30 D-02 (shown only while fuel flows), and no fuel flows in the pod (`flightSpeed` 0), so it never shows. Record it in the FIDELITY row if it differs from Oolite's one-second line.
- The rescue timing when there is no doppelganger to explode (D-01/D-02): either the same tail or none. Recommended: the same fixed tail, so the rescue tick does not depend on the world.
- File names, the plan split and order, inside the decisions above (the research's tracer-first breakdown is a starting point).

### Folded Todos
- `2026-12-13-unused-save-controller-economy-probe-dep.md` (must): FOUND-22, named by the ROADMAP; remove `SaveControllerDeps.syncEconomyProbe`, its producer and the test doubles; do not touch the same-named members of the other deps (research Finding 12).
- `2026-12-16-laser-shot-survives-docking.md` (must): its condition, "take it with the next plan that edits the `docked` arm", fires, because the rescue changes the router's `docked` arm (D-07). The case also gets likelier: beams passing the pod (D-05) may still be live on the rescue tick. Give the laser layer `clear()` beside `explosions.clear()` and add a dock-and-relaunch test.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md`, Phase 31 (goal, five success criteria, scope note, gate, pitfalls) and the v2.5 ordering rules (S4, S6, "Recorded decisions this milestone changes").
- `.planning/REQUIREMENTS.md`: DEATH-02, DEATH-09, FOUND-22, and the Out of Scope list.
- `.planning/PROJECT.md`: Key Decisions (fidelity rule; standing re-pin approval for v2.5; world snapshot version 6) and the Active line about insurance (reworded by D-11).

### Research
- `.planning/phases/31-player-escape-pod/31-RESEARCH.md`: the Oolite sequence (Findings 1-5), the Wegolite seams (Findings 6-12), the tripwires that fire (Finding 13), patterns 1-6, pitfalls, assumptions A1-A6, and open questions Q1-Q14 (answered here: Q1 by D-01, Q2 by D-03, Q4 by D-04, Q5 by D-07, Q6 by D-08, Q8 by D-06, Q10 by D-05, Q11 by D-09, Q13 by D-02; Q3, Q7, Q9, Q12 and Q14 under Claude's Discretion).
- `.planning/research/PITFALLS.md`: pitfalls 10, 14, 15, 16, 17, 24, 25.
- `.planning/research/FEATURES.md`: its claim that eject works with an in-flight screen open is wrong (research Finding 5); correct it or annotate it in the close plan.
- `.planning/phases/30-cabin-heat-heat-shielding-and-sun-skimming/30-CONTEXT.md`: D-02 (the skim text while fuel flows).

### Fidelity rows touched
- `FIDELITY.md`: the HUD-hidden wording (around line 162), the instant clock jumps, "Autosave on docking (SAVE-R2, Phase 26.1)" (around line 396); new rows for D-01, D-03, D-05, D-06, D-07, D-09.

### Oolite reference (read behaviour from the checkout)
- `/home/opencode/git/oolite/src/Core/Entities/PlayerEntity.m:5785-5926` (`createDoppelganger`, `launchEscapeCapsule`), `:2678-2736` (the end of the ride), `:3110-3134` (`updateClocks`), `:2241-2255`, `:5607-5610`, `:6258-6390` (`enterDock:`, `docked`), `:299-357` (the safe).
- `/home/opencode/git/oolite/src/Core/Entities/PlayerEntityControls.m:648-692, 1099-1110, 1434-1463` (when and how the key is read).
- `/home/opencode/git/oolite/src/Core/Universe.m:2860-2925, 3511-3518` (the docking break pattern hides the scene), `:4718-4737` (no HUD in the escape sequence).
- `/home/opencode/git/oolite/Resources/Config/descriptions.plist:538, 1990`; `equipment.plist:43-59`.

</canonical_refs>

<code_context>
## Existing Code Insights

The full list with line numbers is in `31-RESEARCH.md` (Findings 6-13). What the decisions above add:

### Reusable Assets
- The explosion layer and its `clear()` on `docked` (Phase 29), in `src/render/bodies/explosions.ts` and the `docked` arm of `createWorldLifecycleFlow` in `src/app/session/event-router.ts`: the model for the laser layer's `clear()` (folded todo) and the place where the doppelganger's explosion is drawn (D-01).
- `dockFineDraw` (`src/sim/law/dock-check.ts:85-98`): the stateless draw pattern for `"rescue"`.
- `heatInsulationFor` (`src/sim/player/outfitting.ts:186-200`): the pattern for `providesEscapePod`, which must tell "none" from "damaged" for D-09.
- The router's `docked` arm, which already sets `lastDockClockDelta` and prints the computer-only line: the place for the rescue line (D-07).

### Established Patterns
- The sim carries keys and facts, never text. The app turns the refusal reason (D-09) and the rescue facts (D-07) into lines.
- `src/sim/` is pure, deterministic and total on malformed input. Every new sim function has a fast-check property. Bounds live in `src/sim/world/limits.ts`.
- Positive mode comparisons only for the new branches (research anti-patterns).

### Integration Points
- `src/input/` (the double-press tracker), `src/sim/flight/step.ts` and `src/sim/sim.ts` (the `escapePod` branch and the world-step gate), `src/sim/dock/` (the shared docked-entry helper), `src/sim/combat/{step,ledger}.ts` (timer, no damage, no shot target), `src/sim/world/` (doppelganger spawn, unbraked drift, explosion), `src/app/session/{event-router,render-driver,save-controller}.ts`, `src/app/leave-guard.ts`, `src/sim/player/outfitting.ts` (F3 list).

</code_context>

<specifics>
## Specific Ideas

- The owner wants the loss of the ship to be seen: the abandoned ship drifts ahead for 10 s and then blows up in view before the station screen.
- A newcomer must not be left guessing. A double Escape that does nothing says why (D-09), and the station screen after the rescue says what happened (D-07).

</specifics>

<deferred>
## Deferred Ideas

None came up in the discussion: it stayed within the phase.

### Reviewed Todos (not folded)
All 64 pending todos were read (2026-12-18). Both folded todos are listed above. Every other todo can wait: it is unrelated to the escape pod or needs its own decision. The ones closest to this phase, and why each waits:
- `2026-11-21-damaged-equipment-in-use.md`: its guard fires only on an "autopilot", `EQ_GAL_DRIVE` or ANA consumer; the pod avoids the token (D-13).
- `2026-12-13-capsule-explosion-type.md`: resolves in Phase 32. The player's pod is never drawn or exploded, and the doppelganger is the Cobra hull, not the capsule. Its guard must stay green (radius as a numeric constant).
- `2026-12-16-explosion-fragment-sprites.md`: about the five wreck models. The doppelganger explosion (D-01) uses the ordinary ship explosion. Take it with wreck or effect work.
- `2026-12-16-comms-from-a-ship-that-dies-this-tick.md`: the phase does not edit the comms arm or the `commsMessage` event.
- `2026-12-16-paused-frame-draws-the-previous-tick.md`: D-03 changes the pause gate, not the frame loop or the pause screen.
- `2026-12-13-phase-26.1-review-followups.md`: FOUND-22 removes a dep member, not the tab ownership or the seam start sequence.
- `2026-12-12-repopulation-robustness-followups.md`, `2026-12-11-wrecks-never-spawn-in-busy-systems.md`: the doppelganger spawns in the world but not through `src/sim/world/population/`. The wreck gate needs its own measurement.
- `2026-12-10-flown-docking-computer.md`, `2026-11-22-home-screen-damaged-equipment-and-repair.md`, `2026-11-18-outfitting-bargain-tech-days.md`, `2026-11-17-ui-flight-hud-differences-from-oolite.md`, `2026-11-27-hud-message-texts-and-localisation.md`, `2026-12-01-comm-log-window.md`: their own features or owner decisions; this phase only adds lines to the existing message paths.
- `2026-11-16-phase-14-review-followups.md`: its standing rule (acceptance reruns) is already part of D-15.

</deferred>

---

*Phase: 31-player-escape-pod*
*Context gathered: 2026-12-18*
