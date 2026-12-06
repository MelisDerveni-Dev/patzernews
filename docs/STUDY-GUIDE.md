# PatzerNews: study guide

This guide explains the whole project: what each part is, why it exists, and how the parts fit together. Read it top to bottom once, then use it as a reference. Every section points to the real files.

---

## 1. What the assignment asks for

The lecture (*How to build a real product with an agentic IDE*) uses the author's AI newsletter, technic.dev, as its example. The assignment on slides 41–44 asks you to build your own version:

1. Pick a topic and **describe your reader in one sentence**.
2. **Let agents write the drafts, and let code check them.**
3. **Approve every issue yourself** before it goes out.
4. Put it on **your own domain, with double opt-in** sign-up.
5. Run **at least three practice issues** before launch.
6. Pass the **launch checklist** (links open, SPF/DKIM/DMARC pass, privacy page, no secrets in the repo...).

The lecture ends with three rules. Everything in this project serves one of them:

| Rule | Where you see it in PatzerNews |
|---|---|
| Decide who your reader is before anything else | [SPEC.md](../SPEC.md), [STYLE.md](../STYLE.md), the test-reader agent, the "audience" code check |
| Put your rules in code, not just in prompts | [src/validate.mjs](../src/validate.mjs), the two hooks, standings computed from data |
| Keep a person on the send button | Pull request = approval; email is sent by hand in Buttondown |

---

## 2. The big picture

```
 GATHER (plain code)          THINK (agents)                 CHECK (code)            APPROVE (you)          PUBLISH
 ───────────────────          ──────────────                 ────────────            ─────────────          ───────
 scripts/collect.mjs   ──►   scout → editor → researchers ──► src/validate.mjs  ──►  GitHub pull   ──►  GitHub Pages (web)
  6 news feeds                → writer → critic →             check-links.mjs        request:           Buttondown (email,
  Lichess broadcasts          test reader → fact-checker      npm test               you edit,           sent by hand)
  standings from PGN          → voice editor                  (also in GitHub        then merge
        │                         │                            Actions on the PR)
        ▼                         ▼
  data/pool/<date>.json     drafts/NNN/01…08 files  ──────►  issues/NNN.json
```

Hold on to one idea: **each stage hands a file to the next.** The collector writes a pool file. Each agent reads files and writes one "hand-in" file. Code checks the files. You approve a file. Because everything is a file, you can open and inspect any step, and every step can be tested.

---

## 3. Tour of the folder

### Decision documents: the "why" before the "how"
The lecture says start by deciding, not by coding (slide 31), and pin down the shape of your data early (slide 32).

| File | What it is | Why it exists |
|---|---|---|
| [SPEC.md](../SPEC.md) | The reader in one sentence, cadence, issue structure, rules, out-of-scope list, rejected ideas, 7-day build order | Every later decision traces back here. "Rejected ideas" shows the jury you weighed alternatives. |
| [CONTRACT.md](../CONTRACT.md) | The exact JSON shape of one issue, with limits (3–4 stories, ≤130 words each...) | Agents and code agree on one format. Code can only check what has a defined shape. |
| [STYLE.md](../STYLE.md) | Voice rules: lead with the news, explain only what's new, banned words | The writer and voice editor read it. The checkable rules are repeated in code. |
| [research/READERS.md](../research/READERS.md) | What chess readers want, each finding linked to a design decision | Shows the product is based on evidence, and says honestly where the evidence is weak. |
| [research/SUPERPOWERS.md](../research/SUPERPOWERS.md) | Which methods were taken from the Superpowers project | Explains the development workflow (see section 6). |
| [PLAN.md](../PLAN.md) | Decisions table and status checklist | Where the project stands. |
| [CLAUDE.md](../CLAUDE.md) | Instructions Claude Code reads at the start of every session in this folder | The lecture's "give it memory" slide (28): how to run, test, and what never to do. |

### The collector: `scripts/collect.mjs` + `src/collect-lib.mjs`
**What:** a plain Node script that **never calls a model** (lecture slide 7). It downloads:
- RSS/Atom feeds from ChessBase, Chess.com, FIDE, The Week in Chess, the Lichess blog and Chessdom;
- the Lichess broadcast list (`/api/broadcast/top`), keeping only top-tier events (tier ≥ 4);
- each event's **PGN** (the standard chess game file), from which it computes standings.

