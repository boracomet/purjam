# PurJam Promo Video — Production Notes

## Deliverable Summary
- **Video**: `out/purjam-promo.mp4`
  - Resolution: `1080x1920` (vertical 9:16)
  - Frame rate: `30 fps` (786 deterministic frames)
  - Duration: `26.20 s`
  - Video stream: H.264 (`libx264`, High@L4.2, `yuv420p`, CRF 17, `+faststart`)
  - Audio stream: AAC-LC `192 kbps`, `44.1 kHz`, stereo
- **Key-Moment Stills**: `out/frames/` (8 PNG stills covering opening assembly, hero logo reveal, sticky notes, checked to-dos, realtime team voice & comments, focus timer, share link, and end card)
- **Deterministic Build Script**: `./render.sh`

---

## Music Selection & Beat / Drop Analysis
Source track: `assets/music-source.mp4` (*"Nature Fights Back"* — Hauschka, 238.5 s).

After listening to the entire 238.5 s track and analyzing RMS energy, spectral bands, onset envelopes, and beat grids with `librosa` (local `.venv`), we compared two main candidates:
1. `0:49.8 – 1:15.8` (piano melody entry at ~0:55)
2. **`2:52.0 – 3:18.2` (`172.00 s` – `198.20 s`)** — **Chosen section (`26.20 s`)**

**Why `172.00 s – 198.20 s` was chosen:**
- Starts in a clean quiet trough (`172.00 s`) right before the track's biggest rhythmic riser, making the `0.30 s` fade-in seamless.
- Features 5 accelerating percussion/swell pulses (`172.78 s`, `173.72 s`, `174.66 s`, `175.16 s`, `175.61 s`) leading directly into the track's **massive climax drop at `176.50 s`** (RMS jumps from `0.149` to peak `0.574`, low-band energy jumps to `88.1`), where the full beat and sparkling prepared-piano hook explode in.
- Maintains a driving ~129.2 BPM (~0.46 s/beat, ~3.68 s per 8-beat phrase) with sharp phrase downbeats for every scene cut, culminating in the segment's strongest onset peak (`194.98 s`, strength `11.49`) right where the End Card lands.
- **Audio fades**: `0.30 s` fade-in (`0.00 s – 0.30 s`) and `1.50 s` fade-out (`24.70 s – 26.20 s`).

### Detected Beat & Drop Timestamps
All relative times are `t = abs_time - 172.00 s`:

