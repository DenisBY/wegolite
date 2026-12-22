# Phase 27: Snapshot v6 and Content - Pattern Map

**Mapped:** 2026-12-13
**Files analyzed:** 30 (new or modified, grouped below)
**Analogs found:** 28 / 30 (two are new kinds of seams with only partial analogs)

All paths are git-tracked (checked with `git ls-files`). Line numbers are at HEAD `c91d835f`.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `src/sim/world/snapshot.ts` (version 5 to 6, codec fields) | model/codec | transform | commit `f646a2c0` (21-03, v4 to v5) | exact |
| `src/sim/world/entity.ts` (new Entity fields, per-ship fuel accumulator) | model | CRUD | `f646a2c0` `bounty` field + `InjectorState` (entity.ts:84-86, 244-248) | exact |
| `src/sim/world/world.ts` (spawn defaults) | service | CRUD | `f646a2c0` world.ts hunk | exact |
| `src/sim/world/serialize.ts` (`;tmp:` `;hulk:` `;pods:` `;crew:` segments) | utility | transform (hash) | serialize.ts:204-232 v5 segments | exact |
| `src/sim/world/sanitize.ts` (per-field repair) | utility | transform | sanitize.ts:829-845 injector repair | exact |
| `src/sim/world/limits.ts` (new bounds) | config | - | limits.ts:205-213 `MAX_BOUNTY` | exact |
| `src/sim/npc/flight.ts` (`burnInjectorFuel` reads the moved accumulator) | service | transform | flight.ts:186-201 | exact (self) |
| `src/sim/flight/state.ts` (`FlightMode "escapePod"`, player skim accumulator / heat inputs, `serializeFlight` pristine lines) | model | transform | state.ts:23 and 202-207 (`drift=` pristine-omit) | exact |
| `src/sim/combat/ledger.ts` (`HitRecord.kind` + `"stellar"`,`"heat"`) | model | event-driven | ledger.ts:131-132 | exact (self) |
| `src/sim/events.ts` (`PlayerDeathCause.damage`, `docked.via`) | model | event-driven | events.ts:63-66, 111 | exact (self) |
| `src/sim/rng.ts` (reserved purposes) | utility | transform | rng.ts:76-160 (purposes 6-15) | exact |
| `src/sim/npc/stats.ts` (`npcHasEscapePod` roll) | service | request-response | stats.ts:167-176 `npcHasScoop` | exact |
| `src/sim/world/view-impl.ts` (`EQ_ESCAPE_POD` case, stays false or reads the roll) | service | request-response | view-impl.ts:1104-1115 | exact (self) |
| new sim module for `ATMOSPHERE_DEPTH` (e.g. `src/sim/world/bodies.ts` or `src/sim/flight/atmosphere.ts`) | config | - | `src/sim/combat/constants.ts:112-113` imported by `src/render/bodies/laser-shots.ts:71` | exact |
| `src/render/bodies/atmosphere.ts`, `sun-glare.ts` (re-import) | component | - | laser-shots.ts:71 | exact |
| `src/sim/player/outfitting.ts` (sets) | config | - | commit `a4606c37` (24-05, Fuel Scoops) | exact |
| `src/persistence/save.ts` (allow-list) | service | CRUD | save.ts:340-377 `equipmentAllowLists` | role-match (see caveat) |
| `tools/oolite-ingest/convert/npc-ships.ts` (`has_escape_pod`, `heat_insulation`, capsule + `cobra3-player` records) | utility | batch/transform | commit `f45544c5` (21-05) + `fuzzyExtra` 486-511 | exact |
| `src/content/schemas/ship-npc.ts` | model (schema) | validation | ship-npc.ts:233 `hasScoop` | exact |
| `tools/oolite-ingest/convert/glb.ts` (`escape-capsule.glb`, a second `cobra3-player` NPC GLB or alias) | utility | file-I/O | glb.ts:131-170 `EMITTED_ENTRIES` | exact |
| `tools/oolite-ingest/convert/explosions.ts` (`oolite-wreckage-explosion`) | utility | transform | explosions.ts:37-48 `EXPLOSION_KEYS` | exact (self) |
| `scripts/vendor-oolite.sh`, `third_party/oolite/CHECKSUMS.sha256`, `ASSETS.md`, `NOTICE` | config | file-I/O | commit `78ba476d` (21-02) | exact |
| `src/content/generated/*.json` (regenerated only) | generated | - | `f45544c5` (manifest + ships-npc + golden together) | exact |
| `tests/sim/world/v6-hash.test.ts` (new) | test | - | `tests/sim/world/v5-hash.test.ts` | exact |
| `tests/sim/world/snapshot-codec.test.ts`, `sanitize.test.ts`, `spawn-refusal.test.ts` | test | - | `f646a2c0` hunks in the same files | exact |
| `tests/guards/damageable-equipment.test.ts` + list tests | test | - | `a4606c37` | exact |
| `tools/oolite-ingest/convert/npc-ships.test.ts` (forbidden-role set :400-420) | test | - | self | exact |
| `tests/e2e/budget.spec.ts` (no capsule asset on traffic-off cold start) | test (browser) | - | budget.spec.ts:512-534 (other-station assertion) | exact |
| Seam pin tests (HitRecord kinds, death cause, `docked.via`, RNG codes) | test | - | none dedicated; RNG codes pinned where `RNG_PURPOSE_CODES` is tested | partial |
| `FIDELITY.md` E-195/E-196 rewrites, `.planning/PROJECT.md` Key Decision "World snapshot version 6" | docs | - | E-195 (FIDELITY.md:239, 3443) / PROJECT.md "World snapshot version 5" | exact |

