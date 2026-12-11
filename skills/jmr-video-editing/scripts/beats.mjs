import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ensureDir } from "./lib.mjs";

const SAMPLE_RATE = 16000;
const HOP_SAMPLES = 320; // 20 ms per frame (50 Hz envelope)
const ENVELOPE_RATE = SAMPLE_RATE / HOP_SAMPLES;

export function computeOnsetEnvelope(samples) {
  const frameCount = Math.floor(samples.length / HOP_SAMPLES);
  const energies = new Float64Array(frameCount);

  for (let f = 0; f < frameCount; f += 1) {
    const offset = f * HOP_SAMPLES;
    let sumSq = 0;
    for (let i = 0; i < HOP_SAMPLES; i += 1) {
      const s = samples[offset + i];
      sumSq += s * s;
    }
    energies[f] = Math.sqrt(sumSq / HOP_SAMPLES);
  }

  const flux = new Float64Array(frameCount);
  for (let f = 1; f < frameCount; f += 1) {
    const diff = energies[f] - energies[f - 1];
    flux[f] = diff > 0 ? diff : 0;
  }

  // Subtract local moving average to isolate rhythmic transients
  const win = 15;
  const onset = new Float64Array(frameCount);
  for (let f = 0; f < frameCount; f += 1) {
    const start = Math.max(0, f - win);
    const end = Math.min(frameCount - 1, f + win);
    let sum = 0;
    for (let j = start; j <= end; j += 1) sum += flux[j];
    const mean = sum / (end - start + 1);
    onset[f] = Math.max(0, flux[f] - mean * 1.15);
  }
  return { energies, onset };
}

export function estimateBpmFromEnvelope(onset, { minBpm = 70, maxBpm = 175 } = {}) {
  const minLag = Math.max(1, Math.round((60 / maxBpm) * ENVELOPE_RATE));
  const maxLag = Math.min(onset.length - 1, Math.round((60 / minBpm) * ENVELOPE_RATE));
  if (maxLag <= minLag) return { bpm: 120, lagFrames: Math.round(0.5 * ENVELOPE_RATE), confidence: 0 };

  let bestLag = minLag;
  let bestScore = -1;
  let totalScore = 0;
  let count = 0;

  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let corr = 0;
    const limit = onset.length - lag;
    for (let i = 0; i < limit; i += 1) {
      corr += onset[i] * onset[i + lag];
    }
    const norm = limit > 0 ? corr / limit : 0;
    totalScore += norm;
    count += 1;
    if (norm > bestScore) {
      bestScore = norm;
      bestLag = lag;
    }
  }

  const bpm = Math.round(((60 * ENVELOPE_RATE) / bestLag) * 10) / 10;
  const meanScore = count > 0 ? totalScore / count : 0;
  const confidence = meanScore > 0 ? Math.min(1, Math.round((bestScore / (meanScore * 3)) * 100) / 100) : 0;
  return { bpm, lagFrames: bestLag, confidence };
}

export function buildBeatGrid(onset, lagFrames, duration) {
  const periodSec = lagFrames / ENVELOPE_RATE;
  // Find best phase offset in [0, lagFrames)
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let phase = 0; phase < lagFrames; phase += 1) {
    let score = 0;
    for (let f = phase; f < onset.length; f += lagFrames) {
      score += onset[f];
    }
    if (score > bestPhaseScore) {
      bestPhaseScore = score;
      bestPhase = phase;
    }
  }

  const beats = [];
  const downbeats = [];
  let idx = 0;
  for (let t = bestPhase / ENVELOPE_RATE; t <= duration; t += periodSec) {
    const rounded = round3(t);
    beats.push(rounded);
    if (idx % 4 === 0) downbeats.push(rounded);
    idx += 1;
  }

  // Strong transient peaks for impact hits / transitions
  const maxOnset = onset.reduce((m, v) => (v > m ? v : m), 0);
  const peakThreshold = maxOnset * 0.45;
  const minPeakGapFrames = Math.max(4, Math.floor(lagFrames * 0.6));
  const peaks = [];
  let lastPeakFrame = -minPeakGapFrames;

  for (let f = 1; f < onset.length - 1; f += 1) {
    if (
      onset[f] >= peakThreshold &&
      onset[f] >= onset[f - 1] &&
      onset[f] >= onset[f + 1] &&
      f - lastPeakFrame >= minPeakGapFrames
    ) {
      peaks.push({
        time: round3(f / ENVELOPE_RATE),
        strength: maxOnset > 0 ? round3(onset[f] / maxOnset) : 0,
      });
      lastPeakFrame = f;
    }
  }

  return { beats, downbeats, peaks };
}

