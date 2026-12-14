---
phase: 27-snapshot-v6-and-content
reviewed: 2026-12-14T12:00:00Z
depth: standard
files_reviewed: 103
files_reviewed_list:
  - ASSETS.md
  - docs/PERFORMANCE.md
  - FIDELITY.md
  - NOTICE
  - scripts/vendor-oolite.sh
  - src/app/npc-models.ts
  - src/app/probe.ts
  - src/content/schemas/explosion.ts
  - src/content/schemas/ship-hull.ts
  - src/content/schemas/ship-npc.ts
  - src/content/ships.ts
  - src/persistence/save.ts
  - src/render/bodies/atmosphere.ts
  - src/render/bodies/sun-glare.ts
  - src/sim/ai/priority/conditions-route.ts
  - src/sim/ai/test-spawn.ts
  - src/sim/combat/constants.ts
  - src/sim/combat/ledger.ts
  - src/sim/combat/state.ts
  - src/sim/economy/cargo.ts
  - src/sim/events.ts
  - src/sim/flight/sanitize.ts
  - src/sim/flight/state.ts
  - src/sim/npc/flight.ts
  - src/sim/player/outfitting.ts
  - src/sim/rng.ts
  - src/sim/world/atmosphere.ts
  - src/sim/world/crew.ts
  - src/sim/world/entity.ts
  - src/sim/world/limits.ts
  - src/sim/world/population/spawn.ts
  - src/sim/world/population/table.ts
  - src/sim/world/sanitize.ts
  - src/sim/world/serialize.ts
  - src/sim/world/snapshot.ts
  - src/sim/world/view-impl.ts
  - src/sim/world/world.ts
  - tests/app/session/flight-start-parity.test.ts
  - tests/app/session/probe-publisher.test.ts
  - tests/app/session/start-session.test.ts
  - tests/app/session/step-options.test.ts
  - tests/app/session/traffic.test.ts
  - tests/content/explosions.test.ts
  - tests/content/ships-client.test.ts
  - tests/content/ships-npc.test.ts
  - tests/e2e/anarchy.spec.ts
  - tests/e2e/budget.spec.ts
  - tests/e2e/npc-assets.spec.ts
  - tests/e2e/traffic.spec.ts
  - tests/golden/content/explosions.json
  - tests/golden/content/ships-hulls.json
  - tests/golden/content/ships.json
  - tests/golden/content/ships-npc.json
  - tests/guards/capsule-explosion-tripwire.test.ts
  - tests/guards/escape-pod-mode-tripwire.test.ts
  - tests/guards/v25-seams-tripwire.test.ts
  - tests/oracles/population/fixtures/ship-facts.json
  - tests/oracles/population/population.self.test.ts
  - tests/persistence/save-v7.test.ts
  - tests/render/oolite-output.test.ts
  - tests/render/planet-quality.test.ts
  - tests/sim/ai/scenarios/trader.scenario.test.ts
  - tests/sim/ai/test-spawn.test.ts
  - tests/sim/combat/state.test.ts
  - tests/sim/combat/v6-player-fields.test.ts
  - tests/sim/flight-escape-pod-mode.test.ts
  - tests/sim/npc/injector.test.ts
  - tests/sim/npc/step-integration.test.ts
  - tests/sim/player/damage.test.ts
  - tests/sim/rng.test.ts
  - tests/sim/v6-player-cadence.test.ts
  - tests/sim/world/capsule-records.test.ts
  - tests/sim/world/crew.test.ts
  - tests/sim/world/damage-assessment.test.ts
  - tests/sim/world/debris.test.ts
  - tests/sim/world/population/census.test.ts
  - tests/sim/world/population/debris-reserve.test.ts
  - tests/sim/world/population/kit.test.ts
  - tests/sim/world/population/spawn.test.ts
  - tests/sim/world/sanitize.test.ts
  - tests/sim/world/snapshot-codec.test.ts
  - tests/sim/world/spawn-refusal.test.ts
  - tests/sim/world/v5-cadence.test.ts
  - tests/sim/world/v5-hash.test.ts
  - tests/sim/world/v6-cadence.test.ts
  - tests/sim/world/v6-hash.test.ts
  - tests/sim/world/view.test.ts
  - tests/ui/station-outfitting.test.ts
  - tools/oolite-ingest/convert/atlas.test.ts
  - tools/oolite-ingest/convert/dat.ts
  - tools/oolite-ingest/convert/explosions.test.ts
  - tools/oolite-ingest/convert/explosions.ts
  - tools/oolite-ingest/convert/glb.ts
  - tools/oolite-ingest/convert/npc-ships.test.ts
  - tools/oolite-ingest/convert/npc-ships.ts
  - tools/oolite-ingest/convert/ship-hulls.test.ts
  - tools/oolite-ingest/convert/ship-hulls.ts
  - tools/oolite-ingest/convert/ship-mass.test.ts
  - tools/oolite-ingest/convert/ships.test.ts
  - tools/oolite-ingest/convert/ships.ts
  - tools/oolite-ingest/convert/texture-encode.test.ts
  - tools/oolite-ingest/convert/textures.test.ts
  - tools/oolite-ingest/convert/textures.ts
