# Phase 35: Missile Flight and Blast - Pattern Map

**Mapped:** 2026-12-24, at HEAD `1829fca3`
**Files analyzed:** 57 table rows (a row may name several files); 20 files are marked NEW
**Analogs found:** 57 / 57 rows; two pieces inside them have none (see "No Analog Found")

Sources: 35-CONTEXT.md (wins), 35-RESEARCH.md, 34-PHASE35-TABLES.md. All paths are git-tracked unless marked NEW. Line numbers are at HEAD; a `~` marks a line that was read but not re-counted. NEW file names are the research's, or proposals where the research names none. The codebase-memory index was checked for status only; excerpts come from the source files.

The explosion port and the cause of death are covered in depth by another agent in 35-RESEARCH.md. This file gives only their analog and location.

---

## Traps to read first

1. **The snapshot refusal covers only two queues.** `snapshotWorld` refuses a non-empty `aiQueue` and `fireQueue` (`src/sim/world/snapshot.ts:982-993`). `playerDibs`, `jumpOuts`, `podEjections` and `playerComms` are not refused, so they are not the pattern to copy. The launch and detonation queues each need their own refusal.
2. **Two post-resolution AI drains can leak a request into the next tick.** `drainAiEventsNow` (`src/sim/world/step.ts:1185`, `:1201`) and `deliverAiEventNow` (`:1259`, `:1273`) cut `world.fireQueue` back to its entry length. The new queues need the same cut in both places.
3. **The missile's handler set is not composed with STANDARD.** Every set today goes through `composeStandard` (`src/sim/ai/priority/handlers.ts:~224-250`), and `STANDARD_SET_IDS` is derived from `STANDARD_COMPOSED`. The missile's set (`oolite-priorityai.js:4965-4970`) must live outside that table.
4. **Guard conflicts with the research's design:**
   - `missileLaunchPosition` outside `src/content/` is owed to **Phase 38** by v26 rule (k) (`tests/guards/v26-seams-tripwire.test.ts:125`). The research has the launch read it now. Either take the launch point as an input of the request, or narrow the rule in this phase.
   - `npc-missiles-tripwire` case (a) forbids reading `.missiles` under `src/sim/` outside `player/` and the codec modules. A drain that takes a missile out of `entity.missiles` trips it. Let the request carry the missile key and leave the load to its caller (Phases 36 and 38).
   - `npc-missiles-tripwire` case (e) matches `/\b(?:fire|launch)(?:Missiles?|ECM|Ecm)\b/` and `/\bctl\s*\.\s*\w*(?:[Mm]issile|ECM|Ecm)\w*\s*\(/` (`:875-878`) in `src/sim/ai/**`, `world/control.ts` and `world/control-impl.ts`. A control verb such as `ctl.detonate(` passes; `ctl.detonateMissile(` and `launchMissile` do not.
5. **`createMissileAi` must not write its own `params: { tree }` literal.** That trips `TREE_WRITERS` of `tests/guards/odometer-readers.test.ts:161`. Go through `createPriorityAi`.
6. **`kind: "missile"` as a literal under `src/sim/`** fires v26 rule (d), also for a contact kind in `contacts.ts`.
7. **The word `killer`** is allowed only in the files listed by `tests/guards/kill-credit-consumers.test.ts`. `combat/blast.ts` should say `responsible`.
8. **`missileLaunched` and `missileDetonated` already exist** as reserved events (`src/sim/events.ts:~279-284`, list at `:474`). `missileDetonated` carries an entity id and a position, and no size, look or velocity.
9. **`tests/sim/world/blast.oracle.test.ts` already exists** and tests the *momentum* blast (`blastImpulse`, `blastFrom`). The new `tests/sim/combat/blast.oracle.test.ts` has the same base name; `missile-blast.oracle.test.ts` would be clearer.
10. **A detonating missile must not enter `lethal` before its own blast is applied.** The salvo rule skips a whole blast whose missile is already in `lethal`, so the missile's own removal comes after its records.

---

## File Classification

