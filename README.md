# Noctelle — Atmospheric Focus Companion

> **Focus together. Rest together.**

Noctelle is a local-first, atmospheric focus and productivity web application built with native web technologies (HTML5, CSS3, Vanilla ES Modules, Canvas 2D API, Web Audio API, LocalStorage, and the official YouTube IFrame Player API). It combines a timestamp-accurate Pomodoro & focus timer, to-do list, an animated 2.5D virtual companion, hybrid music & procedural ambient sound mixer, and a gentle Stardust reward system with zero punishment mechanics.

---

## Running Locally

No build step, database server, or login is required.

### Option 1: Built-in Windows PowerShell Server (Zero Dependencies)
From the `noctelle` directory, run:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\server.ps1 -Port 4173
```
Then open `http://localhost:4173/` in your browser.

### Option 2: Python or Node (if installed)
```bash
python -m http.server 4173
# or
npx serve -l 4173
```

---

## Project Structure

```text
noctelle/
├── index.html              # Semantic HTML5 workspace & views
├── server.ps1              # Zero-dependency local static HTTP server (Windows)
├── README.md               # Project documentation, asset licenses & skill report
├── assets/
│   └── favicon.svg         # Original Noctelle crescent moon & star emblem
├── css/
│   ├── tokens.css          # Dark Midnight & Light Lavender Dawn design tokens
│   ├── base.css            # Accessibility, focus-visible, reduced motion, performance mode
│   ├── layout.css          # Immersive workspace, navigation, persistent dock, fullscreen mode
│   ├── components.css      # Timer, tasks, popovers, collection, statistics, settings
│   └── companion.css       # Companion focus stage & interactive room playground
└── js/
    ├── main.js             # App bootstrap, view router, theme/scene sync, keyboard shortcuts
    ├── store.js            # LocalStorage persistence, state schema, JSON backup export/import
    ├── atmosphere.js       # 6 procedural Canvas 2D atmospheric scenes
    ├── timer.js            # Timestamp-accurate Pomodoro, Deep Focus, Long, Custom & Stopwatch
    ├── tasks.js            # To-do CRUD, categories, priority, sort/filter & active task binding
    ├── companion.js        # 2.5D animated virtual companion & 7-state animation state machine
    ├── rewards.js          # Stardust economy, companion XP/levels & Collection shop
    ├── audio.js            # 8-channel Web Audio ambient mixer, built-in synth, local audio & YouTube API
    ├── stats.js            # Actual-data statistics & custom Canvas charts
    └── ui.js               # Toasts, accessible popovers, offline indicator
```

---

## Features Implemented

### 1. Atmospheric Themes & 6 Celestial Scenes
- **Dark Mode (Default):** Midnight Celestial palette (`#080B17`, `#141B32`, `#262344`, `#8877C7`, `#80BCE8`, `#E5C888`).
- **Light Mode (Lavender Dawn):** Dedicated morning sky atmosphere (`#EFEBF8` → `#FCE7DC`) with high-contrast indigo ink.
- **System Mode:** Follows OS `prefers-color-scheme` automatically.
- **6 Live Scenes:** Aurora Night, Rainy Midnight, Cosmic Dream, Moonlit Ocean, Enchanted Night, and Lavender Dawn — switchable without interrupting the timer or audio.
- **Accessibility & Efficiency:** Supports `prefers-reduced-motion`, manual Reduced Motion toggle, Performance Mode (disables blur & heavy particles), and throttles/pauses rendering when the browser tab is hidden.

