---
created: 2026-12-16
title: The repopulation soak still files planet deaths as unattributed
area: testing
origin: Phase 29, the populated soak's contact class (PROJECT.md "Soak class for contact with the planet or the sun (Phase 29)")
files:
  - tests/measure/repop-soak.measure.ts (its own copy of `classify`; the case "the frozen soak's destruction classes: class 5 at 0, ...")
  - tests/measure/soak.measure.ts (the class 6 to copy)
audit_acknowledged:
  milestone: v2.5
  at: 2026-12-22
---

## Problem

`repop-soak.measure.ts` holds a copy of the populated soak's destruction classes without class 6, so a ship that the planet or the sun destroys falls into class 5, which that case wants to be 0. Read in the code, not run. The file is not frozen and no guard pins it (its rules file `repop-soak-rules.ts` is pinned and holds no classes).

## Solution

Copy the `stellarContacts` wrapper, the class 6 branch, the kill detail and the lander assertion. The vote of 2026-12-16 covered the populated soak only, so record the decision with the change.

## Triage

Can wait until the repopulation soak is run again; then it comes first.
