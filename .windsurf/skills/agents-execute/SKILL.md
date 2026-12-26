---
name: agents-execute
description: "Plan a mission and build it unattended: spec, tickets as GitHub issues, then parallel agents until the milestone branch is merged into main. Use only when the owner runs /agents-execute, with an objective or 'lets build' for the repo's own spec."
version: 2.0.0
---

# /agents-execute: Autonomous Mission Execution

`/agents-execute` turns a mission into a milestone and starts agents building it. It writes the spec, splits it into tickets, publishes them as GitHub issues on a new `milestone/<slug>` branch, then starts `/jmr-cycle` on a loop. `/jmr-cycle` builds, reviews and merges until that branch is merged into the base branch.

## Contract

The user's objective is your **mission** and they are out of the loop until it lands. Decide every engineering, product and operational question yourself from the repo, its docs, tests and research. Record each choice in `notes/decisions.md` and continue.

The run's authority is the `/jmr-cycle` Authority section: it replaces the commit, merge and deploy confirmations in `jmr-standing-rules` and `jmr-commit` for this mission, inside that section's limits.

**Definition of done:** `milestone/<slug>` is merged into the base branch, with every ticket merged, the spec check run once and the full gate passing. `/jmr-cycle` reaches it; this skill starts it.

**Speed is the goal.** Land working features in as few cycles as possible. A feature that works is done, even when the code could be nicer. Plan the smallest set of tickets that delivers the mission and leave everything else out of scope.

## Technology

- Keep the stack the repo already builds with. Add a dependency only when that stack cannot do the job. Record the reason in `notes/decisions.md` and in the spec's implementation decisions.
- When the repo has no tool for the job yet, use the current stable release of TypeScript, React, Next.js, the GeekMidas toolbox (`gkm` and `@geekmidas/*`), tRPC, Zod, TanStack Query, Kysely, Knex, Supabase, Better Auth, SST, Expo, React Native or NativeWind. Use Node. A GeekMidas app uses pnpm. Every other app uses Yarn.
- Do not take a beta, an old major copied from a tutorial, or a tool this pack has no skill for, unless the mission text names that tool. If the mission names a tool, use it.
- Tickets use only tools the spec names. Builders follow the same rule from the `jmr-cycle` standards brief.

## Requirements

- **A GitHub repository you can push to.** Tickets, claims, reviews and status live in GitHub issues and pull requests. Without one, `/agents-execute` stops; there is no local fallback.
- **`gh`**, signed in.
- **`jmr-cycle`**, which ships with jmrsquared-standards. Set `CYCLE="node <jmr-cycle skill directory>/scripts/cycle.mjs"`. The directory is `~/.agents/skills/jmr-cycle`, `~/.claude/skills/jmr-cycle`, `~/.gemini/config/plugins/jmrsquared-standards/skills/jmr-cycle`, `~/.config/opencode/skills/jmr-cycle` or the plugin's `skills/jmr-cycle`.
- **Optional: Herdr.** Inside a Herdr pane (`HERDR_ENV=1`), set `JH="node <jmr-herdr skill directory>/scripts/helper.mjs"` from the same skills directory. Exploration helpers, the loop and every cycle then run in panes the owner can watch.
- **Optional: the savvy-progress mod** for Claude Code. When `mcp__savvy-progress__progress` is among your tools (load it with ToolSearch when it is deferred), report planning to the bar above the prompt as the steps below say; each cycle keeps it current after that. Skip every progress call silently when the tool is absent.

## Loading jmr-cycle

When you reach step 8, read `SKILL.md` and `steps/running.md` in that same `jmr-cycle` directory yourself. Nothing loads them for you. Steps 4 and 5 are the whole planning procedure, even when `to-spec` or `to-tickets` is installed.

## Steps

1. **Preflight.** Run `$CYCLE preflight`. On exit 5, print its message and stop: `/agents-execute` needs a GitHub repository. Never create, publish or reconfigure a repository yourself; that is the owner's call. Note `defaultBranch` from its output.

2. **Find the mission.**
   - An objective in the prompt is the mission.
   - A prompt with no objective ("lets build", "build it", "go") means: build what the repo already specifies. First run `$CYCLE resume`. Go to step 8 for each milestone under `resume`. Each slug under `unpublished` is a branch whose publish failed: rerun step 7's `publish` from a worktree of it, then go to step 8 for it too. When anything was resumed, stop there. Otherwise find the spec: a PRD, spec, roadmap or design doc under `docs/`, the README's roadmap, or GitHub issues that describe planned work. Pick the most complete unbuilt one and record why in `notes/decisions.md`. When no spec or objective exists, stop and say so: nothing can be built from nothing.
   - Choose a short kebab-case `<slug>` with no `milestone/<slug>` branch on `origin`. Pick a 2 to 6 letter uppercase scenario prefix (`PAY`).
   - The mission folder is `${TMPDIR:-/tmp}/agents-execute/<slug>/`. Write the mission and its outcomes as checkable statements in its `notes/mission.md`. `notes/decisions.md` collects dated decisions until step 7 commits it.
   - Progress: call the progress tool with `title` (the milestone title, a few words) and `phase: "plan"`.

