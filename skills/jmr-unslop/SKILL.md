---
name: jmr-unslop
description: Turn a screen that looks AI-generated into a designed one, in nine passes from spacing to motion. Use on /jmr-unslop, when asked to unslop, polish, clean up or redesign a dashboard, app screen or page, or when a UI shows purple gradients, glows, gradient text, emoji labels or uneven spacing. For a new customer-facing page use premium-web-design.
version: 2.0.0
---

# /jmr-unslop

Fix the craft and keep the product: its features, content and order of sections stay, and every size, color, word and image becomes deliberate.

Removing slop is half the job. A clean screen that could belong to any product is only the next template, so every run ends with one that only this product could have. Generated screens spread color and effects over backgrounds, buttons, borders and labels. Keep those quiet and put the richness into one or two pieces of content people remember, such as a rendered object, a good chart or an image from the product's world.

## What good looks like

- One polished thing carries the color, such as a rendered object, a painted scene or a rich chart. Navigation, buttons and text stay quiet: tinted neutrals and one accent.
- You can say in one sentence what the visual shows and why it belongs to this product.
- The headline is short and specific and sits on space left empty for it, with one main and one secondary action.
- Previews look like the real app with believable data. Objects have weight, light and shadow.

[references/visuals.md](references/visuals.md) says which styles work, [references/refs.md](references/refs.md) has finished examples and [references/effects.md](references/effects.md) has code treatments.

## Which rules apply

Run on its own, this file decides everything. Inside another JMR skill, that skill's rules come first.

