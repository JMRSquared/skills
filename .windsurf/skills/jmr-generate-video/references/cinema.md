# The picture: generated stills brought to life like a film

Every shot starts as a photograph that never existed: the room, the light and the real product, made by an image model. A video model then makes that photograph move, the way a camera operator and a gaffer would. The composition cuts the moving shots on the music's beats and lays a few words over them. Nothing in the film is drawn, built from HTML boxes or rendered as a 3D model on screen.

## The pipeline

| Step | Model (on the Colab GPU) | Input | Output |
|---|---|---|---|
| A scene with no product in it | Qwen-Image | `still.prompt` | `shots/<id>.png` |
| The real product in a scene | Qwen-Image-Edit-2509 | `still.prompt` and `still.refs` (photos or renders of the product) | `shots/<id>.png` |
| A real photo used as it is | none | `still.file` | `shots/<id>.png` |
| The still comes to life | Wan 2.2 (TI2V-5B, or I2V-A14B with `"video": {"model": "wan14b"}`) | the still and `motion` | `shots/<id>.mp4`, about 5 s |
| The shot fits the frame | ffmpeg, on this machine | the clip | `composition/assets/shots/<id>.mp4`, 24 fps |

All four models are Apache 2.0, so the shots may be used in adverts.

## Write the shot list like a director

A 20 to 30 s advert has six to nine shots. Each one is a scene in `film.json` with a still, a motion and either a line or a number of beats.

- **Open on a picture that makes a question.** The first shot is the problem or the world, never the logo. It has no voice: let the music and the picture start the film.
- **Show the product doing its job,** in a real place, in real light. The product appears in at least half the shots.
- **Vary the size of the shot.** Wide (the room), medium (the product on the table), close (a hand, the texture, the honeycomb), macro (the nozzle, the layer lines). Never two shots of the same size in a row.
- **One camera move per shot**, and say it plainly: slow push in, pull back, orbit left, track sideways, tilt up, rack focus from the cushion to the stand, locked off with only the light moving. Fast moves and spins look fake.
- **End on the hero,** with calm space in the frame for the logo and the address.

### Still prompts

Write the photograph you want, in this order: the subject, where it is, the light, the lens. Name the light every time: "golden hour sun from a low window on the left", "the blue glow of a TV at night", "soft overcast daylight". `film.json` `look` is added to every still, so put the grade and the film stock there once.

For the real product, pass a reference image in `refs` and start the prompt with "This exact stand" or "Place this exact product". Describe its shape so the model keeps it: "with its honeycomb cradles and centre remote slot". Where the business has no photos, render its 3D model cleanly and use that render as the reference: the edit model relights it into a photograph.

Never prompt for text, logos, brand names or a screen showing a website. The words are set in the composition, where they stay sharp and spelled right.

### Motion prompts

Describe what moves and how the camera moves, not what the picture is: "Slow orbit around the stand. Golden sunlight slides across the honeycomb." Small real motion sells the shot: dust in a light beam, steam, a curtain moving, a hand setting something down, light flickering from a TV. `film.json` `motionLook` is added to every motion prompt.

## Check before moving on

Moving shots take minutes each on the GPU, so check the stills first:

```bash
"$SCRIPT" gpu shoot <out> --stills
```

Open every `shots/<id>.png` at full size. Reject a still when the product's shape changed (a cradle missing, the slot moved, the colour wrong), when text or a logo appeared, when hands or faces look wrong or when two shots look the same. Change its prompt or `seed` and run `--stills` again: only the edited scenes are made again. Then make the moving shots:

```bash
"$SCRIPT" gpu shoot <out>
```

Look at the middle and last frame of every clip. A clip whose product melts, whose camera spins or that barely moves is made again with a plainer motion or a new `seed`.

## Voice and picture

The voice speaks here and there, like a narrator in a film, never all the way through. At least a third of the film has no voice:

- the opening shot plays with only the music (`"beats": 4`),
- a line can let its picture play on after it (`"after": 1` or `2` beats),
- a shot between two lines can carry the idea alone, such as the product being made.

## Words on screen

Words are few and set like a film's titles: Instrument Serif, white, a soft shadow, rising out of a blur the moment the voice says them. Show only the words that carry the idea: the hook, a number, the price, the address. Put them where the picture is calm (sky, wall, table top), never across the product. Each scene's words sit in `#<id>-words`; `data-word` links a written form to the spoken one ("R150" to "fifty").

When a hero shot has a clean foreground subject moving through golden-hour or studio light (a car, a person or a product silhouette) and a single one-word payoff, you can layer the headline slightly behind the foreground subject (depth-occluded title) or transition into a short 2 to 4 second sunlit `rackFocus` or frosted-glass `cardPick` beat from [graphic-motion.md](graphic-motion.md) whenever the story shifts between real-world footage and an app/booking step.

## The cut

`sync` sets when each shot starts and how long it lasts. A shot longer than its clip plays slower, down to half speed, which reads as slow motion. A scene that would need slower than that is split in two. Every shot also pushes in slowly by 6% over its length. Cuts are hard, on the beat: no wipes, flashes or spins.

## Finish

`finish` adds a gentle contrast curve, fine moving grain and a soft vignette so the generated shots and the type share one grade.
