import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".mkv",
  ".webm",
  ".m4v",
  ".avi",
  ".mts",
  ".m2ts",
]);

export const AUDIO_EXTENSIONS = new Set([
  ".mp3",
  ".wav",
  ".m4a",
  ".aac",
  ".flac",
  ".ogg",
  ".opus",
]);

export const IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
]);

export function commandExists(cmd) {
  const res = spawnSync("which", [cmd], { encoding: "utf8" });
  return res.status === 0 && res.stdout.trim().length > 0;
}

export function runCmd(cmd, args, options = {}) {
  const res = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
    ...options,
  });
  if (res.error) {
    throw new Error(`Failed to run ${cmd}: ${res.error.message}`);
  }
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || "").trim().slice(-600);
    throw new Error(`${cmd} exited with code ${res.status}: ${detail}`);
  }
  return { stdout: res.stdout || "", stderr: res.stderr || "" };
}

export function ffprobeJson(filePath) {
  const { stdout } = runCmd("ffprobe", [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  return JSON.parse(stdout);
}

export function parseFrameRate(rateStr) {
  if (!rateStr || typeof rateStr !== "string") return 0;
  const parts = rateStr.split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const parsed = Number(rateStr);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function extractRecordedAt(probeData, filePath) {
  const formatTags = probeData?.format?.tags || {};
  const streamTags = (probeData?.streams || []).map((s) => s.tags || {});
  const candidates = [
    formatTags.creation_time,
    formatTags["com.apple.quicktime.creationdate"],
    formatTags.date,
    ...streamTags.map((t) => t.creation_time),
  ].filter(Boolean);

  for (const raw of candidates) {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      return { iso: dt.toISOString(), source: "metadata" };
    }
  }

  if (filePath && fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    const ts = stat.birthtimeMs > 0 ? stat.birthtime : stat.mtime;
    return { iso: ts.toISOString(), source: "filesystem" };
  }

  return { iso: null, source: "unknown" };
}

export function classifyOrientation(width, height, rotation = 0) {
  const rot = Math.abs(Number(rotation) || 0) % 180;
  const effW = rot === 90 ? height : width;
  const effH = rot === 90 ? width : height;
  if (!effW || !effH) return { orientation: "unknown", width: effW, height: effH };
  if (effH > effW) return { orientation: "portrait", width: effW, height: effH };
  if (effW > effH) return { orientation: "landscape", width: effW, height: effH };
  return { orientation: "square", width: effW, height: effH };
}

export function extractRotation(videoStream) {
  if (!videoStream) return 0;
  const tagRot = videoStream.tags?.rotate;
  if (tagRot !== undefined) return Number(tagRot) || 0;
  const sideData = videoStream.side_data_list || [];
  for (const item of sideData) {
    if (typeof item.rotation === "number") return item.rotation;
  }
  return 0;
}

export function walkMediaFiles(inputPaths, allowedExts = VIDEO_EXTENSIONS) {
  const results = [];
  const seen = new Set();

  function visit(target) {
    const resolved = path.resolve(target);
    if (seen.has(resolved) || !fs.existsSync(resolved)) return;
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      const entries = fs.readdirSync(resolved).sort();
      for (const entry of entries) {
        if (entry.startsWith(".")) continue;
        visit(path.join(resolved, entry));
      }
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    if (allowedExts.has(ext)) {
      seen.add(resolved);
      results.push(resolved);
    }
  }

  for (const p of inputPaths) {
    visit(p);
  }
  return results;
}

export function isUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value.trim());
}

export function resolveYtDlp() {
  if (commandExists("yt-dlp")) return { cmd: "yt-dlp", prefixArgs: [] };
  if (commandExists("uvx")) return { cmd: "uvx", prefixArgs: ["yt-dlp"] };
  const localUvx = path.join(process.env.HOME || "", ".local", "bin", "uvx");
  if (fs.existsSync(localUvx)) return { cmd: localUvx, prefixArgs: ["yt-dlp"] };
  return null;
}

export function formatTimestamp(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(2).padStart(5, "0")}`;
}

export function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}

export function readFfmpegEncoders() {
  try {
    return execFileSync("ffmpeg", ["-hide_banner", "-encoders"], {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch {
    return "";
  }
}
