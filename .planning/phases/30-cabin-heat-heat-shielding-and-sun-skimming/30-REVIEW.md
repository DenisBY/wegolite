---
phase: 30-cabin-heat-heat-shielding-and-sun-skimming
reviewed: 2026-12-18T06:30:00Z
depth: standard
files_reviewed: 49
files_reviewed_list:
  - src/app/heat-warning.ts
  - src/app/hints.ts
  - src/app/hud-model.ts
  - src/app/probe.ts
  - src/app/session/context.ts
  - src/app/session/event-router.ts
  - src/app/session/probe-publisher.ts
  - src/app/session/render-driver.ts
  - src/app/session/save-controller.ts
  - src/app/session/sim-driver.ts
  - src/app/session/step-options.ts
  - src/app/session/traffic.ts
  - src/content/schemas/ship-npc.ts
  - src/main.ts
  - src/persistence/save.ts
  - src/render/bodies/sun-glare.ts
  - src/render/hud/draw.ts
  - src/render/hud/messages.ts
  - src/settings/schema.ts
  - src/sim/ai/priority/behaviours.ts
  - src/sim/ai/priority/conditions-route.ts
  - src/sim/ai/priority/configurations.ts
  - src/sim/ai/priority/responses.ts
  - src/sim/combat/alert.ts
  - src/sim/combat/constants.ts
  - src/sim/combat/heat.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/scoop.ts
  - src/sim/combat/shields.ts
  - src/sim/combat/state.ts
  - src/sim/combat/step.ts
  - src/sim/events.ts
  - src/sim/player/outfitting.ts
  - src/sim/sim.ts
  - src/sim/world/atmosphere.ts
  - src/sim/world/entity.ts
  - src/sim/world/population/groups.ts
  - src/sim/world/population/kit.ts
  - src/sim/world/population/spawn.ts
  - src/sim/world/population/streams.ts
  - src/sim/world/population/table.ts
  - src/sim/world/population/traders.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/view.ts
  - src/ui/game-over.ts
  - tools/ai-harness/ai-host.ts
  - tools/ai-harness/ai-reach.test.ts
  - tools/ai-harness/ai-reach.ts
  - tools/ai-harness/ai-record.ts
findings:
  critical: 0
  warning: 2
  info: 1
  total: 3
  necessity: 0
status: issues_found
---

# Phase 30: Code Review Report

**Reviewed:** 2026-12-18T06:30:00Z
**Depth:** standard
**Files Reviewed:** 49
**Status:** issues_found

## Narrative Findings (AI reviewer)

## Summary

I reviewed the diff `8b61dd32..6cff2645` for the 49 listed files, then read the full file wherever a finding depended on it. I checked each heat rule against the pinned Oolite tree (7437f22): `PlayerEntity.m:2461-2676`, `5755-5783` and `4437-4450`; `ShipEntity.m:100-129`, `2222-2275`, `6995-7016`, `11425-11445` and `11675-11705`; `HeadUpDisplay.m:2205-2230` and `2857-2955`; `OOPlanetEntity.m:505-590`; `Universe.m:1448-1530`, `2670-2690`, `6533-6547` and `8062-8071`; `StationEntity.m:1230-1260` and `1345-1458`; `Entity.h:100-103`; `Entity.m:845-866`; `oolite-populator.js:1455-1479`; and `oolite-priorityai.js:1955-2006`, `3700-3714`, `4645-4672` and `6164-6180`.

The simulation side holds up:

- **Player rules.** The cabin, friction, skim and heat-damage steps put `Math.fround` on every C float operation, including both factors as float literals and the float products of the wind term. Tick order matches Oolite: recharge, then skim, then cabin. The heat record lands after contacts and scrapes, and stellar contact wins a same-tick death.
- **NPC rules.** The heat and skim steps, the fuel charge rate, the hit heat, `makeSunSkimmer` and the courier's 6 also match.
- **State across events.**
  - A jump keeps the cabin and the accumulator and clears the air factor.
  - Docking resets the cabin, the accumulator and the air factor.
  - A Load or a death rebuilds the warning state.
  - None of this state is saved, and nothing in this phase changes the save format.
