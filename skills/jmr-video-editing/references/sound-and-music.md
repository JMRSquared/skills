# Sound design and music beat alignment

## Music sourcing and beat sync

1. Priority order for music:
   - A music file the user supplied directly.
   - A track from the user's local music folder (`"$HF_HELPER" music`).
   - A licence-safe track searched via Openverse (`"$HF_HELPER" music search "<mood words>"`). Always record the track title, creator and licence in `<out>/CREDITS.md`.
   - If the user asked for no music, skip the music bed and drive cuts from speech rhythm.

2. Beat, bass-drop and drum-roll detection:
   ```bash
   node <skill-dir>/scripts/cli.mjs beats "<music-path>" --out <out>/sounds
   ```
   Use `<out>/sounds/beats.json`:
   - Align major cuts and scene drops to `drumHits` (30 to 180 Hz bass/kick attacks) and `downbeats` using exact cumulative frame counts so sync never drifts across 25+ cuts.
   - Trigger rapid multi-shot flash montages or stepped punch-in zooms (`1.14x -> 1.28x -> 1.42x`) on every tap inside `drumRolls` (rapid 3+ hit clusters spaced 0.25 to 0.55 s apart).
   - Trigger hero reveals or key text callouts on `strongPeaks`.
   - Start music slightly before or right on frame 1 and fade out cleanly over the final 0.6 to 1.5 seconds.

## Curated sound effects

Never let an agent invent random synthesized audio on the fly without curation. Use a dedicated open-source sound library and restrict each project to a small curated palette of 8 to 15 clean sounds in `<out>/sounds/`:

- Earshot (`https://github.com/Leonxlnx/earshot`, MIT): CPU-only code-rendered sound effects designed for coding agents.
- Local SFX generator in the sibling `jmr-generate-video` skill (`<skill-dir>/../jmr-generate-video/scripts/make-sfx.py` and `references/sound-effects.md`).

Sound effect rules:
- Every sound effect must match a visible event on screen (a transition whoosh, a UI click, a kinetic text pop, a beat impact).
- Keep density disciplined: no more than about 8 sound effects per 30 seconds.
- Keep volume restrained so effects reinforce motion without fatiguing the viewer.

## Audio mixing levels

- Voice (A-roll speech): target around `-14 LUFS` to `-16 LUFS`, peaks below `-1 dBTP`.
- Music under speech: duck to `-22 dB` to `-26 dB` below voice (or apply `sidechaincompress` in FFmpeg so music dips cleanly whenever speech is active and swells slightly in B-roll gaps). Voice must always win.
- Music without speech (B-roll / montage edit): target `-14 LUFS` integrated loudness.
- Sound effects: `-14 dB` to `-20 dB` relative to full scale, sitting cleanly under speech.
