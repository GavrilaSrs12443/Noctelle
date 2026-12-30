/* ==========================================================================
   Noctelle V3 — Scene-First Sanctuary Controller, Drawer Router,
   Room Customization, Draggable Timer Widget & Persistent Settings
   ========================================================================== */

import { store, uid } from './store.js';
import { AtmosphereEngine, SCENES } from './atmosphere.js';
import {
  SanctuaryRoomEngine,
  LAMP_COLORS,
  LIGHTING_PRESETS,
  CAMERA_VIEWS,
  COMPANION_SPOTS,
} from './room.js';
import { TimerController } from './timer.js';
import { TasksController } from './tasks.js';
import { CompanionEngine } from './companion.js';
import { CollectionController, COMPANIONS } from './rewards.js';
import { AudioEngine } from './audio.js';
import { StatsController } from './stats.js';
import { getItemSVG } from './illustrations.js';
import {
  initPopoverDismissal,
  initOfflineIndicator,
  openPopover,
  closeAllPopovers,
  showToast,
  escapeHTML,
} from './ui.js';

const systemDarkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function resolveTheme(mode) {
  if (mode === 'system') return systemDarkMedia.matches ? 'dark' : 'light';
  return mode === 'light' ? 'light' : 'dark';
}

const DRAWER_META = {
  room: { title: 'Room & Atmosphere', sub: 'Customize window sky, lamp glow, lighting & resting spot', wide: false },
  tasks: { title: 'Focus Tasks', sub: 'Pin a task to your timer and track completed sessions', wide: false },
  companion: { title: 'Companion Sanctuary', sub: 'Interact on breaks, rename, or switch companions', wide: false },
  collection: { title: 'Stardust Collection', sub: 'Unlock companions, beds, toys, accessories & room decor', wide: true },
  statistics: { title: 'Statistics & Milestones', sub: 'Actual recorded focus history — calm progress, zero guilt', wide: true },
  settings: { title: 'Settings & Backup', sub: 'Timer intervals, performance, theme & local JSON backup', wide: false },
};

class NoctelleApp {
  constructor() {
    this.activeView = 'focus';
    this.atmosphere = new AtmosphereEngine(document.getElementById('atmosphere-canvas'));
    this.room = new SanctuaryRoomEngine();
    this.audio = new AudioEngine();
    this.collection = new CollectionController();
    this.stats = new StatsController();

    this.companion = new CompanionEngine({
      onNavigateToCollection: () => this.switchView('collection'),
      playSfx: (id) => this.audio.playSfx(id),
    });

    this.tasks = new TasksController({
      onSwitchToTasks: () => this.switchView('tasks'),
    });

    this.timer = new TimerController({
      onPhaseChange: (stateName) => this.companion.setTimerState(stateName),
      onSessionComplete: (reward) => {
        this.companion.setTimerState(reward?.missionCompleted ? 'missionComplete' : 'complete');
        this.showCompletionCelebration(reward);
      },
      playChime: () => this.audio.playSfx('session-complete'),
      playSfx: (id) => this.audio.playSfx(id),
    });

    initPopoverDismissal();
    initOfflineIndicator();
    this.bindCelebrationOverlay();
    this.bindNavigation();
    this.bindTimerWidget();
    this.bindMissionUI();
    this.bindRoomCustomization();
    this.bindThemeToggle();
    this.bindSettings();
    this.bindShortcuts();
    this.applyAppearance();
    this.renderRoomCustomization();
    this.renderMissionUI();

    systemDarkMedia.addEventListener('change', () => {
      if (store.get().theme === 'system') this.applyAppearance();
    });

    store.subscribe((_, topic) => {
      if (['appearance', 'room', 'settings', 'mission', 'rewards', 'companion', 'import', 'reset'].includes(topic)) {
        this.applyAppearance();
        this.renderRoomCustomization();
        this.renderMissionUI();
        this.syncSettingsInputs();
      }
    });
  }

