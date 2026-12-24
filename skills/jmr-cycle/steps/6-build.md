# Step 6: build, review and merge as each one finishes

Builds, reviews and merges run as one pipeline. Nothing waits for the slowest builder: each pull request is reviewed the moment it opens and merged the moment it is approved. A freed slot takes the next ticket.

Slots: up to 4 builders and fixers plus 2 reviewers outside Herdr, so a review never waits behind a long build. Inside Herdr the limit is 4 helpers: 3 builders and 1 reviewer.

1. **Start.** For each row of the work list:
   - `build`: one implementer per ticket, on its `tier`. Give it only pointers: the issue URL, `docs/milestones/<slug>/`, its `branch`, `resumeBranch` when there is one, `$RUN` and the instruction to read `<this skill's directory>/briefs/implementer.md` before anything else.
   - `fix`: as `steps/5-fix.md` says.
   - `review`: a reviewer, as `steps/7-review.md` says.
   - `merge`: `$CYCLE merge` in the background, as `steps/8-merge.md` says.
2. **Wait for the next one.** Inside Herdr, `$JH wait --any`; elsewhere, take the next subagent or background merge that reports. Keep only its verdict, pull request URL and `needs_*` items.
3. **Act on it at once.**
   - An implementer or fixer that opened or updated a pull request: start its reviewer.
   - A reviewer that approved: start its merge.
   - A reviewer that asked for changes: start a fixer (`steps/5-fix.md`).
   - A merge that finished: see `steps/8-merge.md`.
4. **Refill.** After every merge and whenever a builder slot frees, run `$CYCLE refill --milestone <slug> --holder "$HOLDER" --run $RUN_ID --dir "$RUN/orchestrator"`. Start the new `build` rows it claimed, up to 6 tickets started this cycle.
5. **Repeat** from 2 until nothing is running and nothing more can start. Then wait for the last background gate (`steps/8-merge.md`) and go to `steps/10-report.md`.
