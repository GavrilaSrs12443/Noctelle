/* ==========================================================================
   Noctelle — Persistent Local Store (Mission-Based Focus Companion)
   Persists active mission, companion lock, timer, tasks, Journey & room
   ========================================================================== */

const STORAGE_KEY = 'noctelle_state_v1';

export const DEFAULT_STATE = {
  version: 6,
  theme: 'dark',
  scene: 'aurora',
  reducedMotion: false,
  performanceMode: false,
  tasksRailOpen: false,
  onboardingDismissed: false,
  sanctuaryPresets: [],

  room: {
    activeRoomId: 'aurora-sanctuary',
    activeVariantId: null,
    lampColor: 'amber',
    lightingPreset: 'cozy',
    cameraView: 'wide',
    companionSpot: 'rug',
  },

  timerWidget: {
    size: 'compact',
    x: null,
    y: null,
  },

  settings: {
    pomodoroFocus: 25,
    pomodoroBreak: 5,
    longBreak: 15,
    deepFocus: 50,
    deepBreak: 10,
    longSession: 90,
    customFocus: 30,
    customBreak: 5,
    customPurpose: 'focus', // 'focus' | 'break' (Personal / Entertainment timer)
    dailyGoalMinutes: 60,
    autoStartNext: false,
    notificationsEnabled: true,
    pauseMediaOnTimerEnd: false,
  },

  mission: {
    id: null,
    name: '',
    targetMinutes: 120,
    focusedMinutes: 0,
    method: 'pomodoro', // 'pomodoro' | 'deep' | 'custom' | 'stopwatch'
    sessionMinutes: 25,
    breakMinutes: 5,
    companionId: 'lunar-cat',
    status: 'idle', // 'idle' | 'active' | 'completed'
    startedAt: null,
    completedAt: null,
    countedSessionIds: [],
  },

  missionHistory: [],

  timer: {
    mode: 'pomodoro',
    phase: 'focus',
    status: 'idle',
    cycle: 1,
    totalMs: 25 * 60 * 1000,
    remainingMs: 25 * 60 * 1000,
    elapsedMs: 0,
    endTime: null,
    startTime: null,
    sessionId: null,
    activeTaskId: null,
    rewardedSessionIds: [],
  },

  tasks: [],
  categories: ['Work', 'Study', 'Personal'],

  companion: {
    activeId: 'lunar-cat',
    name: 'Lumi',
    unlockedCompanions: [
      'lunar-cat',
      'cloud-bunny',
      'arctic-fox',
      'aurora-penguin',
      'polar-bear',
      'moon-dragon',
      'starlit-owl',
      'blossom-shiba',
    ],
    equipped: {
      bed: 'bed_cloud',
      toy: 'toy_yarn',
      accessory: 'none',
      decor: 'decor_lantern',
    },
  },

  rewards: {
    // Legacy Stardust fields kept inactive at 0 for backward-compatible backups/migrations
    stardust: 0,
    totalStardustEarned: 0,
    dailyBonusDates: [],
    ownedItems: ['bed_cloud', 'toy_yarn', 'decor_lantern'],
    unlockedMilestones: [],
  },

  audio: {
    activeSource: 'originals', // 'originals' | 'local' | 'youtube'
    masterVolume: 0.75,
    muted: false,
    musicVolume: 0.7,
    musicEnabled: true,
    ambienceVolume: 0.85,
    ambienceEnabled: true,
    sfxVolume: 0.8,
    sfxEnabled: true,
    shuffle: false,
    repeat: false,
    currentTrackId: 'under-the-aurora',
    favorites: [],
    youtubeUrl: '',
    savedPositions: {
      originals: 0,
      local: 0,
      youtube: 0,
    },
    ambience: {
      rain: 0,
      fireplace: 0,
      ocean: 0,
      'night-forest': 0,
    },
  },

  sessions: [],
};