export function detectDrumHitsAndRolls(bassSamples, fullSamples) {
  const frameCount = Math.min(
    Math.floor(bassSamples.length / HOP_SAMPLES),
    Math.floor(fullSamples.length / HOP_SAMPLES),
  );
  const bassEnv = new Float64Array(frameCount);
  const fullEnv = new Float64Array(frameCount);

  for (let f = 0; f < frameCount; f += 1) {
    const offset = f * HOP_SAMPLES;
    let sumB = 0;
    let sumF = 0;
    for (let i = 0; i < HOP_SAMPLES; i += 1) {
      const vb = bassSamples[offset + i];
      const vf = fullSamples[offset + i];
      sumB += vb * vb;
      sumF += vf * vf;
    }
    bassEnv[f] = Math.sqrt(sumB / HOP_SAMPLES);
    fullEnv[f] = Math.sqrt(sumF / HOP_SAMPLES);
  }

  const flux = new Float64Array(frameCount);
  let maxFlux = 0;
  for (let f = 2; f < frameCount; f += 1) {
    const db = Math.max(0, bassEnv[f] - bassEnv[f - 2]);
    const df = Math.max(0, fullEnv[f] - fullEnv[f - 2]);
    flux[f] = db * 1.5 + df * 0.8;
    if (flux[f] > maxFlux) maxFlux = flux[f];
  }

  const drumHits = [];
  let lastFrame = -25;
  for (let f = 2; f < frameCount - 2; f += 1) {
    if (
      maxFlux > 0 &&
      flux[f] >= maxFlux * 0.22 &&
      flux[f] >= flux[f - 1] &&
      flux[f] >= flux[f + 1] &&
      f - lastFrame >= 16
    ) {
      drumHits.push({
        time: round3(f / ENVELOPE_RATE),
        strength: round3(flux[f] / maxFlux),
        bass: round3(bassEnv[f]),
      });
      lastFrame = f;
    }
  }

  // Group rapid clusters (3+ hits spaced 0.25s..0.55s apart) as drum rolls
  const drumRolls = [];
  let run = [];
  for (let i = 0; i < drumHits.length; i += 1) {
    const hit = drumHits[i];
    if (run.length === 0) {
      run = [hit];
      continue;
    }
    const gap = hit.time - run[run.length - 1].time;
    if (gap >= 0.25 && gap <= 0.55) {
      run.push(hit);
    } else {
      if (run.length >= 3) {
        drumRolls.push({
          start: run[0].time,
          end: run[run.length - 1].time,
          hitCount: run.length,
          hits: run.map((h) => h.time),
        });
      }
      run = [hit];
    }
  }
  if (run.length >= 3) {
    drumRolls.push({
      start: run[0].time,
      end: run[run.length - 1].time,
      hitCount: run.length,
      hits: run.map((h) => h.time),
    });
  }

  return { drumHits, drumRolls };
}

function decodeMonoFloatSamples(audioPath, audioFilter = null) {
  const args = ["-hide_banner", "-loglevel", "error", "-i", audioPath, "-vn"];
  if (audioFilter) {
    args.push("-af", audioFilter);
  }
  args.push("-ac", "1", "-ar", String(SAMPLE_RATE), "-f", "f32le", "pipe:1");
  const res = spawnSync("ffmpeg", args, { maxBuffer: 200 * 1024 * 1024 });
  if (res.error) {
    throw new Error(`Failed to decode audio with ffmpeg: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`ffmpeg audio decode failed (${res.status}): ${(res.stderr || "").toString("utf8")}`);
  }
  const buf = res.stdout;
  const count = Math.floor(buf.byteLength / 4);
  return new Float32Array(buf.buffer, buf.byteOffset, count);
}

export function analyzeBeats({ audioPath, outDir, minBpm = 70, maxBpm = 175 }) {
  const resolved = path.resolve(audioPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Audio file not found: ${resolved}`);
  }
  ensureDir(outDir);

  const samples = decodeMonoFloatSamples(resolved);
  const bassSamples = decodeMonoFloatSamples(resolved, "highpass=f=30,lowpass=f=180");
  const duration = round3(samples.length / SAMPLE_RATE);
  const { onset } = computeOnsetEnvelope(samples);
  const { bpm, lagFrames, confidence } = estimateBpmFromEnvelope(onset, { minBpm, maxBpm });
  const { beats, downbeats, peaks } = buildBeatGrid(onset, lagFrames, duration);
  const { drumHits, drumRolls } = detectDrumHitsAndRolls(bassSamples, samples);

  const result = {
    generatedAt: new Date().toISOString(),
    audioPath: resolved,
    duration,
    bpm,
    confidence,
    beatCount: beats.length,
    beats,
    downbeats,
    strongPeaks: peaks,
    drumHits,
    drumRolls,
  };

  const outFile = path.join(outDir, "beats.json");
  fs.writeFileSync(outFile, `${JSON.stringify(result, null, 2)}\n`);
  return { result, outFile };
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}
