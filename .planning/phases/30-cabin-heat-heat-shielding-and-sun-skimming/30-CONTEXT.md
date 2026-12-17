# Phase 30: Cabin Heat, Heat Shielding and Sun Skimming - Context

**Gathered:** 2026-12-17
**Status:** Ready for a short top-up research (see D-16), then planning

<domain>
## Phase Boundary

The sun and low flight over the planet heat the cabin by Oolite's formula, and overheating kills. Heat Shielding at F3 protects. Fuel Scoops skim fuel at the sun, shown by a text and by Oolite's scoop indicator. NPC ships heat, burn and skim by the same engine rules, and ships that lack fuel for their route fly to the sun to get it, as in Oolite.

Requirements: DEATH-07, DEATH-08, CBT-13, DEATH-05, AI-16, QUAL-15; QUAL-16 as the standing gate.

Two things joined the phase in this discussion (owner, 2026-12-17): the HUD scoop indicator, which S9 had deferred, and the priority AI's route to the sun, which the ROADMAP kept as a recorded cut "unless the phase discussion takes it in".

Out of scope: sky tint, fog and heat sparks (S9, still deferred), fuel injectors for the player, hull wear, heat for cargo pods and plates, the escape sequence (Phase 31), and the older plist AIs' sun routes (`route2sunskimAI.plist` and the like).

</domain>

<decisions>
## Implementation Decisions

### The overheating warning (owner, 2026-12-17)
- **D-01:** A line in the HUD's message area, "Cabin overheating", appears when the cabin reaches half of the CT gauge (128 of 256 degrees). It is not tied to the red alert at 90 %, which stays as it is.
  - Oolite has no such line, so this is a divergence for clarity. It needs a FIDELITY row and the reviewer models' agreement in plan or code review.
  - Why 50 % and not 90 %, as the research first proposed: near the sun 90 % is too late. At 1.12 sun radii, with 5 seconds to react and turn, then 350 m/s out to the mass-lock edge and the torus drive from there, the ship must leave at or below the share of the gauge in this table (`/home/opencode/oolite-probes/phase-30/warn-level/`, `sun.log`):

    | Sun radius | No shield | Heat Shielding |
    |---|---|---|
    | 46 km | 79 % | 89 % |
    | 84 km (Lave) | 69 % | 85 % |
    | 120 km (median) | 56 % | 79 % |
    | 160 km | 41 % | 72 % |
    | 234 km (largest) | never | 59 % |

  - At 50 % the pilot still escapes from the first three suns without the shield and from all five with it. In dives at the planet, one second to react and a pull-up is enough in every case tried except straight down at 350 m/s, and that one is survived by braking as well (`dive.log`).

### Showing that fuel flows (owner, 2026-12-17)
- **D-02:** "Fuel scoop active." stays on screen for as long as fuel is being skimmed, instead of Oolite's one second. It goes when the tank is full, the ship leaves the zone, or the scoop is damaged. FIDELITY row. Whether it also shows when the ship stands still is in Claude's Discretion.
- **D-03:** Oolite's scoop indicator (`drawScoopStatus:`) is drawn on the flight HUD in this phase, with all its states: nothing without a working scoop, ready, active (pulsing), hold full. In Oolite the active state covers cargo as well as fuel, so ours does too. This takes one item out of S9; the sky tint and fog stay deferred.

### The game-over line (owner, 2026-12-17)
- **D-04:** Two lines by place: "Burned up near the sun" and "Burned up in the atmosphere". They continue "Crashed into the planet" and "Flew into the sun" (Phase 29, D-03). The FIDELITY row on the cause line is extended.

### NPC ships fly to the sun for fuel (owner, 2026-12-17)
- **D-05:** The sun-skim branches of the priority AI are ported, which closes the recorded cut of FIDELITY E-321: `conditionSunskimPossible`, `conditionReadyToSunskim`, both destinations, `behaviourSunskim` and the two scooping responses. The trees already hold the branches; today the two conditions answer false and the rest are stubs.
  - The branches sit in both jump templates, inbound and outbound, so they serve every ported tree that uses them (trader, freighter pirate, interceptor), not couriers alone.
  - The condition asks for heat insulation above `1000 / maxSpeed` (or at least 12). So the two insulation writes of `30-RESEARCH.md` section 3.1 (the courier's 6, the sun-skimmer's 4.333) decide who flies, and must land before this plan.
- **D-06:** The NPC route is its own plan and the last one with code, after the NPC heat and skimming. If an acceptance run turns red, the cause is then clear, and the plan can be reverted without touching the rest.

### First-use hints (owner, 2026-12-17)
- **D-07:** Three texts:
  - CT: "CT: cabin temperature — the sun, fast flight in air and laser hits heat it" (replaces "hits past the shields heat it");
  - ALT, new: "ALT: altitude — fly slowly near a planet, or the ship overheats", when the ALT bar first turns red (below 10 km);
  - FUEL: "FUEL: hyperspace fuel — refuel when docked, or near the sun with Fuel Scoops" (replaces "refuel when docked").
