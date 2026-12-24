"""GPU job server for /jmr-generate-video, run inside a Google Colab notebook.

It makes the film's pictures: stills from a prompt (Qwen-Image), stills that place the real
product in a scene (Qwen-Image-Edit-2509) and moving shots from a still (Wan 2.2). Jobs run one at
a time on the GPU. A cloudflared quick tunnel gives the server a public https address, so every
request must carry the bearer token printed when the server starts.

Every model here is Apache 2.0, so the pictures may be used in adverts.

    python server.py            # prints the tunnel address, the token and a connect command

POST /code replaces this file and restarts the server on the same address and token, so a fix
reaches the notebook without anyone touching it.
"""

import gc
import hmac
import io
import json
import os
import queue
import re
import secrets
import subprocess
import sys
import threading
import time
import traceback
import uuid
from pathlib import Path

import torch
import uvicorn
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image

PORT = 8848
WORK = Path("/content/jmr-jobs")
WORK.mkdir(parents=True, exist_ok=True)
TOKEN = os.environ.get("JMR_GPU_TOKEN") or secrets.token_urlsafe(24)

QWEN_IMAGE = "Qwen/Qwen-Image"
QWEN_EDIT = "Qwen/Qwen-Image-Edit-2509"
WAN_5B = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
WAN_14B = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"

NEGATIVE_VIDEO = (
    "static, frozen, still image, subtitles, text, watermark, logo change, distorted product, warped hands, "
    "extra fingers, deformed, blurry, low quality, jpeg artifacts, flicker, morphing, cartoon, cgi, plastic look"
)

app = FastAPI()
jobs = {}
work = queue.Queue()
state = {"loaded": None, "pipe": None}


def vram_gb():
    return torch.cuda.get_device_properties(0).total_memory / 1e9


def unload():
    if state["pipe"] is not None:
        state["pipe"] = None
        state["loaded"] = None
        gc.collect()
        torch.cuda.empty_cache()


def bnb_4bit():
    from diffusers import BitsAndBytesConfig

    return BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16)


def load(name):
    """Keep one model family on the GPU at a time: they do not fit together."""
    if state["loaded"] == name:
        return state["pipe"]
    unload()
    big = vram_gb() >= 70
    if name in ("qwen", "edit"):
        from diffusers import QwenImageEditPlusPipeline, QwenImagePipeline, QwenImageTransformer2DModel

        repo, Pipeline = (QWEN_IMAGE, QwenImagePipeline) if name == "qwen" else (QWEN_EDIT, QwenImageEditPlusPipeline)
        if big:
            pipe = Pipeline.from_pretrained(repo, torch_dtype=torch.bfloat16).to("cuda")
        else:
            # 20B in bf16 is 40 GB, so on an L4 or a 40 GB A100 the transformer and the text
            # encoder are loaded in 4 bits and moved to the GPU only while they run.
            from transformers import BitsAndBytesConfig as TBnb
            from transformers import Qwen2_5_VLForConditionalGeneration

            transformer = QwenImageTransformer2DModel.from_pretrained(
                repo, subfolder="transformer", quantization_config=bnb_4bit(), torch_dtype=torch.bfloat16
            )
            text_encoder = Qwen2_5_VLForConditionalGeneration.from_pretrained(
                repo,
                subfolder="text_encoder",
                quantization_config=TBnb(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16),
                torch_dtype=torch.bfloat16,
            )
            pipe = Pipeline.from_pretrained(repo, transformer=transformer, text_encoder=text_encoder, torch_dtype=torch.bfloat16)
            pipe.enable_model_cpu_offload()
    elif name in ("wan5b", "wan14b"):
        from diffusers import AutoencoderKLWan, WanImageToVideoPipeline

        repo = WAN_5B if name == "wan5b" else WAN_14B
        vae = AutoencoderKLWan.from_pretrained(repo, subfolder="vae", torch_dtype=torch.float32)
        pipe = WanImageToVideoPipeline.from_pretrained(repo, vae=vae, torch_dtype=torch.bfloat16)
        pipe.to("cuda") if big else pipe.enable_model_cpu_offload()
    else:
        raise ValueError(f"unknown model {name}")
    state["pipe"], state["loaded"] = pipe, name
    return pipe


