# The sound: a real voice, real music and the picture timed to both

The sound is made before the moving shots are cut. `speak` records the voice, `music find` or `music get` brings the music and `sync` fits them together and times the composition. Every choice below depends on the film: the brand, the audience, the idea and the script.

## film.json

`film.json` holds the whole film: the look, the voice, the music and one scene per shot. Scene ids match the `<video>` ids in the composition. [cinema.md](cinema.md) covers `still` and `motion`.

```json
{
  "format": "story",
  "look": "Photorealistic commercial photograph, 35mm film, shallow depth of field, warm grade.",
  "motionLook": "Cinematic, smooth and slow camera, natural physics.",
  "voice": { "name": "Phil Chenevert, warm American man", "ref": "narrator:chenevert", "temperature": 0.7 },
  "music": { "mood": "warm cinematic", "track": "music/snowfall.mp3" },
  "scenes": [
    { "id": "open", "beats": 4, "still": { "prompt": "..." }, "motion": "..." },
    { "id": "hook", "line": "Every night, the remote goes missing.", "after": 1, "still": { "prompt": "..." }, "motion": "..." },
    { "id": "end",  "line": "The duo stand. One fifty rand, at shop dot j m r squared dot com.", "still": { "prompt": "...", "refs": ["context/stand.png"] }, "motion": "..." }
  ],
  "lead": 0.4,
  "gap": 0.35,
  "endHold": 3
}
```

- **scenes:** one per shot, in order. A scene with `line` is spoken. A scene with `beats` plays that many beats with no voice. `after` lets a spoken scene's picture play on for that many beats once the line is said.
- **lead:** seconds of music before the first picture's voice or beat.
- **gap:** the breath after each line. `sync` then waits for the next beat, so the real gap is longer.
- **endHold:** seconds the last shot holds after the last word while the music ends. Between 2 and 5.

## The voice

### Choose it for the film

The voice copies a real person reading a public-domain book for LibriVox, so it breathes and lands words the way a person does. A synthetic reference voice made the old films sound synthetic. List the voices with `"$SCRIPT" voices`:

| `ref` | Voice | Good for |
|---|---|---|
| `narrator:chenevert` | man, American, warm and friendly | home, food, gifts, family products |
| `narrator:marksmith` | man, American, deep and steady | tools, cars, outdoor, trust |
| `narrator:reyto` | man, low-middle pitch, calm and measured | premium, craft, design |
| `narrator:wilson` | man, middle pitch, easy and conversational | apps, services, everyday things |
| `narrator:keeble` | man, English, clear and crisp | heritage, quality, explainers |
| `narrator:kara` | woman, American, low and warm | home, beauty, wellbeing |
| `narrator:cori` | woman, English, bright and precise | fashion, premium, launches |

Pick the voice the brand's customer would trust and say in SPEC.md why. Change it between films in a series. The accents are as the readers describe themselves where known; listen to the clip in `~/.cache/jmr-generate-video/narrators/` when it matters.

A path to a WAV clip clones that voice instead: 10 to 20 s of one person speaking clearly in a quiet room. Clone only the user's own voice or one they have the right to use, and only when they ask.

**A voice the owner already approved** comes as a folder with `voice.json`, `say.sh` and often `style.md` (Glen on Cars: `media/herdr/goc/voices/glen` on the shared drive). Read `style.md` before you write the lines. Make the clips with its own `say.sh "<line>" <out.wav>`, on the machine and voice software that made the approved takes, because another build gives a different voice from the same seed. Never run those clips through `loudnorm`, a compressor or a limiter: they sound like a blown speaker afterwards. Change their level with plain gain (`volume=`) only and check that the finished mix keeps a loudness range of at least 3 LU (`ffmpeg -i <mix> -af ebur128 -f null -`).

### Write it to be said

- 20 to 45 words in the whole film. The voice speaks in short lines with music and picture between them, the way a narrator does in a film trailer.
- One sentence per line, four to twelve words. Short words and contractions such as "it's" and "you'll".
- Write numbers and addresses the way they are said: "one fifty rand", "shop dot j m r squared dot com". On screen they appear the normal way; `data-word` links the two.
- Turbo performs sounds written in brackets: `[chuckle]`, `[sigh]`, `[breath]`. Use one in a film at most, where a person would.
- `temperature` sets how freely the line is read: 0.6 is careful, 0.7 is natural for a narrator, 0.9 is loose. A line can set its own.

### What speak does