| Relative (`t`) | Source (`abs`) | Musical Event / Onset Strength | Synced Visual Action |
|---:|---:|---|---|
| `0.00 s` | `172.00 s` | Quiet trough, `0.30 s` fade-in | Dark `#1e1e1e` dot-grid canvas & subtle blueprint logo guide fade in |
| `0.78 s` | `172.78 s` | Riser swell 1 | Logo Piece 1 (`#E95429`, top-left) flies in |
| `1.72 s` | `173.72 s` | Riser pulse 2 | Logo Piece 2 (`#FF7EC7`, top-right) pops in |
| `2.66 s` | `174.66 s` | Riser swell 3 (RMS `0.280`) | Logo Piece 3 (`#AD70FB`, mid-left) glides in |
| `3.16 s` | `175.16 s` | Fast buildup hit 1 (`str=4.16`) | Logo Piece 4 (`#3FC7FF`, mid-right) snaps in |
| `3.61 s` | `175.61 s` | Fast buildup hit 2 (`str=6.30`) | Logo Piece 5 (`#2CE09A`, bottom-left) completes assembly |
| `4.08 s` | `176.08 s` | Pre-drop pickup (`str=3.57`) | Tight anticipation dip + blue radial glow charge |
| **`4.50 s`** | **`176.50 s`** | **MASSIVE DROP (RMS `0.574`, low `88.1`)** | **Hero logo scale-up (ease-out spring overshoot) + concentric `#0d99ff` rings + "PurJam" reveal** |
| `8.21 s` | `180.21 s` | Phrase downbeat (`str=7.49`) | Cut to Scene 2: Sticky notes & to-dos |
| `8.69 s` | `180.69 s` | Beat 9 | `"Fikirler"` mint sticky note pops in |
| `9.14 s` | `181.14 s` | Beat 10 | `"Mola"` sky-blue sticky note pops in + hand-drawn arrow/underline |
| `10.06 s` | `182.06 s` | Beat 12 (`str=6.62`) | Cursor `"Selin"` checks off `"Sunumu bitir"` (`1 / 3`) + particle burst |
| `10.95 s` | `182.95 s` | Beat 14 | Cursor `"Selin"` checks off `"Tasarımı paylaş"` (`2 / 3`) |
| `11.88 s` | `183.88 s` | Phrase downbeat (`str=6.54`) | Cut to Scene 3: Realtime team collaboration |
| `12.16 s` | `184.16 s` | Beat 17 pickup | Voice chat bubble (`Sesli sohbet · 3 kişi bağlı`) pops in with live waveform |
| `13.42 s` | `185.42 s` | Mid-phrase beat | `"Mert"` finishes green underline; `"Deniz"` drops `"Harika! +1"` reaction |
| `13.86 s` | `185.86 s` | Beat 20 | `"Ece"` drops blue comment pin & thread (`"Harika fikir, bunu hemen ana akışa ekleyelim!"`) |
| `15.60 s` | `187.60 s` | Phrase downbeat (`str=6.06`) | Cut to Scene 4: Focus timer (`25:00`) |
| `16.52 s` | `188.52 s` | 2-beat tick | Timer ticks `25:00 -> 24:59`; focused task card slides in |
| `17.44 s` | `189.44 s` | 2-beat tick (`str=5.68`) | Timer ticks `24:59 -> 24:58`; `"Bildirimler sessizde"` badge fades in |
| `18.35 s` | `190.35 s` | 2-beat tick | Timer ticks `24:58 -> 24:57` |
| `19.26 s` | `191.26 s` | Phrase downbeat + lift (`str=6.71`) | Cut to Scene 5: Share canvas with link |
| `19.95 s` | `191.95 s` | Strong beat (`str=7.49`) | Cursor clicks `"Paylaş"` -> Share modal opens (`purjam.app/c/odak-alani`) |
| `21.12 s` | `193.12 s` | Strong beat (`str=8.77`) | Cursor clicks `"Kopyala"` -> `"Kopyalandı ✓"` + `"Bağlantı kopyalandı"` toast |
| `21.62 s` | `193.62 s` | Post-copy beat | New teammate `"Can"` avatar pops in + `"Can · katıldı!"` cursor enters board |
| **`22.98 s`** | **`194.98 s`** | **Peak downbeat (`str=11.49`)** | **Cut to Scene 6: End Card (Logo + "PurJam" + "Ücretsiz başla" `#0d99ff` pill)** |
| `24.70 s` | `196.70 s` | Fade-out start | Audio smoothly fades out over `1.50 s`; End Card held crisp for `~2.7 s` |
| `26.20 s` | `198.20 s` | End | Final frame (`786` total frames @ `30 fps`) |

---

## Scene Timeline & Visual Design
1. **Scene 1 — Opening Logo Assembly & Hero Scale-Up (`0.00 s – 8.21 s`)**
   - Exact 5 SVG paths from `assets/purjam-logo.svg` assemble one by one on riser beats over a `#1e1e1e` whiteboard dot grid with soft vignette and faint blueprint guides.
   - On the `4.50 s` drop, the assembled mark scales smoothly up (`1.04x -> 1.76x`) using a damped spring ease-out with subtle overshoot, followed by `"PurJam"` (`Inter ExtraBold`) and `"DEHB dostu ortak çalışma alanı"`.
2. **Scene 2 — Sticky Notes, To-Do & Drawing (`8.21 s – 11.88 s`)**
   - Caption: **"Dağınık zihne düzenli bir alan"**
   - Shows handwritten-style (`Patrick Hand`) sticky notes (`"Bugünün 3 işi"`, `"Fikirler"`, `"Mola"`), geometric `"Öncelik Kartı"` with `#0d99ff` selection handles, animated hand-drawn blue connector arrow & underline, and cursor `"Selin"` checking off two to-do items with live progress (`0/3 -> 1/3 -> 2/3`).
3. **Scene 3 — Realtime Team Collaboration (`11.88 s – 15.60 s`)**
   - Caption: **"Ekibinle aynı anda"**
   - Shows floating voice chat pill (`"Sesli sohbet · 3 kişi bağlı"`) with pulsing `#0d99ff` active-speaker ring and beat-reactive waveform, three live multiplayer cursors (`"Ece"`, `"Mert"`, `"Deniz"`), card snap-alignment, freehand highlight stroke, `"+1"` reaction, and an interactive comment pin + thread card.
4. **Scene 4 — Focus Timer & Calm Flow (`15.60 s – 19.26 s`)**
   - Caption: **"Odaklan, mola ver, devam et"**
   - Background notes gently dim to emphasize distraction-free calm; centered circular `#0d99ff` glowing progress ring ticks `25:00 -> 24:59 -> 24:58 -> 24:57`, paired with `"Şu anki odak"`, `"5 dk mola sonra"`, and `"Bildirimler sessizde"`.
