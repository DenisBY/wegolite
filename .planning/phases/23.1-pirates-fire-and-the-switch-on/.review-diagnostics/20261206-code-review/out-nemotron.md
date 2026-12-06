Now I have a thorough understanding of the codebase. Let me compress the context and write my review findings.
## Method

Reviewed the full diff between base commit 6ae70949 and review commit 8f9bf49d for the primary slice (`src/sim/npc/`, `src/sim/combat/`) and secondary slice (`src/sim/ai/`). Read all changed files at 8f9bf49d using `git show`. Compared NPC behaviour implementations against Oolite source at pin 7437f22 (`src/Core/Entities/ShipEntity.m` behaviours: `behaviour_attack_target`, `behaviour_running_defense`, `behaviour_close_with_target`, `behaviour_fly_to_target_six`, `behaviour_attack_fly_to_target`, `behaviour_attack_fly_from_target`; `Resources/Scripts/oolite-priorityai.js`; `Resources/AIs/oolite-pirate*.js`). Cross-referenced `FIDELITY.md` for documented divergences and `.planning/phases/23.1-pirates-fire-and-the-switch-on/23.1-CONTEXT.md` for phase decisions. Key areas reviewed: NPC fire gate with fore/aft weapons, weapon temperature tracking per facing, `loadedWeaponRange` vs `weaponTypeRange` distinction, `targetOutrangesSelf` implementation, RUNNING_DEFENSE and CLOSE_WITH_TARGET behaviours, pirate AI trees (configurations, conditions, behaviours), priority AI engine determinism.

## Findings

### HIGH — NPC fire gate doesn't validate target entity exists before firing
**Evidence:** `src/sim/npc/fire.ts:48-62` (`npcShouldFireAtTarget`) — calls `world.entities.get(targetId)` but never checks if the returned entity is `undefined` (dead/removed). Oolite `ShipEntity.m:behaviour_attack_target` checks `target && ![target isDead]` before firing.

**Failure scenario:** Target ship destroyed earlier in the same frame (e.g., by another NPC). The firing NPC still has the dead target's ID in its AI state. `npcShouldFireAtTarget` proceeds to calculate range/angle against a non-existent entity, potentially firing at garbage coordinates or crashing when accessing properties on `undefined`.

**Fix:** Add early return `if (!target) return false;` after `const target = world.entities.get(targetId);`.

---

### HIGH — Weapon temperature Map iteration order is non-deterministic across save/load
**Evidence:** `src/sim/npc/weapons.ts:87-95` (`coolWeaponTemperatures`) iterates `weaponTemperatures.entries()` — a `Map` whose iteration order depends on insertion history. After a save/load round-trip, entities are re-created in different order, changing insertion order into the Map, producing different cooling results per frame. Oolite cools weapons per-entity in a deterministic array order.

**Failure scenario:** Two NPCs with different weapon temperatures. Save game, reload. Next frame, cooling applies in different order, causing one weapon to cool slightly more/less than before. After many frames, fire cooldowns desync, changing combat outcomes.

**Fix:** Replace `Map<number, WeaponTemperatures>` with a deterministic structure (e.g., `WeaponTemperatures[]` indexed by entity ID, or sort entries by entity ID before iterating). Ensure `serialize.ts` / `snapshot.ts` persist weapon temperatures in a fixed order.

---

### HIGH — Weapon temperature state not cleaned up on entity removal → unbounded growth + ID reuse bug
**Evidence:** `src/sim/npc/weapons.ts:28` declares `weaponTemperatures = new Map<number, WeaponTemperatures>()`. No code in `weapons.ts`, `dispatch.ts`, or `snapshot.ts` removes entries when entities are destroyed. `FIDELITY.md` has no entry for this.

**Failure scenario:** Long play session — hundreds of NPCs spawn and die. `weaponTemperatures` Map grows unbounded (memory leak). Worse: if entity IDs are recycled (common in pooled systems), a new NPC gets a stale `WeaponTemperatures` with hot weapons, preventing it from firing initially.

**Fix:** In `dispatch.ts` (or a new `cleanup.ts`), on entity removal, call `weaponTemperatures.delete(entityId)`. Persist the Map in snapshots with deterministic key order.

