# Changelog

All notable changes to Wegolite are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **Breaking (pre-1.0):** saves use format 8, which remembers the type of each
  missile you carry. A save from an earlier version cannot be continued: the
  title says so, and you start a new game.

## [0.11.0] - 2026-12-22

### Added

- The sun heats your cabin: the closer you fly, the faster it rises. The CT gauge
  shows it, and the alert light turns red when the cabin is close to its limit.
  A ship that stays too close loses its shields, then its energy, and burns up;
  the game-over screen says "Burned up near the sun" or, after a fast flight
  low over the planet, "Burned up in the atmosphere".
  Fast, low flight over the planet heats the cabin too; slower flight does not.
- Oolite's star glare: very close to the sun, the whole view washes over in the
  sun's colour, whichever way you look.
- The planet and the sun are solid: flying into either destroys your ship, and
  the game-over screen says which one you hit. Other ships, cargo pods and
  alloy plates are destroyed there too, and nobody is paid or blamed for it.
  Ships landing on the planet still land.
- A wreck that burns out now explodes where it was, as in Oolite at normal
  detail: depending on the wreck you see a slow cloud, a burst of metal
  fragments or both, with no flash.
- Heat Shielding can be bought at F3 from tech level 5. It halves the heat from
  the sun, from fast flight in the air and from laser hits, until it is
  damaged, and again after it is repaired.
- With Fuel Scoops, a ship that flies close over the sun collects fuel: the
  faster it flies, the faster the tank fills. An empty tank takes about 20
  seconds at full speed.
- The HUD shows whether the Fuel Scoops are ready, working or blocked by a full
  hold, as Oolite's scoop indicator does: nothing without working scoops,
  steady green when ready, a green pulse from top to bottom while fuel or a
  cargo pod comes in, and dark green with a red lower part when the hold is
  full.
- While fuel flows at the sun, the HUD keeps "Fuel scoop active." on the screen
  and says so for as long as fuel comes in. Oolite shows the text for one
  second only, and also when the ship stands still.
- The HUD warns "Cabin overheating" for four seconds when the sun or fast,
  low flight in the air heats the cabin to half of the CT gauge, once for each
  approach, so you can still turn away, and it comes the same way at every
  frame rate. Oolite has no such line; the red alert at 0.9 of the gauge is
  unchanged.
- Other ships heat up near the sun too, and one that stays too close burns up
  there; nobody is paid for it. Laser hits warm other ships too, and a ship
  with Fuel Scoops can take fuel from the sun.
- Couriers that are short of fuel for their next jump fly to the sun, skim it
  until their tank is full and leave by witchspace, as in Oolite.
- A first-use hint explains the ALT bar: the first time you fly below 10 km over
  a planet it says to fly slowly there, or the ship overheats. The sun's surface
  never triggers it.
- The Escape Pod can be bought at F3 for 1,000 credits where the tech level
  allows it. Pressing Escape twice quickly in flight ejects in it, as in
  Oolite. Ten seconds after the eject the abandoned ship explodes, and a second
  and a half later, as the explosion fades, the pod is picked up and docked at
  the main station of the system, with the same ship, equipment and credits;
  the cargo in the hold and the pod are lost, though a cargo pod the scoops
  were already pulling in may still be scooped on the way, as in Oolite. A
  line on the station says how long the rescue took.
- The eject wipes your legal status, as in Oolite: a fugitive who ejects
  arrives at the station clean.
- Pressing Escape twice quickly without an escape pod says "No escape pod
  fitted.", and with a damaged one "Escape pod damaged."; the ship flies on.
- During the escape pod's ride the flight HUD is hidden except for the message
  lines, and the view looks ahead from the pod: you watch the abandoned ship
  drifting away and exploding before the rescue. The ride can be paused, and
  the browser asks before you close the page during it, as in flight.
- Other ships that are losing a fight may abandon ship, as in Oolite: the crew
  leaves in an escape capsule and the ship stays behind as a drifting hulk.
  Only ships fitted with an escape pod do this. An abandoned police ship
  destroys itself after 10 seconds. Destroying a hulk still pays the ship's
  full bounty and counts as a kill; destroying the capsule does neither.
- An escape capsule flies to the station and docks, or to the planet and
  lands.
- Fuel Scoops pick an escape capsule up like a cargo pod, and a message names
  an insured or wanted crew. When you dock, the Docking Report says what
  each crew brought you: the insurance for a rescued crew, or the bounty for a
  captured offender. A crew with neither insurance nor a bounty adds one tonne
  of Slaves to your hold.
- A first-use hint explains escape capsules the first time one comes within
  scanner range.
- An escape capsule that is destroyed has an explosion of its own: its glow
  collapses into a point, then bursts in a white flash and a ring of cold blue
  light. Oolite uses its usual ship explosion there.
- A scooped escape capsule that you jettison from the hold flies off again with
  its crew, and so does one that another ship drops or loses when it is
  destroyed.

### Changed

- The first-use hints for CT and FUEL now name the sun, fast flight in air and
  the Fuel Scoops: the old texts said that only hits past the shields heat the
  cabin and that fuel comes from docking only.
- The CT bar turns yellow above a quarter of the gauge, then red, and flashes
  when the ship is about to burn, as Oolite's does; it used to stay green. The
  flash is white, as the ALT bar's.
- Close to the sun the disc and its corona are drawn as in Oolite: the corona
  bends toward you, the disc's edge sits where Oolite puts it, and the corona
  no longer turns over when you fly around the sun.
- Close to the sun the corona now shimmers as Oolite's does, and the outer
  corona of a coloured sun carries Oolite's small shift of hue, a different one
  for each sun.
- The station's "GalCop Fine" card is now the "Docking Report" card: besides a
  fine it lists the escape-capsule crews you rescued or captured and what each
  one paid. It is red and shows the legal-status tag only when you were fined;
  otherwise it is green.

### Fixed

- Stars no longer show through the sun's disc in systems where the sun is very
  far away.
- With NPC traffic off, the game-over screen now names the station you crashed
  into.
- The torus drive no longer slows for a destroyed navigation buoy, and a buoy
  that was pushed counts where it is now, not where it started.
- An explosion or a laser shot from just before docking no longer reappears at
  the next launch.
- Destroyed ships leave burning wrecks in busy systems too; before, a system
  with many ships never showed any.

## [0.10.0] - 2026-12-13

### Added

- Only one browser tab plays at a time. A second tab says the game is open in
  another tab and offers "Play in this tab", which takes the game over; the
  first tab then stops and says the game moved.
- The title now says when your saved game can't be continued because it was
  made by an older version of Wegolite or is damaged. Continue is hidden, and
  New game still asks before it deletes the save.
- Leaving or reloading the page in flight now asks first, because only docked
  progress is saved and a flight left behind is lost. The browser shows its own
  prompt; docked, on the title and after death or game over nothing is asked.
- Smuggling costs a clean record, as in Oolite: launching from the main station
  with slaves, narcotics or firearms aboard makes you an offender (1 point per
  tonne of slaves or firearms, 2 per tonne of narcotics). Before such a launch
  docked Home names the goods and the status you would have, for example
  "Offender (10)", and only the second press launches. A hold that would not
  raise your status launches at once; after a trade, another station screen
  or a Load the next press asks again.