- **Determinism.** The per-step options and the per-step profile fuel mean several steps in one frame cannot overfill the tank.
- **Random draws.** The new `sunskim` population stream and the single `randomSpatial` draw from the ship's own stream move no other ship's draws.
- **AI port.** The conditions, destinations and responses match `oolite-priorityai.js`.
- **HUD.** The scoop quads and colours match `drawScoopStatus:`, and the CT bar thresholds match `drawCabinTempBar:`.

Every remaining divergence I found is one of E-413 to E-428.

Two Warnings remain. First, the "Cabin overheating" warning is checked once per rendered frame instead of once per simulation step, so whether it fires can depend on the frame rate (verified). Second, the player and NPC heat geometry is read in double precision where Oolite reads `GLfloat`. This contradicts the `heat.ts` header and is not recorded in FIDELITY. It has no visible effect, and I recommend the record fix (reasoning in WR-02). One Info item covers per-frame allocations in the scoop HUD path.

**Necessity:** I read `necessity-review.md` and found no necessity findings. The non-finite and zero guards in `heat.ts`, `atmosphere.ts` and `hud-model.ts` follow the documented totality convention (`heat.ts:26-27`). They keep corrupt values out of hashed state, where `sanitizeCombat` and the save boundary apply, so they fall under the trust-boundary exclusion.

**External reviewer evidence.** I re-checked every claim against the source:

- **Codex #1, cadence-dependent warning:** verified, reported as WR-01. I built my own case (below), since the outside temperature at Codex's exact point is not reproducible from its text.
- **Codex #2 and Fable #1, float32 geometry:** verified, reported as WR-02. I extended it: Oolite's `collision_radius` is a `GLfloat` in the NPC path too (`ShipEntity.m:2235`), and the air factor reads the planet's `GLfloat` `zero_distance` and `collision_radius` (`OOPlanetEntity.m:516`). Codex's boundary example holds for its constructed radius of 84,449 m: 0.7499999846 in double against 0.7500000203 with float inputs.
- **Codex #3, per-frame allocations:** verified, but performance is outside this review's v1 scope, so it is Info (IN-01).
- **DeepSeek and SubQ** returned CLEAN with no claims to verify.
- **Fable's one-frame-stale sun distance:** consistent with the update loop in array order (`Universe.m:6533-6547`, the sun's `zero_distance` refreshed in its own `update:`, `Entity.m:858`), but I did not measure it. I use it only as supporting context in WR-02.

**Test-setup question (`tests/sim/npc/sun-skim.scenario.test.ts`).** The setup is sound. Letting the escorted Boa group fly in from the world's own 3.2 sun radii is the unmodified start, and it is the run that reproduces Oolite's measured escort burn (1.33 radii, "heat damage", attacker null; E-428). Moving the group to 1.35 radii removes the thermal exposure the assertions are about, so the escorts would never burn. The 1.25-1.63 radii band (test lines 433-437) is wide compared with one run's 1.33, but it is documented as the spread over 17 measured escorts, not tuned to one run. The test also pins the escort and courier insulations (1, 1, 1, 1 and 6), zero rewards, credit to nobody, and the courier's skim and jump, so a regression in the insulation write or the credit rule would fail it.

I ran no tests. The other reviewers ran the suite in Docker (Fable: 169 files, 5,432 tests; typecheck and lint passed). My numeric checks were plain float32 arithmetic in a scratch interpreter and touched no project code.

## Warnings

### WR-01: The overheating warning is checked per rendered frame, so whether it fires depends on the frame rate (external: codex)

