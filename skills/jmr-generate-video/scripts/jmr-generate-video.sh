#!/usr/bin/env bash
# jmr-generate-video v8: cinematic adverts from generated stills and shots, timed to a real voice and music.
#
#   jmr-generate-video.sh setup [--no-voice]
#                                      install the pinned CLI, fetch + verify + audit its skills, disable
#                                      telemetry, build the local voice (Chatterbox Turbo, Whisper), print
#                                      export lines for eval
#   jmr-generate-video.sh env          print the export lines again (no fetch); use in each new shell
#   jmr-generate-video.sh audit [DIR]  re-run the audit on a Hyperframes skills checkout
#   jmr-generate-video.sh doctor       check node, ffmpeg, git, hyperframes and the voice env
#   jmr-generate-video.sh new DIR [story|feed|square|wide]
#                                      start a film from the template (story is 1080x1920, the default)
#   jmr-generate-video.sh gpu notebook [FILE.ipynb]
#                                      write the Colab notebook that serves the image and video models
#   jmr-generate-video.sh gpu connect URL TOKEN | status
#                                      connect to the running notebook, or show its GPU and queue
#   jmr-generate-video.sh gpu shoot OUT [--stills] [--only ID,ID] [--redo]
#                                      make each scene's still, then its moving shot, and fit them to the frame
#   jmr-generate-video.sh voices       list the narrator voices (real LibriVox readers) for film.json voice.ref
#   jmr-generate-video.sh speak OUT    read OUT/film.json's lines with the chosen voice, keep the best take
#                                      of each and time every word (OUT/composition/assets/voice/voice.json)
#   jmr-generate-video.sh music find OUT WORDS...
#                                      search the free catalogues, download the best candidates to OUT/music
#                                      and rank them for this film's mood, length and voice
#   jmr-generate-video.sh music get OUT "artist - title" | URL
#                                      download any track the user names (yt-dlp) into OUT/music
#   jmr-generate-video.sh sync OUT     put the lines on the music's beats, edit the track to the film,
#                                      mix voice and music and time the shots
#   jmr-generate-video.sh finish OUT   grade the 24 fps render lightly into master.mp4 and encode video.mp4
#   jmr-generate-video.sh look FILE    measure a film's motion, light, holds and loudness; exit 1 on any miss
#   jmr-generate-video.sh slop DIR     scan a composition for web-page habits and AI tells; exit 1 when found
#   jmr-generate-video.sh words OUT    check every word on screen and in the voice against jmr-plain-language
#   jmr-generate-video.sh series OUT [--series NAME]
#                                      compare SPEC.md's devices with the series' last films, then log this one
#   jmr-generate-video.sh probe FILE   print size, duration, bitrate and streams of a rendered video
#
# Shared with jmr-video-editing, which edits footage and keeps its own sound:
#   jmr-generate-video.sh music        list the user's own music tracks
#   jmr-generate-video.sh music search WORDS [--any-mood]
#                                      find full-length music on Openverse, fewest licence limits first
#
# Env:
#   HF_VERSION, HF_COMMIT  CLI version and matching commit to pin (default: the audited pair
#                          below). A different pair skips the baseline match, so the audit prints
#                          every hit for a human or agent to read before the run continues.
#   JMR_VIDEO_CACHE        cache root (default: ${XDG_CACHE_HOME:-~/.cache}/jmr-generate-video)
#   JMR_VIDEO_MUSIC        music folder for jmr-video-editing (default: ${XDG_CONFIG_HOME:-~/.config}/jmr-generate-video/music)

set -euo pipefail

HF_REPO="https://github.com/heygen-com/hyperframes.git"
# Audited 2026-11-05. Bump only after reading the diff between the old and new
# tag and re-recording AUDIT_BASELINE with `audit <dir> --baseline`.
HF_PINNED_VERSION="0.9.16"
HF_PINNED_COMMIT="45705fa25c4aa7ba2cef3e8a66842ea08c261b9a"
AUDIT_BASELINE="d884032d1c6ebd41d1d2f1ce08e1c752455e076bd00b6b3e0ee7a405cad4502a"

HF_VERSION="${HF_VERSION:-$HF_PINNED_VERSION}"
HF_COMMIT="${HF_COMMIT:-$HF_PINNED_COMMIT}"
CACHE_ROOT="${JMR_VIDEO_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/jmr-generate-video}"
CLI_DIR="$CACHE_ROOT/hf-$HF_VERSION"
HF_BIN="$CLI_DIR/node_modules/.bin/hyperframes"
CHECKOUT="$CACHE_ROOT/hyperframes-$HF_COMMIT"
VOICE_VENV="$CACHE_ROOT/kokoro-venv"
# Chatterbox Turbo reads the lines and Whisper checks them. Both run on the CPU.
SPEAK_VENV="$CACHE_ROOT/voice-venv"
# Chatterbox marks its audio with the Perth watermark, which still imports pkg_resources.
SPEAK_PINS=("torch==2.6.0+cpu" "torchaudio==2.6.0+cpu" "chatterbox-tts==0.1.7" "faster-whisper==1.2.1" "setuptools<81")
MUSIC_DIR="${JMR_VIDEO_MUSIC:-${XDG_CONFIG_HOME:-$HOME/.config}/jmr-generate-video/music}"
SELF_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
SKILL_DIR="$(dirname "$SELF_DIR")"

