# Phase 34: Snapshot v7, Save v8 and Content - Pattern Map

**Mapped:** 2026-12-23 (HEAD `9a6bd43e`)
**Files analyzed:** 46 rows (new, modified or amended)
**Analogs found:** 44 / 46

Line numbers marked `~` are approximate; re-find the symbol with `rg` before editing. No test or build was run for this map.

## File Classification

### Snapshot v7 (entity, world, station)

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/sim/world/entity.ts` | model | transform | v6 fields in the same file (`:386`, `:395`, `SpawnInit` `:502-504`) | exact |
| `src/sim/world/limits.ts` | config | transform | v6 block, `MAX_ESCAPE_PODS` | exact |
| `src/sim/world/world.ts` | store | CRUD | `escapePodsLaunched` spawn path; `StationRecord.launchBlockedUntil` | exact |
| `src/sim/world/serialize.ts` | utility | transform | v6 segments `:287-315`; `serializeStation` `~:399-425` | exact |
| `src/sim/world/snapshot.ts` | utility | transform | v5 to v6 bump (`e1abdd86`), `parseDumpDue` for lists | exact |
| `src/sim/world/sanitize.ts` | utility | transform | `cleanV6Fields` `:906-968` | exact |
| `src/sim/world/step.ts` (`repairWorldFields`) | service | event-driven | the calls for station, groups, populator | exact |
| `src/sim/combat/state.ts` | model | transform | `fuelAccumulator`, `airResistanceFactor`, `markedForFines` | exact |
| `src/sim/rng.ts`, `src/sim/world/population/streams.ts` | utility | transform | `settle: 20`; `sunskim: 13` | exact |
| `src/sim/ai/types.ts`, `src/sim/ai/priority/{trees,state}.ts` | model | event-driven | `SHUTTLE_TREE_IDS`, `PRIORITY_PARAM_KEYS` | role-match |
| `tests/sim/world/v7-hash.test.ts` (new) | test | transform | `tests/sim/world/v6-hash.test.ts` | exact |
| `tests/sim/world/v7-cadence.test.ts` (new) | test | batch | `tests/sim/world/v6-cadence.test.ts` | exact |
| `tests/sim/combat/v7-player-fields.test.ts` (new) | test | transform | `tests/sim/combat/v6-player-fields.test.ts` | exact |
| `tests/sim/world/{snapshot-codec,sanitize,spawn-refusal}.test.ts` | test | transform | their v6 rows | exact |
| `tests/sim/combat/state.test.ts`, `tests/app/session/flight-start-parity.test.ts`, `tests/sim/v6-player-cadence.test.ts` | test | transform | their v6 rows | exact |

### Save v8 and the typed rack

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/persistence/save.ts` | model | file-I/O | save 6 to 7 (`0020ff22`); `damagedEquipment` for a key list | exact |
| `src/persistence/autosave.ts` | service | file-I/O | `:129`, `:210` | exact |
| `src/sim/player/profile.ts` | model | CRUD | `damagedEquipment` (ordered key list) | role-match |
| `src/sim/player/outfitting.ts` | service | CRUD | `laserPriceMap` and the laser trade-in | role-match |
| `src/app/session/station-controller.ts` | controller | request-response | `laserFitContext` | role-match |
| `src/ui/station-model.ts` | component | transform | existing missile rows | exact |
| `src/app/session/probe-publisher.ts`, `src/app/probe.ts` | provider | request-response | keep `missiles` a count | exact |
| `tests/persistence/save-v8.test.ts` (rename of `save-v7.test.ts`) | test | file-I/O | rename `save-v6` to `save-v7` in `0020ff22` | exact |
| `tests/golden/save/v7-*.json` (new) | test | file-I/O | the eleven existing goldens | role-match |
| `tests/helpers/save-builders.ts` and other missile-count tests | test | file-I/O | same files | exact |

