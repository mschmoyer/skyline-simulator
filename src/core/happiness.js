// ============================================================
// HAPPINESS SYSTEM — by "Juice" Jenny, Engineer #2
// Citizens LOVE Randy's city. But does it SPARKLE? YES!
// Happiness ranges from 50 (content) to 100 (ECSTATIC!).
// It NEVER goes below 50. Only good vibes in this city!
// ============================================================

import { BUILDING_CONFIGS } from './building.js';

const MIN_HAPPINESS = 50;
const MAX_HAPPINESS = 100;
const RECALC_INTERVAL = 1.0; // recalculate once per second

// Happiness source contributions
const PARK_BONUS = 5;
const FOUNTAIN_BONUS = 5;
const POND_BONUS = 3;
const ZONE_BALANCE_BONUS = 10;
const POP_SATISFACTION_BONUS = 10;
const UTILITY_COVERAGE_BONUS = 10;
const CITY_SIZE_10_BONUS = 5;
const CITY_SIZE_25_BONUS = 5;
const TALL_BUILDING_BONUS = 2;
const TALL_BUILDING_MAX_BONUS = 10;
const TALL_BUILDING_THRESHOLD = 10;

// Threshold levels for visual/audio feedback
const THRESHOLD_HAPPY = 75;
const THRESHOLD_VERY_HAPPY = 80;
const THRESHOLD_NEAR_MAX = 90;
const THRESHOLD_ECSTATIC = 100;

export class HappinessSystem {
  constructor(game) {
    this.game = game;
    this.happiness = MIN_HAPPINESS;
    this.multiplier = 1.0;
    this.recalcTimer = 0;

    // Track thresholds for one-shot sound/milestone triggers
    this._reachedThresholds = new Set();

    // Floating hearts state (for happiness > 80)
    this.hearts = [];

    // Golden shimmer state (for happiness === 100)
    this.shimmerAlpha = 0;
  }

  update(dt) {
    this.recalcTimer += dt;
    if (this.recalcTimer >= RECALC_INTERVAL) {
      this.recalcTimer = 0;
      this._recalculate();
    }

    // Update floating hearts
    this._updateHearts(dt);

    // Update golden shimmer
    if (this.happiness >= THRESHOLD_ECSTATIC) {
      this.shimmerAlpha = 0.04 + 0.03 * Math.sin(Date.now() / 500);
    } else {
      this.shimmerAlpha = 0;
    }
  }

  _recalculate() {
    const grid = this.game.grid;
    let happiness = MIN_HAPPINESS;

    // Decorations
    for (const deco of grid.decorations) {
      if (deco.type === 'park') happiness += PARK_BONUS;
      else if (deco.type === 'fountain') happiness += FOUNTAIN_BONUS;
      else if (deco.type === 'pond') happiness += POND_BONUS;
    }

    // Landmark happiness bonuses — "Ship It" Sam
    for (const b of grid.buildings) {
      const config = BUILDING_CONFIGS[b.type];
      if (config && config.happinessBonus) {
        happiness += config.happinessBonus;
      }
    }

    // Zone balance (reuse existing calculation)
    const zoneSpread = this._getZoneSpread();
    if (zoneSpread > 0.3) {
      happiness += ZONE_BALANCE_BONUS;
    }

    // Population satisfaction
    if (this.game.population && this.game.population.satisfactionRatio > 0.7) {
      happiness += POP_SATISFACTION_BONUS;
    }

    // Utility coverage
    if (this.game.utilities) {
      const coveredCount = this._getUtilityCoveredCount();
      const totalBuildings = grid.buildings.length;
      if (totalBuildings > 0 && coveredCount / totalBuildings > 0.5) {
        happiness += UTILITY_COVERAGE_BONUS;
      }
    }

    // City size bonuses
    const buildingCount = grid.buildings.length;
    if (buildingCount > 10) happiness += CITY_SIZE_10_BONUS;
    if (buildingCount > 25) happiness += CITY_SIZE_25_BONUS;

    // Tall buildings
    let tallCount = 0;
    for (const b of grid.buildings) {
      if (b.level >= TALL_BUILDING_THRESHOLD) tallCount++;
    }
    happiness += Math.min(tallCount * TALL_BUILDING_BONUS, TALL_BUILDING_MAX_BONUS);

    // Clamp
    const oldHappiness = this.happiness;
    this.happiness = Math.max(MIN_HAPPINESS, Math.min(MAX_HAPPINESS, happiness));

    // Calculate multiplier: 1.0 at 50, 2.0 at 100
    this.multiplier = 1.0 + (this.happiness - MIN_HAPPINESS) / 50;

    // Check thresholds for sounds
    this._checkThresholds(oldHappiness);
  }

