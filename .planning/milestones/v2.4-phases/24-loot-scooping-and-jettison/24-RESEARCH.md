# Phase 24: Loot, Scooping and Jettison - Research

**Researched:** 2026-12-06
**Domain:** Oolite cargo pipeline port (hold as pods, scoop tractor, jettison, NPC collect), save schema v6, shared F5 UI component
**Confidence:** HIGH for the Oolite mechanics (read line by line from the pinned checkout); MEDIUM for the Wegolite integration shape (recommendations, some file-level facts marked ASSUMED)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Inherited (binding, not re-decided)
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

#### The hold in flight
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

#### Jettison and cargo rotation
- **D-03: Shift+D jettisons and Shift+R rotates cargo, as in Oolite** (`keyconfig2.plist:219-226`). Both are
  rebindable and listed in the controls panel; they resolve through the existing Shift-variant mechanism
  (`SHIFT_VARIANT_ACTIONS`, `src/input/actions.ts`), so R stays ident and D is free. Jettison dumps the pod at index 0
  (`dumpCargoItem:nil`, `ShipEntity.m:10866-10900`), at most one per 0.5 s (`cargo_dump_time` spacing), so holding the
  key dumps one pod per 0.5 s. At more than 4x the maximum flight speed (the torus) it refuses with
  "Cargo ejection system offline (speed too high)." (`PlayerEntity.m:5928-5942`, `hold-locked`). Rotation moves the
  pod queue to the next commodity and shows "Ready to eject [commodity]." (`PlayerEntity.m:5944-5975`). Each dump
  broadcasts `CARGO_DUMPED` and `cargoDumpedNearby` to the scanned ships, which is what the pirate's demand count reads
  (`responseComponent_standard_cargoDumpedNearby`, `oolite-priorityai.js:4998-5009`; `conditionCargoDemandsMet`,
  `:2028`), and sets `cargo_dump_time`, which the player's CARGO fleeing branch reads (D-09).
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

#### Pods and plates block a jump (D-08 todo)
- **D-06: Port Oolite's jump blockage for pods and plates.** `checkShipsInVicinityForWitchJumpExit`
  (`ShipEntity.m:12498-12531`) is class-free, so a cargo pod (mass 993.37, blocks within 9.967 m) or an alloy plate
  (mass 273.44, within 5.229 m) near the player's centre at jump completion aborts the jump with
  "Witchspace jump aborted (too close to [blockerName])." (`witch-blocked`), as the ships, the station and the buoys
  already do. Pods in the player's own hold are not in the universe and never block. Mass lock is unchanged: Oolite's
  `checkEntityForMassLock:` never mass-locks on `CLASS_CARGO` (`PlayerEntity.m:3046-3051`), so the "never mass-lock"
  half of FIDELITY E-22 stays faithful. The E-22 divergence row (the blockage half) closes, and the todo
  `2026-11-20-divergence-d08-pods-plates-block-jump.md` moves to completed.

#### What the player sees of the hold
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
- **D-07b: One F5 component for both places** (owner, 2026-12-06). The F5 markup and its renderer (today the
  `[data-station-panel="status"]` block in `index.html` and `renderStatus` in `src/ui/station.ts`) become one shared
  component, built from `buildStatusModel` and mounted both in the docked station UI and in the in-flight overlay. No
  copy of the markup or the renderer: a later change to F5 is made once and shows docked and in flight. Only the data
  differ (the live Condition, the pods merged into the manifest); station-only chrome (the tab strip, the station
  footer) stays outside the component. A test pins that both mounts render the same model the same way.

#### Folded Todos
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

### Deferred Ideas (OUT OF SCOPE)
- The purchase price per commodity on the F5 manifest, counting only bought cargo (owner, 2026-12-06). Oolite has no
  such display. The owner chose to do it as its own task after Phase 24, not in the v6 bump; the design points (a
  bought or scooped mark per pod, the rule for mixed holdings) are recorded in
  `.planning/todos/pending/2026-11-11-cargo-purchase-cost-basis-tracking.md`. Phase 24 adds no cost-basis field.

Reviewed todos not folded (can wait): `2026-11-18-mutual-kill-credit-symmetry.md`, `2026-11-25-cargo-legality-penalties.md`,
`2026-11-11-cargo-purchase-cost-basis-tracking.md`, `2026-11-26-npc-variant-family-instancing.md` (only if the re-measure
fails), `2026-11-14-measure-oolite-reference-in-docker.md`, `2026-11-17-ui-flight-hud-differences-from-oolite.md`,
`2026-11-27-hud-message-texts-and-localisation.md`, `2026-12-01-comm-log-window.md`, `2026-11-21-damaged-equipment-in-use.md`,
`2026-12-04-asteroids-mining-and-rock-hermits.md`, and the AI/station items listed in CONTEXT.md. Out of scope: fuel
scooping at the sun, LAW-07 penalties, escape capsules (AI-10), scavengers, live legal status and kill values.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| CBT-11 | Player can buy Fuel Scoops at F3 (damageable, repairable) and scoop cargo pods by Oolite's geometry and tractor rule; scooped pods are held as Oolite holds them until docking. Destroyed ships' pods carry a commodity and amount. | Scoop pipeline (Pattern 2, 3), player hold (Pattern 1), F3 (Pattern 8), `canScoop`/`behaviour_tractored`/`scoopUpProcess` sources and constants below |
| LAW-06 | Player can jettison cargo, and pirates whose cargo demand is met break off as in Oolite. | Jettison (Pattern 4), D-04 confirmation (Pattern 5), `cargoDumpedNearby` producer, NPC dump schedule (Pattern 6) |
| AI-12 | NPC ships collect cargo pods (collect and tractored behaviours). | COLLECT_TARGET half of `behaviour_intercept_target` (Pattern 7), shared tractor (Pattern 3), NPC hold (Pattern 6) |
| SAVE-11 | Saves move to schema v6 in one bump, adding legal status, kill tally and the scooped-pod list with no migration. | Save v6 shape (Pattern 9), alias retirement |
| AI-04 (staged) | Pirates ... demand cargo, collect loot and break off per Oolite's role AIs | Salvage predicates read `s.commodity`, `behaviourCollectSalvage`, pay-off dump |
| AI-13 (staged) | Every behaviour a ported tree can request exists natively or is a recorded cut | COLLECT_TARGET and TRACTORED become native; reachability test grows |
| QUAL-12 (standing) | World hash equal at 30/60/144 Hz in populated combat; 20-seed run by hand after `src/sim/npc/**`, `src/sim/world/**`, `ships-npc.json` changes | Validation Architecture; soak rule |
</phase_requirements>

## Project Constraints (from CLAUDE.md / AGENTS.md)

- Everything runs in Docker; tests pass only in the container. Commands: `docker compose run --rm test`, `... test npx vitest run <file>`, `... e2e sh -lc "npm run build:e2e && npx playwright test <spec>"`, `typecheck`, `lint`, `verify`, `verify-full`. Full suites, `verify-full` and browser specs run on the remote test machine (memory notes); executors run only targeted/lint/typecheck locally.
- `src/sim/` must not import Three.js or touch the DOM; fixed-timestep, deterministic.
- Rendering, input and UI are downstream of the sim through commands and events.
- No database; saves in IndexedDB. Content data is compiled from Oolite configs at build time; never hand-edit generated data (`docker compose run --rm assets` regenerates; `assets:check` is the drift gate).
- Licensing: code GPL-2.0-or-later; Oolite-derived data CC BY-NC-SA 3.0; record provenance for any asset.
- Fidelity rule: every divergence gets a FIDELITY.md row; never diverge silently.
- Documentation, commit messages and planning artifacts in English.
- Keep a Changelog: user-visible changes under `## [Unreleased]` in the same commit.
- Gate by change type: pure `src/sim/` changes need `test`, `lint`, `typecheck`; browser-facing code needs `verify`; render, input, persistence or network-guard changes need `verify-full` (this phase touches all three, so the phase gate is `verify-full` on the remote).
- 20-seed acceptance run (`npm run test:acceptance`) by hand on the remote after any change under `src/sim/npc/**`, `src/sim/world/**` or `ships-npc.json`; thresholds frozen.
- Planner names on-demand skills in task actions: `vitest` / `javascript-testing-expert` for property tests, `playwright-best-practices` for browser specs, three.js skills (`threejs-performance`) for the scanner/pod draw-call work.
- Deferred fixes get a todo plus a tripwire guard; retire tripwires by the change that consumes them, never loosen.
- Use `rg`, and the codebase-memory MCP (project `wegolite`, Oolite checkout as project `oolite`) when available.

## Summary

Oolite holds cargo in flight as an ordered array of pod entities on the ship (`cargo`), fills it at launch from the manifest (`loadCargoPods`), inserts scooped pods at index 0 and dumps from index 0, and merges every pod back into the manifest at docking (`unloadCargoPods`). Scooping is two-stage: the collision chain's `canScoop:` test runs before any damage (`ShipEntity.m:11035-11042`), hands the pod to `getTractoredBy:` (pod becomes TRACTORED / BEING_SCOOPED and cannot collide), and the pod's own update `behaviour_tractored:` pulls it with a three-term spring (`TRACTOR_FORCE` 2500) toward the hauler's scoop point until within twice its radius, then `scoopUpProcess:` adds it to the hold. Jettison (`dumpItem:`) throws the index-0 pod out of the aft eject position at 100 m/s plus the ship's forward speed, with six `randf` jitter draws and a reaction on the ship, at most once per 0.5 s, and tells every scanned ship `cargoDumpedNearby`. All of this was read in the pinned checkout and is cited line by line below.

