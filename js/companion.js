/* ==========================================================================
   Noctelle — Mission-Based Companion, Strict Locking & Species Movement
   States: idle | welcome | focus | paused | complete | break | missionComplete | pet | return
   Species Gaits: cat/fox/bear (walk), bunny (hop), penguin (waddle), dragon (glide)
   ========================================================================== */

import { store } from './store.js';
import { COMPANIONS, COLLECTION_ITEMS } from './rewards.js';
import { getItemSVG } from './illustrations.js';
import { showToast, escapeHTML } from './ui.js';

const PALETTES = {
  cat: {
    base: '#383366',
    highlight: '#645DA3',
    shadow: '#1D1A3B',
    belly: '#D2CCEF',
    earInner: '#E297B4',
    accent: '#E5C888',
    blush: 'rgba(232, 148, 180, 0.5)',
  },
  fox: {
    base: '#E7ECF8',
    highlight: '#FFFFFF',
    shadow: '#B8C4E0',
    belly: '#FFFFFF',
    earInner: '#9EB4DF',
    accent: '#80BCE8',
    blush: 'rgba(230, 152, 178, 0.45)',
  },
  bunny: {
    base: '#EBE3F8',
    highlight: '#FFFFFF',
    shadow: '#C2B5DE',
    belly: '#FDFBFF',
    earInner: '#EAA4C0',
    accent: '#8877C7',
    blush: 'rgba(236, 150, 184, 0.5)',
  },
  penguin: {
    base: '#28365A',
    highlight: '#4A629A',
    shadow: '#141C33',
    belly: '#F4F2FC',
    earInner: '#E5C888',
    accent: '#E5C888',
    blush: 'rgba(232, 150, 174, 0.44)',
  },
  bear: {
    base: '#EDF2FC',
    highlight: '#FFFFFF',
    shadow: '#BCCAE6',
    belly: '#F9FBFF',
    earInner: '#B8C9E8',
    accent: '#80BCE8',
    blush: 'rgba(232, 158, 180, 0.42)',
  },
  dragon: {
    base: '#403878',
    highlight: '#756AC7',
    shadow: '#201B42',
    belly: '#BFE0FA',
    earInner: '#80BCE8',
    accent: '#E5C888',
    blush: 'rgba(184, 164, 245, 0.48)',
  },
};

const STATE_LABELS = {
  idle: 'Ready for a mission',
  welcome: 'Ready! Let’s focus together!',
  focus: 'Resting quietly beside you',
  paused: 'Waiting calmly',
  complete: 'Waking up & stretching!',
  break: 'Roaming & playing on break',
  missionComplete: 'Mission Complete! Free-roam mode',
  pet: 'Happy & cozy',
  return: 'Returning to rest...',
};

/* Scene-relative walkable waypoints (normalized to 1672x941 room artwork)
   Bounded strictly inside the purple rug & resting spots so companions
   never walk through furniture, desk, armchair, or walls. */
const SCENE_ASPECT = 1672 / 941;
const ROOM_WAYPOINTS = {
  rug_center: { sx: 0.50, sy: 0.83, scale: 1.00 },
  rug_left: { sx: 0.37, sy: 0.84, scale: 0.96 },
  rug_right: { sx: 0.63, sy: 0.84, scale: 0.96 },
  rug_back_left: { sx: 0.42, sy: 0.77, scale: 0.86 },
  rug_back_right: { sx: 0.58, sy: 0.77, scale: 0.86 },
  window_bench: { sx: 0.50, sy: 0.56, scale: 0.74 },
  desk_nook: { sx: 0.24, sy: 0.62, scale: 0.70 },
};
const ROAM_WAYPOINT_IDS = ['rug_left', 'rug_right', 'rug_back_left', 'rug_back_right', 'rug_center'];

const LUNAR_CAT_BASE = './assets/companion/lunar-cat/';
const DEFAULT_LUNAR_CAT_MANIFEST = {
  frameWidth: 512,
  frameHeight: 512,
  anchor: { x: 256, y: 430 },
  animations: {
    idle: { sprite: 'sprites/cat-idle.png', frames: 8, frameDurationMs: 180, loop: true },
    sleep: { sprite: 'sprites/cat-sleep.png', frames: 8, frameDurationMs: 200, loop: true },
    walk: { sprite: 'sprites/cat-walk.png', frames: 8, frameDurationMs: 120, loop: true },
    wake: { sprite: 'sprites/cat-wake.png', frames: 8, frameDurationMs: 150, loop: false },
    play: { sprite: 'sprites/cat-play.png', frames: 8, frameDurationMs: 130, loop: true },
    happy: { sprite: 'sprites/cat-happy.png', frames: 8, frameDurationMs: 140, loop: false },
  },
};

export class CompanionEngine {
  constructor({ onNavigateToCollection, playSfx }) {
    this.onNavigateToCollection = onNavigateToCollection;
    this.playSfx = playSfx;
    this.stageEl = document.getElementById('focus-companion-stage');
    this.focusCanvas = document.getElementById('focus-companion-canvas');
    this.roomCanvas = document.getElementById('room-companion-canvas');
    this.focusCtx = this.focusCanvas?.getContext('2d');
    this.roomCtx = this.roomCanvas?.getContext('2d');

    this.state = 'idle';
    this.baseState = 'idle';
    this.stateTimer = 0;
    this.time = 0;
    this.blinkTimer = 2.4;
    this.isBlinking = false;
    this.yawnTimer = 9.0;
    this.yawnProgress = 0;
    this.particles = [];
    this.toyBall = { active: false, x: 82, y: 12, vx: 0, vy: 0, spin: 0 };
    this.treatAnim = { active: false, timer: 0 };

    // Room Movement Waypoint Navigation
    this.pos = { sx: 0.50, sy: 0.83, scale: 1.0 };
    this.targetWp = null;
    this.isMoving = false;
    this.facing = 1;
    this.roamWaitTimer = 1.6;
    this.lastFrame = performance.now();
    this.rafId = null;

    // Lunar Cat Sprite Sheet Playback State (Manifest-driven, 512x512, 8 frames horizontal)
    this.spriteManifest = DEFAULT_LUNAR_CAT_MANIFEST;
    this.spriteImages = {};
    this.currentClip = 'idle';
    this.clipFrame = 0;
    this.clipElapsedMs = 0;
    this.clipFinished = false;
    this.missionHappyDone = false;
    this.breakSubMode = 'play'; // alternates between 'play' and 'idle' between roams

    this.loadLunarCatSprites();
    this.bindUI();
    this.syncHomePosition(true);
    this.hydrateMissionBehavior();
    this.renderMetaUI();

    window.addEventListener('resize', () => this.applyStagePosition(), { passive: true });
    store.subscribe((_, topic) => {
      if (['companion', 'mission', 'room', 'rewards', 'timer', 'import', 'reset', '*'].includes(topic)) {
        if (topic === 'room') this.syncHomePosition(false);
        this.renderMetaUI();
      }
    });

    this.startLoop();
  }

