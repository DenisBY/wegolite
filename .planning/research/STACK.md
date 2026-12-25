# Stack Research

**Domain:** Browser port of Oolite, milestone v2.6 "Missiles and ECM": content pipeline, assets and tooling for missiles, ECM, player injectors, targeting equipment and exhaust plumes
**Milestone type:** Subsequent. The v1.0 to v2.5 stack is validated and is not re-researched.
**Researched:** 2026-12-23
**Confidence:** HIGH unless a line says otherwise.

Oolite cites are relative to `/home/opencode/git/oolite` (HEAD is the pin `7437f22a543c442830774dea0f2cad4e59c04cbb`, clean tree). Its `Resources/Config` is identical to `third_party/oolite/Config`, so checkout line numbers are vendored line numbers. Wegolite cites are relative to the repository root. A bare `:NNNN` in a data table is a line of `Resources/Config/shipdata.plist` or, in the equipment table, of `equipment.plist`. Claims are **read** in the cited source unless marked **inferred** or **measure** (needs a run in the headless reference). No build or test was run for this research.

## Verdict

**Add no npm package, change no pinned version, Docker image or Compose service.** Checked against `package.json` (version 0.11.0): the runtime dependencies are `three` 0.187.0 and `zod` 4.6.7 only. The existing ingest code already parses `.dat` models, writes GLB, encodes WebP, bakes emission maps and computes mass, radius and octree hulls. The plume is one additive `InstancedBufferGeometry` with a `ShaderMaterial`, a pattern already used in `src/render/bodies/collapse.ts:332-370` and `src/render/bodies/flashers.ts:335-378`. Missile flight, the blast and the ECM pulse are plain simulation code.

| Capability | New vendored input | Content build change |
|---|---|---|
| Missile entity and models | 2 models, 2 textures | missile records, 2 GLBs, 2 hulls |
| Exhaust plumes | 1 texture | `exhaust` lists on NPC and missile records |
| NPC missiles and ECM | none | `hasEcm`, launch position; station `hasEcm` |
| Player equipment (all seven keys) | none | none: all are in `equipment.json` |
| HUD, keys, messages | none | none: hand-ported constants with plist cites |

## Findings the roadmap must absorb first

1. **Five files are missing from `third_party/oolite`, all CC BY-NC-SA 3.0.** Nothing else needs vendoring.
2. **All seven equipment rows are already compiled.** Selling them is app work: F3 lists, the save allow-list and typed pylons.
3. **No stock ship in the roster carries hardened missiles by data.** Each missile has a 10 % chance to be hardened at spawn (inferred, see "Missile role resolution"). The populator then removes some.
4. **Police never get hardened missiles from the populator.** It calls `_setMissiles(ship, 1)` for police at tech level 14 and above, but the function does nothing without `autoWeapons` (`Resources/Scripts/oolite-populator.js:2301-2303`), and the three Vipers compile `autoWeapons` 0. Port the calls as no-ops; do not "fix" them.
5. **Stock Oolite says nothing when an NPC fires or notices a missile.** `oolite_incomingMissile` and `oolite_firedMissile` are sent (`Resources/Scripts/oolite-priorityai.js:5273, 5540, 5909`) but have no text in `_setCommunications` (`:6681-6716`). `COMMS_ROOT_KEYS` stays unchanged.
6. **A proximity detonation draws two effects.** `dealEnergyDamage` adds an `oolite-default-ship-explosion` cloud of size `range * 3` (`src/Core/Entities/ShipEntity.m`, end of the method that starts at :7599), then `explode()` runs (`oolite-priorityai.js:5768-5769`) and adds the three builtins of `explosion_type`. The plist comment "not for detonation mode" (`:2686`) does not match the code path (inferred). The cloud setting is already compiled; the builtins are not drawn as such in Wegolite.
7. **The headless reference has no missile, ECM, injector or exhaust probe.** Each measurement below needs a new one.

## Assets to vendor

All are under `Resources/`, author "Oolite contributors", licence CC BY-NC-SA 3.0. The working-tree blobs equal those at the pin (checked).

