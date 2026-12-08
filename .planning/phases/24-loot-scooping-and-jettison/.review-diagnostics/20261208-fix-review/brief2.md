# Phase 24 narrow review of the code-review fixes

You are an independent reviewer. Phase 24 (loot, scooping, jettison) of Wegolite, a faithful browser reimplementation of Oolite with a deterministic simulation under `src/sim/`, had a code review. Seven findings were fixed. Review ONLY the fix diff and what it can break:

    git -C /home/opencode/git/wegolite diff d816cb4d c99aa6b7
    git -C /home/opencode/git/wegolite log --reverse d816cb4d..c99aa6b7

The findings and the intended fixes are in the section "Accepted (to fix)" of `.planning/phases/24-loot-scooping-and-jettison/.review-diagnostics/20261208-code-review/triage.md` (readable with `git show d816cb4d:<path>`), and the fixer's report is `.planning/phases/24-loot-scooping-and-jettison/24-REVIEW-FIX.md` (`git show f4db5f16:<path>`). Treat both as claims to check, not as facts.

## What to check
1. **F1 (1a034f48), Alien Items are an ordinary good.** Can any good the player can hold still be refused by a save, a load, the docking merge, the sale or the F5 and F8 screens? Is anything left that assumes 16 goods? Is the market row as in Oolite for a good without stock?
2. **F2 (2b7ff9d5), `canCollide`.** Is the predicate Oolite's (`ShipEntity.m:1858-1876`)? Is it applied at every place where Wegolite has a counterpart of Oolite's use of it, and nowhere else? Does an existing lock on a pod taken in tow stay, as in Oolite? Can a pod keep `TRACTORED` after its tow ended and so become untouchable?
3. **F3 (93ac32da), the jettison confirmation.** Is there still a way to throw out a commodity the prompt did not name, outside the recorded 10 s confirmed window?
4. **F4 (45c2d74f)** lets a tow without scoop facts go. Can it let go a tow in ordinary play that should continue?
5. **F5 (2f056b5b), records only.** Are E-356 in `FIDELITY.md` and its PROJECT.md row accurate?
6. **F6 (88ddd41c), `available` counts to 200.** Does any reader of `available` or `capacity` now decide wrongly?
7. **F7 (8ee8bfd1), the ejected line.** A pod removed in the tick that threw it out left without its "... ejected." line, because the app looked it up in the world afterwards. The event now carries the commodity. (F7 came later and is not in the triage or the fix report.) Is it right for every producer and reader of `podEjected`?
8. **Tests.** Does each new test fail without its fix, and test behaviour? **Determinism:** does any fix change random draws, iteration order or saved state?

## Judgements asked for
Give a short verdict on each under "## Points", with your reasons. No answer is presumed.
- **J1.** A trader pays pirates off with several pods, 0.75 s apart, and docks or jumps before the last one. Oolite's delayed calls retain the departed ship, so the remaining pods still appear where it left (`src/Core/Scripting/OOJSShip.m:2186-2188`, `src/Core/Entities/ShipEntity.m:10866-10990`). Wegolite drops them. The project's rule is that Oolite is the default, and a divergence must be clearly better. Should Wegolite keep its behaviour, or follow Oolite?
- **J2.** E-356 now also names the destroyed ship whose break-up did not release its hold. Is the record accurate (`ShipEntity.m:7825`, `7939`, `7986-7989`, `7930`)?

The "HIGH DEMAND" hint for Alien Items on the docked home screen is an owner decision (2026-12-08): not a finding.

## How to read files (mandatory)
- Never clone or copy the repository. Read with `git -C /home/opencode/git/wegolite show c99aa6b7:<path>`, search with `git -C /home/opencode/git/wegolite grep -n <pattern> c99aa6b7 -- <paths>`.
- Oolite reference: `git -C /home/opencode/git/oolite show 7437f22:<path>`. Never fetch from the network.
- Do not open other reviewers' reports in `.review-diagnostics/20261208-fix-review/` or `.review-diagnostics/20261208-calibration-subq/`.
- Scratch files only under `/tmp/gsd-review-24-fix/<your-name>/`; delete that folder before you finish.
- Read-only: modify no tracked file, do not commit. Running tests is not required; if you run one: `docker compose run --rm test npx vitest run <file>`.

## Output format
Print the whole report as your final message, in English Markdown. Do not write it to a file.
- "## Method" (2-4 lines).
- "## Findings": each **HIGH|MEDIUM|LOW — title**, with evidence (file:line at c99aa6b7, and the Oolite file:line where relevant), a concrete failure scenario and a fix. Only defects of this diff, or ones it leaves open in its own subject; not style. Verify each before you report it; a false positive costs more than a missed LOW.
- "## Points": J1 and J2.
- "## Verdict": BLOCKING (any HIGH) or NON-BLOCKING, with a one-line count.
- The last line exactly: "FINDINGS: <n>".
