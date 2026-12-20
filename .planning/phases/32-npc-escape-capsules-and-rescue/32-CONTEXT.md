# Phase 32: NPC Escape Capsules and Rescue - Context

**Gathered:** 2026-12-19
**Status:** Ready for planning (top-up research done, 2026-12-19; explosion look amended by the owner, 2026-12-19)

<domain>
## Phase Boundary

NPC ships that are losing a fight abandon ship as in Oolite. The crew escapes in an `escape-capsule` ship that flies Oolite's shuttle
AI to the main station (through the existing stand-in dock, S10) or to the planet, and leaves the system there. The empty hull becomes
a crewless CLASS_CARGO hulk. The player can scoop the capsule with Fuel Scoops and is paid by Oolite's rescue rules on docking:
insurance, a capture bounty, or one tonne of Slaves. Requirements: AI-10, AI-17, LAW-05. The phase also closes the stale "nothing
ejects" stand-ins, recomputes the entity budget and the debris reserve, and fixes the wreck gate in busy systems (folded todo).

The research (`32-RESEARCH.md`) holds the Oolite rules (F1-F13) and the recommended insertion points. This file records the owner's
decisions on top of it.

</domain>

<decisions>
## Implementation Decisions

### Police and abandoned hulls (owner, 2026-12-19)
- **D-01:** Faithful to Oolite (research F6). Only an abandoned **police** ship, or a **police-class station defender**, destroys
  its own hull 10 s after its own ejection: `selfDestructTick = abandonment tick + 1200`, then `killShip` with no killer, a normal
  explosion with debris, and no kill credit. Police and defenders do **not** attack other ships' hulks. Trader and pirate hulks drift
  until something destroys them. Remove `selfDestructAbandonedShip` from `SET_BUT_CUT_FLAGS` and close E-320.
- **D-02:** Reword ROADMAP Phase 32 SC1 and REQUIREMENTS AI-10 to the faithful behaviour, in the plan that implements D-01 and in the
  same commit as the rule. The current text ("police and station defenders destroy it 10 s later") reads as if they shoot other
  hulks. Suggested wording: "an abandoned police ship or police-class defender destroys its own hull 10 s after ejecting, as in
  Oolite; other hulks drift until destroyed".
- **D-03:** A destroyed hulk pays its **full** bounty and counts as a kill. A capsule pays 0 and does not count (Oolite
  `collectBountyFor`, research F9). Shooting a hulk or a capsule is no offence (CLASS_CARGO victims broadcast nothing). This confirms
  the research; the owner was shown it with D-01.

### Wreck gate in busy systems (owner, 2026-12-19; folded todo)
- **D-04:** The todo `2026-12-11-wrecks-never-spawn-in-busy-systems` is **folded in**. Today a wreck spawns only while fewer than 128
  entities are live (E-74, `WRECKAGE_ENTITY_LIMIT = 0.5 * MAX_ENTITIES`), so a busy system such as Dizaoner (134 live at start) never
  leaves wrecks. In Oolite the same gate is half of 2,048 entities and a stock system never reaches it.
- **D-05:** The fix is chosen **by measurement in the top-up research** (D-14). It measures at least two candidates: (a) remove the
  separate wreck gate so wrecks are bounded only by the general debris limit (`DEBRIS_ENTITY_LIMIT`, 0.95 of the cap); (b) a separate
  limit on the number of live wrecks. Measure the entity peak and the per-tick cost in busy systems, with capsules and hulks counted.
  The research recommends one option. If the recommended option diverges from Oolite's observable behaviour (wrecks in a stock system
  whenever the debris cap allows), **ask the owner again** before planning it. Whatever is chosen, E-74 is rewritten in the same commit
  and the debris-reserve measurement (`tests/sim/world/population/debris-reserve.test.ts`) is rerun with capsules and hulks.
