# PatzerNews

A biweekly newsletter about elite chess tournaments, for club players. Agents write it, code checks it, a person approves it.

- **Decisions:** [SPEC.md](SPEC.md) · [CONTRACT.md](CONTRACT.md) · [STYLE.md](STYLE.md) · [research/READERS.md](research/READERS.md)
- **Agents:** [.claude/agents/](.claude/agents/) · orchestrator: [.claude/commands/new-issue.md](.claude/commands/new-issue.md)
- **Checks:** [src/validate.mjs](src/validate.mjs) · hooks: [scripts/log-fetch.mjs](scripts/log-fetch.mjs), [scripts/guard-data.mjs](scripts/guard-data.mjs)

```
npm test                                   # 26 tests, no install needed (Node 20+)
npm run collect                            # fetch feeds + Lichess broadcasts
ISSUES_DIR=test/fixtures/sample npm run build   # preview the design with a fictional sample
```

## One-time setup (you do these: they involve accounts, money or DNS)

1. **Domain.** Get the GitHub Student Developer Pack (education.github.com/pack), then claim a free `.me` domain from Namecheap (nc.me). If `patzernews.me` is taken, pick another and update `domain`, `site_url` and `contact_email` in `site.config.json`.
2. **GitHub repo.** Commit, then `gh repo create patzernews --public --source . --push`. In the repo: Settings → Pages → Source: **GitHub Actions**. Then Settings → Pages → Custom domain: your domain, and tick **Enforce HTTPS** once it's offered.
3. **DNS for the site** (Namecheap → Advanced DNS):
   - four `A` records for `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - `CNAME` for `www` → `<your-github-username>.github.io`
4. **Mailing list.** Sign up at buttondown.com with the username in `site.config.json` (`buttondown_username`). Check that double opt-in (confirmation email) is on. Add your domain as the sending domain, and add the SPF, DKIM and DMARC records Buttondown shows you to Namecheap DNS.
5. **Prove email works.** Send yourself a test from Buttondown. In Gmail, use "Show original" and confirm SPF, DKIM and DMARC all say PASS. Keep a screenshot for the defense.
6. **Optional API key.** To create Buttondown drafts from the CLI, put `BUTTONDOWN_API_KEY` in your environment (never in the repo) and run `npm run email -- issues/001.json --draft`.

## Making an issue

1. Open a **new** Claude Code session in this folder (so it loads the agents and hooks) and type `/new-issue 1`.
2. Review the pull request it opens. Edit `issues/001.json` directly or ask for rewrites.
3. Merge. GitHub Actions re-runs every check and deploys the site.
4. In Buttondown, review the draft, send yourself a test, then send. (Practice issues: send only to yourself.)

Run three practice issues before opening sign-up (lecture slide 41).