- The docking computer refuses as Oolite's does: at red alert it shows "Red
  Alert! Cannot engage docking computer.", and a Fugitive within 25.6 km of the
  main station, or a player the station is fighting, reads "Station refuses to
  issue docking instructions." A Fugitive farther out finds no station. Docking
  by hand is never refused.
- Docking by computer can cost an offender a fine, as in Oolite: the higher
  your legal status and the more lawless the system, the likelier the station
  marks you as it guides you in, and the fine then shows on docked Home.
- The scanner shows who is after you, as in Oolite: a ship that attacks you or
  flees from you is drawn red-orange, and police who do flash between their
  purple and a purple-red. A ship fighting someone else keeps its colour, and
  the station stays green.
- Police patrol and hunt offenders, as in Oolite: the space-lane patrols, the
  station patrol and the interceptor wings at the witchpoint fly their own
  routes, form up as wingmen, fine small offenders, and light their flashers
  and attack a fugitive, the player included. A clean ship is left alone.
- Police ships flash their lights in a fight, as in Oolite: each Viper's eight
  purple and magenta lights blink while it fights, answers a distress call or
  hunts a fugitive, and go out again on patrol.
- Light bounty hunters work the space lanes, as in Oolite, the lawless systems
  included: they attack ships with a large enough bounty, the player included,
  and collect the cargo of a ship they destroy. Medium and heavy hunter packs are not in
  the game yet.
- Destroying a ship with a price on its head pays you its bounty at once, as in
  Oolite. The HUD shows the bounty and your new balance for 6 seconds. Every ship
  you destroy counts towards your kills, and every 256th earns you a "Right On,
  Commander!". Shooting a cargo pod or metal plate pays 0.1 credits and does not
  count.
- Firing on the main station makes you a Fugitive at once, as in Oolite: each
  hit adds 64 to your legal status, or 96 once it is 64 or more, and police
  nearby add their own mark. The station goes to red alert, takes you as its
  target and decides to send ships after you.
- The main station launches its police and defence ships, as in Oolite. Attack
  it and up to eight police or interceptor Vipers come out after you, one at a
  time and at least 6 seconds apart; a station on alert against an aggressor
  also sends up to three defence ships, and so does a ship's distress call.
  Your own launch keeps the station's slot closed to NPC launches for 6
  seconds.
- The main station replaces its lost police patrol, one at a time.
- The main station also watches its space, as in Oolite: firing on another
  ship within its scanner range marks you as an offender (7) and puts the
  station on alert with you as its target, and a ship's distress call marks
  its attacker (8) and sets the station after it for up to 30 seconds. A
  station on yellow or red alert that has you as its target turns your
  condition light red.
- Your legal status is halved, rounded down, each time you arrive in another
  system by hyperspace, as in Oolite.
- If the police have marked you for fines, docking at a station costs you 50
  credits per point of your legal status, or 100 in Anarchies, Feudal systems,
  Democracies and Corporate States, and a day of game time. If you cannot pay it
  all, you lose all your credits and keep part of your legal status, as in
  Oolite. The station's Home screen tells you about the fine until you launch,
  and also what you paid and which legal status is left when your credits were
  too few.
- The HUD tells you when your legal status changes between Clean, Offender and
  Fugitive, for example "Legal status: Offender", and F5 shows it with its
  number, for example "Offender (7)".
- Your combat rating now follows your kills, from Harmless to Elite at Oolite's
  numbers. F5 and the game-over score show it with the number of kills.
- NPCs now fight in ordinary play: pirates hunt and rob traders, traders and
  their escorts fight back, and these ships fire their fore and aft lasers by
  Oolite's rules, at each other and at you.
- NPC comms messages appear on the HUD as in Oolite (shown once NPC AI is on):
  the sender's name on one row and the message below it, in green, for 4.5
  seconds. Oolite's comm log window is not there yet (recorded in FIDELITY.md).
- Fuel Scoops can be bought on the F3 equipment screen at Oolite's price (525
  credits) at stations of tech level 6 or higher, listed right after the Large
  Cargo Bay. They are needed to scoop cargo pods, can be damaged like other
  equipment and repaired at F3. Scooping fuel at the sun is not available yet.
- With working Fuel Scoops you can scoop cargo: fly slowly so that a cargo pod
  or metal plate meets the underside of your nose. It is pulled in, named on
  the HUD and kept in the hold until you dock. While it is pulled in, shots and
  your ident system pass it by.
- F5 shows your status screen in flight too, also over the chart. The world
  keeps running behind it. F5 again turns to the cargo manifest, which lists the
  cargo pods you carry, and Escape closes it.
- Shift+D jettisons the next cargo pod. Press it twice to confirm; after that it
  works at once while your jettisons are at most 10 seconds apart. Shift+R
  chooses which commodity goes next.
- Pirates that demanded cargo break off once enough pods are dropped within
  their scanner range, whether by a trader or by you. Traders that give in now
  really drop the pods. Run while you drop yours: a pirate fights on against a
  ship that stands its ground.
- Other ships fitted with a cargo scoop now pick up the cargo pods and metal
  plates they fly into, while they have room, instead of ramming them.
- Pirates with a cargo scoop now go after loose cargo pods and metal plates,
  including the ones you drop, and scoop them up. A ship gives up a pod as soon
  as another ship, or you, begins to pull it in, and so does your ident system.
- Cargo pods and metal plates show on the scanner, in light grey as in Oolite.
- The system is repopulated every 20 seconds at Oolite's rates: traders,
  pirates, bounty hunters and police arrive at the witchpoint or launch from the
  station, and pirates launch from the planet.
- An NPC whose AI fails no longer goes quiet unnoticed. The browser console
  shows one "Wegolite: NPC AI fault ..." warning per ship per world, naming the
  entity, its role and ship, the fault site and the world epoch, and the page
  probe counts these warnings as `sim.aiFaults`. A browser spec that guards the
  console now fails on such a fault.
- For contributors: a browser smoke now runs the production bundle as players
  get it, with no URL flag (`npm run test:e2e:prod`, `playwright.prod.config.ts`):
  the game boots to the title, a new game launches into a populated system, the
  priority AI's tables load, and the run shows no console or page error. It
  builds `npm run build` into `node_modules/.wegolite-prod`, so the
  browser-test bundle in `dist/` is untouched, and runs in the `e2e`,
  `verify-full` and `verify-checks` services, so in CI's checks job too.

### Changed

- **Breaking (pre-1.0):** saves use format 7, which holds only the docked
  state: where you are docked, your ship, hold, credits, legal status, kill
  tally and the station's market. Ships in the system are not saved, so a
  Continue brings back pirates you destroyed. A save from an earlier version,
  including one made in flight, cannot be continued: the title says so, and
  you start a new game.
- In flight your cargo rides in pods, as in Oolite: at launch every tonne goes
  into its own pod, and gold, platinum and gem-stones go into pods of 1,000 kg
  or 1,000,000 g, except up to 499 kg or 499,999 g of each that stays in the
  safe. Docking puts everything back into the manifest before the market
  opens.
- A cargo pod, metal plate or wreck within a few metres of your ship now
  aborts a witchspace jump, as in Oolite: "Witchspace jump aborted (too close
  to Cargo container)." It still never stops the torus drive. The same rule
  holds an NPC's jump out of the system.
- NPC AI is on by default: the traders, pirates and escorts you meet fly
  their own Oolite AI instead of drifting inert.
