"""Lay the voice on the music's beats, edit the track to the film's length and time the picture.

Usage: sync.py <out-dir>

Reads <out>/film.json, <out>/composition/assets/voice/voice.json and the music track that
film.json names. Writes:

  <out>/composition/assets/audio/mix.wav   voice, edited music and paper sounds, -14 LUFS
  <out>/composition/assets/timing.js       window.TIMING: beats, scenes and every spoken word
  <out>/timing.json                        the same, plus the music edit, for the report

It also sets data-start and data-duration on the root, on each <section> whose id names a scene
and on the mix <audio>, so the composition always matches the sound.

How the edit works:
- The film opens on a bar where the track is already playing at full strength, so the first
  second has music under the hook.
- Each line starts on a beat, on the bar line when one is close, after a short breath.
- The track's own ending is moved to the end of the film. The cut is made on a bar line in a
  place where the two bars sound alike, with a 30 ms crossfade, so it cannot be heard.
- The music dips under every line and comes back up between them and after the last one.
"""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))
import music  # noqa: E402

RATE = 48000
# One frame at 24 fps: every time lands on a frame.
DRAWING = 1 / 24
MUSIC_LUFS = -20.0
VOICE_LUFS = -16.0
RIDE_WINDOW = 1.0
RIDE_RANGE_DB = 9.0
TARGET_LUFS = -14.0
LIMIT = 0.84
DUCK_DB = 8.0
DUCK_DOWN = 0.12
DUCK_UP = 0.35
CROSSFADE = 0.03
MIN_END_HOLD = 2.0
MAX_END_HOLD = 5.0
LONGEST_FILM = 60.0


def fail(message):
    print(f"sync: {message}", file=sys.stderr)
    sys.exit(2)


def snap(t):
    return round(round(t / DRAWING) * DRAWING, 4)


def next_beat(beats, at, bars, beat):
    """The first beat at or after `at`, or the bar line if one comes within a beat of it."""
    later = beats[beats >= at - 1e-3]
    if not len(later):
        return at
    first = float(later[0])
    lines = bars[(bars >= at - 1e-3) & (bars <= first + beat * 1.01)]
    return float(lines[0]) if len(lines) else first


def place(film, voice, beats, bars, beat):
    lead = float(film.get("lead", 0.3))
    gap = float(film.get("gap", 0.3))
    cursor, scenes = lead, []
    for i, scene in enumerate(film["scenes"]):
        sid = scene["id"]
        if sid in voice["lines"]:
            line = voice["lines"][sid]
            start = lead if i == 0 and lead < beat else next_beat(beats, cursor, bars, beat)
            end = start + line["seconds"]
            scenes.append({"id": sid, "say": start, "sayEnd": end, "line": line})
            # "after" leaves the picture playing for some beats once the line is said.
            cursor = end + gap + float(scene.get("after", 0)) * beat
        else:
            count = int(scene.get("beats", 4))
            start = next_beat(beats, cursor, bars, beat)
            end = start + count * beat
            scenes.append({"id": sid, "say": start, "sayEnd": end, "line": None})
            cursor = end
    for i, s in enumerate(scenes):
        # The new picture lands two frames before the voice, the way a cut leads the sound.
        s["start"] = 0.0 if i == 0 else snap(max(scenes[i - 1]["sayEnd"], s["say"] - 2 * DRAWING))
    return scenes, scenes[-1]["sayEnd"]


def cosine(a, b):
    a, b = np.asarray(a), np.asarray(b)
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))


def plan_edit(track, offset, speech_end, end_hold):
    """Choose where to jump to the track's ending so the film lasts speech + about end_hold."""
    bars = track["bars"]
    times = np.array([b["t"] for b in bars])
    sound_end = track["soundEnd"]
    best = None
    natural = sound_end - offset + 0.3
    if speech_end + MIN_END_HOLD <= natural <= speech_end + MAX_END_HOLD:
        best = (-1.0, {"join": None, "length": natural})
    elif natural > speech_end + MIN_END_HOLD:
        for head_bar in bars:
            join = head_bar["t"] - offset
            if join < 2 * track["beat"] * 4 or join > speech_end + 0.5:
                continue
            for tail_bar in bars:
                if tail_bar["t"] <= head_bar["t"]:
                    continue
                length = join + (sound_end - tail_bar["t"]) + 0.3
                if not speech_end + MIN_END_HOLD <= length <= speech_end + MAX_END_HOLD:
                    continue
                likeness = cosine(head_bar["chroma"], tail_bar["chroma"])
                level = abs(head_bar["db"] - tail_bar["db"]) / 6
                cost = (1 - likeness) * 4 + level + abs(length - speech_end - end_hold) * 0.3
                if best is None or cost < best[0]:
                    best = (cost, {"join": join, "from": tail_bar["t"], "length": length, "likeness": round(likeness, 3)})
    if best is None:
        downbeats = times - offset
        later = downbeats[downbeats >= speech_end + end_hold - 0.25]
        length = float(later[0]) if len(later) else speech_end + end_hold
        return {"join": None, "length": length, "fadeOut": 1.4}
    return best[1]


