/* ==========================================================================
   Noctelle — Stardust Rewards, Mission Progress Recording & Collection Shop
   Stardust & Collection are extra rewards; Mission Focus is the core loop
   ========================================================================== */

import { store, todayKey } from './store.js';
import { getItemSVG } from './illustrations.js';
import { showToast } from './ui.js';

export const COMPANIONS = [
  { id: 'cat', name: 'Lunar Cat', species: 'Cat', gait: 'walk', cost: 0, desc: 'Soft midnight feline that walks smoothly around the rug.' },
  { id: 'bunny', name: 'Cloud Bunny', species: 'Bunny', gait: 'hop', cost: 0, desc: 'Plush moonlit bunny that hops playfully across the room.' },
  { id: 'fox', name: 'Arctic Fox', species: 'Arctic Fox', gait: 'walk', cost: 0, desc: 'Fluffy frost-white fox with gentle twilight ears.' },
  { id: 'penguin', name: 'Aurora Penguin', species: 'Penguin', gait: 'waddle', cost: 0, desc: 'Cozy round penguin that waddles happily during breaks.' },
  { id: 'bear', name: 'Polar Bear', species: 'Polar Bear', gait: 'walk', cost: 0, desc: 'Warm calm polar bear cub for long focus missions.' },
  { id: 'dragon', name: 'Moon Dragon', species: 'Moon Dragon', gait: 'glide', cost: 0, desc: 'Tiny celestial dragon that glides softly above the rug.' },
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
    id: 'first_mission',
    title: 'Mission Accomplished',
    desc: 'Complete a full focus mission from start to finish.',
    check: (s) => (s.missionHistory?.length || 0) >= 1,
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
    id: 'sanctuary_curator',
    title: 'Sanctuary Curator',
    desc: 'Unlock at least 2 new sanctuary gear items.',
    check: (s) => (s.rewards.ownedItems?.length || 0) >= 5,
  },
];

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
    return null; // Anti-double-reward guard
  }

  const cleanMins = Math.max(0, Math.round(durationMinutes * 10) / 10);
  const stardustEarned = Math.floor(cleanMins / 5);
  const dateStr = todayKey();
  let dailyBonus = 0;
  let missionCompleted = false;
  let missionSummary = null;
  let newMilestones = [];

  store.update((s) => {
    s.timer.rewardedSessionIds.push(sessionId);
    if (s.timer.rewardedSessionIds.length > 150) {
      s.timer.rewardedSessionIds = s.timer.rewardedSessionIds.slice(-150);
    }

    const activeMissionName = s.mission?.status === 'active' ? s.mission.name : null;

    s.sessions.unshift({
      id: sessionId,
      date: dateStr,
      timestamp: Date.now(),
      durationMinutes: cleanMins,
      mode,
      taskId: taskId || null,
      taskTitle: taskTitle || activeMissionName || 'Focus Session',
      category: category || (activeMissionName ? 'Mission' : 'General'),
      stardustEarned,
      missionId: s.mission?.status === 'active' ? s.mission.id : null,
    });

    if (taskId) {
      const task = s.tasks.find((t) => t.id === taskId);
      if (task) {
        task.actualMinutes = Math.round(((task.actualMinutes || 0) + cleanMins) * 10) / 10;
        task.completedSessions = (task.completedSessions || 0) + 1;
      }
    }

    // Advance Active Mission Focus Progress (ONLY actual completed focus time — breaks & pauses excluded!)
    if (
      s.mission?.status === 'active' &&
      s.mission.id &&
      !s.mission.countedSessionIds.includes(sessionId)
    ) {
      s.mission.countedSessionIds.push(sessionId);
      s.mission.focusedMinutes = Math.round(((s.mission.focusedMinutes || 0) + cleanMins) * 10) / 10;

      if (s.mission.focusedMinutes >= s.mission.targetMinutes) {
        s.mission.status = 'completed';
        s.mission.completedAt = Date.now();
        missionCompleted = true;
        missionSummary = {
          id: s.mission.id,
          name: s.mission.name,
          targetMinutes: s.mission.targetMinutes,
          focusedMinutes: s.mission.focusedMinutes,
          companionId: s.mission.companionId,
          date: dateStr,
        };
        s.missionHistory.unshift(missionSummary);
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

    newMilestones = evaluateMilestones(s);
  }, 'rewards');

  return {
    stardustEarned,
    dailyBonus,
    missionCompleted,
    missionSummary,
    newMilestones,
    durationMinutes: cleanMins,
  };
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
      if (['rewards', 'companion', 'mission', 'import', 'reset', '*'].includes(topic)) {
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
        this.handleItemAction(btn.dataset.id);
      });
    }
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