  _getZoneSpread() {
    const grid = this.game.grid;
    if (grid.buildings.length < 3) return 0;

    const counts = { residential: 0, commercial: 0, industrial: 0 };
    for (const b of grid.buildings) {
      const config = BUILDING_CONFIGS[b.type];
      if (config && config.zone && counts[config.zone] !== undefined) {
        counts[config.zone]++;
      }
    }
    const total = counts.residential + counts.commercial + counts.industrial;
    if (total === 0) return 0;

    const maxCount = Math.max(counts.residential, counts.commercial, counts.industrial);
    return 1 - (maxCount / total);
  }

  _getUtilityCoveredCount() {
    const utilities = this.game.utilities;
    if (!utilities) return 0;
    let covered = 0;
    for (const [, data] of utilities.coverage) {
      if (data.hasPower || data.hasWater) covered++;
    }
    return covered;
  }

  _checkThresholds(oldHappiness) {
    const thresholds = [THRESHOLD_HAPPY, THRESHOLD_NEAR_MAX, THRESHOLD_ECSTATIC];
    for (const threshold of thresholds) {
      if (this.happiness >= threshold && oldHappiness < threshold && !this._reachedThresholds.has(threshold)) {
        this._reachedThresholds.add(threshold);
        this.game.audio.play('happinessChime');
      }
    }
  }

  // Spawn floating hearts from residential buildings when happiness > 80
  _updateHearts(dt) {
    // Spawn new hearts
    if (this.happiness >= THRESHOLD_VERY_HAPPY) {
      const residentialBuildings = this.game.grid.buildings.filter(b => {
        const config = BUILDING_CONFIGS[b.type];
        return config && config.zone === 'residential';
      });

      // Spawn a heart every ~1.5 seconds from a random residential building
      if (residentialBuildings.length > 0 && Math.random() < dt * 0.7) {
        const b = residentialBuildings[Math.floor(Math.random() * residentialBuildings.length)];
        const screen = this.game.renderer.gridToScreen(b.gridX, b.gridY);
        this.hearts.push({
          x: screen.x + (Math.random() - 0.5) * 16,
          y: screen.y - b.height * 0.5,
          life: 2.0,
          maxLife: 2.0,
          size: 1 + Math.random(),
        });
      }
    }

    // Update existing hearts
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const heart = this.hearts[i];
      heart.life -= dt;
      heart.y -= dt * 12; // float upward
      heart.x += Math.sin(heart.life * 4) * dt * 3; // gentle sway
      if (heart.life <= 0) {
        this.hearts.splice(i, 1);
      }
    }
  }

  // Render floating hearts and golden shimmer (called in world-space)
  render(ctx) {
    // Floating hearts
    for (const heart of this.hearts) {
      const alpha = Math.min(1, heart.life / heart.maxLife * 2);
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = '#ff6699';
      const s = heart.size;
      const hx = Math.floor(heart.x);
      const hy = Math.floor(heart.y);
      // Tiny pixel heart: two dots on top, triangle below
      ctx.fillRect(hx - 1, hy, s, s);
      ctx.fillRect(hx + 1, hy, s, s);
      ctx.fillRect(hx - 1, hy + 1, s * 3, s);
      ctx.fillRect(hx, hy + 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // Render golden shimmer overlay (called in screen-space, covers entire canvas)
  renderShimmer(ctx) {
    if (this.shimmerAlpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = this.shimmerAlpha;
    ctx.fillStyle = '#ffdd44';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  // Get label for the current happiness level
  getLabel() {
    if (this.happiness >= 96) return 'ECSTATIC!';
    if (this.happiness >= 81) return 'Very Happy!';
    if (this.happiness >= 66) return 'Happy!';
    return 'Content';
  }

  // Get smiley face for the current happiness level
  getSmiley() {
    if (this.happiness >= 96) return '\u{1F60D}'; // heart-eyes
    if (this.happiness >= 81) return '\u{1F604}'; // big grin
    if (this.happiness >= 66) return '\u{1F642}'; // slight smile
    return '\u{1F610}'; // neutral
  }
}
