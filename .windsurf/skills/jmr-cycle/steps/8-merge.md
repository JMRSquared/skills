# Step 8: merge, then the gate

## Merge one approved pull request

Run `$CYCLE merge --milestone <slug> --pr <n> --run-dir "$RUN"` in the background the moment a review approves. Several can run at once: each waits on its own CI and only the merge itself is one at a time. It catches the branch up when it is behind, runs `check`, carries the approval over to the new head, waits for CI, squash-merges (SYNC gets a merge commit), closes the ticket and refreshes the orchestrator.

- `merged`: renew nothing, the keepalive does it. Start the background gate below, then refill (`steps/6-build.md` step 4).
- Exit 6 `conflict` with only `generated` or `append-only` files: settle it in the `worktree` it names as `steps/1-sync.md` describes for those kinds (renumber this pull request's own entries to follow the milestone's), push and run `merge` again. The approval stands: this is never sent back to an implementer or counted as a review round. Any `code` file goes to a fixer.
- `check-failed` or `ci-failed`: start a fixer for that pull request with the failing command or checks as its task.
- `ci-pending` after 60 minutes: leave it. The next cycle merges it.
- `not-approved`: leave it for its review.

Then act on the merged implementer's report: for `needs_ticket`, add a ticket (`steps/adding-tickets.md`) only when the milestone cannot ship without it, otherwise leave it as a follow-up in the pull request body. For `needs_migration`, escalate (rule 2) before anything that depends on it runs against a shared database. For `needs_owner`, escalate (rule 8).

## The gate, in the background

After each merge, run the full `gate` with every `testReports` command (`JMR_RESULTS=$RUN/results`) in the background on a worktree of the new tip: `git worktree add --detach "$RUN/gate-<short sha>" origin/milestone/<slug>`, `$CYCLE install --milestone <slug> --to <it> --from "$RUN/orchestrator"`, then the commands. When another merge lands first, let the running gate finish and start the next one on the newer tip only after it ends.

- Pass: comment `jmr-cycle gate pass <sha>` on the status issue.
- Fail: add one `fix` ticket (`steps/adding-tickets.md`) naming the failing command, the failing tests and the pull requests merged since the last pass. Then run `refill` at once so this cycle claims and builds it.

Remove each gate worktree when its gate ends.
