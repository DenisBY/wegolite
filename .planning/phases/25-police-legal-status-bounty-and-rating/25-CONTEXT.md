# Phase 25: Police, Legal Status, Bounty and Rating - Context

**Gathered:** 2026-12-08
**Status:** Ready for planning

<domain>
## Phase Boundary

The law works by Oolite's rules. The phase delivers:

- the player's legal status as Oolite's bit-flag score, written by offences that police or the main station see, shown
  on F5 and halved on each hyperspace arrival;
- flying police and light bounty hunters (their priority-AI trees, held to traces recorded from Oolite's scripts), with
  the police Vipers' flashers (folded todo);
- the main station's responder: alert level, offender marks, and police launches in both of Oolite's cases (D-01);
- the bounty paid at the kill, the kill tally and the combat rating on F5;
- the fine on docking, the docking computer's refusals (fugitive, and red alert by D-08), and the contraband penalties
  (LAW-07) with a launch confirmation (D-07).

The goal, the success criteria, the requirements (AI-05, AI-04, LAW-01, LAW-02, LAW-03, LAW-04, LAW-08, LAW-07), the
first plan (kill credit, D11) and the last plan (LAW-07) are fixed in `.planning/ROADMAP.md` (Phase 25). D-01 below
widens its scope note on defence ships. Out of scope: escape capsules and their rewards (AI-10, LAW-05), dynamic player
roles (LAW-09), missiles and ECM, medium and heavy hunters, the rest of `oolite-stationAI.js` (AI-14), repopulation and
the station's patrol replacement (Phase 26, D-02).

</domain>

<decisions>
## Implementation Decisions

"D-NN" is a decision of this phase. "D1" to "D13" are the owner's milestone decisions of 2026-11-25 (ROADMAP.md,
REQUIREMENTS.md "Scope decisions").

### Inherited (binding, not re-decided)
- Fidelity rule: Oolite's behaviour, data and text are the default; every divergence needs a FIDELITY row.
- D1: the bounty is paid at the kill. Docking pays only fines.
- D2: the main station stays a static with one hashed `World.station` record. D-01 below amends its "no defence ships".
- D3 and Phase 23 D-04: launches go through the `launchFromStation` stand-in.
- D8: the player's role is static (`player-unknown`), so there is no forgiveness by friendly role.
- D9: light bounty hunters only.
- D11: symmetric kill credit, settled in the first plan. The player is paid only if alive.
- Save v6 already holds `legalStatus` and `kills` (Phase 24). New hashed world state is a widen-only, pristine-omit
  amendment inside snapshot v5 (Phase 23 D-08).
- The F5 component is shared by the docked and the in-flight screen (Phase 24 D-07b): one change shows in both.

### The main station's response
- **D-01: The station launches police in both of Oolite's cases** (owner, 2026-12-08; amends D2). (1) The main station
  is hit: `launchPolice` (`StationEntity.m:1311-1364`), up to 4 ships in a call while fewer than 8 (`max_police`
  default) are out. (2) An offence or a distress call near the station: the station AI's fight and distress entries
  call `launchDefenseShip` (`StationEntity.m:1367-1440`; `oolite-priorityai.js:3795-3818`, `:3909-3943`), one ship at a
  time while fewer than 3 (`max_defense_ships` default) are out. Both share the `defenders_launched` counter. At a main
  station both launch the same police hulls (`police` or `interceptor`, by tech level), and both fly
  `oolite-defenseShipAI.js`: fight near the station, then return and dock. The roadmap's "no station defence ships" no
  longer holds for the main station; the first plan that touches the station updates the D2 row, the Phase 25 scope note
  and AI-14's text. — **Reversibility:** reversible — dropping case (2) removes one launch call and its station entries.
- **D-02: The station's patrol replacement waits for Phase 26** (owner, 2026-12-08). Oolite's station launches a new
  patrol when its group has none, reconsidered every 60 s (`behaviourStationLaunchPatrol`, `:3851-3878`; `launchPatrol`,
  `StationEntity.m:1664-1712`). Phase 26 sets the traffic limits from measured data, so it goes there. Until then a
  killed patrol does not come back. Todo: `2026-12-08-station-patrol-replacement.md`. The cut needs a FIDELITY row.

### How the player learns the legal status
- **D-03: A HUD line on a status change, a recorded divergence** (owner, 2026-12-08). When the word changes (Clean,
  Offender, Fugitive), in either direction, the flight HUD shows it once: "Legal status: Offender". Oolite has only the
  police comms and F5. The police comms stay as in Oolite. A change made while docked or at launch (contraband) shows
  after the launch; a change on arrival (the halving) shows after the arrival. FIDELITY row: a newcomer must be able to
  tell why police attack.
