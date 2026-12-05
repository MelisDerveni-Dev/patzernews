# PatzerNews: spec

## Reader (one sentence)
A club player rated roughly 1200–2000 who follows elite chess casually and wants, every two weeks, to know what happened in the big tournaments, why it mattered, and one move worth learning from, in under five minutes.

**They already know:** the rules, ratings, the top ~20 players, what rapid/blitz/classical/tiebreaks/Swiss/round-robin mean. **Don't explain those.**
**They don't know:** what happened in the event, which games mattered, why a result changes anything (qualification, rating milestones, title races).

## Cadence and length
- Every two weeks (biweekly), on Monday.
- About 4 minutes to read: intro ≤ 60 words, 3–4 stories, each ≤ 130 words.

## Issue structure
1. **Intro:** the one-line headline of the fortnight.
2. **Stories (3–4):** one tournament each: headline, what happened, *Why it matters* (our take), source links, link to watch/replay.
3. **Move to remember (1):** one instructive moment from one of the stories, with a board link.
4. **On the horizon (2–5):** events starting in the next 14 days, with dates and one line on why to watch.

## Rules (enforced in code, see CONTRACT.md)
- Every story cites at least one source, and every cited URL was **actually fetched** by an agent or by the collector.
- Every link loads (HTTP < 400).
- No emoji, no first-person singular, no banned hype words.
- No talking down: no definitions of terms the reader already knows.
- Numbers (scores, standings) come from collected data, not from the model's memory.
- Practice mode: until launch, issues are marked practice and nothing is emailed to the list.

## Human gate
Drafts arrive as a GitHub pull request. **Merging is the only way to publish.** Emailing is a separate, manual click in Buttondown.

## Out of scope (v1)
Live coverage, deep game annotations, opening theory, women's/junior/open circuits unless the story is big, chess politics, cheating coverage unless it changes results, paid tiers, social posting.

## Rejected ideas
- **Daily:** too thin and too much approval load for one person.
- **listmonk + own server (lecture setup):** needs a VPS; GitHub Pages + Buttondown does the same job for free.
- **Astro/React site:** a small Node generator is enough; zero dependencies means nothing to break.
- **Fully automatic sending:** violates "a person on the send button".

## Build order (7-day plan, lecture slide 42)
| Day | Goal | Done when |
|-----|------|-----------|
| 1 | Decisions, contract, site | Hand-written sample issue renders and validates |
| 2 | Domain + Buttondown + Pages | Test email lands in inbox, SPF/DKIM/DMARC pass |
| 3 | Collector + agents | `/new-issue` produces a draft PR with sources |
| 4 | Checks | Code rejects a bad draft (tests prove it) |
| 5 | Practice | 3 practice issues reviewed |
| 6 | Launch + deck | Launch checklist audited with evidence |
| 7 | Defense | |
