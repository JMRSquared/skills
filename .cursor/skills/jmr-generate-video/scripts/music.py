"""Read downloaded music tracks the way a music editor does, then rank them for one film.

Usage:
  music.py analyse <track>...            print each track's beats, bars, key, energy and ending as JSON
  music.py rank <film.json> <voice.json> <candidates-dir>
                                         analyse every track in the folder, score how well it fits the
                                         film and write <candidates-dir>/ranked.json, best first

A track fits when its beat is steady, its tempo suits the film's mood, it has enough energy at the
start, it ends with a real ending and not a fade, and its licence asks the least of the user.
"""

import json
import sys
from pathlib import Path

import numpy as np

SR = 22050
HOP = 512
# Fewest licence conditions first. Openverse names them this way.
LICENCES = ["cc0", "pdm", "by", "by-sa"]
MOOD_TEMPO = {
    "calm": (70, 100),
    "warm": (80, 110),
    "bright": (100, 128),
    "upbeat": (110, 135),
    "driving": (120, 150),
}


def fail(message):
    print(f"music: {message}", file=sys.stderr)
    sys.exit(2)


def load(path):
    import librosa

    y, _ = librosa.load(str(path), sr=SR, mono=True)
    if len(y) < SR * 10:
        raise ValueError("shorter than 10 s")
    return y


def downbeat_phase(y, beats):
    """The bar starts where the kick and the bass land hardest: the low band's onsets."""
    import librosa

    low = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP, fmax=200, n_mels=12)
    frames = librosa.time_to_frames(beats, sr=SR, hop_length=HOP)
    frames = frames[frames < len(low)]
    strength = [low[frames[p::4]].mean() if len(frames[p::4]) else 0 for p in range(4)]
    return int(np.argmax(strength))


def key_of(chroma):
    """Krumhansl key profiles against the track's average pitch classes."""
    major = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
    minor = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    mean = chroma.mean(axis=1)
    best = max(((np.corrcoef(np.roll(profile, k), mean)[0, 1], names[k], mode)
                for k in range(12) for profile, mode in ((major, "major"), (minor, "minor"))))
    return best[1], best[2]


def analyse(path):
    import librosa

    y = load(path)
    seconds = len(y) / SR
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=SR, hop_length=HOP, trim=False)
    beats = librosa.frames_to_time(beat_frames, sr=SR, hop_length=HOP)
    if len(beats) < 16:
        raise ValueError("no steady beat")
    gaps = np.diff(beats)
    beat = float(np.median(gaps))
    steadiness = float(1 - min(1, np.std(gaps) / beat * 4))
    phase = downbeat_phase(y, beats)
    downbeats = beats[phase::4]

    rms = librosa.feature.rms(y=y, hop_length=HOP)[0]
    rms_db = 20 * np.log10(np.maximum(rms, 1e-6))
    times = librosa.frames_to_time(np.arange(len(rms)), sr=SR, hop_length=HOP)
    chroma = librosa.feature.chroma_cqt(y=y, sr=SR, hop_length=HOP)

    bars = []
    for i, start in enumerate(downbeats):
        end = downbeats[i + 1] if i + 1 < len(downbeats) else min(seconds, start + beat * 4)
        mask = (times >= start) & (times < end)
        if not mask.any():
            continue
        bars.append({
            "t": round(float(start), 3),
            "db": round(float(rms_db[mask].mean()), 2),
            "chroma": [round(float(c), 3) for c in chroma[:, mask].mean(axis=1)],
        })

    peak_db = float(np.percentile(rms_db, 95))
    sounding = np.where(rms_db > peak_db - 40)[0]
    sound_end = float(times[sounding[-1]]) if len(sounding) else seconds
    # A real ending holds its last chord and stops; a fade slides down over many seconds.
    tail = rms_db[(times > sound_end - 8) & (times <= sound_end)]
    slope = float(np.polyfit(np.arange(len(tail)), tail, 1)[0] * (SR / HOP)) if len(tail) > 4 else 0.0
    fades = slope < -2.5
    loud_bars = [b for b in bars if b["db"] > peak_db - 9]
    first_loud = loud_bars[0]["t"] if loud_bars else 0.0
    key, mode = key_of(chroma)
    return {
        "file": str(path),
        "seconds": round(seconds, 2),
        "soundEnd": round(sound_end, 2),
        "bpm": round(60 / beat, 1),
        "beat": round(beat, 4),
        "steadiness": round(steadiness, 3),
        "beats": [round(float(b), 3) for b in beats],
        "bars": bars,
        "key": key,
        "mode": mode,
        "peakDb": round(peak_db, 2),
        "firstLoudBar": first_loud,
        "endingFades": bool(fades),
        "endingSlopeDbPerS": round(slope, 2),
    }


