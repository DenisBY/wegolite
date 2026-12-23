# Feature Research: v2.6 Missiles and ECM

**Domain:** Faithful browser port of Oolite's missile combat, E.C.M., player fuel injectors and targeting equipment
**Milestone:** v2.6 Missiles and ECM (v2.2-v2.5 already ship lasers, the ident lock, shields and energy, the damage ledger and one kill path, the priority AI, police and bounty, NPC injectors)
**Researched:** 2026-12-23
**Confidence:** HIGH for behaviour cited to a source line (read at pin `7437f22`); MEDIUM for lines marked INFER; LOW for lines marked OPEN. Nothing was run: no test, no headless Oolite measurement.

## How to read this file

- **Paths.** `PE` = `src/Core/Entities/PlayerEntity.m`, `PEC` = `src/Core/Entities/PlayerEntityControls.m`, `SE` = `src/Core/Entities/ShipEntity.m`, `HUD` = `src/Core/HeadUpDisplay.m`, `Univ` = `src/Core/Universe.m`, `ECMB` = `src/Core/Entities/OOECMBlastEntity.m`, `Plume` = `src/Core/Entities/OOExhaustPlumeEntity.m`, `prio` = `Resources/Scripts/oolite-priorityai.js`, `pop` = `Resources/Scripts/oolite-populator.js`, `mAI` = `Resources/AIs/oolite-missileAI.js`, `ship` / `equip` / `desc` = `Resources/Config/shipdata.plist` / `equipment.plist` / `descriptions.plist`. All in the Oolite checkout. Paths starting with `src/sim`, `src/render`, `src/app`, `src/input` or `tests` are Wegolite's.
- **Marks.** No mark = READ (HIGH). **INFER** = follows from lines read, not observed (MEDIUM). **OPEN** = not established (LOW). **MEASURE** = depends on frame order or frame step; check in `tools/oolite-reference/`.
- **Messages** are given as "text" (`key`, seconds on screen).
- **Complexity:** LOW (data plus a few lines), MEDIUM (a subsystem with several rules), HIGH (new entity kind, AI, or snapshot or save change).
- Scanner range is 25,600 m throughout. Wegolite runs 120 ticks/s.

## 0. Findings that shape the requirements

1. **NPCs launch missiles only when they are damaged.** The launch test compares the load with `16 x (energy/maxEnergy)^4` (`SE:10521-10532`). An undamaged ship never launches, in any system. Missiles therefore come to a player who fights, or whose attackers are being hurt by others; a passive trader rarely sees one.
2. **One missile never kills a Cobra Mk III with full shields and energy.** It costs one whole shield plus 52-152 energy and may break equipment. A second hit on the same side can kill (section 5).
3. **The blast is indiscriminate.** It hurts every ship in reach: the launcher, stations, pods, buoys, other missiles (`SE:7599-7658`). A blast that splashes the main station makes the launcher an offender (section 4).
4. **E.C.M. costs 50 energy and does not follow the ship.** Four pulses of growing radius from the firing point over 2 s (`ECMB:33-100`). It also destroys the firer's own standard missiles.
5. **Fuel injectors work under mass lock** and outrun a missile: 2,450 against 750 m/s (section 6).
6. **Core Oolite has no missile comms text.** NPC AI asks for `oolite_firedMissile` and `oolite_incomingMissile`, and neither has a text (`prio:6679-6717`). The player's only warning is "Incoming missile.".
7. **Conflict with shipped Wegolite.** Oolite draws the target brackets only with the Scanner Targeting Enhancement (`Resources/Config/hud.plist:7-13`). Wegolite already draws a frame around the locked ship for free (`.planning/PROJECT.md:323`), so today the item would add only range, legal status and a direction cue. Owner question.

## 1. Player: arming, locking, firing

States: SAFE, ARMED, TARGET_LOCKED. Ident and missiles share one primary target.

