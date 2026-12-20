#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

FFMPEG="/opt/homebrew/bin/ffmpeg"
FFPROBE="/opt/homebrew/bin/ffprobe"

MUSIC_START="172.00"
DURATION="26.20"
FADE_IN="0.30"
FADE_OUT="1.50"
FADE_OUT_START="24.70"

mkdir -p work/frames out/frames

echo "[1/3] Extracting, fading, and EBU R128 normalizing music (${MUSIC_START}s + ${DURATION}s)..."
python3 scripts/process_audio.py \
  assets/music-source.mp4 \
  work/audio_cut.wav \
  "$MUSIC_START" "$DURATION" "$FADE_IN" "$FADE_OUT_START" "$FADE_OUT"

echo "[2/3] Rendering deterministic 1080x1920 @ 30fps frames..."
node scripts/render_frames.js

echo "[3/3] Muxing H.264 yuv420p + AAC 192k -> out/purjam-promo.mp4..."
"$FFMPEG" -y -v error \
  -framerate 30 \
  -i work/frames/frame_%04d.png \
  -i work/audio_cut.wav \
  -c:v libx264 -profile:v high -level 4.2 \
  -pix_fmt yuv420p -crf 17 -preset medium \
  -r 30 \
  -c:a aac -b:a 192k -ar 44100 -ac 2 \
  -shortest -movflags +faststart \
  out/purjam-promo.mp4

echo "Done! Output details:"
"$FFPROBE" -v error -show_entries format=duration,size,bit_rate -show_entries stream=codec_name,width,height,pix_fmt,r_frame_rate,bit_rate,sample_rate,channels -of compact out/purjam-promo.mp4
