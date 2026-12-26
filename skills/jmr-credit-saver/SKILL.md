---
name: jmr-credit-saver
description: Always-on credit and token saving workflow for every session. Routes planning, architecture and stuck-worker review to the most capable model, delegates scoped implementation, tests and lookups to cheaper models and trims wasted context across turns. Triggers automatically on any multi-step task, delegation or when the user asks to save credits, cut token usage or route models.
version: 1.0.0
---

# Credit saver

Use the most capable model for thinking, planning and unblocking. Use cheaper models for scoped execution and read-only lookups. Never let a cheap model burn credits spinning in a loop: escalate to the top model for review and correction as soon as it stalls.

## Three model tiers

Every task maps to one of three tiers. Resolve the exact model name and CLI flags for your agent with `scripts/route.mjs` or `references/models.md`.

| Tier | Role | Use for |
|---|---|---|
| `planner` | Most capable model | Architecture, multi-file plans, ambiguous bugs, risky changes (auth, payments, migrations, infra), final review of tricky diffs and correcting a stuck `worker` |
| `worker` | Cheaper mid-tier model | Implementing a concrete plan, writing or updating tests, routine refactors, fixing clear lint or type errors, running checks |
| `scout` | Lightest model | Read-only codebase lookups, grep and file discovery, summarizing logs or docs, trivial mechanical edits |

Users can override any agent or tier in `~/.config/jmr-credit-saver/models.json` (or the path in `JMR_CREDIT_SAVER_CONFIG`). Never write machine-specific model choices into the project repository.

## Core loop

1. **Triage first.** If the task is a quick lookup or one-line mechanical edit, run it on `scout` or `worker` without a planning step. If it touches multiple files, changes architecture or has unclear requirements, plan on `planner` first.
2. **Write a tight plan on `planner`.** State the goal, exact files to touch, interfaces or edge cases, what not to change and the verification command. A clear plan lets a cheaper model finish in one pass instead of guessing across ten turns.
3. **Delegate execution to `worker` (or `scout`).** Pass the plan excerpt, target file paths and verification command. Do not paste whole files into the brief when paths and line ranges are enough.
   - Outside Herdr: pass the tier's model parameter to your built-in subagent tool (for example `model: "sonnet"` or `"haiku"` in Claude Code, `Model: "flash"` or `"flash_lite"` in Antigravity).
   - Inside Herdr (`HERDR_ENV=1`): follow `jmr-herdr` and pass `--tier` plus the tier's model flag after `--` to `helper.mjs spawn` so the Herdr pane title shows the tier and model:
     ```bash
     node <jmr-herdr dir>/scripts/helper.mjs spawn --role impl-auth --tier worker --brief-file brief.md -- --model gemini-3.8-flash-medium
     ```
     Pass `--escalated` when spawning a `planner` pane to unblock a stuck worker. Run `helper.mjs usage --table` to inspect tier, model and escalation usage across the session.
4. **Verify before accepting.** Check the worker's diff and command output. A cheap model claiming "tests pass" is not proof until the verification command runs clean.

## Reasoning effort

Effort is a second dial next to the model. High effort on routine work uses many tokens for the same result.

| Effort | Use for |
|---|---|
| Low | Lookups, status checks, mechanical edits, following a clear plan |
| Medium | Normal implementation, tests, routine reviews. The default when unsure |
| High | Hard planning, risky changes (auth, payments, migrations, infra), ambiguous bugs and unblocking a stuck worker |

Do not use the levels above high unless the user asks. If low or medium effort fails twice on the same problem, raise the effort or escalate to `planner` instead of trying again at the same level.

Set it when starting an agent (`claude --effort medium`, or the `-low`, `-medium` or `-high` ending of an Antigravity model name). An agent cannot change its own session's effort, so recommend a change to the user when the work no longer fits. Follow an effort level the user chose.

## Escalate when a cheaper model is stuck