| Path | Bytes | Content | sha256 |
|---|---|---|---|
| `Models/oolite_missile.dat` | 25,714 | 219 vertices, 190 faces, one material `Hull`, normals | `7fc15d62e4f7fc2e90eb78e46768d9fffe8bb1c7e020732123ed8066061644c0` |
| `Models/oolite_missile_hardhead.dat` | 49,639 | 491 vertices, 358 faces, one material, normals | `e0a492a6ed37143d573963bc3cb3ba4ce7ec92e7e8d39bb2f4ea3abe340f953e` |
| `Textures/oolite_missile_diffuse.png` | 217,103 | 512x256 RGBA; alpha is the emission map | `7af4425374192e193bebebe9e66af9721c831c9d096e59923349497cc7e1ee8b` |
| `Textures/oolite_missile_hardhead_diffuse.png` | 536,896 | 512x512 RGBA; alpha is the emission map | `717c00a7dc7565ec80f45b4cfb7f13973dcc1c2329e3b1b8de9091df9207ac02` |
| `Textures/oolite-exhaust-blur.png` | 187,832 | 512x512 8-bit greyscale, no alpha | `4cf6edd5d8d69b98a0889c939d3527c69f3b84a55836a3d39eb79bafb0162774` |

- The hashes are for checking the result. The vendor script writes them; never type one by hand.
- The missiles have no normal or specular map. `missile.dat` and `missile.png` are legacy files with no stock reference found: do not vendor them.
- Measured spans for `MODEL_BOUNDS` (confirm the exact floats against the parser): `oolite_missile.dat` x 3.18038, y 2.9166, z 20.8948; `oolite_missile_hardhead.dat` x 4.2744, y 4.2744, z 18.73431.
- The exhaust texture is loaded as an alpha mask with repeat wrapping on S and T, plus mipmaps (`src/Core/Entities/OOExhaustPlumeEntity.m:650`). The greyscale value is the alpha.

**Route** (header of `scripts/vendor-oolite.sh`):

1. Add the `ASSETS.md` rows first; the script refuses a vendored path without a row.
2. Append the five paths to `FILES`.
3. On the host: `sh scripts/vendor-oolite.sh --export-pin /home/opencode/git/oolite <out-dir>`.
4. `docker compose run --rm -v <out-dir>:/oolite-pin:ro -e OOLITE_LOCAL=/oolite-pin/Resources -e OOLITE_PINNED_SHA256=/oolite-pin/pinned.sha256 assets sh scripts/vendor-oolite.sh`. It rewrites `CHECKSUMS.sha256` (220 lines today), `pin.json` and the SHA cells.
5. `docker compose run --rm lint npx prettier --write ASSETS.md`.

**Provenance.** Generated files (2 GLBs, 2 WebP diffuse maps, 2 `_emissive.png` maps, the copied exhaust texture) need `generated-asset` rows in `ASSETS.md`. `NOTICE` needs one paragraph modelled on the escape capsule's (from `NOTICE:97`), and the exhaust texture named beside the byte-identical particle textures (`NOTICE:72-81`). `tests/compliance-assets.test.ts` holds the file walk, `ASSETS.md` and `CHECKSUMS.sha256` equal.

**Precedent, in two commits:** `a47862bc` vendored the capsule with no generated diff, `7735b114` compiled it (48 files), and `03f2a47b` vendored particle textures.

## Missile records

Both keys are already in the full `src/content/generated/ships.json` with `modelVendored: false`; the client does not load that file.

| Field | `missile` (:4445, template :2680-2721) | `ecm-proof-missile` (:4410, template :2054-2084) |
|---|---|---|
| Name | "Missile" (:2707) | "ECM Hardened Missile" (:2073) |
| Roles | `missile EQ_MISSILE` (:2708) | `missile EQ_HARDENED_MISSILE` (:2083) |
| Model | :2706 | :2072 |
| Exhaust | `0.0 0.32581 -9.87154 2.0 2.0 1.5` (:2685) | `0.0 0.0 -8.36243 2.0 2.0 1.5` (:2057) |
| Shininess; emission tint | 60 (:2696); 1.0, 0.1, 0.0 (:2698) | 65 (:2067); 0.2, 0.8, 1.0 (:2069) |
| Gloss; specular colour | 0.62 (:2694); 0.25 x3 (:2695) | 0.62 (:2065); 0.25 x3 (:2066) |
| `oolite_missile_ecmResponse` | absent: explodes | `_ecmProofMissileResponse` (:2079) |

