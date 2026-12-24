---
name: geekmidas-toolbox
description: "Use when building or editing a GeekMidas toolbox app: imports from `@geekmidas/*`, a `gkm.config.ts`, the `gkm` CLI, or the user asks for GeekMidas, toolbox or gkm. Declares endpoints and infrastructure as the app already does, keeps secrets in gkm and does not add a second API stack beside it."
version: 1.0.0
---

# GeekMidas toolbox

[@geekmidas/toolbox](https://github.com/geekmidas/toolbox) (MIT) is the TypeScript kit for this kind of app. The docs are at [geekmidas.github.io/toolbox](https://geekmidas.github.io/toolbox/). Read those pages for the command or package you are about to use. This skill says which package owns the job and what not to invent beside it.

## Stay on this stack

A toolbox app does not also get a hand-rolled tRPC router, a second ORM or a raw SST app for the same job. Queries still follow `kysley-db`. HTTP handlers, databases, buckets, caches, queues, topics and crons belong to `@geekmidas/constructs`. A third-party SDK that no construct describes is a `Service` from `@geekmidas/services`.

Read `gkm.config.ts` and the existing endpoints before adding one. Match the style already in the repo. A current app declares a resource once (`KyselyDatabase`, `ObjectStorage`, `Cache`, `RestApi`, `Topic`, `Queue`) and passes it with `.dependsOn([...])`. An older app builds routes with `e.get(...)` from `@geekmidas/constructs/endpoints` and injects dependencies with `.services([...])`. Do not mix the two styles in one app.

Validate inputs with Zod or another StandardSchema on the endpoint. Throw HTTP failures with `createError` from `@geekmidas/errors`. Multi-step writes use `withTransaction` from `@geekmidas/db/kysely` and stay on that transaction. The browser calls the API through `@geekmidas/client`. Do not hand-write a second client for the same API.

## A new app

Needs Node 22, pnpm and Docker. Do not run `gkm init` inside an existing app or inside the toolbox repo itself.

```bash
pnpm add -g @geekmidas/cli
gkm init <name> --template fullstack --yes
gkm setup
gkm dev
```

Templates are `api`, `fullstack` (API, Better Auth and Next.js), `worker`, `serverless` and `minimal`. Without `--yes`, `gkm init` asks. `gkm setup` runs after init and again after the services in `gkm.config.ts` change. `gkm dev` starts the apps and the local containers. Telescope is the local API inspector on the API origin at `/__telescope`.

Inside the toolbox repository, use its own `pnpm build`, `pnpm test` and `pnpm typecheck`. Do not scaffold a second app there.

## Secrets

Stage secrets are encrypted files in `.gkm/secrets/`. The key stays at `~/.gkm/<project>/<stage>.key` and never enters git. Read them through `EnvironmentParser` with `Credentials` from `@geekmidas/envkit/credentials`. Do not add a `.env` entry for a value gkm already injects. Set a new secret with `gkm secrets:set`. Run a one-off command with `gkm exec -- <command>`. Do not print secret values.

## Deploy

`gkm deploy` is a deploy. Run it only when the user asked to deploy in the current message. `gkm build` and `gkm docker` prepare a build and do not deploy by themselves.

## Packages

| Package | Owns |
|---|---|
| `@geekmidas/constructs` | Endpoints, functions, crons, subscribers and declared resources |
| `@geekmidas/cli` | `gkm` init, setup, dev, secrets, build, docker, deploy |
| `@geekmidas/envkit` | Typed environment and injected credentials |
| `@geekmidas/db` | Kysely transactions |
| `@geekmidas/testkit` | Factories and database test data |
| `@geekmidas/client` | Typed React Query client for the API |
| `@geekmidas/errors` | HTTP errors |
| `@geekmidas/logger` | Structured logs |
| `@geekmidas/services` | Dependencies that are not constructs |
| `@geekmidas/schema` | StandardSchema types |
| `@geekmidas/events` | Publish and subscribe |
| `@geekmidas/cache` | Cache interface |
| `@geekmidas/storage` | Object storage |
| `@geekmidas/auth` | JWT client and server helpers |
| `@geekmidas/emailkit` | Sending mail |
| `@geekmidas/rate-limit` | Request limits on an endpoint |
| `@geekmidas/audit` | Audit log |
| `@geekmidas/cloud` | SST helpers, only when the app already uses them |
