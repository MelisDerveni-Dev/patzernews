# PatzerNews: project plan and status

Updated 2026-12-05. Defense: within a week.

## Decisions made
| Question | Decision |
|---|---|
| Name / language | PatzerNews, English |
| Reader | Club player 1200–2000 who follows elite chess casually (SPEC.md) |
| Cadence | Biweekly (every other Monday) |
| Agents | Claude Code subagents (`.claude/agents/`), run with `/new-issue <n>` |
| Hosting | GitHub Pages, static site, zero dependencies |
| Domain | Free `.me` from GitHub Student Pack (Namecheap) |
| Mailing | Buttondown free tier (double opt-in, custom domain) |
| Approval | PR merge publishes the web edition; email is sent by hand in Buttondown |
| Superpowers | Methods adopted, plugin not installed (research/SUPERPOWERS.md) |
| Deck | Web slides: https://claude.ai/artifact/XV5ycZDDqnto4jxnqYT1Yy |

## Status
- [x] Reader research → research/READERS.md
- [x] SPEC, CONTRACT, STYLE
- [x] Validator + 26 tests (shape, voice, audience, sources, added-nothing, guard hook, collector)
- [x] Collector (6 feeds + Lichess broadcasts, standings from PGN), verified on a real run
- [x] 8 agent briefs + `/new-issue` orchestrator + WebFetch log hook + data/ guard hook
- [x] Site build (index, issue, archive, about, privacy, RSS, 404), email export, link checker
- [x] GitHub Actions: checks on PRs, deploy on merge
- [x] Defense deck (16 slides, speaker notes)
- [x] Studio (lecture slide 11): local control panel, `npm run studio`. Runs the newsroom + collector, schedule (every 14 days, draft expires 14:00 on issue day), live agent activity, edit with length counters, rewrite requests, web + email preview, link check, test email, approve gate (practice mode by default)
- [ ] **You:** claim domain, create GitHub repo, enable Pages, DNS (README.md steps 1–3)
- [ ] **You:** Buttondown account, sending domain, SPF/DKIM/DMARC pass (steps 4–5)
- [ ] Practice issues #1, #2, #3 via `/new-issue` in a new session, each reviewed
- [ ] Fill the deck's placeholders: name, course, date, checklist rows, final WCC result
- [ ] Launch: open sign-up after the checklist passes