Values from the `missile` template that the hardened one inherits (`like_ship`, :2056):

| Key | Value | Line |
|---|---|---|
| `max_energy`; `energy_recharge_rate` | 5; 0 | :2701; :2684 |
| `max_flight_pitch`; `max_flight_roll` | 8; 10 | :2702; :2703 |
| `max_flight_speed`; `thrust` | 750; 250 | :2704; :2718 |
| `weapon_energy` | 4500 | :2720 |
| `scan_class`; `cargo_type` | `CLASS_MISSILE`; `CARGO_NOT_CARGO` | :2709; :2683 |
| `missiles`; `unpiloted`; `forward_weapon_type` | 0; yes; `WEAPON_NONE` | :2705; :2719; :2687 |
| `explosion_type` | builtin slowcloud, fastspark, flash | :2686 |

`script_info`, same numbers in both records:

| Key | Value | Lines (standard; hardened) | Read at (`oolite-priorityai.js`) |
|---|---|---|---|
| `oolite_missile_blastPower` | 180 | :2712; :2076 | :5756-5758 |
| `oolite_missile_blastRadius` | 32.5 | :2713; :2077 | :5760-5762 |
| `oolite_missile_blastShaping` | 0.1 | :2714; :2078 | :5764-5766 |
| `oolite_missile_proximity` | 25 | :2715; :2080 | :3738, :3762 |
| `oolite_missile_range` | 30000 | :2716; :2081 | :2690 |

- Compile the authored blast values. The script's fallbacks differ (170 / 32.5 / 0.25, just above the reads).
- Compile `ecmResponse` as an enum (`explode` or `hardened`), never as a function name. The hardened rule per pulse (`Resources/AIs/oolite-missileAI.js:87-105`): 90 % unaffected; otherwise half detonate and half explode.
- `oolite_missile_detonation` is an OXP hook that no stock record authors. Refuse it if authored; do not support it.

**Recommendation (inferred): a separate catalogue, not `NPC_SHIP_KEYS`.** Add `convert/missiles.ts`, `schemas/ship-missile.ts` and `src/content/generated/ships-missiles.json`, like the debris records. `NPC_SHIP_KEYS` is the traffic roster, pinned at 31 (`tools/oolite-ingest/convert/npc-ships.test.ts:283`) and feeding the draw-call specs and the populator oracle. Counterpoint: `escape-capsule` did join that list, so the ARCHITECTURE decision on the entity kind has the last word.

## Files to change in the content build

| File | Change |
|---|---|
| `tools/oolite-ingest/convert/dat.ts` | two `MODEL_BOUNDS` entries |
| `tools/oolite-ingest/convert/glb.ts` | `EMITTED_ENTRIES`, `MODEL_SOURCE_FILES`, a missile GLB list; `emission_modulate_color` is supported already (:1299-1317) |
| `tools/oolite-ingest/convert/textures.ts` | two diffuse maps in `VENDORED_TEXTURES`; a new list such as `EXHAUST_TEXTURES` for the byte copy |
| `tools/oolite-ingest/convert/npc-ships.ts` and `src/content/schemas/ship-npc.ts` | `hasEcm`, `missileLaunchPosition`, `exhausts`; refuse `missile_role` and `missile_load_time` if authored |
| `tools/oolite-ingest/convert/ship-hulls.ts` | missile hulls, if missiles are hit by lasers through octrees |
| `tools/oolite-ingest/generate.ts` | mass and radius key lists, new emitters |
| `src/app/npc-models.ts` | `trafficModelGlb` must find the missile models |
| `src/content/generated/`, `tests/golden/content/` | regenerated in the same commit; `docker compose run --rm assets npm run assets:check` proves no drift |

Do not add the exhaust texture to `PARTICLE_TEXTURES` (`textures.ts:439`). Its name fails `PARTICLE_TEXTURE_PATTERN` (`src/content/schemas/explosion.ts:54`), and `explosions.ts:189` treats that list as the allowed explosion textures.

