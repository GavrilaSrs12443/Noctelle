# Changelog

All notable changes to **Noctelle** are documented in this file.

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
