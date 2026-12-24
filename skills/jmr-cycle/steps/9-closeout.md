# Step 9: close out

Runs when every ticket is done (`phase` `closeout`), or after the landing pull request merged (`phase` `landed`: go straight to 4).

1. **Spec check, once per milestone.** When `$CYCLE marks --milestone <slug>` shows no `finalReview`, start one reviewer on `worker`. Its task: read `docs/milestones/<slug>/spec.md` and `git diff origin/<base>...origin/milestone/<slug>`, then list every user story or acceptance scenario that is missing or has no passing test. Every pull request was already reviewed, so it looks for nothing else. Add each missing scenario as one `fix` ticket (`steps/adding-tickets.md`) and comment `jmr-cycle final review <sha>: <n> findings` on the status issue. When findings exist, go to `steps/10-report.md`: the next cycle builds them.
2. **Gate.** Skip this when `gatePass` from `$CYCLE marks --milestone <slug>` holds the current tip sha. Otherwise run `gate` and every `testReports` command (with `JMR_RESULTS=$RUN/results`). A pass gets a `jmr-cycle gate pass <sha>` comment. A failure becomes a fix ticket and a `jmr-cycle gate fail <sha>` comment. When `gateFail` already holds two entries, this third failure escalates (rule 5).
3. **Land.** `$CYCLE landing --milestone <slug>`. With `state` `none`, open the pull request from `milestone/<slug>` into the base branch. Its body starts with `<!-- jmr-land {"milestone":"<slug>"} -->`, then the outcome, the tickets merged, decisions, follow-ups and the status issue link. Then `$CYCLE checks --pr <n> --wait` must say `pass` or `none`.
   - `land` `merge`: `gh pr merge <n> --merge`, or `--squash` when the repository refuses merge commits. When branch protection refuses both, escalate (rule 7).
   - `land` `pr`: escalate (rule 7) and go to `steps/10-report.md`. The loop waits without an agent until the owner merges.
4. **Done.** Run `$CYCLE deploy --milestone <slug> --pr <landing pr>` from the orchestrator. It posts a mark on the status issue before and after each step, so a rerun skips the steps already done. Never run deploy commands by hand.
   - Exit 1: a step failed. Escalate (rule 9).
   - Exit 4: a `once` step was cut off and may have run. Escalate (rule 9) and ask the owner to check it, then comment `jmr-cycle deploy done <pr> <index>` when it finished or `jmr-cycle deploy fail <pr> <index>` to run it again.
   - Either exit ends the cycle with `waiting`.
   - When every step is done, `$CYCLE finish --milestone <slug> --pr <landing pr>` closes the status issue and `git push origin --delete milestone/<slug>` removes the branch when it still exists. In `steps/10-report.md`, skip step 10.

The milestone is done when the landing pull request is merged into the base branch, not when its tickets close.