- **D-04: F5 shows the word and the number, a recorded divergence** (owner, 2026-12-08). "Offender (7)", in the manner
  of Oolite's rating row with its kill count; "Clean" has no number. Oolite shows the word alone
  (`OODisplayStringFromLegalStatus`, thresholds 1 and 51). The Rating row stays Oolite's.

### The fine on docking
- **D-05: The fine is reported in a block on the docked Home screen** (owner, 2026-12-08). Oolite opens a separate
  docking report; Wegolite shows a noticeable block at the top of Home, with Oolite's text (`fined-@-credits`, one of
  three), until the player launches. No new screen. FIDELITY row for the presentation.
- **D-06: The fine itself is Oolite's, with one added sentence when the money is short** (owner, 2026-12-08). Only a
  player marked for fines pays, and only at the main station (`PlayerEntity.m:6363-6369`). `getFined`
  (`PlayerEntity.m:10450-10474`): 50 credits per point, or 100 where the government is below 2 or above 5; 24 hours
  pass. If the fine exceeds the credits, Oolite takes everything, lowers the status by
  `(int)(legalStatus * credits / fine)`, and still prints the full fine. Wegolite keeps that arithmetic and adds a
  sentence such as "You could pay only 100 ₢. Your legal status is still Offender." FIDELITY row for the added text.

### Contraband and the docking computer
- **D-07: A launch that would raise the legal status through contraband asks first, a recorded divergence** (owner,
  2026-12-08; the owner chose the guard over the recommended "no question"). The first launch press shows a warning with
  the restricted cargo and the status it would lead to, for example "Offender (10)"; the second press launches. It asks
  only when the number would rise, `(legalStatus | penalty) > legalStatus`, because `markAsOffender` ORs the penalty in
  (`PlayerEntity.m:6024-6032`). If the number would not change, the launch goes at once. Oolite never asks. The penalty
  is Oolite's (`legalStatusOfManifest`, `StationEntity.m:150-165`): slaves 1, firearms 1 and narcotics 2 per unit on
  export; every import legality in the vendored data is 0, so the docking check is ported but adds nothing today.
- **D-08: The docking computer refuses at red alert, as in Oolite** (owner, 2026-12-08). `handleAutopilotOn:` aborts fast
  docking at `ALERT_CONDITION_RED` before any other check of its own (`PlayerEntityControls.m:4653-4664`).
  `dockWithComputer` (`src/sim/dock/computer.ts`) has no such check today, and no FIDELITY row was found for the gap.
  Manual docking is unaffected. Oolite's text is "Red Alert! Cannot engage autopilot."; by the owner's naming rule of
  2026-11-27 the device is "docking computer", so the planner words it that way with a FIDELITY row.
- The fugitive refusal is Oolite's: status above 50 at the main station, "Station refuses to issue docking
  instructions." (`autopilot-denied`, `PlayerEntityControls.m:4707-4711`). An accepted fast docking with a status above 0
  also rolls the chance to be marked for fines (`:4725-4735`). Wegolite has no docking clearance request and no slow
  autopilot, and this phase adds neither: Shift+C is the only place that can refuse.

### Claude's Discretion
Everything not decided above follows Oolite: rewards, rating thresholds, "Right On, Commander!" every 256 kills, police
and hunter behaviour, comms texts. Technical questions go to research, then to the standing model consensus where
disputed; the owner gets only plain-language behaviour or fidelity questions. For research to settle:
- Whether the first hit on a calm station launches anything through `launchPolice`. It reads `primaryTarget`, while
  `takeEnergyDamage:` sets only the found target before the call (`StationEntity.m:1130-1143`, `ShipEntity.m:8549`).
  Read or measure it; do not assume "4 ships at the first hit".
- How the station's few decisions (validate the target, fight, distress, reduce the alert) run on the static's record
  without becoming an entity or a full AI, and whether `StationRecord` needs a widen-only field (target, distress,
  wake time).
- Where the player's "marked for fines" flag lives. `Entity.markedForFines` exists for NPCs; `PlayerCombatState` was
  not seen to have one. Oolite clears the flag at a jump (`PlayerEntity.m:6980`). Save v6 has no field for it, so say what
  a Load does.
- The offence broadcast before the energy test, so a one-volley kill of a clean ship still counts (pitfall C6), and
  which effects are immediate rather than queued.
