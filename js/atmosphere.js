/* ==========================================================================
   Noctelle V2 — Multi-Layer Atmospheric Canvas Engine
   6 Original Celestial Environments with Sky, Midground & Foreground Depth
   Respects prefers-reduced-motion, Reduced Motion & Performance Mode
   ========================================================================== */

export const SCENES = [
  {
    id: 'aurora',
    name: 'Aurora Night',
    desc: 'Northern lights drifting above alpine ridges',
    preview: 'linear-gradient(160deg, #060916 0%, #111F3D 44%, #254A6A 72%, #3D2E68 100%)',
  },
  {
    id: 'rainy',
    name: 'Rainy Midnight',
    desc: 'Window raindrops over warm midnight city bokeh',
    preview: 'linear-gradient(160deg, #080C1B 0%, #142038 52%, #292E4E 100%)',
  },
  {
    id: 'cosmic',
    name: 'Cosmic Dream',
    desc: 'Layered nebula veil, ringed moon & starlight',
    preview: 'linear-gradient(160deg, #09061A 0%, #201642 50%, #442C6E 100%)',
  },
  {
    id: 'ocean',
    name: 'Moonlit Ocean',
    desc: 'Lunar reflection path on gentle twilight tides',
    preview: 'linear-gradient(160deg, #060F22 0%, #112A4E 55%, #1E446C 100%)',
  },
  {
    id: 'enchanted',
    name: 'Enchanted Night',
    desc: 'Misty twilight valley & drifting lantern fireflies',
    preview: 'linear-gradient(160deg, #0C091F 0%, #211B40 52%, #47335C 100%)',
  },
  {
    id: 'dawn',
    name: 'Lavender Dawn',
    desc: 'Warm sunlit horizon & layered pastel morning clouds',
    preview: 'linear-gradient(160deg, #A99BD6 0%, #D9CEF2 48%, #F8D4C6 100%)',
  },
];

