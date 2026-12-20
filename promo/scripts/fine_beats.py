import json
import numpy as np
import librosa

y, sr = librosa.load("work/music.wav", sr=22050, mono=True)

def fine_analyze(name, t0, t1, start_bpm=129.0):
    print(f"\n================ {name} ({t0:.2f}s .. {t1:.2f}s) ================")
    seg = y[int(t0 * sr):int(t1 * sr)]
    hop = 256
    oe = librosa.onset.onset_strength(y=seg, sr=sr, hop_length=hop)
    times = librosa.frames_to_time(np.arange(len(oe)), sr=sr, hop_length=hop) + t0

    # Peak picking on onset envelope
    peaks = librosa.util.peak_pick(oe, pre_max=6, post_max=6, pre_avg=10, post_avg=10, delta=1.5, wait=8)
    print("Strong onset peaks (abs_s | rel_s | strength):")
    for p in peaks:
        if oe[p] >= 3.5:
            print(f"  abs={times[p]:7.3f}s  rel={times[p]-t0:6.3f}s  str={oe[p]:5.2f}")

    # Beat track with start_bpm=129 and tightness
    tempo, bf = librosa.beat.beat_track(onset_envelope=oe, sr=sr, hop_length=hop, start_bpm=start_bpm, tightness=100)
    t_val = float(tempo[0]) if hasattr(tempo, "__len__") else float(tempo)
    bt = librosa.frames_to_time(bf, sr=sr, hop_length=hop) + t0
    print(f"Detected tempo (hint {start_bpm}): {t_val:.2f} BPM, {len(bt)} beats")
    diffs = np.diff(bt)
    if len(diffs):
        print(f"Median beat interval: {np.median(diffs):.4f}s ({60/np.median(diffs):.2f} BPM)")
    print("Beat grid (idx | abs_s | rel_s | dt | onset_str):")
    for i, b in enumerate(bt):
        dt = b - bt[i-1] if i > 0 else 0.0
        idx = min(len(oe)-1, int(round((b - t0) * sr / hop)))
        local_max = float(np.max(oe[max(0, idx-2):min(len(oe), idx+3)]))
        print(f"  {i:2d}: abs={b:7.3f}s  rel={b-t0:6.3f}s  dt={dt:5.3f}s  str={local_max:5.2f}")
    return t_val, bt.tolist()

fine_analyze("CANDIDATE B (Riser -> 2:56 Drop)", 171.5, 198.5, 129.0)
fine_analyze("CANDIDATE A (0:55 Melody Drop)", 49.0, 76.0, 129.0)
