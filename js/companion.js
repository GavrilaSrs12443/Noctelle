/* ==========================================================================
   Noctelle — Multi-Companion High-Res Sprite Engine & Smart Asset Manager
   - Supports all 8 official companions with 512x512 (8-frame horizontal) PNG
     sprite sheets driven strictly by each companion's animations.json.
   - Zero fallback to old procedural Canvas 2D characters or emojis.
   - Lazy Loading + Smart Next-State Preloading + Active-Only Memory Release.
   - Exact object-fit: cover normalizedArtwork floor projection from scene.json.
   ========================================================================== */

import { store } from './store.js';
import { COMPANIONS, COLLECTION_ITEMS, getCompanionById, normalizeCompanionId } from './rewards.js';
import { computeBondInfo } from './journey.js';
import { showToast, escapeHTML } from './ui.js';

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

const DEFAULT_ROOM_SCENE = {
  id: 'aurora-sanctuary',
  artworkSize: { width: 1672, height: 941 },
  focalPoint: { x: 0.5, y: 0.54 },
  mobileFocalPoint: { x: 0.5, y: 0.66 },
  spriteHeightRatio: 0.18,
  restingAnchor: { x: 0.5, y: 0.86 },
  walkablePolygon: [
    { x: 0.31, y: 0.79 },
    { x: 0.79, y: 0.79 },
    { x: 0.79, y: 0.94 },
    { x: 0.31, y: 0.94 },
  ],
  walkWaypoints: [
    { x: 0.5, y: 0.86 },
    { x: 0.375, y: 0.865 },
    { x: 0.55, y: 0.915 },
    { x: 0.725, y: 0.865 },
  ],
  playZone: { center: { x: 0.55, y: 0.865 }, radiusX: 0.096, radiusY: 0.039 },
};

function pointInPolygon(px, py, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/* ==========================================================================
   Smart Lazy & Preloading Sprite Asset Manager
   - Loads ONLY active companion's manifest + active clip immediately
   - Preloads likely next-state clips in background to eliminate flickering
   - Releases previous companion's 4096x512 Image references on switch
   ========================================================================== */
class CompanionSpriteManager {
  constructor() {
    this.manifestCache = new Map(); // companionId -> manifest JSON
    this.activeCompanionId = null;
    this.activeSprites = new Map(); // clipName -> HTMLImageElement
    this.loadToken = 0;
  }

  getBasePath(comp) {
    return `./assets/companion/${comp.folder}/`;
  }

  async ensureManifest(comp) {
    if (this.manifestCache.has(comp.id)) {
      return this.manifestCache.get(comp.id);
    }
    const url = `${this.getBasePath(comp)}animations.json`;
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json?.animations) {
          this.manifestCache.set(comp.id, json);
          return json;
        }
      }
    } catch {
      // Network error fallback below
    }
    return null;
  }

  /**
   * Switches active companion and releases previous companion's full-res sprites
   * to keep GPU/RAM footprint tightly bounded.
   */
  async activateCompanion(comp, initialClip, nextClips = []) {
    if (this.activeCompanionId === comp.id) {
      this.requestClip(comp, initialClip);
      nextClips.forEach((c) => this.requestClip(comp, c));
      return this.manifestCache.get(comp.id) || null;
    }

    const token = ++this.loadToken;
    this.releaseActiveSprites();
    this.activeCompanionId = comp.id;

    const manifest = await this.ensureManifest(comp);
    if (token !== this.loadToken || !manifest) return null;

    // 1. Prioritize currently needed clip first
    this.requestClip(comp, initialClip);

    // 2. Smart preload likely next-state clips without blocking initial render
    if (nextClips.length > 0) {
      window.setTimeout(() => {
        if (token !== this.loadToken) return;
        nextClips.forEach((c) => this.requestClip(comp, c));
      }, 120);
    }

    return manifest;
  }

  requestClip(comp, clipName) {
    if (this.activeCompanionId !== comp.id) return null;
    if (this.activeSprites.has(clipName)) {
      return this.activeSprites.get(clipName);
    }
    const manifest = this.manifestCache.get(comp.id);
    const cfg = manifest?.animations?.[clipName];
    if (!cfg?.sprite) return null;

    const img = new Image();
    img.decoding = 'async';
    img.src = `${this.getBasePath(comp)}${cfg.sprite}`;
    this.activeSprites.set(clipName, img);
    return img;
  }

  getReadySprite(compId, clipName) {
    if (this.activeCompanionId !== compId) return null;
    const img = this.activeSprites.get(clipName);
    if (img && img.complete && img.naturalWidth > 0) return img;
    return null;
  }

  getManifest(compId) {
    return this.manifestCache.get(compId) || null;
  }

  releaseActiveSprites() {
    for (const img of this.activeSprites.values()) {
      try {
        img.onload = null;
        img.onerror = null;
        img.src = '';
      } catch {}
    }
    this.activeSprites.clear();
  }

  getLoadedCount() {
    return this.activeSprites.size;
  }
}

