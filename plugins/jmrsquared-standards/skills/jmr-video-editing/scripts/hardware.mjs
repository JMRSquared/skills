import fs from "node:fs";
import os from "node:os";
import { commandExists, readFfmpegEncoders } from "./lib.mjs";

export function detectHardwareProfile({
  platform = process.platform,
  cpus = os.cpus().length,
  encodersText = readFfmpegEncoders(),
  hasNvidiaSmi = commandExists("nvidia-smi"),
  hasDriRender = fs.existsSync("/dev/dri/renderD128"),
} = {}) {
  const hasEncoder = (name) => new RegExp(`\\b${name}\\b`).test(encodersText);

  if (platform === "darwin" && hasEncoder("h264_videotoolbox")) {
    return {
      platform,
      cpus,
      backend: "videotoolbox",
      videoCodec: "h264_videotoolbox",
      qualityArgs: ["-b:v", "8M", "-allow_sw", "1"],
      notes: "Apple Silicon / macOS hardware H.264 encoder detected.",
    };
  }

  if (hasNvidiaSmi && hasEncoder("h264_nvenc")) {
    return {
      platform,
      cpus,
      backend: "nvenc",
      videoCodec: "h264_nvenc",
      qualityArgs: ["-preset", "p5", "-cq", "20", "-b:v", "0"],
      notes: "NVIDIA GPU with h264_nvenc detected.",
    };
  }

  if (platform === "linux" && hasDriRender && hasEncoder("h264_vaapi")) {
    return {
      platform,
      cpus,
      backend: "vaapi",
      videoCodec: "h264_vaapi",
      qualityArgs: ["-vaapi_device", "/dev/dri/renderD128", "-vf", "format=nv12,hwupload", "-qp", "20"],
      notes: "Linux VA-API render node detected.",
    };
  }

  return {
    platform,
    cpus,
    backend: "cpu",
    videoCodec: "libx264",
    qualityArgs: ["-preset", "medium", "-crf", "18"],
    notes: "Using multi-threaded CPU libx264 encoder.",
  };
}
