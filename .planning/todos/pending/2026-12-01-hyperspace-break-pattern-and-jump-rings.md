---
created: 2026-12-01T15:05:00.000Z
title: Draw Oolite's hyperspace tunnel (the witchspace break pattern) on arrival, and the jump rings of NPC ships entering or leaving witchspace
source: Owner, Phase 22.3 UAT (2026-12-01): "we have no hyperspace jump animation"
area: render
severity: minor
files:
  - src/render/ (a new break-pattern body; a ring effect body)
  - src/app/session/render-driver.ts
  - src/sim/hyperspace/arrival.ts (read only: the arrival event the effect hangs on)
  - FIDELITY.md
  - docs/PERFORMANCE.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Wegolite jumps with no visual effect. Oolite has two:

1. **The player's tunnel on arrival.** `PlayerEntity.m:6985-6999` ends the witchspace exit with
   `[UNIVERSE setUpBreakPattern:... forDocking:NO]`. `Universe.m:2856-2922` then spawns 10
   `OOBreakPatternEntity` rings (`OOBreakPatternEntity.m`): 128-sided polygons
   (`kOOBreakPatternMaxSides`), spaced `BREAK_PATTERN_RING_SPACING` 50 m apart ahead of the player,
   flying at the camera at `BREAK_PATTERN_RING_SPEED` 200, each with `setLifetime:i x 50`, coloured
   inner red `(1, 0, 0, 0.5)` and outer blue `(0, 0, 1, 0.25)` (or `hyperspace_tunnel_color_1/2`
   from the global settings). The view is forced forward (`setViewDirection:VIEW_FORWARD`); whether
   the HUD hides meanwhile is to be checked.
2. **NPC jump rings.** `ShipEntity.m:11767, 11822` call `addWitchspaceJumpEffectForShip:`
   (`Universe.m:2833-2840`): an expanding `OORingEffectEntity` ring and a shrinking one at a ship
   that enters or leaves witchspace, skipped while the player is in transit.

The same break pattern is also Oolite's docking and launch tunnel (`forDocking:YES`, 4 corners,
45 degrees, aspect 2.67, `PlayerEntity.m:6290, 6471`); Wegolite replaced the launch tunnel with its
own pre-roll (see `src/render/launch-camera.ts` header and FIDELITY), so only the witchspace use is
missing outright.

## Owner preference (2026-12-01)

The owner would rather show the jump as radial star streaks: the stars stretch into blue-white
lines rushing out from the centre of the view (the classic "jump to lightspeed" look), instead of
Oolite's red and blue rings. That is a deliberate divergence: it needs the reviewer models'
agreement and a FIDELITY.md row, and it must stay a generic effect of our own, not a copy of any
film's footage or assets. Decide at planning between (a) Oolite's break pattern, (b) the streaks,
(c) the streaks during the jump and Oolite's rings on arrival. The existing hyperspeed warp lines
(`src/render/bodies/dust.ts`) are a possible starting point.

The owner's references (a still and a 60-frame, 4.2 s looping GIF, looked at frame by frame on
2026-12-01) show the timing to aim for: the ordinary starfield holds for about 0.5 s; the stars then
stretch into short dashes moving outward from the centre (about 0.5 to 1.5 s); then long white,
faintly blue streaks fill the screen, radiating from a dark core at the centre (about 1.5 to 3.5 s);
then the view cuts back to a still starfield (the arrival).

## Solution

1. Read `OOBreakPatternEntity.m`, `OORingEffectEntity.m`, `Universe.m:2833-2935` and the player's
   witchspace exit in `/home/opencode/git/oolite`, including the lifetime units, the HUD's state and
   how the pattern ends (`breakPatternCounter`, `isImmuneToBreakPatternHide`).
2. Port the chosen effect (see the owner preference above) as a render-only effect started by the sim's arrival event, tone
   mapped in the HDR route (Phase 22.3), with the HUD as Oolite has it.
3. Port the NPC jump rings for ships that jump in or out with traffic on.
4. Decide with the owner whether the launch should also show the break pattern instead of, or
   before, the pre-roll (a recorded decision exists for the pre-roll).
5. Check the draw-call budget (`docs/PERFORMANCE.md`).

## Tripwire

None: a feature gap. Triage it at the next milestone planning (AGENTS.md "Todo triage before
planning").
