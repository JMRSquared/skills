# Step 5: fix requested changes

Each row under `fix` in the work list is a pull request whose reviewer asked for changes and that has had no new commit since. It is never reviewed again until a fixer pushes.

- A row with `escalate: true` failed review three rounds running: escalate (rule 5) and leave it.
- A small fix, where the review lists at most three blockers and each is a failing lint or type check, a missing or misnamed scenario test title or a one-line bug: start a fixer with `briefs/fixer.md` on `worker`. Give it the pull request URL, its branch, `$RUN` and the review comment.
- Anything else: start an implementer with `briefs/implementer.md` on the row's `tier`. Give it the pull request URL, its branch, `$RUN` and the review comment.

Rounds one and two run on `worker`. The third round, or a blocker that came back after a fix, runs on `planner`.
