# Issue contract

One issue = one JSON file in `issues/NNN.json`. `src/validate.mjs` enforces every rule here and `test/validate.test.mjs` proves it.

```jsonc
{
  "number": 1,                       // integer ≥ 0, matches file name
  "date": "2026-12-07",              // YYYY-MM-DD
  "practice": true,                  // true until launch
  "subject": "…",                    // 10–70 chars, email subject
  "preheader": "…",                  // 10–110 chars, inbox preview text
  "intro": "…",                      // 10–60 words
  "stories": [                       // 3–4 items
    {
      "slug": "world-championship",  // kebab-case, unique
      "tournament": "FIDE World Championship 2026",
      "headline": "…",               // 10–90 chars
      "body": "…",                   // 40–130 words; blank line = new paragraph
      "why": "…",                    // 10–45 words: our take, why it matters
      "watch_url": "https://…",      // where to replay/watch
      "standings": [                 // optional, ≤ 8 rows, FROM COLLECTED DATA ONLY
        { "player": "…", "score": 5.5 }
      ],
      "sources": ["https://…"]       // 1–4 URLs, every one actually fetched
    }
  ],
  "move": {                          // the "Move to remember"
    "story": "world-championship",   // must match a story slug
    "title": "…",                    // 5–80 chars
    "text": "…",                     // 20–80 words
    "url": "https://…",              // board/game link, fetched
    "fen": "…"                       // optional: the position as FEN, drawn as a board diagram
  },
  "horizon": [                       // 2–5 upcoming events
    { "name": "…", "start": "YYYY-MM-DD", "end": "YYYY-MM-DD",
      "why": "…",                    // 5–30 words
      "url": "https://…" }
  ]
}
```

## Checks (lecture slide 20)
| Check | Catches |
|-------|---------|
| Shape | missing field, wrong type, wrong length/count |
| Voice | emoji, first person singular, hype words |
| Audience | defining terms the reader already knows ("Blitz is a…") |
| Sources | a URL that neither the collector nor an agent's WebFetch actually opened (the log is written by a hook, not by the agent) |
| Links | a page that no longer loads (`npm run links`) |
| Voice editor | the polished text added a URL or a number the draft did not have |
