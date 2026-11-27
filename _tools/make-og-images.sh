#!/usr/bin/env bash
# 링크 미리보기(og:image) JPEG 생성
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=assets/og
SRGB="/System/Library/ColorSync/Profiles/sRGB Profile.icc"
mkdir -p "$OUT"

make() {
  [ -f "$2" ] && return
  sips -s format jpeg -s formatOptions 75 -Z 1200 -m "$SRGB" "$1" --out "$2" >/dev/null
  echo "  ✓ $2 ($(( $(stat -f%z "$2") / 1024 ))KB)"
}

for banner in assets/att/*/banner.*; do
  make "$banner" "$OUT/$(basename "$(dirname "$banner")").jpg"
done

home=$(sed -n 's/^- file: *//p' _data/show_window.yml | head -1)
[ -n "$home" ] && make "assets/images/show-window/$home" "$OUT/home.jpg"
echo "완료"
