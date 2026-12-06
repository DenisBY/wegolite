# Phase 24: Loot, Scooping and Jettison - Context

**Gathered:** 2026-12-06
**Status:** Ready for planning

<domain>
## Phase Boundary

Cargo changes hands as in Oolite. The phase delivers:

- Fuel Scoops on the F3 equipment screen (bought, damaged and repaired like other equipment), and cargo scooping by
  Oolite's two-stage process: the tractor stage and the scoop branch of the collision stage, shared by the player and
  NPCs;
- the player's hold held as Oolite holds it in flight (a list of pods, D-01), merged into the manifest at docking, and
  kept across save and load in save schema v6;
- the player's jettison (Shift+D) and cargo rotation (Shift+R), with a jettison confirmation (D-04), and the pirate
  that breaks off when its cargo demand is met;
- NPC collection of pods (Oolite's collect and tractored behaviours), which closes the pirate loop of Phase 23.1;
- the read-only F5 status and manifest screen in flight (D-07);
- pods and alloy plates blocking a completing jump by Oolite's mass rule (D-06).

The goal, the success criteria, the requirements (CBT-11, LAW-06, AI-12, SAVE-11), the first plan (the save v6 shape)
and the scope note are fixed in `.planning/ROADMAP.md` (Phase 24). Out of scope: fuel scooping at the sun (the same
equipment key serves it later, m6), contraband penalties for scooped cargo (LAW-07, Phase 25), escape capsules
(AI-10), scavengers, and live legal status or kill tally values (saved in v6 but Clean and zero until Phase 25).

</domain>

<decisions>
## Implementation Decisions

### Inherited (binding, not re-decided)
- Fidelity rule: Oolite's behaviour, data and text are the default; every divergence needs a FIDELITY row (owner
  decision 2026-11-21).
- Research D7 (owner): pods carry a commodity and amount (done in Phase 21), and scooped pods are held as Oolite holds
  them, in a saved list (not merged into `profile.cargo` at scoop time). D-01 below extends it to the whole hold.
- Research D10 (owner): jettison is in scope.
- Pods and plates never expire (D16-06). The Phase 23.1 AI fight soak peaked at 149 live entities, so `MAX_ENTITIES`
  stays 256 (PROJECT.md row "Entity cap after the AI fight soak"). If Phase 24 changes the populated fight (new debris,
  pods dumped by traders, pods removed by collection), re-apply the same soak rule before the fight goldens are pinned.
  No pod expiry, and traffic is never shrunk.
- Save v6 lands in one bump with legal status, the kill tally and the pod list, with no migration (an older save is
  `corrupt`, as at v5). The first plan designs the v6 shape before any pod list is written.
- New hashed per-entity state goes into world snapshot v5 as a widen-only, pristine-omit amendment (Phase 23 D-08);
  no `WORLD_SNAPSHOT_VERSION` bump.
- Scooped contraband carries no penalty until LAW-07 (Phase 25). Legal status stays Clean and the kill tally zero
  until Phase 25 writes them.
- The Key Decisions row on saving (ROADMAP implied work): NPCs are still regenerated, so a Continue brings killed
  pirates back, while standing, kills and held pods persist.

### The hold in flight
- **D-01: The whole hold becomes pods at launch, as in Oolite.** At launch, `loadCargoPods`
  (`PlayerEntity.m:299-416`) turns the manifest into pods: one pod per ton for goods in tons; for goods in kilograms
  and grams, up to 499 kg / 499,999 g stays in the manifest ("the safe") and the rest goes into pods of 1,000 units
  (the last pod takes the remainder). A scooped pod is inserted at index 0, the eject position
  (`ShipEntity.m:11343`). Hold capacity in flight counts pods: scooping refuses when
  `[cargo count] >= maxAvailableCargoSpace` (`ShipEntity.m:11258`). At docking, `unloadCargoPods`
  (`PlayerEntity.m:263-282`) merges every pod back into the manifest before the market opens. Any pod can be jettisoned,
  bought or scooped. The pod list survives a hyperspace jump. — **Reversibility:** costly — the pod list is the saved
  v6 shape and the source of the jettison, the F5 manifest and the scoop capacity; going back to "only scooped pods"
  would change the save and every consumer.
- **D-02: The in-flight save keeps the full ordered pod list** (commodity and amount per pod, in eject order) plus the
  safe quantities in the manifest; a docked save holds an empty pod list, because docking has merged it. The order is
  part of the state (it decides which pod Shift+D jettisons). — **Reversibility:** one-way — save schema v6 is a
  published format; changing the field later needs a v7 bump.