- **D-05 resolved (top-up research T1, 2026-12-19):** option (a), drop the separate wreck gate. Measured: Dizaoner 0 of 15 wrecks today,
  14 of 14 with (a), entity peak 170, no tick at the debris cap, step p99 14.99 ms against 14.85; Onisqu 11 of 11. This matches
  Oolite's observable behaviour, so no re-ask. E-74 and the PROJECT.md row are rewritten in the same commit; the debris reserve stays
  104 (W stays 21).

### Capsule explosion (owner, 2026-12-19, amended the same day; folded todos)
- **D-06 (amended):** The first answer ("Oolite's flash and its real fragment bursts") rested on a wrong premise: the top-up research
  (T2) found that the capsule's builtins `slowcloud` and `fastspark` draw `oolite-particle-blur.png` particles, never the fragment
  sprites. The owner then compared mockups (four pages: Oolite as it is, Oolite with motion blur and cooling, shader comets, a fireball,
  decompression, collapse) and chose **design 5, "Collapse"**, from the blind Fable page:
  - for 85 ms after death the capsule's glow (blur texture, white) and a thin ring shrink into a point;
  - then a hard white flash (flash texture, 0.14 s), a short white blur (0.2 s), an uneven star of rays (0.4 s) and a shock bubble ring
    that runs out to about 7 capsule radii (0.5 s) with a fainter echo ring behind it (0.06-0.7 s);
  - a blue-white afterglow cools to deep blue over 1 s, and 12 motes of cold light drift out at 9-26 m/s, glint and wink off
    (1.0-1.6 s);
  - at most 18 sprites at once, about 1.7 s in all, cold white cooling to blue.
  The exact numbers and shader shapes are in `32-EXPLOSION-MOCKUP.md` (`createCollapse`, the `ring`, `rays` and `glint` shapes of
  `FRAGMENT_SHADER`, `uploadSprites`); that file is the approved look. "For now": the owner may pick another design for explosions
  later (D-09a).
- **D-06a:** This is a **divergence** from Oolite (its capsule draws `[slowcloud, fastspark, flash]`). Under the fidelity rule it
  needs a FIDELITY row (owner's choice of look for a small pod, Oolite's look as the reference) and the reviewer models' agreement in
  plan review. **Scope: the escape capsule only.** Oolite's builtin bursts are shared with the missile, the cargo pod and the alloy
  plate; those keep whatever they draw today. The player's own explosion is **not touched** (owner, 2026-12-19; FIDELITY row
  "The player's explosion ..." stays; todo `2026-12-19-player-explosion-burst-model`).
- **D-06b:** How it is built is the planner's choice within these bounds: render only (the sim's `shipDestroyed` event and the hashed
  state are unchanged); one instanced `ShaderMaterial` sprite mesh in the explosion layer for the shader shapes and the two textures,
  so the collapse adds about one draw call; no per-frame allocation; textures load on first use, never at cold start; any per-explosion
  randomness is render-side and seeded (for example by entity id). The mockup's colours are display values on a plain canvas: check
  the look after the game's tone map (`src/render/exposure.ts`) and, if it differs, scale the values, not the shapes. A browser
  spec measures the draw calls (`window.__wegolite.calls`) against `DRAW_CALL_BUDGET`. Load the `threejs-shaders` and
  `threejs-performance` skills for that task. No post-processing: bloom stays out (E-229; todo `2026-12-19-oolite-bloom`).
- **D-07 (amended):** Vendor **`oolite-particle-blur.png`** for the collapse (the flash texture is already vendored), with its
  `scripts/vendor-oolite.sh` entry, `CHECKSUMS.sha256` line, two `ASSETS.md` rows and the `NOTICE` sentence. This does not decide the
  flasher mask (todo `2026-12-09-light-mask-oolite-particle-blur` stays pending). The folded fragment-sprites todo stays in the phase
  for the wrecks only (D-08): vendor `oolite-particle-fragments.png` and `-fragments2.png` the same way (8-bit RGB and RGBA; keep
  `NoColorSpace`), compile `oolite-fragment-explosion` and `-b` (widen `EXPLOSION_KEYS` and `PARTICLE_TEXTURES`; the schema already
  carries `spread` and `alpha`), and draw one cloud `InstancedMesh` per texture, created on first use (T2: at most 5 calls).