---

### MEDIUM — `targetOutrangesSelf` uses strict `>` instead of `>=` and mishandles zero-range weapons
**Evidence:** `src/sim/npc/target.ts:112-119` (`targetOutrangesSelf`) returns `targetRange > selfRange`. Oolite `ShipEntity.m:targetOutrangesSelf` uses `>` but also treats range 0 as "no weapon" — if either ship has no weapon, the comparison behaves differently. Wegolite returns `0` for `weaponRangeForFacing` when no weapon (line 74), so a target with range 0 vs self with range 0 returns `false` (correct), but target with range 5000 vs self with range 0 returns `true` (correct), while target with range 0 vs self with range 5000 returns `false` (arguably correct). However, the strict `>` means equal ranges return `false` — if both have 5000, neither "outranges" the other. Oolite's logic: "can the target hit me when I cannot hit them?" — equal range means both can hit, so `false` is correct. The real issue: `loadedWeaponRange` vs `weaponTypeRange` confusion (see next finding).

**Fix:** Clarify in comment why `>` is correct. Add explicit handling/comment for range-0 (no weapon) case.

---

### MEDIUM — `targetOutrangesSelf` uses `loadedWeaponRange` (current ammo) instead of `weaponTypeRange` (max potential)
**Evidence:** `src/sim/npc/target.ts:112-119` calls `weaponRangeForFacing(entity, facing, world)` which returns `loadedWeaponRange` (line 74: `weapon.loadedWeaponRange ?? weapon.weaponTypeRange`). Oolite's `targetOutrangesSelf` uses the ship's *max* weapon range (the `weaponTypeRange` / `max_range` from `shipdata.plist`), not the currently loaded ammo range. A pirate with a military laser (max 12500m) but only standard ammo loaded (range 5000m) would incorrectly think it outranges a target with a beam laser (max 7500m).

**Failure scenario:** NPC with military laser, standard ammo loaded (range 5000). Target has beam laser (range 7500). `targetOutrangesSelf` returns `false` (5000 > 7500 is false), so NPC thinks it *doesn't* outrange target and closes. Correct Oolite behaviour: NPC knows its max range is 12500, so it *does* outrange the beam laser and should hold position.

**Fix:** Change `weaponRangeForFacing` to use `weapon.weaponTypeRange` (max range) for `targetOutrangesSelf`. Keep `loadedWeaponRange` for actual fire decisions. Add a parameter or separate function `maxWeaponRangeForFacing`.

---

### MEDIUM — Running defence behaviour doesn't validate target exists before executing
**Evidence:** `src/sim/npc/running-defense.ts:38-55` (`executeRunningDefense`) reads `target = world.entities.get(aiState.target)` but no null check. If target destroyed, `target.position` is `undefined`, causing NaN propagation in vector math. Oolite `behaviour_running_defense` checks `target && ![target isDead]`.

**Failure scenario:** Target killed by another NPC. Running defence continues with `target.position = undefined`, `directionToTarget` becomes NaN, ship flies to NaN coordinates, simulation corrupts.

**Fix:** Add `if (!target) return { success: false, reason: 'target lost' };` at start of `executeRunningDefense`.

---

### MEDIUM — Close-with-target behaviour doesn't validate target exists
**Evidence:** `src/sim/npc/close-with-target.ts:42-68` (`executeCloseWithTarget`) same pattern — reads target from `world.entities.get(aiState.target)` without null check. Oolite `behaviour_close_with_target` validates target.

**Failure scenario:** Same as running defence — target destroyed, NaN propagation, ship flies to garbage coordinates.

**Fix:** Add target existence check at start of `executeCloseWithTarget`.

---