- **D-02a: No owner stop on the v6 field list** (owner, 2026-12-06: "change the save format as needed"). The concrete
  fields, bounds and layout of v6 are technical; they are settled by the plans and the model review, not by a blocking
  owner checkpoint, although the change is one-way.

### Jettison and cargo rotation
- **D-03: Shift+D jettisons and Shift+R rotates cargo, as in Oolite** (`keyconfig2.plist:219-226`). Both are
  rebindable and listed in the controls panel; they resolve through the existing Shift-variant mechanism
  (`SHIFT_VARIANT_ACTIONS`, `src/input/actions.ts`), so R stays ident and D is free. Jettison dumps the pod at index 0
  (`dumpCargoItem:nil`, `ShipEntity.m:10866-10900`), at most one per 0.5 s (`cargo_dump_time` spacing), so holding the
  key dumps one pod per 0.5 s. At more than 4x the maximum flight speed (the torus) it refuses with
  "Cargo ejection system offline (speed too high)." (`PlayerEntity.m:5928-5942`, `hold-locked`). Rotation moves the
  pod queue to the next commodity and shows "Ready to eject [commodity]." (`PlayerEntity.m:5944-5975`). Each dump
  broadcasts `cargoDumpedNearby` to the scanned ships, which is what the pirate's demand count reads
  (`responseComponent_standard_cargoDumpedNearby`, `oolite-priorityai.js:4998-5009`; `conditionCargoDemandsMet`,
  `:2028`), and sets `cargo_dump_time`, which the player's CARGO fleeing branch reads (D-09).
- **D-03a: Shift+D and Shift+R are their own actions** (research finding; the keys the player sees are unchanged).
  The `SHIFT_VARIANT_ACTIONS` route named in D-03 cannot bind D and cannot be rebound, and a held Shift chord is not
  tracked as held (`src/input/keyboard.ts:247`). Jettison and rotate become Shift-required actions with their own
  rebindable bindings, and holding Shift+D repeats per the 0.5 s spacing.
- **D-03b: The plist-only AI messages are not posted** (plan review round 2, 2026-12-06). Oolite's `CARGO_DUMPED`,
  `CARGO_SCOOPED` and `HOLD_FULL` are legacy `[shipAI message:]` calls (`ShipEntity.m:10893`, `11346-11348`) that no
  priority-AI handler reads; as with `TARGET_LOST` (`src/sim/npc/target.ts:181-183`, FIDELITY E-61) they are not
  posted. The pirate still counts every dump through `cargoDumpedNearby`, so nothing the player sees changes.
- **D-04: A jettison confirmation, a recorded divergence from Oolite.** The owner chose to guard against an
  accidental dump (Oolite has none). The first Shift+D shows a HUD message, "Press Shift+D again to jettison
  [commodity]." (naming the key as currently bound), and dumps nothing. A second press within 3 s jettisons. Once
  confirmed, jettison works at once, including the 0.5 s repeat on a held key, as long as jettisons are at most 10 s
  apart; after a longer pause the next jettison needs the confirmation again. The torus refusal comes first (no arming
  at torus speed). Needs a FIDELITY row with the reason (an accidental Shift+D can throw away cargo worth thousands of
  credits; the guard costs one extra key press per pay-off). — **Reversibility:** reversible — removing the guard
  restores Oolite's behaviour.
- **D-05: Oolite's message texts as they are**: "[commodity] ejected." (`commodity-ejected`), "Ready to eject
  [commodity]." (`ready-to-eject-commodity`), "Cargo hold full." (`hold-full`), "Cargo ejection system offline (speed too
  high)." (`hold-locked`), and the scoop message from `describeCommodity` (`descriptions.plist:539-547`). The planner
  checks each against the newcomer-friendly rule (feedback 2026-11-27); any change it makes gets its own FIDELITY row.

### Pods and plates block a jump (D-08 todo)
- **D-06: Port Oolite's jump blockage for pods and plates.** `checkShipsInVicinityForWitchJumpExit`
  (`ShipEntity.m:12498-12531`) is class-free, so a cargo pod (mass 993.37, blocks within 9.967 m) or an alloy plate
  (mass 273.44, within 5.229 m) near the player's centre at jump completion aborts the jump with
  "Witchspace jump aborted (too close to [blockerName])." (`witch-blocked`), as the ships, the station and the buoys
  already do. Pods in the player's own hold are not in the universe and never block. Mass lock is unchanged: Oolite's
  `checkEntityForMassLock:` never mass-locks on `CLASS_CARGO` (`PlayerEntity.m:3046-3051`), so the "never mass-lock"
  half of FIDELITY E-22 stays faithful. The E-22 divergence row (the blockage half) closes, and the todo
  `2026-11-20-divergence-d08-pods-plates-block-jump.md` moves to completed.