| Key | Effect | Messages | Silent refusals |
|---|---|---|---|
| **t** (`PEC:1391-1400, 4775-4811`) | Ident off. If already armed or locked, the target is dropped first. Then ARMED; or LOCKED at once if a ship is already the primary target (for example an ident lock) | "[name] armed." (`missile-armed`, 2 s) or "Missile locked onto [target]." (`missile-locked-onto-target`, 4.5 s) | Active pylon empty. With weapons offline it acts as ident |
| **r** (`PEC:4758-4773`) | All missiles safe, ident on. A missile lock is kept as the ident lock. Pressed with ident on, it drops the lock | "Ident system active." (`ident-on`, 2 s) or "Ident system locked onto [target]." (4.5 s) | none |
| **u** (`PEC:1402-1422`) | Drops the target, all missiles safe, ident off | "Missiles on safety." (`missile-safe`, 2 s), printed even if already safe; or "Ident system deactivated." (`ident-off`, 2 s) if ident was on or weapons are offline | none |
| **y** (`PEC:1222-1231`, `PE:5049-5100`) | Next filled pylon. If not SAFE, the new missile inherits the target | None of its own; the lock message if it locks | Ident on; weapons offline |
| **m** (`PEC:1211-1220`, `PE:5230-5280`) | Launches the active missile, one per press. The pylon empties, pylons close up, the next missile is selected with the target inherited (`SE:10386-10417`, `PE:5033`) | none | See the list below |
| **T** (`PEC:1381-1389`, `PlayerEntityLegacyScriptEngine.m:2571-2580`) | Targets the nearest missile hostile to the player; ident goes on | "Ident system locked onto [target]." | No such missile |

**Launch refusals.** All are silent: no text exists for any of them.

- Pylon empty, weapons offline, or not LOCKED (`PE:5230-5280`).
- No target, or a target of CLASS_NO_DRAW; target cloaked; target jamming; target beyond 25,600 m; launch before `missile_launch_time` (`SE:10563-10691`).
- **The player has no reload delay.** The default `missile_load_time` is 0 (`SE:331`); the 2 s minimum comes only from `setAccuracy` (`SE:1140-1142`), which runs in the NPC-only set-up (`SE:500, 665-676`). The player's set-up calls only the shared part (`PE:2050-2055`). Four presses give four missiles. INFER.

**Lock rules**

- With missiles armed (or ident on) and no target, whatever ship is under the crosshairs is locked automatically each frame (`PE:3742`). Pick range is 25,500 m, 100 m short of the drop range, by collision radius, and it follows the current view (`Univ:5649-5712`).
- Missiles lock ships, which includes stations, buoys and pods, but never wormholes (`PE:10794-10845`).
- A target becomes invalid when it is beyond 25,600 m, cloaked, jamming, entering witchspace, in a hold or docked (`PE:3595-3628`).
- Every pylon's target is checked each frame. An invalid one prints "Target lost." (`target-lost`, 3 s); the active missile drops to ARMED (`PE:3719-3735`).
- Missiles go safe on docking (`PE:6279`), on a witchspace jump (`PE:6498`), on buying a missile (`PE:9307`) and on removing missiles (`PE:9412`). Launching from a station turns ident off (`PE:6478`).
- After **T** the active missile has no target of its own, so the state falls from LOCKED to ARMED on the next update (`PE:3733-3735`). MEASURE if ported literally.
- Upstream quirk: a press of **m** without a lock leaves `launchingMissile` set (`PE:5246, 5257`), so a later **y** with Multi-Targeting inherits the target. Recommend not porting it (upstream bug, needs a FIDELITY row).

**Weapons-offline toggle** (`_`, `keyconfig2.plist:145`; `PE:5440-5445`): taking weapons offline makes all missiles safe. Wegolite has no such toggle; `src/sim/world/view-impl.ts:879` only cites it. Recommend treating weapons as always online.

**Wegolite keys.** T, Y, U, M, E, I, plus and minus. `KeyU` and `KeyR` exist (`src/input/actions.ts:240-241`). `KeyY` is bound only to station and save-screen confirm (`:220, :272`). T, M, E, I, Minus and Equal are unbound in the defaults I listed.

**Purchase** (`equip`)

| Item | Tech level | Price | Lines | Note |
|---|---|---|---|---|
| Missile `EQ_MISSILE` | 1 | 30 Cr | :13-25 | Already sold |
| ECM Hardened Missile `EQ_HARDENED_MISSILE` | 9 | 350 Cr | :276-291 | Needs an empty pylon |
| E.C.M. `EQ_ECM` | 2 | 600 Cr | :35-42 | Can be damaged |
| Fuel Injectors `EQ_FUEL_INJECTION` | 10 | 600 Cr | :292-299 | |
| Scanner Targeting Enhancement `EQ_SCANNER_SHOW_MISSILE_TARGET` | 11 | 450 Cr | :300-307 | |
| Multi-Targeting System `EQ_MULTI_TARGET` | 5 | 325 Cr | :308-315 | |
| Target System Memory Expansion `EQ_TARGET_MEMORY` | 8 | 1,250 Cr | :334-342 | |