### Simulation

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `src/sim/npc/missile-track.ts` NEW | utility (steering) | transform | `src/sim/npc/track.ts` | exact |
| `src/sim/npc/track.ts` | utility (steering) | transform | itself, `:351-368` | exact |
| `src/sim/ai/priority/conditions-missile.ts`, `configurations-missile.ts`, `behaviours-missile.ts` NEW (names proposed) | service (AI) | event-driven | `conditions-law.ts`, `configurations-law.ts`, `behaviours-law.ts` in the same folder | role-match |
| `src/sim/ai/priority/trees.ts` | config (tree data) | event-driven | `SHUTTLE_LIST`, `shuttleStart` | exact |
| `src/sim/ai/priority/handlers.ts` | config | event-driven | `HANDLER_SETS` | partial (trap 3) |
| `src/sim/ai/priority/responses.ts` | service (AI) | event-driven | `standardShipFiredMissile` `:533` | exact |
| `src/sim/ai/priority/flags.ts`, `odometer.ts` | config | lookup | `shuttle` entry `flags.ts:266`; `ODOMETER_TREES` `odometer.ts:43` | exact |
| `src/sim/ai/priority.ts` | factory | - | `createShuttleAi` `:127` | exact |
| `src/sim/world/control.ts`, `control-impl.ts` | service | event-driven | existing `ctl` verbs; `requestFire` for the queue push | role-match |
| `src/sim/world/missile-launch.ts` NEW | service | pub-sub (queue drain) | `spawnCapsule` + `requestFire` + `drainFireQueue` | role-match |
| `src/sim/world/world.ts` | store | pub-sub | `fireQueue` `:219`, `:662`, `requestFire` `:691` | exact |
| `src/sim/world/step.ts` | controller | batch | `releasePending` call, `stepSelfDestructs` `:576` | exact |
| `src/sim/world/view.ts`, `view-impl.ts` | model (read side) | transform | `totalSpeed` `view-impl.ts:538, 582, 598` | exact |
| `src/sim/world/snapshot.ts` | serializer | transform | `:982-993`; `ecmBlastOwner` `:2218` | exact |
| `src/sim/world/eject.ts` (share the box walk) | utility | transform | `insideGrownBox`, `clearOfBox` | exact |
| `src/sim/world/entity.ts` (`canCollide`, fuse) | utility | - | `:435-441` | exact |
| `src/sim/world/kill.ts` | service | event-driven | wreck branch `:204-222` | exact |
| `src/sim/combat/blast.ts` NEW | utility | batch | `gatherColliders` in `collide.ts`; `authoritiesNear` in `offence.ts` | role-match |
| `src/sim/combat/ledger.ts` | service | batch | the four `"laser"` tests | exact |
| `src/sim/combat/step.ts` | controller | batch | `resolveShots` `:1521` | exact |
| `src/sim/combat/collide.ts`, `ident.ts`, `heat.ts`, `stellar.ts`, `src/sim/world/drift.ts`, `debris.ts`, `contacts.ts`, `departure.ts`, `retire.ts` | kind gates | - | each gate itself | exact |
| `src/sim/combat/kill-credit.ts` | service | - | `killVictimOf` `:38`, `settleKill` `:67` | exact |
| `src/sim/combat/death.ts` | service | - | `playerDeathCause` `:60` | exact, see the other agent |
| `src/sim/events.ts` | model | pub-sub | `wreckExploded` | exact |
| `src/sim/rng.ts` (doc of `ecmproof`) | utility | - | `scoop` doc `:82`, `npcHasScoop` | exact |
| `src/sim/npc/stats.ts` | model | lookup | `NpcStepFacts`, `flightTableFrom` `:661`, `massFor` `:693` | exact |
| `src/sim/ai/test-spawn.ts` or a NEW seam module | utility (test seam) | request-response | `spawnTestCapsules` `:604` | exact |

### App, render and UI

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `src/app/session/traffic.ts` | service | transform | `trafficContent` `:~423-483`, `debrisContentFrom` `:306` | exact |
| `src/app/session/start-session.ts` | controller | file-I/O | `loadSessionContent` `:~307-395` | exact |
| `src/app/npc-models.ts` | service | lookup | `trafficModelGlb` `:78` | exact |
| `src/app/session/render-driver.ts` | controller | event-driven | docked prefetch `:471-477` | exact |
| `src/app/hud-model.ts` | transform | transform | cargo branch `:193-195` | exact |
| `src/render/hud/draw.ts` | component | transform | `scannerContactColor` `:477` | exact |
| `src/render/bodies/fireball.ts` NEW (name proposed) | component | streaming (per frame) | `src/render/bodies/collapse.ts` | exact, see the other agent |
| `src/render/bodies/explosions.ts` | component | event-driven | `addCollapse` `:337`, `:790` | exact, see the other agent |
| `src/app/session/event-router.ts` | controller | pub-sub | arms `:1334`, `:1361` | exact |
| `src/ui/game-over.ts` | component | transform | `causeLine` | exact, see the other agent |
| `src/app/probe.ts`, `src/app/session/probe-publisher.ts` | test hook | request-response | `spawnCapsules` `:~394`; death copy `:547-554` | exact |
| `vite.config.ts`, `vite.e2e.config.ts`, `vite.seams.config.ts`, `vitest.config.ts` | config | - | `__WEGOLITE_FLIGHT_START__` | exact |

### Tests, fixtures and guards

| New/Modified File | Role | Closest Analog | Match |
|---|---|---|---|
| `tests/fixtures/oolite-reference/missile-flights.json`, `missile-blast.json` NEW (names proposed) | fixture | `tests/fixtures/oolite-reference/wreck-lifetime.json` | exact |
| `tests/sim/npc/missile-track.oracle.test.ts` NEW | test | `tests/sim/world/wreck-lifetime.oolite.test.ts` | role-match |
| `tests/sim/combat/blast.oracle.test.ts` NEW | test | `tests/sim/combat/station-collision.oolite.test.ts` | exact |
| `tests/sim/ai/priority/missile-tree.test.ts` NEW | test | `tests/sim/ai/priority/shuttle.test.ts` | exact |
| `tests/sim/world/missile-launch.test.ts` NEW | test | `tests/sim/world/capsule-records.test.ts` (listed, not read) | role-match |
| `tests/sim/world/missile-ends.test.ts` NEW | test | `tests/helpers/scoop-scenario.ts` scenes | role-match |
| `tests/sim/combat/blast-consumers.test.ts` NEW | test | `tests/sim/combat/offence-broadcast.test.ts`, `hit-reaction.test.ts` | exact |
| `tests/sim/world/missile-gates.test.ts` NEW | test | `tests/sim/combat/offence-broadcast.test.ts` | role-match |
| `tests/sim/world/missile-cadence.test.ts` NEW | test | `tests/sim/world/v7-cadence.test.ts` | exact |
| `tests/helpers/missile-scenario.ts` NEW (name proposed) | test helper | `tests/helpers/staged-abandonment.ts`, `ai-world.ts` | exact |
| `tests/e2e/missile.spec.ts` NEW | browser test | `tests/e2e/capsule-collapse.spec.ts` | exact |
| `tests/e2e/anarchy.spec.ts` | browser test | itself, `:226` | exact |
| `tests/e2e-prod/production-smoke.spec.ts` | smoke | flight-start test, `:~304-325` | exact |
| `tests/guards/missile-launch-seam.test.ts` NEW (name proposed) | guard | `tests/guards/flight-start-seam.test.ts` | exact |
| existing guards | guard | see "Guards to narrow" | exact |
| `tests/content/ships-missiles.test.ts`, `tests/e2e/budget.spec.ts`, `tests/contract/container-contract.test.ts` | test | `:103`; `:577`; `:551-566` | exact |
| `tests/oracles/ai/fixtures/manifest.json` | fixture | the `cut` rows for missile events | exact |
| `tests/ui/hud-model.test.ts`, `tests/ui/game-over.test.ts`, `tests/app/npc-models.test.ts`, `tests/sim/world/contacts.test.ts` | test | themselves | exact |

