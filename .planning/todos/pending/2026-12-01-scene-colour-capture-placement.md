---
created: 2026-12-01T13:30:00.000Z
title: Correct the misplaced scene-colour capture records before any test reads them
source: Phase 22.3 UAT G-22.3-2 (model consensus option B, fable, opus and sonnet, 2026-12-01)
area: render
severity: minor
files:
  - tests/fixtures/oolite-reference/scene-colour.json
  - tests/render/scene-colour.oolite.test.ts
  - tests/guards/scene-colour-capture-tripwire.test.ts
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

The Phase 22.3 UAT (test 6, gap G-22.3-2) overlaid all 535 readings of the plan 22.3-01 capture
(`tests/fixtures/oolite-reference/scene-colour.json`) on the kept screenshots. Some reader
rectangles and pixels sit on the wrong thing:

- **Misplaced.** The bloom-on (pass 1) `scene` records Lave planet-sea, Lave planet-cloud, Oresri
  planet-land, Isence planet-land and Biramabi planet-cloud reuse the pass 2 rectangle after the
  planet turned. All 16 `flashers` peaks (Lave; pass 1 pixel (640, 165), pass 2 (636-637, 181))
  and all 8 `overlaps` patches named `overlap-flasher-hull` sit on the second and third flasher of
  the column, not on flasher A. The single pass 1 `dust` mote of pose `dust-card` (Lave) is over
  the nebula above the card.
- **Doubtful.** sun-disc at 40 radii reads the dark centre (`tests/render/sun.test.ts` already uses
  sun-disc-close); Lave sun-surround sits on the nebula; Isence sun-surround includes a star;
  Biramabi pass 2 planet-land and planet-cloud sit near the terminator relief; Lave pass 1
  planet-terminator sits over bright relief.
- **Flasher A's true peak** on the kept shots: (640, 152) bloom off, brightest (211, 208, 171);
  (640, 149) bloom on, brightest (214, 212, 178). Plan 22.3-11's one-sided stop still holds,
  because Wegolite reads (255, 255, 255), above both.

Impact today: none. No shipped calibration reads a misplaced record (`sun.test.ts` and
`oolite-output.test.ts` read only bloom-off `scene` records). The decision kept every value
unchanged and annotated them in the fixture's `source.placementAudit`.

## Solution

1. Re-read the misplaced records from the kept captures at `~/wegolite-reference-captures/22.3-01/`
   (the owner's local copy, outside the repository) with the audit's overlays, or re-capture them
   in the reference container (`tools/oolite-reference/`). Read the flashers at flasher A's
   position; drop or re-read the `dust-card` mote.
2. Remove the corrected entries from `source.placementAudit.misplaced` and reconsider the doubtful
   ones (re-read, drop, or keep them listed).
3. Narrow the guard to what is still misplaced, or delete it (and the `placementAudit` schema in
   `tests/render/scene-colour.oolite.test.ts`) once nothing is.

## Tripwire

`tests/guards/scene-colour-capture-tripwire.test.ts` fires when a `.ts` file under `src/`, `tests/`
or `tools/` that loads `scene-colour.json` (other than `tests/render/scene-colour.oolite.test.ts`,
the fixture's shape test) reads the `flashers`, `overlaps` or `dust` array, names
`overlap-flasher-hull` or `dust-card`, selects bloom-on or pass-1 records, or reads the `scene`
array without a bloom-off selection. Its failure names this todo and `source.placementAudit`.
