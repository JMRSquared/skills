# Paper inserts and editorial match-cuts

A paper insert is a short beat (1.5 to 3 s) where the film turns into a printed page on a desk. A marker, a pen or a magnifying glass picks out one thing, then the camera pushes in and cuts to footage where that thing sits in the same place. The style comes from editorial explainers such as paperanimators.com. It works because the viewer's eye is already on the spot where the next shot's subject appears.

Use one or two inserts in a video, at the moment that needs a point made: a claim, a price, a quote from a customer. A whole video in paper looks like a template.

## The five devices

| Device | What happens | Cut to |
|---|---|---|
| Highlighter match-cut | A marker swipes over a word or object printed on crumpled paper. The camera pushes into the ink until its colour fills the frame. | A shot whose main colour is the ink's colour, or a shot that opens on that colour (a yellow jacket, a lit window). |
| Comment match-cut | A hand-drawn ring circles the subject and a short note trails off to the side. The camera pushes in until the ring is the size of the next shot's subject. | The next shot with its subject inside the same ring. The ring stays drawn over the footage for half a second, then erases. |
| Torn headline reveal | A strip of paper tears away to show a headline or number printed underneath. | Hold on the headline for one beat, then cut on the next music hit. |
| Magnifying glass callout | A glass slides over the page and the detail under it is shown larger and sharper. | The same detail as live footage, framed where the glass was. |
| Hand-drawn text trail | A pen line draws from one point to a word or two of handwriting, as if someone annotated the page. | Use it inside the other devices or on its own over footage. |

## Rules

- The match is a hard cut. Line up position, size and colour across the cut and never add a dissolve.
- Print the real frame from the footage onto the paper. A page of made-up text reads as fake.
- Notes are two or three plain words in the brand's own voice ("this one", "R150", "two days"). The words follow `jmr-plain-language`.
- Ink and pen strokes wobble a little at the edges and draw in over 0.3 to 0.5 s with an ease in and out. A perfect vector line looks like a slide deck.
- The highlighter multiplies onto the paper so the print shows through. Aim it at light paper or printed text: over a dark object the ink turns muddy.
- Put the cut on a music beat (`cli.mjs beats`) and add one paper sound (a page drop, a marker squeak) from the curated palette. It counts toward the 8 sounds per 30 s.

## The starter preset

The preset is in `<skill-dir>/assets/paper-inserts/`:

- `paper.sh` uses ffmpeg only.
  - `paper.sh print <picture-or-video> <out.png> [--at <s>] [--sheet <paper-photo>]` prints a frame onto a sheet of paper.
  - `paper.sh plain <out.png>` makes a blank sheet.
  - `paper.sh join <out.mp4> <clips...>` joins clips with hard cuts at 24 fps.
  - Without `--sheet` the paper has grain and soft folds. For hard crumples, pass a photo of real crumpled paper, or generate one.
- `insert.html` is a HyperFrames composition (1080x1920, 24 fps, 3.4 s) for the highlighter and comment match-cuts. Set `CONFIG` at the top of its script: `mode`, `target` (the frame position of the next shot's subject), `span`, `colour` and `note`.

```bash
P=<skill-dir>/assets/paper-inserts
"$HF_HELPER" new <out>/inserts/hook          # a new folder with GSAP and the fonts
cp "$P/insert.html" <out>/inserts/hook/index.html
"$P/paper.sh" print <clip-a.mp4> <out>/inserts/hook/assets/paper.png --at 3.2
cp <clip-b.mp4> <out>/inserts/hook/assets/next.mp4
# edit CONFIG, then check, snapshot the cut frame and render like any other beat
"$HF" check <out>/inserts/hook && "$HF" snapshot <out>/inserts/hook --at "2.35,2.45" --no-end
```

Before rendering, compare the snapshot just before the cut (2.35 s) with the one just after (2.45 s). The ink colour or the ring should line up with the next shot. Move `target` until it does.
