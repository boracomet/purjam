const fs = require("fs");
const path = require("path");
const os = require("os");
const { chromium } = require("playwright-core");

const ROOT = path.resolve(__dirname, "..");
const SCENE_URL = "file://" + path.join(ROOT, "src", "scene.html");
const FRAMES_DIR = path.join(ROOT, "work", "frames");
const KEYFRAMES_DIR = path.join(ROOT, "out", "frames");

const FPS = 30;
const DURATION = 26.2; // seconds
const TOTAL_FRAMES = Math.round(DURATION * FPS); // 786 frames
const CONCURRENCY = 4;

// Key moments for out/frames/ (~8 PNG stills across all scenes)
const KEY_MOMENTS = [
  { name: "01-logo-assembly.png", t: 3.35 },
  { name: "02-logo-hero.png",     t: 6.10 },
  { name: "03-sticky-notes.png",  t: 9.85 },
  { name: "04-todo-checked.png",  t: 11.35 },
  { name: "05-team-voice.png",    t: 14.80 },
  { name: "06-focus-timer.png",   t: 17.85 },
  { name: "07-share-link.png",    t: 21.45 },
  { name: "08-end-card.png",      t: 24.40 },
];

function findChromiumExecutable() {
  const base = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
  if (!fs.existsSync(base)) {
    throw new Error("Playwright cache directory not found at " + base);
  }
  const entries = fs.readdirSync(base).sort().reverse();
  for (const entry of entries) {
    const candidates = [
      path.join(base, entry, "chrome-headless-shell-mac-arm64", "chrome-headless-shell"),
      path.join(base, entry, "chrome-headless-shell-mac-x64", "chrome-headless-shell"),
      path.join(base, entry, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }
  throw new Error("Could not locate Chromium executable in " + base);
}

async function main() {
  const previewOnly = process.argv.includes("--preview-only");
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  fs.mkdirSync(KEYFRAMES_DIR, { recursive: true });

  const executablePath = findChromiumExecutable();
  console.log("Using Chromium:", executablePath);

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu-sandbox", "--force-color-profile=srgb"],
  });

  async function createReadyPage() {
    const page = await browser.newPage({
      viewport: { width: 1080, height: 1920, deviceScaleFactor: 1 },
    });
    await page.goto(SCENE_URL, { waitUntil: "networkidle" });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    return page;
  }

  // Verify fonts loaded properly on first page
  const pages = await Promise.all(
    Array.from({ length: previewOnly ? 2 : CONCURRENCY }, () => createReadyPage())
  );

  const loadedFonts = await pages[0].evaluate(() => {
    return Array.from(document.fonts)
      .filter((f) => f.status === "loaded")
      .map((f) => `${f.family}:${f.weight}`);
  });
  console.log("Loaded fonts:", [...new Set(loadedFonts)].join(", "));

  // Always render the 8 key stills into out/frames/
  console.log(`Rendering ${KEY_MOMENTS.length} key-moment stills to out/frames/ ...`);
  for (const km of KEY_MOMENTS) {
    await pages[0].evaluate((t) => window.renderAt(t), km.t);
    await pages[0].screenshot({ path: path.join(KEYFRAMES_DIR, km.name), type: "png" });
  }

  if (previewOnly) {
    console.log("Preview-only mode complete.");
    await browser.close();
    return;
  }

  // Clean old frames if any
  for (const f of fs.readdirSync(FRAMES_DIR)) {
    if (f.endsWith(".png")) fs.unlinkSync(path.join(FRAMES_DIR, f));
  }

  console.log(`Rendering ${TOTAL_FRAMES} frames (${DURATION}s @ ${FPS}fps) with ${CONCURRENCY} workers...`);
  const tStart = Date.now();
  let nextFrame = 0;
  let doneCount = 0;

  async function worker(page) {
    while (true) {
      const f = nextFrame++;
      if (f >= TOTAL_FRAMES) break;
      const t = f / FPS;
      await page.evaluate((timeSec) => window.renderAt(timeSec), t);
      const outPath = path.join(FRAMES_DIR, `frame_${String(f).padStart(4, "0")}.png`);
      await page.screenshot({ path: outPath, type: "png" });
      doneCount++;
      if (doneCount % 100 === 0 || doneCount === TOTAL_FRAMES) {
        const elapsed = ((Date.now() - tStart) / 1000).toFixed(1);
        console.log(`  Rendered ${doneCount}/${TOTAL_FRAMES} frames (${elapsed}s)`);
      }
    }
  }

  await Promise.all(pages.map((p) => worker(p)));
  await browser.close();
  console.log(`All ${TOTAL_FRAMES} frames rendered in ${((Date.now() - tStart) / 1000).toFixed(1)}s.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