findings:
  critical: 0
  warning: 2
  info: 4
  total: 6
  necessity: 0
status: issues_found
---

# Phase 27: Code Review Report

**Reviewed:** 2026-12-14T12:00:00Z
**Depth:** standard
**Files Reviewed:** 103
**Status:** issues_found

## Summary

I reviewed the Phase 27 diff (`git diff f4c76b66 HEAD`) for all 103 files. For the four large modules (`snapshot.ts`, `sanitize.ts`, `world.ts`, `serialize.ts`) I read the diff hunks and the code around them. I checked the Oolite claims the code relies on against the checkout at `/home/opencode/git/oolite`:

- `ShipEntity.m:208` `ship_temperature = SHIP_MIN_CABIN_TEMP`, `:340-341` the pod fitting, `:557` `fuel_accumulator = 1.0`, `:697` the `heat_insulation` default, `:10821-10838` the pod count cap of 65, the crew legal-status OR and `setHulk:`.
- Every core `setCrew:` call passes a one-member array, so one `CrewRecord` per ship is enough.
- `shipdata.plist`: `oolite_template_cobra3` has `has_escape_pod = 0.95`; `oolite_template_cobra3-player` has role `player`; `oolite_template_escape-capsule` has `CLASS_CARGO`, `CARGO_SLAVES`, `oolite-shuttleAI.js`, the three builtin explosion effects and the emission map taken from the diffuse alpha.
- The capsule's vendored SHA-256 values match in `CHECKSUMS.sha256`, `ASSETS.md` and the files on disk.

**Overall.** The v6 bump is sound:

- The hash lines skip the new fields while they are pristine. `inj:` keeps its v5 text and position: `hasInjectors` stands in for the old `injector !== null`, and the per-ship accumulator replaces `injector.accumulator`.
- The codec, the sanitiser, the spawn-domain checks and the limits all land together, with matching bounds.
- The player-side fields, the doppelganger id and the content compile follow the established patterns.
- The widened `DAMAGEABLE_EQUIPMENT_KEYS` order cannot move the internal-damage roll. `resolveInternalDamage` walks `profile.equipment` in profile order, not this array. F3 still gates sales on `VISIBLE_EQUIPMENT_KEYS` first, so neither new key can be bought.

**Main concern.** The new crew validation does not fully check what it claims. It accepts a sparse seed array (WR-01). The snapshot finite-leaf guard also skips the new crew numbers (WR-02). Neither is reachable in ordinary play in Phase 27, because nothing writes a crew yet. Both break the codec's round-trip guarantee as soon as Phase 32 (or a hook or corrupt state) supplies a bad record.

**Necessity.** I read the necessity rubric and found no necessity finding.

## Warnings

