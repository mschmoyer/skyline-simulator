import { Effects } from './effects.js';
import { BUILDING_CONFIGS, BUILDING_SYNERGIES, ZONE_COLORS } from '../core/building.js'; // — "Juice" Jenny
import { BASE_GROWTH_THRESHOLD, GROWTH_THRESHOLD_PER_LEVEL } from '../core/simulation.js';

// Satisfaction dot color thresholds — hoisted to avoid per-frame work
const SAT_COLOR_HIGH = '#44cc88';
const SAT_COLOR_MID = '#ffcc44';
const SAT_COLOR_LOW = '#ff4444';
// Zones that show satisfaction indicators
const RCI_ZONES = { residential: true, commercial: true, industrial: true };

// Mini-map decoration colors — hoisted to avoid per-frame allocation
const MINI_MAP_DECO_COLORS = { park: '#33bb33', fountain: '#2266cc', road: '#777', pond: '#2255aa' };

// Emoji lookup for inspect bubble — "Buttons" Boris
const INSPECT_EMOJIS = {
  house: '\u{1F3E0}', shop: '\u{1F6D2}', office: '\u{1F3E2}', apartment: '\u{1F3E8}',
  hotel: '\u{2B50}', tower: '\u{1F3D7}\u{FE0F}', skyscraper: '\u{1F3EC}', megatower: '\u{1F451}',
  powerPlant: '\u{26A1}', waterTower: '\u{1F4A7}', lighthouse: '\u{1F3EF}',
  ferrisWheel: '\u{1F3A1}', castle: '\u{1F3F0}', rocketLaunchpad: '\u{1F680}',
};

export class Renderer {
  constructor(game) {
    this.game = game;
    this.ctx = game.ctx;
    this.tileWidth = 64;
    this.tileHeight = 32;
    this.offsetX = game.canvas.width / 2;
    this.offsetY = game.canvas.height / 3;
    // Pre-bake star positions. No recalc per frame. — Sam
    this.stars = [];
    const starColors = ['#ffffff', '#ffffff', '#ffffff', '#aaccff', '#ffccaa', '#ffffaa', '#ffaaaa'];
    for (let i = 0; i < 80; i++) {
      this.stars.push({
        nx: (i * 137 + 43) % 1920 / 1920,
        ny: (i * 97 + 17) % 400 / 1000,
        size: (i % 3 === 0) ? 2 : 1,
        twinkle: Math.random() * Math.PI * 2,
        color: starColors[i % starColors.length],
      });
    }

    // Pre-bake cloud blob positions for cloud layer — "Juice" Jenny
    this._cloudBlobs = [];
    const CLOUD_COUNT = 12;
    for (let i = 0; i < CLOUD_COUNT; i++) {
      this._cloudBlobs.push({
        offsetX: (i * 173 + 29) % 600 - 300,
        offsetY: (i * 67 + 11) % 80 - 40,
        radiusX: 40 + (i * 37) % 50,
        radiusY: 12 + (i * 23) % 14,
        alphaBase: 0.12 + (i % 5) * 0.03,
      });
    }
    this._cloudLayerHeight = 260;

    // Shooting star state — rare magical streaks across the night sky
    this._shootingStars = [];
    this._shootingStarTimer = 8 + Math.random() * 12; // first one in 8-20s

    // Dust puff state — small clouds when buildings land during placement
    this._dustPuffs = [];
    this._dustTriggered = new Set(); // track which buildings already spawned dust

    // Cloud shadow state — drifting dark patches across the ground
    const SHADOW_COUNT = 4;
    this._cloudShadows = [];
    for (let i = 0; i < SHADOW_COUNT; i++) {
      this._cloudShadows.push({
        gridX: Math.random() * 32,
        gridY: Math.random() * 32,
        radiusX: 3 + Math.random() * 4,
        radiusY: 2 + Math.random() * 3,
        speed: 0.3 + Math.random() * 0.4,
        angle: 0.6 + Math.random() * 0.3, // drift direction (radians)
      });
    }

    // Reusable objects to avoid per-frame allocations — "Juice" Jenny
    this._ambientResult = { ambient: 1, nightFactor: 0 };
    this._screenResult = { x: 0, y: 0 };
    this._tallTops = [];

    // Hot air balloon state — ambient sky decoration — "Buttons" Boris
    this._balloons = [
      { x: 0.2, y: 45, speed: 0.012, dir: 1, color: '#cc3333', bobPhase: 0 },
      { x: 0.55, y: 70, speed: 0.016, dir: -1, color: '#ddaa22', bobPhase: 2.1 },
      { x: 0.8, y: 55, speed: 0.010, dir: 1, color: '#3377cc', bobPhase: 4.2 },
    ];
    this._balloonTime = 0;

    // Sailboat state — drifts along river tiles during daytime
    this._sailboat = { progress: 0, speed: 0.02 };

    // Airplane state — crosses sky during daytime
    this._airplane = { x: -0.1, y: 0.12, speed: 0.0003, active: true };

    // Lightning flash state — during rain
    this._lightningTimer = 0;
    this._lightningFlash = 0;
  }

  /**
   * Convert grid coordinates to screen coordinates.
   * When called during render (inside camera transform), returns transformed coords.
   * When called outside render, returns raw world coords + base offset.
   */
  gridToScreen(gridX, gridY) {
    // Apply rotation transform before isometric projection — "Juice" Jenny
    const camera = this.game.camera;
    const rot = camera ? camera.rotation : 0;
    let rx = gridX;
    let ry = gridY;
    if (rot === 1) {
      const gs = this.game.grid.width - 1;
      rx = gs - gridY;
      ry = gridX;
    } else if (rot === 2) {
      const gs = this.game.grid.width - 1;
      rx = gs - gridX;
      ry = gs - gridY;
    } else if (rot === 3) {
      const gs = this.game.grid.width - 1;
      rx = gridY;
      ry = gs - gridX;
    }
    const x = (rx - ry) * (this.tileWidth / 2) + this.offsetX;
    const y = (rx + ry) * (this.tileHeight / 2) + this.offsetY;
    return { x, y };
  }

  /**
   * Apply the camera transform to the canvas context. Call before drawing world objects.
   * -- "Lint" Linda
   */
  applyCameraTransform(ctx) {
    const camera = this.game.camera;
    if (!camera) return;
    const canvas = this.game.canvas;
    // Translate to screen center, apply zoom, then apply camera offset
    ctx.translate(canvas.width / 2, canvas.height / 3);
    ctx.scale(camera.zoom, camera.zoom);
    const shake = camera.getShakeOffset ? camera.getShakeOffset() : { x: 0, y: 0 };
    ctx.translate(-canvas.width / 2 + camera.x + shake.x, -canvas.height / 3 + camera.y + shake.y);
  }

  /**
   * Iterate grid cells in back-to-front order for correct isometric overlap.
   * Order depends on camera rotation. — "Juice" Jenny
   */
  _forEachTileBackToFront(callback) {
    const w = this.game.grid.width;
    const h = this.game.grid.height;
    const rot = this.game.camera ? this.game.camera.rotation : 0;
    if (rot === 0) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) callback(x, y);
    } else if (rot === 1) {
      for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) callback(x, y);
    } else if (rot === 2) {
      for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) callback(x, y);
    } else {
      for (let y = 0; y < h; y++) for (let x = w - 1; x >= 0; x--) callback(x, y);
    }
  }

  render() {
    const { ctx } = this;
    const canvas = this.game.canvas;

    // Base offset: center of screen (before camera). This stays constant.
    this.offsetX = canvas.width / 2;
    this.offsetY = canvas.height / 3;

    // Draw sky gradient (NOT affected by camera -- it's the backdrop)
    this.drawSky(ctx, canvas);

    // ── Begin camera-transformed world drawing ── "Lint" Linda
    ctx.save();
    this.applyCameraTransform(ctx);

    // Draw ground tiles (back to front for proper overlap, rotation-aware)
    this._forEachTileBackToFront((x, y) => this.drawGroundTile(x, y));

    // Sailboat drifting along river
    this._drawSailboat(ctx);

    // Draw auto-roads AFTER ground tiles, BEFORE shadows — "Ship It" Sam
    if (this.game.autoRoads) {
      this._forEachTileBackToFront((x, y) => {
        const road = this.game.autoRoads.getRoad(x, y);
        if (road) this.drawAutoRoad(road);
      });
      // Draw tiny cars on roads
      this.drawRoadCars();
    }

    // Rain puddles on ground tiles
    this._drawPuddles(ctx);

    // Drifting cloud shadows across the ground during daytime
    this._drawCloudShadows(ctx);

    // Morning fog — ground-level haze at dawn
    this._drawMorningFog(ctx);

    // Compute sun position for shadow casting — "Buttons" Boris
    const cycle = this.game.dayNightCycle;
    const celestial = cycle ? cycle.getCelestialPosition() : null;
    const hasSunShadow = celestial && celestial.isSun;

    // Draw building shadows first (beneath all buildings)
    if (hasSunShadow) {
      this._forEachTileBackToFront((x, y) => {
        const building = this.game.grid.getBuilding(x, y);
        if (building) {
          const screen = this.gridToScreen(building.gridX, building.gridY);
          const scale = building.animating ? building.animScale : 1;
          const height = building.height * scale;
          Effects.drawShadow(ctx, screen.x, screen.y, this.tileWidth, this.tileHeight, height, celestial.x, celestial.y);
        }
      });
    }

    // Draw buildings and decorations (back to front, rotation-aware) — Sam
    this._forEachTileBackToFront((x, y) => {
      const cell = this.game.grid.getCell(x, y);
      if (cell) {
        if (cell.isDecoration) {
          this.drawDecoration(cell);
        } else {
          this.drawBuilding(cell);
        }
      }
    });

    // Draw dust puffs from building placement
    this._updateAndDrawDustPuffs(ctx);

    // Draw cloud layer over buildings — "Juice" Jenny
    this.drawCloudLayer();

    // Draw hot air balloons (after buildings/clouds, before UI) — "Buttons" Boris
    this._updateAndDrawBalloons(ctx, canvas);

    // Draw demolish countdown overlay — "Buttons" Boris
    this.drawDemolishOverlay();

    // Draw failed-placement red X — "Buttons" Boris
    this.drawFailEffect();

    // Draw canvas inspect bubble — "Buttons" Boris
    this.drawInspectBubble();

    // Draw hover highlight
    this.drawHover();

    ctx.restore();
    // ── End camera-transformed world drawing ──

    // Draw mini-map (screen-space, not affected by camera) -- "Lint" Linda
    this.drawMiniMap(ctx, canvas);
  }

  drawSky(ctx, canvas) {
    // Day/night sky — driven by cycle. Static fallback if no cycle. — Sam
    const cycle = this.game.dayNightCycle;

    if (cycle) {
      const sky = cycle.getSkyColors();
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, sky.top);
      gradient.addColorStop(0.5, sky.mid);
      gradient.addColorStop(1, sky.bottom);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Stars fade in at night, out during day
      const starAlpha = cycle.getStarAlpha();
      if (starAlpha > 0.01) {
        const t = cycle.getTimeOfDay();
        for (const star of this.stars) {
          // Twinkle: slight alpha oscillation per star
          const twinkleAlpha = 0.6 + 0.4 * Math.sin(t * 200 + star.twinkle);
          ctx.globalAlpha = starAlpha * twinkleAlpha;
          ctx.fillStyle = star.color;
          ctx.fillRect(
            Math.floor(star.nx * canvas.width),
            Math.floor(star.ny * canvas.height),
            star.size, star.size
          );
        }
        ctx.globalAlpha = 1;

        // Shooting stars — magical streaks across the night sky
        this._drawShootingStars(ctx, canvas, starAlpha);
      }

      // Sun or moon — simple circle riding an arc across the sky
      const body = cycle.getCelestialPosition();
      const bx = canvas.width * 0.1 + body.x * canvas.width * 0.8;
      const by = canvas.height * 0.45 - body.y * canvas.height * 0.35;

      ctx.beginPath();
      ctx.arc(bx, by, 18, 0, Math.PI * 2);
      if (body.isSun) {
        // Sun: warm glow
        ctx.fillStyle = '#ffe866';
        ctx.shadowColor = '#ffcc00';
        ctx.shadowBlur = 30;
      } else {
        // Moon: cool silver
        ctx.fillStyle = '#dde8f0';
        ctx.shadowColor = '#aaccee';
        ctx.shadowBlur = 20;
      }
      ctx.fill();
      ctx.shadowBlur = 0;

      // Golden sun flare at sunrise and sunset
      if (body.isSun) {
        const tod = cycle.getTimeOfDay();
        // Sunrise: 0.2-0.3, Sunset: 0.7-0.85
        let flareIntensity = 0;
        if (tod >= 0.2 && tod <= 0.3) {
          flareIntensity = 1 - Math.abs(tod - 0.25) / 0.05;
        } else if (tod >= 0.7 && tod <= 0.85) {
          flareIntensity = 1 - Math.abs(tod - 0.775) / 0.075;
        }
        if (flareIntensity > 0.01) {
          const flareR = 80 + flareIntensity * 60;
          const grad = ctx.createRadialGradient(bx, by, 10, bx, by, flareR);
          grad.addColorStop(0, `rgba(255, 200, 50, ${flareIntensity * 0.5})`);
          grad.addColorStop(0.5, `rgba(255, 150, 50, ${flareIntensity * 0.2})`);
          grad.addColorStop(1, 'rgba(255, 100, 30, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(bx - flareR, by - flareR, flareR * 2, flareR * 2);
        }
      }

      // Airplane with contrail during daytime
      if (cycle.getAmbientLight() > 0.6) {
        const ap = this._airplane;
        ap.x += ap.speed;
        if (ap.x > 1.15) { ap.x = -0.15; ap.y = 0.08 + Math.random() * 0.1; }
        const apx = Math.floor(ap.x * canvas.width);
        const apy = Math.floor(ap.y * canvas.height);
        // Contrail — fading white line behind plane
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(apx, apy);
        ctx.lineTo(apx - 80, apy + 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.beginPath();
        ctx.moveTo(apx - 80, apy + 2);
        ctx.lineTo(apx - 160, apy + 4);
        ctx.stroke();
        // Plane body — tiny cross shape
        ctx.fillStyle = 'rgba(200, 200, 210, 0.7)';
        ctx.fillRect(apx - 3, apy - 1, 6, 2); // fuselage
        ctx.fillRect(apx - 1, apy - 3, 2, 6); // wings
      }

      // Lightning flash during rain
      const rWeather = this.game.weather;
      if (rWeather && rWeather.state === 'rain') {
        this._lightningTimer -= 1 / 60;
        if (this._lightningTimer <= 0) {
          this._lightningTimer = 12 + Math.random() * 18;
          this._lightningFlash = 0.3;
        }
        if (this._lightningFlash > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${this._lightningFlash})`;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          this._lightningFlash -= 1 / 60 * 3;
        }
      }

      // Migratory birds in V-formation at dawn and dusk
      const fTod = cycle.getTimeOfDay();
      const isDawnDusk = (fTod >= 0.22 && fTod <= 0.35) || (fTod >= 0.65 && fTod <= 0.78);
      if (isDawnDusk) {
        const flockX = ((fTod * 800) % (canvas.width + 100)) - 50;
        const flockY = canvas.height * 0.15;
        const FLOCK_SIZE = 5;
        ctx.fillStyle = 'rgba(40, 30, 30, 0.5)';
        for (let fi = 0; fi < FLOCK_SIZE; fi++) {
          const side = fi < FLOCK_SIZE / 2 ? -1 : 1;
          const rank = fi < FLOCK_SIZE / 2 ? fi : fi - Math.floor(FLOCK_SIZE / 2);
          const fbx = flockX - rank * 8 * side;
          const fby = flockY + rank * 5;
          const wingFlap = Math.sin(fTod * 500 + fi * 1.8) * 2;
          // V-shaped bird silhouette
          ctx.beginPath();
          ctx.moveTo(fbx - 3, fby + wingFlap);
          ctx.lineTo(fbx, fby);
          ctx.lineTo(fbx + 3, fby + wingFlap);
          ctx.strokeStyle = 'rgba(40, 30, 30, 0.5)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

    } else {
      // Fallback static sky if cycle not initialized yet
      const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
      gradient.addColorStop(0, '#0f0c29');
      gradient.addColorStop(0.5, '#302b63');
      gradient.addColorStop(1, '#24243e');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  /**
   * Shooting stars: spawn, animate, and render bright streaks across the night sky.
   * Uses wall-clock dt derived from dayNightCycle for timing.
   */
  _drawShootingStars(ctx, canvas, starAlpha) {
    const cycle = this.game.dayNightCycle;
    if (!cycle) return;
    const dt = 1 / 60; // approximate frame dt

    // Spawn timer
    this._shootingStarTimer -= dt;
    if (this._shootingStarTimer <= 0 && this._shootingStars.length < 2) {
      const startX = Math.random() * canvas.width * 0.6 + canvas.width * 0.1;
      const startY = Math.random() * canvas.height * 0.15 + 10;
      const angle = 0.3 + Math.random() * 0.5; // downward-right angle
      const speed = 600 + Math.random() * 400;
      this._shootingStars.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1.0,
        maxLife: 0.5 + Math.random() * 0.3,
        trail: [],
      });
      this.game.audio.playAt('shootingStar', startX, canvas.width);
      this._shootingStarTimer = 15 + Math.random() * 25;
    }

    // Update and render
    for (let i = this._shootingStars.length - 1; i >= 0; i--) {
      const s = this._shootingStars[i];
      s.trail.push({ x: s.x, y: s.y, life: 0.3 });
      if (s.trail.length > 12) s.trail.shift();
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt / s.maxLife;
      for (let j = s.trail.length - 1; j >= 0; j--) {
        s.trail[j].life -= dt * 2.5;
        if (s.trail[j].life <= 0) s.trail.splice(j, 1);
      }

      if (s.life <= 0) {
        this._shootingStars.splice(i, 1);
        continue;
      }

      const alpha = Math.max(0, s.life) * starAlpha;

      // Draw trail
      for (let j = 0; j < s.trail.length; j++) {
        const t = s.trail[j];
        const ta = t.life * alpha * 0.6;
        ctx.globalAlpha = ta;
        ctx.fillStyle = '#ffffff';
        const sz = 1 + j * 0.15;
        ctx.fillRect(Math.floor(t.x), Math.floor(t.y), sz, sz);
      }

      // Draw head — bright white dot with glow
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#aaddff';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(Math.floor(s.x), Math.floor(s.y), 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }

  _updateAndDrawDustPuffs(ctx) {
    const dt = 1 / 60;
    for (let i = this._dustPuffs.length - 1; i >= 0; i--) {
      const p = this._dustPuffs[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 30 * dt; // slight gravity
      p.life -= dt / p.maxLife;
      if (p.life <= 0) {
        this._dustPuffs.splice(i, 1);
        continue;
      }
      const alpha = p.life * 0.6;
      const r = p.radius * (1 + (1 - p.life) * 2);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(180, 160, 130, ${alpha})`;
      ctx.fill();
    }
  }

  _drawPuddles(ctx) {
    const weather = this.game.weather;
    if (!weather || !weather._puddles || weather._puddles.length === 0) return;
    const dur = weather._puddleDuration;
    ctx.save();
    for (const p of weather._puddles) {
      const scr = this.gridToScreen(p.gridX, p.gridY);
      const fade = p.life / dur; // 1 = fresh, 0 = gone
      const rx = 8 * fade;
      const ry = 4 * fade;
      ctx.beginPath();
      ctx.ellipse(scr.x, scr.y + this.tileHeight * 0.5, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(60, 120, 180, ${fade * 0.25})`;
      ctx.fill();
      // Tiny highlight reflection
      ctx.fillStyle = `rgba(200, 230, 255, ${fade * 0.2})`;
      ctx.fillRect(Math.floor(scr.x - 2), Math.floor(scr.y + this.tileHeight * 0.5 - 1), 3, 1);
      // Night building light reflection in puddles
      const { nightFactor: pNf } = this._getAmbient();
      if (pNf > 0.3 && fade > 0.3) {
        const adjB = this.game.grid.getBuilding(p.gridX, p.gridY - 1)
          || this.game.grid.getBuilding(p.gridX + 1, p.gridY)
          || this.game.grid.getBuilding(p.gridX - 1, p.gridY);
        if (adjB) {
          const refAlpha = pNf * fade * 0.15;
          ctx.fillStyle = `rgba(255, 238, 136, ${refAlpha})`;
          ctx.beginPath();
          ctx.ellipse(scr.x, scr.y + this.tileHeight * 0.5, rx * 0.6, ry * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  _drawCloudShadows(ctx) {
    const dnCycle = this.game.dayNightCycle;
    if (!dnCycle) return;
    const amb = dnCycle.getAmbientLight();
    if (amb < 0.5) return;
    const tod = dnCycle.getTimeOfDay();
    const gW = this.game.grid.width;
    const gH = this.game.grid.height;
    ctx.save();
    for (const cs of this._cloudShadows) {
      cs.gridX += Math.cos(cs.angle) * cs.speed * (1 / 60);
      cs.gridY += Math.sin(cs.angle) * cs.speed * (1 / 60);
      if (cs.gridX > gW + cs.radiusX) cs.gridX = -cs.radiusX;
      if (cs.gridX < -cs.radiusX) cs.gridX = gW + cs.radiusX;
      if (cs.gridY > gH + cs.radiusY) cs.gridY = -cs.radiusY;
      if (cs.gridY < -cs.radiusY) cs.gridY = gH + cs.radiusY;
      const scr = this.gridToScreen(cs.gridX, cs.gridY);
      const rx = cs.radiusX * this.tileWidth * 0.5;
      const ry = cs.radiusY * this.tileHeight * 0.5;
      const pulse = 0.08 + 0.03 * Math.sin(tod * 10 + cs.gridX);
      ctx.beginPath();
      ctx.ellipse(scr.x, scr.y + this.tileHeight * 0.5, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0,0,0,${pulse})`;
      ctx.fill();
    }
    ctx.restore();
  }

  // Morning fog — translucent haze low on the ground at dawn
  _drawMorningFog(ctx) {
    const dnCycle = this.game.dayNightCycle;
    if (!dnCycle) return;
    const tod = dnCycle.getTimeOfDay();
    // Fog visible during early morning (0.2-0.32)
    if (tod < 0.2 || tod > 0.32) return;
    const fogIntensity = 1 - Math.abs(tod - 0.26) / 0.06;
    if (fogIntensity <= 0) return;

    const grid = this.game.grid;
    const gW = grid.width;
    const gH = grid.height;
    ctx.save();
    ctx.globalAlpha = fogIntensity * 0.2;
    // Draw fog ellipses across the map in a scattered pattern
    for (let i = 0; i < 8; i++) {
      const fx = (i * 4.7 + tod * 30) % gW;
      const fy = (i * 3.3 + 2) % gH;
      const scr = this.gridToScreen(fx, fy);
      ctx.beginPath();
      ctx.ellipse(
        scr.x, scr.y + this.tileHeight / 2,
        this.tileWidth * 2, this.tileHeight * 0.8,
        0, 0, Math.PI * 2
      );
      ctx.fillStyle = '#ddddee';
      ctx.fill();
    }
    ctx.restore();
  }

  // Phase 1: Foundation — dirt/gravel pad with corner posts — "Buttons" Boris
  _drawFoundationPad(ctx, x, y, tw, th, fadeFactor) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.closePath();
    ctx.fillStyle = '#7A6545';
    ctx.fill();
    // Gravel speckle
    ctx.fillStyle = '#9B8565';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(x + ((i * 17 + 5) % tw) - tw / 2, y + th / 4 + ((i * 11 + 3) % (th / 2)), 2, 1);
    }
    ctx.strokeStyle = '#5B4525';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Corner posts rise with fadeFactor
    const postH = Math.floor(8 * (fadeFactor || 1));
    ctx.fillStyle = '#AA7733';
    ctx.fillRect(x - 1, y - postH, 2, postH + 2);
    ctx.fillRect(x + tw / 2 - 2, y + th / 2 - postH, 2, postH + 2);
    ctx.fillRect(x - 1, y + th - 2, 2, postH + 2);
    ctx.fillRect(x - tw / 2, y + th / 2 - postH, 2, postH + 2);
    if (postH > 2) {
      ctx.fillStyle = '#DDAA44';
      ctx.fillRect(x - 1, y - postH - 1, 2, 2);
      ctx.fillRect(x + tw / 2 - 2, y + th / 2 - postH - 1, 2, 2);
      ctx.fillRect(x - 1, y + th + postH - 3, 2, 2);
      ctx.fillRect(x - tw / 2, y + th / 2 - postH - 1, 2, 2);
    }
  }

  // Phase 2: Wooden frame skeleton — studs and cross-beams — "Buttons" Boris
  _drawFraming(ctx, x, y, tw, th, height, growFactor) {
    const baseY = y + th / 2;
    const frameH = Math.floor(height * growFactor);
    if (frameH < 2) return;
    ctx.save();
    // Main structural beams
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#8B6830';
    ctx.beginPath();
    ctx.moveTo(x - tw / 2 + 4, baseY);
    ctx.lineTo(x - tw / 2 + 4, baseY - frameH);
    ctx.moveTo(x + tw / 2 - 4, baseY);
    ctx.lineTo(x + tw / 2 - 4, baseY - frameH);
    ctx.moveTo(x, baseY);
    ctx.lineTo(x, baseY - frameH);
    ctx.stroke();
    // Interior studs
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#A07840';
    ctx.beginPath();
    ctx.moveTo(x - tw / 4, baseY);
    ctx.lineTo(x - tw / 4, baseY - frameH);
    ctx.moveTo(x + tw / 4, baseY);
    ctx.lineTo(x + tw / 4, baseY - frameH);
    ctx.stroke();
    // Floor beams + top plate
    ctx.strokeStyle = '#8B6830';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - tw / 2 + 3, baseY - frameH);
    ctx.lineTo(x + tw / 2 - 3, baseY - frameH);
    for (let py = baseY - 15; py > baseY - frameH; py -= 15) {
      ctx.moveTo(x - tw / 2 + 3, py);
      ctx.lineTo(x + tw / 2 - 3, py);
    }
    ctx.stroke();
    // Diagonal braces
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(139, 104, 48, 0.5)';
    ctx.beginPath();
    for (let py = baseY; py > baseY - frameH + 15; py -= 30) {
      ctx.moveTo(x - tw / 2 + 4, py);
      ctx.lineTo(x, py - 15);
      ctx.moveTo(x, py);
      ctx.lineTo(x + tw / 2 - 4, py - 15);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Phase 3-4: External scaffolding — grey metal poles + platforms — "Buttons" Boris
  _drawScaffolding(ctx, x, y, tw, th, height, _growFactor, alpha) {
    const baseY = y + th / 2;
    ctx.save();
    ctx.globalAlpha = alpha;
    // Outer poles (grey metal)
    ctx.strokeStyle = '#888888';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - tw / 2 - 2, baseY);
    ctx.lineTo(x - tw / 2 - 2, baseY - height - 4);
    ctx.moveTo(x - tw / 2 + 6, baseY);
    ctx.lineTo(x - tw / 2 + 6, baseY - height - 4);
    ctx.moveTo(x + tw / 2 + 2, baseY);
    ctx.lineTo(x + tw / 2 + 2, baseY - height - 4);
    ctx.moveTo(x + tw / 2 - 6, baseY);
    ctx.lineTo(x + tw / 2 - 6, baseY - height - 4);
    ctx.stroke();
    // Wooden platforms
    ctx.strokeStyle = '#996633';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let py = baseY; py > baseY - height; py -= 14) {
      ctx.moveTo(x - tw / 2 - 3, py);
      ctx.lineTo(x - tw / 2 + 7, py);
      ctx.moveTo(x + tw / 2 - 7, py);
      ctx.lineTo(x + tw / 2 + 3, py);
    }
    ctx.stroke();
    // X-braces
    ctx.strokeStyle = 'rgba(136, 136, 136, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let py = baseY; py > baseY - height + 14; py -= 28) {
      ctx.moveTo(x - tw / 2 - 2, py);
      ctx.lineTo(x - tw / 2 + 6, py - 14);
      ctx.moveTo(x - tw / 2 + 6, py);
      ctx.lineTo(x - tw / 2 - 2, py - 14);
      ctx.moveTo(x + tw / 2 - 6, py);
      ctx.lineTo(x + tw / 2 + 2, py - 14);
      ctx.moveTo(x + tw / 2 + 2, py);
      ctx.lineTo(x + tw / 2 - 6, py - 14);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Construction crane visible while a building is being built
  _drawConstructionCrane(ctx, x, y, _tw, _th, height, building) {
    const t = building.totalTime || 0;
    const { ambient } = this._getAmbient();
    const craneTop = y - height - 12;
    const poleX = Math.floor(x + 6);

    // Vertical mast
    ctx.fillStyle = this._dimColor('#ddaa22', ambient);
    ctx.fillRect(poleX, Math.floor(craneTop), 2, Math.floor(height + 12));

    // Horizontal boom (rotating slowly)
    const armLen = 18;
    const swing = Math.sin(t * 0.6) * 0.4;
    const armEndX = poleX + Math.cos(swing) * armLen;
    const armEndY = craneTop + Math.sin(swing) * armLen * 0.25;
    ctx.strokeStyle = this._dimColor('#ddaa22', ambient);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(poleX + 1, Math.floor(craneTop));
    ctx.lineTo(Math.floor(armEndX), Math.floor(armEndY));
    ctx.stroke();

    // Counterweight (short arm opposite direction)
    const cwX = poleX - Math.cos(swing) * 6;
    const cwY = craneTop - Math.sin(swing) * 6 * 0.25;
    ctx.beginPath();
    ctx.moveTo(poleX + 1, Math.floor(craneTop));
    ctx.lineTo(Math.floor(cwX), Math.floor(cwY));
    ctx.stroke();
    ctx.fillStyle = this._dimColor('#999', ambient);
    ctx.fillRect(Math.floor(cwX) - 2, Math.floor(cwY) - 1, 4, 3);

    // Hanging cable + hook from boom tip
    const cableLen = 8 + Math.sin(t * 1.2) * 3;
    ctx.strokeStyle = this._dimColor('#777', ambient);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(Math.floor(armEndX), Math.floor(armEndY));
    ctx.lineTo(Math.floor(armEndX), Math.floor(armEndY + cableLen));
    ctx.stroke();

    // Hook
    ctx.fillStyle = this._dimColor('#666', ambient);
    ctx.fillRect(Math.floor(armEndX) - 1, Math.floor(armEndY + cableLen), 3, 2);
  }

  // Sailboat drifting along river tiles during daytime
  _drawSailboat(ctx) {
    const { ambient } = this._getAmbient();
    if (ambient < 0.5) return; // no sailing at night

    const grid = this.game.grid;
    if (!grid.riverTiles || grid.riverTiles.length < 3) return;

    const sb = this._sailboat;
    sb.progress += sb.speed / 60; // advance per frame
    if (sb.progress >= grid.riverTiles.length) sb.progress = 0;

    const idx = Math.floor(sb.progress);
    const frac = sb.progress - idx;
    const tile1 = grid.riverTiles[idx];
    const tile2 = grid.riverTiles[Math.min(idx + 1, grid.riverTiles.length - 1)];

    const s1 = this.gridToScreen(tile1.x, tile1.y);
    const s2 = this.gridToScreen(tile2.x, tile2.y);
    const bx = s1.x + (s2.x - s1.x) * frac;
    const by = s1.y + (s2.y - s1.y) * frac + this.tileHeight / 2;
    const bob = Math.sin(sb.progress * 2) * 1.5;

    // Hull
    ctx.fillStyle = '#8B4513';
    ctx.beginPath();
    ctx.moveTo(Math.floor(bx - 6), Math.floor(by + bob));
    ctx.lineTo(Math.floor(bx + 6), Math.floor(by + bob));
    ctx.lineTo(Math.floor(bx + 4), Math.floor(by + 3 + bob));
    ctx.lineTo(Math.floor(bx - 4), Math.floor(by + 3 + bob));
    ctx.closePath();
    ctx.fill();

    // Mast
    ctx.fillStyle = '#664422';
    ctx.fillRect(Math.floor(bx), Math.floor(by - 10 + bob), 1, 10);

    // Sail — white triangle
    ctx.fillStyle = '#eeeeee';
    ctx.beginPath();
    ctx.moveTo(Math.floor(bx + 1), Math.floor(by - 9 + bob));
    ctx.lineTo(Math.floor(bx + 7), Math.floor(by - 3 + bob));
    ctx.lineTo(Math.floor(bx + 1), Math.floor(by - 1 + bob));
    ctx.closePath();
    ctx.fill();

    // Tiny wake lines behind boat
    ctx.strokeStyle = 'rgba(200, 230, 255, 0.3)';
    ctx.lineWidth = 0.5;
    for (let wi = 1; wi <= 3; wi++) {
      const wIdx = Math.max(0, idx - wi);
      const wTile = grid.riverTiles[wIdx];
      const ws = this.gridToScreen(wTile.x, wTile.y);
      const wa = 0.3 - wi * 0.08;
      ctx.beginPath();
      ctx.ellipse(Math.floor(ws.x), Math.floor(ws.y + this.tileHeight / 2), 3 + wi, 1, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 230, 255, ${wa})`;
      ctx.stroke();
    }
  }

  // Hot air balloons floating across the sky — "Buttons" Boris
  _updateAndDrawBalloons(ctx, canvas) {
    const ambient = this.game.dayNightCycle
      ? this.game.dayNightCycle.getAmbientLight() : 1;
    const alpha = Math.min(1, Math.max(0, (ambient - 0.3) / 0.3));
    if (alpha <= 0) return;

    const DT = 1 / 60;
    this._balloonTime += DT;
    const w = canvas.width;
    const margin = 60;

    for (let i = 0; i < this._balloons.length; i++) {
      const b = this._balloons[i];
      b.x += b.speed * b.dir * DT;

      if (b.dir > 0 && b.x * w > w + margin) {
        b.x = -margin / w;
        b.y = 35 + ((i * 47 + Math.floor(this._balloonTime * 10)) % 50);
      } else if (b.dir < 0 && b.x * w < -margin) {
        b.x = (w + margin) / w;
        b.y = 35 + ((i * 31 + Math.floor(this._balloonTime * 10)) % 50);
      }

      const bobY = Math.sin(this._balloonTime * 1.2 + b.bobPhase) * 4;
      const sx = Math.floor(b.x * w);
      const sy = Math.floor(b.y + bobY);

      ctx.save();
      ctx.globalAlpha = alpha * 0.85;

      // Balloon body (oval 15x20)
      ctx.beginPath();
      ctx.ellipse(sx, sy, 8, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = b.color;
      ctx.fill();

      // Highlight
      ctx.beginPath();
      ctx.ellipse(sx - 2, sy - 3, 3, 5, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fill();

      // 4 rope lines from balloon base to basket corners
      ctx.strokeStyle = '#553322';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx - 4, sy + 9);
      ctx.lineTo(sx - 4, sy + 17);
      ctx.moveTo(sx + 4, sy + 9);
      ctx.lineTo(sx + 4, sy + 17);
      ctx.moveTo(sx - 2, sy + 9);
      ctx.lineTo(sx - 2, sy + 17);
      ctx.moveTo(sx + 2, sy + 9);
      ctx.lineTo(sx + 2, sy + 17);
      ctx.stroke();

      // Basket
      ctx.fillStyle = '#8B6914';
      ctx.fillRect(sx - 5, sy + 16, 10, 5);
      ctx.strokeStyle = '#553322';
      ctx.strokeRect(sx - 5, sy + 16, 10, 5);

      ctx.restore();
    }
  }

  drawGroundTile(gridX, gridY) {
    const { ctx } = this;
    const { x, y } = this.gridToScreen(gridX, gridY);
    const tw = this.tileWidth;
    const th = this.tileHeight;
    const terrain = this.game.grid.getTerrain(gridX, gridY);

    if (terrain === 'water') {
      this.drawWaterTile(gridX, gridY, x, y, tw, th);
      return;
    }

    // Isometric diamond path
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.closePath();

    if (terrain === 'riverbank') {
      // Riverbank: sandy-brown tinted grass — "Buttons" Boris
      const isLight = (gridX + gridY) % 2 === 0;
      ctx.fillStyle = isLight ? '#3a6a2a' : '#2d5a1e';
      ctx.fill();
      ctx.strokeStyle = '#1a3d12';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Draw sandy edge on the water-facing sides
      const grid = this.game.grid;
      const bankOffsets = [
        { dx: 0, dy: -1, edge: [[x, y], [x + tw / 2, y + th / 2]] },                // north
        { dx: 1, dy: 0,  edge: [[x + tw / 2, y + th / 2], [x, y + th]] },            // east
        { dx: 0, dy: 1,  edge: [[x, y + th], [x - tw / 2, y + th / 2]] },            // south
        { dx: -1, dy: 0, edge: [[x - tw / 2, y + th / 2], [x, y]] },                 // west
      ];
      for (const bo of bankOffsets) {
        if (grid.isWater(gridX + bo.dx, gridY + bo.dy)) {
          ctx.beginPath();
          ctx.moveTo(bo.edge[0][0], bo.edge[0][1]);
          ctx.lineTo(bo.edge[1][0], bo.edge[1][1]);
          ctx.strokeStyle = '#c4a882';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }
    } else {
      // Normal checkerboard grass
      const isLight = (gridX + gridY) % 2 === 0;
      ctx.fillStyle = isLight ? '#2d5a1e' : '#245216';
      ctx.fill();
      ctx.strokeStyle = '#1a3d12';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Zone tint overlay — subtle colored glow if a building is on this tile — "Juice" Jenny
    const building = this.game.grid.getBuilding(gridX, gridY);
    if (building) {
      const config = BUILDING_CONFIGS[building.type];
      if (config && config.zone && ZONE_COLORS[config.zone]) {
        const zc = ZONE_COLORS[config.zone];
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + tw / 2, y + th / 2);
        ctx.lineTo(x, y + th);
        ctx.lineTo(x - tw / 2, y + th / 2);
        ctx.closePath();
        ctx.fillStyle = `rgba(${zc.r}, ${zc.g}, ${zc.b}, 0.15)`;
        ctx.fill();
      }
    }

    // Snow blanket overlay during snow weather
    const snowW = this.game.weather;
    if (snowW && (snowW.state === 'snow' || (snowW.transitioning && snowW.nextState === 'snow'))) {
      const snowAlpha = snowW.state === 'snow' ? 0.3 : snowW.intensity * 0.3;
      if (snowAlpha > 0.01) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + tw / 2, y + th / 2);
        ctx.lineTo(x, y + th);
        ctx.lineTo(x - tw / 2, y + th / 2);
        ctx.closePath();
        ctx.fillStyle = `rgba(230, 235, 245, ${snowAlpha})`;
        ctx.fill();
      }
    }
  }

  // Draw animated water tile — "Buttons" Boris
  drawWaterTile(gridX, gridY, x, y, tw, th) {
    const { ctx } = this;
    const cycle = this.game.dayNightCycle;
    const time = cycle ? cycle.getTimeOfDay() : 0;
    const ambient = cycle ? cycle.getAmbientLight() : 1;
    const isNight = ambient < 0.5;

    // Clip to isometric diamond
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.closePath();

    // Base water color — shifts with day/night
    if (isNight) {
      ctx.fillStyle = '#0d3446';
    } else {
      // Animated shimmer: blend between dark and medium blue
      const shimmer = 0.5 + 0.5 * Math.sin(time * 80 + gridX * 2.1 + gridY * 3.7);
      const r = Math.floor(26 + shimmer * 15);
      const g = Math.floor(82 + shimmer * 40);
      const b = Math.floor(118 + shimmer * 40);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
    }
    ctx.fill();

    // Wave highlight lines — diagonal flow pattern indicating current direction
    ctx.clip(); // clip to diamond for clean edges
    const waveSpeed = time * 60;
    const waveCount = 3;
    ctx.strokeStyle = isNight ? 'rgba(100,160,200,0.15)' : 'rgba(93,173,226,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < waveCount; i++) {
      const offset = ((waveSpeed + i * 12 + gridX * 7 + gridY * 5) % 36) - 18;
      ctx.beginPath();
      ctx.moveTo(x - tw / 2 + offset, y + th / 2 - 4 + i * 5);
      ctx.quadraticCurveTo(x + offset + 2, y + th / 2 - 6 + i * 5, x + tw / 2 + offset, y + th / 2 - 2 + i * 5);
      ctx.stroke();
    }

    // Sparkle/ripple dots — small white glints that shift slowly
    const sparklePhase = time * 40 + gridX * 13.7 + gridY * 7.3;
    const sparkleCount = isNight ? 2 : 3;
    for (let i = 0; i < sparkleCount; i++) {
      const sp = sparklePhase + i * 47;
      const sx = x + Math.sin(sp * 0.3 + i) * (tw * 0.25);
      const sy = y + th / 2 + Math.cos(sp * 0.2 + i * 2) * (th * 0.2);
      const alpha = 0.3 + 0.7 * Math.abs(Math.sin(sp * 0.5 + i * 1.3));

      if (isNight) {
        // Moonlight reflections — cool white glints
        ctx.fillStyle = `rgba(200,220,255,${alpha * 0.5})`;
      } else {
        ctx.fillStyle = `rgba(255,255,255,${alpha * 0.6})`;
      }
      ctx.fillRect(Math.floor(sx), Math.floor(sy), 2, 2);
    }

    // Star reflections in still water at night
    if (isNight && cycle) {
      const starAlpha2 = cycle.getStarAlpha();
      if (starAlpha2 > 0.1) {
        const starSeed = gridX * 37 + gridY * 53;
        for (let si = 0; si < 2; si++) {
          const stx = x + ((starSeed + si * 19) % 16) - 8;
          const sty = y + th / 2 + ((starSeed + si * 23) % 8) - 4;
          const stTwinkle = 0.3 + 0.7 * Math.abs(Math.sin(time * 80 + starSeed + si * 5));
          ctx.fillStyle = `rgba(180, 200, 240, ${starAlpha2 * stTwinkle * 0.3})`;
          ctx.fillRect(Math.floor(stx), Math.floor(sty), 1, 1);
        }
      }
    }

    // Golden sunset sparkles on water — liquid gold effect at dusk/dawn
    if (cycle) {
      const tod = cycle.getTimeOfDay();
      let sunsetGlow = 0;
      if (tod >= 0.22 && tod <= 0.3) sunsetGlow = 1 - Math.abs(tod - 0.26) / 0.04;
      else if (tod >= 0.72 && tod <= 0.82) sunsetGlow = 1 - Math.abs(tod - 0.77) / 0.05;
      if (sunsetGlow > 0.05) {
        for (let gi = 0; gi < 4; gi++) {
          const gp = sparklePhase * 0.7 + gi * 31;
          const gx = x + Math.sin(gp * 0.4) * (tw * 0.3);
          const gy = y + th / 2 + Math.cos(gp * 0.3) * (th * 0.25);
          const ga = sunsetGlow * (0.4 + 0.6 * Math.abs(Math.sin(gp * 0.6)));
          ctx.fillStyle = `rgba(255, 200, 50, ${ga * 0.7})`;
          ctx.fillRect(Math.floor(gx), Math.floor(gy), 2, 1);
        }
      }
    }

    // Moonlit silvery shimmer on water at night
    if (isNight && cycle) {
      const moonPos = cycle.getCelestialPosition();
      if (!moonPos.isSun) {
        const moonAlpha = 0.08 + 0.06 * Math.sin(time * 50 + gridX * 4.3 + gridY * 6.1);
        const shimX = x + (moonPos.x - 0.5) * tw * 0.3;
        const shimY2 = y + th * 0.4 + Math.sin(time * 30 + gridX * 3) * 2;
        ctx.fillStyle = `rgba(200, 220, 255, ${moonAlpha})`;
        ctx.fillRect(Math.floor(shimX - 3), Math.floor(shimY2), 6, 1);
        ctx.fillRect(Math.floor(shimX - 1), Math.floor(shimY2 + 2), 3, 1);
      }
    }

    // Building reflections in water — wavy colored bars from adjacent buildings
    const grid = this.game.grid;
    const adjOffsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let ai = 0; ai < adjOffsets.length; ai++) {
      const adjB = grid.getBuilding(gridX + adjOffsets[ai][0], gridY + adjOffsets[ai][1]);
      if (!adjB) continue;
      const refColor = adjB.colors[0];
      const refH = Math.min(12, adjB.height * 0.15);
      const waveOff = Math.sin(time * 30 + gridX * 5 + ai * 3) * 2;
      ctx.globalAlpha = isNight ? 0.12 : 0.18;
      ctx.fillStyle = refColor;
      ctx.fillRect(
        Math.floor(x - 4 + waveOff + ai * 3),
        Math.floor(y + th / 2 - refH / 2),
        3, Math.floor(refH)
      );
      ctx.globalAlpha = 1;
      break; // one reflection per water tile is enough
    }

    // Fish jumping animation — tiny arc, occasional — "Buttons" Boris
    const fishSeed = (gridX * 31 + gridY * 17) % 100;
    const fishCycle = (time * 15 + fishSeed) % 12; // 12-second cycle per tile
    if (fishCycle < 0.6) {
      // Fish is jumping! Tiny 2-3px arc
      const jumpProgress = fishCycle / 0.6; // 0 to 1
      const jumpArc = Math.sin(jumpProgress * Math.PI); // 0 -> 1 -> 0
      const fishX = x + (fishSeed % 20) - 10;
      const fishY = y + th / 2 - jumpArc * 8;

      // Fish body — tiny pixel
      ctx.fillStyle = isNight ? '#88aacc' : '#ff8844';
      ctx.fillRect(Math.floor(fishX) - 1, Math.floor(fishY), 3, 2);
      // Fish tail
      ctx.fillRect(Math.floor(fishX) - 2, Math.floor(fishY) - 1, 1, 1);

      // Splash ring at the water surface
      if (jumpProgress < 0.2 || jumpProgress > 0.8) {
        const splashAlpha = jumpProgress < 0.2 ? jumpProgress / 0.2 : (1 - jumpProgress) / 0.2;
        ctx.beginPath();
        ctx.ellipse(fishX, y + th / 2, 3 + jumpProgress * 3, 1.5 + jumpProgress * 1.5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,255,255,${splashAlpha * 0.6})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }

    // Rain ripples — expanding circle rings on water during rain
    const rainW = this.game.weather;
    if (rainW && rainW.state === 'rain') {
      const ripSeed = gridX * 23 + gridY * 41;
      const RIPPLE_COUNT = 2;
      for (let ri = 0; ri < RIPPLE_COUNT; ri++) {
        const ripPhase = (time * 20 + ripSeed + ri * 37) % 3;
        if (ripPhase > 2) continue;
        const rp = ripPhase / 2;
        const ripR = 1 + rp * 5;
        const ripAlpha = Math.max(0, 0.3 * (1 - rp));
        const ripX = x + ((ripSeed + ri * 17) % 16) - 8;
        const ripY = y + th / 2 + ((ripSeed + ri * 11) % 8) - 4;
        ctx.beginPath();
        ctx.ellipse(Math.floor(ripX), Math.floor(ripY), ripR, ripR * 0.4, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(200, 220, 255, ${ripAlpha})`;
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }

    ctx.restore();

    // Tile outline on top of clipped content
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.closePath();
    ctx.strokeStyle = isNight ? '#0a2a3a' : '#1a5276';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /**
   * Draw a semi-transparent cloud layer that tall buildings pierce through.
   * Only active when any building on the grid is level >= 15. — "Juice" Jenny
   */
  drawCloudLayer() {
    const grid = this.game.grid;
    const { ctx } = this;

    // Quick check: skip if no building is level >= 15 (scan once per frame)
    const CLOUD_MIN_LEVEL = 15;
    const buildings = grid.buildings;
    let hasQualifying = false;
    for (let i = 0; i < buildings.length; i++) {
      if (buildings[i].level >= CLOUD_MIN_LEVEL) { hasQualifying = true; break; }
    }
    if (!hasQualifying) return;

    const cloudH = this._cloudLayerHeight;
    const cycle = this.game.dayNightCycle;
    const t = cycle ? cycle.getTimeOfDay() : 0;
    const isNight = cycle ? cycle.getAmbientLight() < 0.5 : false;
    const ambient = cycle ? cycle.getAmbientLight() : 1;

    // Drift offset: clouds move slowly left-to-right
    const driftX = (t * 4000) % 800 - 400;

    // Collect screen positions of tall building tops (reuse array to avoid allocation)
    const tallTops = this._tallTops;
    tallTops.length = 0;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.height > cloudH) {
        const screen = this.gridToScreen(b.gridX, b.gridY);
        tallTops.push({ x: screen.x + b.swayOffset, y: screen.y - cloudH });
      }
    }

    // Hoist grid-center screen position out of blob loop
    const gridCenterScreen = this.gridToScreen(grid.width / 2, grid.height / 2);
    const THIN_RADIUS_SQ = 3600; // 60 * 60

    // Draw each cloud blob
    ctx.save();
    for (const blob of this._cloudBlobs) {
      const bx = gridCenterScreen.x + driftX + blob.offsetX;
      const by = gridCenterScreen.y - cloudH + blob.offsetY;

      // Compute alpha — reduce near tall building tops (squared distance)
      let alpha = blob.alphaBase;
      for (let i = 0; i < tallTops.length; i++) {
        const dx = bx - tallTops[i].x;
        const dy = by - tallTops[i].y;
        const distSq = dx * dx + dy * dy;
        if (distSq < THIN_RADIUS_SQ) {
          alpha *= Math.sqrt(distSq / THIN_RADIUS_SQ);
        }
      }

      // Night: darker grey with subtle moonlit edge
      if (isNight) {
        const grey = Math.floor(60 + ambient * 40);
        ctx.fillStyle = `rgba(${grey},${grey + 10},${grey + 20},${alpha})`;
      } else {
        ctx.fillStyle = `rgba(240,245,255,${alpha})`;
      }

      ctx.beginPath();
      ctx.ellipse(
        Math.floor(bx), Math.floor(by),
        blob.radiusX, blob.radiusY,
        0, 0, Math.PI * 2
      );
      ctx.fill();

      // Second smaller overlapping ellipse for softness
      const alpha2 = alpha * 0.7;
      if (isNight) {
        const grey = Math.floor(70 + ambient * 30);
        ctx.fillStyle = `rgba(${grey},${grey + 5},${grey + 15},${alpha2})`;
      } else {
        ctx.fillStyle = `rgba(250,252,255,${alpha2})`;
      }
      ctx.beginPath();
      ctx.ellipse(
        Math.floor(bx + blob.radiusX * 0.3),
        Math.floor(by - blob.radiusY * 0.4),
        blob.radiusX * 0.7, blob.radiusY * 0.8,
        0, 0, Math.PI * 2
      );
      ctx.fill();

      // Third small blob for fluffiness
      const alpha3 = alpha * 0.5;
      if (isNight) {
        const grey = Math.floor(80 + ambient * 20);
        ctx.fillStyle = `rgba(${grey},${grey + 8},${grey + 18},${alpha3})`;
      } else {
        ctx.fillStyle = `rgba(245,248,255,${alpha3})`;
      }
      ctx.beginPath();
      ctx.ellipse(
        Math.floor(bx - blob.radiusX * 0.25),
        Math.floor(by + blob.radiusY * 0.3),
        blob.radiusX * 0.5, blob.radiusY * 0.6,
        0, 0, Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();
  }

  drawBuilding(building) {
    const { ctx } = this;
    const { x: baseX, y } = this.gridToScreen(building.gridX, building.gridY);
    const tw = this.tileWidth;
    const th = this.tileHeight;

    const scale = building.animating ? building.animScale : 1;
    const height = building.height * scale;

    // Spawn dust puffs when building first impacts ground (scale crosses 0.85)
    const bKey = `${building.gridX},${building.gridY}`;
    if (building.animating && scale >= 0.85 && !this._dustTriggered.has(bKey)) {
      this._dustTriggered.add(bKey);
      const PUFF_COUNT = 6;
      for (let i = 0; i < PUFF_COUNT; i++) {
        const angle = (i / PUFF_COUNT) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 25 + Math.random() * 35;
        this._dustPuffs.push({
          x: baseX,
          y: y + th / 2,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd * 0.4 - 8 - Math.random() * 12,
          life: 1,
          maxLife: 0.5 + Math.random() * 0.3,
          radius: 3 + Math.random() * 4,
        });
      }
    } else if (!building.animating) {
      this._dustTriggered.delete(bKey);
    }

    // Apply idle sway (subtle horizontal offset)
    const x = baseX + building.swayOffset;

    // Multiply building colors by ambient light — darker at night. — Sam
    const ambient = this.game.dayNightCycle ? this.game.dayNightCycle.getAmbientLight() : 1;
    const colors = building.colors.map(c => this._dimColor(c, ambient));

    // Construction animation states — "Buttons" Boris
    const cp = building.constructionProgress !== undefined ? building.constructionProgress : 1;

    if (cp < 0.2) {
      // Phase 1: Foundation — dirt pad with corner posts
      this._drawFoundationPad(ctx, x, y, tw, th, cp / 0.2);
      return;
    }

    if (cp < 0.5) {
      // Phase 2: Framing — wooden skeleton rises, no walls
      this._drawFoundationPad(ctx, x, y, tw, th, 1);
      this._drawFraming(ctx, x, y, tw, th, height, (cp - 0.2) / 0.3);
      this._drawConstructionCrane(ctx, x, y, tw, th, height, building);
      return;
    }

    // Phase 3 & 4: Walls fill in from bottom, scaffolding around outside
    const wallFactor = cp < 0.8 ? (cp - 0.5) / 0.3 : 1;
    const wallH = Math.floor(height * wallFactor);
    const wallClipY = y + th - wallH;

    // Draw clipped building (walls filling in from bottom)
    if (wallFactor < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - tw, wallClipY, tw * 2, wallH + th);
      ctx.clip();
    }

    // Dispatch to per-type silhouette renderer — Sam
    switch (building.type) {
      case 'house':      this._drawHouse(ctx, x, y, tw, th, height, colors, building); break;
      case 'shop':       this._drawShop(ctx, x, y, tw, th, height, colors, building); break;
      case 'office':     this._drawOffice(ctx, x, y, tw, th, height, colors, building); break;
      case 'apartment':  this._drawApartment(ctx, x, y, tw, th, height, colors, building); break;
      case 'hotel':      this._drawHotel(ctx, x, y, tw, th, height, colors, building); break;
      case 'tower':      this._drawTower(ctx, x, y, tw, th, height, colors, building); break;
      case 'skyscraper': this._drawSkyscraper(ctx, x, y, tw, th, height, colors, building); break;
      case 'megatower':  this._drawMegatower(ctx, x, y, tw, th, height, colors, building); break;
      case 'powerPlant': this._drawPowerPlant(ctx, x, y, tw, th, height, colors, building); break;  // — "Buttons" Boris
      case 'waterTower': this._drawWaterTower(ctx, x, y, tw, th, height, colors, building); break;  // — "Buttons" Boris
      case 'lighthouse':       this._drawLighthouse(ctx, x, y, tw, th, height, colors, building); break;       // — "Ship It" Sam
      case 'ferrisWheel':      this._drawFerrisWheel(ctx, x, y, tw, th, height, colors, building); break;      // — "Ship It" Sam
      case 'castle':           this._drawCastle(ctx, x, y, tw, th, height, colors, building); break;           // — "Ship It" Sam
      case 'rocketLaunchpad':  this._drawRocketLaunchpad(ctx, x, y, tw, th, height, colors, building); break;  // — "Ship It" Sam
      default:           this._drawGenericBox(ctx, x, y, tw, th, height, colors, building); break;
    }

    if (wallFactor < 1) {
      ctx.restore();
      // Draw framing above the filled walls
      this._drawFraming(ctx, x, y, tw, th, height, 1);
    }

    // Scaffolding: visible 0.5-1.0, fading out 0.8-1.0
    if (cp < 1) {
      const scaffoldAlpha = cp < 0.8 ? 0.7 : Math.max(0, (1 - cp) / 0.2 * 0.7);
      if (scaffoldAlpha > 0.01) {
        this._drawScaffolding(ctx, x, y, tw, th, height, 1, scaffoldAlpha);
      }
      // Construction crane visible during building phase
      if (cp < 0.9) {
        this._drawConstructionCrane(ctx, x, y, tw, th, height, building);
      }
    }

    // Snow cap on roof during snow weather
    const snowWx = this.game.weather;
    if (snowWx && snowWx.state === 'snow' && height > 0) {
      const roofY = y - height;
      ctx.fillStyle = 'rgba(235, 240, 250, 0.7)';
      ctx.beginPath();
      ctx.moveTo(x - tw / 4, roofY + 2);
      ctx.lineTo(x, roofY - 1);
      ctx.lineTo(x + tw / 4, roofY + 2);
      ctx.closePath();
      ctx.fill();
      // Icicles hanging from the roof edge
      ctx.fillStyle = 'rgba(200, 220, 240, 0.6)';
      const icicleCount = Math.min(4, Math.floor(tw / 10));
      for (let ic = 0; ic < icicleCount; ic++) {
        const icX = x - tw / 5 + ic * (tw / 5 / icicleCount) * 2;
        const icH = 3 + (ic % 2) * 2;
        ctx.beginPath();
        ctx.moveTo(Math.floor(icX), roofY + 2);
        ctx.lineTo(Math.floor(icX) + 1, roofY + 2);
        ctx.lineTo(Math.floor(icX) + 0.5, roofY + 2 + icH);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Snow footprints trailing to building entrance
    if (this.game.weather && this.game.weather.state === 'snow') {
      ctx.fillStyle = 'rgba(100, 120, 140, 0.15)';
      for (let fi = 0; fi < 4; fi++) {
        const fpX = Math.floor(x + tw / 2 + 2 + fi * 3);
        const fpY = Math.floor(y + th - 2 + fi * 1);
        ctx.fillRect(fpX, fpY, 1, 1);
        ctx.fillRect(fpX + 1, fpY + 1, 1, 1);
      }
    }

    // Rain splash dots on building roof
    if (this.game.weather && this.game.weather.state === 'rain' && height > 10) {
      const rSplashT = this.game.dayNightCycle ? this.game.dayNightCycle.getTimeOfDay() * 100 : 0;
      const rainRoofY = y - height;
      ctx.fillStyle = 'rgba(180, 210, 240, 0.4)';
      for (let rs = 0; rs < 3; rs++) {
        const rsPhase = (rSplashT * 8 + rs * 17 + building.windowSeed * 7) % 1;
        const rsX = Math.floor(x - tw / 4 + rs * (tw / 3));
        const rsY = Math.floor(rainRoofY - 1);
        const rsSize = 1 + rsPhase;
        ctx.fillRect(rsX, rsY, Math.ceil(rsSize), 1);
      }
    }

    // Moonlit edge highlight at night — subtle blue-white glow on one side
    if (this.game.dayNightCycle && height > 10) {
      const moonNF = 1 - this.game.dayNightCycle.getAmbientLight();
      if (moonNF > 0.5) {
        const moonAlpha = (moonNF - 0.5) * 0.3;
        ctx.strokeStyle = `rgba(180, 200, 240, ${moonAlpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - tw / 4, y + th / 2);
        ctx.lineTo(x - tw / 4, y + th / 2 - height);
        ctx.stroke();
      }
    }

    // Sunset golden reflection on right face of buildings
    if (this.game.dayNightCycle && height > 15) {
      const sunsetTod = this.game.dayNightCycle.getTimeOfDay();
      let sunGlow = 0;
      if (sunsetTod >= 0.7 && sunsetTod <= 0.8) {
        sunGlow = 1 - Math.abs(sunsetTod - 0.75) / 0.05;
      }
      if (sunGlow > 0.05) {
        ctx.fillStyle = `rgba(255, 180, 60, ${sunGlow * 0.15})`;
        ctx.fillRect(Math.floor(x), Math.floor(y + th / 2 - height), Math.floor(tw / 4), Math.floor(height));
      }
    }

    // Upgrade flash overlay
    if (building.flashing) {
      Effects.drawFlashOverlay(ctx, x, y, tw, th, height, building.flashTimer);
      // Expanding ring of light on upgrade
      const ringProgress = 1 - (building.flashTimer / 0.3);
      const ringRadius = 10 + ringProgress * 30;
      const ringAlpha = Math.max(0, 0.5 * (1 - ringProgress));
      ctx.beginPath();
      ctx.ellipse(x, y + th / 2 - height / 2, ringRadius, ringRadius * 0.4, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 240, 100, ${ringAlpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Sparkles
    if (building.sparkles.length > 0) {
      Effects.drawSparkles(ctx, x, y, building.sparkles);
    }

    // Ambient life effects — "Ship It" Sam
    this._drawAmbientEffects(ctx, x, y, height, building);

    // Zone glow — faint pulsing ellipse at building base — "Juice" Jenny
    const zoneConfig = BUILDING_CONFIGS[building.type];
    if (zoneConfig && zoneConfig.zone && ZONE_COLORS[zoneConfig.zone]) {
      const zc = ZONE_COLORS[zoneConfig.zone];
      const pulseAlpha = 0.15 + 0.1 * Math.sin(building.totalTime * 2);
      ctx.beginPath();
      ctx.ellipse(x, y + th / 2 + 2, tw / 2.5, th / 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${zc.r}, ${zc.g}, ${zc.b}, ${pulseAlpha})`;
      ctx.fill();
    }

    // Construction progress bar — "Ship It" Sam
    if (building.constructionProgress !== undefined && building.constructionProgress < 1) {
      const barW = 30;
      const barH = 4;
      const barX = Math.floor(x - barW / 2);
      const barY = Math.floor(y - height - 16);
      // Background
      ctx.fillStyle = 'rgba(30, 30, 30, 0.8)';
      ctx.fillRect(barX, barY, barW, barH);
      // Fill
      const fillW = Math.floor(building.constructionProgress * barW);
      ctx.fillStyle = '#FFAA22';
      ctx.fillRect(barX, barY, fillW, barH);
      // Border
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, barY, barW, barH);
    }

    // Prestige aura for high-level buildings (level 8+)
    if (building.level >= 8) {
      const auraColors = {
        residential: 'rgba(80, 200, 80, ',
        commercial: 'rgba(80, 140, 255, ',
        industrial: 'rgba(255, 160, 60, ',
      };
      const config = BUILDING_CONFIGS[building.type];
      const zoneColor = config ? auraColors[config.zone] : null;
      if (zoneColor) {
        const auraPhase = Math.sin((building.totalTime || 0) * 1.5) * 0.5 + 0.5;
        const auraAlpha = 0.06 + auraPhase * 0.06;
        ctx.beginPath();
        ctx.ellipse(x, y + th / 2, tw * 0.5, th * 0.3, 0, 0, Math.PI * 2);
        ctx.fillStyle = zoneColor + auraAlpha + ')';
        ctx.fill();
      }
    }

    // Level indicator
    ctx.fillStyle = '#fff';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Lv${building.level}`, x, y - height - 5);

    // Utility coverage icons — tiny colored dots above building — "Buttons" Boris
    const utilSys = this.game.utilities;
    if (utilSys) {
      const cov = utilSys.getCoverage(building.gridX, building.gridY);
      let iconX = x - 6;
      const iconY = y - height - 14;
      if (cov.hasPower) {
        // Yellow dot for power
        ctx.fillStyle = 'rgba(255,220,50,0.85)';
        ctx.beginPath();
        ctx.arc(iconX, iconY, 3, 0, Math.PI * 2);
        ctx.fill();
        // Tiny lightning line
        ctx.strokeStyle = 'rgba(255,180,0,0.9)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(iconX, iconY - 2);
        ctx.lineTo(iconX - 1, iconY);
        ctx.lineTo(iconX + 1, iconY);
        ctx.lineTo(iconX, iconY + 2);
        ctx.stroke();
        iconX += 10;
      }
      if (cov.hasWater) {
        // Blue dot for water
        ctx.fillStyle = 'rgba(80,160,255,0.85)';
        ctx.beginPath();
        ctx.arc(iconX, iconY, 3, 0, Math.PI * 2);
        ctx.fill();
        // Tiny droplet line
        ctx.fillStyle = 'rgba(120,200,255,0.9)';
        ctx.beginPath();
        ctx.arc(iconX, iconY + 1, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Utility coverage radius overlay for utility buildings — "Buttons" Boris
      const bConfig = BUILDING_CONFIGS[building.type];
      if (bConfig && bConfig.zone === 'utility') {
        const radius = utilSys.getEffectiveRadius(building);
        if (radius > 0) {
          const color = bConfig.utilityType === 'power'
            ? 'rgba(255,200,50,0.08)'
            : 'rgba(80,160,255,0.08)';
          const strokeColor = bConfig.utilityType === 'power'
            ? 'rgba(255,200,50,0.25)'
            : 'rgba(80,160,255,0.25)';
          // Draw a diamond shape for the radius (Manhattan distance)
          const halfTW = tw / 2;
          const halfTH = th / 2;
          ctx.beginPath();
          // Diamond: top, right, bottom, left vertices at Manhattan distance = radius
          const topPt = this.gridToScreen(building.gridX - radius, building.gridY - radius);
          const rightPt = this.gridToScreen(building.gridX + radius, building.gridY - radius);
          const bottomPt = this.gridToScreen(building.gridX + radius, building.gridY + radius);
          const leftPt = this.gridToScreen(building.gridX - radius, building.gridY + radius);
          // Using the center of each tile (offset by half)
          ctx.moveTo(topPt.x, topPt.y + halfTH);
          ctx.lineTo(rightPt.x, rightPt.y + halfTH);
          ctx.lineTo(bottomPt.x, bottomPt.y + halfTH);
          ctx.lineTo(leftPt.x, leftPt.y + halfTH);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }

    // Satisfaction dot — green/yellow/red above RCI buildings
    this._drawSatisfactionDot(ctx, x, y, height, building);

    // Ready-to-grow sparkle when near upgrade threshold
    this._drawGrowthSparkle(ctx, x, y, height, building);
  }

  // Tiny colored dot showing building satisfaction level
  _drawSatisfactionDot(ctx, x, y, height, building) {
    const config = BUILDING_CONFIGS[building.type];
    if (!config || !RCI_ZONES[config.zone]) return;
    if (building.satisfaction === undefined) return;
    if (building.constructionProgress !== undefined && building.constructionProgress < 1) return;

    const sat = building.satisfaction;
    const color = sat >= 0.7 ? SAT_COLOR_HIGH : sat >= 0.4 ? SAT_COLOR_MID : SAT_COLOR_LOW;
    const dotY = Math.floor(y - height - 22);

    ctx.beginPath();
    ctx.arc(x + 12, dotY, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Subtle upward sparkle when building is close to auto-upgrading
  _drawGrowthSparkle(ctx, x, y, height, building) {
    if (building.level >= building.maxLevel) return;
    if (building.growthPressure === undefined) return;
    if (building.constructionProgress !== undefined && building.constructionProgress < 1) return;

    const threshold = BASE_GROWTH_THRESHOLD + building.level * GROWTH_THRESHOLD_PER_LEVEL;
    const ratio = building.growthPressure / threshold;
    if (ratio < 0.8) return;

    // 2-3 rising white dots using sin-based animation (no allocations)
    const t = (building.totalTime || 0) * 3;
    ctx.fillStyle = 'rgba(255, 255, 220, 0.7)';
    for (let i = 0; i < 3; i++) {
      const phase = (t + i * 2.1) % 3;
      if (phase > 2) continue; // gap between cycles
      const rise = phase * 8;
      const alpha = 0.7 * (1 - phase / 2);
      ctx.globalAlpha = alpha;
      const sx = x - 4 + i * 4 + Math.sin(t + i) * 2;
      const sy = Math.floor(y - height - 6 - rise);
      ctx.fillRect(Math.floor(sx), sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // ── Isometric box primitive — reused by every building type ── Sam
  _drawIsoBox(ctx, x, y, tw, th, height, colors) {
    // Top face
    ctx.beginPath();
    ctx.moveTo(x, y - height);
    ctx.lineTo(x + tw / 2, y + th / 2 - height);
    ctx.lineTo(x, y + th - height);
    ctx.lineTo(x - tw / 2, y + th / 2 - height);
    ctx.closePath();
    ctx.fillStyle = colors[0];
    ctx.fill();
    // Right face
    ctx.beginPath();
    ctx.moveTo(x + tw / 2, y + th / 2 - height);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x, y + th - height);
    ctx.closePath();
    ctx.fillStyle = colors[1];
    ctx.fill();
    // Left face
    ctx.beginPath();
    ctx.moveTo(x - tw / 2, y + th / 2 - height);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x, y + th - height);
    ctx.closePath();
    ctx.fillStyle = colors[2];
    ctx.fill();
  }

  // Generic fallback — plain box + windows
  _drawGenericBox(ctx, x, y, tw, th, height, colors, building) {
    this._drawIsoBox(ctx, x, y, tw, th, height, colors);
    this.drawWindows(x, y, tw, th, height, 'right', building);
    this.drawWindows(x, y, tw, th, height, 'left', building);
  }

  // Helper: get ambient + nightFactor, used everywhere (reuses cached object)
  _getAmbient() {
    const ambient = this.game.dayNightCycle ? this.game.dayNightCycle.getAmbientLight() : 1;
    this._ambientResult.ambient = ambient;
    this._ambientResult.nightFactor = 1 - ambient;
    return this._ambientResult;
  }

  // ════════════════════════════════════════════════
  // 1. HOUSE — peaked gable roof, chimney, door, window boxes
  // ════════════════════════════════════════════════
  _drawHouse(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const roofH = 14 + level * 2;
    const v = building.variant || 0; // — "Buttons" Boris

    // Body (shorter — roof adds visual height)
    const bodyH = height - roofH * 0.6;
    this._drawIsoBox(ctx, x, y, tw, th, bodyH, colors);

    // ── Peaked / gable roof — variant roof colors — "Buttons" Boris ──
    const roofTop = y - bodyH - roofH;
    const eaveY = y - bodyH;
    const roofLeftColors = ['#884433', '#446688', '#668844'];
    const roofRightColors = ['#6e3322', '#335577', '#557733'];
    // Left slope (front-facing)
    ctx.beginPath();
    ctx.moveTo(x, roofTop);
    ctx.lineTo(x - tw / 2 - 3, eaveY + th / 2);
    ctx.lineTo(x, eaveY + th);
    ctx.closePath();
    ctx.fillStyle = this._dimColor(roofLeftColors[v], ambient);
    ctx.fill();
    // Right slope
    ctx.beginPath();
    ctx.moveTo(x, roofTop);
    ctx.lineTo(x + tw / 2 + 3, eaveY + th / 2);
    ctx.lineTo(x, eaveY + th);
    ctx.closePath();
    ctx.fillStyle = this._dimColor(roofRightColors[v], ambient);
    ctx.fill();

    // Chimney — variant 1 moves chimney to left side — "Buttons" Boris
    const chimX = Math.floor(v === 1 ? x - tw / 4 : x + tw / 4);
    const chimTop = Math.floor(roofTop - 2);
    ctx.fillStyle = this._dimColor('#774444', ambient);
    ctx.fillRect(chimX - 2, chimTop, 5, Math.floor(roofH * 0.6));
    ctx.fillStyle = this._dimColor('#555555', ambient);
    ctx.fillRect(chimX - 3, chimTop - 1, 7, 2);

    // Santa hat on chimney during snow + night
    const santaSnow = this.game.weather && this.game.weather.state === 'snow';
    if (santaSnow && nightFactor > 0.3) {
      const santaX = chimX - 2;
      const santaY = chimTop - 3;
      // Red hat body
      ctx.fillStyle = '#cc2222';
      ctx.fillRect(santaX, santaY, 5, 2);
      // Hat tip
      ctx.fillRect(santaX + 1, santaY - 1, 3, 1);
      ctx.fillRect(santaX + 2, santaY - 2, 1, 1);
      // White pompom
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(santaX + 2, santaY - 3, 1, 1);
      // White trim
      ctx.fillRect(santaX - 1, santaY + 2, 7, 1);
    }

    // Chimney bird perched during daytime
    if (nightFactor < 0.3) {
      const birdT = building.totalTime || 0;
      const birdX = chimX + 4;
      const birdY = chimTop - 3;
      const flapPhase = Math.sin(birdT * 6 + building.windowSeed * 3);
      // Body
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(Math.floor(birdX), Math.floor(birdY), 2, 2);
      // Head
      ctx.fillRect(Math.floor(birdX + 2), Math.floor(birdY - 1), 1, 1);
      // Beak
      ctx.fillStyle = this._dimColor('#ff8800', ambient);
      ctx.fillRect(Math.floor(birdX + 3), Math.floor(birdY - 1), 1, 1);
      // Wing flap (occasionally)
      if (flapPhase > 0.8) {
        ctx.fillStyle = this._dimColor('#444', ambient);
        ctx.fillRect(Math.floor(birdX), Math.floor(birdY - 2), 2, 1);
      }
    }

    // Bird nest with eggs on chimney (level 3+, daytime)
    if (level >= 3 && nightFactor < 0.3) {
      const nestX = Math.floor(chimX - 4);
      const nestY = Math.floor(chimTop - 2);
      // Nest (brown twig circle)
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(nestX, nestY, 4, 2);
      ctx.fillRect(nestX - 1, nestY + 1, 1, 1);
      ctx.fillRect(nestX + 4, nestY + 1, 1, 1);
      // Eggs (tiny white dots)
      ctx.fillStyle = this._dimColor('#eeeedd', ambient);
      ctx.fillRect(nestX + 1, nestY, 1, 1);
      ctx.fillRect(nestX + 2, nestY, 1, 1);
    }

    // ── Weathervane on roof peak (level 4+) ──
    if (level >= 4) {
      const wvT = building.totalTime || 0;
      const wvX = Math.floor(x + tw / 4);
      const wvBaseY = Math.floor(y - height + 2);
      // Pole
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(wvX, wvBaseY - 8, 1, 8);
      // Spinning arrow — wind direction based on sin
      const wvAngle = Math.sin(wvT * 0.6) * 0.8 + Math.sin(wvT * 1.4) * 0.3;
      const wvLen = 5;
      const wvDx = Math.cos(wvAngle) * wvLen;
      const wvDy = Math.sin(wvAngle) * wvLen * 0.3;
      const wvTipX = Math.floor(wvX + wvDx);
      const wvTipY = Math.floor(wvBaseY - 8 + wvDy);
      const wvTailX = Math.floor(wvX - wvDx * 0.6);
      const wvTailY = Math.floor(wvBaseY - 8 - wvDy * 0.6);
      // Arrow shaft
      ctx.strokeStyle = this._dimColor('#777', ambient);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(wvTailX, wvTailY);
      ctx.lineTo(wvTipX, wvTipY);
      ctx.stroke();
      // Arrowhead
      ctx.fillStyle = this._dimColor('#bb8833', ambient);
      ctx.fillRect(wvTipX - 1, wvTipY, 2, 1);
      // Cardinal dot at top of pole
      ctx.fillStyle = this._dimColor('#cc4444', ambient);
      ctx.fillRect(wvX, wvBaseY - 9, 1, 1);
    }

    // Wind chimes hanging from eave (level 3+)
    if (level >= 3) {
      const wcT = building.totalTime || 0;
      const wcX = Math.floor(x + tw / 2 - 4);
      const wcY = Math.floor(eaveY + th / 2 + 2);
      // Top bar
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(wcX - 2, wcY, 5, 1);
      // Hanging tubes — 4 chimes of varying length
      const chimeLens = [4, 6, 5, 3];
      const chimeColors = ['#ccccdd', '#bbbbcc', '#ddddee', '#aaaacc'];
      for (let ci = 0; ci < 4; ci++) {
        const swing = Math.sin(wcT * 2.5 + ci * 1.7) * 1;
        const cx = Math.floor(wcX - 1 + ci * 1.5 + swing);
        ctx.fillStyle = this._dimColor(chimeColors[ci], ambient);
        ctx.fillRect(cx, wcY + 1, 1, chimeLens[ci]);
      }
    }

    // Smoke wisps (animated) — thicker during snow for cozy fireplace feel
    const t = building.totalTime || 0;
    const isSnowy = this.game.weather && this.game.weather.state === 'snow';
    const smokeWispCount = isSnowy ? 5 : 3;
    const smokeOpacity = isSnowy ? 0.6 : 0.4;
    for (let i = 0; i < smokeWispCount; i++) {
      const sx = chimX + Math.sin(t * 1.5 + i * 2) * (isSnowy ? 5 : 3);
      const sy = chimTop - 4 - i * 5 - Math.sin(t + i) * 2;
      const alpha = smokeOpacity - i * 0.1;
      const wispSize = isSnowy ? 4 : 3;
      ctx.fillStyle = `rgba(200,200,210,${Math.max(0, alpha)})`;
      ctx.fillRect(Math.floor(sx), Math.floor(sy), wispSize, 2);
    }

    // Chimney smoke rings (level 4+, night or snow) — occasional puff rings rising
    if (level >= 4 && (nightFactor > 0.3 || isSnowy)) {
      const ringCycle = (t * 0.6) % 4;
      if (ringCycle < 2) {
        const ringY = chimTop - 8 - ringCycle * 12;
        const ringR = 2 + ringCycle * 1.5;
        const ringAlpha = Math.max(0, 0.3 - ringCycle * 0.15);
        ctx.strokeStyle = `rgba(200, 200, 210, ${ringAlpha})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(Math.floor(chimX), Math.floor(ringY), ringR, ringR * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Rain gutter overflow — water cascading from roof edge during rain
    const gutterRain = this.game.weather && this.game.weather.state === 'rain';
    if (gutterRain) {
      const gutT = building.totalTime || 0;
      const gutX = Math.floor(x - tw / 2 - 2);
      const gutTopY = Math.floor(eaveY + th / 2);
      // Gutter pipe
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(gutX, gutTopY, 1, 10);
      // Cascading water drops from pipe bottom
      for (let gd = 0; gd < 3; gd++) {
        const gdPhase = (gutT * 3 + gd * 0.7) % 1.5;
        if (gdPhase < 1) {
          const gdAlpha = 0.5 - gdPhase * 0.4;
          ctx.fillStyle = `rgba(130, 180, 230, ${gdAlpha})`;
          ctx.fillRect(gutX, Math.floor(gutTopY + 10 + gdPhase * 10), 1, 2);
        }
      }
      // Splash puddle at base
      const splashAlpha = 0.3 + Math.sin(gutT * 6) * 0.1;
      ctx.fillStyle = `rgba(130, 180, 230, ${splashAlpha})`;
      ctx.fillRect(gutX - 1, Math.floor(gutTopY + 20), 3, 1);
    }

    // Rain barrel next to gutter (level 3+)
    if (level >= 3) {
      const rbX = Math.floor(x - tw / 2 - 4);
      const rbY = Math.floor(y + th - 4);
      // Barrel body
      ctx.fillStyle = this._dimColor('#886633', ambient);
      ctx.fillRect(rbX, rbY, 4, 4);
      // Metal bands
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(rbX, rbY + 1, 4, 1);
      ctx.fillRect(rbX, rbY + 3, 4, 1);
      // Water fill visible at top during rain
      if (gutterRain) {
        ctx.fillStyle = 'rgba(100, 160, 220, 0.5)';
        ctx.fillRect(rbX + 1, rbY, 2, 1);
      }
    }

    // Door — variant door colors — "Buttons" Boris
    const doorY = y + th - 10;
    const doorColors = ['#553311', '#332266', '#114433'];
    ctx.fillStyle = this._dimColor(doorColors[v], ambient);
    ctx.fillRect(Math.floor(x - 8), Math.floor(doorY), 5, 8);
    ctx.fillStyle = '#ffcc00';
    ctx.fillRect(Math.floor(x - 4), Math.floor(doorY + 4), 1, 1);

    // Welcome wreath on front door
    const wrX = Math.floor(x - 6);
    const wrY = Math.floor(doorY + 2);
    ctx.strokeStyle = this._dimColor('#228833', ambient);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(wrX, wrY, 2, 0, Math.PI * 2);
    ctx.stroke();
    // Red bow at bottom
    ctx.fillStyle = this._dimColor('#cc2222', ambient);
    ctx.fillRect(wrX - 1, wrY + 2, 2, 1);

    // ── Address number plate next to door ──
    {
      const anX = Math.floor(x - 12);
      const anY = Math.floor(doorY + 1);
      // Plate background
      ctx.fillStyle = this._dimColor('#eeeedd', ambient);
      ctx.fillRect(anX, anY, 3, 3);
      // Number dot (represents digits)
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(anX + 1, anY + 1, 1, 1);
    }

    // Porch light — warm glow above the door at night
    if (nightFactor > 0.3) {
      const porchX = Math.floor(x - 6);
      const porchY = Math.floor(doorY - 3);
      ctx.save();
      ctx.fillStyle = '#ffdd66';
      ctx.shadowColor = '#ffcc44';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(porchX, porchY, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Light pool on ground near door
      ctx.beginPath();
      ctx.ellipse(porchX, doorY + 6, 5, 2, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 220, 100, ${nightFactor * 0.1})`;
      ctx.fill();
    }

    // Doorstep delivery package — appears periodically
    const pkgCycle = ((building.totalTime || 0) * 0.1) % 6;
    if (pkgCycle < 3) {
      const pkgX = Math.floor(x - 4);
      const pkgY = Math.floor(doorY + 6);
      // Box
      ctx.fillStyle = this._dimColor('#aa7744', ambient);
      ctx.fillRect(pkgX, pkgY, 3, 2);
      // Tape stripe
      ctx.fillStyle = this._dimColor('#ccaa66', ambient);
      ctx.fillRect(pkgX, pkgY, 3, 1);
    }

    // Mailbox with toggling flag (level 2+)
    if (level >= 2) {
      const mbxT = building.totalTime || 0;
      const mbxX = Math.floor(x + 10);
      const mbxY = Math.floor(y + th + 1);
      // Post
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(mbxX, mbxY - 4, 1, 4);
      // Box body
      ctx.fillStyle = this._dimColor('#4466aa', ambient);
      ctx.fillRect(mbxX - 1, mbxY - 6, 4, 3);
      // Flag — goes up every ~8 seconds, stays up for 4 seconds
      const mbxCycle = (mbxT * 0.2) % 8;
      const flagUp = mbxCycle > 4;
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      if (flagUp) {
        ctx.fillRect(mbxX + 3, mbxY - 8, 1, 3);
      } else {
        ctx.fillRect(mbxX + 3, mbxY - 5, 1, 2);
      }
    }

    // Variant 2: round window above door — "Buttons" Boris
    if (v === 2) {
      ctx.beginPath();
      ctx.arc(Math.floor(x - 6), Math.floor(doorY - 4), 2, 0, Math.PI * 2);
      ctx.fillStyle = nightFactor > 0.3 ? '#ffee88' : '#8899bb';
      ctx.fill();
    }

    // Windows with window boxes — variant flower colors — "Buttons" Boris
    // Isometric offset: windows shift outward on their face as rows go down
    const isoFactor = tw / (4 * (bodyH || 1));
    const isoShift10 = 10 * isoFactor;
    const isoShift28 = 28 * isoFactor;
    const winSlots = level >= 3
      ? [
        { wx: x + 8 + isoShift10, wy: y + th - bodyH + 10, side: 'right' },
        { wx: x - 10 - isoShift10, wy: y + th - bodyH + 10, side: 'left' },
        { wx: x + 6 + isoShift28, wy: y + th - bodyH + 28, side: 'right' },
      ]
      : [
        { wx: x + 8 + isoShift10, wy: y + th - bodyH + 10, side: 'right' },
        { wx: x - 10 - isoShift10, wy: y + th - bodyH + 10, side: 'left' },
      ];

    const flowerA = ['#ff6688', '#aa44ff', '#ff8844'];
    const flowerB = ['#ffcc44', '#44ddff', '#44ff88'];

    for (let wi = 0; wi < winSlots.length; wi++) {
      const wp = winSlots[wi];
      const lit = ((Math.floor(wp.wx) * 7 + building.windowFlipGeneration) % 3) !== 0;
      const hWinSeed = (wi * 31 + Math.floor(building.windowSeed) * 13) % 100;
      const hThreshold = 0.2 + (hWinSeed / 100) * 0.35;
      const hNightLit = nightFactor > hThreshold;
      const hSnow = this.game.weather && this.game.weather.state === 'snow';
      const hLitColor = lit && hNightLit ? (hSnow ? '#ffaa44' : '#ffee88') : (hNightLit ? '#1a2233' : '#8899bb');
      ctx.fillStyle = hLitColor;
      ctx.fillRect(Math.floor(wp.wx) - 2, Math.floor(wp.wy), 5, 5);
      if (lit && hNightLit) {
        const hGlowColor = hSnow ? `rgba(255,180,80,${nightFactor * 0.4})` : `rgba(255,255,200,${nightFactor * 0.3})`;
        ctx.fillStyle = hGlowColor;
        ctx.fillRect(Math.floor(wp.wx) - 3, Math.floor(wp.wy) - 1, 7, 7);
      }
      // Cat silhouette in first lit window at night
      if (wi === 0 && lit && hNightLit) {
        ctx.fillStyle = `rgba(40, 30, 30, ${nightFactor * 0.6})`;
        // Cat body
        ctx.fillRect(Math.floor(wp.wx), Math.floor(wp.wy + 2), 2, 2);
        // Cat head
        ctx.fillRect(Math.floor(wp.wx), Math.floor(wp.wy + 1), 2, 1);
        // Ears
        ctx.fillRect(Math.floor(wp.wx), Math.floor(wp.wy), 1, 1);
        ctx.fillRect(Math.floor(wp.wx + 1), Math.floor(wp.wy), 1, 1);
      }
      // Curtain sway (daytime, open windows)
      if (nightFactor < 0.3 && !(lit && hNightLit)) {
        const curtainT = building.totalTime || 0;
        const curtainSway = Math.sin(curtainT * 2 + wi * 1.7) * 1;
        ctx.fillStyle = 'rgba(255, 255, 240, 0.25)';
        ctx.fillRect(Math.floor(wp.wx - 2 + curtainSway), Math.floor(wp.wy), 1, 4);
        ctx.fillRect(Math.floor(wp.wx + 2 - curtainSway), Math.floor(wp.wy), 1, 4);
      }
      // Flower box
      ctx.fillStyle = this._dimColor('#663311', ambient);
      ctx.fillRect(Math.floor(wp.wx) - 3, Math.floor(wp.wy) + 5, 7, 2);
      ctx.fillStyle = flowerA[v];
      ctx.fillRect(Math.floor(wp.wx) - 2, Math.floor(wp.wy) + 4, 2, 1);
      ctx.fillStyle = flowerB[v];
      ctx.fillRect(Math.floor(wp.wx) + 1, Math.floor(wp.wy) + 4, 2, 1);
    }

    // Dormer windows at level 4+
    if (level >= 4) {
      const dY = Math.floor(roofTop + roofH * 0.35);
      ctx.fillStyle = this._dimColor('#aa7755', ambient);
      ctx.fillRect(Math.floor(x - 6), dY, 6, 5);
      ctx.fillStyle = nightFactor > 0.3 ? '#ffdd66' : '#8899aa';
      ctx.fillRect(Math.floor(x - 5), dY + 1, 4, 3);
    }

    // Garage at level 5 — variant 1: carport instead — "Buttons" Boris
    if (level >= 5) {
      if (v === 1) {
        ctx.fillStyle = this._dimColor('#666666', ambient);
        ctx.fillRect(Math.floor(x + 5), Math.floor(y + th - 10), 8, 2);
        ctx.fillRect(Math.floor(x + 5), Math.floor(y + th - 10), 1, 8);
        ctx.fillRect(Math.floor(x + 12), Math.floor(y + th - 10), 1, 8);
      } else {
        ctx.fillStyle = this._dimColor('#666666', ambient);
        ctx.fillRect(Math.floor(x + 5), Math.floor(y + th - 10), 8, 8);
        ctx.fillStyle = this._dimColor('#888888', ambient);
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(Math.floor(x + 6), Math.floor(y + th - 9 + i * 3), 6, 1);
        }
      }
    }

    // Tire swing in yard (level 3+)
    if (level >= 3) {
      const tsX = Math.floor(x - tw / 2 - 2);
      const tsY = Math.floor(y + th - 6);
      const tsSway = Math.sin((building.totalTime || 0) * 1.8) * 2;
      // Post
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(tsX + 2, tsY - 6, 1, 6);
      // Horizontal beam
      ctx.fillRect(tsX, tsY - 6, 6, 1);
      // Rope
      ctx.strokeStyle = this._dimColor('#aa9966', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(tsX + 4, tsY - 6);
      ctx.lineTo(Math.floor(tsX + 4 + tsSway * 0.3), tsY - 2);
      ctx.stroke();
      // Tire (small circle)
      ctx.strokeStyle = this._dimColor('#333', ambient);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(Math.floor(tsX + 4 + tsSway * 0.3), tsY - 1, 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Dog house in yard (level 4+)
    if (level >= 4) {
      const dhX = Math.floor(x + tw / 2 + 3);
      const dhY = Math.floor(y + th - 1);
      const dhT = building.totalTime || 0;
      // House body
      ctx.fillStyle = this._dimColor('#aa7744', ambient);
      ctx.fillRect(dhX, dhY - 3, 5, 3);
      // Roof peak
      ctx.fillStyle = this._dimColor('#885533', ambient);
      ctx.beginPath();
      ctx.moveTo(dhX + 2.5, dhY - 5);
      ctx.lineTo(dhX - 1, dhY - 3);
      ctx.lineTo(dhX + 6, dhY - 3);
      ctx.closePath();
      ctx.fill();
      // Door opening
      ctx.fillStyle = this._dimColor('#332211', ambient);
      ctx.fillRect(dhX + 1, dhY - 2, 2, 2);
      // Dog nose peeking out (on slow cycle)
      const dogPeek = Math.sin(dhT * 0.4) > 0.3;
      if (dogPeek) {
        ctx.fillStyle = this._dimColor('#886644', ambient);
        ctx.fillRect(dhX + 3, dhY - 2, 2, 1);
        ctx.fillStyle = this._dimColor('#222', ambient);
        ctx.fillRect(dhX + 4, dhY - 2, 1, 1);
      }
    }

    // ── Mailbox on post (level 2+) ──
    if (level >= 2) {
      const mbX = Math.floor(x + tw / 2 + 6);
      const mbY = Math.floor(y + th - 1);
      // Post
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(mbX + 1, mbY - 4, 1, 4);
      // Mailbox body
      ctx.fillStyle = this._dimColor('#4466aa', ambient);
      ctx.fillRect(mbX - 1, mbY - 7, 5, 3);
      // Rounded top
      ctx.fillRect(mbX, mbY - 8, 3, 1);
      // Door
      ctx.fillStyle = this._dimColor('#3355aa', ambient);
      ctx.fillRect(mbX + 3, mbY - 7, 1, 3);
      // Flag — deterministic up/down based on seed
      const mbFlagUp = ((building.windowSeed * 7) | 0) % 3 !== 0;
      ctx.fillStyle = this._dimColor(mbFlagUp ? '#cc2222' : '#882222', ambient);
      ctx.fillRect(mbX + 4, mbFlagUp ? mbY - 8 : mbY - 6, 1, 2);
    }

    // ── Garden stepping stones (level 2+) ──
    if (level >= 2) {
      const gsY = Math.floor(y + th + 2);
      const gsBaseX = Math.floor(x - 2);
      // 3 flat stones forming a path
      const stoneColors = ['#bbaa99', '#aa9988', '#ccbbaa'];
      for (let si = 0; si < 3; si++) {
        const ssx = gsBaseX + si * 4 + (si === 1 ? 1 : 0);
        ctx.fillStyle = this._dimColor(stoneColors[si], ambient);
        ctx.fillRect(ssx, gsY + si * 2, 3, 2);
        // Highlight edge
        ctx.fillStyle = this._dimColor('#ddccbb', ambient);
        ctx.fillRect(ssx, gsY + si * 2, 3, 1);
      }
    }

    // ── Picket fence in yard (level 3+) ──
    if (level >= 3) {
      const pfX = Math.floor(x + tw / 2 + 2);
      const pfY = Math.floor(y + th + 1);
      ctx.fillStyle = this._dimColor('#eeeeee', ambient);
      // 4 pickets
      for (let pi = 0; pi < 4; pi++) {
        const pkX = pfX + pi * 3;
        ctx.fillRect(pkX, pfY - 4, 2, 4);
        // Pointed top
        ctx.fillRect(pkX, pfY - 5, 2, 1);
      }
      // Horizontal rail
      ctx.fillStyle = this._dimColor('#dddddd', ambient);
      ctx.fillRect(pfX, pfY - 2, 11, 1);
      // Garden gate at fence start (small swinging gate)
      const ggX = Math.floor(pfX - 3);
      const ggY = pfY;
      // Gate posts
      ctx.fillStyle = this._dimColor('#cccccc', ambient);
      ctx.fillRect(ggX, ggY - 5, 1, 5);
      ctx.fillRect(ggX + 4, ggY - 5, 1, 5);
      // Gate planks — two vertical boards
      const gateColors = ['#886644', '#668844', '#884444'];
      ctx.fillStyle = this._dimColor(gateColors[v], ambient);
      ctx.fillRect(ggX + 1, ggY - 4, 1, 4);
      ctx.fillRect(ggX + 3, ggY - 4, 1, 4);
      // Cross brace
      ctx.fillStyle = this._dimColor('#775533', ambient);
      ctx.fillRect(ggX + 1, ggY - 2, 3, 1);
      // Latch dot
      ctx.fillStyle = this._dimColor('#ffcc44', ambient);
      ctx.fillRect(ggX + 3, ggY - 3, 1, 1);
    }

    // Birdhouse on pole in yard (level 3+)
    if (level >= 3) {
      const bhX = Math.floor(x + tw / 2 + 14);
      const bhY = Math.floor(y + th - 2);
      // Pole
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(bhX + 1, bhY - 8, 1, 9);
      // House body
      ctx.fillStyle = this._dimColor('#cc8844', ambient);
      ctx.fillRect(bhX - 1, bhY - 12, 5, 4);
      // Roof (peaked)
      const bhRoofColors = ['#44aa44', '#4444cc', '#cc4444'];
      ctx.fillStyle = this._dimColor(bhRoofColors[v], ambient);
      ctx.fillRect(bhX - 2, bhY - 13, 7, 1);
      ctx.fillRect(bhX - 1, bhY - 14, 5, 1);
      ctx.fillRect(bhX, bhY - 15, 3, 1);
      // Entry hole
      ctx.fillStyle = this._dimColor('#332211', ambient);
      ctx.fillRect(bhX + 1, bhY - 11, 1, 1);
      // Perch
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(bhX + 1, bhY - 10, 2, 1);
    }

    // ── Garden gnome in yard (level 3+) ──
    if (level >= 3) {
      const gnX = Math.floor(x - tw / 2 - 4);
      const gnY = Math.floor(y + th - 1);
      // Body
      ctx.fillStyle = this._dimColor('#3344cc', ambient);
      ctx.fillRect(gnX, gnY - 3, 2, 3);
      // Head (round-ish)
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(gnX, gnY - 4, 2, 1);
      // Pointy red hat
      ctx.fillStyle = this._dimColor('#dd2222', ambient);
      ctx.fillRect(gnX, gnY - 6, 2, 2);
      ctx.fillRect(gnX, gnY - 7, 1, 1);
      // White beard dot
      ctx.fillStyle = this._dimColor('#eee', ambient);
      ctx.fillRect(gnX, gnY - 3, 1, 1);
    }

    // ── Birdhouse on pole in yard (level 3+) ──
    if (level >= 3) {
      const bhX = Math.floor(x - tw / 2 + 12);
      const bhY = Math.floor(y + th);
      // Pole
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(bhX + 1, bhY - 8, 1, 8);
      // House body
      const bhColors = ['#4488cc', '#cc4444', '#44aa44'];
      ctx.fillStyle = this._dimColor(bhColors[v], ambient);
      ctx.fillRect(bhX - 1, bhY - 12, 5, 4);
      // Peaked roof
      ctx.fillStyle = this._dimColor('#664433', ambient);
      ctx.beginPath();
      ctx.moveTo(bhX + 1.5, bhY - 15);
      ctx.lineTo(bhX - 2, bhY - 12);
      ctx.lineTo(bhX + 5, bhY - 12);
      ctx.closePath();
      ctx.fill();
      // Entry hole
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(bhX + 1, bhY - 11, 1, 1);
      // Perch
      ctx.fillStyle = this._dimColor('#aa8866', ambient);
      ctx.fillRect(bhX + 1, bhY - 9, 2, 1);
    }

    // ── Tire swing on tree (level 4+, daytime) ──
    if (level >= 4 && nightFactor < 0.3) {
      const tsT = building.totalTime || 0;
      const tsX = Math.floor(x + tw / 2 + 14);
      const tsY = Math.floor(y + th - 2);
      // Tree trunk
      ctx.fillStyle = this._dimColor('#775533', ambient);
      ctx.fillRect(tsX, tsY - 10, 2, 10);
      // Tree canopy
      ctx.fillStyle = this._dimColor('#228833', ambient);
      ctx.fillRect(tsX - 3, tsY - 14, 8, 4);
      ctx.fillRect(tsX - 2, tsY - 15, 6, 1);
      // Branch extending left
      ctx.fillStyle = this._dimColor('#664422', ambient);
      ctx.fillRect(tsX - 4, tsY - 10, 4, 1);
      // Rope from branch
      const swingAngle = Math.sin(tsT * 2) * 0.4;
      const ropeLen = 5;
      const tireX = tsX - 4 + Math.sin(swingAngle) * 2;
      const tireY = tsY - 10 + ropeLen;
      ctx.strokeStyle = this._dimColor('#886644', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(tsX - 3, tsY - 10);
      ctx.lineTo(Math.floor(tireX), Math.floor(tireY));
      ctx.stroke();
      // Tire (dark circle)
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(Math.floor(tireX - 1), Math.floor(tireY), 3, 2);
      ctx.fillRect(Math.floor(tireX), Math.floor(tireY - 1), 1, 1);
      ctx.fillRect(Math.floor(tireX), Math.floor(tireY + 2), 1, 1);
    }

    // ── Snowman in yard during snow weather (level 2+) ──
    if (level >= 2 && this.game.weather && this.game.weather.state === 'snow') {
      const smX = Math.floor(x + tw / 2 + 10);
      const smY = Math.floor(y + th);
      // Bottom ball
      ctx.fillStyle = this._dimColor('#eeeeff', ambient);
      ctx.fillRect(smX - 2, smY - 4, 5, 4);
      // Top ball (head)
      ctx.fillRect(smX - 1, smY - 7, 3, 3);
      // Eyes (coal dots)
      ctx.fillStyle = '#222';
      ctx.fillRect(smX - 1, smY - 7, 1, 1);
      ctx.fillRect(smX + 1, smY - 7, 1, 1);
      // Carrot nose
      ctx.fillStyle = this._dimColor('#ff8833', ambient);
      ctx.fillRect(smX + 2, smY - 6, 1, 1);
      // Stick arms
      ctx.fillStyle = this._dimColor('#664422', ambient);
      ctx.fillRect(smX - 3, smY - 5, 1, 1);
      ctx.fillRect(smX - 4, smY - 6, 1, 1);
      ctx.fillRect(smX + 3, smY - 5, 1, 1);
      ctx.fillRect(smX + 4, smY - 6, 1, 1);
    }

    // ── Snow angel imprint in yard (level 3+, snow weather) ──
    if (level >= 3 && this.game.weather && this.game.weather.state === 'snow') {
      const saX = Math.floor(x - tw / 2 - 6);
      const saY = Math.floor(y + th + 1);
      // Angel body imprint — lighter snow
      ctx.fillStyle = this._dimColor('#ddddef', ambient);
      // Body center
      ctx.fillRect(saX + 2, saY - 2, 2, 4);
      // Head
      ctx.fillRect(saX + 2, saY - 3, 2, 1);
      // Wing arcs (spread arms)
      ctx.fillRect(saX, saY - 1, 2, 2);
      ctx.fillRect(saX + 4, saY - 1, 2, 2);
      // Skirt/legs spread
      ctx.fillRect(saX + 1, saY + 2, 1, 1);
      ctx.fillRect(saX + 4, saY + 2, 1, 1);
    }

    // Backyard trampoline with bouncing kid (level 5+, daytime)
    if (level >= 5 && nightFactor < 0.3) {
      const trX = Math.floor(x - tw / 2 - 12);
      const trY = Math.floor(y + th);
      const trT = building.totalTime || 0;
      // Frame legs
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(trX, trY - 2, 1, 3);
      ctx.fillRect(trX + 7, trY - 2, 1, 3);
      // Mat surface
      ctx.fillStyle = this._dimColor('#222266', ambient);
      ctx.fillRect(trX, trY - 2, 8, 1);
      // Bouncing kid
      const bounce = Math.abs(Math.sin(trT * 3.5));
      const kidY = Math.floor(trY - 3 - bounce * 8);
      // Body
      ctx.fillStyle = this._dimColor('#44aaff', ambient);
      ctx.fillRect(trX + 3, kidY, 2, 3);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(trX + 3, kidY - 1, 2, 1);
      // Arms up when airborne
      if (bounce > 0.5) {
        ctx.fillStyle = this._dimColor('#44aaff', ambient);
        ctx.fillRect(trX + 2, kidY - 1, 1, 1);
        ctx.fillRect(trX + 5, kidY - 1, 1, 1);
      }
    }

    // Doghouse in yard (level 4+)
    if (level >= 4) {
      const dhX = Math.floor(x - tw / 2 - 18);
      const dhY = Math.floor(y + th);
      // House body
      ctx.fillStyle = this._dimColor('#aa6633', ambient);
      ctx.fillRect(dhX, dhY - 4, 6, 4);
      // Roof (peaked)
      ctx.fillStyle = this._dimColor('#885522', ambient);
      ctx.fillRect(dhX - 1, dhY - 5, 8, 1);
      ctx.fillRect(dhX, dhY - 6, 6, 1);
      ctx.fillRect(dhX + 1, dhY - 7, 4, 1);
      // Door opening
      ctx.fillStyle = this._dimColor('#332211', ambient);
      ctx.fillRect(dhX + 2, dhY - 3, 2, 3);
      // Sleeping dog (curled up in front)
      ctx.fillStyle = this._dimColor('#cc9955', ambient);
      ctx.fillRect(dhX + 5, dhY - 2, 3, 2);
      // Dog head
      ctx.fillRect(dhX + 7, dhY - 3, 2, 1);
      // Ear
      ctx.fillStyle = this._dimColor('#aa7733', ambient);
      ctx.fillRect(dhX + 8, dhY - 3, 1, 1);
      // Breathing animation (subtle size pulse)
      const breathe = Math.sin((building.totalTime || 0) * 1.5) > 0.5;
      if (breathe) {
        ctx.fillStyle = this._dimColor('#cc9955', ambient);
        ctx.fillRect(dhX + 5, dhY - 3, 1, 1);
      }
    }

    // ── Garden scarecrow (level 4+, daytime) ──
    if (level >= 4 && nightFactor < 0.3) {
      const scrX = Math.floor(x + tw / 2 + 20);
      const scrY = Math.floor(y + th);
      // Post
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(scrX + 1, scrY - 8, 1, 8);
      // Cross arm
      ctx.fillRect(scrX - 2, scrY - 6, 7, 1);
      // Head (burlap)
      ctx.fillStyle = this._dimColor('#ccaa66', ambient);
      ctx.fillRect(scrX, scrY - 10, 3, 2);
      // Floppy hat
      const hatColors = ['#664422', '#446622', '#442266'];
      ctx.fillStyle = this._dimColor(hatColors[v], ambient);
      ctx.fillRect(scrX - 1, scrY - 11, 5, 1);
      ctx.fillRect(scrX, scrY - 12, 3, 1);
      // Eyes (X shapes — buttons)
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(scrX + 1, scrY - 10, 1, 1);
      ctx.fillRect(scrX + 2, scrY - 9, 1, 1);
      // Shirt
      ctx.fillStyle = this._dimColor('#cc4444', ambient);
      ctx.fillRect(scrX, scrY - 6, 3, 3);
    }

    // ── Lemonade stand in yard (level 3+, daytime) ──
    if (level >= 3 && nightFactor < 0.3) {
      const lsX = Math.floor(x + tw / 2 + 24);
      const lsY = Math.floor(y + th);
      // Table legs
      ctx.fillStyle = this._dimColor('#aa8844', ambient);
      ctx.fillRect(lsX, lsY - 1, 1, 2);
      ctx.fillRect(lsX + 6, lsY - 1, 1, 2);
      // Table top
      ctx.fillStyle = this._dimColor('#ccaa55', ambient);
      ctx.fillRect(lsX, lsY - 2, 7, 1);
      // Pitcher
      ctx.fillStyle = this._dimColor('#ffff44', ambient);
      ctx.fillRect(lsX + 1, lsY - 4, 2, 2);
      ctx.fillStyle = this._dimColor('#eeee33', ambient);
      ctx.fillRect(lsX + 3, lsY - 3, 1, 1);
      // Cups
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(lsX + 4, lsY - 3, 1, 1);
      ctx.fillRect(lsX + 5, lsY - 3, 1, 1);
      // Sign
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(lsX + 1, lsY - 6, 5, 2);
      ctx.fillStyle = this._dimColor('#cc4444', ambient);
      ctx.fillRect(lsX + 2, lsY - 6, 3, 1);
    }

    // ── Pumpkin patch in garden (level 4+, daytime) ──
    if (level >= 4 && nightFactor < 0.3) {
      const ppX = Math.floor(x - tw / 2 - 14);
      const ppY = Math.floor(y + th + 1);
      // Vine/stem line
      ctx.fillStyle = this._dimColor('#338833', ambient);
      ctx.fillRect(ppX, ppY - 1, 8, 1);
      // Three pumpkins
      for (let pi = 0; pi < 3; pi++) {
        const pOff = pi * 3;
        ctx.fillStyle = this._dimColor('#ee8822', ambient);
        ctx.fillRect(ppX + pOff, ppY - 2, 2, 2);
        // Stem
        ctx.fillStyle = this._dimColor('#446622', ambient);
        ctx.fillRect(ppX + pOff, ppY - 3, 1, 1);
      }
    }

    // ── Kid stargazing on roof (level 5+, night) ──
    if (level >= 5 && nightFactor > 0.3) {
      const sgX = Math.floor(x + 6);
      const sgY = Math.floor(y - height + 2);
      // Kid sitting
      ctx.fillStyle = this._dimColor('#4466aa', ambient);
      ctx.fillRect(sgX, sgY, 2, 2);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(sgX, sgY - 1, 2, 1);
      // Small telescope on tripod
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(sgX + 3, sgY - 2, 1, 3);
      // Telescope tube
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(sgX + 3, sgY - 3, 3, 1);
      // Lens glint
      ctx.fillStyle = `rgba(200, 220, 255, ${nightFactor * 0.5})`;
      ctx.fillRect(sgX + 5, sgY - 3, 1, 1);
    }

    // ── Toy wagon in yard (level 3+, daytime) ──
    if (level >= 3 && nightFactor < 0.3) {
      const twX = Math.floor(x - 12);
      const twY = Math.floor(y + th - 6);
      const wagonColors = ['#cc2222', '#2255cc', '#22aa44'];
      const wc = wagonColors[v % 3];
      // Wagon body
      ctx.fillStyle = this._dimColor(wc, ambient);
      ctx.fillRect(twX, twY, 8, 4);
      // Wagon rim
      ctx.fillStyle = this._dimColor('#aa1111', ambient);
      ctx.fillRect(twX, twY, 8, 1);
      // Handle
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(twX + 8, twY + 1, 3, 1);
      ctx.fillRect(twX + 10, twY, 1, 2);
      // Wheels
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(twX + 1, twY + 4, 2, 2);
      ctx.fillRect(twX + 5, twY + 4, 2, 2);
      // Axle
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(twX + 1, twY + 4, 6, 1);
    }

    // ── Birdhouse on pole in yard (level 4+) ──
    if (level >= 4) {
      const bhX = Math.floor(x + 10);
      const bhY = Math.floor(y + th - 4);
      // Pole
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(bhX + 2, bhY - 10, 1, 10);
      // House body
      const bhColors = ['#cc8833', '#33aa66', '#aa33aa'];
      ctx.fillStyle = this._dimColor(bhColors[v % 3], ambient);
      ctx.fillRect(bhX, bhY - 14, 5, 4);
      // Roof
      ctx.fillStyle = this._dimColor('#553322', ambient);
      ctx.fillRect(bhX - 1, bhY - 15, 7, 1);
      ctx.fillRect(bhX, bhY - 16, 5, 1);
      ctx.fillRect(bhX + 1, bhY - 17, 3, 1);
      // Entry hole
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(bhX + 2, bhY - 13, 1, 1);
      // Perch peg
      ctx.fillStyle = this._dimColor('#aa8855', ambient);
      ctx.fillRect(bhX + 2, bhY - 11, 2, 1);
      // Small bird sitting on perch (daytime only)
      if (nightFactor < 0.3) {
        ctx.fillStyle = this._dimColor('#4488cc', ambient);
        ctx.fillRect(bhX + 3, bhY - 13, 2, 2);
        // Bird head
        ctx.fillRect(bhX + 4, bhY - 14, 1, 1);
        // Beak
        ctx.fillStyle = this._dimColor('#ffaa00', ambient);
        ctx.fillRect(bhX + 5, bhY - 14, 1, 1);
      }
    }

    // ── Wind chime from porch overhang (level 3+) ──
    if (level >= 3) {
      const wcT = building.totalTime || 0;
      const wcX = Math.floor(x - 8);
      const wcY = Math.floor(y + th - 16);
      // Hanger bar
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(wcX, wcY, 5, 1);
      // Chime tubes (3 dangling with sway)
      const chimeColors = ['#ccccdd', '#bbbbcc', '#aaaacc'];
      for (let ci = 0; ci < 3; ci++) {
        const cSway = Math.sin(wcT * 2.5 + ci * 1.2) * 1;
        const cx = Math.floor(wcX + 1 + ci * 1.5 + cSway);
        const cLen = 3 + ci;
        ctx.fillStyle = this._dimColor(chimeColors[ci], ambient);
        ctx.fillRect(cx, wcY + 1, 1, cLen);
      }
    }

    // ── Sandbox in yard (level 3+, daytime) ──
    if (level >= 3 && nightFactor < 0.3) {
      const sbxX = Math.floor(x + 6);
      const sbxY = Math.floor(y + th - 2);
      // Sand pit
      ctx.fillStyle = this._dimColor('#ddcc88', ambient);
      ctx.fillRect(sbxX, sbxY, 6, 3);
      // Wooden border
      ctx.fillStyle = this._dimColor('#886633', ambient);
      ctx.fillRect(sbxX - 1, sbxY - 1, 8, 1);
      ctx.fillRect(sbxX - 1, sbxY + 3, 8, 1);
      ctx.fillRect(sbxX - 1, sbxY, 1, 3);
      ctx.fillRect(sbxX + 6, sbxY, 1, 3);
      // Bucket
      ctx.fillStyle = this._dimColor('#4488cc', ambient);
      ctx.fillRect(sbxX + 1, sbxY, 2, 2);
      ctx.fillStyle = this._dimColor('#3377bb', ambient);
      ctx.fillRect(sbxX + 1, sbxY, 2, 1);
      // Shovel
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(sbxX + 4, sbxY + 1, 2, 1);
      ctx.fillStyle = this._dimColor('#aa3333', ambient);
      ctx.fillRect(sbxX + 4, sbxY + 1, 1, 1);
    }

    // ── Birdbath in yard (level 4+) ──
    if (level >= 4) {
      const bbthX = Math.floor(x - 14);
      const bbthY = Math.floor(y + th - 4);
      // Pedestal
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(bbthX + 2, bbthY, 1, 3);
      // Base
      ctx.fillRect(bbthX + 1, bbthY + 3, 3, 1);
      // Bowl
      ctx.fillStyle = this._dimColor('#bbb', ambient);
      ctx.fillRect(bbthX, bbthY - 2, 5, 2);
      // Water in bowl
      ctx.fillStyle = this._dimColor('#6699cc', ambient);
      ctx.fillRect(bbthX + 1, bbthY - 1, 3, 1);
      // Tiny bird splashing (daytime)
      if (nightFactor < 0.3) {
        const bbthT = building.totalTime || 0;
        ctx.fillStyle = this._dimColor('#cc8833', ambient);
        ctx.fillRect(bbthX + 2, bbthY - 3, 2, 1);
        ctx.fillRect(bbthX + 3, bbthY - 4, 1, 1);
        // Splash drop
        const splashY = Math.floor(Math.sin(bbthT * 4) * 1);
        ctx.fillStyle = this._dimColor('#88bbdd', ambient);
        ctx.fillRect(bbthX + 1, bbthY - 3 + splashY, 1, 1);
      }
    }

    // ── Trampoline in backyard (level 5+, daytime) ──
    if (level >= 5 && nightFactor < 0.3) {
      const trT = building.totalTime || 0;
      const trX = Math.floor(x + 12);
      const trY = Math.floor(y + th);
      // Frame legs
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(trX, trY - 3, 1, 3);
      ctx.fillRect(trX + 7, trY - 3, 1, 3);
      // Mat surface
      ctx.fillStyle = this._dimColor('#336699', ambient);
      ctx.fillRect(trX, trY - 3, 8, 1);
      // Safety pad edge
      ctx.fillStyle = this._dimColor('#4488bb', ambient);
      ctx.fillRect(trX, trY - 4, 8, 1);
      // Bouncing kid
      const trBounce = Math.abs(Math.sin(trT * 3)) * 8;
      const kidY = Math.floor(trY - 5 - trBounce);
      // Body
      ctx.fillStyle = this._dimColor('#ff6644', ambient);
      ctx.fillRect(trX + 3, kidY, 2, 3);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(trX + 3, kidY - 1, 2, 1);
      // Arms (up when high)
      if (trBounce > 4) {
        ctx.fillStyle = this._dimColor('#ff6644', ambient);
        ctx.fillRect(trX + 2, kidY - 1, 1, 1);
        ctx.fillRect(trX + 5, kidY - 1, 1, 1);
      }
    }

    // Dawn rooster crow — tiny "notes" rising from chimney at dawn
    if (this.game.dayNightCycle) {
      const dawnTod2 = this.game.dayNightCycle.getTimeOfDay();
      if (dawnTod2 >= 0.22 && dawnTod2 <= 0.28) {
        const crowT = building.totalTime || 0;
        const crowIntensity = 1 - Math.abs(dawnTod2 - 0.25) / 0.03;
        const crowPhase = (crowT * 0.8) % 2;
        if (crowPhase < 1.5) {
          const crowP = crowPhase / 1.5;
          const crowX = chimX + Math.sin(crowT * 4) * 2;
          const crowY = chimTop - 10 - crowP * 12;
          const crowAlpha = crowIntensity * (1 - crowP) * 0.6;
          ctx.font = '6px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = `rgba(80, 60, 30, ${crowAlpha})`;
          ctx.fillText('\u266A', Math.floor(crowX), Math.floor(crowY));
        }
      }
    }

    // Mailbox near front door
    const mbX = Math.floor(x - 14);
    const mbY = Math.floor(y + th - 5);
    // Post
    ctx.fillStyle = this._dimColor('#555', ambient);
    ctx.fillRect(mbX, mbY, 1, 4);
    // Box
    ctx.fillStyle = this._dimColor('#4466cc', ambient);
    ctx.fillRect(mbX - 1, mbY - 1, 3, 2);
    // Flag — up/down on slow cycle
    const mbFlagUp = Math.sin((building.totalTime || 0) * 0.2) > 0;
    if (mbFlagUp) {
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(mbX + 2, mbY - 2, 1, 2);
      // Letter peeking out
      ctx.fillStyle = '#eeeeee';
      ctx.fillRect(mbX - 1, mbY - 2, 2, 1);
    }

    // Wall thermometer — fills red based on time of day (noon=hot, night=cold)
    if (level >= 2) {
      const thermX = Math.floor(x + tw / 2 + 1);
      const thermY = Math.floor(y + th - 14);
      const thermH = 6;
      // Tube (white)
      ctx.fillStyle = this._dimColor('#eeeeee', ambient);
      ctx.fillRect(thermX, thermY, 1, thermH);
      // Mercury fill — higher during daytime (ambient 0.3-1.0 mapped to fill)
      const heatLevel = this.game.dayNightCycle ? this.game.dayNightCycle.getAmbientLight() : 0.5;
      const fillH = Math.floor(heatLevel * thermH);
      ctx.fillStyle = '#cc3333';
      ctx.fillRect(thermX, thermY + thermH - fillH, 1, fillH);
      // Bulb at bottom
      ctx.fillStyle = '#cc3333';
      ctx.fillRect(thermX - 1, thermY + thermH, 3, 2);
    }

    // Garden sprinkler arc (level 4+, daytime)
    if (level >= 4 && nightFactor < 0.3) {
      const spkT = building.totalTime || 0;
      const spkX = Math.floor(x + tw / 2 + 2);
      const spkY = Math.floor(y + th + 1);
      // Sprinkler head
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(spkX, spkY - 2, 1, 2);
      // Water droplets arcing
      const spkAngle = (spkT * 2) % (Math.PI * 2);
      for (let di = 0; di < 4; di++) {
        const da = spkAngle + di * 0.4;
        const dDist = 2 + di * 2;
        const dx = spkX + Math.cos(da) * dDist;
        const dy = spkY - Math.sin(da) * dDist * 0.5 - di * 0.5;
        const dAlpha = 0.4 - di * 0.08;
        ctx.fillStyle = `rgba(100, 180, 255, ${dAlpha})`;
        ctx.fillRect(Math.floor(dx), Math.floor(dy), 1, 1);
      }
    }

    // Garden gnome in the yard (level 3+) — gentle wobble
    if (level >= 3) {
      const gnT = building.totalTime || 0;
      const gnWobble = Math.sin(gnT * 1.4) * 0.6;
      const gnX = Math.floor(x + tw / 2 - 2 + gnWobble);
      const gnY = Math.floor(y + th - 4);
      // Body (red coat)
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(gnX, gnY, 2, 3);
      // Face
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(gnX, gnY - 1, 2, 1);
      // Pointy hat
      const gnHatColors = ['#2222cc', '#cc8800', '#22aa22'];
      ctx.fillStyle = this._dimColor(gnHatColors[v], ambient);
      ctx.fillRect(gnX, gnY - 2, 2, 1);
      ctx.fillRect(Math.floor(gnX + 0.5), gnY - 3, 1, 1);
    }

    // Kid playing in front yard (level 3+, daytime)
    if (level >= 3 && nightFactor < 0.3) {
      const kidT = building.totalTime || 0;
      const kidRun = ((kidT * 0.8) % 4);
      const kidDir = kidRun < 2 ? 1 : -1;
      const kidProg = kidRun < 2 ? kidRun / 2 : (4 - kidRun) / 2;
      const kidX = Math.floor(x - 2 + kidProg * 12 * kidDir);
      const kidY = Math.floor(y + th + 1);
      const kidBounce = Math.abs(Math.sin(kidT * 8)) * 1.5;
      // Body
      ctx.fillStyle = this._dimColor('#ff6644', ambient);
      ctx.fillRect(kidX, Math.floor(kidY - 2 - kidBounce), 1, 2);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(kidX, Math.floor(kidY - 3 - kidBounce), 1, 1);
    }

    // Hammock in yard (level 5+, daytime)
    if (level >= 5 && nightFactor < 0.3) {
      const hamT = building.totalTime || 0;
      const hamX = Math.floor(x - tw / 2 + 2);
      const hamY = Math.floor(y + th + 2);
      const hamSway = Math.sin(hamT * 1.2) * 1;
      // Two posts
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(hamX, hamY - 6, 1, 6);
      ctx.fillRect(hamX + 12, hamY - 6, 1, 6);
      // Hammock rope arc
      ctx.strokeStyle = this._dimColor('#ccbb88', ambient);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hamX, hamY - 5);
      ctx.quadraticCurveTo(hamX + 6, hamY - 2 + hamSway, hamX + 12, hamY - 5);
      ctx.stroke();
      // Fabric fill
      ctx.fillStyle = this._dimColor('#dd9955', ambient);
      ctx.fillRect(hamX + 3, Math.floor(hamY - 3 + hamSway), 6, 1);
    }

    // Porch swing (level 2+) — gentle rocking near entrance
    if (level >= 2) {
      const swgX = Math.floor(x + 4);
      const swgY = Math.floor(y + th - 3);
      const swgT = building.totalTime || 0;
      const swgRock = Math.sin(swgT * 1.5) * 1.5;
      // Hanging chains
      ctx.strokeStyle = this._dimColor('#888', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(swgX, swgY - 6);
      ctx.lineTo(Math.floor(swgX + swgRock * 0.3), swgY - 2);
      ctx.moveTo(swgX + 6, swgY - 6);
      ctx.lineTo(Math.floor(swgX + 6 + swgRock * 0.3), swgY - 2);
      ctx.stroke();
      // Seat plank
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(Math.floor(swgX + swgRock * 0.3), swgY - 2, 6, 2);
    }
  }

  // ════════════════════════════════════════════════
  // 2. SHOP — flat roof, awning, sign, display window
  // ════════════════════════════════════════════════
  _drawShop(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const v = building.variant || 0; // — "Buttons" Boris

    // Main body
    this._drawIsoBox(ctx, x, y, tw, th, height, colors);

    // ── Awning / canopy over front (right face) ──
    const awningDrop = 8;
    const awningOut = 6;
    const awningTop = y + th / 2 - height + height * 0.3;
    // Per-level awning color — "Pixel" Pete
    const awningHues = ['#cc2222', '#2266cc', '#22aa44', '#cc8800', '#aa22aa', '#22aaaa', '#cc4400', '#8822cc'];
    // Variant offsets the awning hue cycle — "Buttons" Boris
    const stripeColor1 = this._dimColor(awningHues[(level - 1 + v * 3) % awningHues.length], ambient);
    const stripeColor2 = this._dimColor(v === 2 ? '#ffffcc' : '#ffffff', ambient);
    for (let i = 0; i < 4; i++) {
      const aw_y = awningTop + i * (awningDrop / 4);
      const aw_x = x + tw / 2 + awningOut - i * (awningOut / 4);
      ctx.fillStyle = i % 2 === 0 ? stripeColor1 : stripeColor2;
      ctx.fillRect(Math.floor(x + 2), Math.floor(aw_y), Math.floor(aw_x - x - 2), Math.floor(awningDrop / 4) + 1);
    }

    // ── Shop sign rectangle — variant sign colors — "Buttons" Boris ──
    const signY = y - height + 4;
    const signW = level >= 5 ? 24 : 16;
    const signH = 6;
    const signBgColors = ['#cc0000', '#0066aa', '#228822'];
    ctx.fillStyle = this._dimColor('#ffffff', ambient);
    ctx.fillRect(Math.floor(x - signW / 2), Math.floor(signY), signW, signH);
    ctx.fillStyle = this._dimColor(signBgColors[v], ambient);
    ctx.fillRect(Math.floor(x - signW / 2 + 1), Math.floor(signY + 1), signW - 2, signH - 2);
    // Pixel text dots on sign
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < Math.min(level, 5); i++) {
      ctx.fillRect(Math.floor(x - signW / 2 + 3 + i * 4), Math.floor(signY + 2), 2, 2);
    }

    // Awning drip during rain
    const shopRain = this.game.weather;
    if (shopRain && shopRain.state === 'rain') {
      const dripT = building.totalTime || 0;
      ctx.fillStyle = 'rgba(120, 170, 220, 0.5)';
      for (let di = 0; di < 3; di++) {
        const dripPhase = (dripT * 2 + di * 0.8) % 1.5;
        if (dripPhase < 1) {
          const dripX = Math.floor(x + 2 + di * 7);
          const dripY = Math.floor(awningTop + awningDrop + dripPhase * 8);
          ctx.fillRect(dripX, dripY, 1, 2);
        }
      }
    }

    // Puddle reflection under awning edge during rain
    if (shopRain && shopRain.state === 'rain') {
      const pudT = building.totalTime || 0;
      const pudX = Math.floor(x + 3);
      const pudY = Math.floor(awningTop + awningDrop + 10);
      const pudRipple = Math.sin(pudT * 4) * 0.8;
      // Puddle body — elongated ellipse
      ctx.fillStyle = 'rgba(100, 150, 200, 0.25)';
      ctx.beginPath();
      ctx.ellipse(pudX + 4, pudY, 6, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ripple ring from drip impact
      const ripPhase = (pudT * 2) % 1.5;
      if (ripPhase < 1) {
        const ripR = 1 + ripPhase * 3;
        ctx.strokeStyle = `rgba(160, 200, 240, ${0.3 - ripPhase * 0.3})`;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.ellipse(pudX + 4 + pudRipple, pudY, ripR, ripR * 0.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // ── Open/Closed hanging sign ──
    const sgnX = Math.floor(x + tw / 2 - 3);
    const sgnY = Math.floor(awningTop + awningDrop + 1);
    ctx.fillStyle = this._dimColor('#ffffee', ambient);
    ctx.fillRect(sgnX, sgnY, 8, 5);
    ctx.fillStyle = this._dimColor('#222', ambient);
    ctx.strokeStyle = this._dimColor('#222', ambient);
    ctx.lineWidth = 0.5;
    ctx.strokeRect(sgnX, sgnY, 8, 5);
    if (nightFactor < 0.3) {
      // Daytime: green OPEN dots
      ctx.fillStyle = '#22aa44';
      ctx.fillRect(sgnX + 1, sgnY + 2, 1, 1);
      ctx.fillRect(sgnX + 3, sgnY + 2, 1, 1);
      ctx.fillRect(sgnX + 5, sgnY + 2, 1, 1);
      ctx.fillRect(sgnX + 7, sgnY + 2, 1, 1);
    } else {
      // Night: dim CLOSED
      ctx.fillStyle = '#884444';
      ctx.fillRect(sgnX + 2, sgnY + 2, 2, 1);
      ctx.fillRect(sgnX + 5, sgnY + 2, 2, 1);
    }
    // String to awning
    ctx.fillStyle = this._dimColor('#999', ambient);
    ctx.fillRect(sgnX + 4, sgnY - 2, 1, 2);

    // ── Display window at ground level (left face) — variant display items — "Buttons" Boris ──
    const dispY = y + th - 12;
    ctx.fillStyle = nightFactor > 0.3 ? '#aaddff' : '#88bbdd';
    ctx.fillRect(Math.floor(x - tw / 2 + 4), Math.floor(dispY), 14, 8);
    // Items in display — varied per variant
    const itemSets = [
      ['#ff4444', '#44ff44', '#ffaa00'], // clothing
      ['#8844ff', '#ff88cc', '#44aaff'], // electronics
      ['#88cc44', '#ffdd44', '#ff6644'], // groceries
    ];
    const itemColors = itemSets[v];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = itemColors[i];
      ctx.fillRect(Math.floor(x - tw / 2 + 6 + i * 4), Math.floor(dispY + 4), 2, 3);
    }

    // Cat napping in display window at night
    if (nightFactor > 0.4) {
      const catX = Math.floor(x - tw / 2 + 6);
      const catY = Math.floor(dispY + 5);
      // Curled body
      ctx.fillStyle = '#664422';
      ctx.fillRect(catX, catY, 3, 2);
      // Head
      ctx.fillRect(catX + 3, catY, 2, 1);
      // Ears
      ctx.fillRect(catX + 3, catY - 1, 1, 1);
      ctx.fillRect(catX + 4, catY - 1, 1, 1);
      // Tail curl
      ctx.fillRect(catX - 1, catY + 1, 1, 1);
    }

    // Neon OPEN sign in display window at night (level 2+)
    if (nightFactor > 0.3 && level >= 2) {
      const neonT = building.totalTime || 0;
      const neonX = Math.floor(x - tw / 2 + 5);
      const neonY = Math.floor(dispY + 1);
      // Flicker effect — mostly on, occasional stutter
      const neonFlicker = Math.sin(neonT * 12) > -0.8 ? 1 : 0.3;
      const neonAlpha = nightFactor * 0.8 * neonFlicker;
      // Neon tube glow halo
      ctx.fillStyle = `rgba(255, 50, 100, ${neonAlpha * 0.2})`;
      ctx.fillRect(neonX - 1, neonY - 1, 10, 5);
      // Letter dots: O P E N
      ctx.fillStyle = `rgba(255, 50, 100, ${neonAlpha})`;
      ctx.fillRect(neonX, neonY, 1, 1);
      ctx.fillRect(neonX + 2, neonY, 1, 1);
      ctx.fillRect(neonX + 4, neonY, 1, 1);
      ctx.fillRect(neonX + 6, neonY, 1, 1);
      ctx.fillRect(neonX, neonY + 2, 1, 1);
      ctx.fillRect(neonX + 2, neonY + 2, 1, 1);
      ctx.fillRect(neonX + 4, neonY + 2, 1, 1);
      ctx.fillRect(neonX + 6, neonY + 2, 1, 1);
    }

    // Rotating display mannequin in window (level 4+)
    if (level >= 4) {
      const manT = building.totalTime || 0;
      const manX = Math.floor(x - tw / 2 + 10);
      const manY = Math.floor(dispY + 2);
      const manLean = Math.sin(manT * 0.8) * 1;
      // Body
      ctx.fillStyle = this._dimColor('#ddccbb', ambient);
      ctx.fillRect(Math.floor(manX + manLean), manY, 2, 4);
      // Head
      ctx.fillRect(Math.floor(manX + manLean), manY - 1, 2, 1);
      // Arms spread slightly
      ctx.fillRect(Math.floor(manX - 1 + manLean), manY + 1, 1, 1);
      ctx.fillRect(Math.floor(manX + 2 + manLean), manY + 1, 1, 1);
    }

    // Neon trim at higher levels
    if (level >= 5) {
      const neonColor = nightFactor > 0.3
        ? `rgba(255,${100 + Math.floor(Math.sin(building.totalTime * 3) * 50 + 50)},100,0.8)`
        : 'rgba(255,150,150,0.3)';
      ctx.fillStyle = neonColor;
      ctx.fillRect(Math.floor(x - tw / 2), Math.floor(y - height), tw, 1);
      ctx.fillRect(Math.floor(x - tw / 2), Math.floor(y - height), 1, height);
      ctx.fillRect(Math.floor(x + tw / 2 - 1), Math.floor(y + th / 2 - height), 1, height);
    }

    // Ice cream cone sign (variant 0 shops)
    if (v === 0) {
      const iceX = Math.floor(x + tw / 2 + 5);
      const iceY = Math.floor(awningTop + 4);
      // Cone (triangle)
      ctx.fillStyle = this._dimColor('#cc9944', ambient);
      ctx.beginPath();
      ctx.moveTo(iceX, iceY + 4);
      ctx.lineTo(iceX - 2, iceY);
      ctx.lineTo(iceX + 2, iceY);
      ctx.closePath();
      ctx.fill();
      // Scoop
      ctx.fillStyle = this._dimColor('#ff88aa', ambient);
      ctx.beginPath();
      ctx.arc(iceX, iceY - 1, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Barber pole for variant 2 shops — rotating red/white stripes
    if (v === 2) {
      const bpX = Math.floor(x + tw / 2 + 5);
      const bpY = Math.floor(y + th - 12);
      const bpT = building.totalTime || 0;
      // Pole shaft
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(bpX, bpY, 2, 8);
      // Rotating stripes (3 red bands that scroll up)
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      for (let si = 0; si < 3; si++) {
        const stripeOff = ((bpT * 3 + si * 2.7) % 8);
        if (stripeOff < 7) {
          ctx.fillRect(bpX, Math.floor(bpY + stripeOff), 2, 1);
        }
      }
      // Cap and base
      ctx.fillStyle = this._dimColor('#cccc33', ambient);
      ctx.fillRect(bpX - 1, bpY - 1, 4, 1);
      ctx.fillRect(bpX - 1, bpY + 8, 4, 1);
    }

    // Ice cream cone sign for variant 1 shops (level 2+)
    if (v === 1 && level >= 2) {
      const icX = Math.floor(x + tw / 2 + 4);
      const icY = Math.floor(y + th - 14);
      // Hanging bracket
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(icX, icY, 1, 2);
      // Cone (triangle)
      ctx.fillStyle = this._dimColor('#cc9944', ambient);
      ctx.beginPath();
      ctx.moveTo(icX, icY + 2);
      ctx.lineTo(icX + 3, icY + 2);
      ctx.lineTo(icX + 1.5, icY + 6);
      ctx.closePath();
      ctx.fill();
      // Scoop (pink circle)
      ctx.fillStyle = this._dimColor('#ff88aa', ambient);
      ctx.beginPath();
      ctx.arc(icX + 1.5, icY + 1.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hanging flower baskets from awning (level 4+)
    if (level >= 4) {
      const basketColors = [['#ff6688', '#44cc44'], ['#ffaa22', '#aa44ff'], ['#44ddff', '#ff4488']];
      const bc = basketColors[v];
      for (let bi = 0; bi < 2; bi++) {
        const bkx = Math.floor(x + 4 + bi * 10);
        const bky = Math.floor(awningTop + awningDrop + 2);
        // Pot
        ctx.fillStyle = this._dimColor('#885522', ambient);
        ctx.fillRect(bkx - 1, bky, 3, 3);
        // Flowers
        ctx.fillStyle = bc[bi];
        ctx.fillRect(bkx - 1, bky - 1, 1, 1);
        ctx.fillRect(bkx + 1, bky - 1, 1, 1);
        ctx.fillRect(bkx, bky - 2, 1, 1);
        // Chain
        ctx.fillStyle = this._dimColor('#999', ambient);
        ctx.fillRect(bkx, bky - 3, 1, 1);
      }
    }

    // Multiple storefronts at level 6+
    if (level >= 6) {
      const sf2Y = y + th - height * 0.55;
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(Math.floor(x - 8), Math.floor(sf2Y), 16, 5);
      ctx.fillStyle = this._dimColor('#cc0000', ambient);
      ctx.fillRect(Math.floor(x - 7), Math.floor(sf2Y + 1), 14, 3);
    }

    // ── Blinking "OPEN" sign (level 3+) — "Pixel" Pete ──
    if (level >= 3) {
      const blink = Math.floor((building.totalTime || 0) * 2) % 2 === 0;
      const openY = y + th - 18;
      const openX = Math.floor(x + tw / 2 - 6);
      if (blink || nightFactor <= 0.3) {
        ctx.fillStyle = nightFactor > 0.3 ? '#00ff66' : '#008833';
        ctx.fillRect(openX, Math.floor(openY), 12, 5);
        // "OPEN" pixel letters (simplified)
        ctx.fillStyle = nightFactor > 0.3 ? '#ffffff' : '#ccddcc';
        ctx.fillRect(openX + 1, Math.floor(openY + 1), 2, 3); // O
        ctx.fillRect(openX + 4, Math.floor(openY + 1), 2, 3); // P
        ctx.fillRect(openX + 7, Math.floor(openY + 1), 2, 3); // E
        ctx.fillRect(openX + 10, Math.floor(openY + 1), 1, 3); // N
      }
      // Glow halo at night
      if (nightFactor > 0.3 && blink) {
        ctx.fillStyle = `rgba(0,255,100,${nightFactor * 0.15})`;
        ctx.fillRect(openX - 2, Math.floor(openY - 2), 16, 9);
      }
    }

    // Weather vane on shop roof (level 2+)
    if (level >= 2) {
      const vaneT = building.totalTime || 0;
      const vaneY = Math.floor(y - height - 1);
      const vaneX = Math.floor(x + 4);
      // Pole
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(vaneX, vaneY - 6, 1, 6);
      // Rotating arrow
      const vaneAngle = Math.sin(vaneT * 0.5) * 0.8 + Math.sin(vaneT * 1.3) * 0.3;
      const arrowLen = 5;
      const ax = Math.cos(vaneAngle) * arrowLen;
      const ay = Math.sin(vaneAngle) * arrowLen * 0.3;
      ctx.strokeStyle = this._dimColor('#aa7733', ambient);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(vaneX - ax, vaneY - 6 - ay);
      ctx.lineTo(vaneX + ax, vaneY - 6 + ay);
      ctx.stroke();
      // Arrow tip
      ctx.fillStyle = this._dimColor('#aa7733', ambient);
      ctx.beginPath();
      ctx.moveTo(vaneX + ax, vaneY - 6 + ay);
      ctx.lineTo(vaneX + ax - 2, vaneY - 8 + ay);
      ctx.lineTo(vaneX + ax - 2, vaneY - 4 + ay);
      ctx.closePath();
      ctx.fill();
    }

    // ── Roof exhaust fan (level 3+) — spinning vent ──
    if (level >= 3) {
      const fanT = building.totalTime || 0;
      const fanX = Math.floor(x - 6);
      const fanY = Math.floor(y - height - 1);
      // Vent housing
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(fanX - 2, fanY, 5, 3);
      // Spinning fan blades (4 blades)
      const fanAngle = fanT * 8;
      ctx.strokeStyle = this._dimColor('#aaa', ambient);
      ctx.lineWidth = 1;
      for (let fi = 0; fi < 4; fi++) {
        const fa = fanAngle + fi * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(fanX, fanY - 1);
        ctx.lineTo(Math.floor(fanX + Math.cos(fa) * 3), Math.floor(fanY - 1 + Math.sin(fa) * 2));
        ctx.stroke();
      }
      // Center hub
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(fanX, fanY - 1, 1, 1);
    }

    // Sidewalk chalk art near entrance (level 5+, daytime)
    if (level >= 5 && nightFactor < 0.3) {
      const chkX = Math.floor(x + tw / 2 + 4);
      const chkY = Math.floor(y + th + 1);
      const chalkColors = ['#ff6688', '#66aaff', '#ffdd44', '#66ff88'];
      for (let ci = 0; ci < 3; ci++) {
        ctx.fillStyle = chalkColors[(ci + v) % chalkColors.length];
        ctx.globalAlpha = 0.35;
        ctx.fillRect(chkX + ci * 3, chkY, 2, 1);
      }
      // Star shape
      ctx.fillStyle = chalkColors[v];
      ctx.fillRect(chkX + 1, chkY - 1, 1, 1);
      ctx.globalAlpha = 1;
    }

    // Potted plant at entrance
    const ppX = Math.floor(x + tw / 2);
    const ppY = Math.floor(y + th - 2);
    // Terracotta pot
    ctx.fillStyle = this._dimColor('#cc6633', ambient);
    ctx.fillRect(ppX, ppY, 3, 2);
    ctx.fillRect(ppX - 1, ppY, 5, 1);
    // Plant foliage
    ctx.fillStyle = this._dimColor('#33aa55', ambient);
    ctx.fillRect(ppX, ppY - 2, 3, 2);
    ctx.fillRect(ppX - 1, ppY - 1, 1, 1);
    ctx.fillRect(ppX + 3, ppY - 1, 1, 1);

    // ── Entrance topiary bush (level 3+) ──
    if (level >= 3) {
      const tpX = Math.floor(x + tw / 2 - 2);
      const tpY = Math.floor(y + th - 1);
      // Pot
      ctx.fillStyle = this._dimColor('#aa6633', ambient);
      ctx.fillRect(tpX, tpY - 2, 3, 2);
      ctx.fillStyle = this._dimColor('#884422', ambient);
      ctx.fillRect(tpX - 1, tpY - 3, 5, 1);
      // Trimmed bush (round shape)
      ctx.fillStyle = this._dimColor('#228833', ambient);
      ctx.fillRect(tpX - 1, tpY - 6, 5, 3);
      ctx.fillRect(tpX, tpY - 7, 3, 1);
      // Highlight
      ctx.fillStyle = this._dimColor('#33aa44', ambient);
      ctx.fillRect(tpX, tpY - 6, 2, 1);
    }

    // ── Sleeping cat on window sill (level 2+) ──
    if (level >= 2) {
      const scT = building.totalTime || 0;
      const scX = Math.floor(x - tw / 4 - 6);
      const scY = Math.floor(y + th - 10);
      // Cat body (curled up)
      ctx.fillStyle = this._dimColor('#dd8833', ambient);
      ctx.fillRect(scX, scY, 3, 2);
      // Head (tucked)
      ctx.fillStyle = this._dimColor('#cc7722', ambient);
      ctx.fillRect(scX - 1, scY, 1, 1);
      // Ears
      ctx.fillStyle = this._dimColor('#cc7722', ambient);
      ctx.fillRect(scX - 1, scY - 1, 1, 1);
      // Tail (flicking)
      const tailFlick = Math.sin(scT * 1.5) * 1.5;
      ctx.fillStyle = this._dimColor('#dd8833', ambient);
      ctx.fillRect(Math.floor(scX + 3 + tailFlick * 0.3), scY + 1, 2, 1);
      ctx.fillRect(Math.floor(scX + 4 + tailFlick), scY, 1, 1);
    }

    // ── Neon OPEN sign in window at night (level 3+) ──
    if (level >= 3 && nightFactor > 0.3) {
      const osX = Math.floor(x + 4);
      const osY = Math.floor(y + th - 8);
      const osFlicker = 0.6 + Math.sin((building.totalTime || 0) * 4) * 0.2;
      // Neon glow background
      ctx.fillStyle = `rgba(255, 50, 50, ${nightFactor * osFlicker * 0.15})`;
      ctx.fillRect(osX - 1, osY - 1, 8, 4);
      // Letters "OPEN" (simplified pixel art)
      ctx.fillStyle = `rgba(255, 80, 80, ${nightFactor * osFlicker})`;
      // O
      ctx.fillRect(osX, osY, 1, 2);
      // P
      ctx.fillRect(osX + 2, osY, 1, 2);
      // E
      ctx.fillRect(osX + 4, osY, 1, 2);
      // N
      ctx.fillRect(osX + 6, osY, 1, 2);
    }

    // ── SALE banner across storefront (level 5+) ──
    if (level >= 5) {
      const sbX = Math.floor(x + 4);
      const sbY = Math.floor(y + th - 18);
      // Red banner ribbon
      ctx.fillStyle = this._dimColor('#dd2222', ambient);
      ctx.fillRect(sbX, sbY, 14, 4);
      // Banner ends (triangular notch simulated)
      ctx.fillStyle = this._dimColor('#bb1111', ambient);
      ctx.fillRect(sbX - 1, sbY + 1, 1, 2);
      ctx.fillRect(sbX + 14, sbY + 1, 1, 2);
      // "SALE" text dots — 4 letters
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      // S
      ctx.fillRect(sbX + 1, sbY + 1, 2, 1);
      ctx.fillRect(sbX + 1, sbY + 2, 2, 1);
      // A
      ctx.fillRect(sbX + 4, sbY + 1, 2, 2);
      // L
      ctx.fillRect(sbX + 7, sbY + 1, 1, 2);
      ctx.fillRect(sbX + 7, sbY + 2, 2, 1);
      // E
      ctx.fillRect(sbX + 10, sbY + 1, 2, 1);
      ctx.fillRect(sbX + 10, sbY + 2, 2, 1);
    }

    // ── Neon price tag in window (level 6+, night) ──
    if (level >= 6 && nightFactor > 0.3) {
      const npX = Math.floor(x + tw / 2 - 3);
      const npY = Math.floor(y + th - 12);
      const npT = building.totalTime || 0;
      const npFlicker = 0.5 + Math.sin(npT * 4) * 0.2;
      // Price tag background
      ctx.fillStyle = `rgba(0, 0, 0, ${nightFactor * 0.5})`;
      ctx.fillRect(npX, npY, 6, 3);
      // "$" sign
      ctx.fillStyle = `rgba(0, 255, 100, ${nightFactor * npFlicker})`;
      ctx.fillRect(npX + 1, npY + 1, 1, 1);
      // Price digits
      ctx.fillStyle = `rgba(255, 255, 100, ${nightFactor * npFlicker})`;
      ctx.fillRect(npX + 3, npY + 1, 1, 1);
      ctx.fillRect(npX + 4, npY + 1, 1, 1);
    }

    // ── Jukebox inside shop (level 6+, night) ──
    if (level >= 6 && nightFactor > 0.3) {
      const jbX = Math.floor(x - tw / 2 + 4);
      const jbY = Math.floor(y + th - 8);
      // Cabinet
      ctx.fillStyle = this._dimColor('#663344', ambient);
      ctx.fillRect(jbX, jbY, 4, 6);
      // Top arch
      ctx.fillStyle = this._dimColor('#774455', ambient);
      ctx.fillRect(jbX, jbY - 1, 4, 1);
      ctx.fillRect(jbX + 1, jbY - 2, 2, 1);
      // Glowing front
      const jbT = building.totalTime || 0;
      const jbHue = ((jbT * 40) % 360) | 0;
      ctx.fillStyle = `hsla(${jbHue}, 70%, 50%, ${nightFactor * 0.5})`;
      ctx.fillRect(jbX + 1, jbY + 1, 2, 2);
      // Music notes floating
      const notePhase = (jbT * 0.6) % 2;
      if (notePhase < 1.5) {
        const noteAlpha = (1 - notePhase / 1.5) * nightFactor * 0.4;
        ctx.font = '5px monospace';
        ctx.fillStyle = `rgba(255, 255, 200, ${noteAlpha})`;
        ctx.fillText('\u266A', Math.floor(jbX + 4 + notePhase * 3), Math.floor(jbY - 2 - notePhase * 4));
      }
    }

    // ── Ice cream cone hanging sign (level 4+) ──
    if (level >= 4) {
      const icX = Math.floor(x - tw / 2 + 2);
      const icY = Math.floor(y + th - 14);
      // Bracket arm
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(icX - 3, icY, 3, 1);
      ctx.fillRect(icX - 3, icY, 1, 2);
      // Chain
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(icX - 3, icY + 2, 1, 1);
      // Cone (triangle)
      ctx.fillStyle = this._dimColor('#cc9944', ambient);
      ctx.fillRect(icX - 4, icY + 5, 3, 1);
      ctx.fillRect(icX - 3, icY + 6, 1, 1);
      // Ice cream scoops
      ctx.fillStyle = this._dimColor('#ffaacc', ambient);
      ctx.fillRect(icX - 5, icY + 3, 5, 2);
      ctx.fillStyle = this._dimColor('#ffffcc', ambient);
      ctx.fillRect(icX - 4, icY + 2, 3, 1);
    }

    // Customer walking near shop entrance (daytime)
    if (nightFactor < 0.3) {
      const custT = building.totalTime || 0;
      const custCycle = (custT * 0.4) % 4; // 4s cycle: walk in, browse, walk out
      const custProgress = custCycle < 2 ? custCycle / 2 : (4 - custCycle) / 2; // 0-1-0
      const custX = Math.floor(x + tw / 2 + 2 + custProgress * 8);
      const custY = Math.floor(y + th - 3);
      // Body
      const custColors = ['#885533', '#335588', '#883355'];
      ctx.fillStyle = this._dimColor(custColors[v], ambient);
      ctx.fillRect(custX, custY - 3, 2, 3);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(custX, custY - 4, 2, 1);
      // Door bell chime — tiny arc when customer is near entrance
      if (custProgress < 0.15 || (custProgress > 0.85 && custProgress <= 1)) {
        const bellX = Math.floor(x + tw / 2 + 1);
        const bellY = Math.floor(y + th - 14);
        ctx.strokeStyle = 'rgba(255, 220, 100, 0.4)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.arc(bellX, bellY, 3, -Math.PI * 0.8, -Math.PI * 0.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bellX, bellY, 5, -Math.PI * 0.7, -Math.PI * 0.3);
        ctx.stroke();
      }
    }

    // Sidewalk sandwich board / A-frame sign (level 3+)
    if (level >= 3) {
      const sbX = Math.floor(x + tw / 2 + 12);
      const sbY = Math.floor(y + th - 2);
      // A-frame legs
      ctx.strokeStyle = this._dimColor('#886644', ambient);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sbX, sbY - 6);
      ctx.lineTo(sbX - 2, sbY);
      ctx.moveTo(sbX, sbY - 6);
      ctx.lineTo(sbX + 2, sbY);
      ctx.stroke();
      // Board panel — variant colored
      const sbColors = ['#ffffcc', '#ccffcc', '#ffcccc'];
      ctx.fillStyle = this._dimColor(sbColors[v], ambient);
      ctx.fillRect(sbX - 2, sbY - 5, 4, 3);
      // Text squiggle
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(sbX - 1, sbY - 4, 2, 1);
    }

    // Street performer / busker (level 4+, daytime)
    if (level >= 4 && nightFactor < 0.3) {
      const spX = Math.floor(x + tw / 2 + 20);
      const spY = Math.floor(y + th);
      const spT = building.totalTime || 0;
      // Body (swaying slightly)
      const spSway = Math.sin(spT * 2) * 0.5;
      ctx.fillStyle = this._dimColor('#884422', ambient);
      ctx.fillRect(Math.floor(spX + spSway), spY - 5, 2, 4);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(Math.floor(spX + spSway), spY - 6, 2, 1);
      // Hat
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(Math.floor(spX - 1 + spSway), spY - 7, 4, 1);
      // Guitar
      ctx.fillStyle = this._dimColor('#cc8833', ambient);
      ctx.fillRect(Math.floor(spX + 2 + spSway), spY - 4, 1, 3);
      ctx.fillRect(Math.floor(spX + 2 + spSway), spY - 2, 2, 1);
      // Tip jar on ground
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(spX + 3, spY - 2, 2, 2);
      // Coin glint
      const coinGlint = Math.sin(spT * 4) > 0.7;
      if (coinGlint) {
        ctx.fillStyle = '#ffcc00';
        ctx.fillRect(spX + 3, spY - 2, 1, 1);
      }
    }

    // Sidewalk chalk art near entrance (level 3+, daytime)
    if (level >= 3 && nightFactor < 0.3) {
      const chX = Math.floor(x + tw / 2 + 6);
      const chY = Math.floor(y + th + 2);
      // Colorful chalk shapes (variant determines pattern)
      const chColors = ['#ff6688', '#66ccff', '#ffcc44', '#88ff88'];
      // Star shape
      ctx.fillStyle = chColors[v];
      ctx.fillRect(chX, chY, 1, 3);
      ctx.fillRect(chX - 1, chY + 1, 3, 1);
      // Heart
      ctx.fillStyle = chColors[(v + 1) % 4];
      ctx.fillRect(chX + 4, chY, 2, 1);
      ctx.fillRect(chX + 3, chY + 1, 4, 1);
      ctx.fillRect(chX + 4, chY + 2, 2, 1);
      ctx.fillRect(chX + 5, chY + 3, 1, 1);
      // Sun
      ctx.fillStyle = chColors[(v + 2) % 4];
      ctx.fillRect(chX + 1, chY + 4, 2, 2);
      ctx.fillRect(chX, chY + 5, 1, 1);
      ctx.fillRect(chX + 3, chY + 5, 1, 1);
    }

    // ── Hopscotch grid on sidewalk (level 3+, daytime) ──
    if (level >= 3 && nightFactor < 0.3) {
      const hsX = Math.floor(x - tw / 2 - 6);
      const hsY = Math.floor(y + th - 2);
      const hsT = building.totalTime || 0;
      // Grid squares (4 squares stacked)
      ctx.fillStyle = this._dimColor('#ddddcc', ambient);
      for (let hi = 0; hi < 4; hi++) {
        ctx.fillRect(hsX, hsY + hi * 3, 3, 2);
      }
      // Number dots in squares
      ctx.fillStyle = this._dimColor('#8888aa', ambient);
      for (let hi = 0; hi < 4; hi++) {
        ctx.fillRect(hsX + 1, hsY + hi * 3, 1, 1);
      }
      // Kid hopping — bounces between squares
      const hsPhase = ((hsT * 0.8) % 4);
      const hsSq = Math.floor(hsPhase);
      const hsBounce = Math.abs(Math.sin((hsPhase - hsSq) * Math.PI)) * 3;
      const kidX = hsX;
      const kidY = Math.floor(hsY + hsSq * 3 - 3 - hsBounce);
      // Body
      ctx.fillStyle = this._dimColor('#cc44aa', ambient);
      ctx.fillRect(kidX, kidY, 2, 2);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(kidX, kidY - 1, 2, 1);
    }

    // ── Shopping cart parked outside (level 4+, daytime) ──
    if (level >= 4 && nightFactor < 0.3) {
      const scX = Math.floor(x + tw / 2 + 10);
      const scY = Math.floor(y + th);
      // Cart body — wire frame
      ctx.fillStyle = this._dimColor('#999999', ambient);
      ctx.fillRect(scX, scY - 4, 5, 3);
      // Cart handle
      ctx.fillRect(scX + 4, scY - 6, 1, 2);
      ctx.fillRect(scX + 3, scY - 6, 2, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(scX, scY - 1, 1, 1);
      ctx.fillRect(scX + 4, scY - 1, 1, 1);
      // Shopping bags peeking out
      const bagColors = ['#ff6666', '#6688ff', '#66cc66'];
      ctx.fillStyle = this._dimColor(bagColors[v], ambient);
      ctx.fillRect(scX + 1, scY - 5, 2, 2);
      ctx.fillStyle = this._dimColor(bagColors[(v + 1) % 3], ambient);
      ctx.fillRect(scX + 3, scY - 5, 1, 1);
    }

    // ── Hot dog cart near entrance (level 5+, daytime) ──
    if (level >= 5 && nightFactor < 0.3) {
      const hdX = Math.floor(x - tw / 2 - 10);
      const hdY = Math.floor(y + th);
      // Cart body
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(hdX, hdY - 4, 6, 3);
      // Cart top / counter
      ctx.fillStyle = this._dimColor('#dddddd', ambient);
      ctx.fillRect(hdX, hdY - 5, 6, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(hdX, hdY - 1, 1, 1);
      ctx.fillRect(hdX + 5, hdY - 1, 1, 1);
      // Umbrella pole
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(hdX + 3, hdY - 9, 1, 4);
      // Umbrella top
      ctx.fillStyle = this._dimColor('#ffcc00', ambient);
      ctx.fillRect(hdX, hdY - 10, 7, 1);
      ctx.fillRect(hdX + 1, hdY - 11, 5, 1);
      // Hot dog on counter
      ctx.fillStyle = this._dimColor('#ddaa44', ambient);
      ctx.fillRect(hdX + 1, hdY - 5, 3, 1);
    }

    // ── Gumball machine near entrance (level 4+) ──
    if (level >= 4) {
      const gbX = Math.floor(x + tw / 2 + 16);
      const gbY = Math.floor(y + th);
      // Base/stand
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(gbX, gbY - 3, 3, 3);
      // Coin slot
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(gbX + 1, gbY - 2, 1, 1);
      // Glass dome
      ctx.fillStyle = this._dimColor('#aaddee', ambient);
      ctx.fillRect(gbX, gbY - 6, 3, 3);
      // Cap
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(gbX, gbY - 7, 3, 1);
      // Gumballs (colorful dots)
      const gbColors = ['#ff4444', '#44ff44', '#4444ff', '#ffff44', '#ff44ff'];
      const gbSeed = ((building.windowSeed * 17) | 0) % 5;
      ctx.fillStyle = this._dimColor(gbColors[gbSeed], ambient);
      ctx.fillRect(gbX, gbY - 5, 1, 1);
      ctx.fillStyle = this._dimColor(gbColors[(gbSeed + 1) % 5], ambient);
      ctx.fillRect(gbX + 1, gbY - 6, 1, 1);
      ctx.fillStyle = this._dimColor(gbColors[(gbSeed + 2) % 5], ambient);
      ctx.fillRect(gbX + 2, gbY - 5, 1, 1);
      ctx.fillStyle = this._dimColor(gbColors[(gbSeed + 3) % 5], ambient);
      ctx.fillRect(gbX + 1, gbY - 4, 1, 1);
    }

    // ── Welcome mat at entrance (level 3+) ──
    if (level >= 3) {
      const wmX = Math.floor(x - 3);
      const wmY = Math.floor(y + th - 2);
      const matColors = ['#884422', '#226644', '#442266'];
      ctx.fillStyle = this._dimColor(matColors[v % 3], ambient);
      ctx.fillRect(wmX, wmY, 6, 2);
      // Stripes
      ctx.fillStyle = this._dimColor('#ddcc88', ambient);
      ctx.fillRect(wmX, wmY, 6, 1);
      ctx.fillRect(wmX + 1, wmY + 1, 4, 1);
    }

    // ── Fire hydrant at street level (level 2+) ──
    if (level >= 2) {
      const fhX = Math.floor(x + tw / 2 + 3);
      const fhY = Math.floor(y + th);
      // Body
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(fhX, fhY - 5, 3, 4);
      // Cap
      ctx.fillStyle = this._dimColor('#dd3333', ambient);
      ctx.fillRect(fhX - 1, fhY - 6, 5, 1);
      ctx.fillRect(fhX, fhY - 7, 3, 1);
      // Nozzles (left and right)
      ctx.fillStyle = this._dimColor('#bb2222', ambient);
      ctx.fillRect(fhX - 1, fhY - 4, 1, 2);
      ctx.fillRect(fhX + 3, fhY - 4, 1, 2);
      // Base
      ctx.fillStyle = this._dimColor('#aa1111', ambient);
      ctx.fillRect(fhX - 1, fhY - 1, 5, 1);
      // Highlight
      ctx.fillStyle = this._dimColor('#ff5555', ambient);
      ctx.fillRect(fhX + 1, fhY - 5, 1, 2);
    }

    // ── Bike rack with parked bikes (level 2+) ──
    if (level >= 2) {
      const brX = Math.floor(x - tw / 2 - 2);
      const brY = Math.floor(y + th);
      // Rack rail
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(brX, brY - 3, 8, 1);
      ctx.fillRect(brX, brY - 3, 1, 3);
      ctx.fillRect(brX + 7, brY - 3, 1, 3);
      // Bike 1 — red frame
      ctx.fillStyle = this._dimColor('#cc3333', ambient);
      ctx.fillRect(brX + 1, brY - 5, 1, 3);
      ctx.fillRect(brX + 1, brY - 5, 2, 1);
      // Wheel
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(brX + 1, brY - 1, 1, 1);
      // Bike 2 — blue frame
      ctx.fillStyle = this._dimColor('#3344cc', ambient);
      ctx.fillRect(brX + 4, brY - 5, 1, 3);
      ctx.fillRect(brX + 4, brY - 5, 2, 1);
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(brX + 4, brY - 1, 1, 1);
    }

    // Delivery truck parked at side (level 7+, daytime)
    if (level >= 7 && nightFactor < 0.3) {
      const dtX = Math.floor(x - tw / 2 - 8);
      const dtY = Math.floor(y + th - 2);
      // Truck body
      ctx.fillStyle = this._dimColor('#eeeeee', ambient);
      ctx.fillRect(dtX, dtY, 8, 4);
      // Cab
      ctx.fillStyle = this._dimColor('#cc4444', ambient);
      ctx.fillRect(dtX + 8, dtY + 1, 3, 3);
      // Windshield
      ctx.fillStyle = this._dimColor('#88bbcc', ambient);
      ctx.fillRect(dtX + 9, dtY + 1, 2, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(dtX + 1, dtY + 4, 2, 1);
      ctx.fillRect(dtX + 6, dtY + 4, 2, 1);
      // Package being unloaded
      ctx.fillStyle = this._dimColor('#aa8855', ambient);
      ctx.fillRect(dtX + 2, dtY - 1, 3, 2);
    }

    // Standard windows
    this.drawWindows(x, y, tw, th, height, 'right', building);
    this.drawWindows(x, y, tw, th, height, 'left', building);
  }

  // ════════════════════════════════════════════════
  // 3. OFFICE — glass curtain wall grid, HVAC, rooftop garden
  // ════════════════════════════════════════════════
  _drawOffice(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const v = building.variant || 0; // — "Buttons" Boris

    // Main body
    this._drawIsoBox(ctx, x, y, tw, th, height, colors);

    // ── Glass curtain wall (right face) — variant glass tints — "Buttons" Boris ──
    const panelRows = Math.floor(height / 10);
    const panelCols = 3;
    const glassTints = [
      { r: 100, g: 180, b: 220 },
      { r: 140, g: 200, b: 160 },
      { r: 160, g: 170, b: 210 },
    ];
    const tint = glassTints[v];
    for (let row = 0; row < panelRows; row++) {
      for (let col = 0; col < panelCols; col++) {
        const py = y + th - height + 4 + row * 10;
        const rowProgress = (py - (y + th - height)) / (height || 1);
        const isoShift = rowProgress * (tw / 4);
        const px = x + 2 + col * 8 + isoShift;

        const reflectShift = Math.sin(building.totalTime * 0.5 + row * 0.3 + col * 0.7) * 0.1;
        const glassR = Math.floor(tint.r + reflectShift * 50);
        const glassG = Math.floor(tint.g + reflectShift * 30);
        const glassB = Math.floor(tint.b + reflectShift * 20);
        ctx.fillStyle = nightFactor > 0.3
          ? `rgb(${glassR},${glassG},${glassB})`
          : `rgba(${glassR},${glassG},${glassB},0.7)`;
        ctx.fillRect(Math.floor(px) - 2, Math.floor(py), 6, 8);
        // Mullion lines — variant 1 uses horizontal only — "Buttons" Boris
        ctx.fillStyle = colors[1];
        ctx.fillRect(Math.floor(px) - 2, Math.floor(py), 6, 1);
        if (v !== 1) {
          ctx.fillRect(Math.floor(px) + 1, Math.floor(py), 1, 8);
        }
      }
    }

    // ── Glass curtain wall (left face) ──
    const leftTintColors = ['#77bbcc', '#88ccaa', '#9999cc'];
    for (let row = 0; row < panelRows; row++) {
      for (let col = 0; col < panelCols; col++) {
        const py = y + th - height + 4 + row * 10;
        const rowProgress = (py - (y + th - height)) / (height || 1);
        const isoShift = rowProgress * (tw / 4);
        const px = x - 4 - col * 8 - isoShift;

        ctx.fillStyle = nightFactor > 0.3 ? leftTintColors[v] : 'rgba(100,170,200,0.6)';
        ctx.fillRect(Math.floor(px) - 2, Math.floor(py), 6, 8);
        ctx.fillStyle = colors[2];
        ctx.fillRect(Math.floor(px) - 2, Math.floor(py), 6, 1);
        if (v !== 1) {
          ctx.fillRect(Math.floor(px) + 1, Math.floor(py), 1, 8);
        }
      }
    }

    // Window reflection glint sweep across right face (daytime)
    if (nightFactor < 0.3 && panelRows > 0) {
      const glintT = building.totalTime || 0;
      const glintCycle = (glintT * 0.5) % 3; // sweeps every 3 seconds
      if (glintCycle < 1) {
        const glintRow = Math.floor(glintCycle * panelRows);
        const glintPy = y + th - height + 4 + glintRow * 10;
        const glintRowProg = (glintPy - (y + th - height)) / (height || 1);
        const glintIso = glintRowProg * (tw / 4);
        const glintAlpha = 0.5 * Math.sin(glintCycle * Math.PI);
        ctx.fillStyle = `rgba(255, 255, 255, ${glintAlpha})`;
        ctx.fillRect(Math.floor(x + 2 + glintIso), Math.floor(glintPy + 1), 20, 2);
      }
    }

    // Late-night worker silhouettes in lit office windows
    if (nightFactor > 0.4 && panelRows > 2) {
      const silSeed = Math.floor(building.windowSeed * 7) % panelRows;
      const silCol = Math.floor(building.windowSeed * 3) % panelCols;
      const silPy = y + th - height + 4 + silSeed * 10;
      const silProg = (silPy - (y + th - height)) / (height || 1);
      const silShift = silProg * (tw / 4);
      const silPx = x + 2 + silCol * 8 + silShift;
      ctx.fillStyle = `rgba(30, 30, 50, ${nightFactor * 0.4})`;
      ctx.fillRect(Math.floor(silPx), Math.floor(silPy + 2), 2, 4);
      ctx.fillRect(Math.floor(silPx), Math.floor(silPy + 1), 2, 1);
    }

    // Sun glint sweeping across glass facade (daytime, clear weather)
    if (nightFactor < 0.2) {
      const glintT = building.totalTime || 0;
      const glintRow = Math.floor((glintT * 0.8) % (panelRows + 2)) - 1;
      if (glintRow >= 0 && glintRow < panelRows) {
        const gpy = y + th - height + 4 + glintRow * 10;
        const gprog = (gpy - (y + th - height)) / (height || 1);
        const gShift = gprog * (tw / 4);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fillRect(Math.floor(x + 2 + gShift), Math.floor(gpy + 1), Math.floor(tw * 0.4), 6);
      }
    }

    // ── HVAC / roof detail — variant 2 uses antenna — "Buttons" Boris ──
    const roofY = y - height;
    if (v === 2) {
      ctx.fillStyle = this._dimColor('#888888', ambient);
      ctx.fillRect(Math.floor(x + 3), Math.floor(roofY - 10), 1, 10);
      ctx.fillRect(Math.floor(x), Math.floor(roofY - 8), 7, 1);
      ctx.fillRect(Math.floor(x + 1), Math.floor(roofY - 6), 5, 1);
      // Antenna spark during rain/storms
      const antRain = this.game.weather && this.game.weather.state === 'rain';
      if (antRain) {
        const sparkT = building.totalTime || 0;
        const sparkCycle = (sparkT * 3) % 4;
        if (sparkCycle < 0.3) {
          const sparkAlpha = 0.7 * (1 - sparkCycle / 0.3);
          ctx.fillStyle = `rgba(200, 220, 255, ${sparkAlpha})`;
          ctx.fillRect(Math.floor(x + 3), Math.floor(roofY - 11), 1, 1);
          ctx.fillRect(Math.floor(x + 2), Math.floor(roofY - 12), 1, 1);
          ctx.fillRect(Math.floor(x + 4), Math.floor(roofY - 12), 1, 1);
        }
      }
    } else {
      ctx.fillStyle = this._dimColor('#777788', ambient);
      ctx.fillRect(Math.floor(x - 10), Math.floor(roofY - 4), 6, 4);
      ctx.fillRect(Math.floor(x + 5), Math.floor(roofY - 3), 5, 3);
      ctx.fillStyle = this._dimColor('#555566', ambient);
      ctx.fillRect(Math.floor(x - 9), Math.floor(roofY - 3), 4, 2);
    }

    // AC unit vibration lines — humming effect
    if (level >= 3 && v !== 2) {
      const acT = building.totalTime || 0;
      const vibA = Math.sin(acT * 12) * 0.5;
      ctx.strokeStyle = `rgba(150, 150, 170, ${0.2 + vibA * 0.1})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(Math.floor(x - 9), Math.floor(roofY - 6));
      ctx.lineTo(Math.floor(x - 7 + vibA), Math.floor(roofY - 7));
      ctx.moveTo(Math.floor(x - 8), Math.floor(roofY - 8));
      ctx.lineTo(Math.floor(x - 6 + vibA * 0.5), Math.floor(roofY - 9));
      ctx.stroke();
    }

    // AC unit condensation drip (daytime, level 3+)
    if (level >= 3 && v !== 2 && nightFactor < 0.3) {
      const dripT = building.totalTime || 0;
      for (let di = 0; di < 2; di++) {
        const acDripPhase = ((dripT * 1.5 + di * 1.2) % 2);
        if (acDripPhase < 1.2) {
          const acDripX = Math.floor(x - 8 + di * 14);
          const acDripY = Math.floor(roofY + acDripPhase * 10);
          const acDripAlpha = Math.max(0, 0.35 - acDripPhase * 0.25);
          ctx.fillStyle = `rgba(120, 180, 220, ${acDripAlpha})`;
          ctx.fillRect(acDripX, acDripY, 1, 2);
        }
      }
    }

    // Rooftop garden at max level
    if (level >= 7) {
      ctx.fillStyle = this._dimColor('#44aa44', ambient);
      ctx.fillRect(Math.floor(x - 6), Math.floor(roofY - 2), 4, 2);
      ctx.fillRect(Math.floor(x + 1), Math.floor(roofY - 2), 4, 2);
      ctx.fillStyle = this._dimColor('#33882f', ambient);
      ctx.fillRect(Math.floor(x - 5), Math.floor(roofY - 5), 2, 3);
      ctx.fillRect(Math.floor(x + 2), Math.floor(roofY - 5), 2, 3);
    }

    // Rooftop solar panels — shimmer during daytime (level 3+)
    if (level >= 3 && nightFactor < 0.5) {
      const spT = building.totalTime || 0;
      const spX = Math.floor(x - tw / 4 - 2);
      const spY = Math.floor(roofY - 1);
      // Panel grid
      ctx.fillStyle = this._dimColor('#223355', ambient);
      ctx.fillRect(spX, spY, 8, 3);
      // Grid lines
      ctx.fillStyle = this._dimColor('#334466', ambient);
      ctx.fillRect(spX + 4, spY, 1, 3);
      ctx.fillRect(spX, spY + 1, 8, 1);
      // Sun glint sweeping across panels
      const glintPos = ((spT * 2) % 4);
      if (glintPos < 2) {
        const glintAlpha = 0.3 * Math.sin(glintPos * Math.PI / 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${glintAlpha})`;
        ctx.fillRect(Math.floor(spX + glintPos * 4), spY, 2, 1);
      }
    }

    // ── Rooftop water cooler (level 4+) ──
    if (level >= 4) {
      const wcX = Math.floor(x - tw / 4 + 10);
      const wcY = Math.floor(roofY - 1);
      // Stand body
      ctx.fillStyle = this._dimColor('#ddd', ambient);
      ctx.fillRect(wcX, wcY - 3, 3, 3);
      // Blue water jug on top
      ctx.fillStyle = this._dimColor('#4488dd', ambient);
      ctx.fillRect(wcX, wcY - 6, 3, 3);
      // Jug cap
      ctx.fillStyle = this._dimColor('#eee', ambient);
      ctx.fillRect(wcX, wcY - 7, 3, 1);
      // Spigot
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(wcX + 3, wcY - 2, 1, 1);
    }

    // Paper airplane drifting from window (level 5+, daytime)
    if (level >= 5 && nightFactor < 0.3) {
      const paT = building.totalTime || 0;
      const paCycle = (paT * 0.3) % 4; // 4s cycle
      if (paCycle < 3) {
        const paProgress = paCycle / 3;
        const paX = Math.floor(x + tw / 2 + 2 + paProgress * 15);
        const paY = Math.floor(y + th - height * 0.6 + paProgress * height * 0.5 + Math.sin(paT * 3) * 2);
        // Airplane body (white triangle)
        ctx.fillStyle = this._dimColor('#eee', ambient);
        ctx.fillRect(paX, paY, 3, 1);
        ctx.fillRect(paX + 1, paY - 1, 1, 1);
        // Wing
        ctx.fillRect(paX, paY + 1, 1, 1);
      }
    }

    // Delivery drone hovering above roof (level 6+, daytime)
    if (level >= 6 && nightFactor < 0.3) {
      const drT = building.totalTime || 0;
      const drX = Math.floor(x + Math.sin(drT * 0.7) * 8);
      const drY = Math.floor(roofY - 10 + Math.sin(drT * 1.3) * 2);
      // Body
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(drX, drY, 3, 2);
      // Rotors (spinning via alternating visibility)
      const rotorPhase = Math.floor(drT * 15) % 2;
      ctx.fillStyle = this._dimColor('#888', ambient);
      if (rotorPhase === 0) {
        ctx.fillRect(drX - 2, drY - 1, 2, 1);
        ctx.fillRect(drX + 3, drY - 1, 2, 1);
      } else {
        ctx.fillRect(drX - 1, drY - 1, 1, 1);
        ctx.fillRect(drX + 3, drY - 1, 1, 1);
      }
      // Package underneath
      ctx.fillStyle = this._dimColor('#aa7733', ambient);
      ctx.fillRect(drX + 1, drY + 2, 1, 1);
    }

    // ── Rooftop telescope (level 6+, night) ──
    if (level >= 6 && nightFactor > 0.3) {
      const tlT = building.totalTime || 0;
      const tlX = Math.floor(x + tw / 4 - 2);
      const tlY = Math.floor(roofY - 1);
      // Tripod legs
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(tlX - 2, tlY, 1, 4);
      ctx.fillRect(tlX + 3, tlY, 1, 4);
      ctx.fillRect(tlX, tlY + 1, 1, 3);
      // Telescope tube — swivels slowly tracking sky
      const tlAngle = Math.sin(tlT * 0.2) * 0.4 - 0.6;
      const tlLen = 7;
      const tlDx = Math.cos(tlAngle) * tlLen;
      const tlDy = Math.sin(tlAngle) * tlLen;
      ctx.fillStyle = this._dimColor('#556677', ambient);
      ctx.fillRect(Math.floor(tlX), Math.floor(tlY - 2), 2, 1);
      ctx.fillRect(Math.floor(tlX + tlDx * 0.3), Math.floor(tlY - 2 + tlDy * 0.3), 2, 1);
      ctx.fillRect(Math.floor(tlX + tlDx * 0.6), Math.floor(tlY - 2 + tlDy * 0.6), 2, 1);
      ctx.fillRect(Math.floor(tlX + tlDx * 0.9), Math.floor(tlY - 2 + tlDy * 0.9), 1, 1);
      // Lens glint
      const tlGlint = Math.sin(tlT * 2) * 0.5 + 0.5;
      ctx.fillStyle = `rgba(180, 220, 255, ${nightFactor * tlGlint * 0.6})`;
      ctx.fillRect(Math.floor(tlX + tlDx * 0.9), Math.floor(tlY - 2 + tlDy * 0.9), 1, 1);
      // Eyepiece end
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(Math.floor(tlX - 1), Math.floor(tlY - 2), 1, 1);
    }

    // Rooftop patio umbrella (level 5+, daytime)
    if (level >= 5 && nightFactor < 0.3) {
      const umbX = Math.floor(x + 8);
      const umbY = Math.floor(roofY - 2);
      // Pole
      ctx.fillStyle = this._dimColor('#888888', ambient);
      ctx.fillRect(umbX, umbY, 1, 6);
      // Canopy — variant colors
      const umbColors = ['#cc3333', '#3366cc', '#cc8833'];
      ctx.fillStyle = this._dimColor(umbColors[v], ambient);
      ctx.beginPath();
      ctx.moveTo(umbX, umbY - 1);
      ctx.lineTo(umbX - 5, umbY + 2);
      ctx.lineTo(umbX + 5, umbY + 2);
      ctx.closePath();
      ctx.fill();
    }

    // Coffee cup steam near AC units (level 4+, daytime)
    if (level >= 4 && nightFactor < 0.3 && v !== 2) {
      const coffT = building.totalTime || 0;
      const cupX = Math.floor(x - 7);
      const cupY = Math.floor(roofY - 5);
      // Tiny coffee cup
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(cupX, cupY, 3, 2);
      ctx.fillStyle = this._dimColor('#663300', ambient);
      ctx.fillRect(cupX, cupY, 3, 1);
      // Steam wisps
      for (let si = 0; si < 2; si++) {
        const steamPhase = (coffT * 1.5 + si * 1.2) % 2;
        const steamAlpha = Math.max(0, 0.3 - steamPhase * 0.15);
        const steamX = cupX + 1 + Math.sin(coffT * 3 + si * 2) * 1.5;
        const steamY = cupY - 2 - steamPhase * 5;
        ctx.fillStyle = `rgba(220, 220, 240, ${steamAlpha})`;
        ctx.fillRect(Math.floor(steamX), Math.floor(steamY), 1, 1);
      }
    }

    // Elevator floor counter display near entrance (level 4+)
    if (level >= 4) {
      const efcT = building.totalTime || 0;
      const efcFloor = Math.floor(Math.abs(Math.sin(efcT * 0.5)) * Math.min(level, 12)) + 1;
      const efcX = Math.floor(x + tw / 2 - 1);
      const efcY = Math.floor(y + th - 8);
      // Display panel
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(efcX, efcY, 6, 4);
      // Floor number (simplified as green digit dots)
      ctx.fillStyle = nightFactor > 0.3 ? '#33ff66' : this._dimColor('#33cc55', ambient);
      ctx.font = '4px monospace';
      ctx.fillText(String(efcFloor), efcX + 1, efcY + 3);
    }

    // Lobby revolving door at ground level (level 3+)
    if (level >= 3) {
      const rdT = building.totalTime || 0;
      const rdX = Math.floor(x + 2);
      const rdY = Math.floor(y + th - 7);
      // Door frame
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(rdX - 1, rdY, 8, 7);
      // Glass interior
      ctx.fillStyle = nightFactor > 0.3 ? 'rgba(255,240,180,0.2)' : 'rgba(150,200,230,0.4)';
      ctx.fillRect(rdX, rdY + 1, 6, 5);
      // Spinning dividers — 2 blades
      const rdAngle = rdT * 2;
      const rdCX = rdX + 3;
      const rdCY = rdY + 3;
      ctx.strokeStyle = this._dimColor('#888', ambient);
      ctx.lineWidth = 0.8;
      for (let bi = 0; bi < 2; bi++) {
        const ba = rdAngle + bi * Math.PI;
        const bDx = Math.cos(ba) * 2.5;
        const bDy = Math.sin(ba) * 2;
        ctx.beginPath();
        ctx.moveTo(Math.floor(rdCX - bDx), Math.floor(rdCY - bDy));
        ctx.lineTo(Math.floor(rdCX + bDx), Math.floor(rdCY + bDy));
        ctx.stroke();
      }
    }

    // Sidewalk coffee cart near entrance (level 6+, daytime)
    if (level >= 6 && nightFactor < 0.3) {
      const ccX = Math.floor(x + tw / 2 + 4);
      const ccY = Math.floor(y + th - 3);
      // Cart body
      ctx.fillStyle = this._dimColor('#884422', ambient);
      ctx.fillRect(ccX, ccY, 6, 3);
      // Wheels
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(ccX, ccY + 3, 1, 1);
      ctx.fillRect(ccX + 5, ccY + 3, 1, 1);
      // Canopy (striped)
      ctx.fillStyle = this._dimColor('#cc4444', ambient);
      ctx.fillRect(ccX - 1, ccY - 2, 8, 1);
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(ccX, ccY - 2, 2, 1);
      ctx.fillRect(ccX + 4, ccY - 2, 2, 1);
      // Coffee pot on top
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(ccX + 2, ccY - 1, 2, 1);
      // Steam wisp
      const ccSteam = (building.totalTime || 0) * 1.5 % 2;
      const ccSteamAlpha = Math.max(0, 0.3 - ccSteam * 0.15);
      ctx.fillStyle = `rgba(220, 220, 230, ${ccSteamAlpha})`;
      ctx.fillRect(Math.floor(ccX + 2 + Math.sin((building.totalTime || 0) * 3) * 1), Math.floor(ccY - 3 - ccSteam * 3), 1, 1);
    }

    // Parking lot cars at ground level (level 3+)
    if (level >= 3) {
      const carColors = [['#cc3333', '#333399', '#339933'], ['#888888', '#cc8833', '#336699'], ['#993399', '#339966', '#cc6633']];
      const ccs = carColors[v];
      for (let ci = 0; ci < Math.min(3, level - 1); ci++) {
        const carX = Math.floor(x - tw / 2 - 4 - ci * 7);
        const carY = Math.floor(y + th - 2);
        ctx.fillStyle = this._dimColor(ccs[ci], ambient);
        ctx.fillRect(carX, carY, 5, 2);
        ctx.fillStyle = this._dimColor('#88bbcc', ambient);
        ctx.fillRect(carX + 1, carY - 1, 3, 1);
        ctx.fillStyle = this._dimColor('#222', ambient);
        ctx.fillRect(carX, carY + 2, 1, 1);
        ctx.fillRect(carX + 4, carY + 2, 1, 1);
      }
    }

    // Green dumpster near parking area (level 5+)
    if (level >= 5) {
      const dmpX = Math.floor(x - tw / 2 - 6 - Math.min(3, level - 1) * 7);
      const dmpY = Math.floor(y + th - 1);
      // Dumpster body
      ctx.fillStyle = this._dimColor('#336633', ambient);
      ctx.fillRect(dmpX, dmpY - 3, 5, 3);
      // Lid (slightly ajar)
      ctx.fillStyle = this._dimColor('#448844', ambient);
      ctx.fillRect(dmpX - 1, dmpY - 4, 6, 1);
      // Lid gap
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(dmpX + 1, dmpY - 4, 2, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(dmpX, dmpY, 1, 1);
      ctx.fillRect(dmpX + 4, dmpY, 1, 1);
    }

    // ── Fire hydrant at street level (level 2+) ──
    if (level >= 2) {
      const hyX = Math.floor(x + tw / 2 + 3);
      const hyY = Math.floor(y + th - 1);
      // Body
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(hyX, hyY - 4, 3, 4);
      // Cap
      ctx.fillStyle = this._dimColor('#dd3333', ambient);
      ctx.fillRect(hyX - 1, hyY - 5, 5, 1);
      // Side nozzles
      ctx.fillStyle = this._dimColor('#bb2222', ambient);
      ctx.fillRect(hyX - 1, hyY - 3, 1, 1);
      ctx.fillRect(hyX + 3, hyY - 3, 1, 1);
      // Base
      ctx.fillStyle = this._dimColor('#aa1111', ambient);
      ctx.fillRect(hyX - 1, hyY, 5, 1);
    }

    // ── Welcome mat at entrance (level 2+) ──
    if (level >= 2) {
      const wmX = Math.floor(x);
      const wmY = Math.floor(y + th);
      // Mat body
      ctx.fillStyle = this._dimColor('#443322', ambient);
      ctx.fillRect(wmX - 3, wmY, 6, 2);
      // Border trim
      ctx.fillStyle = this._dimColor('#332211', ambient);
      ctx.fillRect(wmX - 3, wmY, 6, 1);
      ctx.fillRect(wmX - 3, wmY + 1, 1, 1);
      ctx.fillRect(wmX + 2, wmY + 1, 1, 1);
    }

    // Security camera on wall (level 4+)
    if (level >= 4) {
      const camX = Math.floor(x + tw / 2 + 1);
      const camY = Math.floor(y + th - height + 8);
      // Wall bracket
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(camX, camY, 1, 3);
      // Camera body
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(camX + 1, camY + 1, 3, 2);
      // Lens
      ctx.fillStyle = this._dimColor('#111', ambient);
      ctx.fillRect(camX + 4, camY + 1, 1, 1);
      // Blinking red LED
      const camBlink = Math.floor((building.totalTime || 0) * 2) % 2 === 0;
      ctx.fillStyle = camBlink ? '#ff2222' : '#881111';
      ctx.fillRect(camX + 2, camY, 1, 1);
    }

    // ── Windowsill cactus on a ledge (level 3+) ──
    if (level >= 3) {
      const ccX = Math.floor(x - 4);
      const ccY = Math.floor(y + th - height * 0.4);
      // Terra cotta pot
      ctx.fillStyle = this._dimColor('#cc6633', ambient);
      ctx.fillRect(ccX, ccY + 1, 3, 2);
      ctx.fillRect(ccX - 1, ccY + 3, 5, 1);
      // Cactus body
      ctx.fillStyle = this._dimColor('#33aa44', ambient);
      ctx.fillRect(ccX + 1, ccY - 2, 1, 3);
      // Arms
      ctx.fillStyle = this._dimColor('#2d9940', ambient);
      ctx.fillRect(ccX, ccY - 1, 1, 1);
      ctx.fillRect(ccX, ccY - 2, 1, 1);
      ctx.fillRect(ccX + 2, ccY, 1, 1);
      ctx.fillRect(ccX + 2, ccY - 1, 1, 1);
    }

    // ── Motivational poster through window (level 4+, night) ──
    if (level >= 4 && nightFactor > 0.3) {
      const mpX = Math.floor(x + 6);
      const mpY = Math.floor(y + th - height * 0.6);
      // Frame
      ctx.fillStyle = this._dimColor('#664422', ambient);
      ctx.fillRect(mpX - 1, mpY - 1, 6, 5);
      // Poster background
      ctx.fillStyle = `rgba(200, 220, 255, ${nightFactor * 0.5})`;
      ctx.fillRect(mpX, mpY, 4, 3);
      // Colorful content (variant determines design)
      ctx.fillStyle = `rgba(${v === 0 ? '255, 100, 68' : v === 1 ? '68, 204, 255' : '255, 204, 34'}, ${nightFactor * 0.6})`;
      ctx.fillRect(mpX + 1, mpY + 1, 2, 1);
      // Text line dot
      ctx.fillStyle = `rgba(100, 100, 100, ${nightFactor * 0.4})`;
      ctx.fillRect(mpX + 1, mpY + 2, 2, 1);
    }

    // ── Desk lamp glow through window (level 5+, night) ──
    if (level >= 5 && nightFactor > 0.3) {
      const dlX = Math.floor(x + tw / 2 - 4);
      const dlY = Math.floor(y + th - height * 0.5);
      // Lamp arm
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(dlX + 2, dlY - 2, 1, 2);
      // Lamp shade
      ctx.fillStyle = this._dimColor('#445566', ambient);
      ctx.fillRect(dlX + 1, dlY - 3, 3, 1);
      // Light cone
      ctx.fillStyle = `rgba(255, 220, 120, ${nightFactor * 0.35})`;
      ctx.fillRect(dlX, dlY, 4, 2);
      // Warm bulb dot
      ctx.fillStyle = `rgba(255, 240, 150, ${nightFactor * 0.5})`;
      ctx.fillRect(dlX + 2, dlY - 2, 1, 1);
    }

    // ── Satellite dish on rooftop (level 6+) ──
    if (level >= 6) {
      const sdT = building.totalTime || 0;
      const sdX = Math.floor(x + tw / 2 - 8);
      const sdY = Math.floor(y - height);
      // Base mount
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(sdX + 2, sdY - 2, 2, 2);
      // Dish arm (slight rotation)
      const sdAngle = Math.sin(sdT * 0.3) * 0.4;
      const sdDx = Math.floor(Math.cos(sdAngle) * 4);
      const sdDy = Math.floor(Math.sin(sdAngle) * 2);
      // Dish bowl
      ctx.fillStyle = this._dimColor('#cccccc', ambient);
      ctx.fillRect(sdX + sdDx, sdY - 5 + sdDy, 5, 1);
      ctx.fillRect(sdX + 1 + sdDx, sdY - 4 + sdDy, 3, 1);
      // Arm connecting dish to base
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(sdX + 2, sdY - 3, 1, 1);
      // Receiver dot
      ctx.fillStyle = this._dimColor('#ff3333', ambient);
      ctx.fillRect(sdX + 2 + sdDx, sdY - 6 + sdDy, 1, 1);
    }

    // ── Paper airplane from window (level 5+, daytime) ──
    if (level >= 5 && nightFactor < 0.3) {
      const paT = building.totalTime || 0;
      const paCycle = (paT * 0.5) % 5;
      if (paCycle < 3) {
        const paProg = paCycle / 3;
        const paStartX = Math.floor(x + tw / 2);
        const paStartY = Math.floor(y + th - height * 0.6);
        const paX = Math.floor(paStartX + paProg * 18);
        const paY = Math.floor(paStartY + Math.sin(paProg * Math.PI * 2) * 6 - paProg * 8);
        // Paper airplane body
        ctx.fillStyle = this._dimColor('#eeeeee', ambient);
        ctx.fillRect(paX, paY, 3, 1);
        // Wing
        ctx.fillRect(paX + 1, paY - 1, 1, 1);
        // Tail
        ctx.fillStyle = this._dimColor('#cccccc', ambient);
        ctx.fillRect(paX, paY - 1, 1, 1);
      }
    }

    // ── Newspaper stand at street level (level 3+) ──
    if (level >= 3) {
      const nsX = Math.floor(x - tw / 2 - 6);
      const nsY = Math.floor(y + th - 1);
      // Wire rack frame
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(nsX, nsY - 4, 5, 1);
      ctx.fillRect(nsX, nsY - 4, 1, 4);
      ctx.fillRect(nsX + 4, nsY - 4, 1, 4);
      // Papers (colorful top edges)
      ctx.fillStyle = this._dimColor('#eeeecc', ambient);
      ctx.fillRect(nsX + 1, nsY - 3, 3, 3);
      ctx.fillStyle = this._dimColor('#cc3333', ambient);
      ctx.fillRect(nsX + 1, nsY - 3, 3, 1);
      ctx.fillStyle = this._dimColor('#3366cc', ambient);
      ctx.fillRect(nsX + 1, nsY - 2, 2, 1);
    }

    // ── Dedication plaque near entrance (level 4+) ──
    if (level >= 4) {
      const plqX = Math.floor(x - tw / 4 + 8);
      const plqY = Math.floor(y + th - 6);
      // Bronze plaque background
      ctx.fillStyle = this._dimColor('#aa8844', ambient);
      ctx.fillRect(plqX, plqY, 5, 3);
      // Border
      ctx.fillStyle = this._dimColor('#886633', ambient);
      ctx.fillRect(plqX - 1, plqY - 1, 7, 1);
      ctx.fillRect(plqX - 1, plqY + 3, 7, 1);
      ctx.fillRect(plqX - 1, plqY, 1, 3);
      ctx.fillRect(plqX + 5, plqY, 1, 3);
      // Text lines
      ctx.fillStyle = this._dimColor('#553311', ambient);
      ctx.fillRect(plqX + 1, plqY + 1, 3, 1);
    }

    // Window washer gondola sliding up and down right face (level 5+, daytime)
    if (level >= 5 && nightFactor < 0.3) {
      const wwT = building.totalTime || 0;
      const wwCycle = (wwT * 0.15) % 2; // 0-1 going down, 1-2 going up
      const wwProgress = wwCycle < 1 ? wwCycle : 2 - wwCycle;
      const wwY = Math.floor(y + th - height + 6 + wwProgress * (height - 16));
      const wwX = Math.floor(x + tw / 2 + 2);
      // Platform
      ctx.fillStyle = this._dimColor('#ddaa22', ambient);
      ctx.fillRect(wwX, wwY, 8, 2);
      // Cables
      ctx.strokeStyle = this._dimColor('#888', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(wwX + 1, wwY);
      ctx.lineTo(wwX + 1, Math.floor(roofY));
      ctx.moveTo(wwX + 7, wwY);
      ctx.lineTo(wwX + 7, Math.floor(roofY));
      ctx.stroke();
      // Worker (tiny pixel figure)
      ctx.fillStyle = this._dimColor('#2244aa', ambient);
      ctx.fillRect(wwX + 3, wwY - 4, 2, 4);
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(wwX + 3, wwY - 5, 2, 1);
      ctx.fillStyle = this._dimColor('#ffaa00', ambient);
      ctx.fillRect(wwX + 3, wwY - 6, 2, 1); // hard hat
    }

    // Dumpster behind building (level 3+)
    if (level >= 3) {
      const dmX = Math.floor(x - tw / 2 - 6);
      const dmY = Math.floor(y + th - 3);
      // Body (green metal)
      ctx.fillStyle = this._dimColor('#447744', ambient);
      ctx.fillRect(dmX, dmY, 6, 4);
      // Lid (slightly lighter)
      ctx.fillStyle = this._dimColor('#558855', ambient);
      ctx.fillRect(dmX - 1, dmY - 1, 8, 1);
      // Handle
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(dmX + 2, dmY - 2, 2, 1);
      // Side stripe
      ctx.fillStyle = this._dimColor('#336633', ambient);
      ctx.fillRect(dmX, dmY + 2, 6, 1);
    }
  }

  // ════════════════════════════════════════════════
  // 4. APARTMENT — balconies per floor, satellite dish, laundry
  // ════════════════════════════════════════════════
  _drawApartment(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const v = building.variant || 0; // — "Buttons" Boris

    // Main body
    this._drawIsoBox(ctx, x, y, tw, th, height, colors);

    // Fire escape stairs on left face (level 5+)
    if (level >= 5) {
      ctx.strokeStyle = this._dimColor('#777', ambient);
      ctx.lineWidth = 0.5;
      const feFloors = Math.max(2, Math.floor(height / 16));
      const feStep = height / feFloors;
      for (let fi = 0; fi < feFloors; fi++) {
        const feY = y + th - height + fi * feStep + feStep * 0.5;
        const feProg = (feY - (y + th - height)) / (height || 1);
        const feShift = feProg * (tw / 4);
        const feX = x - tw / 2 - feShift - 2;
        // Landing platform
        ctx.beginPath();
        ctx.moveTo(Math.floor(feX), Math.floor(feY));
        ctx.lineTo(Math.floor(feX - 4), Math.floor(feY));
        ctx.stroke();
        // Zigzag stairs to next floor (alternating direction)
        if (fi < feFloors - 1) {
          const nextY = feY + feStep * 0.5;
          const dir = fi % 2 === 0 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(Math.floor(feX - 2), Math.floor(feY));
          ctx.lineTo(Math.floor(feX - 2 + dir * 2), Math.floor(nextY));
          ctx.stroke();
        }
      }
    }

    // ── Floor lines + balconies — variant balcony colors — "Buttons" Boris ──
    const floors = Math.max(2, Math.floor(height / 16));
    const balconyRightColors = ['#ccbb88', '#bbccaa', '#ccaacc'];
    const balconyLeftColors = ['#bbaa77', '#aabb99', '#bb99bb'];
    for (let f = 0; f < floors; f++) {
      const floorY = y + th - height + f * (height / floors);
      const rowProgress = (floorY - (y + th - height)) / (height || 1);
      const isoShift = rowProgress * (tw / 4);

      // Floor divider line
      ctx.fillStyle = colors[1];
      ctx.fillRect(Math.floor(x), Math.floor(floorY), Math.floor(tw / 2 + isoShift), 1);
      ctx.fillRect(Math.floor(x - tw / 2 + isoShift), Math.floor(floorY), Math.floor(tw / 2), 1);

      // Balcony (right side) — jutting out
      const balconyOut = 4;
      ctx.fillStyle = this._dimColor(balconyRightColors[v], ambient);
      ctx.fillRect(Math.floor(x + tw / 2 + isoShift - 2), Math.floor(floorY + 2), balconyOut + 2, 2);
      ctx.fillStyle = this._dimColor('#999988', ambient);
      ctx.fillRect(Math.floor(x + tw / 2 + isoShift + balconyOut - 1), Math.floor(floorY - 4), 1, 6);

      // Balcony (left side)
      ctx.fillStyle = this._dimColor(balconyLeftColors[v], ambient);
      ctx.fillRect(Math.floor(x - tw / 2 - isoShift - balconyOut), Math.floor(floorY + 2), balconyOut + 2, 2);
      ctx.fillStyle = this._dimColor('#999988', ambient);
      ctx.fillRect(Math.floor(x - tw / 2 - isoShift - balconyOut), Math.floor(floorY - 4), 1, 6);

      // Balcony plant on variant 1 (every other floor) — "Buttons" Boris
      if (v === 1 && f % 2 === 0) {
        ctx.fillStyle = this._dimColor('#44aa44', ambient);
        ctx.fillRect(Math.floor(x + tw / 2 + isoShift + 1), Math.floor(floorY - 1), 2, 2);
      }
      // Balcony potted plants on all variants (level 4+, alternating floors)
      // Plants grow taller with building level
      if (level >= 4 && (f + v) % 2 === 1) {
        const potColors = ['#cc6633', '#884422', '#aa5533'];
        const plantColors = ['#33bb55', '#66cc33', '#22aa66'];
        const bpx = Math.floor(x + tw / 2 + isoShift);
        const bpy = Math.floor(floorY);
        ctx.fillStyle = this._dimColor(potColors[v], ambient);
        ctx.fillRect(bpx, bpy, 2, 2);
        const growH = Math.min(4, Math.floor(level / 3)); // 1-4 pixels tall
        ctx.fillStyle = this._dimColor(plantColors[(f + v) % 3], ambient);
        ctx.fillRect(bpx, bpy - growH, 2, growH);
        ctx.fillRect(bpx - 1, bpy - 1, 1, 1);
        ctx.fillRect(bpx + 2, bpy - 1, 1, 1);
        // Extra leaves at higher levels
        if (level >= 7) {
          ctx.fillRect(bpx - 1, bpy - growH + 1, 1, 1);
          ctx.fillRect(bpx + 2, bpy - growH + 1, 1, 1);
        }
      }

      // Hanging plant baskets on left balcony (level 4+, odd floors)
      if (level >= 4 && f % 2 === 0) {
        const hbx = Math.floor(x - tw / 2 - isoShift - 3);
        const hby = Math.floor(floorY);
        // Basket (woven look)
        ctx.fillStyle = this._dimColor('#996644', ambient);
        ctx.fillRect(hbx, hby, 2, 2);
        // Chain/hook
        ctx.fillStyle = this._dimColor('#888', ambient);
        ctx.fillRect(hbx, hby - 1, 1, 1);
        // Trailing vines hanging down
        const vineColors = ['#33aa44', '#44bb33', '#22aa55'];
        ctx.fillStyle = this._dimColor(vineColors[f % 3], ambient);
        ctx.fillRect(hbx - 1, hby + 1, 1, 2);
        ctx.fillRect(hbx + 2, hby + 1, 1, 3);
        ctx.fillRect(hbx, hby + 2, 1, 1);
      }

      // Balcony dog — small pup sitting on right balcony (level 5+, daytime, one floor only)
      if (level >= 5 && nightFactor < 0.3 && f === ((building.variant || 0) + 1) % floors) {
        const bdx = Math.floor(x + tw / 2 + isoShift + 2);
        const bdy = Math.floor(floorY - 1);
        const bdT = building.totalTime || 0;
        // Body (sitting posture)
        const dogColors = ['#cc8844', '#aa7733', '#bb9955'];
        ctx.fillStyle = this._dimColor(dogColors[v], ambient);
        ctx.fillRect(bdx, bdy - 2, 3, 3);
        // Head
        ctx.fillRect(bdx + 2, bdy - 4, 2, 2);
        // Ear
        ctx.fillStyle = this._dimColor('#996633', ambient);
        ctx.fillRect(bdx + 3, bdy - 5, 1, 1);
        // Eye
        ctx.fillStyle = this._dimColor('#222', ambient);
        ctx.fillRect(bdx + 3, bdy - 3, 1, 1);
        // Nose
        ctx.fillStyle = this._dimColor('#333', ambient);
        ctx.fillRect(bdx + 4, bdy - 3, 1, 1);
        // Tail wagging
        const tailWag = Math.sin(bdT * 4) * 1.5;
        ctx.fillStyle = this._dimColor(dogColors[v], ambient);
        ctx.fillRect(Math.floor(bdx - 1 + tailWag), bdy - 1, 1, 1);
      }

      // Windows per floor
      for (let w = 0; w < 2; w++) {
        const windowId = f * 7 + w * 13;
        const hash = (windowId * 31 + building.windowFlipGeneration * 17 + Math.floor(building.windowSeed)) % 5;
        const lit = hash !== 0;
        const oWinSeed = (windowId * 31 + Math.floor(building.windowSeed) * 13) % 100;
        const oThreshold = 0.2 + (oWinSeed / 100) * 0.35;
        const oNightLit = nightFactor > oThreshold;
        const rwx = x + 4 + w * 8 + isoShift;
        // Variant 2: wider windows — "Buttons" Boris
        const winW = v === 2 ? 6 : 4;
        const winH = v === 2 ? 4 : 5;
        // TV flicker: some lit windows flash blue/white at night
        const tvWin = lit && oNightLit && oWinSeed < 20; // ~20% of lit windows show TV
        let aptWinColor;
        if (tvWin) {
          const tvPhase = Math.sin((building.totalTime || 0) * 12 + oWinSeed) > 0;
          aptWinColor = tvPhase ? '#88bbff' : '#aaccff';
        } else {
          aptWinColor = lit && oNightLit ? '#ffee88' : (oNightLit ? '#1a2233' : '#8899aa');
        }
        ctx.fillStyle = aptWinColor;
        ctx.fillRect(Math.floor(rwx), Math.floor(floorY + 4), winW, winH);
        if (lit && oNightLit) {
          const glowColor = tvWin ? `rgba(100,150,255,${nightFactor * 0.25})` : `rgba(255,255,200,${nightFactor * 0.3})`;
          ctx.fillStyle = glowColor;
          ctx.fillRect(Math.floor(rwx) - 1, Math.floor(floorY + 3), winW + 2, winH + 2);
        }
        const lwx = x - 6 - w * 8 - isoShift;
        ctx.fillStyle = lit && oNightLit ? '#ffdd44' : (oNightLit ? '#1a2233' : '#667788');
        ctx.fillRect(Math.floor(lwx), Math.floor(floorY + 4), winW, winH);
      }
    }

    // Rooftop pigeon walking along edge (daytime)
    if (nightFactor < 0.3) {
      const pigT = building.totalTime || 0;
      const pigCycle = (pigT * 0.6 + building.windowSeed * 5) % 4;
      const pigDir = pigCycle < 2 ? 1 : -1;
      const pigProg = pigCycle < 2 ? pigCycle / 2 : (4 - pigCycle) / 2;
      const pigX = Math.floor(x - 8 + pigProg * 16 * pigDir);
      const pigY = Math.floor(y - height - 1);
      const pigBob = Math.abs(Math.sin(pigT * 6)) * 0.5;
      // Body
      ctx.fillStyle = this._dimColor('#777788', ambient);
      ctx.fillRect(pigX, Math.floor(pigY - pigBob), 2, 2);
      // Head
      ctx.fillStyle = this._dimColor('#888899', ambient);
      ctx.fillRect(pigX + (pigDir > 0 ? 2 : -1), Math.floor(pigY - 1 - pigBob), 1, 1);
      // Iridescent neck shimmer
      ctx.fillStyle = this._dimColor('#558866', ambient);
      ctx.fillRect(pigX + (pigDir > 0 ? 1 : 0), Math.floor(pigY - pigBob), 1, 1);
    }

    // ── Fire escape on left face (level 3+) ──
    if (level >= 3) {
      const feX = Math.floor(x - tw / 2 - 2);
      const feFloors = Math.min(4, floors);
      const feFH = height / floors;
      ctx.fillStyle = this._dimColor('#555', ambient);
      for (let fi = 0; fi < feFloors; fi++) {
        const feY = Math.floor(y + th - 4 - fi * feFH);
        // Platform
        ctx.fillRect(feX - 3, feY, 5, 1);
        // Railing
        ctx.fillRect(feX - 3, feY - 2, 1, 2);
        // Zigzag stair to next level
        if (fi < feFloors - 1) {
          ctx.fillRect(feX - 1, feY - Math.floor(feFH / 2), 1, 1);
          ctx.fillRect(feX - 2, feY - Math.floor(feFH / 2) - 1, 1, 1);
        }
      }
    }

    // ── Fire escape cat sitting at night (level 4+, night) ──
    if (level >= 4 && nightFactor > 0.3) {
      const fcX = Math.floor(x - tw / 2 - 4);
      const fcFloor = (building.variant || 0) % Math.min(3, floors);
      const fcFH = height / floors;
      const fcY = Math.floor(y + th - 4 - fcFloor * fcFH);
      // Cat body silhouette
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(fcX, fcY - 2, 2, 2);
      // Ears
      ctx.fillRect(fcX, fcY - 3, 1, 1);
      ctx.fillRect(fcX + 1, fcY - 3, 1, 1);
      // Tail
      ctx.fillRect(fcX + 2, fcY - 1, 1, 1);
      ctx.fillRect(fcX + 3, fcY - 2, 1, 1);
      // Glowing eyes
      ctx.fillStyle = `rgba(180, 255, 80, ${nightFactor * 0.8})`;
      ctx.fillRect(fcX, fcY - 2, 1, 1);
      ctx.fillRect(fcX + 1, fcY - 2, 1, 1);
    }

    // ── Satellite dish on roof (level 4+) — variant 2: flag instead — "Buttons" Boris ──
    if (level >= 4) {
      const roofY = y - height;
      if (v === 2) {
        ctx.fillStyle = this._dimColor('#cccccc', ambient);
        ctx.fillRect(Math.floor(x + 6), Math.floor(roofY - 8), 1, 8);
        ctx.fillStyle = this._dimColor('#cc4444', ambient);
        ctx.fillRect(Math.floor(x + 7), Math.floor(roofY - 8), 4, 3);
      } else {
        // Satellite dish with slow swivel
        const dishSwivel = Math.sin((building.totalTime || 0) * 0.3) * 2;
        ctx.fillStyle = this._dimColor('#aaaaaa', ambient);
        ctx.fillRect(Math.floor(x + 6), Math.floor(roofY - 5), 1, 5);
        ctx.fillRect(Math.floor(x + 4 + dishSwivel), Math.floor(roofY - 7), 5, 2);
        ctx.fillRect(Math.floor(x + 3 + dishSwivel), Math.floor(roofY - 6), 1, 1);
        // Red indicator LED — blinks every ~1.5 seconds
        const satLedOn = Math.floor((building.totalTime || 0) * 1.3) % 2 === 0;
        if (satLedOn) {
          ctx.fillStyle = '#ff2222';
          ctx.fillRect(Math.floor(x + 6 + dishSwivel), Math.floor(roofY - 7), 1, 1);
        }
      }
    }

    // ── Rooftop water tank (level 5+) ──
    if (level >= 5) {
      const wtX = Math.floor(x + tw / 4 + 4);
      const wtY = Math.floor(y - height);
      // Tank body (cylindrical)
      ctx.fillStyle = this._dimColor('#889999', ambient);
      ctx.fillRect(wtX, wtY - 5, 4, 5);
      // Tank lid
      ctx.fillStyle = this._dimColor('#99aaaa', ambient);
      ctx.fillRect(wtX - 1, wtY - 6, 6, 1);
      // Pipe coming down
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(wtX + 4, wtY - 3, 1, 3);
      // Water level indicator line
      ctx.fillStyle = this._dimColor('#6699cc', ambient);
      ctx.fillRect(wtX + 1, wtY - 2, 2, 1);
    }

    // ── TV antenna on roof (level 2+) ──
    if (level >= 2) {
      const antX = Math.floor(x + tw / 4 + 8);
      const antY = Math.floor(y - height);
      // Mast
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(antX, antY - 6, 1, 6);
      // Rabbit ears (V-shape)
      ctx.strokeStyle = this._dimColor('#777', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(antX, antY - 6);
      ctx.lineTo(antX - 3, antY - 10);
      ctx.moveTo(antX, antY - 6);
      ctx.lineTo(antX + 3, antY - 10);
      ctx.stroke();
      // Cross bar
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(antX - 2, antY - 4, 5, 1);
    }

    // ── Clothesline with fluttering laundry (level 3+, daytime) ──
    if (level >= 3 && nightFactor < 0.3) {
      const clT = building.totalTime || 0;
      const clX = Math.floor(x - tw / 4 - 2);
      const clY = Math.floor(y - height * 0.6);
      // Two poles
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(clX, clY, 1, 5);
      ctx.fillRect(clX + 14, clY, 1, 5);
      // Line
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(clX, clY, 15, 1);
      // Hanging clothes (3 items fluttering)
      const clothColors = ['#ee4444', '#4488ee', '#44cc44'];
      for (let ci = 0; ci < 3; ci++) {
        const cx = clX + 2 + ci * 4;
        const cFlutter = Math.sin(clT * 2.5 + ci * 1.8) * 1;
        ctx.fillStyle = this._dimColor(clothColors[ci], ambient);
        ctx.fillRect(Math.floor(cx + cFlutter * 0.3), clY + 1, 2, 3);
        ctx.fillRect(Math.floor(cx + cFlutter), clY + 2, 1, 2);
      }
    }

    // ── Rooftop garden (level 7+) ──
    if (level >= 7) {
      const gardenY = Math.floor(y - height);
      const gardenX = Math.floor(x - tw / 4);
      // Garden bed
      ctx.fillStyle = this._dimColor('#665533', ambient);
      ctx.fillRect(gardenX, gardenY - 2, Math.floor(tw / 2), 2);
      // Plants
      const gardenPlants = ['#33aa44', '#55cc33', '#228833', '#44bb55'];
      for (let gi = 0; gi < 4; gi++) {
        ctx.fillStyle = this._dimColor(gardenPlants[gi], ambient);
        ctx.fillRect(gardenX + 2 + gi * 4, gardenY - 4, 2, 2);
        ctx.fillRect(gardenX + 1 + gi * 4, gardenY - 3, 1, 1);
      }
    }

    // Rooftop BBQ grill (level 6+, daytime)
    if (level >= 6 && nightFactor < 0.3) {
      const bbqX = Math.floor(x + tw / 4 + 2);
      const bbqY = Math.floor(y - height - 1);
      const bbqT = building.totalTime || 0;
      // Grill body
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(bbqX, bbqY, 4, 3);
      // Lid (partially open)
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(bbqX - 1, bbqY - 1, 6, 1);
      // Grate lines
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(bbqX, bbqY, 4, 1);
      // Legs
      ctx.fillRect(bbqX, bbqY + 3, 1, 2);
      ctx.fillRect(bbqX + 3, bbqY + 3, 1, 2);
      // Smoke wisps
      for (let si = 0; si < 2; si++) {
        const sDrift = Math.sin(bbqT * 2 + si * 2.3) * 2;
        const sRise = ((bbqT * 6 + si * 5) % 10);
        const sAlpha = Math.max(0, 0.25 - sRise * 0.025);
        if (sAlpha > 0.02) {
          ctx.fillStyle = `rgba(180, 180, 180, ${sAlpha})`;
          ctx.fillRect(Math.floor(bbqX + 2 + sDrift), Math.floor(bbqY - 1 - sRise), 1, 1);
        }
      }
    }

    // Window cleaning rope with bucket on left face (level 7+, daytime)
    if (level >= 7 && nightFactor < 0.3) {
      const wcRopeT = building.totalTime || 0;
      const wcRopeY = Math.floor(y - height + 4);
      const wcRopeX = Math.floor(x - tw / 2 - 2);
      const bucketDrop = ((wcRopeT * 0.2) % 3) / 3;
      const bucketY = Math.floor(wcRopeY + bucketDrop * (height - 10));
      // Rope
      ctx.strokeStyle = this._dimColor('#998866', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(wcRopeX, wcRopeY);
      ctx.lineTo(wcRopeX, bucketY);
      ctx.stroke();
      // Bucket
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(wcRopeX - 1, bucketY, 3, 2);
      // Water shine in bucket
      ctx.fillStyle = 'rgba(120, 180, 240, 0.3)';
      ctx.fillRect(wcRopeX, bucketY, 1, 1);
    }

    // Rooftop beehive with orbiting bee (level 6+, daytime)
    if (level >= 6 && nightFactor < 0.3) {
      const bhX = Math.floor(x - tw / 4 - 4);
      const bhY = Math.floor(y - height - 2);
      // Hive box
      ctx.fillStyle = this._dimColor('#cc9933', ambient);
      ctx.fillRect(bhX, bhY, 4, 3);
      // Lid
      ctx.fillStyle = this._dimColor('#ddaa44', ambient);
      ctx.fillRect(bhX - 1, bhY - 1, 6, 1);
      // Orbiting bee
      const beeT = building.totalTime || 0;
      const beeAngle = beeT * 3;
      const beeX = bhX + 2 + Math.cos(beeAngle) * 5;
      const beeY = bhY + 1 + Math.sin(beeAngle) * 3;
      ctx.fillStyle = '#ffcc00';
      ctx.fillRect(Math.floor(beeX), Math.floor(beeY), 2, 1);
      ctx.fillStyle = '#333';
      ctx.fillRect(Math.floor(beeX + 1), Math.floor(beeY), 1, 1);
    }

    // ── Laundry lines (level 6+) — variant cloth colors — "Buttons" Boris ──
    if (level >= 6) {
      const laundryFloor = Math.floor(floors * 0.4);
      const lY = y + th - height + laundryFloor * (height / floors) + 1;
      ctx.strokeStyle = this._dimColor('#dddddd', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(Math.floor(x - tw / 2 - 2), Math.floor(lY));
      ctx.lineTo(Math.floor(x + tw / 2 + 2), Math.floor(lY));
      ctx.stroke();
      const clothSets = [
        ['#ff4444', '#4488ff', '#44ff44', '#ffff44'],
        ['#ff88cc', '#88ccff', '#ccff88', '#ffcc88'],
        ['#cc44ff', '#44ffcc', '#ffcc44', '#ff4488'],
      ];
      const clothColors = clothSets[v];
      const swayT = building.totalTime || 0;
      for (let c = 0; c < 4; c++) {
        const sway = Math.sin(swayT * 1.8 + c * 1.5) * 1.5;
        const cx = Math.floor(x - 10 + c * 7 + sway);
        ctx.fillStyle = this._dimColor(clothColors[c], ambient);
        ctx.fillRect(cx, Math.floor(lY + 1), 3, 4);
      }
      // Clothesline cat — tiny pixel cat at the end of the line
      const catX = Math.floor(x + tw / 2 + 1);
      const catY = Math.floor(lY - 1);
      ctx.fillStyle = this._dimColor('#443322', ambient);
      // Body
      ctx.fillRect(catX, catY, 3, 2);
      // Head
      ctx.fillRect(catX + 3, catY - 1, 2, 2);
      // Ears
      ctx.fillRect(catX + 3, catY - 2, 1, 1);
      ctx.fillRect(catX + 4, catY - 2, 1, 1);
      // Tail dangling with sway
      const catTailSway = Math.sin(swayT * 1.2) * 1.5;
      ctx.fillRect(Math.floor(catX - 1 + catTailSway), catY + 1, 1, 2);
      ctx.fillRect(Math.floor(catX - 1 + catTailSway * 1.2), catY + 3, 1, 1);
    }

    // AC unit blue glow at night — tiny lit display on external units
    if (nightFactor > 0.3 && level >= 3) {
      const acGlowCount = Math.min(3, Math.floor(floors / 2));
      for (let aci = 0; aci < acGlowCount; aci++) {
        const acFloor = aci * 2 + 1;
        if (acFloor >= floors) break;
        const acFloorY = y + th - height + acFloor * (height / floors);
        const acProg = (acFloorY - (y + th - height)) / (height || 1);
        const acShift = acProg * (tw / 4);
        const acX = Math.floor(x + tw / 2 + acShift + 2);
        const acY = Math.floor(acFloorY + 6);
        // AC unit box
        ctx.fillStyle = this._dimColor('#666', ambient);
        ctx.fillRect(acX, acY, 3, 2);
        // Blue LED display
        ctx.fillStyle = `rgba(100, 200, 255, ${nightFactor * 0.6})`;
        ctx.fillRect(acX + 1, acY, 1, 1);
      }
    }

    // ── TV glow from window at night (level 2+) ──
    if (nightFactor > 0.3 && level >= 2) {
      const tvFloor = Math.floor(floors * 0.3);
      const tvFloorY = y + th - height + tvFloor * (height / floors);
      const tvX = Math.floor(x - tw / 4);
      const tvY = Math.floor(tvFloorY + 2);
      // Flickering bluish TV light
      const tvT = building.totalTime || 0;
      const tvFlicker = 0.3 + Math.sin(tvT * 7) * 0.1 + Math.sin(tvT * 13) * 0.1;
      const tvR = Math.floor(80 + Math.sin(tvT * 4) * 30);
      const tvG = Math.floor(120 + Math.sin(tvT * 5.3) * 40);
      const tvB = Math.floor(200 + Math.sin(tvT * 3.7) * 30);
      ctx.fillStyle = `rgba(${tvR}, ${tvG}, ${tvB}, ${nightFactor * tvFlicker})`;
      ctx.fillRect(tvX, tvY, 3, 2);
      // Slight glow halo
      ctx.fillStyle = `rgba(${tvR}, ${tvG}, ${tvB}, ${nightFactor * tvFlicker * 0.15})`;
      ctx.fillRect(tvX - 1, tvY - 1, 5, 4);
    }

    // Rooftop yoga person (level 9+, daytime)
    if (level >= 9 && nightFactor < 0.3) {
      const yogaX = Math.floor(x + tw / 2 - 6);
      const yogaY = Math.floor(y - height - 1);
      // Body
      ctx.fillStyle = this._dimColor('#aa44aa', ambient);
      ctx.fillRect(yogaX, yogaY, 2, 3);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(yogaX, yogaY - 1, 2, 1);
      // Arms raised (mountain pose)
      ctx.fillStyle = this._dimColor('#aa44aa', ambient);
      ctx.fillRect(yogaX - 1, yogaY - 2, 1, 2);
      ctx.fillRect(yogaX + 2, yogaY - 2, 1, 2);
      // Yoga mat
      ctx.fillStyle = this._dimColor('#44aa88', ambient);
      ctx.fillRect(yogaX - 1, yogaY + 3, 4, 1);
    }

    // Kite flying above rooftop (level 6+, daytime)
    if (level >= 6 && nightFactor < 0.3) {
      const kiteT = building.totalTime || 0;
      const kiteRoofY = y - height;
      const kiteDrift = Math.sin(kiteT * 1.1) * 6;
      const kiteBob = Math.sin(kiteT * 2.3) * 3;
      const kiteX = Math.floor(x + kiteDrift);
      const kiteY = Math.floor(kiteRoofY - 18 + kiteBob);
      // Kite diamond
      const kiteColors = ['#ff4444', '#4488ff', '#ffcc22'];
      ctx.fillStyle = this._dimColor(kiteColors[v], ambient);
      ctx.beginPath();
      ctx.moveTo(kiteX, kiteY - 3);
      ctx.lineTo(kiteX + 2, kiteY);
      ctx.lineTo(kiteX, kiteY + 2);
      ctx.lineTo(kiteX - 2, kiteY);
      ctx.closePath();
      ctx.fill();
      // String
      ctx.strokeStyle = 'rgba(100, 100, 100, 0.3)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(kiteX, kiteY + 2);
      ctx.lineTo(Math.floor(x + 3), Math.floor(kiteRoofY - 2));
      ctx.stroke();
      // Tail
      ctx.strokeStyle = this._dimColor(kiteColors[(v + 1) % 3], ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(kiteX, kiteY + 2);
      ctx.lineTo(Math.floor(kiteX + Math.sin(kiteT * 3) * 2), kiteY + 6);
      ctx.lineTo(Math.floor(kiteX - Math.sin(kiteT * 3.5) * 2), kiteY + 9);
      ctx.stroke();
    }

    // Rooftop stargazer at night (level 8+)
    if (nightFactor > 0.4 && level >= 8) {
      const sgzX = Math.floor(x - tw / 2 + 4);
      const sgzY = Math.floor(y - height - 1);
      // Tiny person looking up
      ctx.fillStyle = this._dimColor('#335566', ambient);
      ctx.fillRect(sgzX, sgzY, 2, 3);
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(sgzX, sgzY - 1, 2, 1);
      // Telescope beside them
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(sgzX + 3, sgzY + 1, 1, 2); // tripod
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(sgzX + 2, sgzY - 1, 3, 1); // barrel angled up
    }

    // Bike rack at ground level (level 3+)
    if (level >= 3) {
      const brX = Math.floor(x - tw / 2 - 4);
      const brY = Math.floor(y + th + 1);
      // Rack bar
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(brX, brY - 2, 8, 1);
      // Bikes — 2 little bikes leaning on rack
      const bikeColors = ['#cc3333', '#3366cc'];
      for (let bi = 0; bi < 2; bi++) {
        const bkX = brX + bi * 4;
        // Frame
        ctx.fillStyle = this._dimColor(bikeColors[bi], ambient);
        ctx.fillRect(bkX, brY - 3, 3, 1);
        // Wheels
        ctx.fillStyle = this._dimColor('#333', ambient);
        ctx.fillRect(bkX, brY - 1, 1, 1);
        ctx.fillRect(bkX + 2, brY - 1, 1, 1);
        // Handlebar
        ctx.fillRect(bkX + 2, brY - 4, 1, 1);
      }
    }

    // Blinking red antenna light at night (aviation warning light)
    if (nightFactor > 0.3 && height > 30) {
      const antY = Math.floor(y - height - 4);
      const antX = Math.floor(x);
      // Thin antenna pole
      ctx.fillStyle = '#666';
      ctx.fillRect(antX, antY, 1, 4);
      // Blinking red light — slow 2s cycle
      const blinkOn = Math.sin((building.totalTime || 0) * Math.PI) > 0;
      if (blinkOn) {
        ctx.save();
        ctx.fillStyle = '#ff2222';
        ctx.shadowColor = '#ff0000';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(antX, antY, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Vending machine at ground level (level 4+)
    if (level >= 4) {
      const vmX = Math.floor(x + tw / 2 + 4);
      const vmY = Math.floor(y + th - 2);
      // Machine body
      ctx.fillStyle = this._dimColor('#334488', ambient);
      ctx.fillRect(vmX, vmY - 6, 4, 6);
      // Display window (lit)
      const vmGlow = nightFactor > 0.3 ? 0.8 : 0.5;
      ctx.fillStyle = `rgba(200, 230, 255, ${vmGlow})`;
      ctx.fillRect(vmX + 1, vmY - 5, 2, 3);
      // Product rows (tiny colored dots)
      const vmColors = ['#ff4444', '#44ff44', '#ffcc22'];
      for (let vi = 0; vi < 3; vi++) {
        ctx.fillStyle = vmColors[vi];
        ctx.fillRect(vmX + 1, vmY - 5 + vi, 1, 1);
      }
      // Coin slot
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(vmX + 3, vmY - 3, 1, 1);
    }

    // Mailbox cluster near entrance (level 3+)
    if (level >= 3) {
      const mbX = Math.floor(x + 2);
      const mbY = Math.floor(y + th);
      // Mailbox panel (row of small boxes)
      ctx.fillStyle = this._dimColor('#777788', ambient);
      ctx.fillRect(mbX, mbY - 4, 6, 4);
      // Individual box doors (3 rows x 2 cols)
      ctx.fillStyle = this._dimColor('#888899', ambient);
      for (let mr = 0; mr < 3; mr++) {
        for (let mc = 0; mc < 2; mc++) {
          ctx.fillRect(mbX + 1 + mc * 3, mbY - 3 + mr, 2, 1);
        }
      }
      // One box has mail sticking out (deterministic)
      const mailBox = ((building.windowSeed * 11) | 0) % 6;
      const mailR = Math.floor(mailBox / 2);
      const mailC = mailBox % 2;
      ctx.fillStyle = this._dimColor('#eeeecc', ambient);
      ctx.fillRect(mbX + 1 + mailC * 3, mbY - 3 + mailR, 1, 1);
    }

    // Community bulletin board near entrance (level 4+)
    if (level >= 4) {
      const bbX = Math.floor(x - tw / 2 - 3);
      const bbY = Math.floor(y + th - 8);
      // Cork board backing
      ctx.fillStyle = this._dimColor('#aa8855', ambient);
      ctx.fillRect(bbX, bbY, 5, 5);
      // Board frame
      ctx.fillStyle = this._dimColor('#664422', ambient);
      ctx.fillRect(bbX - 1, bbY - 1, 7, 1);
      ctx.fillRect(bbX - 1, bbY + 5, 7, 1);
      ctx.fillRect(bbX - 1, bbY, 1, 5);
      ctx.fillRect(bbX + 5, bbY, 1, 5);
      // Pinned notice papers (deterministic colors)
      const noteSeed = ((building.windowSeed * 7) | 0) % 5;
      const noteColors = ['#ff8888', '#88ff88', '#8888ff', '#ffff88', '#ff88ff'];
      ctx.fillStyle = this._dimColor(noteColors[noteSeed], ambient);
      ctx.fillRect(bbX + 1, bbY + 1, 2, 2);
      ctx.fillStyle = this._dimColor(noteColors[(noteSeed + 2) % 5], ambient);
      ctx.fillRect(bbX + 3, bbY + 1, 1, 2);
      ctx.fillStyle = this._dimColor(noteColors[(noteSeed + 4) % 5], ambient);
      ctx.fillRect(bbX + 1, bbY + 3, 3, 1);
      // Pin dots
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(bbX + 1, bbY + 1, 1, 1);
      ctx.fillRect(bbX + 3, bbY + 1, 1, 1);
    }

    // ── Bookshelf visible through window (level 5+) ──
    if (level >= 5) {
      const bkFloor = (building.variant || 0) % Math.max(1, Math.floor(height / 12));
      const bkFH = height / Math.max(1, Math.floor(height / 12));
      const bkY = Math.floor(y + th - 4 - bkFloor * bkFH);
      const bkX = Math.floor(x + tw / 2 + 3);
      // Shelf frame
      ctx.fillStyle = this._dimColor('#664422', ambient);
      ctx.fillRect(bkX, bkY - 4, 5, 4);
      // Shelves
      ctx.fillStyle = this._dimColor('#553311', ambient);
      ctx.fillRect(bkX, bkY - 2, 5, 1);
      // Book spines — colorful
      const bookColors = ['#cc3333', '#3366cc', '#33aa33', '#ccaa33', '#aa33cc'];
      const bkSeed = ((building.windowSeed * 13) | 0) % 5;
      for (let bi = 0; bi < 4; bi++) {
        ctx.fillStyle = this._dimColor(bookColors[(bkSeed + bi) % 5], ambient);
        ctx.fillRect(bkX + 1 + bi, bkY - 4, 1, 2);
      }
      // Bottom shelf books
      for (let bi = 0; bi < 3; bi++) {
        ctx.fillStyle = this._dimColor(bookColors[(bkSeed + bi + 2) % 5], ambient);
        ctx.fillRect(bkX + 1 + bi, bkY - 1, 1, 1);
      }
    }

    // ── Baby stroller parked near entrance (level 3+, daytime) ──
    if (level >= 3 && nightFactor < 0.3) {
      const stX = Math.floor(x + tw / 2 + 8);
      const stY = Math.floor(y + th);
      // Frame/handle
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(stX + 3, stY - 5, 1, 3);
      ctx.fillRect(stX + 3, stY - 5, 2, 1);
      // Basket body
      const strollerColors = ['#4488cc', '#cc4488', '#44cc88'];
      ctx.fillStyle = this._dimColor(strollerColors[v], ambient);
      ctx.fillRect(stX, stY - 3, 4, 2);
      // Hood/canopy
      ctx.fillStyle = this._dimColor(strollerColors[v], ambient);
      ctx.fillRect(stX, stY - 4, 3, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(stX, stY - 1, 1, 1);
      ctx.fillRect(stX + 3, stY - 1, 1, 1);
    }

    // ── Laundry basket near entrance (level 3+) ──
    if (level >= 3) {
      const lbX = Math.floor(x - tw / 2 - 6);
      const lbY = Math.floor(y + th);
      // Basket body (wicker)
      ctx.fillStyle = this._dimColor('#aa8855', ambient);
      ctx.fillRect(lbX, lbY - 3, 4, 3);
      // Basket rim
      ctx.fillStyle = this._dimColor('#997744', ambient);
      ctx.fillRect(lbX - 1, lbY - 4, 6, 1);
      // Laundry sticking out (colored)
      const laundryColors = ['#ff6666', '#6688ff', '#66cc66', '#ffcc66'];
      const lbSeed = ((building.windowSeed * 19) | 0) % 4;
      ctx.fillStyle = this._dimColor(laundryColors[lbSeed], ambient);
      ctx.fillRect(lbX, lbY - 5, 2, 1);
      ctx.fillStyle = this._dimColor(laundryColors[(lbSeed + 2) % 4], ambient);
      ctx.fillRect(lbX + 2, lbY - 5, 2, 1);
    }

    // ── Stepping stones near entrance (level 3+) ──
    if (level >= 3) {
      const ssX = Math.floor(x + tw / 2 + 2);
      const ssY = Math.floor(y + th + 2);
      // Three flat stones in path
      ctx.fillStyle = this._dimColor('#999988', ambient);
      ctx.fillRect(ssX, ssY, 2, 1);
      ctx.fillRect(ssX + 3, ssY + 2, 2, 1);
      ctx.fillRect(ssX + 1, ssY + 4, 2, 1);
      // Stone highlights
      ctx.fillStyle = this._dimColor('#bbbbaa', ambient);
      ctx.fillRect(ssX, ssY, 1, 1);
      ctx.fillRect(ssX + 3, ssY + 2, 1, 1);
      ctx.fillRect(ssX + 1, ssY + 4, 1, 1);
    }

    // ── Rooftop herb garden planters (level 5+, daytime) ──
    if (level >= 5 && nightFactor < 0.3) {
      const hgY = Math.floor(y - height + 2);
      const hgLeft = Math.floor(x - tw / 2 + 4);
      // Two planter boxes
      for (let pi = 0; pi < 2; pi++) {
        const pxOff = pi * 10;
        // Terracotta planter
        ctx.fillStyle = this._dimColor('#aa6633', ambient);
        ctx.fillRect(hgLeft + pxOff, hgY, 6, 3);
        // Dirt
        ctx.fillStyle = this._dimColor('#664422', ambient);
        ctx.fillRect(hgLeft + pxOff, hgY - 1, 6, 1);
        // Green herbs
        const herbColors = ['#33aa33', '#44bb44', '#22aa22'];
        ctx.fillStyle = this._dimColor(herbColors[pi + v], ambient);
        ctx.fillRect(hgLeft + pxOff + 1, hgY - 3, 1, 2);
        ctx.fillRect(hgLeft + pxOff + 3, hgY - 2, 1, 1);
        ctx.fillRect(hgLeft + pxOff + 4, hgY - 3, 1, 2);
        // Small leaf
        ctx.fillStyle = this._dimColor('#55cc55', ambient);
        ctx.fillRect(hgLeft + pxOff + 2, hgY - 2, 1, 1);
      }
    }
  }

  // ════════════════════════════════════════════════
  // 5. HOTEL — grand entrance, revolving door, rooftop pool, penthouse
  // ════════════════════════════════════════════════
  _drawHotel(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const v = building.variant || 0; // — "Buttons" Boris

    // Wider base for grand feel (+6px)
    this._drawIsoBox(ctx, x, y, tw + 6, th + 3, height, colors);

    // Standard windows
    this.drawWindows(x, y, tw, th, height, 'right', building);
    this.drawWindows(x, y, tw, th, height, 'left', building);

    // ── Grand entrance (right face bottom) ──
    const entY = y + th - 6;
    // Entrance canopy — variant colors — "Buttons" Boris
    const canopyColors = ['#aa55cc', '#cc8833', '#3377aa'];
    ctx.fillStyle = this._dimColor(canopyColors[v], ambient);
    ctx.fillRect(Math.floor(x + 2), Math.floor(entY - 14), 18, 3);
    // Pillars
    ctx.fillStyle = this._dimColor('#ddddcc', ambient);
    ctx.fillRect(Math.floor(x + 3), Math.floor(entY - 12), 2, 12);
    ctx.fillRect(Math.floor(x + 17), Math.floor(entY - 12), 2, 12);

    // Welcome mat at entrance
    ctx.fillStyle = this._dimColor('#882222', ambient);
    ctx.fillRect(Math.floor(x + 6), Math.floor(entY + 1), 10, 2);
    ctx.fillStyle = this._dimColor('#aa4444', ambient);
    ctx.fillRect(Math.floor(x + 7), Math.floor(entY + 1), 8, 1);

    // Doorman figure standing at entrance (daytime)
    if (nightFactor < 0.3) {
      const dmX = Math.floor(x + 18);
      const dmY = Math.floor(entY - 2);
      // Body (dark uniform)
      ctx.fillStyle = this._dimColor('#222244', ambient);
      ctx.fillRect(dmX, dmY, 2, 4);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(dmX, dmY - 1, 2, 1);
      // Top hat
      ctx.fillStyle = this._dimColor('#111122', ambient);
      ctx.fillRect(dmX - 1, dmY - 3, 4, 2);
      ctx.fillRect(dmX, dmY - 4, 2, 1);
      // Gold buttons
      ctx.fillStyle = this._dimColor('#ccaa33', ambient);
      ctx.fillRect(dmX, dmY + 1, 1, 1);
      ctx.fillRect(dmX, dmY + 3, 1, 1);
    }

    // Umbrella stand near entrance (level 3+, rain)
    if (level >= 3 && this.game.weather && this.game.weather.state === 'rain') {
      const usX = Math.floor(x + 1);
      const usY = Math.floor(entY - 2);
      // Stand bucket
      ctx.fillStyle = this._dimColor('#555544', ambient);
      ctx.fillRect(usX, usY, 3, 4);
      ctx.fillStyle = this._dimColor('#444433', ambient);
      ctx.fillRect(usX, usY, 3, 1);
      // Umbrella handles poking out
      const umbColors = ['#cc3333', '#3344cc', '#33aa33'];
      for (let ui = 0; ui < 3; ui++) {
        ctx.fillStyle = this._dimColor(umbColors[ui], ambient);
        ctx.fillRect(usX + ui, usY - 2 - ui, 1, 2);
        // Curved handle
        ctx.fillRect(usX + ui + 1, usY - 2 - ui, 1, 1);
      }
    }

    // ── Marquee sign above canopy (level 4+, night glow) ──
    if (level >= 4) {
      const mqX = Math.floor(x + 4);
      const mqY = Math.floor(entY - 17);
      // Sign backing
      ctx.fillStyle = this._dimColor('#332244', ambient);
      ctx.fillRect(mqX, mqY, 14, 3);
      // Lit letter dots — "HOTEL" as 5 spaced dots at night, dim during day
      const mqAlpha = nightFactor > 0.3 ? 0.6 + Math.sin((building.totalTime || 0) * 3) * 0.2 : 0.3;
      ctx.fillStyle = `rgba(255, 220, 100, ${mqAlpha})`;
      for (let li = 0; li < 5; li++) {
        ctx.fillRect(mqX + 1 + li * 3, mqY + 1, 2, 1);
      }
      // Warm glow halo at night
      if (nightFactor > 0.3) {
        ctx.fillStyle = `rgba(255, 200, 80, ${nightFactor * 0.1})`;
        ctx.fillRect(mqX - 1, mqY - 1, 16, 5);
      }
    }

    // ── Revolving door (circle with rotating blades) ──
    ctx.beginPath();
    ctx.arc(Math.floor(x + 11), Math.floor(entY - 3), 4, 0, Math.PI * 2);
    ctx.fillStyle = this._dimColor('#8866bb', ambient);
    ctx.fill();
    ctx.strokeStyle = this._dimColor('#dddddd', ambient);
    ctx.lineWidth = 1;
    ctx.stroke();
    const doorAngle = (building.totalTime || 0) * 2;
    for (let i = 0; i < 4; i++) {
      const a = doorAngle + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.floor(x + 11), Math.floor(entY - 3));
      ctx.lineTo(Math.floor(x + 11 + Math.cos(a) * 3), Math.floor(entY - 3 + Math.sin(a) * 3));
      ctx.strokeStyle = this._dimColor('#cccccc', ambient);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Lobby chandelier glow visible through revolving door at night
    if (nightFactor > 0.3) {
      const chanX = Math.floor(x + 11);
      const chanY = Math.floor(entY - 8);
      ctx.save();
      ctx.globalAlpha = nightFactor * 0.5;
      ctx.fillStyle = '#ffeeaa';
      ctx.fillRect(chanX - 1, chanY, 1, 1);
      ctx.fillRect(chanX + 1, chanY, 1, 1);
      ctx.fillRect(chanX, chanY - 1, 1, 1);
      ctx.shadowColor = '#ffcc44';
      ctx.shadowBlur = 4;
      ctx.fillRect(chanX, chanY, 1, 1);
      ctx.restore();
    }

    // ── Awning scallops — variant colors — "Buttons" Boris ──
    const scallColors = ['#9944bb', '#886622', '#225588'];
    ctx.fillStyle = this._dimColor(scallColors[v], ambient);
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(Math.floor(x + 3 + i * 6), Math.floor(entY - 15), 4, 1);
    }

    // ── Canopy edge lights at night (level 4+) ──
    if (level >= 4 && nightFactor > 0.3) {
      const clLeft = Math.floor(x + 2);
      const clRight = Math.floor(x + 22);
      const clLightY = Math.floor(entY - 13);
      const clBulbs = 6;
      for (let bi = 0; bi < clBulbs; bi++) {
        const bx = clLeft + Math.floor((clRight - clLeft) * bi / (clBulbs - 1));
        const bulbGlow = 0.5 + Math.sin((building.totalTime || 0) * 1.5 + bi * 0.8) * 0.2;
        ctx.fillStyle = `rgba(255, 220, 150, ${nightFactor * bulbGlow})`;
        ctx.fillRect(bx, clLightY, 1, 1);
      }
      // Warm glow strip
      ctx.fillStyle = `rgba(255, 200, 100, ${nightFactor * 0.08})`;
      ctx.fillRect(clLeft, clLightY - 1, clRight - clLeft, 3);
    }

    // ── Doorman pixel — "Pixel" Pete — variant hat color — "Buttons" Boris ──
    const dmanX = Math.floor(x + 4);
    const dmanY = Math.floor(entY - 2);
    ctx.fillStyle = this._dimColor('#222222', ambient); // body
    ctx.fillRect(dmanX, dmanY - 4, 2, 4);
    const hatColors = ['#cc2222', '#2244aa', '#228833'];
    ctx.fillStyle = this._dimColor(hatColors[v], ambient); // hat
    ctx.fillRect(dmanX - 1, dmanY - 5, 4, 1);
    ctx.fillStyle = this._dimColor('#ffcc88', ambient); // head
    ctx.fillRect(dmanX, dmanY - 6, 2, 2);

    // ── Valet car parked at entrance ──
    const valetCarColors = ['#cc3333', '#333333', '#2255aa'];
    ctx.fillStyle = this._dimColor(valetCarColors[v], ambient);
    const vcX = Math.floor(x + 20);
    const vcY = Math.floor(entY - 1);
    ctx.fillRect(vcX, vcY, 6, 3);
    ctx.fillStyle = this._dimColor('#88bbdd', ambient);
    ctx.fillRect(vcX + 1, vcY - 1, 4, 1); // windshield
    ctx.fillStyle = this._dimColor('#333', ambient);
    ctx.fillRect(vcX, vcY + 3, 2, 1); // wheel
    ctx.fillRect(vcX + 4, vcY + 3, 2, 1); // wheel

    // Valet parking attendant standing near car
    if (nightFactor < 0.4) {
      const vaT = building.totalTime || 0;
      const vaX = Math.floor(vcX - 3);
      const vaY = Math.floor(vcY - 1);
      // Body (dark vest)
      ctx.fillStyle = this._dimColor('#222222', ambient);
      ctx.fillRect(vaX, vaY - 3, 2, 3);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(vaX, vaY - 4, 2, 1);
      // Waving hand on cycle
      const vaWave = Math.sin(vaT * 3) > 0.5;
      if (vaWave) {
        ctx.fillRect(vaX + 2, vaY - 4, 1, 1);
      }
    }

    // Bellhop with luggage cart
    const bhX = Math.floor(x + 22);
    const bhY = Math.floor(entY - 2);
    // Body (uniform)
    ctx.fillStyle = this._dimColor('#880022', ambient);
    ctx.fillRect(bhX, bhY - 3, 2, 3);
    // Head
    ctx.fillStyle = this._dimColor('#ffcc88', ambient);
    ctx.fillRect(bhX, bhY - 4, 2, 1);
    // Bellhop cap
    ctx.fillStyle = this._dimColor('#880022', ambient);
    ctx.fillRect(bhX - 1, bhY - 5, 4, 1);
    // Luggage (small suitcase)
    ctx.fillStyle = this._dimColor('#664422', ambient);
    ctx.fillRect(bhX + 2, bhY - 2, 3, 2);
    ctx.fillStyle = this._dimColor('#886633', ambient);
    ctx.fillRect(bhX + 2, bhY - 3, 3, 1);

    // Neon "HOTEL" sign on facade at night
    if (nightFactor > 0.3) {
      const nSignY = Math.floor(y - height * 0.7);
      const nSignX = Math.floor(x - tw / 4);
      const neonFlicker = Math.sin((building.totalTime || 0) * 6) > -0.1 ? 1 : 0.3;
      const neonColors = ['#ff44ff', '#44ffff', '#ffaa44'];
      const nCol = neonColors[v];
      ctx.save();
      ctx.shadowColor = nCol;
      ctx.shadowBlur = 5 * neonFlicker;
      ctx.globalAlpha = nightFactor * neonFlicker;
      ctx.fillStyle = nCol;
      // "HOTEL" as 5 small pixel blocks
      for (let ci = 0; ci < 5; ci++) {
        ctx.fillRect(nSignX + ci * 3, nSignY, 2, 3);
      }
      ctx.restore();
    }

    // Vending machine near entrance (level 4+)
    if (level >= 4) {
      const vmX = Math.floor(x - tw / 2 - 4);
      const vmY = Math.floor(entY - 6);
      // Machine body
      ctx.fillStyle = this._dimColor('#334466', ambient);
      ctx.fillRect(vmX, vmY, 4, 6);
      // Display panel
      ctx.fillStyle = nightFactor > 0.3 ? '#aaddff' : this._dimColor('#88aacc', ambient);
      ctx.fillRect(vmX + 1, vmY + 1, 2, 3);
      // Night glow halo
      if (nightFactor > 0.3) {
        ctx.fillStyle = `rgba(150, 200, 255, ${nightFactor * 0.15})`;
        ctx.fillRect(vmX - 1, vmY - 1, 6, 8);
      }
      // Product dots
      ctx.fillStyle = '#cc3333';
      ctx.fillRect(vmX + 1, vmY + 1, 1, 1);
      ctx.fillStyle = '#33cc33';
      ctx.fillRect(vmX + 2, vmY + 1, 1, 1);
      ctx.fillStyle = '#3333cc';
      ctx.fillRect(vmX + 1, vmY + 2, 1, 1);
    }

    // ── Lobby piano visible through window at night (level 5+) ──
    if (level >= 5 && nightFactor > 0.3) {
      const piX = Math.floor(x - tw / 4 - 3);
      const piY = Math.floor(entY - 4);
      // Grand piano body (top-down silhouette)
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(piX, piY, 6, 3);
      ctx.fillRect(piX + 1, piY - 1, 4, 1);
      // Piano lid highlight
      ctx.fillStyle = `rgba(255, 220, 150, ${nightFactor * 0.15})`;
      ctx.fillRect(piX + 1, piY, 4, 1);
      // Pianist figure
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(piX + 6, piY, 2, 3);
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(piX + 6, piY - 1, 2, 1);
      // Floating music note (animated)
      const noteT = (building.totalTime || 0) % 3;
      if (noteT < 2) {
        const noteY = piY - 3 - noteT * 3;
        const noteAlpha = nightFactor * (1 - noteT / 2) * 0.5;
        ctx.fillStyle = `rgba(255, 220, 100, ${noteAlpha})`;
        ctx.fillRect(Math.floor(piX + 3 + Math.sin(noteT * 4) * 2), Math.floor(noteY), 1, 1);
      }
    }

    // ── Lobby aquarium visible through window (level 6+) ──
    if (level >= 6) {
      const aqX = Math.floor(x + tw / 4 + 2);
      const aqY = Math.floor(entY - 6);
      const aqT = building.totalTime || 0;
      // Tank frame
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(aqX - 1, aqY - 1, 8, 6);
      // Water
      ctx.fillStyle = this._dimColor('#225588', ambient);
      ctx.fillRect(aqX, aqY, 6, 4);
      // Swimming fish (two fish, oscillating positions)
      const f1x = Math.floor(aqX + 1 + Math.sin(aqT * 1.5) * 2);
      const f2x = Math.floor(aqX + 4 - Math.sin(aqT * 1.2 + 1) * 2);
      ctx.fillStyle = this._dimColor('#ff8844', ambient);
      ctx.fillRect(f1x, aqY + 1, 2, 1);
      ctx.fillStyle = this._dimColor('#44ccff', ambient);
      ctx.fillRect(f2x, aqY + 2, 2, 1);
      // Bubbles
      const bubY = Math.floor(aqY + 3 - (aqT * 2) % 4);
      if (bubY >= aqY) {
        ctx.fillStyle = `rgba(150, 220, 255, 0.4)`;
        ctx.fillRect(aqX + 2, bubY, 1, 1);
      }
    }

    // ── Lobby arcade machine visible through window (level 7+, night) ──
    if (level >= 7 && nightFactor > 0.3) {
      const amX = Math.floor(x + tw / 4 + 10);
      const amY = Math.floor(entY - 5);
      const amT = building.totalTime || 0;
      // Cabinet body
      ctx.fillStyle = this._dimColor('#222244', ambient);
      ctx.fillRect(amX, amY, 4, 5);
      // Screen (flashing colors)
      const screenHue = Math.floor(amT * 80) % 360;
      ctx.fillStyle = `hsla(${screenHue}, 80%, 50%, ${nightFactor * 0.7})`;
      ctx.fillRect(amX + 1, amY + 1, 2, 2);
      // Controls panel
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(amX + 1, amY + 3, 2, 1);
      // Joystick dot
      ctx.fillStyle = this._dimColor('#ff3333', ambient);
      ctx.fillRect(amX + 1, amY + 3, 1, 1);
      // Screen glow spill
      ctx.fillStyle = `hsla(${screenHue}, 80%, 50%, ${nightFactor * 0.1})`;
      ctx.fillRect(amX - 1, amY, 6, 4);
    }

    // ── Flag / banner on roof (level 6+) — "Pixel" Pete ──
    if (level >= 6) {
      const flagPoleX = Math.floor(x + tw / 2 - 2);
      const flagBaseY = Math.floor(y - height);
      ctx.fillStyle = this._dimColor('#cccccc', ambient);
      ctx.fillRect(flagPoleX, flagBaseY - 14, 1, 14);
      // Animated flag waving
      const wave = Math.sin((building.totalTime || 0) * 3) * 2;
      const flagColors = ['#cc0000', '#0044cc', '#008800', '#cc8800'];
      ctx.fillStyle = this._dimColor(flagColors[(level - 1) % flagColors.length], ambient);
      ctx.fillRect(flagPoleX + 1, Math.floor(flagBaseY - 14 + wave), 6, 4);
      ctx.fillRect(flagPoleX + 1, Math.floor(flagBaseY - 10 + wave * 0.5), 5, 3);
    }

    // ── Rooftop satellite dish (level 6+) — slow rotation ──
    if (level >= 6) {
      const hDishT = building.totalTime || 0;
      const hDishSwivel = Math.sin(hDishT * 0.25) * 3;
      const hdX = Math.floor(x - tw / 2 + 2);
      const hdY = Math.floor(y - height);
      // Mounting post
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(hdX + 2, hdY, 1, 3);
      // Dish
      ctx.fillStyle = this._dimColor('#aabbcc', ambient);
      ctx.fillRect(Math.floor(hdX + hDishSwivel), hdY - 2, 5, 2);
      // Receiver arm
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(Math.floor(hdX + 2 + hDishSwivel * 0.5), hdY - 3, 1, 1);
    }

    // ── Guest balcony with person (level 6+, daytime) ──
    if (level >= 6 && nightFactor < 0.3) {
      const gbFloor = Math.floor(height * 0.4);
      const gbY = Math.floor(y + th - gbFloor);
      const gbX = Math.floor(x + tw / 2 + 1);
      // Balcony platform
      ctx.fillStyle = this._dimColor('#bbbbaa', ambient);
      ctx.fillRect(gbX, gbY, 6, 2);
      // Railing posts
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(gbX, gbY - 3, 1, 3);
      ctx.fillRect(gbX + 5, gbY - 3, 1, 3);
      // Railing bar
      ctx.fillRect(gbX, gbY - 3, 6, 1);
      // Person leaning on railing
      ctx.fillStyle = this._dimColor('#cc5533', ambient);
      ctx.fillRect(gbX + 2, gbY - 5, 2, 3);
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(gbX + 2, gbY - 6, 2, 1);
    }

    // ── Rooftop bar (level 10+, night) ──
    if (level >= 10 && nightFactor > 0.3) {
      const rbX = Math.floor(x + 4);
      const rbRoofY = Math.floor(y - height);
      const rbT = building.totalTime || 0;
      // Bar counter
      ctx.fillStyle = this._dimColor('#553322', ambient);
      ctx.fillRect(rbX, rbRoofY - 3, 10, 2);
      // Bar top surface
      ctx.fillStyle = this._dimColor('#774433', ambient);
      ctx.fillRect(rbX, rbRoofY - 4, 10, 1);
      // Stools (3 small seats)
      ctx.fillStyle = this._dimColor('#666', ambient);
      for (let si = 0; si < 3; si++) {
        const sX = rbX + 1 + si * 3;
        ctx.fillRect(sX, rbRoofY - 1, 2, 1);
        ctx.fillRect(sX, rbRoofY, 1, 2);
      }
      // Bartender figure behind counter
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(rbX + 4, rbRoofY - 7, 2, 3);
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(rbX + 4, rbRoofY - 8, 2, 1);
      // Bottle rack behind bartender
      const bottleColors = ['#cc2222', '#22aa44', '#ddaa33'];
      for (let bi = 0; bi < 3; bi++) {
        ctx.fillStyle = this._dimColor(bottleColors[bi], ambient);
        ctx.fillRect(rbX + 1 + bi * 2, rbRoofY - 7, 1, 2);
      }
      // Warm glow from bar lights
      const barGlow = 0.15 + Math.sin(rbT * 1.5) * 0.05;
      ctx.fillStyle = `rgba(255, 200, 100, ${nightFactor * barGlow})`;
      ctx.fillRect(rbX - 1, rbRoofY - 9, 12, 7);
    }

    // ── Balcony string lights (level 6+, night) ──
    if (level >= 6 && nightFactor > 0.3) {
      const slT = building.totalTime || 0;
      const slY = Math.floor(y - height * 0.35);
      const slLeft = Math.floor(x - tw / 2 + 2);
      const slRight = Math.floor(x + tw / 2 - 2);
      // Wire
      ctx.strokeStyle = this._dimColor('#555', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(slLeft, slY);
      ctx.quadraticCurveTo((slLeft + slRight) / 2, slY + 3, slRight, slY);
      ctx.stroke();
      // Bulbs (6-8 warm dots along the wire)
      const bulbCount = 7;
      for (let bi = 0; bi < bulbCount; bi++) {
        const bFrac = (bi + 0.5) / bulbCount;
        const bx = slLeft + (slRight - slLeft) * bFrac;
        const bSag = Math.sin(bFrac * Math.PI) * 3;
        const by = slY + bSag;
        const bulbFlicker = 0.5 + Math.sin(slT * 2 + bi * 1.3) * 0.3;
        ctx.fillStyle = `rgba(255, 200, 100, ${nightFactor * bulbFlicker})`;
        ctx.fillRect(Math.floor(bx), Math.floor(by), 1, 1);
      }
      // Ambient warm glow
      ctx.fillStyle = `rgba(255, 200, 100, ${nightFactor * 0.06})`;
      ctx.fillRect(slLeft, slY - 1, slRight - slLeft, 5);
    }

    // ── Rooftop pool (level 8+) ──
    if (level >= 8) {
      const roofY = y - height;
      ctx.fillStyle = this._dimColor('#3399ff', ambient);
      ctx.fillRect(Math.floor(x - 10), Math.floor(roofY - 2), 14, 5);
      ctx.fillStyle = 'rgba(100,200,255,0.5)';
      ctx.fillRect(Math.floor(x - 9), Math.floor(roofY - 1), 12, 3);
      const shimmer = Math.sin(building.totalTime * 2) * 0.3 + 0.5;
      ctx.fillStyle = `rgba(200,240,255,${shimmer})`;
      ctx.fillRect(Math.floor(x - 7), Math.floor(roofY), 4, 1);
      // Pool ripple waves during daytime
      if (nightFactor < 0.3) {
        const poolT = building.totalTime || 0;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 0.5;
        for (let ri = 0; ri < 2; ri++) {
          const rippleX = Math.floor(x - 8 + ((poolT * 6 + ri * 7) % 10));
          ctx.beginPath();
          ctx.moveTo(rippleX, Math.floor(roofY));
          ctx.lineTo(rippleX + 3, Math.floor(roofY));
          ctx.stroke();
        }
      }
      // Diving board at pool edge + occasional splash
      const dbX = Math.floor(x - 10);
      const dbY = Math.floor(roofY - 1);
      ctx.fillStyle = this._dimColor('#ccccbb', ambient);
      ctx.fillRect(dbX - 4, dbY - 1, 4, 1); // board plank
      ctx.fillStyle = this._dimColor('#888877', ambient);
      ctx.fillRect(dbX - 1, dbY, 1, 2); // support post
      // Splash effect — cycles every 6 seconds, splash visible for 0.5s
      const splashT = (building.totalTime || 0) % 6;
      if (splashT > 4.5 && splashT < 5) {
        const splAlpha = 0.5 - (splashT - 4.5) * 0.8;
        ctx.fillStyle = `rgba(180, 220, 255, ${Math.max(0, splAlpha)})`;
        const splX = dbX - 2;
        const splY = dbY - 2;
        ctx.fillRect(splX - 1, splY, 1, 1);
        ctx.fillRect(splX + 1, splY, 1, 1);
        ctx.fillRect(splX, splY - 1, 1, 1);
      }

      // Pool floatie — tiny ring drifting across the pool (daytime)
      if (nightFactor < 0.3) {
        const flT = building.totalTime || 0;
        const flDrift = ((flT * 1.2) % 10) / 10; // 0-1 across pool
        const flX = Math.floor(x - 9 + flDrift * 10);
        const flY = Math.floor(roofY - 0.5 + Math.sin(flT * 1.8) * 0.5);
        // Ring (tiny donut shape)
        ctx.strokeStyle = '#ff6688';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(flX, flY, 2, 1, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Pool glow at night — underwater lights
      if (nightFactor > 0.3) {
        ctx.save();
        ctx.shadowColor = '#44aaff';
        ctx.shadowBlur = 10;
        ctx.globalAlpha = nightFactor * 0.5;
        ctx.fillStyle = '#66ccff';
        ctx.fillRect(Math.floor(x - 9), Math.floor(roofY - 1), 12, 3);
        ctx.restore();
      }
    }

    // ── Penthouse (level 10+) ──
    if (level >= 10) {
      const phH = 12;
      const phY = y - height - phH;
      ctx.fillStyle = this._dimColor('#ccaa77', ambient);
      ctx.fillRect(Math.floor(x - 8), Math.floor(phY), 16, phH);
      ctx.fillStyle = this._dimColor('#ddbb88', ambient);
      ctx.fillRect(Math.floor(x - 8), Math.floor(phY), 16, 2);
      ctx.fillStyle = nightFactor > 0.3 ? '#ffeeaa' : '#aabbcc';
      ctx.fillRect(Math.floor(x - 4), Math.floor(phY + 3), 8, 5);
      // Hot tub next to penthouse
      const htX = Math.floor(x + 10);
      const htY = Math.floor(phY + 4);
      // Tub basin
      ctx.fillStyle = this._dimColor('#3388aa', ambient);
      ctx.fillRect(htX, htY, 6, 4);
      ctx.fillStyle = 'rgba(100, 200, 240, 0.5)';
      ctx.fillRect(htX + 1, htY + 1, 4, 2);
      // Steam wisps
      const htT = building.totalTime || 0;
      for (let si = 0; si < 2; si++) {
        const stRise = ((htT * 1.2 + si * 1.5) % 2);
        const stAlpha = Math.max(0, 0.25 - stRise * 0.12);
        const stDrift = Math.sin(htT * 2 + si * 2.5) * 1.5;
        if (stAlpha > 0.02) {
          ctx.fillStyle = `rgba(220, 230, 240, ${stAlpha})`;
          ctx.fillRect(Math.floor(htX + 2 + stDrift), Math.floor(htY - stRise * 6), 1, 1);
        }
      }
      // Rising bubbles in hot tub water
      for (let bi = 0; bi < 3; bi++) {
        const bubPhase = ((htT * 1.5 + bi * 1.3) % 2);
        if (bubPhase < 1.2) {
          const bubX = htX + 1 + bi * 1.5;
          const bubY = htY + 2 - bubPhase * 3;
          const bubAlpha = Math.max(0, 0.4 - bubPhase * 0.3);
          ctx.fillStyle = `rgba(200, 240, 255, ${bubAlpha})`;
          ctx.fillRect(Math.floor(bubX), Math.floor(bubY), 1, 1);
        }
      }
      // Tiny person soaking in hot tub (daytime)
      if (nightFactor < 0.4) {
        ctx.fillStyle = this._dimColor('#ffcc88', ambient);
        ctx.fillRect(htX + 2, htY, 2, 1); // head poking above water
        ctx.fillStyle = this._dimColor('#2244aa', ambient);
        ctx.fillRect(htX + 1, htY, 1, 1); // arm on tub edge
      }
      // Rooftop garden flower pots
      const flowerX = Math.floor(x - 10);
      const flowerY = Math.floor(phY + phH - 2);
      const flColors = ['#ff4488', '#ffcc33', '#ff6644', '#aa44ff'];
      for (let fi = 0; fi < 3; fi++) {
        // Pot
        ctx.fillStyle = this._dimColor('#885533', ambient);
        ctx.fillRect(flowerX + fi * 4, flowerY, 2, 2);
        // Flower blossom
        ctx.fillStyle = flColors[(fi + v) % flColors.length];
        ctx.fillRect(flowerX + fi * 4, flowerY - 1, 2, 1);
        // Stem
        ctx.fillStyle = this._dimColor('#33aa44', ambient);
        ctx.fillRect(flowerX + fi * 4, flowerY - 1, 1, 1);
      }
    }

    // Rooftop wind chime hanging from overhang (level 6+)
    if (level >= 6) {
      const wcT = building.totalTime || 0;
      const wcX = Math.floor(x + tw / 2 - 2);
      const wcY = Math.floor(y - height + 3);
      // Hanger bar
      ctx.fillStyle = this._dimColor('#aa9966', ambient);
      ctx.fillRect(wcX, wcY, 5, 1);
      // 4 dangling chime tubes with wind sway
      const chimeColors = ['#cccccc', '#aaaaaa', '#bbbbbb', '#999999'];
      for (let ci = 0; ci < 4; ci++) {
        const chimeSway = Math.sin(wcT * 2.2 + ci * 1.4) * 1.2;
        const chimeLen = 3 + (ci % 2) * 2;
        ctx.fillStyle = this._dimColor(chimeColors[ci], ambient);
        ctx.fillRect(Math.floor(wcX + ci + chimeSway * 0.5), wcY + 1, 1, chimeLen);
      }
    }

    // Ornate street lamp near entrance (level 4+, night glow)
    if (level >= 4) {
      const slX = Math.floor(x + tw / 2 + 16);
      const slY = Math.floor(y + th);
      // Post (ornate dark iron)
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(slX, slY - 14, 1, 14);
      // Base
      ctx.fillRect(slX - 1, slY - 1, 3, 1);
      // Lamp arm
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(slX - 2, slY - 14, 5, 1);
      // Lamp housing
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(slX - 1, slY - 16, 3, 2);
      // Warm glow at night
      if (nightFactor > 0.3) {
        const glowAlpha = nightFactor * 0.4;
        ctx.fillStyle = `rgba(255, 220, 120, ${glowAlpha})`;
        ctx.fillRect(slX - 3, slY - 18, 7, 4);
        ctx.fillRect(slX - 1, slY - 15, 3, 1);
        // Light cone on ground
        ctx.fillStyle = `rgba(255, 220, 120, ${glowAlpha * 0.3})`;
        ctx.fillRect(slX - 4, slY - 1, 9, 2);
      }
    }

    // ── Taxi waiting at entrance (level 5+, daytime) ──
    if (level >= 5 && nightFactor < 0.3) {
      const txX = Math.floor(x + tw / 2 + 6);
      const txY = Math.floor(y + th + 2);
      // Car body — yellow
      ctx.fillStyle = this._dimColor('#eedd00', ambient);
      ctx.fillRect(txX, txY - 3, 8, 3);
      // Roof
      ctx.fillStyle = this._dimColor('#ddcc00', ambient);
      ctx.fillRect(txX + 1, txY - 5, 6, 2);
      // Windshield
      ctx.fillStyle = this._dimColor('#aaddff', ambient);
      ctx.fillRect(txX + 2, txY - 5, 2, 1);
      // Rear window
      ctx.fillStyle = this._dimColor('#aaddff', ambient);
      ctx.fillRect(txX + 5, txY - 5, 1, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(txX + 1, txY, 2, 1);
      ctx.fillRect(txX + 5, txY, 2, 1);
      // Taxi sign on roof
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(txX + 3, txY - 6, 2, 1);
      // Headlights
      ctx.fillStyle = this._dimColor('#ffffaa', ambient);
      ctx.fillRect(txX, txY - 2, 1, 1);
    }

    // ── Rooftop mini golf green (level 8+, daytime) ──
    if (level >= 8 && nightFactor < 0.3) {
      const mgX = Math.floor(x - tw / 2 - 4);
      const mgY = Math.floor(y - height + 3);
      // Putting green
      ctx.fillStyle = this._dimColor('#33aa44', ambient);
      ctx.fillRect(mgX, mgY, 8, 4);
      // Hole
      ctx.fillStyle = this._dimColor('#111', ambient);
      ctx.fillRect(mgX + 5, mgY + 2, 1, 1);
      // Flag pole
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(mgX + 5, mgY - 3, 1, 5);
      // Flag
      ctx.fillStyle = this._dimColor('#ff4444', ambient);
      ctx.fillRect(mgX + 6, mgY - 3, 2, 2);
      // Golf ball
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(mgX + 2, mgY + 2, 1, 1);
    }

    // ── Rooftop deck chair with towel (level 6+, daytime) ──
    if (level >= 6 && nightFactor < 0.3) {
      const dcX = Math.floor(x + tw / 2 - 6);
      const dcY = Math.floor(y - height + 6);
      const towelColors = ['#ff4466', '#44aaff', '#ffcc22'];
      const tc = towelColors[v % 3];
      // Chair frame
      ctx.fillStyle = this._dimColor('#cccccc', ambient);
      ctx.fillRect(dcX, dcY + 2, 8, 1);
      // Back rest (angled)
      ctx.fillRect(dcX, dcY, 1, 3);
      ctx.fillRect(dcX + 1, dcY - 1, 1, 2);
      // Legs
      ctx.fillStyle = this._dimColor('#aaaaaa', ambient);
      ctx.fillRect(dcX, dcY + 3, 1, 2);
      ctx.fillRect(dcX + 7, dcY + 3, 1, 2);
      // Towel draped over chair
      ctx.fillStyle = this._dimColor(tc, ambient);
      ctx.fillRect(dcX + 1, dcY + 1, 6, 2);
      // Towel stripe
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(dcX + 1, dcY + 2, 6, 1);
    }

    // ── Sundial on rooftop terrace (level 4+, daytime) ──
    if (level >= 4 && nightFactor < 0.3) {
      const sdlX = Math.floor(x - tw / 2 + 2);
      const sdlY = Math.floor(y - height + 4);
      // Stone base (circle approximation)
      ctx.fillStyle = this._dimColor('#ccccbb', ambient);
      ctx.fillRect(sdlX, sdlY, 5, 3);
      ctx.fillRect(sdlX + 1, sdlY - 1, 3, 1);
      ctx.fillRect(sdlX + 1, sdlY + 3, 3, 1);
      // Gnomon (vertical shadow caster)
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(sdlX + 2, sdlY, 1, 2);
      // Shadow line (rotates with time)
      const sdlT = building.totalTime || 0;
      const sdlAngle = (sdlT * 0.4) % (Math.PI * 2);
      const sdlDx = Math.floor(Math.cos(sdlAngle) * 2);
      const sdlDy = Math.floor(Math.sin(sdlAngle) * 1);
      ctx.fillStyle = this._dimColor('#888877', ambient);
      ctx.fillRect(sdlX + 2 + sdlDx, sdlY + 1 + sdlDy, 1, 1);
    }

    // ── Doorbell buzzer panel near entrance (level 3+) ──
    if (level >= 3) {
      const dbpX = Math.floor(x + tw / 2 + 1);
      const dbpY = Math.floor(y + th - 10);
      // Panel background
      ctx.fillStyle = this._dimColor('#ccbb99', ambient);
      ctx.fillRect(dbpX, dbpY, 3, 6);
      // Frame
      ctx.fillStyle = this._dimColor('#887755', ambient);
      ctx.fillRect(dbpX - 1, dbpY - 1, 5, 1);
      ctx.fillRect(dbpX - 1, dbpY + 6, 5, 1);
      // Buzzer buttons (3 rows)
      for (let bi = 0; bi < 3; bi++) {
        // Name plate
        ctx.fillStyle = this._dimColor('#eeeecc', ambient);
        ctx.fillRect(dbpX, dbpY + bi * 2, 2, 1);
        // Button
        ctx.fillStyle = this._dimColor('#888', ambient);
        ctx.fillRect(dbpX + 2, dbpY + bi * 2, 1, 1);
      }
    }

    // ── Spotlight beams sweeping from rooftop (level 8+, night) ──
    if (level >= 8 && nightFactor > 0.3) {
      const spT = building.totalTime || 0;
      const spRoofY = Math.floor(y - height);
      ctx.save();
      ctx.globalAlpha = nightFactor * 0.25;
      // Two beams crossing
      for (let bi = 0; bi < 2; bi++) {
        const beamAngle = spT * 0.8 + bi * Math.PI;
        const beamDx = Math.cos(beamAngle) * 20;
        const beamDy = -25 - Math.abs(Math.sin(beamAngle)) * 10;
        const bx = Math.floor(x + (bi === 0 ? -4 : 4));
        ctx.strokeStyle = '#ffffcc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, spRoofY);
        ctx.lineTo(Math.floor(bx + beamDx), Math.floor(spRoofY + beamDy));
        ctx.stroke();
        // Beam widening tip
        ctx.fillStyle = `rgba(255, 255, 200, ${nightFactor * 0.1})`;
        ctx.fillRect(Math.floor(bx + beamDx - 2), Math.floor(spRoofY + beamDy - 1), 5, 3);
      }
      ctx.restore();
    }
  }

  // ════════════════════════════════════════════════
  // 6. TOWER — tapered setbacks, clock face, spire
  // ════════════════════════════════════════════════
  _drawTower(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const v = building.variant || 0; // — "Buttons" Boris

    // 3 tapered sections
    const sections = 3;
    const sectionH = height / sections;

    for (let s = 0; s < sections; s++) {
      const inset = s * 0.12;
      const secTw = tw * (1 - inset * 2);
      const secTh = th * (1 - inset * 2);
      const secBot = y + th - s * sectionH;
      const secTop = secBot - sectionH;

      // Right face
      ctx.beginPath();
      ctx.moveTo(x + secTw / 2, secTop + secTh / 2);
      ctx.lineTo(x + secTw / 2, secBot);
      ctx.lineTo(x, secBot + secTh / 2);
      ctx.lineTo(x, secTop + secTh);
      ctx.closePath();
      ctx.fillStyle = colors[1];
      ctx.fill();

      // Left face
      ctx.beginPath();
      ctx.moveTo(x - secTw / 2, secTop + secTh / 2);
      ctx.lineTo(x - secTw / 2, secBot);
      ctx.lineTo(x, secBot + secTh / 2);
      ctx.lineTo(x, secTop + secTh);
      ctx.closePath();
      ctx.fillStyle = colors[2];
      ctx.fill();

      // Top face (ledge)
      ctx.beginPath();
      ctx.moveTo(x, secTop);
      ctx.lineTo(x + secTw / 2, secTop + secTh / 2);
      ctx.lineTo(x, secTop + secTh);
      ctx.lineTo(x - secTw / 2, secTop + secTh / 2);
      ctx.closePath();
      ctx.fillStyle = colors[0];
      ctx.fill();
      ctx.strokeStyle = this._dimColor('#bb6633', ambient);
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    // Windows
    this.drawWindows(x, y, tw * 0.7, th * 0.7, height, 'right', building);
    this.drawWindows(x, y, tw * 0.7, th * 0.7, height, 'left', building);

    // Revolving door at entrance (level 3+)
    if (level >= 3) {
      const rdX = Math.floor(x + 4);
      const rdY = Math.floor(y + th - 4);
      const rdT = building.totalTime || 0;
      // Door frame
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(rdX - 1, rdY - 8, 8, 1);
      ctx.fillRect(rdX - 1, rdY, 8, 1);
      ctx.fillRect(rdX - 1, rdY - 8, 1, 9);
      ctx.fillRect(rdX + 6, rdY - 8, 1, 9);
      // Glass panels (2 spinning wings)
      const rdAngle = rdT * 1.5;
      const wing1X = Math.cos(rdAngle) * 2.5;
      const wing2X = Math.cos(rdAngle + Math.PI) * 2.5;
      ctx.fillStyle = 'rgba(150, 210, 240, 0.4)';
      ctx.fillRect(Math.floor(rdX + 3 + wing1X - 1), rdY - 7, 2, 7);
      ctx.fillRect(Math.floor(rdX + 3 + wing2X - 1), rdY - 7, 2, 7);
      // Center axis
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(rdX + 2, rdY - 5, 2, 2);
    }

    // Window blinds — one window has blinds that slowly raise/lower with time of day
    if (level >= 3) {
      const blindT = building.totalTime || 0;
      // Blinds open during day (nightFactor low), close at night
      const blindOpen = Math.max(0, Math.min(1, 1 - nightFactor * 1.5));
      const blindX = Math.floor(x + 3);
      const blindY = Math.floor(y + th - height * 0.6);
      const blindH = Math.floor(5 * (1 - blindOpen)); // 0=fully open, 5=fully closed
      if (blindH > 0) {
        ctx.fillStyle = this._dimColor('#ddddcc', ambient);
        ctx.fillRect(blindX, blindY, 4, blindH);
        // Horizontal slat lines
        for (let bi = 0; bi < blindH; bi++) {
          ctx.fillStyle = this._dimColor('#ccccbb', ambient);
          ctx.fillRect(blindX, blindY + bi, 4, 0.5);
        }
      }
    }

    // Elevator indicator arrow on right face (level 5+)
    if (level >= 5) {
      const elvT = building.totalTime || 0;
      const elvCycle = (elvT * 0.4) % 2;
      const elvGoingUp = elvCycle < 1;
      const elvX = Math.floor(x + tw / 2 - 2);
      const elvY = Math.floor(y + th - height * 0.5 - 2);
      // Shaft line
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(elvX, Math.floor(y + th - height * 0.8), 1, Math.floor(height * 0.6));
      // Arrow indicator (up or down)
      ctx.fillStyle = elvGoingUp ? '#33ff66' : '#ff6633';
      if (elvGoingUp) {
        ctx.fillRect(elvX, elvY, 1, 3);
        ctx.fillRect(elvX - 1, elvY + 1, 3, 1);
      } else {
        ctx.fillRect(elvX, elvY, 1, 3);
        ctx.fillRect(elvX - 1, elvY + 1, 3, 1);
      }
    }

    // ── Wall trellis with climbing vines (level 6+) ──
    if (level >= 6) {
      const trX = Math.floor(x + tw / 2 - 2);
      const trBaseY = Math.floor(y + th - 4);
      const trH = Math.min(Math.floor(height * 0.4), 20);
      // Wooden lattice
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(trX, trBaseY - trH, 1, trH);
      ctx.fillRect(trX + 3, trBaseY - trH, 1, trH);
      // Cross slats
      for (let si = 0; si < 3; si++) {
        const slY = trBaseY - trH + si * Math.floor(trH / 3) + 2;
        ctx.fillRect(trX, slY, 4, 1);
      }
      // Green vine leaves climbing up
      const vineColors = ['#33aa44', '#44bb33', '#228833'];
      for (let vi = 0; vi < 4; vi++) {
        const vY = trBaseY - vi * Math.floor(trH / 4) - 2;
        const vX = trX + (vi % 2 === 0 ? 0 : 2);
        ctx.fillStyle = this._dimColor(vineColors[vi % vineColors.length], ambient);
        ctx.fillRect(vX, vY, 2, 2);
      }
    }

    // ── Stone gargoyle on building corner (level 7+) ──
    if (level >= 7) {
      const grgX = Math.floor(x - tw / 2 - 3);
      const grgY = Math.floor(y - height + 6);
      // Perch ledge
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(grgX, grgY + 4, 4, 2);
      // Body crouching
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(grgX, grgY + 1, 3, 3);
      // Head
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(grgX + 1, grgY, 2, 1);
      // Wings (tiny stubs)
      ctx.fillStyle = this._dimColor('#5a5a5a', ambient);
      ctx.fillRect(grgX - 1, grgY + 1, 1, 2);
      ctx.fillRect(grgX + 3, grgY + 1, 1, 2);
      // Glowing eyes at night
      if (nightFactor > 0.3) {
        const eyeGlow = 0.4 + Math.sin((building.totalTime || 0) * 2) * 0.2;
        ctx.fillStyle = `rgba(200, 50, 50, ${nightFactor * eyeGlow})`;
        ctx.fillRect(grgX + 1, grgY, 1, 1);
        ctx.fillRect(grgX + 2, grgY, 1, 1);
      }
    }

    // ── Rooftop greenhouse (level 8+) ──
    if (level >= 8) {
      const ghX = Math.floor(x + tw / 4 - 2);
      const ghY = Math.floor(y - height + 1);
      // Glass walls
      ctx.fillStyle = `rgba(180, 220, 200, ${0.35 + ambient * 0.15})`;
      ctx.fillRect(ghX, ghY - 5, 8, 5);
      // Frame struts
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(ghX, ghY - 5, 1, 5);
      ctx.fillRect(ghX + 7, ghY - 5, 1, 5);
      ctx.fillRect(ghX + 3, ghY - 5, 1, 5);
      // Peaked glass roof
      ctx.fillStyle = `rgba(200, 230, 220, ${0.3 + ambient * 0.1})`;
      ctx.beginPath();
      ctx.moveTo(ghX, ghY - 5);
      ctx.lineTo(ghX + 4, ghY - 8);
      ctx.lineTo(ghX + 8, ghY - 5);
      ctx.closePath();
      ctx.fill();
      // Plants visible inside
      ctx.fillStyle = this._dimColor('#33aa44', ambient);
      ctx.fillRect(ghX + 1, ghY - 3, 2, 2);
      ctx.fillRect(ghX + 5, ghY - 4, 2, 3);
      // Tiny red flower dot
      ctx.fillStyle = this._dimColor('#ff4466', ambient);
      ctx.fillRect(ghX + 2, ghY - 4, 1, 1);
    }

    // ── Observation deck bulge (level 8+) ──
    if (level >= 8) {
      const deckY = y - height + height * 0.15;
      ctx.fillStyle = this._dimColor('#dd8844', ambient);
      ctx.fillRect(Math.floor(x - tw / 2 - 2), Math.floor(deckY), tw + 4, 4);
      ctx.fillStyle = this._dimColor('#cc7733', ambient);
      ctx.fillRect(Math.floor(x - tw / 2 - 3), Math.floor(deckY + 1), tw + 6, 2);
      // Telescope on observation deck
      const telX = Math.floor(x + tw / 2 + 1);
      const telY = Math.floor(deckY - 2);
      // Tripod
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(telX, telY + 1, 1, 2);
      ctx.fillRect(telX - 1, telY + 3, 1, 1);
      ctx.fillRect(telX + 1, telY + 3, 1, 1);
      // Barrel
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(telX - 1, telY, 3, 1);
      ctx.fillStyle = this._dimColor('#8899aa', ambient);
      ctx.fillRect(telX + 2, telY, 2, 1);
      // Tourist figure on observation deck (daytime)
      if (nightFactor < 0.3) {
        const touristX = Math.floor(x - tw / 2 + 2);
        const touristY = Math.floor(deckY - 2);
        // Body
        ctx.fillStyle = this._dimColor('#dd6622', ambient);
        ctx.fillRect(touristX, touristY, 2, 3);
        // Head
        ctx.fillStyle = this._dimColor('#ffcc88', ambient);
        ctx.fillRect(touristX, touristY - 1, 2, 1);
        // Waving arm
        const waveT = building.totalTime || 0;
        const armUp = Math.sin(waveT * 4) > 0 ? -1 : 0;
        ctx.fillStyle = this._dimColor('#dd6622', ambient);
        ctx.fillRect(touristX + 2, touristY + armUp, 1, 1);
      }
    }

    // ── Clock face ──
    const clockY = y - height + height * 0.2;
    const clockR = 4 + Math.floor(level / 3);
    ctx.beginPath();
    ctx.arc(Math.floor(x - 2), Math.floor(clockY + 4), clockR, 0, Math.PI * 2);
    ctx.fillStyle = this._dimColor('#ffffee', ambient);
    ctx.fill();
    ctx.strokeStyle = this._dimColor('#664422', ambient);
    ctx.lineWidth = 1;
    ctx.stroke();
    // Hands — track actual game time of day
    const t = building.totalTime || 0;
    const gameTod = this.game.dayNightCycle ? this.game.dayNightCycle.getTimeOfDay() : 0;
    const hourA = gameTod * Math.PI * 2 - Math.PI / 2; // 12 o'clock at top
    const minA = (t * 0.8) % (Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(Math.floor(x - 2), Math.floor(clockY + 4));
    ctx.lineTo(Math.floor(x - 2 + Math.cos(hourA) * (clockR - 2)), Math.floor(clockY + 4 + Math.sin(hourA) * (clockR - 2)));
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(Math.floor(x - 2), Math.floor(clockY + 4));
    ctx.lineTo(Math.floor(x - 2 + Math.cos(minA) * (clockR - 1)), Math.floor(clockY + 4 + Math.sin(minA) * (clockR - 1)));
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Clock glow at night
    if (nightFactor > 0.3) {
      ctx.save();
      ctx.shadowColor = '#ffeeaa';
      ctx.shadowBlur = 8;
      ctx.globalAlpha = nightFactor * 0.5;
      ctx.fillStyle = '#ffeecc';
      ctx.beginPath();
      ctx.arc(Math.floor(x - 2), Math.floor(clockY + 4), clockR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Clock chime animation at noon/midnight — sound-wave arcs from clock face
    if (this.game.dayNightCycle) {
      const chimeT = this.game.dayNightCycle.getTimeOfDay();
      const nearNoon = Math.abs(chimeT - 0.5) < 0.015;
      const nearMidnight = chimeT < 0.015 || chimeT > 0.985;
      if (nearNoon || nearMidnight) {
        const chimePulse = (t * 4) % 2;
        if (chimePulse < 1.2) {
          const chimeAlpha = (1 - chimePulse / 1.2) * 0.4;
          ctx.strokeStyle = '#ffddaa';
          ctx.lineWidth = 0.5;
          for (let ci = 0; ci < 2; ci++) {
            const cr = clockR + 3 + chimePulse * 8 + ci * 5;
            ctx.globalAlpha = chimeAlpha * (1 - ci * 0.4);
            ctx.beginPath();
            ctx.arc(Math.floor(x - 2), Math.floor(clockY + 4), cr, -Math.PI * 0.6, -Math.PI * 0.1);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
    }

    // Clock pendulum — swings below clock face (level 5+)
    if (level >= 5) {
      const pendAngle = Math.sin(t * 2.5) * 0.4;
      const pendLen = clockR + 4;
      const pendCX = Math.floor(x - 2);
      const pendCY = Math.floor(clockY + 4 + clockR);
      const pendBobX = pendCX + Math.sin(pendAngle) * pendLen;
      const pendBobY = pendCY + Math.cos(pendAngle) * pendLen;
      // Rod
      ctx.strokeStyle = this._dimColor('#aa9966', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(pendCX, pendCY);
      ctx.lineTo(Math.floor(pendBobX), Math.floor(pendBobY));
      ctx.stroke();
      // Bob (golden disc)
      ctx.fillStyle = this._dimColor('#ccaa44', ambient);
      ctx.beginPath();
      ctx.arc(Math.floor(pendBobX), Math.floor(pendBobY), 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── Tower bell (level 5+) ──
    if (level >= 5) {
      const bellSwing = Math.sin(t * 1.8) * 0.3;
      const bellCX = Math.floor(x + 6);
      const bellCY = Math.floor(clockY + clockR + 6);
      // Bell frame (arch)
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(bellCX - 3, bellCY - 5, 1, 5);
      ctx.fillRect(bellCX + 3, bellCY - 5, 1, 5);
      ctx.fillRect(bellCX - 2, bellCY - 6, 6, 1);
      // Bell body (swinging)
      const bellDx = Math.sin(bellSwing) * 2;
      ctx.fillStyle = this._dimColor('#ccaa44', ambient);
      ctx.fillRect(Math.floor(bellCX - 1 + bellDx), bellCY - 3, 3, 3);
      ctx.fillRect(Math.floor(bellCX - 2 + bellDx), bellCY, 5, 1);
      // Clapper
      ctx.fillStyle = this._dimColor('#886622', ambient);
      ctx.fillRect(Math.floor(bellCX + bellDx), bellCY + 1, 1, 1);
    }

    // ── Stained glass window (level 6+) ──
    if (level >= 6) {
      const sgX = Math.floor(x + 6);
      const sgY = Math.floor(y - height * 0.5);
      // Window frame (dark)
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(sgX - 1, sgY - 1, 6, 7);
      // Colorful glass panes (4 quadrants)
      const sgColors = ['#cc2244', '#2244cc', '#44aa44', '#ddaa22'];
      ctx.fillStyle = this._dimColor(sgColors[0], ambient);
      ctx.fillRect(sgX, sgY, 2, 2);
      ctx.fillStyle = this._dimColor(sgColors[1], ambient);
      ctx.fillRect(sgX + 2, sgY, 2, 2);
      ctx.fillStyle = this._dimColor(sgColors[2], ambient);
      ctx.fillRect(sgX, sgY + 3, 2, 2);
      ctx.fillStyle = this._dimColor(sgColors[3], ambient);
      ctx.fillRect(sgX + 2, sgY + 3, 2, 2);
      // Center cross (lead came)
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(sgX, sgY + 2, 4, 1);
      ctx.fillRect(sgX + 2, sgY, 1, 5);
      // Glow from inside at night
      if (nightFactor > 0.3) {
        ctx.fillStyle = `rgba(255, 220, 150, ${nightFactor * 0.15})`;
        ctx.fillRect(sgX - 1, sgY - 1, 6, 7);
      }
    }

    // Cuckoo bird — pops out of clock at the start of each hour cycle
    if (level >= 6) {
      const cuckooT = t % 10; // pops out every 10 seconds
      if (cuckooT < 1.5) {
        const cuckooOut = cuckooT < 0.5 ? cuckooT * 2 : (cuckooT < 1 ? 1 : Math.max(0, 1 - (cuckooT - 1) * 2));
        const cuckooX = Math.floor(x - 2 + clockR + 1 + cuckooOut * 4);
        const cuckooY = Math.floor(clockY + 4);
        // Bird body
        ctx.fillStyle = this._dimColor('#aa6622', ambient);
        ctx.fillRect(cuckooX, cuckooY, 2, 1);
        // Beak
        ctx.fillStyle = this._dimColor('#ffaa33', ambient);
        ctx.fillRect(cuckooX + 2, cuckooY, 1, 1);
      }
    }

    // ── Elevator indicator — lit dot riding up/down the right face ──
    const elevT = building.totalTime || 0;
    const elevCycle = (Math.sin(elevT * 0.7) + 1) / 2; // 0 to 1 oscillation
    const elevTopY = y + th / 2 - height + 8;
    const elevBotY = y + th - 6;
    const elevY = Math.floor(elevTopY + (elevBotY - elevTopY) * elevCycle);
    const elevX = Math.floor(x + tw / 2 - 2);
    ctx.fillStyle = nightFactor > 0.3 ? '#ffee88' : '#ddd8bb';
    ctx.fillRect(elevX, elevY, 2, 3);
    if (nightFactor > 0.3) {
      ctx.save();
      ctx.shadowColor = '#ffee88';
      ctx.shadowBlur = 3;
      ctx.fillStyle = '#ffee88';
      ctx.fillRect(elevX, elevY, 2, 3);
      ctx.restore();
    }

    // ── Weather station anemometer (level 10+) ──
    if (level >= 10) {
      const wsX = Math.floor(x + tw / 2 - 4);
      const wsY = Math.floor(y - height - 2);
      // Pole
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(wsX, wsY, 1, 4);
      // Spinning cups
      const wsAngle = (building.totalTime || 0) * 4;
      for (let ci = 0; ci < 3; ci++) {
        const ca = wsAngle + ci * (Math.PI * 2 / 3);
        const cupX = wsX + Math.cos(ca) * 3;
        const cupY = wsY - 1 + Math.sin(ca) * 1;
        ctx.fillStyle = this._dimColor('#aaa', ambient);
        ctx.fillRect(Math.floor(cupX), Math.floor(cupY), 2, 1);
      }
    }

    // ── Weather balloon on tether (level 10+) ──
    if (level >= 10) {
      const wbT = building.totalTime || 0;
      const wbX = Math.floor(x - tw / 2 + 2);
      const wbBaseY = Math.floor(y - height - 2);
      const wbDrift = Math.sin(wbT * 0.8) * 3;
      const wbBob = Math.sin(wbT * 1.5) * 2;
      const wbBalloonY = wbBaseY - 18 + wbBob;
      // Tether string
      ctx.strokeStyle = this._dimColor('#999', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(wbX, wbBaseY);
      ctx.lineTo(Math.floor(wbX + wbDrift), Math.floor(wbBalloonY + 3));
      ctx.stroke();
      // Balloon body
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.beginPath();
      ctx.arc(Math.floor(wbX + wbDrift), Math.floor(wbBalloonY), 3, 0, Math.PI * 2);
      ctx.fill();
      // Instrument box underneath
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(Math.floor(wbX + wbDrift - 1), Math.floor(wbBalloonY + 2), 2, 2);
    }

    // ── Rooftop BBQ grill (level 6+, daytime) ──
    if (level >= 6 && nightFactor < 0.3) {
      const bbqX = Math.floor(x - tw / 2 + 3);
      const bbqY = Math.floor(y - height + 2);
      // Grill body
      ctx.fillStyle = this._dimColor('#333333', ambient);
      ctx.fillRect(bbqX, bbqY, 5, 3);
      // Grill grate lines
      ctx.fillStyle = this._dimColor('#555555', ambient);
      ctx.fillRect(bbqX, bbqY, 5, 1);
      // Legs
      ctx.fillRect(bbqX, bbqY + 3, 1, 2);
      ctx.fillRect(bbqX + 4, bbqY + 3, 1, 2);
      // Smoke wisps rising from grill
      const bbqT = building.totalTime || 0;
      ctx.fillStyle = 'rgba(180, 180, 180, 0.3)';
      for (let si = 0; si < 3; si++) {
        const sDrift = Math.sin(bbqT * 2.5 + si * 2.1) * 2;
        const sRise = ((bbqT * 8 + si * 7) % 15);
        const sAlpha = Math.max(0, 0.3 - sRise * 0.02);
        if (sAlpha > 0.02) {
          ctx.globalAlpha = sAlpha;
          ctx.fillRect(Math.floor(bbqX + 2 + sDrift), Math.floor(bbqY - sRise), 1, 1);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Fire hydrant at building base (level 2+)
    if (level >= 2) {
      const fhX = Math.floor(x + tw / 2 + 3);
      const fhY = Math.floor(y + th - 2);
      // Main body (red)
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(fhX, fhY - 4, 3, 4);
      // Cap
      ctx.fillStyle = this._dimColor('#dd3333', ambient);
      ctx.fillRect(fhX - 1, fhY - 5, 5, 1);
      // Side nozzles
      ctx.fillStyle = this._dimColor('#bb1111', ambient);
      ctx.fillRect(fhX - 1, fhY - 3, 1, 1);
      ctx.fillRect(fhX + 3, fhY - 3, 1, 1);
      // Base plate
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(fhX - 1, fhY, 5, 1);
    }

    // ── Skateboard ramp at ground level (level 6+, daytime) ──
    if (level >= 6 && nightFactor < 0.3) {
      const skX = Math.floor(x - tw / 2 - 8);
      const skY = Math.floor(y + th + 1);
      const skT = building.totalTime || 0;
      // Half-pipe ramp body
      ctx.fillStyle = this._dimColor('#888888', ambient);
      ctx.fillRect(skX, skY - 4, 8, 1);
      ctx.fillRect(skX, skY - 3, 1, 3);
      ctx.fillRect(skX + 7, skY - 3, 1, 3);
      // Ramp surface
      ctx.fillStyle = this._dimColor('#999999', ambient);
      ctx.fillRect(skX + 1, skY - 1, 6, 1);
      ctx.fillRect(skX + 1, skY - 2, 2, 1);
      ctx.fillRect(skX + 5, skY - 2, 2, 1);
      // Skater kid — oscillates back and forth
      const skPhase = Math.sin(skT * 2.5);
      const skKidX = Math.floor(skX + 4 + skPhase * 2.5);
      const skKidY = Math.floor(skY - 5 - Math.abs(skPhase) * 3);
      // Body
      ctx.fillStyle = this._dimColor('#4488cc', ambient);
      ctx.fillRect(skKidX, skKidY, 2, 2);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(skKidX, skKidY - 1, 2, 1);
      // Board
      ctx.fillStyle = this._dimColor('#cc6622', ambient);
      ctx.fillRect(skKidX - 1, skKidY + 2, 4, 1);
    }

    // ── Entry intercom panel on wall (level 4+) ──
    if (level >= 4) {
      const icX = Math.floor(x + tw / 2 + 1);
      const icY = Math.floor(y + th - 6);
      // Panel body
      ctx.fillStyle = this._dimColor('#555566', ambient);
      ctx.fillRect(icX, icY, 3, 5);
      // Speaker grille (top)
      ctx.fillStyle = this._dimColor('#333344', ambient);
      ctx.fillRect(icX + 1, icY + 1, 1, 1);
      // Button rows
      ctx.fillStyle = this._dimColor('#aaaa88', ambient);
      ctx.fillRect(icX + 1, icY + 3, 1, 1);
      ctx.fillStyle = this._dimColor('#88aa88', ambient);
      ctx.fillRect(icX + 1, icY + 4, 1, 1);
    }

    // ── Vending machine at street level (level 5+, night) ──
    if (level >= 5 && nightFactor > 0.3) {
      const vmX = Math.floor(x - tw / 2 - 5);
      const vmY = Math.floor(y + th);
      // Machine body
      ctx.fillStyle = this._dimColor('#334466', ambient);
      ctx.fillRect(vmX, vmY - 7, 5, 7);
      // Front panel (illuminated)
      ctx.fillStyle = `rgba(180, 220, 255, ${nightFactor * 0.4})`;
      ctx.fillRect(vmX + 1, vmY - 6, 3, 3);
      // Drink rows (colored buttons)
      ctx.fillStyle = this._dimColor('#ff3333', ambient);
      ctx.fillRect(vmX + 1, vmY - 6, 1, 1);
      ctx.fillStyle = this._dimColor('#33ff33', ambient);
      ctx.fillRect(vmX + 2, vmY - 6, 1, 1);
      ctx.fillStyle = this._dimColor('#ffaa00', ambient);
      ctx.fillRect(vmX + 3, vmY - 6, 1, 1);
      ctx.fillStyle = this._dimColor('#3366ff', ambient);
      ctx.fillRect(vmX + 1, vmY - 5, 1, 1);
      ctx.fillStyle = this._dimColor('#ff66cc', ambient);
      ctx.fillRect(vmX + 2, vmY - 5, 1, 1);
      // Coin slot
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(vmX + 3, vmY - 3, 1, 1);
      // Ground glow
      ctx.fillStyle = `rgba(180, 220, 255, ${nightFactor * 0.1})`;
      ctx.fillRect(vmX - 1, vmY, 7, 1);
    }

    // ── Rooftop basketball hoop (level 7+, daytime) ──
    if (level >= 7 && nightFactor < 0.3) {
      const bbX = Math.floor(x + tw / 2 - 2);
      const bbY = Math.floor(y - height + 4);
      const bbT = building.totalTime || 0;
      // Backboard
      ctx.fillStyle = this._dimColor('#eeeeee', ambient);
      ctx.fillRect(bbX, bbY, 5, 4);
      // Backboard border
      ctx.fillStyle = this._dimColor('#cc3333', ambient);
      ctx.fillRect(bbX + 1, bbY + 1, 3, 2);
      // Hoop
      ctx.fillStyle = this._dimColor('#ff6622', ambient);
      ctx.fillRect(bbX + 1, bbY + 4, 3, 1);
      // Pole
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(bbX + 2, bbY + 4, 1, 4);
      // Bouncing ball
      const ballBounce = Math.abs(Math.sin(bbT * 3)) * 4;
      const ballX = Math.floor(bbX + 1 + Math.sin(bbT * 1.2) * 3);
      const ballY = Math.floor(bbY + 8 - ballBounce);
      ctx.fillStyle = this._dimColor('#ff8833', ambient);
      ctx.fillRect(ballX, ballY, 2, 2);
    }

    // ── Observatory dome on rooftop (level 8+, night) ──
    if (level >= 8 && nightFactor > 0.3) {
      const odX = Math.floor(x - 8);
      const odY = Math.floor(y - height);
      // Dome base
      ctx.fillStyle = this._dimColor('#777788', ambient);
      ctx.fillRect(odX, odY - 2, 7, 2);
      // Dome curve (semicircle approximation)
      ctx.fillStyle = this._dimColor('#666677', ambient);
      ctx.fillRect(odX + 1, odY - 4, 5, 2);
      ctx.fillRect(odX + 2, odY - 5, 3, 1);
      // Slit opening
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(odX + 3, odY - 5, 1, 3);
      // Telescope tip poking through slit
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(odX + 3, odY - 6, 1, 1);
      // Interior warm glow through slit
      ctx.fillStyle = `rgba(255, 200, 100, ${nightFactor * 0.3})`;
      ctx.fillRect(odX + 3, odY - 4, 1, 2);
    }

    // ── Weather vane on rooftop (level 6+) ──
    if (level >= 6) {
      const wvT = building.totalTime || 0;
      const wvX = Math.floor(x + 6);
      const wvY = Math.floor(y - height);
      // Vertical pole
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(wvX, wvY - 8, 1, 8);
      // Spinning directional arrow
      const wvAngle = Math.sin(wvT * 0.7 + v) * 0.8;
      const wvDx = Math.floor(Math.cos(wvAngle) * 5);
      const wvDy = Math.floor(Math.sin(wvAngle) * 1);
      // Arrow shaft
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(wvX - wvDx, wvY - 7 + wvDy, wvDx * 2 + 1, 1);
      // Arrow head
      ctx.fillStyle = this._dimColor('#cc3333', ambient);
      ctx.fillRect(wvX + wvDx, wvY - 8 + wvDy, 1, 3);
      // Rooster silhouette at top
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(wvX - 1, wvY - 11, 3, 2);
      ctx.fillRect(wvX + 1, wvY - 12, 1, 1);
      // Comb
      ctx.fillStyle = this._dimColor('#cc2222', ambient);
      ctx.fillRect(wvX, wvY - 12, 1, 1);
    }

    // ── Paper lantern string along rooftop edge (level 5+, night) ──
    if (level >= 5 && nightFactor > 0.3) {
      const plnT = building.totalTime || 0;
      const plnY = Math.floor(y - height + 2);
      const plnLeft = Math.floor(x - tw / 2 + 2);
      const plnRight = Math.floor(x + tw / 2 - 2);
      const plnCount = 5;
      const lanternColors = ['#ff4422', '#ffaa22', '#ff6644', '#ffcc44', '#ff8833'];
      // Wire
      ctx.strokeStyle = this._dimColor('#555', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(plnLeft, plnY);
      ctx.lineTo(plnRight, plnY);
      ctx.stroke();
      // Lanterns
      for (let li = 0; li < plnCount; li++) {
        const lx = Math.floor(plnLeft + (plnRight - plnLeft) * ((li + 0.5) / plnCount));
        const sway = Math.sin(plnT * 1.5 + li * 1.3) * 1;
        const ly = Math.floor(plnY + 1 + Math.abs(sway));
        const lCol = lanternColors[(li + v) % lanternColors.length];
        // Lantern body
        ctx.fillStyle = lCol;
        ctx.globalAlpha = nightFactor * 0.7;
        ctx.fillRect(lx - 1, ly, 3, 3);
        // Warm glow
        ctx.fillStyle = `rgba(255, 200, 100, ${nightFactor * 0.25})`;
        ctx.fillRect(lx - 2, ly - 1, 5, 5);
      }
      ctx.globalAlpha = 1;
    }

    // ── Spire — variant spire colors — "Buttons" Boris ──
    const spireH = 12 + level * 3;
    const spireBase = y - height;
    const spireColors = ['#ccaa66', '#aacccc', '#cccc88'];
    ctx.fillStyle = this._dimColor(spireColors[v], ambient);
    for (let i = 0; i < spireH; i++) {
      const w = Math.max(1, Math.floor((1 - i / spireH) * 4));
      ctx.fillRect(Math.floor(x) - Math.floor(w / 2), Math.floor(spireBase - i), w, 1);
    }
    // Variant blink color — "Buttons" Boris
    const blink = Math.floor(Date.now() / 500) % 2 === 0;
    const blinkOnColors = ['#ff3300', '#3300ff', '#00ff33'];
    const blinkOffColors = ['#881100', '#110088', '#008811'];
    ctx.fillStyle = blink ? blinkOnColors[v] : blinkOffColors[v];
    ctx.fillRect(Math.floor(x) - 1, Math.floor(spireBase - spireH - 1), 3, 2);
  }

  // ════════════════════════════════════════════════
  // 7. SKYSCRAPER — art deco setbacks, glass panels, crown, helipad
  // ════════════════════════════════════════════════
  _drawSkyscraper(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const v = building.variant || 0; // — "Buttons" Boris

    // Art Deco setbacks
    const setbacks = Math.min(4, 1 + Math.floor(level / 5));
    const sectionH = height / setbacks;

    for (let s = 0; s < setbacks; s++) {
      const inset = s * 0.08;
      const secTw = tw * (1 - inset * 2);
      const secBotY = s * sectionH;
      const secTopY = (s + 1) * sectionH;

      // Right face
      ctx.beginPath();
      ctx.moveTo(x + secTw / 2, y + th / 2 - secTopY);
      ctx.lineTo(x + secTw / 2, y + th / 2 - secBotY);
      ctx.lineTo(x, y + th - secBotY);
      ctx.lineTo(x, y + th - secTopY);
      ctx.closePath();
      ctx.fillStyle = colors[1];
      ctx.fill();

      // Left face
      ctx.beginPath();
      ctx.moveTo(x - secTw / 2, y + th / 2 - secTopY);
      ctx.lineTo(x - secTw / 2, y + th / 2 - secBotY);
      ctx.lineTo(x, y + th - secBotY);
      ctx.lineTo(x, y + th - secTopY);
      ctx.closePath();
      ctx.fillStyle = colors[2];
      ctx.fill();

      // Top face (ledge)
      ctx.beginPath();
      ctx.moveTo(x, y - secTopY);
      ctx.lineTo(x + secTw / 2, y + th / 2 - secTopY);
      ctx.lineTo(x, y + th - secTopY);
      ctx.lineTo(x - secTw / 2, y + th / 2 - secTopY);
      ctx.closePath();
      ctx.fillStyle = colors[0];
      ctx.fill();

      // Glass panels per section
      const panelRows = Math.floor(sectionH / 8);
      for (let pr = 0; pr < panelRows; pr++) {
        const py = y + th - secBotY - (pr + 1) * 8;
        const shift = (pr / panelRows) * (secTw / 4);
        // Right panels
        for (let pc = 0; pc < 3; pc++) {
          const px = x + 3 + pc * (secTw / 8) + shift;
          ctx.fillStyle = `rgba(150,220,255,${nightFactor > 0.3 ? 0.9 : 0.5})`;
          ctx.fillRect(Math.floor(px), Math.floor(py), 4, 6);
          ctx.fillStyle = colors[1];
          ctx.fillRect(Math.floor(px), Math.floor(py), 4, 1);
        }
        // Left panels
        for (let pc = 0; pc < 3; pc++) {
          const px = x - 5 - pc * (secTw / 8) - shift;
          ctx.fillStyle = `rgba(130,200,240,${nightFactor > 0.3 ? 0.8 : 0.4})`;
          ctx.fillRect(Math.floor(px), Math.floor(py), 4, 6);
          ctx.fillStyle = colors[2];
          ctx.fillRect(Math.floor(px), Math.floor(py), 4, 1);
        }
      }
    }

    // Setback garden on lower tier ledge (level 8+, setbacks >= 2)
    if (setbacks >= 2 && level >= 8) {
      const sgLedgeY = Math.floor(y + th - sectionH);
      const sgInset = 0.08;
      const sgTw = tw * (1 - sgInset * 2);
      const sgX = Math.floor(x - sgTw / 4);
      // Soil bed on ledge
      ctx.fillStyle = this._dimColor('#554422', ambient);
      ctx.fillRect(sgX, sgLedgeY - 2, Math.floor(sgTw / 2), 2);
      // Mini shrubs
      const shrubColors = ['#33aa44', '#44bb33', '#228833'];
      for (let si = 0; si < 3; si++) {
        ctx.fillStyle = this._dimColor(shrubColors[si], ambient);
        ctx.fillRect(sgX + 2 + si * 4, sgLedgeY - 4, 3, 2);
      }
      // Tiny red flower dot
      ctx.fillStyle = this._dimColor('#ff4466', ambient);
      ctx.fillRect(sgX + 5, sgLedgeY - 5, 1, 1);
    }

    // ── Window washer platform on right face (level 10+, daytime) ──
    if (level >= 10 && nightFactor < 0.3) {
      const wwT = building.totalTime || 0;
      // Platform descends slowly over 20 seconds then resets to top
      const wwCycle = (wwT * 0.8) % 20;
      const wwProgress = Math.min(wwCycle / 15, 1); // 15s descent, 5s reset
      const wwTopY = Math.floor(y - height + 6);
      const wwBotY = Math.floor(y + th - 10);
      const wwPlatY = wwCycle < 15
        ? Math.floor(wwTopY + (wwBotY - wwTopY) * wwProgress)
        : wwTopY; // snap back to top during reset
      const wwPlatX = Math.floor(x + tw / 2 + 1);
      // Suspension cables
      ctx.strokeStyle = this._dimColor('#888', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(wwPlatX, wwTopY - 2);
      ctx.lineTo(wwPlatX, wwPlatY);
      ctx.moveTo(wwPlatX + 6, wwTopY - 2);
      ctx.lineTo(wwPlatX + 6, wwPlatY);
      ctx.stroke();
      // Platform body
      ctx.fillStyle = this._dimColor('#ff8800', ambient);
      ctx.fillRect(wwPlatX - 1, wwPlatY, 8, 2);
      // Safety railing
      ctx.fillStyle = this._dimColor('#cccc00', ambient);
      ctx.fillRect(wwPlatX - 1, wwPlatY - 2, 1, 2);
      ctx.fillRect(wwPlatX + 6, wwPlatY - 2, 1, 2);
      // Worker figure
      if (wwCycle < 15) {
        ctx.fillStyle = this._dimColor('#2244aa', ambient);
        ctx.fillRect(wwPlatX + 2, wwPlatY - 4, 2, 3);
        ctx.fillStyle = this._dimColor('#ffcc88', ambient);
        ctx.fillRect(wwPlatX + 2, wwPlatY - 5, 2, 1);
        // Hard hat
        ctx.fillStyle = this._dimColor('#ffff00', ambient);
        ctx.fillRect(wwPlatX + 1, wwPlatY - 6, 4, 1);
      }
    }

    // Revolving door at entrance — spinning segments
    const rdT = building.totalTime || 0;
    const rdX = Math.floor(x);
    const rdY = Math.floor(y + th - 4);
    // Door frame
    ctx.fillStyle = this._dimColor('#bbaa88', ambient);
    ctx.fillRect(rdX - 3, rdY - 6, 6, 6);
    // Glass interior
    ctx.fillStyle = nightFactor > 0.3 ? 'rgba(255,220,150,0.4)' : 'rgba(150,200,230,0.5)';
    ctx.fillRect(rdX - 2, rdY - 5, 4, 4);
    // Spinning dividers (2 blades rotating)
    const rdAngle = rdT * 2;
    const rdLen = 2;
    ctx.strokeStyle = this._dimColor('#999', ambient);
    ctx.lineWidth = 0.8;
    for (let bi = 0; bi < 2; bi++) {
      const bladeA = rdAngle + bi * Math.PI / 2;
      const bx = Math.cos(bladeA) * rdLen;
      const by = Math.sin(bladeA) * rdLen * 0.5;
      ctx.beginPath();
      ctx.moveTo(rdX - bx, Math.floor(rdY - 3 - by));
      ctx.lineTo(rdX + bx, Math.floor(rdY - 3 + by));
      ctx.stroke();
    }

    // ── Lobby fountain visible through entrance glass (level 5+) ──
    if (level >= 5) {
      const lfX = Math.floor(x - 6);
      const lfY = Math.floor(y + th - 2);
      const lfT = building.totalTime || 0;
      // Basin (stone)
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(lfX, lfY - 1, 5, 1);
      ctx.fillRect(lfX - 1, lfY, 7, 1);
      // Water in basin
      ctx.fillStyle = this._dimColor('#4499cc', ambient);
      ctx.fillRect(lfX, lfY - 1, 5, 1);
      // Center spout
      ctx.fillStyle = this._dimColor('#aaa', ambient);
      ctx.fillRect(lfX + 2, lfY - 3, 1, 2);
      // Water spray (animated droplets)
      const spray1 = Math.sin(lfT * 4) * 0.5;
      const spray2 = Math.cos(lfT * 4 + 1) * 0.5;
      ctx.fillStyle = 'rgba(100, 180, 255, 0.4)';
      ctx.fillRect(Math.floor(lfX + 1 + spray1), Math.floor(lfY - 4), 1, 1);
      ctx.fillRect(Math.floor(lfX + 3 + spray2), Math.floor(lfY - 4), 1, 1);
      ctx.fillRect(Math.floor(lfX + 2), Math.floor(lfY - 5), 1, 1);
    }

    // Lobby atrium glow at night — warm interior visible through ground floor glass
    if (nightFactor > 0.3) {
      ctx.save();
      const atrAlpha = nightFactor * 0.25;
      ctx.fillStyle = `rgba(255, 220, 150, ${atrAlpha})`;
      ctx.fillRect(Math.floor(x - tw / 2), Math.floor(y + th - 12), tw, 8);
      // Soft glow halo
      ctx.globalAlpha = nightFactor * 0.1;
      ctx.fillStyle = '#ffdd88';
      ctx.fillRect(Math.floor(x - tw / 2 - 2), Math.floor(y + th - 14), tw + 4, 12);
      ctx.restore();
      // Lobby chandelier sparkle
      const chanT = building.totalTime || 0;
      const chanX = Math.floor(x);
      const chanY = Math.floor(y + th - 10);
      // Chain
      ctx.fillStyle = `rgba(255, 220, 150, ${nightFactor * 0.4})`;
      ctx.fillRect(chanX, chanY - 2, 1, 2);
      // Crystal body
      ctx.fillStyle = `rgba(255, 240, 200, ${nightFactor * 0.6})`;
      ctx.fillRect(chanX - 2, chanY, 5, 2);
      // Sparkle dots
      const sparkOn = Math.sin(chanT * 5) > 0.3;
      if (sparkOn) {
        ctx.fillStyle = `rgba(255, 255, 255, ${nightFactor * 0.7})`;
        ctx.fillRect(chanX - 1, chanY - 1, 1, 1);
        ctx.fillRect(chanX + 2, chanY + 1, 1, 1);
      }
    }

    // Lobby trophy case visible through window (level 8+)
    if (level >= 8) {
      const tcX = Math.floor(x - 6);
      const tcY = Math.floor(y + th - 5);
      // Glass case
      ctx.fillStyle = this._dimColor('#aaccdd', ambient);
      ctx.fillRect(tcX, tcY - 4, 5, 4);
      // Case border
      ctx.fillStyle = this._dimColor('#886633', ambient);
      ctx.fillRect(tcX - 1, tcY - 5, 7, 1);
      ctx.fillRect(tcX - 1, tcY, 7, 1);
      // Gold trophy
      ctx.fillStyle = this._dimColor('#ffcc00', ambient);
      ctx.fillRect(tcX + 1, tcY - 3, 3, 1);
      ctx.fillRect(tcX + 2, tcY - 2, 1, 2);
      // Trophy cup top
      ctx.fillStyle = this._dimColor('#ffdd44', ambient);
      ctx.fillRect(tcX + 1, tcY - 4, 3, 1);
      // Illumination glow at night
      if (nightFactor > 0.3) {
        ctx.fillStyle = `rgba(255, 220, 100, ${nightFactor * 0.2})`;
        ctx.fillRect(tcX - 1, tcY - 5, 7, 6);
      }
    }

    // ── Rooftop hidden gnome (level 6+) ──
    if (level >= 6) {
      const rgX = Math.floor(x + tw / 2 - 8);
      const rgY = Math.floor(y - height - 1);
      // Body
      ctx.fillStyle = this._dimColor('#3344cc', ambient);
      ctx.fillRect(rgX, rgY, 2, 2);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(rgX, rgY - 1, 2, 1);
      // Pointy hat
      const gnHatColors = ['#dd2222', '#22aa22', '#2222dd'];
      ctx.fillStyle = this._dimColor(gnHatColors[v], ambient);
      ctx.fillRect(rgX, rgY - 3, 2, 2);
      ctx.fillRect(rgX, rgY - 4, 1, 1);
      // White beard
      ctx.fillStyle = this._dimColor('#eeeeee', ambient);
      ctx.fillRect(rgX, rgY, 1, 1);
    }

    // ── Pool table through lounge window (level 10+, night) ──
    if (level >= 10 && nightFactor > 0.3) {
      const ptX = Math.floor(x - tw / 2 + 4);
      const ptY = Math.floor(y + th - height * 0.3);
      // Window glow
      ctx.fillStyle = `rgba(200, 180, 100, ${nightFactor * 0.15})`;
      ctx.fillRect(ptX - 1, ptY - 1, 8, 5);
      // Table felt (green)
      ctx.fillStyle = `rgba(0, 120, 60, ${nightFactor * 0.5})`;
      ctx.fillRect(ptX, ptY, 6, 3);
      // Table border
      ctx.fillStyle = `rgba(100, 60, 20, ${nightFactor * 0.4})`;
      ctx.fillRect(ptX - 1, ptY - 1, 8, 1);
      ctx.fillRect(ptX - 1, ptY + 3, 8, 1);
      // Billiard balls (3 dots)
      ctx.fillStyle = `rgba(255, 255, 255, ${nightFactor * 0.6})`;
      ctx.fillRect(ptX + 2, ptY + 1, 1, 1);
      ctx.fillStyle = `rgba(255, 50, 50, ${nightFactor * 0.6})`;
      ctx.fillRect(ptX + 4, ptY + 1, 1, 1);
      ctx.fillStyle = `rgba(50, 50, 255, ${nightFactor * 0.5})`;
      ctx.fillRect(ptX + 3, ptY + 2, 1, 1);
    }

    // ── Pendulum clock in lobby (level 8+) ──
    if (level >= 8) {
      const pcT = building.totalTime || 0;
      const pcX = Math.floor(x + tw / 2 - 5);
      const pcY = Math.floor(y + th - 10);
      // Clock body (tall case)
      ctx.fillStyle = this._dimColor('#553322', ambient);
      ctx.fillRect(pcX, pcY - 6, 4, 8);
      // Clock face
      ctx.fillStyle = this._dimColor('#ffffee', ambient);
      ctx.fillRect(pcX + 1, pcY - 5, 2, 2);
      // Clock hands (tiny dot at center)
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(pcX + 1, pcY - 4, 1, 1);
      // Pendulum swing
      const pendAngle = Math.sin(pcT * 3) * 2;
      const pendX = Math.floor(pcX + 2 + pendAngle);
      ctx.fillStyle = this._dimColor('#ccaa44', ambient);
      ctx.fillRect(pendX, pcY - 1, 1, 2);
      // Pendulum bob
      ctx.fillStyle = this._dimColor('#ddbb55', ambient);
      ctx.fillRect(pendX - 1, pcY + 1, 2, 1);
    }

    // ── Lobby coat rack (level 6+) ──
    if (level >= 6) {
      const crX = Math.floor(x - tw / 2 + 3);
      const crY = Math.floor(y + th - 6);
      // Pole
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(crX + 2, crY - 4, 1, 6);
      // Base
      ctx.fillRect(crX, crY + 2, 5, 1);
      // Top knob
      ctx.fillStyle = this._dimColor('#aa8855', ambient);
      ctx.fillRect(crX + 1, crY - 5, 3, 1);
      // Hooks and coats
      const coatColors = ['#334466', '#663333', '#336644'];
      ctx.fillStyle = this._dimColor(coatColors[v % 3], ambient);
      ctx.fillRect(crX, crY - 3, 2, 3);
      ctx.fillStyle = this._dimColor(coatColors[(v + 1) % 3], ambient);
      ctx.fillRect(crX + 3, crY - 3, 2, 3);
      // Umbrella leaning
      ctx.fillStyle = this._dimColor('#2255aa', ambient);
      ctx.fillRect(crX + 4, crY - 1, 1, 3);
      // Umbrella handle
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(crX + 4, crY + 2, 1, 1);
    }

    // Elevator floor indicator on exterior wall (level 6+)
    if (level >= 6) {
      const elT = building.totalTime || 0;
      const elX = Math.floor(x + tw / 2 - 2);
      const elFloors = Math.max(3, Math.floor(height / 12));
      const elCurrent = Math.floor(((Math.sin(elT * 0.5) + 1) / 2) * elFloors);
      const elY = Math.floor(y + th - height + 4);
      // Indicator housing
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(elX, elY, 4, 5);
      // Floor number display (green LED)
      const elDigit = String(elCurrent + 1);
      ctx.fillStyle = nightFactor > 0.3 ? '#44ff44' : this._dimColor('#33aa33', ambient);
      ctx.fillRect(elX + 1, elY + 1, 2, 3);
      // Arrow (up or down based on sin derivative)
      const goingUp = Math.cos(elT * 0.5) > 0;
      ctx.fillStyle = nightFactor > 0.3 ? '#44ff44' : this._dimColor('#33aa33', ambient);
      if (goingUp) {
        ctx.fillRect(elX + 1, elY - 1, 1, 1);
      } else {
        ctx.fillRect(elX + 1, elY + 5, 1, 1);
      }
    }

    // ── Crown / pinnacle — variant crown colors — "Buttons" Boris ──
    const crownH = 8 + level;
    const crownBase = y - height;
    const crownColors = ['#aaddff', '#ffddaa', '#ddaaff'];
    ctx.fillStyle = this._dimColor(crownColors[v], ambient);
    ctx.beginPath();
    ctx.moveTo(x, crownBase - crownH);
    ctx.lineTo(x + 6, crownBase - crownH * 0.3);
    ctx.lineTo(x + 4, crownBase);
    ctx.lineTo(x - 4, crownBase);
    ctx.lineTo(x - 6, crownBase - crownH * 0.3);
    ctx.closePath();
    ctx.fill();
    const crownStrokeColors = ['#88bbdd', '#ddbb88', '#bb88dd'];
    ctx.strokeStyle = this._dimColor(crownStrokeColors[v], ambient);
    ctx.lineWidth = 1;
    ctx.stroke();

    // Glowing crown at night (level 10+)
    if (level >= 10 && nightFactor > 0.3) {
      const glow = Math.sin(building.totalTime * 2) * 0.2 + 0.6;
      ctx.fillStyle = `rgba(150,220,255,${glow})`;
      ctx.beginPath();
      ctx.moveTo(x, crownBase - crownH - 2);
      ctx.lineTo(x + 8, crownBase - crownH * 0.2);
      ctx.lineTo(x - 8, crownBase - crownH * 0.2);
      ctx.closePath();
      ctx.fill();
    }

    // Rooftop party string lights (level 10+, night)
    if (level >= 10 && nightFactor > 0.3) {
      const plT = building.totalTime || 0;
      const plY = Math.floor(crownBase + 2);
      const plLeft = Math.floor(x - tw / 2 - 2);
      const plRight = Math.floor(x + tw / 2 + 2);
      // Wire
      ctx.strokeStyle = this._dimColor('#444', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(plLeft, plY);
      ctx.lineTo(plRight, plY);
      ctx.stroke();
      // Colored bulbs
      const plColors = ['#ff4444', '#44ff44', '#4488ff', '#ffcc22', '#ff44ff', '#44ffff'];
      const plCount = 8;
      for (let pi = 0; pi < plCount; pi++) {
        const px = plLeft + (plRight - plLeft) * ((pi + 0.5) / plCount);
        const flicker = 0.4 + Math.sin(plT * 3 + pi * 1.9) * 0.3;
        ctx.fillStyle = plColors[pi % plColors.length];
        ctx.globalAlpha = nightFactor * flicker;
        ctx.fillRect(Math.floor(px), plY, 1, 2);
      }
      ctx.globalAlpha = 1;
    }

    // ── Rooftop zipline rider (level 12+, daytime) ──
    if (level >= 12 && nightFactor < 0.3) {
      const zlT = building.totalTime || 0;
      const zlCycle = (zlT * 0.3) % 6;
      // Only show rider during first 4s of cycle (moving), then 2s gap
      if (zlCycle < 4) {
        const zlProg = zlCycle / 4; // 0-1 progress along cable
        const zlStartX = Math.floor(x - tw / 2 - 4);
        const zlStartY = Math.floor(crownBase - crownH + 2);
        const zlEndX = Math.floor(x + tw / 2 + 12);
        const zlEndY = Math.floor(y + th - 6);
        // Cable line
        ctx.strokeStyle = this._dimColor('#666', ambient);
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(zlStartX, zlStartY);
        ctx.lineTo(zlEndX, zlEndY);
        ctx.stroke();
        // Rider position
        const zlX = Math.floor(zlStartX + (zlEndX - zlStartX) * zlProg);
        const zlY = Math.floor(zlStartY + (zlEndY - zlStartY) * zlProg);
        // Handle bar
        ctx.fillStyle = this._dimColor('#888', ambient);
        ctx.fillRect(zlX - 1, zlY - 1, 3, 1);
        // Body hanging below
        ctx.fillStyle = this._dimColor('#cc4444', ambient);
        ctx.fillRect(zlX, zlY, 2, 3);
        // Head
        ctx.fillStyle = this._dimColor('#ffcc88', ambient);
        ctx.fillRect(zlX, zlY + 3, 2, 1);
        // Legs dangling
        ctx.fillStyle = this._dimColor('#4444aa', ambient);
        ctx.fillRect(zlX, zlY + 4, 1, 2);
        ctx.fillRect(zlX + 1, zlY + 4, 1, 1);
      }
    }

    // ── Flag at crown pinnacle (level 6+) ──
    if (level >= 6) {
      const flT = building.totalTime || 0;
      const flPoleX = Math.floor(x);
      const flPoleTop = Math.floor(crownBase - crownH - 6);
      // Pole
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(flPoleX, flPoleTop, 1, 6);
      // Flag waving — sin wave for ripple
      const flWave = Math.sin(flT * 3) * 1.5;
      const flagColors = ['#dd3333', '#3355cc', '#33aa44'];
      ctx.fillStyle = this._dimColor(flagColors[v], ambient);
      ctx.fillRect(Math.floor(flPoleX + 1), Math.floor(flPoleTop + flWave), 5, 3);
      // Stripe detail
      ctx.fillStyle = this._dimColor('#fff', ambient);
      ctx.fillRect(Math.floor(flPoleX + 1), Math.floor(flPoleTop + flWave + 1), 5, 1);
    }

    // ── Lightning rod at pinnacle (level 8+) ──
    if (level >= 8) {
      const lrX = Math.floor(x + 3);
      const lrTop = Math.floor(crownBase - crownH - 12);
      // Rod
      ctx.fillStyle = this._dimColor('#bbb', ambient);
      ctx.fillRect(lrX, lrTop, 1, 8);
      // Tip (pointed)
      ctx.fillStyle = this._dimColor('#ddd', ambient);
      ctx.fillRect(lrX, lrTop - 2, 1, 2);
      // Spark during rain
      const isRain = this.game.weather && this.game.weather.state === 'rain';
      if (isRain) {
        const lrT = building.totalTime || 0;
        const sparkCycle = lrT % 5;
        if (sparkCycle < 0.3) {
          const sparkAlpha = (0.3 - sparkCycle) * 3;
          ctx.fillStyle = `rgba(200, 220, 255, ${sparkAlpha * 0.8})`;
          ctx.fillRect(lrX - 1, lrTop - 3, 3, 1);
          ctx.fillRect(lrX, lrTop - 4, 1, 1);
          // Electric glow
          ctx.fillStyle = `rgba(180, 200, 255, ${sparkAlpha * 0.3})`;
          ctx.fillRect(lrX - 2, lrTop - 4, 5, 3);
        }
      }
    }

    // ── Wispy clouds drifting past (level 12+) — "Pixel" Pete ──
    if (level >= 12) {
      const t = building.totalTime || 0;
      for (let c = 0; c < 3; c++) {
        const cloudSpeed = 8 + c * 3;
        const cloudX = x - 20 + ((t * cloudSpeed + c * 40) % 60) - 10;
        const cloudY = y - height + height * (0.2 + c * 0.25);
        const cloudAlpha = 0.15 + Math.sin(t * 0.5 + c) * 0.05;
        ctx.fillStyle = `rgba(220,230,255,${cloudAlpha})`;
        ctx.fillRect(Math.floor(cloudX), Math.floor(cloudY), 10 + c * 2, 3);
        ctx.fillRect(Math.floor(cloudX + 2), Math.floor(cloudY - 1), 6 + c, 2);
        ctx.fillRect(Math.floor(cloudX + 1), Math.floor(cloudY + 2), 8, 2);
      }
    }

    // ── Helipad (level 15+) ──
    if (level >= 15) {
      const padY = crownBase - 3;
      ctx.fillStyle = this._dimColor('#555555', ambient);
      ctx.beginPath();
      ctx.arc(x, padY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this._dimColor('#ffff00', ambient);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(Math.floor(x - 3), Math.floor(padY - 3), 1, 6);
      ctx.fillRect(Math.floor(x + 2), Math.floor(padY - 3), 1, 6);
      ctx.fillRect(Math.floor(x - 3), Math.floor(padY), 6, 1);

      // Wind sock near helipad edge
      const wsockT = building.totalTime || 0;
      const wsockX = Math.floor(x + 7);
      const wsockBaseY = Math.floor(padY - 5);
      // Pole
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(wsockX, wsockBaseY, 1, 5);
      // Sock — blows based on sin wave to simulate wind gusts
      const wsockBlow = 0.5 + Math.sin(wsockT * 1.5) * 0.3 + Math.sin(wsockT * 3.7) * 0.2;
      const wsockLen = Math.floor(4 + wsockBlow * 4);
      const wsockFlutter = Math.sin(wsockT * 4) * 0.8;
      ctx.fillStyle = this._dimColor('#ff6622', ambient);
      ctx.fillRect(wsockX + 1, Math.floor(wsockBaseY + wsockFlutter), wsockLen, 2);
      // White stripe at tip
      ctx.fillStyle = this._dimColor('#fff', ambient);
      ctx.fillRect(wsockX + 1 + wsockLen - 1, Math.floor(wsockBaseY + wsockFlutter), 1, 2);
    }

    // Helicopter hovering near helipad at night (level 15+)
    if (level >= 15 && nightFactor > 0.3) {
      const heliT = building.totalTime || 0;
      const heliHover = Math.sin(heliT * 2) * 2;
      const heliX = Math.floor(x + 12);
      const heliY = Math.floor(crownBase - 12 + heliHover);
      // Body
      ctx.fillStyle = this._dimColor('#444444', ambient);
      ctx.fillRect(heliX - 2, heliY, 5, 3);
      // Tail boom
      ctx.fillRect(heliX + 3, heliY + 1, 4, 1);
      // Spinning rotor
      const rotorW = 6 + Math.abs(Math.cos(heliT * 15)) * 4;
      ctx.fillStyle = `rgba(180, 180, 190, ${nightFactor * 0.4})`;
      ctx.fillRect(heliX - Math.floor(rotorW / 2), heliY - 1, Math.floor(rotorW), 1);
      // Blinking nav light
      const heliLightOn = Math.floor(heliT * 3) % 2 === 0;
      if (heliLightOn) {
        ctx.fillStyle = '#ff2222';
        ctx.fillRect(heliX + 6, heliY + 1, 1, 1);
      }
    }

    // Beacon searchlight at top at night
    if (nightFactor > 0.4) {
      const beaconAngle = (building.totalTime || 0) * 1.2;
      const beamLen = 35 + nightFactor * 25;
      const beaconY = crownBase - crownH;
      ctx.save();
      ctx.globalAlpha = nightFactor * 0.15;
      ctx.fillStyle = '#ffffcc';
      // Single sweeping beam
      const beamSpread = 0.15;
      ctx.beginPath();
      ctx.moveTo(x, beaconY);
      ctx.lineTo(x + Math.cos(beaconAngle - beamSpread) * beamLen, beaconY + Math.sin(beaconAngle - beamSpread) * beamLen * 0.3);
      ctx.lineTo(x + Math.cos(beaconAngle + beamSpread) * beamLen, beaconY + Math.sin(beaconAngle + beamSpread) * beamLen * 0.3);
      ctx.closePath();
      ctx.fill();
      // Bright center dot
      ctx.globalAlpha = nightFactor * 0.7;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, beaconY, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ── Window washer gondola (level 8+, daytime) ──
    if (level >= 8 && nightFactor < 0.3) {
      const wwT = building.totalTime || 0;
      const wwCycle = (Math.sin(wwT * 0.5) + 1) / 2; // 0-1 oscillation
      const wwTopY = y + th / 2 - height + 10;
      const wwBotY = y + th - 10;
      const wwY = Math.floor(wwTopY + (wwBotY - wwTopY) * wwCycle);
      const wwX = Math.floor(x + tw / 2 - 1);
      // Cables
      ctx.strokeStyle = '#888';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(wwX, Math.floor(y + th / 2 - height));
      ctx.lineTo(wwX, wwY);
      ctx.moveTo(wwX + 6, Math.floor(y + th / 2 - height));
      ctx.lineTo(wwX + 6, wwY);
      ctx.stroke();
      // Platform
      ctx.fillStyle = this._dimColor('#666666', ambient);
      ctx.fillRect(wwX - 1, wwY, 9, 2);
      // Workers
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(wwX + 1, wwY - 3, 2, 2);
      ctx.fillRect(wwX + 5, wwY - 3, 2, 2);
      ctx.fillStyle = this._dimColor('#4488ff', ambient);
      ctx.fillRect(wwX + 1, wwY - 1, 2, 1);
      ctx.fillRect(wwX + 5, wwY - 1, 2, 1);
    }

    // Window cleaner drone (level 12+, daytime)
    if (level >= 12 && nightFactor < 0.3) {
      const drT = building.totalTime || 0;
      const drBob = Math.sin(drT * 3) * 1.5;
      const drSide = Math.sin(drT * 0.4) * (tw * 0.3);
      const drX = Math.floor(x - tw / 2 - 6 + drSide);
      const drY = Math.floor(y - height * 0.6 + drBob);
      // Drone body
      ctx.fillStyle = this._dimColor('#555555', ambient);
      ctx.fillRect(drX - 2, drY, 4, 2);
      // Propeller arms
      ctx.fillStyle = this._dimColor('#777777', ambient);
      ctx.fillRect(drX - 4, drY - 1, 2, 1);
      ctx.fillRect(drX + 2, drY - 1, 2, 1);
      // Spinning rotors
      const rotFlash = Math.floor(drT * 20) % 2 === 0;
      ctx.fillStyle = rotFlash ? 'rgba(200, 200, 210, 0.4)' : 'rgba(200, 200, 210, 0.2)';
      ctx.fillRect(drX - 5, drY - 2, 3, 1);
      ctx.fillRect(drX + 2, drY - 2, 3, 1);
    }

    // Squeegee water trail behind drone (level 12+, daytime)
    if (level >= 12 && nightFactor < 0.3) {
      const sqT = building.totalTime || 0;
      const sqSide = Math.sin(sqT * 0.4) * (tw * 0.3);
      const sqX = Math.floor(x - tw / 2 - 4 + sqSide);
      const sqY = Math.floor(y - height * 0.6 + 3);
      // Water trail (fading streak below drone)
      for (let si = 0; si < 4; si++) {
        const trailAlpha = 0.15 - si * 0.03;
        if (trailAlpha > 0) {
          ctx.fillStyle = `rgba(150, 200, 230, ${trailAlpha})`;
          ctx.fillRect(sqX - 1, sqY + si * 3, 3, 2);
        }
      }
    }

    // LED window art pattern at night (level 18+) — pixel heart on building face
    if (level >= 18 && nightFactor > 0.4) {
      const ledPulse = 0.5 + 0.3 * Math.sin((building.totalTime || 0) * 2);
      ctx.fillStyle = `rgba(255, 100, 150, ${nightFactor * ledPulse})`;
      // Heart pattern: 5x5 grid of dots on the right face
      // Row patterns: [0,1,0,1,0], [1,1,1,1,1], [1,1,1,1,1], [0,1,1,1,0], [0,0,1,0,0]
      const heart = [
        [0, 1, 0, 1, 0],
        [1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1],
        [0, 1, 1, 1, 0],
        [0, 0, 1, 0, 0],
      ];
      const ledStartY = y - height * 0.6;
      const ledStartX = x + 3;
      for (let hr = 0; hr < 5; hr++) {
        for (let hc = 0; hc < 5; hc++) {
          if (heart[hr][hc]) {
            ctx.fillRect(Math.floor(ledStartX + hc * 4), Math.floor(ledStartY + hr * 6), 3, 4);
          }
        }
      }
    }
  }

  // ════════════════════════════════════════════════
  // 8. MEGATOWER — multiple towers, sky bridges, energy beam, beacon
  // ════════════════════════════════════════════════
  _drawMegatower(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const v = building.variant || 0; // — "Buttons" Boris

    const towerCount = level >= 15 ? 3 : level >= 8 ? 2 : 1;

    // ── Main central tower (tallest) ──
    this._drawIsoBox(ctx, x, y, tw * 0.7, th * 0.7, height, colors);
    this.drawWindows(x, y, tw * 0.6, th * 0.6, height, 'right', building);
    this.drawWindows(x, y, tw * 0.6, th * 0.6, height, 'left', building);

    // ── Secondary tower (right, shorter) ──
    if (towerCount >= 2) {
      const t2H = height * 0.7;
      const t2X = x + tw * 0.35;
      const t2Y = y + th * 0.2;
      const t2Colors = [
        this._dimColor(building.colors[0], ambient * 0.9),
        this._dimColor(building.colors[1], ambient * 0.9),
        this._dimColor(building.colors[2], ambient * 0.9)
      ];
      this._drawIsoBox(ctx, t2X, t2Y, tw * 0.45, th * 0.45, t2H, t2Colors);
      this.drawWindows(t2X, t2Y, tw * 0.35, th * 0.35, t2H, 'right', building);

      // Sky bridge
      const bridgeY = y - height * 0.4;
      ctx.fillStyle = this._dimColor('#ccbb66', ambient);
      ctx.fillRect(Math.floor(x + 2), Math.floor(bridgeY), Math.floor(tw * 0.3), 3);
      ctx.fillStyle = this._dimColor('#aa9944', ambient);
      ctx.fillRect(Math.floor(x + 2), Math.floor(bridgeY + 3), Math.floor(tw * 0.3), 1);
      ctx.fillStyle = nightFactor > 0.3 ? '#ffee88' : '#aabbcc';
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(Math.floor(x + 4 + i * 5), Math.floor(bridgeY + 1), 2, 1);
      }
      // People walking across sky bridge
      const walkerT = building.totalTime || 0;
      const bridgeW = Math.floor(tw * 0.3);
      for (let wi = 0; wi < 2; wi++) {
        const wProg = ((walkerT * 0.3 + wi * 0.5) % 1);
        const wDir = wi === 0 ? 1 : -1;
        const wX = Math.floor(x + 2 + (wDir > 0 ? wProg : 1 - wProg) * bridgeW);
        ctx.fillStyle = wi === 0 ? '#335588' : '#885533';
        ctx.fillRect(wX, Math.floor(bridgeY - 1), 1, 1);
      }
    }

    // ── Tertiary tower (left, even shorter) ──
    if (towerCount >= 3) {
      const t3H = height * 0.55;
      const t3X = x - tw * 0.3;
      const t3Y = y + th * 0.15;
      const t3Colors = [
        this._dimColor(building.colors[0], ambient * 0.85),
        this._dimColor(building.colors[1], ambient * 0.85),
        this._dimColor(building.colors[2], ambient * 0.85)
      ];
      this._drawIsoBox(ctx, t3X, t3Y, tw * 0.4, th * 0.4, t3H, t3Colors);
      this.drawWindows(t3X, t3Y, tw * 0.3, th * 0.3, t3H, 'left', building);

      // Sky bridge to left
      const bridge2Y = y - height * 0.3;
      ctx.fillStyle = this._dimColor('#ccbb66', ambient);
      ctx.fillRect(Math.floor(x - tw * 0.3), Math.floor(bridge2Y), Math.floor(tw * 0.25), 3);
      ctx.fillStyle = this._dimColor('#aa9944', ambient);
      ctx.fillRect(Math.floor(x - tw * 0.3), Math.floor(bridge2Y + 3), Math.floor(tw * 0.25), 1);
    }

    // Sky bridge guide lights at night (level 20+)
    if (level >= 20 && nightFactor > 0.3) {
      const bridgeY1 = y - height * 0.4;
      const bridgeW1 = Math.floor(tw * 0.3);
      const glT = building.totalTime || 0;
      for (let gi = 0; gi < 4; gi++) {
        const glPhase = (glT * 2 + gi * 0.5) % 2;
        const glAlpha = nightFactor * (glPhase < 1 ? 0.6 : 0.2);
        ctx.fillStyle = `rgba(255, 220, 100, ${glAlpha})`;
        ctx.fillRect(Math.floor(x + 2 + gi * (bridgeW1 / 4)), Math.floor(bridgeY1 - 1), 1, 1);
      }
    }

    // Sky garden — mini trees on bridge ledge (level 15+)
    if (towerCount >= 2) {
      const sgBridgeY = Math.floor(y - height * 0.4 - 1);
      const sgBaseX = Math.floor(x + 4);
      // Planter box
      ctx.fillStyle = this._dimColor('#665533', ambient);
      ctx.fillRect(sgBaseX, sgBridgeY, 8, 2);
      // 2 tiny trees
      for (let ti = 0; ti < 2; ti++) {
        const treeX = sgBaseX + 1 + ti * 4;
        // Trunk
        ctx.fillStyle = this._dimColor('#775544', ambient);
        ctx.fillRect(treeX + 1, sgBridgeY - 3, 1, 3);
        // Canopy
        ctx.fillStyle = this._dimColor('#33aa44', ambient);
        ctx.fillRect(treeX, sgBridgeY - 5, 3, 2);
        ctx.fillRect(treeX - 1, sgBridgeY - 4, 1, 1);
      }
    }

    // Observation deck telescope (level 20+) — near sky bridge
    if (level >= 20) {
      const telX = Math.floor(x + tw * 0.4);
      const telY = Math.floor(y - height * 0.4 - 2);
      // Tripod legs
      ctx.strokeStyle = this._dimColor('#777', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(telX, telY + 4);
      ctx.lineTo(telX - 2, telY + 7);
      ctx.moveTo(telX, telY + 4);
      ctx.lineTo(telX + 2, telY + 7);
      ctx.stroke();
      // Telescope tube
      ctx.fillStyle = this._dimColor('#555', ambient);
      const telTilt = Math.sin((building.totalTime || 0) * 0.3) * 0.3;
      ctx.fillRect(Math.floor(telX - 1), Math.floor(telY + telTilt), 3, 2);
      // Lens
      ctx.fillStyle = 'rgba(150, 200, 255, 0.5)';
      ctx.fillRect(Math.floor(telX + 2), Math.floor(telY + telTilt), 1, 2);
    }

    // Window washer robot traversing right face (level 18+, daytime)
    if (level >= 18 && nightFactor < 0.3) {
      const wrT = building.totalTime || 0;
      const wrCycle = (wrT * 0.12) % 2; // 0-1 down, 1-2 up
      const wrProg = wrCycle < 1 ? wrCycle : 2 - wrCycle;
      const wrX = Math.floor(x + tw * 0.35 + 2);
      const wrY = Math.floor(y - height + 8 + wrProg * (height - 20));
      // Cable
      ctx.strokeStyle = this._dimColor('#777', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(wrX + 1, Math.floor(y - height));
      ctx.lineTo(wrX + 1, wrY);
      ctx.stroke();
      // Robot body
      ctx.fillStyle = this._dimColor('#aabbcc', ambient);
      ctx.fillRect(wrX, wrY, 3, 3);
      // Eye (sensor)
      ctx.fillStyle = '#33ff66';
      ctx.fillRect(wrX + 1, wrY + 1, 1, 1);
      // Cleaning arm — extends outward
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(wrX - 2, wrY + 1, 2, 1);
    }

    // ── Helipad landing lights on rooftop (level 10+, night) ──
    if (level >= 10 && nightFactor > 0.2) {
      const hlT = building.totalTime || 0;
      const hlBaseY = Math.floor(y - height + 2);
      const hlCount = 6;
      const hlSpacing = tw * 0.6 / hlCount;
      for (let hi = 0; hi < hlCount; hi++) {
        const hlPhase = (hlT * 2 + hi * 0.4) % 2;
        const hlOn = hlPhase < 1;
        const hlAlpha = hlOn ? nightFactor * (0.6 + Math.sin(hlPhase * Math.PI) * 0.4) : nightFactor * 0.15;
        const hlLx = Math.floor(x - tw * 0.3 + hi * hlSpacing);
        ctx.fillStyle = `rgba(255, 80, 40, ${hlAlpha})`;
        ctx.fillRect(hlLx, hlBaseY, 2, 1);
        if (hlOn && hlAlpha > 0.5) {
          ctx.fillStyle = `rgba(255, 120, 60, ${hlAlpha * 0.3})`;
          ctx.fillRect(hlLx - 1, hlBaseY - 1, 4, 3);
        }
      }
    }

    // ── Energy beam from roof — variant beam colors — "Buttons" Boris ──
    const beamBaseY = y - height;
    const beamH = 20 + level * 2;
    const beamAlpha = nightFactor > 0.3
      ? 0.4 + Math.sin(building.totalTime * 3) * 0.2
      : 0.1 + Math.sin(building.totalTime * 3) * 0.05;
    const beamRGB = [
      [255, 220, 100], // gold
      [100, 220, 255], // cyan
      [220, 100, 255], // purple
    ];
    const br = beamRGB[v];
    for (let i = 0; i < beamH; i++) {
      const w = Math.max(1, Math.floor((1 - i / beamH) * 6));
      const a = beamAlpha * (1 - i / beamH);
      ctx.fillStyle = `rgba(${br[0]},${br[1]},${br[2]},${a})`;
      ctx.fillRect(Math.floor(x) - Math.floor(w / 2), Math.floor(beamBaseY - i), w, 1);
    }
    ctx.fillStyle = `rgba(${br[0]},${br[1]},${br[2]},${beamAlpha * 1.5})`;
    ctx.fillRect(Math.floor(x), Math.floor(beamBaseY - beamH), 1, beamH);

    // ── Rotating beacon ──
    const beaconY = beamBaseY - 4;
    const beaconAngle = (building.totalTime || 0) * 1.5;
    const beaconLen = 8 + level;
    ctx.save();
    ctx.translate(x, beaconY);
    for (let i = 0; i < 2; i++) {
      const ba = beaconAngle + i * Math.PI;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ba) * beaconLen, Math.sin(ba) * beaconLen * 0.3);
      ctx.strokeStyle = `rgba(255,200,50,${nightFactor > 0.3 ? 0.6 : 0.2})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fillStyle = nightFactor > 0.3 ? '#ffee44' : '#ddcc44';
    ctx.fill();
    ctx.restore();

    // ── Energy lines running down the building — "Pixel" Pete ──
    if (level >= 5) {
      const t = building.totalTime || 0;
      const lineCount = Math.min(4, Math.floor(level / 4));
      for (let i = 0; i < lineCount; i++) {
        const lineX = x - tw * 0.25 + i * (tw * 0.5 / lineCount);
        const pulse = (t * 2 + i * 0.7) % 1;
        for (let seg = 0; seg < 6; seg++) {
          const segY = y + th - height * pulse + seg * (height / 6);
          if (segY > y + th - height && segY < y + th) {
            const segAlpha = 0.3 + Math.sin(t * 4 + seg + i) * 0.15;
            ctx.fillStyle = `rgba(100,255,200,${segAlpha})`;
            ctx.fillRect(Math.floor(lineX), Math.floor(segY), 1, Math.floor(height / 8));
          }
        }
      }
    }

    // ── Holographic billboard (level 12+) — "Pixel" Pete ──
    if (level >= 12) {
      const t = building.totalTime || 0;
      const billY = y - height * 0.5;
      const billX = Math.floor(x + tw / 2 + 2);
      const billW = 16;
      const billH = 10;
      // Billboard frame
      ctx.fillStyle = this._dimColor('#333333', ambient);
      ctx.fillRect(billX, Math.floor(billY), billW, billH);
      // Holographic shifting content
      const hueShift = Math.floor(t * 30) % 360;
      const h1 = `hsl(${hueShift}, 80%, 60%)`;
      const h2 = `hsl(${(hueShift + 120) % 360}, 80%, 60%)`;
      ctx.fillStyle = h1;
      ctx.fillRect(billX + 1, Math.floor(billY + 1), billW / 2 - 1, billH - 2);
      ctx.fillStyle = h2;
      ctx.fillRect(billX + billW / 2, Math.floor(billY + 1), billW / 2 - 1, billH - 2);
      // Scan line effect
      const scanY = Math.floor(billY + 1 + ((t * 8) % (billH - 2)));
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(billX + 1, scanY, billW - 2, 1);
      // Support arm
      ctx.fillStyle = this._dimColor('#555555', ambient);
      ctx.fillRect(billX - 2, Math.floor(billY + 3), 3, 1);
    }

    // ── Floating ring (level 18+) ──
    if (level >= 18) {
      const ringY = beamBaseY - beamH * 0.6;
      const ringPhase = building.totalTime * 0.8;
      const ringBob = Math.sin(ringPhase) * 3;
      ctx.beginPath();
      ctx.ellipse(x, ringY + ringBob, 10, 3, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,220,100,${0.4 + Math.sin(ringPhase * 2) * 0.2})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(x, ringY + ringBob, 7, 2, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,240,180,${0.3 + Math.sin(ringPhase * 2) * 0.15})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // ── Tourist binoculars on roof (level 15+) ──
    if (level >= 15) {
      const binoX = Math.floor(x - 6);
      const binoY = Math.floor(beamBaseY + 2);
      // Stand post
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(binoX, binoY, 1, 4);
      ctx.fillRect(binoX - 1, binoY + 4, 3, 1);
      // Binocular barrels
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(binoX - 1, binoY - 2, 3, 2);
      // Lens glint
      ctx.fillStyle = 'rgba(200, 230, 255, 0.4)';
      ctx.fillRect(binoX - 1, binoY - 2, 1, 1);
    }

    // ── Rooftop wind turbine (level 12+) ──
    if (level >= 12) {
      const wtT = building.totalTime || 0;
      const wtX = Math.floor(x - 6);
      const wtY = Math.floor(beamBaseY + 2);
      // Tower pole
      ctx.fillStyle = this._dimColor('#ccc', ambient);
      ctx.fillRect(wtX, wtY - 10, 1, 10);
      // Hub
      ctx.fillStyle = this._dimColor('#eee', ambient);
      ctx.fillRect(wtX - 1, wtY - 11, 3, 2);
      // 3 spinning blades
      const wtAngle = wtT * 3;
      ctx.strokeStyle = this._dimColor('#ddd', ambient);
      ctx.lineWidth = 1;
      for (let bi = 0; bi < 3; bi++) {
        const ba = wtAngle + bi * (Math.PI * 2 / 3);
        const bTipX = wtX + Math.cos(ba) * 6;
        const bTipY = wtY - 10 + Math.sin(ba) * 6;
        ctx.beginPath();
        ctx.moveTo(wtX, wtY - 10);
        ctx.lineTo(Math.floor(bTipX), Math.floor(bTipY));
        ctx.stroke();
      }
    }

    // Radar dish (level 12+) — rotating sweep
    if (level >= 12) {
      const rdshT = building.totalTime || 0;
      const rdshX = Math.floor(x + 10);
      const rdshY = Math.floor(beamBaseY + 1);
      // Pedestal
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(rdshX, rdshY, 2, 4);
      // Dish (rotating with time)
      const rdshAngle = rdshT * 1.2;
      const rdshWidth = Math.abs(Math.cos(rdshAngle)) * 5 + 1;
      ctx.fillStyle = this._dimColor('#bbb', ambient);
      ctx.fillRect(Math.floor(rdshX + 1 - rdshWidth / 2), rdshY - 3, Math.floor(rdshWidth), 3);
      // Feed horn
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(rdshX, rdshY - 4, 2, 1);
      // Sweep glow (night)
      if (nightFactor > 0.3) {
        const sweepAngle = rdshT * 2;
        const sweepX = Math.cos(sweepAngle) * 4;
        const sweepY = Math.sin(sweepAngle) * 2;
        ctx.fillStyle = `rgba(100, 255, 100, ${nightFactor * 0.3})`;
        ctx.fillRect(Math.floor(rdshX + sweepX), Math.floor(rdshY - 2 + sweepY), 1, 1);
      }
    }

    // ── Satellite array on roof (level 20+) ──
    if (level >= 20) {
      const satArrX = Math.floor(x + 8);
      const satArrY = Math.floor(beamBaseY + 1);
      const satT = building.totalTime || 0;
      for (let di = 0; di < 3; di++) {
        const dshX = satArrX + di * 5;
        const dshY = satArrY + di * 1;
        const swivel = Math.sin(satT * 0.4 + di * 1.5) * 1.5;
        // Post
        ctx.fillStyle = this._dimColor('#777', ambient);
        ctx.fillRect(dshX, dshY, 1, 3);
        // Dish bowl
        ctx.fillStyle = this._dimColor('#aaa', ambient);
        ctx.fillRect(Math.floor(dshX - 1 + swivel), dshY - 2, 3, 2);
        // Feed horn dot
        ctx.fillStyle = this._dimColor('#666', ambient);
        ctx.fillRect(Math.floor(dshX + swivel), dshY - 3, 1, 1);
      }
      // Blinking status LED
      const satLed = Math.floor(satT * 2) % 3 === 0;
      if (satLed) {
        ctx.fillStyle = '#33ff66';
        ctx.fillRect(satArrX, satArrY - 1, 1, 1);
      }
    }

    // ── Energy pulse — bright dot climbing up the tower face ──
    const epT = (building.totalTime || 0) % 4; // 4-second cycle
    const epProgress = epT / 4; // 0 at bottom, 1 at top
    const epY = Math.floor(y + th - epProgress * height);
    const epX = Math.floor(x - tw * 0.35);
    const epAlpha = 0.6 * Math.sin(epProgress * Math.PI); // fade in/out
    if (epAlpha > 0.05) {
      ctx.save();
      ctx.shadowColor = `rgba(${br[0]},${br[1]},${br[2]},1)`;
      ctx.shadowBlur = 6;
      ctx.fillStyle = `rgba(${br[0]},${br[1]},${br[2]},${epAlpha})`;
      ctx.fillRect(epX, epY, 3, 3);
      // Trail below the dot
      for (let ti = 1; ti <= 4; ti++) {
        const trailAlpha = epAlpha * (1 - ti * 0.22);
        if (trailAlpha > 0) {
          ctx.fillStyle = `rgba(${br[0]},${br[1]},${br[2]},${trailAlpha})`;
          ctx.fillRect(epX, epY + ti * 3, 2, 2);
        }
      }
      ctx.restore();
    }

    // Sky garden — vertical plant strip on left face (level 8+)
    if (level >= 8) {
      const sgX = Math.floor(x - tw * 0.35 - 3);
      const sgTop = Math.floor(y + th - height * 0.7);
      const sgH = Math.floor(height * 0.4);
      // Planter strip background
      ctx.fillStyle = this._dimColor('#445533', ambient);
      ctx.fillRect(sgX, sgTop, 3, sgH);
      // Cascading plants (green patches)
      const plantColors = ['#33aa44', '#44bb55', '#55cc33', '#228833'];
      for (let pi = 0; pi < 6; pi++) {
        const py = sgTop + pi * Math.floor(sgH / 6);
        ctx.fillStyle = this._dimColor(plantColors[pi % 4], ambient);
        ctx.fillRect(sgX - 1, py, 2, 3);
        ctx.fillRect(sgX + 2, py + 1, 2, 2);
      }
      // Trailing vine tips hanging off
      ctx.fillStyle = this._dimColor('#33aa44', ambient);
      ctx.fillRect(sgX - 2, sgTop + sgH - 2, 1, 3);
      ctx.fillRect(sgX + 4, sgTop + sgH - 1, 1, 2);
    }

    // ── Elevator indicator light on right face ──
    {
      const elT = (building.totalTime || 0) % 8;
      const elProg = elT < 4 ? elT / 4 : (8 - elT) / 4; // 0-1-0 (up then down)
      const elY = Math.floor(y + th - 4 - elProg * (height - 8));
      const elX = Math.floor(x + tw * 0.35 + 2);
      // Floor indicator dot
      ctx.fillStyle = `rgba(255, 220, 100, ${0.5 + Math.sin(elT * 8) * 0.2})`;
      ctx.fillRect(elX, elY, 2, 1);
      // Faint shaft line
      ctx.strokeStyle = `rgba(255, 220, 100, 0.1)`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(elX + 1, Math.floor(y + th - 4));
      ctx.lineTo(elX + 1, Math.floor(y - height + 4));
      ctx.stroke();
    }

    // ── Rainbow shimmer at max level (25) — "Pixel" Pete ──
    if (level >= 25) {
      const t = building.totalTime || 0;
      const shimmerLines = 8;
      for (let i = 0; i < shimmerLines; i++) {
        const shimY = y + th - height + i * (height / shimmerLines);
        const hue = (Math.floor(t * 60) + i * 45) % 360;
        const shimAlpha = 0.12 + Math.sin(t * 3 + i * 0.8) * 0.06;
        ctx.fillStyle = `hsla(${hue}, 100%, 70%, ${shimAlpha})`;
        // Right face shimmer
        ctx.fillRect(Math.floor(x), Math.floor(shimY), Math.floor(tw * 0.35), 2);
        // Left face shimmer
        ctx.fillRect(Math.floor(x - tw * 0.35), Math.floor(shimY), Math.floor(tw * 0.35), 2);
      }
      // Pulsing aura around the whole building
      const auraAlpha = 0.08 + Math.sin(t * 2) * 0.04;
      ctx.beginPath();
      ctx.ellipse(x, y + th / 2, tw * 0.6, height * 0.4, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${Math.floor(t * 40) % 360}, 100%, 70%, ${auraAlpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Hologram projector (level 22+, night) — rotating symbol above building
    if (level >= 22 && nightFactor > 0.3) {
      const holoT = building.totalTime || 0;
      const holoY = beamBaseY - beamH - 15;
      const holoSpin = holoT * 1.5;
      const holoAlpha = nightFactor * (0.3 + 0.15 * Math.sin(holoT * 3));
      // Projector base ring
      ctx.strokeStyle = `rgba(100, 255, 200, ${holoAlpha * 0.5})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, holoY + 8, 6, 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Rotating diamond symbol
      ctx.save();
      ctx.globalAlpha = holoAlpha;
      ctx.strokeStyle = `rgba(100, 255, 200, ${holoAlpha})`;
      ctx.lineWidth = 1;
      const hSize = 4;
      const hx = x + Math.cos(holoSpin) * 2;
      ctx.beginPath();
      ctx.moveTo(Math.floor(hx), Math.floor(holoY - hSize));
      ctx.lineTo(Math.floor(hx + hSize), Math.floor(holoY));
      ctx.lineTo(Math.floor(hx), Math.floor(holoY + hSize));
      ctx.lineTo(Math.floor(hx - hSize), Math.floor(holoY));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // ── Loading dock at ground level (level 8+) ──
    if (level >= 8) {
      const ldX = Math.floor(x - tw / 2 - 8);
      const ldY = Math.floor(y + th - 2);
      // Dock platform
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(ldX, ldY - 3, 10, 3);
      // Dock edge (darker)
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(ldX, ldY - 3, 10, 1);
      // Crate on dock
      ctx.fillStyle = this._dimColor('#aa8844', ambient);
      ctx.fillRect(ldX + 1, ldY - 6, 4, 3);
      ctx.fillStyle = this._dimColor('#886633', ambient);
      ctx.fillRect(ldX + 1, ldY - 5, 4, 1);
      // Second smaller crate
      ctx.fillStyle = this._dimColor('#99aa55', ambient);
      ctx.fillRect(ldX + 6, ldY - 5, 3, 2);
      // Delivery truck at dock
      ctx.fillStyle = this._dimColor('#dddddd', ambient);
      ctx.fillRect(ldX - 6, ldY - 4, 6, 4);
      // Truck cab
      ctx.fillStyle = this._dimColor('#3366aa', ambient);
      ctx.fillRect(ldX - 9, ldY - 3, 3, 3);
      // Truck windshield
      ctx.fillStyle = this._dimColor('#aaccee', ambient);
      ctx.fillRect(ldX - 9, ldY - 3, 2, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(ldX - 8, ldY, 2, 1);
      ctx.fillRect(ldX - 3, ldY, 2, 1);
    }

    // Holographic floating ad (level 10+, night)
    if (level >= 10 && nightFactor > 0.3) {
      const holoT = building.totalTime || 0;
      const holoX = Math.floor(x);
      const holoY = Math.floor(y - height - 20 + Math.sin(holoT * 0.8) * 3);
      const holoAlpha = nightFactor * (0.3 + Math.sin(holoT * 1.5) * 0.1);
      // Holographic panel (semi-transparent)
      ctx.fillStyle = `rgba(100, 200, 255, ${holoAlpha})`;
      ctx.fillRect(holoX - 8, holoY, 16, 8);
      // Scan line effect
      const scanY = Math.floor(holoY + ((holoT * 3) % 8));
      ctx.fillStyle = `rgba(150, 230, 255, ${holoAlpha * 0.5})`;
      ctx.fillRect(holoX - 8, scanY, 16, 1);
      // Text dots (simulated ad text)
      ctx.fillStyle = `rgba(255, 255, 255, ${holoAlpha * 0.8})`;
      for (let ti = 0; ti < 5; ti++) {
        ctx.fillRect(holoX - 6 + ti * 3, holoY + 2, 2, 1);
      }
      ctx.fillRect(holoX - 4, holoY + 5, 8, 1);
      // Projection beam from rooftop
      ctx.fillStyle = `rgba(100, 200, 255, ${holoAlpha * 0.15})`;
      ctx.fillRect(holoX - 1, Math.floor(y - height - 2), 2, Math.floor(holoY - (y - height - 2) + 8));
    }

    // ── Kite flying from rooftop (level 12+, daytime) ──
    if (level >= 12 && nightFactor < 0.3) {
      const ktT = building.totalTime || 0;
      const ktBaseX = Math.floor(x);
      const ktBaseY = Math.floor(y - height);
      // Kite position (floats above and sways)
      const ktSwayX = Math.sin(ktT * 1.2) * 6;
      const ktSwayY = Math.sin(ktT * 0.8) * 3;
      const ktX = Math.floor(ktBaseX + ktSwayX);
      const ktY = Math.floor(ktBaseY - 20 + ktSwayY);
      // String from rooftop to kite
      ctx.strokeStyle = this._dimColor('#888', ambient);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ktBaseX, ktBaseY);
      ctx.lineTo(ktX, ktY);
      ctx.stroke();
      // Kite body (diamond)
      const kiteColors = ['#ff4444', '#44aaff', '#ffcc22'];
      ctx.fillStyle = this._dimColor(kiteColors[v % 3], ambient);
      ctx.beginPath();
      ctx.moveTo(ktX, ktY - 3);
      ctx.lineTo(ktX + 2, ktY);
      ctx.lineTo(ktX, ktY + 3);
      ctx.lineTo(ktX - 2, ktY);
      ctx.closePath();
      ctx.fill();
      // Kite cross
      ctx.fillStyle = this._dimColor('#ffffff', ambient);
      ctx.fillRect(ktX, ktY - 2, 1, 5);
      ctx.fillRect(ktX - 1, ktY, 3, 1);
      // Tail with bows
      for (let ti = 0; ti < 3; ti++) {
        const tailSway = Math.sin(ktT * 2 + ti * 1.5) * 2;
        const tY = ktY + 4 + ti * 3;
        ctx.fillStyle = this._dimColor('#ff8844', ambient);
        ctx.fillRect(Math.floor(ktX + tailSway), tY, 2, 1);
      }
    }

    // ── Infinity pool on rooftop (level 14+, daytime) ──
    if (level >= 14 && nightFactor < 0.3) {
      const ipX = Math.floor(x - tw / 2 + 2);
      const ipY = Math.floor(y - height + 2);
      const ipT = building.totalTime || 0;
      // Pool border
      ctx.fillStyle = this._dimColor('#cccccc', ambient);
      ctx.fillRect(ipX - 1, ipY - 1, 10, 5);
      // Pool water
      ctx.fillStyle = this._dimColor('#44aadd', ambient);
      ctx.fillRect(ipX, ipY, 8, 3);
      // Water shimmer
      ctx.fillStyle = this._dimColor('#66ccee', ambient);
      const shimX = Math.floor(ipX + 1 + Math.sin(ipT * 2) * 2);
      ctx.fillRect(shimX, ipY + 1, 2, 1);
      // Tiny swimmer
      const swX = Math.floor(ipX + 2 + Math.sin(ipT * 0.8) * 2);
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(swX, ipY + 1, 2, 1);
      // Splash dot
      const splashOn = Math.sin(ipT * 5) > 0.7;
      if (splashOn) {
        ctx.fillStyle = this._dimColor('#88ddff', ambient);
        ctx.fillRect(swX + 2, ipY, 1, 1);
      }
    }

    // ── Holographic countdown timer on face (level 18+, night) ──
    if (level >= 18 && nightFactor > 0.3) {
      const hcT = building.totalTime || 0;
      const hcX = Math.floor(x - 4);
      const hcY = Math.floor(y + th - height * 0.5);
      // Cycling digit (0-9, changes every 1.5s)
      const hcDigit = Math.floor((hcT / 1.5) % 10);
      const hcAlpha = nightFactor * (0.4 + Math.sin(hcT * 2) * 0.1);
      ctx.fillStyle = `rgba(100, 220, 255, ${hcAlpha})`;
      // Simple 3x5 digit patterns (top to bottom, 3 wide)
      const digits = [
        [1,1,1, 1,0,1, 1,0,1, 1,0,1, 1,1,1], // 0
        [0,1,0, 1,1,0, 0,1,0, 0,1,0, 1,1,1], // 1
        [1,1,1, 0,0,1, 1,1,1, 1,0,0, 1,1,1], // 2
        [1,1,1, 0,0,1, 1,1,1, 0,0,1, 1,1,1], // 3
        [1,0,1, 1,0,1, 1,1,1, 0,0,1, 0,0,1], // 4
        [1,1,1, 1,0,0, 1,1,1, 0,0,1, 1,1,1], // 5
        [1,1,1, 1,0,0, 1,1,1, 1,0,1, 1,1,1], // 6
        [1,1,1, 0,0,1, 0,1,0, 0,1,0, 0,1,0], // 7
        [1,1,1, 1,0,1, 1,1,1, 1,0,1, 1,1,1], // 8
        [1,1,1, 1,0,1, 1,1,1, 0,0,1, 1,1,1], // 9
      ];
      const pat = digits[hcDigit];
      for (let py = 0; py < 5; py++) {
        for (let px = 0; px < 3; px++) {
          if (pat[py * 3 + px]) {
            ctx.fillRect(hcX + px * 3, hcY + py * 3, 2, 2);
          }
        }
      }
      // Glow halo behind digit
      ctx.fillStyle = `rgba(100, 220, 255, ${nightFactor * 0.08})`;
      ctx.fillRect(hcX - 2, hcY - 2, 13, 19);
    }

    // ── Disco ball on rooftop terrace (level 15+, night) ──
    if (level >= 15 && nightFactor > 0.3) {
      const dbT = building.totalTime || 0;
      const dbX = Math.floor(x + 8);
      const dbY = Math.floor(y - height - 6);
      // Ball body — silver sphere
      ctx.fillStyle = this._dimColor('#cccccc', ambient);
      ctx.fillRect(dbX - 2, dbY - 2, 5, 5);
      // Mirror facets — rotating sparkle pattern
      const facetColors = ['#ffffff', '#ff88ff', '#88ffff', '#ffff88', '#88ff88'];
      for (let fi = 0; fi < 4; fi++) {
        const fAngle = dbT * 3 + fi * (Math.PI / 2);
        const fx = Math.floor(dbX + Math.cos(fAngle) * 1.5);
        const fy = Math.floor(dbY + Math.sin(fAngle) * 1.5);
        ctx.fillStyle = `rgba(255, 255, 255, ${nightFactor * 0.7})`;
        ctx.fillRect(fx, fy, 1, 1);
      }
      // Colored light beams on ground
      for (let ri = 0; ri < 3; ri++) {
        const rAngle = dbT * 2 + ri * (Math.PI * 2 / 3);
        const rx = Math.floor(dbX + Math.cos(rAngle) * 8);
        const ry = Math.floor(dbY + 10 + Math.sin(rAngle) * 3);
        ctx.fillStyle = `rgba(${ri === 0 ? 255 : 100}, ${ri === 1 ? 255 : 100}, ${ri === 2 ? 255 : 100}, ${nightFactor * 0.2})`;
        ctx.fillRect(rx - 1, ry, 3, 2);
      }
      // Hanging wire
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(dbX, dbY - 5, 1, 3);
    }
  }

  // ════════════════════════════════════════════════
  // POWER PLANT — blocky industrial building with smokestacks — "Buttons" Boris
  // ════════════════════════════════════════════════
  _drawPowerPlant(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const t = building.totalTime || 0;

    // Main blocky body — shorter and wider feel
    const bodyH = height * 0.65;
    this._drawIsoBox(ctx, x, y, tw, th, bodyH, colors);

    // Industrial stripes on the front face
    for (let i = 0; i < 3; i++) {
      const stripeY = y + th - bodyH + 8 + i * 10;
      ctx.fillStyle = this._dimColor('#cc8800', ambient);
      ctx.fillRect(Math.floor(x + 2), Math.floor(stripeY), Math.floor(tw * 0.3), 2);
    }

    // Warning triangle sign on right face
    const warnX = Math.floor(x + 8);
    const warnY = Math.floor(y + th - bodyH + 15);
    ctx.fillStyle = this._dimColor('#ffcc00', ambient);
    ctx.beginPath();
    ctx.moveTo(warnX + 3, warnY);
    ctx.lineTo(warnX, warnY + 6);
    ctx.lineTo(warnX + 6, warnY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = this._dimColor('#333', ambient);
    ctx.fillRect(warnX + 2, warnY + 2, 2, 2);
    ctx.fillRect(warnX + 2, warnY + 5, 2, 1);

    // Analog gauge meter on right face
    const gaugeX = Math.floor(x + 14);
    const gaugeY = Math.floor(y + th - bodyH + 8);
    // Gauge face
    ctx.fillStyle = this._dimColor('#eeeecc', ambient);
    ctx.beginPath();
    ctx.arc(gaugeX, gaugeY, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this._dimColor('#333', ambient);
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // Needle — oscillates
    const needleAngle = Math.sin(t * 1.5) * 0.8 + 0.8;
    ctx.strokeStyle = '#cc2222';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(gaugeX, gaugeY);
    ctx.lineTo(gaugeX + Math.cos(needleAngle) * 2.5, gaugeY - Math.sin(needleAngle) * 2.5);
    ctx.stroke();

    // Lightning bolt symbol on the left face
    const boltX = Math.floor(x - 10);
    const boltY = Math.floor(y + th - bodyH + 12);
    ctx.strokeStyle = nightFactor > 0.3 ? '#ffee44' : this._dimColor('#ffdd00', ambient);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(boltX + 3, boltY);
    ctx.lineTo(boltX, boltY + 6);
    ctx.lineTo(boltX + 4, boltY + 6);
    ctx.lineTo(boltX + 1, boltY + 13);
    ctx.lineTo(boltX + 5, boltY + 6);
    ctx.lineTo(boltX + 2, boltY + 6);
    ctx.lineTo(boltX + 5, boltY);
    ctx.stroke();

    // Windows — warm orange glow at night
    const winCount = Math.min(level + 1, 4);
    for (let i = 0; i < winCount; i++) {
      const winY = y + th - bodyH + 6;
      const rowProgress = (winY - (y + th - bodyH)) / (bodyH || 1);
      const isoShift = rowProgress * (tw / 4);
      const wx = Math.floor(x + 3 + i * 6 + isoShift);
      const wy = Math.floor(winY);
      const lit = nightFactor > 0.3;
      ctx.fillStyle = lit ? '#ffcc66' : this._dimColor('#997744', ambient);
      ctx.fillRect(wx, wy, 4, 4);
      if (lit) {
        ctx.fillStyle = `rgba(255,200,100,${nightFactor * 0.3})`;
        ctx.fillRect(wx - 1, wy - 1, 6, 6);
      }
    }

    // Steam valve burst — periodic hiss from side pipe (level 3+)
    if (level >= 3) {
      const svT = building.totalTime || 0;
      const svX = Math.floor(x - tw / 2 - 3);
      const svY = Math.floor(y + th - bodyH + 12);
      // Pipe stub
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(svX, svY, 3, 2);
      // Valve wheel
      ctx.fillStyle = this._dimColor('#cc4444', ambient);
      ctx.fillRect(svX - 1, svY - 1, 2, 1);
      // Steam burst on cycle (every 5 seconds, lasts 2 seconds)
      const svCycle = (svT * 0.8) % 5;
      if (svCycle < 2) {
        const svAlpha = 0.3 * Math.sin(svCycle * Math.PI / 2);
        for (let si = 0; si < 3; si++) {
          const sDrift = Math.sin(svT * 5 + si * 2.3) * 2;
          const sRise = si * 3 + svCycle * 4;
          ctx.fillStyle = `rgba(220, 230, 240, ${Math.max(0, svAlpha - si * 0.08)})`;
          ctx.fillRect(Math.floor(svX - 2 + sDrift), Math.floor(svY - sRise), 2, 1);
        }
      }
    }

    // Warning siren beacon on roof (level 4+) — rotating amber glow
    if (level >= 4) {
      const sirenT = building.totalTime || 0;
      const sirenX = Math.floor(x - 4);
      const sirenBaseY = Math.floor(y - bodyH - 1);
      // Mount post
      ctx.fillStyle = this._dimColor('#666', ambient);
      ctx.fillRect(sirenX, sirenBaseY, 2, 3);
      // Beacon bulb — rotates between bright and dim
      const sirenPhase = (sirenT * 2.5) % 1;
      const sirenBright = sirenPhase < 0.5 ? sirenPhase * 2 : (1 - sirenPhase) * 2;
      ctx.fillStyle = `rgba(255, 180, 30, ${0.3 + sirenBright * 0.7})`;
      ctx.fillRect(sirenX - 1, sirenBaseY - 2, 4, 2);
      // Glow halo when bright
      if (sirenBright > 0.5) {
        ctx.save();
        ctx.globalAlpha = sirenBright * 0.25;
        ctx.fillStyle = '#ffaa22';
        ctx.beginPath();
        ctx.arc(sirenX + 1, sirenBaseY - 1, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // ── Cooling tower with rising steam (level 4+) ──
    if (level >= 4) {
      const ctT = building.totalTime || 0;
      const ctX = Math.floor(x + tw / 2 - 2);
      const ctBaseY = Math.floor(y - bodyH + 4);
      const ctH = 14;
      // Hyperbolic tower shape — wider at top and bottom, narrow in middle
      ctx.fillStyle = this._dimColor('#bbbbaa', ambient);
      ctx.fillRect(ctX - 3, ctBaseY - ctH, 7, 3);       // wide top rim
      ctx.fillRect(ctX - 2, ctBaseY - ctH + 3, 5, 4);   // narrow middle
      ctx.fillRect(ctX - 3, ctBaseY - ctH + 7, 7, 4);   // wider base
      // Dark opening at top
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(ctX - 1, ctBaseY - ctH, 3, 1);
      // Rising steam wisps
      for (let si = 0; si < 3; si++) {
        const stPhase = (ctT * 1.5 + si * 1.2) % 3;
        if (stPhase < 2) {
          const stAlpha = 0.3 - stPhase * 0.14;
          const stX = ctX + Math.sin(ctT * 2 + si * 2.1) * (1 + stPhase * 2);
          const stY = ctBaseY - ctH - stPhase * 6;
          const stSize = 2 + stPhase * 1.5;
          ctx.fillStyle = `rgba(220, 220, 230, ${Math.max(0, stAlpha)})`;
          ctx.fillRect(Math.floor(stX), Math.floor(stY), Math.floor(stSize), 2);
        }
      }
    }

    // Conveyor belt with cargo at base (level 3+)
    if (level >= 3) {
      const cvT = building.totalTime || 0;
      const cvX = Math.floor(x - tw / 2 + 2);
      const cvY = Math.floor(y + th - 2);
      // Belt track
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(cvX, cvY, 12, 2);
      // Belt rollers (moving dots)
      ctx.fillStyle = this._dimColor('#666', ambient);
      for (let ri = 0; ri < 4; ri++) {
        const rollX = cvX + ((cvT * 6 + ri * 3) % 12);
        ctx.fillRect(Math.floor(rollX), cvY + 1, 1, 1);
      }
      // Cargo boxes sliding along
      const cargoOff = (cvT * 4) % 14;
      if (cargoOff < 10) {
        ctx.fillStyle = this._dimColor('#886633', ambient);
        ctx.fillRect(Math.floor(cvX + cargoOff), cvY - 2, 3, 2);
      }
    }

    // ── Security chain-link fence around base ──
    const fnY = Math.floor(y + th + 1);
    const fnLeft = Math.floor(x - tw / 2 - 4);
    const fnRight = Math.floor(x + tw / 2 + 4);
    const fnH = 5;
    // Fence posts
    ctx.fillStyle = this._dimColor('#777', ambient);
    for (let fp = fnLeft; fp <= fnRight; fp += 6) {
      ctx.fillRect(fp, fnY - fnH, 1, fnH);
    }
    // Wire mesh (horizontal lines)
    ctx.strokeStyle = this._dimColor('#999', ambient);
    ctx.lineWidth = 0.5;
    for (let fh = 1; fh < fnH; fh += 2) {
      ctx.beginPath();
      ctx.moveTo(fnLeft, fnY - fh);
      ctx.lineTo(fnRight, fnY - fh);
      ctx.stroke();
    }
    // Yellow hazard band on top rail
    ctx.fillStyle = this._dimColor('#ddcc00', ambient);
    ctx.fillRect(fnLeft, fnY - fnH, fnRight - fnLeft, 1);

    // Hazard warning sign on fence (level 2+)
    if (level >= 2) {
      const hsX = Math.floor(fnLeft + 4);
      const hsY = Math.floor(fnY - fnH - 1);
      // Yellow triangle background
      ctx.fillStyle = this._dimColor('#ffcc00', ambient);
      ctx.beginPath();
      ctx.moveTo(hsX + 3, hsY - 5);
      ctx.lineTo(hsX, hsY);
      ctx.lineTo(hsX + 6, hsY);
      ctx.closePath();
      ctx.fill();
      // Black border
      ctx.strokeStyle = this._dimColor('#222', ambient);
      ctx.lineWidth = 0.5;
      ctx.stroke();
      // Lightning bolt symbol (black)
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(hsX + 3, hsY - 3, 1, 2);
      ctx.fillRect(hsX + 2, hsY - 1, 1, 1);
    }

    // ── External pipe network on wall (level 3+) ──
    if (level >= 3) {
      const ppX = Math.floor(x + tw / 2 - 1);
      const ppY = Math.floor(y - bodyH + 4);
      const ppH = Math.floor(bodyH * 0.6);
      // Vertical main pipe
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(ppX, ppY, 2, ppH);
      // Horizontal branch pipes (2-3)
      const branches = Math.min(3, Math.floor(level / 2));
      for (let bi = 0; bi < branches; bi++) {
        const bpy = ppY + 3 + bi * Math.floor(ppH / 3);
        ctx.fillRect(ppX - 4, bpy, 4, 1);
        // Elbow joint
        ctx.fillStyle = this._dimColor('#777', ambient);
        ctx.fillRect(ppX - 4, bpy - 1, 2, 1);
        ctx.fillStyle = this._dimColor('#888', ambient);
      }
      // Valve wheel on main pipe
      ctx.fillStyle = this._dimColor('#cc4444', ambient);
      ctx.fillRect(ppX - 1, ppY + 2, 1, 1);
      ctx.fillRect(ppX + 2, ppY + 2, 1, 1);
      ctx.fillStyle = this._dimColor('#aa3333', ambient);
      ctx.fillRect(ppX, ppY + 1, 2, 1);
    }

    // ── Electric meter on wall (level 3+) ──
    if (level >= 3) {
      const emX = Math.floor(x - tw / 2 - 2);
      const emY = Math.floor(y - bodyH * 0.5);
      const emT = building.totalTime || 0;
      // Meter box
      ctx.fillStyle = this._dimColor('#777', ambient);
      ctx.fillRect(emX, emY, 4, 5);
      // Glass face
      ctx.fillStyle = this._dimColor('#aabbcc', ambient);
      ctx.fillRect(emX + 1, emY + 1, 2, 2);
      // Spinning disc (speed proportional to level)
      const discPhase = (emT * level * 0.5) % 2;
      const discX = emX + 1 + (discPhase < 1 ? discPhase : 2 - discPhase);
      ctx.fillStyle = this._dimColor('#222', ambient);
      ctx.fillRect(Math.floor(discX), emY + 2, 1, 1);
      // Dial readout
      ctx.fillStyle = this._dimColor('#333', ambient);
      ctx.fillRect(emX + 1, emY + 3, 2, 1);
    }

    // Smokestacks — 2 to 3 cylinders on top
    const stackCount = level >= 4 ? 3 : 2;
    const stackPositions = [
      { sx: x - 8, sy: y - bodyH },
      { sx: x + 6, sy: y - bodyH },
      { sx: x - 1, sy: y - bodyH - 3 },
    ];

    for (let s = 0; s < stackCount; s++) {
      const sp = stackPositions[s];
      const stackH = 12 + level * 2;

      // Stack body (cylinder represented as a thin rect)
      ctx.fillStyle = this._dimColor('#888888', ambient);
      ctx.fillRect(Math.floor(sp.sx) - 2, Math.floor(sp.sy) - stackH, 5, stackH);
      // Stack top cap
      ctx.fillStyle = this._dimColor('#999999', ambient);
      ctx.fillRect(Math.floor(sp.sx) - 3, Math.floor(sp.sy) - stackH - 2, 7, 3);

      // Animated smoke puffs — white/grey, kid-friendly (not polluting!)
      for (let p = 0; p < 4; p++) {
        const puffAge = ((t * 0.8 + s * 1.3 + p * 0.9) % 3.5) / 3.5; // 0 to 1 lifecycle
        const puffX = sp.sx + Math.sin(t * 1.2 + p * 2.5 + s) * (3 + puffAge * 4);
        const puffY = sp.sy - stackH - 4 - puffAge * 20;
        const puffAlpha = Math.max(0, 0.5 - puffAge * 0.55);
        const puffSize = 2 + puffAge * 4;
        ctx.beginPath();
        ctx.arc(Math.floor(puffX), Math.floor(puffY), puffSize, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(220,220,230,${puffAlpha})`;
        ctx.fill();
      }

      // Smoke rings — occasional circle outlines that float upward
      const ringPhase = ((t * 0.4 + s * 2.3) % 5) / 5;
      if (ringPhase < 0.8) {
        const ringR = 3 + ringPhase * 8;
        const ringY = sp.sy - stackH - 6 - ringPhase * 30;
        const ringAlpha = Math.max(0, 0.35 - ringPhase * 0.4);
        ctx.beginPath();
        ctx.ellipse(Math.floor(sp.sx), Math.floor(ringY), ringR, ringR * 0.4, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(200,200,210,${ringAlpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Glowing embers floating from stacks at night
    if (nightFactor > 0.3) {
      for (let s = 0; s < stackCount; s++) {
        const sp = stackPositions[s];
        const stackH = 12 + level * 2;
        for (let ei = 0; ei < 3; ei++) {
          const ePhase = (t * 0.6 + s * 1.7 + ei * 1.1) % 3;
          const ep = ePhase / 3;
          const ex = sp.sx + Math.sin(t * 0.8 + ei * 2 + s) * (2 + ep * 6);
          const ey = sp.sy - stackH - 4 - ep * 25;
          const ea = nightFactor * Math.max(0, 0.7 - ep * 0.8);
          ctx.save();
          ctx.fillStyle = ei % 2 === 0 ? '#ff6622' : '#ff9944';
          ctx.shadowColor = '#ff4400';
          ctx.shadowBlur = 3;
          ctx.globalAlpha = ea;
          ctx.fillRect(Math.floor(ex), Math.floor(ey), 1, 1);
          ctx.restore();
        }
      }
    }

    // Electrical sparks at the top — tiny yellow dots that flash
    const sparkCount = level >= 3 ? 4 : 2;
    for (let i = 0; i < sparkCount; i++) {
      const sparkPhase = t * 8 + i * 3.7;
      const sparkVisible = Math.sin(sparkPhase) > 0.6; // flashing effect
      if (sparkVisible) {
        const sparkX = x + Math.sin(sparkPhase * 0.7 + i) * 12;
        const sparkY = y - bodyH - 6 - Math.abs(Math.sin(sparkPhase * 1.3 + i * 2)) * 4;
        const sparkAlpha = nightFactor > 0.3 ? 0.9 : 0.5;
        ctx.fillStyle = `rgba(255,255,100,${sparkAlpha})`;
        ctx.fillRect(Math.floor(sparkX), Math.floor(sparkY), 2, 2);
      }
    }

    // Steam whistle blast — periodic short burst
    const whistleCycle = t % 8;
    if (whistleCycle < 0.8) {
      const wAlpha = (1 - whistleCycle / 0.8) * 0.5;
      const wX = Math.floor(x + 2);
      const wY = Math.floor(y - bodyH - 6);
      // Whistle nozzle
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(wX, wY + 2, 2, 2);
      // Burst dots
      ctx.fillStyle = `rgba(230, 230, 240, ${wAlpha})`;
      for (let wi = 0; wi < 3; wi++) {
        const wRise = whistleCycle * 10 + wi * 3;
        const wDrift = Math.sin(t * 5 + wi) * 2;
        ctx.fillRect(Math.floor(wX + wDrift), Math.floor(wY - wRise), 2, 1);
      }
    }

    // Cooling tower steam column — wide billowing steam from main body
    const ctSteamX = x;
    const ctSteamY = y - bodyH;
    const ctPulse = 0.7 + Math.sin(t * 0.8) * 0.3;
    ctx.save();
    for (let ci = 0; ci < 5; ci++) {
      const cAge = ((t * 0.5 + ci * 0.7) % 4) / 4;
      const cDrift = Math.sin(t * 0.6 + ci * 2.3) * (4 + cAge * 8);
      const cRise = cAge * 35;
      const cSize = 4 + cAge * 6;
      const cAlpha = Math.max(0, 0.3 * ctPulse - cAge * 0.35);
      if (cAlpha > 0.01) {
        ctx.globalAlpha = cAlpha;
        ctx.fillStyle = '#dde0e6';
        ctx.beginPath();
        ctx.arc(Math.floor(ctSteamX + cDrift), Math.floor(ctSteamY - cRise), cSize, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ════════════════════════════════════════════════
  // WATER TOWER — tall stilts supporting a round tank — "Buttons" Boris
  // ════════════════════════════════════════════════
  _drawWaterTower(ctx, x, y, tw, th, height, colors, building) {
    const level = building.level;
    const { ambient, nightFactor } = this._getAmbient();
    const t = building.totalTime || 0;

    const tankH = height * 0.4;
    const legH = height * 0.6;
    const tankTop = y - height;
    const tankBottom = y - legH;
    const tankWidth = tw * 0.55;

    // Legs / stilts — 4 thin lines converging toward the bottom
    ctx.strokeStyle = this._dimColor('#667788', ambient);
    ctx.lineWidth = 2;
    // Front-left leg
    ctx.beginPath();
    ctx.moveTo(Math.floor(x - tankWidth * 0.4), Math.floor(tankBottom));
    ctx.lineTo(Math.floor(x - 6), Math.floor(y + th * 0.4));
    ctx.stroke();
    // Front-right leg
    ctx.beginPath();
    ctx.moveTo(Math.floor(x + tankWidth * 0.4), Math.floor(tankBottom));
    ctx.lineTo(Math.floor(x + 6), Math.floor(y + th * 0.4));
    ctx.stroke();
    // Back-left leg
    ctx.beginPath();
    ctx.moveTo(Math.floor(x - tankWidth * 0.3), Math.floor(tankBottom + 2));
    ctx.lineTo(Math.floor(x - 3), Math.floor(y + th * 0.5));
    ctx.stroke();
    // Back-right leg
    ctx.beginPath();
    ctx.moveTo(Math.floor(x + tankWidth * 0.3), Math.floor(tankBottom + 2));
    ctx.lineTo(Math.floor(x + 3), Math.floor(y + th * 0.5));
    ctx.stroke();

    // Cross braces on the legs
    ctx.strokeStyle = this._dimColor('#556677', ambient);
    ctx.lineWidth = 1;
    const braceY = tankBottom + legH * 0.4;
    ctx.beginPath();
    ctx.moveTo(Math.floor(x - 5), Math.floor(braceY));
    ctx.lineTo(Math.floor(x + 5), Math.floor(braceY));
    ctx.stroke();

    // Tank body — cylindrical look (ellipse top + rect body + ellipse bottom)
    const tankCX = x;

    // Tank main body (isometric box-like, wider than legs)
    ctx.fillStyle = colors[0];
    ctx.fillRect(Math.floor(tankCX - tankWidth * 0.5), Math.floor(tankTop), Math.floor(tankWidth), Math.floor(tankH));

    // Tank top ellipse
    ctx.beginPath();
    ctx.ellipse(Math.floor(tankCX), Math.floor(tankTop), Math.floor(tankWidth * 0.5), Math.floor(tankH * 0.15), 0, 0, Math.PI * 2);
    ctx.fillStyle = colors[0];
    ctx.fill();
    ctx.strokeStyle = colors[2];
    ctx.lineWidth = 1;
    ctx.stroke();

    // Weather vane on top — spinning arrow
    const vaneAngle = t * 0.8 + Math.sin(t * 0.3) * 1.5;
    const vaneX = Math.floor(tankCX);
    const vaneBaseY = Math.floor(tankTop - 2);
    // Pole
    ctx.fillStyle = this._dimColor('#888', ambient);
    ctx.fillRect(vaneX, vaneBaseY - 6, 1, 6);
    // Arrow — rotates with wind
    const arrowDx = Math.cos(vaneAngle) * 4;
    const arrowDy = Math.sin(vaneAngle) * 1.5;
    ctx.strokeStyle = this._dimColor('#333', ambient);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(vaneX - arrowDx, Math.floor(vaneBaseY - 7 - arrowDy));
    ctx.lineTo(vaneX + arrowDx, Math.floor(vaneBaseY - 7 + arrowDy));
    ctx.stroke();
    // Arrowhead
    ctx.fillStyle = this._dimColor('#cc3333', ambient);
    ctx.fillRect(Math.floor(vaneX + arrowDx - 1), Math.floor(vaneBaseY - 8 + arrowDy), 2, 2);

    // Tank bottom ellipse
    ctx.beginPath();
    ctx.ellipse(Math.floor(tankCX), Math.floor(tankBottom), Math.floor(tankWidth * 0.5), Math.floor(tankH * 0.15), 0, 0, Math.PI * 2);
    ctx.fillStyle = colors[1];
    ctx.fill();

    // Left shade on tank (darker side)
    ctx.fillStyle = colors[2];
    ctx.fillRect(Math.floor(tankCX - tankWidth * 0.5), Math.floor(tankTop + 2), Math.floor(tankWidth * 0.2), Math.floor(tankH - 4));

    // Water level bands (horizontal blue stripes on tank)
    for (let i = 0; i < 3; i++) {
      const bandY = Math.floor(tankTop + tankH * 0.25 + i * (tankH * 0.2));
      ctx.fillStyle = this._dimColor('#66bbff', ambient * 0.8);
      ctx.fillRect(Math.floor(tankCX - tankWidth * 0.4), bandY, Math.floor(tankWidth * 0.8), 1);
    }

    // Rust stain — weathered orange-brown streaks on tank face
    const rustSeed = (building.windowSeed || 0.5) * 7;
    for (let ri = 0; ri < 3; ri++) {
      const rustX = Math.floor(tankCX - tankWidth * 0.3 + ((rustSeed + ri * 3.7) % 1) * tankWidth * 0.5);
      const rustY = Math.floor(tankTop + tankH * 0.4 + ri * (tankH * 0.15));
      const rustW = 2 + Math.floor(((rustSeed + ri * 1.3) % 1) * 3);
      const rustH = Math.floor(tankH * 0.2 + ri * 2);
      ctx.fillStyle = `rgba(160, 90, 40, ${0.12 + ri * 0.04})`;
      ctx.fillRect(rustX, rustY, rustW, rustH);
      // Drip tail below stain
      ctx.fillStyle = `rgba(140, 80, 35, ${0.08 + ri * 0.03})`;
      ctx.fillRect(rustX + 1, rustY + rustH, 1, Math.floor(rustH * 0.5));
    }

    // Water level indicator gauge on tank side — slowly rises and falls
    const wlT = building.totalTime || 0;
    const waterLevel = 0.4 + Math.sin(wlT * 0.15) * 0.3; // 0.1 to 0.7
    const indicX = Math.floor(tankCX + tankWidth * 0.5 + 2);
    const indicTop = Math.floor(tankTop + 2);
    const indicH = Math.floor(tankH - 4);
    // Gauge background
    ctx.fillStyle = this._dimColor('#444', ambient);
    ctx.fillRect(indicX, indicTop, 2, indicH);
    // Filled portion (blue)
    const fillH = Math.floor(waterLevel * indicH);
    ctx.fillStyle = this._dimColor('#3399ff', ambient);
    ctx.fillRect(indicX, indicTop + indicH - fillH, 2, fillH);
    // Tick marks
    ctx.fillStyle = this._dimColor('#888', ambient);
    ctx.fillRect(indicX + 2, indicTop, 1, 1);
    ctx.fillRect(indicX + 2, indicTop + Math.floor(indicH / 2), 1, 1);
    ctx.fillRect(indicX + 2, indicTop + indicH - 1, 1, 1);

    // Water shimmer/ripple on the tank surface
    const shimmerCount = 3;
    for (let i = 0; i < shimmerCount; i++) {
      const shimmerPhase = t * 1.5 + i * 2.1;
      const shimmerX = tankCX + Math.sin(shimmerPhase) * (tankWidth * 0.3);
      const shimmerY = tankTop + tankH * 0.3 + Math.sin(shimmerPhase * 0.7 + i) * (tankH * 0.15);
      const shimmerAlpha = 0.15 + 0.1 * Math.sin(shimmerPhase * 2);
      ctx.fillStyle = `rgba(180,220,255,${shimmerAlpha})`;
      ctx.fillRect(Math.floor(shimmerX) - 2, Math.floor(shimmerY), 5, 1);
    }

    // Animated water drip from the bottom of the tank
    const dripCycle = (t * 1.2) % 2.0;
    if (dripCycle < 1.5) {
      const dripProgress = dripCycle / 1.5;
      const dripY = tankBottom + dripProgress * 15;
      const dripAlpha = Math.max(0, 1.0 - dripProgress);
      const dripSize = 2 - dripProgress * 0.8;
      ctx.beginPath();
      ctx.arc(Math.floor(tankCX), Math.floor(dripY), Math.max(0.5, dripSize), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(100,180,255,${dripAlpha * 0.7})`;
      ctx.fill();
    }

    // Second drip offset by half cycle
    const dripCycle2 = ((t * 1.2) + 1.0) % 2.0;
    if (dripCycle2 < 1.5) {
      const dripProgress2 = dripCycle2 / 1.5;
      const dripY2 = tankBottom + dripProgress2 * 15;
      const dripAlpha2 = Math.max(0, 1.0 - dripProgress2);
      const dripSize2 = 1.5 - dripProgress2 * 0.6;
      ctx.beginPath();
      ctx.arc(Math.floor(tankCX + 3), Math.floor(dripY2), Math.max(0.5, dripSize2), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(100,180,255,${dripAlpha2 * 0.5})`;
      ctx.fill();
    }

    // At night: moonlight reflection on the tank — blue glow
    if (nightFactor > 0.3) {
      const glowAlpha = nightFactor * 0.15;
      ctx.fillStyle = `rgba(150,200,255,${glowAlpha})`;
      ctx.fillRect(Math.floor(tankCX - tankWidth * 0.3), Math.floor(tankTop + 2), Math.floor(tankWidth * 0.3), Math.floor(tankH * 0.5));
      // Highlight spot
      ctx.beginPath();
      ctx.arc(Math.floor(tankCX - tankWidth * 0.1), Math.floor(tankTop + tankH * 0.3), 3, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(200,230,255,${nightFactor * 0.25})`;
      ctx.fill();
    }

    // Bird nest on tank rim (daytime)
    if (this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.5) {
      const nestX = Math.floor(tankCX + tankWidth * 0.35);
      const nestY = Math.floor(tankTop - 1);
      // Nest (twigs)
      ctx.fillStyle = '#886644';
      ctx.fillRect(nestX - 2, nestY, 4, 2);
      ctx.fillRect(nestX - 1, nestY + 2, 2, 1);
      // Eggs/chicks (2 tiny dots)
      ctx.fillStyle = '#eeeecc';
      ctx.fillRect(nestX - 1, nestY, 1, 1);
      ctx.fillRect(nestX + 1, nestY, 1, 1);
    }

    // Owl perched on tank rim at night
    if (this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() < 0.4) {
      const owlNF = 1 - this.game.dayNightCycle.getAmbientLight();
      const owlX = Math.floor(tankCX - tankWidth * 0.3);
      const owlY = Math.floor(tankTop - 3);
      // Body
      ctx.fillStyle = '#665544';
      ctx.fillRect(owlX, owlY, 3, 3);
      // Head (wider)
      ctx.fillStyle = '#776655';
      ctx.fillRect(owlX - 1, owlY - 2, 5, 2);
      // Ear tufts
      ctx.fillRect(owlX - 1, owlY - 3, 1, 1);
      ctx.fillRect(owlX + 3, owlY - 3, 1, 1);
      // Glowing eyes
      const owlBlink = Math.sin((building.totalTime || 0) * 0.8) > -0.9;
      if (owlBlink) {
        ctx.fillStyle = `rgba(255, 220, 50, ${owlNF * 0.8})`;
        ctx.fillRect(owlX, owlY - 2, 1, 1);
        ctx.fillRect(owlX + 2, owlY - 2, 1, 1);
      }
    }

    // Water droplet detail on the front of the tank
    const dropX = Math.floor(tankCX + 2);
    const dropY = Math.floor(tankTop + tankH * 0.5);
    ctx.fillStyle = this._dimColor('#88ccff', ambient);
    ctx.beginPath();
    ctx.moveTo(dropX, dropY - 3);
    ctx.lineTo(dropX - 2, dropY + 1);
    ctx.arc(dropX, dropY + 1, 2, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // ── Pressure gauge on tank body ──
    const pgX = Math.floor(tankCX - tankWidth * 0.4);
    const pgY = Math.floor(tankTop + tankH * 0.4);
    // Gauge face
    ctx.fillStyle = this._dimColor('#eeeecc', ambient);
    ctx.beginPath();
    ctx.arc(pgX, pgY, 3, 0, Math.PI * 2);
    ctx.fill();
    // Rim
    ctx.strokeStyle = this._dimColor('#666', ambient);
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // Needle — oscillates slowly
    const pgAngle = Math.sin((building.totalTime || 0) * 0.8) * 0.6 + 0.9;
    ctx.strokeStyle = '#cc2222';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(pgX, pgY);
    ctx.lineTo(Math.floor(pgX + Math.cos(pgAngle) * 2.5), Math.floor(pgY - Math.sin(pgAngle) * 2.5));
    ctx.stroke();

    // ── Graffiti tag on tank body ──
    {
      const gfX = Math.floor(tankCX + tankWidth * 0.15);
      const gfY = Math.floor(tankTop + tankH * 0.3);
      const gfColors = ['#ff4466', '#44aaff', '#44ff88'];
      const gfColor = gfColors[building.variant || 0];
      // Abstract tag shape (small pixel art)
      ctx.fillStyle = this._dimColor(gfColor, ambient);
      ctx.fillRect(gfX, gfY, 1, 3);
      ctx.fillRect(gfX + 1, gfY, 2, 1);
      ctx.fillRect(gfX + 2, gfY + 1, 1, 2);
      ctx.fillRect(gfX + 3, gfY, 1, 3);
      // Drip
      ctx.fillRect(gfX + 1, gfY + 3, 1, 1);
    }

    // Maintenance ladder on front-right leg
    ctx.strokeStyle = this._dimColor('#667788', ambient);
    ctx.lineWidth = 0.5;
    const ladderTopY = Math.floor(tankBottom + 2);
    const ladderBotY = Math.floor(y + th * 0.4 - 2);
    const ladderX = Math.floor(x + 7);
    // Side rails
    ctx.beginPath();
    ctx.moveTo(ladderX, ladderTopY);
    ctx.lineTo(ladderX + 1, ladderBotY);
    ctx.moveTo(ladderX + 3, ladderTopY);
    ctx.lineTo(ladderX + 4, ladderBotY);
    ctx.stroke();
    // Rungs
    const rungCount = Math.floor((ladderBotY - ladderTopY) / 4);
    for (let ri = 0; ri < rungCount; ri++) {
      const rungY = Math.floor(ladderTopY + ri * 4);
      const rungShift = (ri / rungCount) * 1;
      ctx.beginPath();
      ctx.moveTo(ladderX + rungShift, rungY);
      ctx.lineTo(ladderX + 3 + rungShift, rungY);
      ctx.stroke();
    }

    // Drip puddle at ground level — glistening wet spot beneath tower
    const puddleX = Math.floor(tankCX);
    const puddleY = Math.floor(y + th * 0.45);
    ctx.fillStyle = `rgba(80, 140, 200, 0.25)`;
    ctx.beginPath();
    ctx.ellipse(puddleX, puddleY, 5, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Glisten highlight
    const glistenAlpha = 0.15 + 0.1 * Math.sin(t * 3);
    ctx.fillStyle = `rgba(200, 230, 255, ${glistenAlpha})`;
    ctx.fillRect(puddleX - 1, puddleY - 1, 2, 1);

    // Overflow drips during rain — water cascading down one side
    const wtRain = this.game.weather && this.game.weather.state === 'rain';
    if (wtRain) {
      ctx.fillStyle = 'rgba(100, 180, 255, 0.4)';
      for (let oi = 0; oi < 4; oi++) {
        const oPhase = ((t * 1.5 + oi * 0.8) % 2) / 2;
        const oY = tankTop + tankH * 0.8 + oPhase * (legH * 0.6);
        const oAlpha = Math.max(0, 0.4 - oPhase * 0.4);
        const oX = tankCX + tankWidth * 0.35 + Math.sin(t + oi * 1.3) * 1;
        ctx.globalAlpha = oAlpha;
        ctx.fillRect(Math.floor(oX), Math.floor(oY), 1, 2);
      }
      ctx.globalAlpha = 1;
    }

    // Wind indicator on top of water tower
    const windT = building.totalTime || 0;
    const windAngle = Math.sin(windT * 0.4) * 0.6 + Math.sin(windT * 1.1) * 0.3;
    const poleTopY = Math.floor(tankTop - 4);
    // Pole
    ctx.fillStyle = this._dimColor('#888', ambient);
    ctx.fillRect(Math.floor(tankCX), poleTopY - 6, 1, 6);
    // Arrow pointing in wind direction
    const arrowLen = 5;
    const ax = Math.cos(windAngle) * arrowLen;
    const ay = Math.sin(windAngle) * arrowLen * 0.3;
    ctx.strokeStyle = this._dimColor('#cc5500', ambient);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.floor(tankCX - ax), Math.floor(poleTopY - 6 - ay));
    ctx.lineTo(Math.floor(tankCX + ax), Math.floor(poleTopY - 6 + ay));
    ctx.stroke();
    // Arrow head
    ctx.fillStyle = this._dimColor('#cc5500', ambient);
    ctx.beginPath();
    ctx.moveTo(Math.floor(tankCX + ax), Math.floor(poleTopY - 6 + ay));
    ctx.lineTo(Math.floor(tankCX + ax * 0.6 - ay * 0.5), Math.floor(poleTopY - 6 + ay * 0.6 - ax * 0.1));
    ctx.lineTo(Math.floor(tankCX + ax * 0.6 + ay * 0.5), Math.floor(poleTopY - 6 + ay * 0.6 + ax * 0.1));
    ctx.closePath();
    ctx.fill();

    // Bird nest on tank rim (level 3+, daytime)
    if (level >= 3 && nightFactor < 0.3) {
      const bnX = Math.floor(tankCX - tankWidth * 0.3);
      const bnY = Math.floor(tankTop + 1);
      // Nest (brown twig mass)
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(bnX, bnY, 5, 2);
      ctx.fillRect(bnX - 1, bnY + 1, 1, 1);
      ctx.fillRect(bnX + 5, bnY + 1, 1, 1);
      // Bird sitting in nest
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(bnX + 1, bnY - 2, 3, 2);
      // Beak
      ctx.fillStyle = this._dimColor('#cc8800', ambient);
      ctx.fillRect(bnX + 4, bnY - 1, 1, 1);
      // Eye
      ctx.fillStyle = this._dimColor('#eee', ambient);
      ctx.fillRect(bnX + 3, bnY - 2, 1, 1);
    }
  }

  // ── Standard window grid — used by types that don't fully customize ── Sam
  drawWindows(x, y, tw, th, height, side, building) {
    const { ctx } = this;
    const windowRows = Math.floor(height / 15);
    const windowCols = 2;

    for (let row = 0; row < windowRows; row++) {
      for (let col = 0; col < windowCols; col++) {
        const wy = y + th - height + 8 + row * 14;
        let wx;

        const rowProgress = (wy - (y + th - height)) / (height || 1);
        const isoShift = rowProgress * (tw / 4);

        if (side === 'right') {
          wx = x + 5 + col * 8 + isoShift;
        } else {
          wx = x - 5 - col * 8 - isoShift;
        }

        const windowId = row * 7 + col * 13 + (side === 'right' ? 0 : 100);
        const hash = (windowId * 31 + building.windowFlipGeneration * 17 + Math.floor(building.windowSeed)) % 5;
        const lit = hash !== 0;

        const ambient = this.game.dayNightCycle ? this.game.dayNightCycle.getAmbientLight() : 0.5;
        const nightFactor = 1 - ambient;

        // Staggered turn-on: each window has a unique threshold so they
        // flicker on individually at dusk and off at dawn
        const winSeed = (windowId * 31 + Math.floor(building.windowSeed) * 13) % 100;
        const threshold = 0.2 + (winSeed / 100) * 0.35; // range 0.2-0.55
        const isNightLit = nightFactor > threshold;

        if (lit) {
          if (isNightLit) {
            const warmColors = ['#ffee88', '#ffdd44', '#ffcc33', '#ffffaa'];
            const colorIdx = (windowId + building.windowFlipGeneration) % warmColors.length;
            ctx.fillStyle = warmColors[colorIdx];
          } else {
            ctx.fillStyle = '#8899aa';
          }
        } else {
          ctx.fillStyle = isNightLit ? '#1a2233' : '#667788';
        }
        ctx.fillRect(Math.floor(wx) - 2, Math.floor(wy), 4, 6);

        if (lit && isNightLit) {
          ctx.fillStyle = `rgba(255,255,200,${nightFactor * 0.4})`;
          ctx.fillRect(Math.floor(wx) - 3, Math.floor(wy) - 1, 6, 8);
          ctx.fillStyle = '#ffffffaa';
          ctx.fillRect(Math.floor(wx) - 2, Math.floor(wy), 1, 1);
        }
      }
    }
  }

  // Multiply a hex color by a scalar (for ambient lighting). Quick and dirty. — Sam
  // ════════════════════════════════════════════════
  // LIGHTHOUSE — red/white striped tower, rotating beam — "Ship It" Sam
  // ════════════════════════════════════════════════
  _drawLighthouse(ctx, x, y, tw, th, height, colors, building) {
    const { ambient, nightFactor } = this._getAmbient();
    const t = building.totalTime || 0;
    const baseH = 8;
    this._drawIsoBox(ctx, x, y, tw, th, baseH, [
      this._dimColor('#555555', ambient), this._dimColor('#444444', ambient), this._dimColor('#333333', ambient),
    ]);
    const towerW = 14;
    const towerTopW = 10;
    const towerH = height - baseH - 12;
    const towerBase = y - baseH;
    const stripeCount = 6;
    const stripeH = towerH / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const sy = towerBase - i * stripeH;
      const ratio = i / stripeCount;
      const w = towerW - (towerW - towerTopW) * ratio;
      ctx.fillStyle = (i % 2 === 0) ? this._dimColor('#cc2222', ambient) : this._dimColor('#eeeeee', ambient);
      ctx.fillRect(Math.floor(x - w / 2), Math.floor(sy - stripeH), Math.floor(w), Math.floor(stripeH) + 1);
    }
    // ── Spiral windows ascending the tower ──
    for (let wi = 0; wi < 4; wi++) {
      const wRatio = (wi + 1) / 5;
      const wY = Math.floor(towerBase - wRatio * towerH);
      const wTowerW = towerW - (towerW - towerTopW) * wRatio;
      // Alternate left/right to suggest spiral staircase
      const wSide = wi % 2 === 0 ? 1 : -1;
      const wX = Math.floor(x + wSide * wTowerW * 0.2);
      // Window
      ctx.fillStyle = nightFactor > 0.3 ? '#ffdd66' : this._dimColor('#8899aa', ambient);
      ctx.fillRect(wX, wY, 2, 3);
      // Sill
      ctx.fillStyle = this._dimColor('#888', ambient);
      ctx.fillRect(wX - 1, wY + 3, 4, 1);
    }

    // Crow's nest observation platform (level 2+)
    if (building.level >= 2) {
      const cnY = Math.floor(towerBase - towerH * 0.7);
      const cnTowerW = towerW - (towerW - towerTopW) * 0.7;
      const cnHalfW = Math.floor(cnTowerW / 2 + 3);
      // Platform
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(Math.floor(x - cnHalfW), cnY, cnHalfW * 2, 2);
      // Railing posts
      ctx.fillStyle = this._dimColor('#776633', ambient);
      ctx.fillRect(Math.floor(x - cnHalfW), cnY - 4, 1, 4);
      ctx.fillRect(Math.floor(x + cnHalfW - 1), cnY - 4, 1, 4);
      // Railing bar
      ctx.fillRect(Math.floor(x - cnHalfW), cnY - 4, cnHalfW * 2, 1);
    }

    const lanternY = towerBase - towerH;
    const lanternH = 10;
    ctx.fillStyle = this._dimColor('#333333', ambient);
    ctx.fillRect(Math.floor(x - 7), Math.floor(lanternY - lanternH), 14, lanternH);
    ctx.fillStyle = nightFactor > 0.3 ? '#ffee66' : this._dimColor('#aaddff', ambient);
    ctx.fillRect(Math.floor(x - 5), Math.floor(lanternY - lanternH + 2), 10, lanternH - 4);
    ctx.fillStyle = this._dimColor('#222222', ambient);
    ctx.fillRect(Math.floor(x - 8), Math.floor(lanternY - lanternH - 2), 16, 3);
    const beamAngle = t * 1.5;
    const beamLen = 60 + nightFactor * 60;
    const bx = x;
    const by = lanternY - lanternH + 4;
    ctx.save();

    // Draw cone-shaped beams (two opposite directions)
    const beamSpread = 0.12; // half-angle of cone in radians
    for (let d = 0; d < 2; d++) {
      const angle = beamAngle + d * Math.PI;
      const endX1 = bx + Math.cos(angle - beamSpread) * beamLen;
      const endY1 = by + Math.sin(angle - beamSpread) * beamLen * 0.4;
      const endX2 = bx + Math.cos(angle + beamSpread) * beamLen;
      const endY2 = by + Math.sin(angle + beamSpread) * beamLen * 0.4;

      // Gradient fill for beam cone
      ctx.globalAlpha = 0.08 + nightFactor * 0.25;
      ctx.fillStyle = '#ffffcc';
      ctx.beginPath();
      ctx.moveTo(Math.floor(bx), Math.floor(by));
      ctx.lineTo(Math.floor(endX1), Math.floor(endY1));
      ctx.lineTo(Math.floor(endX2), Math.floor(endY2));
      ctx.closePath();
      ctx.fill();

      // Brighter center line
      ctx.globalAlpha = 0.15 + nightFactor * 0.35;
      ctx.strokeStyle = '#ffffcc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.floor(bx), Math.floor(by));
      ctx.lineTo(Math.floor(bx + Math.cos(angle) * beamLen), Math.floor(by + Math.sin(angle) * beamLen * 0.4));
      ctx.stroke();
    }

    // Lantern glow halo at night
    if (nightFactor > 0.3) {
      ctx.globalAlpha = nightFactor * 0.3;
      ctx.beginPath();
      ctx.arc(Math.floor(bx), Math.floor(by), 8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffee88';
      ctx.shadowColor = '#ffee88';
      ctx.shadowBlur = 15;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Foghorn ripple — concentric sound-wave arcs during rain or night
    const isRainFog = this.game.weather && this.game.weather.state === 'rain';
    if (isRainFog || nightFactor > 0.4) {
      const fhPulse = (t * 0.6) % 3; // 3-second cycle
      if (fhPulse < 1.5) {
        const fhAlpha = (1 - fhPulse / 1.5) * 0.35;
        ctx.strokeStyle = '#ccddee';
        ctx.lineWidth = 1;
        for (let ri = 0; ri < 3; ri++) {
          const rRadius = 6 + fhPulse * 18 + ri * 8;
          const rAlpha = fhAlpha * (1 - ri * 0.3);
          if (rAlpha > 0.02) {
            ctx.globalAlpha = rAlpha;
            ctx.beginPath();
            ctx.arc(Math.floor(bx), Math.floor(by), rRadius, -Math.PI * 0.7, -Math.PI * 0.3);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
    }

    // Lighthouse keeper figure at the base with lantern at night
    if (nightFactor > 0.3) {
      const keepX = Math.floor(bx + 8);
      const keepY = Math.floor(y + th - 3);
      // Body
      ctx.fillStyle = this._dimColor('#334466', ambient);
      ctx.fillRect(keepX, keepY - 4, 2, 4);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(keepX, keepY - 5, 2, 1);
      // Cap
      ctx.fillStyle = this._dimColor('#222244', ambient);
      ctx.fillRect(keepX - 1, keepY - 6, 4, 1);
      // Lantern (warm glow)
      const lanPulse = 0.6 + Math.sin(t * 4) * 0.2;
      ctx.fillStyle = `rgba(255, 200, 80, ${nightFactor * lanPulse})`;
      ctx.fillRect(keepX + 2, keepY - 3, 2, 2);
      // Glow halo
      ctx.save();
      ctx.globalAlpha = nightFactor * lanPulse * 0.25;
      ctx.fillStyle = '#ffcc44';
      ctx.beginPath();
      ctx.arc(keepX + 3, keepY - 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ── Compass rose painted on ground at base ──
    {
      const crX = Math.floor(bx - 12);
      const crY = Math.floor(y + th + 2);
      // Stone circle base
      ctx.fillStyle = this._dimColor('#bbaa99', ambient);
      ctx.fillRect(crX, crY, 7, 4);
      ctx.fillRect(crX + 1, crY - 1, 5, 1);
      ctx.fillRect(crX + 1, crY + 4, 5, 1);
      // Cardinal point arrows (N/S/E/W)
      ctx.fillStyle = this._dimColor('#cc3322', ambient);
      // N arrow (up)
      ctx.fillRect(crX + 3, crY - 1, 1, 1);
      // S arrow (down)
      ctx.fillRect(crX + 3, crY + 4, 1, 1);
      // E arrow (right)
      ctx.fillStyle = this._dimColor('#224488', ambient);
      ctx.fillRect(crX + 7, crY + 2, 1, 1);
      // W arrow (left)
      ctx.fillRect(crX - 1, crY + 2, 1, 1);
      // Center dot
      ctx.fillStyle = this._dimColor('#443322', ambient);
      ctx.fillRect(crX + 3, crY + 2, 1, 1);
    }

    // ── Rowing boat moored at base (level 2+) ──
    if (building.level >= 2) {
      const rbX = Math.floor(x + tw / 2 + 4);
      const rbY = Math.floor(y + th + 1);
      const rbT = building.totalTime || 0;
      const rbBob = Math.sin(rbT * 1.2) * 0.5;
      const rby = Math.floor(rbY + rbBob);
      // Hull
      ctx.fillStyle = this._dimColor('#885522', ambient);
      ctx.fillRect(rbX, rby - 1, 7, 2);
      ctx.fillRect(rbX + 1, rby + 1, 5, 1);
      // Interior
      ctx.fillStyle = this._dimColor('#aa7744', ambient);
      ctx.fillRect(rbX + 1, rby - 1, 5, 1);
      // Oars
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(rbX - 1, rby, 2, 1);
      ctx.fillRect(rbX + 6, rby, 2, 1);
      // Rope to shore
      ctx.fillStyle = this._dimColor('#886644', ambient);
      ctx.fillRect(rbX - 2, rby + 1, 2, 1);
    }

    // Seagull circling the lighthouse
    const gullAngle = t * 0.7;
    const gullRx = 28;
    const gullRy = 10;
    const gullX = Math.floor(bx + Math.cos(gullAngle) * gullRx);
    const gullY = Math.floor(by - 8 + Math.sin(gullAngle) * gullRy);
    const gullWing = Math.abs(Math.sin(t * 6)) * 2;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#eeeeee';
    ctx.fillRect(gullX, gullY, 2, 1); // body
    ctx.fillRect(gullX - 1, Math.floor(gullY - gullWing), 1, 1); // left wing
    ctx.fillRect(gullX + 2, Math.floor(gullY - gullWing), 1, 1); // right wing
    ctx.restore();
  }

  // ════════════════════════════════════════════════
  // FERRIS WHEEL — rotating wheel with colored gondolas — "Ship It" Sam
  // ════════════════════════════════════════════════
  _drawFerrisWheel(ctx, x, y, tw, th, height, colors, building) {
    const { ambient, nightFactor } = this._getAmbient();
    const t = building.totalTime || 0;
    const wcx = x;
    const wcy = y - height + 10;
    const wr = 22;

    // Support legs
    ctx.strokeStyle = this._dimColor('#888888', ambient);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.floor(x - 10), Math.floor(y + th / 2));
    ctx.lineTo(Math.floor(wcx), Math.floor(wcy));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(Math.floor(x + 10), Math.floor(y + th / 2));
    ctx.lineTo(Math.floor(wcx), Math.floor(wcy));
    ctx.stroke();

    // Wheel rim — glows with chasing lights at night
    if (nightFactor > 0.3) {
      ctx.strokeStyle = `rgba(255, 220, 150, ${nightFactor * 0.4})`;
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffee88';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(Math.floor(wcx), Math.floor(wcy), wr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Chasing lights
      const lightCount = 16;
      for (let i = 0; i < lightCount; i++) {
        const la = (i / lightCount) * Math.PI * 2 + t * 2;
        const lx = wcx + Math.cos(la) * wr;
        const ly = wcy + Math.sin(la) * wr;
        const pulse = 0.5 + 0.5 * Math.sin(t * 6 + i * 0.8);
        ctx.fillStyle = `rgba(255, 240, 180, ${nightFactor * 0.6 * pulse})`;
        ctx.beginPath();
        ctx.arc(Math.floor(lx), Math.floor(ly), 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = this._dimColor('#cccccc', ambient);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(Math.floor(wcx), Math.floor(wcy), wr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Gondolas
    const gc = 8;
    const rot = t * 0.5;
    const gColors = ['#ff4444', '#44ff44', '#4444ff', '#ffff44', '#ff44ff', '#44ffff', '#ff8844', '#88ff44'];
    for (let i = 0; i < gc; i++) {
      const a = rot + (i / gc) * Math.PI * 2;
      const gx = wcx + Math.cos(a) * wr;
      const gy = wcy + Math.sin(a) * wr;
      // Spoke
      ctx.strokeStyle = this._dimColor('#999999', ambient);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.floor(wcx), Math.floor(wcy));
      ctx.lineTo(Math.floor(gx), Math.floor(gy));
      ctx.stroke();
      // Gondola box with pendulum sway
      const sway = Math.sin(t * 1.5 + i * 0.9) * 2;
      ctx.fillStyle = this._dimColor(gColors[i], ambient);
      ctx.fillRect(Math.floor(gx + sway) - 3, Math.floor(gy), 6, 5);
      // Warm glow halo at night
      if (nightFactor > 0.3) {
        ctx.beginPath();
        ctx.arc(Math.floor(gx), Math.floor(gy) + 2, 5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 240, 180, ${nightFactor * 0.2})`;
        ctx.fill();
      }
    }

    // Hub
    ctx.fillStyle = this._dimColor('#666666', ambient);
    ctx.beginPath();
    ctx.arc(Math.floor(wcx), Math.floor(wcy), 3, 0, Math.PI * 2);
    ctx.fill();

    // Rim chase lights at night — colored dots around the wheel circumference
    if (nightFactor > 0.3) {
      const rimLightCount = 16;
      const chaseOffset = Math.floor(t * 4) % rimLightCount;
      const rimColors = ['#ff4466', '#44ff66', '#4466ff', '#ffff44'];
      ctx.save();
      for (let ri = 0; ri < rimLightCount; ri++) {
        const rAngle = rot + (ri / rimLightCount) * Math.PI * 2;
        const rlx = wcx + Math.cos(rAngle) * wr;
        const rly = wcy + Math.sin(rAngle) * wr;
        const isChase = (ri + chaseOffset) % 4 === 0;
        const rlAlpha = isChase ? nightFactor * 0.9 : nightFactor * 0.3;
        ctx.globalAlpha = rlAlpha;
        ctx.fillStyle = rimColors[ri % rimColors.length];
        ctx.fillRect(Math.floor(rlx) - 1, Math.floor(rly) - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // Ticket booth at the base
    const tbX = Math.floor(x - 14);
    const tbY = Math.floor(y + th / 2 - 2);
    // Booth body
    ctx.fillStyle = this._dimColor('#cc4444', ambient);
    ctx.fillRect(tbX, tbY, 6, 5);
    // Canopy
    ctx.fillStyle = this._dimColor('#dd6666', ambient);
    ctx.fillRect(tbX - 1, tbY - 1, 8, 2);
    // Window opening
    ctx.fillStyle = nightFactor > 0.3 ? '#ffee88' : this._dimColor('#aabbcc', ambient);
    ctx.fillRect(tbX + 1, tbY + 1, 4, 2);
    // Ticket seller (head in window)
    ctx.fillStyle = this._dimColor('#ffcc88', ambient);
    ctx.fillRect(tbX + 2, tbY + 1, 2, 1);

    // ── Cotton candy vendor at base (daytime) ──
    if (nightFactor < 0.3) {
      const ccX = Math.floor(x + 12);
      const ccY = Math.floor(y + th / 2 + 1);
      // Cart body
      ctx.fillStyle = this._dimColor('#eeddee', ambient);
      ctx.fillRect(ccX, ccY, 5, 4);
      // Cart wheels
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(ccX, ccY + 4, 1, 1);
      ctx.fillRect(ccX + 4, ccY + 4, 1, 1);
      // Cotton candy puff on stick (big pink cloud)
      ctx.fillStyle = this._dimColor('#ff88cc', ambient);
      ctx.fillRect(ccX + 1, ccY - 3, 3, 3);
      ctx.fillRect(ccX, ccY - 2, 5, 1);
      // Vendor figure
      ctx.fillStyle = this._dimColor('#4466aa', ambient);
      ctx.fillRect(ccX + 6, ccY, 2, 4);
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(ccX + 6, ccY - 1, 2, 1);
    }

    // ── Queue line near ticket booth (daytime) ──
    if (nightFactor < 0.3) {
      const qlX = Math.floor(x - 20);
      const qlY = Math.floor(y + th / 2 + 3);
      // 3 people waiting in line
      const personColors = ['#cc4444', '#4488cc', '#44aa44'];
      for (let pi = 0; pi < 3; pi++) {
        const px = qlX - pi * 4;
        const py = qlY;
        // Body
        ctx.fillStyle = this._dimColor(personColors[pi], ambient);
        ctx.fillRect(px, py, 2, 3);
        // Head
        ctx.fillStyle = this._dimColor('#ffcc88', ambient);
        ctx.fillRect(px, py - 1, 2, 1);
      }
      // Rope barrier
      ctx.fillStyle = this._dimColor('#999', ambient);
      ctx.fillRect(qlX + 1, qlY + 1, 1, 2);
      ctx.fillRect(qlX - 10, qlY + 1, 1, 2);
      ctx.strokeStyle = this._dimColor('#cc8844', ambient);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(qlX + 1, qlY + 1);
      ctx.lineTo(qlX - 10, qlY + 1);
      ctx.stroke();
    }

    // Popcorn cart (daytime)
    if (nightFactor < 0.3) {
      const pcX = Math.floor(x + 16);
      const pcY = Math.floor(y + th / 2 + 4);
      // Cart body (red and white striped)
      ctx.fillStyle = this._dimColor('#cc3333', ambient);
      ctx.fillRect(pcX, pcY, 5, 4);
      ctx.fillStyle = this._dimColor('#eeeeee', ambient);
      ctx.fillRect(pcX, pcY + 1, 5, 1);
      ctx.fillRect(pcX, pcY + 3, 5, 1);
      // Glass case top
      ctx.fillStyle = 'rgba(200, 230, 240, 0.4)';
      ctx.fillRect(pcX, pcY - 2, 5, 2);
      // Popcorn kernels (yellow dots)
      ctx.fillStyle = this._dimColor('#ffee77', ambient);
      ctx.fillRect(pcX + 1, pcY - 1, 1, 1);
      ctx.fillRect(pcX + 3, pcY - 2, 1, 1);
      ctx.fillRect(pcX + 2, pcY - 1, 1, 1);
      // Wheels
      ctx.fillStyle = this._dimColor('#555', ambient);
      ctx.fillRect(pcX, pcY + 4, 1, 1);
      ctx.fillRect(pcX + 4, pcY + 4, 1, 1);
    }
  }

  // ════════════════════════════════════════════════
  // CASTLE — turrets, crenellations, flag, torches — "Ship It" Sam
  // ════════════════════════════════════════════════
  _drawCastle(ctx, x, y, tw, th, height, colors, building) {
    const { ambient, nightFactor } = this._getAmbient();
    const t = building.totalTime || 0;
    const keepH = height - 20;
    this._drawIsoBox(ctx, x, y, tw * 0.7, th * 0.7, keepH, [
      this._dimColor('#999999', ambient), this._dimColor('#777777', ambient), this._dimColor('#666666', ambient),
    ]);
    for (let i = -3; i <= 3; i++) {
      if (i % 2 === 0) {
        ctx.fillStyle = this._dimColor('#aaaaaa', ambient);
        ctx.fillRect(Math.floor(x + i * 4 - 2), Math.floor(y - keepH - 5), 4, 5);
      }
    }
    const turretH = height - 5;
    const turretW = 8;
    const ltx = Math.floor(x - tw / 3);
    const rtx = Math.floor(x + tw / 3);
    for (const tx of [ltx, rtx]) {
      ctx.fillStyle = this._dimColor('#888888', ambient);
      ctx.fillRect(tx - turretW / 2, Math.floor(y + th / 2 - turretH), turretW, Math.floor(turretH));
      ctx.fillStyle = this._dimColor('#884422', ambient);
      ctx.beginPath();
      ctx.moveTo(tx, Math.floor(y + th / 2 - turretH - 8));
      ctx.lineTo(tx - turretW / 2 - 1, Math.floor(y + th / 2 - turretH));
      ctx.lineTo(tx + turretW / 2 + 1, Math.floor(y + th / 2 - turretH));
      ctx.closePath(); ctx.fill();
    }
    const flagY = Math.floor(y + th / 2 - turretH - 8);
    ctx.strokeStyle = this._dimColor('#555555', ambient);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(rtx, flagY); ctx.lineTo(rtx, flagY - 10); ctx.stroke();
    ctx.fillStyle = this._dimColor('#cc2222', ambient);
    ctx.beginPath();
    ctx.moveTo(rtx, flagY - 10);
    ctx.lineTo(rtx + 8, flagY - 8 + Math.sin(t * 3) * 2);
    ctx.lineTo(rtx, flagY - 5);
    ctx.closePath(); ctx.fill();
    for (const tx of [ltx, rtx]) {
      const ty = Math.floor(y + th / 2 - turretH + 10);
      ctx.fillStyle = this._dimColor('#553311', ambient);
      ctx.fillRect(tx + turretW / 2, ty, 3, 4);
      const flicker = Math.sin(t * 8 + tx) * 2;
      const flameH = 6 + Math.sin(t * 12 + tx * 0.5) * 2;
      ctx.fillStyle = '#ff8800';
      ctx.beginPath(); ctx.moveTo(tx + turretW / 2 + 1, ty - flameH + flicker); ctx.lineTo(tx + turretW / 2 - 1, ty); ctx.lineTo(tx + turretW / 2 + 4, ty); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffdd44';
      ctx.beginPath(); ctx.moveTo(tx + turretW / 2 + 1, ty - flameH * 0.5 + flicker); ctx.lineTo(tx + turretW / 2, ty); ctx.lineTo(tx + turretW / 2 + 3, ty); ctx.closePath(); ctx.fill();
      if (nightFactor > 0.3) {
        ctx.save(); ctx.globalAlpha = nightFactor * 0.3; ctx.fillStyle = '#ffaa44';
        ctx.beginPath(); ctx.arc(tx + turretW / 2 + 1, ty - 2, 8, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
    ctx.fillStyle = this._dimColor('#443322', ambient);
    ctx.fillRect(Math.floor(x - 5), Math.floor(y + th - 12), 10, 10);
    ctx.beginPath(); ctx.arc(Math.floor(x), Math.floor(y + th - 12), 5, Math.PI, 0); ctx.fill();

    // Arrow slit windows on keep wall
    {
      const asKeepTop = Math.floor(y + th / 2 - keepH);
      const asKeepMid = Math.floor(asKeepTop + keepH * 0.4);
      // 3 arrow slits at staggered heights
      for (let ai = 0; ai < 3; ai++) {
        const asx = Math.floor(x - 8 + ai * 6);
        const asy = Math.floor(asKeepMid + ai * 3);
        // Narrow vertical opening
        ctx.fillStyle = this._dimColor('#222', ambient);
        ctx.fillRect(asx, asy, 1, 4);
        // Cross bar
        ctx.fillRect(asx - 1, asy + 2, 3, 1);
        // Warm flicker inside at night
        if (nightFactor > 0.3) {
          const slitFlicker = 0.2 + Math.sin(t * 3 + ai * 2.1) * 0.1;
          ctx.fillStyle = `rgba(255, 180, 80, ${nightFactor * slitFlicker})`;
          ctx.fillRect(asx, asy + 1, 1, 2);
        }
      }
    }

    // ── Treasure room golden glow through keep window (level 2+, night) ──
    if (building.level >= 2 && nightFactor > 0.3) {
      const trT = building.totalTime || 0;
      const trGlow = 0.3 + Math.sin(trT * 1.5) * 0.1;
      const trX = Math.floor(x + 4);
      const trY = Math.floor(y + th / 2 - keepH * 0.3);
      // Window opening
      ctx.fillStyle = this._dimColor('#332211', ambient);
      ctx.fillRect(trX, trY, 3, 3);
      // Golden glow from within
      ctx.fillStyle = `rgba(255, 200, 50, ${nightFactor * trGlow})`;
      ctx.fillRect(trX, trY, 3, 3);
      // Glow halo spilling out
      ctx.fillStyle = `rgba(255, 200, 50, ${nightFactor * trGlow * 0.3})`;
      ctx.fillRect(trX - 1, trY - 1, 5, 5);
      // Tiny gold sparkle dot
      const spkOn = Math.sin(trT * 4) > 0.5;
      if (spkOn) {
        ctx.fillStyle = `rgba(255, 255, 150, ${nightFactor * 0.6})`;
        ctx.fillRect(trX + 1, trY + 1, 1, 1);
      }
    }

    // ── Throne room visible through window (level 3+, night) ──
    if (building.level >= 3 && nightFactor > 0.3) {
      const thrT = building.totalTime || 0;
      const thrX = Math.floor(x - 6);
      const thrY = Math.floor(y + th / 2 - keepH * 0.6);
      // Window opening
      ctx.fillStyle = this._dimColor('#332211', ambient);
      ctx.fillRect(thrX, thrY, 4, 4);
      // Interior warm glow
      ctx.fillStyle = `rgba(200, 150, 50, ${nightFactor * 0.3})`;
      ctx.fillRect(thrX, thrY, 4, 4);
      // Golden throne shape
      ctx.fillStyle = `rgba(255, 200, 50, ${nightFactor * 0.5})`;
      ctx.fillRect(thrX + 1, thrY + 1, 2, 2);
      // Throne back
      ctx.fillStyle = `rgba(255, 220, 80, ${nightFactor * 0.4})`;
      ctx.fillRect(thrX + 1, thrY, 2, 1);
      // Crown sparkle on throne
      const crownOn = Math.sin(thrT * 3) > 0.5;
      if (crownOn) {
        ctx.fillStyle = `rgba(255, 255, 200, ${nightFactor * 0.6})`;
        ctx.fillRect(thrX + 2, thrY, 1, 1);
      }
    }

    // Wall banner pennant — triangular banner hanging from keep wall
    const bannT = building.totalTime || 0;
    const bannSway = Math.sin(bannT * 2) * 1.5;
    const bannX = Math.floor(x);
    const bannY = Math.floor(y - keepH + 4);
    // Pole
    ctx.fillStyle = this._dimColor('#886644', ambient);
    ctx.fillRect(bannX, bannY - 2, 1, 2);
    // Pennant triangle
    const bannColors = ['#cc2244', '#2244cc', '#22aa44'];
    ctx.fillStyle = this._dimColor(bannColors[(building.variant || 0) % bannColors.length], ambient);
    ctx.beginPath();
    ctx.moveTo(bannX, bannY);
    ctx.lineTo(bannX + 4 + bannSway, bannY + 3);
    ctx.lineTo(bannX, bannY + 6);
    ctx.closePath();
    ctx.fill();

    // Window candle — warm flickering glow in keep windows at night
    if (nightFactor > 0.3) {
      const candleT = building.totalTime || 0;
      // Two small arched windows on the keep front face
      for (let wi = 0; wi < 2; wi++) {
        const cwX = Math.floor(x + (wi === 0 ? -6 : 4));
        const cwY = Math.floor(y - keepH + 8);
        // Window arch (dark opening)
        ctx.fillStyle = this._dimColor('#222211', ambient);
        ctx.fillRect(cwX, cwY, 3, 4);
        ctx.fillRect(cwX, cwY - 1, 3, 1);
        // Candle glow — warm flickering orange
        const candleFlicker = 0.4 + Math.sin(candleT * 6 + wi * 3.1) * 0.15 + Math.sin(candleT * 11 + wi * 2) * 0.1;
        ctx.fillStyle = `rgba(255, 180, 60, ${nightFactor * candleFlicker})`;
        ctx.fillRect(cwX, cwY, 3, 4);
        // Tiny flame dot at top
        ctx.fillStyle = `rgba(255, 230, 100, ${nightFactor * candleFlicker * 1.2})`;
        ctx.fillRect(cwX + 1, cwY, 1, 1);
      }
    }

    // Ghost silhouette drifting past castle window at night
    if (nightFactor > 0.5) {
      const ghostT = building.totalTime || 0;
      const ghostCycle = (ghostT * 0.3) % 6;
      if (ghostCycle < 2) {
        const ghostWi = ghostCycle < 1 ? 0 : 1;
        const gwX = Math.floor(x + (ghostWi === 0 ? -6 : 4));
        const gwY = Math.floor(y - keepH + 8);
        const ghostDrift = (ghostCycle % 1) * 3 - 1;
        const ghostAlpha = nightFactor * 0.25 * Math.sin((ghostCycle % 1) * Math.PI);
        ctx.fillStyle = `rgba(200, 220, 255, ${ghostAlpha})`;
        ctx.fillRect(Math.floor(gwX + ghostDrift), gwY + 1, 2, 2);
        ctx.fillRect(Math.floor(gwX + ghostDrift + 0.5), gwY, 1, 1);
      }
    }

    // ── Ivy vine climbing keep wall ──
    {
      const ivX = Math.floor(x + tw / 2 - 3);
      const ivBase = Math.floor(y + th - 4);
      const ivTop = Math.floor(y + th / 2 - keepH * 0.6);
      const ivH = ivBase - ivTop;
      // Main vine stem
      ctx.fillStyle = this._dimColor('#336622', ambient);
      for (let vi = 0; vi < ivH; vi += 2) {
        const drift = Math.sin(vi * 0.4) * 1;
        ctx.fillRect(Math.floor(ivX + drift), ivTop + vi, 1, 2);
      }
      // Leaves branching out
      ctx.fillStyle = this._dimColor('#44aa33', ambient);
      for (let li = 0; li < 5; li++) {
        const ly = ivTop + Math.floor(ivH * (li + 0.5) / 5);
        const lSide = li % 2 === 0 ? 1 : -1;
        const lDrift = Math.sin(ly * 0.4) * 1;
        ctx.fillRect(Math.floor(ivX + lDrift + lSide * 2), ly, 2, 1);
        ctx.fillRect(Math.floor(ivX + lDrift + lSide * 2), ly - 1, 1, 1);
      }
    }

    // ── Heraldic wall banner ──
    {
      const bnX = Math.floor(x - 2);
      const bnY = Math.floor(y + th / 2 - keepH * 0.5);
      const bnT = building.totalTime || 0;
      const bnSway = Math.sin(bnT * 1.2) * 0.5;
      // Banner pole
      ctx.fillStyle = this._dimColor('#aa8844', ambient);
      ctx.fillRect(bnX - 1, bnY, 6, 1);
      // Banner fabric (variant colored)
      const bnColors = ['#cc2222', '#2244aa', '#228833'];
      ctx.fillStyle = this._dimColor(bnColors[building.variant || 0], ambient);
      ctx.fillRect(Math.floor(bnX + bnSway * 0.3), bnY + 1, 4, 6);
      ctx.fillRect(Math.floor(bnX + 1 + bnSway * 0.5), bnY + 7, 2, 2);
      // Heraldic device (simple cross or diamond)
      ctx.fillStyle = this._dimColor('#ffcc44', ambient);
      ctx.fillRect(Math.floor(bnX + 1 + bnSway * 0.3), bnY + 3, 2, 1);
      ctx.fillRect(Math.floor(bnX + 2 + bnSway * 0.3), bnY + 2, 1, 3);
    }

    // ── Wall torches at night ──
    if (nightFactor > 0.3) {
      const torchT = building.totalTime || 0;
      // Two torches flanking the main keep wall
      for (let ti = 0; ti < 2; ti++) {
        const torchSide = ti === 0 ? -1 : 1;
        const txPos = Math.floor(x + torchSide * (tw / 2 - 2));
        const tyPos = Math.floor(y + th / 2 - keepH * 0.3);
        // Bracket mount
        ctx.fillStyle = this._dimColor('#555', ambient);
        ctx.fillRect(txPos, tyPos, 2, 1);
        ctx.fillRect(txPos + (torchSide > 0 ? 1 : 0), tyPos - 3, 1, 3);
        // Torch head
        ctx.fillStyle = this._dimColor('#664422', ambient);
        ctx.fillRect(txPos + (torchSide > 0 ? 0 : 1), tyPos - 4, 1, 2);
        // Flickering flame
        const flicker = 0.5 + Math.sin(torchT * 8 + ti * 3) * 0.3;
        ctx.fillStyle = `rgba(255, 180, 50, ${nightFactor * flicker})`;
        ctx.fillRect(txPos + (torchSide > 0 ? 0 : 1), tyPos - 6, 1, 2);
        ctx.fillStyle = `rgba(255, 100, 30, ${nightFactor * flicker * 0.7})`;
        ctx.fillRect(txPos + (torchSide > 0 ? 0 : 1), tyPos - 7, 1, 1);
        // Warm glow
        ctx.fillStyle = `rgba(255, 150, 50, ${nightFactor * flicker * 0.15})`;
        ctx.fillRect(txPos - 2, tyPos - 7, 5, 5);
      }
    }

    // Bat swarm circling turrets at night
    if (nightFactor > 0.4) {
      const batT = building.totalTime || 0;
      const batCX = Math.floor(x);
      const batCY = Math.floor(y + th / 2 - height * 0.7);
      for (let bi = 0; bi < 4; bi++) {
        const batAngle = batT * 1.8 + bi * (Math.PI / 2);
        const batR = 12 + Math.sin(batT * 0.5 + bi) * 4;
        const batX = batCX + Math.cos(batAngle) * batR;
        const batY = batCY + Math.sin(batAngle) * batR * 0.4;
        const wingFlap = Math.abs(Math.sin(batT * 8 + bi * 2));
        ctx.fillStyle = `rgba(30, 20, 40, ${nightFactor * 0.6})`;
        ctx.fillRect(Math.floor(batX), Math.floor(batY), 1, 1);
        ctx.fillRect(Math.floor(batX - wingFlap), Math.floor(batY), 1, 1);
        ctx.fillRect(Math.floor(batX + wingFlap), Math.floor(batY), 1, 1);
      }
    }

    // ── Spider web in turret corner at night ──
    if (nightFactor > 0.4) {
      const webX = Math.floor(ltx - 4);
      const webY = Math.floor(y + th / 2 - turretH + 8);
      // Web lines radiating from corner
      ctx.strokeStyle = `rgba(200, 200, 220, ${nightFactor * 0.25})`;
      ctx.lineWidth = 0.5;
      for (let wi = 0; wi < 5; wi++) {
        const wa = -Math.PI / 2 + wi * (Math.PI / 2 / 4);
        ctx.beginPath();
        ctx.moveTo(webX, webY);
        ctx.lineTo(Math.floor(webX + Math.cos(wa) * 6), Math.floor(webY + Math.sin(wa) * 6));
        ctx.stroke();
      }
      // Concentric arcs (2 rings)
      ctx.beginPath();
      ctx.arc(webX, webY, 3, -Math.PI / 2, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(webX, webY, 5, -Math.PI / 2, 0);
      ctx.stroke();
    }

    // Drawbridge chains — two chain links on either side of the gate
    const gateX = Math.floor(x);
    const gateY = Math.floor(y + th - 12);
    const chainSway = Math.sin(t * 1.2) * 0.5;
    ctx.strokeStyle = this._dimColor('#666655', ambient);
    ctx.lineWidth = 1;
    for (const side of [-1, 1]) {
      const cx = gateX + side * 7;
      const cy = gateY + 2;
      // 3 chain links hanging down
      for (let li = 0; li < 3; li++) {
        const ly = cy + li * 3 + chainSway * (li + 1) * 0.5;
        ctx.beginPath();
        ctx.ellipse(cx, Math.floor(ly), 1.5, 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Guard patrol — tiny guard walking back and forth at the gate
    const guardT = building.totalTime || 0;
    const guardProg = ((guardT * 0.3) % 2);
    const guardDir = guardProg < 1 ? 1 : -1;
    const guardPos = guardProg < 1 ? guardProg : 2 - guardProg;
    const grdX = Math.floor(gateX - 8 + guardPos * 16);
    const grdY = Math.floor(y + th - 3);
    // Body (armor)
    ctx.fillStyle = this._dimColor('#666677', ambient);
    ctx.fillRect(grdX, grdY - 3, 2, 3);
    // Head
    ctx.fillStyle = this._dimColor('#ffcc88', ambient);
    ctx.fillRect(grdX, grdY - 4, 2, 1);
    // Helmet
    ctx.fillStyle = this._dimColor('#555566', ambient);
    ctx.fillRect(grdX - 1, grdY - 5, 4, 1);
    // Spear/pike
    ctx.fillStyle = this._dimColor('#886644', ambient);
    ctx.fillRect(grdX + guardDir, grdY - 8, 1, 6);
    ctx.fillStyle = this._dimColor('#aaaaaa', ambient);
    ctx.fillRect(grdX + guardDir, grdY - 9, 1, 2);

    // Fairy lights at night — twinkling multicolored dots along the castle walls
    if (nightFactor > 0.3) {
      const fairyColors = ['#ffeecc', '#ff4444', '#4488ff', '#44ff66', '#ffdd44', '#ff88ff'];
      const FAIRY_COUNT = 10;
      ctx.save();
      for (let fi = 0; fi < FAIRY_COUNT; fi++) {
        const angle = (fi / FAIRY_COUNT) * Math.PI * 2;
        const fRadius = tw * 0.35;
        const fx = x + Math.cos(angle) * fRadius;
        const fy = y + th * 0.3 - keepH * 0.5 + Math.sin(angle) * fRadius * 0.3;
        const pulse = 0.5 + 0.5 * Math.sin(t * 4 + fi * 1.3);
        const fAlpha = nightFactor * pulse * 0.8;
        ctx.fillStyle = fairyColors[fi % fairyColors.length];
        ctx.globalAlpha = fAlpha;
        ctx.shadowColor = fairyColors[fi % fairyColors.length];
        ctx.shadowBlur = 4;
        ctx.beginPath();
        ctx.arc(Math.floor(fx), Math.floor(fy), 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // ── Drawbridge over moat at entrance ──
    const dbX = Math.floor(x);
    const dbY = Math.floor(y + th * 0.6);
    // Wooden planks
    ctx.fillStyle = this._dimColor('#886644', ambient);
    ctx.fillRect(dbX - 3, dbY, 6, 8);
    // Plank lines
    ctx.fillStyle = this._dimColor('#774433', ambient);
    ctx.fillRect(dbX - 3, dbY + 2, 6, 1);
    ctx.fillRect(dbX - 3, dbY + 5, 6, 1);
    // Chain hinges at gate end
    ctx.fillStyle = this._dimColor('#888', ambient);
    ctx.fillRect(dbX - 3, dbY, 1, 1);
    ctx.fillRect(dbX + 2, dbY, 1, 1);
    // Chain links rising to gate
    ctx.strokeStyle = this._dimColor('#777', ambient);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(dbX - 3, dbY);
    ctx.lineTo(dbX - 4, dbY - 4);
    ctx.moveTo(dbX + 2, dbY);
    ctx.lineTo(dbX + 3, dbY - 4);
    ctx.stroke();

    // Moat shimmer — faint blue water ellipse around castle base
    const moatWave = Math.sin(t * 2) * 0.05;
    ctx.save();
    ctx.globalAlpha = 0.2 + moatWave;
    ctx.strokeStyle = '#4488cc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x, y + th * 0.75, tw * 0.55, th * 0.25, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Inner shimmer highlights
    ctx.globalAlpha = 0.1 + moatWave;
    ctx.fillStyle = '#66aadd';
    const moatHighX = x + Math.sin(t * 3) * 6;
    ctx.fillRect(Math.floor(moatHighX - 2), Math.floor(y + th * 0.7), 4, 1);
    // Moat fish splash — occasional fish jumping out
    const fishCycle = (t * 0.4) % 5;
    if (fishCycle < 0.8) {
      const fishProg = fishCycle / 0.8; // 0-1 arc
      const fishArc = Math.sin(fishProg * Math.PI);
      const fishX = Math.floor(x + tw * 0.3);
      const fishY = Math.floor(y + th * 0.75 - fishArc * 6);
      ctx.globalAlpha = 0.6;
      // Fish body
      ctx.fillStyle = '#cc8833';
      ctx.fillRect(fishX, fishY, 2, 1);
      // Tail
      ctx.fillRect(fishX - 1, fishY - 1, 1, 1);
      // Splash ring at water surface
      if (fishProg < 0.3 || fishProg > 0.7) {
        ctx.strokeStyle = 'rgba(150, 200, 255, 0.4)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.ellipse(fishX + 1, Math.floor(y + th * 0.75), 3, 1.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // ════════════════════════════════════════════════
  // ROCKET LAUNCHPAD — pad with rocket, periodic launches — "Ship It" Sam
  // ════════════════════════════════════════════════
  _drawRocketLaunchpad(ctx, x, y, tw, th, height, colors, building) {
    const { ambient } = this._getAmbient();
    const t = building.totalTime || 0;
    const padH = 6;
    this._drawIsoBox(ctx, x, y, tw, th, padH, [
      this._dimColor('#777777', ambient), this._dimColor('#666666', ambient), this._dimColor('#555555', ambient),
    ]);
    const gantryX = Math.floor(x + 10);
    const gantryH = height - 10;
    ctx.fillStyle = this._dimColor('#888888', ambient);
    ctx.fillRect(gantryX, Math.floor(y - padH - gantryH), 4, Math.floor(gantryH));
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(gantryX - 6, Math.floor(y - padH - gantryH + i * (gantryH / 3) + 5), 10, 2);
    }
    // Launch cycle: 35s — idle, countdown, ignition, launch, smoke clears
    const CYCLE = 35;
    const phase = t % CYCLE;
    const isCountdown = phase >= 20 && phase < 23;
    const isIgnition = phase >= 23 && phase < 24;
    const isLaunching = phase >= 24 && phase < 29;
    const rocketVisible = phase < 29;

    // Play launch sound + camera shake once per cycle at ignition
    if (isIgnition && !building._rocketSoundPlayed) {
      building._rocketSoundPlayed = true;
      this.game.audio.playAt('rocketLaunch', x, this.game.canvas.width);
      if (this.game.camera) this.game.camera.shake(3, 0.6);
    }
    if (phase < 20) { building._rocketSoundPlayed = false; }

    // Countdown warning lights (blink faster as launch nears)
    if (isCountdown) {
      const blinkRate = 2 + (phase - 20) * 4;
      const on = Math.floor(t * blinkRate) % 2 === 0;
      if (on) {
        ctx.fillStyle = 'rgba(255, 50, 50, 0.9)';
        ctx.beginPath();
        ctx.arc(Math.floor(x - 14), Math.floor(y + th / 2), 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(Math.floor(x + 14), Math.floor(y + th / 2), 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Countdown digit display on gantry
      const cdNum = Math.max(1, Math.floor((23 - phase) * 3) + 1);
      const cdX = Math.floor(gantryX - 6);
      const cdY = Math.floor(y - padH - gantryH * 0.3);
      ctx.fillStyle = '#111';
      ctx.fillRect(cdX, cdY, 8, 6);
      ctx.fillStyle = '#ff3333';
      ctx.font = '5px monospace';
      ctx.fillText(String(cdNum), cdX + 1, cdY + 5);
    }

    // Rocket vertical position
    let rocketY = y - padH;
    if (isIgnition) {
      rocketY += Math.sin(t * 40) * 1.5; // vibrate
    } else if (isLaunching) {
      const p = (phase - 24) / 5;
      rocketY = y - padH - p * p * 220; // accelerating rise
    }

    // Draw rocket body
    if (rocketVisible && rocketY > y - padH - 260) {
      const rx = Math.floor(x - 2);
      const rH = 28;
      const rW = 8;

      ctx.fillStyle = this._dimColor('#eeeeee', ambient);
      ctx.fillRect(rx, Math.floor(rocketY - rH), rW, rH);

      // Nose cone
      ctx.fillStyle = this._dimColor('#dd2222', ambient);
      ctx.beginPath();
      ctx.moveTo(rx + rW / 2, Math.floor(rocketY - rH - 8));
      ctx.lineTo(rx, Math.floor(rocketY - rH));
      ctx.lineTo(rx + rW, Math.floor(rocketY - rH));
      ctx.closePath();
      ctx.fill();

      // Porthole
      ctx.fillStyle = '#88ccff';
      ctx.beginPath();
      ctx.arc(rx + rW / 2, Math.floor(rocketY - rH + 6), 2, 0, Math.PI * 2);
      ctx.fill();

      // Fins
      ctx.fillStyle = this._dimColor('#dd2222', ambient);
      ctx.beginPath();
      ctx.moveTo(rx, Math.floor(rocketY));
      ctx.lineTo(rx - 4, Math.floor(rocketY + 3));
      ctx.lineTo(rx, Math.floor(rocketY - 6));
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(rx + rW, Math.floor(rocketY));
      ctx.lineTo(rx + rW + 4, Math.floor(rocketY + 3));
      ctx.lineTo(rx + rW, Math.floor(rocketY - 6));
      ctx.closePath();
      ctx.fill();

      // Exhaust during ignition and launch
      if (isIgnition || isLaunching) {
        const intensity = isIgnition ? 0.4 : Math.min(1, (phase - 24) / 2);
        const flameH = 12 + intensity * 40;
        const flicker = Math.sin(t * 25) * 4;
        const flicker2 = Math.cos(t * 18) * 3;

        // Outer flame (orange)
        ctx.fillStyle = `rgba(255, 100, 0, ${0.7 * intensity})`;
        ctx.beginPath();
        ctx.moveTo(rx, Math.floor(rocketY));
        ctx.lineTo(rx + rW / 2 + flicker, Math.floor(rocketY + flameH));
        ctx.lineTo(rx + rW, Math.floor(rocketY));
        ctx.closePath();
        ctx.fill();

        // Inner flame (yellow)
        ctx.fillStyle = `rgba(255, 230, 50, ${0.8 * intensity})`;
        ctx.beginPath();
        ctx.moveTo(rx + 1, Math.floor(rocketY));
        ctx.lineTo(rx + rW / 2 + flicker2 * 0.5, Math.floor(rocketY + flameH * 0.6));
        ctx.lineTo(rx + rW - 1, Math.floor(rocketY));
        ctx.closePath();
        ctx.fill();

        // White-hot core
        ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * intensity})`;
        ctx.beginPath();
        ctx.moveTo(rx + 2, Math.floor(rocketY));
        ctx.lineTo(rx + rW / 2, Math.floor(rocketY + flameH * 0.3));
        ctx.lineTo(rx + rW - 2, Math.floor(rocketY));
        ctx.closePath();
        ctx.fill();

        // Exhaust glow halo
        ctx.beginPath();
        ctx.arc(rx + rW / 2, Math.floor(rocketY + 4), 10 * intensity, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 180, 50, ${0.15 * intensity})`;
        ctx.fill();

        // Billowing smoke
        const smokeCount = isLaunching ? 10 : 3;
        for (let i = 0; i < smokeCount; i++) {
          const smokeAge = (t * 5 + i * 1.7) % 4;
          const smokeX = rx + rW / 2 + Math.sin(t * 3 + i * 2.5) * (6 + smokeAge * 5);
          const smokeY = rocketY + flameH + smokeAge * 8 + i * 4;
          const smokeAlpha = Math.max(0, 0.4 - smokeAge * 0.1) * intensity;
          const smokeSize = 3 + smokeAge * 2.5;
          ctx.fillStyle = `rgba(180, 180, 190, ${smokeAlpha})`;
          ctx.fillRect(
            Math.floor(smokeX - smokeSize / 2), Math.floor(smokeY),
            Math.floor(smokeSize), Math.floor(smokeSize * 0.7)
          );
        }
      }
    }

    // Lingering pad smoke after launch
    if (phase >= 24 && phase < 33) {
      const smokeP = Math.min(1, (phase - 24) / 3);
      const fadeP = phase >= 29 ? (phase - 29) / 4 : 0;
      const smokeAlpha = 0.35 * (1 - fadeP);
      for (let i = 0; i < 6; i++) {
        const sx = x + Math.sin(t * 2 + i * 1.1) * (10 + smokeP * 22);
        const sy = y - padH + Math.cos(t * 1.5 + i * 0.8) * 4 - smokeP * (5 + i * 3);
        const sz = 4 + smokeP * 7;
        ctx.fillStyle = `rgba(200, 200, 210, ${Math.max(0, smokeAlpha - i * 0.04)})`;
        ctx.beginPath();
        ctx.ellipse(Math.floor(sx), Math.floor(sy), sz, sz * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Warning lights on pad base
    ctx.fillStyle = this._dimColor('#ffcc00', ambient);
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(Math.floor(x - 12 + i * 10), Math.floor(y + th / 2 - 1), 6, 2);
    }

    // Control tower indicator lights on gantry
    const ctlY1 = Math.floor(y - padH - gantryH + 2);
    const ctlY2 = Math.floor(y - padH - gantryH * 0.5);
    const ctlX = gantryX - 2;
    // Status light: green=idle, yellow=countdown, red=launch
    let ctlColor = '#33cc33';
    if (isCountdown) ctlColor = '#ffcc00';
    if (isIgnition || isLaunching) ctlColor = '#ff3333';
    const ctlBlink = Math.floor(t * 4) % 2 === 0;
    if (ctlBlink || isCountdown) {
      ctx.fillStyle = ctlColor;
      ctx.fillRect(ctlX, ctlY1, 2, 2);
    }
    // Steady green nav light lower on gantry
    ctx.fillStyle = '#22aa44';
    ctx.fillRect(ctlX, ctlY2, 1, 1);

    // ── Fuel tank with gauge at pad base ──
    const ftX = Math.floor(x - tw / 2 + 2);
    const ftY = Math.floor(y - padH - 8);
    const ftW = 5;
    const ftH = 8;
    // Cylindrical tank body
    ctx.fillStyle = this._dimColor('#cccccc', ambient);
    ctx.fillRect(ftX, ftY, ftW, ftH);
    // Hazard stripe
    ctx.fillStyle = this._dimColor('#ee6600', ambient);
    ctx.fillRect(ftX, ftY + 3, ftW, 1);
    // Fuel gauge — full during idle, empties during launch
    const fuelLevel = isLaunching ? Math.max(0, 1 - (phase - 24) / 5) : (isIgnition ? 0.9 : 1);
    const fuelH = Math.floor(ftH * 0.6 * fuelLevel);
    ctx.fillStyle = this._dimColor('#44cc44', ambient);
    if (fuelLevel < 0.3) ctx.fillStyle = this._dimColor('#ff4444', ambient);
    ctx.fillRect(ftX + 1, ftY + ftH - 1 - fuelH, ftW - 2, fuelH);
    // Tank cap
    ctx.fillStyle = this._dimColor('#aaaaaa', ambient);
    ctx.fillRect(ftX + 1, ftY - 1, ftW - 2, 1);

    // Mission control monitor screens near the base
    const mcX = Math.floor(x - 10);
    const mcY = Math.floor(y + th / 2 - 6);
    // Monitor housing
    ctx.fillStyle = this._dimColor('#333', ambient);
    ctx.fillRect(mcX, mcY, 5, 4);
    ctx.fillRect(mcX + 6, mcY, 5, 4);
    // Screen glow — green data dots flickering
    const mcFlicker = Math.floor(t * 6) % 3;
    ctx.fillStyle = '#33ff66';
    ctx.fillRect(mcX + 1, mcY + 1, 1, 1);
    if (mcFlicker !== 0) ctx.fillRect(mcX + 3, mcY + 2, 1, 1);
    ctx.fillRect(mcX + 7, mcY + 1, 1, 1);
    if (mcFlicker !== 1) ctx.fillRect(mcX + 9, mcY + 2, 1, 1);

    // ── Ground crew technician near pad base ──
    if (!isLaunching) {
      const gcX = Math.floor(x + tw / 2 + 4);
      const gcY = Math.floor(y + th / 2 - 2);
      // Hard hat
      ctx.fillStyle = this._dimColor('#ffff00', ambient);
      ctx.fillRect(gcX - 1, gcY - 6, 4, 1);
      // Head
      ctx.fillStyle = this._dimColor('#ffcc88', ambient);
      ctx.fillRect(gcX, gcY - 5, 2, 1);
      // Orange jumpsuit
      ctx.fillStyle = this._dimColor('#ee6622', ambient);
      ctx.fillRect(gcX, gcY - 4, 2, 3);
      // Legs
      ctx.fillStyle = this._dimColor('#444', ambient);
      ctx.fillRect(gcX, gcY - 1, 1, 2);
      ctx.fillRect(gcX + 1, gcY - 1, 1, 2);
      // Clipboard in hand
      ctx.fillStyle = this._dimColor('#dddddd', ambient);
      ctx.fillRect(gcX + 2, gcY - 3, 1, 2);
    }
  }

  _dimColor(hex, factor) {
    const r = Math.round(parseInt(hex.slice(1, 3), 16) * factor);
    const g = Math.round(parseInt(hex.slice(3, 5), 16) * factor);
    const b = Math.round(parseInt(hex.slice(5, 7), 16) * factor);
    return `rgb(${r},${g},${b})`;
  }

  // Draw decoration — simple isometric pixel art per type — "Ship It" Sam
  drawDecoration(deco) {
    const { ctx } = this;
    const { x, y } = this.gridToScreen(deco.gridX, deco.gridY);
    const tw = this.tileWidth;
    const th = this.tileHeight;
    const scale = deco.animating ? deco.animScale : 1;
    const t = deco.totalTime;

    ctx.save();

    if (deco.type === 'park') {
      // Green tile base
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw / 2, y + th / 2);
      ctx.lineTo(x, y + th);
      ctx.lineTo(x - tw / 2, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = '#2d8a2d';
      ctx.fill();
      ctx.strokeStyle = '#1a5a1a';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tiny triangle trees (3 of them)
      const trees = [
        { ox: -8, oy: 4 },
        { ox: 6, oy: 2 },
        { ox: -2, oy: 10 },
      ];
      for (const tree of trees) {
        const tx = x + tree.ox;
        const ty = y + th / 2 + tree.oy - 14 * scale;
        // Trunk
        ctx.fillStyle = '#664422';
        ctx.fillRect(tx - 1, ty + 6, 2, 4);
        // Canopy (triangle)
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + 5, ty + 7);
        ctx.lineTo(tx - 5, ty + 7);
        ctx.closePath();
        ctx.fillStyle = '#33bb33';
        ctx.fill();
      }

      // Squirrel on first tree trunk (daytime)
      if (this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.5) {
        const sqTree = trees[0];
        const sqT = t * 0.6;
        const sqCycle = (Math.sin(sqT) + 1) / 2; // 0-1 oscillation up/down trunk
        const sqTx = x + sqTree.ox + 2;
        const sqTy = y + th / 2 + sqTree.oy - 14 * scale + 6 + sqCycle * 3;
        // Body (brown)
        ctx.fillStyle = '#996633';
        ctx.fillRect(Math.floor(sqTx), Math.floor(sqTy), 2, 2);
        // Tail (curved up)
        ctx.fillStyle = '#aa7744';
        ctx.fillRect(Math.floor(sqTx + 2), Math.floor(sqTy - 1), 1, 1);
        ctx.fillRect(Math.floor(sqTx + 2), Math.floor(sqTy), 1, 1);
      }

      // Flower dots
      const flowers = ['#ff6688', '#ffcc44', '#ff88aa', '#ffaacc'];
      ctx.fillStyle = flowers[0];
      ctx.fillRect(x + 10, y + th / 2 + 2, 2, 2);
      ctx.fillStyle = flowers[1];
      ctx.fillRect(x - 12, y + th / 2 + 6, 2, 2);
      ctx.fillStyle = flowers[2];
      ctx.fillRect(x + 2, y + th / 2 + 8, 2, 2);

      // Park bench with tiny sitting figure
      const benchX = Math.floor(x - 10);
      const benchY = Math.floor(y + th / 2 + 3);
      ctx.fillStyle = '#885533';
      ctx.fillRect(benchX, benchY, 8, 1); // seat
      ctx.fillRect(benchX, benchY - 3, 1, 3); // back
      ctx.fillRect(benchX + 7, benchY - 3, 1, 3); // back
      ctx.fillRect(benchX, benchY + 1, 1, 2); // leg
      ctx.fillRect(benchX + 7, benchY + 1, 1, 2); // leg
      // Tiny person sitting on bench during daytime
      const benchAmb = this.game.dayNightCycle
        ? this.game.dayNightCycle.getAmbientLight() : 1;
      if (benchAmb > 0.5) {
        ctx.fillStyle = '#4466aa'; // body
        ctx.fillRect(benchX + 3, benchY - 4, 2, 4);
        ctx.fillStyle = '#ffcc88'; // head
        ctx.fillRect(benchX + 3, benchY - 5, 2, 1);
        // Book held in front
        ctx.fillStyle = '#cc4422';
        ctx.fillRect(benchX + 5, benchY - 3, 2, 2);
        ctx.fillStyle = '#ffffee';
        ctx.fillRect(benchX + 5, benchY - 3, 2, 1); // pages
      }

      // Morning dew sparkles at dawn
      if (this.game.dayNightCycle) {
        const dewTod = this.game.dayNightCycle.getTimeOfDay();
        if (dewTod >= 0.2 && dewTod <= 0.35) {
          const dewIntensity = 1 - Math.abs(dewTod - 0.275) / 0.075;
          const dewSeed = deco.gridX * 19 + deco.gridY * 29;
          for (let di = 0; di < 5; di++) {
            const dx = x - 10 + ((dewSeed + di * 7) % 20);
            const dy = y + th / 2 - 2 + ((dewSeed + di * 13) % 12);
            const dewAlpha = dewIntensity * (0.4 + 0.6 * Math.sin(t * 3 + di * 1.7));
            ctx.fillStyle = `rgba(200, 240, 255, ${dewAlpha})`;
            ctx.fillRect(Math.floor(dx), Math.floor(dy), 1, 1);
          }
        }
      }

      // Stepping stone path through park
      const parkNF = this.game.dayNightCycle
        ? 1 - this.game.dayNightCycle.getAmbientLight() : 0;
      if (parkNF > 0.3) {
        // Glowing path lights at night
        const stonePositions = [[-4, 1], [1, 4], [5, 7]];
        ctx.save();
        ctx.shadowColor = '#ffdd66';
        ctx.shadowBlur = 4;
        for (const sp of stonePositions) {
          ctx.fillStyle = `rgba(255, 220, 100, ${parkNF * 0.6})`;
          ctx.fillRect(Math.floor(x + sp[0]), Math.floor(y + th / 2 + sp[1]), 3, 2);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = '#aaa89a';
        ctx.fillRect(Math.floor(x - 4), Math.floor(y + th / 2 + 1), 3, 2);
        ctx.fillRect(Math.floor(x + 1), Math.floor(y + th / 2 + 4), 3, 2);
        ctx.fillRect(Math.floor(x + 5), Math.floor(y + th / 2 + 7), 3, 2);
      }

      // Bird bath with splashing birds (daytime)
      if (this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.5) {
        const bbX = Math.floor(x + 10);
        const bbY = Math.floor(y + th / 2 + 1);
        // Pedestal
        ctx.fillStyle = '#aaa';
        ctx.fillRect(bbX + 1, bbY + 1, 2, 3);
        // Basin
        ctx.fillStyle = '#999';
        ctx.fillRect(bbX - 1, bbY, 6, 1);
        // Water
        ctx.fillStyle = '#6699cc';
        ctx.fillRect(bbX, bbY - 1, 4, 1);
        // Bird sitting on rim
        const bbT = t;
        ctx.fillStyle = '#cc6633';
        ctx.fillRect(Math.floor(bbX + 1), Math.floor(bbY - 2), 2, 1);
        // Splash droplets (cycling)
        const splashCycle = (bbT * 2) % 3;
        if (splashCycle < 0.8) {
          const splAlpha = 0.4 * (1 - splashCycle / 0.8);
          ctx.fillStyle = `rgba(150, 200, 255, ${splAlpha})`;
          ctx.fillRect(Math.floor(bbX), Math.floor(bbY - 2 - splashCycle * 2), 1, 1);
          ctx.fillRect(Math.floor(bbX + 3), Math.floor(bbY - 2 - splashCycle * 1.5), 1, 1);
        }
      }

      // Picnic blanket with food (daytime)
      if (this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.6) {
        const picX = Math.floor(x + 6);
        const picY = Math.floor(y + th / 2 + 6);
        // Blanket
        ctx.fillStyle = '#cc4444';
        ctx.fillRect(picX, picY, 6, 4);
        // Checkered pattern
        ctx.fillStyle = '#eeeeee';
        ctx.fillRect(picX + 1, picY, 2, 2);
        ctx.fillRect(picX + 3, picY + 2, 2, 2);
        // Food basket
        ctx.fillStyle = '#885522';
        ctx.fillRect(picX + 2, picY + 1, 2, 1);
      }

      // Kite flying above park during clear weather
      const kiteWeather = this.game.weather;
      const isClear = !kiteWeather || kiteWeather.state === 'clear';
      const kiteAmb = this.game.dayNightCycle
        ? this.game.dayNightCycle.getAmbientLight() : 1;
      if (isClear && kiteAmb > 0.5) {
        const kSeed = deco.gridX * 11 + deco.gridY * 23;
        const kiteColors = ['#ff4444', '#4488ff', '#ffcc22', '#44cc44', '#ff66cc'];
        const kCol = kiteColors[kSeed % kiteColors.length];
        const kx = x + Math.sin(t * 0.8 + kSeed) * 6;
        const ky = y + th * 0.1 - 20 * scale + Math.sin(t * 1.2 + kSeed) * 3;
        // Diamond kite shape
        ctx.fillStyle = kCol;
        ctx.beginPath();
        ctx.moveTo(Math.floor(kx), Math.floor(ky - 4));
        ctx.lineTo(Math.floor(kx + 3), Math.floor(ky));
        ctx.lineTo(Math.floor(kx), Math.floor(ky + 4));
        ctx.lineTo(Math.floor(kx - 3), Math.floor(ky));
        ctx.closePath();
        ctx.fill();
        // String
        ctx.strokeStyle = 'rgba(100, 100, 100, 0.3)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.floor(kx), Math.floor(ky + 4));
        ctx.lineTo(Math.floor(x - 2), Math.floor(y + th / 2));
        ctx.stroke();
        // Tail ribbons
        ctx.strokeStyle = kCol;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.floor(kx), Math.floor(ky + 4));
        const tailWag = Math.sin(t * 3 + kSeed) * 3;
        ctx.lineTo(Math.floor(kx + tailWag), Math.floor(ky + 10));
        ctx.lineTo(Math.floor(kx - tailWag * 0.5), Math.floor(ky + 14));
        ctx.stroke();
      }

      // Snowman during snow weather
      const snowWeather = this.game.weather;
      if (snowWeather && snowWeather.state === 'snow') {
        const smX = Math.floor(x + 8);
        const smY = Math.floor(y + th / 2 - 2);
        // Bottom ball
        ctx.fillStyle = '#eeeeff';
        ctx.beginPath();
        ctx.arc(smX, smY, 4, 0, Math.PI * 2);
        ctx.fill();
        // Top ball (head)
        ctx.beginPath();
        ctx.arc(smX, smY - 6, 3, 0, Math.PI * 2);
        ctx.fill();
        // Coal eyes
        ctx.fillStyle = '#222';
        ctx.fillRect(smX - 2, smY - 7, 1, 1);
        ctx.fillRect(smX + 1, smY - 7, 1, 1);
        // Carrot nose
        ctx.fillStyle = '#ff8833';
        ctx.fillRect(smX, smY - 6, 2, 1);
        // Stick arms
        ctx.strokeStyle = '#664422';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(smX - 4, smY - 2);
        ctx.lineTo(smX - 8, smY - 5);
        ctx.moveTo(smX + 4, smY - 2);
        ctx.lineTo(smX + 8, smY - 5);
        ctx.stroke();
      }

      // Falling leaves drifting from park trees
      const leafAmb = this.game.dayNightCycle
        ? this.game.dayNightCycle.getAmbientLight() : 1;
      if (leafAmb > 0.5) {
        const leafColors = ['#cc6622', '#dd8833', '#bb4411', '#ddaa33'];
        const LEAF_COUNT = 3;
        const leafSeed = deco.gridX * 7 + deco.gridY * 13;
        for (let li = 0; li < LEAF_COUNT; li++) {
          const lPhase = (t * 0.4 + leafSeed + li * 3.3) % 4;
          if (lPhase > 3) continue; // gap between cycles
          const progress = lPhase / 3;
          const lx = x - 6 + li * 8 + Math.sin(t * 1.5 + li * 2) * 5;
          const ly = y + th * 0.2 - 10 + progress * 22;
          const lAlpha = progress < 0.8 ? 0.7 : 0.7 * (1 - (progress - 0.8) / 0.2);
          ctx.fillStyle = leafColors[(leafSeed + li) % leafColors.length];
          ctx.globalAlpha = lAlpha;
          ctx.fillRect(Math.floor(lx), Math.floor(ly), 2, 2);
          ctx.globalAlpha = 1;
        }
      }

    } else if (deco.type === 'fountain') {
      // Blue-ish tile base
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw / 2, y + th / 2);
      ctx.lineTo(x, y + th);
      ctx.lineTo(x - tw / 2, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = '#335577';
      ctx.fill();
      ctx.strokeStyle = '#223355';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Basin (small ellipse)
      ctx.beginPath();
      ctx.ellipse(x, y + th / 2, 10 * scale, 5 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#2266cc';
      ctx.fill();
      ctx.strokeStyle = '#aabbcc';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Stepping stones around fountain base
      const stoneAngles = [0.3, 1.0, 1.7, 2.4, 3.1, 3.8, 4.5, 5.2];
      const stoneR = 12 * scale;
      ctx.fillStyle = '#8899aa';
      for (let si = 0; si < stoneAngles.length; si++) {
        const sa = stoneAngles[si];
        const stX = x + Math.cos(sa) * stoneR;
        const stY = y + th / 2 + Math.sin(sa) * stoneR * 0.4;
        ctx.fillRect(Math.floor(stX), Math.floor(stY), 2, 1);
      }

      // Center spout
      ctx.fillStyle = '#88bbdd';
      ctx.fillRect(x - 1, y + th / 2 - 10 * scale, 2, 8 * scale);

      // Splash particles — animated
      for (let i = 0; i < 4; i++) {
        const angle = (t * 2 + i * 1.57) % (Math.PI * 2);
        const px = x + Math.cos(angle) * 5;
        const py = y + th / 2 - 10 * scale + Math.sin(angle) * 3 - 2;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.floor(px), Math.floor(py), 2, 2);
      }

      // Dancing water jets — three arcs that pulse in height
      for (let ji = 0; ji < 3; ji++) {
        const jetPhase = t * 2.5 + ji * 2.1;
        const jetH = (6 + Math.sin(jetPhase) * 4) * scale;
        const jetX = x + (ji - 1) * 5 * scale;
        const jetBaseY = y + th / 2 - 8 * scale;
        // Jet stream
        ctx.fillStyle = '#aaddff';
        ctx.fillRect(Math.floor(jetX), Math.floor(jetBaseY - jetH), 1, Math.floor(jetH));
        // Droplet at peak
        const dropAlpha = 0.5 + Math.sin(jetPhase * 1.5) * 0.3;
        ctx.fillStyle = `rgba(200, 230, 255, ${dropAlpha})`;
        ctx.fillRect(Math.floor(jetX - 1), Math.floor(jetBaseY - jetH - 1), 3, 2);
      }

      // Rainbow mist in fountain spray during daytime
      if (this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.6) {
        const rbAlpha = 0.15 + 0.05 * Math.sin(t * 2);
        const rbX = x;
        const rbY = y + th / 2 - 12 * scale;
        const rbW = 8;
        ctx.save();
        ctx.globalAlpha = rbAlpha;
        const rainbowColors = ['#ff0000', '#ff8800', '#ffff00', '#00ff00', '#0088ff', '#8800ff'];
        for (let ri = 0; ri < rainbowColors.length; ri++) {
          ctx.beginPath();
          ctx.arc(rbX, rbY + 4, rbW - ri, Math.PI, 0);
          ctx.strokeStyle = rainbowColors[ri];
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Fountain glow at night — illuminated water jets
      if (this.game.dayNightCycle) {
        const fntNight = 1 - this.game.dayNightCycle.getAmbientLight();
        if (fntNight > 0.3) {
          ctx.save();
          // Underwater light glow in basin
          ctx.globalAlpha = fntNight * 0.4;
          ctx.fillStyle = '#44ccff';
          ctx.shadowColor = '#44ccff';
          ctx.shadowBlur = 12;
          // Color cycling underwater light — shifts between blue/purple/teal
          const fntColorT = t * 0.5;
          const fntR = Math.floor(60 + Math.sin(fntColorT) * 30);
          const fntG = Math.floor(180 + Math.sin(fntColorT * 0.7 + 1) * 40);
          const fntB = 255;
          ctx.fillStyle = `rgb(${fntR},${fntG},${fntB})`;
          ctx.shadowColor = `rgb(${fntR},${fntG},${fntB})`;
          ctx.beginPath();
          ctx.ellipse(x, y + th / 2, 8 * scale, 4 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          // Lit water jet sparkles
          ctx.shadowBlur = 6;
          ctx.globalAlpha = fntNight * 0.7;
          for (let ji = 0; ji < 3; ji++) {
            const ja = (t * 3 + ji * 2.1) % (Math.PI * 2);
            const jx = x + Math.cos(ja) * 4;
            const jy = y + th / 2 - 10 * scale + Math.sin(ja) * 2 - 3;
            ctx.fillStyle = '#aaeeff';
            ctx.beginPath();
            ctx.arc(Math.floor(jx), Math.floor(jy), 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // Coin toss sparkle at fountain base — occasional golden glint
      const coinCycle = (t * 0.7) % 5;
      if (coinCycle < 0.6) {
        const coinAlpha = (1 - coinCycle / 0.6) * 0.6;
        const coinX = x + Math.sin(deco.gridX * 7.3) * 4;
        const coinY = y + th / 2 + 1;
        ctx.fillStyle = `rgba(255, 215, 0, ${coinAlpha})`;
        ctx.fillRect(Math.floor(coinX), Math.floor(coinY), 1, 1);
        if (coinCycle < 0.3) {
          ctx.fillStyle = `rgba(255, 240, 150, ${coinAlpha * 0.5})`;
          ctx.fillRect(Math.floor(coinX - 1), Math.floor(coinY - 1), 3, 1);
        }
      }

    } else if (deco.type === 'road') {
      // Grey path tile
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw / 2, y + th / 2);
      ctx.lineTo(x, y + th);
      ctx.lineTo(x - tw / 2, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = '#555555';
      ctx.fill();
      ctx.strokeStyle = '#333333';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Center dashed line (isometric perspective: runs from top-left to bottom-right)
      ctx.strokeStyle = '#cccc44';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x - tw / 4, y + th / 4);
      ctx.lineTo(x + tw / 4, y + th * 3 / 4);
      ctx.stroke();
      // Second line perpendicular
      ctx.beginPath();
      ctx.moveTo(x + tw / 4, y + th / 4);
      ctx.lineTo(x - tw / 4, y + th * 3 / 4);
      ctx.stroke();
      ctx.setLineDash([]);

    } else if (deco.type === 'pond') {
      // Grass border tile
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw / 2, y + th / 2);
      ctx.lineTo(x, y + th);
      ctx.lineTo(x - tw / 2, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = '#245216';
      ctx.fill();
      ctx.strokeStyle = '#1a3d12';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Water ellipse
      ctx.beginPath();
      ctx.ellipse(x, y + th / 2, 14 * scale, 7 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#2255aa';
      ctx.fill();

      // Ripple animation — concentric rings
      const ripplePhase = (t * 1.5) % 3;
      for (let r = 0; r < 2; r++) {
        const rp = (ripplePhase + r * 1.5) % 3;
        if (rp < 2) {
          const radius = 3 + rp * 5;
          const alpha = 1 - rp / 2;
          ctx.beginPath();
          ctx.ellipse(x, y + th / 2, radius, radius * 0.5, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(150, 200, 255, ${alpha * 0.5})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Lily pad floating on the pond surface
      const lilyAngle = t * 0.3 + 2.5; // offset from duck
      const lilyR = 5 * scale;
      const lilyX = x + Math.cos(lilyAngle) * lilyR;
      const lilyY = y + th / 2 + Math.sin(lilyAngle) * lilyR * 0.5;
      ctx.fillStyle = '#338833';
      ctx.beginPath();
      ctx.ellipse(Math.floor(lilyX), Math.floor(lilyY), 4, 2, 0, 0.2, Math.PI * 1.8);
      ctx.fill();
      // Tiny flower on lily pad
      ctx.fillStyle = '#ff88aa';
      ctx.fillRect(Math.floor(lilyX - 1), Math.floor(lilyY - 1), 2, 1);
      ctx.fillStyle = '#ffcc44';
      ctx.fillRect(Math.floor(lilyX), Math.floor(lilyY - 1), 1, 1);

      // Frozen pond overlay during snow weather
      const pondSnow = this.game.weather;
      if (pondSnow && pondSnow.state === 'snow') {
        ctx.beginPath();
        ctx.ellipse(x, y + th / 2, 13 * scale, 6.5 * scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(200, 220, 240, 0.5)';
        ctx.fill();
        // Ice crack lines
        ctx.strokeStyle = 'rgba(150, 180, 210, 0.4)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(x - 6, y + th / 2 - 2);
        ctx.lineTo(x + 4, y + th / 2 + 1);
        ctx.moveTo(x - 2, y + th / 2 + 3);
        ctx.lineTo(x + 6, y + th / 2 - 1);
        ctx.stroke();
      }

      // Swimming duck — tiny pixel duck circling the pond
      const duckAngle = t * 0.8;
      const duckRadius = 7 * scale;
      const duckX = x + Math.cos(duckAngle) * duckRadius;
      const duckY = y + th / 2 + Math.sin(duckAngle) * duckRadius * 0.5;
      const duckBob = Math.sin(t * 3) * 0.5;
      const duckDir = Math.cos(duckAngle) > 0 ? 1 : -1; // facing direction

      // V-shaped wake behind duck
      ctx.strokeStyle = 'rgba(150, 200, 255, 0.3)';
      ctx.lineWidth = 0.5;
      for (let w = 1; w <= 3; w++) {
        const wakeAge = w * 0.3;
        const wakeAngle = duckAngle - wakeAge;
        const wx = x + Math.cos(wakeAngle) * duckRadius;
        const wy = y + th / 2 + Math.sin(wakeAngle) * duckRadius * 0.5;
        ctx.globalAlpha = 0.3 - w * 0.08;
        ctx.beginPath();
        ctx.moveTo(Math.floor(wx), Math.floor(wy));
        ctx.lineTo(Math.floor(wx - 2 * duckDir), Math.floor(wy - 1.5));
        ctx.moveTo(Math.floor(wx), Math.floor(wy));
        ctx.lineTo(Math.floor(wx - 2 * duckDir), Math.floor(wy + 1.5));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Duck body (yellow-orange)
      const dx = Math.floor(duckX);
      const dy = Math.floor(duckY + duckBob);
      ctx.fillStyle = '#ffcc33';
      ctx.fillRect(dx - 1, dy - 1, 3, 2);
      // Duck head
      ctx.fillStyle = '#ffdd44';
      ctx.fillRect(dx + duckDir, dy - 2, 2, 2);
      // Beak
      ctx.fillStyle = '#ff8800';
      ctx.fillRect(dx + duckDir * 2, dy - 2, 1, 1);
    }

    // Stone sundial near pond edge
    if (deco.type === 'pond') {
      const sdX = Math.floor(x - 10 * scale);
      const sdY = Math.floor(y + th * 0.6);
      // Pedestal
      ctx.fillStyle = '#999988';
      ctx.fillRect(sdX, sdY, 4, 2);
      ctx.fillRect(sdX + 1, sdY + 2, 2, 1);
      // Face disc
      ctx.fillStyle = '#bbbbaa';
      ctx.fillRect(sdX - 1, sdY - 1, 6, 1);
      // Shadow gnomon — tracks sun position
      if (this.game.dayNightCycle) {
        const sdTod = this.game.dayNightCycle.getTimeOfDay();
        const sdAngle = (sdTod - 0.25) * Math.PI * 2;
        const sdLen = 2;
        ctx.fillStyle = '#555';
        ctx.fillRect(Math.floor(sdX + 2 + Math.cos(sdAngle) * sdLen), sdY - 1, 1, 1);
      }
    }

    // Pond frog sitting on the grass edge
    if (deco.type === 'pond' && this.game.dayNightCycle) {
      const frogAmb = this.game.dayNightCycle.getAmbientLight();
      if (frogAmb > 0.4) {
        const frogT = t;
        const frogHop = Math.sin(frogT * 2) > 0.9 ? -2 : 0; // occasional hop
        const frogX = Math.floor(x + 12);
        const frogY = Math.floor(y + th / 2 + 4 + frogHop);
        // Body (green)
        ctx.fillStyle = '#33aa33';
        ctx.fillRect(frogX, frogY, 3, 2);
        // Eyes
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(frogX, frogY - 1, 1, 1);
        ctx.fillRect(frogX + 2, frogY - 1, 1, 1);
        ctx.fillStyle = '#111';
        ctx.fillRect(frogX, frogY - 1, 1, 1);
        // Splash rings when frog hops
        if (frogHop < 0) {
          const splashAlpha = 0.4 + Math.sin(frogT * 8) * 0.2;
          ctx.strokeStyle = `rgba(120, 180, 255, ${splashAlpha})`;
          ctx.lineWidth = 0.5;
          for (let sr = 0; sr < 2; sr++) {
            const splR = 2 + sr * 2.5;
            ctx.globalAlpha = splashAlpha * (1 - sr * 0.4);
            ctx.beginPath();
            ctx.ellipse(frogX + 1, frogY + 3, splR, splR * 0.4, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
    }

    // Pond dragonfly hovering and darting (daytime)
    if (deco.type === 'pond' && this.game.dayNightCycle) {
      const dfAmb = this.game.dayNightCycle.getAmbientLight();
      if (dfAmb > 0.6) {
        const dfT = t;
        const dfPhase = dfT * 1.2 + deco.gridX * 5.3;
        const dfX = x + Math.sin(dfPhase) * 10 + Math.sin(dfT * 3.7) * 3;
        const dfY = y + th * 0.3 + Math.sin(dfPhase * 1.5) * 4 - 4;
        const dfWing = Math.abs(Math.sin(dfT * 12));
        // Body
        ctx.fillStyle = '#2288aa';
        ctx.fillRect(Math.floor(dfX), Math.floor(dfY), 2, 1);
        // Wings (flutter)
        ctx.fillStyle = `rgba(180, 220, 255, ${0.4 + dfWing * 0.3})`;
        ctx.fillRect(Math.floor(dfX - 1), Math.floor(dfY - dfWing), 1, 1);
        ctx.fillRect(Math.floor(dfX + 2), Math.floor(dfY - dfWing), 1, 1);
      }
    }

    // Pond turtle — slowly swimming across the pond surface
    if (deco.type === 'pond' && this.game.dayNightCycle) {
      const turtAmb = this.game.dayNightCycle.getAmbientLight();
      if (turtAmb > 0.4) {
        const turtT = t;
        const turtSeed = deco.gridX * 13 + deco.gridY * 29;
        const turtPhase = (turtT * 0.3 + turtSeed) % 8;
        const turtProg = turtPhase / 8; // 0-1 across pond
        const turtX = Math.floor(x - 8 + turtProg * 16);
        const turtY = Math.floor(y + th / 2 + 2 + Math.sin(turtT * 0.8 + turtSeed) * 2);
        // Shell
        ctx.fillStyle = '#446633';
        ctx.fillRect(turtX, turtY, 3, 2);
        // Head poking forward
        ctx.fillStyle = '#558844';
        ctx.fillRect(turtX + 3, turtY, 1, 1);
        // Tiny wake ripple behind
        ctx.strokeStyle = 'rgba(180, 220, 255, 0.25)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(turtX - 1, turtY + 1);
        ctx.lineTo(turtX - 3, turtY + 2);
        ctx.stroke();
      }
    }

    // Pond fireflies — tiny glowing yellow-green dots drifting over water at night
    if (deco.type === 'pond' && this.game.dayNightCycle) {
      const ffNight = 1 - this.game.dayNightCycle.getAmbientLight();
      if (ffNight > 0.3) {
        const ffSeed = deco.gridX * 11 + deco.gridY * 23;
        const FF_COUNT = 5;
        for (let fi = 0; fi < FF_COUNT; fi++) {
          const ffPhase = t * (0.4 + fi * 0.15) + ffSeed + fi * 2.3;
          const ffx = x + Math.sin(ffPhase) * 10 + Math.cos(ffPhase * 0.7 + fi) * 5;
          const ffy = y + th * 0.3 + Math.sin(ffPhase * 1.3 + fi * 1.7) * 6 - 3;
          // Pulse glow on/off cycle
          const ffPulse = Math.sin(t * 3 + fi * 1.4);
          if (ffPulse > -0.2) {
            const ffAlpha = ffNight * (0.3 + ffPulse * 0.4);
            // Glow halo
            ctx.fillStyle = `rgba(180, 255, 100, ${ffAlpha * 0.3})`;
            ctx.fillRect(Math.floor(ffx - 1), Math.floor(ffy - 1), 3, 3);
            // Bright center dot
            ctx.fillStyle = `rgba(220, 255, 120, ${ffAlpha})`;
            ctx.fillRect(Math.floor(ffx), Math.floor(ffy), 1, 1);
          }
        }
      }
    }

    // Butterflies around parks and fountains during daytime
    if ((deco.type === 'park' || deco.type === 'fountain') && this.game.dayNightCycle) {
      const bAmb = this.game.dayNightCycle.getAmbientLight();
      if (bAmb > 0.6) {
        const bSeed = deco.gridX * 17 + deco.gridY * 31;
        const BF_COUNT = 2;
        for (let bi = 0; bi < BF_COUNT; bi++) {
          const bPhase = t * (0.6 + bi * 0.2) + bSeed + bi * 3.7;
          const bfx = x + Math.sin(bPhase) * 12;
          const bfy = y + th * 0.3 - 8 * scale + Math.sin(bPhase * 2) * 5 - bi * 4;
          const wingFlap = Math.abs(Math.sin(t * 8 + bi * 2));
          const wingW = 2 + wingFlap * 1.5;
          const wingH = 1 + wingFlap;
          const bColors = ['#ff66aa', '#ffaa33', '#66ccff', '#aa66ff', '#ffdd44'];
          const bCol = bColors[(bSeed + bi) % bColors.length];
          ctx.fillStyle = bCol;
          ctx.fillRect(Math.floor(bfx - wingW), Math.floor(bfy), Math.ceil(wingW), Math.ceil(wingH));
          ctx.fillRect(Math.floor(bfx + 1), Math.floor(bfy), Math.ceil(wingW), Math.ceil(wingH));
          ctx.fillStyle = '#333';
          ctx.fillRect(Math.floor(bfx), Math.floor(bfy), 1, 2);
        }
      }
    }

    // Park bench with sitting person (daytime)
    if (deco.type === 'park' && this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.5) {
      const bnchX = Math.floor(x - 8 * scale);
      const bnchY = Math.floor(y + th * 0.5);
      // Bench legs
      ctx.fillStyle = '#555555';
      ctx.fillRect(bnchX, bnchY + 3, 1, 2);
      ctx.fillRect(bnchX + 7, bnchY + 3, 1, 2);
      // Seat
      ctx.fillStyle = '#886644';
      ctx.fillRect(bnchX, bnchY + 2, 8, 1);
      // Back rest
      ctx.fillStyle = '#775533';
      ctx.fillRect(bnchX, bnchY, 8, 2);
      // Sitting person
      ctx.fillStyle = '#336699';
      ctx.fillRect(bnchX + 2, bnchY - 2, 2, 2);
      ctx.fillStyle = '#ffcc88';
      ctx.fillRect(bnchX + 2, bnchY - 3, 2, 1);
    }

    // Park playground swing set (daytime)
    if (deco.type === 'park' && this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.5) {
      const swT = t;
      const swX = Math.floor(x + 6 * scale);
      const swY = Math.floor(y + th * 0.4);
      const swH = 8;
      // A-frame supports
      ctx.fillStyle = '#666688';
      ctx.fillRect(swX, swY - swH, 1, swH);
      ctx.fillRect(swX + 8, swY - swH, 1, swH);
      // Top bar
      ctx.fillRect(swX, swY - swH, 9, 1);
      // Swing rope + seat — swinging back and forth
      const swAngle = Math.sin(swT * 2.5) * 0.5;
      const seatDx = Math.sin(swAngle) * 5;
      const seatDy = Math.cos(swAngle) * 5;
      const ropeTopX = swX + 4;
      const seatX = Math.floor(ropeTopX + seatDx);
      const seatY = Math.floor(swY - swH + seatDy + 1);
      // Rope
      ctx.strokeStyle = '#888866';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(ropeTopX, swY - swH);
      ctx.lineTo(seatX, seatY);
      ctx.stroke();
      // Seat
      ctx.fillStyle = '#aa4422';
      ctx.fillRect(seatX - 1, seatY, 3, 1);
    }

    // Park basketball hoop (daytime)
    if (deco.type === 'park' && this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.5) {
      const bkX = Math.floor(x - 8 * scale);
      const bkY = Math.floor(y + th * 0.25);
      // Post
      ctx.fillStyle = '#777788';
      ctx.fillRect(bkX, bkY - 10, 1, 10);
      // Backboard
      ctx.fillStyle = '#eeeeee';
      ctx.fillRect(bkX - 2, bkY - 12, 5, 4);
      ctx.strokeStyle = '#cc0000';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(bkX - 1, bkY - 11, 3, 2);
      // Rim (orange ring)
      ctx.fillStyle = '#ff6622';
      ctx.fillRect(bkX - 1, bkY - 8, 3, 1);
      // Net (simple dangling lines)
      ctx.strokeStyle = '#cccccc';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(bkX - 1, bkY - 7);
      ctx.lineTo(bkX, bkY - 5);
      ctx.moveTo(bkX + 1, bkY - 7);
      ctx.lineTo(bkX, bkY - 5);
      ctx.stroke();
    }

    // Park trash can
    if (deco.type === 'park') {
      const tcX = Math.floor(x + 10 * scale);
      const tcY = Math.floor(y + th * 0.6);
      // Can body
      ctx.fillStyle = '#336633';
      ctx.fillRect(tcX, tcY - 4, 3, 4);
      // Lid
      ctx.fillStyle = '#448844';
      ctx.fillRect(tcX - 1, tcY - 5, 5, 1);
      // Lid handle
      ctx.fillStyle = '#555';
      ctx.fillRect(tcX + 1, tcY - 6, 1, 1);
    }

    // Park picnic table
    if (deco.type === 'park') {
      const ptX = Math.floor(x - 4 * scale);
      const ptY = Math.floor(y + th * 0.7);
      // Table top
      ctx.fillStyle = '#996633';
      ctx.fillRect(ptX, ptY, 8, 1);
      // Table legs
      ctx.fillStyle = '#885522';
      ctx.fillRect(ptX + 1, ptY + 1, 1, 2);
      ctx.fillRect(ptX + 6, ptY + 1, 1, 2);
      // Bench seats (narrower, on both sides)
      ctx.fillStyle = '#aa7744';
      ctx.fillRect(ptX - 1, ptY + 1, 3, 1);
      ctx.fillRect(ptX + 6, ptY + 1, 3, 1);
      // Bench legs
      ctx.fillStyle = '#885522';
      ctx.fillRect(ptX - 1, ptY + 2, 1, 1);
      ctx.fillRect(ptX + 8, ptY + 2, 1, 1);
    }

    // ── Park sundial ──
    if (deco.type === 'park' && this.game.dayNightCycle) {
      const sdAmb = this.game.dayNightCycle.getAmbientLight();
      if (sdAmb > 0.4) {
        const sdX = Math.floor(x + 6 * scale);
        const sdY = Math.floor(y + th * 0.55);
        const sdT = this.game.dayNightCycle.getTimeOfDay();
        // Stone pedestal
        ctx.fillStyle = '#aaa';
        ctx.fillRect(sdX - 1, sdY + 1, 5, 2);
        // Dial face (flat circle approximation)
        ctx.fillStyle = '#ccccbb';
        ctx.fillRect(sdX - 2, sdY - 1, 7, 2);
        ctx.fillRect(sdX - 1, sdY - 2, 5, 1);
        // Hour marks
        ctx.fillStyle = '#777';
        ctx.fillRect(sdX - 2, sdY, 1, 1);
        ctx.fillRect(sdX + 4, sdY, 1, 1);
        ctx.fillRect(sdX + 1, sdY - 2, 1, 1);
        // Gnomon (shadow-casting stick)
        ctx.fillStyle = '#555';
        ctx.fillRect(sdX + 1, sdY - 3, 1, 2);
        // Shadow from gnomon — tracks sun position
        const sdSunAngle = (sdT - 0.25) * Math.PI;
        const sdLen = 3;
        const sdDx = Math.cos(sdSunAngle) * sdLen;
        const sdDy = Math.sin(sdSunAngle) * sdLen * 0.3;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.fillRect(Math.floor(sdX + 1 + sdDx), Math.floor(sdY - 1 + sdDy), 1, 1);
        ctx.fillRect(Math.floor(sdX + 1 + sdDx * 0.5), Math.floor(sdY - 1 + sdDy * 0.5), 1, 1);
      }
    }

    // ── Park bench ──
    if (deco.type === 'park') {
      const pbX = Math.floor(x + 5 * scale);
      const pbY = Math.floor(y + th * 0.4);
      // Bench seat
      ctx.fillStyle = '#885522';
      ctx.fillRect(pbX, pbY, 8, 1);
      // Backrest
      ctx.fillStyle = '#774411';
      ctx.fillRect(pbX, pbY - 2, 8, 1);
      // Legs
      ctx.fillStyle = '#665533';
      ctx.fillRect(pbX, pbY + 1, 1, 2);
      ctx.fillRect(pbX + 7, pbY + 1, 1, 2);
      // Armrests
      ctx.fillStyle = '#774411';
      ctx.fillRect(pbX - 1, pbY - 1, 1, 2);
      ctx.fillRect(pbX + 8, pbY - 1, 1, 2);
    }

    // ── Park birdbath ──
    if (deco.type === 'park') {
      const bbX = Math.floor(x - 7 * scale);
      const bbY = Math.floor(y + th * 0.5);
      // Pedestal
      ctx.fillStyle = '#aaaaaa';
      ctx.fillRect(bbX + 1, bbY + 1, 2, 3);
      ctx.fillRect(bbX, bbY + 4, 4, 1);
      // Basin
      ctx.fillStyle = '#bbbbbb';
      ctx.fillRect(bbX - 1, bbY - 1, 6, 2);
      // Water
      ctx.fillStyle = '#5599cc';
      ctx.fillRect(bbX, bbY, 4, 1);
      // Visiting bird (perched on rim, daytime only)
      if (this.game.dayNightCycle && this.game.dayNightCycle.getAmbientLight() > 0.5) {
        const bbBird = Math.sin(t * 0.3 + deco.gridX * 7) > 0;
        if (bbBird) {
          ctx.fillStyle = '#cc6633';
          ctx.fillRect(bbX + 4, bbY - 3, 2, 2);
          ctx.fillStyle = '#ffcc88';
          ctx.fillRect(bbX + 4, bbY - 3, 1, 1);
          // Beak
          ctx.fillStyle = '#dd8800';
          ctx.fillRect(bbX + 6, bbY - 3, 1, 1);
        }
      }
    }

    // Kid with butterfly net chasing butterflies (parks, daytime)
    if (deco.type === 'park' && this.game.dayNightCycle) {
      const kidAmb = this.game.dayNightCycle.getAmbientLight();
      if (kidAmb > 0.6) {
        const kidT = t * 0.5;
        const kidX = x + Math.sin(kidT) * 10;
        const kidY = y + th * 0.6 + Math.cos(kidT * 1.3) * 3;
        // Body
        ctx.fillStyle = '#4488ff';
        ctx.fillRect(Math.floor(kidX), Math.floor(kidY), 2, 3);
        // Head
        ctx.fillStyle = '#ffcc88';
        ctx.fillRect(Math.floor(kidX), Math.floor(kidY - 1), 2, 1);
        // Net — stick + hoop
        const netAngle = Math.sin(t * 3) * 0.5;
        const netTipX = kidX + 2 + Math.cos(netAngle) * 5;
        const netTipY = kidY - 3 + Math.sin(netAngle) * 3;
        ctx.strokeStyle = '#885522';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.floor(kidX + 1), Math.floor(kidY));
        ctx.lineTo(Math.floor(netTipX), Math.floor(netTipY));
        ctx.stroke();
        // Net hoop
        ctx.strokeStyle = 'rgba(200, 200, 200, 0.5)';
        ctx.beginPath();
        ctx.arc(Math.floor(netTipX), Math.floor(netTipY), 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Dawn birdsong musical notes floating from park trees
    if (deco.type === 'park' && this.game.dayNightCycle) {
      const dawnTod = this.game.dayNightCycle.getTimeOfDay();
      if (dawnTod >= 0.2 && dawnTod <= 0.32) {
        const dawnIntensity = 1 - Math.abs(dawnTod - 0.26) / 0.06;
        const NOTE_COUNT = 3;
        ctx.font = '8px monospace';
        ctx.textAlign = 'center';
        for (let ni = 0; ni < NOTE_COUNT; ni++) {
          const nPhase = (t * 0.5 + ni * 1.7 + deco.gridX * 3) % 3;
          if (nPhase > 2) continue;
          const nProgress = nPhase / 2;
          const nx = x - 6 + ni * 8 + Math.sin(t + ni * 2) * 3;
          const ny = y + th * 0.3 - 14 * scale - nProgress * 15;
          const nAlpha = dawnIntensity * (1 - nProgress) * 0.7;
          ctx.fillStyle = `rgba(80, 60, 40, ${nAlpha})`;
          ctx.fillText('\u266A', Math.floor(nx), Math.floor(ny));
        }
      }
    }

    // Fireflies around parks and ponds at night
    if ((deco.type === 'park' || deco.type === 'pond') && this.game.dayNightCycle) {
      const ffNight = 1 - this.game.dayNightCycle.getAmbientLight();
      if (ffNight > 0.4) {
        const ffSeed = deco.gridX * 23 + deco.gridY * 41;
        const FF_COUNT = 4;
        for (let fi = 0; fi < FF_COUNT; fi++) {
          const ffPhase = t * (0.3 + fi * 0.15) + ffSeed + fi * 5.1;
          const ffx = x + Math.sin(ffPhase * 0.7 + fi) * 14;
          const ffy = y + th * 0.3 + Math.cos(ffPhase * 0.5 + fi * 2) * 8 - fi * 2;
          const glowPulse = Math.max(0, Math.sin(t * 3 + fi * 1.7));
          const glowAlpha = glowPulse * ffNight * 0.9;
          if (glowAlpha > 0.05) {
            ctx.save();
            ctx.shadowColor = '#aaff44';
            ctx.shadowBlur = 6;
            ctx.fillStyle = `rgba(200, 255, 80, ${glowAlpha})`;
            ctx.beginPath();
            ctx.arc(Math.floor(ffx), Math.floor(ffy), 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }
    }

    ctx.restore();
  }

  // ── Auto-Road Rendering — "Ship It" Sam ──

  drawAutoRoad(road) {
    const { ctx } = this;
    const { x, y } = this.gridToScreen(road.gridX, road.gridY);
    const tw = this.tileWidth;
    const th = this.tileHeight;

    const cycle = this.game.dayNightCycle;
    const ambient = cycle ? cycle.getAmbientLight() : 1;
    const isNight = ambient < 0.5;

    // Bridge rendering for roads on water — "Buttons" Boris
    if (road.bridge) {
      // Wooden bridge planks over water
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.lineTo(x + tw / 2 - 4, y + th / 2);
      ctx.lineTo(x, y + th - 2);
      ctx.lineTo(x - tw / 2 + 4, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = isNight ? '#5a4a30' : '#8B7355';
      ctx.fill();
      ctx.strokeStyle = isNight ? '#3a2a18' : '#6b5335';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Plank lines across the bridge
      ctx.strokeStyle = isNight ? '#4a3a20' : '#7a6345';
      ctx.lineWidth = 0.8;
      for (let i = -2; i <= 2; i++) {
        const py = y + th / 2 + i * 4;
        ctx.beginPath();
        ctx.moveTo(x - tw / 4 + Math.abs(i) * 3, py);
        ctx.lineTo(x + tw / 4 - Math.abs(i) * 3, py);
        ctx.stroke();
      }

      // Railing posts on sides
      ctx.fillStyle = isNight ? '#4a3a20' : '#6b5335';
      ctx.fillRect(x - tw / 2 + 6, y + th / 4 - 3, 2, 6);
      ctx.fillRect(x + tw / 2 - 8, y + th / 4 - 3, 2, 6);
      ctx.fillRect(x - tw / 2 + 6, y + th * 3 / 4 - 3, 2, 6);
      ctx.fillRect(x + tw / 2 - 8, y + th * 3 / 4 - 3, 2, 6);
      // Lanterns on bridge posts at night
      if (isNight) {
        const postXs = [x - tw / 2 + 7, x + tw / 2 - 7];
        const postYs = [y + th / 4 - 4, y + th * 3 / 4 - 4];
        ctx.save();
        ctx.shadowColor = '#ffcc44';
        ctx.shadowBlur = 4;
        for (let pi = 0; pi < postXs.length; pi++) {
          for (let pj = 0; pj < postYs.length; pj++) {
            ctx.fillStyle = '#ffdd66';
            ctx.fillRect(Math.floor(postXs[pi]), Math.floor(postYs[pj]), 1, 1);
          }
        }
        ctx.restore();
      }
      return; // Don't draw lane markings on bridges
    }

    // Road surface — darker grey isometric diamond
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.closePath();

    const baseGrey = isNight ? '#4a4a4a' : '#666666';
    ctx.fillStyle = baseGrey;
    ctx.fill();
    ctx.strokeStyle = '#444444';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Lane markings
    const markColor = isNight ? '#dddd55' : '#cccc44';
    ctx.strokeStyle = markColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);

    const type = road.type;

    // Center point of tile
    const cx = x;
    const cy = y + th / 2;

    // Cardinal edge midpoints (inline x/y to avoid object allocation)
    const nMidX = x + tw / 4, nMidY = y + th / 4;       // north edge mid (upper-right)
    const sMidX = x - tw / 4, sMidY = y + th * 3 / 4;   // south edge mid (lower-left)
    const eMidX = x + tw / 4, eMidY = y + th * 3 / 4;   // east edge mid (lower-right)
    const wMidX = x - tw / 4, wMidY = y + th / 4;       // west edge mid (upper-left)

    // Determine which directions are connected
    const hasN = type.includes('ns') || type.includes('_n') || type === 'crossroads' ||
                 type === 't_east' || type === 't_west' || type === 'corner_ne' || type === 'corner_nw';
    const hasS = type.includes('ns') || type.includes('_s') || type === 'crossroads' ||
                 type === 't_east' || type === 't_west' || type === 'corner_se' || type === 'corner_sw';
    const hasE = type.includes('ew') || type.includes('_e') || type === 'crossroads' ||
                 type === 't_north' || type === 't_south' || type === 'corner_ne' || type === 'corner_se';
    const hasW = type.includes('ew') || type.includes('_w') || type === 'crossroads' ||
                 type === 't_north' || type === 't_south' || type === 'corner_nw' || type === 'corner_sw';

    // Draw lane markings from each connected edge to center
    if (hasN) {
      ctx.beginPath();
      ctx.moveTo(nMidX, nMidY);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    if (hasS) {
      ctx.beginPath();
      ctx.moveTo(sMidX, sMidY);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    if (hasE) {
      ctx.beginPath();
      ctx.moveTo(eMidX, eMidY);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    if (hasW) {
      ctx.beginPath();
      ctx.moveTo(wMidX, wMidY);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }

    ctx.setLineDash([]);

    // Streetlights — visible poles by day, warm glow at dusk/night — "Buttons" Boris
    const nightFactor = 1 - ambient;
    const showLight = type === 'crossroads' || type.startsWith('t_') ||
                      type.startsWith('corner_');
    if (showLight) {
      const poleX = Math.floor(cx + tw / 4);
      const poleY = Math.floor(cy - 1);
      const poleH = 8;

      // Pole (always visible)
      ctx.fillStyle = ambient < 0.7 ? '#666666' : '#888888';
      ctx.fillRect(poleX, poleY - poleH, 1, poleH);
      ctx.fillRect(poleX - 2, poleY - poleH, 3, 1);

      // Lamp glow fades in at dusk (nightFactor > 0.2)
      if (nightFactor > 0.2) {
        const glowAlpha = Math.min(1, (nightFactor - 0.2) * 1.5);

        // Outer warm halo
        ctx.beginPath();
        ctx.arc(poleX - 1, poleY - poleH, 8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 220, 120, ${glowAlpha * 0.15})`;
        ctx.fill();

        // Inner glow
        ctx.beginPath();
        ctx.arc(poleX - 1, poleY - poleH, 4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 230, 140, ${glowAlpha * 0.35})`;
        ctx.fill();

        // Lamp bulb
        ctx.beginPath();
        ctx.arc(poleX - 1, poleY - poleH, 1.5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 240, 180, ${glowAlpha * 0.9})`;
        ctx.fill();

        // Ground light pool
        ctx.beginPath();
        ctx.ellipse(poleX - 1, poleY + 2, 6, 3, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 220, 120, ${glowAlpha * 0.08})`;
        ctx.fill();
      }
    }

    // Traffic light at crossroads — cycles red/yellow/green
    if (type === 'crossroads') {
      const cycle2 = this.game.dayNightCycle;
      const tTime = cycle2 ? cycle2.getTimeOfDay() * 600 : 0;
      const lightPhase = Math.floor(tTime + road.gridX * 3 + road.gridY * 7) % 3;
      const tlX = Math.floor(cx - tw / 4 - 2);
      const tlY = Math.floor(cy - 10);
      // Post
      ctx.fillStyle = isNight ? '#555' : '#777';
      ctx.fillRect(tlX, tlY, 1, 10);
      // Housing
      ctx.fillStyle = '#333';
      ctx.fillRect(tlX - 1, tlY - 6, 3, 6);
      // Lights
      const colors2 = ['#ff3333', '#ffcc00', '#33cc33'];
      for (let li = 0; li < 3; li++) {
        ctx.fillStyle = li === lightPhase ? colors2[li] : '#222';
        ctx.fillRect(tlX, tlY - 5 + li * 2, 1, 1);
      }
      // Active light glow at night
      if (nightFactor > 0.3) {
        ctx.save();
        ctx.shadowColor = colors2[lightPhase];
        ctx.shadowBlur = 4;
        ctx.fillStyle = colors2[lightPhase];
        ctx.fillRect(tlX, tlY - 5 + lightPhase * 2, 1, 1);
        ctx.restore();
      }

      // Steam vent rising from crossroad manhole
      const steamT = cycle2 ? cycle2.getTimeOfDay() * 100 : 0;
      const steamPhase = (steamT + road.gridX * 11 + road.gridY * 7) % 5;
      if (steamPhase < 3) {
        const sp = steamPhase / 3;
        const svx = cx + Math.sin(steamT * 2 + road.gridY) * 2;
        const svy = cy - sp * 14;
        const svAlpha = Math.max(0, 0.25 * (1 - sp));
        const svR = 2 + sp * 3;
        ctx.beginPath();
        ctx.arc(Math.floor(svx), Math.floor(svy), svR, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(200, 200, 210, ${svAlpha})`;
        ctx.fill();
      }
    }

    // Manhole steam on straight roads (less frequent than crossroads)
    if (type === 'ns' || type === 'ew') {
      const mhSeed = (road.gridX * 47 + road.gridY * 31) % 100;
      if (mhSeed < 30) { // only 30% of straight roads have manholes
        const mhCycle = this.game.dayNightCycle;
        const mhT = mhCycle ? mhCycle.getTimeOfDay() * 100 : 0;
        const mhPhase = (mhT + mhSeed) % 6;
        // Manhole cover dot
        ctx.fillStyle = isNight ? '#3a3a3a' : '#555555';
        ctx.fillRect(Math.floor(cx - 1), Math.floor(cy - 1), 2, 2);
        // Steam wisp
        if (mhPhase < 2.5) {
          const mp = mhPhase / 2.5;
          const msx = cx + Math.sin(mhT * 1.5) * 1.5;
          const msy = cy - mp * 10;
          const msAlpha = Math.max(0, 0.2 * (1 - mp));
          ctx.fillStyle = `rgba(200, 200, 220, ${msAlpha})`;
          ctx.fillRect(Math.floor(msx), Math.floor(msy), 2, 1);
        }
      }
    }

    // Street lamp with warm glow at night
    if (isNight) {
      const lampSeed = (road.gridX * 23 + road.gridY * 41) % 100;
      if (lampSeed < 25) { // 25% of roads get a lamp
        const lampX = Math.floor(x + tw / 2 - 4);
        const lampY = Math.floor(y + th / 4);
        // Pole
        ctx.fillStyle = '#555';
        ctx.fillRect(lampX, lampY - 8, 1, 8);
        // Lamp head
        ctx.fillStyle = '#777';
        ctx.fillRect(lampX - 1, lampY - 9, 3, 1);
        // Light glow
        ctx.save();
        ctx.fillStyle = '#ffdd66';
        ctx.shadowColor = '#ffcc44';
        ctx.shadowBlur = 6;
        ctx.globalAlpha = 0.7;
        ctx.fillRect(lampX - 1, lampY - 10, 3, 1);
        ctx.restore();
        // Pool of light on ground
        ctx.fillStyle = 'rgba(255, 220, 100, 0.08)';
        ctx.beginPath();
        ctx.ellipse(lampX, lampY + 2, 6, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Draw tiny pixel cars that drive along roads — "Ship It" Sam
  drawRoadCars() {
    const { ctx } = this;
    const autoRoads = this.game.autoRoads;
    if (!autoRoads) return;

    for (const car of autoRoads.cars) {
      // Interpolate position between current tile and target tile
      const t = car.progress;
      const fromScreen = this.gridToScreen(car.gridX, car.gridY);
      const toScreen = this.gridToScreen(car.targetX, car.targetY);

      const sx = fromScreen.x + (toScreen.x - fromScreen.x) * t;
      const sy = fromScreen.y + (toScreen.y - fromScreen.y) * t;

      // Draw car as small isometric diamond — size depends on direction
      const carW = 6;
      const carH = 3;

      ctx.save();
      ctx.translate(sx, sy + this.tileHeight / 2); // center on tile

      ctx.beginPath();
      ctx.moveTo(0, -carH);
      ctx.lineTo(carW, 0);
      ctx.lineTo(0, carH);
      ctx.lineTo(-carW, 0);
      ctx.closePath();

      ctx.fillStyle = car.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Tiny windshield highlight
      ctx.fillStyle = 'rgba(200,220,255,0.6)';
      ctx.fillRect(-1, -1, 2, 1);

      // Headlights at night
      const { nightFactor } = this._getAmbient();
      if (nightFactor > 0.3) {
        const dx = toScreen.x - fromScreen.x;
        const dy = toScreen.y - fromScreen.y;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = (dx / len) * carW;
        const ny = (dy / len) * carH;
        ctx.shadowColor = '#ffee88';
        ctx.shadowBlur = 6;
        ctx.fillStyle = '#ffee66';
        ctx.beginPath();
        ctx.arc(nx * 0.8, ny * 0.8, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // Tire splash spray during rain
      const splashW = this.game.weather;
      if (splashW && splashW.state === 'rain') {
        ctx.fillStyle = 'rgba(150, 190, 220, 0.4)';
        for (let si = 0; si < 3; si++) {
          const ssx = -carW + Math.sin(t * 20 + si * 2.3) * 3;
          const ssy = Math.sin(t * 15 + si * 4.1) * 2;
          ctx.fillRect(Math.floor(ssx), Math.floor(ssy), 1, 1);
        }
      }

      ctx.restore();
    }
  }

  drawHover() {
    const { ctx } = this;
    const hover = this.game.input.hoveredCell;
    if (!hover) return;
    const { gridX, gridY } = hover;
    if (gridX < 0 || gridX >= this.game.grid.width || gridY < 0 || gridY >= this.game.grid.height) return;

    const { x, y } = this.gridToScreen(gridX, gridY);
    const tw = this.tileWidth;
    const th = this.tileHeight;
    const tool = this.game.currentTool;
    const building = this.game.grid.getBuilding(gridX, gridY);
    const decoration = this.game.grid.getDecoration(gridX, gridY);

    // Bulldoze tool: red tint on buildings or decorations — "Juice" Jenny
    if (tool === 'bulldoze' && (building || decoration)) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw / 2, y + th / 2);
      ctx.lineTo(x, y + th);
      ctx.lineTo(x - tw / 2, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 50, 50, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#ff4444';
      ctx.lineWidth = 2;
      ctx.stroke();
      return;
    }

    // Inspect tool: blue tint on buildings — "Juice" Jenny
    if (tool === 'inspect' && building) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw / 2, y + th / 2);
      ctx.lineTo(x, y + th);
      ctx.lineTo(x - tw / 2, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(100, 180, 255, 0.3)';
      ctx.fill();
      ctx.strokeStyle = '#66bbff';
      ctx.lineWidth = 2;
      ctx.stroke();
      return;
    }

    // Build tool with selected type: ghost preview — "Ship It" Sam
    const selType = this.game.selectedBuildingType;
    if (tool === 'build' && selType && BUILDING_CONFIGS[selType]) {
      const config = BUILDING_CONFIGS[selType];
      const canPlace = this.game.grid.canPlace(gridX, gridY);
      const canAfford = this.game.coins >= this.game.getBuildingCost(selType);
      const valid = canPlace && canAfford;

      // Draw ghost building as semi-transparent iso box
      const ghostH = config.baseHeight;
      const tintColor = valid ? 'rgba(80, 255, 80, 0.25)' : 'rgba(255, 50, 50, 0.25)';
      const ghostColors = valid
        ? ['rgba(120,220,120,0.4)', 'rgba(90,190,90,0.4)', 'rgba(70,160,70,0.4)']
        : ['rgba(220,120,120,0.4)', 'rgba(190,90,90,0.4)', 'rgba(160,70,70,0.4)'];

      this._drawIsoBox(ctx, x, y, tw, th, ghostH, ghostColors);

      // Tile tint diamond
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tw / 2, y + th / 2);
      ctx.lineTo(x, y + th);
      ctx.lineTo(x - tw / 2, y + th / 2);
      ctx.closePath();
      ctx.fillStyle = tintColor;
      ctx.fill();
      ctx.strokeStyle = valid ? '#44ff44' : '#ff4444';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Synergy bonus preview — "Ship It" Sam
      if (valid) {
        const synergies = BUILDING_SYNERGIES[selType];
        if (synergies) {
          const adj = this.game.grid.getAdjacentBuildings(gridX, gridY);
          let bestBonus = 0;
          for (const syn of synergies) {
            for (const nb of adj) {
              if (syn.neighbors.includes(nb.type) && syn.bonus > bestBonus) {
                bestBonus = syn.bonus;
              }
            }
          }
          if (bestBonus > 0) {
            const pct = `+${Math.round(bestBonus * 100)}%`;
            ctx.font = 'bold 11px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#44ff88';
            ctx.strokeStyle = 'rgba(0,0,0,0.6)';
            ctx.lineWidth = 3;
            ctx.strokeText(pct, x, y - ghostH - 8);
            ctx.fillText(pct, x, y - ghostH - 8);
          }
        }
      }
      return;
    }

    // Default hover: white diamond outline
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.closePath();
    ctx.strokeStyle = '#ffffff88';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Draw demolish countdown ring and red overlay — "Buttons" Boris
  drawDemolishOverlay() {
    const target = this.game.demolishTarget;
    if (!target) return;

    const { ctx } = this;
    const progress = this.game.getDemolishProgress();
    const building = this.game.grid.getBuilding(target.gridX, target.gridY);
    if (!building) return;

    const screen = this.gridToScreen(target.gridX, target.gridY);
    const tw = this.tileWidth;
    const th = this.tileHeight;
    const height = building.height;

    // Shake offset — increases with progress
    const shakeAmp = progress * 4;
    const shakeX = Math.sin(Date.now() * 0.03) * shakeAmp;
    const shakeY = Math.cos(Date.now() * 0.04) * shakeAmp * 0.5;
    const sx = screen.x + shakeX;
    const sy = screen.y + shakeY;

    // Red tint overlay on building faces (grows with progress)
    const redAlpha = progress * 0.4;
    ctx.save();
    ctx.globalAlpha = redAlpha;
    ctx.fillStyle = '#ff0000';

    // Right face
    ctx.beginPath();
    ctx.moveTo(sx + tw / 2, sy + th / 2 - height);
    ctx.lineTo(sx + tw / 2, sy + th / 2);
    ctx.lineTo(sx, sy + th);
    ctx.lineTo(sx, sy + th - height);
    ctx.closePath();
    ctx.fill();

    // Left face
    ctx.beginPath();
    ctx.moveTo(sx - tw / 2, sy + th / 2 - height);
    ctx.lineTo(sx - tw / 2, sy + th / 2);
    ctx.lineTo(sx, sy + th);
    ctx.lineTo(sx, sy + th - height);
    ctx.closePath();
    ctx.fill();

    // Top face
    ctx.beginPath();
    ctx.moveTo(sx, sy - height);
    ctx.lineTo(sx + tw / 2, sy + th / 2 - height);
    ctx.lineTo(sx, sy + th - height);
    ctx.lineTo(sx - tw / 2, sy + th / 2 - height);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Countdown ring — arc around building center
    const ringCenterY = sy + th / 2 - height / 2;
    const ringRadius = Math.max(tw / 2, height / 2) + 8;
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + progress * Math.PI * 2;

    ctx.save();
    ctx.lineWidth = 4;
    // Background ring (dark)
    ctx.beginPath();
    ctx.arc(sx, ringCenterY, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.stroke();
    // Progress ring (red)
    ctx.beginPath();
    ctx.arc(sx, ringCenterY, ringRadius, startAngle, endAngle);
    ctx.strokeStyle = `rgba(255, ${Math.floor(80 * (1 - progress))}, 0, 0.8)`;
    ctx.stroke();
    ctx.restore();
  }

  // Draw red X at failed placement location — "Buttons" Boris
  drawFailEffect() {
    const effect = this.game.failEffect;
    if (!effect) return;

    const { ctx } = this;
    const screen = this.gridToScreen(effect.gridX, effect.gridY);
    const alpha = Math.min(1, effect.timer * 2);
    const size = 10;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ff3333';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';

    // Draw X
    ctx.beginPath();
    ctx.moveTo(screen.x - size, screen.y + this.tileHeight / 2 - size);
    ctx.lineTo(screen.x + size, screen.y + this.tileHeight / 2 + size);
    ctx.moveTo(screen.x + size, screen.y + this.tileHeight / 2 - size);
    ctx.lineTo(screen.x - size, screen.y + this.tileHeight / 2 + size);
    ctx.stroke();

    // Red circle around the X
    ctx.beginPath();
    ctx.arc(screen.x, screen.y + this.tileHeight / 2, size + 4, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 50, 50, ${alpha * 0.6})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Canvas-rendered inspect info bubble above building — "Buttons" Boris
  drawInspectBubble() {
    const bubble = this.game.inspectBubble;
    if (!bubble) return;

    const building = this.game.grid.getBuilding(bubble.gridX, bubble.gridY);
    if (!building) { this.game.inspectBubble = null; return; }

    const config = BUILDING_CONFIGS[building.type];
    if (!config) return;

    const { ctx } = this;
    const screen = this.gridToScreen(bubble.gridX, bubble.gridY);
    const bx = screen.x;
    const by = screen.y - building.height - 20; // above building

    // Compute synergy info before sizing the bubble — Mia
    const synRules = BUILDING_SYNERGIES[building.type];
    let synergyText = '';
    if (synRules) {
      const adjacent = this.game.grid.getAdjacentBuildings(bubble.gridX, bubble.gridY);
      const adjTypes = new Set(adjacent.map(b => b.type));
      for (const rule of synRules) {
        const match = rule.neighbors.find(n => adjTypes.has(n));
        if (match) {
          const matchConfig = BUILDING_CONFIGS[match];
          const pct = Math.round(rule.bonus * 100);
          synergyText = `\u{1F91D} +${pct}% (${matchConfig ? matchConfig.name : match})`;
          break;
        }
      }
    }

    // Satisfaction info lines for RCI buildings
    const hasSat = building.satisfaction !== undefined && config.zone && RCI_ZONES[config.zone];
    const satPct = hasSat ? Math.round(building.satisfaction * 100) : 0;
    const factors = building.satisfactionFactors;

    // Bubble dimensions — expand if showing satisfaction
    const bw = 140;
    const extraH = hasSat ? 26 : 0;
    const bh = (synergyText ? 108 : 95) + extraH;
    const left = bx - bw / 2;
    const top = by - bh;

    ctx.save();

    // Bubble background with rounded rect
    ctx.beginPath();
    const r = 8;
    ctx.moveTo(left + r, top);
    ctx.lineTo(left + bw - r, top);
    ctx.arcTo(left + bw, top, left + bw, top + r, r);
    ctx.lineTo(left + bw, top + bh - r);
    ctx.arcTo(left + bw, top + bh, left + bw - r, top + bh, r);
    ctx.lineTo(left + r, top + bh);
    ctx.arcTo(left, top + bh, left, top + bh - r, r);
    ctx.lineTo(left, top + r);
    ctx.arcTo(left, top, left + r, top, r);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 10, 30, 0.92)';
    ctx.fill();

    // Zone color border
    const zoneDef = config.zone ? ZONE_COLORS[config.zone] : null;
    ctx.strokeStyle = zoneDef
      ? `rgba(${zoneDef.r}, ${zoneDef.g}, ${zoneDef.b}, 0.7)`
      : 'rgba(255, 220, 80, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Arrow pointing down to building
    ctx.beginPath();
    ctx.moveTo(bx - 6, top + bh);
    ctx.lineTo(bx, top + bh + 8);
    ctx.lineTo(bx + 6, top + bh);
    ctx.fillStyle = 'rgba(10, 10, 30, 0.92)';
    ctx.fill();

    // Building emoji + name
    const emoji = INSPECT_EMOJIS[building.type] || '';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(emoji + ' ' + config.name, bx, top + 14);

    // Level as stars
    const maxStars = Math.min(building.maxLevel, 10);
    const starY = top + 28;
    const starW = Math.min(8, bw / maxStars);
    const starStartX = bx - (maxStars * starW) / 2;
    ctx.font = `${Math.min(10, starW + 2)}px monospace`;
    ctx.textAlign = 'left';
    for (let i = 0; i < maxStars; i++) {
      ctx.fillStyle = i < building.level ? '#ffdd44' : '#333344';
      ctx.fillText('\u2605', starStartX + i * starW, starY);
    }

    // Income as coin icons
    const income = building.getIncome();
    ctx.textAlign = 'center';
    ctx.font = '10px monospace';
    ctx.fillStyle = '#ffdd44';
    ctx.fillText(`\u{1F4B0} $${income}/tick`, bx, top + 42);

    // Upkeep cost
    const upkeep = (config.upkeep || 0) * building.level;
    if (upkeep > 0) {
      ctx.fillStyle = '#ff8866';
      ctx.fillText(`\u{1F527} -$${upkeep}/tick`, bx, top + 54);
    }

    // Utility coverage icons
    let utilY = top + 65;
    if (this.game.utilities) {
      const cov = this.game.utilities.getCoverage(bubble.gridX, bubble.gridY);
      ctx.font = '10px monospace';
      ctx.fillStyle = cov.hasPower ? '#ffcc00' : '#444';
      ctx.fillText('\u26A1', bx - 14, utilY);
      ctx.fillStyle = cov.hasWater ? '#44aaff' : '#444';
      ctx.fillText('\u{1F4A7}', bx + 14, utilY);
    }

    // Synergy bonus line — Mia
    if (synergyText) {
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#66ee88';
      ctx.fillText(synergyText, bx, top + 78);
    }

    // Satisfaction info for RCI buildings
    if (hasSat) {
      const satBaseY = synergyText ? top + 90 : top + 78;
      const satColor = satPct >= 70 ? SAT_COLOR_HIGH : satPct >= 40 ? SAT_COLOR_MID : SAT_COLOR_LOW;
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = satColor;
      ctx.fillText(`Satisfaction: ${satPct}%`, bx, satBaseY);
      if (factors) {
        ctx.fillStyle = '#aabbcc';
        const detailY = satBaseY + 13;
        if (config.zone === 'residential') {
          ctx.fillText(`Jobs: ${factors.jobs || 0} | Shops: ${factors.shopping || 0}`, bx, detailY);
        } else if (config.zone === 'commercial') {
          ctx.fillText(`Pop: ${factors.population || 0} | Goods: ${factors.goods || 0}`, bx, detailY);
        } else if (config.zone === 'industrial') {
          ctx.fillText(`Workers: ${factors.workers || 0} | Roads: ${factors.roads || 0}`, bx, detailY);
        }
      }
    }

    // Upgrade button (green bar at bottom)
    if (building.level < building.maxLevel) {
      const upgCost = this.game.getUpgradeCost(building);
      const canAfford = this.game.coins >= upgCost;
      const btnY = top + bh - 18;
      const btnW = bw - 16;
      const btnH = 14;
      const btnX = left + 8;

      ctx.fillStyle = canAfford ? 'rgba(40, 180, 80, 0.85)' : 'rgba(80, 80, 80, 0.7)';
      ctx.beginPath();
      ctx.moveTo(btnX + 4, btnY);
      ctx.lineTo(btnX + btnW - 4, btnY);
      ctx.arcTo(btnX + btnW, btnY, btnX + btnW, btnY + 4, 4);
      ctx.lineTo(btnX + btnW, btnY + btnH - 4);
      ctx.arcTo(btnX + btnW, btnY + btnH, btnX + btnW - 4, btnY + btnH, 4);
      ctx.lineTo(btnX + 4, btnY + btnH);
      ctx.arcTo(btnX, btnY + btnH, btnX, btnY + btnH - 4, 4);
      ctx.lineTo(btnX, btnY + 4);
      ctx.arcTo(btnX, btnY, btnX + 4, btnY, 4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = canAfford ? '#ffffff' : '#888';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`\u2B06 $${upgCost}`, bx, btnY + 11);
    } else {
      ctx.fillStyle = '#aaddff';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('MAX LEVEL', bx, top + bh - 8);
    }

    ctx.restore();
  }

  // ── Mini-map ── "Lint" Linda
  // Shows the full grid in a small corner overlay with viewport indicator.

  drawMiniMap(ctx, canvas) {
    const camera = this.game.camera;
    if (!camera) return;

    const grid = this.game.grid;
    const mapSize = 140;
    const padding = 10;
    const mapX = canvas.width - mapSize - padding;
    const mapY = canvas.height - mapSize - padding;

    ctx.save();

    // Background
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#111';
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.fillRect(mapX, mapY, mapSize, mapSize);
    ctx.strokeRect(mapX, mapY, mapSize, mapSize);
    ctx.globalAlpha = 1.0;

    // The iso grid forms a diamond. We need to map that diamond into the mini-map square.
    // Grid iso extents (in world coords, relative to offsetX/offsetY):
    //   Top vertex: grid(0,0)  -> iso(0, 0)
    //   Right vertex: grid(W,0) -> iso(W*tw/2, W*th/2)
    //   Bottom vertex: grid(W,H) -> iso((W-H)*tw/2, (W+H)*th/2)
    //   Left vertex: grid(0,H) -> iso(-H*tw/2, H*th/2)
    const tw = this.tileWidth;
    const th = this.tileHeight;
    const W = grid.width;
    const H = grid.height;

    // Bounding box of the iso diamond
    const isoMinX = -H * tw / 2;
    const isoMaxX = W * tw / 2;
    const isoMinY = 0;
    const isoMaxY = (W + H) * th / 2;

    const isoW = isoMaxX - isoMinX;
    const isoH = isoMaxY - isoMinY;

    // Scale to fit inside mapSize with some padding
    const innerPad = 6;
    const scaleX = (mapSize - innerPad * 2) / isoW;
    const scaleY = (mapSize - innerPad * 2) / isoH;
    const mapScale = Math.min(scaleX, scaleY);

    // Convert iso world coord to mini-map pixel
    const toMapX = (ix) => mapX + innerPad + (ix - isoMinX) * mapScale;
    const toMapY = (iy) => mapY + innerPad + (iy - isoMinY) * mapScale;

    // Draw grid diamond outline
    ctx.beginPath();
    ctx.moveTo(toMapX(0), toMapY(0));
    ctx.lineTo(toMapX(W * tw / 2), toMapY(W * th / 2));
    ctx.lineTo(toMapX((W - H) * tw / 2), toMapY((W + H) * th / 2));
    ctx.lineTo(toMapX(-H * tw / 2), toMapY(H * th / 2));
    ctx.closePath();
    ctx.fillStyle = '#1a3d12';
    ctx.fill();
    ctx.strokeStyle = '#2d5a1e';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Draw river tiles as blue dots on mini-map — "Buttons" Boris
    for (let gy = 0; gy < grid.height; gy++) {
      for (let gx = 0; gx < grid.width; gx++) {
        if (grid.isWater(gx, gy)) {
          const ix = (gx - gy) * (tw / 2);
          const iy = (gx + gy) * (th / 2);
          const mx = toMapX(ix);
          const my = toMapY(iy);
          ctx.fillStyle = '#2980b9';
          ctx.fillRect(mx - 2, my - 2, 4, 4);
        }
      }
    }

    // Draw buildings as colored dots
    for (const building of grid.buildings) {
      const ix = (building.gridX - building.gridY) * (tw / 2);
      const iy = (building.gridX + building.gridY) * (th / 2);
      const mx = toMapX(ix);
      const my = toMapY(iy);
      ctx.fillStyle = building.colors[0];
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    // Draw auto-roads as tiny grey dots on mini-map — "Ship It" Sam
    if (this.game.autoRoads) {
      for (let gy = 0; gy < grid.height; gy++) {
        for (let gx = 0; gx < grid.width; gx++) {
          if (this.game.autoRoads.getRoad(gx, gy)) {
            const ix = (gx - gy) * (tw / 2);
            const iy = (gx + gy) * (th / 2);
            const mx = toMapX(ix);
            const my = toMapY(iy);
            ctx.fillStyle = '#777';
            ctx.fillRect(mx - 1, my - 1, 2, 2);
          }
        }
      }
    }

    // Draw decorations as smaller dots
    for (const deco of grid.decorations) {
      const ix = (deco.gridX - deco.gridY) * (tw / 2);
      const iy = (deco.gridX + deco.gridY) * (th / 2);
      const mx = toMapX(ix);
      const my = toMapY(iy);
      ctx.fillStyle = MINI_MAP_DECO_COLORS[deco.type] || '#888';
      ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }

    // Draw viewport rectangle (white outline showing what the camera sees)
    // We need to convert the four screen corners to world coords, then to mini-map coords.
    const corners = [
      { sx: 0, sy: 0 },
      { sx: canvas.width, sy: 0 },
      { sx: canvas.width, sy: canvas.height },
      { sx: 0, sy: canvas.height },
    ];

    ctx.beginPath();
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i];
      // Invert camera transform to get world iso coords
      const worldX = (c.sx - canvas.width / 2) / camera.zoom - camera.x + canvas.width / 2 - this.offsetX;
      const worldY = (c.sy - canvas.height / 3) / camera.zoom - camera.y + canvas.height / 3 - this.offsetY;
      // worldX, worldY are iso-space coords (relative to offset origin)
      const mx = toMapX(worldX);
      const my = toMapY(worldY);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Returns the mini-map bounds for hit-testing (used by input handler).
   * -- "Lint" Linda
   */
  getMiniMapBounds() {
    const canvas = this.game.canvas;
    const mapSize = 140;
    const padding = 10;
    return {
      x: canvas.width - mapSize - padding,
      y: canvas.height - mapSize - padding,
      width: mapSize,
      height: mapSize,
    };
  }

  /**
   * Convert a screen click on the mini-map to a camera world target position.
   * Returns { worldX, worldY } or null if click is outside mini-map.
   * -- "Lint" Linda
   */
  miniMapScreenToWorld(screenX, screenY) {
    const bounds = this.getMiniMapBounds();
    if (screenX < bounds.x || screenX > bounds.x + bounds.width ||
        screenY < bounds.y || screenY > bounds.y + bounds.height) {
      return null;
    }

    const grid = this.game.grid;
    const tw = this.tileWidth;
    const th = this.tileHeight;
    const W = grid.width;
    const H = grid.height;

    const isoMinX = -H * tw / 2;
    const isoMaxX = W * tw / 2;
    const isoMinY = 0;
    const isoMaxY = (W + H) * th / 2;
    const isoW = isoMaxX - isoMinX;
    const isoH = isoMaxY - isoMinY;

    const innerPad = 6;
    const scaleX = (bounds.width - innerPad * 2) / isoW;
    const scaleY = (bounds.height - innerPad * 2) / isoH;
    const mapScale = Math.min(scaleX, scaleY);

    // Convert mini-map pixel back to iso world coords
    const isoX = (screenX - bounds.x - innerPad) / mapScale + isoMinX;
    const isoY = (screenY - bounds.y - innerPad) / mapScale + isoMinY;

    // Camera target: negative of world offset so camera centers on this point
    return { worldX: -isoX, worldY: -isoY };
  }

  // ─── Ambient life effects — "Ship It" Sam ─────────────────────

  _drawAmbientEffects(ctx, x, y, height, building) {
    const t = building.totalTime || 0;
    const config = BUILDING_CONFIGS[building.type];
    if (!config) return;

    // 1. Chimney smoke wisps for industrial buildings
    if (config.zone === 'industrial' && building.level >= 1) {
      this._drawChimneySmoke(ctx, x, y, height, t);
    }

    // 2. Rooftop birds on tall buildings (level 3+, height > 50)
    if (height > 50 && building.level >= 3) {
      this._drawRooftopBirds(ctx, x, y, height, t, building);
    }

    // 3. Waving flags on castle, hotel, tower
    if (building.type === 'castle' || building.type === 'hotel' || building.type === 'tower') {
      this._drawWavingFlag(ctx, x, y, height, t, building.type);
    }

    // 4. Rooftop cats on residential buildings (level 2+)
    if (config.zone === 'residential' && building.level >= 2) {
      const catSeed = Math.floor(building.windowSeed || 0);
      // Only some buildings get cats (based on seed)
      if (catSeed % 3 === 0) {
        this._drawRooftopCat(ctx, x, y, height, t, catSeed);
      }
    }
  }

  _drawChimneySmoke(ctx, x, y, height, t) {
    // 3 smoke wisps rising from chimney area, staggered in time
    for (let i = 0; i < 3; i++) {
      const phase = (t * 0.8 + i * 2.1) % 4.0; // 4s cycle per wisp
      if (phase > 3.0) continue; // gap between wisps
      const progress = phase / 3.0; // 0..1
      const alpha = (1 - progress) * 0.25;
      const smokeX = x + 6 + Math.sin(t * 0.5 + i * 1.7) * (3 + progress * 5);
      const smokeY = y - height - 4 - progress * 25;
      const size = 2 + progress * 3;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#aaaaaa';
      ctx.beginPath();
      ctx.arc(Math.floor(smokeX), Math.floor(smokeY), size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawRooftopBirds(ctx, x, y, height, t, building) {
    // Use building's seed for deterministic bird timing
    const seed = building.windowSeed || 0;
    const birdPhase = (t + seed) % 12; // 12s cycle

    // Bird sits on roof for 8s, then flies away for 4s
    if (birdPhase > 10) return; // no bird visible in gap

    const bx = x + Math.sin(seed * 7.3) * 8;
    let by = y - height - 2;
    let birdAlpha = 0.7;

    if (birdPhase > 8) {
      // Flying away phase (2s)
      const flyT = (birdPhase - 8) / 2;
      by -= flyT * 20;
      const flyX = bx + flyT * 15 * (seed > 500 ? 1 : -1);
      birdAlpha = 0.7 * (1 - flyT);
      this._drawBirdShape(ctx, Math.floor(flyX), Math.floor(by), birdAlpha, t);
      return;
    }

    // Sitting on roof — slight head bob
    by += Math.sin(t * 3 + seed) * 0.5;
    this._drawBirdShape(ctx, Math.floor(bx), Math.floor(by), birdAlpha, t);
  }

  _drawBirdShape(ctx, bx, by, alpha, t) {
    // Tiny 3-pixel V shape
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const wingFlap = Math.sin(t * 8) * 1.5;
    ctx.moveTo(bx - 3, by - 1 + wingFlap);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + 3, by - 1 - wingFlap);
    ctx.stroke();
    // Body dot
    ctx.fillStyle = '#444';
    ctx.fillRect(bx, by, 1, 1);
    ctx.globalAlpha = 1;
  }

  _drawWavingFlag(ctx, x, y, height, t, type) {
    // Flag pole position varies by type
    let poleX = x;
    let poleBaseY = y - height - 2;
    const poleH = 8;

    if (type === 'castle') {
      poleX = x - 4; // castle turret
    } else if (type === 'hotel') {
      poleX = x + 5;
    } else {
      poleX = x;
    }

    const flagColor = type === 'castle' ? '#dd2222' : type === 'hotel' ? '#ffcc00' : '#3366cc';

    // Pole
    ctx.fillStyle = '#888';
    ctx.fillRect(Math.floor(poleX), Math.floor(poleBaseY - poleH), 1, poleH);

    // Flag — 3 points, wave effect
    const flagW = 7;
    const flagH = 4;
    const wave = Math.sin(t * 3) * 1.5;
    const wave2 = Math.sin(t * 3 + 1) * 1;

    ctx.fillStyle = flagColor;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(Math.floor(poleX) + 1, Math.floor(poleBaseY - poleH));
    ctx.lineTo(Math.floor(poleX) + 1 + flagW, Math.floor(poleBaseY - poleH + flagH / 2 + wave));
    ctx.lineTo(Math.floor(poleX) + 1 + flagW * 0.5, Math.floor(poleBaseY - poleH + flagH / 2 + wave2));
    ctx.lineTo(Math.floor(poleX) + 1, Math.floor(poleBaseY - poleH + flagH));
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  _drawRooftopCat(ctx, x, y, height, t, seed) {
    const catX = Math.floor(x - 4 + (seed % 7));
    const catY = Math.floor(y - height - 3);
    const dir = seed % 2 === 0 ? 1 : -1;

    // Tail sway
    const tailWave = Math.sin(t * 2 + seed) * 3;

    // Stretch animation (every ~10 seconds for 1 second)
    const stretchPhase = (t + seed * 0.7) % 10;
    const isStretching = stretchPhase < 1;
    const stretchOffset = isStretching ? Math.sin(stretchPhase * Math.PI) * 2 : 0;

    // Body (oval-ish)
    const catColors = ['#444', '#885522', '#aaa', '#ff8833'];
    const catColor = catColors[seed % catColors.length];
    ctx.fillStyle = catColor;
    ctx.fillRect(catX - 2, catY - stretchOffset, 4 + (isStretching ? 1 : 0), 3);

    // Head
    ctx.fillRect(catX + dir * 3, catY - 1 - stretchOffset, 3, 3);

    // Ears (two tiny pixels)
    ctx.fillRect(catX + dir * 3, catY - 2 - stretchOffset, 1, 1);
    ctx.fillRect(catX + dir * 5, catY - 2 - stretchOffset, 1, 1);

    // Eyes (only visible when facing camera, i.e., dir = -1 which is left-facing)
    ctx.fillStyle = '#ffee00';
    ctx.fillRect(catX + dir * 4, catY - stretchOffset, 1, 1);

    // Tail
    ctx.strokeStyle = catColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(catX - dir * 2, catY + 1);
    ctx.quadraticCurveTo(catX - dir * 5, catY - 2 + tailWave, catX - dir * 6, catY - 4 + tailWave);
    ctx.stroke();
  }
}
