// ============================================================
// MILESTONE MANAGER - by "Juice" Jenny, Engineer #2
// Every achievement deserves a CELEBRATION.
// Every little win should feel like the grand finale
// of a fireworks show at Disneyland ON your birthday.
// ============================================================

import { FireworkSystem } from '../rendering/fireworks.js';
import { BUILDING_CONFIGS } from './building.js'; // — "Ship It" Sam

export class MilestoneManager {
  constructor(game) {
    this.game = game;
    this.fireworks = new FireworkSystem(game);
    this.totalCoinsSpent = 0;

    // Banner state - for that glorious celebration text
    this.banner = {
      active: false,
      text: '',
      timer: 0,
      phase: 'idle',  // 'slide-in', 'display', 'fade-out', 'idle'
      y: -80,
      alpha: 1.0,
    };

    // All the milestones a budding city builder can achieve!
    this.milestones = [
      {
        id: 'ten_buildings',
        name: '10 Buildings!',
        triggered: false,
        check: (game) => game.grid.buildings.length >= 10,
      },
      {
        id: 'first_skyscraper',
        name: 'First Skyscraper!',
        triggered: false,
        check: (game) => game.grid.buildings.some(b => b.level >= 9),
      },
      {
        id: 'sky_high',
        name: 'Sky High!',
        triggered: false,
        check: (game) => game.grid.buildings.some(b => b.level >= 15),
      },
      {
        id: 'night_owl',
        name: 'Night Owl',
        triggered: false,
        check: (game) => {
          // Check if we just built during night
          // Night is time < 0.2 or time > 0.8
          const t = game.dayNightCycle.getTimeOfDay();
          const isNight = t < 0.2 || t > 0.8;
          return isNight && game.grid.buildings.length >= 1 && this._builtDuringNight;
        },
      },
      {
        id: 'full_grid',
        name: 'Full Grid!',
        triggered: false,
        check: (game) => {
          const total = game.grid.width * game.grid.height;
          return game.grid.buildings.length >= total;
        },
      },
      {
        id: 'big_spender',
        name: 'Big Spender',
        triggered: false,
        check: () => this.totalCoinsSpent >= 500,
      },
      // Population milestones — "Juice" Jenny
      {
        id: 'growing_town',
        name: 'Growing Town!',
        triggered: false,
        check: (game) => game.population && game.population.totalPopulation >= 50,
      },
      {
        id: 'bustling_city',
        name: 'Bustling City!',
        triggered: false,
        check: (game) => game.population && game.population.totalPopulation >= 200,
      },
      {
        id: 'metropolis',
        name: 'Metropolis!',
        triggered: false,
        check: (game) => game.population && game.population.totalPopulation >= 500,
      },
      // Landmark milestone — "Ship It" Sam
      {
        id: 'first_landmark',
        name: 'First Landmark!',
        triggered: false,
        check: (game) => game.grid.buildings.some(b => {
          const zone = BUILDING_CONFIGS[b.type] && BUILDING_CONFIGS[b.type].zone;
          return zone === 'landmark';
        }),
      },
      // Happiness milestones — "Juice" Jenny
      {
        id: 'happy_city',
        name: 'Happy City!',
        triggered: false,
        check: (game) => game.happiness && game.happiness.happiness >= 80,
      },
      {
        id: 'ecstatic',
        name: 'ECSTATIC!',
        triggered: false,
        check: (game) => game.happiness && game.happiness.happiness >= 100,
      },
    ];

    this._builtDuringNight = false;
    this._lastBuildingCount = 0;
  }

  // Called when coins are spent (from game.js)
  trackSpending(amount) {
    this.totalCoinsSpent += amount;
  }

  // Called when a building is placed during night
  notifyBuildDuringNight() {
    this._builtDuringNight = true;
  }

  checkMilestones(game) {
    // Detect new buildings placed during night
    const currentCount = game.grid.buildings.length;
    if (currentCount > this._lastBuildingCount) {
      const t = game.dayNightCycle.getTimeOfDay();
      const isNight = t < 0.2 || t > 0.8;
      if (isNight) {
        this._builtDuringNight = true;
      }
    }
    this._lastBuildingCount = currentCount;

    for (const milestone of this.milestones) {
      if (!milestone.triggered && milestone.check(game)) {
        milestone.triggered = true;
        this._celebrate(milestone, game);
      }
    }
  }

  _celebrate(milestone, game) {
    // PLAY THE FANFARE!
    game.audio.play('milestone');

    // LAUNCH THE FIREWORKS!
    this.fireworks.fireworkShow(game.canvas.width, game.canvas.height);

    // SHOW THE BANNER!
    this.banner.active = true;
    this.banner.text = milestone.name;
    this.banner.timer = 0;
    this.banner.phase = 'slide-in';
    this.banner.y = -80;
    this.banner.alpha = 1.0;
  }