### Content

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `scripts/vendor-oolite.sh`, `ASSETS.md`, `NOTICE`, `third_party/oolite/CHECKSUMS.sha256` | config | file-I/O | capsule vendoring `a47862bc` | exact |
| `tools/oolite-ingest/convert/missiles.ts` (new) | utility | batch | `tools/oolite-ingest/convert/debris.ts` | exact |
| `src/content/schemas/ship-missile.ts` (new) | model | transform | `src/content/schemas/ship-debris.ts` | exact |
| `src/content/ships-missiles.ts` (new) | service | file-I/O | `src/content/ships-debris.ts` | exact |
| `src/content/generated/ships-missiles.json` + golden (new, generated) | config | batch | `ships-debris.json` + golden | exact |
| `tools/oolite-ingest/{generate.ts,convert/dat.ts,convert/glb.ts,convert/textures.ts}` | utility | batch | capsule compile `7735b114` | exact |
| `tools/oolite-ingest/convert/npc-ships.ts`, `src/content/schemas/ship-npc.ts` | utility / model | batch | `has_escape_pod`, `aftEjectPosition` | exact |
| `tools/oolite-ingest/convert/missiles.test.ts`, `tests/content/ships-missiles.test.ts` (new) | test | batch | `debris.test.ts`, `ships-debris.test.ts` | exact |
| `tests/e2e/budget.spec.ts` | test | request-response | capsule case `:510-538`, debris case `:539-561` | exact |

### Guards and test gaps

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `tests/guards/npc-missiles-tripwire.test.ts` | test | batch | its own `CAPACITY_MODULE` exemption | exact |
| `tests/guards/v26-seams-tripwire.test.ts` (new) | test | batch | `tests/guards/v25-seams-tripwire.test.ts` | exact |
| `tests/guards/world-record-repair.test.ts` | test | batch | itself | exact |
| `tests/sim/world/ai-cadence.test.ts` | test | config | `TIMEOUT_MS` `:118` | exact |
| `tests/app/session/escape-pod-flow.test.ts` | test | event-driven | `:372-405` | exact |
| gap 2 test (new file, suggested `tests/app/session/staged-rescue.test.ts`) | test | event-driven | `ejection-switch` + `scoop-capsule` + `event-router-rescue` | role-match |
| `tests/sim/world/{npc-dump-capsule,salvager-death-capsule}.test.ts` | test | event-driven | themselves | exact |

## Pattern Assignments

### 1. One entity field through its six places

Precedents: `e1abdd86` (the v6 tracer with the bump: `entity, limits, sanitize, serialize, snapshot, world` plus `sanitize`, `snapshot-codec`, `spawn-refusal`, `v6-cadence`, `v6-hash` tests and `PROJECT.md`) and `1eaf317c` (fields added inside the version, no second bump). Follow-up `c7d0a9e1` fixed a forgotten `requireFiniteEntity`; add the new numbers there from the start.

| Place | File and line | What to add |
|---|---|---|
| Type | `src/sim/world/entity.ts:386` (optional), `:395` (always present), `SpawnInit` `:502-504` | field with a doc naming the Oolite source and the hash segment |
| Limit | `src/sim/world/limits.ts` (v6 block `~:490-620`) | the only home of bounds. `ROLE_PATTERN` `:230` is lower-case only; missile keys such as `EQ_MISSILE` need their own pattern (analog `WEAPON_TYPE_PATTERN`) |
| Spawn | `src/sim/world/world.ts` `V6_NUMBER_INIT_KEYS` `~:821-828`, domain check `~:1081-1092` (returns `"outOfDomain"`), defaults `~:1270-1273` | default is the pristine value |
| Hash | `src/sim/world/serialize.ts:287-315` | new segments after `facc:`, never between |
| Codec | `src/sim/world/snapshot.ts`: version doc `:141-177`, constant `:178`, `EntitySnapshot` `:298-342`, `requireFiniteEntity` `:627-656`, `snapshotEntity` `:740-848`, `parseEntity` keys `:2242-2256`, parsing `:2434-2450`, return `:2483-2497`, `restoreWorld` `:2666-2686` | all of them |
| Sanitizer | `src/sim/world/sanitize.ts`: header doc `:63-73`, `cleanV6Fields` `:906-968`, call in `sanitizeEntity` `:1035` | a `cleanV7Fields` next to it |

Hash segment, printed only when not pristine (`src/sim/world/serialize.ts:287-315`):

```ts
  if (entity.hulk) segments.push("hulk:1");
  if (entity.selfDestructTick !== undefined) {
    segments.push(`sd:${int(entity.selfDestructTick)}`);
  }
  if (entity.escapePodsLaunched !== 0) {
    segments.push(`pods:${int(entity.escapePodsLaunched)}`);
  }
```

Sanitizer (`src/sim/world/sanitize.ts:906-968`, inside `cleanV6Fields`):

```ts
  const pods: unknown = entity.escapePodsLaunched;
  if (
    typeof pods !== "number" ||
    !Number.isSafeInteger(pods) ||
    pods < 0 ||
    pods > MAX_ESCAPE_PODS
  ) {
    entity.escapePodsLaunched = 0;
    repaired = true;
  } else {
    entity.escapePodsLaunched = noNegativeZero(pods);
  }
  return repaired;
```