**File:** `src/app/session/render-driver.ts:878-894`, with `src/app/heat-warning.ts:52-67`
**Issue:**
- **Where the check runs.** `stepHeatWarning` runs once per rendered frame, on the live cabin temperature and a one-step `isCabinHeating` prediction. Each frame consumes `floor(accumulated / DT)` fixed steps: about 4 at 30 Hz, 2 at 60 Hz, and 0 or 1 at 144 Hz. A step-level state where the cabin is at or above 128 and heating, and which lasts fewer steps than a frame holds, is seen at high frame rates and can be missed at low ones.
- **The divergence.** FIDELITY E-420 and D-01 describe the line as appearing when the cabin reaches 128 while heating. They say nothing about a frame-sampled reading.
- **Concrete case (verified, float32 arithmetic of `stepPlayerCabin`).** The ship starts with the cabin at 127.999, the warning armed and an outside temperature of about 2. It climbs radially from 4,342.5 m above the planet at 350 m/s. The condition `cabin >= 128 && heating` holds on steps 1-3 and fails from step 4 on, as the friction falls with height.
  - At 60 Hz the frame after step 2 sees it, and the line shows.
  - At 30 Hz a frame boundary that falls after step 4 never sees it. The line does not show, and the state stays armed.
- **Effect.** It is limited to near-equilibrium peaks, for example hovering in the air around 4.3-4.4 km at speed. When the heating continues, every frame sees it. Even so, the result depends on cadence, which the phase otherwise rules out (QUAL-16, `tests/sim/heat-cadence.test.ts` covers only the simulation).

**Fix:** Evaluate the warning once per fixed step, not once per frame. Call `stepHeatWarning` in `stepOnce` in `src/app/session/sim-driver.ts`, right after `stepSim`, with the step's live `ctx.core.combat`, state, layout and insulation. The arguments are the same as now, moved from the render driver. Then either post through the message queue the sim driver can already reach (it posts the jettison prompt), or set a one-shot flag that the render driver drains:
```ts
// sim-driver.ts, stepOnce, after `const events = stepSim(...)`
const combat = ctx.core.combat;
if (combat !== undefined && liveState.mode === "inFlight") {
  const heating = isCabinHeating(combat.cabinTemp, {
    outside: outsideTemperature(liveState.position, liveLayout.sun),
    friction: airFriction(combat.airResistanceFactor),
    speed: liveState.speed,
    insulation: heatInsulationFor(
      ctx.core.profile.equipment,
      ctx.core.profile.damagedEquipment,
    ),
  });
  if (stepHeatWarning(ctx.core.heatWarning, combat.cabinTemp, heating)) {
    ctx.core.pendingHeatWarning = true; // render driver: sustain once, clear
  }
}
```
Add a cadence test that runs the climb above at 30, 60 and 144 Hz and asserts the same answer on the same step.

### WR-02: The heat geometry is read in double precision where Oolite reads `GLfloat`, which contradicts the `heat.ts` header and is not recorded in FIDELITY (external: codex, fable)

**File:** `src/sim/combat/heat.ts:15-18` (the claim), `src/sim/combat/heat.ts:80-83` (`sunProximity`, used by the player cabin, `skimRoom` and `stepShipHeat`), `src/sim/world/atmosphere.ts:41-55` (`airResistanceAt`)
**Issue:** The header says "`Math.fround` stands exactly where the C code stores or casts to a float, and nowhere else". Three reads break that claim, and FIDELITY records none of them; the rows for the player cabin, the air friction and the NPC temperature (FIDELITY lines 66, 406 and 262) are marked "faithful":
1. **Player sun term.** `sun_zd = sun->zero_distance; sun_cr = sun->collision_radius` (`PlayerEntity.m:2631-2633`) reads two `GLfloat` fields (`Entity.h:100,103`). `sunProximity` reads the double squared distance and the double `layout.sun.radius`. Lave's sun radius, 84,449.095459, is not a float32 value.
2. **NPC sun term.** `sun_cr = sun->collision_radius` (`ShipEntity.m:2235`) is the same `GLfloat`, set from the double `sun_radius` through `setRadius:(GLfloat)` (`Universe.m:1530`, `OOSunEntity.m:669-671`). Only the NPC's squared distance is a double (`HPdistance2`). Codex's fix overlooks this read.
3. **Air factor.** `trueAlt = (sqrt(zero_distance) - collision_radius) / kMesosphere` (`OOPlanetEntity.m:516`) reads the planet's `GLfloat` fields. `airResistanceAt` uses double geometry and rounds only the result.