def step_counter(job):
    def callback(pipe, step, timestep, kwargs):
        job["step"] = step + 1
        return kwargs

    return callback


def run_image(job, params, files):
    pipe = load("qwen")
    out = pipe(
        prompt=params["prompt"],
        negative_prompt=params.get("negative", "text, watermark, logo, blurry, distorted, cartoon, plastic, cgi"),
        width=int(params.get("width", 1088)),
        height=int(params.get("height", 1920)),
        num_inference_steps=int(params.get("steps", 40)),
        true_cfg_scale=float(params.get("cfg", 4.0)),
        generator=torch.Generator("cpu").manual_seed(int(params.get("seed", 0))),
        callback_on_step_end=step_counter(job),
    ).images[0]
    path = job["dir"] / "result.png"
    out.save(path)
    return path


def run_edit(job, params, files):
    pipe = load("edit")
    images = [Image.open(f).convert("RGB") for f in files]
    out = pipe(
        image=images,
        prompt=params["prompt"],
        negative_prompt=params.get("negative", " "),
        width=int(params.get("width", 1088)),
        height=int(params.get("height", 1920)),
        num_inference_steps=int(params.get("steps", 40)),
        true_cfg_scale=float(params.get("cfg", 4.0)),
        guidance_scale=1.0,
        generator=torch.Generator("cpu").manual_seed(int(params.get("seed", 0))),
        callback_on_step_end=step_counter(job),
    ).images[0]
    path = job["dir"] / "result.png"
    out.save(path)
    return path


def fit(image, width, height):
    """Crop the still to the video's shape and size, keeping its centre."""
    scale = max(width / image.width, height / image.height)
    resized = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
    left, top = (resized.width - width) // 2, (resized.height - height) // 2
    return resized.crop((left, top, left + width, top + height))


def run_video(job, params, files):
    from diffusers.utils import export_to_video

    model = params.get("model", "wan5b")
    if model == "wan14b" and vram_gb() < 39:
        model = "wan5b"
    pipe = load(model)
    width, height = int(params.get("width", 704)), int(params.get("height", 1280))
    image = fit(Image.open(files[0]).convert("RGB"), width, height)
    frames = int(params.get("frames", 121))
    frames = (frames - 1) // 4 * 4 + 1
    kwargs = dict(
        image=image,
        prompt=params["prompt"],
        negative_prompt=params.get("negative", NEGATIVE_VIDEO),
        width=width,
        height=height,
        num_frames=frames,
        guidance_scale=float(params.get("cfg", 5.0)),
        num_inference_steps=int(params.get("steps", 40)),
        generator=torch.Generator("cpu").manual_seed(int(params.get("seed", 0))),
        callback_on_step_end=step_counter(job),
    )
    if model == "wan14b":
        kwargs["guidance_scale_2"] = float(params.get("cfg2", 3.0))
    result = pipe(**kwargs).frames[0]
    path = job["dir"] / "result.mp4"
    export_to_video(result, str(path), fps=int(params.get("fps", 24 if model == "wan5b" else 16)))
    return path


RUNNERS = {"image": run_image, "edit": run_edit, "video": run_video}


def worker():
    while True:
        job_id = work.get()
        job = jobs[job_id]
        job["status"], job["started"] = "running", time.time()
        try:
            job["result"] = str(RUNNERS[job["kind"]](job, job["params"], job["files"]))
            job["status"] = "done"
        except Exception as error:
            traceback.print_exc()
            job["status"], job["error"] = "error", f"{type(error).__name__}: {error}"
            if isinstance(error, torch.cuda.OutOfMemoryError):
                unload()
        job["seconds"] = round(time.time() - job["started"], 1)