Snapshot writer: an always-present field is `escapePodsLaunched: noNegativeZero(...)`; an optional one is `...(x === undefined ? {} : { x })`.

List field (`missiles`, ordered keys, at most 32): parser analog `parseDumpDue` (`snapshot.ts ~:2193-2207`, length cap), sanitizer analog `cleanDumpSchedule` (`sanitize.ts ~:1007`). Copy the array on spawn, snapshot and restore; the capsule tests check that `crew` is a copy.

Reuse before adding (`entity.ts`): `ownerId`, `nav.targetId`, `odometer` and `steer.pitchingOver` (already hashed as `po:`) cover part of the missile's owner, target and flight state. The kind `"missile"` already exists (`src/sim/world/ids.ts:155`).

Tests to extend:
- `v7-hash.test.ts` copies `v6-hash.test.ts` (`V6_ORDER` `:43`, `PRISTINE_SECTION`, `FIELD_CASES` `:129+`). The pinned pristine text is copied verbatim, never regenerated.
- `v7-cadence.test.ts` copies `v6-cadence.test.ts` (`:67-91`, full and partial fields at 30, 60 and 144 Hz).
- `snapshot-codec.test.ts`: per-field mutation table `~:3120-3420` (examples `:3271`, `:3280`), refusals `:5150-5275`; add "a version-6 snapshot is refused".
- `sanitize.test.ts:1681-1795`, `spawn-refusal.test.ts:421-474`.
- Entity literals: `tests/sim/world/view.test.ts:1381,1423`, `tests/sim/world/v5-hash.test.ts:484,541`, `tests/helpers/v5-fields.ts`.

### 2. One station-record field (`ecmDueTick`) and the world list (`ecmBlasts`)

Analog: `launchBlockedUntil` and the tagged station segments.

| Place | File and line |
|---|---|
| Type, creation, pristine | `world.ts` `StationRecord` `:417-453`, `createStationRecord` `:495`, `isPristineStation` `~:500-511` |
| Hash | `serialize.ts` `serializeStation` `~:399-425`; the new tag goes after `;pend:` |
| Codec | `snapshot.ts` `StationSnapshot` `:396`, finite check `:926-931`, write `:975-995`, key lists `:1688-1713`, `parseStationLaw` `~:1731`, `restoreStation` `:2717-2737` |
| Sanitizer | `sanitize.ts` `sanitizeStation` `:1355` (its doc `:1336-1353` counts the fields), `sanitizeStationLaw` `:1410` |
| Tests | `tests/sim/world/station-launch-record.test.ts:39-219`, `station-law-record.test.ts:521` |

```ts
  if (station.wakeAt !== undefined) text += `;wake:${int(station.wakeAt)}`;
  const pending = station.pending;
  if (pending !== undefined && pending.length > 0) {
    text += `;pend:${pending.map(pendingToken).join("/")}`;
  }
  return text;
```

World list: copy `groups` (`world.ts ~:400`, `isPristineGroups` `:524`, `createWorld` `:592`) and the optional root key pattern, where absent means pristine (`snapshot.ts:2503-2517`, `:2550-2572`, `:2598-2612`). `hashWorld` prints entities, static health, buoys, groups, repop, station, combat; an `ecm:` line fits after station and before combat. Update the order comments with it.

A new world list needs a sanitizer called from `hashWorld`, `snapshotWorld` (`~:949-951`) and `repairWorldFields` in `src/sim/world/step.ts`. Extend `WRITE_PATTERN` and `SANITIZERS` in `tests/guards/world-record-repair.test.ts:33-36` in the same commit.

Transient queues (`fireQueue`, `playerDibs`) are not hashed or saved; a later queue of missile ends copies them, and missiles in flight are not saved (D-09).

### 3. One player combat-state field

Analog: `fuelAccumulator` (`src/sim/combat/state.ts`), added by `79ffb6b7`.

| Place | Line |
|---|---|
| Interface and doc | `:77-190` (accumulator `:162-175`) |
| Creation | `:201-222` |
| Pristine check | `isPristineCombat` `:231-263` |
| Dock and launch reset | `:283-296`, `:307-314` |
| Sanitizer | `:351+`, accumulator `:453-462`; doc `:327-349` |
| Hash | `serializeCombat` `:604-645`; doc `:583-603` |
| Jump clear | `src/sim/combat/step.ts:283` |

```ts
  if (state.airResistanceFactor !== 0) {
    parts.push(`air:${canon(state.airResistanceFactor)}`);
  }
  if (state.hold.length > 0) {
    // ... pods joined by ";"
    parts.push(`hold:${pods.join(";")}`);
  }
  return parts.join("|");
```