Wegolite already has most of the scaffolding: pods carry `podCommodity`/`podAmount`, `holdPods` already reproduces `loadCargoPods` order for internal damage, the collision stage has a per-pair callback where Oolite's "return NO" scoop branch fits, and the pirate demand logic (`cargoDemandsMet`, `standardCargoDumpedNearby`) is ported with no producer. The main design work is (1) making the player's pod list sim-owned, hashed and saved (save v6), (2) unifying an NPC's AI-view hold and its released pods into one state (D-08) with the narrowest faithful delta, and (3) a shared F5 component. Three silent problems surfaced: NPC `has_scoop` fuzzy probabilities (0.95 for Cobra III traders, Anacondas and others) are read as `=== 1` and so mean "no scoop" with no FIDELITY row; `MAX_POD_AMOUNT` is 255 but a player-jettisoned kg/g pod holds up to 1,000 / 1,000,000 units; and the CONTEXT's D-03 wording ("Shift-variant mechanism") does not fit the resolver — jettison and rotate must be shift-required actions with their own bindings, and held Shift chords are not tracked as held today.

**Primary recommendation:** Plan 1 is the save v6 shape (pods, legal status, kills; alias retirement). Then make the player's pod list a sim-owned, pristine-omit field of `PlayerCombatState` loaded at launch and merged at dock, port the scoop pipeline once for player and NPC inside the collision callback plus a tractor step in the debris pass, put the D-04 confirmation in the app layer, and unify the NPC hold as "stateless initial draw + stored deltas" on one fork.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Player pod list (load, scoop insert, dump, internal-damage removal) | Sim (`src/sim/combat/state.ts` or new `src/sim/player/hold.ts`) | App (launch/dock merge into `profile.cargo`) | Order and contents feed hashed world entities; must be deterministic and replayable |
| `loadCargoPods` / `unloadCargoPods` arithmetic | Sim, pure (`src/sim/economy/cargo.ts`) | App calls on `launched` / `docked` | Pure functions over manifest + commodities |
| Scoop decision, tractor, scoop-up | Sim (`collide.ts` callback, `world/step.ts` debris pass) | App (messages, sounds) | Collision chain lives in sim |
| Jettison pacing, torus refusal, eject physics | Sim | Input (held key), App (D-04 guard, messages) | Sim time and RNG |
| D-04 confirmation window | App / input layer | — | Not hashed, not saved; sim sees only confirmed input |
| NPC hold, dump schedule, collect behaviour | Sim (`world/entity.ts`, `npc/behaviours`, `ai/priority`) | — | Hashed world state |
| Jump blockage by pods/plates | Sim (`world/ship-field.ts`) | App (debris masses into `shipMasses`, blocker name) | Existing pattern |
| Pods on scanner | Sim (`world/contacts.ts`) | Render (`render/hud/draw.ts`) | Contacts already split sim/render |
| F5 in flight | UI component (`src/ui/`) | App (overlay open/close in `frame-loop.ts`), Input (flight binding) | Read-only view of model |
| Save v6 | Persistence (`src/persistence/save.ts`, `autosave.ts`) | — | Single validator for read and write |

## Standard Stack

No new libraries. The phase is a port inside the existing stack.

### Core (existing, versions from `package.json`)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| typescript | 6.0.2 | Language | Project stack [VERIFIED: package.json devDependencies] |
| zod (existing save schemas) | as installed | Strict save schemas | `SaveV5Schema` is strict; v6 extends the same pattern [VERIFIED: src/persistence/save.ts] |
| vitest | 5.1.1 | Unit, cadence, guard tests (Node environment) | [VERIFIED: package.json, vitest.config.ts:83-135 `environment: "node"`] |
| fast-check | 4.11.0 | Property tests (merge never exceeds capacity, pod-list invariants) | [VERIFIED: package.json] |
| @playwright/test | 1.65.1 | Browser specs (F5 mounts, jettison key, scanner) | [VERIFIED: package.json] |
| three | (existing) | Debris pods already drawn as `InstancedMesh` per (model, primitive) | [VERIFIED: src/render/bodies/debris.ts:9] |

**Installation:** none.

## Package Legitimacy Audit

No external packages are installed by this phase. **Packages removed due to [SLOP] verdict:** none. **Packages flagged as suspicious [SUS]:** none.

## Architecture Patterns

### System Architecture Diagram

```
 keyboard (Shift+D held / Shift+R edge / F5)
        |
        v
 input resolver (SHIFT_REQUIRED actions, held set) ---> app D-04 guard (arm 3 s / armed-until last dump + 10 s)
        |                                                       |
        | F5 -> flight status overlay (read-only, sim runs)     | confirmed jettison held flag / rotate command
        v                                                       v
 frame loop ---------------------------------------------> stepSim (per fixed tick, DT = 1/120)
                                                                |
   launched event -> app: loadCargoPods(profile.cargo) -> {safe -> profile.cargo, pods -> combat.hold}
                                                                |
   per tick:  stepFlight -> stepPlayerCombat (jettison: torus check, 0.5 s spacing, dumpItem physics,
              |            player reaction, cargoDumpTicks; broadcast cargoDumpedNearby/CARGO_DUMPED)
              -> fleeing inputs (cargoDumpTicks > lastShotTicks)
              -> stepWorld: steer NPCs (COLLECT_TARGET), AI (pay-off dump schedule, salvage)
                            debris pass: TRACTORED pods spring toward hauler scoop point
                                         -> within 2 r: scoopUpProcess -> hold insert at 0 (player or NPC)
              -> resolveShots/collisions: per pair, canScoop? -> getTractoredBy (return NO) : damage path
              -> jump completion: blocks() now includes pod/plate masses
                                                                |
                                                                v
   events: cargoScooped, cargoJettisoned, holdFull, cargoEjectLocked, readyToEject, cargoDestroyed
        -> app: HUD messages (clearPrevious + enqueue), sounds; docked event -> unloadCargoPods merge
        -> autosave (v6: pods, legalStatus, kills)
```

### Recommended Project Structure (new or changed files)
```
src/sim/economy/cargo.ts         # + loadCargoPods, unloadCargoPods (pure), manifestWithPods
src/sim/player/hold.ts           # NEW: player pod list ops (insertScooped, dumpFront, rotate, removeAt), canScoopPlayer
src/sim/combat/state.ts          # + hold: HoldPod[], cargoDumpTicks; |hold: and |dump: pristine-omit segments
src/sim/combat/jettison.ts       # NEW: dumpItem physics (player and NPC share), eject fork
src/sim/combat/scoop.ts          # NEW: canScoop, getTractoredBy, tractor step, scoopUpProcess
src/sim/npc/behaviours/collect.ts# NEW: COLLECT_TARGET half (ShipEntity.m:3827-3883)
src/sim/world/hold.ts            # NEW: NPC hold = stateless initial draw + stored deltas
src/ui/status-panel.ts           # NEW: the one F5 component (markup builder + renderStatus)
src/ui/flight-status.ts          # NEW: in-flight overlay host (like chart.ts)
src/persistence/save.ts          # v6 schema, validators, alias retirement
```

### Pattern 1: Player hold as a sim-owned ordered pod list
**What:** `PlayerCombatState` gains `hold: HoldPod[]` (index 0 = eject position) and `cargoDumpTicks: number | null`. Serialized as optional `|hold:<commodity>:<amount>,...` and `|dump:<ticks>` parts, printed only when non-empty / non-null, exactly as `std:`, `flee:` and `last:` are today, so every existing golden with an empty hold keeps its hash.

**Why sim-owned rather than in `PlayerProfile`:** the pod at index 0 becomes a hashed world entity on jettison; the scoop capacity test (`[cargo count] >= maxAvailableCargoSpace`) runs inside the collision stage; internal damage removes `cargo[damage_to]`. Today `internalDamageFactsFor` re-derives the pods from the profile every tick (`src/app/session/step-options.ts:144-160`, `pods: holdPods(profile.cargo, commodities)`), which is only correct because nothing reorders the hold. Once scoop/dump/rotate reorder it, the order is state. The profile comment "economy state must not churn the replay hash" still holds for credits and the docked manifest: in flight, `profile.cargo` keeps only the safe.

**Existing precedent:** `serializeCombat` [VERIFIED: src/sim/combat/state.ts:358-384]: "`if (legalStatus !== 0 || kills !== 0) { parts.push(\`std:${canon(legalStatus, 0)},${canon(kills, 0)}\`); }`" and "`if (state.fleeing !== PLAYER_FLEEING_NONE) { parts.push(\`flee:${canon(state.fleeing, 0)}\`); }`".

**Launch / dock:**
- On `launched` (app, `createStationFlow`, `src/app/session/event-router.ts:231`): `const { safe, pods } = loadCargoPods(profile.cargo, commodities)`; commit `safe` to the profile, set `combat.hold = pods`, `combat.cargoDumpTicks = null` (Oolite `cargo_dump_time = 0`, `PlayerEntity.m:416`). Events are dispatched after each step (`src/app/session/sim-driver.ts:301-314`, `for (const event of events) router.dispatch(event);`), so the first in-flight tick sees the pods.
- On `docked`: `profile.cargo = unloadCargoPods(profile.cargo, combat.hold, commodities)`, `combat.hold = []`, before `renderStation()` and `autosave()` in the `docked` case (`event-router.ts:269-313`). Alternatively add both to `dockReset`/`launchReset` with the commodities passed in; the app-side call keeps `state.ts` free of catalogue reads.
- The `cargoDestroyed` flow changes: the sim removes `hold[die]` itself; the app keeps only the message (`event-router.ts:887-912` today calls `applyCargoDestroyed` on the profile).

