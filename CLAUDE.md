# PatzerNews

Biweekly chess-tournament newsletter for club players. Agents write, code checks, a human approves.
Decisions: SPEC.md (reader, scope), CONTRACT.md (issue JSON), STYLE.md (voice). Read them before changing anything.

## Commands
- `npm test`: all unit tests (node:test, zero dependencies)
- `npm run collect`: fetch feeds + Lichess broadcasts → `data/pool/<date>.json`
- `node scripts/validate.mjs <issue.json> [--before <file>]`: every code check
- `npm run links -- <issue.json>`: every link must load
- `npm run build`: `issues/*.json` → `site/` (fails on an invalid issue)
- `npm run email -- <issue.json> [--draft]`: email markdown; `--draft` creates a Buttondown draft only
- `/new-issue <n>`: the full newsroom pipeline (see .claude/commands/new-issue.md)

## Rules
- Never send email or merge an issue PR. The human does both.
- `data/` is written only by code (collector + WebFetch hook); a hook blocks agent writes there.
- A rule that matters goes into `src/validate.mjs` with a test that fails without it and a test that must still pass.
- No secrets in the repo. `BUTTONDOWN_API_KEY` lives in the environment / GitHub secrets only.
- Zero runtime dependencies. Keep it that way unless there's a strong reason.