- **D-08 (unchanged in substance):** The five burning wreck models from Phase 29 get their Oolite fragments per the todo's table
  (`wreckage-component` cloud and fragments, `more-wreckage2` cloud and fragments b, `more-wreckage3` cloud only, `more-wreckage4`
  fragments only, `more-wreckage5` fragments b only). This needs an `explosionType` list on the compiled debris wreck records and a
  `specKey` on the render-only `wreckExploded` event (not hashed). E-150's divergence clause goes; E-84's "no fragment sprites" is
  narrowed. Cost (T2): the capsule collapse and the wreck fragments together are **two plans**: (E1) content and assets (three
  textures, licence rows, the two fragment settings, the wreck records' `explosionType`, `specKey`); (E2) render (the collapse sprite
  mesh, one cloud mesh per texture, the capsule and wreck wiring, the tripwire, the FIDELITY rows, the browser spec).
- **D-09:** Update `tests/guards/capsule-explosion-tripwire.test.ts` and close the todo `2026-12-13-capsule-explosion-type` in the
  same commit as the capsule explosion.
- **D-09a [informational]:** Designs 3 "Fireball" (also shown with bloom, panel "3+") and 4 "Decompression" from the same page are kept for later
  explosion work, possibly for other ships' explosions: todo `2026-12-19-explosion-designs-for-later`, source in
  `32-EXPLOSION-MOCKUP.md` (`createFireball`, `createDecompression`).

### Jettisoning a scooped capsule (owner, 2026-12-19)
- **D-10:** Faithful to Oolite: a scooped capsule is one tonne in the hold. Jettisoned like any cargo, it is launched again as a
  capsule ship with **the same crew record and the shuttle AI**, not as a plain cargo pod. The capsule crew branch of the eject path
  serves both the NPC ejection and this jettison.
- **D-10 detail (top-up research T3):** Oolite restores a **fresh** shuttle AI, not the suspended one (`AI.m:237-262`, `setAIScript:`
  builds a new script object). So the tow sets `ai = null` and the relaunch creates a new shuttle AI: no new field, no snapshot bump.
  `stowCaptures` and `npcHoldScoop` drop the crew today and must carry `HoldPod.crew`; `ejectPod` gets the crew branch; a jettison
  sends the cargo-dumped broadcast as any jettison does.

### Rescue messages at the dock (owner, 2026-12-19)
- **D-11:** Each rescuee produces Oolite's line (`descriptions.plist:2126-2135`: rescue, capture and their `-alt` variants) with the
  generated crew name and short description. The lines are shown **as a list on the station screen**, beside the existing station
  message, and stay until launch. A capsule with no insurance and no legal status gives no line, only one tonne of Slaves in the hold,
  as in Oolite. No separate report window.
- **D-12:** The settlement runs first in the docked arm, before `unloadHold`, the import check and the fine (research F7). Slaves have
  `legality_import = 0` in Oolite's `trade-goods.plist`, so the slave tonne never makes the player an offender at the import check.