- A HUD message too long for one row now continues on the next row, broken
  between words as Oolite's message area does, instead of being cut off with
  an ellipsis. A line of exactly 60 characters, such as "Too wide for the slot -
  roll 90 degrees to match the opening", now takes two rows.
- HUD messages wrap onto extra lines as in Oolite instead of being cut, with no
  length limit left: even a single word too long for one row is shown whole
  instead of ending in an ellipsis.
- The witchspace refusal names the ship or beacon that blocks the jump, in
  Oolite's words: "Witchspace jump aborted (too close to Sidewinder Scout
  Ship)." names the nearest blocking NPC ship by its name instead of "a ship",
  and the station and buoy lines use the same wording.
- Alien Items are ordinary cargo, as in Oolite: you can carry them, sell them at
  the market's price and find them on F5. No market has them in stock on its
  own. They could not be traded before, and holding them would have blocked
  every save.
- Escorts leave their mother and dock on their own as soon as the station
  clears her approach, as in Oolite, instead of waiting near the station until
  she has docked.
- The fine report on docked Home now stands out, with a red frame and a
  "GalCop Fine" header whose tag shows your legal status after the fine: a green
  LEGAL STATUS: CLEAN when you paid in full, a red LEGAL STATUS: OFFENDER or
  FUGITIVE when you could not. A fine paid in full also says so in a sentence,
  "Your legal status is now Clean."
- A hyperspace jump no longer saves the game. Your save is always the last
  station you were docked at, as in Oolite: after a reload or a death in flight
  you continue docked there.

### Fixed

- A page restored with the browser's back or forward button starts again
  instead of showing a stopped game.
- A game left open in another tab or across an update can no longer overwrite
  or delete a newer save. It stops saving instead and says that your save was
  changed in another tab.
- The game no longer waits forever at start when the browser's storage does
  not answer. After five seconds it starts without the saved game.
- Random names in NPC comms messages are built only from the letter pairs
  Oolite's own generator can reach (the first 32 pairs of the table), so names
  Oolite never produces no longer appear.
- Cargo pods and alloy plates drifting into the main station's docking slot
  are no longer treated as hitting the station's hull there: as in Oolite, they
  pass into the slot and dock once they are 90 % inside. NPC ships scraping
  the edge of the slot take Oolite's scrape damage and are nudged back to its
  centre, as your own ship is.
- A wreck that burns out now explodes with a blast, as in Oolite: ships, buoys,
  debris and your own ship close by are pushed by it. Nobody is credited with
  the kill.
- Pirates judge whether you are running away from your speed, energy and shields
  as they stood at the start of the moment, as in Oolite, and time spent docked
  now counts towards "not firing for 10 seconds".
- NPC ships that stop with their nose at the planet when they start to land no
  longer back away and drift off into space for good; they turn their tail to
  the planet first and then land. Oolite itself has this quirk, and Wegolite
  departs from it here (recorded in FIDELITY.md).
- Police and traders now speak on the radio right after a launch, a hyperspace
  arrival or a Continue, as in Oolite. Their first messages in a system were
  held back for up to a minute before, so a police ship that saw you fire on a
  trader in that time said nothing.
- A ship that fled from an attacker who has since died no longer keeps acting
  as if it were losing the fight, as in Oolite: once it is away from the
  witchpoint it forgets the dead attacker and fights back or goes about its
  business.
- A ship fleeing a fight follows only its own leader into witchspace, as in
  Oolite, not any member of its group that happens to jump out.
- The main station's first check of its surroundings after you launch or arrive
  comes at a random moment within its first second, as in Oolite, however long
  you have been playing. Before, in practice it always came at the very first
  moment.
- Ships already near the witchpoint when you launch or arrive in a system now
  face the planet and fly at 50 m/s, as if just out of witchspace, as in Oolite. Before,
  they sat there at a standstill, pointing anywhere. Their escorts keep their
  formation.
- At 25 to 30 frames per second the game no longer runs a few per cent slower
  than real time, and a broken frame timer no longer freezes it.
- The slot line on the save screen shows the system name and time of the game
  that is actually saved, also right after a Continue, or "No save", instead
  of where you are now.
- When you move the game to another tab, the old tab now frees its graphics
  memory and stops working in the background, so it can no longer show an
  error about a game it no longer runs.
- When a failed hyperspace arrival asks you to reload the page, the browser no
  longer asks whether you really want to leave.

## [0.9.0] - 2026-12-01

### Added

- Each system's main station is now the type Oolite gives it (Coriolis,
  Dodecahedron or Icosahedron), with its own model, dock slot and name on the
  docked screen: the home screen's subtitle reads "Dodecahedron Station ·
  Docked" at Biarge and "Icosahedron Station · Docked" at Zaonce, where it
  always said "Coriolis Station". Oolite prints no main station name on a docked
  screen, so this line is Wegolite's own (recorded in FIDELITY.md).
- With NPC traffic on (the default in released builds), every system you arrive
  in is now populated as in Oolite: traders, often with escorts; pirates alone
  and in packs; bounty hunters; and police and, in high-tech systems,
  interceptors, in numbers set by the system's government, economy, tech level
  and neighbouring systems. The ships do not move or fight yet.
- NPC ships, cargo pods and alloy plates now collide with the main station as
  in Oolite: they take damage from the station's mass and can be destroyed,
  while the station is never damaged or moved and a ship in the docking
  corridor passes through (WORLD-21).
- Each main station's flashing lights are now drawn as in Oolite: 14 on every
  Coriolis, Dodecahedron and Icosahedron station, blinking in Oolite's pattern
  and colours, turning with the station and fading with distance (WORLD-26).
- Looking toward the sun now lays a faint glow in the sun's colour over the
  whole view, as in Oolite: strongest with the sun in the middle of the view
  and close by, fading as it moves off centre or far away, and absent while
  docked. It is also gone while the planet or the station hides the sun, and
  fades within a few kilometres of the planet's surface (WORLD-28).

### Changed

- The space dust now takes a tint of each system's sun, as in Oolite: white
  around a white sun, blue-green around a blue one, golden around a yellow one.
  In the shadow of a planet, or of a large ship or the station, it turns to
  the faint ambient colour and almost disappears (WORLD-27).
- The scene is now tone-mapped the way Oolite does it, with Oolite's own
  filmic curve: bright surfaces roll off smoothly instead of clipping to white,
  dark faces are darker, and the stars look a little dimmer, as in the
  original. Lit windows and engine glows keep Oolite's brightness under the new
  curve on every hull, and the stations, the Cobra, the buoys and the ships and
  debris not drawn from a shared texture atlas now also take Oolite's own glow
  colours.
- The lit windows and engine glows of NPC ships now take Oolite's glow colours
  (each part's own emission colour, warm on the hull and cool on the engines of
  ships such as the Viper and the Moray) instead of plain white.
- The sun's disc now glows white as in Oolite, whatever the sun's colour, and
  its corona follows Oolite's rings: the sun's own colour at the rim, its
  outer colour further out, fading to nothing at the corona's edge, without
  the slow pulsing it had before.
- Laser shots, explosions and the sky's nebulae are now shown through Oolite's
  brightness curve with Oolite's own colour values, like the rest of the
  scene: a laser's white core and the brightest explosion sparks roll off
  just short of pure white instead of clipping, an explosion's brightest
  sparks keep the colour Oolite gives them, and a single faint nebula patch
  reads a little dimmer than before.
