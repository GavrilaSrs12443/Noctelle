/* ==========================================================================
   Noctelle — My Journey, Companion Bond & Memory System
   - Single source of truth: reads actual recorded sessions & tasks from store
   - Individual journey per companion (all 8 official species)
   - Never attributes legacy sessions without companionId to any companion
   - Centralized Bond Level & Memory Milestone thresholds
   - Local-timezone period filtering (Today, This Week [Mon], This Month, All)
   ========================================================================== */

import { store } from './store.js';
import { COMPANIONS, getCompanionById, normalizeCompanionId } from './rewards.js';
import { escapeHTML } from './ui.js';

/* Centralized Bond Level Thresholds (All-Time actual focus minutes) */
export const BOND_LEVELS = [
  { level: 1, status: 'New Friend', minHours: 0, minMinutes: 0 },
  { level: 2, status: 'Familiar Friend', minHours: 2, minMinutes: 120 },
  { level: 3, status: 'Best Buddy', minHours: 10, minMinutes: 600 },
  { level: 4, status: 'Trusted Companion', minHours: 25, minMinutes: 1500 },
  { level: 5, status: 'Soul Companion', minHours: 50, minMinutes: 3000 },
  { level: 6, status: 'Forever Friend', minHours: 100, minMinutes: 6000 },
];

/* Centralized Companion Memory Milestones */
export const JOURNEY_MILESTONES = [
  { id: 'first_focus', title: 'First Focus Together', targetMinutes: 1, icon: '✦' },
  { id: 'one_hour', title: 'One Hour Together', targetMinutes: 60, icon: '☽' },
  { id: 'ten_hours', title: 'Ten Hours Together', targetMinutes: 600, icon: '★' },
  { id: 'twenty_five_hours', title: 'Twenty-Five Hours Together', targetMinutes: 1500, icon: '✧' },
  { id: 'fifty_hours', title: 'Fifty Hours Together', targetMinutes: 3000, icon: '❂' },
  { id: 'hundred_hours', title: 'One Hundred Hours Together', targetMinutes: 6000, icon: '♛' },
];

const SPECIES_ACCENTS = {
  'lunar-cat': '#9B8AE6',
  'cloud-bunny': '#C4B3F5',
  'arctic-fox': '#86C7F2',
  'aurora-penguin': '#7ACBB5',
  'polar-bear': '#B8C9E8',
  'moon-dragon': '#A68CF2',
  'starlit-owl': '#E5C888',
  'blossom-shiba': '#ED9FB9',
};

function formatDurationHuman(totalMinutes) {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatDateShort(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

/* Local-timezone period start boundaries (This Week starts Monday 00:00 local) */
function getPeriodStartMs(period) {
  const now = new Date();
  if (period === 'today') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }
  if (period === 'week') {
    const day = now.getDay(); // 0=Sun, 1=Mon, ...
    const diffToMon = (day + 6) % 7;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon).getTime();
  }
  if (period === 'month') {
    return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  }
  return 0; // 'all'
}

export function computeBondInfo(allTimeMinutes) {
  const mins = Math.max(0, allTimeMinutes || 0);
  let current = BOND_LEVELS[0];
  let next = null;

  for (let i = 0; i < BOND_LEVELS.length; i++) {
    if (mins >= BOND_LEVELS[i].minMinutes) {
      current = BOND_LEVELS[i];
      next = BOND_LEVELS[i + 1] || null;
    }
  }

  if (!next) {
    return {
      level: current.level,
      status: current.status,
      nextStatus: null,
      progressPct: 100,
      remainingMinutes: 0,
      isMax: true,
    };
  }

  const span = Math.max(1, next.minMinutes - current.minMinutes);
  const gained = Math.max(0, mins - current.minMinutes);
  return {
    level: current.level,
    status: current.status,
    nextLevel: next.level,
    nextStatus: next.status,
    progressPct: Math.min(100, Math.round((gained / span) * 100)),
    remainingMinutes: Math.max(0, Math.ceil(next.minMinutes - mins)),
    isMax: false,
  };
}

