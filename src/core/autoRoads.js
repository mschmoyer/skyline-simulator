// Auto-Road System — roads appear between buildings automatically. — "Ship It" Sam

export class AutoRoadSystem {
  constructor(grid) {
    this.grid = grid;
    this.roads = Array.from({ length: grid.height }, () =>
      Array.from({ length: grid.width }, () => null)
    );
    // Starter roads that persist through recomputes
    this.starterRoads = [];
    // Tiny pixel cars
    this.cars = [];
    this.carSpawnTimer = 0;
    this.carSpawnInterval = 3; // seconds between spawn attempts
    this.maxCars = 6;
    this.carColors = ['#EE4444', '#4488DD', '#DDCC44', '#44BB66'];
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
  }

  // Set starter roads — a cross pattern to guide initial building placement
  setStarterRoads(positions) {
    this.starterRoads = positions;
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

  // ── Tiny Pixel Cars ──

  update(dt) {
    // Spawn cars
    this.carSpawnTimer += dt;
    if (this.carSpawnTimer >= this.carSpawnInterval && this.cars.length < this.maxCars) {
      this.carSpawnTimer = 0;
      this._trySpawnCar();
    }

    // Update existing cars
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      car.progress += dt * 0.5; // 1 tile per 2 seconds

      if (car.progress >= 1) {
        // Arrived at next tile — pick new direction
        car.gridX = car.targetX;
        car.gridY = car.targetY;
        car.progress = 0;

        const next = this._pickNextRoadTile(car);
        if (!next) {
          // Dead end — despawn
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

  _trySpawnCar() {
    // Collect all road tiles
    const roadTiles = [];
    for (let y = 0; y < this.grid.height; y++) {
      for (let x = 0; x < this.grid.width; x++) {
        if (this.roads[y][x]) roadTiles.push({ x, y });
      }
    }
    if (roadTiles.length === 0) return;

    // Prefer edge roads, fall back to random
    const edgeRoads = roadTiles.filter(t =>
      t.x === 0 || t.x === this.grid.width - 1 || t.y === 0 || t.y === this.grid.height - 1
    );
    const pool = edgeRoads.length > 0 ? edgeRoads : roadTiles;
    const start = pool[Math.floor(Math.random() * pool.length)];

    // Don't spawn on top of another car
    if (this.cars.some(c => c.gridX === start.x && c.gridY === start.y)) return;

    const next = this._pickNextRoadTileFrom(start.x, start.y, null);
    if (!next) return;

    this.cars.push({
      gridX: start.x,
      gridY: start.y,
      prevX: start.x,
      prevY: start.y,
      targetX: next.x,
      targetY: next.y,
      progress: 0,
      color: this.carColors[Math.floor(Math.random() * this.carColors.length)],
      direction: this._getDirection(start.x, start.y, next.x, next.y),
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
        // Avoid going back where we came from (unless no other option)
        if (prev && nx === prev.x && ny === prev.y) continue;
        candidates.push({ x: nx, y: ny });
      }
    }
    if (candidates.length === 0) {
      // Allow going back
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