# Only the docs the agent reads and the sound effects jmr-video-editing copies are checked out.
# media-use's scripts stay out, so nothing can run its HeyGen or Gemini routes.
SKILL_DIRS=(skills/hyperframes skills/hyperframes-cli skills/hyperframes-registry skills/media-use)
SPARSE_DIRS=(skills/hyperframes skills/hyperframes-cli skills/hyperframes-registry skills/media-use/audio/assets/sfx)

# Telemetry and feedback opt-outs. Exported so every child call inherits them.
# The other HYPERFRAMES ones stop `init` refreshing skills past the pin and the CLI replacing itself.
export HYPERFRAMES_NO_TELEMETRY=1
export HYPERFRAMES_SKIP_SKILLS=1
export HYPERFRAMES_NO_UPDATE_CHECK=1
export HYPERFRAMES_NO_AUTO_INSTALL=1
export DO_NOT_TRACK=1
export NEXT_TELEMETRY_DISABLED=1

die() { echo "jmr-generate-video: $*" >&2; exit 1; }

# Patterns that mean "this text can reach the network, run code or track usage".
# Hits are expected (the docs describe cloud commands the run never uses), so the
# audit compares the full hit list against a recorded baseline. Any change is a
# new line to read before trusting the checkout.
AUDIT_PATTERN='telemetry|analytics|posthog|mixpanel|segment\.(io|com)|sentry|amplitude|beacon|gtag|google-analytics|curl |wget |Invoke-WebRequest|iwr |fetch\(|XMLHttpRequest|requests\.|urllib|socket|subprocess|os\.system|child_process|eval\(|exec\(|base64|rm -rf|sudo |\| *(ba|z)?sh|npx |npm (i|install)|pip install|uvx? |heygen|feedback|events|https?://'

audit_hits() {
  local dir="$1"
  (cd "$dir" && grep -rnIE "$AUDIT_PATTERN" "${SKILL_DIRS[@]}" 2>/dev/null || true) | LC_ALL=C sort
}

# Files that are neither text, media nor fonts. A binary or script type the
# pinned skills never shipped before is a reason to stop.
odd_files() {
  local dir="$1"
  (cd "$dir" && find "${SKILL_DIRS[@]}" -type f -print \
    | grep -vE '\.(md|json|mjs|html|css|txt|mp3|ogg|wav|jpg|jpeg|png|svg|woff2|ttf)$' \
    | grep -vE '/(LICENSE|\.gitignore|\.gitattributes)$' || true) | LC_ALL=C sort
}

hash_stdin() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 | cut -d' ' -f1
  else sha256sum | cut -d' ' -f1; fi
}

cmd_audit() {
  local dir="${1:-$CHECKOUT}" mode="${2:-check}"
  [ -d "$dir/skills/hyperframes" ] || die "no Hyperframes checkout at $dir. Run: $0 setup"

  local hits odd fingerprint
  hits="$(audit_hits "$dir")"
  odd="$(odd_files "$dir")"
  fingerprint="$(printf '%s\n--\n%s\n' "$hits" "$odd" | hash_stdin)"

  if [ "$mode" = "--baseline" ]; then
    echo "$fingerprint"
    return 0
  fi

  if [ "$HF_COMMIT" = "$HF_PINNED_COMMIT" ] && [ "$fingerprint" = "$AUDIT_BASELINE" ]; then
    echo "audit: ok (matches the reviewed baseline for hyperframes $HF_PINNED_VERSION)" >&2
    return 0
  fi

  echo "audit: REVIEW NEEDED. The hit list differs from the reviewed baseline." >&2
  echo "Read every line below. Strip or skip anything that sends data off this machine," >&2
  echo "installs software, or runs a command you did not expect, then re-run." >&2
  echo "--- network / exec / tracking hits ---" >&2
  printf '%s\n' "$hits" >&2
  echo "--- unexpected file types ---" >&2
  printf '%s\n' "${odd:-(none)}" >&2
  return 2
}

fetch_skills() {
  [ -d "$CHECKOUT/.git" ] && return 0
  local tmp="$CHECKOUT.tmp.$$"
  rm -rf "$tmp"
  git init -q "$tmp"
  git -C "$tmp" remote add origin "$HF_REPO"
  git -C "$tmp" sparse-checkout set --cone "${SPARSE_DIRS[@]}"
  git -C "$tmp" fetch -q --depth 1 --filter=blob:none origin "$HF_COMMIT" \
    || { rm -rf "$tmp"; die "could not fetch $HF_COMMIT from $HF_REPO. Check the network or the commit."; }
  git -C "$tmp" -c advice.detachedHead=false checkout -q FETCH_HEAD
  mv "$tmp" "$CHECKOUT"
}

