#!/usr/bin/env bash
set -euo pipefail

BUCKET="${R2_BUCKET:-reflect-media}"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)/backend/data/annotated/tat"

echo "Uploading TAT images from $SRC_DIR to R2 bucket '$BUCKET' (prefix: media/tat/)..."
count=0
for file in "$SRC_DIR"/*; do
  [ -f "$file" ] || continue
  name="$(basename "$file")"
  ext="$(echo "${name##*.}" | tr '[:upper:]' '[:lower:]')"
  case "$ext" in
    jpg|jpeg) mime="image/jpeg" ;;
    png) mime="image/png" ;;
    webp) mime="image/webp" ;;
    *) mime="application/octet-stream" ;;
  esac
  npx wrangler r2 object put "$BUCKET/media/tat/$name" \
    --file="$file" \
    --content-type="$mime" \
    --cache-control="public, max-age=31536000, immutable" \
    --remote
  count=$((count + 1))
done
echo "Done! Uploaded $count files to $BUCKET/media/tat/."
