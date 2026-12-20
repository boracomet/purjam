# PurJam vertical promo video — brief

You work ONLY inside this folder (/Users/boradev/Desktop/purjam-promo). Do not read, change or delete
anything outside it. Do not install global software; if you need a package, use a local venv or
`npm i` inside this folder. Do not upload anything anywhere; no network except installing packages.

## Product
PurJam: a full-screen, realtime, FigJam-like note canvas built for people with ADHD.
Features to show: sticky notes and cards, to-do lists, drawing/shapes, voice chat with the team,
a focus timer (25:00), comments, sharing a canvas with a link. Tone: calm, playful, focused.
Language of on-screen text: Turkish.

## Deliverable
`out/purjam-promo.mp4` — 1080x1920 (vertical 9:16), 30 fps, H.264 yuv420p, AAC 192k, about 20–30 s.
Also `out/frames/` with ~8 PNG stills from key moments, and `NOTES.md` explaining what you did
(chosen music section start/end, detected beat/drop times, scene timeline).

## Music
`assets/music-source.mp4` holds the music (238 s). LISTEN to it. Pick the strongest ~20–30 s section
(an energetic build into a drop/hook is ideal). Fade in ~0.3 s and out ~1.5 s. Detect beats
(e.g. librosa) and sync cuts and the big logo moment to the beat / drop.

## Visual style (must follow)
- Dark canvas background #1e1e1e with a subtle dot grid (like a whiteboard canvas), soft vignette.
- Accent blue #0d99ff. Do NOT add other purple accents (the logo itself keeps its own colors).
- Font: a clean sans (Inter if you can get it locally via a package, else SF Pro / Helvetica Neue).
- Logo: `assets/purjam-logo.svg` (5 colored pieces). OPENING: the 5 pieces fly/pop in one by one
  on beats, assemble, then the whole logo SCALES UP smoothly (ease-out with a tiny overshoot) and
  the word "PurJam" appears beside/below it. This logo scale-up is the hero moment; make it feel premium.
- Middle: 3–4 quick scenes drawn in code (no screenshots of real data): sticky notes popping onto
  the canvas with handwritten-ish short Turkish text ("Bugünün 3 işi", "Mola", "Fikirler"), a to-do
  getting checked, a cursor with a name tag moving, a voice chat bubble with avatars, a focus timer
  ring counting. One short Turkish caption per scene, big and readable, e.g.
  "Dağınık zihne düzenli bir alan", "Ekibinle aynı anda", "Odaklan, mola ver, devam et".
- END card: logo + "PurJam" + "Ücretsiz başla" in a blue #0d99ff pill button, held ~2.5 s.
- Motion: smooth easing, no jank, motion blur not required. Keep text inside safe area
  (≥ 120 px from top/bottom, ≥ 80 px sides). No Figma logos or branding anywhere.

## How
Render frames programmatically (e.g. Playwright Chromium at ~/Library/Caches/ms-playwright with an
HTML/canvas animation driven by a frame clock, or Python + skia/cairo), then mux with ffmpeg
(/opt/homebrew/bin/ffmpeg). Make it deterministic: a script `render.sh` that rebuilds the video.
When done, check the video yourself (extract frames, look at them; listen to the cut) and fix issues.
