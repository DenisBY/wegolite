---
created: 2026-11-29T12:00:00.000Z
title: Draw the police Vipers' flashers (8 on each Viper, Viper Interceptor and Viper Pursuit in Oolite)
source: Phase 22.3 plan 09 (planner's choice under the ROADMAP's Extended scope; WORLD-26)
area: render
severity: minor
files:
  - tools/oolite-ingest/convert/glb.ts
  - src/render/bodies/npc-ships.ts
  - src/render/bodies/flashers.ts
  - tests/guards/npc-flashers-tripwire.test.ts
  - FIDELITY.md
---

## Problem

Oolite gives each police Viper, Viper Interceptor and Viper Pursuit 8 `flasher` subentities:
`oolite_template_viper` (`shipdata.plist:3831`) and `oolite_template_viper-interceptor`
(`shipdata.plist:3969`) list them, and `oolite_template_viper-pursuit` is `like_ship` of the
Viper template (`shipdata.plist:4109-4111`), so it inherits the Viper's eight. Wegolite ships
`viper.glb`, `viper-interceptor.glb` and `viper-pursuit.glb` and draws none of them.

Every one of the sixteen declarations has `initially_on = no`, so Oolite draws them only while
the police AI has the lights on. The rule, exactly:

- The police priority list (`Resources/AIs/oolite-policeAI.js`) puts
  `preconfiguration: ai.configurationLightsOn` on its entry 1, the fight entry (`:68`), and
  `preconfiguration: ai.configurationLightsOff` on the fineable-offender entry (`:100`).
- `preconfiguration` runs each time the priority evaluation reaches its entry, whether or not
  the entry's condition holds (`Resources/Scripts/oolite-priorityai.js:111-116`). So
  `configurationLightsOn` runs on every evaluation, and `configurationLightsOff` only when the
  evaluation gets as far as the fineable-offender entry.
- The lights therefore stay on through combat, distress responses and attacks on fugitives or
  serious offenders, and go off while the Viper fines an offender or patrols. A patrolling Viper
  shows none.
- A flasher with `initially_on = no` is created inactive (`OOFlasherEntity.m:59`).
- The two configurations set `ship.lightsActive` (`oolite-priorityai.js:4835-4844`), which turns
  every flasher subentity on or off (`ShipEntity.m:11857-11886`); an inactive flasher draws
  nothing (`OOFlasherEntity.m:59, 173-185`).

FIDELITY E-225 records the absence. PROJECT.md: "Police Viper flashers deferred (Phase 22.3,
WORLD-26; planner's choice under the ROADMAP's Extended scope)".

## Prerequisite

A Wegolite equivalent of the AI's lights switch (`lightsActive` per NPC ship, driven by the
police priorities above). Police do not fly yet (Phase 25), so there is nothing to switch.

## Solution

1. Compile the lists into the NPC GLB extras with `flasherLights`
   (`tools/oolite-ingest/convert/glb.ts`), whose defaults plan 22.3-03 set to Oolite's registry
   defaults: size 8.0 and frequency 2.0 (`OOShipRegistry.m:1366, 1379`). The Viper templates set
   no `frequency`, so their lights blink at the default 2.0; each sets `size = 6` and
   `bright_fraction = 0.3`.
2. Draw them with `createFlasherBatch` (`src/render/bodies/flashers.ts`) on the contract,
   tone-mapped with Oolite's raw tint as plan 22.3-06 built the station batch, one call per
   ship, shown only while that ship's lights are on.
3. Measure the draw-call budget (QUAL-09) with police traffic before and after.
4. Replace the tripwire `tests/guards/npc-flashers-tripwire.test.ts` with tests of the drawn
   flashers, and rewrite FIDELITY E-225 as `faithful` or with what remains different.