### 2. Timestamp-Accurate Timer & Pomodoro
- **Modes:** Pomodoro (25/5 + Long Break after 4 cycles), Deep Focus (50/10), Long Session (90m), Custom Timer, and Open Stopwatch.
- **Accuracy:** Computes remaining/elapsed time from `Date.now()` timestamps (`endTime` / `startTime`) persisted in `localStorage`. Survives background tab throttling and page refreshes.
- **Anti-Double-Reward Guard:** Every started session receives a unique `sessionId`; completed IDs are recorded in `rewardedSessionIds` to prevent duplicate Stardust, XP, or history logging.
- **Controls & Shortcuts:** Start/Pause (`Space`), Resume, Reset, Skip Break, Fullscreen Focus Mode (`F`), optional auto-start next session, gentle Web Audio completion chime, and optional Browser Notifications.

### 3. To-Do List System
- Create, edit, delete, complete, filter (All / Active / Completed / Category), and sort (Newest / Priority / Most Focused / A–Z) tasks.
- Supports `Work`, `Study`, `Personal`, and custom user-created categories, optional priority, target session count, actual focus duration, and optional notes.
- Pin any task to the Focus Timer to log completed minutes and sessions automatically.

### 4. Animated Virtual Companion & Playground
- **Flagship Companion:** *Lunar Cat* (default name: *Lumi*), plus 5 unlockable companions (*Arctic Fox*, *Cloud Bunny*, *Aurora Penguin*, *Polar Bear*, *Moon Dragon*).
- **7-State Animation State Machine:** `idle`, `focus`, `paused`, `complete`, `break`, `pet`, `return`.
- **Cozy Sanctuary & Break Playground:** Pet, Play, Give Treat, Use Toy, rename companion, and equip unlocked beds/pillows, toys, accessories, and room decor. Interactions stay quiet during focus and become lively during breaks (always optional, never mandatory).

### 5. Stardust Rewards & Collection (Zero Punishment)
- **Stardust:** 1 Stardust per 5 completed focus minutes (25m = 5, 50m = 10, 90m = 18) + one-time daily goal bonus (+5 Stardust/day).
- **Companion XP:** Earned on completed focus sessions with level progression.
- **No Guilt Mechanics:** Companions never die, starve, or scold you for pausing or taking time off.

### 6. Hybrid Music Player & 8-Channel Ambient Mixer
- **Procedural Ambient Mixer (Web Audio API):** Rain, Thunder, Ocean Waves, Fireplace, Wind, Night Ambience, Coffee Shop, and White Noise — each with independent volume sliders, plus Master Volume and Mute.
- **Internal Music Player:**
  - *Original Built-in Synth Soundscapes* (Lo-fi, Ambient Piano, Chill Instrumental, Space Ambience, Deep Focus) generated in real time via Web Audio API.
  - *Local Audio File Import* (`.mp3`, `.wav`, `.ogg`, `.m4a`) via browser file picker.
  - Play/Pause, Next/Previous, Shuffle, Repeat, Volume — stays playing across view switches.
- **YouTube IFrame Player API:** Supports video and playlist URLs inside a visible, Terms-compliant mini dock with offline and embed-restriction error handling.

### 7. Statistics & Local Backup
- Displays strictly actual recorded sessions: Total Focus Time, Sessions Completed, Stardust Earned, Companion Level, 7-day bar chart, Category breakdown chart, and Session History.
- Full JSON Backup Export and Import restore in Settings.

---

## Asset Sources & Licenses

All visual, icon, and audio assets in Noctelle are **100% original and procedurally generated**:
- `assets/favicon.svg`: Original SVG artwork created for Project Noctelle (MIT / project-owned).
- **Atmospheric Scenes & 2.5D Companion Art:** Rendered procedurally via HTML5 Canvas 2D API — no external stock images or copyrighted character sprites used.
- **Audio & Ambient Soundscapes:** Synthesized in real time via Web Audio API — zero third-party copyrighted audio files bundled.
- **Typography:** Loads `Outfit` and `Plus Jakarta Sans` from Google Fonts (SIL Open Font License 1.1) with clean local system font fallbacks for offline use.

---

## Skill Usage Report

