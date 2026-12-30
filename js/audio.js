/* ==========================================================================
   Noctelle — Audio Pack V1 Engine (Real MP3 HTMLAudioElement)
   - Reads assets/audio/playlist.json (Noctelle Originals, Ambience, SFX)
   - Persistent playback across menu switches, themes, and break transitions
   - Dual-element crossfade looping for Rain, Fireplace, Ocean, Night Forest
   - Event-driven Companion & Mission SFX
   - Local Audio import + Official YouTube IFrame API + Official Spotify Embed
   ========================================================================== */

import { store } from './store.js';
import { escapeHTML, showToast } from './ui.js';

const PLAYLIST_URL = './assets/audio/playlist.json';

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

/* Dual-HTMLAudioElement Crossfade Loop Channel for seamless ambient MP3 playback */
class CrossfadeAmbientChannel {
  constructor(src) {
    this.src = src;
    this.a = new Audio(src);
    this.b = new Audio(src);
    this.a.preload = 'none';
    this.b.preload = 'none';
    this.active = this.a;
    this.standby = this.b;
    this.targetVol = 0;
    this.masterVol = 0.75;
    this.running = false;
    this.crossfading = false;
    this.timerId = null;
  }

  setVolume(channelVol, masterVol) {
    this.targetVol = Math.max(0, Math.min(1, channelVol));
    this.masterVol = Math.max(0, Math.min(1, masterVol));
    const effective = this.targetVol * this.masterVol;

    if (effective <= 0.002) {
      this.stop();
      return;
    }

    if (!this.running) {
      this.running = true;
      this.active.currentTime = 0;
      this.active.volume = effective;
      this.active.play().catch(() => {});
      this.startCrossfadeWatch();
    } else if (!this.crossfading) {
      this.active.volume = effective;
    }
  }

  startCrossfadeWatch() {
    if (this.timerId) return;
    this.timerId = window.setInterval(() => {
      if (!this.running || this.crossfading) return;
      const dur = this.active.duration;
      if (!Number.isFinite(dur) || dur <= 3) return;
      const remaining = dur - this.active.currentTime;
      if (remaining <= 1.8) {
        this.triggerCrossfade();
      }
    }, 250);
  }

  triggerCrossfade() {
    this.crossfading = true;
    const outgoing = this.active;
    const incoming = this.standby;
    incoming.currentTime = 0;
    incoming.volume = 0.001;
    incoming.play().catch(() => {});

    const steps = 16;
    const stepMs = 100;
    let step = 0;
    const fadeId = window.setInterval(() => {
      step += 1;
      const frac = Math.min(1, step / steps);
      const effective = this.targetVol * this.masterVol;
      outgoing.volume = Math.max(0, effective * (1 - frac));
      incoming.volume = Math.min(1, effective * frac);
      if (frac >= 1 || !this.running) {
        clearInterval(fadeId);
        outgoing.pause();
        outgoing.currentTime = 0;
        this.active = incoming;
        this.standby = outgoing;
        this.crossfading = false;
      }
    }, stepMs);
  }

  stop() {
    this.running = false;
    this.crossfading = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.a.pause();
    this.b.pause();
    this.a.volume = 0;
    this.b.volume = 0;
  }
}

