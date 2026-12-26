---
name: auth
description: House rules for sign-in with Supabase Auth or Better Auth. Covers reading the session from one place, waiting for it before a redirect, choosing the right role guard, OAuth callbacks, cookies and one auth configuration. Use when changing sign-in, sessions, route guards, an auth provider or context, OAuth or Better Auth config, plugins or adapters.
version: 2.0.0
---

# Auth

Find out which library the project uses first: `better-auth` imports or `supabase.auth`. Never add the second one beside it. Treat every change here as risky: test signed out, signed in and signed in with the wrong role.

## In both

- Read the session from the app's single source (the context, or the library's session hook). Components never fetch it or decode a token themselves.
- Do not redirect until the session has loaded. A `null` session before that means "not known yet", and redirecting then sends signed-in users to the login page on a cold start. Show a skeleton.
- Read a guard's code before reusing it. The wrong role guard on a page leaks data.
- Hiding a page is not protection. The API or the database policy has to refuse the request as well.
- Register the exact callback URL for each environment with the provider. Provider secrets stay on the server.

## Supabase Auth

- `AuthProvider` at the app root holds the session. The user's profile loads through tRPC once a session exists. `sessionLoaded` and `profileLoaded` are separate, so wait for the one you need.
- `ProtectedRoute` checks sign-in. The role guards (`AdminProtectedRoute` and the like) also check that the role's profile is complete.
- The OAuth callback route finishes the session the way the project's flow requires (`setSession` from the hash, or exchanging the code), then goes on by profile state.

Keys and row level security are in `database`.

## Better Auth

- One `betterAuth({...})` instance per app. `baseURL`, `secret` and `trustedOrigins` match each environment. Changing `secret` signs everyone out, so tell the user first.
- Server code calls `auth.api.*`. Components use `authClient`.
- Plugins extend the user and session types in one place that server and client share.
- Keep the adapter's cookie defaults and its indexes on session lookups. Fix a session bug in code, never by editing rows in production.
