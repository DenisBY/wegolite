---
created: 2026-12-01T18:00:00.000Z
title: Port Oolite's comm log window (comm_log_gui)
source: Phase 23 D-10 (CONTEXT.md, 2026-12-01); recorded by plan 23-13
area: render
severity: minor
files:
  - src/render/hud/messages.ts (a second, permanent row store beside the message rows)
  - src/render/hud/draw.ts (the comm log rectangle, its background and rows)
  - src/app/hud-model.ts (the comm log rows in the HUD model)
  - src/app/session/event-router.ts (the `commsMessage` arm already builds the line)
  - src/input/bindings.ts (Oolite's comm log key, `n_key_comms_log`, "`")
  - src/persistence/ (Oolite saves the log as `comm_log`)
  - FIDELITY.md (the "Comm log window" row turns faithful)
audit_acknowledged:
  milestone: v2.4
  at: 2026-12-13
---

## Problem

Oolite keeps a comm log beside the message rows. Every comms message the player
receives is written twice: once into the message area for 4.5 s
(`showGUIMessage:` in `text_comms_color`) and once, with no fade time, into the
comm log window `comm_log_gui` (`Universe.m:6386`, `printLongText:... align:GUI_ALIGN_LEFT
... addToArray:[player commLog]`). The window is defined in `hud.plist:381-390`
(216 x 132 units at x -156, y -68, 12-unit rows, alpha 0.75, a translucent blue
background, `automatic = yes`), and:

- each hyperspace arrival writes a white header line "<system name> <clock>"
  (`Universe.m:1188-1193`);
- with `automatic` on, a new message shows the window for 6 s
  (`showCommsLog:6.0`, `Universe.m:6388-6389`), which then fades out
  (`Universe.m:6393-6398`);
- the comm log key (`n_key_comms_log`, the backquote) shows it for 1.5 s
  (`PlayerEntityControls.m:3688-3692`);
- the log is trimmed (`kCommLogTrimThreshold`, `PlayerEntity.m:4462-4475`) and
  saved with the commander (`comm_log`, `PlayerEntity.m:855-858`).

Wegolite shows comms in the message rows only (plan 23-13, D-09) and has no comm
log (D-10: it is not part of Phase 23). FIDELITY.md records the absence in its
"Comm log window" row.

## Where the messages already come from

`createHudMessages` in `src/app/session/event-router.ts` handles the sim's
`commsMessage` event: it names the sender, expands the text from the compiled
`comms.json` (`expandComms`, `src/ui/comms-text.ts`) and posts
`"<displayName>:\n <text>"` for 4.5 s with the `"comms"` tone. A port adds the
second write there, into a comm log store that never fades, and the arrival
header in the hyperspace flow.

## Fix

1. Add a comm log store (rows wrapped with `wrapMessage` against the comm log's
   own width, kept without a time, trimmed as Oolite trims).
2. Draw the window at `hud.plist`'s rectangle with its background and alpha,
   shown for 6 s after a message when automatic and for 1.5 s on the key.
3. Write the arrival header on every hyperspace arrival.
4. Decide with the owner whether the log is saved (Oolite saves it; Wegolite's
   save schema has no field for it yet).
5. Turn the FIDELITY.md "Comm log window" row to faithful.