**Oolite sources:**
- `loadCargoPodsForType:fromManifest:` (`PlayerEntity.m:299-357`): tons → one pod per ton; kg/g → keep up to `MAX_KILOGRAMS_IN_SAFE` / `MAX_GRAMS_IN_SAFE` in the manifest, the rest in pods of `KILOGRAMS_PER_POD` / `GRAMS_PER_POD`, the last pod taking the remainder; an exact multiple makes no empty pod.
- Constants (`PlayerEntity.h:1294-1297`): `KILOGRAMS_PER_POD 1000`, `MAX_KILOGRAMS_IN_SAFE ((KILOGRAMS_PER_POD / 2) - 1)` = 499, `GRAMS_PER_POD (KILOGRAMS_PER_POD * 1000)`, `MAX_GRAMS_IN_SAFE ((GRAMS_PER_POD / 2) - 1)` = 499,999. Wegolite already has the same constants in `src/sim/economy/cargo.ts` (`KILOGRAMS_PER_POD 1000, MAX_KILOGRAMS_IN_SAFE 499, GRAMS_PER_POD 1_000_000, MAX_GRAMS_IN_SAFE 499_999`).
- `unloadCargoPods` (`PlayerEntity.m:263-279`) → `unloadAllCargoPodsForType:` (`:199-220`) walks pods from last to first and `[manifest addQuantity:...]`; the player manifest's capacity is `UINT32_MAX` (`OOCommodities.m:129-148`), so `addQuantity` (`OOCommodityMarket.m:100-108`) never caps.

**Docking-merge edge cases (verified arithmetic):** Oolite's in-hold count for kg/g goods is `((KILOGRAMS_PER_POD - MAX_KILOGRAMS_IN_SAFE - 1) + quantity) / KILOGRAMS_PER_POD` plus `[[self cargo] count]` (`PlayerEntity.m:9503-9545`). With a safe `s ≤ 499` and `k` pods each holding `a_i ≤ 1000`, the merged quantity `q ≤ 499 + 1000k`, so `floor((500 + q) / 1000) ≤ k`: a merge never needs more pods than were in flight, so it can never exceed the hold. A pod with more than one unit merges by plain addition. Docking can free space (several small scooped kg pods merge into the safe). A fast-check property should pin this: for any launch manifest and any sequence of scoops (amounts within Oolite's draw ranges) and dumps, `holdPodsUsed(merged) ≤ pods.length ≤ capacity`.

### Pattern 2: The scoop branch in the collision callback
**What:** Oolite tests both directions before any damage and returns NO (no collision consumed):

```objc
// ShipEntity.m:11019-11152 collideWithShip:, top of the method
if ([self canScoop:other]) { [self scoopIn:other]; return NO; }
if ([other canScoop:self]) { [other scoopIn:self]; return NO; }
```

`canScoop:` (`ShipEntity.m:11180-11208`), in order: `other == nil` → NO; `![self hasCargoScoop]` → NO; `[cargo count] >= [self maxAvailableCargoSpace]` → NO; self `CLASS_CARGO` → NO; other not `CLASS_CARGO` → NO; `[other cargoType] == CARGO_NOT_CARGO` → NO; other is a station → NO; `loc = HPvector_between(position, [other position])`; `dot_product(v_forward, loc) < 0.0f` → NO ("Must be in front"); `[self isPlayer] && dot_product(v_up, loc) > 0.0f` → NO ("player has to scoop on underside"). The player override (`PlayerEntity.m:4430-4450`) adds `specialCargo` → NO. `hasCargoScoop` = `hasEquipmentItemProviding:@"EQ_CARGO_SCOOPS"` (`ShipEntity.m:3532-3546`); `EQ_FUEL_SCOOPS` provides it (vendored `equipment.plist` lines 43-51, `provides = ("EQ_CARGO_SCOOPS")`). A damaged scoop is stored as `EQ_FUEL_SCOOPS_DAMAGED`, which provides nothing, so the pod falls through to the normal collision and takes damage (PD-05 stays the path).

**Wegolite host:** `resolveCollisions` → `runContactCalls(count, contacts, call)`; the per-pair `call` returns `true` for "collided" (removes the reverse entry) and `false` to leave the pair for the other side's turn. The scoop branch goes at the top of that callback and returns `false`, matching Oolite's `return NO` [ASSUMED: exact callback signature; confirm in `src/sim/combat/collide.ts` before writing the task]. `response.ts:17` carries the comment "No scoop branch (11035-11042, PD-05): rammed pods take damage." which this plan replaces.

**Frame note:** Wegolite's local forward is -Z (`src/sim/npc/dispatch.ts` header, "Every literal Oolite fallback vector built from `kBasisZVector` or `z = 1.0` ... has its z negated"), so `v_forward` and `v_up` come from the Wegolite basis, not Oolite literals.

### Pattern 3: The tractor stage (shared by player and NPC haulers)
**What:** `getTractoredBy:` (`ShipEntity.m:11210-11231`): return if already BEING_SCOOPED; `desired_speed = 0`; nullAI; `behaviour = BEHAVIOUR_TRACTORED`; status BEING_SCOOPED; target and owner = hauler; "Dibs!": every scanned scooper (ignoring unpowered) whose primary target is this pod gets `noteLostTarget`. A BEING_SCOOPED entity cannot collide (`Entity.m:1041`, `ShipEntity.m:1861`).

`behaviour_tractored:` (`ShipEntity.m:3729-3803`), per pod update:

```objc
desired_range = collision_radius * 2.0;
_destination = [hauler absoluteTractorPosition];          // position + rotate(normalOrientation, tractor_position)
if (distance < desired_range) { [self performTumble]; [self setStatus:STATUS_IN_FLIGHT]; [hauler scoopUp:self]; return; }
GLfloat tf = TRACTOR_FORCE / mass;                        // ShipEntity.h:94  #define TRACTOR_FORCE 2500.0f
Vector dv = vector_between([self velocity], [hauler velocity]);  moment = delta_t * 0.25 * tf;  velocity += moment * dv;
HPVector dp = HPvector_between(position, _destination);         moment = delta_t * 0.5 * tf;   velocity += moment * dp;
GLfloat d2 = HPmagnitude2(dp); moment = (d2 > 0.0) ? delta_t * 5.0 * tf / d2 : 0.0;           velocity += moment * dp;
lost_contact = distance > hauler->collision_radius + collision_radius + 250.0f;
if hauler is player and dialFuelScoopStatus is NOT_INSTALLED or FULL_HOLD -> lost_contact = YES;
on lost contact: status IN_FLIGHT, behaviour IDLE, thrust = maxThrust, frustration 0, owner = self, exit nullAI
```

Key facts: `[hauler velocity]` is `ShipEntity -velocity` = drift `velocity` + `thrustVector` (`ShipEntity.m:11163-11166`, `return vector_add([super velocity], [self thrustVector]);`), so the hauler's forward motion is included. `absoluteTractorPosition` (`ShipEntity.m:1400-1402`) uses `tractor_position = scoop_position * _scaleFactor` (`:483`). Player Cobra III `scoop_position = "0.0 -5.5 25.0"` [VERIFIED: third_party/oolite/Config/shipdata.plist:1342, `oolite_template_cobra3`]; NPC kinds have a compiled `scoopPosition` (e.g. adder `[0,-5.1,22.724]`, `src/content/generated/ships-npc.json`). The player hull's `scoop_position` and `aft_eject_position` exist only in the raw `extras` of `ships.json`, not in a typed field [VERIFIED: node inspection of `oolite_template_cobra3` — `shipDef` keys are `energyRecharge fuel materials maxCargo maxFlightPitch maxFlightRoll maxFlightSpeed model roles smooth subentities thrust`; `extras` holds `aft_eject_position` and `scoop_position`], so the player's two vectors need a typed constant (with the z negation) or a schema field.

For the pod (barrel: mass 993.37, radius 5.80 [VERIFIED: src/content/generated/ships-debris.json, `"key":"barrel","mass":993.3700561523438,...,"radius":5.798625946044922`]) `tf ≈ 2.517`; the spring rate `0.5 tf ≈ 1.26 s⁻²` (period about 5.6 s), relative-velocity damping `0.25 tf ≈ 0.63 s⁻¹`; the capture radius is `2 × 5.80 = 11.6 m`.

**Wegolite host:** the debris pass `stepDebris` (`src/sim/world/step.ts:337`) already drifts every live cargo piece in ascending id; a pod with `nav.behaviour === "TRACTORED"` (the id exists in `BEHAVIOUR_IDS`, `src/sim/world/ids.ts`) runs the spring before its drift, and `ownerId` (existing field) holds the hauler. Add a hashed per-entity "being scooped" marker (or derive it from behaviour + owner) and exclude such pods from `gatherColliders` and from laser hits. Every new field is widen-only and pristine-omit. The escaped-tractor sanity check runs each update in Oolite (`ShipEntity.m:2395-2404`); port it in the same pass.

`scoopUpProcess:` (`ShipEntity.m:11250-11370`): full hold (`max_cargo && [cargo count] >= [self maxAvailableCargoSpace]`) → pod back to IN_FLIGHT, return; `CARGO_RANDOM` resolves commodity and amount; the player gets `[UNIVERSE describeCommodity:co_type amount:co_amount]` for 4.5 s after `clearPreviousMessage`; `[cargo insertObject:other atIndex:0]`; status IN_HOLD; AI message `CARGO_SCOOPED`, then `HOLD_FULL` if now full (player: `hold-full` message for 4.5 s and a sound, `PlayerEntity.m:5154-5158`); script event `shipScoopedOther` always; scanned scoopers targeting the pod lose it; the pod leaves the universe. `describeCommodity` (`Universe.m:4008-4048`) prints `"%d %@ %@"`: amount, unit word (descriptions.plist:1907-1912 singular/plural ton, kilogram, gram), commodity name.

