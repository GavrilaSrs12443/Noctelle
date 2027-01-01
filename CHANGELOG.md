# Changelog

All notable changes to **Noctelle** are documented in this file.

## [Unreleased]

### Added
- **Sanctuary Presets:** Save, apply, inline-rename, and delete favorite sanctuary moods (room, variant, lighting, companion, track, and ambience volumes) directly inside **Room Library**, with safe handling for active Focus Missions and active focus sessions.
- **Soundscape Presets:** Added one-click soundscape chips (**Rainy Midnight**, **Cozy Hearth**, **Ocean Breeze**, **Quiet Sanctuary**) inside **Ambient Sound Mixer**.
- **Quick Task Selector:** Clicking `Select Task` on the Focus Timer now opens a lightweight modal popover to pick, switch, or clear your active task—or jump directly to **Manage Tasks**.
- **Reusable Custom Confirmation Dialog:** Added an accessible custom dialog (`confirmDialog`) with focus trap, capture-phase `Escape`, focus restoration, and a 3-action unified **Reset All Local Data** flow (`Export backup & reset`, `Reset without backup`, `Cancel`).
- **Conditional Timer Reset Confirmation:** Protects running or paused focus sessions with elapsed time from accidental resets while leaving idle timers and breaks uninterrupted.
- **Draggable Timer Controls:** Added a subtle 6-dot drag grip on desktop, persistent widget coordinates across reloads, safe viewport clamping on resize/fullscreen/Distraction-Free mode, double-click reset on the header, and **Focus Timer Position** presets + Reset in **Settings**.
- **Optional Welcome Guide & Keyboard Shortcuts Reference:** Added a single-card first-time welcome guide (replayable via **Settings → View Guide**) and a desktop **Keyboard Shortcuts** reference card in **Settings**.
- **Emerald Citadel:** Added **Emerald Citadel** (`emerald-citadel`, Fantasy category, free) as the 11th sanctuary room in the Room Library with original `background.webp`, `thumbnail.webp`, and floor-mapped `scene.json`.

### Changed
- **3-Zone Audio Dock:** Reorganized the bottom Audio Dock into three balanced zones (*Now Playing · Playback Controls · Audio Access*), adding full track title readability on desktop/laptop, compact icon controls on mobile portrait, progressive disclosure on narrow screens (`<= 375px`), and an integrated `2px` bottom playback progress line on tablet and mobile.
- **Companion Sanctuary Information Architecture:** Organized Companion Sanctuary into 3 lightweight sub-tabs (**My Companion**, **Roster**, **Mission**), surfacing a subtle **Bond Level** chip and live status caption alongside the companion playground, and routing the timer's **Start Focus Mission** CTA directly to the **Mission** tab.
- **Quick Add Task:** Simplified the Tasks drawer form to a single-line **Quick Add** input with optional `+ Details` progressive disclosure (auto-expanding during task edit) and rapid-submit duplicate prevention.
- **Session Complete Modal:** Refined the **Session Complete** modal to display **Time Together**, **Bond Level** (normal focus) or **Mission Progress** (active mission), a compact **Bond Progress bar**, and gentle **Bond Level-Up / Milestone Unlocked / Daily Focus Goal** acknowledgments.

### Improved
- **Overlay Management & Accessibility:** Unified topmost-only `Escape` dismissal across confirmation dialogs, Method Selector, Celebration Overlay, modal popovers, and drawers; added focus trapping and focus restoration to modal popovers and the Celebration Overlay; added `aria-haspopup`/`aria-controls`/`aria-expanded` to popover triggers; and prevented global shortcuts (`Space`, `D`, `F`) from firing inside inputs, `contenteditable`, focused buttons, modifier combos, or behind open modals.
- **Focus Timer Micro-Refinements:** Displayed complete method names (`Pomodoro`, `Deep Focus`, `Long Session`, `Custom`, `Stopwatch`) in the collapsed selector while keeping duration details in the dropdown; refined the **Start Focus Mission** CTA alignment and full-width **Daily Goal** progress bar; auto-collapsed the Custom Timer dropdown after clicking **Apply**.
- **Design System & Light Mode Polish:** Improved Light Lavender Dawn contrast on `.room-status-tag` badges (`ACTIVE`/`PREVIEW`) and unchecked `.toggle` switches; added visible focus rings and `:disabled` styling on form inputs and sliders; aligned `-webkit-backdrop-filter` across glassmorphic surfaces.
- **Reliability & Performance:** Preserved unparseable `localStorage` payloads under `noctelle_state_v1_corrupt_backup` and surfaced storage errors via toast; added multi-tab `storage` synchronization; paused `AtmosphereEngine` and `CompanionEngine` `requestAnimationFrame` loops when tabs are hidden (and on Reduced Motion for atmosphere); memoized timer digit/title DOM writes; eliminated a duplicate `1.44 MB` initial preview image request in `index.html`; and added `.gif`/`.m4a` MIME types to `server.ps1`.

