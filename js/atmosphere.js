/* ==========================================================================
   Noctelle — Transparent Immersive Environment Animation Layer
   - Renders subtle, room-specific atmospheric effects OVER the static WebP
     room artwork (z-index: 2, pointer-events: none) without ever moving
     the static background image itself.
   - Tailored effects for all 10 rooms from Noctelle Room Expansion Pack V1.
   - Respects prefers-reduced-motion, Reduced Motion, and Performance Mode.
   ========================================================================== */

export class AtmosphereEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.roomId = 'aurora-sanctuary';
    this.reducedMotion = false;
    this.performanceMode = false;
    this.rafId = null;
    this.lastFrame = 0;
    this.time = 0;
    this.width = 0;
    this.height = 0;

    this.particles = [];
    this.rain = [];
    this.bubbles = [];
    this.shootingStar = { active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 };

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);
    window.addEventListener('resize', this.resize, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stop();
      } else if (!this.reducedMotion) {
        this.lastFrame = performance.now();
        this.start();
      }
    });
    this.resize();
    if (!this.reducedMotion && !document.hidden) this.start();
  }

  configure({ roomId, reducedMotion, performanceMode }) {
    const changed = roomId && roomId !== this.roomId;
    if (roomId) this.roomId = roomId;
    if (typeof reducedMotion === 'boolean') this.reducedMotion = reducedMotion;
    if (typeof performanceMode === 'boolean') this.performanceMode = performanceMode;
    if (changed) this.seedParticles();
    this.draw(0);
    if (this.reducedMotion || document.hidden) {
      this.stop();
    } else {
      this.start();
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.seedParticles();
    this.draw(0);
  }

  seedParticles() {
    const low = this.performanceMode;
    const w = this.width;
    const h = this.height;

    const count = low ? 16 : 36;
    this.particles = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h * 0.85,
      r: 1.0 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 14,
      vy: -4 - Math.random() * 14,
    }));

    const rainCount = low ? 26 : 64;
    this.rain = Array.from({ length: rainCount }, () => ({
      x: w * (0.18 + Math.random() * 0.64),
      y: h * (0.08 + Math.random() * 0.55),
      len: 14 + Math.random() * 22,
      speed: 240 + Math.random() * 190,
      alpha: 0.1 + Math.random() * 0.16,
    }));

    const bubbleCount = low ? 14 : 30;
    this.bubbles = Array.from({ length: bubbleCount }, () => ({
      x: Math.random() * w,
      y: h * (0.15 + Math.random() * 0.82),
      r: 2 + Math.random() * 5.5,
      speed: 14 + Math.random() * 24,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.12 + Math.random() * 0.2,
    }));
  }

  start() {
    if (this.rafId || this.reducedMotion || document.hidden) return;
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop() {
    if (!this.rafId) return;
    cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  loop(now) {
    if (document.hidden || this.reducedMotion) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    const minInterval = this.performanceMode ? 66 : 33;
    const dtMs = now - this.lastFrame;
    if (dtMs < minInterval) return;
    this.lastFrame = now;
    const dt = Math.min(dtMs / 1000, 0.1);
    this.time += dt;
    this.draw(dt);
  }

  draw(dt) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    if (this.reducedMotion) {
      this.drawReducedStaticGlow(ctx, w, h);
      return;
    }

    switch (this.roomId) {
      case 'aurora-sanctuary':
        this.drawAuroraSanctuary(ctx, w, h);
        break;
      case 'whispering-cottage':
        this.drawWhisperingCottage(ctx, w, h, dt);
        break;
      case 'enchanted-library':
        this.drawEnchantedLibrary(ctx, w, h, dt);
        break;
      case 'forest-hideaway':
        this.drawForestHideaway(ctx, w, h, dt);
        break;
      case 'celestial-observatory':
        this.drawCelestialObservatory(ctx, w, h, dt);
        break;
      case 'midnight-express':
        this.drawMidnightExpress(ctx, w, h, dt);
        break;
      case 'secret-conservatory':
        this.drawSecretConservatory(ctx, w, h, dt);
        break;
      case 'underwater-sanctuary':
        this.drawUnderwaterSanctuary(ctx, w, h, dt);
        break;
      case 'cloud-kingdom':
        this.drawCloudKingdom(ctx, w, h, dt);
        break;
      case 'witch-atelier':
        this.drawWitchAtelier(ctx, w, h, dt);
        break;
      case 'emerald-citadel':
        // Static experimental room (animationHints: []) — keep overlay clean
        break;
      default:
        this.drawAuroraSanctuary(ctx, w, h);
        break;
    }
  }

  drawReducedStaticGlow(ctx, w, h) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.3, 10, w * 0.5, h * 0.3, w * 0.45);
    g.addColorStop(0, 'rgba(180, 165, 240, 0.06)');
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  /* 1. Aurora Sanctuary: Aurora glow, starlight, warm lamp glow */
  drawAuroraSanctuary(ctx, w, h) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const shift = Math.sin(t * 0.25) * w * 0.05;
    const aur = ctx.createRadialGradient(w * 0.5 + shift, h * 0.22, 10, w * 0.5, h * 0.24, w * 0.34);
    aur.addColorStop(0, 'rgba(128, 210, 232, 0.14)');
    aur.addColorStop(0.5, 'rgba(148, 122, 224, 0.08)');
    aur.addColorStop(1, 'transparent');
    ctx.fillStyle = aur;
    ctx.fillRect(0, 0, w, h * 0.55);

    // Subtle warm lamp pulse on desk
    const lampPulse = 0.09 + 0.03 * Math.sin(t * 1.4);
    const lamp = ctx.createRadialGradient(w * 0.16, h * 0.43, 6, w * 0.16, h * 0.43, w * 0.16);
    lamp.addColorStop(0, `rgba(243, 201, 123, ${lampPulse})`);
    lamp.addColorStop(1, 'transparent');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, w * 0.45, h * 0.75);
    ctx.restore();

    // Soft starlight sparkles in upper window band
    for (const p of this.particles) {
      if (p.y > h * 0.46) continue;
      const a = 0.12 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(t * p.speed + p.phase), 2);
      ctx.fillStyle = `rgba(241, 239, 250, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 2. Whispering Cottage: Floating dust, gentle sunlight, soft breeze */
  drawWhisperingCottage(ctx, w, h, dt) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const sunAlpha = 0.07 + 0.025 * Math.sin(t * 0.35);
    const beam = ctx.createLinearGradient(w * 0.32, 0, w * 0.65, h * 0.75);
    beam.addColorStop(0, `rgba(255, 236, 188, ${sunAlpha})`);
    beam.addColorStop(0.55, `rgba(255, 224, 162, ${(sunAlpha * 0.5).toFixed(3)})`);
    beam.addColorStop(1, 'transparent');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(w * 0.25, 0);
    ctx.lineTo(w * 0.68, 0);
    ctx.lineTo(w * 0.82, h * 0.78);
    ctx.lineTo(w * 0.38, h * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Floating sunlit dust motes with gentle horizontal breeze
    for (const p of this.particles) {
      p.x += (10 + p.vx * 0.5 + Math.sin(t * 0.7 + p.phase) * 6) * dt;
      p.y += Math.cos(t * 0.5 + p.phase) * 4 * dt;
      if (p.x > w + 10) p.x = -10;
      if (p.x < -10) p.x = w + 10;
      const a = 0.16 + 0.26 * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
      ctx.fillStyle = `rgba(255, 240, 200, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 3. Enchanted Library: Candle flickering + rising magical particles */
  drawEnchantedLibrary(ctx, w, h, dt) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const flicker = 0.10 + 0.04 * Math.sin(t * 5.2) + 0.02 * Math.sin(t * 11.7);
    const candles = [[0.22, 0.52], [0.78, 0.50], [0.5, 0.36]];
    for (const [cx, cy] of candles) {
      const g = ctx.createRadialGradient(w * cx, h * cy, 4, w * cx, h * cy, w * 0.13);
      g.addColorStop(0, `rgba(248, 202, 118, ${flicker.toFixed(3)})`);
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    for (const p of this.particles) {
      p.y += p.vy * 0.7 * dt;
      p.x += Math.sin(t * 0.9 + p.phase) * 7 * dt;
      if (p.y < -10) { p.y = h * 0.82; p.x = Math.random() * w; }
      const a = 0.16 + 0.36 * (0.5 + 0.5 * Math.sin(t * 1.4 + p.phase));
      const isGold = p.phase > Math.PI;
      ctx.fillStyle = isGold ? `rgba(245, 210, 130, ${a.toFixed(3)})` : `rgba(186, 162, 248, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 4. Forest Hideaway: Fireflies, lantern glow, floating pollen */
  drawForestHideaway(ctx, w, h, dt) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const pulse = 0.10 + 0.03 * Math.sin(t * 1.8);
    const lantern = ctx.createRadialGradient(w * 0.24, h * 0.34, 6, w * 0.24, h * 0.34, w * 0.18);
    lantern.addColorStop(0, `rgba(248, 208, 120, ${pulse.toFixed(3)})`);
    lantern.addColorStop(1, 'transparent');
    ctx.fillStyle = lantern;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    for (const p of this.particles) {
      p.x += (p.vx * 0.6 + Math.sin(t * 0.8 + p.phase) * 10) * dt;
      p.y += Math.cos(t * 0.7 + p.phase) * 8 * dt;
      if (p.x < 0) p.x = w;
      if (p.x > w) p.x = 0;
      const glow = 0.2 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.6 + p.phase), 2);
      const rg = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, p.r * 4.5);
      rg.addColorStop(0, `rgba(245, 224, 140, ${glow.toFixed(3)})`);
      rg.addColorStop(1, 'transparent');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 5. Celestial Observatory: Twinkling stars + occasional shooting stars */
  drawCelestialObservatory(ctx, w, h, dt) {
    const t = this.time;
    for (const p of this.particles) {
      if (p.y > h * 0.58) continue;
      const a = 0.15 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * (1.2 + p.speed) + p.phase), 2);
      ctx.fillStyle = p.phase > 4.2
        ? `rgba(229, 200, 136, ${a.toFixed(3)})`
        : `rgba(218, 232, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Occasional graceful shooting star across observatory dome
    if (!this.shootingStar.active && Math.random() < dt * 0.14) {
      this.shootingStar = {
        active: true,
        x: w * (0.25 + Math.random() * 0.45),
        y: h * (0.08 + Math.random() * 0.18),
        vx: 260 + Math.random() * 140,
        vy: 85 + Math.random() * 55,
        life: 0.75,
      };
    }
    if (this.shootingStar.active) {
      const s = this.shootingStar;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
      } else {
        const a = Math.min(1, s.life * 1.4) * 0.75;
        const grad = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.16, s.y - s.vy * 0.16);
        grad.addColorStop(0, `rgba(241, 239, 255, ${a.toFixed(3)})`);
        grad.addColorStop(1, 'transparent');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.16, s.y - s.vy * 0.16);
        ctx.stroke();
      }
    }
  }

  /* 6. Midnight Express: Rain drops on windows + passing warm lights */
  drawMidnightExpress(ctx, w, h, dt) {
    const t = this.time;
    // Soft passing station/city lights sweeping horizontally across upper window band
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const sweepX = ((t * 145) % (w + 360)) - 180;
    const g = ctx.createRadialGradient(sweepX, h * 0.34, 8, sweepX, h * 0.34, 150);
    g.addColorStop(0, 'rgba(245, 206, 134, 0.12)');
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(w * 0.14, h * 0.1, w * 0.72, h * 0.48);
    ctx.restore();

    // Angled window raindrops
    ctx.strokeStyle = 'rgba(186, 214, 245, 0.24)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    for (const r of this.rain) {
      r.x -= r.speed * 0.22 * dt;
      r.y += r.speed * dt;
      if (r.y > h * 0.62 || r.x < w * 0.14) {
        r.x = w * (0.18 + Math.random() * 0.68);
        r.y = h * 0.08;
      }
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.22, r.y + r.len);
    }
    ctx.stroke();
  }

  /* 7. Secret Conservatory: Sunbeams + floating golden pollen */
  drawSecretConservatory(ctx, w, h, dt) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const alpha = 0.07 + 0.025 * Math.sin(t * 0.4);
    const g = ctx.createLinearGradient(w * 0.35, 0, w * 0.62, h * 0.8);
    g.addColorStop(0, `rgba(255, 242, 204, ${alpha})`);
    g.addColorStop(0.6, `rgba(220, 245, 210, ${(alpha * 0.45).toFixed(3)})`);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w * 0.22, 0);
    ctx.lineTo(w * 0.74, 0);
    ctx.lineTo(w * 0.85, h * 0.82);
    ctx.lineTo(w * 0.32, h * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    for (const p of this.particles) {
      p.x += Math.sin(t * 0.6 + p.phase) * 9 * dt;
      p.y += Math.cos(t * 0.5 + p.phase) * 6 * dt;
      const a = 0.18 + 0.28 * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
      ctx.fillStyle = `rgba(255, 238, 178, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 8. Underwater Sanctuary: Rising bubbles + water light reflections */
  drawUnderwaterSanctuary(ctx, w, h, dt) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const shimmer = 0.08 + 0.03 * Math.sin(t * 0.9);
    const shift = Math.sin(t * 0.45) * 45;
    const g = ctx.createRadialGradient(w * 0.5 + shift, h * 0.12, 10, w * 0.5, h * 0.16, w * 0.46);
    g.addColorStop(0, `rgba(120, 224, 248, ${shimmer})`);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h * 0.55);
    ctx.restore();

    for (const b of this.bubbles) {
      b.y -= b.speed * dt;
      b.x += Math.sin(t * 1.3 + b.phase) * 10 * dt;
      if (b.y < -12) {
        b.y = h * (0.78 + Math.random() * 0.2);
        b.x = Math.random() * w;
      }
      ctx.strokeStyle = `rgba(180, 236, 255, ${b.alpha.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /* 9. Cloud Kingdom: Golden dust + soft magical warm atmosphere */
  drawCloudKingdom(ctx, w, h, dt) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const glow = 0.08 + 0.03 * Math.sin(t * 0.5);
    const g = ctx.createRadialGradient(w * 0.5, h * 0.34, 15, w * 0.5, h * 0.34, w * 0.44);
    g.addColorStop(0, `rgba(248, 212, 152, ${glow})`);
    g.addColorStop(0.55, `rgba(196, 166, 245, ${(glow * 0.6).toFixed(3)})`);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h * 0.72);
    ctx.restore();

    for (const p of this.particles) {
      p.x += (6 + Math.sin(t * 0.5 + p.phase) * 6) * dt;
      p.y += p.vy * 0.45 * dt;
      if (p.x > w + 10) p.x = -10;
      if (p.y < -10) p.y = h * 0.82;
      const a = 0.18 + 0.36 * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
      ctx.fillStyle = `rgba(248, 220, 146, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 10. Little Witch's Atelier: Potion glow, magical particles, candle flickering */
  drawWitchAtelier(ctx, w, h, dt) {
    const t = this.time;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const potPulse = 0.10 + 0.04 * Math.sin(t * 2.1);
    const p1 = ctx.createRadialGradient(w * 0.25, h * 0.55, 6, w * 0.25, h * 0.55, w * 0.14);
    p1.addColorStop(0, `rgba(132, 232, 198, ${potPulse.toFixed(3)})`);
    p1.addColorStop(1, 'transparent');
    ctx.fillStyle = p1;
    ctx.fillRect(0, 0, w, h);

    const flicker = 0.09 + 0.035 * Math.sin(t * 6.4);
    const p2 = ctx.createRadialGradient(w * 0.76, h * 0.46, 5, w * 0.76, h * 0.46, w * 0.13);
    p2.addColorStop(0, `rgba(248, 198, 114, ${flicker.toFixed(3)})`);
    p2.addColorStop(1, 'transparent');
    ctx.fillStyle = p2;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    for (const p of this.particles) {
      p.y += p.vy * 0.8 * dt;
      p.x += Math.sin(t * 1.1 + p.phase) * 8 * dt;
      if (p.y < -10) { p.y = h * 0.82; p.x = Math.random() * w; }
      const a = 0.18 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.7 + p.phase));
      ctx.fillStyle = p.phase > Math.PI
        ? `rgba(168, 240, 212, ${a.toFixed(3)})`
        : `rgba(210, 166, 250, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
