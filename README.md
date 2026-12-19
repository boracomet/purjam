# PurJam

<img src="static/logo.svg" width="72" alt="PurJam logo">

PurJam (formerly ADHD Canvas)

A full-screen, live-shared note canvas built with Go + Gin, in the spirit of FigJam, with tools for people with ADHD.
The notebook/board model was ported from the `my.pursae.com` team board. The front end is plain JS with no build step.

## Running

```bash
go run .
```

Open `http://localhost:8080` in the browser. Settings:

- `ADDR=:8090`: listen address;
- `DATA=data`: data folder.

Single binary: `go build -o bin/adhd-canvas .`. Static files are embedded with `embed`, so restart the server after changing a file in `static/`.

What lives in the data folder (`data/`):

| File | Contents |
|---|---|
| `canvases.json` | All canvases, cards, components |
| `accounts.json` | Accounts (bcrypt), invites, the "login required" setting. Created when the first account is made |
| `backups/` | Automatic hourly backups |
| `uploads/` | Uploaded images |
| `secret.key` | Key that signs canvas tokens and sessions |

## Canvas and collaboration

- **Infinite canvas.** Pan with the hand tool, Space or two fingers. Zoom with ⌘/Ctrl + wheel or a pinch. `F` fits everything.
- **Canvases** (left panel, `C`): multiple canvases, each can have its own password (bcrypt). Layers and components.
- **Live**: every tab sees the same canvas over WebSocket. Edit lock, smooth cursors.
- **People menu**: FigJam-style overlapping avatars, "+N" and the list of names. Click a name to jump to that person's cursor.
- **Undo / redo** (⌘Z / ⌘⇧Z): per person and per tab. A drag or a burst of typing undoes as one step; deleted cards come back.
- **Multi-select**: drag a box on empty space, or Shift+click. Move, color, mark done or delete several cards at once. `⌘A` selects all.
- **Comments**: the 💬 button on a card opens a thread. Mention people with `@`; the mentioned person gets a notification.
- **Search and jump** (⌘K): searches every canvas you can open (including comments, kanban and calendar items) and flies to the result. Doubles as a command palette.
- **Export**: from the canvas settings or ⌘K:
  - PNG download;
  - PDF (print dialog);
  - Markdown copy of tasks and notes.
- **History**: the canvas settings menu has "Geçmiş" (History), which restores the canvas to how it was at any backup. The current state is backed up first, so a restore can itself be reversed.

## Card types

- **Notes and task lists**: color, energy (⚡), time estimate, due date (📅).
- **Kanban** (`G`), **calendar planner** (`P`), **image** (`I`, drag-drop, paste).
- **Section** (`U`): draw a frame. Cards inside it move with it. Rename it, color it.
- **Document** (`Y`): type "/" for a menu of heading, list, to-do, table, quote, code and divider blocks. Markdown shortcuts work too: `# `, `- `, `[] `, `> `, ` ``` `, `---`.
- **Stamps** (`E`) and **voting**: start a vote from the timer panel. Everyone votes on cards; the top results can go to the front of the focus route.
- **Links** (`L`), **focus route** (`R`).
- **Pen** (`M`, the pen on the toolbar): draw freehand. Pick one of eight colors and a thin, medium or highlighter stroke in the bar above the pen. Lines are smoothed and saved as one card each, so they move, copy and delete like any card.
- **Text** (`T` on the toolbar): click anywhere and type. Plain text with no box around it.
- **Comment pins** (the speech bubble on the toolbar): click anywhere, write a comment (`@` to mention someone) and press Enter. A pin with your initials stays on the canvas; click it to open the thread.
- **"+" panel** (round button at the end of the toolbar): search, then tabs for stickers, templates (daily plan, retro, weekly plan, brainstorm, meeting notes), your saved components and widgets (kanban, calendar, task list, focus route, brain dump, timer, What now, Today, voice chat, GIF, image, file). Kanban, calendar, route, brain dump, GIF and image moved here from the toolbar; their shortcuts still work.
- **Voice chat** (headset button, top right; up to 6 people, audio only): joining drops a voice bubble on the canvas showing everyone in it; the bubble pops when the last person leaves. Whoever is talking gets a green ring (in the bubble and on the avatars at the top right). Two modes: open mic (with a sensitivity slider so background noise isn't sent) and push-to-talk (default key `` ` ``, changeable; holding the mic button in the bottom-left dock also works). `⌘⇧M` mutes. The settings panel picks the microphone and speaker, mic level, a live test meter, echo cancellation and noise suppression. Audio goes directly between browsers (WebRTC); the server only relays the setup messages. Connections use Google's public STUN server (`stun.l.google.com`) to find a route. The mic only works on `localhost` or `https`; on very strict networks a TURN server may be needed.
- **Shapes and connectors** (`S`, or the shape button on the toolbar): a FigJam-style bar with a color, four connector styles (elbow, curved, arrow, plain line) and shapes (square, circle, diamond, triangle, inverted triangle, pill, cylinder, plus star, hexagon, parallelogram, speech bubble, plus sign and arrow under "More shapes"). Click to place a shape or drag to draw it (Shift keeps the sides equal); double-click or press Enter to type inside it. Picking a connector while a link is selected changes that link.
- **GIF library** (`Q`, the GIF button on the toolbar): search, then click to add a GIF or drag it onto the canvas. Dropping a GIF on a note puts it inside the note; the note editor has a "GIF" button, and documents have a "/" → GIF block. Tenor's public API was shut down on June 30, 2026, so search runs through **GIPHY** or **KLIPY**: without a key, search uses **Openverse** (Creative Commons GIFs, no key; each card shows its licence line). For classic reaction GIFs, get a free API key at developers.giphy.com, paste it into `data/giphy.key` and restart the server (or start it with `GIPHY_API_KEY=…`; `KLIPY_API_KEY=…` also works as a fallback). The key stays on the server. Without a key, the "Kütüphanem" (My library) tab, which holds GIFs you uploaded or used, still works.