| Requested Skill | Availability in Antigravity | How Applied |
| :--- | :--- | :--- |
| `anti-slop-design` | **Not installed** (Manual fallback) | Applied Anti-Slop principles manually: open celestial sanctuary layout instead of boxed SaaS cards, purposeful restrained glows, clear visual hierarchy around timer & companion, generous breathing room. |
| `frontend-design` | **Not installed** (Manual fallback) | Applied bespoke visual identity design manually: custom Dark Midnight & Lavender Dawn palettes, custom canvas atmosphere, tailored typography, and cohesive translucent controls. |
| `impeccable` | **Not installed** (Manual fallback) | Applied critique, distill, adapt, and harden principles manually across responsive breakpoints, state management, and anti-double-reward logic. |
| `webapp-testing` | **Not installed** (Fallback: built-in `browser` subagent) | Used Antigravity's built-in browser agent against the local server (`http://localhost:4173/`) to run live interactive tests. |
| `a11y-debugging` | **Installed & read** | Reviewed `a11y-debugging/SKILL.md` and applied its guidelines: semantic landmarks, skip link, ARIA labels/switches/tabs, zero orphaned form inputs, keyboard shortcuts, and accessible contrast. |

---

## V3 Overhaul Highlights (Scene-First Immersive Productivity Sanctuary)

- **Scene-First 2.5D Cozy Celestial Study Room (`js/room.js`):** Full-viewport 1-point perspective study sanctuary featuring a wooden study desk, glowing laptop, customizable-color desk lamp, ergonomic chair, bookshelf with star jar, fairy string lights, cushioned window bench, woven area rug, hanging lantern / physical in-room decor slot, and a **true transparent panoramic window cutout** through which all 6 live Canvas 2D atmospheric skies (*Aurora Night*, *Rainy Midnight*, *Cosmic Dream*, *Moonlit Ocean*, *Enchanted Night*, *Lavender Dawn*) animate in real time.
- **Natural Companion Integration (`js/companion.js`, `css/companion.css`):** Companion sits naturally inside the room with selectable resting spots (**Cozy Rug**, **Window Seat**, **Desk Nook**) and reacts to Focus, Break, Pet, Play, Treat, and Toy states.
- **Intentional Menu & Drawer Architecture (`index.html`, `css/layout.css`, `js/main.js`):**
  - Compact Desktop **Left Navigation Rail** with icon + clear label (`Focus`, `Tasks`, `Companion`, `Collection`, `Statistics`, `Room`).
  - **Integrated Slide-Over Workspace Drawer** so opening Tasks, Room, Companion, Collection, Statistics, or Settings never resets the timer, never stops music, and keeps the live sanctuary visible.
  - **Floating Focus Timer Widget** supporting Compact mode, Expanded mode (all 5 timer modes + custom inputs), safe viewport-clamped Desktop Dragging, and Distraction-Free Fullscreen (`F`).
- **Live Room Customization:** Customize Desk Lamp Color (*Warm Amber*, *Lavender Mist*, *Moonlight Blue*, *Rose Dusk*), Lighting Presets (*Cozy Study*, *Midnight Dim*, *Clear Studio*, *Focus Aura*), Camera Framing (*Wide Sanctuary*, *Desk Nook*, *Window Seat*), Companion Resting Spot, and physical Room Decor (*Paper Lantern*, *Brass Telescope*, *Moon Crystal*, *Midnight Books*).

---

## V2 Overhaul Highlights (Visual, Motion & UX)

