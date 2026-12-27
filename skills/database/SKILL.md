---
name: database
description: House rules for database work with Knex migrations, Kysely queries and Supabase Postgres. Covers ULID ids, snake_case, timestamps, foreign keys, a working down, transactions, row level security, key separation, Storage, Realtime and Edge Functions. Use when writing or changing a migration, a query, an RLS policy, SQL or a Supabase client that is not only about sign-in.
version: 2.0.0
---

# Database

Never run a migration against a shared or production database unless the user asked for it in this message.

## Tables and migrations

- Columns are `snake_case`. Booleans start with `is_` or `has_`.
- The primary key is `id`, a ULID string made by the app's helper. No auto-increment and no database default.
- Every table has `created_at` and `updated_at`, with time zone, `NOT NULL` and defaulting to now. The app keeps `updated_at` current. Do not add a trigger unless the project already uses them.
- Declare every foreign key: `.references('id').inTable('<table>').onDelete('<ACTION>')`. Choose the action on purpose and note the reason when it is not obvious.
- Every migration has a working `down` that reverses the schema. Deleted rows need not come back. The exception is write-only audit data, with the user's agreement.
- Copy the filename prefix style of the newest migration, because they run in filename order.
- Before you finish, run it on a fresh database and on the current development one, roll it back and update the database types.

## Queries (Kysely)

- One `Database` type describes the schema and every query module uses it. No casts in this layer.
- Name the columns you need. `limit` always comes with an `orderBy` that gives the same order every time. Long lists page by an indexed key, not by offset.
- Values reach SQL only as bound parameters, including inside `sql`.
- Writes that belong together share a transaction. Inside it, every query uses `trx`. One stray `db` call escapes the rollback. Do slow work outside it.

## Supabase

- The browser and mobile apps get only the anon key. The service role key stays on trusted servers, because it skips every policy.
- Every table in an exposed schema has row level security on, with policies built on `auth.uid()` or the project's tenant rule. Never open one "for now".
- A view runs with its owner's rights and ignores the policies of its tables. Create it `with (security_invoker = true)`, or revoke it from `anon` and `authenticated`.
- A policy ships in the same change as the table change that needs it. Test that the right user gets in and that another user is refused.
- Postgres lets anyone execute a new function by default. Supabase also grants it to `anon` and `authenticated` by name, so `revoke ... from public` alone leaves it open. Revoke it from `public, anon, authenticated`, then grant it to the roles that need it.
- Before a release, ask the API with only the anon key: `HEAD /rest/v1/<table>?select=*` with `Prefer: count=exact` gives the rows it can see without fetching them. Private tables and views must show `*/0`, 401 or 403.
- Private files use signed URLs. Realtime channels are scoped to the user and closed on sign-out. Their payloads are checked like any other input.
- Edge Functions check their input and read secrets from the environment.

Sign-in, sessions and route guards are in `auth`.
