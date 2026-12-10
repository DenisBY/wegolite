---
status: testing
phase: 25-police-legal-status-bounty-and-rating
source: [25-VERIFICATION.md]
started: 2026-12-10T07:24:43Z
updated: 2026-12-10T07:24:43Z
---

## Current Test

number: 1
name: Police Viper flashers lit in flight
expected: |
  Eight purple and magenta lights on each police Viper hull while the police AI has the lamps lit; they go out after the fight
awaiting: user response

## Tests

### 1. Police Viper flashers lit in flight
expected: Eight purple and magenta lights on each police Viper hull while the police AI has the lamps lit; they go out after the fight
result: [pending]

### 2. Fire on a trader near a patrol and watch the offence and the police response as played
expected: The shot is seen: police turn on the player, the HUD line reads "Legal status: Offender", police comms appear, F5 shows Offender (7)
result: [pending]

### 3. Kill a wanted pirate
expected: The bounty message with the new balance appears at the kill and the credits rise by 10 x bounty; the rating row on F5 advances at the tally thresholds
result: [pending]

### 4. Dock as an offender the police marked for fines
expected: A noticeable fined block at the top of docked Home with one of Oolite's three fine texts (and the short-money sentence when credits are short) until launch
result: [pending]

### 5. p95 frame time with the flashers on, in a 30 s police fight on the remote GPU
expected: p95 at or below 16.7 ms; settled draw calls within the 80-call budget
result: [pending]

### 6. HUD status line legibility
expected: "Legal status: Offender" and "Legal status: Fugitive" are readable and do not hide the bounty or police lines
result: [pending]

## Summary

total: 6
passed: 0
issues: 0
pending: 6
skipped: 0
blocked: 0

## Gaps