- The `bounty & 7 != 7` precedence as Oolite evaluates it (criterion 1), with its FIDELITY row.
- HUD message priority in a fight (M9): the bounty line, the D-03 line and the police comms together.
- The state and reset of the D-07 confirmation (preferably app layer, neither hashed nor saved, as for the jettison
  guard of Phase 24 D-04), and the exact wording of the D-03, D-06 and D-07 texts.
- The draw-call re-measure with police and their flashers in the fight. If the budget fails, the tripwire of
  `2026-11-26-npc-variant-family-instancing.md` decides (plan 21-18 before any budget raise).

### Folded Todos
Must include:
- `2026-11-18-mutual-kill-credit-symmetry.md`: the first plan (D11; tripwire `kill-credit-consumers`).
- `2026-11-25-cargo-legality-penalties.md`: the last plan (LAW-07, D-07).
- `2026-12-02-station-threat-assessment.md` (`resolves_phase: 25`): the station and the buoys get their assessment with
  the station's hull facts.
- `2026-12-06-group-leader-role-parameter.md` (`resolves_phase: 25`): the police script sets `oolite_leaderRole`;
  tripwire `tests/guards/leader-role-tripwire.test.ts` fires on the first new tree.
- `2026-12-02-ai-ship-status-launching-and-exiting.md` (`resolves_phase: 25`): its tripwire fires on the first
  production caller of `launchFromStation`, which is D-01.
- `2026-12-02-player-launch-and-dock-block-npc-launches.md` (`resolves_phase: 25`): the same trigger.
- `2026-11-17-phase-16-review-info-items.md`, item IN-04 only: its trigger is the next edit of `src/sim/world/kill.ts`,
  which the kill-credit plan makes. The header's layering reason is stale (`kill.ts` imports `debris.ts`, which imports
  combat geometry); correct the comment. The other items stay pending, so the todo does not move to completed.

Worth including, approved by the owner on 2026-12-08:
- `2026-11-29-police-viper-flashers.md`: eight lights on each police Viper hull, switched by the police tree's
  `configurationLightsOn` and `configurationLightsOff`; closes FIDELITY E-225 and replaces its tripwire. Its tests must
  not read the `flashers` records of `tests/fixtures/oolite-reference/scene-colour.json`: they are misplaced, and
  `tests/guards/scene-colour-capture-tripwire.test.ts` fails on it (`2026-12-01-scene-colour-capture-placement.md`).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` (Phase 25, and the D1-D13 table) — goal, criteria, first and last plan, implied work, pitfalls.
- `.planning/REQUIREMENTS.md` — AI-04, AI-05, LAW-01 to LAW-04, LAW-07, LAW-08, QUAL-12 (standing gate), AI-13 (staged).
- `.planning/PROJECT.md` Key Decisions — "Kill notifications and events", "NPC launch stand-in", "World group bound 256",
  "Police Viper flashers deferred", "Priority AI recorded cuts".
- `.planning/research/PITFALLS.md` — C6, C7, C8, M4, M9, m1, m2, m3, m5.
- `.planning/research/ARCHITECTURE.md` — `PlayerStanding`, the offence flow and the kill flow (sections 6.3 and 6.4).

### Prior phase context
- `.planning/phases/23-priority-ai-traders-and-pirates/23-CONTEXT.md` — D-01, D-04, D-08, D-09, D-16 to D-18, D-21 to D-24.
- `.planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-CONTEXT.md` — D-26, D-27 (acceptance runs), D-29.
- `.planning/phases/24-loot-scooping-and-jettison/24-CONTEXT.md` — D-02 (save v6), D-04 (confirmation), D-07, D-07b (F5).

### Fidelity, todos and tripwires
- `FIDELITY.md` — E-190 (Restricted column), E-225 (flashers), and the rows on hit reactions, the mutual kill, the NPC
  launch, the station's threat assessment, the pilot term, the station patrol's group and the patrol report-in.
- The eight files of the folded todos in `.planning/todos/pending/`: seven that this phase closes, and
  `2026-11-17-phase-16-review-info-items.md` for its IN-04. Also `2026-12-08-station-patrol-replacement.md` (Phase 26).
- `tests/guards/kill-credit-consumers.test.ts`, `leader-role-tripwire.test.ts`, `npc-flashers-tripwire.test.ts`,
  `comms-killed-template.test.ts`, `ai-reachability.test.ts`, `damaged-equipment-in-use.test.ts` (it matches the word
  `autopilot` in code), all in `tests/guards/`.

### Oolite source (read from `/home/opencode/git/oolite`, data from `third_party/oolite/`)
- `Resources/AIs/oolite-policeAI.js`, `oolite-bountyHunterAI.js` (role `hunter`), `oolite-defenseShipAI.js`,
  `oolite-stationAI.js`. `autoAImap.plist` gives `oolite-bountyHunterLeaderAI.js` only to the medium and heavy hunters,
  which are out of scope (D9).
- `Resources/Scripts/oolite-priorityai.js` — fine threshold (841), friendly fire (988), offender scans (2189-2221),
  fining (3146), station behaviours (3795-3943), lights (4835), station configurations (4860-4878), offence handlers
  (5123, 5997), being attacked (5330, 5819), distress (5973).
- `src/Core/Entities/PlayerEntity.m` — `setBounty`, `markAsOffender`, `collectBountyFor` (5982-6094), `docked`
  (6296-6390), `leaveDock` (6392-), the halving (6887), `being_fined` cleared (6980), `getFined` (10450).
- `src/Core/Entities/ShipEntity.m` — damage (11418-11590), `markAsOffender` (11827), `AuthorityPredicate` and
  `broadcastHitByLaserFrom:` (12261-12304), `markForFines` (12434), scanner colours (5592-).
- `src/Core/Entities/StationEntity.m` — manifest legality (150), docking refusal (412), damage (1115), launches (1311-1440).
- `src/Core/Entities/PlayerEntityControls.m` (4653-4755), `src/Core/OOConstToString.m` (373-420).
- `Resources/Config/descriptions.plist` — `bounty-awarded` (489), the docking computer texts (493-501), police comms
  (632-665), the fine texts (731); `Resources/Config/trade-goods.plist`.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/sim/combat/state.ts`: `PlayerStanding { legalStatus, kills }`, hashed and saved, with no production writer yet.
