# Adding tickets

Add a ticket only for a broken feature, a failing scenario or work the milestone cannot ship without. Helpers, refactors, tests and docs never get a ticket of their own. Review suggestions stay as follow-ups in a pull request body.

Under the lease, in the orchestrator:

1. Add the ticket to `docs/milestones/<slug>/tickets.json` with the next free id, `type` `feature` or `fix`, a title naming what works once it merges plus its `blockedBy`, `scenarios`, `serial` and `risk`. Write its body the way `/agents-execute` step 5 describes.
2. `$CYCLE validate --milestone <slug> --tickets docs/milestones/<slug>/tickets.json`.
3. Commit with `jmr-commit` and `git push origin HEAD:milestone/<slug>`. On a rejected push: `git fetch origin milestone/<slug>`, `git rebase origin/milestone/<slug>`, push again.
4. `$CYCLE publish --milestone <slug> --tickets docs/milestones/<slug>/tickets.json`, then `refill` to claim it.