## NPC keys not compiled yet

`missiles`, `maxMissiles` and `hasFuelInjection` are compiled; the load is repeated here for planning. `has_ecm` is a fuzzy boolean: a probability rolled once per ship at spawn. Use the stateless-fork pattern of `src/sim/world/pod-fit.ts:56`.

| Record(s) | `has_ecm` | missiles / max | `missile_launch_position` |
|---|---|---|---|
| adder | 0.01 (:121) | 1/1 | 0.0 -5.1 19.2374 (:149) |
| anaconda, anaconda-pirate | 0.95 (:295) | 7/7 | 0.0 -11.2 71.0 (:350) |
| asp | 0.85 (:462) | 1/1 | 0.0 -5.9 17.5 (:498) |
| boa, boa-pirate | 0.75 (:720) | 4/4 | 0.0 2.322665 56.223506 (:760) |
| boa-mk2, boa-mk2-pirate | 0.95 (:881) | 5/5 | 0.0 -4.888735 48.6764 (:924) |
| cobra3-alternate | 0.95 (:1365) | 3/4 | 0.0 -15.5 -24.5 (:1338) |
| cobra3-pirate | 0.1 (:1403) | 1/4 | same (:1338) |
| cobra3-player, cobra3-trader | 0.15 (:1305) | 3/4 | same (:1338) |
| cobramk1, cobramk1-alt | absent (0) | 1/1 | 0.0 -6.4 27.3215 (:1548) |
| escape-capsule | absent | 0/0 | 0.0 0.0 4.5 (:2121) |
| ferdelance | yes (:2207) | 2/2 | 0.0 -12.3 40.05 (:2253) |
| gecko | absent | 1/1 | 0.0 -8.08 19.14 (:2323) |
| krait | absent | 0/0 | 0.0 -7.65 33.34 (:2554) |
| mamba, mamba-escort | absent | 0/0 | 0.0 -4.5 21.7 (:2634) |
| moray, morayMED | absent | 2/2 | 0.0 -7.75 0.5 (:2837) |
| python, python-trader | absent | 2/2 | 0.0 -2.2 63.5 (:3065) |
| python-blackdog | 0.75 (:3092) | 2/2 | 0.0 -2.2 63.5 (:3065) |
| shuttle | absent | 0/0 | 0.0 -7.25 15.0 (:3536) |
| sidewinder, sidewinder-escort | absent | 0/0 | 0.0 -8.0 13.17 (:3592) |
| viper, viper-pursuit | yes (:3844) | 1/1 | 0.0 -8.5 -11.0 (:3881) |
| viper-interceptor | yes (:3984) | 3/3 | 0.0 -10.5 -9.0 (:4021) |

- 24 of the 31 records carry missiles; 17 author `has_ecm`.
- **Stations:** `has_ecm = yes` on the Coriolis (:1698), Dodecahedron (:1887) and Icosahedron (:2344), with 0 missiles. The value is present in the `extras` of `ships-client.json`; expose it as a typed station field.
- **Threat assessment:** `src/sim/world/view-impl.ts:728` answers `hasEcm: false` for every NPC, and `src/sim/world/threat.ts:189` scores it. Compiling the key changes NPC odds, so AI goldens will move.
- **Launch position:** when none is authored Oolite uses x 0, y `min.y - 4`, z `max.z + 1` (`ShipEntity.m:10533-10543`). All 31 author a valid one, so make the field required.
- **`missile_role`, `missile_load_time`:** authored only on the Thargoid (:3749, :3750). Keep them out of the data.
- **Load time is a rule, not data.** The default is 0, but `setAccuracy` raises it to 2.0 s once accuracy is at least 0 (`ShipEntity.m:1140-1141`). `missile_launch_time` starts at spawn time plus the load time (`:332`).

### Exhaust values

Each string is `x y z width height length`. Some hold double spaces, so split on whitespace. Compile a list of numeric tuples; at most three plumes per ship.

