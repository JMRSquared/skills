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

Two tiers.

**Tier 1 — always-on (injected every session):**

| Skill | Enforces |
|-------|----------|
| `jmr-standing-rules` | No silent deploy. Worktree context (branch + stage). Confirm before merge. |
| `jmr-build-test-lint-gate` | `yarn build && yarn test && yarn lint:fix` before "done". No `@ts-ignore`, no `.skip`, no `--no-verify`. |
| `jmr-plain-language` | Plain-language prose in every reply, commit, PR, doc and comment, applied without being asked. Bans measured AI tells: words like "delve" and "showcase", em dashes, a comma before "and", "not X but Y" contrasts, slogans, "Great question!" openers and unverified "all tests pass" claims. Website copy and video scripts must also pass its check before they ship. |
| `jmr-herdr` | Only when the agent runs inside [Herdr](https://herdr.dev). Work the agent would hand to a hidden subagent runs as a real agent in a pane beside it, so you can watch it, talk to it or stop it. Dev servers, watchers and the build/test/lint gate get their own labelled panes. Parallel code changes get separate worktrees. Helpers report back through a file and the agent closes the panes it opened. `/agents-execute` runs every build cycle in a pane, with its builders and reviewers beside it. Works for Claude Code, pi, Cursor, Codex, OpenCode and every other agent Herdr hosts. |
| `jmr-credit-saver` | Routes planning, risky reviews and stuck-worker unblocking to the most capable model while delegating scoped implementation, tests and read-only lookups to cheaper models. Escalates a stalled worker to the top model with a compact diff and error packet instead of looping. Covers Claude Code, Antigravity (`agy`), Codex, Gemini CLI, OpenCode, Cursor and Herdr panes, with local overrides in `~/.config/jmr-credit-saver/models.json`. |

**Tier 2 — task-scoped (activated by context):**

| Skill | Fires on |
|-------|----------|
| `trpc-procedure` | tRPC procedure edits |
| `bdd-router-tests` | New/changed tRPC procedure |
| `knex-migration` | Knex migration edits |
| `kysley-db` | Kysely DB/repository/query code |
| `react-tsx-component` | `.tsx` component edits |
| `premium-web-design` | Marketing / product / landing pages. Builds the page around one realistic object you can play with, in a calm frame with very few words (also `/premium-web-design`) |
| `better-auth` | Better Auth config, routes, adapters, client |
| `supabase` | Supabase client, RLS, SQL policies, Storage, Realtime |
| `supabase-auth` | Supabase Auth flows, guards, session + profile loading |
| `tanstack-trpc-query` | Frontend `useQuery` / `useMutation` edits |
| `react-native` | React Native screens / components, Expo Router, FlatList edits |
| `nativewind` | RN `className` styling, `tailwind.config.js`, NativeWind setup |
| `react-native-skia` | `@shopify/react-native-skia` imports — Canvas, paths, shaders, animations |
| `sst-infra` | `infra/**`, `sst.config.ts` edits |
| `geekmidas-toolbox` | A GeekMidas toolbox app: `@geekmidas/*`, `gkm.config.ts` or the `gkm` CLI. Endpoints and infrastructure stay in that kit |
| `naming-imports-exports` | Any TS/TSX edit |
| `code-quality` | Any TS/TSX edit |
| `npm-local-publish` | Local npm release when CI OIDC fails or user asks to publish with 2FA (Dia + TTY expect) |
| `pngimg-assets` | Searching or downloading transparent PNG assets from pngimg.com (CC BY-NC gate) |
| `gltf-assets` | Searching or downloading glTF/GLB (Sketchfab + Poly Haven) and HDRIs for R3F / `/premium-web-design` |
| `jmr-image` | Searching or downloading photography — Unsplash then Pexels (commercial-safe), pngimg fallback for cutouts |
| `jmr-logo-design` | Asking for a logo, wordmark, monogram, app icon or favicon, or a critique or redesign of one. `/premium-web-design` also runs it when the brand has no logo |
| `jmr-unslop` | Asking to unslop, polish or clean up a screen that looks AI-generated, or a screen showing the usual tells (purple gradients, glows, emoji labels). Builders in `/jmr-cycle` apply it to every screen they touch and `/premium-web-design` uses its checklist |
| `jmr-design-taste` | Asking for tasteskill, or a company site led by photographs and sections (a cafe, clinic, shop or SaaS). `/premium-web-design` and `/jmr-generate-video` use its palettes, brand icons, photographs and checks |
| `jmr-generate-video` | Asking for a promo, launch or explainer video |
| `jmr-video-editing` | Asking to edit raw footage, B-roll or clips into an MP4 video, match a reference video style or sync cuts to music |
| `jmr-survey-form` | Asking for a customer discovery survey, pilot sign-up form or Google Form about your product |
| `jmr-file-share` | Asking to put a file "on the NAS", "on tank" or "on the share", or to open something from another device. Copies it into your mounted shared storage (default `/mnt/tank/media/herdr`, set with `JMR_SHARE_ROOT`), keeping its place in the project. Leaves out `.git`, `node_modules`, build output, `.env` files and keys. Asks before copying more than 5 GB. Never moves or deletes. Machine-specific rules go in `~/.config/jmr-file-share/notes.md`, outside the repo |
| `jmr-3d-print` | Asking to print something, design a printable part, download a model from Printables, estimate print time or check, pause or cancel the 3D printer. Builds one part or object per colour, slices it on this machine with OrcaSlicer and the printer's official quality presets, then checks the time, plastic, colour swaps and fit on the bed. It suggests the cheaper print order when colours are on separate objects. It uploads the file and follows the job over your network through the printer's Moonraker API. You start each print on the printer's touchscreen, so a person always checks the bed first. Ships tested settings for the Creality SPARKX i7 with its 4-colour filament box. The printer's address goes in `~/.config/jmr-3d-print/printer.json`, outside the repo. Needs Node 22 and OrcaSlicer |

**Companion:**

| Skill | Use |
|-------|-----|
| `agents-execute` | `/agents-execute`: hand off a mission, or just `/agents-execute lets build` to build the repo's own spec. Writes the spec and tickets, opens them as GitHub issues on a new `milestone/<slug>` branch, then runs `/jmr-cycle` on a loop until that branch is merged into main. Inside Herdr you watch every cycle in its own pane. With the [savvy-progress](https://github.com/johnnyvizz/claude-kit/tree/main/plugins/savvy-progress) mod in Claude Code, a progress bar above the prompt counts tickets merged. Needs a GitHub repository |
| `jmr-cycle` | `/jmr-cycle <slug>`: moves a milestone forward one step: parallel agents build ready tickets on their own branches, a separate reviewer agent checks that each feature works before it merges into `milestone/<slug>`. Style suggestions never block a merge. Status is posted to a GitHub issue. Safe to repeat: its loop runner starts every cycle in a fresh session, and only when GitHub shows work an agent can do, so idle waits cost nothing. It stops after 40 cycles or 12 hours. If a run crashes, the next one picks up its tickets, branches and deploy steps where it stopped |
| `premium-web-design` | `/premium-web-design`: finds the physical thing your business would be if you could hold it, such as a wheel you flick or a machine you explore. Then it builds the page around that thing. It looks real and responds like the real thing, with one plain typeface and very few words around it. It never invents facts. When you ask it to remove text it deletes it. Uses real photos, 3D or generated scenes when a generation tool is available (also Tier 2 auto-fire) |
| `jmr-commit` | `/jmr-commit` — [Gitmoji](https://gitmoji.dev/) + Conventional Commits + branch/stage confirm |
| `jmr-review` | `/jmr-review` — audit current diff against every skill |
| `jmr-help` | `/jmr-help` — quick-reference card |
| `jmr-plain-language` | `/jmr-plain-language` rewrites pasted text in plain language and lists the main changes (also Tier 1) |
| `npm-local-publish` | `/npm-local-publish` — Dia + TTY local npm publish when Trusted Publishing is unavailable |
| `pngimg-assets` | `/pngimg-assets` — search + download transparent PNG cutouts (CC BY-NC gate) |
| `gltf-assets` | `/gltf-assets` — search + download glTF/GLB (Sketchfab + Poly Haven) and HDRIs |
| `jmr-image` | `/jmr-image` — search + download photography from Unsplash, Pexels, and pngimg |
| `jmr-logo-design` | `/jmr-logo-design`: designs a logo from brief to production SVG files. Shows three tested concepts and waits for your pick before it builds the kit (lockups, one-colour and reversed versions, favicon, app and web icons, guidelines). Adapted from [logo-design-skill](https://github.com/kaankiziltug/logo-design-skill) (MIT). Its library of 1,432 real logos is for study only and downloads on first use from a pinned commit. Needs Python 3 and git |
| `jmr-unslop` | `/jmr-unslop`: finds what makes a screen look AI-generated, proposes one direction from your product and waits for your answer, then fixes spacing, color, icons, copy, type, layout, details, visuals and motion in that order. Works on dashboards, apps and landing pages. It also works on a live site from its link. |
| `jmr-design-taste` | `/jmr-design-taste`: builds a company website the way [tasteskill](https://tasteskill.dev) does: a plan by kind of business, real photographs and product screens, real brand icons and a copy and layout check in a real browser before it calls the page finished. `/premium-web-design` borrows its palettes, icons, stand-in photographs, copy check and speed check. `/jmr-generate-video` borrows its palettes, shader backgrounds and icons. Adapted from [taste-skill](https://github.com/Leonxlnx/taste-skill) (MIT). The kit (about 40 MB) downloads on first use from a pinned commit. Needs Node 22, git and Chrome or Chromium |
| `jmr-generate-video` | `/jmr-generate-video` (alias `/generate-video`): makes a cinematic video advert for a website, product or service. An image model makes a photograph for each shot with the real product placed in a real-looking scene, and a video model brings each one to life with a camera move. Both run on a Google Colab GPU that you start from a notebook the skill writes; this machine sends it the jobs. A voice copied from a real public-domain narrator speaks a few short lines here and there (Chatterbox Turbo on this machine, the best of three takes, checked by Whisper). Music chosen for the film's feeling plays under it, edited on its bar lines so its own ending closes the film. The shots cut on the beat with a few words set like film titles, on a pinned, audited [HyperFrames](https://github.com/heygen-com/hyperframes) (telemetry and cloud off). Story format (1080x1920) by default, usually 20 to 35 seconds. The first run downloads about 5 GB here for the voice and about 60 GB of models in Colab. For an app, SaaS product or online shop it can make a launch film instead: full-frame motion graphics with a 3D phone, short typed lines and your real products and prices. That one needs no GPU. |
| `jmr-video-editing` | `/jmr-video-editing`: edits raw footage and B-roll into an MP4 video on your machine using a six-step modular workflow (intake, rough cut, storyboard, per-beat HyperFrames build, curated sound design and hardware-aware render). Reads recording dates, separates A-roll and B-roll automatically, optionally matches a local or URL reference video's pacing and look, detects music beats so cuts and animations land on beat and works across any AI coding agent. Portrait and under 3 minutes by default |
| `jmr-survey-form` | `/jmr-survey-form`: a 5-minute Google Form that checks whether companies need your product and signs up pilot users. Drafts 10 neutral questions from your project for your OK, builds the form in your own Google account and puts your promo video on top |
| `jmr-grill-me` | `/jmr-grill-me`: interviews you about a plan, decision or idea until every decision is settled. Asks numbered rounds of questions with a recommended answer for each, looks up facts itself and changes nothing until you confirm the result. Adapted from [mattpocock/skills](https://github.com/mattpocock/skills) (MIT) |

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

Auto-activation is built in for Claude Code, Antigravity (`agy`), Gemini CLI and the repo-local Codex setup below. `npx skills add` installs the full **`skills/`** bundle (**41** skill packages) for other agents, but does **not** install the always-on rule file — tier-1 standing rules + build/test/lint gate will not auto-fire there unless you add the snippet from the always-on section below.

| Feature | Claude Code | Antigravity (`agy`) | Codex | Gemini CLI | OpenCode | Cursor | Windsurf | Cline | Copilot |
|---------|:-----------:|:-------------------:|:-----:|:----------:|:--------:|:------:|:--------:|:-----:|:-------:|
| **40** skills (`skills/**`) | Y | Y | Y | Y | Y | Y | Y | Y | Y |
| Tier-1 rules auto-loaded every session | Y | Y | Y¹ | Y | Y² | Y³ | Y³ | Y³ | Y³ |
| `/agents-execute`, `/jmr-cycle`, `/premium-web-design`, `/jmr-help`, `/jmr-review`, `/jmr-commit`, `/npm-local-publish`, `/pngimg-assets`, `/gltf-assets`, `/jmr-image`, `/jmr-logo-design`, `/jmr-unslop`, `/jmr-design-taste`, `/jmr-generate-video`, `/jmr-survey-form`, `/jmr-grill-me` slash commands | Y | Y |: | Y | Y |: |: |: |: |
| Statusline badge `[JMR: branch@stage]` | Y | — | — | — | Y⁴ | — | — | — | — |

¹ Codex auto-starts via `.codex/hooks.json` only when run inside this repo's clone. Copy `.codex/hooks.json` + `.codex/config.toml` into your target repo for always-on there too.
² OpenCode reads the project's `.opencode/AGENTS.md` as the always-on surface. The file ships in this repo's `.opencode/AGENTS.md` and is picked up when `npx skills add jmrsquared/skills -a opencode` runs.
³ Cursor/Windsurf/Cline/Copilot: rule files (`.cursor/rules/jmrsquared.mdc`, etc.) ship in this repo and ARE copied into the target project when `npx skills add` runs — but verify after install that your agent picks them up. See per-agent detail section below.
⁴ OpenCode statusline badge requires the bash helper in `hooks/jmr-statusline.sh`. The plugin surfaces it when running through the marketplace install.

<details>
<summary><strong>Claude Code — full details</strong></summary>

The plugin install gives you all **40** skills + SessionStart hook + statusline.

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

The native plugin manifest at `.antigravity-plugin/plugin.json` loads all **40** skills from `skills/` and the always-on tier-1 rules from `rules/jmrsquared-activate.md` automatically on every session.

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

`npx skills add` installs all **40** skill packages. Rule files (always-on tier-1 body) also ship in this repo — verify your agent picks them up after install, or copy manually.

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
- `/pngimg-assets` — search and download transparent PNGs from pngimg.com (CC BY-NC gate).
- `/gltf-assets` — search and download glTF/GLB models (Sketchfab + Poly Haven) and HDRIs.
- `/jmr-generate-video` (or `/generate-video`): make a short advert. Run it with nothing else in a project folder, or point it at a URL, product photos, a business profile PDF or an idea. Add direction in plain words: `/generate-video for https://example.com, square, 15 seconds` or `/generate-video story format with a voice`. Needs Node 22+, FFmpeg, git, Python 3, yt-dlp for named songs and a Google account with Colab for the GPU; the Hyperframes CLI and the voice model download on first run.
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