- New parts go after `hold:` (D-09). Commodity keys exclude `|`, so the text stays unambiguous. `tests/sim/combat/v6-player-fields.test.ts:107` titles its case "hold staying last"; check it still holds for a state without v7 fields.
- Player state is hashed and sanitised, but not in the world snapshot. Do not add it to `FlightState`: `serializeFlight` is in every golden.
- An optional field that is absent when pristine (as `markedForFines?: true`) avoids edits to state literals. A required one must be added in `tests/sim/combat/state.test.ts:62-63, 88-89, 121-122`, `flight-start-parity.test.ts:173-174, 307-308`, `tests/sim/v6-player-cadence.test.ts:140`, `tests/sim/combat/heat.property.test.ts:203-264` and `dock-reset.test.ts`. The frozen `worldHash` values in `flight-start-parity` must not move.
- `MAX_FUEL_ACCUMULATOR` (`limits.ts ~:286-298`) says the player's lower bound 0 is to be revisited; do it in `limits.ts`, and note that the sanitizer call passes the literal 0 today.

### 4. The player's missile count: every site

| File | Lines | Use |
|---|---|---|
| `src/sim/player/profile.ts` | `:43`, `:67-68`, `:94` | `NEW_GAME_MISSILES = 3`, the field, the new profile |
| `src/sim/player/outfitting.ts` | `:74` | `MAX_MISSILES = 4` |
| | `:292-293`, `~:437`, `:445-450` | context price and capacity, price check, `pylonCapacity` |
| | `:549`, `:561-563`, `:590-591` | `checkFit`: pylons full, nothing to remove, price |
| | `:640-647`, `:673-681` | `applyFit`: buy, removal and trade-in |
| `src/app/session/station-controller.ts` | `:40`, `:234`, `:239`, `:241` | `fitContext` |
| `src/ui/station-model.ts` | `:674-675`, `:752` | F5 row `Missile ×N` |
| | `:1028`, `:1067-1096`, `:1103`, `:1134-1146`, `:1163`, `:1532-1545` | F3 rows, owned state, contexts, hidden removal |
| `src/app/probe.ts`, `src/app/session/probe-publisher.ts` | `:300`, `:173` | probe count |
| `src/sim/sim.ts` | `:72`, `:606`, `:724` | capacity, not count |
| `src/persistence/save.ts` | `:143-147`, `:264`, `:309`, `:332-335`, `:689` | bound, schema, inputs, retired keys, encoder |
| `src/persistence/autosave.ts` | `:129`, `:210` | snapshot, restore with `?? NEW_GAME_MISSILES` |

Rules for the change:
- The removal refund today is `profile.missiles * ctx.missilePrice` (`outfitting.ts:673-681`). With typed entries it must be the sum of each entry's own price. Pass a price map; the analog is `laserFitContext` with `laserPriceMap(catalogue)` right below `fitContext`.
- `VISIBLE_EQUIPMENT_KEYS` (`outfitting.ts:89-103`) stays unchanged: hardened missiles go on sale in Phase 37 (D-13).
- Keep the probe's `missiles` a number, or update `tests/fixtures/probe-shape.json` and `tests/e2e/probe-shape.spec.ts`.
- Name the player's facts in combat code and step options `pylons`. The NPC tripwire flags `.missiles` reads in `src/sim/` outside `src/sim/player/`.

Tests and helpers:
- `tests/helpers/save-builders.ts:113-114, 133, 148`
- `tests/sim/player/outfitting.test.ts:33, 85-133, 299-392, 447, 479, 536-548, 615-719, 792-818, 1069, 1250-1258, 1391-1395, 1527`; `damage.property.test.ts:29, 68, 70`; `damage.test.ts:128, 137`; `tests/sim/player-profile.test.ts:79`
- `tests/ui/station-outfitting.test.ts:29, 92-136, 165-296, 326, 709-711, 796-798, 885-896`; `tests/ui/station-status.test.ts:145, 163, 195, 225, 330-334`
- `tests/app/session/`: `heat-shield.scenario :39, 174-181`, `save-controller :849`, `station-controller :1601-1619, 1732`, `world-lifecycle :1927, 1941`, `flight-start-parity :182, 316`, `traffic :501`
- `tests/persistence/`: `save :81, 323, 342-373, 507, 524`, `save-v2 :95`, `save-v3 :359`, `save-v7 :206, 583, 623-624, 920, 1000`, `autosave :344-450`
- `tests/e2e/`: `station.spec.ts:366, 512, 560-613, 660, 986-1002`, `hud.spec.ts:163`, `save-load.spec.ts:251`, `autosave.spec.ts:1429`