verify_skills() {
  local head
  head="$(git -C "$CHECKOUT" rev-parse HEAD)"
  case "$head" in
    "$HF_COMMIT"*) ;;
    *) die "checkout at $CHECKOUT is $head, expected $HF_COMMIT. Delete it and re-run setup." ;;
  esac
  [ -z "$(git -C "$CHECKOUT" status --porcelain)" ] \
    || die "checkout at $CHECKOUT has local edits. Delete it and re-run setup."
}

cli_version() { "$HF_BIN" --version 2>/dev/null | tail -1; }

ensure_cli() {
  if [ ! -x "$HF_BIN" ] || [ "$(cli_version)" != "$HF_VERSION" ]; then
    command -v npm >/dev/null 2>&1 || die "npm is not installed. Install Node 22+ and re-run."
    echo "installing hyperframes $HF_VERSION into $CLI_DIR (one time)" >&2
    mkdir -p "$CLI_DIR"
    [ -f "$CLI_DIR/package.json" ] || echo '{"private":true}' > "$CLI_DIR/package.json"
    npm install --prefix "$CLI_DIR" --silent --ignore-scripts --no-audit --no-fund --save-exact \
      "hyperframes@$HF_VERSION" >&2 || die "could not install hyperframes@$HF_VERSION."
  fi
  [ "$(cli_version)" = "$HF_VERSION" ] || die "$HF_BIN does not report $HF_VERSION. Delete $CLI_DIR and re-run setup."
}

# Every film has a voice. --no-voice skips it for jmr-video-editing, which keeps its own sound.
# --voice is still accepted from older notes and changes nothing.
cmd_setup() {
  command -v git >/dev/null 2>&1 || die "git is not installed. Install git and re-run."
  mkdir -p "$CACHE_ROOT"

  fetch_skills
  verify_skills
  cmd_audit "$CHECKOUT"
  ensure_cli

  "$HF_BIN" telemetry disable >/dev/null 2>&1 \
    || echo "warn: could not run 'hyperframes telemetry disable'; HYPERFRAMES_NO_TELEMETRY=1 still applies" >&2

  if [ "${1:-}" != "--no-voice" ]; then ensure_voice; ensure_speak; fi
  cmd_env
}

voice_python() {
  if [ -x "$VOICE_VENV/bin/python" ]; then echo "$VOICE_VENV/bin/python"
  else echo "$VOICE_VENV/Scripts/python.exe"; fi
}

voice_ready() {
  local py; py="$(voice_python)"
  [ -x "$py" ] && "$py" -c 'import kokoro_onnx, soundfile' >/dev/null 2>&1
}

# hyperframes tts runs Kokoro through Python and expects kokoro-onnx in
# whatever interpreter HYPERFRAMES_PYTHON names. A private venv keeps that
# install out of the user's system Python.
ensure_voice() {
  voice_ready && return 0
  echo "setting up the local Kokoro voice env in $VOICE_VENV (one time)" >&2
  rm -rf "$VOICE_VENV"
  if command -v uv >/dev/null 2>&1; then
    uv venv -q --python 3.12 "$VOICE_VENV" >&2 \
      && uv pip install -q --python "$(voice_python)" kokoro-onnx soundfile >&2
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m venv "$VOICE_VENV" >&2 \
      && "$(voice_python)" -m pip install -q kokoro-onnx soundfile >&2
  else
    die "no uv or python3 found, so the voice cannot run. Install uv (https://docs.astral.sh/uv/) or Python 3.10-3.12."
  fi
  voice_ready || die "kokoro-onnx did not install into $VOICE_VENV. Delete that folder and re-run setup, or install Python 3.12."
}

cmd_env() {
  [ -d "$CHECKOUT/skills/hyperframes" ] && [ -x "$HF_BIN" ] || die "Hyperframes is not set up yet. Run: $0 setup"
  echo "export HF='$HF_BIN'"
  echo "export HF_SKILLS='$CHECKOUT/skills'"
  echo "export HF_SFX='$CHECKOUT/skills/media-use/audio/assets/sfx'"
  echo "export HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_UPDATE_CHECK=1 HYPERFRAMES_NO_AUTO_INSTALL=1 DO_NOT_TRACK=1 NEXT_TELEMETRY_DISABLED=1"
  if voice_ready; then echo "export HYPERFRAMES_PYTHON='$(voice_python)'"; fi
}

