---
name: trpc-api
description: House rules for tRPC, on the server and in the browser. Covers one folder per feature, Zod input, TRPCError codes, auth in middleware, a .feature and .steps.ts test for every procedure and TanStack Query reads, writes and invalidation. Use when adding or changing a tRPC router, a procedure, its tests or a useQuery or useMutation call that goes through tRPC.
version: 2.0.0
---

# tRPC API

`code-quality` applies to every file here. Queries inside a procedure follow `database`.

## Procedures

```
<router-root>/<feature>/
  index.ts                    # the feature's router
  <procedureName>.ts
  __tests__/
    <procedureName>.feature
    <procedureName>.steps.ts
```

- Name procedure files the way the neighbouring ones are named. Add the feature router to the app router once, as they do.
- Every procedure with input has a Zod `.input()`. Reuse a schema from the shared package when the shape exists. Add `.output()` only to return less than the TypeScript type says.
- Fail with `TRPCError` and a specific `code`, never with an `{ error }` object. Translate errors you know at this boundary and let unknown ones reach the global handler.
- Access control lives in middleware (`protectedProcedure`, `adminProcedure`). Pick the right base procedure. When none fits, write the middleware first.

- A write that moves money or must not happen twice takes a request id from the client. Sending the same id again returns the first result. The client keeps that id until it knows how the request ended.

## Tests come with the procedure

A new or changed procedure is unfinished until both test files cover it in the same commit.

- The `.feature` file has the normal case, at least one failure (bad input, not signed in, forbidden or not found) and a check of every side effect, such as the row written or the event sent.
- The `.steps.ts` file uses the runner the neighbouring tests use. Do not bring in another one.
- Never `@skip` a scenario to get a pass.

## In the browser

- Handle loading and error before reading `data`. When a background refresh fails, keep showing the data you have.
- Set `enabled` when an input may be missing. Never send a placeholder input, because its result stays in the cache.
- After a write, invalidate each affected query by its typed handle: `utils.<router>.<procedure>.invalidate()`. Use `setQueryData` only for an optimistic update that was asked for and tested.
- While `isPending`, disable the button and the fields it sends. Afterwards show that it worked, or show the error message.
