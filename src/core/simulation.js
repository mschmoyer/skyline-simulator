import { BUILDING_CONFIGS } from './building.js';

// RCI capacity per building type per level
const RCI_CAPACITY = {
  // Residential: provides population
  house:      { population: 4,  shopping: 0, jobs: 0, goods: 0 },
  apartment:  { population: 8,  shopping: 0, jobs: 0, goods: 0 },
  // Commercial: provides shopping, demands goods
  shop:       { population: 0,  shopping: 3, jobs: 0, goods: 0 },
  hotel:      { population: 0,  shopping: 6, jobs: 0, goods: 0 },
  // Industrial: provides jobs and goods
  office:     { population: 0,  shopping: 0, jobs: 5, goods: 3 },
  tower:      { population: 0,  shopping: 0, jobs: 8, goods: 5 },
  skyscraper: { population: 0,  shopping: 0, jobs: 12, goods: 8 },
  megatower:  { population: 0,  shopping: 0, jobs: 20, goods: 12 },
};

const NEARBY_RADIUS = 5;
const BUILDINGS_PER_TICK = 5;
export const BASE_GROWTH_THRESHOLD = 15;
export const GROWTH_THRESHOLD_PER_LEVEL = 5;

export class Simulation {
  constructor(game) {
    this.game = game;
    this._tickIndex = 0;

    // Citywide totals
    this.totalPopulation = 0;
    this.totalJobs = 0;
    this.totalShopping = 0;
    this.totalGoods = 0;
  }

  update(dt) {
    const buildings = this.game.grid.buildings;
    if (buildings.length === 0) return;

    this._recomputeTotals(buildings);
    this._evaluateSubset(buildings, dt);
  }

