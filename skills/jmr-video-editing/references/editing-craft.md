# Editing craft, reference matching and templates

## Matching a reference video

When the user supplies a reference video (local file or URL), treat it as the blueprint for structure and feel while replacing 100% of the content with the user's raw footage:

1. Pacing: match `pacing.avgShotSeconds` and `pacing.cutsPerMinute` from `reference-analysis.json`. If the reference opens with fast 1 to 2 second cuts before settling into 3 to 4 second shots, mirror that curve.
2. Hook structure: inspect the first 3 stills of the reference. Replicate how it hooks the viewer (bold visual reveal, movement in frame 1, clean kinetic title or rapid 3-cut montage).
3. Framing and motion: match whether the reference uses full-bleed portrait video, punch-in jump cuts (100% to 112% scale on emphasis), split screens, rounded B-roll cards or subtle handheld camera drift.
4. Typography and color: match font weight, case, caption position (safe inside the portrait 9:16 center zone, away from platform UI overlays on the right edge and bottom 20%) and contrast treatment.
5. Transitions: identify whether the reference uses hard cuts on beat, whip pans, match cuts, zoom punches or clean slides, then pick matching HyperFrames registry components.

## Editing without a reference

When the user gives no reference, apply these proven short-form portrait defaults (under 3 minutes):

- First 2 seconds: open on the strongest visual or clearest hook line. Never open on silence, a slow fade from black or an empty title card.
- Open-and-close loops for spoken A-roll: order and trim story or explainer beats so each line answers the question raised by the line before it and opens the next small question. Keep every beat grounded in what the speaker actually said, with no clickbait.
- Visual countdown hook (when raw footage includes a staged setup): open on a safe staged visual countdown or unresolved action, place the product or main message between the setup and the expected payoff and either pay it off at the end or cut right before the payoff so the unresolved moment carries viewers through the message.
- Framed-speaker explainer layout (optional for talking-head clips): place the speaker in a rounded card on the upper half over a clean light background, put bold captions with accent words in the middle and animate simple minimal diagrams in the lower half as each point is spoken.
- Visual cadence: change something meaningful on screen every 2 to 4 seconds (cut to B-roll, subtle 1.06x to 1.12x punch-in, animated callout or clean graphic beat).
- Chronological storytelling: when editing multi-clip raw footage from an event, trip or build log, use `recordedAt` from `inventory.json` to keep events in a natural timeline unless a cold-open flash-forward hook works better.
- Portrait safe zones (1080x1920): keep captions and key graphics between Y=240px and Y=1480px and inside 72px horizontal margins so TikTok, Reels and Shorts UI chrome never covers text.
- Plain language on screen: every title, lower third and caption must follow `jmr-plain-language` (short, natural wording, no AI filler or clichés).
- Research when stuck: if a requested style or transition is unfamiliar, browse the HyperFrames catalog (`https://hyperframes.heygen.com/catalog` or `"$HF" catalog`) or research proven editing patterns for that niche before committing to the storyboard.

## Avoiding common traps

- Do not cut to visual scene changes alone when music drives the edit: always align drops and cuts to `drumHits` (30 to 180 Hz bass/kick onsets) in `beats.json` so every transition lands on the actual drum hit, not half a second late.
- Do not let unwanted reference title cards leak past a drop: inspect a 6 fps zoom contact sheet around the drop point so the cut happens on the exact beat before any unwanted reference text appears.
- Do not use FFmpeg `zoompan` on video clips: it causes 1-pixel vibration. Use pure 60 fps -> 30 fps `setpts=2.0*PTS` slow motion with clean framing zoom, or HyperFrames CSS GPU transforms.
- Do not use compressed preview thumbnails for photo beats: always pull original full-resolution photos (such as 12MP HEIC originals) and supersample 2x before Lanczos downsampling.
- Do not hold static shots through drum rolls: when `beats.json` detects `drumRolls` (3+ rapid hits spaced 0.25 to 0.55 s apart), either rapid-cut across angles/macros on each tap or step-zoom tighter (`1.14x -> 1.28x -> 1.42x`) into the next bass drop.
- Do not leave dead air or clipped words: always pair transcript timestamps with `cli.mjs silences` so cuts respect actual audio waveforms.
- Do not hardcode full-video re-renders for small fixes: edit and re-render only the single beat clip, then re-run `cli.mjs stitch`.

## Reusable templates and variations

Once an edit style works well, save its reusable visual and pacing rules (font, color tokens, caption layout, transition set, average shot length, SFX palette) to `~/.config/jmr-video-editing/templates/<template-name>.json`.

On future edits:
- Apply a saved template by name when the user asks for it, and update the template whenever the user refines that style.
- Support quick variations without rebuilding the whole edit:
  - Recolor / theme variants: swap color tokens and re-render only graphic beats.
  - Multi-hook A/B/C tests: when raw footage contains multiple recorded hooks over one shared body, edit hook 1 completely, then render alternate beat 1 clips for hooks 2 and 3 and stitch separate `video-hook-1.mp4`, `video-hook-2.mp4` and `video-hook-3.mp4` files.