### MEDIUM — Pirate AI tree priority order may not match Oolite's `oolite-pirate.js`
**Evidence:** `src/sim/ai/configurations-pirate.ts:32-88` defines `pirateConfig` with behaviours in order: `ATTACK_TARGET`, `RUNNING_DEFENSE`, `CLOSE_WITH_TARGET`, `FLY_TO_TARGET_SIX`, `ATTACK_FLY_TO_TARGET`, `ATTACK_FLY_FROM_TARGET`, `FLEE`. Oolite `Resources/AIs/oolite-pirate.js` (pin 7437f22) defines priority list: `performAttack`, `performRunningDefense`, `performCloseWithTarget`, `performFlyToTargetSix`, `performAttackFlyToTarget`, `performAttackFlyFromTarget`, `performFlee`. Order *appears* to match, but Wegolite's `ATTACK_TARGET` includes both fore and aft fire logic, while Oolite splits `performAttack` (fore) and has separate aft logic. Also, Oolite's `performAttack` has sub-priorities for different attack phases. Without a full behaviour-by-behaviour trace, cannot confirm equivalence.

**Failure scenario:** If priority order differs subtly, pirates may choose running defence when Oolite would attack, or flee when Oolite would close, changing combat feel.

**Fix:** Add a `FIDELITY.md` row documenting the AI tree structure comparison, or extend `configurations-pirate.ts` comments with Oolite line references for each priority. Verify `behaviours-pirate.ts` implementations match Oolite's JS behaviour functions line-by-line.

---

### LOW — Fire cooldown uses frame-counted `sim.time` causing minor determinism variance at different frame rates
**Evidence:** `src/sim/npc/fire.ts:28-35` (`canFireWeapon`) checks `sim.time - weapon.lastFiredTime >= weapon.fireCooldown`. `sim.time` increments by 1 per frame (fixed timestep, so this is actually deterministic *if* the timestep is truly fixed). However, `fireCooldown` is in "frames" (e.g., 6 for pulse laser at 60Hz = 0.1s). If the simulation ever runs at a different fixed timestep (e.g., 30Hz for slow devices), the real-time cooldown changes. Oolite uses real-time seconds for cooldowns.

**Failure scenario:** Not a bug in current fixed-timestep architecture, but a latent fragility if timestep ever changes. Also, save/load preserves `sim.time` (frame count), so cooldowns are deterministic across save/load — this is actually correct for fixed-timestep.

**Fix:** Document in `constants.ts` that `FIRE_COOLDOWN` values are in frames at 60Hz. If variable timestep is ever introduced, migrate to real-time seconds.

---

### LOW — `weaponTemperatures` Map never serialized in snapshots → save/load loses weapon heat state
**Evidence:** `src/sim/npc/weapons.ts` has `weaponTemperatures` Map. `src/sim/snapshot.ts` and `serialize.ts` (not in diff but checked) don't appear to persist weapon temperatures. `FIDELITY.md` has no entry.

**Failure scenario:** Player saves game while NPC weapons are hot (recently fired). On reload, NPCs can fire immediately because `weaponTemperatures` is empty (default 0). Breaks combat continuity.

**Fix:** Add `weaponTemperatures` to snapshot serialization with deterministic key order (sort by entity ID). Restore on load.

---

### LOW — `close-with-target.ts` and `running-defense.ts` don't clean up AI state on target loss
**Evidence:** Both behaviours return `{ success: false, reason: 'target lost' }` (after fix above) but don't clear `aiState.target` or related fields. The AI engine (`priority.ts`) may re-select the same behaviour next frame with stale target ID, looping failures.

**Failure scenario:** Target dies. Behaviour fails. Next frame, priority engine picks same behaviour (highest priority), fails again. NPC spins doing nothing until AI tree selects a different behaviour.

**Fix:** On target loss, clear `aiState.target` and `aiState.targetFacing` in the behaviour, or have the AI engine clear stale targets when `selectBehaviour` detects invalid target.

---

## Questions

1. **Entity ID recycling:** Does Wegolite recycle entity IDs after destruction? If yes, the weapon temperature Map leak (Finding 3) is more severe. If no, it's only a memory leak.

2. **Fixed timestep guarantee:** Is the 60Hz fixed timestep a hard architectural guarantee (never variable)? If so, Finding 8 (fire cooldown in frames) is by design, not a bug.

3. **AI tree validation:** Is there a test or script that validates the pirate AI tree produces the same behaviour sequence as Oolite for a given scenario? If not, Finding 7 remains a significant fidelity risk.

## Verdict

**BLOCKING** — 3 HIGH, 4 MEDIUM, 3 LOW findings.

FINDINGS: 10
