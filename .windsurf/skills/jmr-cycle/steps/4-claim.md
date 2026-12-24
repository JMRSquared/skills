# Step 4: claim

`tick` claims at the start of a cycle and `refill` claims tickets that a merge unblocked. Both adopt this checkout's crashed claims first, then walk the frontier, never two tickets with the same `serial` at once, up to `--max`. Each claimed ticket appears under `build` with its `branch`, `resumeBranch` and `tier`.

By hand, for debugging: `$CYCLE claim --milestone <slug> --ticket <id> --run $RUN_ID --holder "$HOLDER"`. Exit 0 means it is yours; 3 or 4 means skip it. Always pass `--holder`, or the next run cannot adopt the claim after a crash.