- The navigation buoys' flashing lights are now shown through Oolite's
  brightness curve with Oolite's own colours, like the rest of the scene: a
  light's peak is a little softer than before, and its colour is Oolite's,
  which is paler than the one shown before (the blue buoy lights carry more
  red and green).
- The 3D view is now drawn as Oolite draws it: the whole scene first, then
  Oolite's brightness curve once over the finished frame. Glows that overlap,
  such as nebulae, explosion sparks and station lights over a hull, now add up
  as they do in Oolite instead of each being dimmed on its own. A browser that
  cannot draw this high-range frame now shows the fallback message explaining
  why, instead of a black view, and on high-density screens the 3D
  view renders at up to 1.5 times the page resolution instead of 2, to keep
  its graphics memory down; the HUD and the chart stay as sharp as before.
- Ships and stations now take on the colour of each system's sun: warmer under
  a red or yellow sun and cooler under a blue one, with their shine in the
  sun's own colour, and their shaded sides are now as dark as in Oolite.
- The space dust is now drawn as fine one-pixel points, as dense as before,
  instead of short streaks. Unlike Oolite, the points stay one pixel on large
  and high-density screens, where Oolite's larger squares look like boulders
  rather than dust, and the field is denser than Oolite's sparse one. Above top
  speed (on the torus drive) the dust turns into Oolite's lines along your
  motion, which stay the same length at any torus speed, and the dust no longer
  turns into frozen streaks when the game is paused. In a planet's or ship's
  shadow the dust dims but stays visible, where Oolite's would all but vanish.
