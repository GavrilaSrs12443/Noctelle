/* ==========================================================================
   Noctelle V2 — Stardust Economy, Positive Milestones & Custom SVG Collection
   ========================================================================== */

import { store, todayKey } from './store.js';
import { getItemSVG } from './illustrations.js';
import { showToast } from './ui.js';

export const COMPANIONS = [
  { id: 'cat', name: 'Lunar Cat', species: 'Cat', cost: 0, desc: 'Soft midnight feline with a curling starlight tail.' },
  { id: 'fox', name: 'Arctic Fox', species: 'Arctic Fox', cost: 25, desc: 'Fluffy frost-white fox with twilight-tipped ears.' },
  { id: 'bunny', name: 'Cloud Bunny', species: 'Bunny', cost: 20, desc: 'Plush moonlit bunny with gentle expressive ears.' },
  { id: 'penguin', name: 'Aurora Penguin', species: 'Penguin', cost: 30, desc: 'Round cozy penguin that waddles happily on breaks.' },
  { id: 'bear', name: 'Polar Bear', species: 'Polar Bear', cost: 35, desc: 'Warm sleepy polar bear cub for deep sessions.' },
  { id: 'dragon', name: 'Moon Dragon', species: 'Moon Dragon', cost: 50, desc: 'Tiny celestial dragon with shimmering stardust wings.' },
];

export const COLLECTION_ITEMS = [
  { id: 'bed_cloud', slot: 'bed', category: 'bed', name: 'Cloud Cushion', cost: 0, desc: 'Plush lavender-tinted resting pillow.' },
  { id: 'bed_crescent', slot: 'bed', category: 'bed', name: 'Crescent Cradle', cost: 15, desc: 'Velvet moon-shaped sanctuary bed.' },
  { id: 'bed_aurora', slot: 'bed', category: 'bed', name: 'Aurora Quilt', cost: 25, desc: 'Woven aurora blanket with moonlight trim.' },

  { id: 'toy_yarn', slot: 'toy', category: 'toy', name: 'Starlight Yarn', cost: 0, desc: 'Soft glowing ball of yarn for break-time play.' },
  { id: 'toy_bell', slot: 'toy', category: 'toy', name: 'Moon Bell', cost: 10, desc: 'Gentle silver chime orb that bounces softly.' },
  { id: 'toy_comet', slot: 'toy', category: 'toy', name: 'Plush Comet', cost: 18, desc: 'Trailing ribbon comet toy for playful hops.' },

  { id: 'acc_scarf', slot: 'accessory', category: 'accessory', name: 'Cozy Scarf', cost: 12, desc: 'Warm knitted indigo-lavender scarf.' },
  { id: 'acc_star_clip', slot: 'accessory', category: 'accessory', name: 'Stardust Clip', cost: 14, desc: 'Tiny golden star hairpin by the ear.' },
  { id: 'acc_glasses', slot: 'accessory', category: 'accessory', name: 'Study Glasses', cost: 16, desc: 'Round moonlight spectacles for deep focus.' },
  { id: 'acc_crown', slot: 'accessory', category: 'accessory', name: 'Lunar Crown', cost: 30, desc: 'Delicate crescent tiara forged from stardust.' },

  { id: 'decor_lantern', slot: 'decor', category: 'decor', name: 'Paper Lantern', cost: 0, desc: 'Warm floating dusk lantern beside the bed.' },
  { id: 'decor_telescope', slot: 'decor', category: 'decor', name: 'Brass Telescope', cost: 20, desc: 'Stargazing telescope for quiet midnight breaks.' },
  { id: 'decor_crystal', slot: 'decor', category: 'decor', name: 'Moon Crystal', cost: 24, desc: 'Softly pulsing celestial amethyst crystal.' },
  { id: 'decor_books', slot: 'decor', category: 'decor', name: 'Midnight Books', cost: 15, desc: 'Cozy stack of journals for study sessions.' },
];