---

## Pattern Assignments

### `src/sim/npc/missile-track.ts` NEW and `src/sim/npc/track.ts` (steering, transform)

**Analog:** `src/sim/npc/track.ts:351-368`. The missile branch goes right after the second `if`:

```ts
export function trackPrimaryTarget(
  entity: Entity,
  ctx: SteerContext,
  retreat: boolean,
): number {
  const target = targetBody(entity, ctx.view);
  if (target === undefined) {
    // leave now! (9037-9041)
    noteLostTargetAndGoIdle(entity, ctx);
    return 0;
  }
  if (!canStillTrackPrimaryTarget(entity, ctx)) {
    noteLostTargetAndGoIdle(entity, ctx);
    return 0;
  }
```

- **D-01 is already served by the caller.** `behaviourInterceptTarget` (`src/sim/npc/behaviours/intercept.ts:28-43`) tests the range first, and `rangeToPrimaryTarget` gives 0 without a target. One tick therefore posts `shipAchievedDesiredRange`, then `shipTargetLost`:

```ts
  const range = rangeToPrimaryTarget(entity, ctx);
  entity.nav.desiredSpeed = ctx.stats.maxFlightSpeed;
  if (range < entity.nav.desiredRange) {
    ctx.emit({ name: "shipAchievedDesiredRange" });
  }
  entity.nav.desiredSpeed =
    ctx.stats.maxFlightSpeed * trackPrimaryTarget(entity, ctx, false);
```

  Do not add a second path for a lost target. The detonation handler must run on the first event although the second is queued behind it.
- **Sticks:** end with `applySticks(entity, dt)` (`src/sim/npc/flight.ts:57`). `steerShip` then calls `applyAttitude` and `applyThrust` (`src/sim/npc/dispatch.ts:~221-225`); the tracker must not call them.
- **Accuracy:** `resolveAccuracy` (`src/sim/npc/enter.ts:215`) already raises a negative `CLASS_MISSILE` accuracy to 0. Do not repeat it.
- **Doc to update:** the scope cut at `track.ts:~346-348` ("a missile takes Oolite's `missileTrackPrimaryTarget` ... and the ordinary steering here").
- Pseudocode of the tracker: 35-RESEARCH.md, section "Code Examples" (its line numbers are moving).
- **The tracker needs the target's velocity vector, and `BodyView` has none** (`src/sim/world/view.ts:35-76`): it gives `speed` along the nose and the scalar `totalSpeed`. Add a view field, filled in `view-impl.ts` (`:538`, `:582`, `:598`) from `playerVelocity` and `shipVelocity` (`src/sim/world/drift.ts:146, 156`).

### The missile tree under `src/sim/ai/priority/` (AI, event-driven)

**Factory, `src/sim/ai/priority.ts:98-113` and `:127-129`:**

```ts
export function createPriorityAi(tree: string, dueTick: number, maxEscorts = 0): AiComponent {
  const ai: AiComponent = {
    aiKey: "priority",
    params: { tree },
    wakeTick: 0,
    nextThinkTick: dueTick,
  };
  writeSlot(ai.params, "fire", true);
  if (maxEscorts !== 0) writeEntry(ai, "maxEscorts", maxEscorts);
  return ai;
}

export function createShuttleAi(dueTick: number): AiComponent {
  return createPriorityAi(SHUTTLE_TREE_ID, dueTick);
}
```

`createMissileAi(dueTick)` copies `createShuttleAi`. To leave `fire` out, as the research recommends, delete the slot after the call or give `createPriorityAi` a parameter. Its doc must name its callers, as the shuttle's does.

**Tree and start, `src/sim/ai/priority/trees.ts` (`SHUTTLE_LIST` ~:1328, `TREES` ~:1381, `shuttleStart` ~:1627, `TREE_STARTS` ~:1638):**

```ts
const SHUTTLE_LIST: PriorityList = Object.freeze([
  Object.freeze({
    condition: conditionInCombat,
    behaviour: behaviourFleeCombat,
  }),
  // ... entries with preconfiguration, configuration, reconsider, truebranch
]);

const shuttleStart: PriorityTreeStart = (ctx) => {
  playerRoleAssessment(ctx);
  // ... flags and comms role
  setPriorities(ctx, "shuttle");
};
```

