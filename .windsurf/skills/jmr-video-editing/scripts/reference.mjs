import fs from "node:fs";
import path from "node:path";
import {
  classifyOrientation,
  ensureDir,
  extractRotation,
  ffprobeJson,
  isUrl,
  parseFrameRate,
  resolveYtDlp,
  runCmd,
} from "./lib.mjs";

export function parseSceneCutTimes(ffmpegStderr) {
  const times = [];
  for (const line of ffmpegStderr.split(/\r?\n/)) {
    const match = line.match(/pts_time:(\d+(?:\.\d+)?)/);
    if (match) {
      const t = Number(match[1]);
      if (Number.isFinite(t)) times.push(round3(t));
    }
  }
  return times;
}

export function buildShotList(cutTimes, duration) {
  const boundaries = [0];
  for (const t of cutTimes) {
    if (t > 0.25 && t < duration - 0.25) {
      const prev = boundaries[boundaries.length - 1];
      if (t - prev >= 0.35) boundaries.push(round3(t));
    }
  }
  boundaries.push(round3(duration));

  const shots = [];
  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const start = boundaries[i];
    const end = boundaries[i + 1];
    const len = round3(end - start);
    shots.push({
      index: i + 1,
      start,
      end,
      duration: len,
      midpoint: round3(start + len / 2),
    });
  }
  return shots;
}

export function summarizePacing(shots, duration) {
  if (shots.length === 0) {
    return {
      shotCount: 0,
      avgShotSeconds: 0,
      medianShotSeconds: 0,
      minShotSeconds: 0,
      maxShotSeconds: 0,
      cutsPerMinute: 0,
      pacingStyle: "unknown",
    };
  }
  const durations = shots.map((s) => s.duration).sort((a, b) => a - b);
  const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
  const median = durations[Math.floor(durations.length / 2)];
  const cutsPerMinute = duration > 0 ? ((shots.length - 1) / duration) * 60 : 0;

  let pacingStyle = "moderate";
  if (avg < 2.2) pacingStyle = "fast";
  else if (avg > 5.0) pacingStyle = "slow";

  return {
    shotCount: shots.length,
    avgShotSeconds: round3(avg),
    medianShotSeconds: round3(median),
    minShotSeconds: round3(durations[0]),
    maxShotSeconds: round3(durations[durations.length - 1]),
    cutsPerMinute: round3(cutsPerMinute),
    pacingStyle,
  };
}

function downloadReferenceUrl(url, outDir) {
  const ytdlp = resolveYtDlp();
  if (!ytdlp) {
    throw new Error(
      "Cannot download reference URL: neither yt-dlp nor uvx is installed. Install yt-dlp or download the video locally first.",
    );
  }
  ensureDir(outDir);
  const template = path.join(outDir, "reference_source.%(ext)s");
  runCmd(ytdlp.cmd, [
    ...ytdlp.prefixArgs,
    "-f",
    "bv[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]/b",
    "--merge-output-format",
    "mp4",
    "-o",
    template,
    url,
  ]);
  const downloaded = fs
    .readdirSync(outDir)
    .find((name) => name.startsWith("reference_source.") && !name.endsWith(".part"));
  if (!downloaded) {
    throw new Error(`yt-dlp completed but no reference_source file was written in ${outDir}.`);
  }
  return path.join(outDir, downloaded);
}

export function analyzeReference({ source, outDir, threshold = 0.3, maxStills = 24 }) {
  ensureDir(outDir);
  const videoPath = isUrl(source) ? downloadReferenceUrl(source, outDir) : path.resolve(source);
  if (!fs.existsSync(videoPath)) {
    throw new Error(`Reference video not found: ${videoPath}`);
  }

  const probe = ffprobeJson(videoPath);
  const vStream = (probe.streams || []).find((s) => s.codec_type === "video");
  const aStream = (probe.streams || []).find((s) => s.codec_type === "audio");
  const duration = round3(Number(probe.format?.duration || vStream?.duration || 0));
  const rotation = extractRotation(vStream);
  const { orientation, width, height } = classifyOrientation(
    Number(vStream?.width || 0),
    Number(vStream?.height || 0),
    rotation,
  );

  const { stderr } = runCmd("ffmpeg", [
    "-hide_banner",
    "-i",
    videoPath,
    "-vf",
    `select='gt(scene,${threshold})',showinfo`,
    "-f",
    "null",
    "-",
  ]);
  const cutTimes = parseSceneCutTimes(stderr);
  const shots = buildShotList(cutTimes, duration);
  const pacing = summarizePacing(shots, duration);

  const stillsDir = path.join(outDir, "reference-stills");
  ensureDir(stillsDir);

  const sampleStep = Math.max(1, Math.ceil(shots.length / maxStills));
  const stills = [];
  for (let i = 0; i < shots.length; i += sampleStep) {
    const shot = shots[i];
    const stillPath = path.join(stillsDir, `shot_${String(shot.index).padStart(3, "0")}.jpg`);
    runCmd("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-ss",
      shot.midpoint.toFixed(3),
      "-i",
      videoPath,
      "-frames:v",
      "1",
      "-vf",
      "scale='min(540,iw)':-2",
      stillPath,
    ]);
    stills.push({ shotIndex: shot.index, time: shot.midpoint, path: stillPath });
  }

  const analysis = {
    generatedAt: new Date().toISOString(),
    source,
    localPath: videoPath,
    duration,
    width,
    height,
    orientation,
    fps: parseFrameRate(vStream?.avg_frame_rate || vStream?.r_frame_rate),
    hasAudio: Boolean(aStream),
    sceneThreshold: threshold,
    pacing,
    shots,
    stills,
  };

  const outFile = path.join(outDir, "reference-analysis.json");
  fs.writeFileSync(outFile, `${JSON.stringify(analysis, null, 2)}\n`);
  return { analysis, outFile };
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}