3. **Explore.** Start at most two exploration helpers in parallel on the `scout` tier (`jmr-credit-saver`), as `$JH spawn --role explore-<area> --tier scout` panes inside Herdr and as `scout`-tier subagents elsewhere: one for the code the mission touches and its test setup, one for external docs (`research`) when the mission needs a service or library the repo does not use yet. Skip the second when it does not. Each writes markdown into the `notes/` folder. Read the repo's `CLAUDE.md` or `AGENTS.md`, glossary and `docs/adr/` and use their vocabulary (`domain-modeling`). Done when every area the mission touches has a notes file an implementer could start from.

4. **Spec.** Write `spec.md`: the problem, the solution, numbered user stories, implementation decisions, testing decisions and what is out of scope.
   - Leave out file paths and code. Put polish, extras and cleanup out of scope.
   - Name where tests attach: existing places before new ones, as high in the stack as possible and as few as possible. Pick them yourself and record why in `notes/decisions.md`.
   - Add **acceptance scenarios** with ids `<PREFIX>-001`, `<PREFIX>-002` and so on, one to three per user story. Status counts these ids in test titles. Each is something a user or caller sees ("a captured charge can be refunded in full"), never an internal detail ("`refund()` returns a `Refund`").
   - When the mission ships a screen, add a `## UI direction` section with the five lines from `jmr-unslop` (product, character, world, moments, signature), so every ticket builds one look. A customer-facing page uses the `PRODUCT.md` brief from `premium-web-design` instead.
   - Done when every outcome has a user story and every user story has a scenario.

5. **Tickets.** Write `tickets.json`: four to eight **feature tickets** that can mostly build at the same time. Each is something a user could try once it merges, built through every layer it needs, in 30 to 60 minutes. Split a bigger one along what the user can do ("save a card", then "charge a saved card").

   ```json
   { "id": "T03", "type": "feature", "title": "Refund a captured charge",
     "body": "What the user can do when this merges, the spec sections and user stories it covers, how to check it works.",
     "blockedBy": ["T01"], "scenarios": ["PAY-004", "PAY-005"], "serial": "db", "risk": true }
   ```

   - `type` is `feature` or `fix`; `$CYCLE validate` rejects anything else. The title names the outcome, not the code. In a refactor or migration, name what works afterwards ("Checkout runs on the new payments client").
   - Helpers, types, refactors, tests and docs belong to the feature that needs them, never to a ticket of their own.
   - `serial` (optional): tickets that share a value, such as a database schema, never build at once.
   - `risk` (optional): `true` only for a database migration, payment code or infrastructure. Those build and review on the top model and the rest on `worker`.

   **The body** is all the implementer reads, so leave nothing to invent: the spec sections, the decisions already made and the links they would otherwise search for. `validate` accepts a one-paragraph body, so this is your job. Pictures, few:
   - A screen that is new to the product: one generated PNG at `docs/milestones/<slug>/visuals/<id>-<name>.png`, embedded with a repo-root path: `![card form](docs/milestones/payments/visuals/T01-card-form.png)`. At most three per milestone, and none without an image tool.
   - A changed layout: a screenshot of a short HTML sketch in the product's own type and colours, in the same folder. Describe smaller changes in words.
   - A flow that is easier to see than to read: a mermaid block.
   - The text wins over a picture. `publish` uploads each local picture as a comment, which needs `gh` 2.99 or newer.

   **Check the whole set:**
   - Merge any ticket a user could not try on its own into the one it serves.
   - Every scenario sits on exactly one ticket and every user story is covered.
   - A `blockedBy` edge stands only where one ticket calls the other's real code. When it needs only the interface, write that interface (names, types, routes) into both bodies and drop the edge.
   - Two tickets that edit one file share a `serial`, or both bodies pin the exact names.
   - How a screen looks belongs in the ticket that builds it. Only a mission to fix looks has one ticket per screen, with scenarios a test can check ("every nav row has one line icon and no emoji").

   Progress, once the set is final: `total` (ticket count), `done: 0`, `phase: "delegate"`.

