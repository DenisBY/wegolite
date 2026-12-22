---
phase: 29-planet-and-sun-contact
verified: 2026-12-16T16:00:26Z
status: passed
behaviours_checked: 5
passed: 5
failed: 0
---

# Phase 29: Live browser check

**Build:** the dev server on main at `f415586f`, `http://192.168.178.5:5173/?test=1&traffic=1` (NPC traffic on).
**Browser:** Chromium on the remote test machine, hardware GPU (ANGLE D3D12, GeForce RTX 4060), 1280x720.
**Method:** the orchestrator drove the page through Playwright at Lave. New game and the launch button, then the ship was placed with the `?test=1` hooks. The orchestrator looked at the pictures; no picture is kept as evidence. The owner has not looked.

| # | Behaviour | Observed | Result |
|---|-----------|----------|--------|
| 1 | Flying into the planet kills the player | Placed 900 m above the surface, nose down, real clock, thrust from 175 m/s: dead 71.7 m above the surface, cause `stellar`, culprit `planet` | pass |
| 2 | The planet's death screen is readable | "Game Over", "Crashed into the planet", the score and "Press Space", yellow on a dark starry sky | pass |
| 3 | Reaching the sun kills the player | Moved inwards in steps of 1 km with the hook, not flown: dead at about 84 km from the sun's centre, cause `stellar`, culprit `sun` | pass |
| 4 | The sun's death screen is readable | The same four lines with "Flew into the sun", on a dark starry sky; no glare over the text | pass |
| 5 | A burnt-out wreck shows its own cloud | Manual clock, a test Viper shot down 1,500 m ahead. After the ship's flash and explosion a second pale cloud without a flash appears beside it, drifts away, grows and is gone about 4.3 s after the kill | pass |

Console: no error and no warning in the last page session; the earlier ones were not read.

## Notes

- Neither body is seen on its death screen. The dead camera looks aft from inside the body (Phase 20, D-01, as in Oolite), and a sphere seen from inside is not drawn.
- The cloud is faint over the bright planet that was behind it in this check. It was not looked at over a dark sky.
- Not checked live: a landing NPC, an NPC that dies on a body, the torus drive near a destroyed buoy, the station's name on the game-over line with traffic off. Unit and scenario tests hold them.
