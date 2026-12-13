---
created: 2026-12-04T15:00:00.000Z
title: Show a threat level on the system data screen (F7), computed from Oolite's population rates
source: owner request 2026-12-04, during Phase 23.1 planning
area: ui, sim/world
severity: feature
resolves_phase: null
files:
  - src/ui/station-model.ts (the system data fields list, around `sysdata-govt`, :841-860)
  - src/sim/world/population/plan.ts (`entryRates(facts)` :184, `EntryRates.pirates` / `police` / `hlight` / `interceptors` / `traders`)
  - the UI labels (descriptions / localisation table that holds `sysdata-*` keys)
  - FIDELITY.md (a new divergence row: Oolite shows no threat level)
  - CHANGELOG.md
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Request

The owner (2026-12-04): next to the planet's description on the system data screen, show a threat level, so a
player can judge how dangerous a system is before jumping there.

## Why it can be computed

Wegolite already ports the planning half of Oolite's populator (`oolite-populator.js` at pin 7437f22, the rates block
around `:258-410`) as `entryRates(facts)` in `src/sim/world/population/plan.ts`. For any system it returns, per hour:
- `pirates` = `pindependents + pflight + pfmedium + pfheavy`. `pindependents = (1 - government / 12) * traders`
  (`:343`), and the organised packs grow as the government falls (`:352-370`);
- `police`, `hlight` (light hunters), `interceptors`;
- `traders`, `freighters`, `couriers`, `smugglers`.

The inputs are the system's own facts (government, economy, techlevel, neighbourhood, lane lengths), so the value is
deterministic per system, needs no running world, and can be shown for any system on the chart, not only the current
one. Note that `trdanger` (`:281-301`) depends on the local (departure) system and only affects trader rates. The
threat formula should either use the target system alone or say how it treats this.

## Decisions to make when it is scheduled

- **The formula and the scale.** Options: (a) expected pirate ships, or pirate groups, per hour; (b) a ratio of pirates
  to protection (`pirates / (police + hlight + interceptors)`); (c) a banded label (for example Low / Moderate /
  High / Extreme) from (a) or (b), with fixed thresholds. Pick one, calibrate it against the eight governments on a
  few known systems (Lave, an anarchy, a corporate state), and pin the values in a unit test.
- **The presentation (owner, 2026-12-04).** Show it either as a bar (a small gauge) or as plain text (a banded
  label such as Low / Moderate / High / Extreme), not as a raw number. Pick one of the two when scheduled.
- **The text.** A new row on the F7 system data screen, near the government line, with the label and the value
  wording. Under the newcomer-friendly text rule, a short legend may say what it measures.
- **Fidelity.** Oolite's system data screen has no threat line, so this is a recorded divergence. Add a FIDELITY.md row
  with the reason (clarity for new players) and have reviewer models agree, per the fidelity rule.
- **Phase 25 interaction.** Police and hunters only fly from Phase 25. Decide whether the value counts them before
  they exist, or whether the formula switches when they land. The population rates already include them, so
  option (b) is stable across phases.

## When to act

Meaningful once pirates attack in ordinary play, so after the Phase 23.1 switch-on. It is a small UI and sim-read task
(a `/gsd-quick` candidate), independent of Phases 24-26. Weigh it at the next todo triage.
