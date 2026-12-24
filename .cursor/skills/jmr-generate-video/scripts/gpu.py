"""Make the film's stills and moving shots on the Colab GPU (colab/server.py).

    gpu.py connect URL TOKEN     save the address and token the notebook printed, then check it answers
    gpu.py status                show the GPU and how many jobs are waiting
    gpu.py update                send colab/server.py to the running notebook, which restarts on the same address
    gpu.py shoot OUT [--redo] [--only ID,ID] [--stills]
                                 for every scene in OUT/film.json: make its still, then its moving shot
    gpu.py conform OUT           scale the shots to the film's frame in OUT/composition/assets/shots

A scene's picture comes from film.json:

    "still":  {"prompt": "..."}                        a new photograph from words (Qwen-Image)
              {"prompt": "...", "refs": ["context/x.png"]} the real product placed in a new scene (Qwen-Image-Edit)
              {"file": "context/photo.jpg"}            a real photo used as it is
    "motion": "slow push in, steam rises from the cup"  how the still comes to life (Wan 2.2)

film.json "look" is added to every still prompt so the shots share one light and grade.
Results land in OUT/shots/<id>.png and OUT/shots/<id>.mp4. A shot whose inputs did not change is
kept, so running shoot again only remakes what was edited. Standard library only.
"""

import hashlib
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

CONFIG = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "jmr-generate-video" / "gpu.json"

# Still size (multiple of 16) and Wan 2.2's size for each format (multiple of 32, about 720p).
SIZES = {
    "story": {"still": (1088, 1920), "video": (704, 1280)},
    "feed": {"still": (1088, 1360), "video": (704, 896)},
    "square": {"still": (1440, 1440), "video": (960, 960)},
    "wide": {"still": (1920, 1088), "video": (1280, 704)},
}
POLL = float(os.environ.get("JMR_GPU_POLL", 8))
FRAME = {"story": (1080, 1920), "feed": (1080, 1350), "square": (1080, 1080), "wide": (1920, 1080)}


def fail(message):
    print(f"gpu: {message}", file=sys.stderr)
    sys.exit(1)


def config():
    if not CONFIG.is_file():
        fail("no GPU is connected. Open colab/jmr-generate-video-gpu.ipynb in Colab, run it and paste the connect line it prints.")
    return json.loads(CONFIG.read_text())