- `setPriorities` takes the tree id as a literal; `odometer-readers.test.ts` checks it against the table.
- `MISSILE_TREE_ID` is already declared (`:329`). Add it to `TREE_IDS` (`:336`), `TREES`, `TREE_STARTS`, `TREE_CONSTANTS` (`flags.ts:266` is the shuttle's entry) and `ODOMETER_TREES` (`odometer.ts:43`, whose doc still says the missile is cut).
- The first wake 0 to 1 s after launch (D-03) comes from the engine: a start without a positive delay reconsiders after `ctx.random()` seconds (`engine.ts:~182-197`). Do not add a timer.
- Launch adjust: `launchAdjust` / `setLaunchAdjust` (`state.ts:916-921`), never the key `msl`. Its doc says "Nothing writes it before Phase 35"; update it.

**Handlers:** response ids go into `RESPONSE_IDS` (`handlers.ts:~55`), functions and table entries into `responses.ts` (example entries `:1153`, `:1158`). `applyHandlers(ctx, setId)` writes `hs`. See trap 3 for the set.

**Launch events:** `standardShipAttackedWithMissile` (`responses.ts:492`) and `standardShipFiredMissile` (`:533`) are ported and have no poster yet. Their arguments are `a` = missile and `b` = the other ship:

```ts
function standardShipFiredMissile(ctx: AiContext, args: Args): void {
  const self = ctx.self;
  const target = entityArg(args, 1);
```

**E.C.M. answer:** the stateless-fork pattern of `src/sim/npc/stats.ts:178`:

```ts
rngNext(createRngState(forkSeed(worldSeed, id, "scoop"))) < probability
```

Use purpose `"ecmproof"` with exactly one consumer, and name it in the doc at `src/sim/rng.ts:146-147`.

**Reachability:** `tests/oracles/ai/fixtures/manifest.json` records `shipAttackedWithMissile` and `shipFiredMissile` as `cut: NPCs carry no missiles ...` (`:1429`, `:1523`), with the same reason at `:631`, `:4253`, `:5073` and `:5174`. No `missile` script function is in the manifest. Decide per row whether the cut still holds in Phase 35 (only tests launch) and keep `tests/guards/ai-reachability.test.ts` in step.

### `src/sim/world/missile-launch.ts` NEW, `world.ts`, `step.ts` (queue and drain)

**Request push, `src/sim/world/world.ts:691-704`:** bounded, de-duplicated, never throws:

```ts
export function requestFire(world: World, id: EntityId, facing: Facing = "fore"): void {
  if (!Number.isSafeInteger(id) || !isFacing(facing)) return;
  const queue = world.fireQueue;
  if (queue.length >= MAX_FIRE_REQUESTS) return;
  for (const request of queue) {
    if (request.id === id && request.facing === facing) return;
  }
  queue.push({ id, facing });
}
```

**Drain, `src/sim/combat/step.ts:470-473`:** sort a copy, empty the queue, then check the gates:

```ts
  const queued = [...world.fireQueue].sort(compareFireRequests);
  world.fireQueue.length = 0;
  const shots: ShotRequest[] = [];
  if (!worldStepped) return shots;
```

**Place of the one launch drain:** `stepWorld`, beside the station's release, after the thinks and the final AI drain (`src/sim/world/step.ts:~364-368`):

```ts
  // The dock's release of one queued station launch (plan 25-14, ...), after
  // the departures and before the tracking curves start, so a ship launched
  // now with a target starts its curve in this tick ...
  releasePending(world, port, player, npc?.launch, tick, npc?.repopulation);
```

An entity spawned here has an index at or above the loop's length snapshot, so its first steering is on the next tick. Events posted here are heard at the next drain.

**Spawn, `src/sim/world/capsule.ts:~119-148`:**

```ts
  if (!debrisAdmitted(world)) return NO_ENTITY;
  const result = spawnEntity(world, { kind: "ship", specKey: model.key, role: model.key,
      scanClass: model.scanClass, position: init.position, orientation: init.orientation,
      radius: model.radius, speed: 0, velocity: init.velocity, ownerId: init.ownerId,
      ai: init.ai, maxEnergy: model.maxEnergy, /* ... */ }, init.tick);
  return result.ok ? result.entity.id : NO_ENTITY;
```

Differences for `spawnMissile`: kind `"missile"`; no `debrisAdmitted` gate; a refusal leaves the load untouched and posts no event; `nav.destination` is set explicitly (todo `2026-12-22-new-ship-destination-default`).

**Launch point, `src/sim/world/eject.ts` `insideGrownBox` and `clearOfBox` (~:150-187), both module-private:**

```ts
  const step = scale(normalizeVec(position), jcr);
  const diagonal = length(sub(box.max, box.min)) + 2 * Math.sqrt(3) * jcr;
  const maxSteps = Math.ceil(diagonal / jcr) + 1;
  if (length(step) === 0 || !Number.isFinite(maxSteps)) return position;
  let start = position;
  for (let i = 0; i < maxSteps && insideGrownBox(start, box, jcr); i += 1) {
    start = add(start, step);
  }
```

Export or share it; `EjectSource` needs only `position`, `box` and the radius. An NPC's box: `wegoliteShipBox(hull.boundingBox)` (`src/sim/world/abandon.ts:~324`). The player's box comes from the dock geometry (`collide.ts:~722`).

**A missile without an AI:** the steer loop skips it (`if (entity.ai === null && !entity.hulk) continue;`), so it would coast forever. Pattern for the removal, `src/sim/world/step.ts:576-593`:

```ts
  const live = world.store.live;
  const n = live.length;
  for (let i = 0; i < n; i += 1) {
    const entity = live[i];
    if (entity === undefined || entity.dead || entity.kind !== "ship") continue;
    // ... due test
    killShip(world, entity.id, NO_ENTITY, events, debris);
  }
```

Keep that `killShip` call in `world/step.ts`: `KILL_SHIP_FILES` (`tests/guards/departure-path.test.ts:42`) already lists it.

**Start pose of the tick:** record it in the steer loop just before `steerEntity(world, entity, getView(), dt, npc, port)` (`step.ts:~260`). It is transient and unhashed, and must be gone at the end of the tick.

### `src/sim/world/snapshot.ts` (serializer)

**Refusal, `:982-993`; add one block per new queue:**

```ts
  if (world.fireQueue.length > 0) {
    throw new SnapshotError(
      "queue-not-empty",
      `${String(world.fireQueue.length)} fire request(s) are not resolved`,
    );
  }
```

Initialise the queues in `createWorld` (`world.ts:~655-676`) and in `restoreWorld` (`:2918-2927`). Extend the tests in `tests/sim/world/snapshot-codec.test.ts:~2541-2550`.

**Restored ids, `:2218-2230`** is the pattern for checking a missile's `targetId` and `ownerId`:

```ts
function ecmBlastOwner(value: unknown, path: string, nextId: number): number {
  const n = finiteNumber(value, path);
  if (n === MAIN_STATION_ID) return n;
  if (!Number.isSafeInteger(n) || n < PLAYER_ID || n > MAX_UINT32 || n >= nextId) {
    return fail("entity-id", path, "neither the station nor an issued id");
  }
  return n;
}
```

`NO_ENTITY` must also be allowed for a missile.

### `src/sim/combat/blast.ts` NEW (utility, batch)

- Pure: poses in, `HitRecord[]` out. The candidate walk follows `gatherColliders` (`src/sim/combat/collide.ts:450`), which also shows how a mass and a radius are read per kind.
- **Victim order** (distance to the player, then id): `precedesInSortedEntities` (`src/sim/world/ship-field.ts:242`), as `authoritiesNear` uses it (`src/sim/world/offence.ts:182-211`):

```ts
found.sort((a, b) => {
  if (precedesInSortedEntities(a.order, a.id, b.order, b.id)) return -1;
  return precedesInSortedEntities(b.order, b.id, a.order, a.id) ? 1 : 0;
});
```

- `sourcePosition` is a copy of the missile's pose before its move, never a live reference (`ledger.ts:165-169`).
- Not to be confused with `blastFrom` (`src/sim/world/debris.ts`), the momentum push. A detonating missile does both: this blast, and the push through `releaseDebris`.

### `src/sim/combat/ledger.ts` (service, batch)

`DamageKind` lives in `src/sim/events.ts:71`: `"laser" | "scrape" | "stellar" | "heat"`. `HitRecord` is at `ledger.ts:159-170`; add `responsible`. Adding the kind makes `causeLine` fail to compile until it has a text.

| Site | Today | For a blast |
|---|---|---|
| `react` `:353` | `if (reactions === undefined \|\| record.kind !== "laser") return;` | admit `"blast"` |
| `react` `:359`, type `:215` | `kind: "laser"` | carry the record's kind |
| `react` | `aggressor: record.source` | `responsible` |
| hit heat `:548` | `record.kind === "laser" && entity.kind === "ship"` | admit, and gate the victim kind |
| `byOwner` `:571` | `record.kind === "laser" && killer !== NO_ENTITY && killer === entity.ownerId` | admit |
| `creditedKiller` `:~582` | reads `record.source`; `source === target` gives nobody | read `responsible`; `responsible === target` gives nobody (D-05) |
| victim gate `:544` | `if (entity.kind !== "ship" && entity.kind !== "cargo") continue;` | admit `"missile"` |
| stellar gate `:390` | same shape; its comment names the missile | admit `"missile"` |
| player branch `:428` | anything not `"scrape"` or `"heat"` goes to `routeDamage` | nothing to do |

**Salvo:** the existing doomed skip is on the *target* (`if (lethal.has(record.target)) continue;`). The blast needs the same test on its *source* missile, before the first record of that blast (trap 10).

### `src/sim/combat/step.ts` (controller, batch)

**Insertion point in `resolveShots` (`:1521`):** after `resolveShotHits` and before the collisions:

```ts
  if (player.mode === "dead") return [];
  const { events, records, nearMisses } = resolveShotHits(/* ... */);
  // <- blast records here, by ascending missile id, only when the world stepped
  if (world !== undefined && worldStepped && options?.combat?.collisions === true && /* hulls */) {
    records.push(...resolveCollisions(world, player, combat, options, layout, dt, npc).records);
  }
  records.push(...stellarRecords);
  records.push(...stationScrapes);
  records.push(...heatRecords);
```

- The early return for a dead player would leave the detonation queue filled. Empty it on that path too.
- **Reactions stay outside the near-miss merge.** `postCombatReactions` (`:1095`) runs `postMissesBefore(hit.aggressor)`, which assumes ascending aggressors.
- **Player as victim** (`postHitReaction` `:1191-1202`): no owner filter exists. D-04 adds one exception: responsible is the player and victim is the player means no `broadcastOffenceNow`.

```ts
  if (victim === PLAYER_ID) {
    if (hasAi(world, aggressor)) postAiEvent(world, { to: aggressor, name: "shipAttackedOther", a: victim });
    broadcastOffenceNow(context, hit);
    return;
  }
```

- **NPC as victim** (`:~1207-1213`): the filter misses an independent launcher, whose `ownerId` is `NO_ENTITY` (D-05). Add `victim === aggressor`:

```ts
  const owner = ship?.ownerId ?? NO_ENTITY;
  const byOwner = owner !== NO_ENTITY && owner === aggressor;
  if (!byOwner) broadcastOffenceNow(context, hit);
```

- The station takes `postStationHitReaction` (`:1276`).
- Kills need no new code: the `lethal` loop calls `settleKill`, then `killShip`.

### `src/sim/world/kill.ts` and `src/sim/events.ts` (kill path, event)

**Non-ship branch, `kill.ts:204-222`:**

```ts
  if (kind !== "ship") {
    if ((kind === "cargo" || kind === "wreckage") && debris !== undefined) {
      blastDebrisPiece(world, entity, debris);
    }
    if (kind === "wreckage") {
      events.push({
        kind: "wreckExploded",
        position: copyVec(entity.position),
        radius: entity.radius,
        specKey: entity.specKey,
        velocity: shipVelocity(entity),
      });
    }
    return true;
  }
```

- The missile gets its own branch before this one. Its render event copies `wreckExploded` (values, no id), plus which of the two looks to draw (D-07). Whether that reuses `missileDetonated` or adds a kind is the planner's choice; a kind that gets a producer leaves `RESERVED_EVENT_KINDS`.
- Wreckage and push: `releaseDebris(world, entity, [], debris)` (`src/sim/world/debris.ts:1305`). It needs a row for the missile's key in `DebrisContent.hulls` (mass, `fragmentChance`, `boundingBox`). Without the row the default fragment chance applies, and there is no mass, so no wreckage and no push.
- `creditOf` and `notifyKill` both have ship-kind gates (`:136`, `:148`). A missile shot down still informs and credits, as Oolite does.

### `src/sim/world/entity.ts` `canCollide` (fuse)

**`:435-441`:**

```ts
export function canCollide(entity: Entity): boolean {
  return (
    !entity.dead &&
    entity.kind !== "wreckage" &&
    entity.nav.behaviour !== "TRACTORED"
  );
}
```

The fuse needs the tick (30 ticks from `spawnTick`). All six callers must pass it: `npc/proximity.ts:394`, `world/departure.ts:717`, `combat/stellar.ts:94`, `combat/ident.ts:260`, `combat/step.ts:889`, `combat/collide.ts:520`. Make the parameter required, so the type checker finds them.

### Kind gates to open

All hold at HEAD: `combat/step.ts:890`; `combat/collide.ts:521, 525, 724`; `combat/ident.ts:110`; `combat/ledger.ts:390, 475, 544, 548`; `combat/heat.ts:594`; `world/drift.ts:230`; `world/debris.ts:1163`; `world/contacts.ts:71`; `world/departure.ts:708, 1272`; `world/retire.ts:53`. Own branch: `world/entity.ts:438`, `world/kill.ts:204`, `app/hud-model.ts:193`. `npc/avoid.ts:76` already returns for `CLASS_MISSILE`.

### Facts: `src/app/session/traffic.ts`, `start-session.ts`, `src/content/ships-missiles.ts`

**`trafficContent` (`traffic.ts:~423-483`)** adds optional content by conditional spread, so a session without it is unchanged:

```ts
    masses: Object.freeze(ships.map((ship): ShipMass => ({ specKey: ship.key, mass: ship.mass }))),
    flight: flightTableFrom(ships),
    ...(debris === undefined ? {} : { debris }),
    ...(extras.debris === undefined ? {} : { debrisModels: Object.freeze([...extras.debris]) }),
```

Missile rows join `flight`, `masses`, `debris.hulls` and `hullTable` (`:558`). Do **not** add missiles to `catalogue` or `records`: those feed the populator. `statsFor` falls back silently to default flight stats without a row, so a test must assert the row.

`loadMissileCatalogue()` and `loadMissileHulls()` load with the other traffic loaders in `loadSessionContent`. The first importer changes three places in the same commit:
- `tests/content/ships-missiles.test.ts:103` (`expect(importers).toEqual([])`);
- `tests/e2e/budget.spec.ts:577` (`/\/assets\/(ships-debris|explosions)-[^/]+\.js$/`), adding `ships-missiles` and `ships-missile-hulls`;
- v26 rule (k), catalogue half.

### Hull and blip: `npc-models.ts`, `render-driver.ts`, `contacts.ts`, `hud-model.ts`, `draw.ts`

**`src/app/npc-models.ts:78-87`:** a third lookup, for the missile records:

```ts
export function trafficModelGlb(
  traffic: Pick<TrafficContent, "catalogue" | "debrisModels"> | undefined,
  key: string,
): string | undefined {
  if (traffic === undefined) return undefined;
  return (
    traffic.catalogue.find((ship) => ship.key === key)?.glb ??
    traffic.debrisModels?.find((record) => record.key === key)?.glb
  );
}
```

Prefetch while docked: `render-driver.ts:471-477` calls `npcModels.prefetch(catalogue.map((ship) => ship.key))`. The missiles are not in the catalogue, so add their keys.

**`src/sim/world/contacts.ts:71`** drops every kind but ships, and `shipContactKind(scanClass)` returns `cargo`, `police` or `neutral`. Choose the missile's contact kind from the scan class there, and mind trap 6. **`src/app/hud-model.ts:193-195`:**

```ts
    if (contact.kind === "cargo")
      return { id: "cargo", kind: "cargo", ...blip };
    return { id: "ship", kind: shipContactKind(contact), ...blip };
```

**`src/render/hud/draw.ts:477-499`:** a switch with no default, so a new kind fails to compile until it has a colour. New constant beside `HUD_SCANNER_CARGO_COLOR`: cyan `#00ffff` (`ShipEntity.m:5584`).

### Explosion and cause of death (analog and location only)

| Piece | Analog | Location |
|---|---|---|
| "Fireball" sprite mesh | `createCollapseLayer` | `src/render/bodies/collapse.ts:316` (constants `:79-94`, seed `:301`) |
| Its entry in the layer | `addCollapse` | `src/render/bodies/explosions.ts:337`, `:542`, `:790` |
| Event arm | `shipDestroyed`, `wreckExploded` | `src/app/session/event-router.ts:1334-1361`; routing lists `:168-243` |
| Cause of death | `playerDeathCause`, `killPlayer` | `src/sim/combat/death.ts:60`, `:91` |
| Cause text | `causeLine`, templates | `src/ui/game-over.ts:82-96`, `:120` |

- D-06a: the event router passes the ship's velocity to `addCollapse`; the missile's explosion must not.
- `probe-publisher.ts:547-554` copies the cause field by field, so an "own missile" value must be added there and in `src/app/probe.ts:603`.

### Define-gated test launch

**Gate, `src/app/session/start-session.ts:124` and `:787-793`:**

```ts
declare const __WEGOLITE_FLIGHT_START__: boolean;
// ...
    if (
      __WEGOLITE_FLIGHT_START__ &&
      ctx.runtime.testFlags.hook &&
```

- New define `"false"` in `vite.config.ts:89`; `"true"` in `vite.e2e.config.ts:28`, `vite.seams.config.ts:28` and `vitest.config.ts:24`. Pin all four in `tests/contract/container-contract.test.ts:551-566`.
- **Hook member**, `spawnCapsules` (`src/app/session/probe-publisher.ts:~394-418`): check mode, world and content; call `markHookMutation()` before touching the world; then check the arguments. The member is registered in `simHook`; types at `src/app/probe.ts:546` and `:846`. For this phase it must exist only behind the define.
- **Simulation side**, `spawnTestCapsules` (`src/sim/ai/test-spawn.ts:604`): validate, return `false` and leave the world untouched. The missile hook should push a launch *request*, so that the browser exercises the real drain. `tests/guards/test-spawn-import.test.ts` allows that module one importer.
- **Guard**, `tests/guards/flight-start-seam.test.ts`: reads the TypeScript AST; accepts the define alone or as a conjunct, rejects `!DEFINE`, `DEFINE || hook` and `other(DEFINE)`.
- **Production smoke**, `production-smoke.spec.ts:~304-325`: import a marker string from the seam and keep the `SHIPPED_MARKER` vacuity check. Add the positive control to the browser spec, as `tests/e2e/flight-start.spec.ts` does. Add the second check of the research: with `/?test=1` the member is absent.

### Oracle fixtures and replay tests

**Fixture header, `tests/fixtures/oolite-reference/wreck-lifetime.json`:**

```json
{ "source": { "oolite": "1.93.1-255", "appimageSha256": "...", "wrapperGitSha": "...",
    "wrapperToolTree": "clean", "measured": "...", "probe": "... (outside the repository)", "note": "Numbers only ..." } }
```

**Measured numbers are strings, checked by schema** (`tests/sim/world/wreck-lifetime.oolite.test.ts`):

```ts
const MeasuredNumber = z
  .string()
  .refine((text) => Number.isFinite(Number(text)) && String(Number(text)) === text,
    { message: "not the String(value) of a finite number" })
  .transform(Number);
```

- The replay feeds Oolite's own frame times and names each tolerance in a constant with its reason. Oolite axes map to ours by `S = diag(1, 1, -1)` (`tests/sim/combat/response.oracle.test.ts`, header).
- A failing row is a dispute to record, never a wider tolerance.
- The files are numbers only; logs and probes stay outside the repository.

### Full-world tests and helpers

| Need | Use |
|---|---|
| A whole session in Node with the AI on | `aiWorldTwin`, `runTwin`, `parkPlayer`, `removePirateShips` (`tests/helpers/ai-world.ts:284, 537, 432, 248`) |
| A staged event a few ticks away | `stageFightForHitAt`, `stepToHit` (`tests/helpers/staged-abandonment.ts:69, 111`) |
| The player alone in space with collisions on | `playerInFlight`, `scoopOptions`, `stepScene` (`tests/helpers/scoop-scenario.ts:88, 52, 134`) |
| A steered ship that never thinks | `aiNever`, `spawnShip`, `stepOnce` (`tests/sim/npc/world-support.ts:41, 81, 103`) |
| Real hulls, flight stats, debris boxes | `fullHullTable`, `realNpcFlightTable`, `debrisFixtureWithBoxes` |
| Chosen records through the ledger | `resolveShots` called directly, as in `tests/sim/combat/offence-broadcast.test.ts` |

`fullHullTable` and `realNpcFlightTable` read `ships-npc.json`, so they have no missile rows; the new helper must add them from `ships-missiles.json`.

### `tests/sim/world/missile-cadence.test.ts` NEW

**Analog:** `tests/sim/world/v7-cadence.test.ts`. Copy four parts:
1. `CADENCES = [30, 60, 144]`, a log indexed by tick, and each file's own copy of `runFrames`.
2. A non-vacuity case (the missile flew and exploded).
3. The restore in the middle; this phase needs it on **every** tick of a flight:

```ts
      const text = JSON.stringify(snapshotWorld(this.world));
      this.world = restoreWorld(parseWorldSnapshot(JSON.parse(text) as unknown));
```

4. From `death-cadence.test.ts`: pin the step of the detonation and of the kill as literals, because equal cadences would hide a shift common to all three.

### `tests/e2e/missile.spec.ts` NEW

**Analog:** `tests/e2e/capsule-collapse.spec.ts`: URL `/?test=1&traffic=1&clock=manual`; pinned market seed, epoch, spawn tick and entity count with a `REPIN` message; `withinBudget` and `DRAW_CALL_BUDGET` on every sampled frame; an early and a late sample of draw calls; textures requested only after the event; no assertion on time. That spec needed a 40 minute bound because it advances single ticks with a frame each, so keep the number of such advances small (60 % rule). `tests/e2e/anarchy.spec.ts:226` gets missiles for the measured maximum.

### Guards to narrow, each in the commit of its producer

| Guard | Change |
|---|---|
| `v26-seams-tripwire.test.ts:114-117` | (a) allow the handler files; (b) the tree and factory files; (c) writer and reader together; (d) spawn, and any contact literal |
| same, `:120` | (h) `ecmproof`: one consumer |
| same, `:124` | (k) catalogue importer; `:125` see trap 4 |
| same, (g), (i), (j), NPC purposes, exhaust | stay for Phases 38 and 41 |
| `npc-missiles-tripwire.test.ts` | (e) allow by name only if needed; (b), (f), (g) stay |
| `priority-ai-unspawned.test.ts:87-95` | new `MISSILE_BUILDER_FILES` and rule, copied from `SHUTTLE_BUILDER_FILES` |
| `odometer-readers.test.ts:55, 73` | `conditionMissileOutOfFuel` is already in `READER_NAMES`; add the tree to `READERS` |
| `departure-path.test.ts:42` | only if `killShip(` is called from a new file |
| `ai-reachability.test.ts` | manifest and cut rows |
| `test-spawn-import.test.ts` | only if a second module imports the hook |
| `ship-hit-consumers`, `kill-credit-consumers`, `entity-id-scope` | expected unchanged (trap 7) |

---

## Shared Patterns

### No throw in the step
**Source:** `requestFire`, `spawnCapsule`. **Apply to:** launch, blast, detonation. A bad value or a full store is refused by a return value and leaves the world unchanged.

### Value copies in events and records
**Source:** `wreckExploded` in `kill.ts:211-219`, `HitRecord.sourcePosition`. **Apply to:** every new event and record. Fresh vectors, and no entity id outside `src/sim/`.

### Loops over the live store
**Source:** `stepSelfDestructs`. **Apply to:** every pass that can kill or spawn. Take the length first; skip `undefined` and `dead`.

### Exhaustive switches
**Source:** `causeLine`, `scannerContactColor`. **Apply to:** `DamageKind`, contact kinds, event kinds. No default branch.

### Comments with an Oolite source line
**Source:** any file in `src/sim/npc/`. **Apply to:** every ported rule, with file and line; each divergence gets a FIDELITY row.

---

## No Analog Found

| File | Role | Reason |
|---|---|---|
| The missile's handler set in `handlers.ts` | config | Every present set is composed with STANDARD |
| The per-tick start-pose record of missiles | transient state | No pass keeps a pose from before the move. The nearest are the transient queues of `World`; the pose must not be hashed or saved |

---

## Line references checked

- **Kind searches of 34-PHASE35-TABLES.md:** 99, 21 and 15 lines at HEAD, as recorded. The third, which the research did not rerun, still gives 15. The search for hit consumers gives 28 files.
- **Every gate listed above** was printed at HEAD and holds.
- **Moves reported by the research are right:** `sanitize.ts` 122 and 1164, `snapshot.ts` 2475.
- **`canCollide`:** the function is at `entity.ts:435-441`; the kind test at `:438` holds.
- **Not in the research:** `tests/guards/ship-hit-consumers.test.ts:32` and `:100` name the todo `2026-11-17-skip-shiphit-for-a-doomed-target.md` under `.planning/todos/pending/`, but it now lies in `completed/`. Existing defect, outside this phase's change; reported only.
- Not checked: the Oolite line numbers quoted from the research, and the recordings outside the repository.

## Metadata

**Analog search scope:** `src/sim/{ai,npc,combat,world}`, `src/app`, `src/render`, `src/ui`, `src/content`, `tests/{sim,helpers,guards,e2e,e2e-prod,contract,oracles,fixtures,content}`, the Vite and Vitest configs
**Method:** `rg` and file reads; no test, lint or build was run
**Pattern extraction date:** 2026-12-24