- **D-08:** The ALT hint is triggered by the planet only. The ALT bar also reads the sun's surface (`dialAltitude`), and at suns with a radius below about 65 km the skim zone lies under 10 km, where a hint about planets would be wrong.

### Settled by the research (recorded so nobody reopens them)
- **D-09:** The rules are Oolite's as read and measured in `30-RESEARCH.md` section 1. The two temperature steps are separate functions; the player has no clamp at 60, an NPC has one. Damage needs strictly more than 256 degrees, so lasers alone never burn a ship.
- **D-10:** Heat damage is a `"heat"` record through the one ledger with its own branch: half to each shield, the rest to the energy, no equipment damage, no extra heat, nobody credited, no legal change. There is one player death path, and `tests/guards/player-death-producer.test.ts` stays green unedited. The record's source is the body's own id (`PLANET_ID` when the air is heating, else `SUN_ID`), as in Phase 29, D-10.
- **D-11:** Skimmed fuel reaches the profile through one `fuelScooped` event per whole tenth, in live play and in the Node replay alike. Texts and the indicator never depend on that event.
- **D-12:** Both insulation inheritance rules (escorts, station launches) never fire in our population. They are recorded, not built.
- **D-13:** The player's heat lands before the NPC heat, so each moved hash has one cause.
- **D-14:** On the tick of a jump the player takes no heat and skims no fuel (Phase 29, D-17).

### Process steps and multi-rule decisions
- **D-15 [informational]:** Gates:
  - sim plans: `test`, `lint`, `typecheck`; HUD, hints and F3: `verify`;
  - the three acceptance runs by hand on the remote after the NPC plans. Their thresholds and detectors are frozen: a red run means finding the cause, never moving a threshold;
  - `verify-full` on the remote at the phase gate, automatically; `npm run test:oolite-src` at the close;
  - the look at the planet below 5 km in a real browser (`30-RESEARCH.md` section 7).