## Pattern Assignments

### Snapshot bump (snapshot.ts, entity.ts, world.ts, limits.ts, sanitize.ts, serialize.ts, tests)

**Precedent commits (one commit, all layers together):**
- `f646a2c0` feat(21-03) v4 to v5 (tracer): `.planning/PROJECT.md`, `src/sim/world/{entity,limits,sanitize,serialize,snapshot,world}.ts`, `tests/sim/world/{sanitize,snapshot-codec,spawn-refusal,v5-hash}.test.ts`. Message: "WORLD_SNAPSHOT_VERSION 4 to 5; version 4 and 6 are refused ... epoch 1 hashWorld FNV c5949d60 unchanged".
- `11f648c3` feat(15-02) v3 to v4: `src/sim/npc/state.ts`, `src/sim/world/{entity,limits,serialize,snapshot,world}.ts`, `tests/sim/world/{hash,snapshot-codec}.test.ts`.
- Note: the 21-03 tracer bumped once and later 21-03 tasks added fields inside v5. Phase 27 should copy that: the first field plan bumps, the others add inside v6.

**Version constant + doc paragraph** (snapshot.ts:144-155): extend the existing comment with a "Version 6 (Phase 27, FOUND-21)" paragraph, then `export const WORLD_SNAPSHOT_VERSION = 6;`.

**Codec additions** (from `f646a2c0` snapshot.ts hunks): import the bound from `./limits.js`; add the field to `EntitySnapshot` ("always present, pristine values included"); `requireFinite(entity.X, \`${at}.X\`)` in `requireFiniteEntity`; `X: noNegativeZero(entity.X)` in `snapshotEntity`; the key in `parseEntity`'s exact-keys list; parse with
```ts
const bounty = boundedInteger(read(o, "bounty"), `${path}.bounty`, MAX_BOUNTY);
```

**Entity field doc** (f646a2c0 entity.ts):
```ts
  /**
   * The ship's bounty (FOUND-20, snapshot v5): an integer 0 to `MAX_BOUNTY`,
   * Oolite's `bounty` (`ShipEntity.h:289`). ... Hashed as the optional
   * `;bty:` segment (zero omitted).
   */
  bounty: number;
```
plus an optional `bounty?: number` on `SpawnInit` "Defaults to 0".

**Limits** (limits.ts:205-213): one exported constant per bound, doc cites Oolite's type, ends with "Changing it is a snapshot-format change."
```ts
export const MAX_BOUNTY = 65535;
```

