"""Speak a film's lines with Chatterbox Turbo, pick the best take of each and time every word.

Usage: voice.py <film.json> <out-dir> [--takes N]

film.json holds the voice choice and one line per scene (see references/sound.md). For each
line the model reads several takes with different seeds. Whisper transcribes every take; a
take that drops, adds or garbles a word is thrown away, and of the rest the one Whisper heard
most clearly with the most even pace wins. The winner is trimmed to its words, cleaned and set
to -16 LUFS, then written as <out-dir>/line-<id>.wav. <out-dir>/voice.json records each
line's length and the start and end of every spoken word, which the picture and the music
both follow.

Runs on the CPU. Everything stays on this machine once the model files are downloaded.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

import numpy as np
import soundfile as sf

TURBO_REPO = "ResembleAI/chatterbox-turbo"
TURBO_FILES = ["ve.safetensors", "t3_turbo_v1.safetensors", "s3gen_meanflow.safetensors", "conds.pt", "*.json", "merges.txt", "*.yaml"]
WHISPER = "small.en"
DEFAULT_TAKES = 3
LINE_LUFS = -16.0
RATE = 48000
# Sounds Turbo performs when they are written into a line. Whisper never transcribes them.
TAGS = ("laugh", "chuckle", "sigh", "gasp", "breath", "clear throat", "sniff", "groan", "shush", "cough")
TAG_PATTERN = re.compile(r"\[(" + "|".join(TAGS) + r")\]", re.I)
# A pause longer than this inside a line sounds like the reader lost their place.
MAX_GAP = 0.75
HEAD_PAD = 0.06
TAIL_PAD = 0.22


def fail(message):
    print(f"voice: {message}", file=sys.stderr)
    sys.exit(2)


def spoken(text):
    return TAG_PATTERN.sub(" ", text)


def tokens(text):
    return [w for w in re.sub(r"[^a-z0-9' ]+", " ", spoken(text).lower().replace("-", " ")).split() if w]


def number_words(word):
    """Whisper writes "12" where the script says "twelve" and the other way round."""
    ones = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
    if word.isdigit() and int(word) < len(ones):
        return ones[int(word)]
    return word


def distance(a, b):
    """Word edit distance between the script and what Whisper heard."""
    a = [number_words(w) for w in a]
    b = [number_words(w) for w in b]
    rows = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, rows[0] = rows[0], i
        for j, y in enumerate(b, 1):
            prev, rows[j] = rows[j], min(rows[j] + 1, rows[j - 1] + 1, prev + (x != y))
    return rows[-1]


def check_film(film):
    voice = film.get("voice") or {}
    lines = [s for s in film.get("scenes", []) if s.get("line")]
    if not lines:
        fail("film.json has no scenes with a line. Give each spoken scene an id and a line.")
    ids = [s.get("id") for s in lines]
    if any(not isinstance(i, str) or not re.fullmatch(r"[a-z][a-z0-9-]*", i) for i in ids) or len(set(ids)) != len(ids):
        fail("every spoken scene needs its own id in lower case, such as hook, proof or offer.")
    for s in lines:
        if len(tokens(s["line"])) == 0:
            fail(f"the line for {s['id']} has no words.")
    return voice, lines


def load_model():
    from huggingface_hub import snapshot_download
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    import torch

    torch.set_num_threads(max(1, os.cpu_count() or 1))
    path = snapshot_download(repo_id=TURBO_REPO, allow_patterns=TURBO_FILES)
    return ChatterboxTurboTTS.from_local(path, "cpu")


def load_whisper():
    from faster_whisper import WhisperModel

    return WhisperModel(WHISPER, device="cpu", compute_type="int8")


def transcribe(whisper, path, script):
    segments, _ = whisper.transcribe(str(path), language="en", word_timestamps=True, beam_size=5,
                                     initial_prompt=spoken(script), vad_filter=False)
    words, logprobs = [], []
    for seg in segments:
        logprobs.append(seg.avg_logprob)
        for w in seg.words or []:
            text = re.sub(r"[^A-Za-z0-9'$%.,-]", "", w.word.strip())
            if text:
                words.append({"w": text, "start": float(w.start), "end": float(w.end), "p": float(w.probability)})
    return words, (float(np.mean(logprobs)) if logprobs else -9.0)


def judge(words, logprob, script):
    """Lower is better. A take with a wrong word is never chosen while another take is right."""
    heard = tokens(" ".join(w["w"] for w in words))
    wrong = distance(tokens(script), heard)
    gaps = [b["start"] - a["end"] for a, b in zip(words, words[1:])]
    long_gap = max(gaps, default=0.0)
    span = (words[-1]["end"] - words[0]["start"]) if words else 0.0
    rate = len(words) / span if span > 0 else 0.0
    # People reading an advert speak about 2.4 to 3.4 words a second.
    off_pace = max(0.0, 2.2 - rate) + max(0.0, rate - 3.6)
    unsure = 1.0 - (float(np.mean([w["p"] for w in words])) if words else 0.0)
    return wrong * 100 + (20 if long_gap > MAX_GAP else 0) + off_pace * 4 + unsure * 10 - logprob


def clean(src, dst, start, end):
    """Cut to the words, take out rumble, even out the level a little and set -16 LUFS."""
    chain = (f"atrim=start={max(0.0, start):.3f}:end={end:.3f},asetpts=PTS-STARTPTS,"
             "highpass=f=75,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=2,"
             f"loudnorm=I={LINE_LUFS}:TP=-2:LRA=7,aresample={RATE},"
             "afade=t=in:d=0.015,areverse,afade=t=in:d=0.04,areverse")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-af", chain, "-ac", "1", "-c:a", "pcm_s16le", str(dst)], check=True)


def speak_line(model, whisper, scene, voice, takes, tmp):
    import torch
    import torchaudio as ta

    text = scene["line"]
    ref = voice.get("ref")
    temperature = float(scene.get("temperature", voice.get("temperature", 0.8)))
    best = None
    for take in range(takes):
        torch.manual_seed(1000 * (take + 1) + int(voice.get("seed", 7)))
        wav = model.generate(text, audio_prompt_path=ref, temperature=temperature, top_p=0.95, repetition_penalty=1.2)
        raw = Path(tmp) / f"{scene['id']}-{take}.wav"
        ta.save(str(raw), wav, model.sr)
        words, logprob = transcribe(whisper, raw, text)
        score = judge(words, logprob, text)
        print(f"voice: {scene['id']} take {take + 1}: {' '.join(w['w'] for w in words)!r} score {score:.1f}", file=sys.stderr)
        if words and (best is None or score < best[0]):
            best = (score, raw, words)
    if best is None:
        fail(f"no take of {scene['id']} had any words Whisper could hear. Rewrite the line in plainer words.")
    score, raw, words = best
    if score >= 100:
        print(f"voice: warning: every take of {scene['id']} misread a word; the closest is kept. Rewrite the line so it is easier to say.", file=sys.stderr)
    return raw, words


def main():
    args = sys.argv[1:]
    takes = DEFAULT_TAKES
    if "--takes" in args:
        i = args.index("--takes")
        takes = max(1, int(args[i + 1]))
        del args[i:i + 2]
    if len(args) != 2:
        fail("usage: voice.py <film.json> <out-dir> [--takes N]")
    film_path, out = Path(args[0]), Path(args[1])
    if not shutil.which("ffmpeg"):
        fail("ffmpeg is missing. Install ffmpeg and run again.")
    film = json.loads(film_path.read_text())
    voice, lines = check_film(film)
    if voice.get("ref") and not Path(voice["ref"]).is_file():
        fail(f"the reference voice {voice['ref']} does not exist.")
    out.mkdir(parents=True, exist_ok=True)

    print("voice: loading Chatterbox Turbo and Whisper", file=sys.stderr)
    model, whisper = load_model(), load_whisper()
    result = {"voice": {k: voice.get(k) for k in ("name", "ref", "temperature")}, "lines": {}}
    with tempfile.TemporaryDirectory() as tmp:
        for scene in lines:
            raw, words = speak_line(model, whisper, scene, voice, takes, tmp)
            start = words[0]["start"] - HEAD_PAD
            end = words[-1]["end"] + TAIL_PAD
            dst = out / f"line-{scene['id']}.wav"
            clean(raw, dst, start, end)
            length = sf.info(str(dst)).duration
            shift = max(0.0, start)
            result["lines"][scene["id"]] = {
                "text": spoken(scene["line"]).strip(),
                "file": dst.name,
                "seconds": round(length, 3),
                "words": [{"w": w["w"], "start": round(w["start"] - shift, 3), "end": round(w["end"] - shift, 3)} for w in words],
            }
    (out / "voice.json").write_text(json.dumps(result, indent=2) + "\n")
    total = sum(line["seconds"] for line in result["lines"].values())
    print(f"voice: {len(lines)} lines, {total:.1f} s of speech -> {out}/voice.json")


if __name__ == "__main__":
    main()
