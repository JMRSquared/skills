---
name: code-quality
description: House rules for TypeScript, JavaScript and React code. Covers domain folders, naming, named exports, the Props convention, Tailwind-only styling, no casts, Zod at boundaries, integer money and no leftovers from old code. Use when writing, changing or reviewing any .ts, .tsx, .js or .mjs file.
version: 2.0.0
---

# Code quality

These are the choices this codebase makes where good engineers differ. General good practice still applies. When the project already does something another way across many files, follow the project and mention the difference.

## Where code lives

Group code by product concept, never by kind of file.

```
src/
  domain/                  # singular: one folder, many concepts
    checkout/
      checkout.ts          # modules sit at the domain root
      checkout.schema.ts   # its Zod schema
      components/          # only the buckets the domain needs: components, hooks, context
      index.ts             # its public surface
    shared/                # used by more than one domain in this app
```

- Other code imports from `~/domain/checkout`, never from a deep path inside it. The one exception: server code imports `~/domain/checkout/checkout.schema` directly when the `index.ts` also exports components, so the server never loads browser code.
- There is no `screens/` folder, no top-level `utils/` and no top-level folder of domain components. `src/components/` holds only primitives with no business rules (`Button`, `Input`) that at least two domains use.
- Entry files stay thin. A route, page or function handler imports one thing from a domain and starts it.
- Split a file in `domain/` at about 80 lines and name the new file after the concept it takes.
- A helper used by several apps goes in the shared package.

## Names, imports and exports

- Folders and plain `.ts` files are `kebab-case` (`use-auth.ts`). Component files are `PascalCase.tsx`. True constants are `SCREAMING_SNAKE_CASE`.
- Booleans start with `is`, `has` or `should`. Handlers are `handleX` and the props that receive them are `onX`.
- Use named exports only. The one exception is a file whose framework requires a default export, such as an Expo Router route.
- Import through the `~` alias when the project has one. No `../../../`.
- Single-letter names only for a loop index or a sort comparator.

## Components

```tsx
export function OrderCard({ title, onSave }: Props) {
  // ...
}

interface Props {
  title: string;
  onSave: (value: string) => void;
}
```

- A function declaration, with `interface Props` at the bottom of the file and named exactly `Props`.
- One component per file. Return early for loading, error and empty, so an error never shows as an endless spinner.
- Tailwind classes only: no CSS files, no `<style>` and no hex colours. Colours and spacing come from the design tokens. `style={{}}` is for values computed at run time. Use the project's `cva` or `tailwind-variants` helper for variants.
- Start from the mobile layout and widen with `sm:`, `md:` and `lg:`.

React Native files follow `react-native` as well.

## Functions

- Give each intermediate result its own named `const`. Do not combine lookup, fallback, transform and write in one expression, and never compute the same value twice.
- Return early. No `else` after `return`, `throw` or `continue`.
- Map a value to a result with a lookup object (`Record<Status, string>`). Use `assertNever` in the default of a `switch`.
- No boolean parameters: write `shipCollect(order)` and `shipDeliver(order)`, not `ship(order, true)`.
- Take the fields you read, not the whole object. Return a new value and leave the arguments unchanged.
- Delete a function that only forwards its arguments.
- Extract a helper when two blocks mean the same thing. Leave blocks that only look alike.
- Pass in the clock, the random source and new ids, so a test can fix them.

## Types and boundaries

- No `any`. No `as` or `!`, except on the line that has just parsed a value with Zod. Top-level functions declare their return type.
- Parse with Zod wherever data enters: request input, responses from other systems, forms, storage, URL parameters. Results from the project's own tRPC API are already typed, so do not parse them again. Inside that boundary, trust the types. The type is `z.infer` of the schema, never a second hand-written copy.
- A mode or status is a union, not `string`. An unknown value from outside is an error. It never falls through to a default.
- Check that an array has items before reading `[0]`.
- `process.env` is read and parsed in one config module.
- Money is an integer of minor units and the name says so: `totalCents`.
- Use `??` where a real `0` or `''` must survive.
- Escape every value written into generated code, SQL, HTML or shell for that target.

## Failures and async work

- An error says what failed and how to fix it: `Paystack secret missing. Set PAYSTACK_SECRET on the function.`
- A `catch` handles the case or rethrows with `{ cause }`. It never logs and carries on.
- An expected case, such as a hidden product, returns a result like `{ ok: false, reason: 'hidden' }`. `throw` is for broken invariants.
- Independent reads run in `Promise.all`. No promise is left unawaited. Close what you open in `finally`.

## Leave only current code

Git holds the past. Do not keep commented-out code, "previously" notes, a renamed alias or a `@deprecated` copy, unless a caller outside this change still uses it. A comment explains a reason the reader could not guess. A TODO links to a ticket.

Do not hand over code with a fault you know about and a note asking the user to fix it. Fix it first. Then finish with the build, test and lint gate in `jmr-standing-rules`.
