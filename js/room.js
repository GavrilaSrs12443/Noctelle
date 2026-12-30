/* ==========================================================================
   Noctelle V3 — Scene-First 2.5D Cozy Celestial Sanctuary Room Engine
   Architectural SVG room with true transparent panoramic window cutout,
   live atmospheric sky bleed-through, customizable lamp colors, lighting
   presets, camera framing, and physical in-room decor rendering.
   ========================================================================== */

import { store } from './store.js';

export const LAMP_COLORS = [
  { id: 'amber', name: 'Warm Amber', hex: '#F3C97B', glow: 'rgba(243, 201, 123, 0.34)' },
  { id: 'lavender', name: 'Lavender Mist', hex: '#B49CF2', glow: 'rgba(180, 156, 242, 0.32)' },
  { id: 'moonlight', name: 'Moonlight Blue', hex: '#86C7F2', glow: 'rgba(134, 199, 242, 0.3)' },
  { id: 'rose', name: 'Rose Dusk', hex: '#ED9FB9', glow: 'rgba(237, 159, 185, 0.3)' },
];

export const LIGHTING_PRESETS = [
  { id: 'cozy', name: 'Cozy Study', desc: 'Balanced warm lamp & twilight sky' },
  { id: 'dim', name: 'Midnight Dim', desc: 'Deep quiet contrast for late-night work' },
  { id: 'bright', name: 'Clear Studio', desc: 'Soft lifted ambient room lighting' },
  { id: 'focusGlow', name: 'Focus Aura', desc: 'Softened edges with focused desk glow' },
];

export const CAMERA_VIEWS = [
  { id: 'wide', name: 'Wide Sanctuary' },
  { id: 'desk', name: 'Desk Nook' },
  { id: 'window', name: 'Window Seat' },
];

export const COMPANION_SPOTS = [
  { id: 'rug', name: 'Cozy Rug' },
  { id: 'window', name: 'Window Seat' },
  { id: 'desk', name: 'Desk Nook' },
];

