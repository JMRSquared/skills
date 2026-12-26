---
name: jmr-commit
description: Write a commit message with one Gitmoji and the Conventional Commits format, and confirm the branch and stage before committing. Use when committing, when asked for a commit message or on /jmr-commit.
version: 2.0.0
---

# /jmr-commit

First confirm, unless the user has already approved this commit or given standing approval: "About to commit to branch `<branch>` targeting stage `<stage>`. Confirm?" The stage is in the worktree's Active Development Setup section.

```
<emoji> <type>(<scope>): <subject>

<body>
```

```
🐛 fix(auth): redirect only after the session is loaded

Cold starts raced the profile query against refresh and sent signed-in
users to /login. The redirect now waits for sessionLoaded.
```

- One real emoji character for the main purpose, never a `:shortcode:`. The usual ones: ✨ feat, 🐛 fix, 🔒️ security fix, ♻️ refactor, ⚡️ perf, ✅ test, 📝 docs, 💄 UI style, 🔥 removal, 🗃️ database, 🔧 config, 👷 CI, 💚 CI fix, ⬆️ ➕ ➖ dependencies, 🚨 lint, 💥 breaking change. The full list is at [gitmoji.dev](https://gitmoji.dev/).
- The scope is optional: a package or area.
- The subject is an imperative in lowercase, up to 72 characters, with no full stop. It names what changed and where.
- The body says why, wrapped at 72. Leave it out when the subject says enough. Add `BREAKING CHANGE:` when it applies.
- One purpose per commit. Stage only the files that belong to it and leave other people's changes alone.
- When a hook fails, fix the cause. Never use `--no-verify`.
