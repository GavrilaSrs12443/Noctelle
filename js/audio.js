/* ==========================================================================
   Noctelle — Centralized Audio Source Manager & Independent Channel Engine
   - Strictly ONE music source active at a time:
     1. Noctelle Originals (HTMLAudioElement)
     2. Local Music (HTMLAudioElement)
     3. YouTube (Official YouTube IFrame Player API)
   - Detects native playback inside YouTube embed and pauses previous source
   - Independent Audio Channels: Master, Music, Ambience, SFX, Master Mute
   - Never autoplays on page refresh; persists all preferences to localStorage
   ========================================================================== */

import { store } from './store.js';
import { escapeHTML, showToast } from './ui.js';

const PLAYLIST_URL = './assets/audio/playlist.json';
const VALID_SFX_EVENTS = new Set([
  'session-complete',
  'mission-complete',
  'pet-reaction',
  'toy-play',
]);

const SOURCE_LABELS = {
  originals: 'Originals',
  local: 'Local',
  youtube: 'YouTube',
};

const FALLBACK_MANIFEST = {
  version: 1,
  album: 'Noctelle Originals — Volume 1',
  tracks: [
    {
      id: 'under-the-aurora',
      title: 'Under the Aurora',
      src: 'assets/audio/music/under-the-aurora.mp3',
      durationSeconds: 90.04,
      artist: 'Noctelle Originals',
      genre: 'Lo-fi',
      cover: 'assets/audio/covers/under-the-aurora.webp',
    },
    {
      id: 'mochis-nap',
      title: 'Mochi’s Nap',
      src: 'assets/audio/music/mochis-nap.mp3',
      durationSeconds: 75.05,
      artist: 'Noctelle Originals',
      genre: 'Lo-fi',
      cover: 'assets/audio/covers/mochis-nap.webp',
    },
    {
      id: 'midnight-windows',
      title: 'Midnight Windows',
      src: 'assets/audio/music/midnight-windows.mp3',
      durationSeconds: 58.23,
      artist: 'Noctelle Originals',
      genre: 'Ambient Piano',
      cover: 'assets/audio/covers/midnight-windows.webp',
    },
    {
      id: 'between-the-stars',
      title: 'Between the Stars',
      src: 'assets/audio/music/between-the-stars.mp3',
      durationSeconds: 80.04,
      artist: 'Noctelle Originals',
      genre: 'Space Ambient',
      cover: 'assets/audio/covers/between-the-stars.webp',
    },
    {
      id: 'lavender-morning',
      title: 'Lavender Morning',
      src: 'assets/audio/music/lavender-morning.mp3',
      durationSeconds: 90.04,
      artist: 'Noctelle Originals',
      genre: 'Soft Piano',
      cover: 'assets/audio/covers/lavender-morning.webp',
    },
    {
      id: 'little-break',
      title: 'Little Break',
      src: 'assets/audio/music/little-break.mp3',
      durationSeconds: 60.45,
      artist: 'Noctelle Originals',
      genre: 'Chill Lo-fi',
      cover: 'assets/audio/covers/little-break.webp',
    },
  ],
  ambience: [
    { id: 'rain', title: 'Rain', src: 'assets/audio/ambience/rain.mp3', durationSeconds: 30.04, loop: true, defaultVolume: 0.35 },
    { id: 'fireplace', title: 'Fireplace', src: 'assets/audio/ambience/fireplace.mp3', durationSeconds: 30.04, loop: true, defaultVolume: 0.35 },
    { id: 'ocean', title: 'Ocean Waves', src: 'assets/audio/ambience/ocean.mp3', durationSeconds: 30.04, loop: true, defaultVolume: 0.35 },
    { id: 'night-forest', title: 'Night Forest', src: 'assets/audio/ambience/night-forest.mp3', durationSeconds: 30.04, loop: true, defaultVolume: 0.35 },
  ],
  sfx: [
    { id: 'session-complete', title: 'Session Complete', src: 'assets/audio/sfx/session-complete.mp3', durationSeconds: 2.14 },
    { id: 'mission-complete', title: 'Mission Complete', src: 'assets/audio/sfx/mission-complete.mp3', durationSeconds: 3.53 },
    { id: 'pet-reaction', title: 'Pet Reaction', src: 'assets/audio/sfx/pet-reaction.mp3', durationSeconds: 2.53 },
    { id: 'toy-play', title: 'Toy Play', src: 'assets/audio/sfx/toy-play.mp3', durationSeconds: 2.85 },
  ],
};

function formatTrackTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* Measured per-source makeup gain (via Web Audio RMS/Peak audit):
   Music tracks average -24.4 dBFS RMS, whereas Ambience MP3s are mastered
   at -31.4 dBFS (rain/ocean/night-forest) and -37.9 dBFS (fireplace).
   Routing Ambience through a shared Web Audio Gain + Soft Limiter bus
   applies clean makeup gain (>1.0) without modifying original MP3 files
   or clipping when multiple layers play together. */
const AMBIENCE_MAKEUP_GAIN = {
  rain: 2.8,           // +8.9 dB (peak -10.96 -> -2.0 dBFS)
  ocean: 2.8,          // +8.9 dB (peak -11.74 -> -2.8 dBFS)
  'night-forest': 2.8, // +8.9 dB (peak -10.62 -> -1.7 dBFS)
  fireplace: 4.2,      // +12.5 dB (brings -37.9 dBFS body up; bus limiter tames crackle peaks)
};

/* Shared Web Audio Ambience Bus with Soft Limiter (zero dependencies) */
class AmbienceAudioBus {
  constructor() {
    this.ctx = null;
    this.limiter = null;
  }

  ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      this.limiter = this.ctx.createDynamicsCompressor();
      // Transparent soft-knee protective limiter to prevent clipping on crackles or multi-layer stacks
      this.limiter.threshold.value = -5;
      this.limiter.knee.value = 12;
      this.limiter.ratio.value = 10;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.14;
      this.limiter.connect(this.ctx.destination);
      return this.ctx;
    } catch {
      return null;
    }
  }
}

/* Dual-HTMLAudioElement Crossfade Loop Channel routed through Web Audio Gain + Limiter */
class CrossfadeAmbientChannel {
  constructor(src, bus, makeupGain = 2.8) {
    this.src = src;
    this.bus = bus;
    this.makeupGain = makeupGain;
    this.a = new Audio(src);
    this.b = new Audio(src);
    this.a.preload = 'none';
    this.b.preload = 'none';
    this.a.crossOrigin = 'anonymous';
    this.b.crossOrigin = 'anonymous';

    this.gainA = null;
    this.gainB = null;
    this.webAudioConnected = false;

    this.active = this.a;
    this.standby = this.b;
    this.targetVol = 0;
    this.channelMaster = 0.85;
    this.headroom = 1;
    this.running = false;
    this.crossfading = false;
    this.timerId = null;
    this.fadeId = null;
  }

  ensureWebAudioGraph() {
    if (this.webAudioConnected || !this.bus) return this.webAudioConnected;
    const ctx = this.bus.ensureContext();
    if (!ctx || !this.bus.limiter) return false;
    try {
      const srcA = ctx.createMediaElementSource(this.a);
      const srcB = ctx.createMediaElementSource(this.b);
      this.gainA = ctx.createGain();
      this.gainB = ctx.createGain();
      this.gainA.gain.value = 0;
      this.gainB.gain.value = 0;
      srcA.connect(this.gainA).connect(this.bus.limiter);
      srcB.connect(this.gainB).connect(this.bus.limiter);
      this.a.volume = 1;
      this.b.volume = 1;
      this.webAudioConnected = true;
      return true;
    } catch {
      return false;
    }
  }

