---
phase: 28-close-range-sun
verified: 2026-12-16T00:55:00Z
status: passed
behaviours_checked: 12
passed: 12
failed: 0
---

# Phase 28: Live browser check

**Build:** the dev server on main at `409e0648` (source tree of `f8c45b51`), `http://192.168.178.5:5173/?test=1`, traffic off, real clock.
**Browser:** Chromium on the remote test machine, hardware GPU (ANGLE D3D12, GeForce RTX 4060), 1280x720.
**Method:** the orchestrator drove the page through Playwright. A New game was launched by the button; the ship was then placed with the `?test=1` hooks at measured distances from the sun's centre (R = sun radius), and the pixels of the page's screenshots were read. The approach was not flown by hand.

| # | Behaviour | Observed | Result |
|---|-----------|----------|--------|
| 1 | Docked: no star glare | `starGlare` 0 | pass |
| 2 | The sun is a flat white disc with a soft corona at 7, 3, 2, 1.5 and 1.1 R | Looked at 3 R and 1.1 R: a clean round edge, a streaked corona; at 1.1 R the disc fills the view | pass |
| 3 | Star glare only inside its altitude, stronger lower down (sun behind the ship) | Screen level 112, 72, 35, 7 at 1.1, 1.2, 1.3, 1.4 R; 0 at 1.5 and 3 R | pass |
| 4 | The glare covers the whole screen | The same level in the four corners and above the middle at each distance (also answers review finding IN-07) | pass |
| 5 | The glare costs one draw call | With the sun behind: 6 calls at 1.4 R, 5 at 1.5 R | pass |
| 6 | The corona moves in flight | 74 573 changed pixels over 0.7 s at 3 R, at most 24 of 255 levels | pass |
| 7 | It stands still while paused and goes on after | 0 changed pixels over 1.5 s paused; moving again after | pass |
| 8 | Beside the sun at 1.5 R, looking 80 degrees off, the outer corona shows without tears | A smooth fading band at the screen's edge | pass |
| 9 | No star shows through a sun beyond the star shell (WR-01) | 18 poses at 18.5, 20 and 22 R (1.56 to 1.86 million m): 0 dark pixels on the disc, where about 790 would be expected at the sky's own star density | pass |
| 10 | 60 frames a second close to the sun | 60 at 2 R and at 1.1 R | pass |
| 11 | The chart opens over the sun and closes again | Opened and closed; same 6 draw calls after | pass |
| 12 | A jump builds the new system's own sun | Lave to Zaonce: a wider bluish corona, a bluish glare (100, 105, 123) at 1.2 R, 6 calls | pass |

Console: 0 errors. The 6 warnings came from this check's own pixel reading.

## Notes

- One or two grey pixels on the disc at 3 R are dust in front of the ship: they were gone after a move of 1.7 km, where stars would have stayed.
- The HUD's thin labels are hard to read where they cross the white disc. The HUD is not part of this phase.
- Not checked live: a flight over the pole of the sun's axis (unit tests hold it), the traffic-on build near the sun, the death screen.