**Effect: none a player can see.** Fable measured at most one float32 ulp of cabin in 20 of 200,000 samples, with no difference in the skim test and the same 60 s orbit result. The skim and friction cut-offs differ only in a band millimetres wide. Codex's 0.75 example needs a radius built for it (84,449 m). The defect is that the code's own exactness claim is false and the FIDELITY rows call it faithful, which breaks the fidelity rule's "never diverge silently".

**Recommendation: the record fix.** The faithful fix (rounding the player's and the NPCs' geometry reads) is not worth it, for three reasons:
- **It cannot reach bit equality.** Oolite's inputs are not Wegolite's. Oolite integrates positions over variable frame lengths, its air factor is written only while the camera is inside the mesosphere (`OOPlanetEntity.m:513`), and the sun's `zero_distance` is probably one frame stale (update order, not measured). The FIDELITY row on NPC temperature (FIDELITY line 262) already records 156.98 in Oolite against 156.99 in Wegolite over the same 60 s. Rounding the reads would buy a stronger claim, not a measurable behaviour.
- **It touches hashed state.** The NPC temperature is hashed (`;tmp:`), and the player's cabin and air factor are in the combat hash, so pinned twin hashes and goldens would move for no behaviour gain.
- **It is not one-sided.** Rounding only the player's reads, as Codex proposes, leaves the NPC radius read wrong too.

**Fix:**
- **Header.** Change the `heat.ts` header sentence to: "`Math.fround` stands where the C code stores or casts a heat term to a float. The geometry is read in double: Oolite's `zero_distance` and `collision_radius` of the sun and the planet are `GLfloat` fields, which the port does not round (FIDELITY E-4xx)."
- **atmosphere.ts.** Add the same note to the `airResistanceAt` doc.
- **FIDELITY.** Add one row, linked from the player cabin, air friction, skim and NPC temperature rows (FIDELITY lines 66, 406, 409 and 262). It should say the sun and planet distances and radii are read as doubles, measured effect at most one ulp of cabin and no cut-off change, and why rounding is not done (inputs not bit-equal to Oolite's, plus hash churn).

## Info

### IN-01: The scoop HUD path allocates on every drawn frame (external: codex)

**File:** `src/app/session/render-driver.ts:976-991` (`scoopFacts`), `src/render/hud/draw.ts:847-970` (`scoopSections`, `drawScoop`)
**Issue:**
- **Pre-roll pods.** During the launch pre-roll the state is docked, so `scoopFacts` calls `holdPods(profile.cargo, commodities).length` on every frame. That builds a `Map`, sorts the commodities and allocates one object per pod, only to count them.
- **Draw allocations.** `scoopSections` allocates three section objects per frame (and a closure for `active`), and `drawScoop` builds five `rgba(...)` strings per frame.

These do not cause wrong behaviour. Performance is outside this review's v1 scope, so this is recorded only because the brief lists per-frame render allocation and the project's render guidance watches CPU work per frame.
**Fix:**
- Count with `holdPodsUsed(profile.cargo, ctx.core.commodityUnits)` (`src/sim/economy/cargo.ts:93`), which needs no pod objects.
- Precompute the `ready` and `full` section tuples and their colour strings as module constants.
- For `active`, keep one colour prefix and vary only the alpha, or set `context.globalAlpha` per section with a constant `fillStyle`.

---

_Reviewed: 2026-12-18T06:30:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