- `src/sim/world/world.ts`: `StationRecord` (alert, launched, marks, `launchBlockedUntil`), at rest until this phase.
- `src/sim/world/departure.ts`: `launchFromStation`, with no production caller yet.
- `src/sim/world/entity.ts`: NPC bounty and `markedForFines`; `src/sim/world/population/police.ts` places the police.
- `src/sim/ai/priority/`: the ported engine, conditions, handlers and templates. `fineThreshold`, `shipInRoleCategory`
  and `standard_offenceCommittedNearby` already have entries.
- `src/sim/events.ts`: `legalStatusChanged` is reserved and unused; `DockDeniedReason` has `notInstalled` and
  `outsideAegis` today.
- `src/ui/station-model.ts`: `buildStatusModel` (Legal Status and Rating are hard-wired to the first label),
  `formatRating`, `buildHomeModel`, `LEGALITY_TITLES`.
- `src/render/bodies/flashers.ts`: `createFlasherBatch`, used by the stations.

### Established Patterns
- The sim owns the standing; the app owns credits and turns sim events into profile changes and texts.
- Every ported tree is replayed against traces recorded from Oolite's own JavaScript, and the reachability manifest
  names each behaviour as ported or cut.
- Deferred work gets a todo plus a tripwire on its first consumer.
- After any plan touching `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`, the frozen 20-seed run is rerun by
  hand on the remote machine (AGENTS.md also names when the collisions-on variant is due).

### Integration Points
- The damage ledger and the kill path (`src/sim/combat/ledger.ts`, `src/sim/combat/step.ts`, `src/sim/world/kill.ts`).
- `src/sim/dock/computer.ts`, called from `src/sim/flight/step.ts`, and the `dockDenied` texts in
  `src/app/session/event-router.ts`.
- The docking and launch flow in `src/app/session/station-controller.ts`, and the arrival in
  `src/app/session/hyperspace-controller.ts`.

</code_context>

<specifics>
## Specific Ideas

- HUD: "Legal status: Offender". F5: "Offender (7)". Short money: "You could pay only 100 ₢. Your legal status is still
  Offender." These are the examples the owner saw; the final wording may be polished.
- Example for tests: one seen shot at a clean ship gives 7 points, so the fine is 350 credits, or 700 where the
  government is below 2 or above 5.

</specifics>

<deferred>
## Deferred Ideas

- The station's patrol replacement: Phase 26 (D-02).

