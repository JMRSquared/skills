# Steps 10 to 12: publish status and report

**10. Publish status.** Run each `testReports` command with `JMR_RESULTS=$RUN/results` unless a gate this cycle already did, then `$CYCLE status --milestone <slug> --write --brief --run $RUN_ID --results-dir "$RUN/results"`. Keep its `counts.done`, `total` and `phase`. Progress comes from this command, never from an agent's report.

**11. Escalate** anything the earlier steps surfaced, as "Escalate" in `SKILL.md` describes.

**12. Clean up and report.** Wait for any helper or background merge or gate still running. Remove every worktree this run created with `git worktree remove --force`, then `git worktree prune`. Run `$CYCLE unlease --milestone <slug> --run $RUN_ID` and delete `$RUN`, which also stops the lease keepalive.

Reply in at most five lines: pull requests merged (numbers and titles), pull requests in review, owner items with links and the status issue link. Then one line `CYCLE_PROGRESS: <counts.done>/<total> <phase>`. The last line is exactly one of:

- `CYCLE_RESULT: continue`: the frontier or the review queue has work an agent can do now.
- `CYCLE_RESULT: waiting`: everything left waits on the owner, on CI or on another run's lease or claim.
- `CYCLE_RESULT: complete`: the landing pull request is merged and its deploy steps are done.

The loop paces itself by that line, so never leave it out.
