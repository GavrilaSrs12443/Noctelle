/* ==========================================================================
   Noctelle V2 — Persistent Local Store, State Defaults & JSON Backup
   Preserves V1 user data seamlessly via deepMerge
   ========================================================================== */

const STORAGE_KEY = 'noctelle_state_v1';

export const DEFAULT_STATE = {
  version: 3,
  theme: 'dark', // 'dark' | 'light' | 'system'
  scene: 'aurora', // 'aurora' | 'rainy' | 'cosmic' | 'ocean' | 'enchanted' | 'dawn'
  reducedMotion: false,
  performanceMode: false,
  tasksRailOpen: false,

  room: {
    lampColor: 'amber', // 'amber' | 'lavender' | 'moonlight' | 'rose'
    lightingPreset: 'cozy', // 'cozy' | 'dim' | 'bright' | 'focusGlow'
    cameraView: 'wide', // 'wide' | 'desk' | 'window'
    companionSpot: 'rug', // 'rug' | 'window' | 'desk'
  },

  timerWidget: {
    size: 'compact', // 'compact' | 'expanded'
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
    xp: 0,
    level: 1,
    unlockedCompanions: ['cat'],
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
    musicVolume: 0.65,
    shuffle: false,
    repeat: false,
    currentTrackIndex: 0,
    musicCategory: 'All',
    ambience: {
      rain: 0,
      thunder: 0,
      ocean: 0,
      fireplace: 0,
      wind: 0,
      night: 0,
      coffee: 0,
      white: 0,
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

class Store {
  constructor() {
    this.state = this.load();
    this.listeners = new Set();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return deepMerge(DEFAULT_STATE, parsed);
    } catch {
      return structuredClone(DEFAULT_STATE);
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
    this.state = deepMerge(DEFAULT_STATE, data);
    if (this.state.timer.status === 'running') {
      this.state.timer.status = 'paused';
      this.state.timer.endTime = null;
    }
    this.save();
    this.emit('import');
  }

  resetAll() {
    this.state = structuredClone(DEFAULT_STATE);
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