def request(method, path, fields=None, files=None, raw=False, timeout=120):
    cfg = config()
    headers = {"Authorization": f"Bearer {cfg['token']}", "User-Agent": "jmr-generate-video"}
    body = None
    if fields is not None or files:
        boundary = uuid.uuid4().hex
        parts = []
        for name, value in (fields or {}).items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
        for path_ in files or []:
            kind = mimetypes.guess_type(str(path_))[0] or "application/octet-stream"
            head = f'--{boundary}\r\nContent-Disposition: form-data; name="files"; filename="{Path(path_).name}"\r\nContent-Type: {kind}\r\n\r\n'
            parts.append(head.encode() + Path(path_).read_bytes() + b"\r\n")
        parts.append(f"--{boundary}--\r\n".encode())
        body = b"".join(parts)
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    req = urllib.request.Request(cfg["url"].rstrip("/") + path, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            data = response.read()
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")[:300]
        if error.code == 401:
            fail("the GPU refused the token. Paste the connect line from the running notebook again.")
        fail(f"the GPU answered {error.code} to {method} {path}: {detail}")
    except (urllib.error.URLError, TimeoutError) as error:
        fail(f"cannot reach the GPU at {cfg['url']} ({error}). Check the Colab tab is still running; if it restarted, paste its new connect line.")
    return data if raw else json.loads(data)


def connect(url, token):
    if not url.startswith("https://"):
        fail("the address must start with https:// (copy the whole connect line from the notebook).")
    CONFIG.parent.mkdir(parents=True, exist_ok=True)
    CONFIG.write_text(json.dumps({"url": url, "token": token}))
    CONFIG.chmod(0o600)
    status()


def status():
    health = request("GET", "/health")
    print(f"gpu: {health['gpu']} with {health['vram_gb']} GB, {health['queued']} jobs waiting, loaded: {health['loaded'] or 'nothing yet'}")


def digest(*parts):
    h = hashlib.sha256()
    for part in parts:
        h.update(part if isinstance(part, bytes) else json.dumps(part, sort_keys=True).encode())
    return h.hexdigest()[:16]


def wait(job, label):
    shown = None
    while True:
        info = request("GET", f"/jobs/{job['id']}")
        if info["status"] == "done":
            print(f"  {label}: done in {info['seconds']} s")
            return
        if info["status"] == "error":
            fail(f"{label} failed on the GPU: {info['error']}")
        note = f"{info['status']}" + (f", step {info['step']}" if info.get("step") else "") + (f", {info['ahead']} ahead" if info.get("ahead") else "")
        if note != shown:
            print(f"  {label}: {note}", flush=True)
            shown = note
        time.sleep(POLL)


def fetch(job, target):
    target.write_bytes(request("GET", f"/jobs/{job['id']}/result", raw=True, timeout=600))


def shoot(out, redo=False, only=None, stills_only=False):
    out = Path(out)
    film = json.loads((out / "film.json").read_text())
    size = SIZES.get(film.get("format", "story"))
    if not size:
        fail(f"film.json format must be one of {', '.join(SIZES)}.")
    look = film.get("look", "").strip()
    shots = out / "shots"
    shots.mkdir(exist_ok=True)
    scenes = [s for s in film["scenes"] if s.get("still") or s.get("motion")]
    if only:
        scenes = [s for s in scenes if s["id"] in only]
    if not scenes:
        fail("no scene in film.json has a still or a motion. Add them as gpu.py's help shows.")

    # Stills first, all queued at once so the GPU never waits on this machine.
    pending = []
    for scene in scenes:
        sid, still = scene["id"], scene.get("still") or {}
        png = shots / f"{sid}.png"
        if still.get("file"):
            source = out / still["file"]
            if not source.is_file():
                fail(f"scene {sid}: {source} does not exist.")
            key = digest(source.read_bytes())
        else:
            if not still.get("prompt"):
                fail(f"scene {sid} needs still.prompt, still.file or an existing {png}.")
            refs = [out / r for r in still.get("refs", [])]
            for ref in refs:
                if not ref.is_file():
                    fail(f"scene {sid}: the reference {ref} does not exist.")
            prompt = f"{still['prompt'].strip()} {look}".strip()
            params = {"prompt": prompt, "width": size["still"][0], "height": size["still"][1], "seed": still.get("seed", 7)}
            key = digest(params, *[r.read_bytes() for r in refs])
        stamp = shots / f"{sid}.still"
        if png.is_file() and stamp.is_file() and stamp.read_text() == key and not redo:
            continue
        if still.get("file"):
            png.write_bytes((out / still["file"]).read_bytes())
            stamp.write_text(key)
            continue
        kind = "edit" if refs else "image"
        job = request("POST", "/jobs", {"kind": kind, "params": json.dumps(params)}, refs)
        pending.append((job, sid, png, stamp, key))
    for job, sid, png, stamp, key in pending:
        wait(job, f"{sid} still")
        fetch(job, png)
        stamp.write_text(key)
        print(f"gpu: {png}")
    if stills_only:
        print("gpu: stills done. Look at each one before making the moving shots.")
        return

    pending = []
    for scene in scenes:
        sid, motion = scene["id"], scene.get("motion")
        if not motion:
            continue
        png, mp4 = shots / f"{sid}.png", shots / f"{sid}.mp4"
        video = film.get("video", {})
        params = {
            "prompt": f"{motion.strip()} {film.get('motionLook', '')}".strip(),
            "width": size["video"][0],
            "height": size["video"][1],
            "frames": int(scene.get("frames", video.get("frames", 121))),
            "steps": int(video.get("steps", 40)),
            "model": video.get("model", "wan5b"),
            "seed": scene.get("seed", 7),
        }
        key = digest(params, png.read_bytes())
        stamp = shots / f"{sid}.clip"
        if mp4.is_file() and stamp.is_file() and stamp.read_text() == key and not redo:
            continue
        job = request("POST", "/jobs", {"kind": "video", "params": json.dumps(params)}, [png])
        pending.append((job, sid, mp4, stamp, key))
    for job, sid, mp4, stamp, key in pending:
        wait(job, f"{sid} shot")
        fetch(job, mp4)
        stamp.write_text(key)
        print(f"gpu: {mp4}")
    print("gpu: every shot is made.")
    conform(out)


def conform(out):
    """Scale every shot to the film's frame at 24 fps in composition/assets/shots. Runs on this machine.

    A scene with a still and no motion becomes a slow push on the still."""
    import subprocess

    out = Path(out)
    film = json.loads((out / "film.json").read_text())
    width, height = FRAME[film.get("format", "story")]
    shots, target = out / "shots", out / "composition/assets/shots"
    if not (out / "composition").is_dir():
        fail(f"{out}/composition is missing. Run new first.")
    target.mkdir(parents=True, exist_ok=True)
    fill = f"scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,crop={width}:{height}"
    for scene in film["scenes"]:
        sid = scene["id"]
        mp4, png, dest = shots / f"{sid}.mp4", shots / f"{sid}.png", target / f"{sid}.mp4"
        if mp4.is_file():
            source = ["-i", str(mp4)]
            chain = f"{fill},unsharp=5:5:0.35,fps=24"
        elif png.is_file():
            seconds = 5
            source = ["-loop", "1", "-t", str(seconds), "-i", str(png)]
            frames = seconds * 24
            chain = f"scale={width * 2}:-2:flags=lanczos,zoompan=z='1+0.05*on/{frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={width}x{height}:fps=24"
        else:
            print(f"gpu: scene {sid} has no shot yet.", file=sys.stderr)
            continue
        if dest.is_file() and dest.stat().st_mtime > max(p.stat().st_mtime for p in (mp4, png) if p.is_file()):
            continue
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *source, "-vf", chain, "-an", "-c:v", "libx264",
                        "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p", str(dest)], check=True)
        print(f"gpu: {dest}")


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        sys.exit(1)
    command, rest = args[0], args[1:]
    if command == "connect" and len(rest) == 2:
        connect(*rest)
    elif command == "conform" and rest:
        conform(rest[0])
    elif command == "update":
        source = Path(__file__).resolve().parent.parent / "colab" / "server.py"
        print(request("POST", "/code", {}, [source]))
        time.sleep(15)
        status()
    elif command == "status":
        status()
    elif command == "shoot" and rest:
        only = None
        if "--only" in rest:
            only = set(rest[rest.index("--only") + 1].split(","))
        shoot(rest[0], redo="--redo" in rest, only=only, stills_only="--stills" in rest)
    else:
        print(__doc__)
        sys.exit(1)


if __name__ == "__main__":
    main()