  async loadLunarCatSprites() {
    try {
      const res = await fetch(`${LUNAR_CAT_BASE}animations.json`);
      if (res.ok) {
        const json = await res.json();
        if (json?.animations) this.spriteManifest = json;
      }
    } catch {
      // Keep embedded mirror of animations.json
    }

    const anims = this.spriteManifest.animations || {};
    for (const [key, cfg] of Object.entries(anims)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = `${LUNAR_CAT_BASE}${cfg.sprite}`;
      this.spriteImages[key] = img;
    }
  }

  getDesiredLunarCatClip() {
    // 1. Moving between waypoints -> always true walking animation!
    if (this.isMoving) return 'walk';
    // 2. Break transition -> wake (plays once, then transitions to break)
    if (this.state === 'complete') return 'wake';
    // 3. Mission Complete initial celebration -> happy (plays once, then Free Roam)
    if (this.state === 'missionComplete' && !this.missionHappyDone) return 'happy';
    // 4. Welcome / Pet / Treat -> happy (plays once)
    if (this.state === 'welcome' || this.state === 'pet') return 'happy';
    // 5. Focus / Return -> sleep
    if (this.state === 'focus' || this.state === 'return') return 'sleep';
    // 6. Break & Mission Complete Free-Roam stationary -> play or idle
    if (this.state === 'break' || this.state === 'missionComplete') {
      return this.breakSubMode === 'play' ? 'play' : 'idle';
    }
    // 7. Default Idle / Paused -> idle
    return 'idle';
  }

  advanceSpriteClip(dt, reducedMotion) {
    const desired = this.getDesiredLunarCatClip();
    if (desired !== this.currentClip) {
      this.currentClip = desired;
      this.clipFrame = 0;
      this.clipElapsedMs = 0;
      this.clipFinished = false;
    }

    const cfg = this.spriteManifest.animations?.[this.currentClip];
    if (!cfg || reducedMotion) return;

    const frameDur =
      (Array.isArray(cfg.durationsMs) && cfg.durationsMs[this.clipFrame]) ||
      cfg.frameDurationMs ||
      150;

    this.clipElapsedMs += dt * 1000;
    while (this.clipElapsedMs >= frameDur) {
      this.clipElapsedMs -= frameDur;
      if (this.clipFrame + 1 < cfg.frames) {
        this.clipFrame += 1;
      } else if (cfg.loop) {
        this.clipFrame = 0;
      } else {
        // Non-looping one-shot animation finished!
        this.clipFrame = cfg.frames - 1;
        if (!this.clipFinished) {
          this.clipFinished = true;
          this.handleOneShotComplete(this.currentClip);
        }
        break;
      }
    }
  }

  handleOneShotComplete(clipName) {
    if (clipName === 'wake' && this.state === 'complete') {
      this.state = 'break';
      this.baseState = 'break';
      this.stateTimer = 0;
      this.breakSubMode = 'play';
      this.roamWaitTimer = 2.0;
      this.renderMetaUI();
    } else if (clipName === 'happy' && this.state === 'missionComplete') {
      this.missionHappyDone = true;
      this.breakSubMode = 'play';
      this.roamWaitTimer = 1.4;
      this.renderMetaUI();
    } else if (clipName === 'happy' && (this.state === 'pet' || this.state === 'welcome')) {
      this.state = this.baseState;
      this.stateTimer = 0;
      this.renderMetaUI();
    }
  }

  hydrateMissionBehavior() {
    const m = store.get().mission;
    if (m?.status === 'completed') {
      this.state = 'missionComplete';
      this.baseState = 'missionComplete';
      this.missionHappyDone = true;
      this.roamWaitTimer = 1.2;
    }
  }

  getHomeWaypoint() {
    const spot = store.get().room?.companionSpot || 'rug';
    if (spot === 'window') return ROOM_WAYPOINTS.window_bench;
    if (spot === 'desk') return ROOM_WAYPOINTS.desk_nook;
    return ROOM_WAYPOINTS.rug_center;
  }

  syncHomePosition(instant = false) {
    const home = this.getHomeWaypoint();
    if (instant || !this.stageEl) {
      this.pos = { ...home };
      this.targetWp = null;
      this.isMoving = false;
      this.applyStagePosition();
    } else if (!['break', 'missionComplete'].includes(this.state)) {
      this.walkTo(home);
    }
  }

  walkTo(wp) {
    if (!wp) return;
    const dx = wp.sx - this.pos.sx;
    const dy = wp.sy - this.pos.sy;
    if (Math.hypot(dx, dy) < 0.015) {
      this.pos = { ...wp };
      this.targetWp = null;
      this.isMoving = false;
      this.applyStagePosition();
      return;
    }
    this.targetWp = { ...wp };
    this.isMoving = true;
    if (Math.abs(dx) > 0.005) this.facing = dx > 0 ? 1 : -1;
  }