**Hash segments** (serialize.ts:204-232): fixed order after the last v5 segment, each printed only off pristine. New v6 segments go after the current last v5 segment (`lights`, see V5_ORDER) with a new comment block naming the v6 order.
```ts
  // The optional v5 segments (FOUND-20, pitfall C2): the fixed order bty, role,
  // grp, ck, pod, fuel, inj, sys, wpf, wty, fine, odo, hold, after `cargo:`, each
  // present only when its field is not pristine, ...
  if (entity.bounty !== 0) segments.push(`bty:${int(entity.bounty)}`);
  ...
  if (entity.fuel !== 0) segments.push(`fuel:${int(entity.fuel)}`);
  if (entity.injector !== null) {
    segments.push(`inj:${canon(entity.injector.accumulator)}`);
  }
```
D-07 constraint: after the accumulator moves off `InjectorState`, the `inj:` line must still print `canon(accumulator)` exactly when the ship has injectors (`entity.injector !== null`, or its replacement flag), and print nothing new for a ship without injectors whose accumulator is at 1.0. So pristine for the NPC accumulator is 1.0, not 0.

**Sanitize** (sanitize.ts:829-845):
```ts
  // The injector: a non-object (not null) becomes null, a bad accumulator the
  // value Oolite starts at (`ShipEntity.m:557`).
  const injector: unknown = entity.injector;
  if (injector !== null) {
    if (!isObject(injector)) { entity.injector = null; repaired = true; }
    else {
      const state = entity.injector as NonNullable<Entity["injector"]>;
      const accumulator = cleanRange(state.accumulator, MAX_INJECTOR_ACCUMULATOR, MAX_INJECTOR_ACCUMULATOR);
      state.accumulator = accumulator.value;
      mark(accumulator.repaired);
    }
```
Each new field: `cleanRange(value, max, fallback)` / `mark(repaired)`, doc line added to the file header list (sanitize.ts:49-58). `f646a2c0` added a `cleanV5Fields` helper; add the v6 fields in a sibling `cleanV6Fields`.

**Accumulator consumer** (npc/flight.ts:186-201), keep the `Math.fround` casts:
```ts
function burnInjectorFuel(entity: Entity, injector: InjectorState, dt: number): void {
  let accumulator = Math.fround(injector.accumulator - dt * AFTERBURNER_BURN_RATE);
  let fuel = entity.fuel;
  while (accumulator < 0 && fuel > 0) { fuel -= 1; accumulator = Math.fround(accumulator + 1); }
  injector.accumulator = accumulator < 0 ? 0 : accumulator;
  entity.fuel = fuel;
}
```
Find all readers first: `rg -n "injector\.accumulator|InjectorState" src tests tools`.

### `tests/sim/world/v6-hash.test.ts` (new)

**Analog:** `tests/sim/world/v5-hash.test.ts` (header 1-17, `V5_ORDER` 56-69, `twoShipWorld` 92-102, `PRISTINE_SECTION` 108-115, `strip` 123-127, `FIELD_CASES` 129+). Three-part proof: pristine text captured with no new field (never regenerated), one field set prints exactly its one segment in order, stripping that segment reproduces the pristine text. Imports `serializeFlight`/`initFlightState` so the flight side can get the same treatment for the new flight lines.

### `src/sim/flight/state.ts`

**FlightMode** (state.ts:18-23):
```ts
/**
 * `"dead"` is set only by `killPlayer` ... never saved (`snapshotForSave` refuses it, DEATH-06).
 */
export type FlightMode = "docked" | "launching" | "inFlight" | "dead";
```
Add `"escapePod"` with a doc line in the same style (not saved, no producer until Phase 31). Check every exhaustive `switch` on `mode` (`rg -n "\"dead\"" src`).

**Pristine flight line** (state.ts:202-207); existing lines are never edited:
```ts
  // Pristine-omit (success criterion 5): a zero drift writes no line, so every
  // flight that never collided hashes exactly as before the drift existed.
  const { drift } = state;
  if (drift.x !== 0 || drift.y !== 0 || drift.z !== 0) {
    lines.push(`drift=${canon(drift.x)},${canon(drift.y)},${canon(drift.z)}`);
  }
```
The player fuel-skim accumulator (pristine 0.0, `PlayerEntity.m:1885`) and cabin heat inputs push their own lines after `drift=` under the same rule. `tests/golden/world/flight-hash-pins.json` must stay untouched.

### Seams: `ledger.ts`, `events.ts`

