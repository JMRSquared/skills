---
name: jmr-help
description: Show the list of jmrsquared skills and what each one does. Use on /jmr-help or when the user asks which skills or commands they have.
version: 2.0.0
---

# /jmr-help

Show this card once, shortened to what the user asked about. Slash commands work in Claude Code, Antigravity and OpenCode. In other agents, ask for the skill by name.

**Always on**

- `jmr-standing-rules`: no deploy unasked, confirm commits and merges, build, tests and lint pass before "done".
- `jmr-plain-language`: plain writing everywhere. `/jmr-plain-language` rewrites text you paste.
- `jmr-credit-saver`: strong model for planning, cheaper ones for routine work.
- `jmr-herdr`: inside Herdr, helpers and servers run in panes you can see.

**Code** (used when the files match)

- `code-quality`: TypeScript and React house rules.
- `trpc-api`: procedures, their tests and browser queries.
- `database`: Knex migrations, Kysely queries, Supabase and RLS.
- `auth`: Supabase Auth and Better Auth.
- `react-native`: Expo, NativeWind and Skia.
- `sst-infra`: SST infrastructure.
- `geekmidas-toolbox`: apps built on `@geekmidas/*`.

**Shipping**

- `/jmr-commit`: commit message and confirmation.
- `/jmr-review`: review a diff or pull request.
- `/agents-execute`: hand off a mission and agents build it until it is merged.
- `/jmr-cycle`: one step of such a mission.
- `/npm-local-publish`: publish to npm from your Mac when CI can't.

**Design and media**

- `/premium-web-design`: a page built around one realistic object you can play with.
- `/jmr-design-taste`: a company website led by photographs.
- `/jmr-unslop`: fix a screen that looks AI-generated.
- `/jmr-logo-design`: logo, favicon and app icon.
- `/jmr-generate-video`: an advert, launch film or showreel.
- `/jmr-video-editing`: edit your own footage.
- `/jmr-assets`: photos, cutouts, 3D models and HDRIs.

**Other**

- `/jmr-grill-me`: questions about a plan until every decision is settled.
- `/jmr-survey-form`: a customer survey as a Google Form.
- `jmr-file-share`: copy files to the shared drive.
- `jmr-3d-print`: design, slice and follow prints.

Say `stop jmrsquared` or `normal mode` to switch the rules off for a session.
