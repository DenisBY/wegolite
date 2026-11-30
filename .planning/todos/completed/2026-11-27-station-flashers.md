---
created: 2026-11-27T18:00:00.000Z
title: Draw the main station's flashers (14 per station in Oolite)
source: Phase 22.1 owner decision D-C, 2026-11-27
area: render
severity: minor
files:
  - src/render/bodies/station.ts
  - src/render/bodies/buoy.ts
  - tests/render/station.test.ts
  - FIDELITY.md
---

## Problem

Oolite draws 14 `flasher` subentities on each main station: the templates
`oolite_template_coriolis-station`, `oolite_template_dodecahedron-station` and
`oolite_template_icosahedron-station` in `shipdata.plist` list them, and
`-[ShipEntity setUpOneFlasher:]` (`src/Core/Entities/ShipEntity.m:851`) builds each as an
`OOFlasherEntity`. Wegolite draws none for any station, the Coriolis included, so the absence
is unrelated to the station kind. Phase 22.1 gave every system its own station model and left
the flashers out by owner decision D-C of 2026-11-27 (PROJECT.md Key Decisions, the Phase 22.1
row).

The divergence is recorded in FIDELITY.md ("Main station flashers (14 `flasher` subentities on
each station type) are not drawn (owner decision D-C)").

## Solution

1. Read the 14 flasher definitions of each of the three station templates from
   `shipdata.plist` (position, size, frequency, phase, colours; the buoy flashers in
   `src/render/bodies/buoy.ts` are the precedent for the compiled form and the drawing).
2. Compile them into each station GLB's extras (`tools/oolite-ingest/convert/glb.ts`) and draw
   them from `src/render/bodies/station.ts`, mindful of the draw-call budget (QUAL-09): 42
   flashers are 14 more draws per station unless they are batched.
3. Replace the tripwire in `tests/render/station.test.ts` ("draws no flasher ...", which names
   this todo) with a test of the drawn flashers, and change the FIDELITY.md row to `faithful`
   or record what remains different.

## Closed

Closed by plan 22.3-06 (Phase 22.3, WORLD-26); the closure was moved to plan 22.3-13, beside the D-C record this todo came from (plan check of 520714c8):

- **The batch:** `createFlasherBatch` in `src/render/bodies/flashers.ts` draws each main station's 14 flashers in one draw call: a `THREE.Mesh` over an `InstancedBufferGeometry` of 14 instances, named `station-flashers` and parented to the station model. `createStation`/`attachModel` in `src/render/bodies/station.ts` attach it and `applyFrame` (`src/render/sync.ts`) updates it each frame on the flight clock. The lights come from the station GLBs' `extras.oolite.flashers` (plan 22.3-03); plan 22.3-09 put them on the tone-map contract.
- **The tests that replaced the D-C tripwire.** The case "draws no flasher (deferred, owner decision D-C; todo 2026-11-27-station-flashers)" in `tests/render/station.test.ts` is gone. Its replacements: "the Coriolis station's flashers (Phase 22.3, WORLD-26)" and "the %s station's flashers (Phase 22.3, WORLD-26)" for all three kinds in `tests/render/station.test.ts`; "createFlasherBatch (Phase 22.3, WORLD-26)" and "flasherDistanceFade (OOLightParticleEntity.m)" in `tests/render/flashers.test.ts`; "applyFrame and the station flashers" in `tests/render/sync.test.ts`; "runs the station flashers while launching on the flight clock" in `tests/app/session/render-driver.test.ts`; and `world.stationFlashers` 14 per kind in `tests/e2e/stations.spec.ts`.
- **Each budget scene's calls before and after** (plan 22.3-06, remote, one session, ANNOT_BASE `2455379c` against `0f2c976f`): Lave docked 13 and 13; Lave launching 13 and 14 (the one scene with the station ahead of the camera, +1 call and +28 triangles); Lave in flight 10 and 10; Diso docked 13 and 13; Diso in flight 10 and 10; Coriolis, Dodecahedron and Icosahedron docked 13, 12 and 12, unchanged; traffic with models held 9 and 9, loaded 22 and 22; full anarchy 39 and 39, after the kill 41 and 41. All within the 80-call budget. The later output pass (plan 22.3-15) adds one call to every scene; the phase gate's counts are in `docs/PERFORMANCE.md` and the 22.3-13 SUMMARY.
- **FIDELITY:** E-214 records the drawn flashers and what still differs (the `MAX_FLASHERS` cap of 32, the refusal of a bright fraction of exactly 0 or 1).
- **The D-C record:** plan 22.3-13 appended "D-C closed in Phase 22.3" to the Phase 22.1 row of `.planning/PROJECT.md` Key Decisions; the two D-C sentences stay verbatim there as the record of Phase 22.1.
