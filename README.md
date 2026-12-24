<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="static/purjam-logo-outline.svg">
  <img src="static/purjam-logo.svg" height="88" alt="PurJam logo">
</picture>

# PurJam

**Everything in your head, on one calm canvas.**

A realtime, FigJam-style canvas made for people with ADHD: notes, small steps,
a focus timer, "What now?", comments and voice chat, together, live.

[**purjam.com**](https://purjam.com) ·
[Download](https://github.com/boracomet/purjam/releases/latest) ·
[Run with Docker](#docker-and-hosting) ·
[Connect your AI](#connect-your-ai) ·
[Benchmark](#benchmark)

[![Release](https://img.shields.io/github/v/release/boracomet/purjam?color=0d99ff&label=release)](https://github.com/boracomet/purjam/releases/latest)
![Go](https://img.shields.io/badge/Go-1.27-00ADD8?logo=go&logoColor=white)
![Single binary](https://img.shields.io/badge/single%20binary-85%20MB-1e1e1e)
![SQLite or Postgres](https://img.shields.io/badge/db-SQLite%20%7C%20Postgres-336791)
![TR / EN](https://img.shields.io/badge/i18n-TR%20%7C%20EN-e95429)

<br>

<img src="docs/media/demo.gif" width="860" alt="PurJam in one minute: notes are added, an image is dropped in, notes are linked, a search runs, What now? picks the next task, it is split into steps and the focus timer starts">

<sub>PurJam in one minute, with Bora and Emma on the same canvas (sped up 1.5×). <a href="docs/media/demo.mp4">Watch it as a sharper MP4</a> · <a href="https://purjam.com">try it free at purjam.com</a></sub>

</div>

## A look around

<table>
<tr>
<td width="50%"><img src="docs/media/canvas-agency.png" alt="A creative agency canvas: brief, idea voting with reactions, moodboard, delivery kanban and content calendar"><br><sub><b>Team canvas</b>: brief, idea voting with reactions, moodboard, kanban and calendar</sub></td>
<td width="50%"><img src="docs/media/canvas-student.png" alt="A student canvas: this week's tasks with time estimates, an exam calendar, a project board and class notes"><br><sub><b>Student plan</b>: tasks with time estimates, exam calendar, project board, notes</sub></td>
</tr>
<tr>
<td><img src="docs/media/canvas-team.png" alt="A software team canvas: sprint board, spec document, architecture flow diagram and release calendar"><br><sub><b>Sprint</b>: board, spec doc, architecture diagram, release calendar</sub></td>
<td><img src="docs/media/landing.png" alt="The PurJam landing page"><br><sub><b>Landing page</b>: a canvas you walk across, in 136 languages</sub></td>
</tr>
</table>

### What is inside

| | |
|---|---|
| 🧠 **Brain dump to steps** | Sticky notes, task cards with time estimates, "What now?" picks the next thing, big tasks split into small steps |
| ✨ **Connect your AI** | Claude, ChatGPT, Claude Code, Codex, Cursor or any MCP app plans, tidies and keeps a live board of your GitHub repo on the canvas, while you watch it work |
| ⏱ **Focus** | A focus route and timer, a calm focus mode, ambient music loops |
| 👥 **Live together** | Live cursors, following someone's screen, chat channels with files and voice messages, comments, reactions and stamps, voting, a co-working room, voice chat (WebRTC) |
| 🗂 **A real canvas** | Sections, pages, layers, arrows and shapes, kanban, calendar, tables, full-screen docs, auto layout, Mermaid diagrams with templates, images and files, components |
| 🎨 **Design pages** | Frames, shapes, text and pictures with auto layout (row, column, grid), ready-made site sections, SVG and Figma `.fig` files opened and saved, export as PNG, JPG, WebP, AVIF, SVG, PDF or a one-file web page |
| 🎬 **Media and documents** | YouTube, Spotify, Vimeo, Loom, Google Docs and Figma players, uploaded videos and PDFs, Word and Excel files opened as documents and tables, a small image editor |
| 📱 **Anywhere** | Works without internet, sits on your phone's home screen, a one-tap quick note, reminders while the app is closed |
| 🎤 **Presenting** | Every section is a slide, or make a deck on a design page and save it as one PDF; the others follow along, or call everyone over to where you are |
| 🔗 **Sharing** | Link access (off / view / edit), your own roles, hiding cards, pages and channels from some of them, guests, invites, password-locked canvases, published read-only sections |
| 🔐 **Accounts** | Email + password or Google, admin panel, an account page with export and delete, first-run `/setup` with a token |
| 📦 **Easy to host** | One static Go binary (UI and SQLite inside), or Docker; Postgres and S3/R2 by environment variables |

## Install in a minute

Download the archive for your system from
[Releases](https://github.com/boracomet/purjam/releases), unpack it and run:

```bash
./purjam                 # macOS / Linux  (Windows: purjam.exe)
```

Open http://localhost:8080: it goes to `/setup`, where you create the admin
account with the setup token printed in the log (or `./purjam setup-token`,
or the `SETUP_TOKEN` you set). Everything (database, uploads, backups) is kept in a `data` folder
next to where you start it. Set `ADDR=:3000` for another port, or see
`.env.example` for every setting. On macOS, if Gatekeeper blocks the
unsigned binary: `xattr -d com.apple.quarantine purjam`.

## Why Go, and why one binary

- **One file to run.** The server, the whole interface (HTML, JS, CSS,
  icons, music loops) and the SQLite database engine are compiled into a
  single executable with `go:embed` and pure-Go SQLite. No Node, no
  Python, no runtime, no `npm install`, no separate database to set up.
  Copy it to a server and start it; upgrading is replacing one file.
- **Realtime is cheap.** Every person on a canvas holds a WebSocket and
  every pointer move fans out to everyone else. Go's goroutines handle that
  with one lightweight thread per connection and tiny memory, so a small
  VPS serves many teams.
- **Cross-compiles everywhere.** The same code builds for macOS, Linux and
  Windows on Intel and ARM without CGO, so the release ships five binaries
  from one command.
- **Grows when needed.** The same binary switches to Postgres
  (`DATABASE_URL`) and to an S3/R2 bucket (`S3_BUCKET`) by environment
  variables, without a rebuild.

## Benchmark

Measured on an Apple M2 Pro (12 cores) with the release build
(`-trimpath -ldflags="-s -w"`), fresh data folder, SQLite, December 2026.
The load test opens WebSocket clients on one canvas; each moves its
pointer 10 times a second and now and then adds a note, and the server
sends every move to everyone else on the canvas.

| Scenario | Memory (RSS) | CPU | Messages |
|---|---|---|---|
| Idle, just started | **22 MB** | ~0 % | — |
| 10 people on one canvas | ~43 MB peak* | **2.6 %** of one core | 100 in / ~940 out per s |
| 50 people on one canvas | **41 MB** peak | ~65 % of one core | 500 in / ~25,000 out per s |

\* measured right after the 50-person run; Go keeps freed memory for a while.

| Disk | Size |
|---|---|
| Binary (with the whole interface, music loops and the landing page's film) | **85 MB** |
| Docker image | the binary + ~12 MB |
| Empty data folder after first start | 0.2 MB |
| After the load test (≈300 cards, backups) | 4.6 MB |

Drawing in the browser (Chrome, same machine), one full redraw of the canvas:

| Cards on the canvas | 0.4.0 | 0.5.5 |
|---|---|---|
| 2,000 | 67 ms | **5.5 ms** |
| 4,500 | 150 ms | **15 ms** |

So 512 MB RAM and a single vCPU are plenty for small teams; uploads and
backups are what grow the disk over time (put them in S3/R2 if the disk is small).

## Docker and hosting

The image is a single static Go binary (SQLite is pure Go, no CGO). Data
(database, uploads, backups, the secret key) lives in `/data`: mount a volume
there, or use Postgres and an S3/R2 bucket on a platform whose disk is not
persistent.

```bash
cp .env.example .env          # fill in PUBLIC_URL and what you need
docker compose up -d          # SQLite in the purjam-data volume
docker compose --profile postgres up -d   # with Postgres: also set DATABASE_URL in .env
```

On a PaaS (Railway, Render, Fly.io, Koyeb, Heroku-style) build from the
`Dockerfile`. The platform's `PORT` is picked up automatically. Set
`PUBLIC_URL`, and for Postgres `DATABASE_URL=postgres://user:pass@host:5432/db?sslmode=require`.
Every setting is listed in `.env.example`. After deploying, open `/setup` and
create the admin with the setup token from the log, `SETUP_TOKEN`, or
`docker compose exec purjam /app/purjam setup-token`.

## Running from source

```bash
go run .
```

Open `http://localhost:8080` in the browser. Settings (environment variables, all optional):

| Variable | What it does |
|---|---|
| `ADDR=:8090` | Listen address |
| `DATA=data` | Data folder |
| `DATABASE_URL` | Empty: SQLite in `data/purjam.db` (no setup). `postgres://user:pass@host/db`: Postgres instead |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Keep uploaded images and files in an S3-compatible bucket (Cloudflare R2, AWS S3, MinIO, B2). Without `S3_BUCKET` they go to the data folder on disk |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Turn on "Continue with Google" |
| `PUBLIC_URL` | The site's public address, e.g. `https://purjam.example.com` (used for the Google redirect and the AI connection, where it defaults to the request's host, and required for password reset mails) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Mail server for invites and password resets. Also in the admin panel, with a test mail button |
| `ADMIN_EMAILS` | Comma-separated emails that are always admins |
| `GIPHY_API_KEY` | GIF search through GIPHY |
| `PLAN_QUOTA_MB` | Storage for the canvases one person owns, in MB (default 1024). Uploads beyond it are refused, nothing is deleted; admins have no limit |
| `UNSPLASH_ACCESS_KEY` | Your own Unsplash key for photo search; without it a built-in one is used, and when Unsplash refuses photos come from Openverse. Also in the admin panel |

### Database

By default everything is kept in one SQLite file, `data/purjam.db`, which needs no setup and is enough for a team on one server. For several servers, or to keep the data off the machine, set `DATABASE_URL` to a Postgres address; the table is created on first start. Older versions kept JSON files (`canvases.json`, `accounts.json`, `publish.json`, `gifs.json`): on the first start with the database they are copied in once and left where they are, so they can be deleted after checking.

### File storage (R2 / S3)

Uploaded images (`uploads/…`) and file cards (`files/…`) go to the bucket when `S3_BUCKET` is set, otherwise to `data/uploads` and `data/files`. Files are always served through PurJam, so canvas passwords and published-page keys still decide who can open them, and the bucket can stay private. For Cloudflare R2:

```bash
S3_BUCKET=purjam S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com \
S3_ACCESS_KEY_ID=… S3_SECRET_ACCESS_KEY=… ./bin/adhd-canvas
```

For AWS leave `S3_ENDPOINT` empty and set `S3_REGION` (e.g. `eu-central-1`). Requests are signed with AWS Signature Version 4 using the standard library only.

### Google sign-in

1. In Google Cloud console → APIs & Services → Credentials, create an **OAuth client ID** of type "Web application".
2. Add the authorised redirect URI `<PUBLIC_URL>/auth/google/callback` (for local use, `http://localhost:8080/auth/google/callback`).
3. Start the server with `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

A Google sign-in finds the account by its Google id, then by a verified email (so an existing password account with the same email is linked), and otherwise opens a new account, under the same invite rule as signing up with a password.

### Password reset

"Forgot your password?" on the sign-in page mails a link that works once, for an hour. It needs a mail server (`SMTP_*` or admin panel → settings) and `PUBLIC_URL`. Choosing a new password signs the account out everywhere else.

Single binary: `go build -o bin/adhd-canvas .`. Static files are embedded with `embed`, so restart the server after changing a file in `static/`.

What lives in the data folder (`data/`):

| File | Contents |
|---|---|
| `purjam.db` | SQLite database: canvases, cards, components, accounts, published pages, the GIF library (not used with `DATABASE_URL`) |
| `backups/` | Automatic hourly backups, plus one before every canvas deletion and restore |
| `uploads/`, `files/` | Uploaded images and file-card files (not used with `S3_BUCKET`) |
| `secret.key` | Key that signs canvas tokens and sessions |

## Connect your AI

Bring the AI you already use. It reads your canvas, plans on it, tidies your notes and keeps boards up to date, with its own cursor: cards pop in one by one, text is typed, links are drawn. A small bar shows what it is doing, with **Follow**, **Stop** and, when it is done, **Undo**.

Open **⌘K → Connect your AI** (you need an account) and pick your app:

| App | How |
|---|---|
| Claude, ChatGPT | Add a custom connector with the address `https://your-server/mcp`, press Connect, choose what you allow (OAuth) |
| Codex | `codex mcp add purjam --url https://your-server/mcp`, then `codex mcp login purjam` |
| Claude Code, Cursor, VS Code | Make an **app password** in the window; it gives you the command or the settings to paste |
| Anything else | MCP over Streamable HTTP at `/mcp`, with OAuth or `Authorization: Bearer <app password>` |

Then say something like *"Plan my week on my PurJam canvas"* or *"Show the state of my GitHub repo as a live board on my PurJam canvas"*. For the second one your AI fetches the data with its own tools (`gh`, git, its GitHub connector); PurJam never sees your GitHub account.

- **What you allow**: read only, or read and change; all your canvases, or only the ones you pick. Your role on a canvas still counts, and hidden things stay hidden. Remove a connection in the same window at any time. Up to 20 per person.
- **App passwords** are shown once and only a hash of them is kept. Signing out everywhere or turning an account off ends them.
- **Tools**: `list_canvases`, `read_canvas`, `search`, `add_cards`, `update_cards`, `arrange`, `connect_cards`, `delete_cards`, `set_board` (live boards), `edit_calendar`, `edit_kanban`, `comment`, `say`, `undo`, `create_canvas`. Ready prompts: `plan`, `plan_week`, `tidy_notes`, `repo_status`.
- **Your own server**: set `PUBLIC_URL` (or fill it in under `/admin`) so the addresses are right. Claude and ChatGPT need it to be reachable over https; the apps on your computer also work with `http://localhost`.

## Canvas and collaboration

- **Infinite canvas.** Pan with the hand tool, Space or two fingers. Zoom with ⌘/Ctrl + wheel or a pinch. `F` fits everything.
- **Canvases and pages** (left panel, `C`): every canvas with its pages in one list; `⌘K` finds both by name. **+** asks whether a new canvas opens with notes and cards, a design or slides. Two clicks on a name change it. Each canvas can have its own password (bcrypt). Layers and components are in the main menu.
- **Live**: every tab sees the same canvas over WebSocket. Edit lock, smooth cursors.
- **People menu**: FigJam-style overlapping avatars, "+N" and the list of names. Click a name to jump to that person's cursor.
- **Follow someone**: click a face at the top right and your screen goes where theirs goes, page changes too, with a frame in their colour. They are told. Moving the canvas yourself, `Esc` or **Stop following** ends it.
- **Roles**: besides "can view" and "can edit", the owner can create roles (Share → Manage roles) and choose what each may do: edit cards, delete, tick tasks, upload, comment, chat, manage channels, voice, record player, votes, present, manage pages, invite and publish, restore history, hide things. Give a role to a person, to an invite or to the canvas link. The server checks every action.
- **Who can see this?** Hide a card, a section with everything in it, a page or a chat channel from the roles you choose. Hidden things are never sent to those people, and never appear on a published page. The address of a picture or file someone saw before it was hidden keeps working for them.
- **Presenting** (`⌥⇧P`): every section is a slide, in reading order. Arrow keys, Space or a tap move on. Everyone else on the canvas is taken along and can step out at any time. **Bring everyone to me** moves the others to what you are looking at, once.
- **Design pages** (**Add page** → Design page): frames for a phone, a website, a post or a slide, with shapes, text, pictures and auto layout. Everyone sees the others draw, live. A frame with a layout can be saved as a web page that follows the width of the screen.
- **Slides** (**Add page** → Presentation): every frame is a slide, in the order of its number. Present them full screen, or download all of them as one PDF whose text can be searched.
- **Figma files**: drop a `.fig` file on a design page to open it, each of its pages on a page of its own, or save a page as `.fig`. Layers, texts and auto layout stay editable. It is not a perfect copy: some effects are simplified, and a grid keeps its places but not its rule in the saved file.
- **Undo / redo** (⌘Z / ⌘⇧Z): per person and per tab. A drag or a burst of typing undoes as one step; deleted cards come back.
- **Chat channels** (round button at the bottom left, `⇧D`): text and voice channels per canvas, like Discord. In full screen the people stand beside the chat, by role or by who is online, as you like; click someone to see their role and what it may do (the owner can change it right there). Keep them in one panel, open one in its own window, or put it on the canvas as a card. `@name` notifies; unread channels are marked. Send pictures, videos and documents with the paper clip, by dropping them on the channel or by pasting; put any of them, or the channel itself, on the canvas by dragging it there. A channel can also fill the screen. The last 500 messages of each channel are kept.
- **Cursor chat** (`/`): type next to your cursor; others see it live and it is not saved.
- **Alignment**: guides snap a dragged card to its neighbours (hold ⌘/Ctrl to turn them off). Select several to align, space evenly or tidy into a grid (`⌥A` `⌥D` `⌥W` `⌥S` `⌥H` `⌥V`).
- **Right-click** on empty canvas: paste, unlock all, cursor chat, hide the interface (`⌘\`) or comments (`⇧C`), tools and templates.
- **Multi-select**: drag a box on empty space, or Shift+click. Move, color, mark done or delete several cards at once. `⌘A` selects all.
- **Comments**: the 💬 button on a card opens a thread. Mention people with `@`; the mentioned person gets a notification.
- **Resolve a comment** when it is settled; the main menu shows the resolved ones again.
- **Voting** is hidden until the vote ends: everyone sees how many people have voted, not for what.
- **Toss an emoji** (`⇧E`, or hold one in the stamp panel): it flies from your cursor and leaves nothing behind. Two people holding ✋ next to each other make a high five.
- **Quick hands**: `⌘D` or `⌥`+drag copies, arrow keys nudge, `⌘Enter` opens the next note beside this one, the dots around a shape grow a linked one, a pasted list can become separate notes, `⇧M` is an eraser for drawings.
- **Search and jump** (⌘K): searches every canvas you can open (including comments, kanban and calendar items) and flies to the result. Doubles as a command palette.
- **Export**: from the canvas settings or ⌘K:
  - PNG download;
  - PDF (print dialog);
  - Markdown copy of tasks and notes.
- **History**: the canvas settings menu has "History", which restores the canvas to how it was at any backup. The current state is backed up first, so a restore can itself be reversed.

## Card types

- **Notes and task lists**: color, energy (⚡), time estimate, due date (📅).
- **Kanban** (`G`), **calendar planner** (`P`), **image** (`I`, drag-drop, paste). Give a plan a time ("14:30 Dentist" or "14:30-16:00 Meeting") and the calendar becomes a week with the hours down the left: drag plans to another time, pull the lower edge to make them longer.
- **Section** (`U`): draw a frame. Only cards that are wholly inside move with it. Rename it, color it, or give it **auto layout**: side by side, stacked or grid. The frame then keeps the spacing even, makes room when a card is dropped in and closes up when one leaves; widen it and the space is shared out. `⇧A` puts the selection into such a section.
- **Document** (`Y`): type "/" for a menu of heading, list, to-do, table, quote, code and divider blocks. Markdown shortcuts work too: `# `, `- `, `[] `, `> `, ` ``` `, `---`. Double-click the name above it to rename it, fit the card to its text, or open it full screen, where you can also download or import Markdown, print to PDF and copy a link to the document.
- **Code block and link card** (**+** → More, or paste a link): code with colors, and a card that opens a web address.
- **Diagram**: write [Mermaid](https://mermaid.js.org) code with a live preview, or start from one of 12 templates (flowchart, mind map, sequence, Gantt, state, timeline, priority matrix, pie, user journey, database, class, Git). They are under **+**; double-click a diagram to change its code. Mermaid code pasted on the canvas becomes a diagram.
- **Players**: paste a YouTube, Spotify, Vimeo, Loom, Google Docs or Figma link, or use **+** → Widgets. The player is loaded from that site. Spotify plays whole songs only to someone signed in to Spotify in the same browser, and previews to everyone else.
- **Video and PDF**: drop a video (mp4, webm, mov; up to 50 MB) or a PDF (up to 25 MB) on the canvas to play or read it there.
- **Word, Excel, CSV and Markdown**: a dropped `.docx` or `.md` becomes a document, an `.xlsx` or `.csv` becomes a table for each sheet. They are read in the browser. Pictures inside Word files are left out, and then the original file is added too. Cells copied in Excel or Google Sheets paste as a table; a table can be downloaded as CSV. Tables hold up to 100 rows and 20 columns.
- **Image editor**: select a picture and press the crop button: crop (free or fixed ratios), rotate, flip, brightness, contrast, saturation, black and white. Undo brings the old picture back.
- **Stamps** (`E`) and **voting**: start a vote from the timer panel. Everyone votes on cards; the top results can go to the front of the focus route.
- **Links** (`L`), **focus route** (`R`).
- **Pen** (`M`, the pen on the toolbar): draw freehand. Pick one of eight colors and a thin, medium or highlighter stroke in the bar above the pen. Lines are smoothed and saved as one card each, so they move, copy and delete like any card.
- **Text** (the T on the toolbar): click anywhere and type. Plain text with no box around it.
- **Comment pins** (the speech bubble on the toolbar): click anywhere, write a comment (`@` to mention someone) and press Enter. A pin with your initials stays on the canvas; click it to open the thread.
- **Example canvases**: three canvases are added on first start to show real use: a student's term plan (week's tasks, exam calendar, group project kanban, lecture notes, study routine), a software team's sprint (sprint board, spec with acceptance criteria and API table, architecture diagram, retro, release calendar) and a creative agency's campaign (brief, idea voting with stamps, moodboard and colors, deliverables, content calendar, user journey). All people and companies in them are made up. Delete them freely; the admin panel can add them back.
- **"+" panel** (round button at the end of the toolbar): search, then tabs for stickers (drawings, labels, emojis), templates (daily plan, stand-up, retro, SWOT, pros and cons, brainstorm, meeting notes, Cornell notes, exam plan, OKR, one-on-one, Mermaid diagrams), your saved components and widgets (kanban, calendar, task list, focus route, brain dump, timer, What now, Today, YouTube, Spotify, video, voice chat, GIF, image, file). Kanban, calendar, route, brain dump, GIF and image moved here from the toolbar; their shortcuts still work.
- **Voice chat** (headset button, top right; up to 6 people, audio only): joining drops a voice bubble on the canvas showing everyone in it; the bubble pops when the last person leaves. Whoever is talking gets a green ring (in the bubble and on the avatars at the top right). Two modes: open mic (with a sensitivity slider so background noise isn't sent) and push-to-talk (default key `` ` ``, changeable; holding the mic button in the bottom-left dock also works). `⌘⇧M` mutes. The settings panel picks the microphone and speaker, mic level, a live test meter, echo cancellation and noise suppression. Audio goes directly between browsers (WebRTC); the server only relays the setup messages. Connections use Google's public STUN server (`stun.l.google.com`) to find a route. The mic only works on `localhost` or `https`; on very strict networks a TURN server may be needed. Voice channels in the chat panel are rooms of their own, without a bubble: click one to join, and see who is in it in the list.
- **Shapes and connectors** (`S`, or the shape button on the toolbar): a FigJam-style bar with a color, four connector styles (elbow, curved, arrow, plain line) and shapes (square, circle, diamond, triangle, inverted triangle, pill, cylinder, plus star, hexagon, parallelogram, speech bubble, plus sign and arrow under "More shapes"). Click to place a shape or drag to draw it (Shift keeps the sides equal); double-click or press Enter to type inside it. Picking a connector while a link is selected changes that link.
- **GIF library** (`Q`, the GIF button on the toolbar): search, then click to add a GIF or drag it onto the canvas. Dropping a GIF on a note puts it inside the note; the note editor has a "GIF" button, and documents have a "/" → GIF block. Tenor's public API was shut down on June 30, 2026, so search runs through **GIPHY** or **KLIPY**: without a key, search uses **Openverse** (Creative Commons GIFs, no key; each card shows its licence line). For classic reaction GIFs, get a free API key at developers.giphy.com, paste it into `data/giphy.key` and restart the server (or start it with `GIPHY_API_KEY=…`; `KLIPY_API_KEY=…` also works as a fallback). The key stays on the server. Without a key, the "My library" tab, which holds GIFs you uploaded or used, still works. The **Photo** tab searches Unsplash (or Openverse without a key).

## ADHD tools (focus mode)

These tools stay hidden until someone turns on **focus mode** (main menu → Focus → "Turn on focus mode", or `⇧F`), so people who use PurJam like a plain whiteboard aren't pushed into them. Off by default; the choice is kept per browser. With it off, energy labels, the break-down button, route numbers and line, the focus-route tab, streak cheers and the weekly summary are hidden, and "What now" and "Today" leave the menu.

- **"What should I do now?"** (`W`, ✨ top right): asks for your energy and how much time you have. Picks the single best-fitting job from due dates, energy, time estimate and the route, and brings it to the center of the screen. "Start" sets the timer to that job.
- **Break it down** (`X` or ✂ on a card): splits a big job into 3–12 small steps, typed by hand or taken from templates such as writing, cleaning or email. The steps open as a linked task list next to the card.
- **Today panel** (`J`): notes due today or overdue, today's calendar plans and the route steps in one list, with checkboxes.
- **Body-doubling room**: when you start the timer, others see what you are working on and how many minutes are left (🎧 on your avatar). "Ben de" (Me too) starts a session together. You can turn sharing off in the Today panel.
- **Streaks and small rewards**: days with something finished show as ✓ on the calendar, and the Today panel shows the streak and weekly count. A weekly "you finished X things" summary appears. No penalties, only celebration.
- **Gentle reminders**: a notification for notes due today and calendar plans in the next 10 minutes, also **while the app is closed** (Web Push, once you turn reminders on in the Today panel; it covers your own canvases, with one list at 9:00). On an iPhone, add PurJam to the home screen first. After a long stretch with no activity (25 min), or after 1.5 hours of nonstop work, the app asks "Mola ister misin?" (Want a break?).
- **Focus route** (`O`), **focus timer** with calm music (loops, YouTube), **brain dump** (`B`), **calm mode**, confetti.

## Accounts, sign-in and admin

Optional. Without any account, everyone types a name, as before.

- **Sign-up and sign-in pages**: `/signup` (name, email, password) and `/login` (email or name, password), plus "Continue with Google" when it is configured. "Log in / sign up" in the app goes there and comes back to the same canvas. A signed-in person's name comes from the account and shows a ✓ in the people list.
- **Admin**: the first account is the admin (and anyone in `ADMIN_EMAILS`). With no admin left, the oldest account becomes one. Admins see "Admin paneli" in the main menu, at `/admin`: an overview for the last 7, 30 or 90 days or a year (active members and guests, time spent, what is used most, who uses the most storage, a world map), canvases, cards, database and storage type; the member list (search, sign-in type, joined, last seen) with switches to make someone admin or turn an account off, and delete; the canvas list; and settings (login required, Google sign-in status with setup help, add the example canvases again). Only admins can change "login required".
- **Usage counts**: kept per day in the database, from the day this version first runs. Countries come from Cloudflare's `CF-IPCountry` header (without Cloudflare the map stays empty); IP addresses are not stored. World map: [@svg-maps/world](https://github.com/VictorCazanave/svg-maps) by Victor Cazanave, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Feedback and support**: "Geri bildirim gönder" in the menu opens a request with up to 5 pictures, videos or files. People follow it under Account → Support, admins answer in `/admin` → Support. Both sides are told in the app, by push where it is on, and by e-mail when SMTP is set and the address is verified.
- **Open links**: `/admin` → Links lists published sections, canvases that open by link and waiting invites, and closes the first two. Everything except the landing and sign-in pages is sent with `X-Robots-Tag: noindex`, so shared links stay out of search engines. Don't block these addresses in `robots.txt`: a crawler has to be able to read the header.
- **Invite link**: creates a 7-day link to the canvas you are on. The link opens the canvas even when it has a password.
- **Login required**: when on, no one without an account can see the canvases, images or search. New accounts can then only be opened with an invite. The session cookie is signed, lasts 30 days and is HttpOnly.
- **Unused files**: `/admin` → settings finds uploads older than 7 days that no canvas, backup, published page or profile uses, and deletes them when an admin says so. Nothing is deleted by itself.
- **Wrong passwords** lock an account's name for a while. A browser that signed in to it before has a lock of its own, so a stranger's guesses do not keep the owner out.

## Phone and tablet

On a phone the toolbar keeps the tools you need most; sections, tables, stickers and everything else are under **+**. Panels take the full width and move up with the keyboard.

- One finger moves the canvas, two fingers zoom.
- Double-tap empty space for a note, double-tap a card to edit it.
- Press and hold empty space for the menu (paste, cursor chat, tools, templates).
- Tablets get the full toolbar, with larger targets for fingers.

**On the home screen.** ⌘K → "Use on your phone, quick note" shows the addresses. It opens like an app.

**Quick note** (`/note`): one yellow page, one text field. Write, press Add, and it lands on the canvas you chose, beside the last one. On Android, sharing text from another app to PurJam opens it here.

**Without internet** (signed in, over https or localhost): canvases you opened on this device open again, and you can add, write, move, tick and delete. The changes wait on the device and go out when the connection is back. If someone changed the same card meanwhile, yours is added beside it as a copy; nothing is overwritten. Signing out removes everything kept on the device.

## Files

| File | Job |
|---|---|
| `main.go` | Gin server, routes, embedded static files |
| `board.go` | Board model and commands (create, write, move, tick, link, route, kanban, calendar…) |
| `features.go` | Section, document, stamp and vote commands |
| `roles.go` | Roles, permissions, hiding things from roles |
| `media.go` | Players, videos, PDFs, chat files, presenting |
| `extras.go` | Undo/redo, batch changes, comments, breakdown, focus room, finished-today counts |
| `design.go` | Design pages: the shared drawing, what each change may hold, saving |
| `mcp.go`, `aitools.go`, `agent.go` | The MCP server at `/mcp`, its tools, and the AI's cursor and steps on the canvas |
| `aikeys.go` | App passwords and OAuth for connected AIs |
| `notes.go`, `push.go` | Quick notes, reminders while the app is closed (Web Push) |
| `hub.go` | WebSocket hub (`/ws`) |
| `canvases.go`, `components.go` | Canvases, passwords, components |
| `gifs.go` | GIF search proxy (GIPHY / KLIPY), library |
| `photos.go` | Photo search (Unsplash / Openverse) |
| `backup.go` | Hourly backups, restore, search across canvases |
| `auth.go` | Accounts, sessions, invites, "login required" |
| `store.go`, `upload.go`, `sounds.go` | Saving, image uploads, sound loops |
| `storage.go` | Storage limit per person, finding files nothing uses |
| `csp.go` | Content security policy of the pages |
| `static/` | `index.html`, `app.css`, `app.js` (canvas), `keys.js` (keyboard shortcuts, everyone's own), `ai.js` (watching the AI, the connect window), `offline.js` and `sw.js` (without internet), `design*.js` (design pages, slides, export), `figread.js` and `figwrite.js` (Figma files), `emote.js`, `follow.js` (watching someone's screen), `more.js` (ADHD tools, search, export, accounts), `week.js` (calendar hours), `chatplus.js` (voice messages), `gif.js` (GIF and photo library), `shapes.js` (shapes, connectors), `voice.js` (voice chat), `media.js` / `office.js` / `sheet.js` / `picture.js` / `present.js` (players, Word and Excel, tables, image editor, presenting), `roles.js` (roles and hiding), `people.js` (who is here, by role, and their cards), `authscene.js` (the moving picture beside the sign-in form; `authscene-newyear.*` stands in for it around New Year), `landing.*` (the landing page), `landing/` (its clips, pictures and fonts) and `landing-text/` (its words, one file per language); the earlier landing pages are kept at `/welcome-v1` and `/welcome-v2` (`landing-v2.*`, `landing-i18n/`, and `landing3d.js` on the part of three.js in `vendor/three.min.js`; `scripts/three.entry.js` says how to rebuild it) |
| `landing.go` | Writes the landing page in each language, `sitemap.xml` and `robots.txt` |

## Languages

The canvas and the landing page come in **136 languages**. Pick one from the language button (top right on the landing page, in the main menu on the canvas); the choice is remembered. Turkish is the canvas's source language; `node scripts/check-lang.cjs <code>` checks a translation file.

Sentences with numbers and names in them ("3 days left") are in `static/phrases.js` in English. German, French and Spanish have their own (except for some admin panel texts); the other languages show about 390 of these sentences and newer texts in English until someone translates them. To do so, add `Object.assign(PHRASES, {…})` with the same keys to the end of the language's file.

Still missing: right-to-left languages (Arabic, Hebrew, Persian and others) wait for right-to-left layout support, and a few more are not translated yet. Pull requests are welcome: copy `static/i18n/de_DE.js` and `static/landing-text/en.json`, translate the values, and add the language to `static/langs.js`.

**The landing page** has an address in every language: `/tr`, `/ja`, `/pt-br` and so on. `/` answers in the language picked before, else in the browser's, else in English. The server writes the words into the page, so search engines and link previews read them without running a script: title, description, Open Graph, `hreflang` links, structured data and `/sitemap.xml` all come from `static/landing-text/<code>.json`. `node scripts/check-landing.cjs [code]` checks a file: every text there, none too long, none left in English. Most languages have not been read by a native speaker yet; corrections are welcome.

<details>
<summary>All 136 supported languages</summary>

| Language | Native name | Code |
|---|---|---|
| Afrikaans | Afrikaans | `af` |
| Albanian | Shqip | `sq` |
| Aragonese | Aragonés | `arg` |
| Armenian | Հայերեն | `hy` |
| Assamese | অসমীয়া | `as` |
| Asturian | Asturianu | `ast` |
| Azerbaijani | Azərbaycan dili | `az` |
| Bashkir | Башҡорт теле | `ba` |
| Basque | Euskara | `eu` |
| Belarusian | Беларуская мова | `bel` |
| Bengali (Bangladesh) | বাংলা | `bn_BD` |
| Bengali (India) | বাংলা (ভারত) | `bn_IN` |
| Bosnian | Bosanski | `bs_BA` |
| Breton | Brezhoneg | `bre` |
| Bulgarian | Български | `bg_BG` |
| Catalan | Català | `ca` |
| Catalan (Valencian) | Català (Valencià) | `ca_valencia` |
| Cebuano | Cebuano | `ceb` |
| Chinese (China) | 简体中文 | `zh_CN` |
| Corsican | Corsu | `co` |
| Croatian | Hrvatski | `hr` |
| Czech | Čeština | `cs_CZ` |
| Danish | Dansk | `da_DK` |
| Dutch | Nederlands | `nl_NL` |
| Dutch (Belgium) | Nederlands (België) | `nl_BE` |
| Dutch (Formal) | Nederlands (Formeel) | `nl_NL_formal` |
| English | English | `en` |
| English (Australia) | English (Australia) | `en_AU` |
| English (Canada) | English (Canada) | `en_CA` |
| English (New Zealand) | English (New Zealand) | `en_NZ` |
| English (South Africa) | English (South Africa) | `en_ZA` |
| English (UK) | English (UK) | `en_GB` |
| Esperanto | Esperanto | `eo` |
| Estonian | Eesti | `et` |
| Faroese | Føroyskt | `fo` |
| Finnish | Suomi | `fi` |
| French (Belgium) | Français de Belgique | `fr_BE` |
| French (Canada) | Français du Canada | `fr_CA` |
| French (France) | Français | `fr_FR` |
| Frisian | Frysk | `fy` |
| Galician | Galego | `gl_ES` |
| Georgian | ქართული | `ka_GE` |
| German | Deutsch | `de_DE` |
| German (Austria) | Deutsch (Österreich) | `de_AT` |
| German (Formal) | Deutsch (Sie) | `de_DE_formal` |
| German (Switzerland, Informal) | Deutsch (Schweiz, Du) | `de_CH_informal` |
| German (Switzerland) | Deutsch (Schweiz) | `de_CH` |
| Greek | Ελληνικά | `el` |
| Gujarati | ગુજરાતી | `gu` |
| Haitian Creole | Kreyòl ayisyen | `hat` |
| Hausa | Harshen Hausa | `hau` |
| Hindi | हिन्दी | `hi_IN` |
| Hungarian | Magyar | `hu_HU` |
| Icelandic | Íslenska | `is_IS` |
| Igbo | Asụsụ Igbo | `ibo` |
| Indonesian | Bahasa Indonesia | `id_ID` |
| Irish | Gaeilge | `ga` |
| Italian | Italiano | `it_IT` |
| Japanese | 日本語 | `ja` |
| Javanese | Basa Jawa | `jv_ID` |
| Kannada | ಕನ್ನಡ | `kn` |
| Kazakh | Қазақ тілі | `kk` |
| Kinyarwanda | Ikinyarwanda | `kin` |
| Korean | 한국어 | `ko_KR` |
| Kurdish (Kurmanji) | Kurdî | `kmr` |
| Kyrgyz | Кыргызча | `kir` |
| Latin | Latina | `la` |
| Latvian | Latviešu valoda | `lv` |
| Lingala | Lingála | `lin` |
| Lithuanian | Lietuvių kalba | `lt_LT` |
| Luganda | Oluganda | `lug` |
| Luxembourgish | Lëtzebuergesch | `lb_LU` |
| Macedonian | Македонски јазик | `mk_MK` |
| Malagasy | Malagasy | `mg_MG` |
| Malay | Bahasa Melayu | `ms_MY` |
| Maltese | Malti | `mlt` |
| Maori | Te Reo Māori | `mri` |
| Marathi | मराठी | `mr` |
| Mongolian | Монгол | `mn` |
| Montenegrin | Crnogorski jezik | `me_ME` |
| Myanmar (Burmese) | ဗမာစာ | `my_MM` |
| Nepali | नेपाली | `ne_NP` |
| Nigerian Pidgin | Nigerian Pidgin | `pcm` |
| Norwegian (Bokmål) | Norsk bokmål | `nb_NO` |
| Norwegian (Nynorsk) | Norsk nynorsk | `nn_NO` |
| Occitan | Occitan | `oci` |
| Panjabi (India) | ਪੰਜਾਬੀ | `pa_IN` |
| Polish | Polski | `pl_PL` |
| Portuguese (Angola) | Português de Angola | `pt_AO` |
| Portuguese (Brazil) | Português do Brasil | `pt_BR` |
| Portuguese (Portugal, AO90) | Português (AO90) | `pt_PT_ao90` |
| Portuguese (Portugal) | Português | `pt_PT` |
| Romanian | Română | `ro_RO` |
| Romansh | Rumantsch | `roh` |
| Russian | Русский | `ru_RU` |
| Sardinian | Sardu | `srd` |
| Scottish Gaelic | Gàidhlig | `gd` |
| Serbian | Српски језик | `sr_RS` |
| Shona | ChiShona | `sna` |
| Sicilian | Sicilianu | `scn` |
| Slovak | Slovenčina | `sk_SK` |
| Slovenian | Slovenščina | `sl_SI` |
| Somali | Afsoomaali | `so_SO` |
| Spanish (Argentina) | Español de Argentina | `es_AR` |
| Spanish (Chile) | Español de Chile | `es_CL` |
| Spanish (Colombia) | Español de Colombia | `es_CO` |
| Spanish (Costa Rica) | Español de Costa Rica | `es_CR` |
| Spanish (Dominican Republic) | Español de República Dominicana | `es_DO` |
| Spanish (Ecuador) | Español de Ecuador | `es_EC` |
| Spanish (Guatemala) | Español de Guatemala | `es_GT` |
| Spanish (Honduras) | Español de Honduras | `es_HN` |
| Spanish (Mexico) | Español de México | `es_MX` |
| Spanish (Peru) | Español de Perú | `es_PE` |
| Spanish (Puerto Rico) | Español de Puerto Rico | `es_PR` |
| Spanish (Spain) | Español | `es_ES` |
| Spanish (Uruguay) | Español de Uruguay | `es_UY` |
| Spanish (Venezuela) | Español de Venezuela | `es_VE` |
| Sundanese | Basa Sunda | `su_ID` |
| Swahili | Kiswahili | `sw` |
| Swedish | Svenska | `sv_SE` |
| Tagalog | Tagalog | `tl` |
| Tajik | Тоҷикӣ | `tg` |
| Tatar | Татар теле | `tt_RU` |
| Telugu | తెలుగు | `te` |
| Tigrinya | ትግርኛ | `tir` |
| Turkish | Türkçe | `tr` |
| Turkmen | Türkmençe | `tuk` |
| Ukrainian | Українська | `uk` |
| Uzbek | O‘zbekcha | `uz_UZ` |
| Venetian | Vèneto | `vec` |
| Vietnamese | Tiếng Việt | `vi` |
| Welsh | Cymraeg | `cy` |
| Wolof | Wolof | `wol` |
| Xhosa | isiXhosa | `xho` |
| Yoruba | Yorùbá | `yor` |
| Zulu | isiZulu | `zul` |

</details>

| Missing language | Code | Why |
|---|---|---|
| Yiddish | `yi` | Right-to-left layout not supported yet |
| Hebrew | `he_IL` | Right-to-left layout not supported yet |
| Uighur | `ug_CN` | Right-to-left layout not supported yet |
| Urdu | `ur` | Right-to-left layout not supported yet |
| Algerian Arabic | `arq` | Right-to-left layout not supported yet |
| Arabic | `ar` | Right-to-left layout not supported yet |
| Moroccan Arabic | `ary` | Right-to-left layout not supported yet |
| Sindhi | `snd` | Right-to-left layout not supported yet |
| Persian | `fa_IR` | Right-to-left layout not supported yet |
| Persian (Afghanistan) | `fa_AF` | Right-to-left layout not supported yet |
| Kurdish (Sorani) | `ckb` | Right-to-left layout not supported yet |
| Panjabi (Pakistan) | `pa_PK` | Right-to-left layout not supported yet |
| Pashto | `ps` | Right-to-left layout not supported yet |
| South Azerbaijani | `azb` | Right-to-left layout not supported yet |
| Dhivehi | `dv` | Right-to-left layout not supported yet |
| Sanskrit | `sa_IN` | Not translated yet |
| Oriya | `ory` | Not translated yet |
| Tamil | `ta_IN` | Not translated yet |
| Tamil (Sri Lanka) | `ta_LK` | Not translated yet |
| Malayalam | `ml_IN` | Not translated yet |
| Sinhala | `si_LK` | Not translated yet |
| Thai | `th` | Not translated yet |
| Lao | `lo` | Not translated yet |
| Tibetan | `bo` | Not translated yet |
| Amharic | `am` | Not translated yet |
| Khmer | `km` | Not translated yet |
| Chinese (Singapore) | `zh_SG` | Not translated yet |
| Chinese (Taiwan) | `zh_TW` | Not translated yet |
| Chinese (Hong Kong) | `zh_HK` | Not translated yet |

## Keyboard shortcuts

Press `?` to see them all. Click a key there, press another, and it is yours: actions without a key can get one too. Your own shortcuts follow your account; a guest's stay in the browser. These are the defaults:

| Key | What it does |
|---|---|
| `V` / `H` / Space | Select / pan |
| `N` / `T` / `S` / `M` | Note / task list / shape / marker |
| `G` / `P` / `U` / `Y` / `E` | Kanban / calendar / section / document / stamp |
| `L` / `R` / `O` | Link / draw route / start route |
| `W` / `J` / `X` | What now? / Today / break down |
| `B` / `D` / `C` / `K` | Brain dump / notebook / canvases / components |
| `⌘K` / `⌘Z` / `⌘⇧Z` / `⌘A` | Search / undo / redo / select all |
| `F` / `0` / `+` `−` | Fit / 100% / zoom |
| `⇧A` / `⇧D` / `/` | Auto layout / chat / cursor chat |
| `⌥⇧P` | Present |
| `⌘\` / `⇧C` | Hide interface / hide comments |
| `⌘D` / `⌥`+drag / arrows | Duplicate / drag a copy / nudge (10 with `⇧`) |
| `⌘Enter` | Next note beside this one; on a shape, a linked shape |
| `⇧M` / `⇧E` | Eraser / toss an emoji |
| `Enter` / `Delete` / `Esc` | Edit / delete / close |

## Publishing and files

- **Publish a section:** select a section and press **Publish** in its bar. It becomes a read-only web page at `/p/<slug>`, open for 1, 7 or 30 days, with an optional password (stored as a bcrypt hash; **Random** makes one). The page always shows the section as it is now. Publishing again replaces the old link; **Unpublish** closes it. Links live in `data/publish.json`.
- **File cards:** drop any file (up to 25 MB, videos 50 MB) on the canvas, or pick it with the image button. Images, videos, PDFs, Word and Excel files open on the canvas; other files become file cards with a download button. Files are kept in `data/files/`. Only videos, sounds and PDFs are shown in the browser; everything else is always served as a download.
- **Spec tool:** pick the document tool, click where the spec should go; the view glides in and you type right on the canvas.

## Brand

| Color | Outline (light background) | Outline (dark background) |
| :---: | :---: | :---: |
| <img src="static/purjam-logo.svg" height="64" alt="PurJam logo in color"> | <img src="static/purjam-logo-outline-dark.svg" height="64" alt="PurJam outline logo, dark stroke"> | <img src="static/purjam-logo-outline.svg" height="64" alt="PurJam outline logo, white stroke"> |

PurJam was called ADHD Canvas before. The link preview image is `static/og.png` (drawn from `promo/landings/og.html` with `node promo/landings/scripts/og.cjs`). The landing page's letters are Bricolage Grotesque and Geist, both under the SIL Open Font License (`static/landing/fonts/OFL.txt`); its record and its ad play "Highball" by Lukrembo, from [Free To Use Music](https://freetouse.com/music).

