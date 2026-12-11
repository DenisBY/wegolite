# Deferred items (Phase 26)

## Deferred Items

- The GalCop Fine e2e spec rejects a multi-word species in the fine sentence (found by plan 26-18's verify-full)
  status: fixed by the orchestrator after 26-18 (`[^.]+oids` in both regexes, test only)
  **What:** `tests/e2e/law-docking.spec.ts` matches the fine sentence "...clean up after the [6]oids." with
  `\S+oids` (lines 158 and 290). The species comes from the compiled labels, which hold multi-word entries
  (`src/content/generated/labels.json`: "talking tree"), and the sentence is drawn with `Math.random`
  (`src/app/session/event-router.ts:339`), so the spec fails whenever the draw gives such a species:
  "You have been fined 700.0 ₢, and are forced to clean up after the talking treeoids." The game's text is
  right (Oolite's own expansion); the regex is too narrow.
  **Evidence:** verify-full at `a9bf147e` failed only this case (201 passed, 1 failed); the spec alone with
  `--repeat-each=8` at the same commit gave 31 passed and 1 failed, the other case (line 158) with the same
  species. Neither the spec nor the code it covers changed in Phase 26 (they date from Phase 25, `f72a77eb`,
  `78592daa`).
  **Proposed fix (test only):** `\S+oids` becomes `[^.]+oids` in both regexes; or a fixed `commsRandom` for the
  spec. Not applied by 26-18: outside its scope, and a test change goes to the orchestrator.
- Review-runner logs are tracked in git (found by plan 26-18's provenance check)
  status: open
  **What:** `git ls-files` lists 17 files under
  `.planning/phases/23.1-pirates-fire-and-the-switch-on/.review-diagnostics/` (`err-*.log`, `runner.log`),
  which the commit rules keep out of the repository. They are reviewer logs, not Oolite output, so the
  licence check is unaffected. Not removed by 26-18 (another phase's files).
