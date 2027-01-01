/* ==========================================================================
   Noctelle — Timestamp-Accurate Timer, Pomodoro & Stopwatch Engine
   Survives tab throttling, backgrounding, and full page refresh
   ========================================================================== */

import { store, uid } from './store.js';
import { recordFocusSession } from './rewards.js';
import { showToast, confirmDialog } from './ui.js';

export function formatTime(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class TimerController {
  constructor({ onPhaseChange, onSessionComplete, onTimerEndMedia, playChime, playSfx }) {
    this.onPhaseChange = onPhaseChange;
    this.onSessionComplete = onSessionComplete;
    this.onTimerEndMedia = onTimerEndMedia;
    this.playChime = playChime;
    this.playSfx = playSfx;
    this.intervalId = null;

    this.displayEl = document.getElementById('timer-display');
    this.progressEl = document.getElementById('timer-progress-fill');
    this.phaseBadgeEl = document.getElementById('timer-phase-badge');
    this.phaseTextEl = document.getElementById('timer-phase-text');
    this.cycleTextEl = document.getElementById('timer-cycle-text');
    this.primaryBtn = document.getElementById('btn-timer-primary');
    this.resetBtn = document.getElementById('btn-timer-reset');
    this.skipBtn = document.getElementById('btn-timer-skip');
    this.stopwatchFinishBtn = document.getElementById('btn-stopwatch-finish');
    this.customBarEl = document.getElementById('custom-timer-bar');
    this.customFocusInput = document.getElementById('custom-focus-min');
    this.customBreakInput = document.getElementById('custom-break-min');
    this.applyCustomBtn = document.getElementById('btn-apply-custom');
    this.modeTabs = document.querySelectorAll('.mode-tab');

    this.bindEvents();
    this.hydrate();
    this.startLoop();

    store.subscribe((_, topic) => {
      if (['settings', 'import', 'reset', 'tasks'].includes(topic)) {
        if (topic === 'settings' && store.get().timer.status === 'idle') {
          this.syncIdleDuration();
        }
        this.render();
      }
    });
  }

  bindEvents() {
    this.modeTabs.forEach((tab) => {
      tab.addEventListener('click', () => this.setMode(tab.dataset.mode));
    });

    this.primaryBtn?.addEventListener('click', () => this.toggleStartPause());
    this.resetBtn?.addEventListener('click', () => this.reset());
    this.skipBtn?.addEventListener('click', () => this.skipBreak());
    this.stopwatchFinishBtn?.addEventListener('click', () => this.finishStopwatchSession());

    this.applyCustomBtn?.addEventListener('click', () => {
      const f = Math.min(180, Math.max(1, Number(this.customFocusInput.value) || 30));
      const b = Math.min(60, Math.max(1, Number(this.customBreakInput.value) || 5));
      const purpose = document.getElementById('custom-purpose-select')?.value === 'break' ? 'break' : 'focus';
      store.update((s) => {
        s.settings.customFocus = f;
        s.settings.customBreak = b;
        s.settings.customPurpose = purpose;
        if (s.timer.mode === 'custom' && s.timer.status === 'idle') {
          s.timer.phase = purpose === 'break' ? 'break' : 'focus';
          const mins = purpose === 'break' ? b : f;
          s.timer.totalMs = mins * 60 * 1000;
          s.timer.remainingMs = mins * 60 * 1000;
        }
      }, 'timer');
      showToast(
        purpose === 'break'
          ? `Custom Personal/Break timer set to ${b}m.`
          : `Custom Focus timer set to ${f}m focus / ${b}m break.`
      );
      this.render();
    });

    // Resync immediately when returning to tab
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.tick();
    });
  }

  getDurationMs(mode, phase, settings) {
    if (mode === 'stopwatch') return 0;
    if (mode === 'deep') {
      return (phase === 'focus' ? settings.deepFocus : settings.deepBreak) * 60 * 1000;
    }
    if (mode === 'long') {
      return (phase === 'focus' ? settings.longSession : settings.longBreak) * 60 * 1000;
    }
    if (mode === 'custom') {
      return (phase === 'focus' ? settings.customFocus : settings.customBreak) * 60 * 1000;
    }
    // pomodoro
    if (phase === 'longBreak') return settings.longBreak * 60 * 1000;
    if (phase === 'break') return settings.pomodoroBreak * 60 * 1000;
    return settings.pomodoroFocus * 60 * 1000;
  }

  syncIdleDuration() {
    store.update((s) => {
      if (s.timer.status !== 'idle') return;
      const ms = this.getDurationMs(s.timer.mode, s.timer.phase, s.settings);
      s.timer.totalMs = ms;
      s.timer.remainingMs = ms;
      s.timer.elapsedMs = 0;
    }, 'timer');
  }

  hydrate() {
    const t = store.get().timer;
    if (this.customFocusInput) this.customFocusInput.value = store.get().settings.customFocus;
    if (this.customBreakInput) this.customBreakInput.value = store.get().settings.customBreak;
    const customPurposeEl = document.getElementById('custom-purpose-select');
    if (customPurposeEl) customPurposeEl.value = store.get().settings.customPurpose || 'focus';

    if (t.status === 'running') {
      this.tick();
    }
    this.render();
    this.emitCompanionState();
  }

  async setMode(mode) {
    const state = store.get();
    if (state.timer.mode === mode) return;
    const isActiveSession =
      state.timer.status === 'running' ||
      (state.timer.status === 'paused' &&
        (state.timer.mode === 'stopwatch'
          ? state.timer.elapsedMs > 0
          : state.timer.remainingMs < state.timer.totalMs));

    if (isActiveSession) {
      const modeNames = {
        pomodoro: 'Pomodoro',
        deep: 'Deep Focus',
        long: 'Long Session',
        custom: 'Custom Timer',
        stopwatch: 'Stopwatch',
      };
      const choice = await confirmDialog({
        title: 'Switch Focus Method?',
        description: `Your current active session will be reset if you switch to ${modeNames[mode] || 'another method'}.`,
        tone: 'standard',
        confirmLabel: 'Change method',
        cancelLabel: 'Keep focusing',
      });
      if (choice !== 'confirm') return;
    }

    store.update((s) => {
      s.timer.mode = mode;
      s.timer.phase = 'focus';
      s.timer.status = 'idle';
      s.timer.cycle = 1;
      s.timer.endTime = null;
      s.timer.startTime = null;
      s.timer.sessionId = null;
      const ms = this.getDurationMs(mode, 'focus', s.settings);
      s.timer.totalMs = ms;
      s.timer.remainingMs = ms;
      s.timer.elapsedMs = 0;
    }, 'timer');
    this.render();
    this.emitCompanionState();
  }

  toggleStartPause() {
    const t = store.get().timer;
    if (t.status === 'running') {
      this.pause();
    } else {
      this.start();
    }
  }

  start() {
    const state = store.get();
    const now = Date.now();
    const wasBreak = state.timer.phase !== 'focus';

    // Request notification permission gently on user gesture if enabled
    if (
      state.settings.notificationsEnabled &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      Notification.requestPermission().catch(() => {});
    }

    // If starting a fresh focus session after a previous mission already completed,
    // cleanly clear the completed mission banner so it doesn't attach to an old 100% mission
    if (state.mission?.status === 'completed' && !wasBreak) {
      store.update((s) => {
        s.mission.status = 'idle';
        s.mission.id = null;
      }, 'mission');
    }

    store.update((s) => {
      const t = s.timer;
      if (!t.sessionId) {
        t.sessionId = uid('sess');
      }
      if (t.mode === 'stopwatch') {
        t.startTime = now - (t.elapsedMs || 0);
      } else {
        const rem = t.status === 'paused' ? t.remainingMs : t.totalMs;
        t.remainingMs = rem;
        t.endTime = now + rem;
      }
      t.status = 'running';
    }, 'timer');

    this.render();
    this.emitCompanionState(wasBreak ? 'break' : 'return');
  }

  pause() {
    const now = Date.now();
    store.update((s) => {
      const t = s.timer;
      if (t.status !== 'running') return;
      if (t.mode === 'stopwatch') {
        t.elapsedMs = Math.max(0, now - (t.startTime || now));
        t.startTime = null;
      } else {
        t.remainingMs = Math.max(0, (t.endTime || now) - now);
        t.endTime = null;
      }
      t.status = 'paused';
    }, 'timer');

    this.render();
    this.emitCompanionState('paused');
  }

  async reset({ skipConfirm = false } = {}) {
    if (this._confirmingReset) return;

    const getElapsedMs = (tm) => {
      const now = Date.now();
      if (tm.mode === 'stopwatch') {
        return tm.status === 'running' ? Math.max(0, now - (tm.startTime || now)) : (tm.elapsedMs || 0);
      }
      const rem = tm.status === 'running' ? Math.max(0, (tm.endTime || now) - now) : (tm.remainingMs || 0);
      return Math.max(0, (tm.totalMs || 0) - rem);
    };

    const initialState = store.get();
    const initialTimer = initialState.timer;
    const isActiveFocus =
      initialTimer.phase === 'focus' &&
      (initialTimer.status === 'running' || initialTimer.status === 'paused');
    const initialElapsedMs = isActiveFocus ? getElapsedMs(initialTimer) : 0;

    if (!skipConfirm && isActiveFocus && initialElapsedMs > 0) {
      this._confirmingReset = true;
      try {
        const minsRounded = Math.round((initialElapsedMs / 60000) * 10) / 10;
        const hasMission = initialState.mission?.status === 'active';
        const missionNote = hasMission ? ' Your Focus Mission will stay active.' : '';
        const description =
          initialElapsedMs >= 60000
            ? `Resetting will return the timer to its starting duration. Your ${minsRounded}m of elapsed focus time will still be saved.${missionNote}`
            : `Resetting will return the timer to its starting duration. Sessions under 1 minute are not recorded in your history.${missionNote}`;

        const choice = await confirmDialog({
          title: 'Reset focus session?',
          description,
          tone: 'standard',
          confirmLabel: 'Reset session',
          cancelLabel: 'Keep session',
        });
        if (choice !== 'confirm') return;
      } finally {
        this._confirmingReset = false;
      }
    }

    // If stopping a focus session early after >= 1 minute of actual focus,
    // record ONLY actual elapsed focus duration (completed: false so Completed Sessions stays accurate!)
    const state = store.get();
    const t = state.timer;
    if (t.phase === 'focus' && (t.status === 'running' || t.status === 'paused') && t.sessionId) {
      const actualElapsedMs = getElapsedMs(t);
      const actualMinutes = actualElapsedMs / 60000;
      if (actualMinutes >= 1) {
        const activeTask = state.tasks.find((task) => task.id === t.activeTaskId);
        recordFocusSession({
          sessionId: t.sessionId,
          durationMinutes: actualMinutes,
          mode: t.mode,
          taskId: activeTask?.id,
          taskTitle: activeTask?.title,
          category: activeTask?.category,
          completed: false,
        });
        showToast(`Recorded ${Math.round(actualMinutes * 10) / 10}m of focus time.`);
      }
    }

    store.update((s) => {
      const tm = s.timer;
      tm.status = 'idle';
      tm.endTime = null;
      tm.startTime = null;
      tm.sessionId = null;
      const ms = this.getDurationMs(tm.mode, tm.phase, s.settings);
      tm.totalMs = ms;
      tm.remainingMs = ms;
      tm.elapsedMs = 0;
    }, 'timer');

    this.render();
    this.emitCompanionState('idle');
  }

  skipBreak() {
    const state = store.get();
    if (state.timer.phase === 'focus') return;
    store.update((s) => {
      s.timer.phase = 'focus';
      s.timer.status = 'idle';
      s.timer.endTime = null;
      s.timer.sessionId = null;
      const ms = this.getDurationMs(s.timer.mode, 'focus', s.settings);
      s.timer.totalMs = ms;
      s.timer.remainingMs = ms;
    }, 'timer');
    showToast('Break skipped. Ready for your next focus session.');
    this.render();
    this.emitCompanionState('idle');
  }

  startMissionTimer({ method, sessionMinutes, breakMinutes }) {
    store.update((s) => {
      s.timer.mode = method;
      s.timer.phase = 'focus';
      s.timer.status = 'idle';
      s.timer.cycle = 1;
      s.timer.endTime = null;
      s.timer.startTime = null;
      s.timer.sessionId = null;
      if (method === 'pomodoro') {
        s.settings.pomodoroFocus = sessionMinutes;
        s.settings.pomodoroBreak = breakMinutes;
      } else if (method === 'deep') {
        s.settings.deepFocus = sessionMinutes;
        s.settings.deepBreak = breakMinutes;
      } else if (method === 'custom') {
        s.settings.customFocus = sessionMinutes;
        s.settings.customBreak = breakMinutes;
      }
      const ms = this.getDurationMs(method, 'focus', s.settings);
      s.timer.totalMs = ms;
      s.timer.remainingMs = ms;
      s.timer.elapsedMs = 0;
    }, 'timer');
    if (this.customFocusInput) this.customFocusInput.value = sessionMinutes;
    if (this.customBreakInput) this.customBreakInput.value = breakMinutes;
    this.render();
    this.start();
    this.emitCompanionState('welcome');
  }

  finishStopwatchSession() {
    const state = store.get();
    const t = state.timer;
    if (t.mode !== 'stopwatch') return;
    const now = Date.now();
    const elapsed = t.status === 'running' ? Math.max(0, now - (t.startTime || now)) : t.elapsedMs;
    const minutes = elapsed / 60000;

    if (minutes < 1) {
      showToast('Focus for at least 1 minute before logging a stopwatch session.');
      return;
    }

    const sessionId = t.sessionId || uid('sess');
    const activeTask = state.tasks.find((task) => task.id === t.activeTaskId);
    const reward = recordFocusSession({
      sessionId,
      durationMinutes: minutes,
      mode: 'stopwatch',
      taskId: activeTask?.id,
      taskTitle: activeTask?.title,
      category: activeTask?.category,
    });

    store.update((s) => {
      s.timer.status = 'idle';
      s.timer.elapsedMs = 0;
      s.timer.startTime = null;
      s.timer.sessionId = null;
    }, 'timer');

    this.notifyCompletion('Stopwatch session logged', reward, minutes);
    this.render();
    this.onSessionComplete?.(reward);
  }

  startLoop() {
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = setInterval(() => this.tick(), 250);
  }

  tick() {
    const state = store.get();
    const t = state.timer;
    if (t.status !== 'running') return;

    const now = Date.now();
    if (t.mode === 'stopwatch') {
      t.elapsedMs = Math.max(0, now - (t.startTime || now));
      this.renderDigitsOnly();
      return;
    }

    const remaining = Math.max(0, (t.endTime || now) - now);
    t.remainingMs = remaining;
    this.renderDigitsOnly();

    if (remaining <= 0) {
      this.handleCountdownComplete();
    }
  }

  handleCountdownComplete() {
    const state = store.get();
    const t = state.timer;
    const completedPhase = t.phase;
    const completedMode = t.mode;
    const completedMinutes = t.totalMs / 60000;
    const sessionId = t.sessionId;
    const activeTask = state.tasks.find((task) => task.id === t.activeTaskId);

    let reward = null;
    if (completedPhase === 'focus' && sessionId) {
      reward = recordFocusSession({
        sessionId,
        durationMinutes: completedMinutes,
        mode: completedMode,
        taskId: activeTask?.id,
        taskTitle: activeTask?.title,
        category: activeTask?.category,
      });
    }

    // Pause Media When Timer Ends (if enabled by user) — pauses main music without resetting position or stopping ambience
    if (state.settings.pauseMediaOnTimerEnd) {
      this.onTimerEndMedia?.();
    }

    // MISSION COMPLETION FIX:
    // When the active mission reaches 100% target, STOP cleanly in idle state —
    // NEVER auto-start additional focus or break sessions for a completed mission!
    if (reward?.missionCompleted) {
      store.update((s) => {
        s.timer.phase = 'focus';
        s.timer.cycle = 1;
        s.timer.status = 'idle';
        s.timer.endTime = null;
        s.timer.sessionId = null;
        const ms = this.getDurationMs(s.timer.mode, 'focus', s.settings);
        s.timer.totalMs = ms;
        s.timer.remainingMs = ms;
      }, 'timer');

      if (state.settings.notificationsEnabled) {
        this.playSfx?.('mission-complete');
      }
      this.notifyCompletion('Mission Accomplished — Every little step matters.', reward, completedMinutes);
      this.onSessionComplete?.(reward);
      this.render();
      return;
    }

    // Determine next phase (normal non-completed mission flow)
    let nextPhase = 'focus';
    let nextCycle = t.cycle;
    if (completedPhase === 'focus') {
      if (completedMode === 'pomodoro' && t.cycle >= 4) {
        nextPhase = 'longBreak';
      } else {
        nextPhase = 'break';
      }
    } else {
      nextPhase = 'focus';
      nextCycle = completedPhase === 'longBreak' ? 1 : t.cycle + 1;
    }

    store.update((s) => {
      s.timer.phase = nextPhase;
      s.timer.cycle = nextCycle;
      s.timer.status = 'idle';
      s.timer.endTime = null;
      s.timer.sessionId = null;
      const ms = this.getDurationMs(s.timer.mode, nextPhase, s.settings);
      s.timer.totalMs = ms;
      s.timer.remainingMs = ms;
    }, 'timer');

    if (state.settings.notificationsEnabled) {
      this.playChime?.();
    }

    if (completedPhase === 'focus') {
      this.notifyCompletion('Focus Complete — Great work. Take a little rest.', reward, completedMinutes);
      this.onSessionComplete?.(reward);
    } else {
      showToast('Break Complete — Ready to focus again?', 'info', 4800);
      this.sendBrowserNotification('Noctelle', 'Break Complete — Ready to focus again?');
      this.emitCompanionState(store.get().mission?.status === 'completed' ? 'missionComplete' : 'idle');
    }

    this.render();

    if (store.get().settings.autoStartNext) {
      window.setTimeout(() => {
        if (store.get().timer.status === 'idle') this.start();
      }, 1600);
    }
  }

  notifyCompletion(title, reward, minutes) {
    const minsLabel = Math.round(minutes * 10) / 10;
    let msg = `${title} (${minsLabel}m)`;
    if (reward) {
      if (reward.missionCompleted) msg += ' · Mission Complete!';
      else if (reward.dailyGoalReached) msg += ' · Daily Focus Goal Reached!';
    }
    showToast(msg, 'reward', 4800);
    this.sendBrowserNotification('Noctelle', msg);
  }

  sendBrowserNotification(title, body) {
    if (!store.get().settings.notificationsEnabled) return;
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore browser notification restrictions
      }
    }
  }

  emitCompanionState(override = null) {
    const t = store.get().timer;
    if (override) {
      this.onPhaseChange?.(override, t);
      return;
    }
    if (t.status === 'running') {
      this.onPhaseChange?.(t.phase === 'focus' ? 'focus' : 'break', t);
    } else if (t.status === 'paused') {
      this.onPhaseChange?.('paused', t);
    } else {
      this.onPhaseChange?.(t.phase === 'focus' ? 'idle' : 'break', t);
    }
  }

  renderDigitsOnly() {
    const t = store.get().timer;
    const displayStr = t.mode === 'stopwatch' ? formatTime(t.elapsedMs) : formatTime(t.remainingMs);
    if (this.displayEl && displayStr !== this._lastDisplayStr) {
      this._lastDisplayStr = displayStr;
      this.displayEl.textContent = displayStr;
    }

    if (this.progressEl) {
      let pct = 0;
      if (t.mode === 'stopwatch') {
        pct = Math.min(100, ((t.elapsedMs % 3600000) / 3600000) * 100);
      } else if (t.totalMs > 0) {
        pct = Math.min(100, Math.max(0, ((t.totalMs - t.remainingMs) / t.totalMs) * 100));
      }
      const pctStr = `${pct.toFixed(2)}%`;
      if (pctStr !== this._lastProgressStr) {
        this._lastProgressStr = pctStr;
        this.progressEl.style.width = pctStr;
      }
    }

    const nextTitle = t.status === 'running'
      ? `${displayStr} · Noctelle`
      : 'Noctelle — Cozy Study Sanctuary';
    if (nextTitle !== this._lastDocTitle) {
      this._lastDocTitle = nextTitle;
      document.title = nextTitle;
    }
  }

  render() {
    const state = store.get();
    const t = state.timer;

    this.modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === t.mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-checked', String(active));
    });

    // Update Focus Method Selector trigger label (clean method name) & dropdown option durations
    const methodLabelEl = document.getElementById('focus-method-label');
    const methodBtnEl = document.getElementById('btn-focus-method');
    const st = state.settings;
    const labels = {
      pomodoro: 'Pomodoro',
      deep: 'Deep Focus',
      long: 'Long Session',
      custom: 'Custom',
      stopwatch: 'Stopwatch',
    };
    const tooltips = {
      pomodoro: `Pomodoro · ${st.pomodoroFocus}/${st.pomodoroBreak}m`,
      deep: `Deep Focus · ${st.deepFocus}/${st.deepBreak}m`,
      long: `Long Session · ${st.longSession}m`,
      custom: `Custom · ${st.customFocus}/${st.customBreak}m`,
      stopwatch: 'Stopwatch · Open-ended',
    };
    if (methodLabelEl) methodLabelEl.textContent = labels[t.mode] || 'Pomodoro';
    if (methodBtnEl) methodBtnEl.title = tooltips[t.mode] || 'Select focus method';

    const durMap = {
      pomodoro: `${st.pomodoroFocus}m / ${st.pomodoroBreak}m`,
      deep: `${st.deepFocus}m / ${st.deepBreak}m`,
      long: `${st.longSession}m / ${st.longBreak}m`,
      custom: `${st.customFocus}m / ${st.customBreak}m`,
    };
    document.querySelectorAll('[data-dur-mode]').forEach((el) => {
      const k = el.dataset.durMode;
      if (durMap[k]) el.textContent = durMap[k];
    });

    if (this.customBarEl) {
      this.customBarEl.classList.toggle('hidden', t.mode !== 'custom');
    }

    const isBreak = t.phase !== 'focus';
    if (this.phaseBadgeEl) {
      this.phaseBadgeEl.classList.toggle('break-phase', isBreak);
    }
    if (this.phaseTextEl) {
      if (t.mode === 'stopwatch') {
        this.phaseTextEl.textContent = 'Open Stopwatch';
      } else if (t.phase === 'longBreak') {
        this.phaseTextEl.textContent = 'Long Break';
      } else if (t.phase === 'break') {
        this.phaseTextEl.textContent = 'Rest Break';
      } else {
        this.phaseTextEl.textContent = 'Focus Session';
      }
    }

    if (this.cycleTextEl) {
      if (t.mode === 'pomodoro') {
        this.cycleTextEl.textContent = `${t.cycle}/4`;
        this.cycleTextEl.classList.remove('hidden');
      } else {
        this.cycleTextEl.classList.add('hidden');
      }
    }

    if (this.primaryBtn) {
      if (t.status === 'running') {
        this.primaryBtn.textContent = 'Pause';
      } else if (t.status === 'paused') {
        this.primaryBtn.textContent = 'Resume';
      } else {
        this.primaryBtn.textContent = isBreak ? 'Start Break' : 'Start Focus';
      }
    }

    if (this.skipBtn) {
      this.skipBtn.classList.toggle('hidden', !isBreak);
    }

    if (this.stopwatchFinishBtn) {
      this.stopwatchFinishBtn.classList.toggle('hidden', t.mode !== 'stopwatch' || t.elapsedMs < 1000);
    }

    this.renderDigitsOnly();
  }
}
