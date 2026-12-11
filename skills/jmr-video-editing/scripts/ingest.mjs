import fs from "node:fs";
import path from "node:path";
import {
  classifyOrientation,
  ensureDir,
  extractRecordedAt,
  extractRotation,
  ffprobeJson,
  parseFrameRate,
  runCmd,
  VIDEO_EXTENSIONS,
  walkMediaFiles,
} from "./lib.mjs";

export function parseVolumeStats(ffmpegStderr) {
  const meanMatch = ffmpegStderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  const maxMatch = ffmpegStderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  return {
    meanDb: meanMatch ? Number(meanMatch[1]) : null,
    maxDb: maxMatch ? Number(maxMatch[1]) : null,
  };
}

export function parseSilenceIntervals(ffmpegStderr, totalDuration = 0) {
  const intervals = [];
  let openStart = null;
  for (const line of ffmpegStderr.split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*(\d+(?:\.\d+)?)/);
    if (startMatch) {
      openStart = Number(startMatch[1]);
      continue;
    }
    const endMatch = line.match(/silence_end:\s*(\d+(?:\.\d+)?)\s*\|\s*silence_duration:\s*(\d+(?:\.\d+)?)/);
    if (endMatch) {
      const end = Number(endMatch[1]);
      const dur = Number(endMatch[2]);
      const start = openStart !== null ? openStart : Math.max(0, end - dur);
      intervals.push({ start: round3(start), end: round3(end), duration: round3(dur) });
      openStart = null;
    }
  }
  if (openStart !== null && totalDuration > openStart) {
    intervals.push({
      start: round3(openStart),
      end: round3(totalDuration),
      duration: round3(totalDuration - openStart),
    });
  }
  return intervals;
}

export function classifyClipRole({ hasAudio, meanDb, silenceRatio, duration, folderHint }) {
  if (folderHint === "b-roll") {
    return { role: "b-roll", reason: "located in b-roll folder" };
  }
  if (!hasAudio) {
    return { role: "b-roll", reason: "no audio stream" };
  }
  if (meanDb !== null && meanDb < -42) {
    return { role: "b-roll", reason: `very low audio (${meanDb} dB)` };
  }
  if (silenceRatio >= 0.72) {
    return { role: "b-roll", reason: `mostly silent (${Math.round(silenceRatio * 100)}% silence)` };
  }
  if (duration < 2.0 && silenceRatio >= 0.5) {
    return { role: "b-roll", reason: "short ambient clip" };
  }
  return { role: "a-roll", reason: "active speech-level audio detected" };
}

export function detectSilences(filePath, { noise = "-32dB", minDuration = 0.45 } = {}) {
  const probe = ffprobeJson(filePath);
  const duration = Number(probe?.format?.duration || 0);
  const hasAudio = (probe?.streams || []).some((s) => s.codec_type === "audio");
  if (!hasAudio) {
    return { duration: round3(duration), hasAudio: false, silences: [], speechRatio: 0 };
  }
  const { stderr } = runCmd("ffmpeg", [
    "-hide_banner",
    "-i",
    filePath,
    "-af",
    `silencedetect=noise=${noise}:d=${minDuration}`,
    "-f",
    "null",
    "-",
  ]);
  const silences = parseSilenceIntervals(stderr, duration);
  const silentSec = silences.reduce((acc, s) => acc + s.duration, 0);
  const speechRatio = duration > 0 ? round3(Math.max(0, 1 - silentSec / duration)) : 0;
  return { duration: round3(duration), hasAudio: true, silences, speechRatio };
}

function probeAudioProfile(filePath, duration) {
  const { stderr } = runCmd("ffmpeg", [
    "-hide_banner",
    "-i",
    filePath,
    "-af",
    "volumedetect,silencedetect=noise=-32dB:d=0.6",
    "-f",
    "null",
    "-",
  ]);
  const vol = parseVolumeStats(stderr);
  const silences = parseSilenceIntervals(stderr, duration);
  const silentSec = silences.reduce((acc, s) => acc + s.duration, 0);
  const silenceRatio = duration > 0 ? round3(Math.min(1, silentSec / duration)) : 1;
  return { ...vol, silenceRatio, silenceCount: silences.length };
}