export const MILESTONES = [
  {
    id: 'first_session',
    title: 'First Light',
    desc: 'Complete your very first focus session.',
    check: (s) => (s.sessions?.length || 0) >= 1,
  },
  {
    id: 'first_hour',
    title: 'First Hour Together',
    desc: 'Accumulate 60 minutes of peaceful focus.',
    check: (s) => (s.sessions || []).reduce((a, x) => a + (x.durationMinutes || 0), 0) >= 60,
  },
  {
    id: 'five_sessions',
    title: 'Five Quiet Sessions',
    desc: 'Complete 5 focus sessions at your own pace.',
    check: (s) => (s.sessions?.length || 0) >= 5,
  },
  {
    id: 'deep_focus',
    title: 'Deep Diver',
    desc: 'Complete a single focus session of 45 minutes or more.',
    check: (s) => (s.sessions || []).some((x) => (x.durationMinutes || 0) >= 45),
  },
  {
    id: 'weekly_rhythm',
    title: 'Weekly Rhythm',
    desc: 'Reach 180 minutes of focus across the past 7 days.',
    check: (s) => {
      const cutoff = Date.now() - 7 * 86400000;
      const mins = (s.sessions || [])
        .filter((x) => (x.timestamp || 0) >= cutoff)
        .reduce((a, x) => a + (x.durationMinutes || 0), 0);
      return mins >= 180;
    },
  },
  {
    id: 'sanctuary_curator',
    title: 'Sanctuary Curator',
    desc: 'Unlock at least 2 new companions or sanctuary items.',
    check: (s) =>
      (s.rewards.ownedItems?.length || 0) + (s.companion.unlockedCompanions?.length || 0) >= 6,
  },
];

export function xpNeededForLevel(level) {
  return level * 100;
}

export function evaluateMilestones(state) {
  if (!Array.isArray(state.rewards.unlockedMilestones)) {
    state.rewards.unlockedMilestones = [];
  }
  const newlyUnlocked = [];
  for (const m of MILESTONES) {
    if (!state.rewards.unlockedMilestones.includes(m.id) && m.check(state)) {
      state.rewards.unlockedMilestones.push(m.id);
      newlyUnlocked.push(m);
    }
  }
  return newlyUnlocked;
}

export function awardFocusSession({ sessionId, durationMinutes, mode, taskId, taskTitle, category }) {
  const state = store.get();
  if (!sessionId || state.timer.rewardedSessionIds.includes(sessionId)) {
    return null;
  }

  const cleanMins = Math.max(0, Math.round(durationMinutes * 10) / 10);
  const stardustEarned = Math.floor(cleanMins / 5);
  const xpEarned = Math.max(5, Math.round(cleanMins * 2));
  const dateStr = todayKey();
  let dailyBonus = 0;
  let leveledUp = false;
  let newMilestones = [];

  store.update((s) => {
    s.timer.rewardedSessionIds.push(sessionId);
    if (s.timer.rewardedSessionIds.length > 150) {
      s.timer.rewardedSessionIds = s.timer.rewardedSessionIds.slice(-150);
    }

    s.sessions.unshift({
      id: sessionId,
      date: dateStr,
      timestamp: Date.now(),
      durationMinutes: cleanMins,
      mode,
      taskId: taskId || null,
      taskTitle: taskTitle || 'Unassigned Focus',
      category: category || 'General',
      stardustEarned,
      xpEarned,
    });

    if (taskId) {
      const task = s.tasks.find((t) => t.id === taskId);
      if (task) {
        task.actualMinutes = Math.round(((task.actualMinutes || 0) + cleanMins) * 10) / 10;
        task.completedSessions = (task.completedSessions || 0) + 1;
      }
    }

    const todayTotal = s.sessions
      .filter((sess) => sess.date === dateStr)
      .reduce((acc, sess) => acc + sess.durationMinutes, 0);

    if (
      todayTotal >= (s.settings.dailyGoalMinutes || 60) &&
      !s.rewards.dailyBonusDates.includes(dateStr)
    ) {
      dailyBonus = 5;
      s.rewards.dailyBonusDates.push(dateStr);
    }

    const totalDust = stardustEarned + dailyBonus;
    s.rewards.stardust += totalDust;
    s.rewards.totalStardustEarned += totalDust;

    s.companion.xp += xpEarned;
    while (s.companion.xp >= xpNeededForLevel(s.companion.level)) {
      s.companion.xp -= xpNeededForLevel(s.companion.level);
      s.companion.level += 1;
      leveledUp = true;
    }

    newMilestones = evaluateMilestones(s);
  }, 'rewards');

  return { stardustEarned, dailyBonus, xpEarned, leveledUp, newMilestones, durationMinutes: cleanMins };
}

