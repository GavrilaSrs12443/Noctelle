/* ==========================================================================
   Noctelle V3 — Scene-First Sanctuary Controller, Drawer Router,
   Room Customization, Draggable Timer Widget & Persistent Settings
   ========================================================================== */

import { store, uid } from './store.js';
import { APP_META } from './version.js';
import { AtmosphereEngine } from './atmosphere.js';
import { SanctuaryRoomEngine } from './room.js';
import { TimerController } from './timer.js';
import { TasksController } from './tasks.js';
import { CompanionEngine } from './companion.js';
import { COMPANIONS, getCompanionById } from './rewards.js';
import { JourneyController, computeBondInfo, formatDurationHuman } from './journey.js';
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
  confirmDialog,
  getActivePopover,
  hasBlockingModalOpen,
  trapFocusInContainer,
} from './ui.js';

function resolveTheme(mode) {
  return mode === 'light' ? 'light' : 'dark';
}

const DRAWER_META = {
  room: { title: 'Room Library', sub: '11 free sanctuaries — click to preview, Apply to save', wide: true },
  tasks: { title: 'Focus Tasks', sub: 'Pin a task to your timer and track completed sessions', wide: false },
  companion: { title: 'Companion Sanctuary', sub: 'Interact, rename, or choose your companion', wide: false },
  journey: { title: 'My Journey', sub: 'Every little step matters.', wide: true },
  statistics: { title: 'Statistics & Milestones', sub: 'Actual recorded focus history — calm progress, zero guilt', wide: true },
  settings: { title: 'Settings & Backup', sub: 'Timer intervals, performance, theme & local JSON backup', wide: false },
};