### 5. Save 7 to 8

Precedent: `0020ff22` (format 6 to 7). It changed `src/persistence/{autosave,save}.ts`, `CHANGELOG.md`, `PROJECT.md`, `REQUIREMENTS.md`, `tests/guards/dead-mode-gates.test.ts`, `tests/helpers/save-builders.ts` and `tests/persistence/{autosave,restore-drift,save-v2,save-v3,save}.test.ts`, and renamed `save-v6.test.ts` to `save-v7.test.ts`.

`src/persistence/save.ts`: `SAVE_VERSION` `:79` (doc `:72-78`), `MAX_SAVE_CHARS = 73_728` `~:120` with its sizing doc, `SaveV7Schema` `~:240-272`, `equipmentAllowLists` `~:365-390`, `parseSave` `~:440-520`, `validateSaveSemantics` `~:530`. The schema field that changes shape:

```ts
  damagedEquipment: z
    .array(z.string().min(1).max(MAX_SAVE_EQUIPMENT_KEY_CHARS))
    .max(MAX_SAVE_DAMAGED_EQUIPMENT),
  // ...
  missiles: z.number().int().min(0).max(MAX_SAVE_MISSILES).optional(),
```

The rack becomes an ordered array of at most `MAX_SAVE_MISSILES` known keys (D-10). A `z.enum` of the missile keys is stricter than the `damagedEquipment` strings and keeps the worst case small. Add `EQ_HARDENED_MISSILE` to `RETIRED_COUNT_KEYS` (`:332-335`), so it is refused inside `equipment`.

No migration: any older version is `corrupt` and shows the existing text (`src/ui/title.ts`, `index.html` `#title-incompatible`; D-12).

`SaveV7` is also named in `src/app/game-session.ts`, `src/main.ts`, `src/persistence/autosave.ts`, `tests/persistence/autosave.test.ts` and `tests/app/session/{death-twin,save-controller,world-lifecycle}.test.ts`.

Tests that pin the format:

| Test | What is pinned |
|---|---|
| `save-v7.test.ts:124` | `expect(SAVE_VERSION).toBe(7)` |
| `:~186-206` | `FORMAT_7_KEYS` |
| `:356-398` | a format-6 blob is corrupt; copy the block for format 7 with a number in `missiles`, including the relabelled case |
| `:~667-701` | the historical goldens |
| `:863-869` | previous corrupt, current parses, next is `future-version` |
| `:985-1035` | `WORST_CASE_INPUTS`: fill the rack with the longest key |
| `:~1037-1060` | below `MAX_SAVE_CHARS`, at least 46,000 characters, at least 28.6 % headroom |
| `:1433-1446` | the exact limit |
| `save.test.ts:63, 96-113, 370-373, 442-492, 543` | version, missile bounds (four accepted, five corrupt) |
| `save-v2.test.ts:110, 151, 343-356`; `save-v3.test.ts:140-150, 399-407` | older formats refused |
| `autosave.test.ts:390-484, 650, 686`; `save-controller.test.ts:966`; `station-controller.test.ts:1419` | restore and refusal |
| `tests/e2e/autosave.spec.ts:581, 870, 1096-1105, 1276`; `save-load.spec.ts:134, 397, 559, 735, 1007` | browser paths |

Golden saves live in `tests/golden/save/` and stop at v4. Adding a real format-7 save before the bump changes the count check:

```ts
    expect(all.length).toBe(11);
    expect(all.every((golden) => golden.version <= SAVE_VERSION)).toBe(true);
```

Capture it with the format-7 writer before the schema changes; afterwards the code cannot produce it.

### 6. Content: vendoring to first load

**Vendoring.** Analog `a47862bc` (capsule, 8 files) and `03f2a47b` (byte-copied textures).
1. `ASSETS.md` row first (the script fails without it): `:104`, `:148-150` for vendored inputs, `:258` GLB, `:318-322` byte-identical texture, `:383-385` webp.
2. `scripts/vendor-oolite.sh` `FILES`: models `:115`, particle textures `:144-148`, capsule textures `:188-190`. Local mode is described in the header `:1-45`; use the checkout, not the network.
3. `third_party/oolite/CHECKSUMS.sha256` (`:60`, `:155-157`) is written by the script.
4. `NOTICE:97-113` (capsule paragraph) and `:72-81` ("five explosion particle textures"; keep the count true).
5. Guards: `tests/compliance-assets.test.ts`, `tests/compliance.test.ts`.

