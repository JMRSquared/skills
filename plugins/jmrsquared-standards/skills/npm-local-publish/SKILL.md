---
name: npm-local-publish
description: Publish an npm package from the user's Mac with browser 2FA, through a real terminal and the Dia browser. Use when asked to publish or release to npm, when CI publishing fails with ENEEDAUTH or EOTP, or on /npm-local-publish.
version: 2.0.0
---

# /npm-local-publish

A publish cannot be undone, so confirm the package name and version first.

1. Raise the version in `package.json`, then commit and push it.
2. Publish from the package folder:

   ```bash
   npm config set browser 'open -a Dia'
   yarn publish:local        # or: node ./scripts/publish-local.mjs
   ```

   If the package has no such script, copy `<skill-dir>/scripts/publish-local.mjs` into its `scripts/` folder (it publishes the package it sits in) and add `"publish:local": "node ./scripts/publish-local.mjs"`.
3. Dia opens npm's approval page and the user approves it there.
4. Check `npm view <name>@<version> version`. Only that shows it worked.

If the browser step fails, the user can give you a 6-digit authenticator code for `npm publish --access public --otp=<code>`.

If the login is stale, run `npm login --auth-type=web` in a real terminal and open the `https://www.npmjs.com/login?next=...` address it prints with `open -a Dia '<url>'`. A login does not replace the approval for each publish.

## Why it works this way

- npm opens the browser only when both input and output are a real terminal. Through a pipe it fails with `EOTP`, which is why the script uses `expect`. `script` with `/dev/null` as input hangs at "Press ENTER".
- npm hides the token in logged addresses (`auth/cli/***`), so opening one from a log gives a 404. Never send the user such a link.
- No `osascript` dialogs for codes. They did not work.
- This is the fallback for CI trusted publishing (OIDC). To repair that, register the exact workflow on npm and remove `NODE_AUTH_TOKEN` and the `registry-url` auth lines, because an empty token blocks OIDC.