Missiles cannot be damaged on the pylon. Removing missiles refunds the sum of each missile's own price (`PE:9410-9428`); Wegolite refunds count x standard price (`src/sim/player/outfitting.ts:673-681`), so each pylon needs a type.

## 2. HUD

- **Pylon icons** (`HUD:2417-2484`, `hud.plist:182-190`): legend "MISS", 12 x 12 icons, spacing 16, at x -228, y 16.
  - Selected pylon: yellow outline; filled green (safe), yellow (armed) or red (locked) (`HUD:2348-2386`).
  - Other filled pylons: green, or red if that missile holds its own target (`HUD:2387-2392`).
  - Empty pylon: dark gray outline (`HUD:2401-2415`).
  - Icon shapes: hardened `desc:905-912`, standard `desc:914-923`.
- **Ident on:** the icons are replaced by a coloured box with the target name, "No target" or "Unknown Target" (`HUD:2459-2483, 518`; `desc:2000`).
- **Target brackets**, only with the Scanner Targeting Enhancement (`HUD:3233-3425`): four green corners; the target name; "%0.3f km (legal status)", with range measured to the target's collision sphere. A direction cue appears around the crosshairs, hidden within 6 degrees of the view axis and full beyond 10 (`HUD:2600-2680`).
- **Scanner:** a missile blip uses the missile colour, not the hostile colour (`SE:5663-5664`).
- **Wegolite today:** a hard-coded placeholder, "3 of 4, first selected" (`src/render/hud/draw.ts:1296-1299`), with the standard icon only (`:1121-1165`).

## 3. The missile in flight

Data: `ship:2680-2721`; the hardened missile has the same numbers (`ship:2054-2084`).

| Property | Value | Source |
|---|---|---|
| Launch | Own speed 150 m/s plus launcher speed + 250 m/s as drift; Cobra launch point (0, -15.5, -24.5) | `SE:10534-10691`, `ship:1338` |
| Speed | 750 m/s; thrust 250 x factor 5 = 1,250 m/s2, so full speed in about 0.5 s | `ship:2680-2721`, `ShipEntity.h:46` |
| Turn | Pitch 8, roll 10 | `ship:2680-2721` |
| Energy | 5; any laser hit kills it, with no blast | `ship:2680-2721` |
| Accuracy | Random; half of all missiles have 0 and never lead the target | `SE:665-676, 9356-9440` |
| Range | Self-destructs after 30,000 m travelled, checked every 5 s, so life is about 40-45 s (INFER) | `prio:2687-2695`, `mAI:31-84` |
| Target behind at launch | Flies up for 2 s first | `mAI:31-84` |
| Fuse | No collisions for 0.25 s | `SE:1858-1876` |
| Detonation | Gap between collision spheres below 25 m | `SE:3817-3826` |

**Blast** (`SE:7599-7658`; 180, 32.5, 0.1 from `ship`)

- Damage = 180 + 0.1 x (relative speed x cosine of the angle to the victim), with the speed term capped at 1,000 m/s. Range 180-280 for the real target; it can fall below 180 for ships the missile is leaving.
- Full damage within 32.5 m of the hull sphere, then divided by (distance/32.5)^2. Reach is 32.5 x sqrt(180) = 436 m, plus the victim's radius (`Univ:5862-5868`).
- Hurts every ship in reach except the missile itself (`Univ:5872-5908`). At 436 m the damage is about 1, enough to kill a pod.
- Credited to the launcher.

**How a missile ends**

| Cause | Blast? | Source |
|---|---|---|
| Reaches the target | Yes | `prio:5733-5770` |
| Target destroyed, docked, jumped, or beyond 32,000 m | No, it just explodes | `prio:3787, 5727`; `SE:8696-8716` |
| Range spent | No | `mAI:31-84` |
| Shot down | No | energy 5 |
| ECM on a standard missile | No | `prio:5669-5715` |
| ECM on a hardened missile | 10 % per pulse, and half of those do blast | `mAI:88-105` |
| Flies into something | Normal collision damage; missiles never avoid | `SE:5904, 11020-11156` |

**Mass lock.** Missiles are a mass-locking class for the player (`PE:3053-3061`), the player's own included (INFER).

## 4. Law, bounty, kills

