# jmrsquared-standards

Coding standards as plug-in skills for any AI coding agent. Safety rules on every session; stack-specific skills triggered by task context.

Works across Claude Code, Antigravity (`agy`), Cursor, Windsurf, Cline, GitHub Copilot, Codex, Gemini CLI and 40+ other agents.

---

## Before / After

**Before (cold agent in a fresh worktree):**

> User: "Add a `getOrdersByUserId` procedure to the orders router."
>
> Agent: *writes handler with untyped input, no Zod, forgets the `__tests__/` BDD pair, default-exports a new React component that consumes the result, and finishes with "the change is complete" without running `yarn build`.*

**After (jmrsquared-standards installed):**

> User: same request.
>
> Agent: writes the handler with a Zod input schema, colocated `.feature` + `.steps.ts`, named-exports the React component, runs `yarn build && yarn test && yarn lint:fix`, then: "About to commit to branch `order-search` targeting stage `dev` — confirm?"

---

## What You Get

28 skills. Four are always on. The rest load when the work calls for them.

**Always on**

| Skill | What it does |
|-------|--------------|
| `jmr-standing-rules` | The agent never deploys unasked, knows which branch and stage it is on and confirms before it commits or merges. Build, tests and lint must pass before it says "done", with no `@ts-ignore`, `.skip` or `--no-verify`. |
| `jmr-plain-language` | Plain writing in every reply, commit, pull request, doc and web page, with no em dashes, slogans, inflated words or unchecked claims. `/jmr-plain-language` rewrites text you paste. |
| `jmr-credit-saver` | The strongest model plans, handles risky changes and unblocks. Cheaper models build from the plan. It can also list installed skills you no longer use. Your own model choices go in `~/.config/jmr-credit-saver/models.json`. |
| `jmr-herdr` | Inside [Herdr](https://herdr.dev) only. Helpers, dev servers and slow commands run in panes beside the agent, so you can watch them, talk to them or stop them. |

**Writing code**

| Skill | Used for |
|-------|----------|
| `code-quality` | Any TypeScript, JavaScript or React file: where code lives, names, exports, component form, types, errors and money |
| `trpc-api` | tRPC procedures, the test each one needs and the browser code that calls them |
| `database` | Knex migrations, Kysely queries, Supabase, row level security, Storage and Realtime |
| `auth` | Sign-in, sessions and route guards with Supabase Auth or Better Auth |
| `react-native` | Expo apps, including NativeWind styling and Skia graphics |
| `sst-infra` | SST infrastructure |
| `geekmidas-toolbox` | Apps built on [GeekMidas toolbox](https://github.com/geekmidas/toolbox) (`@geekmidas/*`, `gkm`) |

**Shipping**

| Skill | What it does |
|-------|--------------|
| `jmr-commit` | `/jmr-commit`: a [Gitmoji](https://gitmoji.dev/) and Conventional Commits message, after confirming the branch and stage |
| `jmr-review` | `/jmr-review`: checks a diff or pull request and separates what blocks from what is only a suggestion |
| `agents-execute` | `/agents-execute`: hand off a mission, or say `/agents-execute lets build` to build the repo's own spec. It writes the spec, opens tickets as GitHub issues on a `milestone/<slug>` branch and keeps agents building until that branch is merged into main. Needs a GitHub repository |
| `jmr-cycle` | `/jmr-cycle <slug>`: one step of such a mission. Agents build tickets in parallel and a separate reviewer checks each one before it merges. A crashed run is picked up by the next. The loop stops after 40 cycles or 12 hours |
| `npm-local-publish` | `/npm-local-publish`: publishes an npm package from your Mac with browser approval when CI cannot |

**Design and media**

| Skill | What it does |
|-------|--------------|
| `premium-web-design` | `/premium-web-design`: finds the physical thing your business would be if you could hold it and builds the page around it. It looks and behaves like the real thing, with very few words around it. It never invents facts |
| `jmr-design-taste` | `/jmr-design-taste`: a company website led by photographs, checked in a real browser. Based on [taste-skill](https://github.com/Leonxlnx/taste-skill) (MIT), about 40 MB on first use. Needs Node 22, git and Chrome or Chromium |
| `jmr-unslop` | `/jmr-unslop`: finds what makes a screen look AI-generated, proposes one direction and waits for your answer, then fixes it in nine passes. Also works from the link of a live site |
| `jmr-logo-design` | `/jmr-logo-design`: shows three tested logo concepts and waits for your pick before it builds the kit. Adapted from [logo-design-skill](https://github.com/kaankiziltug/logo-design-skill) (MIT). Needs Python 3 and git |
| `jmr-generate-video` | `/jmr-generate-video`: a cinematic advert, a launch film or a showreel. The advert runs its image and video models on a Google Colab GPU that you start and downloads about 5 GB here for the voice. The launch film shows your real screens and prices and needs no GPU. Built on [HyperFrames](https://github.com/heygen-com/hyperframes) with tracking and cloud off |
| `jmr-video-editing` | `/jmr-video-editing`: edits your own footage into an MP4 with cuts on the beat. It can match the style of a reference video |
| `jmr-assets` | `/jmr-assets`: finds photos (Unsplash, Pexels), transparent cutouts (pngimg), 3D models and lighting (Poly Haven, Sketchfab) and checks whether you may use them commercially |

**Other**

| Skill | What it does |
|-------|--------------|
| `jmr-grill-me` | `/jmr-grill-me`: asks you numbered questions about a plan until every decision is settled. Adapted from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT) |
| `jmr-survey-form` | `/jmr-survey-form`: a 5-minute Google Form, built in your own account, that checks whether companies need your product and signs up pilot users |
| `jmr-file-share` | Copies files to your shared drive so you can open them on another device. It leaves out keys, `.env` files and build output. Set the folder with `JMR_SHARE_ROOT` |
| `jmr-3d-print` | Designs, slices and uploads a print and follows the job. You start each print at the printer. Has tested settings for the Creality SPARKX i7. Needs Node 22 and OrcaSlicer |
| `jmr-help` | `/jmr-help`: this list, inside your agent |

### Moved in version 2

| Old skill | Now in |
|-----------|--------|
| `naming-imports-exports`, `react-tsx-component` | `code-quality` |
| `trpc-procedure`, `bdd-router-tests`, `tanstack-trpc-query` | `trpc-api` |
| `knex-migration`, `kysley-db`, `supabase` | `database` |
| `better-auth`, `supabase-auth` | `auth` |
| `nativewind`, `react-native-skia` | `react-native` |
| `jmr-build-test-lint-gate` | `jmr-standing-rules` |
| `jmr-image`, `gltf-assets` | `jmr-assets` |

---

## Install

Pick your agent. One command. Done.

| Agent | Install |
|-------|---------|
| **Claude Code** | `claude plugin marketplace add jmrsquared/skills && claude plugin install jmrsquared-standards@skills` |
| **Antigravity (`agy`)** | `agy plugin install https://github.com/jmrsquared/skills` |
| **Codex** | Clone repo → `/plugins` → Search "jmrsquared" → Install |
| **Gemini CLI** | `gemini extensions install https://github.com/jmrsquared/skills` |
| **Cursor** | `npx skills add jmrsquared/skills -a cursor` |
| **Windsurf** | `npx skills add jmrsquared/skills -a windsurf` |
| **Copilot** | `npx skills add jmrsquared/skills -a github-copilot` |
| **Cline** | `npx skills add jmrsquared/skills -a cline` |
| **OpenCode** | `npx skills add jmrsquared/skills -a opencode` |
| **Any other** | `npx skills add jmrsquared/skills` |

Install once. Use in every session after that.

These commands pull from GitHub (`jmrsquared/skills`). The repository must be **public** so `claude plugin`, `npx skills`, `gemini extensions`, and raw `curl` installers can fetch it without extra credentials.

### What You Get

Auto-activation is built in for Claude Code, Antigravity (`agy`), Gemini CLI and the repo-local Codex setup below. `npx skills add` installs the full **`skills/`** bundle (**28** skill packages) for other agents, but does **not** install the always-on rule file — tier-1 standing rules + build/test/lint gate will not auto-fire there unless you add the snippet from the always-on section below.

| Feature | Claude Code | Antigravity (`agy`) | Codex | Gemini CLI | OpenCode | Cursor | Windsurf | Cline | Copilot |
|---------|:-----------:|:-------------------:|:-----:|:----------:|:--------:|:------:|:--------:|:-----:|:-------:|
| **28** skills (`skills/**`) | Y | Y | Y | Y | Y | Y | Y | Y | Y |
| Tier-1 rules auto-loaded every session | Y | Y | Y¹ | Y | Y² | Y³ | Y³ | Y³ | Y³ |
| `/agents-execute`, `/jmr-cycle`, `/premium-web-design`, `/jmr-help`, `/jmr-review`, `/jmr-commit`, `/npm-local-publish`, `/jmr-assets`, `/jmr-logo-design`, `/jmr-unslop`, `/jmr-design-taste`, `/jmr-generate-video`, `/jmr-survey-form`, `/jmr-grill-me` slash commands | Y | Y |: | Y | Y |: |: |: |: |
| Statusline badge `[JMR: branch@stage]` | Y | — | — | — | Y⁴ | — | — | — | — |

¹ Codex auto-starts via `.codex/hooks.json` only when run inside this repo's clone. Copy `.codex/hooks.json` + `.codex/config.toml` into your target repo for always-on there too.
² OpenCode reads the project's `.opencode/AGENTS.md` as the always-on surface. The file ships in this repo's `.opencode/AGENTS.md` and is picked up when `npx skills add jmrsquared/skills -a opencode` runs.
³ Cursor/Windsurf/Cline/Copilot: rule files (`.cursor/rules/jmrsquared.mdc`, etc.) ship in this repo and ARE copied into the target project when `npx skills add` runs — but verify after install that your agent picks them up. See per-agent detail section below.
⁴ OpenCode statusline badge requires the bash helper in `hooks/jmr-statusline.sh`. The plugin surfaces it when running through the marketplace install.

<details>
<summary><strong>Claude Code — full details</strong></summary>

The plugin install gives you all **28** skills + SessionStart hook + statusline.

```bash
claude plugin marketplace add jmrsquared/skills
claude plugin install jmrsquared-standards@skills
```

**Standalone hooks (without plugin system):**
```bash
# macOS / Linux / WSL
bash <(curl -s https://raw.githubusercontent.com/jmrsquared/skills/main/hooks/install.sh)

# Windows (PowerShell)
irm https://raw.githubusercontent.com/jmrsquared/skills/main/hooks/install.ps1 | iex
```

Uninstall: `claude plugin uninstall jmrsquared-standards` or `bash hooks/uninstall.sh`

</details>

<details>
<summary><strong>Antigravity (<code>agy</code>) — full details</strong></summary>

The native plugin manifest at `.antigravity-plugin/plugin.json` loads all **28** skills from `skills/` and the always-on tier-1 rules from `rules/jmrsquared-activate.md` automatically on every session.

```bash
agy plugin install https://github.com/jmrsquared/skills
```

To install from a local checkout: `agy plugin install /path/to/jmrsquared-skills`.

Validate: `agy plugin validate .` · Uninstall: `agy plugin uninstall jmrsquared-standards`

</details>

<details>
<summary><strong>Codex — full details</strong></summary>

1. Clone repo → Open Codex in the repo directory → `/plugins` → Search "jmrsquared" → Install
2. Repo-local auto-start is already wired by `.codex/hooks.json` + `.codex/config.toml`

For always-on behavior in OTHER repos too, copy this repo's `.codex/` directory there and enable:

```toml
[features]
codex_hooks = true
```

</details>

<details>
<summary><strong>Gemini CLI — full details</strong></summary>

```bash
gemini extensions install https://github.com/jmrsquared/skills
```

Update: `gemini extensions update jmrsquared-standards` · Uninstall: `gemini extensions uninstall jmrsquared-standards`

Auto-activates via `GEMINI.md` context file every session.

</details>

<details>
<summary><strong>Cursor / Windsurf / Cline / Copilot — full details</strong></summary>

`npx skills add` installs all **28** skill packages. Rule files (always-on tier-1 body) also ship in this repo — verify your agent picks them up after install, or copy manually.

| Agent | Command | Rule file location |
|-------|---------|--------------------|
| Cursor | `npx skills add jmrsquared/skills -a cursor` | `.cursor/rules/jmrsquared.mdc` |
| Windsurf | `npx skills add jmrsquared/skills -a windsurf` | `.windsurf/rules/jmrsquared.md` |
| Cline | `npx skills add jmrsquared/skills -a cline` | `.clinerules/jmrsquared.md` |
| Copilot | `npx skills add jmrsquared/skills -a github-copilot` | `.github/copilot-instructions.md` + `AGENTS.md` |

Each install copies the whole skill folder, including `premium-web-design/kit/`. Re-run after upgrading so default-mode scroll stories keep the runtime. The always-on rule body states that `/premium-web-design` wires scroll through `kit/story.js` on every harness.

Uninstall: `npx skills remove jmrsquared-standards`

> **Windows note:** `npx skills` uses symlinks by default. If symlinks fail, add `--copy`.

</details>

<details>
<summary><strong>OpenCode — full details</strong></summary>

OpenCode reads the project-local `.opencode/AGENTS.md` for always-on rules and `~/.config/opencode/skills/` for the skill catalogue.

```bash
npx skills add jmrsquared/skills -a opencode
```

The install copies the full skill folders (including `premium-web-design/kit/`) into `~/.config/opencode/skills/<name>/` and the always-on rule body to `.opencode/AGENTS.md` in your project. Slash commands (`/jmr-commit`, `/jmr-review`, `/premium-web-design`, etc.) are first-class in OpenCode and work the same as in Claude Code. Re-run the install after pulling this repo so `kit/story.js` stays current.

If you maintain a hand-curated set of skills, mirror changes between `~/.claude/skills/` and `~/.config/opencode/skills/` to keep both agents in sync.

</details>

<details>
<summary><strong>Any other agent (Roo, Amp, Goose, Kiro, 40+ more)</strong></summary>

[npx skills](https://github.com/vercel-labs/skills) supports 40+ agents:

```bash
npx skills add jmrsquared/skills           # auto-detect agent
npx skills add jmrsquared/skills -a amp
npx skills add jmrsquared/skills -a goose
npx skills add jmrsquared/skills -a kiro-cli
npx skills add jmrsquared/skills -a roo
```

Uninstall: `npx skills remove jmrsquared-standards`

**Always-on snippet** — paste into your agent's system prompt or rules file so the tier-1 rules fire every session:

```
jmrsquared coding standards. Standing rules, always on:
1. Never deploy without explicit user confirmation.
2. Establish worktree context (branch + stage) at session start.
3. Always confirm before merging.
Build/test/lint gate: work is not done until `yarn build && yarn test && yarn lint:fix` pass.
No `@ts-ignore`, no `.skip`, no `--no-verify`.
```

</details>

---

## Quick start

In any Claude Code session once installed:

- `/jmr-help` — see the full skill catalogue.
- `/jmr-review` — review your current branch's diff against every skill.
- `/jmr-commit` — generate a Gitmoji + Conventional Commits message and echo the branch/stage confirmation.
- `/premium-web-design`: a landing page built around one realistic object you can play with. If the brand has no logo, it designs one with `/jmr-logo-design` first.
- `/jmr-logo-design`: design a logo. Example: `/jmr-logo-design for Loafwright, a sourdough bakery, warm and a little nerdy`. It shows three concepts as one image and builds the full kit only for the one you pick.
- `/jmr-unslop`: fix a screen that looks AI-generated. Example: `/jmr-unslop the billing dashboard`. It shows what it found and the direction it proposes, then waits for your answer before it edits.
- `/jmr-design-taste`: build a company site led by photographs and sections. Example: `/jmr-design-taste for Northside Bikes, a repair shop in Leith`. It checks the page in a real browser and reports what passed.
- `/agents-execute`: hand off a mission and walk away. Type an objective, or `/agents-execute lets build` to build the spec already in the repo. The agent writes a spec, splits it into a few feature or bug-fix tickets, opens each ticket as a GitHub issue and creates a `milestone/<slug>` branch. It then runs `/jmr-cycle` on a loop until that branch is merged into main. It only asks you about money, migrations on shared databases, legal questions and work that would contradict the spec. The project must be on GitHub; anywhere else it stops and says so. Its planning follows the shape of Matt Pocock's `/to-spec` and `/to-tickets`, built in, so nothing else needs installing.
- `/jmr-cycle <slug>`: one step of a milestone: claim ready tickets, build them in parallel on their own branches, review every pull request with a separate agent, merge approved ones into `milestone/<slug>` and update the status issue. When every ticket is in, it checks the result against the spec, runs the full test gate and merges the milestone into main. `/agents-execute` starts it for you; run it by hand to nudge a milestone along.
- `/npm-local-publish` — publish to npm via Dia + TTY when Trusted Publishing is unavailable.
- `/gltf-assets` — search and download glTF/GLB models (Sketchfab + Poly Haven) and HDRIs.
- `/jmr-generate-video`: make a short advert. Run it with nothing else in a project folder, or point it at a URL, product photos, a business profile PDF or an idea. Add direction in plain words: `/jmr-generate-video for https://example.com, square, 15 seconds` or `/jmr-generate-video story format with a voice`. Needs Node 22+, FFmpeg, git, Python 3, yt-dlp for named songs and a Google account with Colab for the GPU; the Hyperframes CLI and the voice model download on first run.
- `/jmr-survey-form`: build a customer discovery survey as a Google Form. You sign in to Google and approve its permissions yourself; the agent never does either for you.
- `/jmr-grill-me`: get interviewed about a plan before you act on it. Example: `/jmr-grill-me should we move billing to its own service?`. Answer each round by number; it changes nothing until you confirm the result.
- `/jmr-image` — search and download photography. Unsplash needs `UNSPLASH_ACCESS_KEY`; Pexels needs `PEXELS_API_KEY`; without either the script falls back to pngimg, which is CC BY-NC.

The standing rules and the build/test/lint gate are always on — you don't need to invoke them.

---

## Why two tiers?

**Always-on** rules are session-scoped: they need to be present every turn because they're about safety and "done-ness" (don't deploy, run the tests). Burning the tokens each session is worth it.

**Task-scoped** skills are about precision. There's no point loading the `knex-migration` rule when you're editing a React component — and vice versa. Agents with native skill discovery (Claude Code) load these on demand by matching the task to the skill `description`. Agents without (Cursor, Windsurf, Cline) get the tier-1 body via always-on rule files and can reach for tier-2 skills in the `skills/` directory when relevant.

---

## Repo map

```
skills/                          # canonical SKILL.md files — edit here
rules/jmrsquared-activate.md     # tier-1 concat for non-skill-native agents
hooks/                           # Claude Code SessionStart + statusline
plugins/jmrsquared-standards/    # Codex plugin bundle (auto-synced)
.cursor/ .windsurf/ .clinerules/ .github/ AGENTS.md GEMINI.md  # agent rule surfaces (auto-synced)
.github/workflows/sync-skill.yml # CI sync
CLAUDE.md                        # project-level guide for AI agents
```

---

## Contributing

See `CLAUDE.md` for the editing rules. Short version:

1. Edit `skills/<name>/SKILL.md` — never the synced copies.
2. Edit `rules/jmrsquared-activate.md` — never the agent-specific rule files.
3. Update the "What You Get" table when adding or removing a skill.
4. Open a PR. CI rebuilds everything on merge.