A cheaper model burning turns on a problem it cannot solve costs more than asking the top model once. Stop the `worker` or `scout` and escalate to `planner` as soon as any of these happen:

- **Two failed attempts** at the same build, type or test error with no new root-cause progress.
- **Scope drift or shortcutting:** the worker edits files outside its brief, adds `@ts-ignore`, skips tests or weakens assertions to make a check pass.
- **Hidden ambiguity:** the code contradicts the plan or requires a design decision the brief did not settle.
- **Tool loop:** repeated reads of the same files or repeated failing commands.

### Escalation packet

Keep the handoff to `planner` small so the expensive model spends its tokens on the bug instead of rereading the repo:

1. **Goal and plan excerpt:** the 3 to 5 lines the worker was asked to satisfy.
2. **Current diff:** `git diff` (or the changed file paths and line ranges if large).
3. **Exact failure:** the failing command and the trimmed error lines (drop passing test output and stack noise).
4. **What was tried:** one line per failed attempt so `planner` does not repeat them.

### What `planner` returns

`planner` reviews the diff and failure, identifies the root cause and picks one of two outputs:

- **Small or subtle fix:** `planner` writes the exact corrected patch directly so the issue closes in one turn.
- **Larger rework:** `planner` writes a revised, unambiguous brief with exact file changes and sends it back to `worker`.

Cap escalation at two rounds per task. If a task is still failing after two `planner` reviews, stop and ask the user with the failure summary and options.

## Other credit-saving habits

Model routing saves the most when paired with lean context and fewer round trips:

- **Read selectively.** Search for symbols with grep before reading files. Read specific line ranges on large files instead of loading thousands of lines into context.
- **Batch independent calls.** Issue parallel reads, searches and edits in one turn so the conversation history is not re-sent for every single file. Chain dependent shell commands (`yarn lint:fix && yarn build && yarn test`) instead of one command per turn.
- **Keep subagent briefs lean.** Pass file paths and line numbers instead of pasting file contents, lockfiles or full logs.
- **Run narrow checks while iterating.** Run the single touched test file during edits. Run the full build, test and lint gate once before finishing. Do not re-run a passing suite when no files changed.
- **Use deterministic tools over model turns.** Let formatters, `lint:fix`, `rg`, `jq` and small scripts handle bulk edits or log filtering.
- **Keep sessions fresh.** Compact or start a fresh session when switching to an unrelated task so old tool output does not ride along on every turn.

## Clean out unused skills

Every installed skill adds its name and description to each session. When the user asks for a clean-up, run:

```bash
node <this skill's dir>/scripts/skills.mjs --days 60
```

It lists each skill with its last recorded use, its token cost and any similar skills. It also lists the connected tools that were used. It only reads. Tokens are estimated at four characters each.

Then give the user a list of what to keep, merge or switch off:

- A skill without a recorded use may still be needed. Check whether a current project uses its technology first.
- Prefer switching off over deleting. Copy the settings file before changing it.
- Change nothing until the user agrees to the list.

## Helper script

Use `scripts/route.mjs` when you want deterministic tier resolution or CLI flags without guessing:

```bash
# Resolve model and flags for a harness and tier
node <this skill's dir>/scripts/route.mjs resolve --harness claude --tier worker

# Classify a task kind into a tier
node <this skill's dir>/scripts/route.mjs classify --task escalate

# Show active config path and effective mapping
node <this skill's dir>/scripts/route.mjs config
```

## Boundaries

- Never skip `yarn build`, `yarn test` or `yarn lint:fix` to save credits.
- Never downgrade a risky change (auth, payments, migrations, infra or security fixes) to a cheap model without a `planner` review.
- For Gemini models, never use `carbon`. Use `neon` as the stronger (`planner`) model.
- When running inside a single-model tool that exposes no subagent model switch, apply the context, batching and escalation-to-user habits and recommend switching models manually when moving between planning and routine edits.