- Launching is not an offence. If the target calls for help, police in range mark the attacker, bounty |= 8 (`prio:5048-5054`).
- Blast damage to a clean ship, station, buoy or police ship counts as an attack in police sight, bounty |= 7 (`SE:12279-12304`, `prio:5123-5176`).
- Any splash on the main station: offender 64, or 96 if already at 64, and police launch (`StationEntity.m:1127-1143`). The main station cannot be destroyed.
- Killing police: 64 (`PE:6066-6069`).
- A blast kill pays the full bounty and counts as a kill for the launcher (`SE:7639, 11560-11562`).
- Each missile the player shoots down counts as a kill with bounty 0 (`PE:6042-6095`, `SE:1527`; INFER). The player's own missile gives nothing (`SE:11454-11465`). Missiles destroyed by ECM credit nobody.
- A kill by the missile body ramming credits the missile, not the launcher (`SE:11666-11669`; INFER: no bounty).

## 5. E.C.M. and survival

**The pulse** (`ECMB:33-100`): at 0.5, 1.0, 1.5 and 2.0 s, radii 6,400 / 12,800 / 19,200 / 25,600 m around the point where it was fired. It stops if the firer dies. Everything in the radius hears it.

**Player** (`PEC:1424-1433`; `PE:2539-2552, 5393-5402`)

- "ECM system activated." (`ecm-on`, 3 s). Drains 20 energy/s for 2.5 s, 50 in all. No minimum energy.
- At 0 energy: "ECM system deactivated (no energy left)." (`ecm-out-of-juice`, 3 s); the pulses continue.
- Blocked while running (2.5 s) or with weapons offline. Holding E fires again when it ends.
- No E.C.M., or a damaged one: the key does nothing and prints nothing.
- Any pulse blurs the player's scanner for 1.25 s (`PE:5370-5391`, `HUD:1188-1190`) and adds a bad-signal screen effect (`PE:2554-2569`).

**Effect:** a standard missile dies on the first pulse that reaches it. A hardened one survives all four pulses with probability 0.9^4 = 65.6 %.

**NPC ships and stations**

- Reaction delay (12 - accuracy)/4 s, so 0.5 to 4.25 s (`prio:416-433`). No energy cost.
- They answer when attacked by a missile (`prio:5250-5291`), or when a friend asks for help against one (`prio:5080, 6094, 6118, 5958`).
- Stations go to red alert, then use E.C.M. or call their group (`prio:5792-5816`).
- A ship with standard missiles that hears an E.C.M. holds its next launch for at least 2 s (`SE:10713-10721`).
- Chance to carry one (`ship`): Adder 1 %, Cobra 15 % (pirate variant 10 %), Boa 75 %, Asp 85 %, Anaconda 95 %, Viper and Interceptor always, all station types always (:121, :295, :462, :720, :1305, :1403, :3844, :3984; stations :1698, :1887, :2344, :3250). Pirate pack leaders are given one (`pop:1832`).

**Can a starting Cobra without E.C.M. survive?** Shields 128 fore and aft (`ShipEntity.h:101`), energy 256, recharge 4/s (`ship:1296, 1333`). The hit lands on one side's shield (`PE:5646-5662`).

- One missile from full: always survived, 104 to 204 energy left, with a chance of damaged equipment or lost cargo per 32 points absorbed by the hull (`PE:5691-5697, 6097-6185`).
- Second hit on the same side before recharge: fatal when its damage reaches the energy left, for example 220 then 220 (164 left).
- Ways out without E.C.M.: shoot it (energy 5), turn the other shield, or inject away.

## 6. Player fuel injectors

(`PEC:1111-1160`, `PE:2760-2799`, `SE:273-287`)

- **Hold** I. Needs working injectors, fuel, and the torus drive off.
- Top speed 7 x 350 = 2,450 m/s; acceleration 1,120 m/s2, so about 2 s from full speed. Throttle keys are ignored while injecting.
- Burns 0.25 fuel units/s: a full 7.0 LY tank lasts 280 s.
- "Fuel injection engaged." (`fuel-inject-on`, 1.5 s) at the start. "Witchdrive fuel exhausted." (`fuel-out`, 1.5 s) while held with no fuel. No injectors, or damaged ones: silent.
- Mass lock does **not** block it. The autopilot switches it off (`PE:3306-3310`), as does docking (`PE:6272`). It works during the hyperspace countdown, since the same controls are polled (`PEC:659-662`; INFER).
- On release, speed falls to 350 m/s at 5,120 m/s2, three times that under mass lock.
- The speed bar clamps at full, red (`PE:4243-4247`, `HUD:1881-1889`).