def film_beats(track, offset, edit, length):
    beats = np.array(track["beats"])
    downs = np.array([b["t"] for b in track["bars"]])
    if edit.get("join") is None:
        fb, fd = beats - offset, downs - offset
    else:
        cut = edit["join"] + offset
        shift = edit["join"] - edit["from"]
        fb = np.concatenate([beats[beats < cut] - offset, beats[beats >= edit["from"]] + shift])
        fd = np.concatenate([downs[downs < cut] - offset, downs[downs >= edit["from"]] + shift])
    keep = lambda a: a[(a >= -1e-3) & (a <= length + 1e-3)]
    return keep(fb), keep(fd)


def decode(path):
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "track.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(path), "-ac", "2", "-ar", str(RATE), "-c:a", "pcm_f32le", str(wav)], check=True)
        audio, _ = sf.read(str(wav), dtype="float32", always_2d=True)
    return audio


def loudness(audio):
    import pyloudnorm

    return pyloudnorm.Meter(RATE).integrated_loudness(audio)


def music_bed(path, offset, edit, length):
    audio = decode(path)
    n = int(length * RATE)
    s = lambda t: int(round(t * RATE))
    if edit.get("join") is None:
        bed = audio[s(offset):s(offset) + n]
    else:
        fade = s(CROSSFADE)
        head = audio[s(offset):s(offset + edit["join"]) + fade // 2]
        tail = audio[s(edit["from"]) - fade // 2:]
        ramp = np.sin(np.linspace(0, np.pi / 2, fade))[:, None]
        joint = head[-fade:] * ramp[::-1] + tail[:fade] * ramp
        bed = np.concatenate([head[:-fade], joint, tail[fade:]])[:n]
    if len(bed) < n:
        bed = np.concatenate([bed, np.zeros((n - len(bed), 2), dtype=bed.dtype)])
    if edit.get("fadeOut"):
        k = s(edit["fadeOut"])
        bed[-k:] *= np.linspace(1, 0, k)[:, None] ** 2
    return bed


def smooth(x, seconds):
    k = max(1, int(seconds * RATE))
    c = np.cumsum(np.concatenate([[0.0], x]))
    half = k // 2
    idx = np.arange(len(x))
    lo = np.clip(idx - half, 0, len(x))
    hi = np.clip(idx + half + 1, 0, len(x))
    return (c[hi] - c[lo]) / (hi - lo)


def ride(bed, hold_from):
    """Even out the track's own swings (a quiet intro cut onto a loud ending) so the bed sits at one level.
    After the last line the gain is held, so the track's real ending keeps its shape."""
    power = smooth(bed.mean(axis=1).astype(np.float64) ** 2, RIDE_WINDOW)
    level = 10 * np.log10(power + 1e-10)
    sounding = level > level.max() - 30
    if not sounding.any():
        return bed
    target = np.median(level[sounding])
    gain_db = np.clip(target - level, -RIDE_RANGE_DB, RIDE_RANGE_DB)
    gain_db[~sounding] = 0
    gain_db = smooth(gain_db, RIDE_WINDOW / 2)
    h = min(int(hold_from * RATE), len(gain_db) - 1)
    gain_db[h:] = gain_db[h]
    return bed * (10 ** (gain_db / 20))[:, None].astype(bed.dtype)


def duck_curve(scenes, length, depth):
    t = np.arange(int(length * RATE)) / RATE
    gain_db = np.zeros_like(t)
    for s in scenes:
        if not s["line"]:
            continue
        a, b = s["say"], s["sayEnd"]
        down = np.clip((t - (a - DUCK_DOWN)) / DUCK_DOWN, 0, 1)
        up = np.clip(1 - (t - b) / DUCK_UP, 0, 1)
        gain_db = np.minimum(gain_db, -depth * np.minimum(down, up))
    return (10 ** (gain_db / 20))[:, None]


def paper_slide(rng, seconds=0.3):
    """Filtered noise that swells and stops: a sheet of paper sliding over another."""
    t = np.arange(int(seconds * RATE)) / RATE
    size = 2 * len(t)
    spectrum = np.fft.rfft(rng.uniform(-1, 1, len(t)), size)
    freqs = np.fft.rfftfreq(size, 1 / RATE)
    spectrum[freqs < 1400] *= (freqs[freqs < 1400] / 1400) ** 4
    spectrum[freqs > 7000] *= (7000 / freqs[freqs > 7000]) ** 4
    swish = np.fft.irfft(spectrum, size)[: len(t)]
    swish /= np.abs(swish).max() + 1e-9
    rise = np.clip(t / (seconds * 0.85), 0, 1) ** 1.8
    fall = np.clip((seconds - t) / (seconds * 0.15), 0, 1)
    return swish * rise * fall * 0.15


def foley(scenes, length):
    """A soft paper slide under each change of scene, ending as the sheet covers the frame."""
    out = np.zeros((int(length * RATE), 2))
    rng = np.random.default_rng(5)
    for s in scenes[1:]:
        hit = paper_slide(rng)
        end = min(len(out), int(s["start"] * RATE))
        start = max(0, end - len(hit))
        out[start:end] += hit[len(hit) - (end - start):, None]
    return out


def patch(index, scenes, length):
    html = index.read_text()
    def set_times(html, element_id, start, duration):
        pattern = re.compile(r'(<[a-z]+\b[^>]*\bid="' + re.escape(element_id) + r'"[^>]*>)')
        def fix(match):
            tag = re.sub(r'data-start="[^"]*"', f'data-start="{start:g}"', match.group(1))
            return re.sub(r'data-duration="[^"]*"', f'data-duration="{duration:g}"', tag)
        return pattern.sub(fix, html, count=1)
    html = set_times(html, "root", 0, round(length, 4))
    html = set_times(html, "mix", 0, round(length, 4))
    for i, s in enumerate(scenes):
        end = scenes[i + 1]["start"] if i + 1 < len(scenes) else length
        html = set_times(html, s["id"], s["start"], round(end - s["start"], 4))
        html = set_rate(html, index.parent, s["id"], end - s["start"])
    index.write_text(html)


# A generated shot lasts about 5 s. A longer scene plays it slower, down to half speed.
SLOWEST = 0.5


def set_rate(html, root, element_id, duration):
    pattern = re.compile(r'(<video\b[^>]*\bid="' + re.escape(element_id) + r'"[^>]*>)')
    match = pattern.search(html)
    if not match:
        return html
    src = re.search(r'\bsrc="([^"]+)"', match.group(1))
    clip = root / src.group(1) if src else None
    if not clip or not clip.is_file():
        return html
    seconds = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(clip)], capture_output=True, text=True).stdout or 0)
    if seconds <= 0:
        return html
    rate = min(1.0, (seconds - 0.05) / duration)
    if rate < SLOWEST:
        print(f"sync: scene {element_id} lasts {duration:.1f} s but its shot only {seconds:.1f} s. Split the line over two scenes.", file=sys.stderr)
        rate = SLOWEST
    tag = re.sub(r'\s*data-playback-rate="[^"]*"', "", match.group(1))
    tag = tag.replace("<video", f'<video data-playback-rate="{rate:.3f}"', 1)
    return html[: match.start()] + tag + html[match.end():]