- **D-16 [informational]:** Top-up research before planning, on the parts the research left out because it recommended leaving them out:
  - the NPC route: which ships and how many now fly to the sun (the research's traffic numbers are for ships that never go there); whether any burns on the way, at the surface or in a crowd; what the ship does after a full tank; the random draw in `configurationSetDestinationToSunskimEnd`, whose cross product is not normalised, so the destination lies far away; which hashes, replay fixtures and oracle tests move; whether the acceptance detectors read a ship parked or flying at the sun as stuck;
  - the indicator: shape, place and colours from `hud.plist` and `drawScoopStatus:`, what sets the active state for cargo and for how long, and whether our HUD has room there;
  - the plan cut: the research's five plans become more.
- **D-17 [informational]:** Re-pins follow the standing approval for v2.5 (cause measured, Node equal to browser), extended for this phase by the PROJECT.md row "Phase 30 extends the standing re-pin approval" (plan review, vote V4): five pins have no browser copy and are Node only. The eight questions in "For the model consensus" of `30-RESEARCH.md` go to the models, not to the owner. Question 7 (a guard on `conditionSunskimPossible`) falls away with D-05.

### Claude's Discretion
- File names, the plan split and the order, inside the decisions above.
- Whether the warning of D-01 fires for laser heat too. Recommended: only while the sun or the air is heating the cabin, because lasers cannot burn the ship. Also whether it repeats; recommended: once per crossing, armed again when the cabin has cooled below the level.
- Whether the text of D-02 shows at zero speed, when no fuel comes in. Oolite asks for it even then, but its indicator needs more than 0.1 m/s; recommended: the indicator's rule for both.
- Which message wins if the warning and the skim text want the same row. The warning must be readable.

### Folded Todos
- `2026-11-18-wire-the-hud-altitude-bar` (must): QUAL-15; only the hint is left (D-07, D-08).
- `2026-12-14-player-heat-fuel-persistence` (must): its guard fires on the first writer. The partial fuel unit and the air factor are reset at docking (research section 1.7; model consensus, question 2).
- `2026-12-13-hud-fuel-scoop-status-indicator` (taken in by the owner, 2026-12-17): D-03.
- `2026-12-11-repop-comparison-courier-destinations` (must, through D-05): its own condition is "revisit when sun-skimming comes in". Rerun `tests/measure/oolite-comparison.measure.ts` and compare the courier rows; the rock-hermit part stays open.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Scope and requirements
- `.planning/ROADMAP.md`, Phase 30: goal, five success criteria, scope note, gate, pitfalls.
- `.planning/REQUIREMENTS.md`: DEATH-05, DEATH-07, DEATH-08, CBT-13, AI-16, QUAL-15, QUAL-16.
- `.planning/PROJECT.md` Key Decisions: the fidelity rule; "Standing re-pin approval for v2.5"; "World snapshot version 6"; "Priority AI recorded cuts and divergences of the trader and escort reach".

### Research
- `.planning/phases/30-cabin-heat-heat-shielding-and-sun-skimming/30-RESEARCH.md`: the rules, the measurements, the seams, the guards that change, the hash trials, the pitfalls and the full todo triage. Its answers "leave out" to the NPC route and "90 %" to the warning are replaced by D-05 and D-01.
- `.planning/research/PITFALLS.md`: pitfalls 1 to 4, 7 to 10 and 24.
- `/home/opencode/oolite-probes/phase-30/`: predictions, probes and runs, outside the repository; `warn-level/` holds the calculation behind D-01.
- `.planning/milestones/v2.4-phases/26-repopulation-and-milestone-acceptance/26-COMPARISON.md`, T5: where Oolite's couriers fly.
- `.planning/phases/29-planet-and-sun-contact/29-CONTEXT.md`: D-08, D-10 and D-17 (the ledger, the source id, the jump tick).

### Fidelity rows touched
- `FIDELITY.md`: E-321 (NPC sun-skimming cut, closed by D-05), E-396 (a station-launched trader's hull and its cut insulation write), E-175 (the game-over cause line), the NPC cabin temperature and insulation rows.

### Oolite reference (read behaviour from the checkout)
- `/home/opencode/git/oolite/src/Core/Entities/PlayerEntity.m:2461-2676, 4437-4450, 5755-5783`: bookkeeping, the scoop status, heat damage.
- `/home/opencode/git/oolite/src/Core/Entities/ShipEntity.m:2254-2265, 11678-11705`: the NPC step and heat damage.
- `/home/opencode/git/oolite/src/Core/HeadUpDisplay.m:2857` and `Resources/Config/hud.plist:60-66`: the scoop indicator.
- `/home/opencode/git/oolite/Resources/Scripts/oolite-priorityai.js:1957-1960, 1998-2006, 3705-3712, 4648-4671, 4942-4946, 6166-6178, 6417-6466`: the NPC route to the sun.
- `/home/opencode/git/oolite/src/Core/Universe.m:8062-8071` and `Resources/Scripts/oolite-populator.js:1467`: the two insulation writes.

</canonical_refs>

<code_context>
## Existing Code Insights

The full list with line numbers is in `30-RESEARCH.md` section 2. What the decisions above add:

### Reusable Assets
- `MessageQueue.displayCountdown` (`src/render/hud/messages.ts`): writes only when the text differs; made for the hyperspace countdown, and ready for the skim text.
- `altitudeBarColor` and the gauge drawing in `src/render/hud/draw.ts`: the pattern for the indicator's colours and flash.
- `templateWitchspaceJumpInbound` and `Outbound` (`src/sim/ai/priority/templates.ts:300-345`): already hold the sun-skim branches.
- `behaviourSunskim` with its handler set (`behaviours.ts:879`, `handlers.ts:216`): applies the handlers; the responses are still cuts.
- `npcHasScoop` (`src/sim/npc/stats.ts:167`) and `providesCargoScoop` (`src/sim/player/outfitting.ts`): who has a working scoop.

### Established Patterns
- `src/sim/` is pure, deterministic and total on malformed input; every new sim function has a property test.
- The simulation carries keys and facts, never text; the app and the UI turn them into lines.
- Each ported or cut AI entry has a row in `tests/oracles/ai/fixtures/manifest.json` that names its FIDELITY row; eight of them name E-321 today.

### Integration Points
- `src/app/hints.ts`: the hint table, `HINT_IDS`, `HintGauges` (has no altitude yet) and the seen list in the settings schema.
- `src/ui/game-over.ts`, `case "heat"`: the two lines of D-04, chosen by the culprit key as for `"stellar"`.
- `src/app/hud-model.ts`: the skimming fact, the scoop state and the hold for the indicator.
- `src/sim/ai/priority/conditions-route.ts:196, 234`, `configurations.ts:677, 687`, `responses.ts` (`RESPONSE_CUTS`): the stubs of D-05.

</code_context>

<specifics>
## Specific Ideas

- The warning must come while the player can still act on it. A warning that only explains the death is not wanted.
- Skimming should be readable at a glance: the text and the indicator together.

</specifics>

<deferred>
## Deferred Ideas

- Sky tint and fog, heat and damage sparks: still deferred (S9). The research shows the price: the player burns in a black, starry sky.
- If the look below 5 km shows that speed cannot be judged without the ALT bar, that is a new question for the owner and not a reason to grow this phase.

### Reviewed Todos (not folded)
All 65 pending todos were sorted on 2026-12-17, one line and one reason each, in `30-RESEARCH.md`, "Todo triage". Two changed their bucket in this discussion and are listed under Folded Todos: the scoop indicator and the courier comparison. The rest can wait.

</deferred>

---

*Phase: 30-Cabin Heat, Heat Shielding and Sun Skimming*
*Context gathered: 2026-12-17*