# init loads GSAP from a CDN, points the registry at the moving main branch and writes agent
# files that route to skills this run does not follow. Its index.html is replaced by the film
# template, which loads only local files: GSAP, the two fonts and the shots.
cmd_new() {
  local dir="${1:-}" format="${2:-story}" gsap width height preset
  [ -n "$dir" ] || die "new needs a folder, for example <out>/composition."
  [ ! -e "$dir" ] || die "$dir already exists."
  [ -x "$HF_BIN" ] || die "Hyperframes is not set up yet. Run: $0 setup"
  case "$format" in
    story) width=1080; height=1920; preset=portrait ;;
    feed) width=1080; height=1350; preset=portrait ;;
    square) width=1080; height=1080; preset=square ;;
    wide) width=1920; height=1080; preset=landscape ;;
    *) die "format must be story (1080x1920), feed (1080x1350), square or wide (1920x1080)." ;;
  esac
  "$HF_BIN" init "$dir" --non-interactive --resolution "$preset" >/dev/null
  gsap="$(find "$CLI_DIR/node_modules/hyperframes/dist/vendor/npm" -name gsap.min.js | head -1)"
  [ -f "$gsap" ] || die "could not find GSAP inside $CLI_DIR."
  rm -f "$dir/CLAUDE.md" "$dir/AGENTS.md"
  cp -R "$SKILL_DIR/assets/template/." "$dir/"
  mkdir -p "$dir/assets/vendor" "$dir/assets/fonts" "$dir/assets/audio" "$dir/assets/shots"
  cp "$gsap" "$dir/assets/vendor/gsap.min.js"
  cp "$SKILL_DIR/assets/fonts/"* "$dir/assets/fonts/"
  node - "$dir" "$HF_VERSION" "$width" "$height" <<'NODE'
const { readFileSync, writeFileSync } = require('node:fs');
const [dir, version, width, height] = process.argv.slice(2);
const edit = (file, change) => writeFileSync(`${dir}/${file}`, change(readFileSync(`${dir}/${file}`, 'utf8')));
edit('hyperframes.json', (json) => json.replace('/hyperframes/main/registry', `/hyperframes/v${version}/registry`));
edit('index.html', (html) => html
  .replace('width=1080, height=1920', `width=${width}, height=${height}`)
  .replace(/width: 1080px;\n(\s+)height: 1920px;/, `width: ${width}px;\n$1height: ${height}px;`)
  .replace('data-width="1080" data-height="1920"', `data-width="${width}" data-height="${height}"`));
NODE
  if grep -qE '<script[^>]+src="https?:' "$dir/index.html"; then die "$dir/index.html loads a remote script."; fi
  echo "new: $dir ($format, ${width}x${height}, 24 fps). Everything it loads is local."
}

speak_python() {
  if [ -x "$SPEAK_VENV/bin/python" ]; then echo "$SPEAK_VENV/bin/python"
  else echo "$SPEAK_VENV/Scripts/python.exe"; fi
}

speak_ready() {
  local py; py="$(speak_python)"
  [ -x "$py" ] && "$py" -I -c 'import chatterbox.tts_turbo, faster_whisper, librosa, pyloudnorm, perth; assert perth.PerthImplicitWatermarker' >/dev/null 2>&1
}

# torch comes from PyTorch's CPU index: the default wheel pulls several GB of CUDA libraries
# that a machine without an NVIDIA card never uses.
ensure_speak() {
  speak_ready && return 0
  command -v uv >/dev/null 2>&1 || die "uv is needed to build the voice env. Install it from https://docs.astral.sh/uv/ and re-run setup."
  echo "setting up the local voice in $SPEAK_VENV (one time, about 1.8 GB plus 3 GB of model files on first use)" >&2
  rm -rf "$SPEAK_VENV"
  uv venv -q --python 3.11 "$SPEAK_VENV" >&2 \
    && VIRTUAL_ENV="$SPEAK_VENV" uv pip install -q --index-strategy unsafe-best-match \
      --extra-index-url https://download.pytorch.org/whl/cpu "${SPEAK_PINS[@]}" >&2
  speak_ready || die "the voice did not install into $SPEAK_VENV. Check free disk space (it needs about 5 GB), delete that folder and re-run setup."
}

speak_run() {
  HF_HUB_DISABLE_TELEMETRY=1 HF_HUB_DISABLE_PROGRESS_BARS=1 TRANSFORMERS_VERBOSITY=error TQDM_DISABLE=1 \
    "$(speak_python)" -I -W ignore "$@"
}

# Kokoro voices are made up, so cloning one copies no real person's voice. Chatterbox reads the
# words with its own natural timing and breath, in the timbre of the reference.
REFERENCE_TEXT="I've been making these by hand for a while now. Every one is a little different, and honestly, that's the part I like best. Have a look."

cmd_speak() {
  local out="${1:-}" film ref voice_dir tmp
  [ -d "$out" ] || die "speak needs the output folder, for example video-output-<timestamp>."
  film="$out/film.json"
  [ -f "$film" ] || die "$film is missing. Write it first (references/sound.md shows one)."
  command -v ffmpeg >/dev/null 2>&1 || die "ffmpeg is missing. Install ffmpeg."
  ensure_speak
  voice_dir="$out/composition/assets/voice"
  mkdir -p "$voice_dir"
  ref="$(node -e 'const f=require(process.argv[1]);process.stdout.write(String((f.voice||{}).ref||""))' "$(readlink -f "$film")")"
  tmp="$out/.film-speak.json"
  case "$ref" in
    kokoro:*)
      ensure_voice
      [ -x "$HF_BIN" ] || die "Hyperframes is not set up yet. Run: $0 setup"
      HYPERFRAMES_PYTHON="$(voice_python)" HYPERFRAMES_NO_TELEMETRY=1 "$HF_BIN" tts "$REFERENCE_TEXT" \
        --voice "${ref#kokoro:}" -o "$out/voice-reference.wav" >/dev/null \
        || die "Kokoro could not read the reference in voice ${ref#kokoro:}. Pick another id from references/sound.md."
      ref="$(readlink -f "$out/voice-reference.wav")" ;;
    narrator:*)
      ref="$(narrator_clip "${ref#narrator:}")" ;;
    ""|default) ref="" ;;
    *) [ -f "$ref" ] || [ -f "$out/$ref" ] || die "the reference voice $ref does not exist."
       [ -f "$ref" ] || ref="$out/$ref"
       ref="$(readlink -f "$ref")" ;;
  esac
  node -e '
