# Six-step modular editing workflow

Never try to turn raw footage into a finished render in one pass. A first edit is rarely final, and changing timing or visuals after full rendering wastes time and tokens. Work through these six modular steps in order.

## Step 1: Workspace setup and intake

1. Create a timestamped project workspace:
   ```bash
   CLI=<skill-dir>/scripts/cli.mjs
   node "$CLI" doctor
   node "$CLI" init ./edit-output-<YYYY-MM-DD-HHmmss>
   ```
   This creates `raw/`, `references/`, `b-roll/`, `sounds/`, `beats/`, `storyboard/`, `qa/` and `delivered/`.

2. Initialize the pinned, audited HyperFrames toolchain from the sibling `jmr-generate-video` skill (local-only, telemetry disabled):
   ```bash
   HF_HELPER=<skill-dir>/../jmr-generate-video/scripts/jmr-generate-video.sh
   eval "$("$HF_HELPER" setup --no-voice)"
   ```
   In every later shell command, restore the environment with:
   ```bash
   eval "$("$HF_HELPER" env)"
   ```

3. Ingest all user-supplied raw footage and optional B-roll folders (and full-resolution photos if supplied):
   ```bash
   node "$CLI" ingest <raw-paths...> --out <out>/qa [--broll <broll-paths...>]
   ```
   - When the user shares an Immich album link (`/share/<key>`), list assets via `/api/shared-links/me?key=<key>` and always download originals (`/api/assets/<id>/original?key=<key>`), never compressed preview thumbnails. Convert original HEIC photos to high-quality oriented JPEGs (`pillow` + `pillow-heif`, `exif_transpose`, quality 96, `subsampling=0`) so photos keep full 12MP sharpness when zoomed.
   - Inspect `<out>/qa/inventory.json` and view contact sheets of every video clip and photo before picking shots. Use `recordedAt` to understand chronological order across shoots, override A-roll/B-roll roles when needed and skip bad frames (fingers crossing the lens, sub-second accidental clips, shaky turns).

4. If the user gave a reference video (local file or URL), analyze it:
   ```bash
   node "$CLI" reference "<path-or-url>" --out <out>/references
   ```
   Inspect `<out>/references/reference-analysis.json` and view the stills in `<out>/references/reference-stills/`. Note:
   - Shot pacing (`avgShotSeconds`, `cutsPerMinute`, `pacingStyle`)
   - Framing, aspect ratio, color grade and background treatment
   - Typography style, caption placement and motion graphics density
   - Transition types and hook structure in the first 3 seconds

5. If the user gave a music track or a reference video with music, detect the beat grid, bass/kick hits and drum rolls:
   ```bash
   node "$CLI" beats "<music-path>" --out <out>/sounds
   ```
   Read `<out>/sounds/beats.json` for `bpm`, `beats`, `downbeats`, `strongPeaks`, `drumHits` (30 to 180 Hz bass/kick attacks) and `drumRolls` (rapid 3+ hit clusters spaced 0.25 to 0.55 s apart). Use `drumHits` rather than visual scene cuts alone to pinpoint the exact millisecond of a beat drop.

## Step 2: Rough cut and A-roll/B-roll assembly

Lock timing before generating any graphics.

1. For A-roll clips with speech:
   - Transcribe locally with word-level timestamps using `"$HF" transcribe <audio.wav> -d <out>/qa --json` (or `faster-whisper` if installed).
   - Check dead air against actual audio, not only the transcript:
     ```bash
     node "$CLI" silences <clip-path> --noise -32dB --min-duration 0.45
     ```
   - Remove retakes (keep the cleanest take of each line), filler words and long dead air while preserving natural breathing pauses so sentences never clip early.
   - When cutting spoken story or explainer A-roll, order beats with open-and-close loops so each beat answers the previous question and sets up the next beat. If the footage includes a staged visual countdown or setup/payoff moment, open with the setup and place the core message before the payoff.
   - Verify lip sync when audio and video come from separate devices (check for a clap test or measure offset before cutting).

2. For visual-only or music-driven edits (no spoken A-roll):
   - Order selected shots chronologically by `recordedAt` or narratively by energy arc (hook -> build -> peak -> payoff).
   - Snap every cut boundary to `beats` or `downbeats` from `<out>/sounds/beats.json` and match the reference's `avgShotSeconds` when a reference was supplied.