Sources present in the checkout: `oolite_missile.dat`, `oolite_missile_hardhead.dat`, `oolite_missile_diffuse.png`, `oolite_missile_hardhead_diffuse.png`, `oolite-exhaust-blur.png`.

**Converter lists.** Analog `7735b114` (48 files).

| File | List | Capsule line |
|---|---|---|
| `convert/dat.ts` | `MODEL_BOUNDS` `:118-141` | `:137` |
| `convert/glb.ts` | `EMITTED_ENTRIES` `~:127-181` | `:159` |
| | `MODEL_SOURCE_FILES` `:183-226` | `:204` |
| | new `MISSILE_GLBS`, modelled on `DEBRIS_GLBS` `:318-326`, and its row set `~:2020-2028` | - |
| `convert/textures.ts` | `VENDORED_TEXTURES` | `:134-136` |
| | new `EXHAUST_TEXTURES` with a copy step through `copyNamedTextures` `~:455` | - |
| `generate.ts` | imports `:24-69`, keys, mass and radius `:228-232`, `emitted` `:242-259`, texture copies `~:304-319` | - |

Do not add the exhaust to `PARTICLE_TEXTURES` (`textures.ts:439-445`): `PARTICLE_TEXTURE_PATTERN` (`schemas/explosion.ts:54`) refuses the name. Missiles do not join `NPC_SHIP_KEYS`, which stays at 31 (D-11).

**The record.** `convert/missiles.ts` copies `convert/debris.ts:115-176`:

```ts
  return DEBRIS_ENTRIES.map(({ key, role }) => {
    const entry = catalogue.entries.find((candidate) => candidate.key === key);
    if (entry === undefined) {
      return fail(key, `the compiled ship catalogue has no "${key}" entry`);
    }
    // ... model present, GLB owned by this key alone ...
    const parsed = DebrisRecordSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(
        issue === undefined ? key : `${key}.${issue.path.join(".")}`,
        issue === undefined ? "invalid debris record" : issue.message,
      );
    }
    return parsed.data;
  });
```

`schemas/ship-missile.ts` copies `schemas/ship-debris.ts`: `z.strictObject`, bounds from `./ship-npc.js`, a unique-key refine, an array maximum. `src/content/ships-missiles.ts` copies `ships-debris.ts`:

```ts
const lazyDebris = import.meta.glob("./generated/ships-debris.json", {
  query: "?raw",
  import: "default",
});
```

The module name must start with `ships`: ESLint denies `**/content/ships*` to `src/sim`. Export the types through `src/content/types.ts`. Nothing imports the loader until its first consumer (D-14). `tests/content/ships-debris.test.ts:94-100` checks importers; the missile copy expects an empty list for now.

**NPC record fields** (`has_ecm`, launch position, exhaust plumes). Analog `has_escape_pod` in `convert/npc-ships.ts`: default `:302`, `fuzzyExtra` `:529` (boolean or 0 to 1), compile `:1050-1055`; schema `ship-npc.ts:285-291`. For positions use `positionExtra` `:498`; it returns `[0,0,0]` when the key is absent, so a required launch position needs its own failure. Add `missile_role` and `missile_load_time` to `STEERING_ASSUMED_ABSENT_KEYS` `:432-438`, so an entry that sets them fails the build. Tests: `npc-ships.test.ts:283` (31 keys), `:1950-2053` (per-record table), `tests/content/ships-npc.test.ts:573, 676, 942-966`.

`has_ecm` is rolled once per ship. The stateless roll to copy (`src/sim/world/pod-fit.ts:45-62`), with a new purpose, never the ship's `combat` stream:

```ts
  return (
    rngNext(createRngState(forkSeed(world.worldSeed, ship.id, "podfit"))) <
    chance
  );
```

**Generated files and checks.** `src/content/generated/{manifest,ships,ships-npc,texture-encodings}.json`, new `ships-missiles.json`, `public/models/*.glb`, `public/textures/*`, and `tests/golden/content/{ships,ships-npc,ships-missiles}.json`. In `ships.json` the `modelVendored` flag flips for both missiles. This is a content golden; the plan should state how it relates to D-02, which forbids moving simulation goldens and hash pins. Drift: `docker compose run --rm assets npm run assets:check`.

Converter tests with counts: `glb.test.ts:1441, 1584, 1720, 1818-1883`, `textures.test.ts:597`, `ships.test.ts:202, 251`, `ship-mass.test.ts:154-189, 375`, `texture-encode.test.ts:341`.