function buildRoomSVG() {
  return `
  <svg class="sanctuary-svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <!-- Wall & Wood Gradients driven by CSS custom properties -->
      <linearGradient id="wall-back" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--room-wall-top)"/>
        <stop offset="100%" stop-color="var(--room-wall-bot)"/>
      </linearGradient>
      <linearGradient id="wall-left" x1="0" y1="0" x2="1" y2="0.4">
        <stop offset="0%" stop-color="var(--room-side-dark)"/>
        <stop offset="100%" stop-color="var(--room-wall-bot)"/>
      </linearGradient>
      <linearGradient id="wall-right" x1="1" y1="0" x2="0" y2="0.4">
        <stop offset="0%" stop-color="var(--room-side-dark)"/>
        <stop offset="100%" stop-color="var(--room-wall-bot)"/>
      </linearGradient>
      <linearGradient id="floor-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--room-floor-far)"/>
        <stop offset="100%" stop-color="var(--room-floor-near)"/>
      </linearGradient>
      <linearGradient id="wood-desk" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="var(--room-wood-hi)"/>
        <stop offset="100%" stop-color="var(--room-wood-lo)"/>
      </linearGradient>
      <linearGradient id="wood-side" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--room-wood-lo)"/>
        <stop offset="100%" stop-color="var(--room-wood-deep)"/>
      </linearGradient>
      <linearGradient id="curtain-l" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="var(--room-curtain-dark)"/>
        <stop offset="60%" stop-color="var(--room-curtain-mid)"/>
        <stop offset="100%" stop-color="var(--room-curtain-hi)"/>
      </linearGradient>
      <linearGradient id="curtain-r" x1="1" y1="0" x2="0" y2="0">
        <stop offset="0%" stop-color="var(--room-curtain-dark)"/>
        <stop offset="60%" stop-color="var(--room-curtain-mid)"/>
        <stop offset="100%" stop-color="var(--room-curtain-hi)"/>
      </linearGradient>
      <radialGradient id="lamp-cone" cx="50%" cy="15%" r="85%">
        <stop offset="0%" stop-color="var(--lamp-hex)" stop-opacity="0.58"/>
        <stop offset="45%" stop-color="var(--lamp-hex)" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="var(--lamp-hex)" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="laptop-glow" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="#9ED4FA" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#9ED4FA" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="window-light-floor" x1="0.5" y1="0" x2="0.5" y2="1">
        <stop offset="0%" stop-color="var(--room-window-spill)" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="var(--room-window-spill)" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="rug-grad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--room-rug-top)"/>
        <stop offset="100%" stop-color="var(--room-rug-bot)"/>
      </linearGradient>
      <filter id="soft-glow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="7" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>

      <!-- Mask cutting out the panoramic window so live Canvas 2D atmosphere shines right through! -->
      <mask id="window-cutout">
        <rect x="0" y="0" width="1600" height="900" fill="white"/>
        <rect x="448" y="98" width="704" height="392" rx="14" fill="black"/>
      </mask>
    </defs>

    <!-- ==================== 1. ROOM SHELL (With True Window Cutout) ==================== -->
    <g mask="url(#window-cutout)">
      <!-- Ceiling & Back Wall -->
      <rect x="0" y="0" width="1600" height="585" fill="url(#wall-back)"/>
      <!-- Left Angled Perspective Wall -->
      <polygon points="0,0 412,92 412,590 0,810" fill="url(#wall-left)"/>
      <!-- Right Angled Perspective Wall -->
      <polygon points="1600,0 1188,92 1188,590 1600,810" fill="url(#wall-right)"/>
      <!-- Ceiling Beams -->
      <polygon points="0,0 1600,0 1188,92 412,92" fill="var(--room-ceiling)"/>
      <line x1="412" y1="92" x2="1188" y2="92" stroke="var(--room-trim)" stroke-width="4" opacity="0.5"/>
    </g>

    <!-- ==================== 2. FLOOR & WOVEN AREA RUG ==================== -->
    <polygon points="0,810 412,590 1188,590 1600,810 1600,900 0,900" fill="url(#floor-grad)"/>
    <!-- Subtle floor plank perspective lines -->
    <g stroke="var(--room-floor-line)" stroke-width="1.2" opacity="0.35">
      <line x1="560" y1="590" x2="360" y2="900"/>
      <line x1="720" y1="590" x2="660" y2="900"/>
      <line x1="880" y1="590" x2="940" y2="900"/>
      <line x1="1040" y1="590" x2="1240" y2="900"/>
    </g>

    <!-- Moonlight / Sunlight Window Spill onto Floor -->
    <polygon points="480,590 1120,590 1230,870 370,870" fill="url(#window-light-floor)"/>

    <!-- Cozy Woven Center Rug (Perspective Trapezoid) -->
    <polygon points="495,642 1105,642 1190,828 410,828" fill="url(#rug-grad)" stroke="var(--room-rug-border)" stroke-width="3"/>
    <polygon points="518,656 1082,656 1158,814 442,814" fill="none" stroke="var(--room-rug-border)" stroke-width="1.5" stroke-dasharray="10 8" opacity="0.55"/>

    <!-- ==================== 3. PANORAMIC WINDOW FRAME, MULLIONS & CURTAINS ==================== -->
    <!-- Subtle glass sheen -->
    <rect x="448" y="98" width="704" height="392" rx="14" fill="rgba(180,210,255,0.035)" stroke="var(--room-wood-lo)" stroke-width="14"/>
    <!-- Window Mullions -->
    <rect x="794" y="98" width="12" height="392" fill="var(--room-wood-lo)"/>
    <rect x="448" y="294" width="704" height="10" fill="var(--room-wood-lo)"/>
    <!-- Subtle Diagonal Glass Glint -->
    <polygon points="470,115 545,115 470,220" fill="rgba(255,255,255,0.05)"/>
    <polygon points="822,115 885,115 822,195" fill="rgba(255,255,255,0.04)"/>

    <!-- Sheer Draped Curtains -->
    <path d="M430,84 L512,84 Q492,290 486,515 L424,515 Q436,300 430,84Z" fill="url(#curtain-l)" opacity="0.9"/>
    <path d="M1170,84 L1088,84 Q1108,290 1114,515 L1176,515 Q1164,300 1170,84Z" fill="url(#curtain-r)" opacity="0.9"/>
    <!-- Curtain Rod -->
    <rect x="410" y="76" width="780" height="8" rx="4" fill="var(--room-wood-deep)"/>

    <!-- ==================== 4. CUSHIONED WINDOW BENCH SEAT ==================== -->
    <rect x="424" y="486" width="752" height="24" rx="6" fill="url(#wood-desk)"/>
    <!-- Plush Bench Cushion -->
    <rect x="446" y="472" width="708" height="18" rx="9" fill="var(--room-cushion)"/>
    <!-- Under-bench Storage Cubbies -->
    <rect x="434" y="510" width="732" height="84" fill="url(#wood-side)"/>
    <rect x="454" y="522" width="218" height="60" rx="5" fill="var(--room-cubby)"/>
    <rect x="692" y="522" width="216" height="60" rx="5" fill="var(--room-cubby)"/>
    <rect x="928" y="522" width="218" height="60" rx="5" fill="var(--room-cubby)"/>
    <!-- Cozy folded blanket & stacked books inside cubbies -->
    <rect x="470" y="556" width="84" height="18" rx="6" fill="#7D6BC2" opacity="0.65"/>
    <rect x="478" y="544" width="66" height="14" rx="5" fill="#9E8CE0" opacity="0.65"/>
    <rect x="960" y="544" width="16" height="34" rx="2" fill="#5D7EAD"/>
    <rect x="979" y="540" width="14" height="38" rx="2" fill="#8C7AD4"/>
    <rect x="996" y="548" width="16" height="30" rx="2" fill="#E5C888" opacity="0.8"/>

    <!-- ==================== 5. LEFT WALL: STUDY DESK, LAPTOP, LAMP & CHAIR ==================== -->
    <!-- Upper Floating Wall Shelf on Left -->
    <polygon points="32,208 358,254 358,274 32,232" fill="url(#wood-desk)"/>
    <polygon points="48,152 70,155 70,214 48,210" fill="#5A75A8"/>
    <polygon points="75,160 94,163 94,218 75,214" fill="#8D7AD2"/>
    <polygon points="99,156 120,159 120,221 99,218" fill="#D98CA8" opacity="0.85"/>
    <polygon points="126,168 144,170 144,225 126,222" fill="#E5C888" opacity="0.85"/>

    <!-- Warm Fairy String Lights on Left Wall -->
    <path d="M16,258 Q140,322 252,302 T386,336" fill="none" stroke="rgba(229,200,136,0.45)" stroke-width="1.6"/>
    <g filter="url(#soft-glow)" fill="var(--lamp-hex)">
      <circle cx="62" cy="285" r="4.2"/>
      <circle cx="128" cy="307" r="4.5"/>
      <circle cx="196" cy="310" r="4.2"/>
      <circle cx="268" cy="304" r="4.5"/>
      <circle cx="336" cy="322" r="4.2"/>
    </g>

    <!-- Study Desk Perspective Top & Drawer Pedestal -->
    <polygon points="0,478 398,494 468,554 0,602" fill="url(#wood-desk)"/>
    <polygon points="0,602 468,554 468,574 0,626" fill="var(--room-wood-deep)"/>
    <!-- Desk Drawer Cabinet (Left Foreground) -->
    <polygon points="0,626 232,600 232,812 0,858" fill="url(#wood-side)"/>
    <polygon points="22,648 206,628 206,678 22,700" fill="var(--room-drawer)" stroke="var(--room-wood-deep)" stroke-width="2"/>
    <polygon points="22,714 206,692 206,744 22,768" fill="var(--room-drawer)" stroke="var(--room-wood-deep)" stroke-width="2"/>
    <circle cx="114" cy="664" r="4" fill="#E5C888" opacity="0.7"/>
    <circle cx="114" cy="730" r="4" fill="#E5C888" opacity="0.7"/>
    <!-- Desk Far Leg -->
    <rect x="436" y="560" width="18" height="145" fill="var(--room-wood-deep)"/>

    <!-- Open Glowing Laptop on Desk -->
    <ellipse cx="242" cy="495" rx="115" ry="62" fill="url(#laptop-glow)"/>
    <!-- Laptop Screen -->
    <polygon points="154,412 292,422 298,504 160,498" fill="#181F3A" stroke="#4D5B8A" stroke-width="3"/>
    <polygon points="163,421 284,430 289,496 168,491" fill="#273663"/>
    <!-- Soft code/notes lines on screen -->
    <line x1="178" y1="440" x2="246" y2="444" stroke="#82BFE8" stroke-width="3" opacity="0.7" stroke-linecap="round"/>
    <line x1="178" y1="454" x2="266" y2="459" stroke="#B6A8EE" stroke-width="3" opacity="0.55" stroke-linecap="round"/>
    <line x1="178" y1="468" x2="232" y2="471" stroke="#E5C888" stroke-width="3" opacity="0.5" stroke-linecap="round"/>
    <!-- Laptop Base / Keyboard -->
    <polygon points="160,498 298,504 338,530 198,528" fill="#323D66" stroke="#4D5B8A" stroke-width="1.5"/>

    <!-- Desk Notebook & Ceramic Tea Mug -->
    <polygon points="28,536 126,526 154,554 54,566" fill="#463D73"/>
    <polygon points="34,539 122,530 146,552 58,562" fill="#DDD7F5" opacity="0.88"/>
    <!-- Warm Mug -->
    <rect x="336" y="492" width="28" height="30" rx="5" fill="#E6DDF5"/>
    <path d="M364,499 Q375,499 375,508 Q375,516 364,516" fill="none" stroke="#E6DDF5" stroke-width="3.5"/>
    <path class="steam-wisp" d="M346,486 Q342,472 350,462 M355,484 Q359,472 353,460" fill="none" stroke="rgba(241,239,250,0.35)" stroke-width="2" stroke-linecap="round"/>

    <!-- Interactive Desk Lamp (Glows with customizable --lamp-hex!) -->
    <ellipse cx="94" cy="492" rx="155" ry="92" fill="url(#lamp-cone)"/>
    <ellipse cx="92" cy="512" rx="28" ry="8" fill="#2A2648"/>
    <path d="M92,508 L78,434 L108,408" fill="none" stroke="#534B80" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M84,412 L134,406 L146,436 L74,442 Z" fill="var(--lamp-hex)" opacity="0.92"/>
    <ellipse cx="110" cy="439" rx="34" ry="8" fill="#FFF7E2" opacity="0.85" filter="url(#soft-glow)"/>

    <!-- Cozy Ergonomic Desk Chair (Tucked neatly by desk) -->
    <path d="M276,552 Q264,474 304,462 L378,464 Q412,472 406,560 L386,650 L282,650 Z" fill="var(--room-chair-hi)" stroke="var(--room-chair-lo)" stroke-width="3"/>
    <ellipse cx="336" cy="642" rx="68" ry="18" fill="var(--room-chair-lo)"/>
    <rect x="328" y="652" width="16" height="62" fill="#202542"/>
    <path d="M286,722 L336,708 L386,722 M310,730 L336,712 L362,730" stroke="#282F52" stroke-width="6" stroke-linecap="round"/>

    <!-- ==================== 6. RIGHT WALL: BOOKSHELF, STRING LIGHTS & DECOR NOOK ==================== -->
    <!-- Warm Fairy Lights on Right Wall -->
    <path d="M1214,264 Q1340,210 1468,248 T1594,218" fill="none" stroke="rgba(229,200,136,0.45)" stroke-width="1.6"/>
    <g filter="url(#soft-glow)" fill="var(--lamp-hex)">
      <circle cx="1264" cy="242" r="4.2"/>
      <circle cx="1340" cy="224" r="4.5"/>
      <circle cx="1418" cy="238" r="4.2"/>
      <circle cx="1498" cy="245" r="4.5"/>
      <circle cx="1564" cy="226" r="4.2"/>
    </g>

    <!-- Tall Wooden Bookshelf (Right Wall Perspective) -->
    <polygon points="1240,276 1568,224 1568,756 1240,636" fill="url(#wood-side)" stroke="var(--room-wood-deep)" stroke-width="3"/>
    <!-- Shelf Compartments -->
    <polygon points="1256,296 1544,252 1544,352 1256,374" fill="var(--room-cubby)"/>
    <polygon points="1256,392 1544,370 1544,474 1256,472" fill="var(--room-cubby)"/>
    <polygon points="1256,492 1544,494 1544,600 1256,574" fill="var(--room-cubby)"/>
    <!-- Books on Top Shelf -->
    <rect x="1280" y="310" width="22" height="58" rx="3" fill="#6F5FB8"/>
    <rect x="1306" y="302" width="18" height="64" rx="3" fill="#5D84B8"/>
    <rect x="1328" y="316" width="24" height="48" rx="3" fill="#C97C9B"/>
    <rect x="1356" y="296" width="20" height="66" rx="3" fill="#E5C888" opacity="0.88"/>
    <!-- Books on Middle Shelf -->
    <rect x="1420" y="400" width="22" height="68" rx="3" fill="#4D6E9E"/>
    <rect x="1446" y="410" width="20" height="58" rx="3" fill="#8C7AD4"/>
    <rect x="1470" y="394" width="24" height="74" rx="3" fill="#69A89B" opacity="0.85"/>
    <!-- Small Glowing Star Jar on Shelf -->
    <circle cx="1328" cy="442" r="18" fill="var(--lamp-hex)" opacity="0.24" filter="url(#soft-glow)"/>
    <rect x="1318" y="430" width="20" height="28" rx="6" fill="rgba(241,239,250,0.22)" stroke="rgba(241,239,250,0.45)" stroke-width="1.5"/>
    <circle cx="1328" cy="446" r="4" fill="var(--lamp-hex)"/>

    <!-- ==================== 7. DYNAMIC IN-ROOM EQUIPPED DECOR SLOT ==================== -->
    <g id="room-decor-slot"></g>
  </svg>
  `;
}