  setDeckGain(deck, value) {
    const clean = Math.max(0, value);
    if (this.webAudioConnected && this.bus?.ctx) {
      const node = deck === this.a ? this.gainA : this.gainB;
      if (node) {
        const now = this.bus.ctx.currentTime;
        node.gain.setTargetAtTime(clean, now, 0.02);
        return;
      }
    }
    deck.volume = Math.min(1, clean);
  }

  computeEffectiveGain() {
    if (this.targetVol <= 0.002 || this.channelMaster <= 0.002) return 0;
    return Math.max(0, this.targetVol * this.channelMaster * this.makeupGain * this.headroom);
  }

  setVolume(channelVol, channelMaster, allowStart = true, headroom = 1) {
    this.targetVol = Math.max(0, Math.min(1, channelVol));
    this.channelMaster = Math.max(0, Math.min(1, channelMaster));
    this.headroom = Math.max(0.5, Math.min(1, headroom));
    const effective = this.computeEffectiveGain();

    if (effective <= 0.002) {
      this.stop();
      return;
    }

    if (!this.running) {
      if (!allowStart) return; // Never autoplay on page refresh!
      this.ensureWebAudioGraph();
      if (this.bus?.ctx?.state === 'suspended') {
        this.bus.ctx.resume().catch(() => {});
      }
      this.running = true;
      this.active.currentTime = 0;
      this.setDeckGain(this.standby, 0);
      this.setDeckGain(this.active, effective);
      this.active.play().catch(() => {});
      this.startCrossfadeWatch();
    } else if (!this.crossfading) {
      this.setDeckGain(this.active, effective);
    }
  }

  startCrossfadeWatch() {
    if (this.timerId) return;
    this.timerId = window.setInterval(() => {
      if (!this.running || this.crossfading) return;
      const dur = this.active.duration;
      if (!Number.isFinite(dur) || dur <= 3) return;
      if (dur - this.active.currentTime <= 1.8) {
        this.triggerCrossfade();
      }
    }, 250);
  }

  triggerCrossfade() {
    this.crossfading = true;
    const outgoing = this.active;
    const incoming = this.standby;
    incoming.currentTime = 0;
    this.setDeckGain(incoming, 0.001);
    incoming.play().catch(() => {});

    const steps = 16;
    let step = 0;
    if (this.fadeId) clearInterval(this.fadeId);
    this.fadeId = window.setInterval(() => {
      step += 1;
      const frac = Math.min(1, step / steps);
      const effective = this.computeEffectiveGain();
      this.setDeckGain(outgoing, Math.max(0, effective * (1 - frac)));
      this.setDeckGain(incoming, Math.max(0, effective * frac));
      if (frac >= 1 || !this.running) {
        clearInterval(this.fadeId);
        this.fadeId = null;
        outgoing.pause();
        outgoing.currentTime = 0;
        this.setDeckGain(outgoing, 0);
        this.active = incoming;
        this.standby = outgoing;
        this.crossfading = false;
      }
    }, 100);
  }

  stop() {
    this.running = false;
    this.crossfading = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.fadeId) {
      clearInterval(this.fadeId);
      this.fadeId = null;
    }
    this.a.pause();
    this.b.pause();
    this.setDeckGain(this.a, 0);
    this.setDeckGain(this.b, 0);
  }
}

export class AudioEngine {
  constructor() {
    this.manifest = FALLBACK_MANIFEST;
    this.tracks = [...FALLBACK_MANIFEST.tracks];
    this.ambienceCatalog = [...FALLBACK_MANIFEST.ambience];
    this.sfxCatalog = [...FALLBACK_MANIFEST.sfx];

    // Centralized Audio Source Manager state
    this.activeSource = store.get().audio.activeSource || 'originals';
    this.switchToken = 0; // Prevents race conditions during rapid source switching
    this.isPlaying = false;
    this.isSeeking = false;
    this.userInteractedAmbience = false;

    // 1 & 2. Single persistent HTMLAudioElement for Noctelle Originals & Local Music
    this.musicEl = new Audio();
    this.musicEl.preload = 'metadata';
    this.localTracks = [];
    this.localIndex = 0;

    // 3. YouTube IFrame Player API state
    this.ytPlayer = null;
    this.ytReady = false;
    this.ytApiLoading = false;
    this.ytTitle = 'YouTube';
    this.ytPendingLoad = null;

    // Independent Ambience (Web Audio Bus + Soft Limiter) & SFX state
    this.ambienceBus = new AmbienceAudioBus();
    this.ambientChannels = {};
    this.sfxCooldown = {};
    this._uiBound = false;

    this.bindAudioElementEvents();
    this.bindUI();
    this.loadManifest();
  }

