// Auto-Road System — roads appear between buildings automatically. — "Ship It" Sam

// Traffic weight by building type — bigger buildings generate more traffic
const TRAFFIC_WEIGHT = {
  house: 1, shop: 2, office: 3, apartment: 2,
  hotel: 4, tower: 5, skyscraper: 7, megatower: 10,
  powerPlant: 1, waterTower: 1,
  lighthouse: 1, ferrisWheel: 3, castle: 4, rocketLaunchpad: 2,
};
const TRAFFIC_RADIUS = 3; // how far building traffic influence spreads

export class AutoRoadSystem {
  constructor(grid, game) {
    this.grid = grid;
    this.game = game || null;
    this.roads = Array.from({ length: grid.height }, () =>
      Array.from({ length: grid.width }, () => null)
    );
    // Starter roads that persist through recomputes
    this.starterRoads = [];
    // Traffic weight grid — recomputed with roads
    this.trafficWeights = Array.from({ length: grid.height }, () =>
      new Float32Array(grid.width)
    );
    this.totalTrafficWeight = 0;
    // Tiny pixel cars
    this.cars = [];
    this.carSpawnTimer = 0;
    this.carSpawnInterval = 3; // seconds between spawn attempts
    this.carColors = ['#EE4444', '#4488DD', '#DDCC44', '#44BB66', '#EE8844', '#AA44DD'];
  }