### WR-01: `isCrewRecord` and `isMalformedCrew` accept a sparse seed, so a "valid" crew hashes as `undefined` and its snapshot cannot be restored

**File:** `src/sim/world/crew.ts:93-95` (also `src/sim/world/world.ts:845`)
**Issue:** Both guards check the seed with `Array.prototype.every`, which skips holes. A seed such as `[1, , 2, 3, 4, 5]` passes `Array.isArray`, has length 6, and passes `every`. I confirmed this in Node: `every` returns `true`, the spread gives `"1.undefined.2.3.4.5"`, and `JSON.stringify` gives `[1,null,2,3,4,5]`.

So `isCrewRecord` returns true for a record that is not a valid `CrewRecord`, which is the "lying guard" the type-discipline rules forbid. Everything downstream trusts it:

- `spawnEntity`'s `domainRefusal` accepts the record (`world.ts:1067-1072`).
- `cleanV6Fields` and `isHeldPod` / `stripInvalidPodCrew` leave it unrepaired (`sanitize.ts`, `combat/state.ts:478, 501`).
- `crewHashText` prints `undefined` into the entity hash line and the combat `hold:` part.
- `copyCrew` / `copyCrewSnapshot` turn the hole into `undefined`, which `parseCrew` then refuses (`boundedInteger(undefined)`). A world the sanitiser calls clean therefore produces a snapshot that `restoreWorld` rejects.

This breaks the codec contract that every sanitised world round-trips.

**Fix:** Check each index explicitly so holes fail:

```ts
// crew.ts
Array.isArray(seed) &&
  seed.length === SEED_BYTES &&
  Array.from({ length: SEED_BYTES }, (_, i) =>
    Object.hasOwn(seed, i) && isIntegerIn(seed[i], MAX_CREW_SEED_BYTE),
  ).every(Boolean) &&
```

Apply the same index loop in `isMalformedCrew` (`world.ts:845`). Add a sparse-seed case to `tests/sim/world/crew.test.ts` and `tests/sim/world/sanitize.test.ts`: the crew must be refused at spawn and repaired to `null` (or stripped from a pod) by the sanitiser.

### WR-02: `requireFiniteEntity` skips the new crew leaves, so a non-finite crew number snapshots as `null` instead of being refused

**File:** `src/sim/world/snapshot.ts:576-641` (the v6 block at 636-641 and the `holdScooped` loop at 624)
**Issue:** `requireFiniteEntity` says it refuses "the first non-finite number leaf of `entity`", and the phase extended it to every new scalar: `temperature`, `heatInsulation`, `selfDestructTick`, `escapePodsLaunched` and `fuelAccumulator`. It does not check the nine numbers of `entity.crew`, or the crew of each `holdScooped` pod. The `holdScooped` loop checks only `pod.amount`.

A `NaN` or `Infinity` in a crew field has two effects:

- `crewHashText` prints `NaN` into the hash.
- `snapshotWorld` emits it, and `JSON.stringify` turns it into `null`. `parseCrew` then refuses the snapshot, when `snapshotWorld` should have thrown at capture.

The guard exists for exactly this case, and every other numeric leaf, `holdScooped[i].amount` included, already gets it.
**Fix:** Add a helper and call it for the entity crew and for each scooped pod's crew:

```ts
function requireFiniteCrew(crew: CrewRecord, at: string): void {
  crew.seed.forEach((byte, i) => requireFinite(byte, `${at}.seed[${String(i)}]`));
  requireFinite(crew.originSystem, `${at}.originSystem`);
  requireFinite(crew.legalStatus, `${at}.legalStatus`);
  requireFinite(crew.insuranceCredits, `${at}.insuranceCredits`);
}
// in requireFiniteEntity:
if (entity.crew !== null) requireFiniteCrew(entity.crew, `${at}.crew`);
entity.holdScooped.forEach((pod, i) => {
  requireFinite(pod.amount, `${at}.holdScooped[${String(i)}].amount`);
  if (pod.crew !== undefined) requireFiniteCrew(pod.crew, `${at}.holdScooped[${String(i)}].crew`);
});
```