export class CollectionController {
  constructor() {
    this.activeCategory = 'all';
    this.gridEl = document.getElementById('collection-grid');
    this.stardustHeaderEl = document.getElementById('header-stardust');
    this.stardustColEl = document.getElementById('collection-stardust');
    this.tabsEl = document.getElementById('collection-tabs');

    this.bindEvents();
    this.render();
    store.subscribe((_, topic) => {
      if (['rewards', 'companion', 'import', 'reset', '*'].includes(topic)) {
        this.render();
      }
    });
  }

  bindEvents() {
    if (this.tabsEl) {
      this.tabsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cat]');
        if (!btn) return;
        this.activeCategory = btn.dataset.cat;
        this.tabsEl.querySelectorAll('[data-cat]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        this.render();
      });
    }

    if (this.gridEl) {
      this.gridEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-item-action]');
        if (!btn) return;
        const kind = btn.dataset.kind;
        const id = btn.dataset.id;
        if (kind === 'companion') this.handleCompanionAction(id);
        else this.handleItemAction(id);
      });
    }
  }

  handleCompanionAction(id) {
    const comp = COMPANIONS.find((c) => c.id === id);
    if (!comp) return;
    const state = store.get();
    const unlocked = state.companion.unlockedCompanions.includes(id);

    if (unlocked) {
      if (state.companion.activeId === id) return;
      store.update((s) => {
        s.companion.activeId = id;
      }, 'companion');
      showToast(`${comp.name} is now your active companion.`);
      return;
    }

    if (state.rewards.stardust < comp.cost) {
      showToast(`Need ${comp.cost - state.rewards.stardust} more Stardust to unlock ${comp.name}.`, 'error');
      return;
    }

    store.update((s) => {
      if (s.rewards.stardust < comp.cost || s.companion.unlockedCompanions.includes(id)) return;
      s.rewards.stardust = Math.max(0, s.rewards.stardust - comp.cost);
      s.companion.unlockedCompanions.push(id);
      s.companion.activeId = id;
      evaluateMilestones(s);
    }, 'companion');
    showToast(`Unlocked ${comp.name}! ✦`, 'reward');
  }

  handleItemAction(id) {
    const item = COLLECTION_ITEMS.find((i) => i.id === id);
    if (!item) return;
    const state = store.get();
    const owned = state.rewards.ownedItems.includes(id);

    if (owned) {
      const isEquipped = state.companion.equipped[item.slot] === id;
      if (isEquipped && item.slot !== 'accessory') return;
      store.update((s) => {
        if (isEquipped && item.slot === 'accessory') {
          s.companion.equipped.accessory = 'none';
        } else {
          s.companion.equipped[item.slot] = id;
        }
      }, 'companion');
      showToast(isEquipped && item.slot === 'accessory' ? `Removed ${item.name}.` : `Equipped ${item.name}.`);
      return;
    }

    if (state.rewards.stardust < item.cost) {
      showToast(`Need ${item.cost - state.rewards.stardust} more Stardust for ${item.name}.`, 'error');
      return;
    }

    store.update((s) => {
      if (s.rewards.stardust < item.cost || s.rewards.ownedItems.includes(id)) return;
      s.rewards.stardust = Math.max(0, s.rewards.stardust - item.cost);
      s.rewards.ownedItems.push(id);
      s.companion.equipped[item.slot] = id;
      evaluateMilestones(s);
    }, 'companion');
    showToast(`Unlocked & equipped ${item.name}! ✦`, 'reward');
  }

  render() {
    const state = store.get();
    if (this.stardustHeaderEl) this.stardustHeaderEl.textContent = state.rewards.stardust;
    if (this.stardustColEl) this.stardustColEl.textContent = state.rewards.stardust;
    if (!this.gridEl) return;

    const cards = [];

    if (this.activeCategory === 'all' || this.activeCategory === 'companion') {
      for (const comp of COMPANIONS) {
        const unlocked = state.companion.unlockedCompanions.includes(comp.id);
        const active = state.companion.activeId === comp.id;
        const canAfford = state.rewards.stardust >= comp.cost;
        const statusBadge = active
          ? '<span class="item-status status-equipped">Active</span>'
          : unlocked
          ? '<span class="item-status status-owned">Unlocked</span>'
          : '<span class="item-status status-locked">Locked</span>';

        cards.push(`
          <article class="collect-item ${active ? 'equipped' : unlocked ? 'owned' : 'locked'}">
            <div class="collect-preview">
              ${statusBadge}
              <div class="collect-art">${getItemSVG(comp.id)}</div>
            </div>
            <div class="collect-info">
              <div class="collect-name">${comp.name}</div>
              <div class="collect-desc">${comp.desc}</div>
            </div>
            <div class="collect-footer">
              <span class="price-tag">${unlocked ? 'Companion' : `✦ ${comp.cost}`}</span>
              <button class="btn ${active ? 'btn-subtle' : unlocked ? 'btn-secondary' : 'btn-primary'} btn-sm"
                data-item-action="1" data-kind="companion" data-id="${comp.id}"
                ${active || (!unlocked && !canAfford) ? 'disabled' : ''}>
                ${active ? 'In Sanctuary' : unlocked ? 'Set Active' : 'Unlock'}
              </button>
            </div>
          </article>
        `);
      }
    }

    for (const item of COLLECTION_ITEMS) {
      if (this.activeCategory !== 'all' && item.category !== this.activeCategory) continue;
      const owned = state.rewards.ownedItems.includes(item.id);
      const equipped = state.companion.equipped[item.slot] === item.id;
      const canAfford = state.rewards.stardust >= item.cost;
      const statusBadge = equipped
        ? '<span class="item-status status-equipped">Equipped</span>'
        : owned
        ? '<span class="item-status status-owned">Owned</span>'
        : '<span class="item-status status-locked">Locked</span>';

      cards.push(`
        <article class="collect-item ${equipped ? 'equipped' : owned ? 'owned' : 'locked'}">
          <div class="collect-preview">
            ${statusBadge}
            <div class="collect-art">${getItemSVG(item.id)}</div>
          </div>
          <div class="collect-info">
            <div class="collect-name">${item.name}</div>
            <div class="collect-desc">${item.desc}</div>
          </div>
          <div class="collect-footer">
            <span class="price-tag">${owned ? item.slot.toUpperCase() : `✦ ${item.cost}`}</span>
            <button class="btn ${equipped && item.slot !== 'accessory' ? 'btn-subtle' : owned ? 'btn-secondary' : 'btn-primary'} btn-sm"
              data-item-action="1" data-kind="item" data-id="${item.id}"
              ${(equipped && item.slot !== 'accessory') || (!owned && !canAfford) ? 'disabled' : ''}>
              ${equipped ? (item.slot === 'accessory' ? 'Unequip' : 'Equipped') : owned ? 'Equip' : 'Unlock'}
            </button>
          </div>
        </article>
      `);
    }

    this.gridEl.innerHTML = cards.join('');
  }
}
