// ============================================================
// POPULATION SYSTEM — by "Juice" Jenny, Engineer #2
// Tiny citizens walking your roads! But do they SPARKLE?
// YES. YES THEY DO.
// ============================================================

import { BUILDING_CONFIGS } from './building.js';

export class PopulationSystem {
  constructor(game) {
    this.game = game;
    this.totalPopulation = 0;
    this.populationCapacity = 0;
    this.totalDemand = 0;
    this.satisfactionRatio = 0;
    this.citizens = [];
    this.maxVisibleCitizens = 40;
    this.citizenSpawnTimer = 0;

    // Sparkle trail pool for citizens — because EVERYTHING needs sparkle
    this.sparkleTrails = [];

    // Bright happy citizen colors — a 4-year-old picks the palette!
    this.citizenColors = [
      '#ff4488', '#44ddff', '#ffcc00', '#88ff44',
      '#ff8844', '#aa66ff', '#ff66aa', '#44ffaa',
      '#ffaa00', '#66ccff', '#ff6644', '#88ddaa',
    ];
  }

  update(dt) {
    const grid = this.game.grid;

    // Recalculate population from buildings every frame
    let pop = 0;
    let demand = 0;
    for (const building of grid.buildings) {
      const config = BUILDING_CONFIGS[building.type];
      if (!config) continue;
      if (config.populationCapacity > 0) {
        pop += config.populationCapacity * building.level;
      }
      if (config.shoppingCapacity > 0 || config.jobCapacity > 0) {
        demand += (config.shoppingCapacity || 0) * building.level;
        demand += (config.jobCapacity || 0) * building.level;
      }
    }
    this.totalPopulation = pop;
    this.populationCapacity = pop;
    this.totalDemand = demand;
    this.satisfactionRatio = demand > 0 ? Math.min(1.0, pop / demand) : 1.0;

    // Spawn/despawn citizens to match population count
    const targetCitizens = Math.min(this.maxVisibleCitizens, Math.floor(pop / 10));
    this.citizenSpawnTimer += dt;

    if (this.citizens.length < targetCitizens && this.citizenSpawnTimer > 0.5) {
      this.citizenSpawnTimer = 0;
      this._spawnCitizen();
    }

    // Remove excess citizens gently
    while (this.citizens.length > targetCitizens + 2) {
      this.citizens.pop();
    }

    // Update citizen movement
    for (const citizen of this.citizens) {
      this._updateCitizen(citizen, dt);
    }

    // Update sparkle trails
    for (let i = this.sparkleTrails.length - 1; i >= 0; i--) {
      const s = this.sparkleTrails[i];
      s.life -= dt;
      s.y -= dt * 8;
      if (s.life <= 0) {
        this.sparkleTrails.splice(i, 1);
      }
    }
  }

  _spawnCitizen() {
    // Find a road tile to spawn on
    const roadTiles = this._getRoadTiles();
    if (roadTiles.length === 0) {
      // No roads? Spawn near a building instead
      const buildings = this.game.grid.buildings;
      if (buildings.length === 0) return;
      const b = buildings[Math.floor(Math.random() * buildings.length)];
      const screen = this.game.renderer.gridToScreen(b.gridX, b.gridY);
      const citizen = {
        gridX: b.gridX,
        gridY: b.gridY,
        x: screen.x,
        y: screen.y + 16, // on the tile surface
        targetX: screen.x,
        targetY: screen.y + 16,
        speed: 15 + Math.random() * 10,
        color: this.citizenColors[Math.floor(Math.random() * this.citizenColors.length)],
        sparkleTimer: 0,
        movingToGrid: null,
      };
      this.citizens.push(citizen);
      return;
    }

    const tile = roadTiles[Math.floor(Math.random() * roadTiles.length)];
    const screen = this.game.renderer.gridToScreen(tile.x, tile.y);
    const citizen = {
      gridX: tile.x,
      gridY: tile.y,
      x: screen.x + (Math.random() - 0.5) * 10,
      y: screen.y + 16 + (Math.random() - 0.5) * 6,
      targetX: screen.x,
      targetY: screen.y + 16,
      speed: 15 + Math.random() * 10,
      color: this.citizenColors[Math.floor(Math.random() * this.citizenColors.length)],
      sparkleTimer: 0,
      movingToGrid: null,
    };
    this.citizens.push(citizen);
  }

