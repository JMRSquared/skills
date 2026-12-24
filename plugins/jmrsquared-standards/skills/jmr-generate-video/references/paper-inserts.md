# Paper inserts in a film

A film can hold one paper insert: a printed page on a desk where a marker or a pen picks out the point, then a match-cut back into a generated shot. Use it for the one line that needs proof, such as the price or a fact from `context.md`. The rest of the film stays cinema: generated shots, real light and a camera that moves. A whole film in paper is the cut-paper look the owner rejected in v7.

The devices, the rules and the starter preset are shared with `jmr-video-editing`. Read [../../jmr-video-editing/references/paper-inserts.md](../../jmr-video-editing/references/paper-inserts.md) and use the files in `../jmr-video-editing/assets/paper-inserts/`.

In a film:

- Print a frame of the shot before the insert: `paper.sh print <out>/shots/<id>.mp4 <insert>/assets/paper.png --at <s>`. For hard crumples, generate a photo of crumpled paper on the GPU and pass it with `--sheet`.
- Cut to a shot planned for the match. Write the match in the shot list: "comment ring on the stand, cut to `proof` with the stand at x 540, y 1000".
- Render the insert as its own composition, then place its MP4 as a scene `<video>` in the film like any other shot.
- Count it in `## Devices` in `SPEC.md` so `series` sees it.
