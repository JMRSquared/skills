---
name: jmr-video-editing
description: Edit raw footage and B-roll into a beat-synced MP4 on this machine, portrait and under 3 minutes by default, optionally matching a reference video. Use on /jmr-video-editing or when asked to cut a reel, short or video from clips, copy a video's style or sync cuts to music. For a film with no footage use jmr-generate-video.
version: 1.1.0
---

# /jmr-video-editing

Edit raw footage into a finished MP4 in six steps: intake, rough cut, storyboard, one HyperFrames clip per beat, sound and the final render.

It runs locally with any coding agent. It reuses the pinned, audited HyperFrames toolchain from `../jmr-generate-video/scripts/jmr-generate-video.sh` (keeping telemetry and cloud uploads off) and adds dedicated local tooling in `<skill-dir>/scripts/cli.mjs` for footage intake, recording dates, A-roll/B-roll separation, reference analysis, music beat detection and hardware-aware stitching.

`<skill-dir>` below is the directory holding this `SKILL.md`.

## Step 0: Read the request and set defaults

Extract these options from the user's message. Use the defaults for anything not stated, announce the assumptions in one short line and start working autonomously unless the user asks for step-by-step approval.

| Option | How the user may specify it | Default |
|---|---|---|
| Raw footage | folder(s) or individual video files | required (ask only if no files or folder are given) |
| B-roll | separate folder/files, or mixed inside raw footage | auto-separated from raw footage via `cli.mjs ingest` |
| Reference | local video path, YouTube/social URL, or none | optional; if none, apply `references/editing-craft.md` defaults |
| Music | local audio file, mood/style, or "no music" | user's track, local music folder or Openverse match |
| Format | "landscape"/"YouTube" -> `1920x1080`, "square" -> `1080x1080`, "portrait"/"reel"/"short" -> `1080x1920` | `portrait` (`1080x1920`) |
| Target length | "30 seconds", "under 1 minute", "about 2 minutes" | under 3 minutes, sized to the strongest material (usually 30 to 90 s for reels) |
| Checkpoints | "let me review the rough cut/storyboard" | autonomous end-to-end; pause only when asked or blocked |
| Template | a saved template name | none on first run; offer to save as a template after delivery |

## Local-only and safety rules

- Never run HyperFrames cloud or tracking commands (`events`, `feedback`, `publish`, `auth`, `cloud`, `lambda`, `cloudrun`, `usage`, `open`, `skills`).
- Never upload raw footage or frames to third-party hosted vision APIs (`--describe`, `locate.mjs` or HeyGen cloud services). Inspect extracted thumbnails and stills directly with your local model vision.
- Never modify or delete the user's original raw footage files. Always write outputs into a new timestamped folder `edit-output-<YYYY-MM-DD-HHmmss>/`.
- Keep all on-screen text, titles and captions in plain language (`jmr-plain-language`).

## Quick command reference

```bash
CLI=<skill-dir>/scripts/cli.mjs
HF_HELPER=<skill-dir>/../jmr-generate-video/scripts/jmr-generate-video.sh

node "$CLI" doctor
node "$CLI" init ./edit-output-<YYYY-MM-DD-HHmmss>
eval "$("$HF_HELPER" setup --no-voice)"

node "$CLI" ingest <raw-paths...> --out <out>/qa [--broll <broll-paths...>]
node "$CLI" reference "<path-or-url>" --out <out>/references
node "$CLI" beats "<music-path>" --out <out>/sounds
node "$CLI" silences "<a-roll-clip>" --noise -32dB --min-duration 0.45
node "$CLI" hardware
node "$CLI" stitch --clips <out>/beats --audio <out>/sounds/final-mix.wav --out <out>/delivered
```

## Execution procedure

Read and follow these three reference files in order:

1. [references/workflow.md](references/workflow.md): the full six-step modular pipeline (intake, rough cut, storyboard, per-beat HyperFrames build + fresh verifier, sound mix, hardware-aware stitch).
2. [references/editing-craft.md](references/editing-craft.md): matching a reference video's pacing and look, editing without a reference, portrait safe zones, templates and multi-hook/recolor variations.
3. [references/sound-and-music.md](references/sound-and-music.md): music sourcing, beat-grid alignment, Earshot / local curated SFX and voice-first audio mixing levels.

Read these when the edit calls for them:

- [references/paper-inserts.md](references/paper-inserts.md): paper inserts and editorial match-cuts (highlighter, comment ring, torn headline, magnifying glass, hand-drawn text trail) with a starter preset in `assets/paper-inserts/`.
- [references/saas-explainer-motion.md](references/saas-explainer-motion.md): a step progress tracker, a scanner highlight bar over proof and a dark-to-light flip for key reveals, for software explainers.
- [../jmr-generate-video/references/graphic-motion.md](../jmr-generate-video/references/graphic-motion.md): automatic three-colour Swiss kinetic graphic-motion beats (opening stat, logo medallion reveal, scrolling UI card wall, typographic wordplay and dot-matrix counter) that can be rendered as 2 to 4 second beat clips via `../jmr-generate-video/scripts/showreel.mjs --scene <name>` whenever the footage has a chapter break, stat, brand reveal or milestone count.

## Done checklist

Do not call an edit complete until all of these are verified:

- [ ] Every supplied raw clip was inventoried with recording date, duration, orientation and A-roll/B-roll role in `<out>/qa/inventory.json`, and thumbnails were visually inspected.
- [ ] If a reference video or URL was provided, `<out>/references/reference-analysis.json` and its stills were inspected and the edit matches its pacing and visual language.
- [ ] If music was used, `<out>/sounds/beats.json` was generated and cuts land on actual `drumHits` (with rapid cuts or stepped punch-ins on `drumRolls`) using cumulative integer frame counts so sync never drifts.
- [ ] Slow-motion video clips use clean 1-to-1 frame mapping (such as 60 fps -> 30 fps `setpts=2.0*PTS`) with zero `zoompan` vibration, and any photo beats use full-resolution originals supersampled 2x with sharpening.
- [ ] Spoken A-roll cuts were verified against audio silence intervals (`cli.mjs silences`) so no words are clipped and no awkward dead air remains.
- [ ] Every beat was rendered as its own clip in `<out>/beats/` so follow-up tweaks only re-render the changed beat.
- [ ] Rendered beat frames were verified by a fresh reviewer subagent (or independent visual pass on contact sheets) with clipped text, broken transitions and static dead holds fixed.
- [ ] Sound effects come from a curated palette, stay at or under 8 per 30 seconds and never overpower speech.
- [ ] `<out>/delivered/video.mp4` and `<out>/delivered/master.mp4` were stitched with hardware-aware encoding and probed for target resolution, duration and audio stream.

## Final response to the user

Keep it short:
- Path to `<out>/delivered/video.mp4` (plus resolution, duration and file size).
- Which clips were selected (including how A-roll and B-roll were split and ordered) and how the reference or music beats shaped the edit.
- Music track and licence credit (if used).
- 2 to 4 concrete suggestions for improving the video in a quick follow-up pass (for example: tighter opening hook, different transition pacing, saving the style as a reusable template or generating A/B hook variants).
