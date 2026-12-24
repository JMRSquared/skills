---
name: jmr-help
description: Use when the user runs /jmr-help or asks for a quick-reference of jmrsquared standards skills. One-shot display — not a persistent mode.
version: 1.0.0
---

# jmrsquared Standards — Quick Reference

**Tier 1 — always-on (injected every session):**

- `jmr-standing-rules` — no silent deploy; maintain worktree context; confirm before merge.
- `jmr-build-test-lint-gate` — `yarn build && yarn test && yarn lint:fix` before "done".
- `jmr-plain-language`: plain-language prose and published content everywhere; no puffery words, em dashes, slogans or sycophantic openers. Website copy and video scripts must pass its check.
- `jmr-herdr`: inside Herdr only. Helpers run as visible agents in panes beside you; servers and the gate get their own panes. `node <jmr-herdr dir>/scripts/helper.mjs spawn|run|wait|read|list|close`.
- `jmr-credit-saver`: routes planning, risky reviews and stuck-worker unblocking to the top model while delegating scoped implementation, tests and lookups to cheaper models; supports per-agent defaults and `~/.config/jmr-credit-saver/models.json` overrides.

**Tier 2 — description-activated (task-scoped):**

- `trpc-procedure` — router modules, Zod inputs, consistent errors.
- `bdd-router-tests` — `.feature` + `.steps.ts` per procedure.
- `knex-migration` — ULID PKs, snake_case, timestamps, FKs.
- `kysley-db` — Kysely query builder usage, typed schema, safe raw SQL, transactions.
- `react-tsx-component` — function components, Props at bottom, Tailwind-only.
- `premium-web-design`: marketing / landing / product pages: one realistic, playable object in a calm frame with very few words, scroll via `kit/story.js`; `/premium-web-design`.
- `better-auth` — Better Auth config, adapters, server vs client, session APIs.
- `supabase` — RLS, keys, client vs service role, Storage, Realtime, Edge.
- `supabase-auth` — Supabase Auth + React context, guards, OAuth callback.
- `tanstack-trpc-query` — `useQuery` / `useMutation` patterns, cache invalidation.
- `react-native` — Expo RN components, Expo Router, FlatList perf, EAS / OTA discipline.
- `nativewind` — className-only styling, design tokens, dark / platform variants, `cssInterop`.
- `react-native-skia` — Canvas hierarchy, Reanimated-driven shared values, memoized paths / shaders.
- `sst-infra` — stage-based, single region, SST secrets.
- `geekmidas-toolbox` — GeekMidas toolbox apps (`gkm`, `@geekmidas/*`): constructs for endpoints and infrastructure, secrets through `gkm`.
- `naming-imports-exports` — camel/Pascal/kebab/snake, named exports, `~` alias.
- `code-quality` — DRY, SRP, early returns, no `any`, Zod at boundaries, domain folders on any project.
- `npm-local-publish` — Dia + TTY local npm publish when CI OIDC / Trusted Publishing fails; `/npm-local-publish`.
- `pngimg-assets` — pngimg.com transparent PNG search/download with CC BY-NC gate; `/pngimg-assets`.
- `gltf-assets` — Sketchfab + Poly Haven glTF/GLB + HDRI search/download for R3F; `/gltf-assets`.
- `jmr-image` — Unsplash + Pexels + pngimg photography search/download; `/jmr-image`.
- `jmr-logo-design`: logo, wordmark, app icon or favicon from brief to SVG kit, with a concept checkpoint; `/premium-web-design` uses it when the brand has no logo; `/jmr-logo-design`.
- `jmr-unslop`: audit an AI-looking screen and fix it pass by pass (spacing, color, icons, copy, type, layout, details, visuals, motion); used by `/premium-web-design` and inside `/jmr-cycle`; `/jmr-unslop`.
- `jmr-design-taste`: tasteskill pinned to a read commit: company sites led by photographs, dealt palettes, real brand icons, Commons stand-in photos, copy-lint, perf and a browser finish gate; lends its tools to `/premium-web-design` and `/jmr-generate-video`; `/jmr-design-taste`.
- `jmr-generate-video`: v7 cut-paper stop-motion advert: real product photos cut out on flat bright colour, words stamped as a natural local voice says them, 12 drawings a second and licensed music edited to the voice (feed 4:5, usually 15 to 30 s); `/jmr-generate-video`.
- `jmr-video-editing`: edit raw footage and B-roll into a beat-synced MP4 (portrait, under 3 min by default) with HyperFrames, FFmpeg, recording dates and optional reference video matching; `/jmr-video-editing`.
- `jmr-survey-form`: customer discovery survey as a Google Form, built in your own Google account; `/jmr-survey-form`.
- `jmr-file-share`: copy files into mounted shared storage (`JMR_SHARE_ROOT`, default `/mnt/tank/media/herdr`) so other devices can open them; on demand only.
- `jmr-3d-print`: find, design and slice a model with OrcaSlicer, upload it to a Klipper printer and watch the job (status, slots, history, pause, cancel); the user starts prints on the touchscreen; SPARKX i7 profile included.