6. **Milestone file.** Write `milestone.json`:

   ```json
   { "version": 1, "slug": "payments", "title": "Card payments",
     "base": "main", "branch": "milestone/payments", "scenarioPrefix": "PAY",
     "install": "yarn install",
     "check": ["yarn typecheck", "yarn lint"],
     "gate": ["yarn build", "yarn test", "yarn lint"],
     "fix": ["yarn lint:fix"],
     "testReports": ["yarn vitest run --reporter=json --outputFile=$JMR_RESULTS/vitest.json"],
     "land": "merge", "deploy": [] }
   ```

   - `base` is `defaultBranch` unless the prompt names another.
   - `gate` is the repo's own build, test and lint commands, in forms that check without rewriting files. It runs on the milestone branch in the background after merges. `check` is the fast subset each pull request runs (typecheck and lint, scoped to what changed when the repo can); implementers and reviewers add the ticket's own tests. Leave out anything slower than a few minutes. When the repo builds with Turborepo, start every `check` and `gate` command with `TURBO_CACHE_DIR=${TMPDIR:-/tmp}/jmr-cycle/<slug>/turbo-cache` so all worktrees share one cache: an unchanged package then costs seconds in every builder, reviewer and gate (Jon's type-check went from 6 minutes to 7 seconds). `fix` holds the rewriting forms (formatters, `lint:fix`) that implementers run before committing. In a jmrsquared repo `fix` and `gate` together are the build, test and lint rule in `jmr-standing-rules`.
   - `testReports` writes JSON (Jest, Vitest) or JUnit XML (pytest `--junitxml`, gotestsum and most other runners) into `$JMR_RESULTS`, so status can show pass and fail per scenario.
   - `land` is `merge` unless the prompt says the owner merges it, which makes it `pr`.
   - `deploy` lists only deploy commands the prompt asked for, run after landing. Write a step that must never run twice (a seed, a one-off data fix, a release notification) as `{ "run": "<command>", "once": true }`: if a crash cuts it off, the owner decides whether it ran.

7. **Publish.** Run `git fetch origin <base>`, then `git worktree add -b milestone/<slug> "${TMPDIR:-/tmp}/agents-execute/<slug>/wt" origin/<base>` and work inside that worktree. Write `docs/milestones/<slug>/` with `milestone.json`, `spec.md`, `tickets.json`, `decisions.md` (from `notes/decisions.md`, plus the mission's outcomes) and `context.md`. `context.md` is what every implementer reads in place of the repo's own docs, so keep it under 150 lines: the repo's rules from `CLAUDE.md` or `AGENTS.md`, its glossary terms the mission uses, the ADRs that constrain it, the commands from `milestone.json` and the rows of the `jmr-cycle` `briefs/standards.md` table that match this milestone's files. From the worktree root:
   1. `$CYCLE validate --milestone <slug> --tickets docs/milestones/<slug>/tickets.json`. Fix every error.
   2. Commit with `jmr-commit`, then `git push -u origin milestone/<slug>`. The `visuals/` files the ticket bodies embed go in this commit. `publish` can only upload a picture that is on disk.
   3. `$CYCLE publish --milestone <slug> --tickets docs/milestones/<slug>/tickets.json`. It is safe to rerun; on failure, fix the cause and run it again before going on.
   4. `git worktree remove` the worktree.

8. **Run.** Keep every cycle out of this session's context: each starts empty and reads its state from GitHub. `steps/running.md` in `jmr-cycle` has the commands. The loop starts an agent only when GitHub shows work one can do. It stops at 40 cycles or 12 hours, whichever comes first.
   - Inside Herdr: start the loop in its own pane with each cycle as an agent pane beside it. Write its log to `${TMPDIR:-/tmp}/agents-execute/<slug>/loop.log`. Give the cycle `--kind` set to your own agent kind and the permission flags this session runs with.
   - Claude Code or Antigravity (`agy`) with a shell: start `$CYCLE loop --milestone <slug>` in the background (for Antigravity, `-- agy -p --mode auto`). When headless permissions would block the cycle's `git`, `gh` or `node` calls, put the agent command and flags after `--`.
   - Any other agent: run your agent's loop mechanism with the subagent prompt from `steps/running.md`, so each cycle runs in its own subagent.
   - A harness with no loop: tell the user to run `$CYCLE loop --milestone <slug>` in a terminal.
   - Do not watch the loop. Once it runs, report (step 9) and end your turn: each cycle keeps the progress bar and the status issue current.

9. **Report.** In at most six lines: the milestone branch, the status issue link, ticket and scenario counts, how the loop runs (name the pane inside Herdr), the decisions that shape the build. Say that the loop runs until `milestone/<slug>` is merged into `<base>`.

## Skills to reach for

| Need | Skill |
|------|-------|
| Domain terms, glossary, ADRs | `domain-modeling` |
| Interface and module boundaries | `codebase-design` |
| Facts from docs or third-party APIs | `research` |
| "How should this behave or look" | `prototype` (throwaway, then decide) |
| How a screen should look | `jmr-unslop` for apps and dashboards, `premium-web-design` for customer-facing pages |
| Standards every builder and reviewer applies | the Standards table in `jmr-cycle` |