- ledger.ts:131-132 `export interface HitRecord { readonly kind: "laser" | "scrape"; ...` (doc 125-130 explains the two kinds). Widen to `"laser" | "scrape" | "stellar" | "heat"` and extend the doc.
- events.ts:63-66:
```ts
export interface PlayerDeathCause {
  readonly damage: "laser" | "scrape";
  readonly culprit?: string;
}
```
- events.ts:111: `| { kind: "docked"; via: "manual" | "computer"; clockDelta: number }` (add the escape-pod rescue value).
Every `switch` over these literals must stay exhaustive (`never` default, as view-impl.ts:1116-1119).

### `src/sim/rng.ts` (reserved purposes)

**Pattern** (rng.ts doc 76-112, union 113-128, codes 148+): a doc bullet per purpose ("stateless: forked per ... never stored, never in `ENTITY_RNG_PURPOSES`"), a union member, and a fixed code. The highest code used is 15 (`stationstart`); codes 13 and 14 are `station` and `dockfine`. New codes start at 16. Comment at 144-147: "Looked up by key, never iterated ... do not change an existing code." Do not touch `ENTITY_RNG_PURPOSES = ["ai", "combat"]` (line 141).

### `src/sim/npc/stats.ts` (`has_escape_pod` roll)

**Analog** (stats.ts:160-176):
```ts
export function npcHasScoop(worldSeed: number, id: EntityId, probability: number): boolean {
  return rngNext(createRngState(forkSeed(worldSeed, id, "scoop"))) < probability;
}
```
Copy for the pod fitting with a new purpose code; add the field to `AiShipKind` (178+) next to `hasScoop`. The roll is stateless, so pristine state prints nothing. view-impl.ts:1104-1115 is where `EQ_ESCAPE_POD` returns `false` today; keep it false in Phase 27 (no consumer) or route through the roll only if the planner verifies the view test (`tests/sim/world/view.test.ts:1338`) and the acceptance runs do not move. view.ts:293 documents the false.

### Content compile (`npc-ships.ts`, `ship-npc.ts`, generated, golden)

**Precedent commit** `f45544c5` feat(21-05): `src/content/generated/{manifest,ships-npc}.json`, `src/content/schemas/ship-npc.ts`, `tests/content/ships-npc.test.ts`, `tests/golden/content/ships-npc.json`, `tools/oolite-ingest/convert/npc-ships{,.test}.ts` in one commit.

**Read site** (npc-ships.ts:933):
```ts
      hasScoop: fuzzyExtra(key, entry.extras, "has_scoop", DEFAULT_HAS_SCOOP),
```
with the default constant and its Oolite cite (npc-ships.ts:265 `export const DEFAULT_HAS_SCOOP = 0;`, 267-268 for `has_fuel_injection`).

**Caveat:** `fuzzyExtra` (486-511) throws on a number above 1, so the authored counts 3 and 5 of `has_escape_pod` need their own extractor that keeps both readings (probability at setup, `ShipEntity.m:340`; unsigned count at launch, `:10821`), e.g. two compiled fields.

**Schema** (ship-npc.ts:233 `hasScoop: z.number().min(0).max(1),`); the refusal comments to rewrite are ship-npc.ts:273-276 and npc-ships.ts:384-387 (D-12: "compiled, no ordinary-play consumer until Phase 30/32").

**Roster** (npc-ships.ts:72-115 `NPC_SHIP_KEYS`, code-unit sorted): add `cobra3-player` and `escape-capsule`. The roster test in `npc-ships.test.ts` derives the set from roles, and the forbidden-role test at npc-ships.test.ts:400-420 lists `"escape-capsule"`; both must be revised with D-12, not deleted. Also `tools/ai-harness/ai-record.ts:498` and `tests/acceptance/thresholds-traffic.test.ts:456` name the capsule; `tests/measure/oolite-comparison-thresholds.ts:180` is frozen and must need no change.

**GLB mapping** (glb.ts:131-170): `"cobra3.glb": ["cobra3-player"]` already exists for the player. `npcGlbFile` names an NPC GLB after its key, so the planner must decide whether the NPC `cobra3-player` record reuses `cobra3.glb` (already in the first load) or emits a new file. Add `"escape-capsule.glb": ["escape-capsule"]` and its `MODEL_SOURCE_FILES` row (`oolite_escape_capsule.dat`).

