// Utility coverage system — "Buttons" Boris
// Computes power/water coverage for buildings within range of utility buildings.
// Bonuses are ALWAYS positive flat additions to income. Never multipliers, never negative.

import { BUILDING_CONFIGS } from './building.js';

export class UtilitySystem {
  constructor(grid) {
    this.grid = grid;
    // Per-building coverage data, keyed by "gridX,gridY"
    this.coverage = new Map();
  }

  /**
   * Recompute all utility coverage. Called after any building placement or upgrade.
   */
  recompute() {
    this.coverage.clear();

    const buildings = this.grid.buildings;
    const utilityBuildings = [];

    // Identify all utility buildings
    for (const b of buildings) {
      const config = BUILDING_CONFIGS[b.type];
      if (config && config.zone === 'utility' && config.utilityType) {
        utilityBuildings.push(b);
      }
    }

    // For each non-utility building, check coverage from each utility
    for (const b of buildings) {
      const config = BUILDING_CONFIGS[b.type];
      if (config && config.zone === 'utility') continue; // utilities don't boost themselves

      const key = `${b.gridX},${b.gridY}`;
      let data = this.coverage.get(key);
      if (!data) {
        data = { hasPower: false, hasWater: false, powerBonus: 0, waterBonus: 0 };
        this.coverage.set(key, data);
      }

      for (const util of utilityBuildings) {
        const utilConfig = BUILDING_CONFIGS[util.type];
        const radius = utilConfig.utilityRadius + Math.floor(util.level / 3);
        const dist = Math.abs(b.gridX - util.gridX) + Math.abs(b.gridY - util.gridY);

        if (dist <= radius) {
          const bonus = utilConfig.utilityBonus + Math.floor(util.level / 2);

          if (utilConfig.utilityType === 'power') {
            data.hasPower = true;
            // Take the best power bonus if covered by multiple power plants
            data.powerBonus = Math.max(data.powerBonus, bonus);
          } else if (utilConfig.utilityType === 'water') {
            data.hasWater = true;
            data.waterBonus = Math.max(data.waterBonus, bonus);
          }
        }
      }
    }
  }

  /**
   * Get the total utility flat bonus for a specific building.
   * Always >= 0.
   */
  getBonusFor(gridX, gridY) {
    const key = `${gridX},${gridY}`;
    const data = this.coverage.get(key);
    if (!data) return 0;

    let bonus = data.powerBonus + data.waterBonus;
    // Buildings with BOTH power AND water get an extra +1
    if (data.hasPower && data.hasWater) {
      bonus += 1;
    }
    return bonus;
  }

  /**
   * Get coverage info for a building (for rendering overlay icons).
   */
  getCoverage(gridX, gridY) {
    const key = `${gridX},${gridY}`;
    return this.coverage.get(key) || { hasPower: false, hasWater: false, powerBonus: 0, waterBonus: 0 };
  }

  /**
   * Get the effective radius of a utility building (for overlay rendering).
   */
  getEffectiveRadius(building) {
    const config = BUILDING_CONFIGS[building.type];
    if (!config || config.zone !== 'utility') return 0;
    return config.utilityRadius + Math.floor(building.level / 3);
  }

  /**
   * Calculate total utility income bonus across all buildings.
   */
  getTotalBonus() {
    let total = 0;
    for (const [, data] of this.coverage) {
      total += data.powerBonus + data.waterBonus;
      if (data.hasPower && data.hasWater) {
        total += 1;
      }
    }
    return total;
  }
}
