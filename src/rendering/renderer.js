import { Effects } from './effects.js';
import { BUILDING_CONFIGS, ZONE_COLORS } from '../core/building.js'; // — "Juice" Jenny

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
    for (let i = 0; i < 80; i++) {
      this.stars.push({
        nx: (i * 137 + 43) % 1920 / 1920,
        ny: (i * 97 + 17) % 400 / 1000,
        size: (i % 3 === 0) ? 2 : 1,
        twinkle: Math.random() * Math.PI * 2,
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
  }

  /**
   * Convert grid coordinates to screen coordinates.
   * When called during render (inside camera transform), returns transformed coords.
   * When called outside render, returns raw world coords + base offset.
   */
  gridToScreen(gridX, gridY) {
    const x = (gridX - gridY) * (this.tileWidth / 2) + this.offsetX;
    const y = (gridX + gridY) * (this.tileHeight / 2) + this.offsetY;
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

    // Draw ground tiles (back to front for proper overlap)
    for (let y = 0; y < this.game.grid.height; y++) {
      for (let x = 0; x < this.game.grid.width; x++) {
        this.drawGroundTile(x, y);
      }
    }

    // Draw auto-roads AFTER ground tiles, BEFORE shadows — "Ship It" Sam
    if (this.game.autoRoads) {
      for (let y = 0; y < this.game.grid.height; y++) {
        for (let x = 0; x < this.game.grid.width; x++) {
          const road = this.game.autoRoads.getRoad(x, y);
          if (road) {
            this.drawAutoRoad(road);
          }
        }
      }
      // Draw tiny cars on roads
      this.drawRoadCars();
    }

    // Compute sun position for shadow casting — "Buttons" Boris
    const cycle = this.game.dayNightCycle;
    const celestial = cycle ? cycle.getCelestialPosition() : null;
    const hasSunShadow = celestial && celestial.isSun;

    // Draw building shadows first (beneath all buildings)
    if (hasSunShadow) {
      for (let y = 0; y < this.game.grid.height; y++) {
        for (let x = 0; x < this.game.grid.width; x++) {
          const building = this.game.grid.getBuilding(x, y);
          if (building) {
            const screen = this.gridToScreen(building.gridX, building.gridY);
            const scale = building.animating ? building.animScale : 1;
            const height = building.height * scale;
            Effects.drawShadow(ctx, screen.x, screen.y, this.tileWidth, this.tileHeight, height, celestial.x, celestial.y);
          }
        }
      }
    }

    // Draw buildings and decorations (back to front) — Sam
    for (let y = 0; y < this.game.grid.height; y++) {
      for (let x = 0; x < this.game.grid.width; x++) {
        const cell = this.game.grid.getCell(x, y);
        if (cell) {
          if (cell.isDecoration) {
            this.drawDecoration(cell);
          } else {
            this.drawBuilding(cell);
          }
        }
      }
    }

    // Draw cloud layer over buildings — "Juice" Jenny
    this.drawCloudLayer();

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
          ctx.fillStyle = '#ffffff';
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
      for (const t of s.trail) { t.life -= dt * 2.5; }
      s.trail = s.trail.filter(t => t.life > 0);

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

    // Check if any building qualifies (level >= 15)
    const CLOUD_MIN_LEVEL = 15;
    let hasQualifying = false;
    for (let gy = 0; gy < grid.height; gy++) {
      for (let gx = 0; gx < grid.width; gx++) {
        const b = grid.getBuilding(gx, gy);
        if (b && b.level >= CLOUD_MIN_LEVEL) {
          hasQualifying = true;
          break;
        }
      }
      if (hasQualifying) break;
    }
    if (!hasQualifying) return;

    const cloudH = this._cloudLayerHeight;
    const cycle = this.game.dayNightCycle;
    const t = cycle ? cycle.getTimeOfDay() : 0;
    const isNight = cycle ? cycle.getAmbientLight() < 0.5 : false;
    const ambient = cycle ? cycle.getAmbientLight() : 1;

    // Drift offset: clouds move slowly left-to-right
    const driftX = (t * 4000) % 800 - 400;

    // Collect screen positions of tall building tops (above cloud layer)
    const tallTops = [];
    for (let gy = 0; gy < grid.height; gy++) {
      for (let gx = 0; gx < grid.width; gx++) {
        const b = grid.getBuilding(gx, gy);
        if (b && b.height > cloudH) {
          const screen = this.gridToScreen(b.gridX, b.gridY);
          const sx = screen.x + b.swayOffset;
          const sy = screen.y - cloudH;
          tallTops.push({ x: sx, y: sy, height: b.height });
        }
      }
    }

    // Draw each cloud blob
    ctx.save();
    for (const blob of this._cloudBlobs) {
      const cx = driftX + blob.offsetX;
      const cy = blob.offsetY;

      // Center cloud layer around the grid center at cloud height
      const gridCenterScreen = this.gridToScreen(grid.width / 2, grid.height / 2);
      const bx = gridCenterScreen.x + cx;
      const by = gridCenterScreen.y - cloudH + cy;

      // Compute alpha — reduce near tall building tops
      let alpha = blob.alphaBase;
      for (const top of tallTops) {
        const dx = bx - top.x;
        const dy = by - top.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const thinRadius = 60;
        if (dist < thinRadius) {
          alpha *= dist / thinRadius;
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

    // Apply idle sway (subtle horizontal offset)
    const x = baseX + building.swayOffset;

    // Multiply building colors by ambient light — darker at night. — Sam
    const ambient = this.game.dayNightCycle ? this.game.dayNightCycle.getAmbientLight() : 1;
    const colors = building.colors.map(c => this._dimColor(c, ambient));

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

    // Upgrade flash overlay
    if (building.flashing) {
      Effects.drawFlashOverlay(ctx, x, y, tw, th, height, building.flashTimer);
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

  // Helper: get ambient + nightFactor, used everywhere
  _getAmbient() {
    const ambient = this.game.dayNightCycle ? this.game.dayNightCycle.getAmbientLight() : 1;
    return { ambient, nightFactor: 1 - ambient };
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

    // Smoke wisps (animated)
    const t = building.totalTime || 0;
    for (let i = 0; i < 3; i++) {
      const sx = chimX + Math.sin(t * 1.5 + i * 2) * 3;
      const sy = chimTop - 4 - i * 5 - Math.sin(t + i) * 2;
      const alpha = 0.4 - i * 0.12;
      ctx.fillStyle = `rgba(200,200,210,${Math.max(0, alpha)})`;
      ctx.fillRect(Math.floor(sx), Math.floor(sy), 3, 2);
    }

    // Door — variant door colors — "Buttons" Boris
    const doorY = y + th - 10;
    const doorColors = ['#553311', '#332266', '#114433'];
    ctx.fillStyle = this._dimColor(doorColors[v], ambient);
    ctx.fillRect(Math.floor(x - 8), Math.floor(doorY), 5, 8);
    ctx.fillStyle = '#ffcc00';
    ctx.fillRect(Math.floor(x - 4), Math.floor(doorY + 4), 1, 1);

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

    for (const wp of winSlots) {
      const lit = ((Math.floor(wp.wx) * 7 + building.windowFlipGeneration) % 3) !== 0;
      ctx.fillStyle = lit && nightFactor > 0.3 ? '#ffee88' : (nightFactor > 0.3 ? '#1a2233' : '#8899bb');
      ctx.fillRect(Math.floor(wp.wx) - 2, Math.floor(wp.wy), 5, 5);
      if (lit && nightFactor > 0.3) {
        ctx.fillStyle = `rgba(255,255,200,${nightFactor * 0.3})`;
        ctx.fillRect(Math.floor(wp.wx) - 3, Math.floor(wp.wy) - 1, 7, 7);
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

    // ── HVAC / roof detail — variant 2 uses antenna — "Buttons" Boris ──
    const roofY = y - height;
    if (v === 2) {
      ctx.fillStyle = this._dimColor('#888888', ambient);
      ctx.fillRect(Math.floor(x + 3), Math.floor(roofY - 10), 1, 10);
      ctx.fillRect(Math.floor(x), Math.floor(roofY - 8), 7, 1);
      ctx.fillRect(Math.floor(x + 1), Math.floor(roofY - 6), 5, 1);
    } else {
      ctx.fillStyle = this._dimColor('#777788', ambient);
      ctx.fillRect(Math.floor(x - 10), Math.floor(roofY - 4), 6, 4);
      ctx.fillRect(Math.floor(x + 5), Math.floor(roofY - 3), 5, 3);
      ctx.fillStyle = this._dimColor('#555566', ambient);
      ctx.fillRect(Math.floor(x - 9), Math.floor(roofY - 3), 4, 2);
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

      // Windows per floor
      for (let w = 0; w < 2; w++) {
        const windowId = f * 7 + w * 13;
        const hash = (windowId * 31 + building.windowFlipGeneration * 17 + Math.floor(building.windowSeed)) % 5;
        const lit = hash !== 0;
        const rwx = x + 4 + w * 8 + isoShift;
        // Variant 2: wider windows — "Buttons" Boris
        const winW = v === 2 ? 6 : 4;
        const winH = v === 2 ? 4 : 5;
        ctx.fillStyle = lit && nightFactor > 0.3 ? '#ffee88' : (nightFactor > 0.3 ? '#1a2233' : '#8899aa');
        ctx.fillRect(Math.floor(rwx), Math.floor(floorY + 4), winW, winH);
        if (lit && nightFactor > 0.3) {
          ctx.fillStyle = `rgba(255,255,200,${nightFactor * 0.3})`;
          ctx.fillRect(Math.floor(rwx) - 1, Math.floor(floorY + 3), winW + 2, winH + 2);
        }
        const lwx = x - 6 - w * 8 - isoShift;
        ctx.fillStyle = lit && nightFactor > 0.3 ? '#ffdd44' : (nightFactor > 0.3 ? '#1a2233' : '#667788');
        ctx.fillRect(Math.floor(lwx), Math.floor(floorY + 4), winW, winH);
      }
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
        ctx.fillStyle = this._dimColor('#aaaaaa', ambient);
        ctx.fillRect(Math.floor(x + 6), Math.floor(roofY - 5), 1, 5);
        ctx.fillRect(Math.floor(x + 4), Math.floor(roofY - 7), 5, 2);
        ctx.fillRect(Math.floor(x + 3), Math.floor(roofY - 6), 1, 1);
      }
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
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = clothColors[c];
        ctx.fillRect(Math.floor(x - 10 + c * 7), Math.floor(lY + 1), 3, 4);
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

    // ── Awning scallops — variant colors — "Buttons" Boris ──
    const scallColors = ['#9944bb', '#886622', '#225588'];
    ctx.fillStyle = this._dimColor(scallColors[v], ambient);
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(Math.floor(x + 3 + i * 6), Math.floor(entY - 15), 4, 1);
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

    // ── Observation deck bulge (level 8+) ──
    if (level >= 8) {
      const deckY = y - height + height * 0.15;
      ctx.fillStyle = this._dimColor('#dd8844', ambient);
      ctx.fillRect(Math.floor(x - tw / 2 - 2), Math.floor(deckY), tw + 4, 4);
      ctx.fillStyle = this._dimColor('#cc7733', ambient);
      ctx.fillRect(Math.floor(x - tw / 2 - 3), Math.floor(deckY + 1), tw + 6, 2);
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
    // Hands
    const t = building.totalTime || 0;
    const hourA = (t * 0.1) % (Math.PI * 2);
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

        if (lit) {
          if (nightFactor > 0.3) {
            const warmColors = ['#ffee88', '#ffdd44', '#ffcc33', '#ffffaa'];
            const colorIdx = (windowId + building.windowFlipGeneration) % warmColors.length;
            ctx.fillStyle = warmColors[colorIdx];
          } else {
            ctx.fillStyle = '#8899aa';
          }
        } else {
          ctx.fillStyle = nightFactor > 0.3 ? '#1a2233' : '#667788';
        }
        ctx.fillRect(Math.floor(wx) - 2, Math.floor(wy), 4, 6);

        if (lit && nightFactor > 0.3) {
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
      // Gondola box
      ctx.fillStyle = this._dimColor(gColors[i], ambient);
      ctx.fillRect(Math.floor(gx) - 3, Math.floor(gy), 6, 5);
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

      // Flower dots
      const flowers = ['#ff6688', '#ffcc44', '#ff88aa', '#ffaacc'];
      ctx.fillStyle = flowers[0];
      ctx.fillRect(x + 10, y + th / 2 + 2, 2, 2);
      ctx.fillStyle = flowers[1];
      ctx.fillRect(x - 12, y + th / 2 + 6, 2, 2);
      ctx.fillStyle = flowers[2];
      ctx.fillRect(x + 2, y + th / 2 + 8, 2, 2);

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

    // Cardinal edge midpoints in iso space
    const nMid = { x: x + tw / 4, y: y + th / 4 };       // north edge mid (upper-right)
    const sMid = { x: x - tw / 4, y: y + th * 3 / 4 };   // south edge mid (lower-left)
    const eMid = { x: x + tw / 4, y: y + th * 3 / 4 };   // east edge mid (lower-right)
    const wMid = { x: x - tw / 4, y: y + th / 4 };       // west edge mid (upper-left)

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
      ctx.moveTo(nMid.x, nMid.y);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    if (hasS) {
      ctx.beginPath();
      ctx.moveTo(sMid.x, sMid.y);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    if (hasE) {
      ctx.beginPath();
      ctx.moveTo(eMid.x, eMid.y);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }
    if (hasW) {
      ctx.beginPath();
      ctx.moveTo(wMid.x, wMid.y);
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

    // Bubble dimensions
    const bw = 120;
    const bh = 80;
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

    // Building name
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(config.name, bx, top + 14);

    // Level as stars
    const maxStars = Math.min(building.maxLevel, 10);
    const starY = top + 26;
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
    ctx.fillText(`\u{1F4B0} $${income}/tick`, bx, top + 40);

    // Utility coverage icons
    let utilY = top + 52;
    if (this.game.utilities) {
      const cov = this.game.utilities.getCoverage(bubble.gridX, bubble.gridY);
      ctx.font = '10px monospace';
      ctx.fillStyle = cov.hasPower ? '#ffcc00' : '#444';
      ctx.fillText('\u26A1', bx - 14, utilY);
      ctx.fillStyle = cov.hasWater ? '#44aaff' : '#444';
      ctx.fillText('\u{1F4A7}', bx + 14, utilY);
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
      const decoColors = { park: '#33bb33', fountain: '#2266cc', road: '#777', pond: '#2255aa' };
      ctx.fillStyle = decoColors[deco.type] || '#888';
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
}
