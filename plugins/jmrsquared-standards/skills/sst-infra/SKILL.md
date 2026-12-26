---
name: sst-infra
description: House rules for SST infrastructure. Covers the dev and prod stages, one region, secrets, API Gateway v2, StaticSite and never deploying unasked. Use when changing infra/**, sst.config.ts or any SST resource.
version: 2.0.0
---

# SST infrastructure

- Never run `sst deploy` or `sst remove` unless the user asked for it in this message. Use `sst dev` while working.
- The shared stages are `dev` and `prod`. CI depends on those names, so ask before adding another.
- SST puts the stage in resource names. Never write `-dev` or `-prod` into one yourself.
- Everything runs in the one region set in the config. Ask before using a second.
- Every credential is an `sst.Secret`. `.env` files are for local work and never reach git.
- The API runs behind API Gateway v2 (HTTP API) and one handler. Custom domains are set in `infra/`, not on a function.
- The web app is a `StaticSite` (S3 and CloudFront). Do not add a second kind of hosting without asking.
- Before you change or rename a stateful resource (database, bucket, user pool), check whether the change replaces it. A replacement loses its data.
