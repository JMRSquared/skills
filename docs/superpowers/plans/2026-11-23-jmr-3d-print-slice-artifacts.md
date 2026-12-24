# jmr-3d-print slice artifacts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every successful `slice.mjs` run writes a merged STL, plate PNG and view PNG next to the G-code, and prints a fixed stats block that includes those paths.

**Architecture:** Pure helpers in `lib.mjs` (STL write, 3MF parse, software raster PNG). `slice.mjs` calls them after G-code post-process. `SKILL.md` requires the stats handoff.

**Tech Stack:** Node 22, `node:test`, `node:zlib` for PNG/zip inflate. No new npm deps.

## Global Constraints

- Node 22 only; no sharp/canvas/puppeteer
- STL is one merged mesh; PNGs are plate + angled view
- Artifact write failure after G-code → exit 1
- Previews come from the input model, not arranged G-code
- Skill version bump 2.0.0 → 2.1.0

---

### Task 1: STL helpers (TDD)

**Files:** `skills/jmr-3d-print/scripts/lib.mjs`, `lib.test.mjs`

- [x] Failing tests: `writeBinaryStl` round-trips via `parseStl`; `mergeMeshes` concatenates triangle lists
- [x] Implement `writeBinaryStl`, `mergeMeshes`
- [x] Tests pass

### Task 2: Load coloured parts from STL/3MF (TDD)

**Files:** `lib.mjs`, `lib.test.mjs`

- [x] Failing tests: `loadModelParts` on STL → one part filament 1; on `buildOrca3mf` zip → parts keep extruder ids and world transforms
- [x] Implement zip read (store + deflate), `parse3mfParts`, `loadModelParts`
- [x] Tests pass

### Task 3: PNG renderers (TDD)

**Files:** `lib.mjs`, `lib.test.mjs`

- [x] Failing tests: `encodePng` signature/size; `renderPlatePreview` / `renderViewPreview` return 800×800 PNG with non-trivial length and different colours present
- [x] Implement rasterizers + PNG encoder
- [x] Tests pass

### Task 4: Wire `slice.mjs`

**Files:** `slice.mjs`

- [x] After G-code write, write `base.stl`, `base-plate.png`, `base-view.png`
- [x] Extend `printSummary` / JSON with artifact paths; fail if any write fails
- [x] `check` includes sibling paths when files exist

### Task 5: Skill text

**Files:** `SKILL.md`

- [x] Document artifacts + mandatory stats block; bump version to 2.1.0

### Task 6: Verify

- [x] `node --test scripts/lib.test.mjs` all green