def check(authorization):
    expected = f"Bearer {TOKEN}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="wrong or missing token")


def public(job):
    keys = ("id", "kind", "status", "error", "step", "seconds")
    return {key: job.get(key) for key in keys} | {"ahead": sum(1 for j in jobs.values() if j["status"] == "queued" and j["created"] < job["created"])}


@app.get("/health")
def health(authorization: str = Header(None)):
    check(authorization)
    return {
        "gpu": torch.cuda.get_device_name(0),
        "vram_gb": round(vram_gb(), 1),
        "loaded": state["loaded"],
        "queued": sum(1 for j in jobs.values() if j["status"] in ("queued", "running")),
    }


@app.post("/jobs")
async def submit(kind: str = Form(...), params: str = Form("{}"), files: list[UploadFile] = File(default=[]), authorization: str = Header(None)):
    check(authorization)
    if kind not in RUNNERS:
        raise HTTPException(status_code=400, detail=f"kind must be one of {sorted(RUNNERS)}")
    job_id = uuid.uuid4().hex[:12]
    folder = WORK / job_id
    folder.mkdir()
    saved = []
    for i, upload in enumerate(files):
        path = folder / f"in-{i}{Path(upload.filename or '').suffix or '.png'}"
        path.write_bytes(await upload.read())
        saved.append(path)
    if kind in ("edit", "video") and not saved:
        raise HTTPException(status_code=400, detail=f"a {kind} job needs at least one image")
    jobs[job_id] = {"id": job_id, "kind": kind, "params": json.loads(params), "files": saved, "dir": folder, "status": "queued", "created": time.time()}
    work.put(job_id)
    return public(jobs[job_id])


@app.get("/jobs/{job_id}")
def status(job_id: str, authorization: str = Header(None)):
    check(authorization)
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="no such job; the notebook may have restarted")
    return public(jobs[job_id])


@app.get("/jobs/{job_id}/result")
def result(job_id: str, authorization: str = Header(None)):
    check(authorization)
    job = jobs.get(job_id)
    if not job or job["status"] != "done":
        raise HTTPException(status_code=409, detail="the job has no result yet")
    return FileResponse(job["result"])


@app.post("/code")
async def replace_code(file: UploadFile = File(...), authorization: str = Header(None)):
    check(authorization)
    source = (await file.read()).decode()
    compile(source, "server.py", "exec")
    if any(j["status"] in ("queued", "running") for j in jobs.values()):
        raise HTTPException(status_code=409, detail="jobs are still running; update when the queue is empty")
    Path(__file__).write_text(source)

    def restart():
        time.sleep(1)
        os.environ["JMR_GPU_TOKEN"] = TOKEN
        os.environ["JMR_TUNNEL_URL"] = state["url"]
        os.execv(sys.executable, [sys.executable, "-u", __file__])

    threading.Thread(target=restart, daemon=True).start()
    return {"restarting": True}


def tunnel():
    process = subprocess.Popen(
        ["cloudflared", "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{PORT}"],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )
    for line in process.stdout:
        found = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line)
        if found:
            # cloudflared keeps logging; a full pipe would stall the tunnel.
            threading.Thread(target=lambda: [None for _ in process.stdout], daemon=True).start()
            return found.group(0)
    raise RuntimeError("cloudflared stopped before it printed an address")


if __name__ == "__main__":
    threading.Thread(target=worker, daemon=True).start()
    threading.Thread(target=lambda: uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning"), daemon=True).start()
    time.sleep(2)
    # After POST /code the old cloudflared keeps running, so the address stays the same.
    url = os.environ.get("JMR_TUNNEL_URL") or tunnel()
    state["url"] = url
    print(f"GPU: {torch.cuda.get_device_name(0)}, {vram_gb():.0f} GB")
    print("Paste this line into Claude Code on the server:\n")
    print(f"jmr-generate-video.sh gpu connect {url} {TOKEN}\n")
    print("Keep this cell running while the video is made.")
    while True:
        time.sleep(60)