**First load.** `tests/e2e/budget.spec.ts`: path helpers `:112-150` and `debrisAssetPaths` `:201-245`; capsule case `:510-538` (non-empty guards, then `requested.filter(...)` equals `[]`); debris case `:539-561`; lazy chunk pattern `:562-568`, which gains `ships-missiles`. The exhaust texture belongs in the forbidden set too. The task should name the `playwright-best-practices` skill.

### 7. The three test gaps

**First:** `tests/sim/world/ai-cadence.test.ts:118`, `TIMEOUT_MS` 120_000 to 240_000 (used at `:187, 211, 235, 263, 308`).

**Gap 1, a scooped crew is lost with the player's pod.** Extend `tests/app/session/escape-pod-flow.test.ts`; the nearest case is "a rescue with nothing in the hold" `:372-405`.

```ts
    const session = await launchedWithPod({ ...WITH_POD, cargo: emptyCargo() });
    session.eject();
    session.ride();
    expect(session.stationMessage()).toMatch(
      /^Rescued after \d+ (hours|days?)\. Escape pod lost\.$/,
    );
```

Give the hold a pod with `crew` before `eject()`. With `cargo: emptyCargo()` the expected line is `Escape pod and hold cargo lost.`, and credits stay 5000 with no rescue report. A save holds a docked state only, so the crewed pod must go in after the launch. The object `createSession()` returns (`:~789-890`) exposes no hold: `combat()` is private to it, so add one small accessor (for example `scoop(pod)` that pushes to `combat().hold`). Crew: `TEST_CAPSULE_CREWS` (`src/sim/ai/test-spawn.ts`).

**Gap 2, one crew from abandonment to settlement.** No single test covers the chain. Combine:

| Step | Source |
|---|---|
| Abandon | `tests/helpers/staged-abandonment.ts`: `stageFightForHitAt(twin, ABANDON_TICK)`, `stepToHit`, `capsulesOf`; use as in `tests/sim/world/ejection-switch.test.ts` |
| Scoop | `tests/helpers/scoop-scenario.ts` (`workingScoop`, `scoopOptions`, `stepScene`, `scooped`); assertions in `tests/sim/combat/scoop-capsule.test.ts:121` |
| Dock and settle | `dockingSession({ hold })` in `tests/app/session/event-router-rescue.test.ts` (local helper); event `{ kind: "docked", via: "manual", clockDelta: 0 }`; `settleRescuees` in `src/sim/law/rescue.ts:164` |

```ts
    const twin = aiWorldTwin();
    const { victim } = stageFightForHitAt(twin, ABANDON_TICK);
    const events = stepToHit((): SimEvent[] => twin.step());
    expect(capsulesOf(twin)).toHaveLength(1);
```

Assert that the crew on the capsule, in the hold and in the settlement is the same record. `dockingSession` is private to its file: move it to a helper or call `settleRescuees` directly. The twin's own options may not fit a scoop; check that before writing the scoop step.

**Gap 3, a relaunched capsule's destination.** Add right after the relaunch and before any step:

```ts
    expect(capsule.nav.destination).toEqual(capsule.position);
```

- `tests/sim/world/npc-dump-capsule.test.ts:39-70`, after `onlyReleased(world, pirate)`.
- `tests/sim/world/salvager-death-capsule.test.ts:33-65`, on `capsules[0]`.

`abandonShip` is the deliberate opposite: it sets `launched.nav.destination = vec(0, 0, 0)` (`src/sim/world/abandon.ts:413`), and its comment says that a relaunched capsule keeps its launch point (FIDELITY E-455).

### 8. The two tripwires

**`tests/guards/npc-missiles-tripwire.test.ts`.** An exemption is a named module plus an exact count: `CAPACITY_MODULE = "src/sim/npc/stats.ts"`, `CAPACITY_READS_ALLOWED = 1`, `CAPACITY_RULE`, with negative tests.

| Rule | Reaction to Phase 34 |
|---|---|
| (a) `.missiles` reads in `src/sim/` outside `player/`, and `src/app/session/traffic.ts` | trips on reads in `serialize`, `sanitize`, `snapshot`, `world` |
| (b) a `missiles` member in `entity.ts` | trips on the new field |
| (f) a missile-count declaration in `entity.ts` or `src/sim/world/population/**` while `D29_MISSILE_TERM = 0` (`view-impl.ts:247`) | trips on the field and on `SpawnInit` |
| (c), (d), (e) armed AI, equipment queries, action tokens | must stay green |

