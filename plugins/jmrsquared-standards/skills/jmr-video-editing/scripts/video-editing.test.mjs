import assert from "node:assert/strict";
import test from "node:test";
import { buildBeatGrid, computeOnsetEnvelope, detectDrumHitsAndRolls, estimateBpmFromEnvelope } from "./beats.mjs";
import { detectHardwareProfile } from "./hardware.mjs";
import { classifyClipRole, parseSilenceIntervals, parseVolumeStats } from "./ingest.mjs";
import { classifyOrientation, extractRecordedAt, parseFrameRate } from "./lib.mjs";
import { buildShotList, parseSceneCutTimes, summarizePacing } from "./reference.mjs";

test("parseFrameRate handles rational and decimal rates", () => {
  assert.equal(parseFrameRate("30000/1001"), 29.97);
  assert.equal(parseFrameRate("60/1"), 60);
  assert.equal(parseFrameRate("24"), 24);
  assert.equal(parseFrameRate("0/0"), 0);
});

test("classifyOrientation accounts for mobile rotation metadata", () => {
  assert.deepEqual(classifyOrientation(1920, 1080, 90), {
    orientation: "portrait",
    width: 1080,
    height: 1920,
  });
  assert.deepEqual(classifyOrientation(1080, 1920, 0), {
    orientation: "portrait",
    width: 1080,
    height: 1920,
  });
  assert.deepEqual(classifyOrientation(1920, 1080, 0), {
    orientation: "landscape",
    width: 1920,
    height: 1080,
  });
});

test("extractRecordedAt prefers container creation_time metadata", () => {
  const res = extractRecordedAt(
    { format: { tags: { creation_time: "2026-11-15T14:30:00.000000Z" } }, streams: [] },
    null,
  );
  assert.equal(res.source, "metadata");
  assert.equal(res.iso, "2026-11-15T14:30:00.000Z");
});

test("parseVolumeStats and parseSilenceIntervals parse ffmpeg output", () => {
  const stderr = `
[Parsed_volumedetect_0] mean_volume: -18.4 dB
[Parsed_volumedetect_0] max_volume: -1.2 dB
[silencedetect] silence_start: 1.25
[silencedetect] silence_end: 2.75 | silence_duration: 1.50
`;
  assert.deepEqual(parseVolumeStats(stderr), { meanDb: -18.4, maxDb: -1.2 });
  assert.deepEqual(parseSilenceIntervals(stderr, 10), [{ start: 1.25, end: 2.75, duration: 1.5 }]);
});

test("classifyClipRole distinguishes A-roll speech from B-roll", () => {
  assert.equal(
    classifyClipRole({ hasAudio: false, meanDb: null, silenceRatio: 1, duration: 8, folderHint: "raw" }).role,
    "b-roll",
  );
  assert.equal(
    classifyClipRole({ hasAudio: true, meanDb: -19, silenceRatio: 0.2, duration: 15, folderHint: "b-roll" }).role,
    "b-roll",
  );
  assert.equal(
    classifyClipRole({ hasAudio: true, meanDb: -18, silenceRatio: 0.25, duration: 22, folderHint: "raw" }).role,
    "a-roll",
  );
  assert.equal(
    classifyClipRole({ hasAudio: true, meanDb: -48, silenceRatio: 0.85, duration: 10, folderHint: "raw" }).role,
    "b-roll",
  );
});

test("reference scene parsing and pacing summary compute shot lengths", () => {
  const stderr = `
[Parsed_showinfo_1] n: 12 pts_time:2.100
[Parsed_showinfo_1] n: 40 pts_time:4.500
[Parsed_showinfo_1] n: 41 pts_time:4.600
[Parsed_showinfo_1] n: 90 pts_time:7.000
`;
  const cuts = parseSceneCutTimes(stderr);
  assert.deepEqual(cuts, [2.1, 4.5, 4.6, 7]);
  const shots = buildShotList(cuts, 10);
  assert.equal(shots.length, 4); // 4.6 is merged because < 0.35s after 4.5
  const pacing = summarizePacing(shots, 10);
  assert.equal(pacing.shotCount, 4);
  assert.equal(pacing.avgShotSeconds, 2.5);
  assert.equal(pacing.pacingStyle, "moderate");
});

test("beat detector recovers 120 BPM pulse from synthetic audio", () => {
  const sampleRate = 16000;
  const durationSec = 8;
  const samples = new Float32Array(sampleRate * durationSec);
  // Click every 0.5 seconds (120 BPM)
  for (let beat = 0; beat < durationSec * 2; beat += 1) {
    const start = Math.floor(beat * 0.5 * sampleRate);
    for (let i = 0; i < 400 && start + i < samples.length; i += 1) {
      samples[start + i] = Math.sin(i * 0.3) * Math.exp(-i / 120);
    }
  }
  const { onset } = computeOnsetEnvelope(samples);
  const { bpm, lagFrames } = estimateBpmFromEnvelope(onset, { minBpm: 80, maxBpm: 160 });
  assert.ok(bpm >= 115 && bpm <= 125, `Expected ~120 BPM, got ${bpm}`);
  const grid = buildBeatGrid(onset, lagFrames, durationSec);
  assert.ok(grid.beats.length >= 14 && grid.beats.length <= 18);
  assert.ok(grid.downbeats.length >= 4);
});

test("detectDrumHitsAndRolls finds rapid drum-roll clusters", () => {
  const sampleRate = 16000;
  const durationSec = 5;
  const samples = new Float32Array(sampleRate * durationSec);
  // Single hit at 1.0s, then a 4-hit drum roll at 2.0, 2.38, 2.76, 3.14s
  const hitTimes = [1.0, 2.0, 2.38, 2.76, 3.14];
  for (const t of hitTimes) {
    const start = Math.floor(t * sampleRate);
    for (let i = 0; i < 600 && start + i < samples.length; i += 1) {
      samples[start + i] = Math.sin(i * 0.04) * Math.exp(-i / 180);
    }
  }
  const { drumHits, drumRolls } = detectDrumHitsAndRolls(samples, samples);
  assert.ok(drumHits.length >= 5, `Expected at least 5 drum hits, got ${drumHits.length}`);
  assert.equal(drumRolls.length, 1);
  assert.equal(drumRolls[0].hitCount, 4);
});

test("detectHardwareProfile picks platform-appropriate encoder", () => {
  const mac = detectHardwareProfile({
    platform: "darwin",
    cpus: 10,
    encodersText: " V..... h264_videotoolbox ",
    hasNvidiaSmi: false,
    hasDriRender: false,
  });
  assert.equal(mac.videoCodec, "h264_videotoolbox");

  const nv = detectHardwareProfile({
    platform: "linux",
    cpus: 16,
    encodersText: " V..... h264_nvenc ",
    hasNvidiaSmi: true,
    hasDriRender: false,
  });
  assert.equal(nv.videoCodec, "h264_nvenc");

  const cpu = detectHardwareProfile({
    platform: "linux",
    cpus: 8,
    encodersText: " V..... libx264 ",
    hasNvidiaSmi: false,
    hasDriRender: false,
  });
  assert.equal(cpu.videoCodec, "libx264");
});
