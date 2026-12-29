#!/usr/bin/env bash
set -euo pipefail

BUCKET="${R2_BUCKET:-reflect-media}"
SRC_DIR="$(cd "$(dirname "$0")/.." && pwd)/backend/data/oir/pages"

echo "Uploading OIR booklet pages from $SRC_DIR to R2 bucket '$BUCKET' (prefix: media/oir/pages/)..."
count=0
for file in "$SRC_DIR"/*.webp; do
  [ -f "$file" ] || continue
  name="$(basename "$file")"
  npx wrangler r2 object put "$BUCKET/media/oir/pages/$name" \
    --file="$file" \
    --content-type="image/webp" \
    --cache-control="public, max-age=31536000, immutable" \
    --remote
  count=$((count + 1))
done
echo "Done! Uploaded $count OIR page images to $BUCKET/media/oir/pages/."