## 7. Targeting equipment

| Item | Without it | With it | Source |
|---|---|---|---|
| Multi-Targeting | Selecting another missile clears the old one's target | Each missile keeps its own lock. **y** makes that missile's target the primary one; a missile without one is only ARMED. After a launch the target is inherited | `PE:5049-5100` |
| Scanner Targeting | No brackets at all in Oolite | Brackets, name, range, legal status, direction cue | section 2 |
| Target Memory | Plus and minus do nothing | 16 slots filled by every ship lock, oldest overwritten. Plus and minus step through; dead, cloaked or out-of-range entries are skipped. Missiles armed: the active missile locks; otherwise ident locks. Nothing found: no message. No HUD of its own. Cleared on docking | `PE:10794-10909, 6281`; `PEC:1233-1251` |

Damaged items stop working silently. **Integrated Targeting System** (`equip:343-352`, TL 11, 1,500 Cr; needs Target Memory and Scanner Targeting): dim brackets without text on every remembered target (`HUD:2500-2527`). About one more draw pass over the memory list. It was not put to the owner.

## 8. NPC missiles

**Launch rule** (`SE:10521-10532`), tested every frame while in an attack or flee behaviour. The mean rate does not depend on the frame step (INFER); Wegolite needs one draw per tick with its own dt.

| Missiles left | Can launch below this share of max energy |
|---|---|
| 1 | 50 % |
| 2 | 59 % |
| 3 | 66 % |
| 4 | 71 % |
| 5 | 75 % |
| 7 | 81 % |

Example rates (INFER): 3 missiles at 50 % energy, about 0.6 launches/s; 1 missile at 25 %, about 4.7/s, in practice at once.

- **Where it is tested:** the dogfight, broadside, sniper, fly-to-target and fly-from-target attacks and fleeing (`SE:3990, 4323, 4450, 4571, 4707, 4783, 4879`). A fleeing ship launches only at a pursuer that is targeting it; for the player that means the player's own lock.
- **Reload:** 2 s for pilots with accuracy >= 0; none for worse pilots, who can salvo (`SE:1140-1142`). Police always have positive accuracy (`SE:669-671`).
- **Type:** 80 % standard; else random between the two, about 10 % hardened overall (`SE:3433-3487`; INFER).
- **Loads** (`ship`): Anaconda 7, Boa Mk II 5, Boa 4, Cobra Mk III 3 (pirate variant 1), Interceptor 3, Fer-de-Lance, Moray and Python 2, Adder, Asp, Cobra Mk I, Gecko and Viper 1; Krait, Mamba, Sidewinder, Shuttle, Transporter and Worm 0.
- **Populator changes** (`pop:2301-2319`): some arrivals have spent missiles (:1402, :1647, :1689, :1727), some pirate leaders and high-tech police get hardened ones (:1846, :2072, :2097, :2120).
- **Pirate demands** launch nothing. A pirate launches only once hurt.

**Response to an incoming missile** (`prio:5250-5291`): distress call; E.C.M. if fitted; otherwise target and flee the missile (`prio:1621-1627`) and ask the group for help. A launcher with more than one enemy then changes target (`prio:5531-5541`).

**How often will a player meet one?** No measured rate exists (OPEN). What is known: missiles need damaged ships, and pirates are far more common in dangerous systems. In the recorded headless runs the anarchy system Qudira averaged 27.3 pirates against 4.8 in Teanrebi (`tools/oolite-reference/README.md`, repopulation table). Most small pirate fighters carry none, so the usual launchers are Cobras, Morays, Geckos and pack-leader freighters. MEASURE once NPC loads are on.

**Warning to the player:** "Incoming missile." (`incoming-missile`, 4.5 s) once per launch at the player (`PE:5160-5167`), and red alert while such a missile lives (`PE:2944-2951`, `SE:6436`).

## 9. Folded-in visual todos

