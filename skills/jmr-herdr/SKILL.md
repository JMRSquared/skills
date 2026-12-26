---
name: jmr-herdr
description: Run helpers, dev servers and long commands in visible Herdr panes. Use only when HERDR_ENV=1 and you are about to delegate work, start a server or watcher, run a slow command or the build gate, or want a second opinion on a diff.
version: 2.0.0
---

# jmr-herdr

The user can see every pane. Inside Herdr, work you would hand to a hidden subagent runs as a real agent beside yours, where they can watch it, talk to it or stop it. Servers and slow commands get panes too.

Check `test "${HERDR_ENV:-}" = 1` first. If it fails, ignore this skill. Installing jmrsquared-standards is the user's standing request to use Herdr this way. The built-in `herdr` skill owns the command syntax and the installed binary's `--help` wins over both.

```bash
JH="node <skill-dir>/scripts/helper.mjs"     # needs node and herdr, prints JSON
$JH whoami                                   # your pane, kind, depth and other agents in this checkout
$JH spawn --role review --brief-file brief.md [--tier worker] [--kind codex] [--worktree <branch>] [-- --model <id>]
$JH wait [name...] --timeout 1200000 [--any] # run it in the background when you can
$JH read <name>
$JH run --label "dev :3000" -- yarn dev
$JH close <name>                             # or --all
$JH usage --table                            # helpers, models, time and escalations
$JH once --role <role> [--kind k] [--orchestrator] <task>   # start, wait, print the report, close
```

Run `whoami` once before you edit. When `peersInCheckout` lists other agents, tell the user who shares the checkout.

## Delegate

1. Write a brief to a file. The helper knows nothing else: give the goal, what is ruled out, the files to read, what done looks like and what not to touch.
2. `spawn` it. It starts your own agent kind with your permission flags, never more. `--tier` picks the model through `jmr-credit-saver` and `--escalated` marks a `planner` called to unblock a worker.
3. Keep working while it runs.
4. `wait`. Exit 0: every report is ready. Exit 3: a helper is blocked, so read it and ask the user. Exit 4: timeout. Exit 5: the pane is gone. For 4 and 5 read the pane first and never resend the brief blindly.
5. Check the report's claims before you build on them, then `close` it. Say so if you leave one open for the user.

A quick read-only lookup inside the current step can use your built-in subagent, because a pane takes up to a minute to start.

Limits: at most 4 helpers, and a helper never starts helpers (only `--orchestrator` allows that). Read-only helpers share your checkout. Two that edit code each get `--worktree <branch>`, and merging back follows `jmr-standing-rules`.

## When to use what

- **Second opinion:** before committing a change to auth, payments, migrations or infrastructure, or more than about 300 lines, start a reviewer of a different kind if one is installed. Ask only for problems that break behaviour. Close it after 20 minutes without an answer and go on with your own review. Unattended runs use the same kind, because other kinds stalled there for hours.
- **Research:** two to four independent questions, one helper each. You settle conflicts.
- **Parallel build:** one worktree helper per independent part. You review and integrate.
- **The gate:** run `yarn lint:fix` first because it rewrites files, then `yarn build` and `yarn test` in two `run` panes.
- **Servers, watchers and logs:** always a `run` pane, never your own shell. `herdr pane wait-output <pane> --match "ready"` waits for one.
- **Plugins:** `herdr plugin list` and `herdr plugin action list` show what is there. A file viewer suits a review and a notifier suits a message that must reach the user.

`herdr notification show "<title>" --body "<line>" --sound request` when the user must act, or `--sound done` after more than about 10 minutes of work. One per event.

## Never

- Close, type into, prompt or resize a pane you did not create. Read one only when the user asks.
- Answer an approval or question in a helper's pane.
- Run `herdr server stop`, or change sessions, machines, integrations or plugins unasked.
- Deploy from a helper, or let one commit, push or merge unless the user asked for that.
- Pass `--trust-repository` for a repository the user has not verified.

## When something goes wrong

- `detected: false`: Herdr did not recognise the agent, usually after an update. The brief was typed in and the `.done` file still works, but blocked dialogs go unnoticed, so read the pane if it runs long.
- `spawn` exits 3: the new agent shows a first-run dialog. The user answers it.
- Finished without a report: read the pane, then ask once in that pane for the report.
