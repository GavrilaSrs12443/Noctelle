/* ==========================================================================
   Noctelle — Free Room Library Engine (Room Expansion Pack V1)
   - Reads assets/room/rooms.json (10 original 16:9 rooms, 100% free)
   - Loads each room's scene.json (focal points, restingAnchor, walkablePolygon,
     walkWaypoints, playZone, spriteHeightRatio, animationHints)
   - Smooth dual-buffer WebP crossfade without moving the static artwork
   - Dark / Light UI Theme stays strictly independent of room background
   - Supports Live Preview + Apply without interrupting timer, mission, or music
   ========================================================================== */

import { store } from './store.js';
import { escapeHTML, showToast } from './ui.js';

const ROOMS_MANIFEST_URL = './assets/room/rooms.json';

export const ROOM_CATEGORIES = ['All Rooms', 'Cozy', 'Fantasy', 'Nature', 'Celestial', 'Adventure'];

export const LAMP_COLORS = [
  { id: 'amber', name: 'Warm Amber', hex: '#F3C97B', glow: 'rgba(243, 201, 123, 0.30)' },
  { id: 'lavender', name: 'Lavender Mist', hex: '#B49CF2', glow: 'rgba(180, 156, 242, 0.28)' },
  { id: 'moonlight', name: 'Moonlight Blue', hex: '#86C7F2', glow: 'rgba(134, 199, 242, 0.26)' },
  { id: 'rose', name: 'Rose Dusk', hex: '#ED9FB9', glow: 'rgba(237, 159, 185, 0.26)' },
];

export const LIGHTING_PRESETS = [
  { id: 'cozy', name: 'Cozy Study', desc: 'Balanced natural lighting' },
  { id: 'dim', name: 'Midnight Dim', desc: 'Deep quiet contrast for late-night work' },
  { id: 'bright', name: 'Clear Studio', desc: 'Soft lifted ambient room brightness' },
  { id: 'focusGlow', name: 'Focus Aura', desc: 'Softened edges with focused vignette' },
];

