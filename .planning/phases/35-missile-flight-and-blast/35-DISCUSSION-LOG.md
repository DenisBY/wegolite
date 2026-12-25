# Phase 35: Missile Flight and Blast - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md; this log preserves the alternatives considered.

**Date:** 2026-12-24
**Phase:** 35-missile-flight-and-blast
**Areas discussed:** a target that disappears, the player's own blast, the explosion's look, the game-over text

The discussion was held in Russian; the options are translated. All four questions were asked at once, the first three from the research and the fourth found while checking the code.

---

## A target that disappears

| Option | Description | Selected |
|--------|-------------|----------|
| Detonates, as in Oolite (recommended) | Correct ROADMAP and AI-06; no blast beyond 32 km or when lost before homing | ✓ |
| Ends without a blast | Keep the requirement; a divergence with a FIDELITY row | |

## The player's own blast on the player's own ship, police or station near

| Option | Description | Selected |
|--------|-------------|----------|
| No offence (recommended) | Damage stays; any other clean victim stays an offence; one FIDELITY row | ✓ |
| An offence, as in Oolite | Exact, but a newcomer is wanted for firing at a pirate | |

## The explosion's look

| Option | Description | Selected |
|--------|-------------|----------|
| The existing ship explosion (recommended) | Large for a detonation, small otherwise; no new effects | |
| Port Oolite's effects | Closest to the original; three new effects | |
| A design of its own from mockups | As with the capsule; a mockup step before planning | ✓ |

**Notes:** the owner did not take the recommendation and asked for mockups from both Opus 5.6 and Fable 5.2. The two worked from one brief without seeing each other's designs.

### The mockup round

| Page | Design | Selected |
|---|---|---|
| Opus | Fireball (recommended) | ✓ both looks |
| Opus | Lance; Shock disc; Vector | |
| Fable | Lance; Sphere; Cluster; Vector | |

### Does the explosion fly on with the missile?

| Option | Selected |
|---|---|
| Stays where the missile ended (recommended) | ✓ |
| Flies on at the missile's speed, as in Oolite | |

## The game-over text

| Option | Description | Selected |
|--------|-------------|----------|
| Another's and one's own told apart (recommended) | "Destroyed by a missile", "Destroyed by your own missile" | ✓ |
| The missile's name | "Destroyed by Missile" | |
| The missile and who fired it | "Destroyed by a missile from <ship>"; needs a fallback text | |

---

## Claude's Discretion

Told for information, no objection: contact duds at close range are kept. Everything else in the research's recommendations was not asked and is left to the plan.

## Deferred Ideas

None.