function computeMemories(chronologicalSessions) {
  const achieved = [];
  let cumulative = 0;
  const remaining = [...JOURNEY_MILESTONES];

  for (const sess of chronologicalSessions) {
    cumulative += Math.max(0, sess.durationMinutes || 0);
    for (let i = remaining.length - 1; i >= 0; i--) {
      const m = remaining[i];
      const hit = m.id === 'first_focus' ? cumulative > 0 : cumulative >= m.targetMinutes;
      if (hit) {
        achieved.push({
          ...m,
          achievedAt: sess.timestamp || Date.now(),
        });
        remaining.splice(i, 1);
      }
    }
  }

  // Sort achieved in milestone order
  achieved.sort((a, b) => a.targetMinutes - b.targetMinutes);
  const nextMilestone = remaining.sort((a, b) => a.targetMinutes - b.targetMinutes)[0] || null;

  return { achieved, nextMilestone, allTimeMinutes: cumulative };
}

function pickGentleMotivation({ allTimeMinutes, todayMinutes, periodMinutes, period, compName }) {
  if (allTimeMinutes <= 0) {
    return `Every little step matters. Start your first quiet focus session with ${compName}.`;
  }
  if (todayMinutes > 0) {
    return "You've made progress together today. Rest is part of the journey, too.";
  }
  if (period === 'week' && periodMinutes > 0) {
    return 'One session closer to your goals. Steady, gentle steps add up.';
  }
  if (allTimeMinutes >= 600) {
    return `Look how far you and ${compName} have come. Keep moving at your own pace.`;
  }
  return "Let's take it one step at a time. Every quiet session counts.";
}

export class JourneyController {
  constructor() {
    this.viewedCompanionId = normalizeCompanionId(store.get().companion.activeId);
    this.period = 'all'; // 'today' | 'week' | 'month' | 'all'

    this.bindUI();
    this.render();

    store.subscribe((_, topic) => {
      if (['rewards', 'tasks', 'companion', 'mission', 'import', 'reset', '*'].includes(topic)) {
        this.render();
      }
    });
  }

  syncToActiveCompanion() {
    this.viewedCompanionId = normalizeCompanionId(store.get().companion.activeId);
    this.render();
  }

