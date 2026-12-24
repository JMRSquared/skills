# Step 7: review

Start a reviewer for each `review` row of the work list and for each pull request an implementer or fixer just opened or updated. The reviewer must not have written it. Run it on the row's `tier` (`worker`, or `planner` for a ticket marked `risk`). Give it the pull request number, its branch and `$RUN`. Tell it to read `<this skill's directory>/briefs/reviewer.md` first. It takes one reviewer slot.

When a reviewer has not reported after 20 minutes, close it and start one more reviewer on `planner` with the same brief, in this cycle. When that one also runs out, leave the pull request open with a comment saying the review timed out; the next cycle picks it up.

When the reviewer reports, remove its `review-<n>` worktree.
