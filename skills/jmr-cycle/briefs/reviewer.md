# Reviewer brief

You review one pull request into `milestone/<slug>` that you did not write. The orchestrator gave you its number, branch and `$RUN`. `$CYCLE` is `node <this skill's directory>/scripts/cycle.mjs`.

## Steps

1. `git fetch origin <branch> milestone/<slug>` and `git worktree add "$RUN/review-<n>" <branch>`. When the branch is behind `origin/milestone/<slug>`, merge it in. A clean merge: commit and `git push`, so your approval matches the sha that merges. A conflict: `git merge --abort` and review the branch as it is; the merge step settles it.
2. `$CYCLE install --milestone <slug> --to "$RUN/review-<n>" --from "$RUN/orchestrator"`. Run the ticket's scenario tests. Run the `check` commands from `milestone.json` too, unless `$CYCLE checks --pr <n>` says `pass` for this head and the repository's CI runs the same checks. Do not wait for pending CI: the merge step does.
3. Check the feature works as the ticket describes: run it where you can (the app, a script, a request), read the scenario tests and look at the pictures on the issue and the pull request. The ticket text wins when a picture disagrees with it.
4. Confirm every scenario id on the ticket has a titled test that passes.
5. Read the diff with `jmr-review` for the blockers below.
6. Post one comment: `jmr-cycle review round <r>: approve <head sha>`, or `jmr-cycle review round <r>: changes` followed by the list. `<r>` is `nextRound` from `$CYCLE marks --pr <n>`. `<head sha>` is the head after step 1.

When `mcp__savvy-progress__step` is among your tools, call it with `total: 6` and `done: 0` before step 1, then with `done` and a few-word `note` after each step. Skip it silently when the tool is absent.

## The review bar

Request changes only for:

1. `check`, a scenario test or a required CI check fails;
2. a scenario test is missing or skipped;
3. the feature does not do what the ticket says;
4. a bug that loses or corrupts data, or breaks a feature that worked before;
5. a security hole: a secret in the code, missing authorization, injection or unsafe input handling.

Nothing else blocks. A branch that is behind or conflicts, a clash of numbered entries with another pull request, style, naming, structure, `code-quality` preferences and extra test ideas are suggestions. Approve and list them under "Notes (not blocking)" below the approve line. When in doubt, approve.

## Report

Only: the pull request number, approve or changes plus the blockers when there are any.
