#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeBeats } from "./beats.mjs";
import { detectHardwareProfile } from "./hardware.mjs";
import { detectSilences, ingestMedia } from "./ingest.mjs";
import { commandExists, ensureDir, ffprobeJson, resolveYtDlp, runCmd } from "./lib.mjs";
import { analyzeReference } from "./reference.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GENERATE_VIDEO_SH = path.resolve(
  __dirname,
  "../../jmr-generate-video/scripts/jmr-generate-video.sh",
);

const PROJECT_SUBDIRS = [
  "raw",
  "references",
  "b-roll",
  "sounds",
  "beats",
  "storyboard",
  "qa",
  "delivered",
];

function printUsage() {
  console.log(`jmr-video-editing CLI

Commands:
  doctor                                           Check local tools and hardware
  init <dir>                                       Create the standard project folders
  ingest <paths...> --out <dir> [--broll <paths...>] [--no-thumbs]
                                                   Scan footage, recording dates, A/B-roll roles and thumbnails
  reference <path-or-url> --out <dir> [--threshold 0.3] [--max-stills 24]
                                                   Download (if URL) and analyze reference pacing and shots
  beats <audio-path> --out <dir> [--min-bpm 70] [--max-bpm 175]
                                                   Detect BPM, beat grid, downbeats and strong peaks
  silences <video-path> [--noise -32dB] [--min-duration 0.45]
                                                   Detect dead-air intervals against actual audio
  hardware                                         Inspect available GPU/CPU encoders
  stitch --clips <dir-or-json> --out <dir> [--audio <path>] [--hardware auto|cpu]
                                                   Stitch per-beat clips into master.mp4 and video.mp4
`);
}

