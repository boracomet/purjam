import json
import numpy as np
import librosa

y, sr = librosa.load("work/music.wav", sr=22050, mono=True)
duration = len(y) / sr
print(f"Duration: {duration:.3f}s, sr={sr}")

# Compute onset envelope and beat track
onset_env = librosa.onset.onset_strength(y=y, sr=sr)
tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
beat_times = librosa.frames_to_time(beat_frames, sr=sr)
tempo_val = float(tempo[0]) if hasattr(tempo, "__len__") else float(tempo)
print(f"Global tempo: {tempo_val:.2f} BPM, total beats: {len(beat_times)}")

# Compute RMS energy per 0.5s window
hop = int(0.5 * sr)
rms = librosa.feature.rms(y=y, frame_length=sr, hop_length=hop)[0]
times_rms = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop)

def inspect_window(name, t0, t1):
    print(f"\n=== {name} ({t0:.1f}s - {t1:.1f}s) ===")
    seg = y[int(t0 * sr):int(t1 * sr)]
    oe = librosa.onset.onset_strength(y=seg, sr=sr)
    t_loc, bf = librosa.beat.beat_track(onset_envelope=oe, sr=sr, start_bpm=tempo_val)
    bt = librosa.frames_to_time(bf, sr=sr) + t0
    t_loc_val = float(t_loc[0]) if hasattr(t_loc, "__len__") else float(t_loc)
    print(f"Local tempo: {t_loc_val:.2f} BPM")
    # Also find strong onsets
    # RMS per 0.25s
    h = int(0.25 * sr)
    r = librosa.feature.rms(y=seg, frame_length=int(0.5 * sr), hop_length=h)[0]
    tr = np.arange(len(r)) * 0.25 + t0
    print("RMS profile (0.5s steps):")
    for i in range(0, len(r), 2):
        bar = "#" * int(r[i] / (np.max(rms) + 1e-9) * 30)
        print(f"  {tr[i]:6.2f}s | {r[i]:.4f} {bar}")
    print("Beats (abs time | onset strength):")
    for b in bt:
        idx = min(len(onset_env) - 1, int(librosa.time_to_frames(b, sr=sr)))
        print(f"  {b:7.3f}s  str={onset_env[idx]:.2f}")
    return bt.tolist()

b_a = inspect_window("Section A (0:55 melody drop)", 47.0, 78.0)
b_b = inspect_window("Section B (2:56 BIG DROP)", 168.0, 204.0)
b_c = inspect_window("Section C (0:22 bass drop)", 14.0, 44.0)

with open("work/beats_analysis.json", "w") as f:
    json.dump({
        "duration": duration,
        "global_bpm": tempo_val,
        "all_beats": [round(float(x), 4) for x in beat_times],
        "section_a": [round(float(x), 4) for x in b_a],
        "section_b": [round(float(x), 4) for x in b_b],
        "section_c": [round(float(x), 4) for x in b_c],
    }, f, indent=2)
