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
- `npm run studio`: the local control panel on 127.0.0.1:4321 (scripts/studio.mjs): runs the newsroom and collector, keeps the schedule, review/edit/test/approve. Settings in studio.config.json; secrets in .env

## Rules
- Never send email or merge an issue PR. The human does both, with Studio's Approve button or by hand. Never press Studio's buttons or call its endpoints for them.
- Practice mode (`studio.config.json`) is switched off by the human editing the file, never by an agent.
- `data/` is written only by code (collector + WebFetch hook); a hook blocks agent writes there.
- A rule that matters goes into `src/validate.mjs` with a test that fails without it and a test that must still pass.
- No secrets in the repo. `BUTTONDOWN_API_KEY` lives in the environment / GitHub secrets only.
- Zero runtime dependencies. Keep it that way unless there's a strong reason.
