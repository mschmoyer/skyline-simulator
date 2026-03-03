import { Building, BUILDING_CONFIGS, BUILDING_SYNERGIES } from './building.js';
import { Decoration } from './decoration.js';

export class Grid {
  constructor(width = 32, height = 32) {
    this.width = width;
    this.height = height;
    this.cells = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => null)
    );
    this.buildings = [];
    this.decorations = []; // — "Ship It" Sam
    this.incomeTimer = 0;
    this.incomeInterval = 3; // seconds between income ticks

    // Terrain layer: 'land', 'water', or 'riverbank' — "Buttons" Boris
    this.terrain = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => 'land')
    );
    this.riverSeed = 42; // deterministic seed
    this.generateRiver();
  }

  // Seeded random number generator (simple LCG) — "Buttons" Boris
  _seededRandom() {
    this.riverSeed = (this.riverSeed * 1664525 + 1013904223) & 0xffffffff;
    return (this.riverSeed >>> 0) / 0xffffffff;
  }

  // Generate a winding river across the map — "Buttons" Boris
  generateRiver() {
    const seed = 42;
    this.riverSeed = seed;

    // Start from top-left area, flow toward bottom-right area
    let x = Math.floor(this._seededRandom() * 3); // 0-2
    let y = 0;

    const riverTiles = [];

    // Walk generally downward-right with random drift
    while (y < this.height) {
      // Mark current tile as water
      if (x >= 0 && x < this.width) {
        riverTiles.push({ x, y });
        this.terrain[y][x] = 'water';

        // Occasionally widen the river to 2 tiles
        const widthRoll = this._seededRandom();
        if (widthRoll < 0.4 && x + 1 < this.width) {
          riverTiles.push({ x: x + 1, y });
          this.terrain[y][x + 1] = 'water';
        } else if (widthRoll < 0.55 && x - 1 >= 0) {
          riverTiles.push({ x: x - 1, y });
          this.terrain[y][x - 1] = 'water';
        }
      }

      // Move: always step down, sometimes drift left or right
      y++;
      const drift = this._seededRandom();
      if (drift < 0.35) {
        x += 1; // drift right
      } else if (drift < 0.55) {
        x -= 1; // drift left
      }
      // else: go straight down

      // Clamp to keep river on the map
      x = Math.max(1, Math.min(this.width - 2, x));
    }

    // Mark riverbank tiles (land tiles adjacent to water, still buildable) — "Buttons" Boris
    const offsets = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (let gy = 0; gy < this.height; gy++) {
      for (let gx = 0; gx < this.width; gx++) {
        if (this.terrain[gy][gx] !== 'land') continue;
        for (const [dx, dy] of offsets) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx >= 0 && nx < this.width && ny >= 0 && ny < this.height) {
            if (this.terrain[ny][nx] === 'water') {
              this.terrain[gy][gx] = 'riverbank';
              break;
            }
          }
        }
      }
    }

    // Store river tiles for animation reference
    this.riverTiles = riverTiles;
  }

  // Check if a tile is water — "Buttons" Boris
  isWater(gridX, gridY) {
    if (gridX < 0 || gridX >= this.width || gridY < 0 || gridY >= this.height) return false;
    return this.terrain[gridY][gridX] === 'water';
  }

  // Get terrain type at position — "Buttons" Boris
  getTerrain(gridX, gridY) {
    if (gridX < 0 || gridX >= this.width || gridY < 0 || gridY >= this.height) return 'land';
    return this.terrain[gridY][gridX];
  }

  // Count adjacent water tiles for a position — "Buttons" Boris
  countAdjacentWater(x, y) {
    let count = 0;
    const offsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dx, dy] of offsets) {
      if (this.isWater(x + dx, y + dy)) count++;
    }
    return count;
  }

  canPlace(x, y) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    if (this.terrain[y][x] === 'water') return false; // Can't build on water — "Buttons" Boris
    return !this.cells[y][x];
  }

  placeBuilding(x, y, type) {
    const building = new Building(x, y, type);
    this.cells[y][x] = building;
    this.buildings.push(building);
    return building;
  }

  // Place a decoration on empty cell — Sam
  placeDecoration(x, y, type) {
    const deco = new Decoration(x, y, type);
    this.cells[y][x] = deco;
    this.decorations.push(deco);
    return deco;
  }

  // Remove a building from the grid — "Buttons" Boris
  removeBuilding(x, y) {
    const building = this.getBuilding(x, y);
    if (!building) return null;
    this.cells[y][x] = null;
    const idx = this.buildings.indexOf(building);
    if (idx !== -1) this.buildings.splice(idx, 1);
    return building;
  }

  // Remove a decoration from the grid — "Juice" Jenny
  removeDecoration(x, y) {
    const deco = this.getDecoration(x, y);
    if (!deco) return null;
    this.cells[y][x] = null;
    const idx = this.decorations.indexOf(deco);
    if (idx !== -1) this.decorations.splice(idx, 1);
    return deco;
  }

  getBuilding(x, y) {
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) {
      const cell = this.cells[y][x];
      if (cell && !cell.isDecoration) return cell;
    }
    return null;
  }

  // Get decoration at cell — Sam
  getDecoration(x, y) {
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) {
      const cell = this.cells[y][x];
      if (cell && cell.isDecoration) return cell;
    }
    return null;
  }

  // Get cell contents regardless of type — Sam
  getCell(x, y) {
    if (x >= 0 && x < this.width && y >= 0 && y < this.height) {
      return this.cells[y][x];
    }
    return null;
  }

  // Returns up to 4 adjacent buildings (N, S, E, W in grid coords) — Sam
  getAdjacentBuildings(x, y) {
    const neighbors = [];
    const offsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dx, dy] of offsets) {
      const b = this.getBuilding(x + dx, y + dy);
      if (b) neighbors.push(b);
    }
    return neighbors;
  }

  update(dt) {
    // Update all building animations
    for (const building of this.buildings) {
      building.update(dt);
    }
    // Update decoration animations — Sam
    for (const deco of this.decorations) {
      deco.update(dt);
    }

    this.incomeTimer += dt;
    if (this.incomeTimer >= this.incomeInterval) {
      this.incomeTimer = 0;
      return this.calculateIncome();
    }
    return 0;
  }

  // Zone balance multiplier — diverse cities earn MORE! — "Juice" Jenny
  calculateZoneBalance() {
    if (this.buildings.length < 3) return 1.0;

    const counts = { residential: 0, commercial: 0, industrial: 0 };
    for (const building of this.buildings) {
      const config = BUILDING_CONFIGS[building.type];
      if (config && config.zone) {
        counts[config.zone]++;
      }
    }
    const total = counts.residential + counts.commercial + counts.industrial;
    if (total === 0) return 1.0;

    // Ideal ratios: 40% residential, 30% commercial, 30% industrial
    const rRatio = counts.residential / total;
    const cRatio = counts.commercial / total;
    const iRatio = counts.industrial / total;

    // How close are we to ideal? (lower deviation = better)
    const deviation = Math.abs(rRatio - 0.4) + Math.abs(cRatio - 0.3) + Math.abs(iRatio - 0.3);
    // deviation ranges from 0 (perfect) to ~1.2 (all one zone)
    // Be GENEROUS: any mix at all gets a bonus
    const zonesUsed = (counts.residential > 0 ? 1 : 0) + (counts.commercial > 0 ? 1 : 0) + (counts.industrial > 0 ? 1 : 0);
    if (zonesUsed <= 1) return 1.0; // mono-zone: no penalty, no bonus

    // Scale: 0 deviation => 1.5x, max deviation => 1.1x (still a bonus for trying!)
    const balance = Math.max(0, 1.0 - deviation / 1.2);
    return 1.0 + balance * 0.5; // range: 1.0 to 1.5
  }

  calculateIncome() {
    let grossIncome = 0;
    let totalUpkeep = 0;

    for (const building of this.buildings) {
      // Skip income for buildings still under construction
      if (building.constructionProgress !== undefined && building.constructionProgress < 1) continue;

      const config = BUILDING_CONFIGS[building.type];
      if (!config) continue;

      // RCI income model: commercial earns from shopping, industrial from goods
      if (config.zone === 'commercial' && config.shoppingCapacity) {
        // satisfaction is set by simulation.js on each building (defaults to 1)
        const satisfaction = building.satisfaction !== undefined ? building.satisfaction : 1;
        grossIncome += config.shoppingCapacity * building.level * satisfaction;
      } else if (config.zone === 'industrial' && config.goodsOutput) {
        grossIncome += config.goodsOutput * building.level * 0.5;
      } else if (config.zone !== 'residential') {
        // Utilities, landmarks, etc. use legacy baseIncome
        grossIncome += building.getIncome();
      }
      // Residential does NOT directly generate income

      // Maintenance cost: upkeep scales with building level
      if (config.upkeep > 0) {
        totalUpkeep += config.upkeep * building.level;
      }
    }

    // Fountain adjacency bonus: +1 per adjacent building per fountain — Sam
    for (const deco of this.decorations) {
      if (deco.type === 'fountain' && deco.adjacencyBonus) {
        const adjacent = this.getAdjacentBuildings(deco.gridX, deco.gridY);
        grossIncome += adjacent.length * deco.adjacencyBonus;
      }
    }

    // Road adjacency income bonus: +1 per adjacent road tile, cap +2 per building — Sam
    if (this.autoRoadSystem) {
      for (const building of this.buildings) {
        const adjRoads = this.autoRoadSystem.countAdjacentRoads(building.gridX, building.gridY);
        grossIncome += Math.min(adjRoads, 2);
      }
    }

    // River adjacency bonus: +2 per adjacent water tile, capped at +4 per building — "Buttons" Boris
    for (const building of this.buildings) {
      const adjWater = this.countAdjacentWater(building.gridX, building.gridY);
      grossIncome += Math.min(adjWater * 2, 4);
    }

    // Building synergy bonus — complementary neighbors boost income — "Ship It" Sam
    for (const building of this.buildings) {
      if (building.constructionProgress !== undefined && building.constructionProgress < 1) continue;
      const synergies = BUILDING_SYNERGIES[building.type];
      if (!synergies) continue;
      const adj = this.getAdjacentBuildings(building.gridX, building.gridY);
      let bestBonus = 0;
      for (const syn of synergies) {
        for (const nb of adj) {
          if (syn.neighbors.includes(nb.type) && syn.bonus > bestBonus) {
            bestBonus = syn.bonus;
          }
        }
      }
      if (bestBonus > 0) {
        grossIncome += Math.floor(building.getIncome() * bestBonus);
      }
    }

    // Utility coverage flat bonus — power plants & water towers — "Buttons" Boris
    if (this.utilitySystem) {
      grossIncome += this.utilitySystem.getTotalBonus();
    }

    // Net income after maintenance costs (never negative — worst case is 0)
    let income = Math.max(0, grossIncome - totalUpkeep);

    // Zone balance multiplier — diverse cities earn more
    const zoneMultiplier = this.calculateZoneBalance();
    income = Math.floor(income * zoneMultiplier);

    // Thriving City bonus from population system
    if (this.populationSystem && this.populationSystem.satisfactionRatio >= 0.8) {
      income = Math.floor(income * 1.1);
    }

    // Happiness multiplier — happy citizens = more income
    if (this.happinessSystem) {
      income = Math.floor(income * this.happinessSystem.multiplier);
    }

    // Store last computed maintenance for HUD display
    this._lastGrossIncome = grossIncome;
    this._lastUpkeep = totalUpkeep;

    return income;
  }
}