| Record(s) | Plumes | Line | Record(s) | Plumes | Line |
|---|---|---|---|---|---|
| adder | 1 | :118 | krait | 2 | :2518 |
| anaconda (both) | 3 | :286 | mamba (both) | 2 | :2592 |
| asp | 1 | :458 | moray (both) | 1 | :2793 |
| boa (both) | 1 | :716 | python, python-blackdog | 2 | :3010 |
| boa-mk2 (both) | 2 | :873 | python-trader | 2 | :3186 |
| cobra3 (all four) | 2 | :1297 | shuttle | 2 | :3506 |
| cobramk1 (both) | 2 | :1514 | sidewinder (both) | 1 | :3567 |
| escape-capsule | 3 | :2090 | viper, viper-pursuit | 2 | :3837 |
| ferdelance | 1 | :2203 | viper-interceptor | 3 | :3975 |
| gecko | 1 | :2284 | | | |

- The player's Cobra already has its values in `ships-client.json` (`extras.exhaust`).
- `exhaust_emissive_color` and the `injector_*` keys appear nowhere in stock shipdata. The defaults are colour 0.7, 0.9, 1.0, 0.9 (`ShipEntity.m:430-437`), injector speed factor 7.0 and burn rate 0.25 (`ShipEntity.m:273-274`, `ShipEntity.h:47`). Wegolite already has the injector pair as `INJECTOR_SPEED_FACTOR` and `AFTERBURNER_BURN_RATE` (`src/sim/npc/constants.ts:62, 70`); reuse them for the player.
- A plume follows a 16-frame history of the ship's pose (`OOExhaustPlumeEntity.h:38, 47`), so its shape depends on the frame rate: **measure**. Keep the history in the renderer.
- Batch all plumes into one draw call. The budget is 80 calls (`tests/e2e/helpers/budgets.ts`). Each missile model adds up to one more call per type (inferred).

## Missile role resolution

Source: `ShipEntity.m:642-657` (load loop) and `ShipEntity.m:3356-3480` (`verifiedMissileTypeFromRole:`, `selectMissile`).

1. Each missile draws `chance = randf()`. No roster ship has a `missile_role`, so that branch is skipped.
2. `chance <= 0.8` selects the role `EQ_MISSILE`: the standard missile.
3. `chance > 0.8` selects the role `missile`. In stock data only the two missile records carry it (:2083, :2708), with equal weight.
4. So P(hardened) = 0.2 x 0.5 = **10 % per missile**, for every ship type alike (inferred from the source; **measure**).

The populator then adjusts loads through `_setMissiles(ship, bias)` (`oolite-populator.js:2301-2318`). With chance 0.5^|bias|, it walks the list from the last index and removes each `EQ_MISSILE` when `chance < random`; a positive bias awards a hardened missile instead.

| Call (`oolite-populator.js`) | Bias | Ship |
|---|---|---|
| :1405 | -1 | freighter that may have used some already |
| :1647, :1689 | -1 | returning hunter pack: leader, wingmen |
| :1729 | -1 | independent pirates, more often in safer systems |
| :1838 | -1 | returning pirate freighter leader |
| :1846 | thug - 0.5 | outbound pirate freighter leader, only when thug > 0 |
| :2072, :2097, :2120 | +1 | police at tech level 14 and above: no effect (finding 4) |

- ECM awards are at :1832, :1974 and :2007; injector awards at :1560, :1766, :1972, :2006 and :2040.
- Wegolite records these as cuts in `src/sim/world/population/table.ts:212-222`, `tools/ai-harness/populator-host.ts:361-364` and `tools/ai-harness/ai-reach.ts:483-487, 520-541`. Lifting them changes the oracle fixtures in the same plan.
- **List order matters.** `fireMissile` picks a random entry (`ShipEntity.m:10598-10601`), `noticeECM` looks at entry 0 (`:10714-10720`), and removal compacts the list (`:3338-3352`). Store an ordered, typed list, not two counters.

## Equipment

All rows are compiled. Prices are in tenths of a credit and tech levels are raw plist values (the game shows one more).