**Explosions** (explosions.ts:37-48): `EXPLOSION_KEYS = ["oolite-default-ship-explosion"]` with a doc saying the wreckage entry is not compiled because nothing draws it. Add `"oolite-wreckage-explosion"` and rewrite that doc; check whether its texture must be vendored.

### Vendoring (`scripts/vendor-oolite.sh`, CHECKSUMS, ASSETS.md, NOTICE)

**Precedent** `78ba476d` feat(21-02): adds `.dat` and PNG paths to the `FILES` list (vendor-oolite.sh:120-140 shows the Models block), commits the bytes under `third_party/oolite/{Models,Textures}`, and lets the script write the CHECKSUMS lines and the ASSETS.md hash cells ("ASSETS.md rows and CHECKSUMS lines written by the script ... none changed"). Local mode (vendor-oolite.sh:17-33): `sh scripts/vendor-oolite.sh --export-pin /home/opencode/git/oolite <out>`, then `docker compose run --rm -v <out>:/oolite-pin:ro -e OOLITE_LOCAL=/oolite-pin/Resources -e OOLITE_PINNED_SHA256=/oolite-pin/pinned.sha256 assets sh scripts/vendor-oolite.sh`, then prettier on ASSETS.md. ASSETS.md row shape: ASSETS.md:89 (vendored-input) and :247 (generated-asset GLB). NOTICE: the station-model paragraph at NOTICE:78-80 is the shape for the capsule GLB.

### Outfitting sets and save allow-list

**Precedent** `a4606c37` feat(24-05): `src/sim/player/outfitting.ts`, `src/persistence/save.ts` (comment count), `tests/guards/damageable-equipment.test.ts` (header gains a sentence on why), `tests/guards/damaged-equipment-in-use.test.ts`, `tests/persistence/save-v6.test.ts`, `tests/sim/player/{damage,outfitting}.test.ts`, `tests/app/session/step-options.test.ts`, `tests/ui/station-outfitting.test.ts`, `CHANGELOG.md`.

Sets (outfitting.ts:84-128): `VISIBLE_EQUIPMENT_KEYS` (stays unchanged, D-10), `SINGLE_INSTANCE_KEYS` (104-111), `DAMAGEABLE_EQUIPMENT_KEYS` (122-128, `Object.freeze([...] as const)`). Insert in `equipment.plist` order.

**Caveat for the planner:** `equipmentAllowLists` (save.ts:359-377) builds the saved `equipment` allow-list from `VISIBLE_EQUIPMENT_KEYS` filtered by `FORBIDDEN_EQUIPMENT` (save.ts:340-347). With the new keys outside the visible set, a save holding `EQ_ESCAPE_POD` is still corrupt unless that function also takes the single-instance set (or a new constant). The damageable list (save.ts:373-375) follows `DAMAGEABLE_EQUIPMENT_KEYS` automatically. Tests that assert `EQ_ESCAPE_POD` is `notOffered` (`tests/sim/player/outfitting.test.ts:142, 1061`) must stay true. The guard compares against compiled `damageProbability` (damageable-equipment.test.ts:35-43), so check both keys' compiled values in `src/content/generated/equipment.json`.

### `ATMOSPHERE_DEPTH` move

Current (render/bodies/atmosphere.ts:30-36):
```ts
/**
 * How far the shell sits above the surface, in metres.
 * Oolite's `ATMOSPHERE_DEPTH` (`OOStellarBody.h:48`); its shader atmosphere is
 * always `collision_radius + ATMOSPHERE_DEPTH` (`OOPlanetEntity.m:155`).
 */
export const ATMOSPHERE_DEPTH = 500;
```
Importers: `src/render/bodies/sun-glare.ts:38` (and `MESOSPHERE_DEPTH = 10 * ATMOSPHERE_DEPTH` at :100), `tests/render/planet-quality.test.ts:20`, `tests/render/oolite-output.test.ts:34`. Precedent of a sim constant used by the renderer: `src/sim/combat/constants.ts:112-113` `export const LASER_SHOT_DURATION = 0.09;` imported at `src/render/bodies/laser-shots.ts:71` as `import { LASER_SHOT_DURATION } from "../../sim/combat/constants.js";`. Either re-export from atmosphere.ts or update the two test imports. Put the 5,000 m friction height (`kMesosphere`) beside it in the sim module.