function renderInRoomDecorSVG(decorId) {
  if (decorId === 'decor_telescope') {
    return `
      <g transform="translate(1152, 512)">
        <line x1="0" y1="22" x2="-28" y2="118" stroke="#9B92C4" stroke-width="5" stroke-linecap="round"/>
        <line x1="0" y1="22" x2="28" y2="118" stroke="#9B92C4" stroke-width="5" stroke-linecap="round"/>
        <line x1="0" y1="22" x2="0" y2="122" stroke="#7A72A6" stroke-width="4" stroke-linecap="round"/>
        <g transform="rotate(-28)">
          <rect x="-48" y="-12" width="96" height="22" rx="8" fill="#E5C888"/>
          <rect x="34" y="-15" width="16" height="28" rx="4" fill="#82BFE8"/>
        </g>
      </g>`;
  }
  if (decorId === 'decor_crystal') {
    return `
      <g transform="translate(1180, 560)">
        <circle cx="0" cy="0" r="52" fill="#8C7AD4" opacity="0.28" filter="url(#soft-glow)"/>
        <polygon points="0,-46 24,4 14,42 -16,42 -24,4" fill="#8C7AD4"/>
        <polygon points="0,-46 10,4 -4,36 -16,4" fill="#C9BEF7" opacity="0.55"/>
        <ellipse cx="0" cy="44" rx="28" ry="8" fill="#2A2448"/>
      </g>`;
  }
  if (decorId === 'decor_books') {
    return `
      <g transform="translate(1165, 578)">
        <rect x="-34" y="12" width="76" height="18" rx="4" fill="#4E4382"/>
        <rect x="-28" y="-4" width="64" height="16" rx="4" fill="#5D82B4"/>
        <rect x="-20" y="-18" width="48" height="14" rx="4" fill="#E5C888"/>
      </g>`;
  }
  // Default: Paper Lantern hanging warmly by the right window edge
  return `
    <g transform="translate(1138, 178)">
      <line x1="0" y1="-98" x2="0" y2="-24" stroke="rgba(229,200,136,0.55)" stroke-width="2"/>
      <circle cx="0" cy="6" r="58" fill="var(--lamp-hex)" opacity="0.28" filter="url(#soft-glow)"/>
      <rect x="-20" y="-22" width="40" height="54" rx="18" fill="#F2D08C"/>
      <ellipse cx="0" cy="5" rx="11" ry="18" fill="#FFF8E3" opacity="0.65"/>
      <rect x="-13" y="-27" width="26" height="6" rx="2" fill="#3B3363"/>
      <rect x="-11" y="31" width="22" height="5" rx="2" fill="#3B3363"/>
    </g>`;
}