const FALLBACK_ROOMS = [
  {
    id: 'aurora-sanctuary',
    name: 'Aurora Sanctuary',
    category: 'Celestial',
    description: 'Moonlit sanctuary with lavender textiles and a panoramic aurora window.',
    free: true,
    background: 'assets/room/aurora-sanctuary/background.webp',
    thumbnail: 'assets/room/aurora-sanctuary/thumbnail.webp',
    scene: 'assets/room/aurora-sanctuary/scene.json',
    variants: [
      { id: 'dawn', name: 'Lavender Dawn', background: 'assets/room/aurora-sanctuary/background-day.webp' },
    ],
  },
  {
    id: 'whispering-cottage',
    name: 'Whispering Cottage',
    category: 'Cozy',
    description: 'Sunlit countryside cottage, wildflowers and open meadows.',
    free: true,
    background: 'assets/room/whispering-cottage/background.webp',
    thumbnail: 'assets/room/whispering-cottage/thumbnail.webp',
    scene: 'assets/room/whispering-cottage/scene.json',
  },
  {
    id: 'enchanted-library',
    name: 'Enchanted Library',
    category: 'Fantasy',
    description: 'Moonlit enchanted library, arched windows and golden candles.',
    free: true,
    background: 'assets/room/enchanted-library/background.webp',
    thumbnail: 'assets/room/enchanted-library/thumbnail.webp',
    scene: 'assets/room/enchanted-library/scene.json',
  },
  {
    id: 'forest-hideaway',
    name: 'Forest Hideaway',
    category: 'Nature',
    description: 'A woodland treehouse with lanterns and a soft woodland rug.',
    free: true,
    background: 'assets/room/forest-hideaway/background.webp',
    thumbnail: 'assets/room/forest-hideaway/thumbnail.webp',
    scene: 'assets/room/forest-hideaway/scene.json',
  },
  {
    id: 'celestial-observatory',
    name: 'Celestial Observatory',
    category: 'Celestial',
    description: 'A midnight observatory beneath an immense star-filled dome.',
    free: true,
    background: 'assets/room/celestial-observatory/background.webp',
    thumbnail: 'assets/room/celestial-observatory/thumbnail.webp',
    scene: 'assets/room/celestial-observatory/scene.json',
  },
  {
    id: 'midnight-express',
    name: 'Midnight Express',
    category: 'Adventure',
    description: 'A cozy night train with rainy windows and a broad carpeted aisle.',
    free: true,
    background: 'assets/room/midnight-express/background.webp',
    thumbnail: 'assets/room/midnight-express/thumbnail.webp',
    scene: 'assets/room/midnight-express/scene.json',
  },
  {
    id: 'secret-conservatory',
    name: 'Secret Conservatory',
    category: 'Nature',
    description: 'Sunlit glasshouse study surrounded by blossoms and greenery.',
    free: true,
    background: 'assets/room/secret-conservatory/background.webp',
    thumbnail: 'assets/room/secret-conservatory/thumbnail.webp',
    scene: 'assets/room/secret-conservatory/scene.json',
  },
  {
    id: 'underwater-sanctuary',
    name: 'Underwater Sanctuary',
    category: 'Adventure',
    description: 'Dreamy study under deep blue ocean and glowing marine life.',
    free: true,
    background: 'assets/room/underwater-sanctuary/background.webp',
    thumbnail: 'assets/room/underwater-sanctuary/thumbnail.webp',
    scene: 'assets/room/underwater-sanctuary/scene.json',
  },
  {
    id: 'cloud-kingdom',
    name: 'Cloud Kingdom',
    category: 'Fantasy',
    description: 'A lavender tower above floating islands, golden clouds and a sunset.',
    free: true,
    background: 'assets/room/cloud-kingdom/background.webp',
    thumbnail: 'assets/room/cloud-kingdom/thumbnail.webp',
    scene: 'assets/room/cloud-kingdom/scene.json',
  },
  {
    id: 'witch-atelier',
    name: "Little Witch's Atelier",
    category: 'Fantasy',
    description: 'Autumn moonlight, glowing potions and a warm magical workshop.',
    free: true,
    background: 'assets/room/witch-atelier/background.webp',
    thumbnail: 'assets/room/witch-atelier/thumbnail.webp',
    scene: 'assets/room/witch-atelier/scene.json',
  },
  {
    id: 'emerald-citadel',
    name: 'Emerald Citadel',
    category: 'Fantasy',
    description: 'An emerald-lit fantasy study chamber with an open central carpet.',
    free: true,
    background: 'assets/room/emerald-citadel/background.webp',
    thumbnail: 'assets/room/emerald-citadel/thumbnail.webp',
    scene: 'assets/room/emerald-citadel/scene.json',
  },
];

const DEFAULT_SCENE = {
  schemaVersion: 1,
  id: 'aurora-sanctuary',
  coordinateSpace: 'normalizedArtwork',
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
  animationHints: ['auroraGlow', 'starlight', 'warmLamp'],
};

export class SanctuaryRoomEngine {
  constructor({ onSceneChange } = {}) {
    this.onSceneChange = onSceneChange;
    this.stageEl = document.getElementById('sanctuary-room-layer');
    this.rooms = [...FALLBACK_ROOMS];
    this.sceneCache = new Map();
    this.activeCategory = 'All Rooms';
    this.previewRoomId = null;
    this.previewVariantId = null;
    this.activeBuffer = 'a';
    this.currentDisplayedBg = '';
    this.currentScene = DEFAULT_SCENE;

    const initialRoom = this.getRoomById(this.getSavedRoomId());
    const initialBg = this.getBackgroundSrc(initialRoom, this.getSavedVariantId());
    this.currentDisplayedBg = initialBg;

    if (this.stageEl) {
      this.stageEl.innerHTML = `
        <img id="room-bg-a" class="room-art-img is-visible" src="${escapeHTML(initialBg)}" alt="" decoding="async" />
        <img id="room-bg-b" class="room-art-img" src="" alt="" decoding="async" />
      `;
    }

    this.bgA = document.getElementById('room-bg-a');
    this.bgB = document.getElementById('room-bg-b');

    window.addEventListener('resize', () => this.applyFocalPoint(), { passive: true });
    this.bindUI();
    this.loadCatalog();

    store.subscribe((_, topic) => {
      if (['room', 'appearance', 'timer', 'import', 'reset', '*'].includes(topic)) {
        this.syncStyling();
        if (topic === 'import' || topic === 'reset') {
          this.previewRoomId = null;
          this.previewVariantId = null;
          this.displayRoom(this.getSavedRoomId(), this.getSavedVariantId());
          this.renderLibraryUI();
        }
      }
    });
  }