def main():
    if len(sys.argv) != 2:
        fail("usage: sync.py <out-dir>")
    out = Path(sys.argv[1])
    film = json.loads((out / "film.json").read_text())
    voice_path = out / "composition/assets/voice/voice.json"
    if not voice_path.is_file():
        fail(f"{voice_path} is missing. Run speak first.")
    voice = json.loads(voice_path.read_text())
    track_path = Path((film.get("music") or {}).get("track", ""))
    if not track_path.is_absolute():
        track_path = out / track_path
    if not track_path.is_file():
        fail("film.json has no music.track, or the file is missing. Run music find, listen to the ranking and set music.track.")

    track = music.analyse(track_path)
    beat = track["beat"]
    start_at = (film.get("music") or {}).get("start", "loud")
    offset = 0.0 if start_at == "intro" else float(start_at) if isinstance(start_at, (int, float)) else track["firstLoudBar"]
    end_hold = float(film.get("endHold", 2.6))

    beats = np.array(track["beats"]) - offset
    bars = np.array([b["t"] for b in track["bars"]]) - offset
    edit = {"join": None, "length": 0}
    for _ in range(3):
        scenes, speech_end = place(film, voice, beats, bars, beat)
        new_edit = plan_edit(track, offset, speech_end, end_hold)
        if new_edit == edit:
            break
        edit = new_edit
        beats, bars = film_beats(track, offset, edit, edit["length"] + 5)
    length = round(round(edit["length"] / DRAWING) * DRAWING, 4)
    if length > LONGEST_FILM:
        fail(f"the film would last {length:.1f} s. Cut words from the lines; 60 s is the most.")
    beats, bars = film_beats(track, offset, edit, length)

    voice_dir = voice_path.parent
    bed = ride(music_bed(track_path, offset, edit, length), max([s["sayEnd"] for s in scenes if s["line"]] or [0]))
    bed = bed * 10 ** ((MUSIC_LUFS - loudness(bed)) / 20) * duck_curve(scenes, length, float((film.get("music") or {}).get("duck", DUCK_DB)))
    speech = np.zeros_like(bed)
    for s in scenes:
        if s["line"]:
            clip, rate = sf.read(str(voice_dir / s["line"]["file"]), dtype="float32", always_2d=True)
            if rate != RATE:
                fail(f"{s['line']['file']} is {rate} Hz. Run speak again.")
            at = int(s["say"] * RATE)
            piece = clip[: len(speech) - at].mean(axis=1)
            if len(piece) > RATE // 2:
                piece = piece * 10 ** ((VOICE_LUFS - loudness(piece)) / 20)
            speech[at:at + len(piece)] += piece[:, None]
    mix = bed + speech + (foley(scenes, length) if film.get("foley", False) else 0)
    mix *= 10 ** ((TARGET_LUFS - loudness(mix)) / 20)
    mix = np.tanh(mix / LIMIT) * LIMIT

    audio_dir = out / "composition/assets/audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    sf.write(str(audio_dir / "mix.wav"), mix.astype(np.float32), RATE, subtype="PCM_16")

    timing = {
        "duration": length,
        "fps": 24,
        "bpm": track["bpm"],
        "beat": beat,
        "beats": [snap(b) for b in beats],
        "bars": [snap(b) for b in bars],
        "scenes": {},
    }
    for i, s in enumerate(scenes):
        end = scenes[i + 1]["start"] if i + 1 < len(scenes) else length
        entry = {"start": s["start"], "end": round(end, 4), "say": snap(s["say"]), "sayEnd": snap(s["sayEnd"])}
        if s["line"]:
            entry["text"] = s["line"]["text"]
            entry["words"] = [{"w": w["w"], "at": snap(s["say"] + w["start"]), "end": snap(s["say"] + w["end"])} for w in s["line"]["words"]]
        timing["scenes"][s["id"]] = entry
    assets = out / "composition/assets"
    (assets / "timing.js").write_text("// Written by sync. Do not edit: run sync again.\nwindow.TIMING = " + json.dumps(timing) + ";\n")
    report = dict(timing, music={"file": str(track_path), "offset": round(offset, 3), "edit": edit, "key": f"{track['key']} {track['mode']}"})
    (out / "timing.json").write_text(json.dumps(report, indent=1) + "\n")
    index = out / "composition/index.html"
    if index.is_file():
        patch(index, scenes, length)

    joined = "no edit" if edit.get("join") is None else f"cut at {edit['join']:.2f} s to the track's ending (bars {edit['likeness']:.0%} alike)"
    if edit.get("fadeOut"):
        joined = "no ending fitted, so the music fades out"
    print(f"sync: {length:.2f} s film at {track['bpm']:.0f} bpm, {len([s for s in scenes if s['line']])} lines, {joined}")
    for s in scenes:
        print(f"  {s['id']:<10} picture {s['start']:6.2f}  voice {s['say']:6.2f} to {s['sayEnd']:6.2f}")


if __name__ == "__main__":
    main()