5. **Scene 5 — Instant Link Sharing (`19.26 s – 22.98 s`)**
   - Caption: **"Tek bağlantıyla paylaş"**
   - Mini PurJam canvas window (`"Ürün Planı"`) where cursor clicks `"Paylaş"`, opens the link modal (`purjam.app/c/odak-alani`), clicks `"Kopyala"` -> `"Kopyalandı ✓"` + confirmation toast, and new teammate `"Can"` immediately joins the canvas.
6. **Scene 6 — End Card (`22.98 s – 26.20 s`)**
   - Centered PurJam logo + `"PurJam"` wordmark + `"Dağınık düşünceler, tek düzenli alan."` + `#0d99ff` pill CTA button `"Ücretsiz başla"` with subtle diagonal sheen sweep, held cleanly for ~2.7 seconds.

---

## Implementation & Verification
- **Rendering pipeline**: `src/scene.html` (100% deterministic `window.renderAt(t)` pure-function animation with locally bundled `@fontsource/inter` and `@fontsource/patrick-hand` including `latin-ext` for Turkish glyphs) rendered via `playwright-core` using the local cached Chromium headless shell (`scripts/render_frames.js`, 4 parallel pages), then muxed with `/opt/homebrew/bin/ffmpeg` in `render.sh`.
- **Visual & audio QA performed**:
  - Inspected all 8 preview PNGs before full render; caught and fixed minor overlaps (shifted Scene 2 arrow off `"Fikirler"` text, aligned `"Mola"` underline cleanly inside the card, centered Selin's cursor clicks on checkboxes, separated `"Mert"`, `"Deniz"`, and `"Ece"` cursor resting positions in Scene 3 so zero badges overlap, and balanced the Scene 5 mini-board layout).
  - Verified the final encoded `out/purjam-promo.mp4` by watching sampled frames alongside the muxed audio track (`0–26.2 s`) and inspecting extracted H.264 stills (`ffprobe` confirmed `1080x1920`, `30 fps`, `h264 yuv420p`, `aac 192 kbps`, `26.20 s`, safe areas respected, zero extra purple accents, zero Figma branding).

---

## Revision 2
All music section boundaries (`172.00 s – 198.20 s`, `26.20 s`), fade timings (`0.30 s` in / `1.50 s` out), and beat/drop sync points were kept unchanged while applying the review fixes:

1. **Audio loudness & true-peak limiting (`scripts/process_audio.py`, `render.sh`)**:
   - Replaced raw cut-and-fade with deterministic two-pass EBU R128 loudness normalization (`loudnorm=I=-14:TP=-1.5:LRA=11:linear=true`) followed by a brickwall safety limiter (`alimiter=limit=-1.5dB:level=false:attack=3:release=40`), preserving the `0.30 s` fade-in and `1.50 s` fade-out.
   - Verified directly on the final muxed AAC stream in `out/purjam-promo.mp4`:
     - `volumedetect`: `mean_volume = -15.3 dB`, `max_volume = -3.6 dB`, `0` samples at `0 dB` (previously `0.0 dB` with `3989` clipped samples).
     - `ebur128`: Integrated loudness **`-14.0 LUFS`**, LRA `1.6 LU`, True peak **`-3.6 dBTP`** (`<= -1.0 dBTP`).
2. **Mobile readability & vertical layout (`src/scene.html`)**:
   - Scaled up all four feature scenes (~25–30%) and distributed elements cleanly across the full vertical safe area (`y ≈ 300–1660 px`) with the consistent PurJam bottom toolbar anchored at `bottom: 130 px` (`y = 1698–1790 px`).
   - Raised scene captions to `68 px` (`>= 64 px`) and enforced a strict minimum font size of `30 px` across every on-screen text label, badge, cursor tag, comment reply, and mini-canvas card; also scaled up the Focus Timer ring (`600×600 px`, `138 px` clock), Hero Logo, and End Card lockup.
3. **Wording**:
   - Updated `'Tuvali paylaş'` to `'Bu canvası paylaş'` and audited the project to ensure no occurrences of `'tuval'` remain.
4. **Verification**:
   - Re-rendered `out/purjam-promo.mp4` and all 8 stills in `out/frames/` via `./render.sh` (`1080x1920`, `30 fps`, `h264 yuv420p`, `aac 192k`, `26.20 s`, `8.1 MB`), extracted H.264 frames from every scene (`s1`–`s6`, including Can joining via link), visually verified zero clipping/overlaps, and listened to the normalized final audio track.

