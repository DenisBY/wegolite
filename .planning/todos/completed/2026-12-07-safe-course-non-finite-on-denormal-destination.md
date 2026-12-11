---
created: 2026-12-07T00:00:00.000Z
title: safeCourse returns a non-finite coordinate for a denormal destination
source: Phase 24 plan 24-04 remote full suite (an unseeded property run); pre-existing, not a Phase 24 change
area: sim
severity: minor
files:
  - src/sim/world/view-impl.ts
  - tests/sim/world/view-facts.property.test.ts
---

## Problem

The property "should always answer a finite value or the documented empty answer, never throwing"
(`tests/sim/world/view-facts.property.test.ts:42`) is unseeded, and one remote run of the full suite found a
counterexample. `view.safeCourse` returned a course with a non-finite coordinate (the assertion at line 88).

Counterexample (fast-check `seed: -348603399`, path printed by the run):

- an empty world;
- id 4 (a fixed body, since the world has no ships);
- destination `{ x: 0, y: 5e-324, z: -1.1134798161086796e-154 }` (denormal and tiny components);
- desired range `-452760.00000000006`.

The failure reproduces on main after the wave-3 merge of Phase 24 (4a4ce223) by passing
`{ seed: -348603399, numRuns: 100 }` to that `fc.assert`. No Phase 24 commit touches `safeCourse` or
`safeVectorFrom` (`src/sim/world/view-impl.ts:330`); the code dates from Phase 23.1. Likely cause: `courseDirection`
or one of the `unitOr` calls normalises a vector whose squared length underflows to 0 or a denormal, so a division
gives Infinity or NaN.

## Solution

Find which step goes non-finite for that input, then decide against Oolite's `safeVectorFrom`
(read at pin 7437f22): Oolite works in floats, so a denormal course there behaves differently. Either guard the
normalisation as the C does, or document the input as outside the domain and narrow the arbitrary. Pin the seed as an
example-based case either way, so the property stays a property and the case stays fixed.

## Resolution (2026-12-11, plan 26-03)

Closed by commit 8560fd38 (the failing test came first, in 68fd956a). The reproduction named the step: the counterexample's
course direction stayed finite (its squared length 1.24e-308 is subnormal, not 0), and the planet ahead put the course's
nearest point off the planet's centre by `(0, 2.0e-164, 0)`, whose squared length underflows to 0. `unitOr` divided by that
zero length, so the outward push and the course went `{ NaN, Infinity, NaN }`. Oolite builds the outward push as
`if (outward.x || outward.y || outward.z) outward = HPvector_normal(outward); else outward.y = 1.0;`
(`Universe.m:5455-5458`), and `HPvector_normal` answers the zero vector when the squared length is 0
(`OOHPVector.h:265-271`, `:288-291`; doubles, as in Wegolite). `unitOr` and `courseDirection` now follow that rule, FIDELITY
E-385 records it as faithful, the counterexample is an example test, and the property runs a second time with
`{ seed: -348603399, numRuns: 100 }`. The arbitraries are unchanged.