export class CompanionEngine {
  constructor({ onNavigateToCollection, playSfx }) {
    this.onNavigateToCollection = onNavigateToCollection;
    this.playSfx = playSfx;
    this.stageEl = document.getElementById('focus-companion-stage');
    this.focusCanvas = document.getElementById('focus-companion-canvas');
    this.roomCanvas = document.getElementById('room-companion-canvas');
    this.focusCtx = this.focusCanvas?.getContext('2d');
    this.roomCtx = this.roomCanvas?.getContext('2d');

    this.spriteMgr = new CompanionSpriteManager();
    this.activeCompId = normalizeCompanionId(store.get().companion.activeId);

    this.state = 'idle';
    this.baseState = 'idle';
    this.stateTimer = 0;
    this.time = 0;
    this.particles = [];
    this.overlayAction = { kind: null, timer: 0 };

    // Room World Scene Integration (loaded dynamically from each room's scene.json)
    this.roomScene = DEFAULT_ROOM_SCENE;
    this.sceneWaypoints = this.buildSceneWaypoints(DEFAULT_ROOM_SCENE);
    this.pos = { sx: 0.50, sy: 0.86, scale: 1.0 };
    this.targetWp = null;
    this.isMoving = false;
    this.facing = 1;
    this.roamWaitTimer = 1.6;

    // Single Animation Controller State
    this.currentClip = 'idle';
    this.clipFrame = 0;
    this.clipElapsedMs = 0;
    this.clipFinished = false;
    this.missionHappyDone = false;
    this.breakSubMode = 'play';
    this.lastFrame = performance.now();
    this.rafId = null;

    // Rolling FPS meter for QA telemetry
    this._fpsFrames = 0;
    this._fpsWindowStart = performance.now();
    this.measuredFps = 60;

    this.bindUI();
    this.syncHomePosition(true);
    this.hydrateMissionBehavior();
    this.syncActiveCompanionAssets();
    this.renderMetaUI();

    window.addEventListener('resize', () => this.applyStagePosition(), { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopLoop();
      } else {
        this.lastFrame = performance.now();
        this.startLoop();
      }
    });

    store.subscribe((_, topic) => {
      if (['companion', 'mission', 'room', 'rewards', 'timer', 'import', 'reset', '*'].includes(topic)) {
        const nextCompId = normalizeCompanionId(store.get().companion.activeId);
        if (nextCompId !== this.activeCompId) {
          this.activeCompId = nextCompId;
          this.clipFrame = 0;
          this.clipElapsedMs = 0;
          this.clipFinished = false;
          this.syncActiveCompanionAssets();
        }
        this.renderMetaUI();
      }
    });