### Fixed
- Updated stale empty-state directional copy in **Tasks** (`"Create one above to begin."`).
- Prevented rapid double-clicks on confirmation triggers from accidentally dismissing the dialog via an immediate backdrop click.

### Removed
- Removed the Stardust virtual currency from the UI (header, My Journey, Statistics, Session History, Settings, and completion notifications) and disabled Stardust generation, while retaining legacy Stardust fields as inactive data in `localStorage` for backward compatibility.
- Hidden the legacy **Owned Gear** UI from Companion Sanctuary (preserving inactive `equipped`/`ownedItems` fields in `localStorage` for backward compatibility with older backups).

## [v0.9.1] — The Stability Update (2026-12-31)

### Audio Balancing
- Balanced Ambience output volume against Music by routing ambient channels through a native Web Audio API `GainNode` makeup-gain bus (`rain`, `ocean`, `night-forest`, and `fireplace`) with multi-layer headroom scaling and a soft-knee `DynamicsCompressorNode` limiter.
- Preserved original MP3 files, seamless crossfade looping, 0% full mute, independent channel sliders, and unchanged Music / YouTube / Chime levels.

### Focus Session Selector & Responsive Stability
- Refactored the Focus Session mode selector (`#timer-expanded-panel`) into a top-level portal outside `#timer-widget` so opening or closing it never clips against parent boundaries or alters timer panel dimensions (`0px` horizontal and vertical layout shift).
- Preserved the viewport-aware floating dropdown on desktop, laptop, and tablet while switching to a compact bottom sheet / modal with scrim on smartphone portrait and short landscape viewports.
- Added dismissal via preset selection, close button, scrim/outside click, and `Escape` key while keeping active focus timers running uninterrupted.
- Refined responsive layout rules using both viewport width and viewport height to prevent overlap between the Focus Session panel, Music Player dock, and bottom navigation across tested desktop, laptop, tablet, and smartphone viewports.

### Documentation
- Simplified the `README.md` header to a minimal two-badge layout (`Version` and `Status`).

## [v0.9.0] — The Sanctuary Update (Pre-release / In Development)

### Brand Identity & Documentation
- Integrated official Noctelle branding assets (`assets/branding/noctelle-logo.png`, `noctelle-background.webp`, `favicon.ico`, `icon-32.png`, `icon-64.png`, `icon-192.png`, `icon-512.png`).
- Updated header logo, browser favicons, and added a lightweight zero-delay opening splash that respects Reduced Motion, Performance Mode, and active timers.
- Added **About Noctelle** section inside **Settings** displaying logo, version (`v0.9.0`), update name, development status, description, and GitHub repository link.
- Centralized application version metadata in `js/version.js`.
- Rewrote `README.md` as a product introduction and portfolio overview with branding visuals and companion previews.

### Audio Simplification & Reliability
- Removed Spotify Embed / Spotify IFrame API integration, tab, and legacy state cleanup (retaining **Noctelle Originals**, **Favorites**, **Local Music**, **YouTube**, and **Ambience**).
- Implemented centralized single-active-source audio management preventing simultaneous music playback.
- Separated independent **Master**, **Music**, **Ambience**, and **Sound Effects** volume controls with Master Mute preserving saved slider levels.
- Added **Pause Media When Timer Ends** setting, temporary media volume ducking during completion chimes, and expanded YouTube error/state handling.

### Free Room Library & 8-Companion System
- Integrated **Room Expansion Pack V1**: 10 free high-resolution rooms (`rooms.json` + per-room `scene.json`) with category filtering, live preview, Apply, subtle room-specific ambient Canvas effects, and lighting presets (removed non-functional Ambient Lamp Glow).
- Integrated all **8 official animated companions** (`Lunar Cat`, `Cloud Bunny`, `Arctic Fox`, `Aurora Penguin`, `Polar Bear`, `Moon Dragon`, `Starlit Owl`, `Blossom Shiba`) with 512×512 8-frame PNG sprite sheets, lazy loading, smart next-state preloading, and active-only memory release.
- Removed old procedural 2D companion renderer fallback.

### My Journey, Statistics & UX Polish
- Replaced Stardust Collection navigation with **My Journey**, tracking individual companion Bond Levels, local-timezone period metrics, nearest milestone, and dated Memory Collection.
- Moved legacy equipment access to compact **Owned Gear** inside Companion Sanctuary and simplified companion interactions.
- Upgraded **Statistics → Recent Session History** with latest-5 default view, *View All History*, period filtering, and confirmed individual session deletion.
- Added Custom Timer **Focus** vs **Personal / Break** purpose selector, fixed Focus Session dropdown horizontal layout shift, centered timer digits, simplified UI themes to **Dark** and **Light**, and fixed mobile toast positioning.
