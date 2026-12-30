/* ==========================================================================
   Noctelle — Hybrid Audio Engine
   1. Web Audio API 8-Channel Procedural Ambient Sound Mixer
   2. Internal Music Player (Built-in Original Synth Soundscapes + Local Files)
   3. Official YouTube IFrame Player API Integration (Visible & Compliant)
   ========================================================================== */

import { store } from './store.js';
import { escapeHTML, showToast } from './ui.js';

export const AMBIENCE_CHANNELS = [
  { id: 'rain', name: 'Rain', icon: '🌧' },
  { id: 'thunder', name: 'Thunder', icon: '⛈' },
  { id: 'ocean', name: 'Ocean Waves', icon: '🌊' },
  { id: 'fireplace', name: 'Fireplace', icon: '🔥' },
  { id: 'wind', name: 'Wind', icon: '🍃' },
  { id: 'night', name: 'Night Ambience', icon: '🌙' },
  { id: 'coffee', name: 'Coffee Shop', icon: '☕' },
  { id: 'white', name: 'White Noise', icon: '〰' },
];

export const BUILTIN_TRACKS = [
  {
    id: 'lofi_rhodes',
    title: 'Midnight Rhodes',
    category: 'Lo-fi',
    tempo: 1850,
    wave: 'triangle',
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ],
  },
  {
    id: 'lofi_window',
    title: 'Rainy Window Lo-fi',
    category: 'Lo-fi',
    tempo: 2100,
    wave: 'sine',
    chords: [
      [293.66, 349.23, 440.0, 523.25],
      [246.94, 293.66, 349.23, 440.0],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 440.0],
    ],
  },
  {
    id: 'piano_moon',
    title: 'Moonlit Felt Piano',
    category: 'Ambient Piano',
    tempo: 2600,
    wave: 'sine',
    chords: [
      [220.0, 329.63, 440.0, 523.25],
      [174.61, 261.63, 349.23, 440.0],
      [196.0, 293.66, 392.0, 493.88],
      [164.81, 246.94, 329.63, 392.0],
    ],
  },
  {
    id: 'chill_drift',
    title: 'Velvet Horizon',
    category: 'Chill Instrumental',
    tempo: 2300,
    wave: 'triangle',
    chords: [
      [233.08, 293.66, 349.23, 440.0],
      [196.0, 233.08, 293.66, 349.23],
      [174.61, 220.0, 261.63, 349.23],
      [155.56, 196.0, 233.08, 293.66],
    ],
  },
  {
    id: 'space_aurora',
    title: 'Aurora Drift',
    category: 'Space Ambience',
    tempo: 3600,
    wave: 'sine',
    chords: [
      [130.81, 196.0, 246.94, 329.63],
      [146.83, 220.0, 261.63, 329.63],
      [110.0, 164.81, 220.0, 293.66],
      [123.47, 196.0, 246.94, 369.99],
    ],
  },
  {
    id: 'deep_theta',
    title: 'Deep Focus Pulse',
    category: 'Deep Focus',
    tempo: 3200,
    wave: 'sine',
    chords: [
      [174.61, 261.63, 329.63],
      [164.81, 246.94, 329.63],
      [146.83, 220.0, 293.66],
      [130.81, 196.0, 261.63],
    ],
  },
];