  /* ==================== Integrated Drawer Navigation ==================== */
  switchView(viewName) {
    const drawer = document.getElementById('workspace-drawer');
    const titleEl = document.getElementById('drawer-title');
    const subEl = document.getElementById('drawer-subtitle');

    // Clicking the already-open panel toggles back to full unobstructed Focus sanctuary
    if (viewName !== 'focus' && this.activeView === viewName && !drawer?.classList.contains('hidden')) {
      viewName = 'focus';
    }

    this.activeView = viewName;

    if (viewName === 'focus') {
      drawer?.classList.add('hidden');
      document.querySelectorAll('.view-section').forEach((sec) => sec.classList.remove('active'));
    } else {
      const meta = DRAWER_META[viewName] || { title: viewName, sub: '', wide: false };
      if (titleEl) titleEl.textContent = meta.title;
      if (subEl) subEl.textContent = meta.sub;
      drawer?.classList.toggle('wide-drawer', Boolean(meta.wide));
      drawer?.classList.remove('hidden');

      document.querySelectorAll('.view-section').forEach((sec) => {
        sec.classList.toggle('active', sec.id === `view-${viewName}`);
      });

      if (viewName === 'statistics') {
        requestAnimationFrame(() => this.stats.render());
      }
    }

    document.querySelectorAll('[data-view]').forEach((btn) => {
      if (btn.dataset.view === viewName) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  bindNavigation() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => this.switchView(btn.dataset.view));
    });

    document.getElementById('btn-close-drawer')?.addEventListener('click', () => {
      this.switchView('focus');
    });

    document.getElementById('stardust-pill-btn')?.addEventListener('click', () => {
      this.switchView('collection');
    });

    document.getElementById('btn-open-mixer')?.addEventListener('click', () => openPopover('popover-mixer'));
    document.getElementById('btn-open-music')?.addEventListener('click', () => openPopover('popover-music'));

    document.getElementById('btn-distraction-free')?.addEventListener('click', () => {
      this.toggleDistractionFree();
    });

    document.getElementById('btn-browser-fullscreen')?.addEventListener('click', () => {
      this.toggleBrowserFullscreen();
    });

    document.addEventListener('fullscreenchange', () => {
      const isFs = Boolean(document.fullscreenElement);
      document.getElementById('btn-browser-fullscreen')?.setAttribute('aria-pressed', String(isFs));
    });

