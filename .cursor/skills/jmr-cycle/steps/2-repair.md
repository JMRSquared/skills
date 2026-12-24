# Step 2: repair and release

`tick` and `refill` do this. Run it by hand only when debugging:

1. `$CYCLE repair --milestone <slug>` closes every ticket whose pull request merged before a crashed run could close it.
2. `$CYCLE release-stale --milestone <slug> --run $RUN_ID` releases claims with no new commit and no heartbeat for 60 minutes.

A ticket whose pull request merged stays done even if someone reopens its issue. Rework goes in a new `fix` ticket (`steps/adding-tickets.md`).
