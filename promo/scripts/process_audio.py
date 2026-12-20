#!/usr/bin/env python3
"""Deterministic two-pass EBU R128 loudness normalization + true-peak limiting."""
import json
import re
import subprocess
import sys

FFMPEG = "/opt/homebrew/bin/ffmpeg"

def main():
    src = sys.argv[1]
    out_wav = sys.argv[2]
    music_start = sys.argv[3]
    duration = sys.argv[4]
    fade_in = float(sys.argv[5])
    fade_out_start = float(sys.argv[6])
    fade_out = float(sys.argv[7])

    tmp_cut = "work/audio_faded.wav"
    # Step 1: Extract segment with fades
    subprocess.run([
        FFMPEG, "-y", "-v", "error",
        "-ss", music_start, "-t", duration,
        "-i", src, "-vn",
        "-af", f"afade=t=in:st=0:d={fade_in},afade=t=out:st={fade_out_start}:d={fade_out}",
        "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2",
        tmp_cut,
    ], check=True)

    # Step 2: Measure loudness (Pass 1)
    p1 = subprocess.run([
        FFMPEG, "-hide_banner", "-i", tmp_cut,
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
        "-f", "null", "-",
    ], capture_output=True, text=True, check=True)

    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p1.stderr, re.DOTALL)
    if not m:
        raise RuntimeError("Could not parse loudnorm pass-1 JSON:\n" + p1.stderr)
    stats = json.loads(m.group(0))

    # Step 3: Two-pass linear loudnorm + brickwall safety limiter (-1.5 dB)
    af = (
        f"loudnorm=I=-14:TP=-1.5:LRA=11:linear=true"
        f":measured_I={stats['input_i']}"
        f":measured_LRA={stats['input_lra']}"
        f":measured_TP={stats['input_tp']}"
        f":measured_thresh={stats['input_thresh']}"
        f":offset={stats['target_offset']}"
        f",alimiter=limit=-1.5dB:level=false:attack=3:release=40"
    )

    subprocess.run([
        FFMPEG, "-y", "-v", "error",
        "-i", tmp_cut,
        "-af", af,
        "-ar", "44100", "-ac", "2",
        "-c:a", "pcm_s16le",
        out_wav,
    ], check=True)

    print(f"Audio normalized: input_i={stats['input_i']} LUFS, input_tp={stats['input_tp']} dBTP -> target -14 LUFS / <= -1.5 dBTP")

if __name__ == "__main__":
    main()
