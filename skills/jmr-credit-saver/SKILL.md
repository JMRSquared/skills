---
name: jmr-credit-saver
description: Save usage credits by matching the model and effort to the work, keeping context small and escalating early when a cheaper model is stuck. Use when delegating to subagents or helpers, choosing a model or effort level, or when the user asks to cut token use or clean out unused skills.
version: 2.0.0
---

# Credit saver

| Tier | Use for |
|---|---|
| `planner` (strongest) | Architecture, plans over several files, unclear bugs, risky changes (auth, payments, migrations, infrastructure) and unblocking a stuck worker |
| `worker` (mid) | Building from a clear plan, tests, routine fixes, running checks |
| `scout` (lightest) | Read-only lookups, finding files, summarising logs |

`scripts/route.mjs resolve --harness <claude|agy|codex|...> --tier <tier>` prints the model and flags for an agent, and `config` shows the mapping in use. The defaults are in `references/models.md`. The user can override them in `~/.config/jmr-credit-saver/models.json`. Never write one person's model choice into a project repo. On Gemini use `neon` as the strong model and never `carbon`.

## Delegate only when it pays

Every handoff costs a fresh context and loses detail. Do a small or tightly linked task yourself. Delegate independent work, long searches and well-planned building.

- The brief holds the goal, the plan excerpt, the files, what not to touch and the command that proves it works. Give paths and line numbers, not pasted files.
- Pass the tier's model to the subagent tool. Inside Herdr, use `jmr-herdr` with `spawn --tier <tier>`.
- Read the diff and the check's output before you accept the work.

## Effort

Low for lookups and following a clear plan, medium for normal work, high for hard planning, risky changes and stuck work. Go above high only when the user asks. An agent cannot change its own session's effort, so tell the user when it no longer fits the work.

## Escalate early

Stop a cheaper model and go to `planner` when it fails twice on the same error without learning anything, edits outside its brief, weakens a check to get a pass or meets a decision the brief did not settle.

Send a small packet: the goal, the diff, the trimmed error and one line per attempt. `planner` returns either the exact fix or a clearer brief. After two rounds without a pass, stop and take the failure and the options to the user.

## Keep context small

- Search first, then read the lines you need.
- Send independent calls together in one turn.
- Run the narrow test while you edit and the full gate once at the end. Do not repeat a pass when nothing changed.
- Let formatters, `rg`, `jq` and scripts do bulk edits.
- Suggest a fresh session for unrelated work.

Never skip the build, test and lint gate to save credits. Never leave a risky change to a cheap model without a `planner` review.

## Clean out unused skills

Each installed skill costs tokens in every session. `node <skill-dir>/scripts/skills.mjs --days 60` lists each one's last recorded use, cost and near-duplicates. It only reads. Give the user a list to keep, merge or switch off and change nothing before they agree. A skill with no recorded use may still belong to a current project. Prefer switching off to deleting, and copy the settings file first.
