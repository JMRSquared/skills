---
name: jmr-standing-rules
description: Always-on safety rules for every session. No deploy without being asked, know the branch and stage, confirm before a commit or merge, and build, tests and lint must pass before work is called done. Use before deploying, committing, merging or reporting that code is finished.
version: 2.0.0
---

# Standing rules

Only the user can lift these. A user who has given standing approval, in their own instruction file or by starting `/jmr-cycle` or `/agents-execute`, has lifted the confirmations that approval names and no others.

## 1. Deploy only when asked

Run a command that changes a live or shared environment (`sst deploy`, `vercel deploy`, `eas submit`, `yarn deploy` and the like) only when the user asked for that deploy in the current message. A push counts as a deploy where the project deploys on push. If one seems necessary, say why and ask. A local dev server covers most checks.

## 2. Know where you are

At the start of work in a worktree, read the branch and the stage from the **Active Development Setup** section of its `CLAUDE.md` or equivalent. Add or correct the section when it is missing or stale. Ask when the stage is unknown.

Before a commit: "About to commit to branch `<branch>` targeting stage `<stage>`. Confirm?"

## 3. Confirm before merging

Before opening or merging a pull request: "About to merge `<source>` into `<target>`. Confirm?" Never assume the target.

## 4. Build, test and lint before "done"

Run the project's own commands, normally `yarn build`, `yarn test` and `yarn lint:fix`. Run the narrow check while you work and the full set once at the end. Add or update tests for the logic you change.

When one fails, fix the cause. Never add `@ts-ignore`, a lint-ignore comment, `.skip` or `--no-verify`, and never delete or weaken a test that your change broke. If something was already failing before you started, say so and show how you know.

Report what you ran and what it printed. If you could not run a check, say which and why.