**Companion:**

- `jmr-commit` — [Gitmoji](https://gitmoji.dev/) + Conventional Commits + branch/stage confirm.
- `jmr-review` — audit current diff against every skill above.
- `jmr-plain-language`: `/jmr-plain-language` rewrites user-supplied text in plain language (also Tier 1).
- `premium-web-design`: `/premium-web-design`: one playable object that explains the business, one typeface, very few words (also Tier 2).
- `agents-execute`: unattended mission execution on a GitHub repo: spec → tickets as GitHub issues → `milestone/<slug>` branch → `/jmr-cycle` on `/loop` until the milestone is merged into main. `/agents-execute lets build` builds the repo's own spec.
- `jmr-cycle`: one step of a milestone: claim, build in parallel, review every pull request, merge into `milestone/<slug>`, publish status; lands the milestone when every ticket is in.
- `npm-local-publish` — `/npm-local-publish` — Dia + expect local npm release path.
- `pngimg-assets` — `/pngimg-assets` — search + download CC BY-NC PNG cutouts.
- `gltf-assets` — `/gltf-assets` — search + download glTF/GLB (Sketchfab + Poly Haven) and HDRIs.
- `jmr-image` — `/jmr-image` — Unsplash then Pexels photography search + download.
- `jmr-logo-design`: `/jmr-logo-design`: three tested logo concepts, then the kit for the one you pick.
- `jmr-unslop`: `/jmr-unslop`: audit, one direction for your approval, then nine fix passes.
- `jmr-design-taste`: `/jmr-design-taste`: a company site built and checked with tasteskill.
- `jmr-generate-video`: `/jmr-generate-video` (alias `/generate-video`): a short cut-paper stop-motion advert made locally on a pinned HyperFrames, with cut-out product photos, stamped type and a score written for each film.
- `jmr-video-editing`: `/jmr-video-editing`: modular six-step video editor for raw footage, B-roll, music beats and optional reference videos, rendering per-beat clips to MP4 locally across any AI agent.
- `jmr-survey-form`: `/jmr-survey-form`: 10-question discovery survey and pilot sign-up form, with the promo video on top.
- `jmr-grill-me`: `/jmr-grill-me`: numbered rounds of questions about a plan or idea until every decision is settled; changes nothing until you confirm.

**Slash commands (where the agent supports them):**

- `/jmr-help` — this card.
- `/jmr-commit` — generate a Gitmoji + Conventional Commit message for staged changes.
- `/jmr-review` — review current branch / staged diff.
- `/jmr-plain-language`: rewrite pasted text in plain language.
- `/premium-web-design`: a page built around one realistic object you can play with.
- `/agents-execute`: hand off a mission for unattended execution until its milestone is merged.
- `/jmr-cycle <slug>`: move a milestone forward one step. `node <jmr-cycle dir>/scripts/cycle.mjs loop --milestone <slug>` repeats it, one fresh session per cycle.
- `/npm-local-publish` — publish to npm via Dia + TTY when Trusted Publishing is unavailable.
- `/pngimg-assets` — search and download transparent PNGs from pngimg.com.
- `/gltf-assets` — search and download glTF/GLB models and HDRIs.
- `/jmr-generate-video` or `/generate-video`: a cut-paper advert in 4:5 with a voice chosen for the brand and music found for its mood; say square, story, wide, a voice ("a British man") or a mood ("funky") to change it.
- `/jmr-video-editing`: edit raw footage and B-roll into a beat-synced MP4 (portrait, under 3 min by default), optionally matching a reference video or URL.
- `/jmr-survey-form`: build a customer discovery survey as a Google Form.
- `/jmr-grill-me`: get interviewed about a plan, decision or idea before acting on it.
- `/jmr-logo-design`: design a logo, favicon and web icons.
- `/jmr-unslop`: fix a screen that looks AI-generated.
- `/jmr-design-taste`: build a company site led by photographs, checked in a real browser.
- `/jmr-image` — search and download photography (Unsplash needs `UNSPLASH_ACCESS_KEY`; Pexels needs `PEXELS_API_KEY`; pngimg fallback is CC BY-NC).

Slash commands are native to Claude Code, Antigravity (`agy`) and OpenCode. In agents without slash-command support (Cursor, Windsurf, Cline, Copilot, Codex, Gemini CLI), invoke the underlying skill by loading `skills/<name>/SKILL.md` or asking the agent to apply the skill's behaviour.

**Stop:** `stop jmrsquared` or `normal mode` clears session activation.