`"$SCRIPT" speak <out>` reads every line three times (`JMR_VOICE_TAKES=5` for more). Whisper transcribes each take with word times. A take that drops, adds or swaps a word loses to any take that gets every word right; among the right ones, the clearest and most evenly paced wins. The winner is cut to its words, cleaned and saved as `composition/assets/voice/line-<id>.wav`. `voice.json` holds each line's length and every word's start and end. `speak` also writes `voiceover.txt` for the `words` check. It runs on this machine's CPU and takes a few minutes a line.

Read the take scores in the output. A warning that every take misread a word means the line is hard to say: rewrite it and run `speak` again.

## The music

### Get it

Choose music the way a film's music supervisor would: it sets the feeling before a word is said. A warm home product wants piano or strings that build; a tool wants a steady pulse; a launch wants a lift.

When the user names a song or gives a link, download it:

```bash
"$SCRIPT" music get <out> "artist - title"        # or a YouTube URL
```

The user may pick any song, but say once that a commercial song in an advert is often muted or blocked by Instagram, TikTok and YouTube, and a paid boost can be refused. Composers who publish cinematic music under CC BY, such as Scott Buckley (scottbuckley.com.au), are safe and sound like a film: search YouTube for their tracks and `music get` the link. Credit them in `share-copy.txt`.

Otherwise search the catalogues:

```bash
"$SCRIPT" music find <out> warm cinematic piano
```

Use two or three words: one mood and one genre or instrument. Good words are the ones the catalogues use: bright, bouncy, upbeat, funky, groovy, playful, warm, uplifting, acoustic, ukulele, piano, guitar, funk, jazz, pop, electronic, latin, marimba. Dark, ambient, tense and sad tracks are left out; a promo with a dark bed reads as a warning.

It searches three catalogues and downloads up to nine tracks into `<out>/music/`:

| Catalogue | Licence | What it is |
|---|---|---|
| Incompetech | CC BY 4.0 | Kevin MacLeod's library, professionally produced, each piece tagged with feel, tempo and instruments |
| ccMixter | CC BY | instrumentals by many musicians, ranked by listeners |
| Openverse | cc0, public domain, CC BY, CC BY-SA | Jamendo, Freesound and others |

Nothing marked NC (no commercial use) or ND (no edits) is ever taken: the film is an advert and the track is always edited.

### Choose it

`music.py` reads every download: tempo, how steady the beat is, bars, key, when it gets loud and whether it ends with a real ending or fades. It writes `<out>/music/ranked.json`, best fit first, with notes such as "ends on a fade". The mood sets the tempo it looks for:

| Mood | BPM |
|---|---|
| calm | 70 to 100 |
| warm | 80 to 110 |
| bright | 100 to 128 |
| upbeat (default) | 110 to 135 |
| driving | 120 to 150 |

Pick the top track unless its notes or title rule it out, set `music.track` in `film.json` and copy its `credit` into `<out>/share-copy.txt`. When the user hands over a track, put it in `<out>/music/`, set `music.track` to it and skip the search.

`music.start` is optional: `"loud"` (the default) starts on the first bar at full strength, `"intro"` plays the track's own intro and a number starts at that second.

## sync

`"$SCRIPT" sync <out>` does the work a music editor would:

- The first line starts at `lead`. Each later line starts on the first beat after the previous line and its breath, or on the bar line when one comes within a beat.
- Each new shot lands two frames before its line starts, so the cut leads the voice.
- The track's real ending is moved to the end of the film. `sync` compares bars near the end of the speech with bars before the track's ending. It cuts between the pair that share the most notes and level, with a 30 ms crossfade on the bar line. When no ending fits it fades the music out over 1.4 s and says so; pick another track if that happens.
- The music dips 8 dB under every line (`music.duck` changes it) and comes back up between lines and for the ending.
- The mix is set to -14 LUFS with peaks below -1.5 dBFS.

It prints the plan: the film's length, the tempo, where the edit is and when each picture and line starts. It writes `timing.js` for the composition, `timing.json` for the report and sets `data-start` and `data-duration` on the root, on each scene's `<video>` and on the mix `<audio>`. A shot longer than its clip gets a `data-playback-rate` below 1, down to half speed.

Run `sync` again after any change to the lines, the voice or the track. Then render again.

## Level

`finish` copies the sound into `master.mp4` without encoding it again; `video.mp4` encodes it once to AAC. `look` checks the final film: -15.5 to -12.5 LUFS and peaks at -1 dBFS or lower.

Nobody can hear the film until the user plays it. Say so in the report with what was checked: Whisper heard every word and the mix was measured.