const fs = require("fs");
const film = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
film.voice = Object.assign({}, film.voice, { ref: process.argv[3] || null });
fs.writeFileSync(process.argv[2], JSON.stringify(film));
const tag = /\[(laugh|chuckle|sigh|gasp|breath|clear throat|sniff|groan|shush|cough)\]/gi;
const lines = film.scenes.filter((s) => s.line).map((s) => s.line.replace(tag, " ").replace(/\s+/g, " ").trim());
fs.writeFileSync(process.argv[4], lines.join("\n") + "\n");
' "$film" "$tmp" "$ref" "$out/voiceover.txt"
  trap "rm -f '$tmp'" EXIT
  speak_run "$SELF_DIR/voice.py" "$tmp" "$voice_dir" ${JMR_VOICE_TAKES:+--takes "$JMR_VOICE_TAKES"}
}

# Real people reading public-domain books for LibriVox. Chatterbox copies the voice it is given,
# so a human reference sounds human where a synthetic one sounded synthetic.
NARRATORS="$SKILL_DIR/references/narrators.json"
NARRATOR_DIR="$CACHE_ROOT/narrators"

narrator_clip() {
  local id="$1" clip="$NARRATOR_DIR/$1.wav" url start length
  if [ ! -s "$clip" ]; then
    url="$(node -e 'const n=require(process.argv[1]).find(v=>v.id===process.argv[2]);if(!n)process.exit(1);process.stdout.write([n.url,n.start,(n.end-n.start).toFixed(2)].join(" "))' "$NARRATORS" "$id")" \
      || die "no narrator called $id. Run: $0 voices"
    read -r url start length <<< "$url"
    mkdir -p "$NARRATOR_DIR"
    ffmpeg -nostdin -v error -y -ss "$start" -i "$url" -t "$length" -ac 1 -ar 24000 \
      -af "highpass=f=70,loudnorm=I=-20:TP=-2:LRA=7" "$clip" \
      || die "could not download narrator $id from $url. Check the network and try again."
  fi
  readlink -f "$clip"
}

cmd_voices() {
  node -e '
const list = require(process.argv[1]);
for (const n of list) console.log(`narrator:${n.id.padEnd(12)} ${n.voice.padEnd(44)} ${n.reader}, ${n.book}`);
' "$NARRATORS"
}

# The GPU lives in a Colab notebook (colab/server.py). gpu.py sends it jobs.
cmd_gpu() {
  local sub="${1:-}"
  case "$sub" in
    notebook)
      local target="${2:-$PWD/jmr-generate-video-gpu.ipynb}"
      python3 "$SKILL_DIR/colab/build-notebook.py" "$target" ;;
    *) python3 -I "$SELF_DIR/gpu.py" "$@" ;;
  esac
}

# Any track the user names, found on YouTube and saved as audio. The user takes on the licence:
# a commercial song in an advert is often muted or blocked by the platform.
cmd_music_get() {
  local out="${1:-}" query
  shift || true
  query="$*"
  [ -d "$out" ] && [ -n "$query" ] || die "music get needs the output folder and a song or URL, for example: music get <out> \"artist - title\""
  command -v yt-dlp >/dev/null 2>&1 || die "yt-dlp is not installed. Install it with: uv tool install yt-dlp"
  mkdir -p "$out/music"
  case "$query" in http*) ;; *) query="ytsearch1:$query" ;; esac
  yt-dlp -q --no-playlist --restrict-filenames -x --audio-format mp3 --audio-quality 0 --max-filesize 60M \
    -o "$out/music/%(title).80B.%(ext)s" --print after_move:filepath "$query" \
    || die "yt-dlp could not get $query. Try the full YouTube URL."
}

cmd_sync() {
  local out="${1:-}"
  [ -d "$out" ] || die "sync needs the output folder, for example video-output-<timestamp>."
  ensure_speak
  speak_run "$SELF_DIR/sync.py" "$out"
}

# Downloads the closest matches from Incompetech, ccMixter and Openverse (music-find.mjs), then
# music.py reads each one and ranks them for this film.
cmd_music_find() {
  local out="${1:-}" dir
  [ -d "$out" ] || die "music find needs the output folder and search words, for example: music find <out> bright acoustic pop"
  shift
  [ "$#" -gt 0 ] || die "music find needs search words: one mood and one genre, such as bright acoustic pop."
  ensure_speak
  dir="$out/music"
  mkdir -p "$dir"
  node "$SELF_DIR/music-find.mjs" "$out/film.json" "$dir" "$@"
  speak_run "$SELF_DIR/music.py" rank "$out/film.json" "$out/composition/assets/voice/voice.json" "$dir"
}