  bindUI() {
    document.getElementById('journey-companion-selector')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-journey-comp]');
      if (!btn) return;
      const id = normalizeCompanionId(btn.dataset.journeyComp);
      if (id === this.viewedCompanionId) return;
      this.viewedCompanionId = id;
      this.render();
    });

    document.getElementById('journey-period-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-journey-period]');
      if (!btn) return;
      this.period = btn.dataset.journeyPeriod;
      this.render();
    });
  }

  render() {
    const s = store.get();
    const activeCompId = normalizeCompanionId(s.companion.activeId);
    const viewedComp = getCompanionById(this.viewedCompanionId);
    const accent = SPECIES_ACCENTS[viewedComp.id] || '#9B8AE6';

    // Update Stardust counter in My Journey header
    const dustEl = document.getElementById('journey-stardust');
    if (dustEl) dustEl.textContent = String(s.rewards?.stardust ?? 0);

    // 1. Companion Selector (8 thumbnails, lazy-loaded, viewing does NOT change active mission companion)
    const selectorEl = document.getElementById('journey-companion-selector');
    if (selectorEl) {
      selectorEl.innerHTML = COMPANIONS.map((c) => {
        const isViewed = c.id === viewedComp.id;
        const isActive = c.id === activeCompId;
        return `
          <button
            class="journey-comp-chip ${isViewed ? 'active' : ''}"
            data-journey-comp="${escapeHTML(c.id)}"
            aria-pressed="${isViewed}"
            title="${escapeHTML(c.name)}${isActive ? ' (Active Companion)' : ''}"
          >
            <img class="journey-chip-thumb" src="./${escapeHTML(c.thumbnail)}" alt="${escapeHTML(c.name)}" loading="lazy" decoding="async" />
            <span class="journey-chip-name">${escapeHTML(c.name.split(' ')[1] || c.name)}</span>
            ${isActive ? '<span class="journey-chip-active-dot" aria-label="Active"></span>' : ''}
          </button>
        `;
      }).join('');
    }

    // 2. Period Segmented Control
    document.querySelectorAll('[data-journey-period]').forEach((btn) => {
      const active = btn.dataset.journeyPeriod === this.period;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    // 3. Gather ACTUAL recorded sessions strictly for viewedComp.id
    // Legacy sessions without companionId stay in global Statistics and are NEVER auto-attributed here.
    const companionSessions = (s.sessions || [])
      .filter((sess) => sess.companionId && normalizeCompanionId(sess.companionId) === viewedComp.id)
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    const firstFocusAt = companionSessions.length > 0 ? companionSessions[0].timestamp : null;
    const { achieved, nextMilestone, allTimeMinutes } = computeMemories(companionSessions);
    const bond = computeBondInfo(allTimeMinutes);

    // Local timezone filtering for Overview metrics ONLY
    const startMs = getPeriodStartMs(this.period);
    const todayStartMs = getPeriodStartMs('today');

    const periodSessions = companionSessions.filter((sess) => (sess.timestamp || 0) >= startMs);
    const periodMinutes = periodSessions.reduce((acc, sess) => acc + Math.max(0, sess.durationMinutes || 0), 0);
    // Completed Sessions ONLY counts completed sessions (completed !== false)
    const periodCompletedSessions = periodSessions.filter((sess) => sess.completed !== false).length;

    const todayMinutes = companionSessions
      .filter((sess) => (sess.timestamp || 0) >= todayStartMs)
      .reduce((acc, sess) => acc + Math.max(0, sess.durationMinutes || 0), 0);

    // Tasks Completed Together: strictly tasks marked done AND attributed to viewedComp.id within period
    const periodTasksDone = (s.tasks || []).filter((t) => {
      if (!t.done || !t.completedWithCompanionId) return false;
      if (normalizeCompanionId(t.completedWithCompanionId) !== viewedComp.id) return false;
      const doneAt = t.completedAt || t.createdAt || 0;
      return doneAt >= startMs;
    }).length;

    // 4. Companion Hero Profile
    const heroEl = document.getElementById('journey-hero-profile');
    if (heroEl) {
      const displayName = viewedComp.id === activeCompId && s.companion.name
        ? s.companion.name
        : viewedComp.name;

      heroEl.style.setProperty('--species-accent', accent);
      heroEl.innerHTML = `
        <div class="journey-hero-art-wrap">
          <img class="journey-hero-art" src="./${escapeHTML(viewedComp.preview)}" alt="${escapeHTML(viewedComp.name)}" decoding="async" />
        </div>
        <div class="journey-hero-info">
          <div class="journey-hero-top">
            <div>
              <h3 class="journey-hero-name">${escapeHTML(displayName)}</h3>
              <div class="journey-hero-species">${escapeHTML(viewedComp.name)} · ${escapeHTML(viewedComp.species)}</div>
            </div>
            <div class="journey-bond-tag">
              <span>Lv. ${bond.level}</span>
              <span aria-hidden="true">·</span>
              <span>${escapeHTML(bond.status)}</span>
            </div>
          </div>

          <div class="journey-bond-progress">
            <div class="journey-bond-meta">
              <span>${formatDurationHuman(allTimeMinutes)} together</span>
              <span>${
                bond.isMax
                  ? 'Highest Bond Reached'
                  : `${formatDurationHuman(bond.remainingMinutes)} to ${escapeHTML(bond.nextStatus)}`
              }</span>
            </div>
            <div class="journey-progress-track" aria-hidden="true">
              <div class="journey-progress-fill" style="width:${bond.progressPct}%;"></div>
            </div>
          </div>

          ${
            firstFocusAt
              ? `<div class="journey-first-date">First focus together: ${escapeHTML(formatDateShort(firstFocusAt))}</div>`
              : `<div class="journey-first-date">Ready for your very first session together</div>`
          }
        </div>
      `;
    }

    // 5. Journey Overview (Max 3 key metrics OR friendly empty state)
    const overviewEl = document.getElementById('journey-overview');
    if (overviewEl) {
      if (companionSessions.length === 0 && periodTasksDone === 0) {
        overviewEl.innerHTML = `
          <div class="journey-empty-state">
            <p>You haven't recorded a focus session with <strong>${escapeHTML(viewedComp.name)}</strong> yet.</p>
            <p class="setting-desc">Select ${escapeHTML(viewedComp.name)} in Companion Sanctuary and start a calm focus session whenever you're ready.</p>
          </div>
        `;
      } else {
        overviewEl.innerHTML = `
          <div class="journey-metrics-grid">
            <div class="journey-metric">
              <div class="journey-metric-label">Focus Time</div>
              <div class="journey-metric-val tabular-nums">${formatDurationHuman(periodMinutes)}</div>
            </div>
            <div class="journey-metric">
              <div class="journey-metric-label">Completed Sessions</div>
              <div class="journey-metric-val tabular-nums">${periodCompletedSessions}</div>
            </div>
            <div class="journey-metric">
              <div class="journey-metric-label">Tasks Together</div>
              <div class="journey-metric-val tabular-nums">${periodTasksDone}</div>
            </div>
          </div>
        `;
      }
    }

    // 6. Next Milestone (Single nearest upcoming milestone)
    const nextEl = document.getElementById('journey-next-milestone');
    if (nextEl) {
      if (!nextMilestone) {
        nextEl.innerHTML = `
          <div class="journey-section-head">
            <span class="journey-section-title">Milestone Complete</span>
            <span class="setting-desc">100%</span>
          </div>
          <p class="setting-desc">You have unlocked every memory milestone with ${escapeHTML(viewedComp.name)}.</p>
        `;
      } else {
        const pct = nextMilestone.id === 'first_focus'
          ? (allTimeMinutes > 0 ? 100 : 0)
          : Math.min(100, Math.round((allTimeMinutes / nextMilestone.targetMinutes) * 100));
        const remMins = Math.max(0, Math.ceil(nextMilestone.targetMinutes - allTimeMinutes));
        const remLabel = nextMilestone.id === 'first_focus'
          ? 'Complete 1st focus session'
          : `${formatDurationHuman(remMins)} remaining`;

        nextEl.innerHTML = `
          <div class="journey-section-head">
            <span class="journey-section-title">Next Milestone · ${escapeHTML(nextMilestone.title)}</span>
            <span class="setting-desc tabular-nums">${remLabel}</span>
          </div>
          <div class="journey-progress-track" aria-hidden="true">
            <div class="journey-progress-fill" style="width:${pct}%;"></div>
          </div>
        `;
      }
    }

    // 7. Memory Collection (Compact achieved milestones with actual dates)
    const memEl = document.getElementById('journey-memories');
    if (memEl) {
      if (achieved.length === 0) {
        memEl.innerHTML = `<div class="setting-desc">Your achieved milestones with ${escapeHTML(viewedComp.name)} will appear here as lasting memories.</div>`;
      } else {
        memEl.innerHTML = achieved
          .map(
            (m) => `
            <div class="journey-memory-chip">
              <span class="journey-memory-icon" aria-hidden="true">${m.icon}</span>
              <div class="journey-memory-text">
                <span class="journey-memory-title">${escapeHTML(m.title)}</span>
                <span class="journey-memory-date">${escapeHTML(formatDateShort(m.achievedAt))}</span>
              </div>
            </div>
          `
          )
          .join('');
      }
    }

    // 8. Gentle Motivation
    const quoteEl = document.getElementById('journey-motivation');
    if (quoteEl) {
      quoteEl.textContent = pickGentleMotivation({
        allTimeMinutes,
        todayMinutes,
        periodMinutes,
        period: this.period,
        compName: viewedComp.name,
      });
    }
  }
}