  // Recompute citywide totals every frame (cheap scan)
  _recomputeTotals(buildings) {
    let pop = 0;
    let jobs = 0;
    let shopping = 0;
    let goods = 0;

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.constructionProgress !== undefined && b.constructionProgress < 1) continue;
      const cap = RCI_CAPACITY[b.type];
      if (!cap) continue;
      pop += cap.population * b.level;
      jobs += cap.jobs * b.level;
      shopping += cap.shopping * b.level;
      goods += cap.goods * b.level;
    }

    this.totalPopulation = pop;
    this.totalJobs = jobs;
    this.totalShopping = shopping;
    this.totalGoods = goods;
  }

  // Evaluate a rotating subset of buildings each tick
  _evaluateSubset(buildings, dt) {
    const count = Math.min(BUILDINGS_PER_TICK, buildings.length);
    for (let i = 0; i < count; i++) {
      const idx = (this._tickIndex + i) % buildings.length;
      const b = buildings[idx];
      if (b.constructionProgress !== undefined && b.constructionProgress < 1) continue;
      this._evaluateBuilding(b, dt * buildings.length / count);
    }
    this._tickIndex = (this._tickIndex + count) % buildings.length;
  }

  _evaluateBuilding(building, dt) {
    const config = BUILDING_CONFIGS[building.type];
    if (!config) return;

    const zone = config.zone;
    let satisfaction = 0;

    if (zone === 'residential') {
      satisfaction = this._residentialSatisfaction(building);
    } else if (zone === 'commercial') {
      satisfaction = this._commercialSatisfaction(building);
    } else if (zone === 'industrial') {
      satisfaction = this._industrialSatisfaction(building);
    } else {
      // Utilities, landmarks: no growth pressure
      return;
    }

    // Clamp satisfaction 0-1
    satisfaction = Math.max(0, Math.min(1, satisfaction));

    // Store for potential UI display
    building.satisfaction = satisfaction;

    // Accumulate growth pressure
    if (building.growthPressure === undefined) building.growthPressure = 0;
    building.growthPressure += satisfaction * dt;

    // Check auto-upgrade threshold
    const threshold = BASE_GROWTH_THRESHOLD + building.level * GROWTH_THRESHOLD_PER_LEVEL;
    if (building.growthPressure >= threshold && building.level < building.maxLevel) {
      this._autoUpgrade(building);
    }
  }

  _residentialSatisfaction(building) {
    const nearby = this._getNearbyBuildings(building.gridX, building.gridY);
    let nearbyJobs = 0;
    let nearbyShopping = 0;

    for (let i = 0; i < nearby.length; i++) {
      const nb = nearby[i];
      const cap = RCI_CAPACITY[nb.type];
      if (!cap) continue;
      nearbyJobs += cap.jobs * nb.level;
      nearbyShopping += cap.shopping * nb.level;
    }

    const pop = (RCI_CAPACITY[building.type] || {}).population || 1;
    const demand = pop * building.level;

    const jobRatio = demand > 0 ? Math.min(nearbyJobs / demand, 1) : 0;
    const shopRatio = demand > 0 ? Math.min(nearbyShopping / demand, 1) : 0;

    // Utility and happiness bonuses
    let utilityBonus = 0;
    if (this.game.utilities) {
      const cov = this.game.utilities.getCoverage(building.gridX, building.gridY);
      if (cov.hasPower) utilityBonus += 0.1;
      if (cov.hasWater) utilityBonus += 0.1;
    }

    let happinessBonus = 0;
    if (this.game.happiness) {
      happinessBonus = (this.game.happiness.happiness - 50) / 200;
    }

    // Store factors for inspect bubble display
    if (!building.satisfactionFactors) building.satisfactionFactors = { jobs: 0, shopping: 0 };
    building.satisfactionFactors.jobs = nearbyJobs;
    building.satisfactionFactors.shopping = nearbyShopping;

    // Weights: jobs 35%, shopping 25%, utilities 20%, happiness 20%
    return jobRatio * 0.35 + shopRatio * 0.25 + utilityBonus + Math.max(0, happinessBonus);
  }

  _commercialSatisfaction(building) {
    const nearby = this._getNearbyBuildings(building.gridX, building.gridY);
    let nearbyPop = 0;

    for (let i = 0; i < nearby.length; i++) {
      const nb = nearby[i];
      const cap = RCI_CAPACITY[nb.type];
      if (!cap) continue;
      nearbyPop += cap.population * nb.level;
    }

    const shopCap = ((RCI_CAPACITY[building.type] || {}).shopping || 1) * building.level;
    const popRatio = Math.min(nearbyPop / Math.max(shopCap, 1), 1);

    // Road access bonus
    let roadBonus = 0;
    if (this.game.autoRoads) {
      const adjRoads = this.game.autoRoads.countAdjacentRoads(building.gridX, building.gridY);
      roadBonus = Math.min(adjRoads / 2, 1) * 0.2;
    }

    // Goods supply from citywide industrial output
    const goodsRatio = this.totalGoods > 0
      ? Math.min(this.totalGoods / Math.max(this.totalShopping, 1), 1)
      : 0;

    // Store factors for inspect bubble display
    if (!building.satisfactionFactors) building.satisfactionFactors = { population: 0, goods: 0 };
    building.satisfactionFactors.population = nearbyPop;
    building.satisfactionFactors.goods = Math.round(this.totalGoods);

    // Weights: nearby population 40%, road access 20%, goods 40%
    return popRatio * 0.4 + roadBonus + goodsRatio * 0.4;
  }

  _industrialSatisfaction(building) {
    const nearby = this._getNearbyBuildings(building.gridX, building.gridY);
    let nearbyWorkers = 0;

    for (let i = 0; i < nearby.length; i++) {
      const nb = nearby[i];
      const cap = RCI_CAPACITY[nb.type];
      if (!cap) continue;
      nearbyWorkers += cap.population * nb.level;
    }

    const jobCap = ((RCI_CAPACITY[building.type] || {}).jobs || 1) * building.level;
    const workerRatio = Math.min(nearbyWorkers / Math.max(jobCap, 1), 1);

    // Road proximity bonus
    let roadBonus = 0;
    let adjRoads = 0;
    if (this.game.autoRoads) {
      adjRoads = this.game.autoRoads.countAdjacentRoads(building.gridX, building.gridY);
      roadBonus = Math.min(adjRoads / 2, 1) * 0.3;
    }

    // Store factors for inspect bubble display
    if (!building.satisfactionFactors) building.satisfactionFactors = { workers: 0, roads: 0 };
    building.satisfactionFactors.workers = nearbyWorkers;
    building.satisfactionFactors.roads = adjRoads;

    // Weights: nearby workers 70%, road proximity 30%
    return workerRatio * 0.7 + roadBonus;
  }

  // Collect completed buildings within Manhattan distance of NEARBY_RADIUS
  _getNearbyBuildings(cx, cy) {
    const result = [];
    const buildings = this.game.grid.buildings;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.constructionProgress !== undefined && b.constructionProgress < 1) continue;
      const dist = Math.abs(b.gridX - cx) + Math.abs(b.gridY - cy);
      if (dist > 0 && dist <= NEARBY_RADIUS) {
        result.push(b);
      }
    }
    return result;
  }

  _autoUpgrade(building) {
    building.level++;
    building.height = building.baseHeight + building.level * 20;
    building.constructionProgress = 0.3;
    building.growthPressure = 0;
    building.triggerUpgradeFlash();

    // Track investment for demolish refund
    building.totalInvested += this.game.getUpgradeCost(building);

    if (this.game.utilities) this.game.utilities.recompute();
    this.game.audio.playAt(
      'upgrade',
      this.game._getScreenX(building.gridX, building.gridY),
      this.game.canvas.width,
      { level: building.level }
    );

    const config = BUILDING_CONFIGS[building.type];
    if (this.game.notifications && config) {
      this.game.notifications.notifyUpgrade(config.name, building.level);
    }
    if (this.game.challenges) this.game.challenges.check();
  }
}

export default Simulation;