  applyStagePosition() {
    if (!this.stageEl) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw <= 860;

    if (isMobile) {
      const xPct = 50 + (this.pos.sx - 0.5) * 65;
      const clampedX = Math.max(24, Math.min(76, xPct));
      this.stageEl.style.left = `${clampedX}%`;
      this.stageEl.style.bottom = `${116 + (0.83 - this.pos.sy) * 140}px`;
      this.stageEl.style.transform = `translateX(-50%) scale(${(this.pos.scale * 0.86).toFixed(3)})`;
      return;
    }

    const viewAspect = vw / vh;
    let renderW = vw;
    let renderH = vh;
    let offsetX = 0;
    let offsetY = 0;
    if (viewAspect > SCENE_ASPECT) {
      renderH = vw / SCENE_ASPECT;
      offsetY = (vh - renderH) / 2;
    } else {
      renderW = vh * SCENE_ASPECT;
      offsetX = (vw - renderW) / 2;
    }

    const pxX = offsetX + this.pos.sx * renderW;
    const pxY = offsetY + this.pos.sy * renderH;
    const safeX = Math.max(170, Math.min(vw - 170, pxX));
    const safeBottom = Math.max(80, Math.min(vh - 220, vh - pxY));

    this.stageEl.style.left = `${Math.round(safeX)}px`;
    this.stageEl.style.bottom = `${Math.round(safeBottom)}px`;
    this.stageEl.style.transform = `translateX(-50%) scale(${this.pos.scale.toFixed(3)})`;
  }