function extractClipThumbnails(filePath, duration, thumbsDir, clipId) {
  ensureDir(thumbsDir);
  const fractions = duration >= 3 ? [0.15, 0.5, 0.85] : [0.5];
  const saved = [];
  for (let i = 0; i < fractions.length; i += 1) {
    const ts = Math.max(0, Math.min(Math.max(0, duration - 0.1), duration * fractions[i]));
    const outPath = path.join(thumbsDir, `${clipId}_f${i + 1}.jpg`);
    runCmd("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-ss",
      ts.toFixed(3),
      "-i",
      filePath,
      "-frames:v",
      "1",
      "-vf",
      "scale='min(480,iw)':-2",
      outPath,
    ]);
    saved.push({ time: round3(ts), path: outPath });
  }
  return saved;
}

export function ingestMedia({ rawPaths, brollPaths = [], outDir, thumbs = true }) {
  ensureDir(outDir);
  const thumbsDir = path.join(outDir, "thumbs");
  const rawFiles = walkMediaFiles(rawPaths, VIDEO_EXTENSIONS);
  const brollFiles = walkMediaFiles(brollPaths, VIDEO_EXTENSIONS);
  const brollSet = new Set(brollFiles);
  const allFiles = [...new Set([...rawFiles, ...brollFiles])];

  if (allFiles.length === 0) {
    throw new Error(
      `No video files found in the given paths. Pass video files or folders containing ${[...VIDEO_EXTENSIONS].join(", ")}.`,
    );
  }

  const clips = [];
  for (let idx = 0; idx < allFiles.length; idx += 1) {
    const filePath = allFiles[idx];
    const probe = ffprobeJson(filePath);
    const vStream = (probe.streams || []).find((s) => s.codec_type === "video");
    const aStream = (probe.streams || []).find((s) => s.codec_type === "audio");
    const duration = round3(Number(probe.format?.duration || vStream?.duration || 0));
    const rotation = extractRotation(vStream);
    const { orientation, width, height } = classifyOrientation(
      Number(vStream?.width || 0),
      Number(vStream?.height || 0),
      rotation,
    );
    const recorded = extractRecordedAt(probe, filePath);
    const hasAudio = Boolean(aStream);
    const audioProfile = hasAudio
      ? probeAudioProfile(filePath, duration)
      : { meanDb: null, maxDb: null, silenceRatio: 1, silenceCount: 0 };

    const folderHint =
      brollSet.has(filePath) || /(?:^|[/\\])b-?roll(?:[/\\]|$)/i.test(filePath)
        ? "b-roll"
        : "raw";
    const classification = classifyClipRole({
      hasAudio,
      meanDb: audioProfile.meanDb,
      silenceRatio: audioProfile.silenceRatio,
      duration,
      folderHint,
    });

    const clipId = `clip_${String(idx + 1).padStart(3, "0")}`;
    const thumbnails = thumbs ? extractClipThumbnails(filePath, duration, thumbsDir, clipId) : [];

    clips.push({
      id: clipId,
      fileName: path.basename(filePath),
      path: filePath,
      recordedAt: recorded.iso,
      recordedAtSource: recorded.source,
      duration,
      width,
      height,
      orientation,
      fps: parseFrameRate(vStream?.avg_frame_rate || vStream?.r_frame_rate),
      videoCodec: vStream?.codec_name || null,
      hasAudio,
      audioCodec: aStream?.codec_name || null,
      audioMeanDb: audioProfile.meanDb,
      audioMaxDb: audioProfile.maxDb,
      silenceRatio: audioProfile.silenceRatio,
      role: classification.role,
      roleReason: classification.reason,
      thumbnails,
    });
  }

  clips.sort((a, b) => {
    if (a.recordedAt && b.recordedAt) return a.recordedAt.localeCompare(b.recordedAt);
    return a.fileName.localeCompare(b.fileName);
  });

  const inventory = {
    generatedAt: new Date().toISOString(),
    totalClips: clips.length,
    totalDuration: round3(clips.reduce((sum, c) => sum + c.duration, 0)),
    aRollCount: clips.filter((c) => c.role === "a-roll").length,
    bRollCount: clips.filter((c) => c.role === "b-roll").length,
    clips,
  };

  const outFile = path.join(outDir, "inventory.json");
  fs.writeFileSync(outFile, `${JSON.stringify(inventory, null, 2)}\n`);
  return { inventory, outFile };
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}