export class AudioEngine {
  constructor() {
    this.manifest = FALLBACK_MANIFEST;
    this.tracks = [...FALLBACK_MANIFEST.tracks];
    this.ambienceCatalog = [...FALLBACK_MANIFEST.ambience];
    this.sfxCatalog = [...FALLBACK_MANIFEST.sfx];

    // Primary persistent HTMLAudioElement (never destroyed on navigation/theme/break!)
    this.musicEl = new Audio();
    this.musicEl.preload = 'metadata';
    this.isMusicPlaying = false;
    this.sourceMode = 'originals'; // 'originals' | 'local'
    this.localTracks = []; // { id, title, artist, genre, src, cover, durationSeconds }
    this.localIndex = 0;
    this.isSeeking = false;

    // Crossfade Ambient Channels & SFX Cache
    this.ambientChannels = {};
    this.sfxCooldown = {};

    // YouTube IFrame API state
    this.ytPlayer = null;
    this.ytApiLoading = false;

    this.bindAudioElementEvents();
    this.bindUI();
    this.loadManifest();
  }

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
      // Keep FALLBACK_MANIFEST mirror of playlist.json
    }

    // Initialize crossfade ambient channels from manifest
    for (const amb of this.ambienceCatalog) {
      this.ambientChannels[amb.id] = new CrossfadeAmbientChannel(`./${amb.src}`);
    }

    // Prepare initial track source without autoplaying before user gesture
    const current = this.getCurrentTrack();
    if (current && !this.musicEl.src) {
      this.musicEl.src = `./${current.src}`;
    }

    this.applyVolumes();
    this.renderAll();

    // Restore saved Spotify embed if user had one saved
    const savedSpotify = store.get().audio.spotifyUrl;
    if (savedSpotify) {
      const spInput = document.getElementById('spotify-url-input');
      if (spInput) spInput.value = savedSpotify;
    }
  }

  bindAudioElementEvents() {
    this.musicEl.addEventListener('loadedmetadata', () => {
      this.updateProgressUI();
    });
    this.musicEl.addEventListener('timeupdate', () => {
      if (!this.isSeeking) this.updateProgressUI();
    });
    this.musicEl.addEventListener('play', () => {
      this.isMusicPlaying = true;
      this.renderPlaybackState();
    });
    this.musicEl.addEventListener('pause', () => {
      this.isMusicPlaying = false;
      this.renderPlaybackState();
    });
    this.musicEl.addEventListener('ended', () => {
      if (store.get().audio.repeat) {
        this.musicEl.currentTime = 0;
        this.musicEl.play().catch(() => {});
      } else {
        this.nextTrack(true);
      }
    });
    this.musicEl.addEventListener('error', () => {
      this.isMusicPlaying = false;
      this.renderPlaybackState();
      showToast('Unable to load audio file.', 'error');
    });
  }

  getEffectiveMaster() {
    const a = store.get().audio;
    return a.muted ? 0 : Math.max(0, Math.min(1, a.masterVolume ?? 0.75));
  }

  applyVolumes() {
    const a = store.get().audio;
    const master = this.getEffectiveMaster();
    const musicVol = Math.max(0, Math.min(1, a.musicVolume ?? 0.7));
    this.musicEl.volume = Math.max(0, Math.min(1, master * musicVol));

    for (const amb of this.ambienceCatalog) {
      const ch = this.ambientChannels[amb.id];
      const chVol = a.ambience?.[amb.id] || 0;
      if (ch && chVol > 0.005) {
        ch.setVolume(chVol, master);
      } else if (ch) {
        ch.stop();
      }
    }

    if (this.ytPlayer && typeof this.ytPlayer.setVolume === 'function') {
      try {
        if (a.muted) this.ytPlayer.mute();
        else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(Math.round(master * 100));
        }
      } catch {
        // YT player not ready
      }
    }
  }

  /* ==================== Event-Driven Sound Effects (Real MP3) ==================== */
  playSfx(sfxId) {
    const a = store.get().audio;
    const master = this.getEffectiveMaster();
    if (master <= 0.005) return;

    // Gentle per-SFX cooldown so repeated rapid taps never distort
    const now = Date.now();
    if (this.sfxCooldown[sfxId] && now - this.sfxCooldown[sfxId] < 600) return;
    this.sfxCooldown[sfxId] = now;

    const entry = this.sfxCatalog.find((s) => s.id === sfxId);
    if (!entry) return;

    try {
      const sfx = new Audio(`./${entry.src}`);
      sfx.volume = Math.min(1, master * 0.85);
      sfx.play().catch(() => {});
    } catch {
      // Ignore autoplay restriction before user gesture
    }
  }

  playChime() {
    this.playSfx('session-complete');
  }

  /* ==================== Music Playback Controls ==================== */
  getCurrentTrack() {
    if (this.sourceMode === 'local' && this.localTracks[this.localIndex]) {
      return this.localTracks[this.localIndex];
    }
    const id = store.get().audio.currentTrackId;
    return this.tracks.find((t) => t.id === id) || this.tracks[0];
  }

  selectOriginalTrack(trackId, autoplay = true) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    this.sourceMode = 'originals';
    store.update((s) => {
      s.audio.currentTrackId = track.id;
    }, 'audio');

    const targetUrl = new URL(`./${track.src}`, window.location.href).href;
    if (this.musicEl.src !== targetUrl) {
      this.musicEl.src = `./${track.src}`;
      this.musicEl.currentTime = 0;
    }
    this.applyVolumes();
    if (autoplay) {
      this.musicEl.play().catch(() => {
        showToast('Press Play to start audio.', 'info');
      });
    }
    this.renderAll();
  }

  toggleMusic() {
    if (this.isMusicPlaying) {
      this.musicEl.pause();
    } else {
      const current = this.getCurrentTrack();
      if (!current) return;
      if (!this.musicEl.src) {
        this.musicEl.src = this.sourceMode === 'local' ? current.src : `./${current.src}`;
      }
      this.applyVolumes();
      this.musicEl.play().catch(() => {
        showToast('Unable to start playback.', 'error');
      });
    }
  }

  nextTrack(forcePlay = this.isMusicPlaying) {
    const a = store.get().audio;
    if (this.sourceMode === 'local' && this.localTracks.length > 0) {
      this.localIndex = a.shuffle
        ? Math.floor(Math.random() * this.localTracks.length)
        : (this.localIndex + 1) % this.localTracks.length;
      const t = this.localTracks[this.localIndex];
      this.musicEl.src = t.src;
      this.applyVolumes();
      if (forcePlay) this.musicEl.play().catch(() => {});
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
    // If more than 3 seconds into track, restart current track first
    if (this.musicEl.currentTime > 3) {
      this.musicEl.currentTime = 0;
      this.updateProgressUI();
      return;
    }
    if (this.sourceMode === 'local' && this.localTracks.length > 0) {
      this.localIndex = (this.localIndex - 1 + this.localTracks.length) % this.localTracks.length;
      const t = this.localTracks[this.localIndex];
      this.musicEl.src = t.src;
      this.applyVolumes();
      if (this.isMusicPlaying) this.musicEl.play().catch(() => {});
      this.renderAll();
      return;
    }

    const a = store.get().audio;
    const curIdx = Math.max(0, this.tracks.findIndex((t) => t.id === a.currentTrackId));
    const prevIdx = (curIdx - 1 + this.tracks.length) % this.tracks.length;
    this.selectOriginalTrack(this.tracks[prevIdx].id, this.isMusicPlaying);
  }

  seekToFraction(frac) {
    const dur = Number.isFinite(this.musicEl.duration) && this.musicEl.duration > 0
      ? this.musicEl.duration
      : this.getCurrentTrack()?.durationSeconds || 0;
    if (dur <= 0) return;
    this.musicEl.currentTime = Math.max(0, Math.min(dur, frac * dur));
    this.updateProgressUI();
  }

  toggleFavorite(trackId = null) {
    const id = trackId || this.getCurrentTrack()?.id;
    if (!id || this.sourceMode === 'local') return;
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

  /* ==================== Ambient Mixer ==================== */
  setAmbienceLevel(id, value01) {
    const clean = Math.max(0, Math.min(1, value01));
    store.update((s) => {
      if (!s.audio.ambience) s.audio.ambience = {};
      s.audio.ambience[id] = clean;
    }, 'audio');

    const ch = this.ambientChannels[id];
    if (ch) {
      if (clean <= 0.005) ch.stop();
      else ch.setVolume(clean, this.getEffectiveMaster());
    }
    this.updateActiveAmbienceCount();
  }

  clearAllAmbience() {
    for (const amb of this.ambienceCatalog) {
      this.setAmbienceLevel(amb.id, 0);
    }
    this.renderMixer();
  }

  updateActiveAmbienceCount() {
    const amb = store.get().audio.ambience || {};
    const count = this.ambienceCatalog.filter((c) => (amb[c.id] || 0) > 0.005).length;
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
    this.sourceMode = 'local';
    this.localIndex = this.localTracks.length - files.length;
    const track = this.localTracks[this.localIndex];
    this.musicEl.src = track.src;
    this.applyVolumes();
    this.musicEl.play().catch(() => {});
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

    const initPlayer = () => {
      const miniDock = document.getElementById('yt-mini-dock');
      const host = document.getElementById('yt-player-host');
      const slot = document.getElementById('youtube-embed-slot');
      if (miniDock) miniDock.classList.remove('hidden');
      if (slot) {
        slot.innerHTML = `<span class="setting-desc">Official YouTube player is visible in the bottom-right mini dock so playback continues across menus.</span>`;
      }
      if (this.ytPlayer && typeof this.ytPlayer.destroy === 'function') this.ytPlayer.destroy();
      host.innerHTML = '<div id="yt-iframe-target"></div>';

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
            this.applyVolumes();
            if (statusEl) statusEl.textContent = 'YouTube player ready.';
            try { e.target.playVideo(); } catch {}
          },
          onError: (e) => {
            const msg = e.data === 101 || e.data === 150
              ? 'This video owner disabled embedding.'
              : 'Unable to load this YouTube video.';
            if (statusEl) statusEl.textContent = msg;
            showToast(msg, 'error');
          },
        },
      });
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
      return;
    }
    if (!this.ytApiLoading) {
      this.ytApiLoading = true;
      window.onYouTubeIframeAPIReady = () => initPlayer();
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
      this.ytPlayer.destroy();
      this.ytPlayer = null;
    }
    document.getElementById('yt-mini-dock')?.classList.add('hidden');
  }

  /* ==================== Official Spotify Embed Integration ==================== */
  parseSpotifyEmbedUrl(urlStr) {
    try {
      const url = new URL(urlStr);
      if (!url.hostname.includes('spotify.com')) return null;
      const match = url.pathname.match(/\/(track|playlist|album|episode)\/([a-zA-Z0-9]+)/);
      if (!match) return null;
      return `https://open.spotify.com/embed/${match[1]}/${match[2]}?utm_source=generator&theme=0`;
    } catch {
      return null;
    }
  }

  loadSpotify(urlStr) {
    const statusEl = document.getElementById('spotify-status-msg');
    const slot = document.getElementById('spotify-embed-slot');
    if (navigator.onLine === false) {
      if (statusEl) statusEl.textContent = 'You are offline. Reconnect to load Spotify Embed.';
      showToast('Spotify Embed requires an internet connection.', 'error');
      return;
    }
    const embedUrl = this.parseSpotifyEmbedUrl(urlStr);
    if (!embedUrl) {
      if (statusEl) statusEl.textContent = 'Invalid Spotify URL. Paste an open.spotify.com track, album, or playlist link.';
      showToast('Invalid Spotify URL.', 'error');
      return;
    }
    store.update((s) => {
      s.audio.spotifyUrl = urlStr;
    }, 'audio');

    if (slot) {
      slot.innerHTML = `<iframe style="border-radius:12px; border:0; width:100%; height:152px;" src="${embedUrl}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Spotify Official Player"></iframe>`;
    }
    if (statusEl) statusEl.textContent = 'Official Spotify Embed loaded. Playback is managed directly by Spotify.';
  }

  /* ==================== UI Binding & Rendering ==================== */
  bindUI() {
    document.getElementById('dock-music-toggle')?.addEventListener('click', () => this.toggleMusic());
    document.getElementById('dock-next')?.addEventListener('click', () => this.nextTrack());
    document.getElementById('dock-prev')?.addEventListener('click', () => this.prevTrack());
    document.getElementById('dock-fav-btn')?.addEventListener('click', () => this.toggleFavorite());

    document.getElementById('exp-play-toggle')?.addEventListener('click', () => this.toggleMusic());
    document.getElementById('exp-next')?.addEventListener('click', () => this.nextTrack());
    document.getElementById('exp-prev')?.addEventListener('click', () => this.prevTrack());
    document.getElementById('exp-fav-btn')?.addEventListener('click', () => this.toggleFavorite());

    // Seek bars (dock & expanded)
    const bindSeek = (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', () => { this.isSeeking = true; });
      el.addEventListener('pointerup', () => { this.isSeeking = false; });
      el.addEventListener('input', () => {
        this.seekToFraction(Number(el.value) / 1000);
      });
    };
    bindSeek('dock-seek-slider');
    bindSeek('exp-seek-slider');

    const masterSlider = document.getElementById('master-volume-slider');
    if (masterSlider) {
      masterSlider.value = Math.round((store.get().audio.masterVolume ?? 0.75) * 100);
      masterSlider.addEventListener('input', () => {
        store.update((s) => {
          s.audio.masterVolume = Number(masterSlider.value) / 100;
          if (s.audio.masterVolume > 0 && s.audio.muted) s.audio.muted = false;
        }, 'audio');
        this.applyVolumes();
        this.renderMuteBtn();
      });
    }

    document.getElementById('btn-master-mute')?.addEventListener('click', () => {
      store.update((s) => {
        s.audio.muted = !s.audio.muted;
      }, 'audio');
      this.applyVolumes();
      this.renderMuteBtn();
    });

    const musicSlider = document.getElementById('music-volume-slider');
    if (musicSlider) {
      musicSlider.value = Math.round((store.get().audio.musicVolume ?? 0.7) * 100);
      musicSlider.addEventListener('input', () => {
        store.update((s) => {
          s.audio.musicVolume = Number(musicSlider.value) / 100;
        }, 'audio');
        this.applyVolumes();
      });
    }

    document.getElementById('btn-music-shuffle')?.addEventListener('click', () => {
      store.update((s) => { s.audio.shuffle = !s.audio.shuffle; }, 'audio');
      this.renderMusicControls();
    });

    document.getElementById('btn-music-repeat')?.addEventListener('click', () => {
      store.update((s) => { s.audio.repeat = !s.audio.repeat; }, 'audio');
      this.renderMusicControls();
    });

    document.getElementById('btn-mixer-clear')?.addEventListener('click', () => this.clearAllAmbience());

    // 5 Library Tabs: Originals, Favorites, Local, YouTube, Spotify
    document.querySelectorAll('[data-music-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.musicTab;
        document.querySelectorAll('[data-music-tab]').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        ['originals', 'favorites', 'local', 'youtube', 'spotify'].forEach((pane) => {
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

    document.getElementById('spotify-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('spotify-url-input');
      if (input?.value.trim()) this.loadSpotify(input.value.trim());
    });
  }

  renderAll() {
    this.renderPlaybackState();
    this.updateProgressUI();
    this.renderMuteBtn();
    this.renderMusicControls();
    this.renderOriginalsList();
    this.renderFavoritesList();
    this.renderLocalTracks();
    this.renderMixer();
    this.updateActiveAmbienceCount();
  }

  renderPlaybackState() {
    const track = this.getCurrentTrack();
    const favs = store.get().audio.favorites || [];
    const isFav = track && favs.includes(track.id);
    const coverSrc = track?.cover
      ? (track.cover.startsWith('http') || track.cover.startsWith('blob:') || track.cover.startsWith('./') ? track.cover : `./${track.cover}`)
      : './assets/audio/covers/under-the-aurora.webp';

    // Dock
    const dockCover = document.getElementById('dock-cover-img');
    const titleEl = document.getElementById('dock-track-title');
    const subEl = document.getElementById('dock-track-sub');
    const dockIcon = document.getElementById('dock-play-icon');
    const dockFav = document.getElementById('dock-fav-btn');

    if (dockCover) dockCover.src = coverSrc;
    if (titleEl) titleEl.textContent = track?.title || 'Under the Aurora';
    if (subEl) subEl.textContent = `${track?.artist || 'Noctelle Originals'} · ${track?.genre || 'Lo-fi'}`;

    const playSvg = this.isMusicPlaying
      ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
      : '<path d="M8 5.14v14l11-7-11-7Z"/>';
    if (dockIcon) dockIcon.innerHTML = playSvg;
    if (dockFav) {
      dockFav.classList.toggle('is-favorited', Boolean(isFav));
      dockFav.setAttribute('aria-pressed', String(Boolean(isFav)));
    }

    // Expanded Hero Player
    const expCover = document.getElementById('exp-cover-img');
    const expTitle = document.getElementById('exp-track-title');
    const expSub = document.getElementById('exp-track-sub');
    const expIcon = document.getElementById('exp-play-icon');
    const expFav = document.getElementById('exp-fav-btn');

    if (expCover) expCover.src = coverSrc;
    if (expTitle) expTitle.textContent = track?.title || 'Under the Aurora';
    if (expSub) expSub.textContent = `${track?.artist || 'Noctelle Originals'} · ${track?.genre || 'Lo-fi'}`;
    if (expIcon) expIcon.innerHTML = playSvg;
    if (expFav) {
      expFav.classList.toggle('is-favorited', Boolean(isFav));
      expFav.setAttribute('aria-pressed', String(Boolean(isFav)));
    }
  }

  updateProgressUI() {
    const track = this.getCurrentTrack();
    const dur = Number.isFinite(this.musicEl.duration) && this.musicEl.duration > 0
      ? this.musicEl.duration
      : track?.durationSeconds || 0;
    const cur = this.musicEl.currentTime || 0;
    const permille = dur > 0 ? Math.min(1000, Math.round((cur / dur) * 1000)) : 0;

    const dockSeek = document.getElementById('dock-seek-slider');
    const expSeek = document.getElementById('exp-seek-slider');
    const curEl = document.getElementById('exp-time-current');
    const durEl = document.getElementById('exp-time-duration');
    const dockTimeEl = document.getElementById('dock-time-label');

    if (dockSeek) dockSeek.value = String(permille);
    if (expSeek) expSeek.value = String(permille);
    if (curEl) curEl.textContent = formatTrackTime(cur);
    if (durEl) durEl.textContent = formatTrackTime(dur);
    if (dockTimeEl) dockTimeEl.textContent = `${formatTrackTime(cur)} / ${formatTrackTime(dur)}`;
  }

  renderMuteBtn() {
    const muted = store.get().audio.muted;
    const btn = document.getElementById('btn-master-mute');
    if (btn) btn.setAttribute('aria-pressed', String(muted));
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
    const current = this.getCurrentTrack();
    const favs = store.get().audio.favorites || [];

    containerEl.innerHTML = list
      .map((t) => {
        const active = this.sourceMode === 'originals' && t.id === current?.id;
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
        <button class="track-row ${this.sourceMode === 'local' && i === this.localIndex ? 'active' : ''}" data-local-idx="${i}">
          <span style="font-size:13px; font-weight:500;">${escapeHTML(t.title)}</span>
          <span class="setting-desc">${this.sourceMode === 'local' && i === this.localIndex && this.isMusicPlaying ? 'Playing' : 'Play'}</span>
        </button>
      `
      )
      .join('');

    list.querySelectorAll('[data-local-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sourceMode = 'local';
        this.localIndex = Number(btn.dataset.localIdx);
        this.musicEl.src = this.localTracks[this.localIndex].src;
        this.applyVolumes();
        this.musicEl.play().catch(() => {});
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
