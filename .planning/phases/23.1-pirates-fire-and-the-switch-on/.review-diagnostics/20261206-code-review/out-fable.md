# fable code review (critical slice: determinism, save/load, removals, fire gate, switch-on), 8f9bf49d

Verdict: NON-BLOCKING. FINDINGS: 2 (both LOW).

- LOW: `snapshotWorld` checks `memberOrder` (snapshot.ts:744-749) before `sanitizeGroups` (:760) would repair it. Corrupt in-memory state then throws a raw TypeError, or a SnapshotError for something the repair would drop. Fix: check after the sanitize, or guard with `Array.isArray`.
- LOW: the fleeing machine's "time since last shot" (sim.ts:145-146, 216-222; `shotTicks` advanced only in launching/inFlight, combat/step.ts:265-269) does not advance while docked. Oolite compares the absolute `last_shot_time` with the universe time (PlayerEntity.m:3088-3094). The effect: up to 10 s of delayed NONE→MAYBE after launch. Fix: record it in FIDELITY E-329, or advance `shotTicks` while docked.

Checked sound:
- save/reload of `loadedFacing`, `odometer`, `memberOrder` and the `fire` param;
- removals: ids are never reissued, and `leaveGroupsAtCommit` runs before the commit, then `pruneEmptyGroups`;
- determinism: no clock or random source, and Maps are built from `store.live` ascending;
- the fire gate against `fireWeapon:`/`onTarget:`;
- the switch-on, where `AI_DEFAULT` applies only without the hook.