- **D-06a: Wrecks block a jump too** (owner, 2026-12-06, after research). Oolite's blockage loop ignores the class, so
  a wreck within its mass radius (about 16-25 m) also aborts the jump. Pods, plates and wrecks all follow the one rule;
  the whole blockage half of E-22 closes.

### What the player sees of the hold
- **D-07: The F5 status and manifest screen opens in flight, as in Oolite.** The same two-page F5 the docked screens
  use (`buildStatusModel`, `src/ui/station-model.ts`): page 1 is the commander status with equipment, and its
  Condition reads the live alert (Green, Yellow or Red; "Docked" only while docked, today's `DOCKED_CONDITION`); page 2
  is the manifest, listing every pod and the safe merged per commodity. It is read-only: no buy, sell or fit actions in
  flight. The world keeps running behind it (not paused), as in Oolite and as the F6 chart already does in flight
  (`src/app/session/frame-loop.ts:21-22`). F5 and its Oolite alias Digit5 are free in the flight context today.
- **D-07a: F5 keeps Wegolite's current look; the unrecorded differences get FIDELITY rows** (owner, 2026-12-06, after
  comparing the screens). Today's F5 lives inside the docked station UI (`#docked`, `index.html:2057-2080`), so the
  in-flight F5 is a flight overlay like the F6 chart (`#chart`), showing the same model and layout as the docked one.
  The layout is not moved toward Oolite's; instead each difference that has no FIDELITY row yet gets one, with the
  reason that the current layout is kept: the heading "Status" with Commander and Ship as labelled rows (Oolite: the
  title "Commander Jameson" and the ship name centred, `PlayerEntity.m:7066-7068`); labels without colons (Oolite
  "Fuel:", "Equipment:", `descriptions.plist:1565-1575`); the equipment list beside the fields with no paging (Oolite:
  under the fields, two columns, paged); status and manifest as pages 1/2 of one screen with a Status/Manifest subnav
  (Oolite: two GUI screens, the manifest titled "Ship's Manifest", `descriptions.plist:1915`); cargo in one column
  (Oolite: two, `PlayerEntityContracts.m:1060-1075`); the Hyperspace System without the ANA "(next: ...)" form
  (`status-hyperspace-system-multi`); no in-flight or red-alert background (`status_in_flight`, `status_red_alert`).
  Already recorded and unchanged: "(damaged)" (E-165), the damaged-group order (E-169), the F5 footer hints and the
  station tab strip.
- **D-07b: One F5 component for both places** (owner, 2026-12-06; confirmed after research). First a plan moves the docked F5
  into the shared component with no visible change (the existing station specs are the safety net), then the flight
  overlay mounts it. The F5 markup and its renderer (today the
  `[data-station-panel="status"]` block in `index.html` and `renderStatus` in `src/ui/station.ts`) become one shared
  component, built from `buildStatusModel` and mounted both in the docked station UI and in the in-flight overlay. No
  copy of the markup or the renderer: a later change to F5 is made once and shows docked and in flight. Only the data
  differ (the live Condition, the pods merged into the manifest); station-only chrome (the tab strip, the station
  footer) stays outside the component. A test pins that both mounts render the same model the same way.

### Folded Todos
- `2026-11-20-divergence-d08-pods-plates-block-jump.md` (must): named by the roadmap; decided in D-06.
- `2026-11-21-retire-legacy-equipment-alias-read-tolerance.md` (must; folded by the owner 2026-11-28): the v6 plan
  rewrites the validators in `src/persistence/save.ts` and `src/persistence/autosave.ts`, so the dead read-mode alias
  tolerance (`LEGACY_BERTH_ALIAS`, `LEGACY_MISSILE_ALIAS`) goes in the same change, with its guard
  `tests/guards/legacy-equipment-alias.test.ts`.