    this.startLoop();
  }

  getActiveCompanion() {
    return getCompanionById(this.activeCompId);
  }

  getNextStatePreloadClips() {
    if (this.state === 'idle' || this.state === 'paused') return ['sleep', 'happy'];
    if (this.state === 'focus' || this.state === 'return') return ['wake', 'idle'];
    if (this.state === 'complete') return ['walk', 'play'];
    if (this.state === 'break') return ['walk', 'play', 'happy', 'sleep'];
    if (this.state === 'missionComplete') return ['happy', 'walk', 'play'];
    return ['idle', 'happy'];
  }

  syncActiveCompanionAssets() {
    const comp = this.getActiveCompanion();
    const desiredClip = this.getDesiredClip();

    // Update fallback preview images immediately to exact species preview PNG (never wrong species!)
    const previewUrl = `./${comp.preview}`;
    const focusPreview = document.getElementById('focus-companion-preview-img');
    const roomPreview = document.getElementById('room-companion-preview-img');
    if (focusPreview) {
      focusPreview.src = previewUrl;
      focusPreview.alt = comp.name;
    }
    if (roomPreview) {
      roomPreview.src = previewUrl;
      roomPreview.alt = comp.name;
    }

    this.spriteMgr.activateCompanion(comp, desiredClip, this.getNextStatePreloadClips());
  }

  getDesiredClip() {
    if (this.isMoving) return 'walk';
    if (this.state === 'complete') return 'wake';
    if (this.state === 'missionComplete' && !this.missionHappyDone) return 'happy';
    if (this.state === 'welcome' || this.state === 'pet') return 'happy';
    if (this.state === 'focus' || this.state === 'return') return 'sleep';
    if (this.state === 'break' || this.state === 'missionComplete') {
      return this.breakSubMode === 'play' ? 'play' : 'idle';
    }
    return 'idle';
  }

  advanceSpriteClip(dt, reducedMotion) {
    const comp = this.getActiveCompanion();
    const desired = this.getDesiredClip();

    if (desired !== this.currentClip) {
      this.currentClip = desired;
      this.clipFrame = 0;
      this.clipElapsedMs = 0;
      this.clipFinished = false;
      this.spriteMgr.requestClip(comp, desired);
      this.getNextStatePreloadClips().forEach((c) => this.spriteMgr.requestClip(comp, c));
    }

    const manifest = this.spriteMgr.getManifest(comp.id);
    const cfg = manifest?.animations?.[this.currentClip];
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
      this.roamWaitTimer = 1.8;
      this.renderMetaUI();
    } else if (clipName === 'happy' && this.state === 'missionComplete') {
      this.missionHappyDone = true;
      this.breakSubMode = 'play';
      this.roamWaitTimer = 1.3;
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

  /* ==================== Room Scene World Integration ==================== */
  buildSceneWaypoints(scene) {
    const poly = scene?.walkablePolygon || DEFAULT_ROOM_SCENE.walkablePolygon;
    const raw = Array.isArray(scene?.walkWaypoints) && scene.walkWaypoints.length
      ? scene.walkWaypoints
      : [scene?.restingAnchor || { x: 0.5, y: 0.86 }];
    const restY = scene?.restingAnchor?.y ?? 0.86;

    const valid = raw
      .filter((pt) => pointInPolygon(pt.x, pt.y, poly))
      .map((pt) => ({
        sx: pt.x,
        sy: pt.y,
        scale: Math.max(0.84, Math.min(1.06, 1 + (pt.y - restY) * 1.15)),
      }));

    if (valid.length > 0) return valid;
    const anchor = scene?.restingAnchor || { x: 0.5, y: 0.86 };
    return [{ sx: anchor.x, sy: anchor.y, scale: 1.0 }];
  }

  setRoomScene(scene) {
    if (!scene) return;
    this.roomScene = scene;
    this.sceneWaypoints = this.buildSceneWaypoints(scene);
    const home = this.getHomeWaypoint();

    if (!['break', 'missionComplete'].includes(this.state)) {
      this.pos = { ...home };
      this.targetWp = null;
      this.isMoving = false;
    } else if (!pointInPolygon(this.pos.sx, this.pos.sy, scene.walkablePolygon)) {
      this.pos = { ...home };
      this.targetWp = null;
      this.isMoving = false;
    }
    this.applyStagePosition();
  }

  getHomeWaypoint() {
    const anchor = this.roomScene?.restingAnchor || DEFAULT_ROOM_SCENE.restingAnchor;
    return { sx: anchor.x, sy: anchor.y, scale: 1.0 };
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
    const poly = this.roomScene?.walkablePolygon;
    if (poly && !pointInPolygon(wp.sx, wp.sy, poly)) {
      wp = this.getHomeWaypoint();
    }
    const dx = wp.sx - this.pos.sx;
    const dy = wp.sy - this.pos.sy;
    if (Math.hypot(dx, dy) < 0.012) {
      this.pos = { ...wp };
      this.targetWp = null;
      this.isMoving = false;
      this.applyStagePosition();
      return;
    }
    this.targetWp = { ...wp };
    this.isMoving = true;
    if (Math.abs(dx) > 0.005) this.facing = dx > 0 ? 1 : -1;
    this.spriteMgr.requestClip(this.getActiveCompanion(), 'walk');
  }

  applyStagePosition() {
    if (!this.stageEl) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw <= 860;
    const scene = this.roomScene || DEFAULT_ROOM_SCENE;
    const artW = scene.artworkSize?.width || 1672;
    const artH = scene.artworkSize?.height || 941;
    const fp = isMobile
      ? (scene.mobileFocalPoint || { x: 0.5, y: 0.66 })
      : (scene.focalPoint || { x: 0.5, y: 0.54 });

    const coverScale = Math.max(vw / artW, vh / artH);
    const renderW = artW * coverScale;
    const renderH = artH * coverScale;
    const offsetX = (vw - renderW) * fp.x;
    const offsetY = (vh - renderH) * fp.y;

    const pxX = offsetX + this.pos.sx * renderW;
    const pxY = offsetY + this.pos.sy * renderH;

    const targetSpritePx = renderH * (scene.spriteHeightRatio || 0.18);
    const baseStageHeight = isMobile ? 148 : 178;
    const ratioScale = targetSpritePx / baseStageHeight;
    const clampedScale = Math.max(
      isMobile ? 0.66 : 0.78,
      Math.min(isMobile ? 0.94 : 1.15, ratioScale * (this.pos.scale || 1))
    );

    const naturalW = Math.max(this.stageEl.offsetWidth || 260, 240);
    const renderedHalfW = Math.min(vw * 0.48, Math.ceil((naturalW * clampedScale) / 2) + 10);
    const minX = isMobile ? renderedHalfW : Math.max(132, renderedHalfW);
    const maxX = Math.max(minX, vw - (isMobile ? renderedHalfW : Math.max(132, renderedHalfW)));
    const safeX = minX >= maxX ? vw / 2 : Math.max(minX, Math.min(maxX, pxX));

    const minBottom = isMobile ? 116 : 78;
    const maxBottom = Math.max(minBottom + 20, Math.round(vh * (isMobile ? 0.36 : 0.38)));
    const rawBottom = vh - pxY;
    const safeBottom = Math.max(minBottom, Math.min(maxBottom, rawBottom));

    this.stageEl.style.left = `${Math.round(safeX)}px`;
    this.stageEl.style.bottom = `${Math.round(safeBottom)}px`;
    this.stageEl.style.transform = `translateX(-50%) scale(${clampedScale.toFixed(3)})`;
  }

  /* ==================== UI Binding & Interactions ==================== */
  bindUI() {
    document.getElementById('focus-companion-btn')?.addEventListener('click', () => this.interact('pet'));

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
      store.update((s) => { s.companion.name = nextName; }, 'companion');
      showToast(`Renamed companion to ${nextName}.`);
    });

    document.getElementById('companion-roster')?.addEventListener('click', (e) => {
      const card = e.target.closest('[data-roster-id]');
      if (!card) return;
      const id = normalizeCompanionId(card.dataset.rosterId);
      const state = store.get();

      if (state.mission?.status === 'active') {
        showToast(`Companion is locked to mission "${state.mission.name}". Complete or end the mission first.`, 'error');
        return;
      }

      if (normalizeCompanionId(state.companion.activeId) === id) return;
      store.update((s) => {
        s.companion.activeId = id;
      }, 'companion');
      const comp = getCompanionById(id);
      showToast(`${comp.name} selected.`);
    });

    document.getElementById('btn-goto-journey')?.addEventListener('click', () => {
      this.onNavigateToCollection?.();
    });

    // Owned Gear compact equip/unequip inside Companion Sanctuary
    document.getElementById('owned-gear-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-equip-gear]');
      if (!btn) return;
      const itemId = btn.dataset.equipGear;
      const item = COLLECTION_ITEMS.find((i) => i.id === itemId);
      if (!item) return;
      store.update((s) => {
        if (s.companion.equipped[item.slot] === item.id && item.slot === 'accessory') {
          s.companion.equipped[item.slot] = 'none';
        } else {
          s.companion.equipped[item.slot] = item.id;
        }
      }, 'companion');
      showToast(`Equipped ${item.name}.`);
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
      this.walkTo(this.getHomeWaypoint());
    } else if (nextState === 'complete') {
      this.state = 'complete';
      this.baseState = 'break';
      this.stateTimer = 2.0;
      this.spawnBurst('star', 10);
      this.roamWaitTimer = 1.8;
    } else if (nextState === 'missionComplete') {
      this.state = 'missionComplete';
      this.baseState = 'missionComplete';
      this.missionHappyDone = false;
      this.stateTimer = 0;
      this.spawnBurst('star', 14);
      this.spawnBurst('heart', 8);
      this.roamWaitTimer = 1.8;
    } else {
      this.state = nextState;
      this.baseState = nextState;
      this.stateTimer = 0;
      if (nextState === 'break') {
        this.breakSubMode = 'play';
        this.roamWaitTimer = 2.0;
      } else if (nextState === 'focus' || nextState === 'idle') {
        this.walkTo(this.getHomeWaypoint());
      }
    }

    const comp = this.getActiveCompanion();
    this.spriteMgr.requestClip(comp, this.getDesiredClip());
    this.getNextStatePreloadClips().forEach((c) => this.spriteMgr.requestClip(comp, c));
    this.renderMetaUI();
  }

  interact(action) {
    const now = performance.now();
    if (this._lastInteractAt && now - this._lastInteractAt < 280) return;
    this._lastInteractAt = now;

    const isFocusing = this.baseState === 'focus';
    const captionEl = document.getElementById('room-state-caption');

    if (isFocusing && action !== 'pet' && action !== 'rest') {
      if (captionEl) captionEl.textContent = 'Resting quietly during focus — full interactions unlock on break or mission completion.';
      this.spawnBurst('heart', 2);
      return;
    }

    if (action === 'pet') {
      this.playSfx?.('pet-reaction');
      if (isFocusing) {
        this.spawnBurst('heart', 3);
      } else {
        this.state = 'pet';
        this.stateTimer = 1.8;
        this.spawnBurst('heart', 6);
      }
    } else if (action === 'greet') {
      this.playSfx?.('pet-reaction');
      this.state = 'pet';
      this.stateTimer = 1.8;
      this.spawnBurst('star', 5);
      this.spawnBurst('heart', 3);
    } else if (action === 'call') {
      // Trigger natural species movement across valid room waypoints
      if (this.sceneWaypoints.length > 1) {
        const others = this.sceneWaypoints.filter(
          (wp) => Math.hypot(wp.sx - this.pos.sx, wp.sy - this.pos.sy) > 0.06
        );
        const pick = others.length
          ? others[Math.floor(Math.random() * others.length)]
          : this.sceneWaypoints[0];
        this.walkTo(pick);
      }
      this.spawnBurst('star', 4);
    } else if (action === 'rest') {
      this.state = 'focus';
      this.stateTimer = isFocusing ? 0 : 4.5;
      this.walkTo(this.getHomeWaypoint());
    } else if (action === 'play') {
      this.playSfx?.('toy-play');
      this.state = this.baseState === 'missionComplete' ? 'missionComplete' : 'break';
      this.missionHappyDone = true;
      this.breakSubMode = 'play';
      this.stateTimer = this.baseState === 'missionComplete' ? 0 : 4.2;
      this.roamWaitTimer = 3.2;
      this.spawnBurst('star', 6);
    } else if (action === 'treat') {
      // Uses happy reaction + treat overlay particles (no dedicated eating sprite claimed)
      this.playSfx?.('pet-reaction');
      this.state = 'pet';
      this.stateTimer = 1.8;
      this.overlayAction = { kind: 'treat', timer: 1.8 };
      this.spawnBurst('crumb', 8);
      this.spawnBurst('heart', 4);
    } else if (action === 'toy') {
      this.playSfx?.('toy-play');
      this.state = this.baseState === 'missionComplete' ? 'missionComplete' : 'break';
      this.missionHappyDone = true;
      this.breakSubMode = 'play';
      this.stateTimer = this.baseState === 'missionComplete' ? 0 : 4.2;
      this.overlayAction = { kind: 'toy', timer: 2.2 };
      this.roamWaitTimer = 3.2;
      this.spawnBurst('star', 7);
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
        vy: kind === 'crumb' ? -12 - Math.random() * 24 : -26 - Math.random() * 34,
        life: 1.0 + Math.random() * 0.6,
        maxLife: 1.6,
        size: 6 + Math.random() * 5,
      });
    }
  }

  /* ==================== Single Efficient rAF Loop ==================== */
  stopLoop() {
    if (!this.rafId) return;
    cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  startLoop() {
    if (this.rafId || document.hidden) return;
    const step = (now) => {
      if (document.hidden) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(step);

      const s = store.get();
      const minInterval = s.performanceMode ? 33 : 16; // ~60fps normal, ~30fps performance mode
      const dtMs = now - this.lastFrame;
      if (dtMs < minInterval - 1) return;
      this.lastFrame = now;

      // Rolling FPS telemetry
      this._fpsFrames += 1;
      if (now - this._fpsWindowStart >= 1000) {
        this.measuredFps = Math.round((this._fpsFrames * 1000) / (now - this._fpsWindowStart));
        this._fpsFrames = 0;
        this._fpsWindowStart = now;
      }

      const dt = Math.min(dtMs / 1000, 0.08);
      this.update(dt, Boolean(s.reducedMotion));
      this.drawActiveCanvases();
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

    if (this.overlayAction.timer > 0) {
      this.overlayAction.timer = Math.max(0, this.overlayAction.timer - dt);
      if (this.overlayAction.timer === 0) this.overlayAction.kind = null;
    }

    if (this.state === 'focus' && !reducedMotion && Math.random() < dt * 0.5) {
      this.particles.push({
        kind: 'zzz',
        x: 38 + (Math.random() - 0.5) * 10,
        y: -52,
        vx: 9,
        vy: -15,
        life: 2.3,
        maxLife: 2.3,
        size: 13,
      });
    }

    // Autonomous Waypoint Roaming during Break & Mission Complete Free-Roam
    const canAutoRoam =
      this.state === 'break' || (this.state === 'missionComplete' && this.missionHappyDone);
    if (canAutoRoam && !reducedMotion && !this.isMoving) {
      this.roamWaitTimer -= dt;
      if (this.roamWaitTimer <= 0 && this.sceneWaypoints.length > 0) {
        const nextWp = this.sceneWaypoints[Math.floor(Math.random() * this.sceneWaypoints.length)];
        this.walkTo(nextWp);
        this.breakSubMode = Math.random() > 0.35 ? 'play' : 'idle';
        this.roamWaitTimer = this.state === 'missionComplete' ? 2.4 + Math.random() * 1.6 : 3.2 + Math.random() * 2.0;
      }
    }

    // Advance manifest-driven sprite sheet frame clock
    this.advanceSpriteClip(dt, reducedMotion);

    // Smooth Waypoint Locomotion using species-specific speed
    if (this.isMoving && this.targetWp && !reducedMotion) {
      const comp = this.getActiveCompanion();
      const dx = this.targetWp.sx - this.pos.sx;
      const dy = this.targetWp.sy - this.pos.sy;
      const dist = Math.hypot(dx, dy);
      const speed = comp.speed || 0.1;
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

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'crumb') p.vy += 65 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  /* ==================== High-Res Sprite Sheet Renderer (All 8 Species) ==================== */
  drawActiveCanvases() {
    const comp = this.getActiveCompanion();
    const manifest = this.spriteMgr.getManifest(comp.id);
    const spriteImg = this.spriteMgr.getReadySprite(comp.id, this.currentClip);
    const spriteReady = Boolean(spriteImg && manifest);

    const previewImg = document.getElementById('focus-companion-preview-img');
    const roomPreviewImg = document.getElementById('room-companion-preview-img');
    if (previewImg) previewImg.classList.toggle('hidden', spriteReady);
    if (roomPreviewImg) roomPreviewImg.classList.toggle('hidden', spriteReady);

    if (this.focusCtx) {
      if (spriteReady) {
        this.renderSprite(this.focusCtx, this.focusCanvas.width, this.focusCanvas.height, spriteImg, manifest, comp, false);
      } else {
        this.renderParticlesOnly(this.focusCtx, this.focusCanvas.width, this.focusCanvas.height);
      }
    }

    const roomView = document.getElementById('view-companion');
    if (this.roomCtx && roomView?.classList.contains('active')) {
      if (spriteReady) {
        this.renderSprite(this.roomCtx, this.roomCanvas.width, this.roomCanvas.height, spriteImg, manifest, comp, true);
      } else {
        this.renderParticlesOnly(this.roomCtx, this.roomCanvas.width, this.roomCanvas.height);
      }
    }
  }

  renderSprite(ctx, w, h, img, manifest, comp, isRoom) {
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const fw = manifest.frameWidth || 512;
    const fh = manifest.frameHeight || 512;
    const ax = manifest.anchor?.x ?? 256;
    const ay = manifest.anchor?.y ?? 430;

    const frameCount = Math.max(1, Math.floor(img.naturalWidth / fw));
    const safeFrame = this.clipFrame % frameCount;
    const sx = safeFrame * fw;

    const drawSize = isRoom ? h * 0.86 : h * 0.98;
    const scale = drawSize / fh;
    const footX = w / 2;
    const footY = isRoom ? h * 0.84 : h * 0.90;

    // Gentle species-appropriate vertical lift ONLY for airborne gliders while moving
    const isAirborne = this.isMoving && (comp.gait === 'flutter' || comp.gait === 'flight');
    const liftY = isAirborne ? -10 - Math.sin(this.time * 7.5) * 6 : 0;

    // Soft grounded contact shadow
    ctx.save();
    ctx.fillStyle = isAirborne ? 'rgba(6, 8, 22, 0.24)' : 'rgba(6, 8, 22, 0.36)';
    ctx.beginPath();
    ctx.ellipse(
      footX,
      footY - 4,
      drawSize * (isAirborne ? 0.22 : 0.28),
      drawSize * 0.055,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(footX, footY + liftY);
    if (this.facing === -1 && this.currentClip === 'walk') {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      img,
      sx,
      0,
      fw,
      fh,
      -ax * scale,
      -ay * scale,
      fw * scale,
      fh * scale
    );
    ctx.restore();

    this.drawActionOverlays(ctx, w, h, isRoom);
  }

  renderParticlesOnly(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    this.drawActionOverlays(ctx, w, h, false);
  }

  drawActionOverlays(ctx, w, h, isRoom) {
    const cx = w / 2;
    const cy = isRoom ? h * 0.56 : h * 0.58;
    const s = isRoom ? 1.45 : 1.05;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);

    // Subtle treat / toy overlay accent without modifying companion sprite
    if (this.overlayAction.kind === 'treat' && this.overlayAction.timer > 0) {
      const a = Math.min(1, this.overlayAction.timer);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#F2C777';
      ctx.beginPath();
      ctx.arc(52, 24 - (1.8 - this.overlayAction.timer) * 8, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF3D4';
      ctx.beginPath();
      ctx.arc(49, 21 - (1.8 - this.overlayAction.timer) * 8, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.overlayAction.kind === 'toy' && this.overlayAction.timer > 0) {
      const a = Math.min(1, this.overlayAction.timer);
      const bob = Math.abs(Math.sin(this.time * 8)) * 14;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#B8A6F2';
      ctx.beginPath();
      ctx.arc(-54, 24 - bob, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Soft floating hearts, stars, treat crumbs & sleep zzz
    for (const p of this.particles) {
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = alpha;
      if (p.kind === 'heart') {
        ctx.fillStyle = '#ED9FB9';
        this.drawMiniHeart(ctx, p.x, p.y, p.size * 0.75);
      } else if (p.kind === 'star') {
        ctx.fillStyle = '#E5C888';
        this.drawMiniStar(ctx, p.x, p.y, p.size * 0.7);
      } else if (p.kind === 'crumb') {
        ctx.fillStyle = '#F2C777';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.36, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'zzz') {
        ctx.fillStyle = 'rgba(215, 224, 250, 0.85)';
        ctx.font = `600 ${Math.round(p.size)}px Outfit, sans-serif`;
        ctx.fillText('z', p.x, p.y);
      }
    }
    ctx.restore();
  }

  drawMiniHeart(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.6);
    ctx.bezierCurveTo(x - r, y, x - r, y - r * 0.8, x, y - r * 0.2);
    ctx.bezierCurveTo(x + r, y - r * 0.8, x + r, y, x, y + r * 0.6);
    ctx.fill();
  }

  drawMiniStar(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      ctx.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r);
      ctx.lineTo(x + Math.cos(ang + Math.PI / 4) * (r * 0.36), y + Math.sin(ang + Math.PI / 4) * (r * 0.36));
    }
    ctx.closePath();
    ctx.fill();
  }

  /* ==================== Companion Sanctuary & Workspace UI ==================== */
  renderMetaUI() {
    const s = store.get();
    const comp = this.getActiveCompanion();
    const missionActive = s.mission?.status === 'active';

    const nameEl = document.getElementById('focus-companion-name');
    const stageBadge = document.getElementById('focus-companion-stage-badge');
    const stateEl = document.getElementById('focus-companion-state');
    if (nameEl) nameEl.textContent = s.companion.name || 'Lumi';
    if (stageBadge) stageBadge.textContent = missionActive ? `✦ ${comp.name} (Locked)` : `✦ ${comp.name}`;
    if (stateEl) stateEl.textContent = STATE_LABELS[this.state] || STATE_LABELS.idle;

    const breakBar = document.getElementById('focus-break-bar');
    if (breakBar) {
      breakBar.classList.toggle('hidden', !['break', 'missionComplete'].includes(this.baseState));
    }

    const roomTitle = document.getElementById('room-companion-title');
    if (roomTitle) roomTitle.textContent = `${s.companion.name || 'Lumi'} · ${comp.name}`;

    const bondChip = document.getElementById('companion-bond-chip');
    if (bondChip) {
      const compMins = (s.sessions || [])
        .filter((sess) => sess.companionId && normalizeCompanionId(sess.companionId) === comp.id)
        .reduce((acc, sess) => acc + Math.max(0, sess.durationMinutes || 0), 0);
      const bond = computeBondInfo(compMins);
      bondChip.textContent = `Lv. ${bond.level} · ${bond.status}`;
    }

    const stateCaption = document.getElementById('room-state-caption');
    if (stateCaption) {
      stateCaption.textContent = STATE_LABELS[this.state] || STATE_LABELS.idle;
    }

    const nameInput = document.getElementById('companion-name-input');
    if (nameInput && document.activeElement !== nameInput) {
      nameInput.value = s.companion.name || 'Lumi';
    }

    const lockBanner = document.getElementById('companion-lock-notice');
    if (lockBanner) {
      if (missionActive) {
        lockBanner.textContent = `Locked to mission "${s.mission.name}" (${s.mission.focusedMinutes}/${s.mission.targetMinutes}m). Complete or end the mission to switch companions.`;
        lockBanner.classList.remove('hidden');
      } else {
        lockBanner.classList.add('hidden');
      }
    }

    // Companion Sanctuary Roster (8 Official Companions with Real Thumbnail Artwork)
    const roster = document.getElementById('companion-roster');
    if (roster) {
      roster.innerHTML = COMPANIONS.map((c) => {
        const active = c.id === comp.id;
        const lockedByMission = missionActive && !active;
        return `
          <button
            class="roster-card ${active ? 'active' : ''} ${lockedByMission ? 'locked' : ''}"
            data-roster-id="${escapeHTML(c.id)}"
            aria-pressed="${active}"
            ${lockedByMission ? 'title="Finish or end your active mission to switch companions"' : `title="Select ${escapeHTML(c.name)}"`}
          >
            <div class="roster-thumb-wrap">
              <img class="roster-thumb-img" src="./${escapeHTML(c.thumbnail)}" alt="${escapeHTML(c.name)}" loading="lazy" decoding="async" />
              ${active ? '<span class="roster-active-dot" aria-hidden="true"></span>' : ''}
            </div>
            <span class="roster-name">${escapeHTML(c.name)}</span>
            <span class="roster-gait">${lockedByMission ? 'Mission Locked' : escapeHTML(c.gaitLabel)}</span>
          </button>
        `;
      }).join('');
    }

    // Compact Owned Gear inventory (preserves all owned items & equipment without shop bloat)
    const gearEl = document.getElementById('owned-gear-list');
    if (gearEl) {
      const ownedIds = s.rewards?.ownedItems || ['bed_cloud', 'toy_yarn', 'decor_lantern'];
      const eq = s.companion.equipped || {};
      const ownedItems = COLLECTION_ITEMS.filter((i) => ownedIds.includes(i.id));
      gearEl.innerHTML = ownedItems.length
        ? ownedItems
            .map((item) => {
              const isEquipped = eq[item.slot] === item.id;
              return `
                <button class="owned-gear-chip ${isEquipped ? 'equipped' : ''}" data-equip-gear="${escapeHTML(item.id)}" aria-pressed="${isEquipped}">
                  <span class="owned-gear-name">${escapeHTML(item.name)}</span>
                  <span class="owned-gear-meta">${escapeHTML(item.slot)}${isEquipped ? ' · Active' : ''}</span>
                </button>
              `;
            })
            .join('')
        : `<div class="setting-desc">No owned gear yet.</div>`;
    }

    // Sync Mission companion dropdown
    const compSel = document.getElementById('mission-companion-select');
    if (compSel && document.activeElement !== compSel) {
      compSel.value = comp.id;
    }
  }

  getPerfStats() {
    return {
      activeCompanionId: this.activeCompId,
      currentClip: this.currentClip,
      loadedSpriteSheets: this.spriteMgr.getLoadedCount(),
      cachedManifests: this.spriteMgr.manifestCache.size,
      measuredFps: this.measuredFps,
      state: this.state,
    };
  }
}