| Key | TL | Price | Lines | For all ships | Conditions |
|---|---|---|---|---|---|
| `EQ_MISSILE` | 1 | 300 | :14-15 | yes | needs an empty pylon; never damaged |
| `EQ_ECM` | 2 | 6000 | :36-37 | no | damageable |
| `EQ_MISSILE_REMOVAL` | 1 | 200 | :267-268 | yes | needs a mounted pylon |
| `EQ_HARDENED_MISSILE` | 9 | 3500 | :277-278 | yes | needs an empty pylon; never damaged |
| `EQ_FUEL_INJECTION` | 10 | 6000 | :293-294 | no | damageable |
| `EQ_SCANNER_SHOW_MISSILE_TARGET` | 11 | 4500 | :301-302 | no | damageable |
| `EQ_MULTI_TARGET` | 5 | 3250 | :309-310 | no | damageable |
| `EQ_TARGET_MEMORY` | 8 | 12500 | :335-336 | yes | damageable |

- `Resources/Scripts/oolite-conditions.js` restricts none of them.
- The four rows not for all ships are allowed because the player's Cobra lists them as optional (`shipyard.plist:184, 196, 197, 198`). `shipyard.plist` is vendored; do not compile it for one ship.
- The only `weapon_info` in scope is the hardened missile's launch sound name (:288). Ignore it.
- **Integrated Targeting System** (`EQ_INTEGRATED_TARGETING_SYSTEM`, TL 11, 15000, :344-350): the row is compiled. It needs Target Memory and Scanner Targeting fitted first, so F3 would need a "requires equipment" rule, plus reticles for remembered targets. Defer.

**App lists to change.** `src/sim/player/outfitting.ts`: `VISIBLE_EQUIPMENT_KEYS` (:89), `SINGLE_INSTANCE_KEYS` (:114) and `DAMAGEABLE_EQUIPMENT_KEYS` (:138, kept in plist order). `src/persistence/save.ts:327-360`: the allow-list; `missiles` is a bare count there and must become typed pylons. The missile-removal refund uses one missile price (`outfitting.ts:640-673`), while Oolite sums each pylon's own price (`src/Core/Entities/PlayerEntity.m:9410-9427`).

## Texts, HUD and keys: hand-ported constants

**Messages** (`Resources/Config/descriptions.plist`): target-lost :517, ecm-on :519, ecm-out-of-juice :520, fuel-inject-on :522, fuel-out :523, missile-locked-onto-target :526, missile-armed :528, missile-safe :530 (already used), incoming-missile :531.

**HUD** (`Resources/Config/hud.plist`): missile display :182-190, `MISS` legend after :302, targeting reticle :7-14 (sensitive mode needs `EQ_SCANNER_SHOW_MISSILE_TARGET`). `src/render/hud/draw.ts:1296-1299` draws a placeholder of three filled pylons. It needs the real state, the hardened icon polygon (`descriptions.plist:905-913`) and the colours of `src/Core/HeadUpDisplay.m:2348-2459`: safe green, armed yellow, locked red. Stock has no ECM dial.

**Keys** (`Resources/Config/keyconfig2.plist`):

| Oolite key | Action | Line | In `src/input/actions.ts` |
|---|---|---|---|
| i | fuel injectors, held | :138 | free |
| m | launch missile | :149 | free |
| y | next missile | :152 | `KeyY` is used only in docked contexts (:220, :272) |
| e | ECM | :155 | free |
| T | target incoming missile | :183 | free |
| t | arm missile | :187 | free |
| u | make missile safe, drop target | :190 | `KeyU` is `untarget` (:241): one action does both |
| + and - | next, previous remembered target | :399, :405 | no `NumpadAdd` or minus binding found |

## Test tooling

**What exists.** `tools/oolite-reference/` runs Oolite 1.93.1-255, 14 commits after the pin. Its README records that the missile AI, priority AI and populator scripts have the pin's hashes (`README.md:1416-1457`). It does not record hashes for `oolite-default-ship-script.js` or `shipdata.plist`; check those before the first missile run. The later commits touch key mapping, so check player-control results against the source. Only the `steps/*.steps` files and README sections are committed; probe OXPs stay outside the repository.