Amend it with an explicit list of codec files, and keep a rule that no spawn path, population draft or traffic bridge fills the field. Update the synthetic cases "fails on a missiles member declared in the entity" and "(f) fails on a missile count in the entity's SpawnInit". `D29_MISSILE_TERM` stays until Phase 38. The regex in (f) matches any member whose name contains `missile`, so `nextMissileTick` trips it as well.

**`tests/guards/v26-seams-tripwire.test.ts`** copies `v25-seams-tripwire.test.ts`: a rule string per seam naming the phase that owes the consumer, a home map per reserved RNG purpose, the `forkSeed` call pattern, `seamViolations(files)`, synthetic positive and negative cases with `withFile()`, a vacuity floor (at least 100 files, homes exist), and a header saying when each rule is retired.

## Shared Patterns

### Reserved vocabulary, append only
**Sources:** `src/sim/rng.ts` (`RngPurpose` `:142-162`, codes `~:187-210`, last `settle: 20`, next 21); `src/sim/world/population/streams.ts:44-58` (last `sunskim: 13`, next 14).
**Apply to:** every new purpose, population tag, tree id, event and param key. Never change an existing code. Tests: `tests/sim/rng.test.ts`, `tests/sim/world/population/repop-streams.test.ts`. The missile draws cut earlier are at `population/table.ts:214-220`, `traders.ts:128`, `pirates.ts:241, 458, 582`, `police.ts:121, 169, 196`. Priority AI entries have their own trap, below.

### Priority AI entries `ecmDueTick` and `launchAdjust`: the key list is full
**Source:** `src/sim/ai/priority/state.ts`: `PRIORITY_PARAM_KEYS` `:118-149` holds exactly 30 keys, `PRIORITY_PARAM_SOURCES.timers` `:371-377` (`length: 9`), `TUPLE_DEFAULTS` `:~575-586`, `ENTRIES` `:~591-632`.
- `tests/sim/ai/priority-params.test.ts:74-90` caps the list at 30, two below the snapshot bound `MAX_AI_PARAMS_KEYS` (32), and `:94` lists the keys. A new key needs that cap and list changed.
- Lengthening `timers` from 9 looks natural, because it is the home of engine-side ticks, but `timers` is a fixed-length tuple written whole. Every ship that already writes one would print a longer array, so its hash would move, against D-02.
- Suggested: one new packed key holding both entries, absent until first written (31 keys). It leaves existing hashes alone. This is a recommendation for the planner, not a recorded decision.

### Pristine means absent from the hash
**Apply to:** every v7 field. A world that sets none of them must hash as before; any moved golden, pin or twin hash in this phase is a defect (D-02).

### Frozen acceptance files
**Source:** `tests/guards/frozen-harness.test.ts` (`FROZEN_PINS` `:79`, `PHASE_26_PINS` `:179`, `PHASE_33_PINS` `:207`; SHA-256 per file).
**Apply to:** the approved harness edits, which are only recorded and assigned here and land with their consumers before Phase 38 (D-03 to D-05). The commit that changes a pin carries the line `Detector-change-approved-by-owner: <date> <reason>` (`:26`).

### Acceptance baseline
**Source:** `.planning/milestones/v2.5-phases/33-milestone-acceptance/33-RUNS.md`, section "Final runs" (`:85-103`).
It records totals at `11668ea3`. The companion run ended with exit 1, only `placedDocked` missed, and hashes `869269d6` and `68b4c193`. I did not see per-seed results in the ledger, so D-08 needs a check for saved outputs elsewhere before this baseline is used.

### Phase 35 tables
Start from ARCHITECTURE 2.6 (kind sites), 3.2 (blast consumers) and PITFALLS 2 and 3; re-check their line numbers. Existing kind checks: `src/sim/world/view-impl.ts:802`, `src/sim/combat/alert.ts:193`, `src/sim/world/departure.ts:999`.

### Skills to name in tasks
`vitest` or `javascript-testing-expert` for property tests, `playwright-best-practices` for browser specs.

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| Phase 35 tables (kind sites, blast consumers) | config | batch | no earlier phase shipped such a table; their form is at Claude's discretion |
| World list `ecmBlasts` | model | event-driven | no saved list of short-lived effects exists; `groups` gives the codec shape only |

## Metadata

**Analog search scope:** `src/sim`, `src/persistence`, `src/app`, `src/ui`, `src/content`, `tools/oolite-ingest`, `scripts`, `tests`, and the precedent commits named above
**Tracked-source check:** `git ls-files` run on 20 main analogs, all tracked; the others were not checked one by one
**Not checked:** index coverage of the cited files
**Pattern extraction date:** 2026-12-23