- **Plumes** (`Plume:104-330`). The todo's description holds. It adds one fact for injectors: above speed factor 1 the red term is fixed at 1.5 (`:149-152`), while green and opacity fall by 8/(8 + s^3). At 7x speed the plume turns from pale blue to dim red-orange and grows with speed (`:163`; INFER). Damaged ships flicker (`:154-159`). Missiles have their own plume (`ship:2680-2721`).
- **"Target lost."** For an ident lock Oolite prints it only from the range check (`PE:2835-2840`); destroyed, docked or jumped targets drop silently. For **missile** locks the per-pylon check prints it (`PE:3719-3730`). Which cases reach that line depends on frame order. MEASURE.
- **LT bar** (`HUD:2229-2260`): green to 0.25, yellow above, red above 0.80, no flash. Confirms the todo.

## Feature Landscape

### Table Stakes (v2.6 is not "Missiles and ECM" without these)

| Feature | Why expected | Complexity | Acceptance test in one line |
|---|---|---|---|
| Arm, lock, select, untarget, fire | Three missiles are on every new Cobra and do nothing | MEDIUM | Each row of the section 1 key table, each message, each silent refusal |
| A type per pylon, in profile and save | Mixed loads, refunds, icons | MEDIUM (save change) | Buy one hardened, refund returns 350 + 30n |
| Missile entity: launch, homing, fuse, ends | The core | HIGH (new kind, snapshot) | Every row of the "how a missile ends" table |
| Shaped blast through the ledger | Kills, bounty, law depend on it | MEDIUM | 180-280 on target; falloff at 65 m is a quarter; the launcher in reach is hurt |
| NPC loads and launch rule | One-sided missiles are not Oolite | HIGH | No launch at full energy; the threshold table |
| NPC and station responses | Handlers are half ported (`src/sim/ai/priority/responses.ts:480-545`) | MEDIUM | Distress, E.C.M. or flight, help request |
| E.C.M. for player, NPCs, stations | The only counter besides shooting | MEDIUM | Four radii; 50 energy; standard dies, hardened 65.6 % |
| Hardened missiles | Gives E.C.M. a counter | LOW after E.C.M. | 10 % per pulse, seeded |
| HUD missile display | State is invisible otherwise | MEDIUM | Colour per state; empty pylon gray |
| Warning and red alert | The player must know | LOW | One message per launch |
| Law and kill credit | Existing systems must stay right | MEDIUM | Section 4, line by line |

### Differentiators (in scope, valued, separable)

| Feature | Value | Complexity | Note |
|---|---|---|---|
| Player fuel injectors | Escape and chase; independent of missiles | MEDIUM | Fuel burn already exists for NPCs |
| T, target incoming missile | Makes shooting missiles practical | LOW | `isTargetableEntity` allows only ships and cargo (`src/sim/combat/ident.ts`) |
| Multi-Targeting | Several targets at once | LOW | After per-pylon state |
| Scanner Targeting | Range and legal status in view | LOW-MEDIUM | Blocked on the free-frame question |
| Target Memory | Quick target switching | LOW | 16-slot ring |
| Plumes with afterburner look | Shows speed and incoming missiles | MEDIUM | Draw-call budget 80 |
| "Target lost.", LT bar | Fidelity fixes | LOW | Same files |
| Scanner blur on E.C.M. | Feedback that a pulse hit | LOW | Cosmetic; keep its randomness out of the simulation |

### Anti-Features (do not build)

| Feature | Why tempting | Why not | Instead |
|---|---|---|---|
| "No target" or "pylon empty" text on **m** | Silent refusals confuse new players | Oolite is silent. The owner allows clearer texts, but each needs a FIDELITY row | Stay silent; propose texts separately |
| A reload delay for the player | Looks like balance | Oolite has none for the player | Free fire |
| Invented NPC missile comms | The keys exist | Oolite has no text for them | Emit nothing |
| NPC launches at full energy, or by system danger | More action | Breaks the launch rule | The energy rule only |
| Blast that spares the launcher or stations | Feels fairer | Removes the real risk near a station | Port as is |
| E.C.M. that follows the ship, or a lock-on warning before launch | Common in other games | Not in Oolite | Fixed point; warn on launch |
| Quirium Cascade Mine, energy units, shield boosters, turrets, Thargoid missiles, OXP hooks | Neighbours in the code | Out of scope by owner decision or brief | Keep the pylon type open to other keys; do not assume "pylon = missile" |
| Weapons-offline toggle | On Oolite's key list | Not requested; adds a branch to every key | Treat as always online, FIDELITY row |

## Feature Dependencies

