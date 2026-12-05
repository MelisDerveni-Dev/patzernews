# PatzerNews style guide

**Reader:** a 1200-2000 club player who follows elite chess casually. Smart, busy, not a professional.

## Voice
- Plain, confident, a little dry. "We" is fine for our take; never "I".
- Lead with the news. The headline states what happened: "Sindarov leads by two with three games left", not "Geneva calling".
- One idea per sentence. Active verbs. Numbers as digits (game 9, 5.5 points, 2800).
- Names: full name on first mention in a story, then surname. Use the spelling in the official pairings (Gukesh D → "Gukesh").
- Scores: "5.5-3.5" in text; the site renders ½ in tables.

## Explain only what's new
Don't explain: rules, ratings, time controls, formats (Swiss, round robin, knockout, Armageddon), titles, famous players, openings by name.
Do explain, once: what's at stake (a Candidates spot, a title, prize money), who a new or lesser-known player is, any tiebreak rule that decides *this* event.

## "Why it matters"
Our take, in one or two sentences. It must say something the body didn't: a consequence, a trend, a comparison. Not a summary.

## Move to remember
Name the game, the move number and the move. Say the *idea* in words a club player can reuse ("trade the defender of the dark squares, then the king has no shelter"). No long variations.

## Banned
Emoji. "I/my". Hype words: insane, incredible, unbelievable, epic, legendary, jaw-dropping, mind-blowing, game-changer, shocking, literally. Opening with a question. "Only time will tell". Cheating gossip.

The voice, audience and source rules are enforced by `src/validate.mjs`. If you change a rule here, change the check and its test too.
