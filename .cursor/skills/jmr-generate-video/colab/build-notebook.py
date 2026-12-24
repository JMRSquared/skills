"""Write the Colab notebook that starts the GPU server: python3 build-notebook.py OUT.ipynb"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
server = (HERE / "server.py").read_text()

INTRO = """# jmr-generate-video GPU

This notebook makes the pictures for `/jmr-generate-video`: stills (Qwen-Image), stills with the real
product placed in a scene (Qwen-Image-Edit-2509) and moving shots made from those stills (Wan 2.2).

1. **Runtime > Change runtime type**: pick a GPU. A100 or L4 works best. T4 works but is slow.
2. **Runtime > Run all.** The first run downloads about 60 GB of models, which takes 10 to 20 minutes.
3. The last cell prints a line starting with `jmr-generate-video.sh gpu connect`. Paste it into Claude Code.
4. Leave this tab open until the video is done. Closing it stops the GPU.

The address and token printed at the end let anyone holding them use this GPU until the notebook
stops, so do not share them.
"""

INSTALL = """!nvidia-smi --query-gpu=name,memory.total --format=csv
!pip -q install "diffusers>=0.36" "transformers>=4.57" accelerate bitsandbytes sentencepiece ftfy \\
    fastapi "uvicorn[standard]" python-multipart imageio imageio-ffmpeg
!wget -q -O /usr/local/bin/cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 \\
    && chmod +x /usr/local/bin/cloudflared && cloudflared --version"""


def cell(kind, source):
    lines = source.splitlines(keepends=True)
    if kind == "markdown":
        return {"cell_type": "markdown", "metadata": {}, "source": lines}
    return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [], "source": lines}


notebook = {
    "nbformat": 4,
    "nbformat_minor": 5,
    "metadata": {
        "accelerator": "GPU",
        "colab": {"provenance": [], "gpuType": "A100"},
        "kernelspec": {"name": "python3", "display_name": "Python 3"},
    },
    "cells": [
        cell("markdown", INTRO),
        cell("code", INSTALL),
        cell("code", "%%writefile /content/server.py\n" + server),
        cell("code", "!python -u /content/server.py"),
    ],
}

target = Path(sys.argv[1] if len(sys.argv) > 1 else "jmr-generate-video-gpu.ipynb")
target.write_text(json.dumps(notebook, indent=1))
print(target)