## Info

### IN-01: The player's new combat fields are neither reset at docking nor saved, so a docked hash will depend on whether the game was reloaded once Phase 30 writes them

**File:** `src/sim/combat/state.ts:157-183` (`dockReset` at 271-281)
**Issue:** `fuelAccumulator` and `airResistanceFactor` are hashed whenever they are not 0. They are documented as "Not saved", but `dockReset` does not zero them (it does zero `cabinTemp`, the shields and the ident target). Once Phase 30 writes either field, a docked session that carries on will hash differently from the same docked state reloaded from its save, which rebuilds a pristine combat state. In Oolite, `airResistanceFactor` returns to 0 as soon as the ship is outside the mesosphere, and a docked ship always is. Nothing writes either field in Phase 27, so this is a hand-off gap, not a live defect. Neither field's doc mentions the docking or reload rule.
**Fix:** In the two field docs, record that Phase 30 must zero `airResistanceFactor` in `dockReset` and must decide whether `fuelAccumulator` survives docking. Alternatively, zero `airResistanceFactor` in `dockReset` now, which moves no hash because the field is always 0 today.

### IN-02: The `?test=1` equipment hook can now grant the escape pod and the heat shield, but its doc still says the set is what F3 can install

**File:** `src/app/session/probe-publisher.ts:419-433` (behaviour changed by `src/sim/player/outfitting.ts:108-117`)
**Issue:** `applyTestEquipment` gates on `SINGLE_INSTANCE_KEYS` and says that set is the keys "F3 can install". Phase 27 adds `EQ_ESCAPE_POD` and `EQ_HEAT_SHIELD` to that set. F3 does not sell either, and the repair door hides both (`tests/ui/station-outfitting.test.ts`). A browser spec that grants either one and then takes internal damage ends up with a damaged item the player cannot repair. Two doc lines in `outfitting.ts` (395 and 522, "The six single-instance keys ...") also still count six keys where the set now holds eight.
**Fix:** Either gate the hook on `SINGLE_INSTANCE_KEYS ∩ VISIBLE_EQUIPMENT_KEYS` until Phases 30 and 31, or update the doc to say the hook can also grant the two keys that F3 does not sell yet. Change "six" to say that six of the eight keys are reachable through F3.

### IN-03: The crew copier and the seed length are written twice

**File:** `src/sim/world/snapshot.ts:837-845, 2117` vs `src/sim/world/crew.ts:62, 119-127`
**Issue:** `copyCrewSnapshot` is the same function as `copyCrew` (the two types differ only in `readonly`), and `CREW_SEED_BYTES` restates `SEED_BYTES`. A later change to the record's shape has to be made in both places. `parseCrew` re-implements `isCrewRecord`'s bounds on purpose, to give per-path error messages, and that is fine.
**Fix:** Export the seed-length constant from `crew.ts`, and build the snapshot copy from `copyCrew`, for example `{ ...copyCrew(crew), seed: [...copyCrew(crew).seed] as CrewSnapshot["seed"] }`, or give `CrewSnapshot` a mutable mapped type of `CrewRecord`.

### IN-04: The texture-owner dedupe comment overstates what stays unchanged

**File:** `tools/oolite-ingest/convert/textures.ts:275-280, 287`
**Issue:** The comment says that, because owners are collected in first-seen order, "the output for every key that owns one row is unchanged". However, `cobra3-player` is now first seen at the new `cobra3-player.glb` row, which comes before `cobra3-trader`, not at the later `cobra3.glb` row. That changes the order of the reference lists for the shared `oolite_cobra3_*` textures. The build output does not move (`assets:check` and the goldens pass), because only `referencing[0]` of a non-allowlisted texture is read. The comment is still inaccurate about the reordering.
**Fix:** Reword the comment: the dedupe changes the order of references for the textures `cobra3-player` shares, and nothing reads that order beyond the first entry of a texture missing from the allowlist.

---

_Reviewed: 2026-12-14T12:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
