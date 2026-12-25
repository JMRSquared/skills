# Graphic motion and showreels

Every video produced by `jmr-generate-video` (and edited by `jmr-video-editing`) can use Swiss kinetic graphic-motion beats automatically whenever the content calls for them. You do not need to wait for the user to ask for motion graphics or a showreel. Pick the moments that fit the product's facts in `context.md`.

## When to apply it automatically

- **Full showreel (no GPU needed):** when the source is a design studio, agency, portfolio, brand identity, freelancer or capability deck where the work itself is logos, posters, typography, UI screens or project counts. Build the whole video with `scripts/showreel.mjs`.
- **Inside a launch film (`launch-film.md`):** weave these graphic-motion beats into chapters where a 3D phone is not the best frame, such as a bold opening stat, a scrolling wall of UI screens, a typographic wordplay beat or a dot-matrix milestone counter.
- **Inside a commercial (`cinema.md` / `idea.md`) or edited video (`jmr-video-editing`):** render one or two short 2 to 4 second graphic-motion inserts (`showreel.mjs time <dir> --scene <name>`) when the film has a headline stat (`opener`), a brand-mark reveal (`identity`), a screen wall (`interfaces`), a wordmark beat (`idea`), a milestone count (`counter`), a warm sunlit rack-focus paired-line transition (`rackFocus`) or a frosted-glass floating UI cursor-pick card (`cardPick`). Place the rendered MP4 as a scene `<video>` in the timeline and cut on the music beat, just like a paper insert.

## The visual grammar

Four rules keep every showreel and graphic insert crisp:

1. **Three-colour discipline:** one light neutral (`#efefef`), one dark neutral (`#0a0a0c`) and one vivid brand accent taken from the brand's own palette. No extra gradients, glows or decorative clutter.
2. **One recurring accent motif:** a single geometric mark in the brand accent (a dot, circle, hairline ring or pill) links scenes together. For example, accent sand pours inside an opening numeral, the dot of an "i" opens into a hairline ring around a logo medallion and one accent dot sits inside a white dot matrix.
3. **Polarity flip on the beat:** light ground carries the opening stat and identity reveals; a clean cut or circular wipe flips to dark ground on a music beat for the UI card wall, wordmark beat and dot-matrix counter, then flips back for the end card.
4. **Always moving, never harsh:** every readable hold drifts by 2 to 4 percent so no frame looks frozen, and fast transitions use 7-sample shutter motion blur without smearing across polarity cuts.

## Build a full showreel or a single insert

```bash
SR=<skill-dir>/scripts/showreel.mjs
node "$SR" new <out>/composition story          # or wide | feed | square
```

1. Gather real stats, brand marks, UI screenshots and the web address into `<out>/context.md`. Never invent project counts, years or client names.
2. Put any brand marks or UI screenshots into `<out>/composition/assets/img/` and reference them in `<out>/composition/content.mjs`.
3. Time either the whole showreel or one contextual insert scene:

```bash
# Full showreel:
node "$SR" time  <out>/composition
node "$SR" mix   <out>/composition <track> <lift seconds>
node "$SR" sheet <out>/composition <out>/sheet.jpg

# Or a single 2 to 4 second insert for a commercial or edited video:
node "$SR" time  <out>/composition --scene counter   # opener | identity | interfaces | idea | counter | end | rackFocus | cardPick
node "$SR" sheet <out>/composition <out>/sheet.jpg
```

4. Inspect `<out>/sheet.jpg` before rendering. Check that every headline fits inside the frame, no text clips and the accent colour comes from the brand.
5. Render and finish:

```bash
"$HF" render <out>/composition --fps 30 --quality high --workers 3 -o <out>/raw.mp4
node "$SR" finish <out>/raw.mp4 <out>/video.mp4
```

## Gates

- [ ] `showreel.mjs time` exits 0 with zero `REPLACE` placeholders and every readable hold at least 1.35 s.
- [ ] On `<out>/sheet.jpg`, every frame is crisp, aligned and uses the brand's real facts and palette.
- [ ] `"$HF" check <out>/composition --json` has zero errors.
- [ ] Full showreels finish at 30 fps with loudness between -15.5 and -12.5 LUFS and the music credit in `<out>/share-copy.txt`.
