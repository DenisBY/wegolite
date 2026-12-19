# Phase 32: NPC Escape Capsules and Rescue - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-19
**Phase:** 32-npc-escape-capsules-and-rescue
**Areas discussed:** Police and hulks, Wreck-gate todo, Capsule explosion, Jettison of a scooped capsule, Rescue messages, Newcomer hint

The conversation with the owner was in Russian; the options are translated here.

---

## Police and hulks

| Option | Description | Selected |
|--------|-------------|----------|
| As in Oolite (recommended) | Only abandoned police hulls self-destruct after 10 s, the rest drift; SC1 and AI-10 reworded | ✓ |
| Police destroy every hulk | Divergence: police and defenders attack any hulk; new AI behaviour and a FIDELITY row | |

**User's choice:** As in Oolite.

---

## Wreck-gate todo (`2026-12-11-wrecks-never-spawn-in-busy-systems`)

| Option | Description | Selected |
|--------|-------------|----------|
| Leave pending (recommended) | Phase 32 only recomputes the reserve; the gate stays | |
| Fold into Phase 32 | Its own choice and a measurement of the entity peak | ✓ |

| Option | Description | Selected |
|--------|-------------|----------|
| Wrecks up to the general debris limit (recommended) | Drop the 128 gate; bounded by 95% of 256 like other debris | |
| Own wreck limit | Count only live wrecks, N by measurement; divergence | |
| Research decides by measurement | Top-up research measures both and recommends; owner asked again if it diverges from Oolite | ✓ |

**User's choice:** Fold in; the top-up research decides by measurement.

---

## Capsule explosion

| Option | Description | Selected |
|--------|-------------|----------|
| Flash only (recommended) | No new assets, FIDELITY row beside E-173, fragment todo stays pending | |
| Flash and real fragments | Fold the fragment-sprites todo: two Oolite textures, multi-texture explosion layer; Phase 29 wrecks get fragments too | ✓ |
| Flash and stand-in clouds | The player's small and big clouds; draws a fire texture Oolite does not draw for a capsule | |

**User's choice:** Flash and real fragments.

---

## Jettison of a scooped capsule

| Option | Description | Selected |
|--------|-------------|----------|
| As in Oolite (recommended) | Jettisoned capsule flies again with its crew and shuttle AI | ✓ |
| Forbid jettison of capsules | Capsule stays in the hold until docking; divergence with a FIDELITY row | |

**User's choice:** As in Oolite.

---

## Rescue messages

| Option | Description | Selected |
|--------|-------------|----------|
| List on the station screen (recommended) | Rescue lines listed beside the station message until launch | ✓ |
| Separate report window | Window after docking, closed by a key; new UI element | |

**User's choice:** List on the station screen.

---

## Newcomer hint

| Option | Description | Selected |
|--------|-------------|----------|
| No, as in Oolite (recommended) | Oolite's scoop message and the dock lines suffice | |
| One-time hint | On the first capsule in scanner range, one line such as "Escape capsule nearby: scoop it for a reward at the station."; FIDELITY row | ✓ |

**User's choice:** One-time hint.

---

## Claude's Discretion

- One phase versus the 32a/32b split (one phase, one switch in the last plan; split only past about 11 plans).
- Every research recommendation not put to the owner (abandonment order, hulk hand-off, crew port, shuttle tree, settlement draw
  purpose, doppelganger exclusion, save validation).

## Deferred Ideas

None.