def tempo_fit(bpm, want):
    low, high = want
    # Half or double time reads as the same feel.
    best = min(abs(b - (low + high) / 2) for b in (bpm, bpm * 2, bpm / 2))
    candidates = [b for b in (bpm, bpm * 2, bpm / 2) if low <= b <= high]
    return 0.0 if candidates else min(1.0, best / 40)


def rank(film_path, voice_path, folder):
    film = json.loads(Path(film_path).read_text())
    voice = json.loads(Path(voice_path).read_text()) if voice_path and Path(voice_path).is_file() else {"lines": {}}
    music = film.get("music") or {}
    want = MOOD_TEMPO.get(music.get("mood", "upbeat"), MOOD_TEMPO["upbeat"])
    if "bpm" in music:
        want = tuple(music["bpm"])
    speech = sum(line["seconds"] for line in voice["lines"].values())
    meta = {}
    meta_path = Path(folder) / "candidates.json"
    if meta_path.is_file():
        meta = {Path(c["file"]).name: c for c in json.loads(meta_path.read_text())}

    ranked = []
    for track in sorted(Path(folder).iterdir()):
        if track.suffix.lower() not in (".mp3", ".wav", ".flac", ".ogg", ".m4a"):
            continue
        try:
            a = analyse(track)
        except Exception as error:  # a broken download must not stop the others
            print(f"music: skipped {track.name}: {error}", file=sys.stderr)
            continue
        info = meta.get(track.name, {})
        licence = info.get("license", "by")
        notes = []
        cost = 0.0
        cost += tempo_fit(a["bpm"], want) * 30
        cost += (1 - a["steadiness"]) * 25
        if a["endingFades"]:
            cost += 12
            notes.append("ends on a fade")
        if a["firstLoudBar"] > 12:
            cost += 6
            notes.append(f"quiet for {a['firstLoudBar']:.0f} s at the start")
        if a["soundEnd"] < speech + 10:
            cost += 15
            notes.append("barely longer than the speech")
        cost += LICENCES.index(licence) * 3 if licence in LICENCES else 20
        a["fit"] = round(100 - cost, 1)
        a["notes"] = notes
        a["licence"] = licence
        a.update({k: info[k] for k in ("title", "creator", "page", "url") if k in info})
        ranked.append(a)
    ranked.sort(key=lambda a: -a["fit"])
    out = Path(folder) / "ranked.json"
    out.write_text(json.dumps(ranked, indent=1) + "\n")
    for a in ranked:
        print(f"{a['fit']:5.1f}  {a['bpm']:5.1f} bpm  {a['key']} {a['mode']:<5}  {a['licence']:<5}  "
              f"{Path(a['file']).name}  {a.get('title', '')}  {'; '.join(a['notes'])}")
    if not ranked:
        fail("no track in the folder could be read. Search again with other words.")
    print(f"music: ranked {len(ranked)} tracks -> {out}", file=sys.stderr)


def main():
    args = sys.argv[1:]
    if args[:1] == ["analyse"] and len(args) > 1:
        print(json.dumps([analyse(Path(p)) for p in args[1:]], indent=1))
    elif args[:1] == ["rank"] and len(args) == 4:
        rank(args[1], args[2], args[3])
    else:
        fail("usage: music.py analyse <track>... | music.py rank <film.json> <voice.json> <candidates-dir>")


if __name__ == "__main__":
    main()