function deepMerge(target, source) {
  if (!source || typeof source !== 'object') return structuredClone(target);
  const out = Array.isArray(target) ? [...target] : { ...target };
  for (const key of Object.keys(source)) {
    if (
      source[key] &&
      typeof source[key] === 'object' &&
      !Array.isArray(source[key]) &&
      target[key] &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key])
    ) {
      out[key] = deepMerge(target[key], source[key]);
    } else if (source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

const LEGACY_COMPANION_IDS = {
  cat: 'lunar-cat',
  bunny: 'cloud-bunny',
  fox: 'arctic-fox',
  penguin: 'aurora-penguin',
  bear: 'polar-bear',
  dragon: 'moon-dragon',
  owl: 'starlit-owl',
  shiba: 'blossom-shiba',
};
const ALL_COMPANION_IDS = [
  'lunar-cat',
  'cloud-bunny',
  'arctic-fox',
  'aurora-penguin',
  'polar-bear',
  'moon-dragon',
  'starlit-owl',
  'blossom-shiba',
];

function mapCompanionId(id) {
  if (!id) return 'lunar-cat';
  if (LEGACY_COMPANION_IDS[id]) return LEGACY_COMPANION_IDS[id];
  return ALL_COMPANION_IDS.includes(id) ? id : 'lunar-cat';
}

function normalizeMissionState(state) {
  // Normalize theme strictly to 'dark' or 'light' (System mode removed)
  state.theme = state.theme === 'light' ? 'light' : 'dark';

  // Safely clean up legacy Spotify audio state without affecting any other user data
  if (state.audio) {
    if (!['originals', 'local', 'youtube'].includes(state.audio.activeSource)) {
      state.audio.activeSource = 'originals';
    }
    if ('spotifyUrl' in state.audio) delete state.audio.spotifyUrl;
    if (state.audio.savedPositions && 'spotify' in state.audio.savedPositions) {
      delete state.audio.savedPositions.spotify;
    }
  }

  // Ensure all 8 official companions are available and map any legacy IDs safely
  state.companion.unlockedCompanions = [...ALL_COMPANION_IDS];
  state.companion.activeId = mapCompanionId(state.companion.activeId);

  if (state.mission?.companionId) {
    state.mission.companionId = mapCompanionId(state.mission.companionId);
  }
  if (Array.isArray(state.missionHistory)) {
    state.missionHistory.forEach((h) => {
      if (h?.companionId) h.companionId = mapCompanionId(h.companionId);
    });
  } else {
    state.missionHistory = [];
  }

  // Ensure milestone & gear containers exist even if legacy rewards/Stardust fields are missing
  if (!state.rewards || typeof state.rewards !== 'object') {
    state.rewards = structuredClone(DEFAULT_STATE.rewards);
  }
  if (!Array.isArray(state.rewards.unlockedMilestones)) {
    state.rewards.unlockedMilestones = [];
  }
  if (!Array.isArray(state.rewards.dailyBonusDates)) {
    state.rewards.dailyBonusDates = [];
  }
  if (!Array.isArray(state.rewards.ownedItems)) {
    state.rewards.ownedItems = ['bed_cloud', 'toy_yarn', 'decor_lantern'];
  }

  // Enforce companion lock across page refresh if a mission is active
  if (state.mission?.status === 'active' && state.mission.id && state.mission.companionId) {
    state.companion.activeId = state.mission.companionId;
  }
  if (!Array.isArray(state.mission.countedSessionIds)) {
    state.mission.countedSessionIds = [];
  }
  if (!Array.isArray(state.sanctuaryPresets)) {
    state.sanctuaryPresets = [];
  }
  if (typeof state.onboardingDismissed !== 'boolean') {
    state.onboardingDismissed = false;
  }
  state.version = 6;
  return state;
}

class Store {
  constructor() {
    this.loadError = false;
    this.saveError = false;
    this._lastSaveErrorToast = 0;
    this.state = this.load();
    this.listeners = new Set();

    // Multi-tab state synchronization: adopt updates saved by another Noctelle tab
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue);
        this.state = normalizeMissionState(deepMerge(DEFAULT_STATE, parsed));
        this.emit('sync');
      } catch {
        // Ignore unparseable external storage payloads
      }
    });
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return normalizeMissionState(structuredClone(DEFAULT_STATE));
      const parsed = JSON.parse(raw);
      const merged = normalizeMissionState(deepMerge(DEFAULT_STATE, parsed));
      // Never disturb existing users who already have saved local data
      if (parsed && typeof parsed.onboardingDismissed !== 'boolean') {
        merged.onboardingDismissed = true;
      }
      return merged;
    } catch (err) {
      this.loadError = true;
      console.warn('Noctelle: corrupted localStorage payload preserved for recovery', err);
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) localStorage.setItem(`${STORAGE_KEY}_corrupt_backup`, raw);
      } catch {}
      return normalizeMissionState(structuredClone(DEFAULT_STATE));
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.saveError = false;
    } catch (err) {
      this.saveError = true;
      console.warn('Noctelle: unable to persist to localStorage', err);
      const now = Date.now();
      if (now - this._lastSaveErrorToast > 10000) {
        this._lastSaveErrorToast = now;
        window.dispatchEvent(new CustomEvent('noctelle:storage-error', { detail: err }));
      }
    }
  }

  get() {
    return this.state;
  }

  update(mutator, topic = '*') {
    mutator(this.state);
    this.save();
    this.emit(topic);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(topic = '*') {
    for (const fn of this.listeners) {
      try {
        fn(this.state, topic);
      } catch (err) {
        console.error('Store listener error:', err);
      }
    }
  }

  exportJSON() {
    const payload = {
      app: 'Noctelle',
      exportedAt: new Date().toISOString(),
      data: this.state,
    };
    return JSON.stringify(payload, null, 2);
  }

  importJSON(rawText) {
    const parsed = JSON.parse(rawText);
    const data = parsed?.app === 'Noctelle' && parsed.data ? parsed.data : parsed;
    if (!data || typeof data !== 'object' || !data.settings || !data.companion) {
      throw new Error('Invalid Noctelle backup file.');
    }
    this.state = normalizeMissionState(deepMerge(DEFAULT_STATE, data));
    if (this.state.timer.status === 'running') {
      this.state.timer.status = 'paused';
      this.state.timer.endTime = null;
    }
    this.save();
    this.emit('import');
  }

  resetAll() {
    this.state = normalizeMissionState(structuredClone(DEFAULT_STATE));
    this.save();
    this.emit('reset');
  }
}

export const store = new Store();

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