  /* ==================== Manifest & Startup (Zero Autoplay) ==================== */
  async loadManifest() {
    try {
      const res = await fetch(PLAYLIST_URL);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
          this.manifest = data;
          this.tracks = data.tracks;
          this.ambienceCatalog = Array.isArray(data.ambience) ? data.ambience : FALLBACK_MANIFEST.ambience;
          this.sfxCatalog = Array.isArray(data.sfx) ? data.sfx : FALLBACK_MANIFEST.sfx;
        }
      }
    } catch {
      // Keep embedded FALLBACK_MANIFEST mirror of playlist.json
    }

    // Create each crossfade ambient channel ONCE (prevent duplicate instances)
    for (const amb of this.ambienceCatalog) {
      if (!this.ambientChannels[amb.id]) {
        const makeup = AMBIENCE_MAKEUP_GAIN[amb.id] ?? 2.8;
        this.ambientChannels[amb.id] = new CrossfadeAmbientChannel(`./${amb.src}`, this.ambienceBus, makeup);
      }
    }

    // Prepare initial track metadata without autoplaying
    const savedSource = store.get().audio.activeSource;
    if (savedSource === 'youtube') {
      this.activeSource = 'youtube';
    } else {
      // Local blob URLs cannot persist across reload; any legacy/invalid source defaults safely to originals
      this.activeSource = 'originals';
    }

    const current = this.getCurrentOriginalTrack();
    if (current && !this.musicEl.src) {
      this.musicEl.src = `./${current.src}`;
    }

    // Restore saved YouTube URL input WITHOUT auto-playing on refresh
    const a = store.get().audio;
    const ytInput = document.getElementById('youtube-url-input');
    if (ytInput && a.youtubeUrl) ytInput.value = a.youtubeUrl;

    // Apply volume values WITHOUT starting playback (allowStart = false)
    this.applyVolumes({ allowStart: false });
    this.renderAll();
  }

  /* ==================== Centralized Audio Source Manager ==================== */
  saveCurrentPosition(sourceName) {
    let pos = 0;
    if (sourceName === 'originals' || sourceName === 'local') {
      pos = Number.isFinite(this.musicEl.currentTime) ? this.musicEl.currentTime : 0;
    } else if (sourceName === 'youtube' && this.ytPlayer && typeof this.ytPlayer.getCurrentTime === 'function') {
      try { pos = this.ytPlayer.getCurrentTime() || 0; } catch {}
    }
    store.update((s) => {
      if (!s.audio.savedPositions) s.audio.savedPositions = {};
      s.audio.savedPositions[sourceName] = Math.round(pos * 10) / 10;
    }, 'audio-pos');
  }

  /**
   * Pause (or safely unmount if uncontrollable) every music source OTHER than `keepSource`.
   * Guarantees strictly ONE music source can play at any moment.
   */
  pauseAllOtherSources(keepSource) {
    // 1 & 2. Pause HTMLAudioElement (Originals / Local)
    if (keepSource !== 'originals' && keepSource !== 'local') {
      if (!this.musicEl.paused) {
        this.saveCurrentPosition(this.activeSource === 'local' ? 'local' : 'originals');
        this.musicEl.pause();
      }
    }

    // 3. Pause or release YouTube player & collapse floating mini-dock so it never overlaps UI
    if (keepSource !== 'youtube' && this.ytPlayer) {
      this.saveCurrentPosition('youtube');
      try {
        if (typeof this.ytPlayer.pauseVideo === 'function') {
          this.ytPlayer.pauseVideo();
        } else {
          this.closeYouTube();
        }
      } catch {
        this.closeYouTube();
      }
      document.getElementById('yt-mini-dock')?.classList.add('hidden');
    }
  }

  /**
   * Switch active source with race-condition token guard.
   */
  activateSource(nextSource) {
    const token = ++this.switchToken;
    const prevSource = this.activeSource;

    if (prevSource && prevSource !== nextSource) {
      this.saveCurrentPosition(prevSource);
    }

    this.pauseAllOtherSources(nextSource);
    this.activeSource = nextSource;

    store.update((s) => {
      s.audio.activeSource = nextSource;
    }, 'audio');

    this.renderPlaybackState();
    this.updateProgressUI();
    return token;
  }

  /**
   * Called when native Play button inside YouTube or Spotify embed is clicked by user!
   */
  onExternalSourceStarted(sourceName) {
    const a = store.get().audio;
    if (a.muted || a.musicEnabled === false) {
      if (sourceName === 'youtube') {
        try { this.ytPlayer?.pauseVideo?.(); } catch {}
      }
      showToast(a.muted ? 'Master Mute is active.' : 'Music channel is muted.', 'info');
      return;
    }

    this.switchToken += 1;
    this.pauseAllOtherSources(sourceName);
    this.activeSource = sourceName;
    this.isPlaying = true;
    store.update((s) => {
      s.audio.activeSource = sourceName;
    }, 'audio');
    this.renderAll();
  }

  /* ==================== Single HTMLAudioElement Listeners (Bound Once) ==================== */
  bindAudioElementEvents() {
    this.musicEl.addEventListener('loadedmetadata', () => {
      this.updateProgressUI();
    });
    this.musicEl.addEventListener('timeupdate', () => {
      if (!this.isSeeking && (this.activeSource === 'originals' || this.activeSource === 'local')) {
        this.updateProgressUI();
      }
    });
    this.musicEl.addEventListener('play', () => {
      if (this.activeSource !== 'originals' && this.activeSource !== 'local') {
        this.musicEl.pause();
        return;
      }
      this.pauseAllOtherSources(this.activeSource);
      this.isPlaying = true;
      this.renderPlaybackState();
    });
    this.musicEl.addEventListener('pause', () => {
      if (this.activeSource === 'originals' || this.activeSource === 'local') {
        this.isPlaying = false;
        this.renderPlaybackState();
      }
    });
    this.musicEl.addEventListener('ended', () => {
      if (this.activeSource !== 'originals' && this.activeSource !== 'local') return;
      if (store.get().audio.repeat) {
        this.musicEl.currentTime = 0;
        this.musicEl.play().catch(() => {});
      } else {
        this.nextTrack(true);
      }
    });
    this.musicEl.addEventListener('error', () => {
      if (this.activeSource === 'originals' || this.activeSource === 'local') {
        this.isPlaying = false;
        this.renderPlaybackState();
        showToast('Unable to load audio file.', 'error');
      }
    });
  }

  /* ==================== Independent Audio Channels & Master Volume ==================== */
  getMasterMultiplier() {
    const a = store.get().audio;
    if (a.muted) return 0;
    return Math.max(0, Math.min(1, a.masterVolume ?? 0.75));
  }

  getEffectiveMusicVolume() {
    const a = store.get().audio;
    if (a.muted || a.musicEnabled === false) return 0;
    const base = Math.max(0, Math.min(1, a.musicVolume ?? 0.7));
    return base * this.getMasterMultiplier() * (this._duckFactor ?? 1);
  }

  getEffectiveAmbienceMaster() {
    const a = store.get().audio;
    if (a.muted || a.ambienceEnabled === false) return 0;
    const base = Math.max(0, Math.min(1, a.ambienceVolume ?? 0.85));
    return base * this.getMasterMultiplier();
  }

  getEffectiveSfxVolume() {
    const a = store.get().audio;
    if (a.muted || a.sfxEnabled === false) return 0;
    const base = Math.max(0, Math.min(1, a.sfxVolume ?? 0.8));
    return base * this.getMasterMultiplier();
  }

  /**
   * Pause whichever main music source is currently playing WITHOUT resetting
   * playback position and WITHOUT stopping user-selected Ambience.
   */
  pauseActiveMedia() {
    if (this.activeSource === 'originals' || this.activeSource === 'local') {
      if (!this.musicEl.paused) {
        this.saveCurrentPosition(this.activeSource);
        this.musicEl.pause();
      }
    } else if (this.activeSource === 'youtube' && this.ytPlayer) {
      this.saveCurrentPosition('youtube');
      try { this.ytPlayer.pauseVideo?.(); } catch {}
    }
    this.isPlaying = false;
    this.renderPlaybackState();
  }

  /**
   * Gently ducks active media volume while completion chime plays,
   * then restores exact user volume without modifying saved preferences.
   */
  duckMediaTemporarily(durationMs = 2200) {
    if (!this.isPlaying) return;
    this._duckFactor = 0.32;
    this.applyVolumes({ allowStart: false });
    if (this._duckTimer) clearTimeout(this._duckTimer);
    this._duckTimer = window.setTimeout(() => {
      this._duckFactor = 1;
      this.applyVolumes({ allowStart: false });
      this._duckTimer = null;
    }, durationMs);
  }

  applyVolumes({ allowStart = true } = {}) {
    const a = store.get().audio;
    const musicVol = this.getEffectiveMusicVolume();
    const ambMaster = this.getEffectiveAmbienceMaster();

    // 1. HTMLAudioElement Music volume
    this.musicEl.volume = musicVol;

    // 2. Independent Ambience Channels (per-source makeup gain + gentle multi-layer headroom + bus limiter)
    const activeAmbCount = this.ambienceCatalog.filter((amb) => (a.ambience?.[amb.id] || 0) > 0.005).length;
    const multiHeadroom =
      activeAmbCount <= 1 ? 1 : activeAmbCount === 2 ? 0.86 : activeAmbCount === 3 ? 0.76 : 0.68;

    for (const amb of this.ambienceCatalog) {
      const ch = this.ambientChannels[amb.id];
      if (!ch) continue;
      const chVol = a.ambience?.[amb.id] || 0;
      if (chVol > 0.005 && ambMaster > 0.002) {
        ch.setVolume(chVol, ambMaster, allowStart && this.userInteractedAmbience, multiHeadroom);
      } else {
        ch.stop();
      }
    }

    // 3. YouTube Volume / Mute
    if (this.ytPlayer && typeof this.ytPlayer.setVolume === 'function') {
      try {
        if (musicVol <= 0.002) {
          this.ytPlayer.mute();
        } else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(Math.round(musicVol * 100));
        }
      } catch {}
    }
  }

  /* ==================== Event-Driven Sound Effects (Strict Allowlist) ==================== */
  playSfx(sfxId) {
    if (!VALID_SFX_EVENTS.has(sfxId)) return;
    const sfxVol = this.getEffectiveSfxVolume();
    if (sfxVol <= 0.002) return;

    const now = Date.now();
    if (this.sfxCooldown[sfxId] && now - this.sfxCooldown[sfxId] < 700) return;
    this.sfxCooldown[sfxId] = now;

    const entry = this.sfxCatalog.find((s) => s.id === sfxId);
    if (!entry) return;

    if (sfxId === 'session-complete' || sfxId === 'mission-complete') {
      this.duckMediaTemporarily(sfxId === 'mission-complete' ? 3200 : 2200);
    }

    try {
      const sfx = new Audio(`./${entry.src}`);
      sfx.volume = Math.min(1, sfxVol);
      sfx.play().catch(() => {});
    } catch {}
  }

  playChime() {
    this.playSfx('session-complete');
  }

  /* ==================== Music Playback Controls ==================== */
  getCurrentOriginalTrack() {
    const id = store.get().audio.currentTrackId;
    return this.tracks.find((t) => t.id === id) || this.tracks[0];
  }

  getActiveTrackDisplay() {
    if (this.activeSource === 'local' && this.localTracks[this.localIndex]) {
      return this.localTracks[this.localIndex];
    }
    if (this.activeSource === 'youtube') {
      return {
        id: 'youtube',
        title: this.ytTitle || 'YouTube Player',
        artist: 'YouTube',
        genre: 'External Stream',
        cover: './assets/audio/covers/between-the-stars.webp',
        durationSeconds: 0,
      };
    }
    return this.getCurrentOriginalTrack();
  }

  selectOriginalTrack(trackId, autoplay = true) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const token = this.activateSource('originals');
    store.update((s) => {
      s.audio.currentTrackId = track.id;
    }, 'audio');

    const targetUrl = new URL(`./${track.src}`, window.location.href).href;
    if (this.musicEl.src !== targetUrl) {
      this.musicEl.src = `./${track.src}`;
      this.musicEl.currentTime = 0;
    }
    this.applyVolumes({ allowStart: false });

    if (autoplay) {
      if (store.get().audio.muted || store.get().audio.musicEnabled === false) {
        showToast('Unmute audio to hear playback.', 'info');
      }
      this.musicEl.play().then(() => {
        if (token !== this.switchToken) this.musicEl.pause();
      }).catch(() => {
        showToast('Press Play to start audio.', 'info');
      });
    }
    this.renderAll();
  }

  toggleMusic() {
    const a = store.get().audio;

    // Control currently active external source directly when selected
    if (this.activeSource === 'youtube') {
      if (!this.ytPlayer) {
        showToast('Load a YouTube link in the Music Library first.', 'info');
        return;
      }
      if (this.isPlaying) {
        try { this.ytPlayer.pauseVideo(); } catch {}
      } else {
        if (a.muted || a.musicEnabled === false) {
          showToast('Unmute audio to play YouTube.', 'info');
          return;
        }
        this.activateSource('youtube');
        try { this.ytPlayer.playVideo(); } catch {}
      }
      return;
    }

    // Originals or Local HTMLAudioElement
    if (this.isPlaying) {
      this.saveCurrentPosition(this.activeSource);
      this.musicEl.pause();
    } else {
      const targetSource = this.activeSource === 'local' && this.localTracks[this.localIndex]
        ? 'local'
        : 'originals';
      const token = this.activateSource(targetSource);
      const track = targetSource === 'local'
        ? this.localTracks[this.localIndex]
        : this.getCurrentOriginalTrack();
      if (!track) return;

      const wantedSrc = targetSource === 'local'
        ? track.src
        : new URL(`./${track.src}`, window.location.href).href;

      if (this.musicEl.src !== wantedSrc) {
        this.musicEl.src = targetSource === 'local' ? track.src : `./${track.src}`;
        const savedPos = store.get().audio.savedPositions?.[targetSource] || 0;
        if (savedPos > 0) {
          try { this.musicEl.currentTime = savedPos; } catch {}
        }
      }
      this.applyVolumes({ allowStart: false });
      this.musicEl.play().then(() => {
        if (token !== this.switchToken) this.musicEl.pause();
      }).catch(() => {
        showToast('Unable to start playback.', 'error');
      });
    }
  }

  nextTrack(forcePlay = this.isPlaying) {
    const a = store.get().audio;
    if (this.activeSource === 'youtube' && this.ytPlayer?.nextVideo) {
      try { this.ytPlayer.nextVideo(); } catch {}
      return;
    }
    if (this.activeSource === 'local' && this.localTracks.length > 0) {
      const token = this.activateSource('local');
      this.localIndex = a.shuffle
        ? Math.floor(Math.random() * this.localTracks.length)
        : (this.localIndex + 1) % this.localTracks.length;
      const t = this.localTracks[this.localIndex];
      this.musicEl.src = t.src;
      this.applyVolumes({ allowStart: false });
      if (forcePlay) {
        this.musicEl.play().then(() => {
          if (token !== this.switchToken) this.musicEl.pause();
        }).catch(() => {});
      }
      this.renderAll();
      return;
    }

    const curIdx = Math.max(0, this.tracks.findIndex((t) => t.id === a.currentTrackId));
    let nextIdx = (curIdx + 1) % this.tracks.length;
    if (a.shuffle && this.tracks.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * this.tracks.length);
      } while (nextIdx === curIdx);
    }
    this.selectOriginalTrack(this.tracks[nextIdx].id, forcePlay);
  }

  prevTrack() {
    if (this.activeSource === 'youtube' && this.ytPlayer?.previousVideo) {
      try { this.ytPlayer.previousVideo(); } catch {}
      return;
    }
    if ((this.activeSource === 'originals' || this.activeSource === 'local') && this.musicEl.currentTime > 3) {
      this.musicEl.currentTime = 0;
      this.updateProgressUI();
      return;
    }
    if (this.activeSource === 'local' && this.localTracks.length > 0) {
      const token = this.activateSource('local');
      this.localIndex = (this.localIndex - 1 + this.localTracks.length) % this.localTracks.length;
      this.musicEl.src = this.localTracks[this.localIndex].src;
      this.applyVolumes({ allowStart: false });
      if (this.isPlaying) {
        this.musicEl.play().then(() => {
          if (token !== this.switchToken) this.musicEl.pause();
        }).catch(() => {});
      }
      this.renderAll();
      return;
    }

    const a = store.get().audio;
    const curIdx = Math.max(0, this.tracks.findIndex((t) => t.id === a.currentTrackId));
    const prevIdx = (curIdx - 1 + this.tracks.length) % this.tracks.length;
    this.selectOriginalTrack(this.tracks[prevIdx].id, this.isPlaying);
  }

  seekToFraction(frac) {
    if (this.activeSource !== 'originals' && this.activeSource !== 'local') return;
    const dur = Number.isFinite(this.musicEl.duration) && this.musicEl.duration > 0
      ? this.musicEl.duration
      : this.getActiveTrackDisplay()?.durationSeconds || 0;
    if (dur <= 0) return;
    this.musicEl.currentTime = Math.max(0, Math.min(dur, frac * dur));
    this.updateProgressUI();
  }

  toggleFavorite(trackId = null) {
    const id = trackId || this.getCurrentOriginalTrack()?.id;
    if (!id) return;
    let added = false;
    store.update((s) => {
      if (!Array.isArray(s.audio.favorites)) s.audio.favorites = [];
      if (s.audio.favorites.includes(id)) {
        s.audio.favorites = s.audio.favorites.filter((x) => x !== id);
      } else {
        s.audio.favorites.push(id);
        added = true;
      }
    }, 'audio');
    const tr = this.tracks.find((t) => t.id === id);
    if (tr) showToast(added ? `Saved "${tr.title}" to Favorites.` : `Removed "${tr.title}" from Favorites.`);
    this.renderAll();
  }

  /* ==================== Independent Ambient Mixer ==================== */
  setAmbienceLevel(id, value01) {
    this.userInteractedAmbience = true;
    const clean = Math.max(0, Math.min(1, value01));
    store.update((s) => {
      if (!s.audio.ambience) s.audio.ambience = {};
      s.audio.ambience[id] = clean;
      if (clean > 0 && s.audio.ambienceEnabled === false) {
        s.audio.ambienceEnabled = true;
      }
    }, 'audio');

    // Re-sync all ambient channels so multi-layer headroom stays balanced without clipping
    this.applyVolumes({ allowStart: true });
    this.updateActiveAmbienceCount();
    this.renderChannelControls();
  }

  clearAllAmbience() {
    for (const amb of this.ambienceCatalog) {
      store.update((s) => {
        if (!s.audio.ambience) s.audio.ambience = {};
        s.audio.ambience[amb.id] = 0;
      }, 'audio');
      this.ambientChannels[amb.id]?.stop();
    }
    this.renderMixer();
    this.updateActiveAmbienceCount();
  }

  applySoundscapePreset(presetId) {
    const SOUNDSCAPES = {
      'rainy-midnight': { label: 'Rainy Midnight', ambience: { rain: 0.55, fireplace: 0, ocean: 0, 'night-forest': 0.28 } },
      'cozy-hearth': { label: 'Cozy Hearth', ambience: { rain: 0.24, fireplace: 0.6, ocean: 0, 'night-forest': 0 } },
      'ocean-breeze': { label: 'Ocean Breeze', ambience: { rain: 0, fireplace: 0, ocean: 0.55, 'night-forest': 0.22 } },
      'quiet-sanctuary': { label: 'Quiet Sanctuary', ambience: { rain: 0, fireplace: 0, ocean: 0, 'night-forest': 0 } },
    };
    const preset = SOUNDSCAPES[presetId];
    if (!preset) return;
    this.applyAmbienceMap(preset.ambience, true);
    showToast(`Soundscape: ${preset.label}`);
  }

  applyAmbienceMap(ambienceMap = {}, allowStart = true) {
    store.update((s) => {
      if (!s.audio.ambience) s.audio.ambience = {};
      for (const amb of this.ambienceCatalog) {
        const v = Number(ambienceMap[amb.id]);
        s.audio.ambience[amb.id] = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
      }
      if (allowStart && Object.values(s.audio.ambience).some((v) => v > 0.005)) {
        s.audio.ambienceEnabled = true;
      }
    }, 'audio');
    this.applyVolumes({ allowStart });
    this.renderMixer();
    this.updateActiveAmbienceCount();
    this.renderChannelControls();
  }

  updateActiveAmbienceCount() {
    const a = store.get().audio;
    const amb = a.ambience || {};
    const count = a.ambienceEnabled === false || a.muted
      ? 0
      : this.ambienceCatalog.filter((c) => (amb[c.id] || 0) > 0.005).length;
    const badge = document.getElementById('mixer-active-count');
    if (badge) badge.textContent = count > 0 ? `(${count})` : '';
  }

  /* ==================== Local Audio Import ==================== */
  importLocalFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('audio/'));
    if (!files.length) {
      showToast('Please select valid audio files (MP3, WAV, OGG, M4A).', 'error');
      return;
    }
    files.forEach((file) => {
      this.localTracks.push({
        id: `local_${file.name}_${file.size}_${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: 'Local Music',
        genre: 'Imported',
        src: URL.createObjectURL(file),
        cover: './assets/audio/covers/midnight-windows.webp',
        durationSeconds: 0,
      });
    });

    const token = this.activateSource('local');
    this.localIndex = this.localTracks.length - files.length;
    const track = this.localTracks[this.localIndex];
    this.musicEl.src = track.src;
    this.musicEl.currentTime = 0;
    this.applyVolumes({ allowStart: false });
    this.musicEl.play().then(() => {
      if (token !== this.switchToken) this.musicEl.pause();
    }).catch(() => {});
    this.renderAll();
    showToast(`Imported ${files.length} local audio file(s).`);
  }

  /* ==================== Official YouTube IFrame Player API ==================== */
  parseYouTubeUrl(urlStr) {
    try {
      const url = new URL(urlStr);
      const listId = url.searchParams.get('list');
      let videoId = url.searchParams.get('v');
      if (!videoId && url.hostname.includes('youtu.be')) {
        videoId = url.pathname.replace('/', '').trim();
      }
      if (!videoId && url.pathname.startsWith('/embed/')) {
        videoId = url.pathname.split('/embed/')[1]?.split('/')[0];
      }
      if (!videoId && !listId) return null;
      return { videoId, listId };
    } catch {
      return null;
    }
  }

  loadYouTube(urlStr) {
    const statusEl = document.getElementById('youtube-status-msg');
    if (navigator.onLine === false) {
      if (statusEl) statusEl.textContent = 'You are offline. Reconnect to load YouTube.';
      showToast('YouTube requires an internet connection.', 'error');
      return;
    }
    const parsed = this.parseYouTubeUrl(urlStr);
    if (!parsed) {
      if (statusEl) statusEl.textContent = 'Invalid YouTube URL. Paste a video or playlist link.';
      showToast('Could not parse YouTube URL.', 'error');
      return;
    }

    const token = this.activateSource('youtube');
    store.update((s) => { s.audio.youtubeUrl = urlStr; }, 'audio');

    const initPlayer = () => {
      if (token !== this.switchToken) return;
      const miniDock = document.getElementById('yt-mini-dock');
      const host = document.getElementById('yt-player-host');
      const slot = document.getElementById('youtube-embed-slot');
      if (miniDock) miniDock.classList.remove('hidden');
      if (slot) {
        slot.innerHTML = `<span class="setting-desc">Official YouTube player is active in the bottom-right mini dock. Other music sources are paused automatically.</span>`;
      }

      if (this.ytPlayer && typeof this.ytPlayer.destroy === 'function') {
        try { this.ytPlayer.destroy(); } catch {}
        this.ytPlayer = null;
      }
      if (host) host.innerHTML = '<div id="yt-iframe-target"></div>';

      const playerVars = { rel: 0, modestbranding: 1, origin: window.location.origin };
      if (parsed.listId) {
        playerVars.listType = 'playlist';
        playerVars.list = parsed.listId;
      }

      this.ytPlayer = new window.YT.Player('yt-iframe-target', {
        width: '100%',
        height: '100%',
        videoId: parsed.videoId || undefined,
        playerVars,
        events: {
          onReady: (e) => {
            if (token !== this.switchToken) {
              try { e.target.pauseVideo(); } catch {}
              return;
            }
            this.ytReady = true;
            this.applyVolumes({ allowStart: false });
            try {
              const data = e.target.getVideoData?.();
              if (data?.title) this.ytTitle = data.title;
            } catch {}
            if (statusEl) statusEl.textContent = 'YouTube player ready.';
            const musicVol = this.getEffectiveMusicVolume();
            if (musicVol > 0.002) {
              try { e.target.playVideo(); } catch {}
            }
            this.renderPlaybackState();
          },
          onStateChange: (e) => {
            const YTState = window.YT?.PlayerState;
            if (!YTState) return;
            if (e.data === YTState.PLAYING) {
              try {
                const data = e.target.getVideoData?.();
                if (data?.title) this.ytTitle = data.title;
              } catch {}
              if (statusEl) statusEl.textContent = `Playing: ${this.ytTitle}`;
              this.onExternalSourceStarted('youtube');
            } else if (e.data === YTState.BUFFERING) {
              if (statusEl) statusEl.textContent = 'Buffering YouTube video...';
            } else if (e.data === YTState.PAUSED) {
              if (this.activeSource === 'youtube') {
                this.isPlaying = false;
                if (statusEl) statusEl.textContent = 'YouTube paused.';
                this.renderPlaybackState();
              }
            } else if (e.data === YTState.ENDED) {
              if (this.activeSource === 'youtube') {
                this.isPlaying = false;
                if (statusEl) statusEl.textContent = 'YouTube video ended.';
                this.renderPlaybackState();
              }
            }
          },
          onError: (e) => {
            const errMap = {
              2: 'Invalid YouTube video ID. Check the link and try again.',
              5: 'YouTube HTML5 player error occurred.',
              100: 'This YouTube video is unavailable or private.',
              101: 'This video owner disabled embedding.',
              150: 'This video owner disabled embedding.',
            };
            const msg = errMap[e.data] || 'Unable to load this YouTube video.';
            if (statusEl) statusEl.textContent = msg;
            if (this.activeSource === 'youtube') {
              this.isPlaying = false;
              this.renderPlaybackState();
            }
            showToast(msg, 'error');
          },
        },
      });
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
      return;
    }

    this.ytPendingLoad = initPlayer;
    if (!this.ytApiLoading) {
      this.ytApiLoading = true;
      window.onYouTubeIframeAPIReady = () => {
        this.ytApiLoading = false;
        this.ytPendingLoad?.();
        this.ytPendingLoad = null;
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => {
        this.ytApiLoading = false;
        if (statusEl) statusEl.textContent = 'Could not load YouTube IFrame API.';
      };
      document.head.appendChild(tag);
    }
  }

  closeYouTube() {
    if (this.ytPlayer && typeof this.ytPlayer.destroy === 'function') {
      try { this.ytPlayer.destroy(); } catch {}
    }
    this.ytPlayer = null;
    this.ytReady = false;
    document.getElementById('yt-mini-dock')?.classList.add('hidden');
    if (this.activeSource === 'youtube') {
      this.isPlaying = false;
      this.renderPlaybackState();
    }
  }

  /* ==================== UI Binding (Bound Once) ==================== */
  bindUI() {
    if (this._uiBound) return;
    this._uiBound = true;

    document.getElementById('dock-music-toggle')?.addEventListener('click', () => this.toggleMusic());
    document.getElementById('dock-next')?.addEventListener('click', () => this.nextTrack());
    document.getElementById('dock-prev')?.addEventListener('click', () => this.prevTrack());
    document.getElementById('dock-fav-btn')?.addEventListener('click', () => this.toggleFavorite());

    document.getElementById('exp-play-toggle')?.addEventListener('click', () => this.toggleMusic());
    document.getElementById('exp-next')?.addEventListener('click', () => this.nextTrack());
    document.getElementById('exp-prev')?.addEventListener('click', () => this.prevTrack());
    document.getElementById('exp-fav-btn')?.addEventListener('click', () => this.toggleFavorite());

    const bindSeek = (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', () => { this.isSeeking = true; });
      el.addEventListener('pointerup', () => { this.isSeeking = false; });
      el.addEventListener('input', () => this.seekToFraction(Number(el.value) / 1000));
    };
    bindSeek('dock-seek-slider');
    bindSeek('exp-seek-slider');

    // Master Mute (dock + audio settings popover)
    const toggleMasterMute = () => {
      store.update((s) => {
        s.audio.muted = !s.audio.muted;
      }, 'audio');
      this.applyVolumes({ allowStart: false });
      this.renderChannelControls();
      this.updateActiveAmbienceCount();
    };
    document.getElementById('btn-master-mute')?.addEventListener('click', toggleMasterMute);
    document.getElementById('toggle-master-mute')?.addEventListener('click', toggleMasterMute);

    // Master Volume sliders (dock + audio channels popover) — preserves all channel values on mute/unmute!
    const bindMasterSlider = (id) => {
      const el = document.getElementById(id);
      el?.addEventListener('input', () => {
        const val = Number(el.value) / 100;
        store.update((s) => {
          s.audio.masterVolume = val;
          if (val > 0 && s.audio.muted) s.audio.muted = false;
        }, 'audio');
        this.applyVolumes({ allowStart: false });
        this.renderChannelControls();
        this.updateActiveAmbienceCount();
      });
    };
    bindMasterSlider('master-volume-slider');
    bindMasterSlider('ch-master-volume');

    // Independent Channel Sliders & Toggles (Music, Ambience, SFX)
    const bindChannelSlider = (sliderId, volKey, enabledKey, allowStartAmb = false) => {
      const el = document.getElementById(sliderId);
      el?.addEventListener('input', () => {
        if (allowStartAmb) this.userInteractedAmbience = true;
        const val = Number(el.value) / 100;
        store.update((s) => {
          s.audio[volKey] = val;
          if (val > 0) {
            s.audio[enabledKey] = true;
            if (s.audio.muted) s.audio.muted = false;
          }
        }, 'audio');
        this.applyVolumes({ allowStart: allowStartAmb });
        this.renderChannelControls();
        this.updateActiveAmbienceCount();
      });
    };

    const bindChannelToggle = (btnId, enabledKey, allowStartAmb = false) => {
      const btn = document.getElementById(btnId);
      btn?.addEventListener('click', () => {
        if (allowStartAmb) this.userInteractedAmbience = true;
        store.update((s) => {
          s.audio[enabledKey] = !(s.audio[enabledKey] !== false);
        }, 'audio');
        this.applyVolumes({ allowStart: allowStartAmb });
        this.renderChannelControls();
        this.updateActiveAmbienceCount();
      });
    };

    bindChannelSlider('music-volume-slider', 'musicVolume', 'musicEnabled', false);
    bindChannelSlider('ch-music-volume', 'musicVolume', 'musicEnabled', false);
    bindChannelToggle('toggle-ch-music', 'musicEnabled', false);

    bindChannelSlider('ch-ambience-volume', 'ambienceVolume', 'ambienceEnabled', true);
    bindChannelToggle('toggle-ch-ambience', 'ambienceEnabled', true);

    bindChannelSlider('ch-sfx-volume', 'sfxVolume', 'sfxEnabled', false);
    bindChannelToggle('toggle-ch-sfx', 'sfxEnabled', false);

    document.getElementById('btn-music-shuffle')?.addEventListener('click', () => {
      store.update((s) => { s.audio.shuffle = !s.audio.shuffle; }, 'audio');
      this.renderMusicControls();
    });

    document.getElementById('btn-music-repeat')?.addEventListener('click', () => {
      store.update((s) => { s.audio.repeat = !s.audio.repeat; }, 'audio');
      this.renderMusicControls();
    });

    document.getElementById('btn-mixer-clear')?.addEventListener('click', () => this.clearAllAmbience());
    document.getElementById('soundscape-preset-bar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-soundscape]');
      if (!btn) return;
      this.applySoundscapePreset(btn.dataset.soundscape);
    });

    // 4 Library Tabs: Originals, Favorites, Local, YouTube
    document.querySelectorAll('[data-music-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.musicTab;
        document.querySelectorAll('[data-music-tab]').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        ['originals', 'favorites', 'local', 'youtube'].forEach((pane) => {
          document.getElementById(`music-tab-${pane}`)?.classList.toggle('hidden', key !== pane);
        });
      });
    });

    const localInput = document.getElementById('local-audio-input');
    document.getElementById('btn-import-audio')?.addEventListener('click', () => localInput?.click());
    localInput?.addEventListener('change', (e) => {
      this.importLocalFiles(e.target.files);
      localInput.value = '';
    });

    document.getElementById('youtube-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('youtube-url-input');
      if (input?.value.trim()) this.loadYouTube(input.value.trim());
    });
    document.getElementById('btn-yt-close')?.addEventListener('click', () => this.closeYouTube());
  }

  /* ==================== Rendering ==================== */
  renderAll() {
    this.renderPlaybackState();
    this.updateProgressUI();
    this.renderChannelControls();
    this.renderMusicControls();
    this.renderOriginalsList();
    this.renderFavoritesList();
    this.renderLocalTracks();
    this.renderMixer();
    this.updateActiveAmbienceCount();
  }

  renderPlaybackState() {
    const track = this.getActiveTrackDisplay();
    const favs = store.get().audio.favorites || [];
    const isFav = this.activeSource === 'originals' && track && favs.includes(track.id);
    const coverSrc = track?.cover
      ? (track.cover.startsWith('http') || track.cover.startsWith('blob:') || track.cover.startsWith('./') ? track.cover : `./${track.cover}`)
      : './assets/audio/covers/under-the-aurora.webp';
    const sourceBadge = SOURCE_LABELS[this.activeSource] || 'Originals';

    const playSvg = this.isPlaying
      ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
      : '<path d="M8 5.14v14l11-7-11-7Z"/>';

    const dockCover = document.getElementById('dock-cover-img');
    const titleEl = document.getElementById('dock-track-title');
    const subEl = document.getElementById('dock-track-sub');
    const sourceEl = document.getElementById('dock-source-badge');
    const dockIcon = document.getElementById('dock-play-icon');
    const dockFav = document.getElementById('dock-fav-btn');

    if (dockCover) dockCover.src = coverSrc;
    if (titleEl) {
      const displayTitle = track?.title || 'Under the Aurora';
      titleEl.textContent = displayTitle;
      titleEl.title = displayTitle;
    }
    if (subEl) subEl.textContent = `${track?.artist || 'Noctelle Originals'}`;
    if (sourceEl) sourceEl.textContent = sourceBadge;
    if (dockIcon) dockIcon.innerHTML = playSvg;
    if (dockFav) {
      dockFav.classList.toggle('is-favorited', Boolean(isFav));
      dockFav.classList.toggle('hidden', this.activeSource !== 'originals');
      dockFav.setAttribute('aria-pressed', String(Boolean(isFav)));
    }

    const expCover = document.getElementById('exp-cover-img');
    const expTitle = document.getElementById('exp-track-title');
    const expSub = document.getElementById('exp-track-sub');
    const expSource = document.getElementById('exp-source-badge');
    const expIcon = document.getElementById('exp-play-icon');
    const expFav = document.getElementById('exp-fav-btn');

    if (expCover) expCover.src = coverSrc;
    if (expTitle) expTitle.textContent = track?.title || 'Under the Aurora';
    if (expSub) expSub.textContent = `${track?.artist || 'Noctelle Originals'} · ${track?.genre || 'Lo-fi'}`;
    if (expSource) expSource.textContent = `Active Source: ${sourceBadge}`;
    if (expIcon) expIcon.innerHTML = playSvg;
    if (expFav) {
      expFav.classList.toggle('is-favorited', Boolean(isFav));
      expFav.classList.toggle('hidden', this.activeSource !== 'originals');
      expFav.setAttribute('aria-pressed', String(Boolean(isFav)));
    }
  }

  updateProgressUI() {
    const isExternal = this.activeSource === 'youtube';
    let cur = 0;
    let dur = 0;

    if (!isExternal) {
      const track = this.getActiveTrackDisplay();
      dur = Number.isFinite(this.musicEl.duration) && this.musicEl.duration > 0
        ? this.musicEl.duration
        : track?.durationSeconds || 0;
      cur = this.musicEl.currentTime || 0;
    }

    const permille = dur > 0 ? Math.min(1000, Math.round((cur / dur) * 1000)) : 0;

    const dockEl = document.getElementById('audio-dock');
    if (dockEl) {
      dockEl.style.setProperty('--dock-progress', `${(permille / 10).toFixed(2)}%`);
    }

    const dockSeek = document.getElementById('dock-seek-slider');
    const expSeek = document.getElementById('exp-seek-slider');
    const curEl = document.getElementById('exp-time-current');
    const durEl = document.getElementById('exp-time-duration');
    const dockTimeEl = document.getElementById('dock-time-label');

    if (dockSeek) {
      dockSeek.value = String(permille);
      dockSeek.disabled = isExternal;
    }
    if (expSeek) {
      expSeek.value = String(permille);
      expSeek.disabled = isExternal;
    }
    if (curEl) curEl.textContent = isExternal && dur === 0 ? 'Live' : formatTrackTime(cur);
    if (durEl) durEl.textContent = isExternal && dur === 0 ? SOURCE_LABELS[this.activeSource] : formatTrackTime(dur);
    if (dockTimeEl) {
      dockTimeEl.textContent = isExternal && dur === 0
        ? SOURCE_LABELS[this.activeSource]
        : `${formatTrackTime(cur)} / ${formatTrackTime(dur)}`;
    }
  }

  renderChannelControls() {
    const a = store.get().audio;
    const muted = Boolean(a.muted);
    const masterPct = Math.round((a.masterVolume ?? 0.75) * 100);
    const musicPct = Math.round((a.musicVolume ?? 0.7) * 100);
    const ambPct = Math.round((a.ambienceVolume ?? 0.85) * 100);
    const sfxPct = Math.round((a.sfxVolume ?? 0.8) * 100);

    const setSlider = (id, val) => { const el = document.getElementById(id); if (el) el.value = String(val); };
    const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    const setSwitch = (id, checked) => { document.getElementById(id)?.setAttribute('aria-checked', String(Boolean(checked))); };

    // Always preserve exact saved slider values even when Master Mute is ON!
    setSlider('master-volume-slider', masterPct);
    setSlider('ch-master-volume', masterPct);
    setSlider('music-volume-slider', musicPct);
    setSlider('ch-music-volume', musicPct);
    setSlider('ch-ambience-volume', ambPct);
    setSlider('ch-sfx-volume', sfxPct);

    setText('ch-master-val', `${masterPct}%`);
    setText('ch-music-val', `${musicPct}%`);
    setText('ch-ambience-val', `${ambPct}%`);
    setText('ch-sfx-val', `${sfxPct}%`);

    setSwitch('toggle-ch-music', a.musicEnabled !== false);
    setSwitch('toggle-ch-ambience', a.ambienceEnabled !== false);
    setSwitch('toggle-ch-sfx', a.sfxEnabled !== false);
    setSwitch('toggle-master-mute', muted);

    const muteBtn = document.getElementById('btn-master-mute');
    if (muteBtn) {
      muteBtn.setAttribute('aria-pressed', String(muted));
      muteBtn.classList.toggle('is-muted', muted);
    }
  }

  renderMusicControls() {
    const a = store.get().audio;
    const shuf = document.getElementById('btn-music-shuffle');
    const rep = document.getElementById('btn-music-repeat');
    if (shuf) {
      shuf.setAttribute('aria-pressed', String(Boolean(a.shuffle)));
      shuf.classList.toggle('active', Boolean(a.shuffle));
    }
    if (rep) {
      rep.setAttribute('aria-pressed', String(Boolean(a.repeat)));
      rep.classList.toggle('active', Boolean(a.repeat));
    }
  }

  renderTrackListInto(containerEl, list, emptyMsg) {
    if (!containerEl) return;
    if (!list.length) {
      containerEl.innerHTML = `<div class="empty-state">${emptyMsg}</div>`;
      return;
    }
    const current = this.getCurrentOriginalTrack();
    const favs = store.get().audio.favorites || [];

    containerEl.innerHTML = list
      .map((t) => {
        const active = this.activeSource === 'originals' && t.id === current?.id;
        const isFav = favs.includes(t.id);
        return `
          <div class="track-row ${active ? 'active' : ''}">
            <button class="track-row-main" data-play-track="${t.id}">
              <img class="track-row-cover" src="./${escapeHTML(t.cover)}" alt="" loading="lazy" />
              <div class="track-row-info">
                <div class="track-row-title">${escapeHTML(t.title)}</div>
                <div class="setting-desc">${escapeHTML(t.artist)} · ${escapeHTML(t.genre)}</div>
              </div>
            </button>
            <span class="setting-desc tabular-nums">${formatTrackTime(t.durationSeconds)}</span>
            <button class="track-fav-btn ${isFav ? 'is-favorited' : ''}" data-fav-track="${t.id}" aria-label="Favorite ${escapeHTML(t.title)}" aria-pressed="${isFav}">
              ${isFav ? '♥' : '♡'}
            </button>
          </div>
        `;
      })
      .join('');

    containerEl.querySelectorAll('[data-play-track]').forEach((btn) => {
      btn.addEventListener('click', () => this.selectOriginalTrack(btn.dataset.playTrack, true));
    });
    containerEl.querySelectorAll('[data-fav-track]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleFavorite(btn.dataset.favTrack);
      });
    });
  }

  renderOriginalsList() {
    this.renderTrackListInto(
      document.getElementById('originals-track-list'),
      this.tracks,
      'No Noctelle Originals tracks found.'
    );
  }

  renderFavoritesList() {
    const favs = store.get().audio.favorites || [];
    const list = this.tracks.filter((t) => favs.includes(t.id));
    this.renderTrackListInto(
      document.getElementById('favorites-track-list'),
      list,
      'Tap ♡ on any Noctelle Original track to save it to your Favorites.'
    );
  }

  renderLocalTracks() {
    const list = document.getElementById('local-track-list');
    if (!list) return;
    if (!this.localTracks.length) {
      list.innerHTML = `<div class="empty-state">Import local MP3, WAV, OGG, or M4A files from your device to play them here.</div>`;
      return;
    }
    list.innerHTML = this.localTracks
      .map(
        (t, i) => `
        <button class="track-row ${this.activeSource === 'local' && i === this.localIndex ? 'active' : ''}" data-local-idx="${i}">
          <span style="font-size:13px; font-weight:500;">${escapeHTML(t.title)}</span>
          <span class="setting-desc">${this.activeSource === 'local' && i === this.localIndex && this.isPlaying ? 'Playing' : 'Play'}</span>
        </button>
      `
      )
      .join('');

    list.querySelectorAll('[data-local-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const token = this.activateSource('local');
        this.localIndex = Number(btn.dataset.localIdx);
        this.musicEl.src = this.localTracks[this.localIndex].src;
        this.applyVolumes({ allowStart: false });
        this.musicEl.play().then(() => {
          if (token !== this.switchToken) this.musicEl.pause();
        }).catch(() => {});
        this.renderAll();
      });
    });
  }

  renderMixer() {
    const grid = document.getElementById('mixer-grid');
    if (!grid) return;
    const ambState = store.get().audio.ambience || {};
    grid.innerHTML = this.ambienceCatalog
      .map((ch) => {
        const pct = Math.round((ambState[ch.id] || 0) * 100);
        return `
          <div class="mixer-channel ${pct > 0 ? 'active' : ''}" data-ch-wrap="${ch.id}">
            <div class="mixer-channel-head">
              <button class="mixer-toggle-label" data-amb-toggle="${ch.id}" title="Toggle ${escapeHTML(ch.title)}">
                ${escapeHTML(ch.title)}
              </button>
              <span id="amb-val-${ch.id}" class="mixer-val">${pct}%</span>
            </div>
            <input id="amb-${ch.id}" class="slider" type="range" min="0" max="100" value="${pct}" data-amb-id="${ch.id}" aria-label="${escapeHTML(ch.title)} volume" />
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-amb-id]').forEach((slider) => {
      slider.addEventListener('input', () => {
        const id = slider.dataset.ambId;
        const pct = Number(slider.value);
        const valEl = document.getElementById(`amb-val-${id}`);
        if (valEl) valEl.textContent = `${pct}%`;
        grid.querySelector(`[data-ch-wrap="${id}"]`)?.classList.toggle('active', pct > 0);
        this.setAmbienceLevel(id, pct / 100);
      });
    });

    grid.querySelectorAll('[data-amb-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.ambToggle;
        const cur = store.get().audio.ambience?.[id] || 0;
        const def = this.ambienceCatalog.find((c) => c.id === id)?.defaultVolume || 0.35;
        this.setAmbienceLevel(id, cur > 0.01 ? 0 : def);
        this.renderMixer();
      });
    });
  }
}
