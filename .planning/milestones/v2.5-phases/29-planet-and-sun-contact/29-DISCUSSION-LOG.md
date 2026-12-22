# Phase 29: Planet and Sun Contact - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md; this log preserves the alternatives considered.

**Date:** 2026-12-16
**Phase:** 29-planet-and-sun-contact
**Areas discussed:** landing, the game-over line, the wreck's explosion, the station name

The research and the headless-Oolite measurement were done before the discussion. The questions were put in Russian; this log is a translation.

---

## Landing

| Option | Description | Selected |
|--------|-------------|----------|
| All land | As Oolite's authors intended; a FIDELITY row. A ship that touches the planet while not landing still dies | ✓ |
| Exactly as Oolite | Now and then a landing ship explodes for no reason the player can see | |

**User's choice:** all land (the recommendation).

---

## The game-over line

| Option | Description | Selected |
|--------|-------------|----------|
| "Crashed into the planet" / "Flew into the sun" | Clearer to a newcomer, leaves room for the overheating line | ✓ |
| "Collided with the planet" / "Collided with the sun" | In the style of the other lines | |

**User's choice:** the first pair (the recommendation).

---

## The wreck's explosion

| Option | Description | Selected |
|--------|-------------|----------|
| A cloud for all five wreck shapes | The player sees every wreck explode | ✓ |
| Draw the fragments as well | Closer to Oolite, extra work | later, as a separate task |
| Two shapes without any effect | They just disappear | |

**User's choice:** "the cloud for now, the fragments as a separate task for later".
**Notes:** The owner first asked what the fragments are for and whether one can interact with them. Answer, read in Oolite's source: decoration only, no collisions, gone in under two seconds.

---

## The station name with traffic off

| Option | Description | Selected |
|--------|-------------|----------|
| Fix it in this phase | One small task on a line the phase changes anyway | ✓ |
| Leave it | Stays in the todo list; blocks nothing | |

**User's choice:** fix it (the recommendation).

---

## Claude's Discretion

File names, the plan split, whether a contact emits `shipHit`, and how the station name reaches the line.

## Deferred Ideas

Explosion fragment sprites: todo `2026-12-16-explosion-fragment-sprites`.