- A hyperspace jump or a loaded save now puts you at the main station of the
  system you arrive in, with that station's size, mass and dock opening, where
  before every system after the first kept the Coriolis. The refusal when a
  jump is too close to a station now names the station type of the system you
  are leaving ("Dodecahedron Station" or "Icosahedron Station" there, as
  Oolite's own name for it) instead of always "Coriolis Station".
- Each system now draws its own main station: the Dodecahedron and Icosahedron
  models (their own meshes and textures) replace the Coriolis there, and the
  launch view leaves through each station's own slot. Their models load only
  when the hyperspace countdown toward such a system starts (or when you start
  or continue there), so a start at Lave downloads no more than before; an
  arrival that beats the download shows the station a moment later. Station
  flashers stay undrawn for every station, as before.
- With NPC traffic on, the Dodecahedron and Icosahedron stations are now solid
  for laser fire and are named by the ident system ("Dodecahedron Station",
  "Icosahedron Station"), as the Coriolis already was. Their hull data loads
  with the system you start in or load into, and during the hyperspace
  countdown for the system you jump to, so an arrival never waits for it.
- In Dodecahedron and Icosahedron systems the main station now blocks a
  completing witchspace jump inside its own mass radius (about 9.6 km and
  9.1 km), as Oolite does; until now only a Coriolis station blocked.
- Explosions now move with the ship that blew up, as in Oolite, including your
  own: a ship destroyed at speed leaves its fireball and sparks travelling on
  along its course instead of hanging where it died.
- Cargo pods, alloy plates and wreckage now fly on with the destroyed ship's
  motion instead of stopping where it died, as in Oolite, and cargo pods now
  hold goods: each pod carries a commodity and an amount drawn from the market
  of the system you are in.
- With NPC traffic on, the game now downloads the NPC ship models in the
  background while you are docked, two at a time, so ships draw at once when
  they first appear. The download is outside the first-load size limit and is
  not started at all with traffic off.
- Each NPC ship model now draws in one call: its parts share a texture atlas,
  with no visible change.
- Scraping the edges of the docking slot now damages the ship as in Oolite (5
  points per second for each m/s of speed, shield first), and a death caused by
  the station names the station on the game-over screen (DOCK-09).
- Ramming the main station now follows Oolite's collision: the ship is thrown
  back hard and takes damage from the station's mass, so ramming a Coriolis at
  about 6 m/s or more (less for a Dodecahedron or an Icosahedron) is lethal and
  the game-over screen names the station; flying cleanly into the docking slot
  stays safe (DOCK-09).
- The planet and its atmosphere now take the colour of each system's sun. At
  High quality the lit side follows Oolite's brightness across the disc, and at
  Standard (the default) the whole day side takes its brightest, sub-solar
  value; the night side is darker than before. The clouds are lit as Oolite
  lights them, white-grey across the day side and dark at night, and the sky
  colour at the planet's edge keeps its authored tint.

### Fixed

- The HUD's speed bar now changes colour with speed, as in Oolite: green up to
  a quarter of top speed, yellow above it and red above 80 % of top speed. It
  was always green.

- The HUD's ALT bar now shows your altitude above the nearest planet or sun
  surface, as in Oolite: full from 40 km up, green, then yellow below 30 km and
  red below 10 km, flashing white below 4 km (Oolite's flash is a faint
  magenta-red). It used to stand still at 92 %.

- The scanner's view-cone lines now turn with the cockpit view, as in Oolite:
  they open up the scanner for the fore view, down for aft, left for port and
  right for starboard. They always pointed forward.

- The sun's corona now surrounds the sun evenly wherever the sun is on the screen, as in Oolite: away from the screen centre it used to look squashed and partly hidden behind the sun on the side facing the screen's edge.

- NPC ships seen from a distance no longer show pale seams, or a strip of
  another part's texture, along the edges of their texture maps: each part in
  the shared texture atlas now has a mirrored border, so it looks as it does in
  Oolite out to several kilometres.
- With NPC traffic on, a Load of a save at a Dodecahedron or Icosahedron system
  whose station data fails to download no longer says "Save could not be
  loaded", as if the save were damaged. The save screen now reads "Station data
  could not be loaded — reload the page" and the cause is logged to the console.
- A station's hull data is fetched again after a failed download. Before, one
  dropped download left the station without collisions and laser hits until the
  page was reloaded; now the next Load or arrival tries again.
- The brightest glint on a glossy hull, such as a station's mirror-like face
  caught square in the sunlight, can no longer show a dark stripe in its
  centre: a highlight too bright for the scene buffer is now shown as full
  white.
- The station's and the buoys' flashing lights keep flashing after your ship
  is destroyed and during the moment before launch, as in Oolite, where they
  used to freeze.

## [0.8.2] - 2026-11-25

Mouse support on the market and the remaining Oolite digit keys. A click picks
a commodity and a double click sets up the trade Enter would, and 2 and 6 now
open Save/Load and the chart as F2 and F6 do.

### Added

- On the market, a click on a commodity selects it, as Up and Down do, and a
  double click opens the buy or sell confirmation for the trade Oolite's Enter
  makes there: with Shift the most you can buy, otherwise all you carry of it,
  otherwise the most you can buy. Nothing is bought or sold until you confirm
  with Y or Enter. Commodities the keys cannot select ignore the mouse, and the
  market footer names both.

### Changed

- The market footer lists Left sells +1 before Right buys +1, in the order of
  the keys; the keys are unchanged.

### Fixed

- The digit keys 2 and 6 now open Save/Load and the chart, as F2 and F6 do
  (Oolite's aliases). In flight 2 is still the aft view, and 6 opens the chart
  there too; typing in the chart's search box is unchanged. Saved key settings
  that still have the old chart and Save/Load keys get the digits on the next
  load, unless another key action already uses them.

## [0.8.1] - 2026-11-25

Station screens closer to Oolite and easier to read. A second F5 shows the
manifest, the market shows each commodity's note under the list, and its
Restricted column says in plain words what may not be imported or exported.

### Changed

- F5 on the status screen now shows the manifest, as in Oolite, and F5 on the
  manifest returns to the status page.
- F8 on the market now does nothing; the selected commodity and an open buy or
  sell confirmation stay as they are. F8 from any other screen still opens the
  market.
- The digit keys 3, 4, 5 and 8 (Oolite's stand-ins for F3, F4, F5 and F8) also
  work on the chart and the Save/Load screen. This came with 0.8.0 and was not
  noted then. Typing in the chart's search box is unchanged.
- A custom key binding saved before 0.8.0 that gave Market, Outfitting, Status
  or Interfaces a key the chart or the Save/Load screen also uses now keeps that
  key for the station screen, and the other action loses it (for example,
  Market on S leaves Save without a key). Rebind it in Controls; old settings
  are not migrated.
- The market's Legal column is now headed Restricted and says what is
  forbidden: No export, No import or No trade instead of Oolite's Im, Ex and
  Re (slaves, narcotics and firearms show No export). Pointing at a value
  explains the rule, and the note under the market list adds Oolite's penalty
  for the selected restricted good ("Launching with it aboard makes you an
  offender."); Wegolite does not apply that penalty yet.

### Added

- The status and manifest footers show what the next F5 press opens (Oolite has
  no such hint).
- A line under the market list shows Oolite's note on the selected commodity
  (slaves, narcotics and firearms may not be exported from Cooperative
  stations). It is empty for goods without a note. Pointing at the line shows
  the full note when it is cut short.

### Fixed

- Keys pressed together now apply in the order they were pressed: S then F3 on
  the Save/Load screen saves first, and Escape then F6 on the chart opens the
  chart again.
- While the Save/Load overwrite question is open, the screen keys do nothing
  until you answer it, as in Oolite.
- A Load that was still reading when you left the Save/Load screen no longer
  takes effect when you open the screen again.

## [0.8.0] - 2026-11-24

Damage and death. A hit that gets through your shields can damage your
equipment or cargo, damaged equipment is repaired at the outfitting screen, and
your ship is destroyed when its energy reaches zero, with a Game Over screen.
The docked F-keys now work from every station screen.

**Breaking:** saves from earlier releases (save format 1 to 4) are no longer
loaded; start a new game.

### Added

- The page footer links the changelog, so you can see what changed in each
  release.
- The status screen (F5) lists damaged equipment first, marked "(damaged)", in
  the order it was damaged. Oolite writes "(N/A)" there, which reads as not for
  sale.
- The outfitting screen (F3) offers "Repair: <item>" for a damaged item, at half
  the item's price, at a station one tech level below the one that sells it. The
  repair is fitted at once. An unaffordable repair is listed and says "Not
  enough credits".
- A hit that gets through your shields (a collision, or a test pilot's laser)
  can now damage an installed item or destroy a cargo pod, as in Oolite, with
  the HUD message (for example "Docking Computers damaged."). A damaged item
  stops working (a damaged docking computer no longer docks you) until you
  repair it at F3.
- Game over: when your ship is destroyed, the Game Over screen says what
  destroyed you (for example "Destroyed by Krait" or "Collided with Navigation
  Buoy") and shows your score. The view turns to look back at your ship as it
  explodes and drifts away from the wreck, as in Oolite, the HUD disappears,
  and the picture fades to black and white over five seconds. The Game Over
  lines are yellow, as in Oolite, on a dark panel so they stay readable against
  the sun or a lit station. Press Space or click to return to the title, which
  offers Continue from your last save. A destroyed ship is never saved.

### Changed

- **Breaking:** saves now use format 5, which records damaged equipment. A save
  written by an older release (save format 1 to 4) is no longer loaded. It is
  kept as a backup, Continue is not offered for it, and New game starts a fresh
  commander with saving working again. Saves are no longer migrated between
  formats.
- **Breaking:** your ship is now destroyed when its energy reaches zero in
  flight, from a laser hit or a collision; a docked or launching ship is never
  destroyed. In normal play NPC ships still do not fire, so a collision is the
  usual cause. A ship that launches and flies straight on without steering
  rams the navigation buoy about a minute later and is destroyed.

### Fixed

- While docked, F2 Save/Load, F3 Outfitting, F4 Interfaces, F5 Status, F6 Chart
  and F8 Market now work from every station screen on the first press, the
  chart and the Save/Load screen included, as in Oolite. Before, they did
  nothing on the chart and the Save/Load screen, and nothing while the chart's
  Find planet box had the cursor (where F5 could reload the page).
- A second F6 on the chart no longer closes it and returns to the previous
  screen. F6 on an open chart now does nothing: the chart stays open with its
  view unchanged. Tab switches between the local chart and the whole galaxy,
  and Escape closes the chart. Oolite's F6 switches between its short-range
  and long-range charts; Wegolite has one zoomable chart instead.

## [0.7.0] - 2026-11-20

Stations, buoys and collisions. Your ship can now take damage in normal play
from collisions and explosions, but the player cannot die yet: your energy
stops at zero until player death arrives in a later release.

### Added

- Navigation buoys take laser damage (250 energy, recharging 2 per second)
  and can be destroyed. A destroyed buoy explodes, no longer stops a laser and
  stays destroyed until your next launch, jump or load, which restores both
  buoys.
- A destroyed buoy disappears from the view and the scanner, a rammed buoy is
  shown where it drifts, and the compass turns from a destroyed witchpoint
  beacon to the planet.
- Cargo pods and alloy plates can be shot; a navigation buoy's inner assembly
  takes damage and can be shot away.
- Ident locks the Coriolis station, the navigation buoys, cargo pods and alloy
  plates, and names them. A lock on a buoy ends when the buoy is destroyed;
  wrecks are never locked.
- Ships, cargo pods and alloy plates now collide: both sides take damage by
  Oolite's mass and closing-speed rule and rebound. Touching the station hull
  stays harmless.
- Navigation buoys collide too: a rammed buoy takes damage and is pushed away,
  as in Oolite.
- In a test session (`?test=1&traffic=1`) a new test hook member,
  `spawnTestAttacker()`, puts a Viper 3,000 m ahead of you that attacks you
  with Oolite's attack manoeuvres and fires through the NPC fire gate. It marks
  the session as test-tainted, so nothing is saved. In normal play NPC ships
  still never fire.

### Changed

- An explosion now pushes nearby ships, buoys and your ship, as in Oolite; a
  ship destroyed against you throws you clear.
- NPC ships now notice navigation buoys and turn away from them, as in Oolite.
  A ship that comes in fast can still hit one.
- A witchspace jump that completes within about 264 m of a navigation buoy is
  now aborted, as in Oolite. A destroyed buoy no longer blocks.
- A laser shot now stops at the Coriolis station, which absorbs it. The station
  takes no damage, and a shot through the docking slot stops where Oolite's
  stops: on the dock, the faceplate or the hull.
- The flight HUD now shows during the launch from the docking slot, as in
  Oolite. Until you leave the slot the compass shows no target and the roll
  indicator stays centred.
- Launching now shows the view from your cockpit, starting at the far end of
  the station's docking slot, gliding out through it and on toward the planet,
  instead of the abstract tunnel animation. The first moments in the slot pass
  no game time, and after your first launch any key still skips the whole
  sequence.
- Without the Advanced Space Compass the compass works as in Oolite: it points
  at the main station when you are near the planet or the station and at the
  planet otherwise, and the cycle-compass and target-station keys do nothing
  until you fit the Advanced Space Compass.
- In a test session (`?test=1&traffic=1`) the test shooter now fires through
  Oolite's NPC fire gate (heat, energy, the shot timer, a range roll and aim),
  so it fires its beam at Oolite's own rate, about nine shots a second (one
  every 13 ticks, the same as your beam), instead of once per AI think, and its
  hits drain your shields and then your energy. In normal play NPC
  ships still never fire.

### Fixed

- The two docking hints that tell you to roll 90 degrees and the arrow-key
  pitch and roll hint are no longer cut off with an ellipsis.
- Collisions now begin where Oolite's do: a ship touching a navigation buoy
  (or another ship, pod or plate) makes contact at the same distance as in
  Oolite, where before it could touch up to about 22 m early.
- In a test session (`?test=1&traffic=1`) an NPC ship whose Oolite ship data
  sets a laser colour now fires in that colour, as in Oolite, so a GalCop
  Viper's shots are magenta, not yellow. Other ships and your own shots keep
  their laser's colour. In normal play NPC ships still never fire.
- Your ship now leaves the station along the docking slot, wings along its
  long side, as in Oolite. Before, it left turned 90 degrees, across the slot.
- Starting a new game or loading a save shows the market in its usual order
  again; a column sort no longer carries over.
- In a test session (`?test=1&traffic=1`) an NPC's range roll now multiplies
  its draw by the weapon range in single precision, as Oolite does, so a shot
  at the very edge of the roll (a fraction of a millimetre) is refused or
  allowed as in Oolite. In normal play NPC ships still never fire.

## [0.6.0] - 2026-11-18

### Added

- Clicking a market column heading sorts the goods by name, unit, price,
  stock or the amount in the hold; a second click reverses the order and a
  third restores the usual order. The arrow keys and buying and selling follow
  the sorted list.
- Find planet on the galactic chart: press `/`, type the start of a system's
  name, use Down and Up for the next match, Enter to set it as the
  destination and Esc to clear the search. Every match is boxed in green.
- The first time you fly inside a station's safe zone, a one-time hint
  explains the green "S" on the HUD: "S: you are inside the station's safe
  zone".
- The HUD keeps Oolite's abbreviations, and a one-time hint explains each
  gauge the first time it matters: LT when the laser heats up, FWD/AFT when a
  shield is first hit, E1-E4 when the energy banks run low, CT when the cabin
  heats, and FUEL after the first jump.

### Changed

- Credit amounts of 10 000 ₢ and more are grouped in threes, as in Oolite
  (with a non-breaking space: "10 000.0 ₢").
- The market shows all 17 goods and Oolite's line "Cash: 100.0 ₢. Load 0 of
  20 t." under the table at 1280x720 without scrolling.
- The manifest (Status page 2) shows Oolite's lines: "Cargo 0 t (20 t)",
  "Passenger Cabins 0 / 0", then only the goods carried ("3 t × Food"), or
  "No cargo carried.".
- The Status page shows the equipment list beside the commander's details, so
  it is visible without scrolling.
- The galactic chart's title names the galaxy: "Galactic Chart 1".
- The system card on the chart prints the inhabitants under the population
  without a label, as Oolite does.
- Chart systems are drawn in their star's colour and sized by their planet's
  radius, as in Oolite; the current system, the destination and the
  selection are marked with rings.
- Chart labels no longer overlap at any zoom.
- Outfitting (F3) now lists only the equipment you can buy or fit at this
  station, as in Oolite. Items above the system's tech level, already fitted,
  or with no room (full pylons, a full tank, no cargo space) are no longer
  shown. Items you cannot afford stay listed, dimmed, with "Not enough
  credits". When nothing can be offered the screen reads
  "No equipment available for purchase.".
- The hyperspace countdown reads like Oolite ("Witchspace to Diso in 15 s.")
  in the message area and pulses once a second. A message posted during the
  countdown shows only until the next count replaces it, and after a cancel
  the last count fades out within a second.
- The flight HUD follows Oolite's size and layout: a larger scanner,
  crosshair and compass; messages in yellow above the scanner, right of
  centre, up to ten rows; the condition light under the scanner beside the
  aegis indicator. Oolite's HUD reaches the bottom edge of the window, so the
  HUD sits on top of the disclaimer strip instead, keeping Oolite's sizes and
  spacing.
- The version text and the "Wegolite — system" line no longer show in flight,
  so they never cover the clock.
- Buoys flash green and yellow on the scanner, as in Oolite.
- The compass is Oolite's blue ring; its marker moves to the centre as the
  target comes dead ahead (it used to stay on a fixed circle), the planet is
  a filled dot, the station a square and the witchpoint a diamond with its
  "W". The letter under the compass is gone.
- The aegis indicator is Oolite's green "S", without a caption.
- The flight HUD's gauge labels (FWD, AFT, FUEL, CT, LT, ALT, MISS, SPD,
  ROLL, PITCH, E1 to E4), the "7.0 LY" and "0.000 LS" readouts and the
  compass's "W" are smaller: their capitals are as tall as Oolite's. They are
  narrower than Oolite's because the HUD font is monospace.
- The "0.000 LS" speed readout is now the same size as its SPD label; the
  "7.0 LY" readout keeps the size of its FUEL label.

## [0.5.0] - 2026-11-17

### Added

- A ship destroyed in flight now explodes: a white flash and a cloud of fire
  mark where it was. The explosion leaves a metal plate and burning wreckage
  that burns out within a second, and a ship that carried cargo spills
  cargo containers. The pieces drift away and tumble; nothing can be picked
  up yet.
- The pause menu's Settings panel has a "Show FPS counter" option, off by
  default. When it is on, the game's frame rate appears as "FPS: 60" at the
  right end of the bottom strip, in flight and while docked, refreshed twice a
  second. The choice is stored with your other settings, and Reset all
  settings turns it off.

### Changed

- The Coriolis station and both buoys now use Oolite's collision sizes, about
  779 m and 59 m instead of 500 m and 10 m. As a result, NPC ships keep further
  from the station, ships placed near the station appear a little further out,
  an arrival very close to the witchpoint lands slightly further from the
  buoy, and the station and buoys reach the scanner edge a little sooner.
- A ship your lasers bring to zero energy is now destroyed: it disappears from
  the view and the scanner, and an ident lock on it ends with "Target lost.".
- The ship's clock at the top left of the flight view is now drawn at the same
  smaller size as the Hyperspace line beneath it, closer to Oolite, and the
  two lines now fit together in the top-left corner.
- Laser shots are now drawn as glowing beams instead of a thin line. Each has
  a white-hot core inside a soft halo in the laser's colour (red pulse, yellow
  beam, blue mining, magenta military), half as wide and half as bright as
  Oolite's beam. A shot
  shimmers and fades over its brief life and looks like one beam from every
  angle, and a distant shot stays visible as a thin line.
- Flight messages now appear at once, each for its own time as in Oolite. The
  "Hyperspeed mass-locked." reply to J shows at once for 1.5 s instead of
  waiting behind first-use hints. Up to two message lines are shown with the
  newest at the bottom, each fades out over its last second, and the same
  message repeated within 6 s is shown once. The extra "Mass locked" notice
  when a mass lock begins is gone; Oolite has none.
- Credits are now shown as ₢, Oolite's credit sign, everywhere (for example
  "100.0 ₢"). The status and home screens name the ship "Cobra Mark III", as
  Oolite does, and the status screen shows the kill count after the rating
  ("Harmless (0)").
- A new commander now starts as in Oolite: the ship's clock reads
  2084004:20:13:23 and the hyperspace target is Lave, the start system, so
  the Hyperspace line on the flight view and the status screen name Lave
  instead of "(Unknown)". Jumping to the system you are in is still refused.

### Fixed

- The station's mass lock now ends strictly inside the scanner range, as in
  Oolite: a ship exactly 25,600 m from the station centre is no longer
  mass-locked, so the torus drive engages there.
- The forward view now has Oolite's field of view. Oolite spreads its 57.2°
  view across the width of any window wider than 4:3; Wegolite spread it from
  top to bottom, so at 16:9 it showed about 88° across and everything ahead
  looked about 1.78 times smaller than in Oolite. Ships, stations and planets
  ahead now appear at Oolite's size. In a window narrower than 4:3 the view
  keeps the height it has at 4:3, and the scanner's forward-view lines narrow
  with the view, as in Oolite. The menu scene's camera now uses Oolite's
  framing for menu screens (not visible yet: the title screen covers it).
- The condition light now follows Oolite's alert rule from the launch on
  instead of staying green: it is yellow while mass-locked, including during
  the launch while the station mass-locks the ship, and red when a ship
  attacks you, your energy runs low, the cabin overheats or you fly within
  4 km of a planet or sun surface; otherwise it is green. It is green only
  while docked.
- Starting a hyperspace countdown no longer pushes the older messages up a
  line: the countdown is shown in place on the bottom line, as in Oolite. After
  you cancel the countdown, no out-of-date countdown line is left on screen.
- A message shown when you dock, such as "Docking computers engaged", now
  times out while docked, as in Oolite, instead of waiting and appearing after
  your next launch.
- The market's legality column is now Oolite's Legal column. Slaves, narcotics
  and firearms show "Im", Oolite's mark for goods that may be imported but not
  exported; Wegolite showed "Ex", which in Oolite means the opposite.

## [0.4.0] - 2026-11-16

This release changes the save format (version 4, laser mounts) and the default
keys; see **Compatibility** under Changed. Saves from 0.3.0 are upgraded on
load, but 0.3.0 cannot load a save written by 0.4.0.

### Added

- In a test session (`?test=1&traffic=1`) NPC ships can now fly with Oolite's
  flight model and native steering (idle, tumble, fly to destination, face,
  intercept, attack, flee, escort and avoid collision). A new test hook member,
  `spawnTestFlyers()`, puts a Shuttle flying to the station, a Viper
  intercepting you and an Adder fleeing you into the world, and marks the
  session as test-tainted so nothing is saved. In normal play the ships still
  stay where they are placed.
- Contributors can run the 20-seed NPC flight acceptance run with
  `npm run test:acceptance` (inside the test container). It is a separate Vitest
  config, outside `npm test`, `verify` and `verify-full`, and checks twelve
  scripted ships per seed for stuck or frozen ships, hull and station-sphere
  crossings, repairs and AI faults against the thresholds committed before the
  flight port. Its detectors are unit-tested in the default suite.
- The content build now compiles nine Oolite NPC ships for the six traffic
  roles (Viper, Adder, Moray, Cobra Mk I, Sidewinder, Mamba, Krait, Gecko and
  Shuttle), with their models, WebP textures and role records. They are loaded
  only on demand, so the first load is unchanged, and they do not appear in the
  game until ships are placed in space.
- Inert NPC ships of the six roles (traders, pirates, police Vipers, hunters,
  shuttles and scavengers) now sit in each system after a launch and after a
  hyperspace arrival. They do not move yet, and they show on the scanner
  (police Vipers in purple, others in yellow). Like Oolite's ships they lock the
  torus drive within 25.6 km and block a hyperspace jump that completes right
  beside them. They are not saved, and loading a game rebuilds the same ships.
- The inert NPC ships are drawn with their Oolite models. A ship type's model
  downloads only when a system needs it and only once your ship is in flight, so
  the first load stays as small as before; until a model arrives the ship still
  shows on the scanner.
- Lasers can be bought at the F3 outfitting screen for each of the four mounts
  (forward, aft, port and starboard): pulse, beam, mining and military, with
  Oolite's prices, tech levels and trade-in. Choosing a laser opens the facing
  selection, which shows what is fitted on each facing; a replaced laser is
  refunded at its full price, and Remove Laser frees a facing and refunds the
  laser. The F5 status screen lists each fitted laser ("Forward Pulse Laser").
- The flight HUD's shield, energy-bank, laser-temperature and cabin-temperature
  gauges now show live values: the forward and aft shields, the four energy
  banks (the bottom bank fills first), the laser temperature of the current
  facing and the cabin temperature, which reads 60/256 on a new game.
- A refused shot now shows Oolite's "Weapon system overheated." or "Weapon
  system inactive (no energy left)." on the message line, and the ident system
  shows "Ident system active.", "Ident system locked onto" the ship's name,
  "Target lost.", "Ident system deactivated." and "Missiles on safety.". Each
  message appears at most once per second, so a held fire key cannot flood the
  line.
- Four cockpit views: 1 or F1 looks fore, 2 or F2 aft, 3 or F3 port and 4 or F4
  starboard, each from Oolite's view position on the Cobra. Lasers fire with A
  from the mount of the view you are looking along, with a drawn shot (red for a
  pulse laser, yellow for a beam laser, blue for a mining laser and magenta for
  a military laser), Oolite's heat cut-out and its messages. R engages the ident
  system, which frames the ship in your sights and names it on the message line;
  U drops the lock, and Q targets the station.

### Changed

- `p` alone pauses now: Escape no longer pauses (it stays Back in the station
  screens, the galactic chart and the save screen). `r` no longer targets the
  station, which moves to `q`. Saved key settings at the old defaults are
  updated automatically and customised keys are kept.
- A torus jump (`j`) refused under mass lock now shows "Hyperspeed mass-locked."
  as Oolite does, instead of "Torus disengaged". "Torus disengaged" is shown
  when you stop a running torus drive, and a running drive that mass lock stops
  shows "Hyperspeed mass-locked." as in Oolite.
- A hyperspace jump that completes within about 7.18 km of a Coriolis station
  is now refused as blocked (it was about 6.75 km). The station's mass is now
  the one Oolite computes from its model, including the faceplate, tris and dock
  parts, instead of an older figure from an Oolite source comment.
- Saves now use a new save format that records where the game is in its
  sequence of local worlds, so a loaded game continues exactly as the session
  that saved it would have. Saves from earlier versions are upgraded when they
  are loaded, and the next save uses the new save format. **Compatibility:** an
  older version of Wegolite keeps a save written by this version untouched but
  cannot load it.
- Saves now record the laser fitted to each of the four mounts (fore, aft, port
  and starboard). A new game starts with the Cobra's standard pulse laser on
  the fore mount and nothing on the other three. **Compatibility:** saves from
  earlier versions are upgraded when they are loaded and get the Cobra's
  standard fore pulse laser, so nothing is gained or lost against the stock
  ship; an older version of Wegolite keeps a save written by this version
  untouched but cannot load it.
- Opening the galactic chart (F6) in flight no longer pauses the game: the
  ship, the other ships and a running hyperspace countdown keep going behind the
  chart, as in Oolite, and docking or arriving behind the chart closes it.
  Opened while docked, the chart behaves as before.
- For contributors: `docker compose run --rm verify`, `verify-full` and the
  Pages build now check the built bundle (`npm run check:dist`) for the
  dev-only AI harness and the Oolite AI library, and fail when one is present
  or when no build output exists.

### Fixed

- A hyperspace arrival whose new local world cannot be created (only a
  hand-edited save at the maximum world epoch can cause this) no longer leaves
  the previous system's ships in the destination, drawn, on the scanner, locking
  the torus drive or blocking a jump.
- The first-use hint "Torus drive: press J to engage" is no longer spent right
  after a launch while the ship is still inside the station's mass lock. Before,
  on some launches (depending on how the frames fell) it appeared too early and
  never came back; now it waits until the lock has been checked in flight.

## [0.3.0] - 2026-11-11

### Added

- Visual placeholders on the flight HUD for the remaining Oolite dashboard
  gauges (`FWD`, `AFT`, `CT`, `LT`, `ALT`, `MISS` missile pylons, and `E1`–`E4`
  energy banks) alongside the live `FUEL`, `SPD`, `ROLL`, and `PITCH` gauges.

### Fixed

- The flight scanner and dashboard instruments now match Oolite's layout and
  projection: red oval grid with 5 km range graduation ticks and forward
  field-of-view cone lines, forward contacts plotted in the upper half of the
  disc, lollipop markers with translucent vertical stalks and solid rectangular
  caps at the contact's elevation (green for the station, yellow for the
  navigation buoy and witchpoint beacon), and `FUEL`, `AEGIS`, `COMPASS`, and
  `SPD` / `ROLL` / `PITCH` (with yellow diamond indicators) aligned on the
  scanner's horizontal band.

### Changed

- The docked `Home` screen is now a three-column station berth and arrival
  report dashboard (`Service & Berth — Bay 04` with one-click fuel top-up and
  jump range readout, `Cargo Hold Manifest` with local price deltas against
  the galactic average, a vector Coriolis Docking Bay 04 viewport, `System
Arrival Report`, and `Local Market Highlights`).
- The navigation buoy in front of the station and the beacon at the witchpoint
  are now Oolite's own buoy model with its flashing lights, slowly tumbling.
  They were a plain turquoise marker before. The first load grows by about
  1.6 MB.

## [0.2.0] - 2026-11-10

Two changes in this release are not backward compatible:

- The ship and station models now need a browser that decodes WebP. Every
  current Chrome, Firefox and Safari does.
- A save that holds four missiles cannot be read by 0.1.0, which allowed
  three. Saves written by 0.1.0 load in this release unchanged.

### Added

- A system information card when hovering a marker on the F6 galactic chart,
  including the planet description and distance from the current system.
- Mouse-wheel zoom and drag-to-pan on the F6 chart.
- A clickable, F-key-ordered station tab strip with an Interfaces screen.
- A "High-quality graphics" setting, off by default. It follows Oolite's
  rendering more closely: sun-angle shading that makes the planet read as a
  sphere, muted colours, soft layered clouds, an atmosphere haze with a thin
  coloured rim, and nebulae in the sky. The default rendering is unchanged.
- A coverage-free `npm run test:fast` script for quick local unit runs;
  `npm run test`, the one `verify` uses, keeps the measured coverage thresholds.

### Changed

- The docked station, F6 chart and F2 Save/Load screens share one two-line
  footer: live key hints above a single status line. The footer height no
  longer changes when a confirmation or save notice appears, and every key
  label follows a rebound key.
- The F6 chart and F2 Save/Load headers show the live credit balance instead of
  a static key label.
- The station footer no longer repeats the screen-switch key list already shown
  in the tab strip.
- The game downloads about 0.7 MB less at start: it now loads only the two
  ship records it uses instead of the whole ship catalogue.
- The first load is about 13 MB smaller: the ship and station textures are
  served as WebP (6.3 MB) instead of PNG (19.7 MB). The diffuse and specular
  maps are lossy at quality 90 and the normal maps are near-lossless, so the
  picture is not exactly the previous one, but no difference is visible in
  side-by-side screenshots. A browser without WebP support can no longer load
  the models; every current Chrome, Firefox and Safari has it.
- The Cobra has four missile pylons, as in Oolite and the original Elite. A new
  commander still starts with three missiles and can buy the fourth on the F3
  screen. Existing saves are unaffected.
- For contributors: the GitHub Pages deploy now runs only after the `verify`
  workflow passes on `main`, and publishes the commit that run checked. It used
  to publish every push, passing or not.
- Highlights on the Cobra and the station now take their colour from Oolite's
  specular maps, as Oolite does. Before, only the map's strength channel was
  used and every highlight was white.
- The game no longer redraws the scene while docked or paused. The image does
  not change in those states, so it is drawn once and the GPU is left idle,
  which lowers power use and fan noise on the station screens.
- The e2e loop is faster: the WR-04 fault-seam spec now runs from its own
  `playwright.seams.config.ts` via `npm run test:e2e:seams`, so ordinary and
  targeted Playwright runs (including the `verify` fast gate) no longer build
  the test-only Vite bundle. Set `WEGOLITE_REUSE_PREVIEW=1` to reuse a long-lived
  preview in the local loop; CI keeps preview reuse off.
- Guard tests now lint their probes through one shared ESLint Node API instance
  instead of spawning `npx eslint` for each assertion, removing most of the unit
  stage's repeated ESLint program builds. Assertions and coverage are unchanged.

### Removed

- The redundant F7 system-data screen. The F6 hover card now carries the same
  fields and planet description.

### Fixed

- Starting a New game no longer deletes the previous save when the game then
  fails to load. The old save is replaced only once the new game has started.
- A failure while starting a game always shows the error screen. Some failures
  used to leave the title screen up with buttons that did nothing.
- Settings saved by a newer version of the game are no longer overwritten by
  an older version opened in the same browser.
- The fixed document disclaimer now stays visible and clickable under the F6
  chart and F2 Save/Load screens, not only under the docked station. Every
  station footer ends exactly at the disclaimer's top edge, with the reserved
  height measured at runtime instead of a fixed gap.
- The F6 chart plot is no longer partly hidden under the footer; the canvas and
  the station and Save/Load content end above it at 1280x720.
- The station footer no longer covers the bottom of long Market and Manifest
  lists; the screen scrolls above it.
- The docked shell now covers the full viewport, so the planet no longer shows
  through the strip reserved for the document disclaimer.
- The F6 hover card now places its description and distance beside the pointer
  without clipping at the overlay edges.

## [0.1.0] - 2026-11-08

The first public release: launch from Lave, manual docking, the docked market
and outfitting screens, hyperspace within the first galaxy, and saves. This
file was started after it, so its changes are not itemised here.