### Pattern 4: Jettison (player and NPC share `dumpItem`)
**Pacing and refusal:**
- `dumpCargoItem:` (`ShipEntity.m:10866-10900`): `if (([cargo count] > 0) && ([UNIVERSE getTime] - cargo_dump_time > 0.5)) // space them 0.5s or 10m apart`; preferred `nil` → index 0; after `dumpItem:` → `[cargo removeObjectAtIndex:i]; [self broadcastAIMessage:@"CARGO_DUMPED"];` then `checkScannerIgnoringUnpowered` and `cargoDumpedNearby(jetto, self)` on every scanned ship.
- Player `dumpCargo` (`PlayerEntity.m:5928-5942`): `if (flightSpeed > 4.0 * maxFlightSpeed)` → `hold-locked` message for 3.0 s, return; else super, then `commodity-ejected` for 3.0 s (forceDisplay) and the jettison sound.
- Input (`PlayerEntityControls.m:1465-1478`): dump is checked every frame while held (`if (checkKeyPress dump && [cargo count] > 0) [self dumpCargo];`), so a held key dumps one pod per 0.5 s; rotate is edge-triggered.

**Strict inequality in ticks:** `> 0.5` at `DT = 1/120` means `tick - cargoDumpTicks > 60` (61 ticks, 0.508 s). Compare integer ticks, never a float product.

**Eject physics** (`dumpItem:`, `ShipEntity.m:10906-10988`, read this session):
```objc
double eject_speed = EXPECT_NOT([jetto crew] && [jetto isPlayer]) ? 20.0 : 100.0;   // 100 for cargo
double eject_reaction = -eject_speed * [jetto mass] / [self mass];
start = (0, 0, boundingBox.min.z - jcr);  start = aft_eject_position if defined;
v_eject = vector_normal(start);
while (start inside boundingBox grown by jcr) start += v_eject * jcr;
v_eject = rotate(normalOrientation, start); rpos = position + v_eject; v_eject = normal(v_eject);
v_eject.x += (randf() - randf()) / eject_speed;  // y, z likewise: 6 randf draws
vel = v_forward * flightSpeed + v_eject * eject_speed;
velocity += v_eject * eject_reaction;               // the ship's drift reaction
cargo: jetto_roll, jetto_pitch = ((ranrot_rand() % 1024) - 512.0) / 1024.0; quaternion_set_random (4 Ranrot)
[jetto setTemperature:[self randomEjectaTemperature]];  scanClass CLASS_CARGO;  cargo_dump_time = now
```
Player Cobra III `aft_eject_position = "0.0 -13.25 -23.8"` [VERIFIED: third_party/oolite/Config/shipdata.plist:1228, inside `"oolite_template_cobra3" =` at line 1226]. NPC records do not carry a compiled `aftEjectPosition` today [VERIFIED: ships-npc.json key list has `scoopPosition` but no aft eject field], so NPC dumps need the content schema (`src/content/schemas/ship-npc.ts`) widened and the assets regenerated, or use Oolite's default `(0, 0, bbox.min.z - jcr)` per kind (a FIDELITY row if so). Player reaction: `100 × 993.37 / 214,737.69 ≈ 0.463 m/s` (`PLAYER_MASS_KG = 214_737.6875`, `src/sim/combat/constants.ts:171`).

**RNG:** use a new stateless purpose, forked per dump: `mix32(forkSeed(worldSeed, shipId, "eject"), tick >>> 0)`, mirroring the internal-damage pattern (`src/sim/combat/internal-damage.ts:140-145`). One dump per ship per tick at most (the 0.5 s spacing), so `(shipId, tick)` is unique. Purpose codes are append-only [VERIFIED: src/sim/rng.ts:125-138: "`world: 1, ai: 2, combat: 3, cargo: 4, damage: 5, pod: 6, scoop: 7, repop: 8, inj: 9, pop: 10, hold: 11,`"], so the new purpose takes code 12. Take the 6 jitter draws only; the tumble (roll, pitch, random orientation) and temperature draws are not taken, consistent with "Tumble is render-side (D-03)" and "randomEjectaTemperature not taken (D16-24)" in `src/sim/world/debris.ts` (one FIDELITY row extends those).

**Pod amount bound:** `MAX_POD_AMOUNT = 255` [VERIFIED: src/sim/world/limits.ts:229-234, doc: "Oolite's largest drawn amount is 34 (`Universe.m:3990-3994`); this keeps a corrupt value out of the hash."]. A jettisoned kg pod holds up to 1,000 and a g pod up to 1,000,000, so widen to `GRAMS_PER_POD` (1,000,000) as a widen-only v5 amendment before the first player dump; otherwise the sanitiser clamps the pod and silently destroys cargo.

