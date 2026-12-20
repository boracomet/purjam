import json
import numpy as np
import librosa

y, sr = librosa.load("work/music.wav", sr=44100, mono=True)

t0, t1 = 171.0, 199.0
seg = y[int(t0 * sr):int(t1 * sr)]

# 1. Inspect RMS & low/high band energy in 50ms steps around the riser and drop (171.0s - 178.0s)
S = np.abs(librosa.stft(seg, n_fft=2048, hop_length=512))
freqs = librosa.fft_frequencies(sr=sr, n_fft=2048)
times = librosa.frames_to_time(np.arange(S.shape[1]), sr=sr, hop_length=512) + t0

low_e = np.mean(S[(freqs >= 40) & (freqs < 250), :], axis=0)
mid_e = np.mean(S[(freqs >= 250) & (freqs < 2000), :], axis=0)
high_e = np.mean(S[(freqs >= 2000) & (freqs < 8000), :], axis=0)
rms = librosa.feature.rms(y=seg, frame_length=2048, hop_length=512)[0]

print("=== RISER & DROP DETAIL (171.0s to 178.0s, 0.1s bins) ===")
for t in np.arange(171.0, 178.0, 0.1):
    m = (times >= t) & (times < t + 0.1)
    if np.any(m):
        le = float(np.max(low_e[m]))
        me = float(np.max(mid_e[m]))
        he = float(np.max(high_e[m]))
        rm = float(np.max(rms[m]))
        bar = "#" * int(rm * 60)
        print(f"abs={t:6.2f}s (rel={t-171.5:+5.2f}s) | rms={rm:.3f} low={le:5.1f} mid={me:5.1f} hi={he:4.1f} {bar}")

# 2. Exact onset peaks around 171.0s - 199.0s
oe = librosa.onset.onset_strength(y=seg, sr=sr, hop_length=512)
peaks = librosa.util.peak_pick(oe, pre_max=4, post_max=4, pre_avg=8, post_avg=8, delta=0.8, wait=10)
print("\n=== ALL PROMINENT ONSETS (171.0s to 198.5s) ===")
onsets = []
for p in peaks:
    tp = float(times[p])
    st = float(oe[p])
    if st >= 1.8:
        onsets.append({"abs": round(tp, 3), "strength": round(st, 2)})
        print(f"  abs={tp:7.3f}s | str={st:5.2f}")

# 3. Also compute a clean regular beat grid anchored to the drop!
# Let's check exact inter-beat interval in the drop section (176.0s - 196.0s)
drop_seg = y[int(176.0 * sr):int(197.0 * sr)]
oe_drop = librosa.onset.onset_strength(y=drop_seg, sr=sr, hop_length=512)
tempo, bf = librosa.beat.beat_track(onset_envelope=oe_drop, sr=sr, hop_length=512, start_bpm=130.0)
bt = librosa.frames_to_time(bf, sr=sr, hop_length=512) + 176.0
diffs = np.diff(bt)
print(f"\nDrop section tempo: {float(tempo[0]) if hasattr(tempo,'__len__') else float(tempo):.2f} BPM")
print(f"Median dt: {np.median(diffs):.4f}s (mean={np.mean(diffs):.4f}s)")
for i, b in enumerate(bt):
    print(f"  beat {i:2d}: abs={b:7.3f}s")
