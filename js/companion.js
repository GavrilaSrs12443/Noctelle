/* ==========================================================================
   Noctelle V2 — Expressive 2.5D Virtual Companion & Animation State Machine
   States: idle | focus | paused | complete | break | pet | return
   Sub-behaviors: blinking, breathing, ear twitch, tail curl, yawn, stretch,
                  happy jump, playing with toy, petting reaction, eating treat
   ========================================================================== */

import { store } from './store.js';
import { COMPANIONS, COLLECTION_ITEMS, xpNeededForLevel } from './rewards.js';
import { getItemSVG } from './illustrations.js';
import { showToast } from './ui.js';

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
  idle: 'Keeping you company',
  focus: 'Resting quietly beside you',
  paused: 'Waiting calmly',
  complete: 'Stretching & celebrating!',
  break: 'Playful break time',
  pet: 'Purring happily',
  return: 'Yawning & settling in...',
};

export class CompanionEngine {
  constructor({ onNavigateToCollection }) {
    this.onNavigateToCollection = onNavigateToCollection;
    this.focusCanvas = document.getElementById('focus-companion-canvas');
    this.roomCanvas = document.getElementById('room-companion-canvas');
    this.focusCtx = this.focusCanvas?.getContext('2d');
    this.roomCtx = this.roomCanvas?.getContext('2d');

    // Animation State Machine
    this.state = 'idle';
    this.baseState = 'idle';
    this.stateTimer = 0;
    this.time = 0;
    this.blinkTimer = 2.4;
    this.isBlinking = false;
    this.yawnTimer = 8.5;
    this.yawnProgress = 0;
    this.particles = [];
    this.toyBall = { active: false, x: 82, y: 12, vx: 0, vy: 0, spin: 0 };
    this.treatAnim = { active: false, timer: 0 };
    this.walkOffset = 0;
    this.lastFrame = performance.now();
    this.rafId = null;

    this.bindUI();
    this.renderMetaUI();

    store.subscribe((_, topic) => {
      if (['companion', 'rewards', 'timer', 'import', 'reset', '*'].includes(topic)) {
        this.renderMetaUI();
      }
    });

    this.startLoop();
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
      if (!state.companion.unlockedCompanions.includes(id)) {
        showToast('Unlock this companion in Collection with Stardust.');
        this.onNavigateToCollection?.();
        return;
      }
      if (state.companion.activeId === id) return;
      store.update((s) => {
        s.companion.activeId = id;
      }, 'companion');
      const comp = COMPANIONS.find((c) => c.id === id);
      showToast(`${comp?.name || 'Companion'} joined your sanctuary.`);
    });

    document.getElementById('btn-goto-collection')?.addEventListener('click', () => {
      this.onNavigateToCollection?.();
    });
  }

  setTimerState(nextState) {
    if (nextState === 'return') {
      this.state = 'return';
      this.baseState = 'focus';
      this.stateTimer = 1.6;
      this.yawnProgress = 1.0; // Cozy yawn as companion curls up for focus
    } else if (nextState === 'complete') {
      this.state = 'complete';
      this.baseState = 'break';
      this.stateTimer = 3.8;
      this.spawnBurst('star', 12);
    } else {
      this.state = nextState;
      this.baseState = nextState;
      this.stateTimer = 0;
    }
    this.renderMetaUI();
  }

  interact(action) {
    const isFocusing = this.baseState === 'focus';
    const captionEl = document.getElementById('room-state-caption');

    if (isFocusing && action !== 'pet') {
      if (captionEl) captionEl.textContent = 'Resting quietly during focus — full playground unlocks on break.';
      this.spawnBurst('heart', 2);
      return;
    }

    if (action === 'pet') {
      if (isFocusing) {
        this.spawnBurst('heart', 2);
      } else {
        this.state = 'pet';
        this.stateTimer = 2.0;
        this.spawnBurst('heart', 6);
      }
    } else if (action === 'play') {
      this.state = 'break';
      this.stateTimer = 3.4;
      this.toyBall = { active: true, x: -78, y: -20, vx: 105, vy: -95, spin: 0 };
      this.spawnBurst('star', 5);
    } else if (action === 'treat') {
      this.state = 'pet';
      this.stateTimer = 2.5;
      this.treatAnim = { active: true, timer: 2.3 };
      this.spawnBurst('crumb', 6);
      this.spawnBurst('heart', 4);
    } else if (action === 'toy') {
      this.state = 'break';
      this.stateTimer = 3.8;
      this.toyBall = { active: true, x: 82, y: -24, vx: -98, vy: -115, spin: 0 };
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

    // Blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.isBlinking = !this.isBlinking;
      this.blinkTimer = this.isBlinking ? 0.13 : 2.5 + Math.random() * 2.8;
    }

    // Periodic gentle yawn in idle/paused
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

    // Quiet Zzz particles during focus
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

    // Playful movement during break (tracks toy if active)
    if (this.state === 'break' && !reducedMotion) {
      const targetX = this.toyBall.active ? Math.max(-52, Math.min(52, this.toyBall.x * 0.55)) : Math.sin(this.time * 1.3) * 38;
      this.walkOffset += (targetX - this.walkOffset) * Math.min(1, dt * 3.5);
    } else {
      this.walkOffset *= Math.max(0, 1 - dt * 5);
    }

    // Toy physics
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
      if (Math.abs(this.toyBall.x) > 125) {
        this.toyBall.vx *= -0.82;
      }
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
    // V3: In-room companion is always alive in the sanctuary!
    if (this.focusCtx) {
      this.renderScene(this.focusCtx, this.focusCanvas.width, this.focusCanvas.height, state, false);
    }
    const roomView = document.getElementById('view-companion');
    if (this.roomCtx && roomView?.classList.contains('active')) {
      this.renderScene(this.roomCtx, this.roomCanvas.width, this.roomCanvas.height, state, true);
    }
  }

  renderScene(ctx, w, h, state, isRoom) {
    ctx.clearRect(0, 0, w, h);
    // V2: Much more generous, charismatic scale on both Focus & Room stages
    const scale = isRoom ? 1.85 : 1.58;
    const cx = w / 2;
    const cy = isRoom ? h * 0.65 : h * 0.67;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    const compId = state.companion.activeId || 'cat';
    const pal = PALETTES[compId] || PALETTES.cat;
    const equipped = state.companion.equipped || {};

    // 1. Sanctuary Floor Moonlight Aura
    const floorGlow = ctx.createRadialGradient(0, 30, 8, 0, 30, 148);
    floorGlow.addColorStop(0, 'rgba(136, 119, 199, 0.26)');
    floorGlow.addColorStop(0.55, 'rgba(128, 188, 232, 0.09)');
    floorGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = floorGlow;
    ctx.beginPath();
    ctx.ellipse(0, 30, 148, 40, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Room Decor (only inside Companion preview canvas; in-room sanctuary renders decor physically!)
    if (isRoom) {
      this.drawDecor(ctx, equipped.decor, isRoom);
    }

    // 3. Bed / Cushion
    this.drawBed(ctx, equipped.bed);

    // 4. Expressive State Transform
    let tx = this.walkOffset;
    let ty = 0;
    let sx = 1;
    let sy = 1;
    let tilt = 0;

    const breath = Math.sin(this.time * (this.state === 'focus' ? 1.6 : 2.5));
    if (this.state === 'focus' || this.state === 'return') {
      ty = 11;
      sx = 1.07 + breath * 0.022;
      sy = 0.87 - breath * 0.022;
    } else if (this.state === 'complete') {
      // Stretch then happy jump
      if (this.stateTimer > 2.3) {
        sx = 1.14;
        sy = 0.84;
        ty = 4;
      } else {
        const hop = Math.abs(Math.sin(this.time * 6.8)) * 22;
        ty = -hop;
        sx = 0.95 + (hop > 10 ? -0.05 : 0.06);
        sy = 1.06 + (hop > 10 ? 0.08 : -0.05);
      }
    } else if (this.state === 'break') {
      const hop = Math.abs(Math.sin(this.time * 4.5)) * 10;
      ty = -hop;
      tilt = Math.sin(this.time * 2.2) * 0.045;
      sx = 1 + breath * 0.025;
      sy = 1 - breath * 0.025;
    } else if (this.state === 'pet') {
      const bounce = Math.sin(this.time * 8.5) * 3.5;
      ty = bounce;
      tilt = Math.sin(this.time * 5) * 0.04;
      sx = 1.045;
      sy = 0.955;
    } else {
      sx = 1 + breath * 0.02;
      sy = 1 - breath * 0.02;
      tilt = Math.sin(this.time * 0.9) * 0.02;
    }

    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(tilt);
    ctx.scale(sx, sy);

    // Ambient occlusion shadow
    ctx.fillStyle = 'rgba(6, 9, 20, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 26, 46, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    this.drawCompanionRig(ctx, compId, pal, equipped.accessory);
    ctx.restore();

    // 5. Interactive Toy
    if (this.toyBall.active || this.state === 'break') {
      this.drawToy(ctx, equipped.toy);
    }

    // 6. Treat Visual
    if (this.treatAnim.active) {
      const chomp = Math.sin(this.time * 14) * 2;
      ctx.save();
      ctx.translate(-42, 6 + chomp);
      ctx.fillStyle = '#E5C888';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF7DE';
      ctx.beginPath();
      ctx.arc(-2, -2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Particles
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
      ctx.strokeStyle = 'rgba(128, 188, 232, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      const g = ctx.createRadialGradient(-10, 15, 8, 0, 24, 84);
      g.addColorStop(0, 'rgba(232, 227, 250, 0.56)');
      g.addColorStop(1, 'rgba(122, 110, 178, 0.32)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 24, 76, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawDecor(ctx, decorId, isRoom) {
    if (!decorId || decorId === 'none') return;
    const xPos = isRoom ? -112 : -96;
    const yPos = isRoom ? -26 : -20;
    ctx.save();
    ctx.translate(xPos, yPos);

    if (decorId === 'decor_lantern') {
      const sway = Math.sin(this.time * 1.4) * 3;
      const glow = ctx.createRadialGradient(sway, 0, 4, sway, 0, 42);
      glow.addColorStop(0, 'rgba(229, 200, 136, 0.55)');
      glow.addColorStop(1, 'rgba(229, 200, 136, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sway, 0, 42, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#E5C888';
      ctx.beginPath();
      ctx.roundRect(sway - 10, -14, 20, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#FFF6DC';
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(sway, -1, 5, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#38305A';
      ctx.fillRect(sway - 7, -17, 14, 4);
      ctx.fillRect(sway - 6, 11, 12, 3);
    } else if (decorId === 'decor_crystal') {
      const glow = ctx.createRadialGradient(0, 6, 4, 0, 6, 38);
      glow.addColorStop(0, 'rgba(136, 119, 199, 0.5)');
      glow.addColorStop(1, 'rgba(136, 119, 199, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 6, 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#8877C7';
      ctx.beginPath();
      ctx.moveTo(0, -19);
      ctx.lineTo(12, 4);
      ctx.lineTo(6, 22);
      ctx.lineTo(-8, 22);
      ctx.lineTo(-12, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(241, 239, 250, 0.38)';
      ctx.beginPath();
      ctx.moveTo(0, -19);
      ctx.lineTo(5, 4);
      ctx.lineTo(-2, 18);
      ctx.lineTo(-8, 4);
      ctx.closePath();
      ctx.fill();
    } else if (decorId === 'decor_telescope') {
      ctx.strokeStyle = '#8C85B2';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(-12, 36);
      ctx.moveTo(0, 10);
      ctx.lineTo(12, 36);
      ctx.stroke();
      ctx.save();
      ctx.rotate(-0.45);
      ctx.fillStyle = '#E5C888';
      ctx.beginPath();
      ctx.roundRect(-18, -2, 36, 10, 4);
      ctx.fill();
      ctx.restore();
    } else if (decorId === 'decor_books') {
      ctx.fillStyle = '#4B427A';
      ctx.beginPath();
      ctx.roundRect(-16, 16, 34, 9, 3);
      ctx.fill();
      ctx.fillStyle = '#5F7DA8';
      ctx.beginPath();
      ctx.roundRect(-13, 8, 28, 8, 3);
      ctx.fill();
      ctx.fillStyle = '#E5C888';
      ctx.beginPath();
      ctx.roundRect(-9, 1, 20, 7, 3);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCompanionRig(ctx, compId, pal, accessoryId) {
    const tailWave = Math.sin(this.time * (this.state === 'break' ? 5.2 : 2.1));

    // Tail
    if (compId === 'cat' || compId === 'fox' || compId === 'dragon') {
      ctx.save();
      ctx.strokeStyle = pal.base;
      ctx.lineWidth = compId === 'fox' ? 15 : 9.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(28, 8);
      ctx.bezierCurveTo(
        58,
        6 + tailWave * 10,
        64,
        -24 + tailWave * 14,
        45 + tailWave * 6,
        -35
      );
      ctx.stroke();
      if (compId === 'fox' || compId === 'cat') {
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.arc(45 + tailWave * 6, -35, compId === 'fox' ? 7.5 : 4.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Dragon wings
    if (compId === 'dragon') {
      const flap = Math.sin(this.time * (this.state === 'break' ? 7.2 : 2.2)) * 0.18;
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(dir * 30, -8);
        ctx.rotate(dir * (0.25 + flap));
        ctx.fillStyle = 'rgba(128, 188, 232, 0.62)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(dir * 28, -26, dir * 34, -2);
        ctx.quadraticCurveTo(dir * 18, 10, 0, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Body (rich volumetric 2.5D shading)
    const bodyGrad = ctx.createRadialGradient(-12, -20, 8, 0, -2, 56);
    bodyGrad.addColorStop(0, pal.highlight);
    bodyGrad.addColorStop(0.65, pal.base);
    bodyGrad.addColorStop(1, pal.shadow);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 2, 42, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fluffy chest / belly patch
    ctx.fillStyle = pal.belly;
    ctx.globalAlpha = compId === 'penguin' ? 0.94 : 0.52;
    ctx.beginPath();
    ctx.ellipse(0, 9, 24, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Head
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

    // Subtle Lunar Cat forehead crescent mark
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

    // Soft rim light on top of head
    ctx.strokeStyle = 'rgba(245, 242, 255, 0.24)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, headY, 31.5, -Math.PI * 0.84, -Math.PI * 0.22);
    ctx.stroke();

    // Face
    this.drawFace(ctx, compId, pal, headY);

    // Paws / Flippers (stretched forward when stretching on complete)
    ctx.fillStyle = pal.highlight;
    if (compId === 'penguin') {
      ctx.beginPath();
      ctx.ellipse(-36, 4, 9, 18, 0.35, 0, Math.PI * 2);
      ctx.ellipse(36, 4, 9, 18, -0.35, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const stretchOut = this.state === 'complete' && this.stateTimer > 2.3 ? 9 : 0;
      ctx.beginPath();
      ctx.ellipse(-18 - stretchOut, 22, 11, 7.2, 0, 0, Math.PI * 2);
      ctx.ellipse(18 + stretchOut, 22, 11, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawAccessory(ctx, accessoryId, headY);
  }

  drawEars(ctx, compId, pal, headY, twitch) {
    if (compId === 'penguin') return;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 21, headY - 20);
      ctx.rotate(dir === 1 ? twitch : 0);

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
    const happy = this.state === 'pet' || this.state === 'complete';
    const yawning = this.yawnProgress > 0.2;

    // Blush cheeks
    ctx.fillStyle = pal.blush;
    ctx.beginPath();
    ctx.ellipse(-19, headY + 6, 7, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(19, headY + 6, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle whiskers for Cat & Fox
    if (compId === 'cat' || compId === 'fox') {
      ctx.strokeStyle = 'rgba(241, 239, 250, 0.26)';
      ctx.lineWidth = 1.2;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 22, headY + 4);
        ctx.lineTo(dir * 33, headY + 2);
        ctx.moveTo(dir * 22, headY + 8);
        ctx.lineTo(dir * 32, headY + 9);
        ctx.stroke();
      }
    }

    // Eyes
    ctx.strokeStyle = '#141226';
    ctx.fillStyle = '#141226';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';

    const lookX = this.toyBall.active ? Math.max(-2, Math.min(2, this.toyBall.x * 0.03)) : 0;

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
        ctx.arc(ex + lookX, headY - 1, 4.9, 0, Math.PI * 2);
        ctx.fill();
        // Dual celestial specular highlights
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex + lookX - 1.6, headY - 2.8, 1.7, 0, Math.PI * 2);
        ctx.arc(ex + lookX + 1.5, headY + 0.8, 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#141226';
      }
    }

    // Mouth & Nose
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

    if (toyId === 'toy_bell') {
      ctx.fillStyle = '#80BCE8';
      ctx.beginPath();
      ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F1EFFA';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.lineTo(7, 2);
      ctx.stroke();
    } else if (toyId === 'toy_comet') {
      ctx.fillStyle = '#E5C888';
      this.drawStarShape(ctx, 0, 0, 5, 11.5, 5.2);
    } else {
      ctx.fillStyle = '#A292E0';
      ctx.beginPath();
      ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(241, 239, 250, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0.2, 2.4);
      ctx.arc(0, 0, 5, 3.2, 5.4);
      ctx.stroke();
    }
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
    const needed = xpNeededForLevel(c.level);

    const focusNameEl = document.getElementById('focus-companion-name');
    const focusStateEl = document.getElementById('focus-companion-state');
    const breakBarEl = document.getElementById('focus-break-bar');
    if (focusNameEl) focusNameEl.textContent = c.name;
    if (focusStateEl) focusStateEl.textContent = STATE_LABELS[this.state] || STATE_LABELS.idle;
    if (breakBarEl) breakBarEl.classList.toggle('hidden', this.baseState !== 'break');

    const roomTitle = document.getElementById('room-companion-title');
    const roomXp = document.getElementById('room-companion-xp');
    const roomFill = document.getElementById('room-xp-fill');
    const nameInput = document.getElementById('companion-name-input');
    const focusNotice = document.getElementById('room-focus-notice');

    if (roomTitle) roomTitle.textContent = `${c.name} · Lv. ${c.level}`;
    if (roomXp) roomXp.textContent = `${c.xp} / ${needed} XP`;
    if (roomFill) roomFill.style.width = `${Math.min(100, (c.xp / needed) * 100)}%`;
    if (nameInput && document.activeElement !== nameInput) nameInput.value = c.name;
    if (focusNotice) {
      focusNotice.textContent =
        this.baseState === 'focus'
          ? 'Focus session running — interactions stay gentle and quiet.'
          : 'Break & idle mode — playground interactions fully active.';
    }

    const rosterEl = document.getElementById('companion-roster');
    if (rosterEl) {
      rosterEl.innerHTML = COMPANIONS.map((comp) => {
        const unlocked = c.unlockedCompanions.includes(comp.id);
        const active = c.activeId === comp.id;
        return `
          <button class="roster-card ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-roster-id="${comp.id}">
            <span class="roster-badge">${getItemSVG(comp.id)}</span>
            <span class="roster-info">
              <div class="roster-name">${comp.name}</div>
              <div class="roster-sub">${active ? 'Active' : unlocked ? 'Ready' : `Locked · ✦ ${comp.cost}`}</div>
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