| Running from | What you do | What changes |
| --- | --- | --- |
| `/jmr-unslop` or a plain request | The full process below | Nothing |
| `/premium-web-design` | Use [references/signs.md](references/signs.md) to find problems | Only the problems come from here. Fixes come from that skill, so its single typeface, its ban on mono labels and copy-left heroes and its photo, product or type lead override the partner mono, the asymmetric split and the generated scene in this file |
| `/jmr-generate-video` | [references/signs.md](references/signs.md) finds problems in the frames | That skill sets the look. Where the two disagree, that skill wins |
| A page already built with `/premium-web-design` (it has `PRODUCT.md` or `kit/story.js`) | Polish mode | Keep its typeface, lead and scroll story |
| `/jmr-cycle` or `/agents-execute` | [Unattended mode](#unattended-mode) | You never stop to ask |

Dashboards, settings, admin and other app screens belong to this skill. `/premium-web-design` leaves them alone unless it is invoked on them.

## Unattended mode

`/jmr-cycle` and `/agents-execute` run with the owner out of the loop and a ticket is done when its feature works. An implementer in those runs applies this skill with these changes:

- **Direction.** Read it from the `UI direction` section of the spec. If the spec has none, derive the five lines from the product and any real brand, add them to `spec.md` and add a dated row to `decisions.md`, so the next ticket uses the same ones. Skip the wait in step 4.
- **Scope.** Only the screens the ticket adds or changes. Apply the passes as you write a new screen. On an existing screen, use polish mode on the parts the ticket touches. Redesign a whole screen only when the ticket says so.
- **Time.** Go through the checklist once before opening the pull request. What is left goes under "Follow-ups" in its body and does not hold the pull request open.
- **Images.** Do not run paid generation or connect a new service, because the run has no authority to spend money. Leave the empty slot described in [references/visuals.md](references/visuals.md) and put the prompt under "Follow-ups".
- **Claims.** Where the Copy pass says to ask, remove the claim and list it in the pull request body.
- **Story video.** Only when the ticket asks for one.

Reviewers block only on the signs in the `jmr-review` signal bar. Every other sign is a suggestion.

## Run it

1. **Look at the screen.** Find the files that render it and take a screenshot when you can, so you judge what people see.
   - Only a link? Run `node <skill folder>/scripts/snapshot.mjs <url> unslop/original.html` and work on a copy. Add `--dark` or `--light` to match the user's theme. It also saves `original.live.png`: compare the two before you start, because backgrounds drawn by scripts do not survive. Prefix it with `PW_DIR=<dir containing node_modules/playwright>` when the project has no Playwright.
   - Only a screenshot? Rebuild it closely as one static HTML file and treat that as the original.
   - In both cases, say in the report that the result is a page in code to hand to whoever owns the real site.
2. **Audit.** Go through [references/signs.md](references/signs.md) and list every sign with where it is, one line each.
3. **Decide how much to change.**
   - **Many signs:** the full process.
   - **A few signs on a designed screen:** polish mode. Fix only what the audit found and keep the brand, colors, type, layout and visual. Bigger ideas go in the report as suggestions.
   - **None:** say so and offer two or three small refinements with exact values. Never change a good screen to make it different.
4. **Set the direction and stop.** Show the audit and the five lines below, then wait for the answer, because a later change of direction means starting over. Skip the wait only when the user said to just do it.
5. **Fix in nine passes**, in order, each across the whole screen. When nearly every line changes, plan all nine and write the screen once.
6. **Check** with the list at the end, render again and compare with the audit. Fix what is left. Three renders are normally enough.
7. **Report** the direction, a few lines per pass and any image prompt you wrote.

Start a generated image right after the direction is agreed and do the first passes while it runs.

## Direction

Before touching anything, write five short lines. Derive them from what the page says the product does and who it is for. Never from what is trending.

- **Product.** What it does and for whom, in one plain sentence.
- **Character.** Two or three concrete words, like `calm, exact, a little warm` or `fast, technical, playful`. Words like clean, modern, sleek, minimal and premium are not allowed, because they describe every template.
- **World.** The place or material the product naturally belongs to. A note app lives near paper and ink, a monitoring tool near instruments and night shifts, a travel app near maps and window light. This world sets the tint of the neutrals, the accent and the visual.
- **Moments.** One or two places where the screen gets rich color, material and detail, chosen from what the product shows. A rendered card or device inside the preview, a chart whose colors each mean a series, an object from the world placed next to the content. Write what they are.
- **Signature.** One small detail only this product would have, used consistently. A live status dot for a monitoring tool, keycaps for a developer tool, hand drawn underlines for a teaching app, a route line for a delivery app. One detail, not five.

The examples here only show the shape of an answer. Derive yours from the product in front of you, even when an example happens to fit.

If the product already has a real brand, like a logo file, a color or a typeface that is not slop, keep it and build the direction around it. A violet to blue gradient, sparkles and glow are slop even when they sit in the logo, so they do not count as brand unless the user says they do.

## The nine passes

Read [references/passes.md](references/passes.md) before step 5 for the full rules of each pass and [references/tokens.md](references/tokens.md) for exact values. Run the passes in order across the whole screen:

| Pass | Focus |
| --- | --- |
| 1. Spacing | 4px grid, aligned icon/label/number columns, consistent row and card sizes, dense sidebar rhythm |
| 2. Color | One tinted neutral ramp (neutral graphite in apps), three text roles, one rare accent at 4.5:1 contrast, hairline borders, no hue gradients or glows |
| 3. Icons | Replace emoji with one line-icon set (16 or 18px, 1.5 stroke) in text color with fixed box width |
| 4. Copy | Plain-language product headlines (`jmr-plain-language`), no exclamation marks, no greeting headlines, no hype or unverified claims, realistic mock data |
| 5. Type | One interface family plus at most one partner, weights 400 to 600, sentence case, `tabular-nums`, no negative tracking on small text |
| 6. Layout | Keep sections and order, real desktop proportions for apps, scene or asymmetric split for landing heroes, quiet navigation, clean mobile stack |
| 7. Details | Nested radii, quiet mono meta, keycaps for shortcuts, chart hierarchy with one accent, number-only stat cards, varied grid rhythm |
| 8. Visuals | Remove decorative filler, show the real product or a world scene, check [references/refs.md](references/refs.md) and [references/visuals.md](references/visuals.md), use `/jmr-assets` for photos |
| 9. Motion | Remove looping or bouncy motion and `transition-all`, name transitioned properties (`color`, `background`, `border`, `opacity`, `transform`), one easing curve |

## Story video

When the user asks for a before/after redline video, follow [references/story-video.md](references/story-video.md) and look at [references/refs/story-dashboard-frames.webp](references/refs/story-dashboard-frames.webp) before building `unslop-story/story.html`. It adds a few minutes, so make it only when asked.

## Do not

- Do not rename the product, even when the name has AI in it. Keep a real logo as it is. When the logo itself is slop, like an emoji or a sparkle in a gradient tile, redraw it flat: the wordmark alone in the new type, or a simple glyph from the product's idea in one solid color. Never a glossy or gradient ball, a glow or a gradient tile, those read as AI at first sight. When the product needs a real new logo, use `/jmr-logo-design`.
- Do not change what the product is. Keep its features, content and the order of sections unless the user asks for more. Placeholder content that means nothing may be replaced with content that does.
- Do not replace removed decoration with new decoration and do not swap one trend for another like glass, grain, noise, neon or bento grids.
- Do not invent features, claims or data.
- Do not fall back to the same look for every product. The direction decides the palette tint, type and visual, not habit.

## Checklist

- [ ] The direction is written and every pass follows it
- [ ] Spacing is on the 4px scale, equal things are equal and icons, labels and numbers each share a column
- [ ] One tinted neutral ramp, three text roles and one accent with enough contrast
- [ ] No hue gradients, gradient text, glows, colored shadows or blobs, and no emoji
- [ ] One icon set at one size and stroke
- [ ] Weights 400 to 600, no uppercase tracked labels, no italic, tabular figures in one number format
- [ ] No exclamation marks, greeting headline or unverified claim, and no full stop after a short label
- [ ] Nested radii add up
- [ ] A hero has a real visual or product preview, never filler or a labeled placeholder, and no dead empty band
- [ ] No looping or bouncy motion, one easing curve and no animated layout properties
- [ ] With another product's name on it, the screen would no longer fit. If it would, push the copy, the visual and the signature further