- `2026-12-04-pirate-salvage-collection.md` (must; `resolves_phase: 24`): the salvage predicates read the pod's
  commodity in place of `SALVAGE_POD_COMMODITY`, `behaviourCollectSalvage` runs `performCollect`
  (`BEHAVIOUR_COLLECT_TARGET`) and `responseComponent_standard_shipScoopedOther`; FIDELITY E-342 and the pirate rows
  close. Its tripwire `tests/guards/salvage-predicates-tripwire.test.ts` fires on this phase's first collect path.
- `2026-12-04-player-fleeing-cargo-branch.md` (must; `resolves_phase: 24`): the player's `cargo_dump_time` against
  the last shot time feeds `cargoDumpedSinceShot` (`PlayerEntity.m:3086-3087`); `loadCargoPods` resets it to 0 at
  launch (`PlayerEntity.m:416`). FIDELITY E-329 becomes faithful. Its tripwire
  `tests/guards/player-flee-cargo-tripwire.test.ts` fires on the jettison command.
- The NPC hold tripwire `tests/guards/npc-cargo-after-spawn-tripwire.test.ts` (Phase 23 D-15, no todo file) fires on
  the first NPC dump or scoop: "Phase 24 unifies the hold and the release". See D-08 below.

### Research findings to fix in this phase (Oolite fidelity, no owner choice needed)
- NPC `has_scoop` probabilities (for example 0.95) are read as `=== 1` (`src/sim/npc/stats.ts:278`), so many traders
  never get a scoop. Roll the chance as Oolite does at spawn (research: the unused "scoop" fork).
- `MAX_POD_AMOUNT` (255) would clip a jettisoned 1,000 kg or 1,000,000 g pod; widen it before the first jettison.

### Claude's Discretion
Technical questions go to research, then to the standing model consensus where they are disputed (feedback
"Test decisions by model consensus"); the owner gets only plain-language behaviour or fidelity questions.
- **D-08: The NPC hold model once NPCs dump and scoop.** Today an NPC keeps only a capsule count; the AI's hold is a
  stateless "hold" draw and the released pods a separate "pod" draw (Phase 23 D-15). A trader that pays off a pirate
  (`behaviourPayOffPirates`) and a pirate that scoops change the count after spawn, so the research decides how the
  hold and the release become one stored state (or why a narrower change stays faithful), inside snapshot v5 as a
  widen-only amendment. The tripwire above must be retired by that change, not loosened.
- The tractor stage and the scoop branch: force constants, the `canScoop` geometry (in front for all, underside for
  the player, `ShipEntity.m:11180-11208`), `getTractoredBy:` and its "dibs" rule (`:11210-11231`), and
  `scoopUpProcess:` (`:11250-11370`), each with source-cited fixtures. A damaged or missing scoop and a full hold refuse
  as Oolite does (the pod hits the hull through the existing collision path, PD-05).
- The jettison eject physics (`dumpItem:`, `ShipEntity.m:10920-10990`: position behind the bounding box, 100 m/s
  eject speed, the reaction on the ship, the jitter and tumble draws) and which RNG stream the draws come from.
- Where the D-04 confirmation state lives: preferably in the input or app layer, so the sim receives only a confirmed
  jettison command and the state is neither hashed nor saved; the researcher confirms this keeps the replay and the
  30/60/144 Hz hash equal.
- The pirate's met-demand break-off as Oolite runs it (`conditionCargoDemandsMet` and its group recorder;
  `configurationForgetCargoDemand`), with the cross-ship write of `oolite_cargoDropped` (Phase 23 D-16 reopening noted
  in 23.1).
- Pods on the scanner (`CLASS_CARGO`), Fuel Scoops in the F3 visible set (`VISIBLE_EQUIPMENT_KEYS`,
  `src/sim/player/outfitting.ts`) with price and tech level from the vendored `equipment.plist`, and Fuel Scoops among
  the damageable items as in Oolite.
- The draw-call re-measure with pods on the scanner and in view (on the remote machine). If the anarchy budget fails,
  the todo `2026-11-26-npc-variant-family-instancing.md` tripwire decides (run plan 21-18 before any budget raise).
- Docking merge edge cases (a pod with more than one unit, a merge that would exceed the hold) as Oolite does them,
  verified in the source.