export class SanctuaryRoomEngine {
  constructor() {
    this.stageEl = document.getElementById('sanctuary-room-layer');
    if (this.stageEl) {
      // Preserve existing SVG room as fallback behind the high-res room artwork layers
      this.stageEl.innerHTML = `
        <div class="room-svg-fallback" aria-hidden="true">${buildRoomSVG()}</div>
        <img id="room-art-night" class="room-art-img room-art-night" src="./assets/room/room-night-preview.png" alt="" decoding="async" />
        <img id="room-art-dawn" class="room-art-img room-art-dawn" src="./assets/room/room-dawn-preview.png" alt="" decoding="async" />
        <div class="room-lamp-tint" aria-hidden="true"></div>
        <div class="room-mood-tint" aria-hidden="true"></div>
      `;
    }
    this.sync();
    store.subscribe((_, topic) => {
      if (['room', 'companion', 'appearance', 'timer', 'import', 'reset', '*'].includes(topic)) {
        this.sync();
      }
    });
  }

  sync() {
    const s = store.get();
    const room = s.room || { lampColor: 'amber', lightingPreset: 'cozy', cameraView: 'wide', companionSpot: 'rug' };
    const lamp = LAMP_COLORS.find((l) => l.id === room.lampColor) || LAMP_COLORS[0];

    const root = document.documentElement;
    root.style.setProperty('--lamp-hex', lamp.hex);
    root.style.setProperty('--lamp-glow', lamp.glow);
    root.setAttribute('data-lighting', room.lightingPreset || 'cozy');
    root.setAttribute('data-camera', room.cameraView || 'wide');
    root.setAttribute('data-companion-spot', room.companionSpot || 'rug');
    root.setAttribute('data-scene', s.scene || 'aurora');

    // Subtle lighting mood shift during Break Time vs Focus
    const isBreak = s.timer?.phase && s.timer.phase !== 'focus';
    root.setAttribute('data-break-glow', isBreak ? 'true' : 'false');

    // Update physical in-room decor slot
    const decorSlot = document.getElementById('room-decor-slot');
    if (decorSlot) {
      decorSlot.innerHTML = renderInRoomDecorSVG(s.companion?.equipped?.decor || 'decor_lantern');
    }
  }
}
