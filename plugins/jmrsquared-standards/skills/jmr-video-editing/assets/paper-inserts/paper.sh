#!/usr/bin/env bash
# Paper insert helpers for match-cuts. Uses only ffmpeg and makes everything on this machine.
#
#   paper.sh print <picture-or-video> <out.png> [--at <seconds>] [--size 1080x1920] [--sheet <paper-photo>]
#       Prints a picture (or one frame of a video) onto a sheet of paper.
#       The result is the backdrop for insert.html (copy it to <composition>/assets/paper.png).
#   paper.sh plain <out.png> [--size 1080x1920] [--sheet <paper-photo>]
#       A blank sheet, for torn headlines and notes.
#   paper.sh join <out.mp4> <clip>... [--size 1080x1920]
#       Joins clips with hard cuts at 24 fps, scaled to fill the frame. A match-cut is a hard cut:
#       the match comes from where things sit in the two frames, not from a transition.
set -euo pipefail

die() { echo "paper.sh: $*" >&2; exit 1; }
command -v ffmpeg >/dev/null || die "ffmpeg is missing. Install it (apt install ffmpeg) and run this again."

SIZE=1080x1920
AT=""
SEED=7
SHEET_PHOTO=""
ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --size) SIZE="$2"; shift 2 ;;
    --at) AT="$2"; shift 2 ;;
    --seed) SEED="$2"; shift 2 ;;
    --sheet) SHEET_PHOTO="$2"; shift 2 ;;
    *) ARGS+=("$1"); shift ;;
  esac
done
set -- "${ARGS[@]}"
[[ "$SIZE" =~ ^([0-9]+)x([0-9]+)$ ]] || die "--size must look like 1080x1920, got '$SIZE'."
W="${BASH_REMATCH[1]}"
H="${BASH_REMATCH[2]}"

# The sheet's light and shade. A photo of real crumpled paper (--sheet) gives real creases: shoot one or
# generate one on the GPU. Without it the sheet is made here: random grey points on two coarse grids,
# stretched into flat facets and embossed so each facet catches light from the top left. That reads as
# grain and soft folds, not hard crumples.
SHADE_INPUTS=()
if [[ -n "$SHEET_PHOTO" ]]; then
  [[ -f "$SHEET_PHOTO" ]] || die "no paper photo at $SHEET_PHOTO"
  SHADE_INPUTS=(-i "$SHEET_PHOTO")
  SHADE="[1]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},format=gray,gblur=sigma=40[base];[1]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},format=gray[full];[full][base]blend=all_mode=grainextract,eq=contrast=1.5,format=gbrp[shade]"
else
  crumples() {
    echo "color=c=0x808080:s=$1x$2:d=1,format=yuv444p,noise=alls=90:allf=0:all_seed=$3,extractplanes=y,scale=${W}:${H}:flags=bilinear,format=gray"
  }
  SHADE_INPUTS=(-f lavfi -i "$(crumples $((W / 70)) $((H / 70)) "$SEED")" -f lavfi -i "$(crumples $((W / 24)) $((H / 24)) $((SEED + 1)))")
  SHADE="[1][2]blend=all_mode=average,convolution=0m='-3 -2 0 -2 1 2 0 2 3':0rdiv=5:0bias=0,gblur=sigma=1.1,format=gbrp[shade]"
fi
SHEET="color=c=0xf2ede2:s=${W}x${H}:d=1,format=gbrp[sheet]"

cmd_print() {
  local src="${1:-}" out="${2:-}"
  [[ -f "$src" && -n "$out" ]] || die "usage: paper.sh print <picture-or-video> <out.png> [--at <seconds>]"
  local seek=()
  [[ -n "$AT" ]] && seek=(-ss "$AT")
  ffmpeg -hide_banner -loglevel error -y "${seek[@]}" -i "$src" "${SHADE_INPUTS[@]}" -filter_complex "
    ${SHADE};
    ${SHEET};
    [0]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},eq=saturation=0.82:contrast=0.94:brightness=0.02,format=gbrp[ink];
    [sheet][ink]blend=all_mode=multiply[printed];
    [printed][shade]blend=all_mode=softlight,format=rgb24[out]" \
    -map '[out]' -frames:v 1 "$out"
  echo "$out"
}

cmd_plain() {
  local out="${1:-}"
  [[ -n "$out" ]] || die "usage: paper.sh plain <out.png>"
  ffmpeg -hide_banner -loglevel error -y -f lavfi -i "nullsrc=s=16x16:d=1" "${SHADE_INPUTS[@]}" -filter_complex "
    ${SHADE};
    ${SHEET};
    [sheet][shade]blend=all_mode=softlight,format=rgb24[out]" \
    -map '[out]' -frames:v 1 "$out"
  echo "$out"
}

cmd_join() {
  local out="${1:-}"
  shift || true
  [[ -n "$out" && $# -ge 2 ]] || die "usage: paper.sh join <out.mp4> <clip> <clip>..."
  local inputs=() chain="" i=0
  for clip in "$@"; do
    [[ -f "$clip" ]] || die "no clip at $clip"
    inputs+=(-i "$clip")
    chain+="[$i:v]fps=24,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv420p[v$i];"
    i=$((i + 1))
  done
  local pads=""
  for ((j = 0; j < i; j++)); do pads+="[v$j]"; done
  ffmpeg -hide_banner -loglevel error -y "${inputs[@]}" -filter_complex "${chain}${pads}concat=n=${i}:v=1:a=0[out]" \
    -map '[out]' -c:v libx264 -crf 16 -preset medium -pix_fmt yuv420p -movflags +faststart "$out"
  echo "$out"
}

case "${1:-}" in
  print) shift; cmd_print "$@" ;;
  plain) shift; cmd_plain "$@" ;;
  join) shift; cmd_join "$@" ;;
  *) die "use print, plain or join. Run with no arguments past the command to see its usage." ;;
esac
