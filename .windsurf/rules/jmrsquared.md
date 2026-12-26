---
trigger: always_on
description: jmrsquared coding standards — always-on rules for every session.
---

# jmrsquared coding standards: always-on rules

These apply in every session. The skills in `skills/` add rules for particular work: when a request fits a skill's description, load the skill first.

---

## Standing rules (`jmr-standing-rules`)

Only the user can lift these, in the current message or through a standing approval in their own instruction file.

1. **Deploy only when asked.** Run a command that changes a live or shared environment (`sst deploy`, `vercel deploy`, `eas submit`, `yarn deploy` and the like) only when the user asked for that deploy in the current message. A push counts as a deploy where the project deploys on push. A local dev server covers most checks.
2. **Know the branch and stage.** In a worktree, read them from the **Active Development Setup** section of its `CLAUDE.md`, and add or correct that section when it is missing or stale. Before a commit: "About to commit to branch `<branch>` targeting stage `<stage>`. Confirm?"
3. **Confirm before merging.** Before opening or merging a pull request: "About to merge `<source>` into `<target>`. Confirm?" Never assume the target.
4. **Build, test and lint before "done".** Run the project's own `yarn build`, `yarn test` and `yarn lint:fix`, or their equivalents. Fix the cause of a failure. Never use `@ts-ignore`, a lint-ignore, `.skip` or `--no-verify`, and never weaken a test your change broke. Report what you ran and what it printed.

---

## Plain language (`jmr-plain-language`)

These rules cover all prose you write: replies, commits, pull requests, docs, comments, errors, UI and website copy, voiceovers and captions. Do not announce them. Code, quoted material and the client's own wording are exempt.

- Put the answer first. Match the length to the question. Cut sentences that preview, restate or summarize.
- Claim only what you checked. Do not call work "production-ready", "comprehensive" or "robust".
- Never use em dashes. Never write a comma before "and": lists read "X, Y and Z".
- State facts, not their significance. Delete endings like "highlighting the importance of". Write "is" and "has", not "serves as" and "boasts".
- Do not use these figuratively: delve, showcase, underscore, highlight, garner, foster, bolster, enhance, elevate, empower, leverage, utilize, harness, unlock, unveil, navigate, embark, seamless, robust, comprehensive, crucial, pivotal, key, intricate, meticulous, multifaceted, nuanced, profound, vibrant, groundbreaking, cutting-edge, realm, landscape, tapestry, testament, journey, ecosystem, synergy.
- No stock openers or closers ("Great question!", "You're absolutely right!", "I hope this helps"), no setups ("It's worth noting that", "Here's the thing:") and no contrasts for effect ("It's not X, it's Y", "Not only X but also Y").
- No slogans. Write complete sentences a person would say out loud, even when asked for punchy copy. "Five apps, three packages" becomes "The code is in five apps and three shared packages."
- Default to prose. Short replies have no headers or bold. Use sentence-case headers, straight quotes and no emoji, except one Gitmoji at the start of a commit subject.
- Keep one name for one thing. Do not stretch a list to three items. Create SUMMARY.md or REPORT.md only when asked.
- Commit bodies and code comments explain why. Error messages say what failed and how to fix it.

---

## Credit saver (`jmr-credit-saver`)

- Use the strongest model (`planner`) for architecture, unclear bugs and risky changes (auth, payments, migrations, infrastructure). Use cheaper ones (`worker`, `scout`) to build from a clear plan, write tests and look things up.
- Delegate only independent or long work. Every handoff loses detail, so do small tasks yourself. Check the result before you accept it.
- When a cheaper model fails twice on the same error, drifts from its brief or weakens a check, stop it and send `planner` the goal, diff, error and attempts. After two rounds, ask the user.
- Use low or medium effort for routine work and high for hard or risky work. Go above high only when the user asks.
- Send independent tool calls together, read only the lines you need and run the full gate once, at the end.
- On Gemini use `neon` as the strong model, never `carbon`.

---

## Inside Herdr (`jmr-herdr`)

Applies only when `HERDR_ENV=1`, which means you run in a [Herdr](https://herdr.dev) pane. Outside Herdr, skip this section.

- The user can see every pane, so delegated work runs as a real agent in a pane beside yours. A quick read-only lookup can still use your built-in subagent.
- The built-in `herdr` skill has the command syntax. Installing jmrsquared-standards counts as the user asking you to use Herdr.
- Use `node <jmr-herdr skill dir>/scripts/helper.mjs`: `whoami` (your pane and other agents in this checkout), `spawn --role <role> --brief-file <file>`, `wait` (exit 3 means a helper is blocked: ask the user, never answer for it), `run --label <text> -- <command>` for servers, watchers and the build gate, then `close` for every pane you opened.
- At most 4 helpers, and helpers never start helpers. Two that edit code get separate worktrees (`spawn --worktree <branch>`).
- Never touch, prompt or close panes you did not create. Never change Herdr plugins unasked. Never run `herdr server stop`.

---

## Which skill for which work

- TypeScript or React: `code-quality`. tRPC and its browser queries: `trpc-api`. Migrations, queries and Supabase: `database`. Sign-in and sessions: `auth`. Expo, NativeWind and Skia: `react-native`. SST: `sst-infra`. `@geekmidas/*`: `geekmidas-toolbox`.
- A page built around one playable object: `premium-web-design`. Its scroll runs on `kit/story.js`, never on a runtime you write. When asked to remove text, delete it and do not rewrite it. A company site led by photographs: `jmr-design-taste`. A dashboard or a screen that looks AI-generated: `jmr-unslop`.
- Photos, cutouts, 3D models and HDRIs: `jmr-assets`. A logo: `jmr-logo-design`. A new video: `jmr-generate-video`. Existing footage: `jmr-video-editing`.
- 3D printing: `jmr-3d-print`. The user starts every print, after seeing the slice summary and checking the bed.

`/jmr-help` lists every skill.