### Reviewed Todos (not folded)
The 54 pending todos were sorted on 2026-12-08 and each was read in full.
Must include and worth including: see Folded Todos. Can wait, one line each:
- `2026-11-10-add-planet-and-sun-collision.md`: flight collisions, unrelated to the law.
- `2026-11-11-cargo-purchase-cost-basis-tracking.md`: economy display, its own task by the owner's choice.
- `2026-11-11-terminal-color-palette-setting.md`: a UI setting, unrelated.
- `2026-11-14-measure-oolite-reference-in-docker.md`: its remaining captures are Phase 26's; research may use the container.
- `2026-11-16-ci-e2e-timeout-margins.md`: Phase 26 applies it to the milestone's new specs.
- `2026-11-16-phase-14-review-followups.md`: needs the owner's detector trailer; Phase 26.
- `2026-11-17-phase-16-review-info-items.md`: IN-04 is folded (above); the rest waits for its own trigger.
- `2026-11-17-ui-flight-hud-differences-from-oolite.md`: its own HUD scope; this phase only adds messages.
- `2026-11-18-outfitting-bargain-tech-days.md`: F3 stock rule, unrelated.
- `2026-11-18-wire-the-hud-altitude-bar.md`: only a first-use hint is left.
- `2026-11-20-divergence-e126-compass-cycle.md`: needs its own owner decision.
- `2026-11-20-divergence-e138-player-drift-edges.md`: needs its own owner decision.
- `2026-11-20-torus-nearest-surface-live-buoys.md`: torus drive, unrelated.
- `2026-11-21-damaged-equipment-in-use.md`: Shift+C docks instantly, so there is no engaged state to switch off; this
  answers the roadmap's question on disengaging a damaged docking computer.
- `2026-11-21-hull-wear-renovation-and-fuel-price.md`: ship value, unrelated.
- `2026-11-21-planet-noise-polar-cap-one-off-ci-failure.md`: watch only.
- `2026-11-22-home-screen-damaged-equipment-and-repair.md`: also changes Home, but is a separate feature with its own actions.
- `2026-11-24-credits-glyph-legibility.md`: a global presentation decision.
- `2026-11-25-missiles-and-ecm.md`: next milestone; its tripwires also hold for the police.
- `2026-11-25-move-to-node-26-lts.md`: tooling.
- `2026-11-25-osv-scanner-with-container-releases.md`: waits for published images.
- `2026-11-26-npc-atlas-texture-memory.md`: needs a GPU memory measurement.
- `2026-11-26-npc-variant-family-instancing.md`: its trigger is a failed budget or new render keys. The police and light
  hunter hulls are already in the Phase 22 population, so the phase should add no hull key; the flashers add a batch, so
  re-measure, and run plan 21-18 if a hull key is added or the budget fails.
- `2026-11-27-hud-message-texts-and-localisation.md`: with localisation; its naming rule already applies to D-08.
- `2026-11-27-lint-type-assertions-and-source-text-tests.md`: tooling.
- `2026-11-28-game-over-station-name-traffic-off.md`: not visible to players.
- `2026-11-29-entity-shadows.md`: render, unrelated.
- `2026-11-30-sun-close-range-corona-geometry.md`: render, unrelated.
- `2026-11-30-title-screen-ship-visible.md`: title screen, unrelated.
- `2026-12-01-comm-log-window.md`: would help with police comms, but has its own window, key and save question.
- `2026-12-01-hdr-canvas-backbuffer.md`: needs GPU measurements.
- `2026-12-01-hyperspace-break-pattern-and-jump-rings.md`: render, unrelated.
- `2026-12-01-oolite-sky-star-sprites.md`: render, unrelated.
- `2026-12-01-planet-sunlit-relief-normal-map.md`: render, unrelated.
- `2026-12-01-scene-colour-capture-placement.md`: test records, unrelated.
- `2026-12-01-ship-exhaust-plumes.md`: render, its own work.
- `2026-12-02-burnt-out-wreck-visible-explosion.md`: Phase 26 (`resolves_phase: 26`).
- `2026-12-02-speed-up-the-unit-suite-long-pole.md`: tooling.
- `2026-12-04-asteroids-mining-and-rock-hermits.md`: next milestone's triage.
- `2026-12-04-system-threat-level-on-data-screen.md`: a separate small task, independent of the law.
- `2026-12-05-side-laser-aim-term.md`: no hull mounts a side weapon.
- `2026-12-05-station-queue-congestion-deaths.md`: waits for the docking queue (v2.5); D-01 adds ships that dock, so
  watch the station-mouth deaths in the soak.
- `2026-12-06-npc-player-alert-read-point.md`: needs its own reading of Oolite's update order; at most a tick's difference.
- `2026-12-07-safe-course-non-finite-on-denormal-destination.md`: a numeric edge, unrelated.
- `2026-12-07-target-lost-on-destroyed-or-vanished-lock.md`: needs a measurement in the reference container.
- `2026-12-08-market-row-without-stock-is-not-selectable.md`: market selection, unrelated to legality.
- `2026-12-08-security-audit-test-gaps.md`: items 3, 5, 7 and 8 are separate test work.

</deferred>

---

*Phase: 25-police-legal-status-bounty-and-rating*
*Context gathered: 2026-12-08*