- The scooping determinism scenario (world hash equal at 30, 60 and 144 Hz), and the QUAL-12 standing gate: the frozen
  20-seed acceptance run by hand on the remote machine after any plan touching `src/sim/npc/**`, `src/sim/world/**` or
  `ships-npc.json`.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md` (Phase 24) — goal, success criteria, first plan, scope note, implied work, pitfalls,
  decisions to settle, todos.
- `.planning/REQUIREMENTS.md` — CBT-11, LAW-06, AI-12, SAVE-11, QUAL-12 (standing gate), AI-04 and AI-13 (staged).
- `.planning/PROJECT.md` Key Decisions — rows "Destroyed ships explode into Oolite's debris", "Debris is shed per piece
  at the entity cap", "Debris is not a target in Phase 16" (superseded; pods as colliders and laser targets), "Collisions
  follow Oolite's collideWithShip", "Buoys block a completing jump", "Trader hold drawn without stored state until
  Phase 24", "Entity cap after the AI fight soak", "World snapshot version 5", "Repair damaged equipment at F3", and the
  F5 rows (E-165, E-169).
- `.planning/research/SUMMARY.md` — D7 (pod commodity, lifetime and hold model) and D10 (jettison), rows 91 and 94.
- `.planning/research/FEATURES.md` — the hold row (line 155) and SCP-01 (line 201).
- `.planning/research/PITFALLS.md` — C12 (line 290), M6 (line 373), m6 (line 449).
- `.planning/research/ARCHITECTURE.md` — the hold and the scoop flow.

### Prior phase context
- `.planning/phases/23-priority-ai-traders-and-pirates/23-CONTEXT.md` — D-05 (cap), D-08 (v5 amendments), D-15
  (trader hold), D-16 (cross-ship writes).
- `.planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-CONTEXT.md` — the pirate trees, the cut salvage terms, the
  fleeing machine.

### Fidelity records
- `FIDELITY.md` — E-22 (line 39 and the section at line 583; the blockage half closes), the pay-off and salvage rows
  (lines 241, 257; E-342), the player's `isFleeing` row (line 245; E-329).

### Todos and tripwires
- `.planning/todos/pending/2026-11-20-divergence-d08-pods-plates-block-jump.md`
- `.planning/todos/pending/2026-11-21-retire-legacy-equipment-alias-read-tolerance.md`
- `.planning/todos/pending/2026-12-04-pirate-salvage-collection.md`
- `.planning/todos/pending/2026-12-04-player-fleeing-cargo-branch.md`
- `tests/guards/salvage-predicates-tripwire.test.ts`, `tests/guards/player-flee-cargo-tripwire.test.ts`,
  `tests/guards/npc-cargo-after-spawn-tripwire.test.ts`, `tests/guards/legacy-equipment-alias.test.ts`,
  `tests/guards/kill-credit-consumers.test.ts` (stays closed: kill credit gets its consumer in Phase 25).

### Oolite source (read from `/home/opencode/git/oolite`, data from `third_party/oolite/`)
- `src/Core/Entities/PlayerEntity.m` — `unloadCargoPods` and `loadCargoPods` (223-416), `dumpCargo` and `rotateCargo`
  (5928-5975), the fleeing machine (3081-3097), mass lock (2908-3065), `HOLD_FULL` (5154-5158).
- `src/Core/Entities/ShipEntity.m` — `maxAvailableCargoSpace` (7198), `dumpCargo`, `dumpCargoItem:`, `dumpItem:`
  (10856-10990), `canScoop:` (11180-11208), `getTractoredBy:`, `scoopIn:`, `scoopUp:`, `scoopUpProcess:`
  (11210-11370), the scoop equipment tests (3534-3545), the jump blockage (12498-12531).
- `src/Core/Entities/PlayerEntityControls.m` — the dump and rotate keys (421-422, 1465-1478).
- `Resources/Config/keyconfig2.plist` (219-226), `Resources/Config/descriptions.plist` (503, 539-547, 653-654).
- `Resources/Scripts/oolite-priorityai.js` — `conditionCargoDemandsMet` (2028), the salvage predicates (2339-2376),
  `behaviourCollectSalvage` (2882-2889), `configurationForgetCargoDemand` (4794), `cargoDumpedNearby` (4998),
  `shipScoopedOther` (5602).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/sim/world/debris.ts`: `drawPodContents` and the pod release with commodity and amount (`Entity.podCommodity`),
  the shared source for scooped and dumped pods.
- `src/sim/combat/collide.ts` and `src/sim/combat/response.ts`: the collision stage already treats pods and plates as
  colliders and marks the scoop branch as deferred to CBT-11.
