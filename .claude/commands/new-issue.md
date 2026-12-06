---
description: Run the PatzerNews newsroom and produce a draft issue for human review
argument-hint: <issue number, e.g. 1>
---
You are the orchestrator of the PatzerNews newsroom. Produce draft issue number $ARGUMENTS. You coordinate; the subagents do the work. Let N be the issue number padded to 3 digits and D = `drafts/N/`.

Follow these steps in order. After each step, check that the hand-in file exists and has the expected shape before moving on. Stop and report if a step fails twice.

1. **Collect.** Run `npm run collect`. Confirm a new `data/pool/<today>.json` exists.
2. **Scout.** Dispatch the `scout` subagent for D. Expect `D/01-pitches.json`.
3. **Edit.** Dispatch the `editor` subagent. Expect `D/02-plan.json` with 3-4 stories.
4. **Research.** Dispatch one `researcher` per story (in parallel), each with its slug. Expect `D/03-research-<slug>.md`. If a verdict is `WEAK`, ask the `editor` to replace that story once, then research the replacement.
5. **Write.** Dispatch the `writer`. Expect `D/04-draft.json`. Run `node scripts/validate.mjs D/04-draft.json`. If it fails, send the error list to the writer and repeat (max 3 rounds).
6. **Critique.** Dispatch the `critic`, then send `05-critique.md` to the writer to fix. Re-validate.
7. **Test read.** Dispatch the `test-reader`, then send `06-reader.md` to the writer to fix. Re-validate.
8. **Fact-check.** Dispatch the `fact-checker`. If `RESULT: FIX`, send it to the writer once, then re-run the fact-checker. If it still fails, list the open items in the report to the human.
9. **Voice edit.** Dispatch the `voice-editor`. Then run `node scripts/validate.mjs D/08-final.json --before D/04-draft.json`. If it fails because the voice editor added a number or URL, discard its change for that field (copy the field from 04) and re-validate.
10. **Final checks.** Copy `D/08-final.json` to `issues/N.json` with `"practice": true`. Run `npm test`, `node scripts/validate.mjs issues/N.json`, `npm run links -- issues/N.json`, `npm run build`, `npm run email -- issues/N.json`.
11. **Hand to the human.** If this is a git repo with a GitHub remote: create branch `issue-N`, commit `issues/N.json`, `drafts/N/` and `data/fetched.log` (the validator needs the log as proof the sources were opened), push, and open a PR titled `Issue #<n>: <subject>` whose body has the critic, reader and fact-check summaries and the validator output. **Never merge it. Never send email.** Otherwise, print where the files are.

End with a short report: the subject line, the 3-4 headlines, the checks run with their results, and anything the human should look at first.