The eight lights of each template, transcribed by hand from `shipdata.plist` 3889-3961 (the
Viper) and 4028-4100 (the Viper Interceptor); the two templates list the same eight, and the
Viper Pursuit inherits the Viper's. Oolite's coordinates (Wegolite's GLBs negate Z, as the
station build does). Every light: `size` 6, `bright_fraction` 0.3, `initially_on` no, no
`frequency` (registry default 2.0), one colour given by its hue alone.

| Light | Position (x, y, z) | Hue | Phase |
| ----- | ------------------ | --- | ----- |
| 1     | (-21.88, 0.0, -20.63) | 260 | 0.6 |
| 2     | (-18.75, 0.0, -13.75) | 260 | 0.7 |
| 3     | (-15.63, 0.0, -6.88)  | 260 | 0.8 |
| 4     | (-12.50, 0.0, 0.00)   | 260 | 0.9 |
| 5     | (21.88, 0.0, -20.63)  | 310 | 0.6 |
| 6     | (18.75, 0.0, -13.75)  | 310 | 0.7 |
| 7     | (15.63, 0.0, -6.88)   | 310 | 0.8 |
| 8     | (12.50, 0.0, 0.0)     | 310 | 0.9 |

Four lights at hue 260 (negative x) and four at hue 310 (positive x), the phases 0.6 to 0.9
once per hue.

## Tripwire

`tests/guards/npc-flashers-tripwire.test.ts` fails, naming this todo, when any `src/` module
other than the three flasher owners (`src/render/bodies/flashers.ts`, `buoy.ts`, `station.ts`)
imports the flasher module, imports the buoy module's flasher symbols, or reads a flasher extras
key, and when a committed NPC GLB carries a flasher list. Its limits: it sees imports, the
extras-key pattern and the committed GLBs, not a reader reimplemented under another name, so a
reviewer of NPC rendering code checks this todo too.

## Closed

Closed by plan 25-17 (Phase 25), once the police flew and switched their lamps (plan 25-07's
`Entity.lightsActive`, set by `configurationLightsOn` and `configurationLightsOff`):

- **The lists:** the converter's single-mesh path now writes `extras.oolite.flashers[key]` into
  `viper.glb`, `viper-interceptor.glb` and `viper-pursuit.glb` (regenerated by the content build;
  mesh and textures unchanged, proven by a test; `ASSETS.md` carries the new hashes). No other NPC
  or debris GLB carries a list.
- **The switch:** `npcContacts` reports `lights: true` exactly for a ship whose `lightsActive` is
  set.
- **The drawing:** `createNpcFlashers` (`src/render/bodies/npc-flashers.ts`) draws every lit
  ship's lights as one instanced mesh, one draw call, with the station batch's shader, wave,
  colours, squared-distance fade and session flasher clock instead of one batch per ship (step 2
  of the solution above). Each ship fades by its own distance; past the 2,048-light capacity the
  farthest ships drop; a malformed list is refused by name once and the hull drawn without lights.
  The probe reports the drawn count as `world.npcFlashers`.
- **The tripwire** `tests/guards/npc-flashers-tripwire.test.ts` is deleted; its replacements are
  the converter tests "the police Viper flashers (plan 25-17)" in
  `tools/oolite-ingest/convert/glb.test.ts`, "npcContacts lights (plan 25-17)" in
  `tests/sim/world/contacts.test.ts`, `tests/render/npc-flashers.test.ts`, and the browser spec
  `tests/e2e/police-flashers.spec.ts`.
- **The budget (step 3):** the police fight of the spec (Leesti, epoch 0, a fugitive 4 km from a
  police group, 24 lights after 240 ticks) draws 26 calls and 69 602 triangles on the remote
  test machine; the anarchy counts are in `docs/PERFORMANCE.md` ("Phase gate (Phase 22.3)",
  column "Calls 25-17").
- **FIDELITY:** E-225 is `faithful`, with the one-mesh remark; E-214's recorded differences in how
  a light is drawn apply to these lights too.