3. Write `<out>/rough-cut.json` listing the locked timeline segments (`source`, `in`, `out`, `role`, `transcript`). If the user asked for interactive checkpoints, pause here and let them approve the rough cut before rendering beats.

## Step 3: Beat-by-beat storyboard

Break the edit into numbered beats in `<out>/storyboard/STORYBOARD.md` (and `<out>/storyboard/storyboard.json`), tied directly to spoken words or music downbeats so small trims never break downstream timing.

For every beat, specify:
- Beat number, start/end timestamps and duration
- Source clip (`a-roll` or `b-roll`), in/out trim and framing (crop, zoom, split-screen, picture-in-picture)
- Spoken words or music cue (`downbeat` / `strongPeak`)
- On-screen motion graphics, captions or callouts
- Entry and exit transition (matched to the reference or chosen from the HyperFrames catalog)

Extract or render one preview still per beat into `<out>/storyboard/stills/` and inspect them for visual variety before building full motion clips.

## Step 4: Per-beat build and independent verification

Render every beat as its own standalone clip in `<out>/beats/beat_001.mp4`, `beat_002.mp4`, etc.

Critical rendering rules for smooth, beat-locked output:
- Lock every cut to cumulative integer frame counts (`targetEndFrame = Math.round(nextT * fps)`, `frameCount = targetEndFrame - cumFrames`, `trim=end_frame=frameCount`) so 25 to 40+ rapid cuts never drift even one frame off the music.
- Never run FFmpeg `zoompan` on video clips. Its integer-pixel rounding causes visible vibration on slow zooms. For slow-motion video, prioritize 60 fps clips with pure 1-to-1 frame mapping (`setpts=2.0*PTS,fps=30`) and a clean static framing zoom (`scale` + `crop`) onto the subject.
- For high-resolution photos, supersample 2x (`2160x3840`) before any gentle `zoompan`, then Lanczos-downsample to `1080x1920` with `unsharp=5:5:0.55:5:5:0.0` so motion is sub-pixel smooth and sharp.
- Polish dusk or low-light video clips with light denoising (`hqdn3d=1.2:1.2:2.5:2.5`), sharpening (`unsharp=5:5:0.65:5:5:0.0`) and balanced contrast/gamma. On dark dusk photos, lift gamma slightly (`1.15` to `1.18`) so subjects stay crisp instead of muddy.
- Use HyperFrames (`$HF_SKILLS/hyperframes/SKILL.md` and `"$HF" catalog`) whenever a beat needs animated titles, captions, motion graphics or complex compositor overlays.

Why per-beat clips matter:
- When a single beat needs a visual tweak, caption fix or timing nudge, you only re-render that 0.4 to 5 second beat instead of the entire video.

Independent verification pass:
- Before stitching, have a fresh subagent or reviewer that did not author the beat inspect contact sheets of the rendered beat frames (or run `node <skill-dir>/scripts/look.mjs <beat.mp4>` and inspect the stills yourself when subagents are unavailable).
- Fix any clipped text, awkward crop, broken transition frame, dead static hold or off-style graphic by re-rendering only the affected beat.

## Step 5: Sound design and music mix

Apply the rules in [sound-and-music.md](sound-and-music.md):
- Mix the music bed (ducked under speech so voice always wins).
- Place curated sound effects (Earshot or local SFX) on visual transitions, text pop-ins and beat hits, capped at a sparse, intentional density (at most 8 SFX per 30 seconds).
- Write the final mixed audio track to `<out>/sounds/final-mix.wav`.

## Step 6: Hardware-aware final render and delivery

1. Check the machine's hardware encoders:
   ```bash
   node "$CLI" hardware
   ```
2. Stitch all approved beat clips with the mixed audio track into `<out>/delivered/master.mp4` and upload-ready `<out>/delivered/video.mp4`:
   ```bash
   node "$CLI" stitch --clips <out>/beats --audio <out>/sounds/final-mix.wav --out <out>/delivered
   ```
3. Run final QA checks on `<out>/delivered/video.mp4`:
   - Confirm resolution, aspect ratio, duration, audio presence and file size from the stitch probe output.
   - Verify speech intelligibility over music if speech is present.
   - Inspect sample frames across the stitched video for seam glitches between beats.
4. Report the deliverable paths, key creative choices and 2 to 4 concrete suggestions the user can ask for in a second pass (for example: tighter hook, alternate music mood, recolor variant or A/B hook swap).