  getSavedRoomId() {
    const id = store.get().room?.activeRoomId;
    return this.rooms.some((r) => r.id === id) ? id : 'aurora-sanctuary';
  }

  getSavedVariantId() {
    return store.get().room?.activeVariantId || null;
  }

  getRoomById(id) {
    return this.rooms.find((r) => r.id === id) || this.rooms[0];
  }

  getBackgroundSrc(room, variantId = null) {
    if (variantId && Array.isArray(room.variants)) {
      const v = room.variants.find((x) => x.id === variantId);
      if (v?.background) return `./${v.background}`;
    }
    return `./${room.background}`;
  }

  async loadCatalog() {
    try {
      const res = await fetch(ROOMS_MANIFEST_URL);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.rooms) && data.rooms.length > 0) {
          this.rooms = data.rooms.map((r) => ({ ...r, free: true }));
        }
      }
    } catch {
      // Keep FALLBACK_ROOMS mirror
    }

    await this.displayRoom(this.getSavedRoomId(), this.getSavedVariantId());
    this.syncStyling();
    this.renderLibraryUI();
  }

  async loadScene(room) {
    if (this.sceneCache.has(room.id)) {
      return this.sceneCache.get(room.id);
    }
    try {
      const res = await fetch(`./${room.scene}`);
      if (res.ok) {
        const scene = await res.json();
        this.sceneCache.set(room.id, scene);
        return scene;
      }
    } catch {
      // Fallback to default scene
    }
    return { ...DEFAULT_SCENE, id: room.id };
  }

  applyFocalPoint() {
    const isMobile = window.innerWidth <= 860;
    const fp = isMobile
      ? (this.currentScene?.mobileFocalPoint || { x: 0.5, y: 0.66 })
      : (this.currentScene?.focalPoint || { x: 0.5, y: 0.54 });
    const pos = `${(fp.x * 100).toFixed(2)}% ${(fp.y * 100).toFixed(2)}%`;
    if (this.bgA) this.bgA.style.objectPosition = pos;
    if (this.bgB) this.bgB.style.objectPosition = pos;
  }

  async displayRoom(roomId, variantId = null) {
    const room = this.getRoomById(roomId);
    const nextSrc = this.getBackgroundSrc(room, variantId);
    const scene = await this.loadScene(room);
    this.currentScene = scene;

    // Crossfade between A and B image buffers cleanly without moving background
    if (this.currentDisplayedBg !== nextSrc && this.bgA && this.bgB) {
      const incoming = this.activeBuffer === 'a' ? this.bgB : this.bgA;
      const outgoing = this.activeBuffer === 'a' ? this.bgA : this.bgB;

      const swap = () => {
        this.applyFocalPoint();
        incoming.classList.add('is-visible');
        outgoing.classList.remove('is-visible');
        this.activeBuffer = this.activeBuffer === 'a' ? 'b' : 'a';
        this.currentDisplayedBg = nextSrc;
      };

      incoming.onload = swap;
      incoming.src = nextSrc;
      if (incoming.complete && incoming.naturalWidth > 0) {
        incoming.onload = null;
        swap();
      }
    } else {
      this.applyFocalPoint();
    }

    document.documentElement.setAttribute('data-room-id', room.id);
    this.onSceneChange?.(room, scene);
  }

  /* ==================== Live Preview & Apply ==================== */
  async previewRoom(roomId, variantId = null) {
    this.previewRoomId = roomId;
    this.previewVariantId = variantId;
    await this.displayRoom(roomId, variantId);
    this.renderLibraryUI();
  }

  async applyRoom(roomId = null, variantId = null) {
    const targetId = roomId || this.previewRoomId || this.getSavedRoomId();
    const targetVar = roomId !== null ? variantId : (this.previewRoomId ? this.previewVariantId : this.getSavedVariantId());
    const room = this.getRoomById(targetId);

    this.previewRoomId = null;
    this.previewVariantId = null;

    store.update((s) => {
      s.room.activeRoomId = room.id;
      s.room.activeVariantId = targetVar || null;
    }, 'room');

    await this.displayRoom(room.id, targetVar);
    this.renderLibraryUI();
    showToast(`Room applied: ${room.name}`);
  }

  async cancelPreview() {
    if (!this.previewRoomId) return;
    this.previewRoomId = null;
    this.previewVariantId = null;
    await this.displayRoom(this.getSavedRoomId(), this.getSavedVariantId());
    this.renderLibraryUI();
  }

  /* ==================== Lighting & Styling Sync ==================== */
  syncStyling() {
    const s = store.get();
    const room = s.room || { lampColor: 'amber', lightingPreset: 'cozy' };
    const lamp = LAMP_COLORS.find((l) => l.id === room.lampColor) || LAMP_COLORS[0];

    const root = document.documentElement;
    root.style.setProperty('--lamp-hex', lamp.hex);
    root.style.setProperty('--lamp-glow', lamp.glow);
    root.setAttribute('data-lighting', room.lightingPreset || 'cozy');

    const isBreak = s.timer?.phase && s.timer.phase !== 'focus';
    root.setAttribute('data-break-glow', isBreak ? 'true' : 'false');
  }

  /* ==================== Room Library UI ==================== */
  bindUI() {
    document.getElementById('room-category-tabs')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-room-cat]');
      if (!btn) return;
      this.activeCategory = btn.dataset.roomCat;
      this.renderLibraryUI();
    });

    document.getElementById('room-library-grid')?.addEventListener('click', (e) => {
      const applyBtn = e.target.closest('[data-apply-room]');
      if (applyBtn) {
        e.stopPropagation();
        const id = applyBtn.dataset.applyRoom;
        const variant = id === this.previewRoomId ? this.previewVariantId : null;
        this.applyRoom(id, variant);
        return;
      }

      const card = e.target.closest('[data-preview-room]');
      if (card) {
        const id = card.dataset.previewRoom;
        this.previewRoom(id, id === this.getSavedRoomId() ? this.getSavedVariantId() : null);
      }
    });

    document.getElementById('room-preview-bar')?.addEventListener('click', (e) => {
      if (e.target.closest('#btn-apply-preview-room')) {
        this.applyRoom();
      } else if (e.target.closest('#btn-cancel-preview-room')) {
        this.cancelPreview();
      } else {
        const varBtn = e.target.closest('[data-room-variant]');
        if (varBtn) {
          const v = varBtn.dataset.roomVariant || null;
          const targetRoom = this.previewRoomId || this.getSavedRoomId();
          this.previewRoom(targetRoom, v || null);
        }
      }
    });

    document.getElementById('room-lamp-swatches')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lamp-id]');
      if (!btn) return;
      store.update((s) => { s.room.lampColor = btn.dataset.lampId; }, 'room');
      this.renderLightingControls();
    });

    document.getElementById('room-lighting-swatches')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lighting-id]');
      if (!btn) return;
      store.update((s) => { s.room.lightingPreset = btn.dataset.lightingId; }, 'room');
      this.renderLightingControls();
    });
  }

  renderLibraryUI() {
    const savedId = this.getSavedRoomId();
    const savedVar = this.getSavedVariantId();
    const viewingId = this.previewRoomId || savedId;
    const viewingVar = this.previewRoomId ? this.previewVariantId : savedVar;
    const viewingRoom = this.getRoomById(viewingId);
    const hasPendingPreview = Boolean(
      this.previewRoomId &&
      (this.previewRoomId !== savedId || (this.previewVariantId || null) !== (savedVar || null))
    );

    // 1. Category Filter Tabs
    const catBar = document.getElementById('room-category-tabs');
    if (catBar) {
      catBar.innerHTML = ROOM_CATEGORIES.map((cat) => {
        const active = cat === this.activeCategory;
        return `<button class="room-cat-tab ${active ? 'active' : ''}" role="tab" aria-selected="${active}" data-room-cat="${escapeHTML(cat)}">${escapeHTML(cat)}</button>`;
      }).join('');
    }

    // 2. Preview / Apply Sticky Action Bar
    const previewBar = document.getElementById('room-preview-bar');
    if (previewBar && viewingRoom) {
      const variantButtons = Array.isArray(viewingRoom.variants) && viewingRoom.variants.length
        ? `
          <div class="room-variant-row">
            <button class="room-variant-btn ${!viewingVar ? 'active' : ''}" data-room-variant="">Midnight</button>
            ${viewingRoom.variants
              .map((v) => `<button class="room-variant-btn ${viewingVar === v.id ? 'active' : ''}" data-room-variant="${escapeHTML(v.id)}">${escapeHTML(v.name)}</button>`)
              .join('')}
          </div>
        `
        : '';

      previewBar.innerHTML = `
        <div class="room-preview-meta">
          <div class="room-preview-title-row">
            <strong>${escapeHTML(viewingRoom.name)}</strong>
            <span class="room-cat-label">${escapeHTML(viewingRoom.category)}</span>
          </div>
          <div class="setting-desc">${escapeHTML(viewingRoom.description)}</div>
          ${variantButtons}
        </div>
        <div class="room-preview-actions">
          ${
            hasPendingPreview
              ? `<button id="btn-apply-preview-room" class="btn btn-primary btn-sm">Apply Room</button>
                 <button id="btn-cancel-preview-room" class="btn btn-tertiary btn-sm">Revert</button>`
              : `<span class="room-applied-tag">Active Room</span>`
          }
        </div>
      `;
    }

    // 3. Room Grid (16:9 Thumbnail Artwork Cards — 100% Free)
    const grid = document.getElementById('room-library-grid');
    if (grid) {
      const filtered = this.activeCategory === 'All Rooms'
        ? this.rooms
        : this.rooms.filter((r) => r.category === this.activeCategory);

      grid.innerHTML = filtered
        .map((room) => {
          const isSaved = room.id === savedId;
          const isPreview = this.previewRoomId === room.id && room.id !== savedId;
          const statusLabel = isPreview ? 'Preview' : isSaved ? 'Active' : '';
          return `
            <article class="room-card ${isSaved ? 'is-selected' : ''} ${isPreview ? 'is-previewing' : ''}" data-preview-room="${escapeHTML(room.id)}" tabindex="0" role="button" aria-label="Preview ${escapeHTML(room.name)}">
              <div class="room-thumb-wrap">
                <img class="room-thumb-img" src="./${escapeHTML(room.thumbnail)}" alt="${escapeHTML(room.name)}" loading="lazy" decoding="async" />
                ${statusLabel ? `<span class="room-status-tag ${isPreview ? 'preview' : ''}">${statusLabel}</span>` : ''}
              </div>
              <div class="room-card-footer">
                <div class="room-card-info">
                  <div class="room-card-name">${escapeHTML(room.name)}</div>
                  <div class="room-card-cat">${escapeHTML(room.category)}</div>
                </div>
                <button class="btn ${isSaved && !hasPendingPreview ? 'btn-tertiary' : 'btn-secondary'} btn-sm room-apply-btn" data-apply-room="${escapeHTML(room.id)}">
                  ${isSaved ? 'Applied' : 'Apply'}
                </button>
              </div>
            </article>
          `;
        })
        .join('');

      // Keyboard Enter/Space preview accessibility on room cards
      grid.querySelectorAll('.room-card').forEach((card) => {
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.previewRoom(card.dataset.previewRoom, null);
          }
        });
      });
    }

    this.renderLightingControls();
  }

  renderLightingControls() {
    const s = store.get();
    const room = s.room || { lightingPreset: 'cozy' };

    const lightEl = document.getElementById('room-lighting-swatches');
    if (lightEl) {
      lightEl.innerHTML = LIGHTING_PRESETS.map(
        (p) => `
        <button class="swatch-btn ${p.id === room.lightingPreset ? 'active' : ''}" data-lighting-id="${p.id}" title="${p.desc}">
          <span>${p.name}</span>
        </button>`
      ).join('');
    }
  }
}