**What a probe can use** (`src/Core/Scripting/OOJSShip.m`): `fireMissile()` (:2761), `fireECM()` (:2375), `selectNewMissile`, `missiles`, `missileLoadTime`, `accuracy`, `awardEquipment`, `dealEnergyDamage` (:2228), `fuel`, `exhausts`, and the events `shipFiredMissile`, `shipAttackedWithMissile` and `shipHitByECM`. The steps grammar can hold a key for 0.5 s, so it can press t, m, e and i.

| Suggested probe | Question |
|---|---|
| Missile flight | launch speed, turn, and detonation distance against a still and a moving target |
| Blast | damage by distance and closing speed; which effects a detonation draws (finding 6) |
| Missile type draw | hardened share over many `selectNewMissile` calls; expect 10 % |
| ECM | pulse times and radii; survival of standard and hardened missiles |
| Player injectors | top speed and fuel used per second |
| Plume pictures | low speed, full speed, injectors; effect of the frame rate |
| Lock loss | the cases of the "Target lost." todo |
| NPC launch rate | `considerFiringMissile` scales a random test by the frame time (`ShipEntity.m:10521-10531`); compare Oolite's frame rate with 120 ticks/s |

**In-repository oracles.** `tools/ai-harness` can record the missile branches of the priority AI once the cuts above are lifted. `tests/oracles/population` already has a `missiles` draw kind (`tests/oracles/population/schema.ts:81`). A new test file that reads `OOLITE_SRC` must be listed in `tests/oolite-src-manifest.json`.

**Tripwire.** `tests/guards/npc-missiles-tripwire.test.ts` lists conditions (a) to (f). The first consumer rewrites it together with `D29_MISSILE_TERM` (`src/sim/world/view-impl.ts:247`) and FIDELITY E-194, E-341 and E-373.

## Places where Wegolite would diverge

| Topic | Oolite | Proposal |
|---|---|---|
| Destroyed or detonating missile | builtin slowcloud, fastspark and flash | Draw with the existing explosion or collapse body and record a FIDELITY row, as for the capsule |
| Plume history | 16 rendered frames | Sample by time so the shape does not depend on the display rate; FIDELITY row |
| NPC launch chance | per-frame random test | Convert to a per-tick rate after measuring |
| `ecmResponse`, detonation hook | script function names | An enum; no OXP hook |

## What NOT to add

| Avoid | Why |
|---|---|
| Any npm package (physics, particles, trails) | Existing code and Three.js core cover it |
| `missile.dat`, `missile.png` | Legacy, unreferenced |
| Compiling `hud.plist`, `keyconfig2.plist` or `shipyard.plist` | A few constants for one ship; the convention is a hand port with a cite |
| `EQ_QC_MINE`, `EQ_THARGON`, Thargoid missile data | Out of scope |
| Comms texts for fired or incoming missiles | Stock sends none |
| Launch and ECM sounds | Sound is out of scope |
| A pin change | Nothing in scope needs it |

## Alternatives considered

| Recommended | Alternative | When the alternative is better |
|---|---|---|
| Separate missile catalogue | Two more `NPC_SHIP_KEYS` records | If missiles become ordinary ship entities that need most NPC fields |
| Byte copy of the exhaust texture | A plume shape computed in the shader | Only if the texture costs too much of the first load; it would need a FIDELITY row |
| One instanced draw call for plumes | One mesh per ship | Never at the current draw-call budget |

## Confidence and gaps

| Area | Confidence | Note |
|---|---|---|
| No new library | HIGH | `package.json` read; the patterns exist in the tree |
| Assets, records, NPC keys, equipment | HIGH | plist lines read; hashes compared with the pin |
| Hardened share of 10 % | MEDIUM | derived from source, not run |
| Double effect on detonation | MEDIUM | derived from source, not run |
| Draw-call cost of missiles and plumes | MEDIUM | estimated, not measured |
| Frame-rate dependence of launches and plumes | LOW until measured | probes listed above |

## Sources

- Oolite checkout at the pin: the plists, scripts and Objective-C files cited inline.
- Wegolite tree at `609dc18a`: the files cited inline, plus commits `a47862bc`, `7735b114` and `03f2a47b`.
- No web source and no Context7 lookup was used: the milestone adds no library API.