class NoctelleApp {
  constructor() {
    this.activeView = 'focus';
    this.atmosphere = new AtmosphereEngine(document.getElementById('atmosphere-canvas'));
    this.audio = new AudioEngine();
    this.journey = new JourneyController();
    this.stats = new StatsController();

    this.companion = new CompanionEngine({
      onNavigateToCollection: () => this.switchView('journey'),
      playSfx: (id) => this.audio.playSfx(id),
    });

    this.room = new SanctuaryRoomEngine({
      onSceneChange: (roomMeta, sceneData) => {
        const s = store.get();
        this.atmosphere.configure({
          roomId: roomMeta.id,
          reducedMotion: s.reducedMotion,
          performanceMode: s.performanceMode,
        });
        this.companion.setRoomScene(sceneData);
      },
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
      onTimerEndMedia: () => this.audio.pauseActiveMedia(),
      playChime: () => this.audio.playSfx('session-complete'),
      playSfx: (id) => this.audio.playSfx(id),
    });

    initPopoverDismissal();
    initOfflineIndicator();
    this.bindCelebrationOverlay();
    this.bindNavigation();
    this.bindTimerWidget();
    this.bindMissionUI();
    this.bindThemeToggle();
    this.bindSettings();
    this.bindSanctuaryPresets();
    this.bindOnboarding();
    this.bindShortcuts();
    this.applyAppearance();
    this.renderMissionUI();
    this.renderSanctuaryPresets();
    this.renderAboutNoctelle();
    this.dismissOpeningSplash();

    if (store.loadError) {
      showToast('Saved data could not be read. A recovery copy was kept before loading defaults.', 'error', 6000);
    }
    window.addEventListener('noctelle:storage-error', () => {
      showToast('Could not save changes to browser storage (storage may be full or restricted).', 'error', 5200);
    });

    store.subscribe((_, topic) => {
      if (['appearance', 'room', 'settings', 'mission', 'rewards', 'companion', 'import', 'reset', 'sync', 'presets'].includes(topic)) {
        this.applyAppearance();
        this.renderMissionUI();
        this.renderSanctuaryPresets();
        this.syncSettingsInputs();
        if (topic === 'sync') {
          this.timer.hydrate();
          this.applyTimerWidgetPosition?.();
        }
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

    // Revert any unapplied room preview when leaving the Room Library drawer
    if (this.activeView === 'room' && viewName !== 'room') {
      this.room.cancelPreview();
    }

    const wasInFocus = this.activeView === 'focus';
    const focusInsideDrawer = Boolean(drawer && drawer.contains(document.activeElement));

    if (wasInFocus && viewName !== 'focus') {
      this._drawerTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }

    this.activeView = viewName;

    if (viewName === 'focus') {
      drawer?.classList.add('hidden');
      document.querySelectorAll('.view-section').forEach((sec) => sec.classList.remove('active'));
      if (focusInsideDrawer && this._drawerTrigger && this._drawerTrigger.isConnected) {
        try { this._drawerTrigger.focus(); } catch {}
      }
      this._drawerTrigger = null;
    } else {
      const meta = DRAWER_META[viewName] || { title: viewName, sub: '', wide: false };
      if (titleEl) titleEl.textContent = meta.title;
      if (subEl) subEl.textContent = meta.sub;
      drawer?.classList.toggle('wide-drawer', Boolean(meta.wide));
      drawer?.classList.remove('hidden');

      document.querySelectorAll('.view-section').forEach((sec) => {
        sec.classList.toggle('active', sec.id === `view-${viewName}`);
      });

      if (viewName === 'journey') {
        this.journey.syncToActiveCompanion();
      }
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

  setCompanionTab(tabName = 'overview') {
    const valid = ['overview', 'roster', 'mission'].includes(tabName) ? tabName : 'overview';
    document.querySelectorAll('[data-comp-tab]').forEach((btn) => {
      const active = btn.dataset.compTab === valid;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    ['overview', 'roster', 'mission'].forEach((id) => {
      document.getElementById(`companion-panel-${id}`)?.classList.toggle('hidden', id !== valid);
    });
  }

  bindNavigation() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetView = btn.dataset.view;
        this.switchView(targetView);
        if (targetView === 'companion') {
          this.setCompanionTab(btn.id === 'btn-open-mission-setup' ? 'mission' : 'overview');
        }
      });
    });

    document.querySelectorAll('[data-comp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.setCompanionTab(btn.dataset.compTab));
    });

    document.getElementById('btn-close-drawer')?.addEventListener('click', () => {
      this.switchView('focus');
    });

    document.getElementById('btn-open-mixer')?.addEventListener('click', () => openPopover('popover-mixer'));
    document.getElementById('btn-open-music')?.addEventListener('click', () => openPopover('popover-music'));
    document.getElementById('btn-open-audio-settings')?.addEventListener('click', () => openPopover('popover-audio-settings'));

    document.getElementById('btn-distraction-free')?.addEventListener('click', () => {
      this.toggleDistractionFree();
    });

    document.getElementById('btn-browser-fullscreen')?.addEventListener('click', () => {
      this.toggleBrowserFullscreen();
    });

    document.addEventListener('fullscreenchange', () => {
      const isFs = Boolean(document.fullscreenElement);
      document.getElementById('btn-browser-fullscreen')?.setAttribute('aria-pressed', String(isFs));
      requestAnimationFrame(() => this.applyTimerWidgetPosition?.());
    });

    // Mobile "More" menu sheet -> Collection / Statistics / Settings
    document.getElementById('btn-mobile-more')?.addEventListener('click', () => {
      openPopover('popover-more');
    });
    document.querySelectorAll('[data-more-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeAllPopovers({ restoreFocus: false });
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
    requestAnimationFrame(() => this.applyTimerWidgetPosition?.());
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

    const scrim = document.getElementById('method-popover-scrim');
    const closeSheetBtn = document.getElementById('btn-close-method-sheet');

    const isSheetViewport = () => window.innerWidth <= 639 || window.innerHeight <= 500;

    const positionMethodPopover = () => {
      if (!expandedPanel || !widget) return;
      if (isSheetViewport()) {
        // Smartphone portrait & short landscape use CSS bottom sheet/modal
        expandedPanel.style.top = '';
        expandedPanel.style.left = '';
        expandedPanel.style.right = '';
        expandedPanel.style.width = '';
        expandedPanel.style.maxHeight = '';
        return;
      }
      // Desktop, laptop & tablet: viewport-aware floating dropdown anchored below timer header
      const wRect = widget.getBoundingClientRect();
      const hRect = handle ? handle.getBoundingClientRect() : wRect;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const popWidth = Math.min(Math.max(256, Math.round(wRect.width - 20)), vw - 20);
      const popLeft = Math.max(10, Math.min(vw - popWidth - 10, Math.round(wRect.left + 10)));
      const popTop = Math.round(hRect.bottom + 8);
      const availH = Math.max(160, vh - popTop - 74);

      expandedPanel.style.left = `${popLeft}px`;
      expandedPanel.style.right = 'auto';
      expandedPanel.style.top = `${popTop}px`;
      expandedPanel.style.width = `${popWidth}px`;
      expandedPanel.style.maxHeight = `${Math.min(360, availH)}px`;
    };

    const applyWidgetSize = () => {
      const isExpanded = store.get().timerWidget?.size === 'expanded';
      widget?.classList.toggle('expanded', isExpanded);
      if (isExpanded) positionMethodPopover();
      if (expandedPanel) {
        expandedPanel.classList.toggle('is-open', isExpanded);
        expandedPanel.setAttribute('aria-hidden', String(!isExpanded));
        expandedPanel.inert = !isExpanded;
      }
      if (scrim) {
        scrim.classList.toggle('hidden', !(isExpanded && isSheetViewport()));
      }
      methodBtn?.setAttribute('aria-expanded', String(isExpanded));
    };

    const setExpanded = (nextExpanded) => {
      store.update((s) => {
        s.timerWidget.size = nextExpanded ? 'expanded' : 'compact';
      }, 'timer');
      applyWidgetSize();
    };

    const isDesktopDraggable = () => window.innerWidth > 860 && window.innerHeight > 500;

    const getSafeBounds = () => {
      const rect = widget ? widget.getBoundingClientRect() : { width: 282, height: 294 };
      const minLeft = document.body.classList.contains('distraction-free') ? 16 : 100;
      const maxLeft = Math.max(minLeft, window.innerWidth - rect.width - 14);
      const minTop = 66;
      const maxTop = Math.max(minTop, window.innerHeight - rect.height - 82);
      return { minLeft, maxLeft, minTop, maxTop };
    };

    const clampPos = (x, y) => {
      const { minLeft, maxLeft, minTop, maxTop } = getSafeBounds();
      return {
        x: Math.round(Math.min(maxLeft, Math.max(minLeft, x))),
        y: Math.round(Math.min(maxTop, Math.max(minTop, y))),
      };
    };

    const syncTimerPositionUI = () => {
      const tw = store.get().timerWidget || {};
      const hasCustom = Number.isFinite(tw.x) && Number.isFinite(tw.y);
      const preset = hasCustom ? (tw.preset || 'custom') : 'default';
      const sel = document.getElementById('set-timer-position');
      const resetBtn = document.getElementById('btn-reset-timer-pos');
      if (sel) {
        const customOpt = sel.querySelector('option[value="custom"]');
        if (customOpt) customOpt.hidden = preset !== 'custom';
        sel.value = preset;
      }
      if (resetBtn) {
        resetBtn.disabled = !hasCustom;
      }
    };

    const applyWidgetPosition = () => {
      if (!widget) return;
      const tw = store.get().timerWidget || {};
      if (!isDesktopDraggable() || !Number.isFinite(tw.x) || !Number.isFinite(tw.y)) {
        widget.style.left = '';
        widget.style.top = '';
        widget.style.right = '';
      } else {
        const clamped = clampPos(tw.x, tw.y);
        widget.style.right = 'auto';
        widget.style.left = `${clamped.x}px`;
        widget.style.top = `${clamped.y}px`;
      }
      syncTimerPositionUI();
      if (store.get().timerWidget?.size === 'expanded') positionMethodPopover();
    };

    this.applyTimerWidgetPosition = applyWidgetPosition;

    this.resetTimerWidgetPosition = (silent = false) => {
      const tw = store.get().timerWidget || {};
      if (!Number.isFinite(tw.x) && !Number.isFinite(tw.y)) return;
      store.update((s) => {
        s.timerWidget.x = null;
        s.timerWidget.y = null;
        s.timerWidget.preset = 'default';
      }, 'timer');
      applyWidgetPosition();
      if (!silent) showToast('Timer widget returned to default position.');
    };

    this.setTimerWidgetPreset = (preset) => {
      if (preset === 'default') {
        this.resetTimerWidgetPosition(false);
        return;
      }
      const { minLeft, maxLeft, minTop, maxTop } = getSafeBounds();
      let target = { x: maxLeft, y: minTop };
      if (preset === 'top-left') target = { x: minLeft, y: minTop };
      if (preset === 'bottom-right') target = { x: maxLeft, y: maxTop };
      store.update((s) => {
        s.timerWidget.x = Math.round(target.x);
        s.timerWidget.y = Math.round(target.y);
        s.timerWidget.preset = preset;
      }, 'timer');
      applyWidgetPosition();
      showToast('Timer widget position updated.');
    };

    applyWidgetSize();
    applyWidgetPosition();

    window.addEventListener('resize', () => {
      applyWidgetPosition();
      if (store.get().timerWidget?.size === 'expanded') applyWidgetSize();
    }, { passive: true });

    store.subscribe((_, topic) => {
      if (['import', 'reset'].includes(topic)) {
        applyWidgetPosition();
      }
    });

    methodBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const isExpanded = store.get().timerWidget?.size === 'expanded';
      setExpanded(!isExpanded);
    });

    closeSheetBtn?.addEventListener('click', () => {
      setExpanded(false);
      methodBtn?.focus();
    });

    scrim?.addEventListener('click', () => setExpanded(false));

    // Close method dropdown/sheet after applying custom timer on all viewports
    document.getElementById('btn-apply-custom')?.addEventListener('click', () => {
      setExpanded(false);
    });

    // Auto-collapse method popover after selecting a preset (keep open for Custom so user can edit minutes)
    expandedPanel?.addEventListener('click', (e) => {
      const opt = e.target.closest('.method-option');
      if (!opt || opt.dataset.mode === 'custom') return;
      setExpanded(false);
    });

    this.closeMethodSelector = ({ restoreFocus = false } = {}) => {
      if (store.get().timerWidget?.size !== 'expanded') return false;
      setExpanded(false);
      if (restoreFocus) methodBtn?.focus();
      return true;
    };

    // Close popover on outside click/tap (ignore clicks inside confirmation dialog)
    document.addEventListener('pointerdown', (e) => {
      if (store.get().timerWidget?.size !== 'expanded') return;
      if (e.target.closest('#confirm-dialog-backdrop')) return;
      if (expandedPanel?.contains(e.target) || methodBtn?.contains(e.target)) return;
      setExpanded(false);
    });

    // Safe Desktop Dragging with 3px threshold, safe clamping & persistent position on release
    if (widget && handle) {
      let dragging = false;
      let hasMoved = false;
      let activePointerId = null;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;
      let lastLeft = 0;
      let lastTop = 0;

      const finishDrag = (persist) => {
        if (!dragging) return;
        const moved = hasMoved;
        dragging = false;
        hasMoved = false;
        widget.classList.remove('is-dragging');
        if (activePointerId !== null) {
          try { handle.releasePointerCapture(activePointerId); } catch {}
          activePointerId = null;
        }
        if (persist && moved) {
          store.update((s) => {
            s.timerWidget.x = lastLeft;
            s.timerWidget.y = lastTop;
            s.timerWidget.preset = 'custom';
          }, 'timer');
          syncTimerPositionUI();
        }
      };

      handle.addEventListener('pointerdown', (e) => {
        if (!isDesktopDraggable() || e.button !== 0 || e.target.closest('button, input, select, a')) return;
        dragging = true;
        hasMoved = false;
        activePointerId = e.pointerId;
        const rect = widget.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        lastLeft = Math.round(origLeft);
        lastTop = Math.round(origTop);
        handle.setPointerCapture(e.pointerId);
      });

      handle.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!hasMoved) {
          if (Math.hypot(dx, dy) < 3) return;
          hasMoved = true;
          if (store.get().timerWidget?.size === 'expanded') setExpanded(false);
          widget.classList.add('is-dragging');
          widget.style.right = 'auto';
        }
        const next = clampPos(origLeft + dx, origTop + dy);
        lastLeft = next.x;
        lastTop = next.y;
        widget.style.left = `${next.x}px`;
        widget.style.top = `${next.y}px`;
      });

      handle.addEventListener('pointerup', () => finishDrag(true));
      handle.addEventListener('pointercancel', () => finishDrag(false));
      handle.addEventListener('lostpointercapture', () => finishDrag(true));

      // Double-click shortcut on drag handle to reset widget to default top-right position
      handle.addEventListener('dblclick', (e) => {
        if (!isDesktopDraggable() || e.target.closest('button, input, select, a')) return;
        this.resetTimerWidgetPosition(false);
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
        (c) => `<option value="${c.id}">${c.name} (${c.gaitLabel})</option>`
      ).join('');
      compSel.value = store.get().companion.activeId || 'lunar-cat';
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
      const companionId = compSel?.value || store.get().companion.activeId || 'lunar-cat';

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

    const handleEndMission = async () => {
      const m = store.get().mission;
      if (!m || m.status !== 'active') return;
      const choice = await confirmDialog({
        title: 'End Focus Mission Early?',
        description: `"${m.name}" will stop here and your companion will be unlocked. Recorded focus sessions stay saved.`,
        tone: 'destructive',
        confirmLabel: 'End mission',
        cancelLabel: 'Keep mission',
      });
      if (choice !== 'confirm') return;
      if (store.get().mission?.status !== 'active') return;
      store.update((s) => {
        s.mission.status = 'idle';
        s.mission.id = null;
      }, 'mission');
      this.timer.reset({ skipConfirm: true });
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

  /* ==================== Theme & Appearance (Dark / Light Only, Independent of Room) ==================== */
  setTheme(nextTheme) {
    const resolved = resolveTheme(nextTheme);
    store.update((s) => {
      s.theme = resolved;
    }, 'appearance');
    showToast(`UI Theme: ${resolved === 'light' ? 'Light' : 'Dark'}`, 'info', 2600, { key: 'theme' });
  }

  bindThemeToggle() {
    document.getElementById('btn-cycle-theme')?.addEventListener('click', () => {
      const next = store.get().theme === 'light' ? 'dark' : 'light';
      this.setTheme(next);
    });
  }

  applyAppearance() {
    const s = store.get();
    const resolved = resolveTheme(s.theme);
    document.documentElement.setAttribute('data-theme', resolved);
    document.body.classList.toggle('reduced-motion', Boolean(s.reducedMotion));
    document.body.classList.toggle('performance-mode', Boolean(s.performanceMode));

    const themeSelect = document.getElementById('set-theme-mode');
    if (themeSelect && themeSelect.value !== resolved) {
      themeSelect.value = resolved;
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', resolved === 'light' ? '#E8E0F6' : '#070A16');

    this.atmosphere.configure({
      roomId: this.room.previewRoomId || this.room.getSavedRoomId(),
      reducedMotion: s.reducedMotion,
      performanceMode: s.performanceMode,
    });
    this.room.syncStyling();

    if (this.activeView === 'statistics') {
      this.stats.renderCharts();
    }
  }

  /* ==================== Session Completion Celebration ==================== */
  bindCelebrationOverlay() {
    const overlay = document.getElementById('session-complete-overlay');
    const dismiss = () => {
      if (!overlay || overlay.classList.contains('hidden')) return false;
      overlay.classList.add('hidden');
      const target = this._celebrationTrigger && this._celebrationTrigger.isConnected
        ? this._celebrationTrigger
        : document.getElementById('btn-timer-primary');
      this._celebrationTrigger = null;
      if (target) {
        try { target.focus(); } catch {}
      }
      return true;
    };
    this.dismissCelebrationOverlay = dismiss;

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
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !overlay || overlay.classList.contains('hidden')) return;
      trapFocusInContainer(e, overlay);
    });
  }

  showCompletionCelebration(reward) {
    const overlay = document.getElementById('session-complete-overlay');
    if (!overlay) return;
    const state = store.get();
    const m = state.mission;
    const comp = getCompanionById(reward?.companionId || state.companion.activeId);

    const artEl = document.getElementById('celebration-art');
    const titleEl = document.getElementById('celebration-title');
    const subEl = document.getElementById('celebration-sub');
    const timeEl = document.getElementById('celebration-time-together');
    const secValEl = document.getElementById('celebration-secondary-val');
    const secLabelEl = document.getElementById('celebration-secondary-label');
    const bondTotalEl = document.getElementById('celebration-bond-total');
    const bondNextEl = document.getElementById('celebration-bond-next');
    const bondFillEl = document.getElementById('celebration-bond-fill');
    const msEl = document.getElementById('celebration-milestone');

    if (artEl) {
      artEl.innerHTML = `<img src="./${escapeHTML(comp.preview)}" alt="${escapeHTML(comp.name)}" style="width:100%; height:100%; object-fit:contain;" />`;
    }

    const sessionMins = reward?.durationMinutes ? Math.round(reward.durationMinutes * 10) / 10 : 0;
    const minsLabel = sessionMins >= 60 ? formatDurationHuman(sessionMins) : `${sessionMins}m`;

    // Calculate cumulative Bond Level using exact Journey Bond thresholds
    const prevMins = reward?.prevCompanionMinutes ?? 0;
    const nextMins = reward?.nextCompanionMinutes ?? prevMins;
    const prevBond = computeBondInfo(prevMins);
    const nextBond = computeBondInfo(nextMins);
    const leveledUp = nextBond.level > prevBond.level;

    if (titleEl) titleEl.textContent = reward?.missionCompleted ? 'Mission Accomplished' : 'Session Complete';
    if (subEl) {
      subEl.textContent = reward?.missionCompleted
        ? `"${m.name}" finished (${m.focusedMinutes}/${m.targetMinutes}m)! Free-roam mode is now active.`
        : `${minsLabel} of focus with ${state.companion.name || comp.name}. Take a peaceful rest together.`;
    }

    // Card 1: Time Together
    if (timeEl) timeEl.textContent = `+${minsLabel}`;

    // Card 2: Mission Progress (when mission active/completed) OR Bond Level (normal focus session)
    const hasMission = Boolean(m && m.status !== 'idle' && m.targetMinutes > 0);
    if (hasMission) {
      const pct = Math.min(100, Math.round(((m.focusedMinutes || 0) / m.targetMinutes) * 100));
      if (secValEl) secValEl.textContent = `${m.status === 'completed' ? 100 : pct}%`;
      if (secLabelEl) secLabelEl.textContent = 'Mission Progress';
    } else {
      if (secValEl) secValEl.textContent = `Lv. ${nextBond.level}`;
      if (secLabelEl) secLabelEl.textContent = nextBond.status;
    }

    // Compact Bond Progress Bar
    if (bondTotalEl) bondTotalEl.textContent = `${formatDurationHuman(nextMins)} together`;
    if (bondNextEl) {
      bondNextEl.textContent = nextBond.isMax
        ? 'Highest Bond Reached'
        : `${formatDurationHuman(nextBond.remainingMinutes)} to ${nextBond.nextStatus}`;
    }
    if (bondFillEl) bondFillEl.style.width = `${nextBond.progressPct}%`;

    // Gentle Acknowledgment Banner (Bond Level Up / Mission Accomplished / Newly Unlocked Milestone / Daily Goal)
    if (msEl) {
      const unlocked = reward?.newMilestones || [];
      if (reward?.missionCompleted) {
        msEl.textContent = `✦ Mission Accomplished: ${m.name} — Companion unlocked & free-roaming!`;
        msEl.classList.remove('hidden');
        if (unlocked.length > 0) {
          showToast(`✦ Milestone Unlocked: ${unlocked.map((x) => x.title).join(', ')}`, 'reward', 5200);
        }
      } else if (leveledUp) {
        msEl.textContent = `✦ Bond Level Up! Lv. ${nextBond.level} · ${nextBond.status} with ${comp.name}`;
        msEl.classList.remove('hidden');
        if (unlocked.length > 0) {
          showToast(`✦ Milestone Unlocked: ${unlocked.map((x) => x.title).join(', ')}`, 'reward', 5200);
        }
      } else if (unlocked.length > 0) {
        msEl.textContent = `✦ Milestone Unlocked: ${unlocked.map((x) => x.title).join(', ')}`;
        msEl.classList.remove('hidden');
      } else if (reward?.dailyGoalReached) {
        msEl.textContent = '✦ Daily Focus Goal Reached! Every little step matters.';
        msEl.classList.remove('hidden');
      } else {
        msEl.classList.add('hidden');
      }
    }

    const primaryBtn = document.getElementById('btn-celebration-break');
    if (primaryBtn) {
      primaryBtn.textContent = reward?.missionCompleted ? 'Free-Roam & Play' : 'Start Break';
    }
    this._celebrationTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    overlay.classList.remove('hidden');
    requestAnimationFrame(() => primaryBtn?.focus());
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
    bindToggle('toggle-pause-media', (s) => s.settings.pauseMediaOnTimerEnd, (s, v) => (s.settings.pauseMediaOnTimerEnd = v));
    bindToggle('toggle-reduced-motion', (s) => s.reducedMotion, (s, v) => (s.reducedMotion = v), 'appearance');
    bindToggle('toggle-performance', (s) => s.performanceMode, (s, v) => (s.performanceMode = v), 'appearance');

    const themeSelect = document.getElementById('set-theme-mode');
    themeSelect?.addEventListener('change', () => {
      this.setTheme(themeSelect.value);
    });

    const timerPosSelect = document.getElementById('set-timer-position');
    timerPosSelect?.addEventListener('change', () => {
      this.setTimerWidgetPreset?.(timerPosSelect.value);
    });
    document.getElementById('btn-reset-timer-pos')?.addEventListener('click', () => {
      this.resetTimerWidgetPosition?.(false);
    });

    const exportBackupFile = ({ silent = false } = {}) => {
      const json = store.exportJSON();
      if (!json || typeof json !== 'string') {
        throw new Error('Could not generate backup data.');
      }
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = `noctelle-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
      } finally {
        URL.revokeObjectURL(url);
      }
      if (!silent) showToast('Backup download started (.json).');
      return true;
    };

    document.getElementById('btn-export-json')?.addEventListener('click', () => {
      try {
        exportBackupFile();
      } catch (err) {
        showToast(err.message || 'Could not export backup.', 'error');
      }
    });

    const importInput = document.getElementById('import-file-input');
    document.getElementById('btn-import-json')?.addEventListener('click', () => importInput?.click());
    importInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        // Validate JSON before asking to overwrite existing user data
        const parsed = JSON.parse(text);
        const data = parsed?.app === 'Noctelle' && parsed.data ? parsed.data : parsed;
        if (!data || typeof data !== 'object' || !data.settings || !data.companion) {
          throw new Error('Invalid Noctelle backup file.');
        }
        const choice = await confirmDialog({
          title: 'Replace Local Data with Backup?',
          description: 'Importing this backup will replace your current tasks, session history, My Journey progress, and settings on this browser.',
          tone: 'destructive',
          confirmLabel: 'Import backup',
          cancelLabel: 'Cancel',
        });
        if (choice !== 'confirm') return;
        store.importJSON(text);
        this.timer.hydrate();
        this.audio.renderAll();
        this.room.renderLibraryUI();
        showToast('Backup restored successfully!', 'reward');
      } catch (err) {
        showToast(err.message || 'Invalid backup file.', 'error');
      } finally {
        importInput.value = '';
      }
    });

    let isResettingData = false;
    document.getElementById('btn-reset-data')?.addEventListener('click', async () => {
      if (isResettingData) return;
      const choice = await confirmDialog({
        title: 'Reset All Local Data?',
        description: 'This permanently clears your tasks, focus history, My Journey progress, companion name, and preferences on this browser. This cannot be undone.',
        tone: 'destructive',
        extraAction: {
          label: 'Export backup & reset',
          value: 'export-and-reset',
          variant: 'primary',
        },
        confirmLabel: 'Reset without backup',
        cancelLabel: 'Cancel',
      });
      if (!choice) return;

      isResettingData = true;
      try {
        if (choice === 'export-and-reset') {
          try {
            exportBackupFile({ silent: true });
          } catch {
            showToast('Backup could not be created. Your local data was not reset.', 'error');
            return;
          }
        }
        store.resetAll();
        this.timer.hydrate();
        this.audio.clearAllAmbience();
        this.audio.renderAll();
        this.room.renderLibraryUI();
        showToast(
          choice === 'export-and-reset'
            ? 'Backup download started and local data reset.'
            : 'All local data reset to defaults.'
        );
      } finally {
        isResettingData = false;
      }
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
    setVal('set-theme-mode', s.theme === 'light' ? 'light' : 'dark');

    const setToggle = (id, checked) => {
      document.getElementById(id)?.setAttribute('aria-checked', String(Boolean(checked)));
    };
    setToggle('toggle-autostart', s.settings.autoStartNext);
    setToggle('toggle-notifications', s.settings.notificationsEnabled);
    setToggle('toggle-pause-media', s.settings.pauseMediaOnTimerEnd);
    setToggle('toggle-reduced-motion', s.reducedMotion);
    setToggle('toggle-performance', s.performanceMode);
  }

  renderAboutNoctelle() {
    const set = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    set('about-app-name', APP_META.fullName);
    set('about-app-version', APP_META.version);
    set('about-app-tagline', APP_META.tagline);
    set('about-app-desc', APP_META.description);
    set('about-app-status', `${APP_META.updateName} · ${APP_META.status}`);
    const repo = document.getElementById('about-app-repo');
    if (repo) repo.href = APP_META.repoUrl;
  }

  /* ==================== Sanctuary Presets (Room + Lighting + Companion + Audio) ==================== */
  bindSanctuaryPresets() {
    const form = document.getElementById('sanctuary-preset-form');
    const nameInput = document.getElementById('sanctuary-preset-name');
    const listEl = document.getElementById('sanctuary-presets-list');
    this._renamingPresetId = null;

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const rawName = nameInput?.value.trim();
      if (!rawName) {
        nameInput?.focus();
        return;
      }
      const s = store.get();
      const preset = {
        id: uid('preset'),
        name: rawName,
        roomId: s.room?.activeRoomId || 'aurora-sanctuary',
        variantId: s.room?.activeVariantId || null,
        lightingPreset: s.room?.lightingPreset || 'cozy',
        companionId: s.companion?.activeId || 'lunar-cat',
        currentTrackId: s.audio?.currentTrackId || 'under-the-aurora',
        ambience: { ...(s.audio?.ambience || {}) },
        masterVolume: s.audio?.masterVolume ?? 0.75,
        musicVolume: s.audio?.musicVolume ?? 0.7,
        ambienceVolume: s.audio?.ambienceVolume ?? 0.85,
      };
      store.update((st) => {
        if (!Array.isArray(st.sanctuaryPresets)) st.sanctuaryPresets = [];
        st.sanctuaryPresets.unshift(preset);
      }, 'presets');
      if (nameInput) nameInput.value = '';
      showToast(`Saved sanctuary preset: ${rawName}`);
    });

    listEl?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-preset-action]');
      if (!btn) return;
      const action = btn.dataset.presetAction;
      const id = btn.dataset.presetId;
      const presets = store.get().sanctuaryPresets || [];
      const preset = presets.find((p) => p.id === id);
      if (!preset) return;

      if (action === 'apply') {
        await this.applySanctuaryPreset(preset);
      } else if (action === 'rename') {
        this._renamingPresetId = id;
        this.renderSanctuaryPresets();
        const renameInput = listEl.querySelector(`[data-preset-rename-input="${id}"]`);
        renameInput?.focus();
        renameInput?.select();
      } else if (action === 'save-rename') {
        const renameInput = listEl.querySelector(`[data-preset-rename-input="${id}"]`);
        const nextName = renameInput?.value.trim();
        this._renamingPresetId = null;
        if (nextName && nextName !== preset.name) {
          store.update((st) => {
            const target = (st.sanctuaryPresets || []).find((p) => p.id === id);
            if (target) target.name = nextName;
          }, 'presets');
          showToast(`Renamed preset to ${nextName}.`);
        } else {
          this.renderSanctuaryPresets();
        }
      } else if (action === 'cancel-rename') {
        this._renamingPresetId = null;
        this.renderSanctuaryPresets();
      } else if (action === 'delete') {
        const choice = await confirmDialog({
          title: 'Delete Sanctuary Preset?',
          description: `"${preset.name}" will be removed. Your current room, companion, and audio settings will not change.`,
          tone: 'destructive',
          confirmLabel: 'Delete preset',
          cancelLabel: 'Cancel',
        });
        if (choice !== 'confirm') return;
        store.update((st) => {
          st.sanctuaryPresets = (st.sanctuaryPresets || []).filter((p) => p.id !== id);
        }, 'presets');
        showToast('Sanctuary preset deleted.');
      }
    });
  }

  async applySanctuaryPreset(preset) {
    const s = store.get();
    const missionActive = s.mission?.status === 'active';
    const sessionActive = s.timer?.status === 'running' || s.timer?.status === 'paused';
    const wantsCompChange = preset.companionId && preset.companionId !== s.companion?.activeId;

    let applyCompanion = wantsCompChange;
    let keptMissionComp = false;

    if (wantsCompChange && missionActive) {
      applyCompanion = false;
      keptMissionComp = true;
    } else if (wantsCompChange && sessionActive) {
      const nextCompName = getCompanionById(preset.companionId).name;
      const choice = await confirmDialog({
        title: 'Switch Companion During Active Session?',
        description: `This preset uses ${nextCompName}. Switching now will attribute the current session to ${nextCompName} when it completes.`,
        tone: 'standard',
        confirmLabel: 'Switch companion',
        cancelLabel: 'Keep current companion',
      });
      applyCompanion = choice === 'confirm';
    }

    // Validate room exists (safe fallback if an asset/ID is missing)
    const validRoom = (this.room.rooms || []).find((r) => r.id === preset.roomId);
    const targetRoomId = validRoom ? validRoom.id : 'aurora-sanctuary';
    const validVariant = validRoom?.variants?.some((v) => v.id === preset.variantId) ? preset.variantId : null;

    store.update((st) => {
      st.room.activeRoomId = targetRoomId;
      st.room.activeVariantId = validVariant;
      if (preset.lightingPreset) st.room.lightingPreset = preset.lightingPreset;
      if (applyCompanion) st.companion.activeId = preset.companionId;
      if (Number.isFinite(preset.masterVolume)) st.audio.masterVolume = preset.masterVolume;
      if (Number.isFinite(preset.musicVolume)) st.audio.musicVolume = preset.musicVolume;
      if (Number.isFinite(preset.ambienceVolume)) st.audio.ambienceVolume = preset.ambienceVolume;
      if (preset.currentTrackId && st.audio.activeSource === 'originals') {
        st.audio.currentTrackId = preset.currentTrackId;
      }
    }, 'room');

    this.room.previewRoomId = null;
    this.room.previewVariantId = null;
    await this.room.displayRoom(targetRoomId, validVariant);
    this.room.renderLibraryUI();

    if (preset.ambience) {
      this.audio.applyAmbienceMap(preset.ambience, true);
    } else {
      this.audio.renderAll();
    }

    showToast(
      keptMissionComp
        ? `Applied "${preset.name}" (kept mission-locked companion).`
        : `Applied sanctuary preset: ${preset.name}`,
      'reward'
    );
  }

  renderSanctuaryPresets() {
    const listEl = document.getElementById('sanctuary-presets-list');
    if (!listEl) return;
    const presets = store.get().sanctuaryPresets || [];
    if (!presets.length) {
      listEl.innerHTML = `<div class="empty-state" style="padding:14px 10px;">No saved sanctuary presets yet. Customize your room &amp; soundscape, then save it here.</div>`;
      return;
    }

    listEl.innerHTML = presets
      .map((p) => {
        const roomMeta = (this.room.rooms || []).find((r) => r.id === p.roomId);
        const roomName = roomMeta?.name || 'Aurora Sanctuary';
        const thumb = roomMeta?.thumbnail || 'assets/room/aurora-sanctuary/thumbnail.webp';
        const compName = getCompanionById(p.companionId).name;
        const isRenaming = this._renamingPresetId === p.id;

        if (isRenaming) {
          return `
            <div class="sanctuary-preset-card">
              <input class="input" type="text" maxlength="40" value="${escapeHTML(p.name)}" data-preset-rename-input="${escapeHTML(p.id)}" aria-label="Rename preset" style="min-height:32px; padding:4px 8px; font-size:12.5px;" />
              <div class="sanctuary-preset-actions">
                <button type="button" class="btn btn-primary btn-sm" data-preset-action="save-rename" data-preset-id="${escapeHTML(p.id)}">Save</button>
                <button type="button" class="btn btn-tertiary btn-sm" data-preset-action="cancel-rename" data-preset-id="${escapeHTML(p.id)}">Cancel</button>
              </div>
            </div>`;
        }

        return `
          <div class="sanctuary-preset-card">
            <img class="sanctuary-preset-thumb" src="./${escapeHTML(thumb)}" alt="" loading="lazy" />
            <div class="sanctuary-preset-copy">
              <div class="sanctuary-preset-name">${escapeHTML(p.name)}</div>
              <div class="sanctuary-preset-meta">${escapeHTML(roomName)} · ${escapeHTML(compName)}</div>
            </div>
            <div class="sanctuary-preset-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-preset-action="apply" data-preset-id="${escapeHTML(p.id)}">Apply</button>
              <button type="button" class="task-action-btn" data-preset-action="rename" data-preset-id="${escapeHTML(p.id)}" title="Rename preset" aria-label="Rename ${escapeHTML(p.name)}">✎</button>
              <button type="button" class="task-action-btn" data-preset-action="delete" data-preset-id="${escapeHTML(p.id)}" title="Delete preset" aria-label="Delete ${escapeHTML(p.name)}">✕</button>
            </div>
          </div>`;
      })
      .join('');
  }

  /* ==================== Optional First-Time Welcome Guide ==================== */
  bindOnboarding() {
    const dismissOnboarding = () => {
      store.update((s) => {
        s.onboardingDismissed = true;
      }, 'settings');
      closeAllPopovers({ restoreFocus: true });
    };

    document.getElementById('btn-onboarding-start')?.addEventListener('click', dismissOnboarding);
    document.getElementById('btn-onboarding-skip')?.addEventListener('click', dismissOnboarding);
    document.getElementById('btn-onboarding-close')?.addEventListener('click', dismissOnboarding);
    document.getElementById('btn-replay-onboarding')?.addEventListener('click', () => {
      openPopover('popover-onboarding');
    });

    // Mark dismissed if closed via Escape or backdrop click
    const obEl = document.getElementById('popover-onboarding');
    obEl?.addEventListener('click', (e) => {
      if (e.target === obEl) {
        store.update((s) => {
          s.onboardingDismissed = true;
        }, 'settings');
      }
    });

    // Show once for genuine first-time users (zero history, zero tasks, idle timer)
    const s = store.get();
    const isBrandNew =
      !s.onboardingDismissed &&
      (s.sessions || []).length === 0 &&
      (s.tasks || []).length === 0 &&
      s.timer?.status === 'idle';
    if (isBrandNew) {
      window.setTimeout(() => {
        if (!store.get().onboardingDismissed) {
          openPopover('popover-onboarding');
        }
      }, 420);
    }
  }

  dismissOpeningSplash() {
    const splash = document.getElementById('app-splash');
    if (!splash) return;
    const s = store.get();
    const skipAnim = Boolean(s.reducedMotion || s.performanceMode || s.timer?.status === 'running');
    if (skipAnim) {
      splash.remove();
      return;
    }
    requestAnimationFrame(() => {
      splash.classList.add('is-leaving');
      window.setTimeout(() => splash.remove(), 320);
    });
  }

  bindShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Topmost-only Escape priority chain (Confirmation Dialog handled first in capture phase)
      if (e.key === 'Escape') {
        if (this.closeMethodSelector?.({ restoreFocus: true })) {
          e.preventDefault();
          return;
        }
        if (this.dismissCelebrationOverlay?.()) {
          e.preventDefault();
          return;
        }
        const openPop = getActivePopover();
        if (openPop) {
          e.preventDefault();
          if (openPop.id === 'popover-onboarding') {
            store.update((s) => { s.onboardingDismissed = true; }, 'settings');
          }
          closeAllPopovers({ restoreFocus: true });
          return;
        }
        if (this.activeView !== 'focus') {
          e.preventDefault();
          this.switchView('focus');
        }
        return;
      }

      // Never trigger single-key shortcuts with modifier keys or while typing/in blocking modals
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (hasBlockingModalOpen() || store.get().timerWidget?.size === 'expanded') return;

      const activeEl = document.activeElement;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) return;

      if (e.code === 'Space' && this.activeView === 'focus') {
        // Let native Space activate focused buttons, links, tabs, switches, or custom controls
        const role = activeEl?.getAttribute?.('role');
        if (
          tag === 'BUTTON' ||
          tag === 'A' ||
          ['button', 'switch', 'tab', 'menuitem', 'checkbox', 'radio'].includes(role)
        ) {
          return;
        }
        e.preventDefault();
        this.timer.toggleStartPause();
      } else if (e.key === 'd' || e.key === 'D') {
        this.toggleDistractionFree();
      } else if (e.key === 'f' || e.key === 'F') {
        this.toggleBrowserFullscreen();
      }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__noctelle = new NoctelleApp();
});
