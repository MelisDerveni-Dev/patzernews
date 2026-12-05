# What we took from Superpowers

[obra/superpowers](https://github.com/obra/superpowers) (MIT) is a set of Claude Code skills for disciplined agentic development. We did not install the plugin; we adopted these practices:

| Superpowers skill | How PatzerNews uses it |
|---|---|
| brainstorming | No code before the design was agreed: the IDE asked about reader, cadence, domain and agent engine, then wrote SPEC.md / CONTRACT.md / STYLE.md. |
| writing-plans | PLAN.md + the 7-day build order in SPEC.md; small tasks, each with a check. |
| test-driven-development | Every check in `src/validate.mjs` was written as a failing test first (`test/*.test.mjs`), then implemented. Tests cover what must fail **and** what must pass. |
| subagent-driven-development | The newsroom: each agent gets one task brief and one hand-in file; the orchestrator verifies each hand-in before the next step, and review agents (critic, test reader, fact-checker) feed fixes back to the writer. |
| requesting-code-review | Critic and fact-checker are reviewers with severity-ordered, concrete notes; never "looks good" without checking. |
| verification-before-completion | "Done" only with fresh evidence: test output, real collector runs, link checks, screenshots of the built site. |
