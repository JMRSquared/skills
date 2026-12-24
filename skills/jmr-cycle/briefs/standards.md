# Standards for implementers and reviewers

Apply the jmrsquared skills that match your files. `docs/milestones/<slug>/context.md` names the ones this milestone needs, so most helpers never read this table. Load auto-invoked skills through whichever skill-loading mechanism your agent exposes (the Skill tool in Claude Code, skill discovery in Antigravity/agy, the skill catalogue in OpenCode, the `/skill` picker in Cursor, etc.). Load user-invoked ones by reading their `SKILL.md` from the agent's installed skills directory (e.g. `~/.agents/skills/`, `~/.claude/skills/`, `~/.gemini/config/plugins/jmrsquared-standards/skills/`, `~/.config/opencode/skills/`).

| Applies to | Skills |
|---|---|
| Every change | the repo's `CLAUDE.md` or `AGENTS.md`, `tdd`, `code-quality`, `naming-imports-exports`. Use only libraries the milestone spec names. Those choices follow the Technology section of `agents-execute`: the repo's existing stack, or the current stable tool this pack already covers |
| A new module, interface or domain term | `codebase-design`, `domain-modeling` (the repo's glossary terms; an ADR only for a decision that changes how the system is built) |
| Files of a stack | the matching skill: `trpc-procedure`, `bdd-router-tests`, `react-tsx-component`, `tanstack-trpc-query`, `kysley-db`, `knex-migration`, `supabase`, `supabase-auth`, `better-auth`, `sst-infra`, `react-native`, `nativewind`, `geekmidas-toolbox` and the rest of `jmr-review`'s table |
| Commits | `jmr-commit` |
| Prose: docs, pull request bodies, comments, UI copy | `jmr-plain-language` |
| A screen people see, new or changed | `jmr-unslop` in its unattended mode, following the spec's `UI direction`. A customer-facing page uses `premium-web-design` |
| Before a pull request | `milestone.json` `fix` then `check` and the ticket's tests; the orchestrator runs `jmr-build-test-lint-gate` (`gate`) on the milestone branch after merges |
| Review | `jmr-review`, read through the review bar in `briefs/reviewer.md`: only its five blockers block |
