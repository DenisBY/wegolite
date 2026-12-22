# Phase 28: Close-Range Sun - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-14
**Phase:** 28-close-range-sun
**Areas discussed:** Corona shimmer, Oolite artefacts close to the sun, Inside the sun before Phase 29 (and the light-mask todo triage)

The conversation was held in Russian; options are translated here.

---

## Corona shimmer

| Option | Description | Selected |
|--------|-------------|----------|
| Keep the means (recommended) | Geometry only, as the roadmap says; deterministic capture comparison; shimmer becomes a todo, E-230 stays | |
| Port the shimmer in full | Per-vertex noise, time drift and corona_shimmer speed as Oolite, on a render-only RNG; one more plan; comparison must separate means from noise | ✓ |
| Static noise only | Uneven rings as one Oolite frame, no motion; still a divergence | |

**User's choice:** Port the shimmer in full.

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, port the hue drift (recommended) | Same random source as the shimmer; closes the random part of the corona; tests pin the seed | ✓ |
| No, shimmer only | Hue stays at its mean, the drift stays a divergence in E-230 | |

**User's choice:** Yes.

**Follow-up (owner, mid-discussion):** "Can we make our own shimmer? I know Fable and Opus can make it very realistic." The orchestrator explained the fidelity-rule consequences: a divergence needs to be clearly better, reviewer agreement and a FIDELITY row; the disc saturates to white, so a custom effect can live only in the corona band; Oolite's geometry and means stay so the capture comparison holds; the cost is one plan, a GPU fill-rate check and an owner pick.

| Option | Description | Selected |
|--------|-------------|----------|
| Two variants, owner picks by eye (recommended) | Oolite's shimmer first as the baseline, then a Wegolite candidate on the same geometry; side-by-side video with real Oolite; FIDELITY row with the owner's choice if ours wins | ✓ |
| Our own straight away | No Oolite shimmer port; compare only against Oolite captures | |
| Oolite's now, ours later | Phase 28 ports Oolite's; our own becomes a todo or quick task | |

**User's choice:** Two variants, owner picks by eye.

---

## Oolite artefacts close to the sun

| Option | Description | Selected |
|--------|-------------|----------|
| Copy, show the owner anything ugly (recommended) | Draw as Oolite; a clear artefact comes to the owner with side-by-side screenshots | |
| Always copy as is | Frame for frame as Oolite, even if it looks broken | |
| Fix it ourselves, without the owner | A clear artefact is fixed by reviewer-model consensus with a FIDELITY row | ✓ |

**User's choice:** Fix it ourselves, without the owner.

---

## Inside the sun before Phase 29

| Option | Description | Selected |
|--------|-------------|----------|
| By Oolite's formulas, no special case (recommended) | Star glare off at negative altitude, geometry clipped by the GPU; only finite values, no crash, no error-black; Phase 29 closes the window | ✓ |
| Fallback: screen in the disc colour | A Wegolite addition with a FIDELITY row and a test; dead code after Phase 29 | |

**User's choice:** By Oolite's formulas.

---

## Light-mask todo (triage, worth including)

| Option | Description | Selected |
|--------|-------------|----------|
| Separate quick task (recommended) | Phase 28 scope untouched; /gsd-quick after or beside it, with screenshots for the owner's pick | ✓ |
| Include in Phase 28 | One more plan and an owner pick inside the phase | |
| Leave it waiting | Pending until the next render phase | |

**User's choice:** Separate quick task.

## Claude's Discretion

- Seeding of the render-only generator (per system or per session).
- Vertex shader with uniforms vs per-frame attribute upload.
- Shimmer while paused and its time base.
- Star-glare module location and how the overlay order is enforced.
- Plan split; capture systems beyond Lave and Oresri.
- Confirming that Oolite's reducedDetail branch has no counterpart.

## Deferred Ideas

- Light mask: separate quick task (owner, 2026-12-14).
- Oolite's nova shimmer speed-up: no novas in Wegolite.