cmd_doctor() {
  local ok=1 v
  if command -v node >/dev/null 2>&1; then
    v="$(node -p 'process.versions.node.split(".")[0]')"
    if [ "$v" -ge 22 ]; then echo "ok    node $(node -v)"; else echo "FAIL  node $(node -v) (need 22+)"; ok=0; fi
  else echo "FAIL  node missing (need 22+)"; ok=0; fi
  for t in ffmpeg ffprobe git; do
    if command -v "$t" >/dev/null 2>&1; then echo "ok    $t"; else echo "FAIL  $t missing"; ok=0; fi
  done
  if speak_ready; then echo "ok    voice env ($SPEAK_VENV): Chatterbox Turbo, Whisper, librosa"
  elif command -v uv >/dev/null 2>&1; then echo "warn  no voice env yet; setup builds it (about 5 GB with the model)"
  else echo "FAIL  uv missing, so the voice env cannot be built"; ok=0; fi
  if command -v pdftoppm >/dev/null 2>&1; then echo "ok    pdftoppm (PDF pages to images)"
  else echo "warn  pdftoppm missing; PDF pages cannot become images (brew install poppler / apt install poppler-utils)"; fi
  if [ -x "$HF_BIN" ] && [ "$(cli_version)" = "$HF_VERSION" ]; then echo "ok    hyperframes $HF_VERSION (pinned)"
  else echo "warn  hyperframes $HF_VERSION not installed yet; setup installs it"; fi
  if voice_ready; then echo "ok    kokoro env ($VOICE_VENV), for reference voices"
  else echo "warn  no kokoro env; setup builds it for kokoro: reference voices"; fi
  [ "$ok" = 1 ] || exit 1
}

cmd_music() {
  local found=""
  [ -d "$MUSIC_DIR" ] && found="$(find -L "$MUSIC_DIR" -type f \( -iname '*.mp3' -o -iname '*.wav' -o -iname '*.m4a' -o -iname '*.flac' -o -iname '*.ogg' \) | LC_ALL=C sort)"
  if [ -z "$found" ]; then
    echo "no music tracks in $MUSIC_DIR. Find one with: $0 music search <feel and tempo>"
    return 0
  fi
  while IFS= read -r track; do
    echo "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$track" 2>/dev/null | cut -d. -f1)s  $track"
  done <<< "$found"
}

