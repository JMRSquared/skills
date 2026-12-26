---
name: jmr-logo-design
description: Design, redesign or critique a logo, wordmark, monogram, app icon or favicon, from brief to clean SVG files. Shows three tested concepts and waits for a pick before building the full kit. Use when the user wants a logo, icon, brand mark, logo ideas, lockups or brand guidelines, or on /jmr-logo-design. Also runs inside premium-web-design when a brand has no logo.
version: 2.0.0
---

# /jmr-logo-design

A logo identifies the business. It does not explain it. Find one clear idea that belongs to this brand, build it with exact geometry and prove that it works at 16 px and in one colour. Reply in the user's language.

Adapted from [kaankiziltug/logo-design-skill](https://github.com/kaankiziltug/logo-design-skill) (MIT, `LICENSE`) at commit `7340903`. Its library of 1,432 real logos belongs to their owners (`TRADEMARKS.md`), so only the catalog ships here. Before the first search, run `bash <skill-dir>/scripts/fetch-library.sh` once to download the SVGs into `~/.cache/jmr-logo-design/`. The library is for study: never trace or reuse one.

| The user wants | Do |
|---|---|
| A new logo | The phases below |
| Feedback on a logo | `references/critique.md` |
| A logo refreshed or replaced | `references/redesign.md`, then the phases |
| Guidelines, sub-brands, patterns, motion | `references/identity-system.md` |
| Icons and variants of an existing mark | `scripts/export_variants.py`. No library needed |

**Stop at the concepts.** Show three tested concepts, recommend one, offer the kit and wait. The kit is most of the work and is wasted on a direction nobody chose. Go on without an answer only when the user told you not to check in.

When the user is in a hurry or gave little, ask at most five questions in one message (`references/discovery-brief.md` §2), or state your assumptions and go straight to concepts.

## Tools

Python 3 with no dependencies, run as `python3 <skill-dir>/scripts/<name>` (on Windows use `python`). Each has `--help`.

| Script | For |
|---|---|
| `search_library.py` | Reference logos by `--type`, `--technique`, `--geometry`, `--subject`, `--industry`, `--mood`. `--summary` shows what a category usually does. `--format paths` prints files to open |
| `svg_audit.py` | Faults in an SVG: live text, rasters, filters, near-miss angles, tiny details, off-centre shapes |
| `preview_sheet.py` | A test page: sizes, 16 and 32 px, backgrounds, one colour, blur, mirror, contexts and a shelf of competitors |
| `concept_sheet.py` | The one image you show at the checkpoint |
| `render_png.py` | SVG to PNG, screenshots of the sheets and `favicon.ico` |
| `export_variants.py` | Black, white, one-colour, square, favicon and app icon files. `--web-icons` adds the full web set |
| `presentation_board.py` | A client board with mockups for the industry, from `templates/presentation-spec.example.json` |

**Look at everything you draw.** Writing SVG is drawing blind. After each change run `render_png.py <files> --out-dir renders --size 512` and open the PNGs. Do not call `qlmanage` yourself, because it crops and loses transparency. If you cannot render, say so and keep the shapes simple.

## Phase 1: brief

Get the exact name, what they do, for whom, three to five adjectives, competitors, constraints and who decides. Write a short brief (`references/discovery-brief.md` §5) with your assumptions. The adjectives matter most, because they turn into shapes.

## Phase 2: research

1. Look at the category: `search_library.py --industry <closest> --summary` and a few files. The library leans to tech, so add what you know about other trades.
2. List the category's clichés (coffee: beans, steam, cups). They are off limits without a truly new form.
3. Map words from the name, the offer and the promise to things and opposites (§6 of the same file) and look for where they meet.
4. Pick at least two different kinds of mark (`references/mark-types.md` §12).

## Phase 3: ideas

Write 8 to 12 ideas of one sentence each. If the sentence could describe a competitor's logo, it is not an idea yet. Choose the three strongest that differ most from each other. Search the library for the same subject so you do not repeat an existing mark, and study a few files that use your technique. Build only those three.

## Phase 4: build in black

- Describe the construction first (shapes, radii, angles, grid), then write it (`references/svg-construction.md`). Symbols use `viewBox="0 0 256 256"` and lockups keep a height of 256.
- Use few points, true arcs, exact angles, consistent strokes and radii, and real holes with `fill-rule="evenodd"`.
- Draw letters as paths. `<text>` is for exploring only, and say so when you use it.
- Save each version under a new name (`concept-a-v2.svg`), so you can compare.

## Phase 5: test and fix, at least twice

```bash
python3 scripts/svg_audit.py concept-a.svg concept-b.svg concept-c.svg
python3 scripts/preview_sheet.py concept-a.svg concept-b.svg concept-c.svg --refs-industry <industry> -o preview.html
```

Open the sheet and check what drawn-by-code marks get wrong:

- **Small sizes.** The idea survives at 16 to 24 px. If not, simplify it or draw a small version.
- **Letters.** Each altered letter still reads as itself at first glance.
- **Joins.** No notches, slivers or lumps where strokes meet.
- **Optical balance.** Round and pointed shapes overshoot by 1 to 3%, horizontals are slightly thinner, the mark sits slightly above the exact centre and the reversed version is thinner.
- **Other readings.** Mirror it, turn it upside down and shrink it. Look for shapes you did not intend.
- **Company.** Next to three or four strong library marks it looks equally finished. If it feels familiar and is not yours, it is someone else's.
- **Literal drawings.** A concept that just draws the product gets pushed further or dropped.

The full list is `references/testing-checklist.md` and the techniques are in `references/visual-techniques.md`.

## Phase 6: show the concepts and stop

```bash
python3 scripts/concept_sheet.py a.svg b.svg c.svg --lockups a-lockup.svg b-lockup.svg c-lockup.svg \
  --names "A" "B" "C" --notes "idea" "idea" "idea" --recommend 1 --greyscale -o concepts.png
```

Look at the image, then show it. Stay in greyscale, because colour starts a debate about taste. Under it, give each concept a name, its idea in one sentence and why it fits the brief. Say which you recommend and one honest risk of each. Ask which direction they want and whether to build the kit: colours, one-colour and reversed versions, lockups, a small-size version, favicon and app icons, a board with mockups and a one-page guide.

If they want changes, go back to phases 4 and 5 and show the sheet again.

## Phase 7: the kit, after a yes

1. Refine the chosen mark, with a small-size version and a thinned reversed version.
2. Choose one or two colours that competitors do not own (`references/color.md`). The mark must still work in one colour.
3. Set the type and the lockups: horizontal, stacked, symbol only, wordmark only (`references/typography.md`).
4. Make the board. Set `"industry"` or a `"mockups"` list. For a mark with several colours pass `symbol_on_tile` or `lockup_on_dark`, or the mockups turn it white. `--png-dir slides` exports pictures (`references/presentation-delivery.md`).
5. Export:
   ```bash
   python3 scripts/export_variants.py final-symbol.svg --title "Brand logo" --mono "#HEX" --icon-bg "#HEX" --web-icons --favicon-source final-symbol-small.svg
   python3 scripts/export_variants.py final-horizontal.svg --title "Brand logo" --only black white mono --mono "#HEX" --png 1200
   ```
6. Write the short guide from `templates/brand-guidelines-template.md` and run the checklist in `references/process.md` §7.

## Inside /premium-web-design

It calls this skill when the brand has no usable logo.

- The brief is the page's `PRODUCT.md`. Its opposites table names the clichés to avoid, and the page's colours and typeface are the starting point. Do not ask what it already answers.
- Build three concepts, test them and stop for the pick as usual. If the user said not to check in, take the recommended one, say so and carry on.
- Then make a page kit in `<project>/brand/`: the symbol, a horizontal lockup, one-colour and reversed versions and the web icons. Offer the board and guide after the page ships.
- The page and the mark share one palette. If you find a better accent, change the token in `:root`.

## Fix before showing anyone

- A cliché with no twist, or plain initials in an unchanged font.
- More than three colours without a reason, or a gradient or shadow holding up a weak shape.
- Details under about 1/48 of the mark, or gaps that close when small.
- Live text, rasters, filters or masks in a final file.
- An idea that needs a paragraph.

## Be honest about

Trademark clearance: you cannot give it, so recommend a professional search. Font licences: name the fonts and check that logo use is allowed. Anything you did not render or test.