## ADHD tools

- **"What should I do now?"** (`W`, ✨ top right): asks for your energy and how much time you have. Picks the single best-fitting job from due dates, energy, time estimate and the route, and brings it to the center of the screen. "Başla" (Start) sets the timer to that job.
- **Break it down** (`X` or ✂ on a card): splits a big job into 3–12 small steps, typed by hand or taken from templates such as writing, cleaning or email. The steps open as a linked task list next to the card.
- **Today panel** (`J`): notes due today or overdue, today's calendar plans and the route steps in one list, with checkboxes.
- **Body-doubling room**: when you start the timer, others see what you are working on and how many minutes are left (🎧 on your avatar). "Ben de" (Me too) starts a session together. You can turn sharing off in the Today panel.
- **Streaks and small rewards**: days with something finished show as ✓ on the calendar, and the Today panel shows the streak and weekly count. A weekly "you finished X things" summary appears. No penalties, only celebration.
- **Gentle reminders**: a browser notification for notes due today and calendar plans in the next 10 minutes. After a long stretch with no activity (25 min), or after 1.5 hours of nonstop work, the app asks "Mola ister misin?" (Want a break?).
- **Focus route** (`O`), **focus timer** with calm music (loops, YouTube), **brain dump** (`B`), **calm mode** (`S`), confetti.

## Accounts and invites

Optional. Without any account, everyone types a name, as before.

- In the people menu, "Giriş yap / hesap aç" (Sign in / create account) creates an account. A signed-in person's name comes from the account and shows a ✓ in the people list.
- **Invite link**: creates a 7-day link to the canvas you are on. The link opens the canvas even when it has a password.
- **"Uygulamaya giriş zorunlu"** (Login required to use the app): when on, no one without an account can see the canvases, images or search. New accounts can then only be opened with an invite. The session cookie is signed, lasts 30 days and is HttpOnly.

## Phone

On narrow screens the toolbar scrolls sideways and the panels take the full width. Pinch to zoom; double-tap creates or edits a note. You can add notes, view Today and check off tasks.

## Files

| File | Job |
|---|---|
| `main.go` | Gin server, routes, embedded static files |
| `board.go` | Board model and commands (create, write, move, tick, link, route, kanban, calendar…) |
| `features.go` | Section, document, stamp and vote commands |
| `extras.go` | Undo/redo, batch changes, comments, breakdown, focus room, finished-today counts |
| `hub.go` | WebSocket hub (`/ws`) |
| `canvases.go`, `components.go` | Canvases, passwords, components |
| `gifs.go` | GIF search proxy (GIPHY / KLIPY), library |
| `backup.go` | Hourly backups, restore, search across canvases |
| `auth.go` | Accounts, sessions, invites, "login required" |
| `store.go`, `upload.go`, `sounds.go` | Saving, image uploads, sound loops |
| `static/` | `index.html`, `app.css`, `app.js` (canvas), `more.js` (ADHD tools, search, export, accounts), `gif.js` (GIF library), `shapes.js` (shapes, connectors), `voice.js` (voice chat) |

## Keyboard shortcuts

| Key | What it does |
|---|---|
| `V` / `H` / Space | Select / pan |
| `N` / `T` | Note / task list |
| `G` / `P` / `U` / `Y` / `E` | Kanban / calendar / section / document / stamp |
| `L` / `R` / `O` | Link / draw route / start route |
| `W` / `J` / `X` | What now? / Today / break down |
| `B` / `S` / `M` / `D` / `C` / `K` | Brain dump / calm / theme / notebook / canvases / components |
| `⌘K` / `⌘Z` / `⌘⇧Z` / `⌘A` | Search / undo / redo / select all |
| `F` / `0` / `+` `−` | Fit / 100% / zoom |
| `Enter` / `Delete` / `Esc` | Edit / delete / close |

## Publishing and files

- **Publish a section:** select a section and press **Yayınla** in its bar. It becomes a read-only web page at `/p/<slug>`, open for 1, 7 or 30 days, with an optional password (stored as a bcrypt hash; **Rastgele** makes one). The page always shows the section as it is now. Publishing again replaces the old link; **Yayından kaldır** closes it. Links live in `data/publish.json`.
- **File cards:** drop any file (up to 25 MB) on the canvas, or pick it with the image button. Images become image cards; other files become file cards with a download button. Files are kept in `data/files/` and are always served as downloads, never opened in the browser.
- **Spec tool:** pick the document tool, click where the spec should go; the view glides in and you type right on the canvas.
