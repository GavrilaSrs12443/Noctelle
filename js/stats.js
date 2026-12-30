/* ==========================================================================
   Noctelle V2 — Actual-Data Statistics, Charts & Positive Milestones
   ========================================================================== */

import { store, todayKey } from './store.js';
import { MILESTONES } from './rewards.js';
import { escapeHTML } from './ui.js';

export class StatsController {
  constructor() {
    this.summaryEl = document.getElementById('stats-summary-strip');
    this.historyEl = document.getElementById('stats-history-list');
    this.milestonesEl = document.getElementById('stats-milestones-grid');
    this.weeklyCanvas = document.getElementById('chart-weekly');
    this.catCanvas = document.getElementById('chart-categories');

    store.subscribe((_, topic) => {
      if (['rewards', 'tasks', 'companion', 'settings', 'import', 'reset', '*'].includes(topic)) {
        this.render();
      }
    });
    window.addEventListener('resize', () => this.renderCharts(), { passive: true });
    this.render();
  }

  formatHoursMins(totalMinutes) {
    const rounded = Math.round(totalMinutes);
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  render() {
    const s = store.get();
    const sessions = s.sessions || [];
    const today = todayKey();

    const totalMinutes = sessions.reduce((acc, item) => acc + (item.durationMinutes || 0), 0);
    const todayMinutes = sessions
      .filter((item) => item.date === today)
      .reduce((acc, item) => acc + (item.durationMinutes || 0), 0);
    const completedTasks = s.tasks.filter((t) => t.done).length;
    const goalMins = s.settings.dailyGoalMinutes || 60;

    // Update inline Daily Goal Progress strip on Focus workspace
    const goalLabel = document.getElementById('daily-goal-label');
    const goalFill = document.getElementById('daily-goal-fill');
    if (goalLabel) {
      goalLabel.textContent = `Today: ${Math.round(todayMinutes)} / ${goalMins}m`;
    }
    if (goalFill) {
      goalFill.style.width = `${Math.min(100, (todayMinutes / goalMins) * 100)}%`;
    }

    if (this.summaryEl) {
      this.summaryEl.innerHTML = `
        <div class="stat-metric">
          <div class="stat-label">Total Focus</div>
          <div class="stat-value">${this.formatHoursMins(totalMinutes)}</div>
          <div class="stat-sub">Today: ${this.formatHoursMins(todayMinutes)} / ${goalMins}m goal</div>
        </div>
        <div class="stat-metric">
          <div class="stat-label">Sessions Completed</div>
          <div class="stat-value">${sessions.length}</div>
          <div class="stat-sub">${completedTasks} tasks completed</div>
        </div>
        <div class="stat-metric">
          <div class="stat-label">Stardust Earned</div>
          <div class="stat-value" style="color:var(--accent-stardust);">✦ ${s.rewards.totalStardustEarned}</div>
          <div class="stat-sub">Balance: ${s.rewards.stardust} ✦</div>
        </div>
        <div class="stat-metric">
          <div class="stat-label">Missions Completed</div>
          <div class="stat-value">${(s.missionHistory || []).length}</div>
          <div class="stat-sub">${s.mission?.status === 'active' ? `Active: ${escapeHTML(s.mission.name)}` : 'Ready for next mission'}</div>
        </div>
      `;
    }

    if (this.milestonesEl) {
      const unlocked = s.rewards.unlockedMilestones || [];
      this.milestonesEl.innerHTML = MILESTONES.map((m) => {
        const isDone = unlocked.includes(m.id) || m.check(s);
        return `
          <div class="milestone-card ${isDone ? 'unlocked' : ''}">
            <div class="milestone-title">
              <span>${escapeHTML(m.title)}</span>
              <span style="color:${isDone ? 'var(--accent-stardust)' : 'var(--text-muted)'}; font-size:12px;">
                ${isDone ? '✦ Unlocked' : 'In progress'}
              </span>
            </div>
            <div class="milestone-desc">${escapeHTML(m.desc)}</div>
          </div>
        `;
      }).join('');
    }

    if (this.historyEl) {
      if (!sessions.length) {
        this.historyEl.innerHTML = `<div class="empty-state">No completed focus sessions yet. Complete your first focus session to see your history here.</div>`;
      } else {
        this.historyEl.innerHTML = sessions
          .slice(0, 20)
          .map((item) => {
            const d = new Date(item.timestamp);
            const timeLabel = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return `
              <div class="history-row">
                <div>
                  <div style="font-weight:500;">${escapeHTML(item.taskTitle || 'Focus Session')}</div>
                  <div class="setting-desc">${escapeHTML(item.date)} · ${timeLabel} · ${escapeHTML(item.category || 'General')}</div>
                </div>
                <div style="text-align:right;" class="tabular-nums">
                  <div style="font-weight:600;">${Math.round(item.durationMinutes * 10) / 10} min</div>
                  <div class="setting-desc" style="color:var(--accent-stardust);">+${item.stardustEarned} ✦ · +${item.xpEarned} XP</div>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    this.renderCharts();
  }

  renderCharts() {
    this.drawWeeklyBarChart();
    this.drawCategoryChart();
  }

  drawWeeklyBarChart() {
    const canvas = this.weeklyCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const sessions = store.get().sessions || [];
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = todayKey(d);
      const label = d.toLocaleDateString([], { weekday: 'short' });
      const mins = sessions
        .filter((s) => s.date === key)
        .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
      days.push({ label, mins: Math.round(mins) });
    }

    const maxVal = Math.max(30, ...days.map((d) => d.mins));
    const padL = 26;
    const padR = 12;
    const padT = 18;
    const padB = 28;
    const chartW = w - padL - padR;
    const chartH = h - padT - padB;
    const barSlot = chartW / 7;
    const barW = Math.min(34, barSlot * 0.56);

    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const textCol = isLight ? '#433D66' : '#B1B3CC';
    const gridCol = isLight ? 'rgba(34,24,76,0.09)' : 'rgba(241,239,250,0.09)';

    ctx.strokeStyle = gridCol;
    ctx.beginPath();
    ctx.moveTo(padL, padT + chartH);
    ctx.lineTo(w - padR, padT + chartH);
    ctx.stroke();

    days.forEach((d, idx) => {
      const x = padL + idx * barSlot + (barSlot - barW) / 2;
      const barH = Math.max(d.mins > 0 ? 6 : 2, (d.mins / maxVal) * chartH);
      const y = padT + chartH - barH;

      const grad = ctx.createLinearGradient(x, y, x, padT + chartH);
      grad.addColorStop(0, d.mins > 0 ? '#82BFE8' : gridCol);
      grad.addColorStop(1, d.mins > 0 ? '#8C7AD4' : gridCol);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, [6, 6, 2, 2]);
      ctx.fill();

      ctx.fillStyle = textCol;
      ctx.font = '500 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d.label, x + barW / 2, h - 8);

      if (d.mins > 0) ctx.fillText(`${d.mins}m`, x + barW / 2, y - 5);
    });
  }

  drawCategoryChart() {
    const canvas = this.catCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const sessions = store.get().sessions || [];
    const totals = {};
    for (const s of sessions) {
      const cat = s.category || 'General';
      totals[cat] = (totals[cat] || 0) + (s.durationMinutes || 0);
    }
    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const textCol = isLight ? '#433D66' : '#B1B3CC';

    if (!entries.length) {
      ctx.fillStyle = textCol;
      ctx.font = '500 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Complete a focus session to see category breakdown', w / 2, h / 2);
      return;
    }

    const colors = ['#8C7AD4', '#82BFE8', '#E7CA89', '#7ACBB5', '#DF8EAA'];
    const maxVal = Math.max(...entries.map((e) => e[1]), 1);
    const rowH = Math.min(36, (h - 20) / entries.length);

    entries.forEach(([cat, mins], i) => {
      const y = 14 + i * rowH;
      const barMaxW = w - 120;
      const barW = Math.max(8, (mins / maxVal) * barMaxW);

      ctx.fillStyle = textCol;
      ctx.font = '500 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(cat.slice(0, 12), 4, y + 14);

      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.roundRect(92, y + 4, barW, 12, 6);
      ctx.fill();

      ctx.fillStyle = textCol;
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(mins)}m`, w - 4, y + 14);
    });
  }
}