function parseFlags(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        if (flags[key] === undefined) flags[key] = next;
        else if (Array.isArray(flags[key])) flags[key].push(next);
        else flags[key] = [flags[key], next];
        i += 1;
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function cmdDoctor() {
  const hw = detectHardwareProfile();
  const ytdlp = resolveYtDlp();
  const checks = {
    node: process.version,
    ffmpeg: commandExists("ffmpeg"),
    ffprobe: commandExists("ffprobe"),
    git: commandExists("git"),
    ytDlp: ytdlp ? `${ytdlp.cmd} ${ytdlp.prefixArgs.join(" ")}`.trim() : false,
    jmrGenerateVideoScript: fs.existsSync(GENERATE_VIDEO_SH) ? GENERATE_VIDEO_SH : false,
    hardware: hw,
  };
  console.log(JSON.stringify(checks, null, 2));
  if (!checks.ffmpeg || !checks.ffprobe) {
    console.error("Missing ffmpeg/ffprobe. Install ffmpeg before running video edits.");
    process.exit(1);
  }
}

function cmdInit(positionals) {
  const target = positionals[0];
  if (!target) {
    throw new Error("Missing project directory. Usage: cli.mjs init <dir>");
  }
  const root = path.resolve(target);
  ensureDir(root);
  for (const sub of PROJECT_SUBDIRS) {
    ensureDir(path.join(root, sub));
  }
  console.log(JSON.stringify({ root, subdirs: PROJECT_SUBDIRS }, null, 2));
}

function resolveClipList(clipsArg) {
  const resolved = path.resolve(clipsArg);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Clips path not found: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) {
    return fs
      .readdirSync(resolved)
      .filter((f) => f.toLowerCase().endsWith(".mp4"))
      .sort()
      .map((f) => path.join(resolved, f));
  }
  const parsed = JSON.parse(fs.readFileSync(resolved, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected a JSON array of clip paths in ${resolved}`);
  }
  return parsed.map((p) => path.resolve(p));
}

function cmdStitch(flags) {
  if (!flags.clips || !flags.out) {
    throw new Error("Usage: cli.mjs stitch --clips <dir-or-json> --out <dir> [--audio <path>] [--hardware auto|cpu]");
  }
  const clipPaths = resolveClipList(String(flags.clips));
  if (clipPaths.length === 0) {
    throw new Error("No .mp4 clips found to stitch.");
  }

  const outDir = ensureDir(path.resolve(String(flags.out)));
  const listFile = path.join(outDir, "concat-list.txt");
  const lines = clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`);
  fs.writeFileSync(listFile, `${lines.join("\n")}\n`);

  const hw =
    flags.hardware === "cpu"
      ? detectHardwareProfile({ hasNvidiaSmi: false, hasDriRender: false, platform: "linux", encodersText: "" })
      : detectHardwareProfile();

  const masterPath = path.join(outDir, "master.mp4");
  const videoPath = path.join(outDir, "video.mp4");

  const concatArgs = ["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile];
  if (flags.audio) {
    const audioPath = path.resolve(String(flags.audio));
    concatArgs.push("-i", audioPath, "-map", "0:v:0", "-map", "1:a:0", "-shortest");
  }
  concatArgs.push(
    "-c:v",
    hw.videoCodec,
    ...hw.qualityArgs,
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    masterPath,
  );

  try {
    runCmd("ffmpeg", concatArgs);
  } catch (err) {
    if (hw.backend === "cpu") throw err;
    // Fallback cleanly to CPU libx264 if a detected hardware encoder fails at runtime
    const fallbackArgs = ["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile];
    if (flags.audio) {
      fallbackArgs.push("-i", path.resolve(String(flags.audio)), "-map", "0:v:0", "-map", "1:a:0", "-shortest");
    }
    fallbackArgs.push(
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      masterPath,
    );
    runCmd("ffmpeg", fallbackArgs);
  }

  // Upload-ready social encode (H.264 high, crisp CRF 17, 12 Mbps ceiling, faststart)
  runCmd("ffmpeg", [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    masterPath,
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "17",
    "-maxrate",
    "12M",
    "-bufsize",
    "24M",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    videoPath,
  ]);

  const probe = ffprobeJson(videoPath);
  const vStream = (probe.streams || []).find((s) => s.codec_type === "video");
  const aStream = (probe.streams || []).find((s) => s.codec_type === "audio");
  console.log(
    JSON.stringify(
      {
        masterPath,
        videoPath,
        clipCount: clipPaths.length,
        encoder: hw.videoCodec,
        width: vStream?.width || 0,
        height: vStream?.height || 0,
        duration: Number(probe.format?.duration || 0),
        hasAudio: Boolean(aStream),
        sizeBytes: fs.statSync(videoPath).size,
      },
      null,
      2,
    ),
  );
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "-h" || command === "--help") {
    printUsage();
    return;
  }

  const { positionals, flags } = parseFlags(rest);

  switch (command) {
    case "doctor":
      cmdDoctor();
      return;
    case "init":
      cmdInit(positionals);
      return;
    case "hardware":
      console.log(JSON.stringify(detectHardwareProfile(), null, 2));
      return;
    case "ingest": {
      if (positionals.length === 0 || !flags.out) {
        throw new Error("Usage: cli.mjs ingest <paths...> --out <dir> [--broll <paths...>] [--no-thumbs]");
      }
      const brollPaths = flags.broll
        ? Array.isArray(flags.broll)
          ? flags.broll
          : [String(flags.broll)]
        : [];
      const { inventory, outFile } = ingestMedia({
        rawPaths: positionals,
        brollPaths,
        outDir: path.resolve(String(flags.out)),
        thumbs: !flags["no-thumbs"],
      });
      console.log(JSON.stringify({ outFile, ...inventory }, null, 2));
      return;
    }
    case "reference": {
      const source = positionals[0];
      if (!source || !flags.out) {
        throw new Error("Usage: cli.mjs reference <path-or-url> --out <dir> [--threshold 0.3] [--max-stills 24]");
      }
      const { analysis, outFile } = analyzeReference({
        source,
        outDir: path.resolve(String(flags.out)),
        threshold: flags.threshold ? Number(flags.threshold) : 0.3,
        maxStills: flags["max-stills"] ? Number(flags["max-stills"]) : 24,
      });
      console.log(JSON.stringify({ outFile, ...analysis }, null, 2));
      return;
    }
    case "beats": {
      const audioPath = positionals[0];
      if (!audioPath || !flags.out) {
        throw new Error("Usage: cli.mjs beats <audio-path> --out <dir> [--min-bpm 70] [--max-bpm 175]");
      }
      const { result, outFile } = analyzeBeats({
        audioPath,
        outDir: path.resolve(String(flags.out)),
        minBpm: flags["min-bpm"] ? Number(flags["min-bpm"]) : 70,
        maxBpm: flags["max-bpm"] ? Number(flags["max-bpm"]) : 175,
      });
      console.log(JSON.stringify({ outFile, ...result }, null, 2));
      return;
    }
    case "silences": {
      const videoPath = positionals[0];
      if (!videoPath) {
        throw new Error("Usage: cli.mjs silences <video-path> [--noise -32dB] [--min-duration 0.45]");
      }
      const result = detectSilences(path.resolve(videoPath), {
        noise: flags.noise ? String(flags.noise) : "-32dB",
        minDuration: flags["min-duration"] ? Number(flags["min-duration"]) : 0.45,
      });
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    case "stitch":
      cmdStitch(flags);
      return;
    default:
      throw new Error(`Unknown command: ${command}. Run with --help to list commands.`);
  }
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