- `src/sim/economy/cargo.ts`: `availablePods`, the hold capacity in pods the market already uses.
- `src/ui/station-model.ts`: `buildStatusModel` and the two-page F5 model (`ManifestRow`, `MANIFEST_NONE_TEXT`).
- `src/input/actions.ts`: `SHIFT_VARIANT_ACTIONS`, `ACTION_CONTEXTS`, the controls panel labels.
- `src/app/session/frame-loop.ts`: the chart-open branch that steps the sim behind a flight screen.
- `src/sim/world/view.ts` / `view-impl.ts`: `EQ_FUEL_SCOOPS` and `EQ_CARGO_SCOOPS` already read for NPCs.
- `src/sim/ai/priority/conditions-pirate.ts`, `behaviours.ts`, `responses.ts`: the cut salvage and demand terms.
- `src/sim/combat/fleeing.ts`: the CARGO branch waiting for `cargoDumpedSinceShot`.
- `src/persistence/save.ts` (`SAVE_VERSION` 5) and `autosave.ts`: the single validator for read and write.

### Established Patterns
- One shared save validator for the boot reader and the autosave writer; only the current version is read (D-11).
- Widen-only, pristine-omit snapshot amendments within v5.
- Every Oolite port cites the source lines and is held to oracle fixtures; every divergence has a FIDELITY row.
- Deferred work gets a todo plus a tripwire that fails on its first consumer.

### Integration Points
- Launch (pods load) and docking (pods merge) in the session's dock and launch flow.
- The hyperspace completion check (`src/sim/world/ship-field.ts`, `src/sim/npc/mass.ts`) for D-06.
- The HUD message queue (`src/render/hud/messages.ts`) for the scoop and jettison messages.

</code_context>

<specifics>
## Specific Ideas

- The jettison confirmation reads "Press Shift+D again to jettison [commodity]." with the key as currently bound.
  Windows: 3 s to confirm, 10 s between jettisons before the guard re-arms.
- In-flight F5 behaves like the in-flight F6 chart: the world keeps running, and nothing can be bought or sold.

</specifics>

<deferred>
## Deferred Ideas

- The purchase price per commodity on the F5 manifest, counting only bought cargo (owner, 2026-12-06). Oolite has no
  such display. The owner chose to do it as its own task after Phase 24, not in the v6 bump; the design points (a
  bought or scooped mark per pod, the rule for mixed holdings) are recorded in
  `.planning/todos/pending/2026-11-11-cargo-purchase-cost-basis-tracking.md`. Phase 24 adds no cost-basis field.

### Reviewed Todos (not folded)
All 54 pending todos were read and sorted (owner rule of 2026-12-01). Must include: the four folded above. Worth
including: none. Can wait, with reasons:
- `2026-11-18-mutual-kill-credit-symmetry.md`: kill credit gets its first consumer in Phase 25 (D11, first law plan);
  the v6 kill tally is saved at zero here.
- `2026-11-25-cargo-legality-penalties.md`: LAW-07, Phase 25.
- `2026-11-11-cargo-purchase-cost-basis-tracking.md`: proposed by the owner during the discussion and placed after
  Phase 24 by the owner (see Deferred Ideas above).
- `2026-11-26-npc-variant-family-instancing.md`: only if the pod draw-call re-measure fails the budget (its tripwire).
- `2026-11-14-measure-oolite-reference-in-docker.md`: remaining items are mass-lock and blockage checks already
  measured; the reference container (`tools/oolite-reference`) may be used for scoop constants at the researcher's
  discretion.
- `2026-11-17-ui-flight-hud-differences-from-oolite.md`, `2026-11-27-hud-message-texts-and-localisation.md`,
  `2026-12-01-comm-log-window.md`: HUD and comms work with its own scope; the new messages follow the existing queue.
- `2026-11-21-damaged-equipment-in-use.md`: autopilot, galactic drive and ANA clauses; Fuel Scoops are not among them.
- `2026-12-04-asteroids-mining-and-rock-hermits.md`: next milestone (owner 2026-12-04).
- `2026-12-02-ai-ship-status-launching-and-exiting.md`, `2026-12-06-group-leader-role-parameter.md`,
  `2026-12-06-npc-player-alert-read-point.md`, `2026-12-02-station-threat-assessment.md`,
  `2026-12-05-side-laser-aim-term.md`, `2026-12-05-station-queue-congestion-deaths.md`,
  `2026-12-02-player-launch-and-dock-block-npc-launches.md`: AI and station items with their own triggers, untouched by
  scooping.
- The remaining todos (render, tooling, UI polish, flight edges, economy) are unrelated to cargo, scooping or the save.

</deferred>

---

*Phase: 24-loot-scooping-and-jettison*
*Context gathered: 2026-12-06*