- **Multi-Layer Atmospheric Scenes (`js/atmosphere.js`):** Upgraded all 6 celestial environments with foreground/midground/background depth (3-layer alpine ridges & aurora curtains, midnight skyline + warm bokeh rain, nebula + ringed planet, moonlit headland & ocean swells, twilight valley + lantern aura, warm dawn rays + layered pastel clouds, plus subtle shooting stars).
- **Expressive 2.5D Companion (`js/companion.js`):** ~1.5× larger sanctuary presence, Lunar Cat forehead crescent, whiskers, dual-highlight eyes, animated yawning, stretching, happy jumps, treat chomping with crumbs, and toy-tracking hops.
- **Zero-Emoji Custom SVG Collection (`js/illustrations.js`, `js/rewards.js`):** Replaced all 20 emoji placeholders (6 companions + 14 beds/toys/accessories/decor) with original custom inline SVG illustrations, clean status badges (`Active`, `Equipped`, `Owned`, `Locked`), and duplicate-free controls.
- **Anti-Slop Layout & 5-Tier Button Hierarchy (`css/layout.css`, `css/components.css`):** Eliminated pill-soup, balanced desktop Focus Sanctuary (editorial timer left, charismatic companion right, collapsible tasks drawer), crisp sticky header backdrop scrim, and a completely redesigned single-row mobile audio dock with zero button collisions.
- **Motivation & Celebration (`js/rewards.js`, `js/stats.js`, `js/main.js`):** Added inline Daily Focus Goal progress, 6 guilt-free Focus Milestones in a balanced 3×2 grid, deduplicated toasts (`js/ui.js`), richer multi-voice built-in synth (`js/audio.js`), and a tasteful skippable Session Completion Celebration overlay.

---

## 6-Viewport Browser QA Results (V2 Final)

Verified on `http://localhost:4173/` with **0 console errors** and **0 failed network requests**:

| Viewport | Overflow Check (`scrollWidth <= innerWidth`) | Dock / Nav Collision | Clipping & Layout | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| `1440 × 900` | PASS (`1440 <= 1440`) | None | Balanced 2-column Focus Sanctuary, 3×2 Milestones, 20/20 custom SVG Collection, topbar scrim clean | **PASS** |
| `1366 × 768` | PASS (`1366 <= 1366`) | None | Clean above-the-fold composition | **PASS** |
| `1024 × 768` | PASS (`1024 <= 1024`) | None | Clean responsive desktop/tablet transition | **PASS** |
| `768 × 1024` | PASS (`768 <= 768`) | None | Mobile nav + dock spaced cleanly | **PASS** |
| `390 × 844` | PASS (`390 <= 390`) | None | Centered timer, all 5 mode tabs visible, zero dock collision | **PASS** |
| `360 × 800` | PASS (`360 <= 360`) | None | Centered timer & task bar, all 5 mode tabs fit inside `328px` | **PASS** |

---

## Known Limitations & Honest Notes

1. **Skill Installation Availability:** `anti-slop-design`, `frontend-design`, `impeccable`, and `webapp-testing` are third-party GitHub skills not listed in the official Antigravity Marketplace catalog (`search_marketplace` returned 0 results); no untrusted external scripts were executed. Their principles were applied transparently as manual fallback alongside the installed `a11y-debugging` skill and Antigravity's built-in browser QA agent.
2. **Companion Art Engine:** Companions use a custom procedural 2.5D Canvas 2D rig + custom inline SVG portraits rather than pre-rendered external 3D/Lottie/Rive binary files.
3. **Built-in Music vs. Recorded MP3s:** Built-in tracks are clearly labeled as **Original Procedural Synth Soundscapes** (Web Audio API multi-voice bass + detuned chords + gentle melody); users can also import local `.mp3`/`.wav`/`.ogg`/`.m4a` files or load YouTube playlists.
4. **Local Audio Persistence:** Browser security restricts persisting local disk paths across page reloads via `localStorage`; imported local audio tracks play throughout the active session and can be re-imported anytime.
5. **Automated Celebration Overlay Capture:** The browser QA sandbox restricts `page.evaluate()` / direct `localStorage` injection and file downloads, so `#session-complete-overlay` was verified present in DOM (`count=1`) and wired to `TimerController.onSessionComplete`, while live timer-to-zero celebration can be experienced directly in the browser (e.g., Custom 1-minute session).