### `tests/e2e/budget.spec.ts`

Analog assertion (budget.spec.ts:512-534, the other-station block): build the asset path set, a vacuity guard (`toHaveLength`), then `expect(requested.filter((path) => paths.has(path)), "...").toEqual([])`. Also note budget.spec.ts:464-467 pins `npc.glbs` to `npcRecords().length` and 476-479 asserts no NPC asset on a traffic-off cold start; adding two NPC records changes those counts automatically, and a `cobra3-player` NPC record mapped to `cobra3.glb` would collide with the live-log check at 472-475 (`/models/cobra3.glb` is requested). Ceiling: `FIRST_LOAD_BYTES_CEILING` (9,437,184); headroom figures in `docs/PERFORMANCE.md:352` (traffic-off 537,879 bytes, traffic-on 506,547 bytes below). Background prefetch: `src/app/npc-models.ts:37-64, 94, 164` (`prefetch(keys)`, `NPC_PREFETCH_CONCURRENCY = 2`). Browser specs need the `playwright-best-practices` skill named in the task and the 60 % timeout rule.

## Shared Patterns

### Pristine-omit hashing
**Source:** serialize.ts:204-232 (entities), flight/state.ts:202-207 (flight). **Apply to:** every new field. Append only, never edit an existing segment or line.

### Unchanged pins (D-02: any move is a defect, not a re-pin)
`tests/golden/world/{flight-hash-pins,inert-lave-epoch1,inert-lave-epochs-1-20,inert-records-nine,population-census}.json`, the twin in `tests/app/session/tick-parity.test.ts` and `tests/e2e/combat.spec.ts`, combat/debris goldens, and the cadence test `src/sim/cadence.test.ts:53` ("hashes identically at 30, 60, 120 and 144 Hz when driven by step count").

### Recorded revision instead of deletion (D-12)
FIDELITY rows: E-195 table row FIDELITY.md:239 and evidence 3443-3449 (`ShipEntity.m:340-341`); E-196 row 262 and evidence 3863; E-320 evidence 5579 block at 3450; E-368 at 5598; the capsule-scan cut at 348. Rewrite to "compiled, no ordinary-play consumer until Phase 30/32" in the compile commit. `tests/guards/ai-reachability.test.ts:36, 1059` keeps `shipLaunchedEscapePod` as a producer-less event; no new producer in Phase 27.

### Exhaustive unions
view-impl.ts:1116-1119 `default: { const _exhaustive: never = key; return _exhaustive; }`. Apply to every widened literal union.

## Acceptance baseline (D-04)

`.planning/milestones/v2.4-phases/26.1-post-audit-fixes/26.1-16-SUMMARY.md` lines 82-84 record only pass counts, not per-seed results:
- "20-seed acceptance | ... | c1fe4d92 | 94 s | 1 file, 21 tests passed"
- "traffic acceptance | ... | c1fe4d92 | 2086 s | 1 file, 21 tests passed (every `TRAFFIC-SEED` line with zero violations)"
- "collisions acceptance | ... | c1fe4d92 | 97 s | 1 file, 21 tests passed"

So it is not a comparable per-seed baseline. The first plan must rerun all three at the starting commit and record the per-seed output (the traffic run prints `TRAFFIC-SEED` lines; capture the equivalent per-seed lines of the other two runs).

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| Seam pin tests for `HitRecord.kind` / `PlayerDeathCause` / `docked.via` widening | test | - | No earlier seam was pinned before its producer; write a type-level plus exhaustive-switch test fresh |
| Per-ship fuel accumulator off `InjectorState` | model | - | No earlier field was moved between records under a byte-identical hash; the v5-hash strip test is the proof tool |

## Metadata

**Analog search scope:** `src/sim/{world,flight,combat,npc,player}`, `src/sim/rng.ts`, `src/sim/events.ts`, `src/render/bodies`, `src/persistence/save.ts`, `src/app/npc-models.ts`, `tools/oolite-ingest/convert`, `scripts/vendor-oolite.sh`, `tests/{sim/world,guards,e2e,golden}`, git history of `snapshot.ts`, `outfitting.ts`, `npc-ships.ts`, `vendor-oolite.sh`.
**Files scanned:** about 40
**Pattern extraction date:** 2026-12-13