**Entity cap:** at `MAX_ENTITIES = 256` (`src/sim/world/ids.ts:61`) `spawnEntity` refuses. Recommend: refuse the dump (pod stays in the hold, no `commodity-ejected`, no spacing update), with a FIDELITY row (Oolite's cap is 2048, so it practically never refuses).

**Broadcast:** `cargoDumpedNearby` goes to the dumper's scanner list ignoring unpowered (`WorldView.scanner(self, true)`, `src/sim/world/view-impl.ts:856-894`), delivered like `broadcastComms` (`src/sim/world/comms.ts`, scan + `postAiEvent`). The player is the dumper for LAW-06, so the scan must accept `PLAYER_ID` as origin [ASSUMED: verify `scanner()` handles the player id]. `CARGO_DUMPED` is a plist-AI message; no ported tree consumes it [ASSUMED: rg for `CARGO_DUMPED` in `src/sim/ai` before deciding to skip it with a row].

**Fleeing:** set `cargoDumpTicks = tick` on every dump; `fleeingInputsAtStart` replaces `cargoDumpedSinceShot: false` (`src/sim/sim.ts:237-240`, comment "No jettison before Phase 24, so CARGO is unreachable") with `cargoDumpTicks !== null && cargoDumpTicks > lastShotTicks` (Oolite `cargo_dump_time > last_shot_time`, `PlayerEntity.m:3086-3087`).

### Pattern 5: D-04 confirmation in the app layer
The sim sees only confirmed input: a held `jettison` flag in the input frame (like `fire`) and a `rotateCargo` command. The guard lives in the app (or the input controller):
- Torus first: the app checks the same pure predicate the sim uses (`flightSpeed > 4 × maxFlightSpeed`, exported from the sim) and, when locked, shows `hold-locked` with no arming. The sim also enforces it (authoritative) and emits `cargoEjectLocked`.
- Empty hold: nothing (Oolite gates on `[cargo count] > 0`).
- Unarmed: the first press edge shows "Press Shift+D again to jettison [commodity]." (index-0 commodity, key label from the current binding) and arms a 3 s window; it forwards nothing.
- A second press edge inside 3 s confirms; while held the flag goes to the sim every tick (the sim paces 0.5 s).
- Armed state lasts while `cargoJettisoned` events arrive at most 10 s apart; measure in sim time from the event's tick, not wall time, so pause and a hidden tab behave.

**Determinism:** the guard is outside `stepSim`; cadence and replay tests drive `stepSim` with input frames, so the 30/60/144 Hz hash is unaffected as long as the sim's own pacing uses ticks. The guard is neither hashed nor saved. Pin it with a pure unit test (state machine over press edges and event ticks) and one browser spec.

**Input resolver facts that change D-03's wording:** `SHIFT_VARIANT_ACTIONS` maps a plain action to its Shift variant (`stationLeft: "stationSellMax", stationRight: "stationBuyMax"`) and the variants have no binding of their own [VERIFIED: src/input/actions.ts:334-340]. D has no plain flight action, so a "variant of D" cannot fire, and a variant is not separately rebindable. `SHIFT_REQUIRED_ACTIONS` (today only `"dockingComputer"`, `src/input/actions.ts:324-326`) carries its own binding and fires only with Shift; on Shift+R the resolver fires only the shift-required action, so ident stays on plain R [VERIFIED: src/input/keyboard.ts:226-245]. Recommendation: `jettison` (`KeyD`) and `rotateCargo` (`KeyR`) join `SHIFT_REQUIRED_ACTIONS`, flight context, with labels in `ACTION_LABELS`. Two keyboard facts the plan must handle: auto-repeat is dropped (`if (repeat) return true;`, keyboard.ts:221) and a Shift chord is never added to the held set (`if (!useShift) held.add(code);`, keyboard.ts:247), so a held Shift+D needs held tracking for shift-required actions (and its release on Shift or D keyup). The CONTEXT text naming `SHIFT_VARIANT_ACTIONS` should be read as "the existing Shift mechanism"; flag this to the owner only if they meant the variant semantics literally.

### Pattern 6: NPC hold (D-08) — stateless initial draw plus stored deltas
**Today:** `entity.cargo` is a capsule count (0..200), the AI reads `holdComposition` (a stateless "hold" fork draw of `count = entity.cargo`, `src/sim/world/view-impl.ts:1007-1041`), and a kill releases pods whose contents come from a separate stateless "pod" fork, the k-th survivor taking the k-th draw (`podContentsOf`, `src/sim/world/debris.ts`). Oolite instead keeps one real `cargo` array: `releaseCargoPodsDebris` (`ShipEntity.m:7814-7879`) walks `jetsam[i]` of that array, so the pod a capsule index releases is the hold's pod at that index.

**Recommendation (narrowest faithful change):**
1. One initial hold per NPC: `initialHold(entity) = drawPodContents(kind, fork("hold", id), goods, market, initialCount)`. Keep the "hold" fork, so AI fixtures that read `holdComposition` keep their values; the release switches from "pod" to the same list (debris contents goldens move once).
2. Stored deltas on the entity (widen-only, pristine-omit): `holdScooped: HoldPod[]` (pods inserted at index 0, most recent first) and `holdDumped: number` (pods removed from the front of the initial list). Current hold = `[...holdScooped, ...initialHold.slice(holdDumped)]`. A dump takes `holdScooped[0]` when present, else increments `holdDumped`. This is exact for Oolite's two operations (insert at 0, remove at 0); NPCs take no internal cargo damage in Oolite (`takeInternalDamage` is a `PlayerEntity` method, `PlayerEntity.m:6097-6115`).
3. `entity.cargo` becomes derived (`initialCount - holdDumped + holdScooped.length`), or stays stored with an invariant test; either way the `npc-cargo-after-spawn-tripwire` is retired by a positive invariant test, not loosened.
4. The release iterates the current hold by capsule index (Oolite's `jetsam[i]`), fixing the k-th-survivor mapping (same re-pin).
5. NPC scoop capability: roll `has_scoop` with Oolite's fuzzy rule (`randf() < probability`, `OOCollectionExtractors.m:1143-1163`; `ShipEntity.m:338-339`, `if ([shipDict oo_fuzzyBooleanForKey:@"has_scoop"]) [self addEquipmentItem:@"EQ_FUEL_SCOOPS" ...]`) on the registered but unused stateless "scoop" purpose (code 7, doc "the spawn-time roll for a scoop fitting (Phase 22)"), forked per entity id, so nothing new is stored and no populated-world hash moves until a scoop happens. Today `hasScoop: record.hasScoop === true || record.hasScoop === 1` [VERIFIED: src/sim/npc/stats.ts:278] turns 0.95 into false; measured distribution in `ships-npc.json`: `0` for 6 kinds, `1` for 11, `0.949999988079071` for 9 (anaconda, anaconda-pirate, cobra3-alternate, cobra3-trader, cobramk1, cobramk1-alt, ...), `0.99` asp, `0.75` boa and boa-pirate. No FIDELITY row records this; the fix makes it faithful (note the earlier silent divergence in the SUMMARY). The `view.equipment()` answer for `EQ_FUEL_SCOOPS`/`EQ_CARGO_SCOOPS` (`view-impl.ts:955-968`, `shipKindOf(entity)?.hasScoop`) must switch to the per-entity roll, which changes `conditionCanScoopCargo` answers for 0.75–0.99 kinds; AI replay fixtures that hit it may move.
6. NPC dump schedule: OOJS `ship.dumpCargo(count)` dumps one now and schedules the rest with `performSelector:@selector(dumpCargo) afterDelay:0.75 * i` (`OOJSShip.m:2157-2192`). Store `dumpPending` (count left) and `nextDumpTick` on the entity (widen-only, pristine-omit); 0.75 s = 90 ticks, which also clears the 0.5 s spacing. `behaviourPayOffPirates` (`oolite-priorityai.js:3455-3462`) calls `this.ship.dumpCargo(cargodemand)`.

**Alternative rejected:** storing every NPC's full pod list at spawn — it changes every trader's hash and snapshot size (up to 200 pods × 256 entities) for no behavioural gain.

### Pattern 7: NPC collection (AI-12, salvage todo)
- `performCollect` → `BEHAVIOUR_COLLECT_TARGET` (`ShipEntityAI.m:359-363`), steered by `behaviour_intercept_target:` (`ShipEntity.m:2513-2515`). The COLLECT half (`ShipEntity.m:3827-3880`): target not `CLASS_CARGO` or `CARGO_NOT_CARGO` → `noteLostTargetAndGoIdle`; slowdown/eta arithmetic; `desired_speed += target_speed` with a lost-target exit when `target_speed > maxFlightSpeed`; `desired_speed` capped at `maxFlightSpeed` ("never use injectors for scooping"); `_destination = target->position; desired_range = 0.5 * target->collision_radius; trackDestination`; frustration ±; then the shared `hasProximityAlertIgnoringTarget:YES` / `avoidCollision`. Wegolite's `intercept.ts` header already says "Only the INTERCEPT half is ported; BEHAVIOUR_COLLECT_TARGET (3827-3880) is AI-12", and `trackDestination`, `noteFrustration`, `noteLostTargetAndGoIdle` exist in `src/sim/npc/track.ts` / `target.ts`.
- The collector's contact with the pod runs Pattern 2 (`canScoop` for NPCs: in front only), then Pattern 3; `scoopUpProcess` inserts into the NPC's `holdScooped`.
- Salvage predicates read `s.commodity` (the view gains the pod's commodity) in place of `SALVAGE_POD_COMMODITY` (`conditions-pirate.ts:77`); `behaviourCollectSalvage` (`oolite-priorityai.js:2882-2889`) runs standard responses + `shipScoopedOther` + `performCollect`; `shipScoopedOther` (`:5602-5610`) communicates `oolite_scoopedCargo`, sets `oolite_cargoDropped = null`, reconsiders. The predicate also needs `s.velocity.magnitude()` while `BodyView` exposes only `speed` [VERIFIED: src/sim/world/view.ts:35-48]. `BodyView.speed` is `entity.speed` (`src/sim/world/view-impl.ts:478-485`), which `spawnCargoPiece` leaves at 0 for a pod whose motion is in `velocity` (`debris.ts:880-908`) [VERIFIED], so the two do not agree for a drifting pod; plan 24-14 adds `BodyView.totalSpeed` (Oolite's `[entity speed]`, the magnitude of the total velocity) and the predicate reads it (corrected by plan review rounds 2 R2-1 and 3 R3-10).
- Demand met: `cargoDumpedNearby` → `++oolite_cargoDropped` on the watching pirate (`:4998-5009`, ported as `standardCargoDumpedNearby`, `responses.ts:644-656`); `conditionCargoDemandsMet` (`:2028`) compares it with the demand; `configurationForgetCargoDemand` (`:4794-4816`) zeroes every group member's counter (the existing value-0 cross-ship write). Nothing new is needed beyond the producer — plus a fixture that drives a full demand → dump → break-off.

### Pattern 8: Fuel Scoops at F3, scanner, HUD
- F3: add `EQ_FUEL_SCOOPS` to `VISIBLE_EQUIPMENT_KEYS` (`outfitting.ts:81`), `SINGLE_INSTANCE_KEYS` (`:100`) and `DAMAGEABLE_EQUIPMENT_KEYS` (`:118`; the repair door and the save allow-list read it). Compiled record [VERIFIED: src/content/generated/equipment.json:143-151]: `"damageProbability": 1`, `"key": "EQ_FUEL_SCOOPS"`, `"name": "Fuel Scoops"`, `"price": 5250`, `"priceUnit": "decicredits"`, `"techLevel": 5`. The player's scoop fact for the sim comes from the profile each tick (installed and not damaged), like the internal-damage facts.
- Scanner: Oolite colours `CLASS_ROCK` and `CLASS_CARGO` with `cargo_color = { 0.9, 0.9, 0.9, 1.0 }` (`ShipEntity.m:5580`, switch at `:5654-5657`). Contacts today exclude debris (`src/sim/world/contacts.ts:68-76`, D16-26 "deferred with scooping (CBT-11)"); add pods and plates as cargo contacts with a new HUD colour constant beside `HUD_SCANNER_NEUTRAL_COLOR` (`src/render/hud/draw.ts:66-90`). Ships scanning for salvage already see pods through `WorldView.scanner`.
- HUD scoop status (`hud.plist:60-62`, `drawScoopStatus:`) is not drawn by Wegolite (no `scoop` in `src/render/hud`); out of scope unless the owner wants it — record a row or leave it with the HUD-differences todo.
- Draw calls: pods are already instanced per (model, primitive) in `src/render/bodies/debris.ts`; the scanner is a 2D canvas. Re-measure the anarchy spec on the remote (`tests/e2e/anarchy.spec.ts`, budget 80 since D14 of 2026-11-27, `tests/e2e/helpers/budgets.ts:25`, raised from 50; last measured 39/42 per the instancing todo; corrected by plan review round 2 R2-11) with pods present; if it fails, the instancing todo's plan 21-18 runs before any budget raise.

### Pattern 9: Save v6 shape (Plan 1)
Recommended fields added to the v5 strict schema (version literal 6):
- `legalStatus: int ≥ 0` and `kills: int ≥ 0` (from `PlayerCombatState.standing`); written as 0 in this phase.
- `pods: Array<{ commodity: CommodityKey; amount: int }>`, ordered (index 0 = eject position), `max` = the largest hold (35 pods with the cargo bay and no berths).

Validators (`validateSaveSemantics`): `pods` must be empty in `docked` mode (D-02); in `inFlight`, `pods.length ≤ capacityPodsFor(equipment, berths)`; each pod's amount within its unit (t: 1 [ASSUMED: confirm `drawPodContents` and Oolite `getRandomAmountOfCommodity` give 1 for tons, `Universe.m:3977-3995`]; kg: 1..1,000; g: 1..1,000,000); in flight the manifest holds only the safe (t: 0, kg ≤ 499, g ≤ 499,999), docked the existing `usedPods > capacityPods → corrupt` check stays. Commodity keys go through the existing key pattern (`COMMODITY_KEY_PATTERN = /^(?!__proto__$)[a-z0-9_]*$/`, limits.ts).

Remove `LEGACY_BERTH_ALIAS` (`"EQ_PASSENGER_BERTH"`, save.ts:402) and `LEGACY_MISSILE_ALIAS` (`"EQ_MISSILE"`, save.ts:405) read tolerance and `effectiveCount` folding in `profileFromSave`; replace `tests/guards/legacy-equipment-alias.test.ts` with a guard that the strings never appear in a save path. Re-measure `MAX_SAVE_CHARS = 65_536` (save.ts:102; measured 46,796 at v5 maxima per the save header): 35 pods at the longest commodity key and 7-digit amounts add about 35 × ~45 chars ≈ 1.6 kB [ASSUMED estimate; measure]. Update the save header ("No entity, combat, law or cargo cost-basis field exists in the save") to say which combat/law fields v6 carries. Only the in-flight producer (post-arrival save) writes pods; `restoreFromSave` puts them into `combat.hold`.

### Pattern 10: One F5 component (D-07, D-07a, D-07b)
Unit tests run in Node with no DOM (`vitest.config.ts`: every project `environment: "node"`), so the "same model, same rendering" pin needs a pure layer plus a browser check.

Recommended structure:
- `src/ui/status-panel.ts` exports `createStatusPanel(doc: Document): { readonly root: HTMLElement; render(model: StatusModel): void; setPage(page: 1 | 2): void }`. It owns the only F5 markup, built from one `<template id="status-panel">` in `index.html` (moved out of `#docked`, lines 2057-2080, keeping every `data-*` hook: `data-station-subnav="status"`, `data-field="status-page"`, `data-status-page`, `data-status-fields`, `data-status-equipment`, `manifest-cargo`, `manifest-cabins`, `data-manifest-rows`, `manifest-empty`) and the renderer moved verbatim from `renderStatus` (`src/ui/station.ts:361-385`) with every query scoped to `root`.
- The docked station UI mounts one instance into its status host (the tab strip and station footer stay in `station.ts`); `src/ui/flight-status.ts` mounts a second instance into a new `#flight-status` overlay, opened and closed like `#chart`. The CSS selector `#station-screen[data-screen="status"] [data-station-panel="status"]` (index.html:257) must be rewritten so the panel styles are not scoped to the station screen.
- Model: `buildStatusModel` gets the live alert condition (Green/Yellow/Red in flight, `DOCKED_CONDITION` docked) and a merged manifest (`manifestWithPods(profile.cargo, combat.hold)` per commodity).
- Frame loop: copy the chart-open branch (`src/app/session/frame-loop.ts:163-193`: drain overlay actions, drop flight input, `simDriver.advanceBehind(delta)` in flight, redraw) for an open F5 overlay; F5/Digit5 get a flight-context action (a new `flightStatus` action, or `stationStatus` extended to `flight` — a new action is cleaner because station actions carry station semantics). An arrival or dock behind the overlay closes it as the chart does (`event-router.ts:270-275`).
- Tests: (a) a guard (source-text, `tests/guards/`) that `index.html` has exactly one status-panel template and no `data-station-panel="status"` copy, and that `renderStatus` is defined once under `src/ui`; (b) a Node test of `buildStatusModel` with pods + safe merged and the live condition; (c) a Playwright spec that renders the same `StatusModel` through both mounts (test hook) and compares the panels' normalised `innerHTML`, plus a flight F5 smoke (opens with F5 in flight, the world keeps stepping, no buy/sell action fires).

### Anti-Patterns to Avoid
- **Re-deriving the hold from the profile each tick** once pods can be reordered: order is state.
- **Merging scooped pods into `profile.cargo` at scoop time:** contradicts D7/D-01.
- **Float time for the 0.5 s spacing:** use integer ticks with Oolite's strict `>`.
- **Drawing jettison jitter from the "combat" stream:** another ship's draw would shift; use a stateless per-(ship, tick) fork.
- **Putting the D-04 guard state in the sim or the save.**
- **Loosening a tripwire** (`npc-cargo-after-spawn`, `salvage-predicates`, `player-flee-cargo`): replace each with positive cases in the plan that consumes it.
- **Copying the F5 markup into the flight overlay** (D-07b forbids).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Pod contents for any NPC source | a new commodity sampler | `drawPodContents` (`src/sim/world/debris.ts`) | One goods sampler already shared by AI view and release |
| Hold capacity | a new counter | `capacityPodsFor`, `availablePods`, `holdPodsUsed` (`src/sim/economy/cargo.ts`) | Already `maxAvailableCargoSpace` |
| Launch pod order | a new sort | `holdPods` logic → generalise into `loadCargoPods` | Already matches Oolite order for CBT-08 |
| Jump blockage test | a new distance rule | `isWitchspaceBlocked` via `createShipField(...).blocks/blockingShip` + debris masses | Already strict `0.1 m > d²` and `d² < range²` |
| Scan + event delivery | a new broadcast | `WorldView.scanner` + `postAiEvent` (as `broadcastComms`) | Scan order and MAX_SCAN_NUMBER already Oolite's |
| Steering toward a pod | a new steer | `trackDestination`, `noteFrustration`, `avoidCollision` | Ported and fixture-pinned |
| Save validation | ad-hoc checks | the single zod schema + `validateSaveSemantics` for read and write | D-11 pattern |
| Messages | new toast UI | `messages.clearPrevious()` + `messages.enqueue(text, seconds)` | Existing HUD queue |

**Key insight:** nearly every mechanic has an existing Wegolite seam; the new code is the glue Oolite puts in `scoopUpProcess`, `behaviour_tractored`, `dumpItem` and `behaviour_intercept_target`'s collect half.

## Runtime State Inventory

The phase changes the save format and hashed state (a migration-like change), so:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | IndexedDB saves at schema v5 on players' browsers (alpha, no players per memory note) | None: v5 becomes `corrupt` by design (no migration, SAVE-11); the title screen's corrupt-save path handles it |
| Live service config | None — static client, no backend | None |
| OS-registered state | None | None |
| Secrets/env vars | None touched | None |
| Build artifacts | `src/content/generated/ships-npc.json` (if `aftEjectPosition` is compiled), drift checksums | Regenerate with `docker compose run --rm assets`; `assets:check` must pass; keep `third_party/oolite/CHECKSUMS.sha256` honest (no new vendored file expected) |

## Common Pitfalls

### Pitfall 1: The hauler velocity omits forward speed
**What goes wrong:** the tractor spring's damping term uses `[hauler velocity]`, which in Oolite includes `thrustVector` (`ShipEntity.m:11163-11166`). Using only the drift velocity makes pods lag a moving player and drop out at 250 m. **Avoid:** build the hauler velocity as drift + forward × speed for the player and NPCs; a fixture with the player at 0.5 × max speed scooping a pod ahead.

### Pitfall 2: Pod amounts clamped by `MAX_POD_AMOUNT`
**What goes wrong:** a jettisoned 1,000 kg pod is sanitised to 255. **Avoid:** widen first (Plan with jettison), add a test that dumps a 1,000 kg and a 1,000,000 g pod and re-scoops them unchanged.

### Pitfall 3: Shift chords are not held
**What goes wrong:** `if (!useShift) held.add(code)` means a held Shift+D fires once; the 0.5 s repeat never happens. **Avoid:** track held shift-required actions; release on keyup of either key and on blur.

### Pitfall 4: Scoop geometry sign errors from the frame flip
**What goes wrong:** Oolite's "in front" (`v_forward · loc ≥ 0`) and "underside" (`v_up · loc ≤ 0`) tests and the eject/scoop positions use +Z forward; Wegolite's forward is -Z. **Avoid:** fixtures from the Oolite reference container or hand-computed cases for a pod ahead-below (scoops), ahead-above (player refuses, NPC scoops), behind (refuses).

### Pitfall 5: Tractored pods still collide or take laser hits
**What goes wrong:** Oolite's BEING_SCOOPED entity cannot collide; if Wegolite leaves it in `gatherColliders` the pod hits the hull at capture. **Avoid:** exclude in collider gathering and laser target candidates; a test where the spring brings the pod inside the hull radius without damage.

### Pitfall 6: Golden churn not measured
**What goes wrong:** the NPC hold unification moves debris contents goldens; the `has_scoop` roll changes `conditionCanScoopCargo`; pay-off dumps and salvage collection change the populated fight goldens. **Avoid:** one re-pin per cause with the cause measured (standing approval: Node = browser, cause measured); test re-pin questions go to model consensus.

### Pitfall 7: Entity cap during dumps
**What goes wrong:** a trader paying off a 15-pod demand next to a busy fight can hit 256. **Avoid:** refuse the dump (pod stays held) and keep the dump schedule pending; re-run the Phase 23.1 soak rule before pinning fight goldens (CONTEXT inherited decision).

### Pitfall 8: Wrecks also block a jump in Oolite
**What goes wrong:** `checkShipsInVicinityForWitchJumpExit` is class-free over `isShip` entities (`ShipEntity.m:12498-12531`), so wreckage (mass 2,678–6,318 kg, blocking within about 16–25 m) also blocks; D-06 names only pods and plates. **Avoid:** ask the owner (open question 1); if not ported, add a FIDELITY row.

### Pitfall 9: Message overlap
**What goes wrong:** Oolite clears the previous message for scoop (`clearPreviousMessage` then 4.5 s) and uses `forceDisplay` for `commodity-ejected` (3.0 s); the D-04 prompt and `ready-to-eject` (3.0 s) can stack. **Avoid:** mirror the durations and clears; durations: scoop 4.5, hold-full 4.5, ejected 3.0, ready 3.0, hold-locked 3.0.

## Code Examples

### Sim-side jettison step (sketch; names ASSUMED except where cited)
```typescript
// Source: ShipEntity.m:10866-10900, 10906-10988; PlayerEntity.m:5928-5942
const DUMP_SPACING_TICKS = 60; // 0.5 s at DT = 1/120; Oolite's test is strict `> 0.5`
export function tryPlayerJettison(s: JettisonContext): void {
  if (s.hold.length === 0) return;
  if (s.flightSpeed > 4 * s.maxFlightSpeed) { s.emit({ kind: "cargoEjectLocked" }); return; }
  if (s.combat.cargoDumpTicks !== null && s.tick - s.combat.cargoDumpTicks <= DUMP_SPACING_TICKS) return;
  const pod = s.hold[0];
  const rng = forkEject(s.worldSeed, PLAYER_ID, s.tick);          // new stateless purpose, code 12
  const spawned = spawnDumpedPod(s.world, pod, ejectFrame(s, rng)); // 6 jitter draws only
  if (spawned === undefined) return;                                  // entity cap: pod stays held (FIDELITY row)
  s.hold.shift();
  s.applyReaction(-100 * POD_MASS / PLAYER_MASS_KG);                  // velocity += v_eject * eject_reaction
  s.combat.cargoDumpTicks = s.tick;
  broadcastCargoDumped(s.world, PLAYER_ID, spawned);                  // cargoDumpedNearby to scan(ignoreUnpowered)
  s.emit({ kind: "cargoJettisoned", commodity: pod.commodity, tick: s.tick });
}
```

### Rotate cargo (Oolite `rotateCargo`, `PlayerEntity.m:5944-5975`)
```typescript
// Move index 0 to the end until the commodity changes or n rotations; message "Ready to eject [commodity]."
// then move the remaining pods of the same (new front) commodity to the end, as Oolite does.
// Re-read the Oolite body when writing the task: the second loop's exact rule decides the final order.
```

### NPC current hold (D-08 recommendation)
```typescript
// One fork ("hold"), stored deltas only; pristine-omit when both are empty/zero.
export function currentHold(e: Entity, initial: readonly HoldPod[]): HoldPod[] {
  return [...e.holdScooped, ...initial.slice(e.holdDumped)];
}
export function dumpFront(e: Entity, initial: readonly HoldPod[]): HoldPod | undefined {
  if (e.holdScooped.length > 0) return e.holdScooped.shift();
  const pod = initial[e.holdDumped];
  if (pod !== undefined) e.holdDumped += 1;
  return pod;
}
```

## State of the Art

| Old Approach (Wegolite today) | Current Approach (Phase 24) | Impact |
|--------------|------------------|--------|
| Hold = `profile.cargo` only; pods re-derived per tick for internal damage | Sim-owned ordered pod list in flight; safe in profile | Jettison/scoop order exact; internal-damage goldens unchanged at launch |
| Rammed pods always take damage (PD-05 row) | Scoop branch first when the scooper qualifies | PD-05 row narrows to "no scoop / full hold / wrong side" (faithful) |
| NPC hold and release on two forks | One fork + stored deltas | Debris goldens re-pin once |
| `has_scoop` `=== 1` | Fuzzy roll on "scoop" fork | Traders with 0.95 now scoop (faithful) |
| Pods off scanner | Grey cargo contacts | D16-26 gap closes |
| F5 docked only, markup in `#docked` | One component, two mounts | Single change point |

## FIDELITY rows to add, close or amend

**Close or turn faithful:**
- E-22 blockage half (FIDELITY.md:39, "Pods and plates never block a completing jump and never mass-lock; ... (D-08)"): split; blockage becomes faithful, mass-lock half stays faithful. Update `ship-field.ts` header (lines 41-46).
- PD-05 / CBT-18 row (FIDELITY.md:174, "scooping is out of phase, so the `canScoop` branch is not ported"): amend to faithful scoop branch.
- Pay-off row (FIDELITY.md:241, "NPC `dumpCargo` releases no pod before Phase 24"): faithful.
- Player `isFleeing` CARGO branch (FIDELITY.md:245, E-329): faithful.
- Pirate salvage (FIDELITY.md:257, E-342): faithful.
- Trader hold for the AI's profit test (FIDELITY.md:324): amend to the unified hold.
- D16-26 debris off scanner (wherever recorded; rg in FIDELITY found no "scanner" debris row text — locate by the D16-26 reference in `contacts.ts:68-76`).

**Add (divergences):**
1. D-04 jettison confirmation (reason from CONTEXT).
2. D-07a, one row each: "Status" heading with Commander/Ship labelled rows; labels without colons; equipment beside fields, no paging; status/manifest as pages 1/2 with subnav (Oolite two screens, "Ship's Manifest"); cargo in one column; no ANA "(next: ...)" form; no in-flight/red-alert background.
3. Dumped-pod tumble, orientation and temperature draws not taken (extends D-03/D16-24).
4. Dump refused at the entity cap (pod stays in the hold).
5. NPC aft eject position default, only if `aft_eject_position` is not compiled for NPC kinds.
6. Wreck jump blockage, only if the owner keeps it out (open question 1).
7. Any D-05 text changed under the newcomer rule (one row per text).
8. Shift+D / Shift+R as shift-required own bindings, only if the reviewers judge it a divergence (Oolite's keyconfig also binds the key with a Shift flag, so likely faithful).
9. HUD fuel-scoop status indicator not drawn (or leave in the HUD-differences todo).

## Recommended plan split and order

| # | Plan | Depends on | Notes |
|---|------|-----------|-------|
| 24-01 | Save v6 shape: `legalStatus`, `kills`, ordered `pods`; validators; alias retirement + guard; `MAX_SAVE_CHARS` re-measure; producers write empty pods | — | First plan per ROADMAP; persistence → `verify-full` at phase gate |
| 24-02 | Jump blockage for pods/plates (D-06): debris masses into `shipMasses`; blocker names "Cargo container" / "Metal fragment" (`shipdata.plist` names) | — | Independent; can run in wave 1 |
| 24-03 | Player hold as pods: `loadCargoPods`/`unloadCargoPods`, `combat.hold` + `cargoDumpTicks` segments, launch/dock wiring, internal damage reads stored list, in-flight save producer, `MAX_POD_AMOUNT` widen | 24-01 | fast-check merge property |
| 24-04 | Fuel Scoops at F3 (visible, single, damageable, repair, allow-list) + player scoop fact | 24-01 | |
| 24-05 | Scoop pipeline: `canScoop` in collide callback, `getTractoredBy` + dibs, tractor step, `scoopUpProcess` (player hold), events/messages, collider and laser exclusion | 24-03, 24-04 | Cadence test 30/60/144 |
| 24-06 | Jettison + rotate: input (shift-required, held), D-04 guard (app), eject physics + "eject" fork, reaction, broadcast, fleeing CARGO; retire player-flee tripwire | 24-03 | |
| 24-07 | NPC hold unification (D-08) + `has_scoop` fuzzy roll + NPC dump schedule + pay-off dump; retire npc-cargo tripwire; debris re-pin | 24-06 (shared dumpItem) | 20-seed run by hand |
| 24-08 | NPC collect: COLLECT_TARGET, salvage predicates, `behaviourCollectSalvage`, `shipScoopedOther`; LAW-06 break-off fixture; retire salvage tripwire; reachability | 24-05, 24-07 | 20-seed run by hand |
| 24-09 | Pods on scanner + draw-call re-measure (remote) + message timing audit | 24-05 | load `threejs-performance` |
| 24-10 | Shared F5 component + in-flight overlay + D-07a rows | 24-03 | load `playwright-best-practices` |
| 24-11 | Acceptance: populated scooping/jettison determinism scenario, entity-cap soak re-run, FIDELITY close-outs, `verify-full` remote | all | |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The collision callback in `collide.ts` returns `true`/`false` per pair as summarised and can host the scoop branch at its top | Pattern 2 | Scoop branch placement changes; low |
| A2 | `WorldView.scanner` accepts `PLAYER_ID` as origin for the broadcast | Pattern 4 | Need a player scan helper; low |
| A3 | No ported tree consumes `CARGO_DUMPED` | Pattern 4 | A missed AI message; low |
| A4 | `BodyView.speed` equals the drift magnitude for pods (salvage `velocity.magnitude()`) | Pattern 7 | Wrong salvage selection; medium |
| A5 | Tons pods always carry amount 1 | Pattern 9 | Validator rejects a legal save; medium — check `drawPodContents` |
| A6 | v6 save growth ≈ 1.6 kB | Pattern 9 | `MAX_SAVE_CHARS` re-measure catches it |
| A7 | Few existing goldens launch with cargo, so the `|hold:` segment moves few hashes | Pattern 1 | More re-pins |
| A8 | Pod list in `PlayerCombatState` survives a hyperspace jump unchanged | Pattern 1 | Pods lost on jump; check jump reset paths |
| A9 | The player's drift velocity field exists in `FlightState` for the eject reaction | Pattern 4 | Needs a field; medium |
| A10 | Shipdata positions are converted to Wegolite's -Z frame by negating z (as for weapon positions) | Patterns 3, 4 | Eject/scoop points mirrored; caught by geometry fixtures |

## Open Questions (RESOLVED)

1. **Wrecks and jump blockage (owner, fidelity).** Oolite's loop is class-free, so wreckage also blocks. D-06 names pods and plates. Recommendation: port wrecks too (fidelity default) with the same mass list; ask the owner in plain terms.
   RESOLVED: the owner decided D-06a (wrecks block a jump too, as Oolite); implemented in plan 24-03.
2. **D-03 wording (owner, confirm).** "Shift-variant mechanism" cannot bind D; recommend shift-required actions with their own rebindable bindings. Behaviour is what the owner asked for.
   RESOLVED: the owner decided D-03a (their own Shift-required actions, not SHIFT_VARIANT_ACTIONS); implemented in plan 24-11.
3. **Player hold home (model consensus if disputed).** `PlayerCombatState` vs a new `PlayerHoldState` with its own serialized line. Recommendation: inside `PlayerCombatState` (already pristine-omit, already reset at dock/launch, already hashed).
   RESOLVED: inside `PlayerCombatState` as the recommendation says, recorded as assumption A-01 in plan 24-01.
4. **NPC dump eject position (consensus).** Compile `aft_eject_position` for NPC kinds (content schema + assets regen) vs Oolite's default. Recommendation: compile it (faithful).
   RESOLVED: compiled, as recommended; plan 24-12.
5. **Dump at entity cap (consensus).** Refuse and keep the pod (recommended) vs dump into the void.
   RESOLVED: refused and the pod kept, with a FIDELITY row; plan 24-10 (the refusals half of the split jettison work; the dump itself is plan 24-08).
6. **D-05 texts under the newcomer rule (planner).** "Cargo ejection system offline (speed too high)." and "Cargo hold full." read fine; `describeCommodity` output "1 ton Food" style may deserve review.
   RESOLVED: the planner checked every D-05 text against the newcomer rule and kept Oolite's texts unchanged, so no FIDELITY row: the scoop texts in plan 24-07, the jettison texts in plan 24-11.
7. **HUD scoop status indicator.** Not drawn today; leave with the HUD-differences todo or add a row.
   RESOLVED: excluded from this phase, stated as a prohibition in plans 24-07 and 24-17; it stays with the HUD-differences todo `2026-11-17-ui-flight-hud-differences-from-oolite.md`.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker | All tests and builds | yes | 29.9.3 | — |
| Docker Compose | All services | yes | 5.7.1 | — |
| Remote test machine | full suite, `verify-full`, Playwright, draw-call re-measure, 20-seed acceptance | per memory note (wrapper script) | — | none; local runs are targeted only |
| Oolite reference container | optional scoop-constant check | per memory note (`tools/oolite-reference/run-remote.sh`) | — | source-read constants (done) |
| Oolite checkout | source citations | yes (`/home/opencode/git/oolite`) | pin 7437f22 per FIDELITY | — |

**Missing dependencies with no fallback:** none.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.1 (Node environment), fast-check 4.11.0, Playwright 1.65.1 |
| Config file | `vitest.config.ts` (projects `unit`, `guards`, `lint-probes`), `vitest.acceptance.config.ts`, Playwright config |
| Quick run command | `docker compose run --rm test npx vitest run <file>` |
| Full suite command | `docker compose run --rm test` (remote), `docker compose run --rm verify-full` (remote, phase gate) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| SAVE-11 | v6 schema accepts maxima, rejects v5, pods empty when docked, capacity in flight, no alias tolerance | unit | `docker compose run --rm test npx vitest run tests/persistence/save-v6.test.ts` | ❌ Wave 0 |
| SAVE-11 | in-flight save round-trips the ordered pod list and standing | unit | `... tests/persistence/autosave.test.ts` | ✅ (extend) |
| CBT-11 | `loadCargoPods`/`unloadCargoPods` match Oolite cases; merge never exceeds capacity (property) | unit/property | `... tests/sim/economy/cargo-pods.test.ts` | ❌ Wave 0 |
| CBT-11 | `canScoop` geometry (front/below/above/behind), no scoop, damaged scoop, full hold | unit | `... tests/sim/combat/scoop.test.ts` | ❌ Wave 0 |
| CBT-11 | tractor spring capture, lost contact at 250 m, no collision while tractored | unit | `... tests/sim/combat/tractor.test.ts` | ❌ Wave 0 |
| CBT-11 | scooping world hash equal at 30/60/144 Hz | cadence | `... tests/sim/world/scoop-cadence.test.ts` | ❌ Wave 0 |
| CBT-11 | Fuel Scoops at F3: buy, damage, repair | unit | `... tests/ui/station-outfitting.test.ts` | ✅ (extend) |
| LAW-06 | jettison spacing (61 ticks), torus refusal, index-0 pod, eject velocity and reaction, broadcast | unit | `... tests/sim/combat/jettison.test.ts` | ❌ Wave 0 |
| LAW-06 | D-04 guard state machine (3 s, 10 s, torus first, empty hold) | unit | `... tests/app/jettison-guard.test.ts` | ❌ Wave 0 |
| LAW-06 | pirate demand → dumps → `cargoDemandsMet` → break-off | integration | `... tests/sim/ai/priority/pay-off.test.ts` | ❌ Wave 0 |
| LAW-06 | fleeing CARGO branch reachable | unit | `... tests/sim/combat/fleeing.test.ts` | ✅ (extend; tripwire retired) |
| AI-12 | COLLECT_TARGET steering, NPC scoop into hold, dibs | unit | `... tests/sim/npc/collect.test.ts` | ❌ Wave 0 |
| AI-12 | NPC hold deltas: dump/scoop/release use one list (invariant) | unit | `... tests/sim/world/npc-hold.test.ts` | ❌ Wave 0 |
| D-06 | pod/plate within threshold blocks; named; mass lock unchanged | unit | `... tests/sim/world/ship-field.test.ts` | ✅ (extend) |
| D-07 | F5 model with live condition and merged manifest | unit | `... tests/ui/station-status.test.ts` | ✅ (extend) |
| D-07b | both mounts render the same model identically; flight F5 opens, world steps | e2e | `docker compose run --rm e2e sh -lc "npm run build:e2e && npx playwright test tests/e2e/flight-status.spec.ts"` | ❌ Wave 0 |
| D-07b | one markup source, one renderer | guard | `... tests/guards/status-panel-single-source.test.ts` | ❌ Wave 0 |
| QUAL-12 | anarchy draw calls with pods | e2e (remote) | `... npx playwright test tests/e2e/anarchy.spec.ts` | ✅ |
| QUAL-12 | 20-seed acceptance | acceptance (remote, by hand) | `npm run test:acceptance` in the container | ✅ |

### Sampling Rate
- **Per task commit:** targeted Vitest file(s) + `typecheck` + `lint` (local).
- **Per wave merge:** full `test` on the remote; `verify` for browser-facing waves.
- **Phase gate:** `verify-full` on the remote, 20-seed acceptance by hand, soak rule re-run.

### Wave 0 Gaps
- [ ] `tests/persistence/save-v6.test.ts`
- [ ] `tests/sim/economy/cargo-pods.test.ts` (fast-check property)
- [ ] `tests/sim/combat/scoop.test.ts`, `tractor.test.ts`, `jettison.test.ts`
- [ ] `tests/sim/world/scoop-cadence.test.ts`, `npc-hold.test.ts`
- [ ] `tests/sim/npc/collect.test.ts`, `tests/sim/ai/priority/pay-off.test.ts`
- [ ] `tests/app/jettison-guard.test.ts`
- [ ] `tests/e2e/flight-status.spec.ts`, `tests/guards/status-panel-single-source.test.ts`
- Framework install: none.

## Security Domain

`security_enforcement` is on (ASVS L1). The only untrusted input is the save blob in IndexedDB (and the URL test flags already guarded).

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | — |
| V3 Session Management | no | — |
| V4 Access Control | no | — |
| V5 Input Validation | yes | strict zod `SaveV6Schema` + `validateSaveSemantics` (bounded array length, integer amounts per unit, commodity key pattern, capacity checks), `MAX_SAVE_CHARS` |
| V6 Cryptography | no | — |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Oversized pod array or amounts in a tampered save (memory/CPU, hash overflow) | DoS / Tampering | `.max()` on the array, per-unit amount bounds, `MAX_SAVE_CHARS`, sanitiser clamps |
| `__proto__` commodity key | Tampering | `COMMODITY_KEY_PATTERN` and Map lookups (existing) |
| Save claiming more pods than capacity or a safe above 499 kg in flight | Tampering | semantic validator → `corrupt` |

## Sources

### Primary (HIGH confidence)
- Oolite checkout `/home/opencode/git/oolite` (pin per FIDELITY): `ShipEntity.m` 336-341, 483, 1400-1402, 2395-2404, 3532-3546, 3729-3803, 3827-3883, 5580, 5654-5657, 7198-7225, 7814-7879, 10856-10988, 11019-11152, 11163-11166, 11180-11370, 12498-12531; `ShipEntity.h:94`; `PlayerEntity.m` 199-419, 3080-3097, 4430-4450, 5154-5158, 5928-5975, 6097-6115, 9503-9545; `PlayerEntity.h:1294-1297`; `PlayerEntityControls.m` 421-422, 1465-1478; `OOJSShip.m:2157-2192`; `Universe.m` 3977-4048; `OOQuaternion.m:41-48`; `OOCommodities.m:129-148`; `OOCommodityMarket.m:100-108`; `oolite-priorityai.js` 2028, 2331-2377, 2484-2497, 2882-2889, 3455-3462, 4794-4816, 4998-5009, 5602-5610.
- Vendored data: `third_party/oolite/Config/shipdata.plist` (1226-1228, 1342, 603-638 barrel), `keyconfig2.plist:219-226`, `equipment.plist:43-51`; descriptions.plist 503, 539-547, 1907-1912.
- Wegolite source read this session (paths cited inline).

### Secondary / Tertiary
- `.planning/research/PITFALLS.md` C12, M6, m6; todos named in CONTEXT.
- No external web or library documentation was needed (no new library APIs).

## Metadata

**Confidence breakdown:**
- Oolite mechanics: HIGH — every constant and branch read in the pinned source.
- Wegolite integration: MEDIUM — seams read; exact signatures for some callbacks and the player drift field ASSUMED.
- Pitfalls: HIGH for the three verified silent problems (has_scoop, MAX_POD_AMOUNT, held Shift chords); MEDIUM for golden-churn estimates.

**Research date:** 2026-12-06
**Valid until:** 2027-01-05 (stable; re-check if Phases 23.x touch collide.ts, keyboard.ts or save.ts first)