```
Pylon types (profile, save) ──> HUD icons ──> Multi-Targeting
        └──> arm / lock / fire ──> Target Memory
                     └──requires──> Missile entity ──> Blast ──> law, kills, bounty
                                         ├──> E.C.M. ──> hardened missiles
                                         ├──> T (target incoming), warning, alert
                                         └──> NPC launches ──requires──> E.C.M. and responses
Injectors (independent) ──enhances──> plumes (afterburner look)
Free ident frame ──conflicts──> Scanner Targeting Enhancement
```

- **NPC launches need E.C.M. in the same step.** The tripwire says so: `tests/guards/npc-missiles-tripwire.test.ts` cases (a)-(f), including `D29_MISSILE_TERM` (`src/sim/world/view-impl.ts:247`), with FIDELITY E-194, E-341 and E-373 to retire.
- **Stations** need their cut handlers back (`src/sim/world/station-responder.ts:299-310`).
- **Populator draws** for the cut awards are already taken (`src/sim/world/population/traders.ts:128`, `pirates.ts:240, 300, 566, 582`), so turning them on should not shift other random streams (INFER).
- **Already prepared:** events `missileLaunched`, `missileDetonated`, `ecmFired` (`src/sim/events.ts:279-285`) and the hostile-missile alert rule (`src/sim/combat/alert.ts:186-193`).

## MVP Definition

### Launch with (v2.6 core)

- [ ] Pylon types, keys, HUD display, hardened missiles for sale
- [ ] Missile entity, homing, blast, law and kill credit
- [ ] E.C.M. for player, NPCs and stations
- [ ] NPC loads, launch rule, responses, warning and alert

### Add in the same milestone, separable

- [ ] Player fuel injectors
- [ ] Multi-Targeting, Target Memory, T; Scanner Targeting once the frame question is settled
- [ ] Plumes, "Target lost.", LT bar

### Later

- [ ] Integrated Targeting System; Cascade Mine; clearer refusal texts

## Prioritization Matrix

| Feature | User value | Cost | Priority |
|---|---|---|---|
| Missile entity and blast | HIGH | HIGH | P1 |
| Player keys, pylon types, HUD | HIGH | MEDIUM | P1 |
| E.C.M. | HIGH | MEDIUM | P1 |
| NPC launches and responses | HIGH | HIGH | P1 |
| Hardened missiles | MEDIUM | LOW | P1 |
| Player injectors | HIGH | MEDIUM | P1 |
| Multi-Targeting, Target Memory, T | MEDIUM | LOW | P2 |
| Scanner Targeting | MEDIUM | LOW-MEDIUM | P2 |
| Plumes | MEDIUM | MEDIUM | P2 |
| "Target lost.", LT bar | LOW | LOW | P2 |
| Scanner blur | LOW | LOW | P3 |

The "competitor analysis" section of the template is left out: Oolite is the only reference.

## Places where Wegolite would diverge (each needs a FIDELITY row)

1. The free ident frame, if it stays free.
2. No weapons-offline toggle.
3. The `launchingMissile` quirk, if not ported.
4. Launch chance, homing and range checks run per 120 Hz tick instead of per rendered frame.
5. The bad-signal screen effect, if only the scanner blur is ported.

## Open points and measurements

| Point | Status |
|---|---|
| How often a player faces a missile, by government | OPEN; measure in Wegolite after NPC loads are on |
| "Target lost." cases, ident and missile | MEASURE; not done |
| State after **T** (LOCKED then ARMED) | MEASURE |
| Missile hit rate and flight path against a turning ship | MEASURE before freezing goldens |
| Player's own missiles mass-locking the player | INFER; check with one launch |
| Kill count for a missile shot down | INFER; check with one kill |
| Whether plumes of the player's own ship show in the four cockpit views | OPEN; the todo asks the same |
| `2026-12-22-companion-run-docked-floor`, `2026-12-22-v2.5-test-gaps` | Not read; they do not concern features |

## Sources

- Oolite checkout at pin `7437f22`: the files listed under "How to read this file", read directly.
- Wegolite source, `.planning/PROJECT.md`, `tests/guards/npc-missiles-tripwire.test.ts`, `tools/oolite-reference/README.md`, and the todos `missiles-and-ecm`, `ship-exhaust-plumes`, `target-lost-on-destroyed-or-vanished-lock`, `lt-bar-colours`.
- No web or library source was used; the research-plan seam has no provider for a local primary source.

---
*Feature research for: Wegolite v2.6 Missiles and ECM. Researched: 2026-12-23.*