    // Mobile "More" menu sheet -> Collection / Statistics / Settings
    document.getElementById('btn-mobile-more')?.addEventListener('click', () => {
      openPopover('popover-more');
    });
    document.querySelectorAll('[data-more-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeAllPopovers();
        this.switchView(btn.dataset.moreView);
      });
    });
  }

  toggleDistractionFree() {
    const active = document.body.classList.toggle('distraction-free');
    const btn = document.getElementById('btn-distraction-free');
    btn?.setAttribute('aria-pressed', String(active));
    if (active) {
      this.switchView('focus');
      showToast('Distraction-Free Mode on (press D to restore menus)');
    }
  }

  toggleBrowserFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  /* ==================== Focus Method Selector & Draggable Timer Widget ==================== */
  bindTimerWidget() {
    const widget = document.getElementById('timer-widget');
    const methodBtn = document.getElementById('btn-focus-method');
    const expandedPanel = document.getElementById('timer-expanded-panel');
    const handle = document.getElementById('timer-drag-handle');

    const applyWidgetSize = () => {
      const isExpanded = store.get().timerWidget?.size === 'expanded';
      widget?.classList.toggle('expanded', isExpanded);
      expandedPanel?.classList.toggle('hidden', !isExpanded);
      methodBtn?.setAttribute('aria-expanded', String(isExpanded));
    };

    applyWidgetSize();
    methodBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.update((s) => {
        s.timerWidget.size = s.timerWidget.size === 'expanded' ? 'compact' : 'expanded';
      }, 'timer');
      applyWidgetSize();
    });

    // Auto-collapse method picker after selecting a preset (keep open for Custom so user can edit minutes)
    expandedPanel?.addEventListener('click', (e) => {
      const opt = e.target.closest('.method-option');
      if (!opt || opt.dataset.mode === 'custom') return;
      store.update((s) => {
        s.timerWidget.size = 'compact';
      }, 'timer');
      applyWidgetSize();
    });

    // Safe Desktop Dragging
    if (widget && handle) {
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;

      handle.addEventListener('pointerdown', (e) => {
        if (window.innerWidth <= 860 || e.target.closest('button')) return;
        dragging = true;
        const rect = widget.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        widget.style.right = 'auto';
        widget.style.left = `${origLeft}px`;
        widget.style.top = `${origTop}px`;
        handle.setPointerCapture(e.pointerId);
      });

      handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const rect = widget.getBoundingClientRect();
        const maxLeft = Math.max(104, window.innerWidth - rect.width - 14);
        const maxTop = Math.max(66, window.innerHeight - rect.height - 82);
        const nextLeft = Math.min(maxLeft, Math.max(104, origLeft + (e.clientX - startX)));
        const nextTop = Math.min(maxTop, Math.max(66, origTop + (e.clientY - startY)));
        widget.style.left = `${nextLeft}px`;
        widget.style.top = `${nextTop}px`;
      });

      handle.addEventListener('pointerup', () => {
        dragging = false;
      });
    }
  }

  /* ==================== Mission-Based Focus Companion UI ==================== */
  bindMissionUI() {
    const form = document.getElementById('mission-setup-form');
    const methodSel = document.getElementById('mission-method-input');
    const sessInput = document.getElementById('mission-session-input');
    const brkInput = document.getElementById('mission-break-input');
    const durRow = document.getElementById('mission-durations-row');
    const compSel = document.getElementById('mission-companion-select');

    if (compSel) {
      compSel.innerHTML = COMPANIONS.map(
        (c) => `<option value="${c.id}">${c.name} (${c.gait})</option>`
      ).join('');
      compSel.value = store.get().companion.activeId || 'cat';
    }

    methodSel?.addEventListener('change', () => {
      const m = methodSel.value;
      const st = store.get().settings;
      if (durRow) durRow.classList.toggle('hidden', m === 'stopwatch');
      if (m === 'pomodoro') {
        if (sessInput) sessInput.value = st.pomodoroFocus;
        if (brkInput) brkInput.value = st.pomodoroBreak;
      } else if (m === 'deep') {
        if (sessInput) sessInput.value = st.deepFocus;
        if (brkInput) brkInput.value = st.deepBreak;
      } else if (m === 'custom') {
        if (sessInput) sessInput.value = st.customFocus;
        if (brkInput) brkInput.value = st.customBreak;
      }
    });

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('mission-name-input')?.value.trim();
      const targetMinutes = Math.max(1, Math.min(600, Number(document.getElementById('mission-target-input')?.value) || 60));
      const method = methodSel?.value || 'pomodoro';
      const sessionMinutes = Math.max(1, Math.min(180, Number(sessInput?.value) || 25));
      const breakMinutes = Math.max(1, Math.min(60, Number(brkInput?.value) || 5));
      const companionId = compSel?.value || store.get().companion.activeId || 'cat';

      if (!name) return;

      const missionId = uid('mission');
      store.update((s) => {
        s.mission = {
          id: missionId,
          name,
          targetMinutes,
          focusedMinutes: 0,
          method,
          sessionMinutes,
          breakMinutes,
          companionId,
          status: 'active',
          startedAt: Date.now(),
          completedAt: null,
          countedSessionIds: [],
        };
        // Lock companion to this mission ID
        s.companion.activeId = companionId;
      }, 'mission');

      this.timer.startMissionTimer({ method, sessionMinutes, breakMinutes });
      this.switchView('focus');
      const compName = COMPANIONS.find((c) => c.id === companionId)?.name || 'Companion';
      showToast(`Mission started: ${name} (${targetMinutes}m) with ${compName}!`, 'reward');
    });

    const handleEndMission = () => {
      const m = store.get().mission;
      if (!m || m.status !== 'active') return;
      if (!window.confirm(`End mission "${m.name}" early? Your companion will be unlocked.`)) return;
      store.update((s) => {
        s.mission.status = 'idle';
        s.mission.id = null;
      }, 'mission');
      this.timer.reset();
      showToast('Mission ended. You can now choose a new companion or mission.');
    };

    document.getElementById('btn-widget-end-mission')?.addEventListener('click', handleEndMission);
    document.getElementById('btn-drawer-end-mission')?.addEventListener('click', handleEndMission);

    document.getElementById('btn-drawer-new-mission')?.addEventListener('click', () => {
      store.update((s) => {
        s.mission.status = 'idle';
        s.mission.id = null;
      }, 'mission');
      this.companion.setTimerState('idle');
    });
  }

  renderMissionUI() {
    const s = store.get();
    const m = s.mission || { status: 'idle' };
    const isActive = m.status === 'active';
    const isCompleted = m.status === 'completed';
    const pct = m.targetMinutes > 0 ? Math.min(100, Math.round(((m.focusedMinutes || 0) / m.targetMinutes) * 100)) : 0;
    const compName = COMPANIONS.find((c) => c.id === m.companionId)?.name || 'Companion';

    // Widget strip
    document.getElementById('btn-open-mission-setup')?.classList.toggle('hidden', isActive || isCompleted);
    document.getElementById('widget-mission-active')?.classList.toggle('hidden', !(isActive || isCompleted));
    const wName = document.getElementById('widget-mission-name');
    const wPct = document.getElementById('widget-mission-pct');
    const wFill = document.getElementById('widget-mission-fill');
    const wMins = document.getElementById('widget-mission-mins');
    const wEnd = document.getElementById('btn-widget-end-mission');
    if (wName) wName.textContent = isCompleted ? `✦ ${m.name}` : m.name;
    if (wPct) wPct.textContent = isCompleted ? '100%' : `${pct}%`;
    if (wFill) wFill.style.width = `${isCompleted ? 100 : pct}%`;
    if (wMins) wMins.textContent = `${m.focusedMinutes || 0} / ${m.targetMinutes || 0} min focus`;
    if (wEnd) wEnd.classList.toggle('hidden', !isActive);

    // Drawer mission card
    const badge = document.getElementById('mission-status-badge');
    const drawerActive = document.getElementById('drawer-mission-active');
    const setupForm = document.getElementById('mission-setup-form');
    const dTitle = document.getElementById('drawer-mission-title');
    const dPct = document.getElementById('drawer-mission-pct');
    const dFill = document.getElementById('drawer-mission-fill');
    const dMins = document.getElementById('drawer-mission-mins');
    const dComp = document.getElementById('drawer-mission-companion');
    const dEnd = document.getElementById('btn-drawer-end-mission');
    const dNew = document.getElementById('btn-drawer-new-mission');

    if (badge) badge.textContent = isActive ? 'Active Mission' : isCompleted ? 'Mission Complete!' : 'Setup Mission';
    drawerActive?.classList.toggle('hidden', !(isActive || isCompleted));
    setupForm?.classList.toggle('hidden', isActive || isCompleted);
    if (dTitle) dTitle.textContent = m.name || 'Focus Mission';
    if (dPct) dPct.textContent = `${isCompleted ? 100 : pct}%`;
    if (dFill) dFill.style.width = `${isCompleted ? 100 : pct}%`;
    if (dMins) dMins.textContent = `${m.focusedMinutes || 0} / ${m.targetMinutes || 0} min focus`;
    if (dComp) dComp.textContent = `With ${compName}`;
    dEnd?.classList.toggle('hidden', !isActive);
    dNew?.classList.toggle('hidden', !isCompleted);

    // Completed missions history
    const histEl = document.getElementById('mission-history-list');
    if (histEl) {
      const hist = s.missionHistory || [];
      histEl.innerHTML = hist.length
        ? hist
            .slice(0, 10)
            .map((h) => {
              const cn = COMPANIONS.find((c) => c.id === h.companionId)?.name || h.companionId;
              return `
                <div class="history-row" style="padding:8px 10px;">
                  <div>
                    <div style="font-weight:600; font-size:12.5px;">✦ ${escapeHTML(h.name)}</div>
                    <div class="setting-desc">${h.focusedMinutes} / ${h.targetMinutes}m · With ${escapeHTML(cn)}</div>
                  </div>
                  <span class="setting-desc tabular-nums">${escapeHTML(h.date || '')}</span>
                </div>`;
            })
            .join('')
        : `<div class="empty-state">Complete a focus mission to record it here.</div>`;
    }
  }

  /* ==================== Room & Atmosphere Customization ==================== */
  bindRoomCustomization() {
    document.getElementById('scene-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-scene-id]');
      if (!btn) return;
      const id = btn.dataset.sceneId;
      store.update((s) => {
        s.scene = id;
      }, 'appearance');
      const sc = SCENES.find((x) => x.id === id);
      showToast(`Window Atmosphere: ${sc?.name || id}`);
    });

    document.getElementById('room-lamp-swatches')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lamp-id]');
      if (!btn) return;
      store.update((s) => {
        s.room.lampColor = btn.dataset.lampId;
      }, 'room');
    });

    document.getElementById('room-lighting-swatches')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lighting-id]');
      if (!btn) return;
      store.update((s) => {
        s.room.lightingPreset = btn.dataset.lightingId;
      }, 'room');
    });

    document.getElementById('room-camera-swatches')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-camera-id]');
      if (!btn) return;
      store.update((s) => {
        s.room.cameraView = btn.dataset.cameraId;
      }, 'room');
    });

    document.getElementById('room-spot-swatches')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-spot-id]');
      if (!btn) return;
      store.update((s) => {
        s.room.companionSpot = btn.dataset.spotId;
      }, 'room');
    });
  }

  renderRoomCustomization() {
    const s = store.get();
    const room = s.room || { lampColor: 'amber', lightingPreset: 'cozy', cameraView: 'wide', companionSpot: 'rug' };

    const sceneGrid = document.getElementById('scene-grid');
    if (sceneGrid) {
      sceneGrid.innerHTML = SCENES.map(
        (sc) => `
        <button class="scene-option ${sc.id === s.scene ? 'active' : ''}" data-scene-id="${sc.id}" style="background:${sc.preview};">
          <span class="scene-option-name">${sc.name}</span>
          <span class="scene-option-desc">${sc.desc}</span>
        </button>`
      ).join('');
    }

    const lampEl = document.getElementById('room-lamp-swatches');
    if (lampEl) {
      lampEl.innerHTML = LAMP_COLORS.map(
        (l) => `
        <button class="swatch-btn ${l.id === room.lampColor ? 'active' : ''}" data-lamp-id="${l.id}">
          <span class="swatch-dot" style="background:${l.hex}; color:${l.hex};"></span>
          <span>${l.name}</span>
        </button>`
      ).join('');
    }

    const lightEl = document.getElementById('room-lighting-swatches');
    if (lightEl) {
      lightEl.innerHTML = LIGHTING_PRESETS.map(
        (p) => `
        <button class="swatch-btn ${p.id === room.lightingPreset ? 'active' : ''}" data-lighting-id="${p.id}" title="${p.desc}">
          <span>${p.name}</span>
        </button>`
      ).join('');
    }

    const camEl = document.getElementById('room-camera-swatches');
    if (camEl) {
      camEl.innerHTML = CAMERA_VIEWS.map(
        (c) => `
        <button class="swatch-btn ${c.id === room.cameraView ? 'active' : ''}" data-camera-id="${c.id}">
          <span>${c.name}</span>
        </button>`
      ).join('');
    }

    const spotEl = document.getElementById('room-spot-swatches');
    if (spotEl) {
      spotEl.innerHTML = COMPANION_SPOTS.map(
        (sp) => `
        <button class="swatch-btn ${sp.id === room.companionSpot ? 'active' : ''}" data-spot-id="${sp.id}">
          <span>${sp.name}</span>
        </button>`
      ).join('');
    }
  }

  /* ==================== Theme & Appearance ==================== */
  bindThemeToggle() {
    document.getElementById('btn-cycle-theme')?.addEventListener('click', () => {
      const order = ['dark', 'light', 'system'];
      const cur = store.get().theme;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      store.update((s) => {
        s.theme = next;
        if (next === 'light' && s.scene === 'aurora') s.scene = 'dawn';
        if (next === 'dark' && s.scene === 'dawn') s.scene = 'aurora';
      }, 'appearance');
      showToast(`Theme: ${next === 'light' ? 'Light (Lavender Dawn)' : next === 'system' ? 'System' : 'Dark (Midnight)'}`);
    });
  }

  applyAppearance() {
    const s = store.get();
    const resolved = resolveTheme(s.theme);
    document.documentElement.setAttribute('data-theme', resolved);
    document.body.classList.toggle('reduced-motion', Boolean(s.reducedMotion));
    document.body.classList.toggle('performance-mode', Boolean(s.performanceMode));

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', resolved === 'light' ? '#E8E0F6' : '#070A16');

    this.atmosphere.configure({
      scene: s.scene,
      theme: resolved,
      reducedMotion: s.reducedMotion,
      performanceMode: s.performanceMode,
    });
    this.room.sync();

    if (this.activeView === 'statistics') {
      this.stats.renderCharts();
    }
  }

  /* ==================== Session Completion Celebration ==================== */
  bindCelebrationOverlay() {
    const overlay = document.getElementById('session-complete-overlay');
    const dismiss = () => overlay?.classList.add('hidden');
    document.getElementById('btn-celebration-dismiss')?.addEventListener('click', dismiss);
    document.getElementById('btn-celebration-break')?.addEventListener('click', () => {
      dismiss();
      if (store.get().mission?.status === 'completed') {
        // Free-roam & Play mode: do NOT start another focus/break timer!
        this.companion.setTimerState('missionComplete');
        return;
      }
      if (store.get().timer.status === 'idle') {
        this.timer.start();
      }
    });
    overlay?.addEventListener('click', (e) => {
      if (e.target === overlay) dismiss();
    });
  }

  showCompletionCelebration(reward) {
    const overlay = document.getElementById('session-complete-overlay');
    if (!overlay) return;
    const state = store.get();
    const m = state.mission;
    const artEl = document.getElementById('celebration-art');
    const titleEl = document.getElementById('celebration-title');
    const subEl = document.getElementById('celebration-sub');
    const dustEl = document.getElementById('celebration-stardust');
    const xpEl = document.getElementById('celebration-xp');
    const msEl = document.getElementById('celebration-milestone');

    if (artEl) artEl.innerHTML = getItemSVG(state.companion.activeId || 'cat');
    const totalDust = (reward?.stardustEarned || 0) + (reward?.dailyBonus || 0);
    const mins = reward?.durationMinutes ? `${Math.round(reward.durationMinutes * 10) / 10} min` : 'Focus';

    if (titleEl) titleEl.textContent = reward?.missionCompleted ? 'Mission Complete!' : 'Session Complete';
    if (subEl) {
      subEl.textContent = reward?.missionCompleted
        ? `"${m.name}" finished (${m.focusedMinutes}/${m.targetMinutes}m)! Free-roam playground mode is now active.`
        : `${mins} completed with ${state.companion.name}. Time to rest and play together.`;
    }
    if (dustEl) dustEl.textContent = `+${totalDust} ✦`;
    if (xpEl) {
      const pct = m?.targetMinutes > 0 && m.status !== 'idle'
        ? Math.min(100, Math.round(((m.focusedMinutes || 0) / m.targetMinutes) * 100))
        : 0;
      xpEl.textContent = m?.status !== 'idle' ? `${pct}%` : '—';
    }

    if (msEl) {
      const unlocked = reward?.newMilestones || [];
      if (reward?.missionCompleted) {
        msEl.textContent = `✦ Mission Accomplished: ${m.name} — Companion unlocked & free-roaming!`;
        msEl.classList.remove('hidden');
      } else if (unlocked.length > 0) {
        msEl.textContent = `✦ Milestone Unlocked: ${unlocked.map((x) => x.title).join(', ')}`;
        msEl.classList.remove('hidden');
      } else if (reward?.dailyBonus > 0) {
        msEl.textContent = `✦ Daily Focus Goal Reached! (+${reward.dailyBonus} bonus Stardust)`;
        msEl.classList.remove('hidden');
      } else {
        msEl.classList.add('hidden');
      }
    }

    const primaryBtn = document.getElementById('btn-celebration-break');
    if (primaryBtn) {
      primaryBtn.textContent = reward?.missionCompleted ? 'Free-Roam & Play' : 'Start Break';
    }
    overlay.classList.remove('hidden');
  }

  /* ==================== Settings & Backup ==================== */
  bindSettings() {
    this.syncSettingsInputs();

    const bindNum = (id, key, min, max) => {
      const el = document.getElementById(id);
      el?.addEventListener('change', () => {
        const val = Math.min(max, Math.max(min, Number(el.value) || min));
        el.value = val;
        store.update((s) => {
          s.settings[key] = val;
        }, 'settings');
      });
    };

    bindNum('set-pomo-focus', 'pomodoroFocus', 1, 120);
    bindNum('set-pomo-break', 'pomodoroBreak', 1, 45);
    bindNum('set-long-break', 'longBreak', 5, 60);
    bindNum('set-deep-focus', 'deepFocus', 10, 180);
    bindNum('set-deep-break', 'deepBreak', 1, 45);
    bindNum('set-daily-goal', 'dailyGoalMinutes', 15, 480);

    const bindToggle = (id, getter, setter, topic = 'settings') => {
      const btn = document.getElementById(id);
      btn?.addEventListener('click', () => {
        store.update((s) => setter(s, !getter(s)), topic);
        this.syncSettingsInputs();
      });
    };

    bindToggle('toggle-autostart', (s) => s.settings.autoStartNext, (s, v) => (s.settings.autoStartNext = v));
    bindToggle('toggle-notifications', (s) => s.settings.notificationsEnabled, (s, v) => (s.settings.notificationsEnabled = v));
    bindToggle('toggle-reduced-motion', (s) => s.reducedMotion, (s, v) => (s.reducedMotion = v), 'appearance');
    bindToggle('toggle-performance', (s) => s.performanceMode, (s, v) => (s.performanceMode = v), 'appearance');

    const themeSelect = document.getElementById('set-theme-mode');
    themeSelect?.addEventListener('change', () => {
      store.update((s) => {
        s.theme = themeSelect.value;
      }, 'appearance');
    });

    document.getElementById('btn-export-json')?.addEventListener('click', () => {
      const blob = new Blob([store.exportJSON()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `noctelle-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup exported as JSON.');
    });

    const importInput = document.getElementById('import-file-input');
    document.getElementById('btn-import-json')?.addEventListener('click', () => importInput?.click());
    importInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        store.importJSON(text);
        this.timer.hydrate();
        this.audio.renderAll();
        this.renderRoomCustomization();
        showToast('Backup restored successfully!', 'reward');
      } catch (err) {
        showToast(err.message || 'Invalid backup file.', 'error');
      } finally {
        importInput.value = '';
      }
    });

    document.getElementById('btn-reset-data')?.addEventListener('click', () => {
      if (!window.confirm('Reset all local Noctelle data (tasks, history, Stardust, companion)?')) return;
      store.resetAll();
      this.timer.hydrate();
      this.audio.clearAllAmbience();
      this.audio.renderAll();
      this.renderRoomCustomization();
      showToast('All local data reset to defaults.');
    });
  }

  syncSettingsInputs() {
    const s = store.get();
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v;
    };
    setVal('set-pomo-focus', s.settings.pomodoroFocus);
    setVal('set-pomo-break', s.settings.pomodoroBreak);
    setVal('set-long-break', s.settings.longBreak);
    setVal('set-deep-focus', s.settings.deepFocus);
    setVal('set-deep-break', s.settings.deepBreak);
    setVal('set-daily-goal', s.settings.dailyGoalMinutes);
    setVal('set-theme-mode', s.theme);

    const setToggle = (id, checked) => {
      document.getElementById(id)?.setAttribute('aria-checked', String(Boolean(checked)));
    };
    setToggle('toggle-autostart', s.settings.autoStartNext);
    setToggle('toggle-notifications', s.settings.notificationsEnabled);
    setToggle('toggle-reduced-motion', s.reducedMotion);
    setToggle('toggle-performance', s.performanceMode);
  }

  bindShortcuts() {
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && this.activeView === 'focus') {
        e.preventDefault();
        this.timer.toggleStartPause();
      } else if (e.key === 'd' || e.key === 'D') {
        this.toggleDistractionFree();
      } else if (e.key === 'f' || e.key === 'F') {
        this.toggleBrowserFullscreen();
      } else if (e.key === 'Escape' && this.activeView !== 'focus') {
        this.switchView('focus');
      }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__noctelle = new NoctelleApp();
});