  // Full recompute of all auto-roads. Called on grid mutation only. — "Juice" Jenny rewrite
  recompute() {
    const { width, height } = this.grid;

    // Clear
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        this.roads[y][x] = null;
      }
    }

    // Pass 1: place roads on empty tiles adjacent to 2+ buildings
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (this.grid.cells[y][x]) continue;
        const adj = this._countAdjacentOccupied(x, y, true);
        if (adj >= 2) {
          this._placeRoad(x, y);
        }
      }
    }

    // Pass 2: connect separate building clusters with straight corridors
    this._connectClusters();

    // Pass 3: restore starter roads on empty, non-building tiles
    for (const pos of this.starterRoads) {
      if (pos.x >= 0 && pos.x < width && pos.y >= 0 && pos.y < height) {
        if (!this.grid.cells[pos.y][pos.x] && !this.roads[pos.y][pos.x]) {
          this._placeRoad(pos.x, pos.y);
        }
      }
    }

    // Pass 4: assign road types based on neighbor directions
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!this.roads[y][x]) continue;
        this.roads[y][x].type = this._determineRoadType(x, y);
      }
    }

    // Pass 5: compute traffic weights for road tiles
    this._computeTrafficWeights();
  }

  // Set starter roads — a cross pattern to guide initial building placement
  setStarterRoads(positions) {
    this.starterRoads = positions;
  }

  // Reroute roads around a building placed on a road tile — "Ship It" Sam
  // Called BEFORE recompute() so detour roads persist as starter roads.
  rerouteAround(bx, by) {
    const road = this.roads[by] && this.roads[by][bx];
    if (!road) return;

    const { width, height } = this.grid;

    // Find which directions had road/building neighbors (the connections to preserve)
    const neighbors = [];
    const offsets = [
      { dx: 0, dy: -1, dir: 'n' },
      { dx: 0, dy: 1, dir: 's' },
      { dx: 1, dy: 0, dir: 'e' },
      { dx: -1, dy: 0, dir: 'w' },
    ];
    for (const o of offsets) {
      const nx = bx + o.dx;
      const ny = by + o.dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      if (this.roads[ny][nx] || this.grid.cells[ny][nx]) {
        neighbors.push(o);
      }
    }

    // For each pair of connected neighbors, create an L-shaped detour
    const added = new Set();
    const tryAdd = (x, y) => {
      if (x < 0 || x >= width || y < 0 || y >= height) return false;
      if (this.grid.cells[y][x]) return false;
      if (this.grid.isWater && this.grid.isWater(x, y)) return false;
      const key = `${x},${y}`;
      if (added.has(key)) return true;
      added.add(key);
      this.starterRoads.push({ x, y });
      return true;
    };

    for (let i = 0; i < neighbors.length; i++) {
      for (let j = i + 1; j < neighbors.length; j++) {
        const a = neighbors[i];
        const b = neighbors[j];

        // Try L-shaped detour: go perpendicular from a's side, then connect to b's side
        // Corner tile is at (bx + a.dx + b.dx, by + a.dy + b.dy) if it forms an L
        if (a.dx !== b.dx || a.dy !== b.dy) {
          const cx = bx + a.dx + b.dx;
          const cy = by + a.dy + b.dy;
          // L-path: side-a-neighbor -> corner -> side-b-neighbor
          const sideA = { x: bx + a.dx, y: by + a.dy };
          const sideB = { x: bx + b.dx, y: by + b.dy };
          if (tryAdd(sideA.x, sideA.y) && tryAdd(cx, cy) && tryAdd(sideB.x, sideB.y)) {
            continue;
          }
        }

        // Fallback: U-shaped detour using 3 tiles on one side
        for (const side of [1, -1]) {
          // Try going perpendicular
          const perpX = a.dy !== 0 ? side : 0;
          const perpY = a.dx !== 0 ? side : 0;
          const u1 = { x: bx + a.dx + perpX, y: by + a.dy + perpY };
          const u2 = { x: bx + perpX, y: by + perpY };
          const u3 = { x: bx + b.dx + perpX, y: by + b.dy + perpY };
          if (tryAdd(u1.x, u1.y) && tryAdd(u2.x, u2.y) && tryAdd(u3.x, u3.y)) {
            break;
          }
        }
      }
    }
  }

  _placeRoad(x, y) {
    const isWater = this.grid.isWater ? this.grid.isWater(x, y) : false;
    this.roads[y][x] = { gridX: x, gridY: y, type: 'pending', bridge: isWater };
  }

  // Find connected clusters of buildings+roads via flood fill, then connect
  // separate clusters with L-shaped corridors. — "Juice" Jenny
  _connectClusters() {
    const { width, height } = this.grid;

    // Build a visited grid and find clusters
    const visited = Array.from({ length: height }, () => new Uint8Array(width));
    const clusters = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (visited[y][x]) continue;
        if (!this.grid.cells[y][x] && !this.roads[y][x]) continue;

        // Flood fill this cluster
        const cluster = { buildings: [], center: null };
        const stack = [{ x, y }];
        visited[y][x] = 1;

        while (stack.length > 0) {
          const cur = stack.pop();
          const isBuilding = !!this.grid.cells[cur.y][cur.x];
          if (isBuilding && !this.grid.cells[cur.y][cur.x].isDecoration) {
            cluster.buildings.push({ x: cur.x, y: cur.y });
          }

          const offsets = [[0, -1], [0, 1], [1, 0], [-1, 0]];
          for (const [dx, dy] of offsets) {
            const nx = cur.x + dx;
            const ny = cur.y + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
            if (visited[ny][nx]) continue;
            if (!this.grid.cells[ny][nx] && !this.roads[ny][nx]) continue;
            visited[ny][nx] = 1;
            stack.push({ x: nx, y: ny });
          }
        }

        if (cluster.buildings.length > 0) {
          // Compute cluster center (average of building positions)
          let sx = 0;
          let sy = 0;
          for (const b of cluster.buildings) {
            sx += b.x;
            sy += b.y;
          }
          cluster.center = {
            x: Math.round(sx / cluster.buildings.length),
            y: Math.round(sy / cluster.buildings.length),
          };
          clusters.push(cluster);
        }
      }
    }

    // Connect clusters using nearest-neighbor chain (simple spanning tree)
    if (clusters.length < 2) return;

    const connected = new Uint8Array(clusters.length);
    connected[0] = 1;
    let connectedCount = 1;

    while (connectedCount < clusters.length) {
      let bestDist = Infinity;
      let bestFrom = -1;
      let bestTo = -1;

      // Find closest unconnected cluster to any connected cluster
      for (let i = 0; i < clusters.length; i++) {
        if (!connected[i]) continue;
        for (let j = 0; j < clusters.length; j++) {
          if (connected[j]) continue;
          const dx = clusters[i].center.x - clusters[j].center.x;
          const dy = clusters[i].center.y - clusters[j].center.y;
          const dist = Math.abs(dx) + Math.abs(dy); // Manhattan distance
          if (dist < bestDist) {
            bestDist = dist;
            bestFrom = i;
            bestTo = j;
          }
        }
      }

      if (bestTo === -1) break;
      connected[bestTo] = 1;
      connectedCount++;

      // Draw L-shaped corridor between the two cluster centers
      this._drawCorridor(clusters[bestFrom].center, clusters[bestTo].center);
    }
  }

  // Draw an L-shaped corridor between two points: go horizontal first, then vertical.
  // Only place road on empty, non-building tiles. — "Juice" Jenny
  _drawCorridor(from, to) {
    const { width, height } = this.grid;
    const stepX = from.x <= to.x ? 1 : -1;
    const stepY = from.y <= to.y ? 1 : -1;

    // Horizontal leg
    let cx = from.x;
    while (cx !== to.x) {
      cx += stepX;
      if (cx >= 0 && cx < width && from.y >= 0 && from.y < height) {
        if (!this.grid.cells[from.y][cx] && !this.roads[from.y][cx]) {
          this._placeRoad(cx, from.y);
        }
      }
    }

    // Vertical leg
    let cy = from.y;
    while (cy !== to.y) {
      cy += stepY;
      if (to.x >= 0 && to.x < width && cy >= 0 && cy < height) {
        if (!this.grid.cells[cy][to.x] && !this.roads[cy][to.x]) {
          this._placeRoad(to.x, cy);
        }
      }
    }
  }

  _isOccupied(x, y) {
    const { width, height } = this.grid;
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    return !!this.grid.cells[y][x];
  }

  _isOccupiedOrRoad(x, y) {
    const { width, height } = this.grid;
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    if (this.grid.cells[y][x]) return true;
    if (this.roads[y][x]) return true;
    return false;
  }

  _countAdjacentOccupied(x, y, buildingsOnly) {
    let count = 0;
    if (this._isOccupied(x, y - 1)) count++;
    if (this._isOccupied(x, y + 1)) count++;
    if (this._isOccupied(x + 1, y)) count++;
    if (this._isOccupied(x - 1, y)) count++;
    return count;
  }

  _countAdjacentOccupiedOrRoad(x, y) {
    let count = 0;
    if (this._isOccupiedOrRoad(x, y - 1)) count++;
    if (this._isOccupiedOrRoad(x, y + 1)) count++;
    if (this._isOccupiedOrRoad(x + 1, y)) count++;
    if (this._isOccupiedOrRoad(x - 1, y)) count++;
    return count;
  }

  _determineRoadType(x, y) {
    // N = y-1, S = y+1, E = x+1, W = x-1
    const n = this._isOccupiedOrRoad(x, y - 1) ? 1 : 0;
    const s = this._isOccupiedOrRoad(x, y + 1) ? 1 : 0;
    const e = this._isOccupiedOrRoad(x + 1, y) ? 1 : 0;
    const w = this._isOccupiedOrRoad(x - 1, y) ? 1 : 0;

    const key = `${n}${s}${e}${w}`;
    const lookup = {
      '1100': 'straight_ns',
      '0011': 'straight_ew',
      '1010': 'corner_ne',
      '1001': 'corner_nw',
      '0110': 'corner_se',
      '0101': 'corner_sw',
      '1110': 't_east',
      '1101': 't_west',
      '1011': 't_north',
      '0111': 't_south',
      '1111': 'crossroads',
    };
    return lookup[key] || 'straight_ns'; // fallback
  }

  // Get road at grid position (or null)
  getRoad(x, y) {
    if (x < 0 || x >= this.grid.width || y < 0 || y >= this.grid.height) return null;
    return this.roads[y][x];
  }

  // Count road tiles adjacent to a building (for income bonus)
  countAdjacentRoads(x, y) {
    let count = 0;
    const offsets = [[0, -1], [0, 1], [1, 0], [-1, 0]];
    for (const [dx, dy] of offsets) {
      if (this.getRoad(x + dx, y + dy)) count++;
    }
    return count;
  }

  // ── Traffic Weight System ── "Ship It" Sam

  _computeTrafficWeights() {
    const { width, height } = this.grid;

    // Reset weights
    for (let y = 0; y < height; y++) {
      this.trafficWeights[y].fill(0);
    }

    // For each building, spread traffic weight to nearby road tiles
    for (const b of this.grid.buildings) {
      if (b.isDecoration) continue;
      const w = TRAFFIC_WEIGHT[b.type] || 1;
      const r = TRAFFIC_RADIUS;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const rx = b.gridX + dx;
          const ry = b.gridY + dy;
          if (rx < 0 || rx >= width || ry < 0 || ry >= height) continue;
          if (!this.roads[ry][rx]) continue;
          const dist = Math.abs(dx) + Math.abs(dy);
          if (dist === 0) continue;
          // Weight falls off with distance
          this.trafficWeights[ry][rx] += w / dist;
        }
      }
    }

    // Precompute total weight for weighted random selection
    this.totalTrafficWeight = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (this.roads[y][x]) {
          // Minimum weight of 1 so empty-area roads still get some cars
          this.trafficWeights[y][x] = Math.max(this.trafficWeights[y][x], 1);
          this.totalTrafficWeight += this.trafficWeights[y][x];
        }
      }
    }
  }

  // ── Tiny Pixel Cars with Traffic Congestion ── "Ship It" Sam

  _getMaxCars() {
    const buildingCount = this.grid.buildings.length;
    // Scale: 4 base + 1 per 3 buildings, capped at 30
    const base = 4;
    const scaled = base + Math.floor(buildingCount / 3);
    // Day/night multiplier
    let dayMult = 1;
    if (this.game && this.game.dayNightCycle) {
      const t = this.game.dayNightCycle.getTimeOfDay();
      // Daytime (0.2-0.8) = full traffic, night = 40%
      dayMult = (t >= 0.2 && t <= 0.8) ? 1 : 0.4;
    }
    return Math.min(Math.floor(scaled * dayMult), 30);
  }

  update(dt) {
    const maxCars = this._getMaxCars();

    // Despawn excess cars when night falls
    while (this.cars.length > maxCars + 2) {
      this.cars.pop();
    }

    // Spawn cars
    this.carSpawnTimer += dt;
    if (this.carSpawnTimer >= this.carSpawnInterval && this.cars.length < maxCars) {
      this.carSpawnTimer = 0;
      this._trySpawnCar();
    }

    // Update existing cars with congestion-aware speed
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];

      // Base speed: 0.5 tiles/sec. Slow down near other cars.
      const nearbyCars = this._countNearbyCars(car, i);
      const speedMult = nearbyCars > 0 ? 1 / (1 + nearbyCars * 0.5) : 1;
      const baseSpeed = 0.5;
      car.progress += dt * baseSpeed * speedMult;

      if (car.progress >= 1) {
        car.gridX = car.targetX;
        car.gridY = car.targetY;
        car.progress = 0;

        const next = this._pickNextRoadTile(car);
        if (!next) {
          this.cars.splice(i, 1);
          continue;
        }
        car.prevX = car.gridX;
        car.prevY = car.gridY;
        car.targetX = next.x;
        car.targetY = next.y;
        car.direction = this._getDirection(car.gridX, car.gridY, next.x, next.y);
      }
    }
  }

  _countNearbyCars(car, selfIdx) {
    let count = 0;
    for (let j = 0; j < this.cars.length; j++) {
      if (j === selfIdx) continue;
      const other = this.cars[j];
      const dx = Math.abs(car.gridX - other.gridX);
      const dy = Math.abs(car.gridY - other.gridY);
      if (dx + dy <= 1) count++;
    }
    return count;
  }

  _trySpawnCar() {
    if (this.totalTrafficWeight <= 0) return;

    // Weighted random selection — higher-traffic roads get more cars
    let pick = Math.random() * this.totalTrafficWeight;
    let spawnX = -1;
    let spawnY = -1;
    const { width, height } = this.grid;

    for (let y = 0; y < height && spawnX < 0; y++) {
      for (let x = 0; x < width && spawnX < 0; x++) {
        if (!this.roads[y][x]) continue;
        pick -= this.trafficWeights[y][x];
        if (pick <= 0) {
          spawnX = x;
          spawnY = y;
        }
      }
    }

    if (spawnX < 0) return;

    // Don't spawn on top of another car
    if (this.cars.some(c => c.gridX === spawnX && c.gridY === spawnY)) return;

    const next = this._pickNextRoadTileFrom(spawnX, spawnY, null);
    if (!next) return;

    this.cars.push({
      gridX: spawnX,
      gridY: spawnY,
      prevX: spawnX,
      prevY: spawnY,
      targetX: next.x,
      targetY: next.y,
      progress: 0,
      color: this.carColors[Math.floor(Math.random() * this.carColors.length)],
      direction: this._getDirection(spawnX, spawnY, next.x, next.y),
    });
  }

  _pickNextRoadTile(car) {
    return this._pickNextRoadTileFrom(car.gridX, car.gridY, { x: car.prevX, y: car.prevY });
  }

  _pickNextRoadTileFrom(x, y, prev) {
    const offsets = [[0, -1], [0, 1], [1, 0], [-1, 0]];
    const candidates = [];
    for (const [dx, dy] of offsets) {
      const nx = x + dx;
      const ny = y + dy;
      if (this.getRoad(nx, ny)) {
        if (prev && nx === prev.x && ny === prev.y) continue;
        candidates.push({ x: nx, y: ny });
      }
    }
    if (candidates.length === 0) {
      if (prev && this.getRoad(prev.x, prev.y)) {
        return { x: prev.x, y: prev.y };
      }
      return null;
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  _getDirection(fromX, fromY, toX, toY) {
    if (toY < fromY) return 'n';
    if (toY > fromY) return 's';
    if (toX > fromX) return 'e';
    if (toX < fromX) return 'w';
    return 'n';
  }
}