It writes everything to `data/pool/<date>.json`. With `--add <id>` it fetches specific broadcasts that aren't on the top list into `data/pool/<date>-added.json` (see section 4 for why this mode exists).

**Why it matters:** language models misremember scores, and a wrong score is the worst mistake a chess newsletter can make. So **scores are computed by code from the official game results** (`standingsFromPgn`: 1-0 gives White a point, ½-½ gives each player half, unfinished games are ignored). The writer must copy standings from this file, and the fact-checker compares against it.

**Why the logic is split:** `collect-lib.mjs` holds the *pure* functions (parse a feed, compute standings), which are easy to test without the internet ([test/collect.test.mjs](../test/collect.test.mjs)). `collect.mjs` does the network work.

### The newsroom: `.claude/agents/*.md` and `.claude/commands/new-issue.md`
**What:** eight **Claude Code subagents**. A subagent is a markdown file with a small header (name, description, which tools it may use) and a brief. Claude Code can start it as a separate worker with its own fresh context.

| Agent | One job | Hand-in file | Tools it gets |
|---|---|---|---|
| [scout](../.claude/agents/scout.md) | Find 8–15 possible stories + upcoming events | `01-pitches.json` | Read, WebSearch, WebFetch, Write |
| [editor](../.claude/agents/editor.md) | Pick 3–4 stories, the Move to remember, the calendar | `02-plan.json` | Read, Write (no web) |
| [researcher](../.claude/agents/researcher.md) | Verify ONE story at its sources; every fact gets a URL | `03-research-<slug>.md` | Read, WebSearch, WebFetch, Write |
| [writer](../.claude/agents/writer.md) | Write the issue JSON; later, fix it from notes | `04-draft.json` | Read, Write (no web: can only use researched facts) |
| [critic](../.claude/agents/critic.md) | Tough-editor notes, at most 8 | `05-critique.md` | Read, Write |
| [test-reader](../.claude/agents/test-reader.md) | Reads as a 1600-rated club player with 4 minutes | `06-reader.md` | Read, Write |
| [fact-checker](../.claude/agents/fact-checker.md) | Every claim: OK / WRONG / UNSUPPORTED, with its source | `07-factcheck.md` | Read, WebFetch, Write |
| [voice-editor](../.claude/agents/voice-editor.md) | Polish wording; must add nothing | `08-final.json` | Read, Write |

**Why so many small agents instead of one big prompt?** The lecture's answer (slide 19): *each turn has one small, clear job*, and code checks the shape of every hand-in. A small job is easier to do well and easier to check. Notice how the **tools are restricted**: the writer has no web access, so it *cannot* add facts that weren't researched. That's a guardrail built into the setup.

**Why do agent briefs look like job descriptions?** Slide 18: who you are, examples of problems, what not to do, what to hand in.

**The orchestrator** is [.claude/commands/new-issue.md](../.claude/commands/new-issue.md), a *slash command*. Typing `/new-issue 1` gives the main Claude session an 11-step procedure: run the collector, dispatch each agent in order (researchers in parallel), run the validator between steps, loop fixes back to the writer, then run the final checks and open a pull request. It is told explicitly: **never merge, never send email.**

### The code checks: `src/validate.mjs`
This is the heart of "rules in code". Each check is a function:

| Function | Catches | Example rejected |
|---|---|---|
| `validateShape` | Missing fields, wrong types, length/count limits | A 131-word story body |
| `validateVoice` | Emoji, "I/my", hype words | "An absolutely insane finish 🔥" |
| `validateVoice` (audience part) | Defining terms the reader knows (regex over a `KNOWN_TERMS` list, like the lecture's slide 21) | "Blitz is a fast form of chess." |
| `validateSources` | A cited URL that no code or agent ever opened | A made-up link |
| `diffNewFacts` | The voice editor adding a number or URL | "He scored 7.5 points" appearing in the polish |
| `scripts/check-links.mjs` | Links that don't load: 404/410, server errors, dead hosts. A 401/403/429 is only a **warning** ("blocked a bot, check by hand"), see section 4 | A dead page |

`scripts/validate.mjs` is the command-line wrapper. It also builds the list of opened URLs from the pool files plus `data/fetched.log`.

**Why test what should pass too?** Slide 38. A check that's too strict is also a bug. The tests make sure "Blitz decided the title after four drawn classical games" is **accepted** while "Blitz is a fast form of chess" is **rejected**.

### The hooks: how "an agent can't cite a page it never opened" is enforced
A **hook** is a command Claude Code runs automatically around a tool call. They're configured in [.claude/settings.json](../.claude/settings.json).

1. **PostToolUse on WebFetch** → [scripts/log-fetch.mjs](../scripts/log-fetch.mjs). After any agent successfully fetches a page, the harness (not the agent) appends the URL to `data/fetched.log`.
2. **PreToolUse on Write/Edit** → [scripts/guard-data.mjs](../scripts/guard-data.mjs). Before any agent writes a file, this checks the path. If it's inside `data/`, it exits with code 2, which **blocks** the write.

**Why two hooks?** The first creates trustworthy evidence. The second closes the loophole: without it, an agent with a Write tool could forge the log. This is the lecture's slide 36 ("fix it in code, not in the prompt") taken one step further. [test/guard.test.mjs](../test/guard.test.mjs) proves the guard works. A bug was found here during development: a shell-escaping problem silently disabled the first version, and only a proper test caught it (a good story for the defense).

### The website: `src/render.mjs`, `scripts/build.mjs`, `pages/`
**What:** a tiny static-site generator. `build.mjs` reads every `issues/NNN.json`, **re-validates it** (an invalid issue stops the build), and writes HTML into `site/`: home, one page per issue, archive, about, privacy, RSS feed, 404. `render.mjs` turns JSON into HTML and into email markdown. `pages/` holds the stylesheet, fonts and the about/privacy text.

**Why no framework (React, Astro...)?** Zero dependencies means nothing to install and nothing that can break, so the site is "a folder of files" (lecture slide 13). Being static, it has no server that can crash or be hacked.

**Design details worth knowing:** standings tables are drawn from the data; the "Move to remember" shows a chessboard diagram drawn as SVG from a FEN string (FEN is a one-line text description of a chess position). **The FEN is computed, not typed:** [src/chess.mjs](../src/chess.mjs) is a small move replayer (it understands chess notation, castling, en passant, promotion, and rejects illegal moves), and `npm run fen -- <game URL> 14...d4` fetches the official game file, checks that move 14...d4 really was played, and prints the position; the subscribe box shows "Sign-up opens soon" until a Buttondown username is configured, so a public form never points at a list you don't own.

### Email: `scripts/email.mjs` + Buttondown
`npm run email -- issues/001.json` writes `out/email-001.md`, the issue as markdown for Buttondown. With `--draft` and an API key, it creates a **draft** in Buttondown. The script has no code path that sends. You press Send in Buttondown after a test email to yourself.

**Why Buttondown and not the lecture's listmonk?** listmonk needs a server. Buttondown is hosted, free up to 100 subscribers, and handles **double opt-in** (the subscriber must click a confirmation link), unsubscribe links and sending from your own domain.

### Studio: `scripts/studio.mjs` + `src/studio-lib.mjs` + `pages/studio/`
**What:** your control panel (lecture slide 11), a small web app that runs only on your computer. Start it with `npm run studio`; it opens `http://127.0.0.1:4321` in your browser. No sign-in: it only answers requests from this computer.
**Why:** the lecture's morning routine (slide 23) needs one place to: start the newsroom, watch the agents work, edit the draft, preview it, ask for a rewrite, send yourself a test, and approve.

It's laid out like the lecture's Studio: a sidebar (Newsletter, Research, Publishing; Notifications at the top; Practice mode, Settings and a dark-mode switch at the bottom) and one white panel. It's deliberately plainer than the newsletter: it's a tool, not something readers see.

What each screen does:
- **Home**: next issue, latest issue state, story pool size and subscriber count; the issues table; recent runs; and a **launch checklist** built from the assignment (slides 41–42), ticked from real state (domain set? test email sent? 3 practice issues?). "Start issue N" runs the newsroom.
- **Drafts and issues**: every issue with its newsroom progress (9 steps, read from the hand-in files in `drafts/NNN/`), whether the code checks pass, and its state (Ready for review, Needs fixes, Published, Sent, Expired, Thrown away).
- **Newsroom activity** (the lecture's activity screen): **The conversation** turns each hand-in file into a message, e.g. "Critic to writer · Review of the draft: Sent the draft back with 8 notes", with the agent's brief and "Show details". **Step by step** is the timeline; "Show the technical log too" adds the commands. While a run is going, both update live. Built by `src/studio-conversation.mjs` (tested on issue 001's real files).
- **Issue review**: every text field with live length counters (the CONTRACT limits). Saving re-runs the code checks and logs your change to `drafts/NNN/09-human-edits.md`; the writer reads those files to learn your rules (slide 23, step 7). Beside it: the **approval checklist**, email and web preview, "Ask for a rewrite" and the hand-in files.
- **Story pool** and **Sources**: what the collector found, and every page code opened (collector or WebFetch hook) with the issues that cite it.
- **Settings** and **Notifications**: practice mode, schedule, mailing list, website, the agents' allowed and forbidden tools; runs finished or failed, drafts ready, drafts expired.
- Claude Code runs with `--output-format stream-json`; `activity()` turns each event into a line like "Scout · Find stories" or "wrote drafts/002/01-pitches.json".

**The approval gate** (`sendGate()` in `src/studio-lib.mjs`, tested in `test/studio.test.mjs`). Approve stays disabled until:
1. every code check passes;
2. the link check ran **after your last edit**;
3. a test email went to *your* address (`STUDIO_TEST_EMAIL`) **after your last edit**;
4. the draft hasn't expired (not approved by 14:00 on issue day → thrown away, slide 4);
5. outside practice mode, you type `SEND TO LIST`.
Approve then commits your edits to the `issue-NNN` branch, merges its PR (the website deploys) and, only in live mode, tells Buttondown to send. The server re-checks the gate when you click, so a hand-made request can't skip it.

**Practice mode** (`studio.config.json`, on by default): approving never sends to the list. It's switched off only by editing the file by hand, never from Studio and never by an agent: a "one-way switch" the human keeps (slide 29).

**The schedule:** every 14 days from 7 Dec 2026; the newsroom starts at 02:30 the day before. It only starts from a clean `main` branch, and only while Studio is open.

**Agents Studio starts** get a fixed tool list. They may commit and push an `issue-*` branch and open a PR. They may **not** merge, force-push or send email; in headless mode, anything not on the list is refused.

**Buttondown detail worth knowing:** `POST /v1/emails` *sends at once* if you leave out `status`, because the default is `about_to_send`. So every draft request says `status: "draft"`, and a test checks it.

### Automation: `.github/workflows/`
- [check.yml](../.github/workflows/check.yml) runs on every **pull request**: tests, validator + link check on every issue, build. This is the code gate in front of your human gate.
- [deploy.yml](../.github/workflows/deploy.yml) runs on every push to `main` (a merged PR): tests, build, publish `site/` to **GitHub Pages**.

### Tests: `test/`
Uses Node's built-in test runner (`node --test`), so no install is needed. `npm test` runs everything. The fixture [test/fixtures/sample/000.json](../test/fixtures/sample/000.json) is a **fictional** issue used to preview the design. It is never published.

### Things deliberately NOT in the repo
`.gitignore` excludes `site/` and `out/` (generated), `.env` (secrets) and the lecture PDF (course material). The Buttondown API key lives only in your environment or GitHub secrets: "secrets: it works with the names; you keep the values" (slide 29).

---

## 4. One issue's journey (the real issue #1)

This is what actually happened when `/new-issue 1` ran on 5 December 2026:

1. **Collect.** 17 elite events and 69 news items. The World Championship standings came out as Sindarov 5½, Gukesh 3½ after 9 games, computed from the PGN.
2. **Scout.** 11 pitches plus 4 upcoming events. Every horizon page it opened appeared in `data/fetched.log`, which proved the hook works.
3. **Editor.** Picked 4: the World Championship, the London Classic (Abdusattorov, plus Yip's GM norm), the Freestyle qualifier (Maghsoodloo) and the World Junior (Vaz). It chose World Championship game 6 as the Move to remember and left out events that weren't finished yet.
4. **Research (4 in parallel).** All came back `OK`, and they caught errors *in the sources*:
   - FIDE's report gave 14.gxf3 where the game file says 14.Qxf3;
   - a fetched summary called a knight move a "queen sacrifice" (it wasn't);
   - the pitch said Yip was unbeaten; she lost the last round, and Svane won the Challengers;
   - a match-length conflict ("six games remain") was resolved from FIDE's regulations: 14 games, first to 7.5.
5. **Write.** The first draft **failed the source check**: the London story's "watch" link had never been opened. The researcher had opened the Lichess *API* record for that event and inferred the page URL from it. The fix was **not** to add the URL to the log by hand (that would defeat the check). Instead the collector got a new mode, `npm run collect -- --add <broadcastId>`, so **code** fetches a named broadcast. The draft then passed, and as a bonus London got standings computed from the game file (Abdusattorov 7, Samunenkov 6, Aronian 5½), which matched the researcher's numbers.
6. **Critique and test read (in parallel) → fact-check → voice edit**, with the validator run after each change.
7. **Final checks**, then a pull request for you.
8. **The link check failed on GitHub, though every link worked.** From GitHub's servers chess.com answered 403 to every link (it blocks data-centre bots), while Lichess, which had been blocking the laptop after many requests, answered 200. Whether a link "fails" depended on *where* the check ran. Fix: 401/403/429 now mean "the site is there but refused a bot", a warning a human checks by hand; only missing pages, server errors and dead hosts fail. Lesson (slide 38): a check that's too strict is a bug too.
9. **After merging, the live site looked wrong with real content** (an empty board on the home page, a table before the story, very long labels). The fictional sample had never exposed these. A real FEN for the Move to remember was then **computed from the PGN by code** (`npm run fen`), and the designer agent fixed the layout. Lesson: test with real content, not only a sample.

The lesson to tell the jury: **the system's value isn't that agents write well, it's that they check each other and code checks them all.**

---

## 5. Concepts you should be able to explain

- **Agentic IDE:** an editor where an AI can read files, run commands and make changes in steps, rather than only answer questions. Here: Claude Code in VS Code.
- **Subagent:** a separate AI worker with its own brief, tools and clean context. It returns one result. Small jobs give better quality and easier checks.
- **Hook:** a shell command the harness runs before or after a tool call. Exit code 2 in a PreToolUse hook blocks the call.
- **JSON contract / schema:** an agreed data shape. It makes AI output machine-checkable.
- **TDD (test-driven development):** write a failing test, make it pass, then clean up. It proves the test can actually fail.
- **Pull request (PR):** a proposed change on GitHub that someone reviews before merging. Here, merging = approving an issue.
- **GitHub Actions:** GitHub runs your scripts on events (a PR opened, a push to main).
- **GitHub Pages:** free static hosting from a repo. Currently at `melisderveni-dev.github.io/patzernews`.
- **DNS records:** `A`/`CNAME` point your domain at GitHub Pages. **SPF** lists the servers allowed to send mail for your domain; **DKIM** cryptographically signs each email; **DMARC** tells inboxes what to do when those fail. Together they keep your newsletter out of spam, and the checklist requires all three to pass.
- **Double opt-in:** a subscriber is added only after clicking a confirmation email. It prevents signing up someone else, and it's required in many jurisdictions.
- **PGN / FEN:** PGN records a whole chess game (moves + tags like `[Result "1-0"]`). FEN describes a single position in one line.

---

## 6. How it was built (the process)

The workflow followed the lecture's loop (slide 25: say what done looks like → plan → small step → check yourself → record decisions), plus methods borrowed from **Superpowers** (github.com/obra/superpowers, MIT licence). We read its skills on GitHub and applied them without installing the plugin:
- **Brainstorming before building:** you were asked about domain, agent engine, reader, cadence, deadline, deck format and name before any code.
- **Test-driven development:** every check started as a failing test.
- **Verification before completion:** "done" only with evidence. A real collector run, a real hook log, screenshots of the built site, a watched deploy run.
- **Subagent-driven work:** one fresh worker per task, and review after each step. That's both how the newsroom is designed and how the visual redesign was done (a designer agent, then a reviewer agent).

Chronology of this session:
1. Read the lecture; wrote PLAN.md; asked two rounds of questions.
2. Researched readers, data sources (Lichess API, feeds), Buttondown, the Student Pack domain, Superpowers.
3. Wrote SPEC / CONTRACT / STYLE.
4. TDD: validator tests → validator → collector tests → collector → real collector run.
5. Hooks + guard test (caught the escaping bug).
6. Renderer, build, email export, link checker, about/privacy pages; screenshots and a design fix.
7. Eight agent briefs + the `/new-issue` orchestrator + CLAUDE.md.
8. GitHub Actions; the defense deck (16 web slides with speaker notes).
9. Went live: public repo, GitHub Pages, verified each page responds.
10. Ran the newsroom for issue #1 while design agents reworked the look.

---

## 7. Design decisions and trade-offs (expect questions here)

| Decision | Alternative | Why this one |
|---|---|---|
| Biweekly | Daily (lecture) | Tournaments move slower than AI news; one person can review every issue |
| Static site + Buttondown | Own server with listmonk (lecture) | Free, nothing to maintain, no server to secure. Cost: no database or vector search, not needed at this scale |
| Claude Code subagents | API calls in GitHub Actions | No API key or extra cost. Studio's scheduler starts runs, but only while Studio is open on your laptop |
| Standings from PGN | Let agents report scores | Models misremember numbers; code doesn't |
| Local Studio + PR merge | A hosted Studio on a server (lecture) | Studio runs on your laptop only (127.0.0.1, answers only to localhost and refuses posts from other websites), so there is no admin page on the internet to attack. Approving in Studio merges the PR, so GitHub still keeps the history |
| Zero dependencies | Astro, React, npm packages | Nothing to install or break; easy to audit |
| Web fonts self-hosted | Google Fonts link | The privacy page promises no third-party tracking |

---

## 8. Likely defense questions

- **"How do you know the agents don't make things up?"** Three layers. Researchers can only cite pages they opened, and a hook logs that in code. The writer has no web access, so it can only use researched facts. The fact-checker re-checks every claim, and scores come from game data. Then you read it.
- **"What happens if the voice editor changes a fact?"** `diffNewFacts` compares numbers and URLs before and after; any new one is rejected and that field is reverted.
- **"Why not let it send automatically?"** The lecture's rule 3. Sending to people is one-way. The script can only create drafts.
- **"What does the human actually do?"** Review the PR (draft + critic, reader and fact-check notes + check results), edit, merge, then send a test email and press Send.
- **"Where does the board diagram come from?"** From the official game file: code replays the moves (src/chess.mjs, with tests for castling, en passant, promotion and pins) and refuses if the named move wasn't actually played. The model never types a position.
- **"What would you add with more time?"** Having the newsroom call `npm run fen` itself, a learning loop that turns your edits into style rules (lecture slide 23, step 7), scheduled collection, analytics.
- **"What was hardest?"** Honest options: getting reliable data (sources conflict; the researchers found errors in FIDE's own report), and making checks strict without being wrong (the "must pass" tests).

---

## 9. How to run things

- `npm run studio`: open the control panel in your browser

```
npm test                                    # all tests
npm run collect                             # gather data into data/pool/
node scripts/validate.mjs issues/001.json   # every code check on one issue
npm run links -- issues/001.json            # every link loads?
npm run build                               # site/ from issues/
ISSUES_DIR=test/fixtures/sample npm run build   # preview the design with the fictional sample
npm run email -- issues/001.json            # email markdown in out/
npm run fen -- <lichess game URL> 14...d4   # position after a move, from the official PGN
/new-issue 2                                # (in Claude Code) the full newsroom
```

Setup steps that need you (domain, DNS, Buttondown, SPF/DKIM/DMARC) are in [README.md](../README.md).
