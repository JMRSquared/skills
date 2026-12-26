---
name: jmr-review
description: Review a diff, branch or pull request against the jmrsquared skills and list blockers and suggestions, one line each. Use when asked to review code or on /jmr-review.
version: 2.0.0
---

# /jmr-review

Review `git diff main...HEAD` unless the user names a pull request (`gh pr diff <n>`) or the staged changes.

First check that the change does what it claims: read the code around the diff, follow what calls it and run what you can. Then apply the skills that match its files.

| Files | Skills |
|---|---|
| Any `.ts`, `.tsx`, `.js`, `.mjs` | `code-quality` |
| tRPC routers, procedures, their tests and browser calls | `trpc-api` |
| Migrations, queries, SQL, RLS, Supabase clients | `database` |
| Sign-in, sessions, guards, auth config | `auth` |
| React Native, Expo, NativeWind, Skia | `react-native` |
| `infra/**`, `sst.config.ts` | `sst-infra` |
| `@geekmidas/*`, `gkm.config.ts` | `geekmidas-toolbox` |
| App screens | `jmr-unslop` |
| Marketing and product pages | `premium-web-design` |

`jmr-standing-rules` always applies.

When the diff removes code, config or a guard, find out why it was added before you accept the removal.

## What blocks

Only these block a merge:

- The change does not do what it claims, or a test, build or lint step fails.
- A bug that loses data, breaks a working feature or opens a security hole.
- New code with `: any`.
- A new tRPC procedure with no Zod input where it takes input, or a new or changed one without its `.feature` and `.steps.ts`.
- A deploy command in a script with no guard.
- A React component with a default export, except a route file whose framework needs one.
- A new CSS file or `<style>` block for component styling. The CSS of a `premium-web-design` page and NativeWind's `global.css` are fine.
- An inline `renderItem` in a long list, or an allocation inside a Skia frame callback.
- A migration that adds an untyped column, or a relation without a foreign key.
- UI lines this diff adds that bring in gradient text, an emoji as an icon or label, a coloured glow, or a claim, testimonial or figure that nothing backs. The product's real brand does not count.

Everything else is a suggestion: names, structure, file length, dense lines, missing helpers. Never raise a suggestion to a blocker. Working code with suggestions can merge.

## Output

Blockers first, then suggestions, one line each:

```
src/api/router/users/score.ts:42  blocker  trpc-api  No Zod input. Add .input(z.object({ userId: z.string() })).
src/web/UserList.tsx:88  suggestion  code-quality  Six-case if-chain. Use a Record<Status, string>.
```

Report only problems you confirmed in the code. Say plainly when there are none, and say what you could not check.
