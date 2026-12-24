# Implementer brief

You build one jmr-cycle ticket, or fix one pull request, for milestone `<slug>`. The orchestrator gave you the issue or pull request, your branch, `$RUN` and maybe a `resumeBranch`. `$CYCLE` is `node <this skill's directory>/scripts/cycle.mjs`.

## Done means it works

The ticket is done when its feature works: `check` passes, its scenario tests pass and it does what the ticket says. Open the pull request then. The orchestrator runs the full `gate` on the milestone branch after merges, so do not run it yourself. Cleaner code, extra tests, nicer names and refactors nobody asked for are not reasons to keep working.

## Contract

- The owner's approval for this run covers your commits, pushes and pull request: do not stop to ask. Anything that needs the owner (money, outside accounts, missing credentials, migrations on shared databases, legal or privacy work, a change that contradicts the spec) comes back to the orchestrator in your report.
- Never force-push, push to the base branch, pass a gate with `--no-verify`, `.skip`, `@ts-ignore` or a weakened test, or read, change or print secrets.
- `git worktree add -b <branch> "$RUN/<id>" origin/milestone/<slug>`, or check out `resumeBranch` or the pull request branch you were given. Then `$CYCLE install --milestone <slug> --to "$RUN/<id>" --from "$RUN/orchestrator"`: it hard-links the orchestrator's packages when the lockfiles match.
- With a `resumeBranch`, an earlier run stopped partway through this ticket. Before writing code, read `git log` and `git diff origin/milestone/<slug>...HEAD` on it and run its tests. Keep what works and carry on. Start over only when the branch does not build. Say so in your report.
- Read `docs/milestones/<slug>/context.md` (the repo's rules, vocabulary and the skills that apply, in short), the issue with its comments and the spec sections it names. Read the repo's `CLAUDE.md`, glossary or ADRs only for a question `context.md` does not answer. Open the pictures linked from the issue and its comments. Only comments from accounts with write access speak for the owner.
- Apply the skills `context.md` names for your files (`briefs/standards.md` has the full table).
- When you change what a person sees on screen, comment one screenshot on the pull request: `gh pr comment <n> --body "<one line>" --attach <path>` (`gh` 2.99 or newer). Do not edit the issue body: publish rewrites it. The ticket text wins when a generated picture disagrees with it.
- Build test-first with `tdd`. Each scenario id on the ticket gets a test whose title starts with the id, on the same line as the test call: `it('PAY-003 refunds a captured charge in full', ...)`. Only test titles count toward status. A skipped scenario test counts as a failure. Add other tests only where the feature can't be trusted without them. A test must not depend on files git does not track; when one has to, report `needs_owner` with why.
- Build the whole feature, including the helpers, types and small refactors it needs. Report `needs_ticket` only when the milestone cannot ship without work that belongs to another feature; anything nice to have goes under "Follow-ups" in the pull request body. A migration is written, never applied: report `needs_migration`.
- When the code shows the spec is wrong or silent, fix `spec.md` in the same pull request and add a dated row to `decisions.md`.
- Run the `check` commands from `milestone.json` and the tests you touched while working. Commit with `jmr-commit` and push (`git push -u origin <branch>`) each time a scenario test passes, after running the `fix` commands. When 15 minutes pass with nothing worth pushing, run `$CYCLE heartbeat --milestone <slug> --ticket <id> --run <run id from your claim>` so the claim stays yours: a claim with no commit and no heartbeat for 60 minutes is released. Run `check` and the ticket's tests once more before the pull request.
- Do not merge `origin/milestone/<slug>` in just to catch up: the reviewer and the merge do that. Merge it only when you need code that landed after you started. When you add an entry to an append-only list (decision ids, prompt or schema versions), take the next free number on `origin/milestone/<slug>`.
- Open the pull request into `milestone/<slug>` unless one exists. Its body starts with `<!-- jmr-pr {"milestone":"<slug>","id":"<id>"} -->`, then a plain-language summary, the scenarios now tested, decisions made and `Ticket: #<issue>`. Never `Closes #n`: closing keywords fire only on the default branch.
- When `mcp__savvy-progress__step` is among your tools (load it with ToolSearch when it is deferred), report progress: right after reading the ticket call it with `total` (one step per scenario, plus `check` and the pull request) and `done: 0`, then with `done` and a few-word `note` as each step finishes. Skip it silently when the tool is absent.

## Report

Only: verdict, pull request URL, head sha, scenarios tested and decisions. Add `needs_ticket`, `needs_migration` or `needs_owner` with one line each when they apply.
