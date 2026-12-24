# Running a milestone unattended

Read this when you start a loop or set up a harness. A cycle does not need it.

## The loop

`$CYCLE loop --milestone <slug>` runs each cycle as a fresh agent process (`claude -p "/jmr-cycle <slug>"` by default) and paces itself by the cycle's `CYCLE_RESULT` line. Before every cycle it asks GitHub whether an agent can act, which costs nothing. It starts an agent only when one can:

- Tickets ready or claimed, pull requests to review, fix or merge, close-out or landing work: it starts a cycle.
- Every open pull request is waiting on CI: it checks again after `--continue-seconds` (120) without an agent.
- Everything left waits on the owner: it checks every `--poll-minutes` (5) without an agent. It starts a cycle once the owner removes `needs:owner`.
- After `--max-waiting` (3) cycles in a row end in `waiting`, it parks: no agent starts until something on GitHub changes.
- The milestone landed and its status issue is closed: it stops.

It stops at `--max-cycles` (40) agent cycles or `--max-hours` (12), whichever comes first. It kills a cycle that runs past `--cycle-hours` (3). A cycle that prints no result line retries in `--retry-minutes` (5); three in a row stop the loop. It prints one JSON line per cycle or idle check, with `progress` from the cycle's `CYCLE_PROGRESS` line. `--no-precheck` turns the GitHub check off.

Headless sessions follow the project's permission settings, so allow `git`, `gh`, `node` and the milestone's commands there, or put the agent command and its flags after `--`: `$CYCLE loop --milestone <slug> -- claude -p --permission-mode acceptEdits`, `-- agy -p --mode auto`, `-- codex exec`, `-- gemini -p`. Run one loop per milestone: a second one only waits on the lease.

Other ways to run it:

- **Inside Herdr:** run the loop in a labelled pane with each cycle as its own agent pane, so the owner watches the cycle and its helpers:

  ```bash
  $JH run --label "cycle <slug>" -- "$CYCLE loop --milestone <slug> -- $JH once --role cycle --orchestrator --kind <your agent> -- <its flags> 2>&1 | tee <log file>"
  ```

  `<its flags>` are the permission flags the cycle needs to run `git`, `gh`, `node` and the milestone's commands without asking. Helpers inherit them. A dialog in a cycle pane raises one Herdr notification and waits for the owner.
- **Inside an open session with no background shell:** run your agent's loop with this prompt: "Start one general-purpose subagent in the foreground. It reads `<this skill's directory>/SKILL.md` and runs one full cycle of `/jmr-cycle <slug>`. Reply with its report only." Pace by the report's last line.
- **No session open:** a cloud routine (the `schedule` skill in Claude Code) whose prompt is `/jmr-cycle <slug>`. Its environment needs this plugin and `gh` signed in with push access.

## Helpers inside Herdr

When `HERDR_ENV=1`, every implementer and reviewer runs as a helper pane. `JH` is `node <jmr-herdr skill directory>/scripts/helper.mjs`.

- Start: write the pointers to a file under `$RUN`, then `$JH spawn --role <ticket id, or review-<n>> --tier <tier> [--escalated] --cwd "$RUN/orchestrator" --brief-file <file>`. Pass `--escalated` with `planner` for retries and third-round fixes. Never pass `--worktree`: the brief makes its own worktree under `$RUN`. Reviewers run as the cycle's own agent kind, because reviewers of other kinds stalled for hours on earlier milestones.
- Wait: `$JH wait --any` returns when the first helper ends. Act on its report, close it and wait again. `wait` exits 4 after 20 minutes with each helper's `minutes`.
- Herdr holds at most 4 helpers per pane: up to 3 builders and 1 reviewer at once.
- A helper stuck on a dialog (`wait` exits 3) is the owner's to answer. Send one `herdr notification show` naming its pane and wait on the others. When it is still stuck, close it: its claim and branch carry over.
- When `spawn` refuses because the cycle is itself a helper, use built-in subagents.

## After a crash

A run can die between any two steps. The next run recovers from GitHub alone:

| Cut off | What the next run does |
|---|---|
| Mid-cycle, same checkout | `tick` takes the lease over at once (same holder), prunes the dead run's worktrees and adopts its claims, on `planner` |
| Between a merge and closing the ticket | `tick` repairs it: the ticket is done and nobody builds it again |
| While an implementer worked | Its branch holds every commit it pushed. The adopting implementer reads that branch first and carries on |
| During a deploy step | `deploy` skips the steps marked done and reruns the cut-off one, unless the step is `once` |

## Progress bar

When the tool `mcp__savvy-progress__progress` is among a top-level cycle's tools (load it with ToolSearch when it is deferred), the cycle keeps the bar current: after `tick` with `phase: "delegate"`, `total` and `done` from its `counts.done`; after each merge the new `done`; `finished: true` when the landing pull request merges. Skip it silently when the tool is absent. Subagents' calls are ignored. Implementers and reviewers report their own steps through `mcp__savvy-progress__step`.

## Doing a step by hand

`tick` and `refill` wrap single commands that still work on their own: `lease`, `workspace --prune`, `install`, `repair`, `release-stale`, `claim`, `next` and `marks`. Use them only to debug a cycle. `next --brief` prints the phase and the actions without the state.