  bindUI() {
    document.getElementById('focus-companion-btn')?.addEventListener('click', () => {
      this.interact('pet');
    });

    const roomWrap = document.getElementById('room-canvas-wrap');
    roomWrap?.addEventListener('click', () => this.interact('pet'));
    roomWrap?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.interact('pet');
      }
    });

    document.querySelectorAll('[data-companion-action]').forEach((btn) => {
      btn.addEventListener('click', () => this.interact(btn.dataset.companionAction));
    });

    document.getElementById('companion-rename-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('companion-name-input');
      const nextName = input.value.trim();
      if (!nextName) return;
      store.update((s) => {
        s.companion.name = nextName;
      }, 'companion');
      showToast(`Renamed companion to ${nextName}.`);
    });

    document.getElementById('companion-roster')?.addEventListener('click', (e) => {
      const card = e.target.closest('[data-roster-id]');
      if (!card) return;
      const id = card.dataset.rosterId;
      const state = store.get();

      // Enforce strict Companion Locking while a Mission is active!
      if (state.mission?.status === 'active') {
        showToast(`Companion is locked to mission "${state.mission.name}". Complete or end the mission first.`, 'error');
        return;
      }

      if (state.companion.activeId === id) return;
      store.update((s) => {
        s.companion.activeId = id;
      }, 'companion');
      const comp = COMPANIONS.find((c) => c.id === id);
      showToast(`${comp?.name || 'Companion'} selected.`);
    });

    document.getElementById('btn-goto-collection')?.addEventListener('click', () => {
      this.onNavigateToCollection?.();
    });
  }

  setTimerState(nextState) {
    if (nextState === 'welcome') {
      this.state = 'welcome';
      this.baseState = 'focus';
      this.stateTimer = 1.6;
      this.spawnBurst('star', 10);
      this.walkTo(this.getHomeWaypoint());
    } else if (nextState === 'return') {
      this.state = 'return';
      this.baseState = 'focus';
      this.stateTimer = 2.4;
      this.yawnProgress = 0.95;
      this.walkTo(this.getHomeWaypoint());
    } else if (nextState === 'complete') {
      this.state = 'complete';
      this.baseState = 'break';
      this.stateTimer = 2.0; // Safety cap; wake one-shot also advances cleanly at 8*150ms = 1.2s
      this.yawnProgress = 0.8;
      this.spawnBurst('star', 10);
      this.roamWaitTimer = 1.8;
    } else if (nextState === 'missionComplete') {
      this.state = 'missionComplete';
      this.baseState = 'missionComplete';
      this.missionHappyDone = false; // Play cat-happy.png ONCE, then enter Free Roam!
      this.stateTimer = 0;
      this.spawnBurst('star', 16);
      this.spawnBurst('heart', 8);
      this.roamWaitTimer = 1.8;
    } else {
      this.state = nextState;
      this.baseState = nextState;
      this.stateTimer = 0;
      if (nextState === 'break') {
        this.breakSubMode = 'play';
        this.roamWaitTimer = 2.2;
      } else if (nextState === 'focus' || nextState === 'idle') {
        this.walkTo(this.getHomeWaypoint());
      }
    }
    this.renderMetaUI();
  }

  interact(action) {
    // Guard against overlapping rapid clicks causing erratic state jumps
    const now = performance.now();
    if (this._lastInteractAt && now - this._lastInteractAt < 280) return;
    this._lastInteractAt = now;

    const isFocusing = this.baseState === 'focus';
    const captionEl = document.getElementById('room-state-caption');

    if (isFocusing && action !== 'pet') {
      if (captionEl) captionEl.textContent = 'Resting quietly during focus — full playground unlocks on break or mission completion.';
      this.spawnBurst('heart', 2);
      return;
    }

    if (action === 'pet') {
      this.playSfx?.('pet-reaction');
      if (isFocusing) {
        this.spawnBurst('heart', 2);
      } else {
        // Keep baseState intact; refresh pet timer smoothly on repeated taps
        this.state = 'pet';
        this.stateTimer = 1.8;
        this.spawnBurst('heart', 5);
      }
    } else if (action === 'play') {
      this.playSfx?.('toy-play');
      this.state = this.baseState === 'missionComplete' ? 'missionComplete' : 'break';
      this.missionHappyDone = true;
      this.breakSubMode = 'play';
      this.stateTimer = this.baseState === 'missionComplete' ? 0 : 4.2;
      if (store.get().companion.activeId !== 'cat') {
        this.toyBall = { active: true, x: -72, y: -18, vx: 98, vy: -92, spin: 0 };
      }
      this.roamWaitTimer = 3.2;
      this.spawnBurst('star', 5);
    } else if (action === 'treat') {
      this.playSfx?.('pet-reaction');
      this.state = 'pet';
      this.stateTimer = 1.6;
      this.treatAnim = { active: true, timer: 1.6 };
      this.spawnBurst('crumb', 6);
      this.spawnBurst('heart', 4);
    } else if (action === 'toy') {
      this.playSfx?.('toy-play');
      this.state = this.baseState === 'missionComplete' ? 'missionComplete' : 'break';
      this.missionHappyDone = true;
      this.breakSubMode = 'play';
      this.stateTimer = this.baseState === 'missionComplete' ? 0 : 4.2;
      if (store.get().companion.activeId !== 'cat') {
        this.toyBall = { active: true, x: 76, y: -22, vx: -94, vy: -108, spin: 0 };
      }
      this.roamWaitTimer = 3.2;
      this.spawnBurst('star', 6);
    }

    this.renderMetaUI();
  }

  spawnBurst(kind, count) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind,
        x: (Math.random() - 0.5) * 96,
        y: -42 - Math.random() * 28,
        vx: (Math.random() - 0.5) * 38,
        vy: kind === 'crumb' ? -10 - Math.random() * 22 : -26 - Math.random() * 34,
        life: 1.0 + Math.random() * 0.6,
        maxLife: 1.6,
        size: 6 + Math.random() * 5,
      });
    }
  }

  startLoop() {
    if (this.rafId) return;
    const step = (now) => {
      this.rafId = requestAnimationFrame(step);
      if (document.hidden) return;
      const s = store.get();
      const minInterval = s.performanceMode ? 50 : 16;
      const dtMs = now - this.lastFrame;
      if (dtMs < minInterval) return;
      this.lastFrame = now;
      const dt = Math.min(dtMs / 1000, 0.08);
      this.update(dt, s.reducedMotion);
      this.drawActiveCanvases(s);
    };
    this.rafId = requestAnimationFrame(step);
  }

  update(dt, reducedMotion) {
    if (!reducedMotion) this.time += dt;

    if (this.stateTimer > 0) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = this.baseState;
        this.renderMetaUI();
      }
    }

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.isBlinking = !this.isBlinking;
      this.blinkTimer = this.isBlinking ? 0.13 : 2.5 + Math.random() * 2.8;
    }

    if ((this.state === 'idle' || this.state === 'paused') && !reducedMotion) {
      this.yawnTimer -= dt;
      if (this.yawnTimer <= 0) {
        this.yawnProgress = 1.0;
        this.yawnTimer = 11 + Math.random() * 8;
      }
    }
    if (this.yawnProgress > 0) {
      this.yawnProgress = Math.max(0, this.yawnProgress - dt * 0.72);
    }

    if (this.state === 'focus' && !reducedMotion && Math.random() < dt * 0.5) {
      this.particles.push({
        kind: 'zzz',
        x: 36 + (Math.random() - 0.5) * 10,
        y: -52,
        vx: 9,
        vy: -15,
        life: 2.3,
        maxLife: 2.3,
        size: 13,
      });
    }

    // Autonomous Waypoint Roaming during Break & Mission Complete Free-Roam Mode
    const canAutoRoam =
      this.state === 'break' || (this.state === 'missionComplete' && this.missionHappyDone);
    if (canAutoRoam && !reducedMotion) {
      if (!this.isMoving) {
        this.roamWaitTimer -= dt;
        if (this.roamWaitTimer <= 0) {
          const nextId = ROAM_WAYPOINT_IDS[Math.floor(Math.random() * ROAM_WAYPOINT_IDS.length)];
          this.walkTo(ROOM_WAYPOINTS[nextId]);
          this.breakSubMode = Math.random() > 0.35 ? 'play' : 'idle';
          this.roamWaitTimer = this.state === 'missionComplete' ? 2.4 + Math.random() * 1.6 : 3.2 + Math.random() * 2.0;
          if (store.get().companion.activeId !== 'cat' && Math.random() > 0.5) {
            this.toyBall = { active: true, x: this.facing * 60, y: -16, vx: this.facing * 65, vy: -75, spin: 0 };
          }
        }
      }
    }

    // Advance Lunar Cat manifest sprite sheet frame clock
    if ((store.get().companion.activeId || 'cat') === 'cat') {
      this.advanceSpriteClip(dt, reducedMotion);
    }

    // Smooth Waypoint Locomotion
    if (this.isMoving && this.targetWp && !reducedMotion) {
      const dx = this.targetWp.sx - this.pos.sx;
      const dy = this.targetWp.sy - this.pos.sy;
      const dist = Math.hypot(dx, dy);
      const compId = store.get().companion.activeId || 'cat';
      const speed = compId === 'bunny' ? 0.125 : compId === 'penguin' ? 0.08 : 0.1;
      if (dist <= speed * dt + 0.004) {
        this.pos = { ...this.targetWp };
        this.targetWp = null;
        this.isMoving = false;
      } else {
        this.pos.sx += (dx / dist) * speed * dt;
        this.pos.sy += (dy / dist) * speed * dt;
        this.pos.scale += (this.targetWp.scale - this.pos.scale) * Math.min(1, dt * 3.5);
      }
      this.applyStagePosition();
    }

    if (this.toyBall.active) {
      this.toyBall.x += this.toyBall.vx * dt;
      this.toyBall.y += this.toyBall.vy * dt;
      this.toyBall.vy += 270 * dt;
      this.toyBall.spin += this.toyBall.vx * 0.04 * dt;
      if (this.toyBall.y > 18) {
        this.toyBall.y = 18;
        this.toyBall.vy *= -0.6;
        this.toyBall.vx *= 0.86;
      }
      if (Math.abs(this.toyBall.x) > 125) this.toyBall.vx *= -0.82;
      if (Math.abs(this.toyBall.vx) < 4 && Math.abs(this.toyBall.vy) < 8 && this.toyBall.y >= 17) {
        this.toyBall.active = false;
      }
    }

    if (this.treatAnim.active) {
      this.treatAnim.timer -= dt;
      if (this.treatAnim.timer <= 0) this.treatAnim.active = false;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'crumb') p.vy += 65 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  drawActiveCanvases(state) {
    const previewImg = document.getElementById('focus-companion-preview-img');
    const roomPreviewImg = document.getElementById('room-companion-preview-img');
    const compId = state.companion.activeId || 'cat';

    if (compId === 'cat') {
      const spriteImg = this.spriteImages[this.currentClip];
      const spriteReady = Boolean(spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0);

      // Hide static fallback img as soon as the live animated sprite sheet is ready
      if (previewImg) previewImg.classList.toggle('hidden', spriteReady);
      if (roomPreviewImg) roomPreviewImg.classList.toggle('hidden', spriteReady);

      if (this.focusCtx) {
        if (spriteReady) {
          this.renderLunarCatSprite(this.focusCtx, this.focusCanvas.width, this.focusCanvas.height, spriteImg, false);
        } else {
          this.renderOverlayOnly(this.focusCtx, this.focusCanvas.width, this.focusCanvas.height, state);
        }
      }

      const roomView = document.getElementById('view-companion');
      if (this.roomCtx && roomView?.classList.contains('active')) {
        if (spriteReady) {
          this.renderLunarCatSprite(this.roomCtx, this.roomCanvas.width, this.roomCanvas.height, spriteImg, true);
        } else {
          this.renderOverlayOnly(this.roomCtx, this.roomCanvas.width, this.roomCanvas.height, state);
        }
      }
      return;
    }

    // Non-cat species use their preserved Canvas 2D rig
    if (previewImg) previewImg.classList.add('hidden');
    if (roomPreviewImg) roomPreviewImg.classList.add('hidden');

    if (this.focusCtx) {
      this.renderScene(this.focusCtx, this.focusCanvas.width, this.focusCanvas.height, state, false);
    }
    const roomView = document.getElementById('view-companion');
    if (this.roomCtx && roomView?.classList.contains('active')) {
      this.renderScene(this.roomCtx, this.roomCanvas.width, this.roomCanvas.height, state, true);
    }
  }

  /* Renders Lunar Cat 512x512 horizontal sprite sheet using exact manifest anchor (256, 430).
     Maintains identical display scale and floor baseline across all 6 animations.
     No extra yarn ball is drawn because cat-play.png already includes its yarn ball. */
  renderLunarCatSprite(ctx, w, h, img, isRoom) {
    ctx.clearRect(0, 0, w, h);
    const fw = this.spriteManifest.frameWidth || 512;
    const fh = this.spriteManifest.frameHeight || 512;
    const ax = this.spriteManifest.anchor?.x ?? 256;
    const ay = this.spriteManifest.anchor?.y ?? 430;

    const drawScale = isRoom ? 1.12 : 0.88;
    const dw = fw * drawScale;
    const dh = fh * drawScale;
    const groundX = w / 2;
    const groundY = isRoom ? h * 0.84 : h * 0.89;
    const flipX = !isRoom && this.isMoving && this.facing === -1 ? -1 : 1;

    ctx.save();
    ctx.translate(groundX, groundY);
    if (flipX === -1) ctx.scale(-1, 1);
    ctx.drawImage(
      img,
      this.clipFrame * fw,
      0,
      fw,
      fh,
      -ax * drawScale,
      -ay * drawScale,
      dw,
      dh
    );
    ctx.restore();

    // Soft emotion/sleep/treat particles ONLY (never an extra yarn ball!)
    if (this.particles.length > 0 || this.treatAnim.active) {
      ctx.save();
      ctx.translate(w / 2, h * 0.62);
      ctx.scale(isRoom ? 1.6 : 1.35, isRoom ? 1.6 : 1.35);
      if (this.treatAnim.active) {
        const chomp = Math.sin(this.time * 14) * 2;
        ctx.fillStyle = '#E5C888';
        ctx.beginPath();
        ctx.arc(-52, 8 + chomp, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      this.drawParticles(ctx);
      ctx.restore();
    }
  }

  renderOverlayOnly(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    if (!this.particles.length) return;
    ctx.save();
    ctx.translate(w / 2, h * 0.62);
    ctx.scale(1.35, 1.35);
    this.drawParticles(ctx);
    ctx.restore();
  }

  renderScene(ctx, w, h, state, isRoom) {
    ctx.clearRect(0, 0, w, h);
    const scale = isRoom ? 1.85 : 1.58;
    const cx = w / 2;
    const cy = isRoom ? h * 0.65 : h * 0.67;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    const compId = state.companion.activeId || 'cat';
    const pal = PALETTES[compId] || PALETTES.cat;
    const equipped = state.companion.equipped || {};

    if (isRoom) this.drawDecor(ctx, equipped.decor, isRoom);
    if (isRoom || !this.isMoving) this.drawBed(ctx, equipped.bed);

    // Species-Specific Movement & Behavior Transforms
    let ty = 0;
    let sx = 1;
    let sy = 1;
    let tilt = 0;
    const breath = Math.sin(this.time * (this.state === 'focus' ? 1.6 : 2.5));

    if (this.isMoving) {
      if (compId === 'bunny') {
        // Cloud Bunny: Authentic arcing bunny hops!
        const hopPhase = Math.abs(Math.sin(this.time * 7.2));
        ty = -hopPhase * 22;
        sx = this.facing * (hopPhase > 0.35 ? 0.94 : 1.09);
        sy = hopPhase > 0.35 ? 1.08 : 0.91;
        tilt = this.facing * (hopPhase > 0.5 ? -0.07 : 0.05);
      } else if (compId === 'penguin') {
        // Aurora Penguin: Authentic side-to-side waddling!
        const wad = Math.sin(this.time * 10.5);
        ty = -Math.abs(wad) * 5;
        tilt = wad * 0.16;
        sx = this.facing;
      } else if (compId === 'dragon') {
        // Moon Dragon: Gentle wing-flapping hover glide!
        ty = -14 - Math.sin(this.time * 6.5) * 7;
        tilt = this.facing * 0.06;
        sx = this.facing;
      } else {
        // Cat / Fox / Bear: Smooth quadruped walking bob!
        const stepBob = Math.abs(Math.sin(this.time * 8.5)) * 6.5;
        ty = -stepBob;
        tilt = this.facing * Math.sin(this.time * 8.5) * 0.04;
        sx = this.facing * (1 + breath * 0.015);
        sy = 1 - breath * 0.015;
      }
    } else if (this.state === 'focus' || this.state === 'return') {
      ty = 11;
      sx = 1.07 + breath * 0.022;
      sy = 0.87 - breath * 0.022;
    } else if (this.state === 'welcome' || this.state === 'complete' || this.state === 'missionComplete') {
      if (this.state === 'complete' && this.stateTimer > 2.0) {
        sx = 1.14;
        sy = 0.84;
        ty = 4;
      } else {
        const hop = Math.abs(Math.sin(this.time * 6.6)) * (compId === 'bunny' ? 24 : 16);
        ty = -hop;
        sx = 0.96 + (hop > 8 ? -0.04 : 0.05);
        sy = 1.05 + (hop > 8 ? 0.06 : -0.04);
      }
    } else if (this.state === 'break') {
      const hop = Math.abs(Math.sin(this.time * 4.5)) * (compId === 'bunny' ? 14 : 8);
      ty = -hop;
      tilt = Math.sin(this.time * 2.4) * 0.05;
      sx = this.facing * (1 + breath * 0.02);
      sy = 1 - breath * 0.02;
    } else if (this.state === 'pet') {
      ty = Math.sin(this.time * 8.5) * 3.5;
      tilt = Math.sin(this.time * 5) * 0.04;
      sx = 1.045;
      sy = 0.955;
    } else {
      sx = 1 + breath * 0.02;
      sy = 1 - breath * 0.02;
    }

    // Dynamic contact shadow shrinks slightly when jumping/gliding
    const shadowScale = Math.max(0.65, 1 + ty * 0.012);
    ctx.fillStyle = 'rgba(6, 9, 20, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 26, 46 * shadowScale, 12 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, ty);
    ctx.rotate(tilt);
    ctx.scale(sx, sy);
    this.drawCompanionRig(ctx, compId, pal, equipped.accessory);
    ctx.restore();

    if (this.toyBall.active || this.state === 'break' || this.state === 'missionComplete') {
      this.drawToy(ctx, equipped.toy);
    }

    if (this.treatAnim.active) {
      const chomp = Math.sin(this.time * 14) * 2;
      ctx.save();
      ctx.translate(-42, 6 + chomp);
      ctx.fillStyle = '#E5C888';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.drawParticles(ctx);
    ctx.restore();
  }

  drawBed(ctx, bedId) {
    ctx.save();
    if (bedId === 'bed_crescent') {
      const g = ctx.createLinearGradient(-72, 8, 72, 40);
      g.addColorStop(0, '#574C99');
      g.addColorStop(1, '#272348');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 24, 78, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(229, 200, 136, 0.52)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (bedId === 'bed_aurora') {
      const g = ctx.createLinearGradient(-78, 10, 78, 38);
      g.addColorStop(0, '#2D5278');
      g.addColorStop(0.5, '#544696');
      g.addColorStop(1, '#2E6C73');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-78, 8, 156, 32, 16);
      ctx.fill();
    } else {
      const g = ctx.createRadialGradient(-10, 15, 8, 0, 24, 84);
      g.addColorStop(0, 'rgba(232, 227, 250, 0.42)');
      g.addColorStop(1, 'rgba(122, 110, 178, 0.22)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 24, 74, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawDecor(ctx, decorId) {
    if (!decorId || decorId === 'none') return;
    ctx.save();
    ctx.translate(-112, -26);
    if (decorId === 'decor_lantern') {
      const sway = Math.sin(this.time * 1.4) * 3;
      ctx.fillStyle = '#E5C888';
      ctx.beginPath();
      ctx.roundRect(sway - 10, -14, 20, 26, 8);
      ctx.fill();
    } else if (decorId === 'decor_crystal') {
      ctx.fillStyle = '#8877C7';
      ctx.beginPath();
      ctx.moveTo(0, -19);
      ctx.lineTo(12, 4);
      ctx.lineTo(6, 22);
      ctx.lineTo(-8, 22);
      ctx.lineTo(-12, 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawCompanionRig(ctx, compId, pal, accessoryId) {
    const tailWave = Math.sin(this.time * (this.isMoving ? 6.5 : 2.1));

    if (compId === 'cat' || compId === 'fox' || compId === 'dragon') {
      ctx.save();
      ctx.strokeStyle = pal.base;
      ctx.lineWidth = compId === 'fox' ? 15 : 9.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(28, 8);
      ctx.bezierCurveTo(58, 6 + tailWave * 10, 64, -24 + tailWave * 14, 45 + tailWave * 6, -35);
      ctx.stroke();
      if (compId === 'fox' || compId === 'cat') {
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.arc(45 + tailWave * 6, -35, compId === 'fox' ? 7.5 : 4.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (compId === 'dragon') {
      const flap = Math.sin(this.time * (this.isMoving ? 10 : 2.4)) * 0.28;
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(dir * 30, -8);
        ctx.rotate(dir * (0.25 + flap));
        ctx.fillStyle = 'rgba(128, 188, 232, 0.65)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(dir * 28, -26, dir * 34, -2);
        ctx.quadraticCurveTo(dir * 18, 10, 0, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    const bodyGrad = ctx.createRadialGradient(-12, -20, 8, 0, -2, 56);
    bodyGrad.addColorStop(0, pal.highlight);
    bodyGrad.addColorStop(0.65, pal.base);
    bodyGrad.addColorStop(1, pal.shadow);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 2, 42, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.belly;
    ctx.globalAlpha = compId === 'penguin' ? 0.94 : 0.52;
    ctx.beginPath();
    ctx.ellipse(0, 9, 24, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const headY = this.state === 'focus' ? -13 : -24;
    const headGrad = ctx.createRadialGradient(-10, headY - 12, 6, 0, headY, 42);
    headGrad.addColorStop(0, pal.highlight);
    headGrad.addColorStop(0.68, pal.base);
    headGrad.addColorStop(1, pal.shadow);

    const earTwitch = Math.sin(this.time * 3.1) > 0.93 ? 0.16 : 0;
    this.drawEars(ctx, compId, pal, headY, earTwitch);

    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(0, headY, 35, 29.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (compId === 'cat') {
      ctx.save();
      ctx.fillStyle = 'rgba(229, 200, 136, 0.85)';
      ctx.beginPath();
      ctx.arc(0, headY - 15, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.highlight;
      ctx.beginPath();
      ctx.arc(1.8, headY - 16, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.drawFace(ctx, compId, pal, headY);

    // Species-Specific Limb Animation
    ctx.fillStyle = pal.highlight;
    if (compId === 'penguin') {
      const waddle = this.isMoving ? Math.sin(this.time * 10.5) * 0.34 : 0;
      ctx.beginPath();
      ctx.ellipse(-36, 4, 9, 18, 0.35 + waddle, 0, Math.PI * 2);
      ctx.ellipse(36, 4, 9, 18, -0.35 - waddle, 0, Math.PI * 2);
      ctx.fill();
      // Alternating waddling orange feet
      const stepL = this.isMoving ? Math.max(0, Math.sin(this.time * 10.5)) * 5 : 0;
      const stepR = this.isMoving ? Math.max(0, -Math.sin(this.time * 10.5)) * 5 : 0;
      ctx.fillStyle = '#E5B462';
      ctx.beginPath();
      ctx.ellipse(-14, 28 - stepL, 10, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(14, 28 - stepR, 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.isMoving && compId === 'bunny') {
      // Bunny tucking paws during hop
      const hopPhase = Math.abs(Math.sin(this.time * 7.2));
      ctx.beginPath();
      ctx.ellipse(-16, 20 - hopPhase * 6, 11, 7, -0.25 * hopPhase, 0, Math.PI * 2);
      ctx.ellipse(16, 20 - hopPhase * 6, 11, 7, 0.25 * hopPhase, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.isMoving) {
      const stride = Math.sin(this.time * 9) * 8;
      const liftL = Math.max(0, Math.cos(this.time * 9)) * 5;
      const liftR = Math.max(0, -Math.cos(this.time * 9)) * 5;
      ctx.beginPath();
      ctx.ellipse(-18 + stride, 22 - liftL, 11, 7.2, 0, 0, Math.PI * 2);
      ctx.ellipse(18 - stride, 22 - liftR, 11, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const stretchOut = this.state === 'complete' && this.stateTimer > 2.0 ? 9 : 0;
      ctx.beginPath();
      ctx.ellipse(-18 - stretchOut, 22, 11, 7.2, 0, 0, Math.PI * 2);
      ctx.ellipse(18 + stretchOut, 22, 11, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawAccessory(ctx, accessoryId, headY);
  }

  drawEars(ctx, compId, pal, headY, twitch) {
    if (compId === 'penguin') return;
    const bunnyFlop = compId === 'bunny' && this.isMoving ? Math.sin(this.time * 7.2) * 0.22 : 0;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 21, headY - 20);
      ctx.rotate((dir === 1 ? twitch : 0) + dir * bunnyFlop);

      if (compId === 'bunny') {
        ctx.fillStyle = pal.base;
        ctx.beginPath();
        ctx.ellipse(0, -19, 8.8, 23, dir * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.earInner;
        ctx.beginPath();
        ctx.ellipse(0, -17, 4.6, 15, dir * 0.14, 0, Math.PI * 2);
        ctx.fill();
      } else if (compId === 'bear') {
        ctx.fillStyle = pal.base;
        ctx.beginPath();
        ctx.arc(dir * 4, -4, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = pal.earInner;
        ctx.beginPath();
        ctx.arc(dir * 4, -4, 5.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const h = compId === 'fox' ? 24 : 19;
        ctx.fillStyle = pal.base;
        ctx.beginPath();
        ctx.moveTo(-11, 6);
        ctx.lineTo(dir * 4, -h);
        ctx.lineTo(11, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = pal.earInner;
        ctx.beginPath();
        ctx.moveTo(-5.5, 4);
        ctx.lineTo(dir * 3, -h + 6);
        ctx.lineTo(5.5, 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawFace(ctx, compId, pal, headY) {
    const sleeping = this.state === 'focus' || this.state === 'return';
    const happy = this.state === 'pet' || this.state === 'complete' || this.state === 'welcome' || this.state === 'missionComplete';
    const yawning = this.yawnProgress > 0.2;

    ctx.fillStyle = pal.blush;
    ctx.beginPath();
    ctx.ellipse(-19, headY + 6, 7, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(19, headY + 6, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#141226';
    ctx.fillStyle = '#141226';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';

    for (const ex of [-12.5, 12.5]) {
      if (sleeping || this.isBlinking || yawning) {
        ctx.beginPath();
        ctx.arc(ex, headY, 5.2, 0.14 * Math.PI, 0.86 * Math.PI);
        ctx.stroke();
      } else if (happy) {
        ctx.beginPath();
        ctx.arc(ex, headY + 2, 5.5, 1.14 * Math.PI, 1.86 * Math.PI);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(ex, headY - 1, 4.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 1.6, headY - 2.8, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#141226';
      }
    }

    if (compId === 'penguin') {
      ctx.fillStyle = '#E5B462';
      ctx.beginPath();
      ctx.moveTo(-5.5, headY + 4);
      ctx.lineTo(5.5, headY + 4);
      ctx.lineTo(0, headY + 10.5);
      ctx.closePath();
      ctx.fill();
    } else if (yawning) {
      ctx.fillStyle = '#D97C9B';
      ctx.beginPath();
      ctx.ellipse(0, headY + 9, 4.2, 5.2 * this.yawnProgress, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = pal.earInner;
      ctx.beginPath();
      ctx.arc(0, headY + 5, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#251E3D';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-3.2, headY + 8, 3.2, 0, Math.PI * 0.86);
      ctx.moveTo(0, headY + 8);
      ctx.arc(3.2, headY + 8, 3.2, Math.PI * 0.14, Math.PI);
      ctx.stroke();
    }
  }

  drawAccessory(ctx, accessoryId, headY) {
    if (!accessoryId || accessoryId === 'none') return;
    ctx.save();
    if (accessoryId === 'acc_scarf') {
      ctx.fillStyle = '#8877C7';
      ctx.beginPath();
      ctx.roundRect(-24, headY + 21, 48, 10, 5);
      ctx.fill();
      ctx.fillStyle = '#A292E0';
      ctx.beginPath();
      ctx.roundRect(10, headY + 27, 9, 16, 4);
      ctx.fill();
    } else if (accessoryId === 'acc_star_clip') {
      ctx.fillStyle = '#E5C888';
      this.drawStarShape(ctx, 18, headY - 22, 5, 7.5, 3.4);
    } else if (accessoryId === 'acc_glasses') {
      ctx.strokeStyle = '#E5C888';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(-12.5, headY - 1, 7.8, 0, Math.PI * 2);
      ctx.moveTo(-4.7, headY - 1);
      ctx.lineTo(4.7, headY - 1);
      ctx.moveTo(20.3, headY - 1);
      ctx.arc(12.5, headY - 1, 7.8, 0, Math.PI * 2);
      ctx.stroke();
    } else if (accessoryId === 'acc_crown') {
      ctx.fillStyle = '#E5C888';
      ctx.beginPath();
      ctx.moveTo(-12, headY - 27);
      ctx.lineTo(-9, headY - 39);
      ctx.lineTo(-2, headY - 32);
      ctx.lineTo(0, headY - 42);
      ctx.lineTo(2, headY - 32);
      ctx.lineTo(9, headY - 39);
      ctx.lineTo(12, headY - 27);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawToy(ctx, toyId) {
    const x = this.toyBall.active ? this.toyBall.x : 78;
    const y = this.toyBall.active ? this.toyBall.y : 18;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.toyBall.spin);
    ctx.fillStyle = toyId === 'toy_bell' ? '#80BCE8' : toyId === 'toy_comet' ? '#E5C888' : '#A292E0';
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'zzz') {
        ctx.fillStyle = '#B7BCD6';
        ctx.font = '600 13px sans-serif';
        ctx.fillText('z', p.x, p.y);
      } else if (p.kind === 'heart') {
        ctx.fillStyle = '#E89AB8';
        ctx.font = `${Math.round(p.size + 4)}px sans-serif`;
        ctx.fillText('♥', p.x, p.y);
      } else if (p.kind === 'crumb') {
        ctx.fillStyle = '#E5C888';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#E5C888';
        this.drawStarShape(ctx, p.x, p.y, 4, p.size * 0.72, p.size * 0.32);
      }
      ctx.restore();
    }
  }

  drawStarShape(ctx, cx, cy, spikes, outerR, innerR) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
    ctx.fill();
  }

  renderMetaUI() {
    const state = store.get();
    const c = state.companion;
    const m = state.mission;
    const isLocked = m?.status === 'active';
    const speciesObj = COMPANIONS.find((x) => x.id === c.activeId) || COMPANIONS[0];

    // Workspace Companion Nameplate
    const focusNameEl = document.getElementById('focus-companion-name');
    const focusStageEl = document.getElementById('focus-companion-stage-badge');
    const focusStateEl = document.getElementById('focus-companion-state');
    const breakBarEl = document.getElementById('focus-break-bar');

    if (focusNameEl) focusNameEl.textContent = c.name;
    if (focusStageEl) {
      focusStageEl.textContent = isLocked
        ? `🔒 ${speciesObj.name}`
        : m?.status === 'completed'
        ? `✦ ${speciesObj.name}`
        : speciesObj.name;
    }
    if (focusStateEl) focusStateEl.textContent = STATE_LABELS[this.state] || STATE_LABELS.idle;
    if (breakBarEl) {
      breakBarEl.classList.toggle('hidden', !['break', 'missionComplete'].includes(this.baseState));
    }

    // Companion Drawer
    const roomTitle = document.getElementById('room-companion-title');
    const lockNotice = document.getElementById('companion-lock-notice');
    const nameInput = document.getElementById('companion-name-input');
    const focusNotice = document.getElementById('room-focus-notice');

    if (roomTitle) roomTitle.textContent = `${c.name} · ${speciesObj.name}`;
    if (lockNotice) {
      if (isLocked) {
        lockNotice.textContent = `🔒 Locked to active mission "${m.name}" (${m.focusedMinutes}/${m.targetMinutes}m). Complete or end the mission to switch companion.`;
        lockNotice.classList.remove('hidden');
      } else {
        lockNotice.classList.add('hidden');
      }
    }
    if (nameInput && document.activeElement !== nameInput) nameInput.value = c.name;
    if (focusNotice) {
      focusNotice.textContent =
        this.baseState === 'focus'
          ? 'Focus session running — companion is resting quietly.'
          : this.baseState === 'missionComplete'
          ? 'Mission complete — free-roam playground mode active!'
          : 'Break & idle mode — playground interactions active.';
    }

    // Companion Selection Roster (disabled/locked when mission is active!)
    const rosterEl = document.getElementById('companion-roster');
    if (rosterEl) {
      rosterEl.innerHTML = COMPANIONS.map((comp) => {
        const active = c.activeId === comp.id;
        const disabled = isLocked && !active;
        return `
          <button class="roster-card ${active ? 'active' : ''} ${disabled ? 'locked' : ''}" data-roster-id="${comp.id}" ${disabled ? 'aria-disabled="true"' : ''}>
            <span class="roster-badge">${getItemSVG(comp.id)}</span>
            <span class="roster-info">
              <div class="roster-name">${comp.name}</div>
              <div class="roster-sub">${active ? (isLocked ? 'Locked to Mission' : 'Active') : disabled ? 'Locked during mission' : `Gait: ${comp.gait}`}</div>
            </span>
          </button>
        `;
      }).join('');
    }

    const eqEl = document.getElementById('equipped-summary');
    if (eqEl) {
      const findName = (id) => COLLECTION_ITEMS.find((i) => i.id === id)?.name || 'None';
      eqEl.innerHTML = `
        <div><strong>Bed:</strong> ${findName(c.equipped.bed)}</div>
        <div><strong>Toy:</strong> ${findName(c.equipped.toy)}</div>
        <div><strong>Accessory:</strong> ${findName(c.equipped.accessory)}</div>
        <div><strong>Decor:</strong> ${findName(c.equipped.decor)}</div>
      `;
    }
  }
}