export class AtmosphereEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.scene = 'aurora';
    this.theme = 'dark';
    this.reducedMotion = false;
    this.performanceMode = false;
    this.rafId = null;
    this.lastFrame = 0;
    this.time = 0;
    this.width = 0;
    this.height = 0;

    this.stars = [];
    this.rain = [];
    this.bokeh = [];
    this.fireflies = [];
    this.clouds = [];
    this.shootingStar = { active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 };

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);
    window.addEventListener('resize', this.resize, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.lastFrame = performance.now();
    });
    this.resize();
    this.start();
  }

  configure({ scene, theme, reducedMotion, performanceMode }) {
    const sceneChanged = scene && scene !== this.scene;
    if (scene) this.scene = scene;
    if (theme) this.theme = theme;
    if (typeof reducedMotion === 'boolean') this.reducedMotion = reducedMotion;
    if (typeof performanceMode === 'boolean') this.performanceMode = performanceMode;
    if (sceneChanged) this.seedParticles();
    this.draw(0);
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
    const starCount = this.performanceMode ? 32 : 96;
    this.stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height * 0.72,
      r: 0.5 + Math.random() * 1.55,
      phase: Math.random() * Math.PI * 2,
      speed: 0.35 + Math.random() * 1.0,
      tint: Math.random() > 0.78 ? 'gold' : Math.random() > 0.65 ? 'blue' : 'white',
    }));

    const rainCount = this.performanceMode ? 30 : 88;
    this.rain = Array.from({ length: rainCount }, () => ({
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      len: 16 + Math.random() * 28,
      speed: 260 + Math.random() * 210,
      alpha: 0.09 + Math.random() * 0.16,
      depth: 0.6 + Math.random() * 0.8,
    }));

    // Warm midnight city bokeh for Rainy Midnight
    const bokehCount = this.performanceMode ? 8 : 20;
    const bokehColors = [
      'rgba(229, 200, 136, 0.18)',
      'rgba(128, 188, 232, 0.16)',
      'rgba(162, 146, 224, 0.15)',
      'rgba(232, 152, 176, 0.12)',
    ];
    this.bokeh = Array.from({ length: bokehCount }, (_, i) => ({
      x: (this.width / bokehCount) * i + Math.random() * 48,
      y: this.height * (0.64 + Math.random() * 0.28),
      r: 14 + Math.random() * 34,
      color: bokehColors[i % bokehColors.length],
      phase: Math.random() * Math.PI * 2,
    }));

    const flyCount = this.performanceMode ? 12 : 28;
    this.fireflies = Array.from({ length: flyCount }, () => ({
      x: Math.random() * this.width,
      y: this.height * (0.42 + Math.random() * 0.52),
      r: 1.5 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      driftX: (Math.random() - 0.5) * 12,
      driftY: (Math.random() - 0.5) * 7,
    }));

    this.clouds = Array.from({ length: 8 }, (_, i) => ({
      x: (this.width / 6) * i - 60,
      y: this.height * (0.14 + (i % 4) * 0.13),
      w: 220 + (i % 3) * 130,
      h: 48 + (i % 3) * 20,
      speed: 3.5 + (i % 3) * 2.2,
      layer: i % 2,
    }));
  }

  start() {
    if (this.rafId) return;
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  loop(now) {
    this.rafId = requestAnimationFrame(this.loop);
    if (document.hidden) return;
    const minInterval = this.performanceMode ? 66 : 33;
    const dtMs = now - this.lastFrame;
    if (dtMs < minInterval) return;
    this.lastFrame = now;
    const dt = Math.min(dtMs / 1000, 0.1);
    if (!this.reducedMotion) {
      this.time += dt;
      this.draw(dt);
    }
  }

  draw(dt) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const isLight = this.theme === 'light' || this.scene === 'dawn';

    // 1. Rich Multi-Stop Sky Gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    if (isLight && this.scene === 'dawn') {
      sky.addColorStop(0, '#AEA0DA');
      sky.addColorStop(0.32, '#D3C7EE');
      sky.addColorStop(0.68, '#EDE4F7');
      sky.addColorStop(1, '#FAD8C8');
    } else if (isLight) {
      sky.addColorStop(0, '#B7AADE');
      sky.addColorStop(0.45, '#DCD3F2');
      sky.addColorStop(0.82, '#F1E8F7');
      sky.addColorStop(1, '#F8DDD3');
    } else if (this.scene === 'cosmic') {
      sky.addColorStop(0, '#050412');
      sky.addColorStop(0.4, '#130E2C');
      sky.addColorStop(0.78, '#231A46');
      sky.addColorStop(1, '#120E24');
    } else if (this.scene === 'ocean') {
      sky.addColorStop(0, '#050A18');
      sky.addColorStop(0.48, '#0E1F3C');
      sky.addColorStop(0.64, '#163156');
      sky.addColorStop(1, '#060D1D');
    } else if (this.scene === 'rainy') {
      sky.addColorStop(0, '#060914');
      sky.addColorStop(0.45, '#10192D');
      sky.addColorStop(0.8, '#1B243E');
      sky.addColorStop(1, '#0E1222');
    } else if (this.scene === 'enchanted') {
      sky.addColorStop(0, '#080616');
      sky.addColorStop(0.45, '#181434');
      sky.addColorStop(0.82, '#2B2046');
      sky.addColorStop(1, '#130F24');
    } else {
      // Aurora Night (Signature default)
      sky.addColorStop(0, '#050814');
      sky.addColorStop(0.42, '#0E1730');
      sky.addColorStop(0.76, '#1B1C3D');
      sky.addColorStop(1, '#0D1022');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 2. Celestial Bodies & Atmospheric Layers
    if (isLight) {
      this.drawDawnSunAndRays(ctx, w, h);
      this.drawDawnClouds(ctx, w, h, dt);
      this.drawLayeredRidges(ctx, w, h, true);
    } else {
      this.drawStars(ctx);
      this.drawShootingStar(ctx, w, h, dt);

      if (this.scene === 'aurora') {
        this.drawAuroraCurtains(ctx, w, h);
        this.drawCrescentMoon(ctx, w * 0.84, h * 0.17, 20, '#0C142A');
        this.drawLayeredRidges(ctx, w, h, false);
      } else if (this.scene === 'cosmic') {
        this.drawCosmicNebula(ctx, w, h);
        this.drawRingedPlanet(ctx, w * 0.82, h * 0.22);
        this.drawCosmicHorizon(ctx, w, h);
      } else if (this.scene === 'ocean') {
        this.drawCrescentMoon(ctx, w * 0.78, h * 0.2, 22, '#0B1830');
        this.drawMoonlitOcean(ctx, w, h);
      } else if (this.scene === 'rainy') {
        this.drawCitySkylineAndBokeh(ctx, w, h);
        this.drawRain(ctx, w, h, dt);
      } else if (this.scene === 'enchanted') {
        this.drawCrescentMoon(ctx, w * 0.83, h * 0.18, 21, '#14102C');
        this.drawEnchantedValley(ctx, w, h);
        this.drawFireflies(ctx, w, h, dt);
      }
    }
  }

  drawStars(ctx) {
    for (const s of this.stars) {
      const twinkle = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(this.time * s.speed + s.phase));
      ctx.fillStyle =
        s.tint === 'gold'
          ? `rgba(229, 200, 136, ${twinkle * 0.82})`
          : s.tint === 'blue'
          ? `rgba(148, 202, 245, ${twinkle * 0.78})`
          : `rgba(241, 239, 250, ${twinkle * 0.74})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawShootingStar(ctx, w, h, dt) {
    if (this.performanceMode || this.reducedMotion) return;
    if (!this.shootingStar.active && Math.random() < dt * 0.08) {
      this.shootingStar = {
        active: true,
        x: w * (0.2 + Math.random() * 0.6),
        y: h * (0.06 + Math.random() * 0.2),
        vx: 320 + Math.random() * 140,
        vy: 110 + Math.random() * 60,
        life: 0.75,
      };
    }
    if (!this.shootingStar.active) return;
    const st = this.shootingStar;
    st.x += st.vx * dt;
    st.y += st.vy * dt;
    st.life -= dt;
    if (st.life <= 0) {
      st.active = false;
      return;
    }
    const alpha = Math.min(1, st.life * 1.5);
    const grad = ctx.createLinearGradient(st.x, st.y, st.x - st.vx * 0.14, st.y - st.vy * 0.14);
    grad.addColorStop(0, `rgba(245, 242, 255, ${alpha * 0.8})`);
    grad.addColorStop(1, 'rgba(128, 188, 232, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(st.x, st.y);
    ctx.lineTo(st.x - st.vx * 0.14, st.y - st.vy * 0.14);
    ctx.stroke();
  }

  drawCrescentMoon(ctx, mx, my, radius, cutoutColor) {
    const halo = ctx.createRadialGradient(mx, my, radius * 0.6, mx, my, radius * 6.5);
    halo.addColorStop(0, 'rgba(160, 206, 245, 0.22)');
    halo.addColorStop(0.45, 'rgba(136, 119, 199, 0.08)');
    halo.addColorStop(1, 'rgba(8, 11, 23, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, radius * 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.fillStyle = 'rgba(244, 242, 252, 0.92)';
    ctx.beginPath();
    ctx.arc(mx, my, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cutoutColor;
    ctx.beginPath();
    ctx.arc(mx + radius * 0.36, my - radius * 0.18, radius * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ---- Scene 1: Aurora Night (Flowing curtains + 3-depth alpine ridges) ---- */
  drawAuroraCurtains(ctx, w, h) {
    if (this.performanceMode) return;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const bands = [
      { y: h * 0.22, c1: 'rgba(128, 188, 232, 0.17)', c2: 'rgba(124, 200, 180, 0.11)', amp: 46, speed: 0.2 },
      { y: h * 0.33, c1: 'rgba(142, 119, 212, 0.18)', c2: 'rgba(128, 188, 232, 0.09)', amp: 38, speed: -0.15 },
      { y: h * 0.42, c1: 'rgba(202, 136, 198, 0.1)', c2: 'rgba(136, 119, 199, 0.07)', amp: 28, speed: 0.12 },
    ];
    bands.forEach((b, idx) => {
      const grad = ctx.createLinearGradient(0, b.y - 120, 0, b.y + 160);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.4, b.c1);
      grad.addColorStop(0.75, b.c2);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, b.y + 150);
      for (let x = 0; x <= w + 48; x += 48) {
        const yOff =
          Math.sin(x * 0.0028 + this.time * b.speed + idx * 1.9) * b.amp +
          Math.cos(x * 0.0014 - this.time * 0.14 + idx) * (b.amp * 0.55);
        ctx.lineTo(x, b.y + yOff - 75);
      }
      ctx.lineTo(w, b.y + 160);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  drawLayeredRidges(ctx, w, h, isLight) {
    const layers = isLight
      ? [
          { y: h * 0.77, amp: 34, freq: 0.0024, color: 'rgba(164, 150, 206, 0.34)', shift: 0.4 },
          { y: h * 0.84, amp: 26, freq: 0.0036, color: 'rgba(134, 120, 184, 0.38)', shift: 2.1 },
          { y: h * 0.91, amp: 18, freq: 0.0048, color: 'rgba(104, 92, 156, 0.32)', shift: 4.0 },
        ]
      : [
          { y: h * 0.76, amp: 44, freq: 0.0022, color: 'rgba(20, 27, 54, 0.72)', shift: 0.6 },
          { y: h * 0.83, amp: 32, freq: 0.0035, color: 'rgba(14, 19, 39, 0.86)', shift: 2.4 },
          { y: h * 0.9, amp: 20, freq: 0.005, color: 'rgba(9, 12, 26, 0.95)', shift: 4.2 },
        ];

    layers.forEach((l) => {
      ctx.fillStyle = l.color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 32; x += 32) {
        const y =
          l.y +
          Math.sin(x * l.freq + l.shift) * l.amp +
          Math.cos(x * l.freq * 2.1 + l.shift) * (l.amp * 0.4);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    });

    // Subtle mist glow above foreground ridge
    const mist = ctx.createLinearGradient(0, h * 0.74, 0, h * 0.96);
    mist.addColorStop(0, isLight ? 'rgba(255, 240, 236, 0)' : 'rgba(128, 188, 232, 0)');
    mist.addColorStop(0.5, isLight ? 'rgba(255, 236, 228, 0.25)' : 'rgba(136, 119, 199, 0.09)');
    mist.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, h * 0.74, w, h * 0.22);
  }

  /* ---- Scene 2: Rainy Midnight (City silhouette, warm bokeh, layered rain) ---- */
  drawCitySkylineAndBokeh(ctx, w, h) {
    // Distant rainy skyline silhouette
    ctx.fillStyle = 'rgba(11, 16, 32, 0.85)';
    const base = h * 0.82;
    ctx.beginPath();
    ctx.moveTo(0, h);
    let x = 0;
    let seed = 1;
    while (x < w) {
      const bw = 36 + ((seed * 29) % 54);
      const bh = 28 + ((seed * 53) % 92);
      ctx.lineTo(x, base - bh);
      ctx.lineTo(x + bw, base - bh);
      x += bw + 6;
      seed++;
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Soft distant city bokeh lights
    if (!this.performanceMode) {
      for (const b of this.bokeh) {
        const pulse = 0.75 + 0.25 * Math.sin(this.time * 0.8 + b.phase);
        const g = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, b.r * pulse);
        g.addColorStop(0, b.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawRain(ctx, w, h, dt) {
    ctx.save();
    for (const drop of this.rain) {
      drop.y += drop.speed * drop.depth * dt;
      drop.x -= drop.speed * 0.1 * dt;
      if (drop.y > h) {
        drop.y = -drop.len;
        drop.x = Math.random() * (w + 90);
      }
      ctx.strokeStyle = `rgba(184, 212, 245, ${drop.alpha})`;
      ctx.lineWidth = drop.depth > 1.1 ? 1.3 : 0.85;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - 2.4, drop.y + drop.len);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---- Scene 3: Cosmic Dream (Nebula clouds + Ringed Planet + Horizon) ---- */
  drawCosmicNebula(ctx, w, h) {
    if (this.performanceMode) return;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const clouds = [
      { x: w * 0.25 + Math.sin(this.time * 0.1) * 24, y: h * 0.32, r: 320, c: 'rgba(136, 119, 199, 0.19)' },
      { x: w * 0.68 + Math.cos(this.time * 0.08) * 28, y: h * 0.44, r: 290, c: 'rgba(128, 188, 232, 0.14)' },
      { x: w * 0.48, y: h * 0.72, r: 270, c: 'rgba(217, 140, 168, 0.12)' },
    ];
    for (const c of clouds) {
      const g = ctx.createRadialGradient(c.x, c.y, 12, c.x, c.y, c.r);
      g.addColorStop(0, c.c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawRingedPlanet(ctx, px, py) {
    ctx.save();
    const glow = ctx.createRadialGradient(px, py, 16, px, py, 120);
    glow.addColorStop(0, 'rgba(162, 146, 224, 0.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, py, 120, 0, Math.PI * 2);
    ctx.fill();

    // Planet sphere
    const pg = ctx.createRadialGradient(px - 10, py - 10, 4, px, py, 32);
    pg.addColorStop(0, '#9E90DE');
    pg.addColorStop(0.65, '#3E3373');
    pg.addColorStop(1, '#14102E');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, 30, 0, Math.PI * 2);
    ctx.fill();

    // Subtle planetary ring
    ctx.strokeStyle = 'rgba(229, 200, 136, 0.36)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py, 56, 13, -0.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawCosmicHorizon(ctx, w, h) {
    const g = ctx.createLinearGradient(0, h * 0.78, 0, h);
    g.addColorStop(0, 'rgba(20, 15, 44, 0)');
    g.addColorStop(1, 'rgba(9, 7, 22, 0.92)');
    ctx.fillStyle = g;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
  }

  /* ---- Scene 4: Moonlit Ocean (Distant headland + Shimmering tides) ---- */
  drawMoonlitOcean(ctx, w, h) {
    const horizon = h * 0.65;

    // Distant headland silhouette
    ctx.fillStyle = '#09152B';
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.quadraticCurveTo(w * 0.18, horizon - 38, w * 0.38, horizon);
    ctx.lineTo(0, horizon);
    ctx.fill();

    // Deep ocean plane
    const sea = ctx.createLinearGradient(0, horizon, 0, h);
    sea.addColorStop(0, '#102648');
    sea.addColorStop(0.5, '#09172E');
    sea.addColorStop(1, '#050B18');
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizon, w, h - horizon);

    // Gentle wave swells
    ctx.strokeStyle = 'rgba(128, 188, 232, 0.08)';
    ctx.lineWidth = 1.2;
    for (let row = 0; row < 6; row++) {
      const y = horizon + 20 + row * ((h - horizon) / 6);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 40) {
        const wy = y + Math.sin(x * 0.012 + this.time * 0.9 + row) * 3;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    // Moonbeam reflection path
    const cx = w * 0.78;
    for (let i = 0; i < 18; i++) {
      const y = horizon + 8 + i * ((h - horizon) / 18);
      const spread = 16 + i * 7.5;
      const shift = Math.sin(this.time * 1.05 + i * 0.7) * 11;
      ctx.fillStyle = `rgba(196, 224, 250, ${0.18 - i * 0.008})`;
      ctx.beginPath();
      ctx.roundRect(cx - spread / 2 + shift, y, spread, 2.2, 2);
      ctx.fill();
    }
  }

  /* ---- Scene 5: Enchanted Night (Twilight valley + Warm fireflies) ---- */
  drawEnchantedValley(ctx, w, h) {
    this.drawLayeredRidges(ctx, w, h, false);
    // Warm distant lantern aura in valley
    const g = ctx.createRadialGradient(w * 0.22, h * 0.82, 8, w * 0.22, h * 0.82, 180);
    g.addColorStop(0, 'rgba(229, 200, 136, 0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w * 0.22, h * 0.82, 180, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFireflies(ctx, w, h, dt) {
    for (const f of this.fireflies) {
      f.x += (f.driftX + Math.sin(this.time * 0.55 + f.phase) * 9) * dt;
      f.y += (f.driftY + Math.cos(this.time * 0.42 + f.phase) * 6) * dt;
      if (f.x < 0) f.x = w;
      if (f.x > w) f.x = 0;
      if (f.y < h * 0.32) f.y = h * 0.92;
      if (f.y > h * 0.95) f.y = h * 0.38;

      const glow = 0.22 + 0.68 * (0.5 + 0.5 * Math.sin(this.time * 1.5 + f.phase));
      const g = ctx.createRadialGradient(f.x, f.y, 0.5, f.x, f.y, f.r * 5.2);
      g.addColorStop(0, `rgba(229, 200, 136, ${glow})`);
      g.addColorStop(1, 'rgba(229, 200, 136, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---- Scene 6: Lavender Dawn (Warm morning glow + Layered clouds) ---- */
  drawDawnSunAndRays(ctx, w, h) {
    const sx = w * 0.8;
    const sy = h * 0.22;
    const sunGrad = ctx.createRadialGradient(sx, sy, 12, sx, sy, 260);
    sunGrad.addColorStop(0, 'rgba(255, 246, 224, 0.88)');
    sunGrad.addColorStop(0.35, 'rgba(250, 210, 188, 0.42)');
    sunGrad.addColorStop(0.7, 'rgba(216, 194, 242, 0.16)');
    sunGrad.addColorStop(1, 'rgba(248, 214, 192, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, 260, 0, Math.PI * 2);
    ctx.fill();
  }

  drawDawnClouds(ctx, w, h, dt) {
    ctx.save();
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x - c.w > w) c.x = -c.w;
      const g = ctx.createRadialGradient(c.x, c.y, 8, c.x, c.y, c.w * 0.58);
      g.addColorStop(0, c.layer === 0 ? 'rgba(255, 252, 255, 0.62)' : 'rgba(255, 236, 232, 0.5)');
      g.addColorStop(0.55, 'rgba(244, 232, 252, 0.22)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w * 0.64, c.h, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