  _updateCitizen(citizen, dt) {
    // Move toward target
    const dx = citizen.targetX - citizen.x;
    const dy = citizen.targetY - citizen.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < 2) {
      // Arrived — pick a new target
      citizen.gridX = citizen.movingToGrid ? citizen.movingToGrid.x : citizen.gridX;
      citizen.gridY = citizen.movingToGrid ? citizen.movingToGrid.y : citizen.gridY;
      citizen.movingToGrid = null;
      this._pickNewTarget(citizen);
    } else {
      const step = citizen.speed * dt;
      citizen.x += (dx / dist) * step;
      citizen.y += (dy / dist) * step;
    }

    // Sparkle trail — because Jenny says so!
    citizen.sparkleTimer += dt;
    if (citizen.sparkleTimer > 0.15) {
      citizen.sparkleTimer = 0;
      this.sparkleTrails.push({
        x: citizen.x + (Math.random() - 0.5) * 3,
        y: citizen.y + (Math.random() - 0.5) * 2,
        life: 0.4 + Math.random() * 0.3,
        maxLife: 0.4 + Math.random() * 0.3,
        color: Math.random() > 0.5 ? '#ffffff' : citizen.color,
        size: Math.random() > 0.5 ? 2 : 1,
      });
    }
  }

  _pickNewTarget(citizen) {
    // Try to find adjacent road tile
    const offsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const candidates = [];
    const autoRoads = this.game.autoRoads;

    for (const [dx, dy] of offsets) {
      const nx = citizen.gridX + dx;
      const ny = citizen.gridY + dy;
      if (nx < 0 || nx >= this.game.grid.width || ny < 0 || ny >= this.game.grid.height) continue;
      // Accept road tiles or empty tiles (citizens can wander)
      if (autoRoads && autoRoads.getRoad(nx, ny)) {
        candidates.push({ x: nx, y: ny });
      }
    }

    // If no road neighbors, try any non-water, non-building tile
    if (candidates.length === 0) {
      for (const [dx, dy] of offsets) {
        const nx = citizen.gridX + dx;
        const ny = citizen.gridY + dy;
        if (nx < 0 || nx >= this.game.grid.width || ny < 0 || ny >= this.game.grid.height) continue;
        if (!this.game.grid.isWater(nx, ny) && !this.game.grid.getBuilding(nx, ny)) {
          candidates.push({ x: nx, y: ny });
        }
      }
    }

    if (candidates.length === 0) {
      // Stuck! Just stay put.
      return;
    }

    const target = candidates[Math.floor(Math.random() * candidates.length)];
    const screen = this.game.renderer.gridToScreen(target.x, target.y);
    citizen.targetX = screen.x + (Math.random() - 0.5) * 10;
    citizen.targetY = screen.y + 16 + (Math.random() - 0.5) * 6;
    citizen.movingToGrid = target;
  }

  _getRoadTiles() {
    const tiles = [];
    const autoRoads = this.game.autoRoads;
    if (!autoRoads) return tiles;
    const grid = this.game.grid;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (autoRoads.getRoad(x, y)) {
          tiles.push({ x, y });
        }
      }
    }
    return tiles;
  }

  render(ctx) {
    // Sparkle trails first (behind citizens)
    for (const s of this.sparkleTrails) {
      const alpha = s.life / s.maxLife;
      ctx.globalAlpha = alpha * 0.7;
      ctx.fillStyle = s.color;
      ctx.fillRect(Math.floor(s.x), Math.floor(s.y), s.size, s.size);
    }
    ctx.globalAlpha = 1;

    // Draw citizens as tiny 3x5 pixel sprites
    for (const citizen of this.citizens) {
      const cx = Math.floor(citizen.x);
      const cy = Math.floor(citizen.y);

      // Tiny body (3x3)
      ctx.fillStyle = citizen.color;
      ctx.fillRect(cx - 1, cy - 4, 3, 3);

      // Head (3x2, slightly lighter)
      ctx.fillStyle = '#ffddcc'; // skin tone
      ctx.fillRect(cx - 1, cy - 6, 3, 2);

      // Tiny shadow
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(cx - 1, cy - 1, 3, 1);
    }
  }
}