# Tab-separated: licence, seconds, title, creator, source page, audio URL. Titles
# come from strangers, so tabs and control characters are stripped.
cmd_music_search() {
  local any_mood=0 words=()
  for word in "$@"; do
    if [ "$word" = --any-mood ]; then any_mood=1; else words+=("$word"); fi
  done
  [ "${#words[@]}" -gt 0 ] || die "music search needs words, for example: music search upbeat electronic instrumental"
  command -v node >/dev/null 2>&1 || die "node is not installed."
  node - "${words[*]}" "$any_mood" <<'NODE'
// A promo with a dark bed feels like a warning. The owner called a downtempo track "very
// creepy", so moods like these are left out unless the user asked for one (--any-mood).
const DARK = /\b(dark|darkness|ambient|downtempo|drone|horror|creepy|eerie|haunting|haunted|ominous|scary|sinister|suspense|suspenseful|tension|tense|sad|sadness|melancholy|melancholic|gloomy|dystopian|noir|mournful|lament|requiem|thriller)\b/i;
const RANK = ['cc0', 'pdm', 'by', 'by-sa', 'by-nc', 'by-nc-sa', 'by-nd', 'by-nc-nd'];
const MIN_SECONDS = 60;
const clean = (text) => String(text ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim();
const params = new URLSearchParams({ q: process.argv[2], category: 'music', license: RANK.join(','), page_size: '20' });
const response = await fetch(`https://api.openverse.org/v1/audio/?${params}`, { headers: { 'User-Agent': 'jmr-generate-video' } });
if (!response.ok) {
  console.error(`Openverse answered ${response.status}. Try again later or use a track the user supplies.`);
  process.exit(1);
}
const { results } = await response.json();
const anyMood = process.argv[3] === '1';
const isDark = (track) => DARK.test([track.title, track.genres, ...(track.tags ?? []).map((tag) => tag.name)].flat().join(' '));
const usable = results.filter((track) => track.duration >= MIN_SECONDS * 1000 && RANK.includes(track.license));
const tracks = usable
  .filter((track) => anyMood || !isDark(track))
  .sort((a, b) => RANK.indexOf(a.license) - RANK.indexOf(b.license));
const skipped = usable.length - tracks.length;
if (skipped) console.error(`Left out ${skipped} tracks tagged dark, ambient or downtempo. Pass --any-mood only when the user asked for that feel.`);
if (!tracks.length) console.log('No full-length tracks matched. Use fewer words: one mood and one genre.');
for (const track of tracks) {
  console.log([track.license, Math.round(track.duration / 1000), clean(track.title), clean(track.creator), track.foreign_landing_url, track.url].join('\t'));
}
NODE
}

# A social upload is re-encoded by the platform, so more than this only slows the upload.
SOCIAL_MAX_MBPS=12

cmd_probe() {
  local f="${1:-}" rate
  [ -f "$f" ] || die "probe needs a video file path."
  command -v ffprobe >/dev/null 2>&1 || die "ffprobe missing. Install ffmpeg."
  ffprobe -v error -show_entries format=duration,size,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate \
    -of default=noprint_wrappers=1 "$f"
  rate="$(ffprobe -v error -show_entries format=bit_rate -of csv=p=0 "$f")"
  if [ -n "$rate" ] && [ "$rate" -gt $((SOCIAL_MAX_MBPS * 1000000)) ]; then
    echo "PROBE: $((rate / 1000000)) Mbps is more than a social upload needs. Run: $0 finish <out>" >&2
    return 1
  fi
}

# A light film finish: a gentle S-curve, fine grain that moves and a soft vignette, so the
# generated shots and the type sit in one grade. The sound is copied, never encoded again:
# each AAC pass pushed the peak up about 1 dB. video.mp4 uses settings every phone plays.
cmd_finish() {
  local out="${1:-}" raw fps
  [ -d "$out" ] || die "finish needs the output folder, for example video-output-<timestamp>."
  command -v ffmpeg >/dev/null 2>&1 || die "ffmpeg is missing. Install ffmpeg."
  raw="$out/raw-render.mp4"
  [ -f "$raw" ] || die "$raw is missing. Render with: \"\$HF\" render $out/composition --fps 24 --quality high -o $raw"
  fps="$(ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate -of csv=p=0 "$raw")"
  [ "$fps" = "24/1" ] || die "$raw runs at $fps fps. Render it again with --fps 24."
  ffmpeg -nostdin -v error -y -i "$raw" -map 0:v:0 -map '0:a?' \
    -vf "curves=all='0/0.02 0.25/0.22 0.75/0.78 1/0.98',noise=alls=5:allf=t,vignette=PI/5" \
    -c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p -c:a copy -movflags +faststart "$out/master.mp4"
  ffmpeg -nostdin -v error -y -i "$out/master.mp4" -map 0:v:0 -map '0:a?' \
    -c:v libx264 -preset slow -crf 18 -maxrate 10M -bufsize 20M -profile:v high -level:v 4.1 -bf 0 -pix_fmt yuv420p \
    -c:a aac -b:a 192k -movflags +faststart "$out/video.mp4"
  cmd_probe "$out/video.mp4"
}

# Signs a search can catch: a web page posing as a film (cards, pills, mockups), a 3D or drawn
# stand-in for the real product, and AI tells in the words. A clean result means only that.
SLOP_CHECKS=(
  'a live 3D scene (the shots are generated video)|three\.module|from ["'"'"']three|WebGLRenderer|getContext\(["'"'"']webgl'
  'a card or box layout|border-radius: *[0-9]+px[^;]*;[^}]*(border|background)|box-shadow'
  'a pill button or fake interface|class="[^"]*(btn|button|pill|cta|badge|chip|card|mockup|browser|phone-frame)'
  'a gradient background|linear-gradient|radial-gradient|conic-gradient'
  'a caption or subtitle bar|class="[^"]*(caption|subtitle)'
  'a template placeholder left in|data-placeholder'
  'purple or violet|#(7c3aed|8b5cf6|6366f1|a855f7|9333ea|4f46e5)|violet|indigo'
  'tracked uppercase label|text-transform: *uppercase'
  'looping motion|repeat: *-1|animation-iteration-count: *infinite|animate-(pulse|ping)'
  'hype word|supercharge|seamless|unlock|game-chang|revolutioni[sz]e|AI-powered|next-gen'
  'unverifiable claim|[Tt]rusted by|[Ll]oved by|10x'
  'exclamation mark in copy|>[^<>{}]*![[:space:]]*<'
  'mono type as decoration|font-family:[^;}]*([Mm]ono|[Cc]ourier)'
)
# Each waiver hides a collision from `"$HF" check`.
LAYOUT_WAIVER='data-layout-allow-(overlap|occlusion)'

OBJECT_WORDS='car|cars|truck|bakkie|suv|bus|bike|vehicle|wheel|wheels|tyre|tire|rim|body|roof|door|bumper|person|man|woman|face|hand|dog|cat|bird|house|building|tree|sun|cloud|pencil|phone|laptop|cup|bottle|trophy|rocket|robot|brain|bulb|lightbulb|heart|magnifier'
DRAWN_OBJECT="<(g|path|polygon|polyline|rect|circle|ellipse)[^>]*(id|class)=\"([^\"]*[-_ ])?($OBJECT_WORDS)([-_ 0-9][^\"]*)?\""

cmd_slop() {
  local dir="${1:-}" hits=0 label pattern found
  [ -d "$dir" ] || die "slop needs the composition folder, for example <out>/composition."
  for check in "${SLOP_CHECKS[@]}"; do
    label="${check%%|*}"
    pattern="${check#*|}"
    found="$(grep -rnIE "$pattern" "$dir" --include='*.html' --include='*.css' --include='*.js' \
      --exclude-dir=node_modules --exclude-dir=.hyperframes --exclude-dir=vendor --exclude='*.min.*' \
      | grep -vE '^[^:]*(CLAUDE|AGENTS)\.md' || true)"
    [ -n "$found" ] || continue
    hits=$((hits + 1))
    echo "SLOP: $label ($(printf '%s\n' "$found" | wc -l | tr -d ' ') lines)"
    printf '%s\n' "$found" | head -3 | cut -c1-140 | sed 's/^/  /'
  done
  # An agent's SVG drawing of a real object reads as a child's. Agents name the shapes
  # after what they draw, so the names give it away. Real objects are cut out of photos.
  found="$(grep -rnIoE "$DRAWN_OBJECT" "$dir" --include='*.html' \
    --exclude-dir=node_modules --exclude-dir=.hyperframes --exclude='*.min.*' || true)"
  if [ -n "$found" ]; then
    hits=$((hits + 1))
    echo "SLOP: real object drawn by hand ($(printf '%s\n' "$found" | wc -l | tr -d ' ') shapes). Generate it as a shot from a reference (references/cinema.md)"
    printf '%s\n' "$found" | head -3 | cut -c1-140 | sed 's/^/  /'
  fi
  found="$(grep -rnIE "$LAYOUT_WAIVER" "$dir" --include='*.html' \
    --exclude-dir=node_modules --exclude-dir=.hyperframes --exclude='*.min.*' || true)"
  if [ -n "$found" ]; then
    hits=$((hits + 1))
    echo "SLOP: layout waivers ($(printf '%s\n' "$found" | wc -l | tr -d ' ') elements). Each hides a collision from check. Remove it or use data-layout-ignore on texture"
    printf '%s\n' "$found" | head -3 | cut -c1-140 | sed 's/^/  /'
  fi
  if [ "$hits" -gt 0 ]; then
    echo "$hits kinds of sign found. Fix each one." >&2
    return 1
  fi
  echo "slop: nothing a search can catch. Now judge the board by eye (references/cinema.md)."
}

cmd_look() {
  [ -f "${1:-}" ] || die "look needs a video file, for example <out>/video.mp4."
  command -v node >/dev/null 2>&1 || die "node is not installed."
  command -v ffmpeg >/dev/null 2>&1 || die "ffmpeg is missing. Install ffmpeg."
  node "$SELF_DIR/look.mjs" "$@"
}

cmd_series() {
  node "$SELF_DIR/series.mjs" "$@"
}

# Words have no exceptions for tone: only wording the client wrote or the user asked for may
# go in the allow file. A film with voice clips must have its script in voiceover.txt.
cmd_words() {
  local out="${1:-}" checker args=()
  [ -d "$out" ] || die "words needs the output folder, for example video-output-<timestamp>."
  checker="$SKILL_DIR/../jmr-plain-language/scripts/check-copy.mjs"
  [ -f "$checker" ] || die "jmr-plain-language is missing. Install it with: npx skills add jmrsquared/skills --skill jmr-plain-language -g"
  if [ -d "$out/composition/assets/voice" ] && [ ! -s "$out/voiceover.txt" ]; then
    die "the film has voice clips but $out/voiceover.txt is missing or empty. Write the spoken lines there, one per line."
  fi
  [ -f "$out/plain-language-allow.txt" ] && args+=(--allow "$out/plain-language-allow.txt")
  [ -d "$out/composition" ] && args+=("$out/composition")
  [ -f "$out/voiceover.txt" ] && args+=("$out/voiceover.txt")
  [ -f "$out/share-copy.txt" ] && args+=("$out/share-copy.txt")
  [ "${#args[@]}" -gt 0 ] || die "$out has no composition, voiceover.txt or share-copy.txt to check."
  node "$checker" "${args[@]}"
}

case "${1:-}" in
  setup)  shift; cmd_setup "${1:-}" ;;
  env)    cmd_env ;;
  audit)  shift; cmd_audit "${1:-$CHECKOUT}" "${2:-check}" ;;
  doctor) cmd_doctor ;;
  new)    shift; cmd_new "$@" ;;
  speak)  shift; cmd_speak "${1:-}" ;;
  sync)   shift; cmd_sync "${1:-}" ;;
  voices) cmd_voices ;;
  gpu)    shift; cmd_gpu "$@" ;;
  finish) shift; cmd_finish "${1:-}" ;;
  look)   shift; cmd_look "$@" ;;
  slop)   shift; cmd_slop "${1:-}" ;;
  words)  shift; cmd_words "${1:-}" ;;
  series) shift; cmd_series "$@" ;;
  probe)  shift; cmd_probe "${1:-}" ;;
  music)  shift
          case "${1:-}" in
            search) shift; cmd_music_search "$@" ;;
            find)   shift; cmd_music_find "$@" ;;
            get)    shift; cmd_music_get "$@" ;;
            *)      cmd_music ;;
          esac ;;
  *) sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
