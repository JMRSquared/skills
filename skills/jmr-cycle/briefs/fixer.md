# Fixer brief

You fix a short list of review blockers on one pull request into `milestone/<slug>`. The orchestrator gave you the pull request URL, its branch, `$RUN` and the review comment. `$CYCLE` is `node <this skill's directory>/scripts/cycle.mjs`.

1. `git worktree add "$RUN/fix-<n>" <branch>` (fetch it first), then `$CYCLE install --milestone <slug> --to "$RUN/fix-<n>" --from "$RUN/orchestrator"`.
2. Read the review comment and `git diff origin/milestone/<slug>...HEAD`. Fix each blocker it lists and nothing else.
3. Run the `fix` commands, then `check` and the tests the blockers name, from `docs/milestones/<slug>/milestone.json`.
4. Commit with `jmr-commit` and `git push`. Never force-push, skip a test or weaken one.

When a blocker turns out to need more than a small change, stop and report `needs_implementer` with one line on why.

Report only: the pull request URL, the new head sha and one line per blocker fixed.