- **D-11/D-12 detail (top-up research T4):** the list is the existing docking report card (`ctx.core.dockReport`, today "GalCop
  Fine") widened into a docking report with the rescue lines first; the header text is the planner's choice. Compile `nom*`,
  `character-generic-description` and the rescue, capture and scoop texts. Correction to F4: the crew's legal status and insurance
  depend on how many draws the name expansion uses, so the sim and the UI share one pure walker over the compiled texts; the sim
  needs the governments of all 256 systems of the galaxy. `%H` in a name needs a FIDELITY row.

### Newcomer hint (owner, 2026-12-19)
- **D-13:** Add **one first-use hint** when the player first meets an escape capsule. Oolite shows nothing (the capsule is just a
  cargo blip until scooped). Divergence under the newcomer-text rule: a FIDELITY row, and the reviewer models agree in plan or code
  review. It uses the existing first-use hint mechanism (one hint at a time, never a modal; `src/app/session/render-driver.ts` D-11
  comment, `src/render/hud/messages.ts`). The plan settles the exact words (for example "Escape capsule nearby: scoop it with Fuel
  Scoops for a reward at the station."), the trigger (recommended: the first capsule inside scanner range) and how the "seen" state is
  persisted like the other first-use hints. The reviewers check the words.
- **D-13 detail (top-up research T5):** a new `HintId` (13 of the maximum 16); trigger: the first capsule within 25,600 m (scanner
  range); "seen" stored with the other hints in `localStorage` under `wegolite.settings`.

### Process steps and multi-rule decisions
- **D-14 [informational]:** A top-up research before planning (owner order: research, discuss, top-up research, plan) on what this
  discussion opened:
  - D-04/D-05: measure the wreck gate candidates in busy systems (entity peak, cost, wreck counts) and recommend one;
  - D-06/D-07/D-08: the fragment explosion layer: compiled settings, textures, draw calls, the cost of the five wreck models, and
    whether it fits in one plan;
  - D-10: how the hold carries the crew record through a jettison, and how the scooped capsule's tow suspends and restores its AI
    (research Open Question 3);
  - D-11: where on the station screen a list of lines fits next to the station message, and Phase 31's rescue line (31-CONTEXT D-07)
    sharing the same place;
  - D-13: the first-use hint mechanism, its persistence and the trigger;
  - research assumptions A1-A6 and Open Questions 1-2 (`32-RESEARCH.md`).
- **D-15 [informational]:** Gates as in the ROADMAP: sim plans `test`, `lint`, `typecheck`; the capsule model, the explosions, the
  rescue lines and the hint `verify`; `verify-full` on the remote at the phase gate, automatically; `npm run test:oolite-src` at the
  close. The 20-seed, collisions and traffic runs are rerun by hand on the remote after the switch-on and after plans that change NPC,
  world or combat code; results go in the plan's SUMMARY. Thresholds and detectors are frozen.
- **D-16 [informational]:** Re-pins follow the standing approval for v2.5 (measured cause, Node equals the browser). Test and golden
  questions go to the model consensus, not to the owner.

### Claude's Discretion
- One phase or the roadmap's 32a/32b split: one phase with a single "ejection on" switch flipped in the last plan, as the research
  recommends; split along the roadmap line only if planning grows past about 11 plans. The top-up research (T7) counts **11 plans**:
  content, crew port, wreck gate, abandonment, scoop and tow, jettison, settlement with report and hint, explosion render (with its
  content plan, D-08), shuttle tree, police self-destruct, switch-on. Research A4 is refuted: escorts and station-launched ships take
  the crew origin from `homeSystem`.
- The research's recommendations stand where the owner was not asked: abandonment inside `postHitReaction` in ledger order with inline
  AI delivery (F1); hulk hand-off with `nav.targetId` cleared (F2, acceptance R5); the capsule through a crew branch of `ejectPod` with
  draws from `abandon`/`crew`, never `eject` (F3); the crew character created lazily at abandonment from the `crew` stream and ported
  exactly from `basicSetUp`/`castInRole` (F4, a FIDELITY row for the keyed streams); the name and description expanded in the UI by a
  deterministic expander (F4); the shuttle tree with `configurationSelectShuttleDestination` and an always-false interstellar
  condition, recorded with oracle fixtures (F5); a new purpose code for the settlement draw, never `rescue` (F7); the doppelganger
  `cobra3-player` never ejects (Pitfall D); save validation of crew legal status and insurance values (Security Domain).
- Module and file names, the plan split and order inside the decisions above.

### Folded Todos
- `2026-12-13-capsule-explosion-type.md` (must): the tripwire fails on the first `"escape-capsule"` literal in `src`; closed with D-06
  (the collapse) and D-09.
- `2026-12-16-approaching-planet-surface-event.md` (must): the shuttle tree is the first with `allowPlanetaryLanding` true. Port
  Oolite's effective behaviour (the handler never fires, because the engine sends `shipApproachingPlanetSurface` and the AI registers
  `approachingPlanetSurface`), with a test (research F5).
- `2026-12-16-explosion-fragment-sprites.md` (owner, worth → folded): gives the Phase 29 wreck models their fragments (D-07, D-08).
  It no longer delivers the capsule's look (D-06 amended); it stays folded by the owner's earlier choice.
- `2026-12-11-wrecks-never-spawn-in-busy-systems.md` (owner, worth → folded): D-04, D-05; shares the entity-budget recompute.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase inputs
- `.planning/phases/32-npc-escape-capsules-and-rescue/32-RESEARCH.md`: Oolite rules F1-F13, the stand-in sweep (F13), the plan
  estimate, the assumptions log
- `.planning/phases/32-npc-escape-capsules-and-rescue/32-VALIDATION.md`: the validation strategy seed
- `.planning/ROADMAP.md` (Phase 32 section and "Owner decisions in force" S1-S10)
- `.planning/REQUIREMENTS.md` (AI-10, AI-17, LAW-05; Out of Scope: passenger capsules)
- `.planning/research/PITFALLS.md` (pitfalls 18-23)
- `.planning/phases/31-player-escape-pod/31-CONTEXT.md` (D-07 the rescue line on the station screen; D-12 the one docked entry)

### Folded todos
- `.planning/todos/pending/2026-12-13-capsule-explosion-type.md`
- `.planning/todos/pending/2026-12-16-approaching-planet-surface-event.md`
- `.planning/todos/pending/2026-12-16-explosion-fragment-sprites.md`
- `.planning/todos/pending/2026-12-11-wrecks-never-spawn-in-busy-systems.md`

### Fidelity
- `FIDELITY.md` rows E-74 (wreck gate), E-173 (capsule explosion anchor), E-195, E-320, E-368 (the "no NPC ejects" rows, lines 239,
  240, 348), the Phase 29 wreck-fragment row
- `NOTICE`, `ASSETS.md`, `third_party/oolite/CHECKSUMS.sha256` (the blur texture and the two fragment textures, D-07)
- `.planning/phases/32-npc-escape-capsules-and-rescue/32-EXPLOSION-MOCKUP.md`: the approved collapse look (D-06), verbatim mockup
  source

### Oolite (pinned checkout `/home/opencode/git/oolite`, 7437f22)
- `src/Core/Entities/ShipEntity.m` (takeEnergyDamage 11418-11574, abandonShip 11576-11638, launchEscapeCapsule 10808-10853,
  launchPodWithCrew 2047-2069, dumpItem 10903-10988, scoopUpProcess 11249-11376, getTractoredBy 3720-3800, becomeExplosion 7905-8110,
  wreck gate 8047)
- `src/Core/OOCharacter.m`, `src/Core/legacy_random.c`, `src/Core/OOStringExpander.m` (crew character and names)
- `src/Core/Entities/PlayerEntityContracts.m:61-140` (processEscapePods), `PlayerEntity.m:6042-6094` (collectBountyFor), `:6333`
- `Resources/AIs/oolite-shuttleAI.js`, `Resources/Scripts/oolite-priorityai.js` (4269-4316, 5579-5589, 6681-6717), `oolite-policeAI.js:37`,
  `oolite-defenseShipAI.js:38`
- `Resources/Config/descriptions.plist` (540-543 scoop texts, 934- `nom*`, 2122 `character-generic-description`, 2126-2135 rescue
  texts), `Resources/Config/explosions.plist:24-43`, `Resources/Config/trade-goods.plist:61-74` (slaves legality)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/sim/world/crew.ts`: `CrewRecord {seed, originSystem, legalStatus, insuranceCredits}` and `isCrewRecord`; extend with `makeCrew`.
- `src/sim/world/eject.ts` `ejectPod`: box push, recoil, jitter and the debris-cap gate; needs a crew branch (D-10 reuses it).
- `src/sim/combat/scoop.ts` `canScoop`, `stowCaptures`, tow release: widen to the capsule, carry `HoldPod.crew`.
- `src/sim/law/bounty.ts` `killReward`: hulk branch pays full and counts (D-03).
- `src/sim/world/debris.ts` (`DEBRIS_ENTITY_LIMIT`, `WRECKAGE_ENTITY_LIMIT`), `src/sim/world/limits.ts` (`POPULATION_DEBRIS_RESERVE`).
- `src/render/bodies/explosions.ts`: burst kinds `"small" | "big"` exist for the player's explosion; one cloud texture today (D-07).
- `src/sim/ai/priority/responses.ts`: `sendsDistressCalls`, `SET_BUT_CUT_FLAGS`, `standardApproachingPlanetSurface`.
- First-use hint mechanism: `src/app/session/render-driver.ts` (D-11 comment), `src/render/hud/messages.ts` (D-13).
- Snapshot v6 fields: `crew`, `hulk`, `selfDestructTick`, `escapePodsLaunched`, `HoldPodSnapshot.crew` (no bump).
- RNG purposes `podfit` 16, `abandon` 17, `crew` 18, `rescue` 19 (`src/sim/rng.ts`); a new code for the settlement draw.

### Established Patterns
- Inline AI delivery (`deliverAiEventNow`) for a ship whose AI changes in the same step.
- Stateless keyed draws; purpose codes are a one-way contract.
- One docked entry (`src/sim/dock/enter.ts`, `tests/guards/docked-entry.test.ts`).
- Text never enters the sim: it stores seeds and amounts; the UI expands names and picks wording variants.

### Integration Points
- `src/sim/combat/step.ts` `postHitReaction`: the abandonment test.
- `src/app/session/event-router.ts` docked arm (~555): the settlement before `unloadHold`; the `shipDestroyed` arm (~1160): the capsule
  and wreck explosion looks.
- `src/sim/ai/priority/trees.ts` and configurations: the shuttle tree; `tools/ai-harness/ai-record.ts` for oracle fixtures.
- `tools/oolite-ingest/convert/`: compile `nom*`, `character-generic-description`, rescue and scoop texts, the fragment settings.
- Station screen (`src/ui/station.ts`): the list of rescue lines (D-11).

</code_context>

<specifics>
## Specific Ideas

- The owner prefers real Oolite visuals over stand-ins where the assets exist (D-08), but chose a more striking, non-Oolite look
  for the capsule's explosion after seeing the faithful one beside the alternatives (D-06 amended).
- The owner keeps adding newcomer hints where Oolite is silent (D-13, as Phase 31 D-07 and D-09).

</specifics>

<deferred>
## Deferred Ideas

- Other explosion designs from the mockup pages ("Fireball", with and without bloom; "Decompression"): todo
  `2026-12-19-explosion-designs-for-later` (D-09a).
- The player's own explosion with Oolite's burst model and the blur texture: todo `2026-12-19-player-explosion-burst-model` (D-06a).
- Oolite's bloom: todo `2026-12-19-oolite-bloom` (its own task, not this phase).

### Reviewed Todos (not folded)
- `2026-12-16-comms-from-a-ship-that-dies-this-tick`: abandonment is not a death; `oolite_eject` has no template.
- `2026-12-13-world-13-faithful-station-queue`: capsules dock through the stand-in (S10).
- `2026-12-09-station-salvager-with-scavengers`: the station salvage condition sees capsules; test only.
- `2026-12-07-target-lost-on-destroyed-or-vanished-lock`: only if a scooped or self-destructed lock is touched; the silent-drop rule
  applies.
- `2026-11-11-cargo-purchase-cost-basis-tracking`: a scooped slave tonne is scooped, not bought.
- Every other pending todo: unrelated (todo triage in `32-RESEARCH.md`).

</deferred>

---

*Phase: 32-npc-escape-capsules-and-rescue*
*Context gathered: 2026-12-19*