  update(dt) {
    // Update fireworks
    this.fireworks.update(dt);

    // Update banner animation
    if (this.banner.active) {
      this.banner.timer += dt;
      const targetY = this.game.canvas.height * 0.28;

      switch (this.banner.phase) {
        case 'slide-in':
          // Slide in from top with a bouncy ease-out
          {
            const progress = Math.min(1, this.banner.timer / 0.5);
            // Elastic ease-out for that JUICY bounce
            const elastic = 1 - Math.pow(1 - progress, 3) * Math.cos(progress * Math.PI * 2.5);
            this.banner.y = -80 + (targetY + 80) * Math.min(1, elastic);
          }
          if (this.banner.timer >= 0.6) {
            this.banner.phase = 'display';
            this.banner.timer = 0;
            this.banner.y = targetY;
          }
          break;

        case 'display':
          // Hang there looking GLORIOUS for 2.5 seconds
          // Gentle float animation
          this.banner.y = targetY + Math.sin(this.banner.timer * 2) * 3;
          if (this.banner.timer >= 2.5) {
            this.banner.phase = 'fade-out';
            this.banner.timer = 0;
          }
          break;

        case 'fade-out':
          // Graceful fade + float upward
          {
            const fadeProgress = Math.min(1, this.banner.timer / 0.8);
            this.banner.alpha = 1 - fadeProgress;
            this.banner.y = targetY - fadeProgress * 40;
          }
          if (this.banner.timer >= 0.8) {
            this.banner.active = false;
            this.banner.phase = 'idle';
          }
          break;
      }
    }
  }

  render(ctx) {
    // Render fireworks BEHIND the banner
    this.fireworks.render(ctx);

    // Render celebration banner
    if (this.banner.active) {
      this._renderBanner(ctx);
    }
  }

  _renderBanner(ctx) {
    const centerX = ctx.canvas.width / 2;
    const y = this.banner.y;
    const text = this.banner.text;
    const alpha = this.banner.alpha;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Background glow/panel
    const panelWidth = Math.min(500, ctx.canvas.width * 0.8);
    const panelHeight = 90;
    const panelX = centerX - panelWidth / 2;
    const panelY = y - panelHeight / 2;

    // Dark panel with rounded corners (ish - we'll do pixel style)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(panelX + 4, panelY, panelWidth - 8, panelHeight);
    ctx.fillRect(panelX, panelY + 4, panelWidth, panelHeight - 8);
    ctx.fillRect(panelX + 2, panelY + 2, panelWidth - 4, panelHeight - 4);

    // Sparkly border
    const borderTimer = Date.now() / 100;
    const borderColors = ['#ff4455', '#ffcc00', '#00eeff', '#ff66cc', '#44ff88', '#aa77ff'];
    for (let i = 0; i < panelWidth; i += 6) {
      const colorIdx = Math.floor((i + borderTimer) / 6) % borderColors.length;
      ctx.fillStyle = borderColors[colorIdx];
      ctx.globalAlpha = alpha * (0.6 + 0.4 * Math.sin(borderTimer + i * 0.2));
      // Top border
      ctx.fillRect(panelX + i, panelY + 1, 4, 2);
      // Bottom border
      ctx.fillRect(panelX + i, panelY + panelHeight - 3, 4, 2);
    }
    // Side borders
    for (let i = 0; i < panelHeight; i += 6) {
      const colorIdx = Math.floor((i + borderTimer) / 6) % borderColors.length;
      ctx.fillStyle = borderColors[colorIdx];
      ctx.globalAlpha = alpha * (0.6 + 0.4 * Math.sin(borderTimer + i * 0.3));
      ctx.fillRect(panelX + 1, panelY + i, 2, 4);
      ctx.fillRect(panelX + panelWidth - 3, panelY + i, 2, 4);
    }

    ctx.globalAlpha = alpha;

    // "MILESTONE!" label on top
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffcc00';
    ctx.shadowColor = '#ff8800';
    ctx.shadowBlur = 6;
    ctx.fillText('MILESTONE ACHIEVED!', centerX, y - 18);

    // RAINBOW TEXT for the milestone name!
    ctx.font = 'bold 28px monospace';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 8;

    const rainbowColors = [
      '#ff4455', '#ff8833', '#ffcc00', '#44ff88',
      '#00eeff', '#aa77ff', '#ff66cc',
    ];

    // Measure total width for centering
    const charWidths = [];
    let totalWidth = 0;
    for (let i = 0; i < text.length; i++) {
      const w = ctx.measureText(text[i]).width;
      charWidths.push(w);
      totalWidth += w;
    }

    // Draw each character in a different rainbow color
    let charX = centerX - totalWidth / 2;
    const time = Date.now() / 200;
    for (let i = 0; i < text.length; i++) {
      const colorIdx = Math.floor(i + time) % rainbowColors.length;
      ctx.fillStyle = rainbowColors[colorIdx];

      // Per-character bounce
      const charBounce = Math.sin(time * 2 + i * 0.5) * 3;

      ctx.fillText(text[i], charX, y + 14 + charBounce);
      charX += charWidths[i];
    }

    // Small sparkle particles around the banner
    ctx.shadowBlur = 0;
    for (let i = 0; i < 12; i++) {
      const sx = panelX + Math.sin(time * 1.5 + i * 1.2) * panelWidth * 0.55 + panelWidth / 2;
      const sy = panelY + Math.cos(time * 1.8 + i * 0.9) * panelHeight * 0.7 + panelHeight / 2;
      const sparkleAlpha = alpha * (0.3 + 0.7 * Math.abs(Math.sin(time * 3 + i)));
      ctx.globalAlpha = sparkleAlpha;
      ctx.fillStyle = '#ffffff';
      const ss = 2 + Math.sin(time * 4 + i) * 1;
      // Tiny cross sparkle
      ctx.fillRect(Math.floor(sx), Math.floor(sy) - Math.floor(ss), 1, Math.floor(ss) * 2 + 1);
      ctx.fillRect(Math.floor(sx) - Math.floor(ss), Math.floor(sy), Math.floor(ss) * 2 + 1, 1);
    }

    ctx.restore();
  }
}
