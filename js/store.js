/* ==========================================================================
   Noctelle — Persistent Local Store (Mission-Based Focus Companion)
   Persists active mission, companion lock, timer, tasks, Stardust & room
   ========================================================================== */

const STORAGE_KEY = 'noctelle_state_v1';

export const DEFAULT_STATE = {
  version: 5,
  theme: 'dark',
  scene: 'aurora',
  reducedMotion: false,
  performanceMode: false,
  tasksRailOpen: false,

  room: {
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
    dailyGoalMinutes: 60,
    autoStartNext: false,
    notificationsEnabled: true,
  },

  mission: {
    id: null,
    name: '',
    targetMinutes: 120,
    focusedMinutes: 0,
    method: 'pomodoro', // 'pomodoro' | 'deep' | 'custom' | 'stopwatch'
    sessionMinutes: 25,
    breakMinutes: 5,
    companionId: 'cat',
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
    activeId: 'cat',
    name: 'Lumi',
    unlockedCompanions: ['cat', 'fox', 'bunny', 'penguin', 'bear', 'dragon'],
    equipped: {
      bed: 'bed_cloud',
      toy: 'toy_yarn',
      accessory: 'none',
      decor: 'decor_lantern',
    },
  },

  rewards: {
    stardust: 10,
    totalStardustEarned: 10,
    dailyBonusDates: [],
    ownedItems: ['bed_cloud', 'toy_yarn', 'decor_lantern'],
    unlockedMilestones: [],
  },

  audio: {
    masterVolume: 0.75,
    muted: false,
    musicVolume: 0.7,
    shuffle: false,
    repeat: false,
    currentTrackId: 'under-the-aurora',
    favorites: [],
    spotifyUrl: '',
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

function normalizeMissionState(state) {
  // Ensure all 6 companions are available for mission selection
  state.companion.unlockedCompanions = ['cat', 'fox', 'bunny', 'penguin', 'bear', 'dragon'];

  // Enforce companion lock across page refresh if a mission is active
  if (state.mission?.status === 'active' && state.mission.id && state.mission.companionId) {
    state.companion.activeId = state.mission.companionId;
  }
  if (!Array.isArray(state.mission.countedSessionIds)) {
    state.mission.countedSessionIds = [];
  }
  if (!Array.isArray(state.missionHistory)) {
    state.missionHistory = [];
  }
  state.version = 5;
  return state;
}

class Store {
  constructor() {
    this.state = this.load();
    this.listeners = new Set();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return normalizeMissionState(structuredClone(DEFAULT_STATE));
      const parsed = JSON.parse(raw);
      return normalizeMissionState(deepMerge(DEFAULT_STATE, parsed));
    } catch {
      return normalizeMissionState(structuredClone(DEFAULT_STATE));
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.warn('Noctelle: unable to persist to localStorage', err);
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