const MUSIC_CATEGORIES = ['All', 'Lo-fi', 'Ambient Piano', 'Chill Instrumental', 'Space Ambience', 'Deep Focus'];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.ambienceNodes = {};
    this.isMusicPlaying = false;
    this.sourceMode = 'builtin'; // 'builtin' | 'local' | 'youtube'
    this.synthTimer = null;
    this.chordStep = 0;

    // Local HTML5 audio element
    this.localAudio = new Audio();
    this.localAudio.crossOrigin = 'anonymous';
    this.localTracks = []; // { id, name, url }
    this.localIndex = 0;
    this.localAudio.addEventListener('ended', () => this.nextTrack());

    // YouTube IFrame API state
    this.ytPlayer = null;
    this.ytApiLoading = false;

    this.bindUI();
    this.renderAll();
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyMasterVolume();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  applyMasterVolume() {
    const a = store.get().audio;
    const effective = a.muted ? 0 : a.masterVolume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effective, this.ctx.currentTime, 0.04);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(a.musicVolume * 0.45, this.ctx.currentTime, 0.04);
    }
    this.localAudio.volume = Math.max(0, Math.min(1, effective * a.musicVolume));
    if (this.ytPlayer && typeof this.ytPlayer.setVolume === 'function') {
      try {
        if (a.muted) this.ytPlayer.mute();
        else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(Math.round(effective * 100));
        }
      } catch {
        // Player not ready
      }
    }
  }

  /* ==================== Gentle Completion Chime ==================== */
  playChime() {
    try {
      this.ensureContext();
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.0001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.14 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 1.15);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 1.2);
      });
    } catch {
      // Ignore autoplay restrictions if user has not interacted yet
    }
  }

  /* ==================== Procedural Ambient Mixer ==================== */
  createNoiseBuffer(type = 'pink') {
    const length = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (type === 'white') {
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    } else if (type === 'brown') {
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (last + 0.02 * white) / 1.02;
        last = data[i];
        data[i] *= 3.2;
      }
    } else {
      // Pink noise
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  setAmbienceLevel(id, value01) {
    store.update((s) => {
      s.audio.ambience[id] = value01;
    }, 'audio');

    if (value01 <= 0.005) {
      this.stopAmbienceChannel(id);
      this.updateActiveAmbienceCount();
      return;
    }

    this.ensureContext();
    if (!this.ambienceNodes[id]) {
      this.startAmbienceChannel(id);
    }
    const node = this.ambienceNodes[id];
    if (node) {
      node.gain.gain.setTargetAtTime(value01 * 0.38, this.ctx.currentTime, 0.08);
    }
    this.updateActiveAmbienceCount();
  }

  startAmbienceChannel(id) {
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    let lfo = null;

    if (id === 'rain') {
      src.buffer = this.createNoiseBuffer('pink');
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.65;
    } else if (id === 'thunder') {
      src.buffer = this.createNoiseBuffer('brown');
      filter.type = 'lowpass';
      filter.frequency.value = 140;
      lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.09;
      lfoGain.gain.value = 55;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
    } else if (id === 'ocean') {
      src.buffer = this.createNoiseBuffer('pink');
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
    } else if (id === 'fireplace') {
      src.buffer = this.createNoiseBuffer('brown');
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.8;
    } else if (id === 'wind') {
      src.buffer = this.createNoiseBuffer('pink');
      filter.type = 'bandpass';
      filter.frequency.value = 520;
      filter.Q.value = 2.4;
      lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.16;
      lfoGain.gain.value = 240;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
    } else if (id === 'night') {
      src.buffer = this.createNoiseBuffer('pink');
      filter.type = 'highpass';
      filter.frequency.value = 2800;
    } else if (id === 'coffee') {
      src.buffer = this.createNoiseBuffer('brown');
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 0.5;
    } else {
      src.buffer = this.createNoiseBuffer('white');
      filter.type = 'lowpass';
      filter.frequency.value = 4200;
    }

    src.loop = true;
    gain.gain.value = 0.0001;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.ambienceNodes[id] = { src, filter, gain, lfo };
  }

  stopAmbienceChannel(id) {
    const node = this.ambienceNodes[id];
    if (!node) return;
    try {
      node.src.stop();
      if (node.lfo) node.lfo.stop();
      node.gain.disconnect();
    } catch {
      // Already stopped
    }
    delete this.ambienceNodes[id];
  }

  clearAllAmbience() {
    for (const ch of AMBIENCE_CHANNELS) {
      this.setAmbienceLevel(ch.id, 0);
    }
    this.renderMixer();
  }

  updateActiveAmbienceCount() {
    const amb = store.get().audio.ambience;
    const count = Object.values(amb).filter((v) => v > 0.005).length;
    const badge = document.getElementById('mixer-active-count');
    if (badge) badge.textContent = count > 0 ? `(${count})` : '';
  }

  /* ==================== Internal Music Player ==================== */
  getFilteredBuiltinTracks() {
    const cat = store.get().audio.musicCategory || 'All';
    if (cat === 'All') return BUILTIN_TRACKS;
    return BUILTIN_TRACKS.filter((t) => t.category === cat);
  }

  getCurrentBuiltinTrack() {
    const idx = store.get().audio.currentTrackIndex % BUILTIN_TRACKS.length;
    return BUILTIN_TRACKS[idx] || BUILTIN_TRACKS[0];
  }

  toggleMusic() {
    if (this.isMusicPlaying) {
      this.pauseMusic();
    } else {
      this.playMusic();
    }
  }

  playMusic() {
    this.ensureContext();
    if (this.sourceMode === 'local' && this.localTracks.length > 0) {
      const track = this.localTracks[this.localIndex] || this.localTracks[0];
      if (this.localAudio.src !== track.url) {
        this.localAudio.src = track.url;
      }
      this.applyMasterVolume();
      this.localAudio.play().catch(() => {
        showToast('Unable to play this local audio file.', 'error');
      });
      this.isMusicPlaying = true;
      this.renderDock();
      return;
    }

    // Built-in original synth soundscape
    this.sourceMode = 'builtin';
    this.stopSynthLoop();
    this.isMusicPlaying = true;
    const track = this.getCurrentBuiltinTrack();
    this.playSynthChord(track);
    this.synthTimer = setInterval(() => {
      if (!this.isMusicPlaying) return;
      this.playSynthChord(this.getCurrentBuiltinTrack());
    }, track.tempo);
    this.renderDock();
  }

  pauseMusic() {
    this.isMusicPlaying = false;
    this.stopSynthLoop();
    this.localAudio.pause();
    this.renderDock();
  }

  stopSynthLoop() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  playSynthChord(track) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const chord = track.chords[this.chordStep % track.chords.length];
    this.chordStep += 1;

    const dur = track.tempo / 1000;

    // Warm low-octave bass root note for cozy lo-fi body
    const bassOsc = this.ctx.createOscillator();
    const bassFilter = this.ctx.createBiquadFilter();
    const bassEnv = this.ctx.createGain();
    bassOsc.type = 'sine';
    bassOsc.frequency.setValueAtTime(chord[0] * 0.5, now);
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(280, now);
    bassEnv.gain.setValueAtTime(0.0001, now);
    bassEnv.gain.linearRampToValueAtTime(0.09, now + 0.18);
    bassEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.35);
    bassOsc.connect(bassFilter);
    bassFilter.connect(bassEnv);
    bassEnv.connect(this.musicGain);
    bassOsc.start(now);
    bassOsc.stop(now + dur + 0.4);

    // Lush felt-piano / warm Rhodes chord voicing with subtle detune
    chord.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = track.wave;
      osc.frequency.setValueAtTime(freq, now + i * 0.055);
      osc.detune.setValueAtTime((i % 2 === 0 ? -4 : 4), now + i * 0.055);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(780, now);

      env.gain.setValueAtTime(0.0001, now + i * 0.055);
      env.gain.linearRampToValueAtTime(0.1 / chord.length, now + i * 0.055 + 0.22);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.45);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.musicGain);
      osc.start(now + i * 0.055);
      osc.stop(now + dur + 0.5);
    });

    // Occasional gentle top bell/melody accent
    if (this.chordStep % 2 === 0 && chord.length >= 3) {
      const topFreq = chord[chord.length - 1] * 2;
      const melOsc = this.ctx.createOscillator();
      const melEnv = this.ctx.createGain();
      melOsc.type = 'sine';
      melOsc.frequency.setValueAtTime(topFreq, now + dur * 0.45);
      melEnv.gain.setValueAtTime(0.0001, now + dur * 0.45);
      melEnv.gain.linearRampToValueAtTime(0.025, now + dur * 0.45 + 0.08);
      melEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.35);
      melOsc.connect(melEnv);
      melEnv.connect(this.musicGain);
      melOsc.start(now + dur * 0.45);
      melOsc.stop(now + dur + 0.4);
    }
  }

  nextTrack() {
    const a = store.get().audio;
    if (this.sourceMode === 'local' && this.localTracks.length > 0) {
      if (!a.repeat) {
        this.localIndex = a.shuffle
          ? Math.floor(Math.random() * this.localTracks.length)
          : (this.localIndex + 1) % this.localTracks.length;
      }
      if (this.isMusicPlaying) this.playMusic();
      this.renderLocalTracks();
      this.renderDock();
      return;
    }

    store.update((s) => {
      if (!s.audio.repeat) {
        s.audio.currentTrackIndex = s.audio.shuffle
          ? Math.floor(Math.random() * BUILTIN_TRACKS.length)
          : (s.audio.currentTrackIndex + 1) % BUILTIN_TRACKS.length;
      }
    }, 'audio');

    if (this.isMusicPlaying) this.playMusic();
    this.renderBuiltinTracks();
    this.renderDock();
  }

  prevTrack() {
    if (this.sourceMode === 'local' && this.localTracks.length > 0) {
      this.localIndex = (this.localIndex - 1 + this.localTracks.length) % this.localTracks.length;
      if (this.isMusicPlaying) this.playMusic();
      this.renderLocalTracks();
      this.renderDock();
      return;
    }
    store.update((s) => {
      s.audio.currentTrackIndex = (s.audio.currentTrackIndex - 1 + BUILTIN_TRACKS.length) % BUILTIN_TRACKS.length;
    }, 'audio');
    if (this.isMusicPlaying) this.playMusic();
    this.renderBuiltinTracks();
    this.renderDock();
  }

  importLocalFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('audio/'));
    if (!files.length) {
      showToast('Please select valid audio files (MP3, WAV, OGG, M4A).', 'error');
      return;
    }
    files.forEach((file) => {
      this.localTracks.push({
        id: `${file.name}_${file.size}_${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ''),
        url: URL.createObjectURL(file),
      });
    });
    this.sourceMode = 'local';
    this.localIndex = this.localTracks.length - files.length;
    this.playMusic();
    this.renderLocalTracks();
    showToast(`Imported ${files.length} local audio track(s).`);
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
      if (statusEl) statusEl.textContent = 'You are offline. Reconnect to the internet to load YouTube.';
      showToast('YouTube requires an active internet connection.', 'error');
      return;
    }

    const parsed = this.parseYouTubeUrl(urlStr);
    if (!parsed) {
      if (statusEl) statusEl.textContent = 'Invalid YouTube URL. Paste a standard video or playlist link.';
      showToast('Could not parse YouTube URL.', 'error');
      return;
    }

    if (statusEl) statusEl.textContent = 'Loading official YouTube player...';

    const initPlayer = () => {
      const miniDock = document.getElementById('yt-mini-dock');
      const host = document.getElementById('yt-player-host');
      const slot = document.getElementById('youtube-embed-slot');
      if (miniDock) miniDock.classList.remove('hidden');
      if (slot) {
        slot.innerHTML = `<span class="setting-desc">YouTube player is active in the visible bottom-right mini dock so it keeps playing as you switch views.</span>`;
      }

      if (this.ytPlayer && typeof this.ytPlayer.destroy === 'function') {
        this.ytPlayer.destroy();
      }
      host.innerHTML = '<div id="yt-iframe-target"></div>';

      const playerVars = {
        rel: 0,
        modestbranding: 1,
        origin: window.location.origin,
      };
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
            this.applyMasterVolume();
            if (statusEl) statusEl.textContent = 'YouTube player ready. Press play in the visible player if autoplay is restricted.';
            try {
              e.target.playVideo();
            } catch {
              // Autoplay restricted by browser — user can click play directly
            }
          },
          onError: (e) => {
            const msg =
              e.data === 101 || e.data === 150
                ? 'This video owner disabled embedding on external websites.'
                : 'Unable to load this YouTube video or playlist.';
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
        if (statusEl) statusEl.textContent = 'Could not load YouTube IFrame API (offline or blocked).';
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

  /* ==================== UI Binding & Rendering ==================== */
  bindUI() {
    document.getElementById('dock-music-toggle')?.addEventListener('click', () => this.toggleMusic());
    document.getElementById('dock-next')?.addEventListener('click', () => this.nextTrack());
    document.getElementById('dock-prev')?.addEventListener('click', () => this.prevTrack());

    const masterSlider = document.getElementById('master-volume-slider');
    if (masterSlider) {
      masterSlider.value = Math.round(store.get().audio.masterVolume * 100);
      masterSlider.addEventListener('input', () => {
        store.update((s) => {
          s.audio.masterVolume = Number(masterSlider.value) / 100;
          if (s.audio.masterVolume > 0 && s.audio.muted) s.audio.muted = false;
        }, 'audio');
        this.applyMasterVolume();
        this.renderMuteBtn();
      });
    }

    document.getElementById('btn-master-mute')?.addEventListener('click', () => {
      store.update((s) => {
        s.audio.muted = !s.audio.muted;
      }, 'audio');
      this.applyMasterVolume();
      this.renderMuteBtn();
    });

    const musicSlider = document.getElementById('music-volume-slider');
    if (musicSlider) {
      musicSlider.value = Math.round(store.get().audio.musicVolume * 100);
      musicSlider.addEventListener('input', () => {
        store.update((s) => {
          s.audio.musicVolume = Number(musicSlider.value) / 100;
        }, 'audio');
        this.applyMasterVolume();
      });
    }

    document.getElementById('btn-music-shuffle')?.addEventListener('click', () => {
      store.update((s) => {
        s.audio.shuffle = !s.audio.shuffle;
      }, 'audio');
      this.renderMusicControls();
    });

    document.getElementById('btn-music-repeat')?.addEventListener('click', () => {
      store.update((s) => {
        s.audio.repeat = !s.audio.repeat;
      }, 'audio');
      this.renderMusicControls();
    });

    document.getElementById('btn-mixer-clear')?.addEventListener('click', () => this.clearAllAmbience());

    // Music modal tabs
    document.querySelectorAll('[data-music-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.musicTab;
        document.querySelectorAll('[data-music-tab]').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        document.getElementById('music-tab-builtin')?.classList.toggle('hidden', key !== 'builtin');
        document.getElementById('music-tab-local')?.classList.toggle('hidden', key !== 'local');
        document.getElementById('music-tab-youtube')?.classList.toggle('hidden', key !== 'youtube');
      });
    });

    // Local audio import
    const localInput = document.getElementById('local-audio-input');
    document.getElementById('btn-import-audio')?.addEventListener('click', () => localInput?.click());
    localInput?.addEventListener('change', (e) => {
      this.importLocalFiles(e.target.files);
      localInput.value = '';
    });

    // YouTube form
    document.getElementById('youtube-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('youtube-url-input');
      if (input?.value.trim()) this.loadYouTube(input.value.trim());
    });
    document.getElementById('btn-yt-close')?.addEventListener('click', () => this.closeYouTube());
  }

  renderAll() {
    this.renderDock();
    this.renderMuteBtn();
    this.renderMixer();
    this.renderMusicCategories();
    this.renderBuiltinTracks();
    this.renderLocalTracks();
    this.renderMusicControls();
    this.updateActiveAmbienceCount();
  }

  renderDock() {
    const titleEl = document.getElementById('dock-track-title');
    const subEl = document.getElementById('dock-track-sub');
    const iconEl = document.getElementById('dock-play-icon');

    if (this.sourceMode === 'local' && this.localTracks[this.localIndex]) {
      const t = this.localTracks[this.localIndex];
      if (titleEl) titleEl.textContent = t.name;
      if (subEl) subEl.textContent = 'Local Audio File';
    } else {
      const t = this.getCurrentBuiltinTrack();
      if (titleEl) titleEl.textContent = t.title;
      if (subEl) subEl.textContent = `${t.category} · Built-in Synth`;
    }

    if (iconEl) {
      iconEl.innerHTML = this.isMusicPlaying
        ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
        : '<path d="M8 5.14v14l11-7-11-7Z"/>';
    }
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
      shuf.setAttribute('aria-pressed', String(a.shuffle));
      shuf.classList.toggle('btn-primary', a.shuffle);
      shuf.classList.toggle('btn-subtle', !a.shuffle);
    }
    if (rep) {
      rep.setAttribute('aria-pressed', String(a.repeat));
      rep.classList.toggle('btn-primary', a.repeat);
      rep.classList.toggle('btn-subtle', !a.repeat);
    }
  }

  renderMusicCategories() {
    const wrap = document.getElementById('music-category-pills');
    if (!wrap) return;
    const activeCat = store.get().audio.musicCategory || 'All';
    wrap.innerHTML = MUSIC_CATEGORIES.map(
      (c) => `<button class="filter-pill ${c === activeCat ? 'active' : ''}" data-mcat="${c}">${c}</button>`
    ).join('');
    wrap.querySelectorAll('[data-mcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.update((s) => {
          s.audio.musicCategory = btn.dataset.mcat;
        }, 'audio');
        this.renderMusicCategories();
        this.renderBuiltinTracks();
      });
    });
  }

  renderBuiltinTracks() {
    const list = document.getElementById('builtin-track-list');
    if (!list) return;
    const current = this.getCurrentBuiltinTrack();
    const tracks = this.getFilteredBuiltinTracks();
    list.innerHTML = tracks
      .map((t) => {
        const active = this.sourceMode === 'builtin' && t.id === current.id;
        return `
          <button class="track-row ${active ? 'active' : ''}" data-builtin-id="${t.id}">
            <div>
              <div style="font-size:13.5px; font-weight:500;">${escapeHTML(t.title)}</div>
              <div class="setting-desc">${escapeHTML(t.category)} · Procedural Synth</div>
            </div>
            <span class="setting-desc">${active && this.isMusicPlaying ? 'Playing' : 'Play'}</span>
          </button>
        `;
      })
      .join('');

    list.querySelectorAll('[data-builtin-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = BUILTIN_TRACKS.findIndex((t) => t.id === btn.dataset.builtinId);
        if (idx < 0) return;
        this.sourceMode = 'builtin';
        store.update((s) => {
          s.audio.currentTrackIndex = idx;
        }, 'audio');
        this.playMusic();
        this.renderBuiltinTracks();
      });
    });
  }

  renderLocalTracks() {
    const list = document.getElementById('local-track-list');
    if (!list) return;
    if (!this.localTracks.length) {
      list.innerHTML = `<div class="empty-state">No local audio imported yet. Click "Import Audio" to load MP3, WAV, or OGG files from your device.</div>`;
      return;
    }
    list.innerHTML = this.localTracks
      .map(
        (t, i) => `
        <button class="track-row ${this.sourceMode === 'local' && i === this.localIndex ? 'active' : ''}" data-local-idx="${i}">
          <span style="font-size:13.5px; font-weight:500;">${escapeHTML(t.name)}</span>
          <span class="setting-desc">${this.sourceMode === 'local' && i === this.localIndex && this.isMusicPlaying ? 'Playing' : 'Play'}</span>
        </button>
      `
      )
      .join('');

    list.querySelectorAll('[data-local-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sourceMode = 'local';
        this.localIndex = Number(btn.dataset.localIdx);
        this.playMusic();
        this.renderLocalTracks();
      });
    });
  }

  renderMixer() {
    const grid = document.getElementById('mixer-grid');
    if (!grid) return;
    const amb = store.get().audio.ambience;
    grid.innerHTML = AMBIENCE_CHANNELS.map((ch) => {
      const pct = Math.round((amb[ch.id] || 0) * 100);
      return `
        <div class="mixer-channel ${pct > 0 ? 'active' : ''}" data-ch-wrap="${ch.id}">
          <div class="mixer-channel-head">
            <label for="amb-${ch.id}">${ch.icon} ${ch.name}</label>
            <span id="amb-val-${ch.id}" class="mixer-val">${pct}%</span>
          </div>
          <input id="amb-${ch.id}" class="slider" type="range" min="0" max="100" value="${pct}" data-amb-id="${ch.id}" />
        </div>
      `;
    }).join('');

    grid.querySelectorAll('[data-amb-id]').forEach((slider) => {
      slider.addEventListener('input', () => {
        const id = slider.dataset.ambId;
        const pct = Number(slider.value);
        const valEl = document.getElementById(`amb-val-${id}`);
        if (valEl) valEl.textContent = `${pct}%`;
        const wrap = grid.querySelector(`[data-ch-wrap="${id}"]`);
        if (wrap) wrap.classList.toggle('active', pct > 0);
        this.setAmbienceLevel(id, pct / 100);
      });
    });
  }
}
