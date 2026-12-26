# The launch film

A launch video for a product people use on a screen: an app, a SaaS product, an online shop or a booking site. The film fills the whole frame. A phone carries the story through two halves, dark and then white, with short typed lines between. It needs no GPU, no voice and no generated stills, and lasts about 30 to 38 seconds.

Never put the film inside another picture. No laptop, no monitor, no desk, no room, no hand and no caption sticker over it.

## Make it

```bash
LF=<skill-dir>/scripts/launch-film.mjs
node "$LF" new <out>/composition story          # or wide (1920x1080)
```

1. Gather the facts into `<out>/context.md` as Step 1 of the skill says.
2. Put the pictures in `<out>/composition/assets/img/`: the logo as three SVGs with a `width` and `height` (the mark alone, the name in a light colour, the name in a dark colour) and the products as transparent PNGs. When the product has a 3D model, make them with `node <skill-dir>/scripts/cutouts.mjs model.glb <prefix> --color blue=#2f5fb8 --color red=#b92c2c`. A model with several parts makes it stop and list them: pass `--paint` with the parts that come in that colour and `--hide` for floor plates and props. Open the pictures before you use them. Otherwise cut out the site's own photos. Real pictures carry this film, so never fall back to coloured dots.
3. Write `content.mjs`. It is the only file that changes. Leave `film.js` and `schedule.mjs` alone unless the user asks for different motion.
4. Choose an instrumental track with a clear lift in its first minute or two. Find its tempo and the second where the lift lands, set `music.bpm` and run:

```bash
node "$LF" time  <out>/composition              # checks reading times and sums, sets the length
node "$LF" mix   <out>/composition <track> <lift seconds>
node "$LF" sheet <out>/composition <out>/sheet.jpg          # 24 moments; add "5.8,6.0,6.2" to look closer
"$HF" render <out>/composition --fps 30 --quality high --workers 3 -o <out>/raw.mp4
node "$LF" finish <out>/raw.mp4 <out>/video.mp4
```

A machine with no GPU needs several minutes for the render, so run it in the background. Look at the sheets first.

## What happens

| Scene | Motion |
|---|---|
| Opener | Letters come out of a blur one by one in the accent colour and turn white. The line settles very slowly while it is read |
| Phone rises | It comes up from below, small and tilted back, swings upright as it grows and covers the line. Fast at first, then a long soft stop |
| The list | The camera rushes down the phone and each row fades in as it passes. A slow creep while the list is read, then the phone tips and shoots out of the top |
| The question | First half: words slide in from the right. It leaves fast to the left as the second half arrives. The second half shrinks slowly, then falls into the point where the logo appears |
| Logo | The mark wipes on along a soft edge and settles from larger to normal. It slides left and the name comes out from behind it. It drifts smaller, then collapses into the cut |
| White cut | On the music's lift. The phone starts too close and pulls back fast |
| Choosing | Three taps. Each key dips and lights up, and the product changes |
| The dive | The phone tips back and the camera flies over its top edge as the receipt rises behind it |
| Receipt | A slow push, then a zoom to the coloured bar with a brighter green passing across it. It whips out to the left |
| The spin | The phone flies in from the right showing its back, turns round and comes closer |
| Cards | They fade in left and right behind the phone, drift up and fade out while the count climbs. The phone drops out of the bottom |
| End | The logo again on white, then the address |

Two rules hold it together. Nothing is ever completely still: a line or phone that is being read still drifts by a few percent. And every fast move has motion blur, made by averaging seven moments inside the frame.

The light half automatically adds soft diagonal window-shadow lighting (`colors.gobo !== false`) so white studio scenes have warm depth instead of flat white, and the two-part question transitions with a rack-focus depth blur. For apps, bookings or services where a floating option card reads cleaner than a phone tap, set `pick.style: 'card'` to render a frosted-glass selection card with a live pointer click.

When the product has a strong headline stat, a wide catalogue of screens or a milestone count in `context.md`, you can also drop in a matching 2 to 4 second graphic-motion beat from [graphic-motion.md](graphic-motion.md) (`scripts/showreel.mjs --scene <name>`) on the beat without waiting to be asked.

## Reading time

Text must stay long enough to be read twice by someone who was not ready for it. `schedule.mjs` works out each hold from the number of words, and `time` fails when any line is still for under 1.35 seconds. Never shorten a hold to make the film shorter. Cut words, rows or cards.

## Writing it

- Opener: two to four words that name the viewer's situation. The phone's first number should answer it.
- Question: two halves of three or four words each. The first sets up, the second ends on the better outcome and a question mark.
- Screens show the product's real items, prices and options. If the product has no list, options or checkout, use the closest true thing (plans, features, bookings) and never invent numbers, customers or reviews.
- The cards add up to the final count exactly.
- Take the colours from the brand. `brandDeep` is the brand colour at about half its brightness.

## Gates

- [ ] `launch-film.mjs time` exits 0.
- [ ] On the sheets, every line fits its place, no card or phone hides words that are being read and the product is recognisable.
- [ ] `"$HF" check <out>/composition --json` has no errors.
- [ ] Every price, name and address matches `context.md`.
- [ ] `video.mp4` has the length `time` printed, 30 fps and a loudness between -15.5 and -12.5 LUFS.
- [ ] The music credit is in `<out>/share-copy.txt`.

The gates in SKILL.md about stills, voice, 24 fps and the TV test are for the commercial and do not apply here. Say in the report that nobody has listened to the film yet.
