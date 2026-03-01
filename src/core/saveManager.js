// SaveManager — persistent save/load with multiple slots — "Ship It" Sam

const SAVE_KEY_PREFIX = 'skyline_save_';
const SAVE_VERSION = 1;
const AUTOSAVE_INTERVAL = 30; // seconds
const SLOT_COUNT = 6; // slot 0 = autosave, slots 1-5 = manual

export class SaveManager {
  constructor(game) {
    this.game = game;
    this.autosaveTimer = 0;

    // Save on tab hide so a 4-year-old never loses their city
    this._onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        this.save(0);
      }
    };
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  update(dt) {
    this.autosaveTimer += dt;
    if (this.autosaveTimer >= AUTOSAVE_INTERVAL) {
      this.autosaveTimer = 0;
      this.save(0);
    }
  }

  // ── Serialize current game state into a plain object ──

  _serializeState() {
    const game = this.game;
    const grid = game.grid;

    const buildings = grid.buildings.map(b => ({
      type: b.type,
      gridX: b.gridX,
      gridY: b.gridY,
      level: b.level,
      variant: b.variant, // visual variant — "Buttons" Boris
    }));

    const decorations = grid.decorations.map(d => ({
      type: d.type,
      gridX: d.gridX,
      gridY: d.gridY,
    }));

    const triggeredMilestones = game.milestones.milestones
      .filter(m => m.triggered)
      .map(m => m.id);

    return {
      version: SAVE_VERSION,
      date: Date.now(),
      coins: game.coins,
      totalCoinsEarned: game.totalCoinsEarned,
      currentTier: game.currentTier,
      camera: {
        x: game.camera.x,
        y: game.camera.y,
        zoom: game.camera.zoom,
      },
      buildings,
      decorations,
      triggeredMilestones,
      totalCoinsSpent: game.milestones.totalCoinsSpent,
    };
  }

  // ── Save ──

  save(slotIndex, name) {
    try {
      const data = this._serializeState();
      data.slotName = name || (slotIndex === 0 ? 'Autosave' : `Save ${slotIndex}`);
      const key = SAVE_KEY_PREFIX + slotIndex;
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (_err) {
      // Storage full or private browsing — fail silently
      return false;
    }
  }

  // ── Load ──

  load(slotIndex) {
    try {
      const key = SAVE_KEY_PREFIX + slotIndex;
      const raw = localStorage.getItem(key);
      if (!raw) return false;

      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return false;

      this._applyState(data);
      return true;
    } catch (_err) {
      // Corrupt save — don't crash, just fail
      return false;
    }
  }

  _applyState(data) {
    const game = this.game;
    const grid = game.grid;

    // Clear existing buildings and decorations
    grid.buildings.length = 0;
    grid.decorations.length = 0;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        grid.cells[y][x] = null;
      }
    }

    // Restore economy
    game.coins = typeof data.coins === 'number' ? data.coins : 50;
    game.totalCoinsEarned = typeof data.totalCoinsEarned === 'number' ? data.totalCoinsEarned : 0;
    game.currentTier = typeof data.currentTier === 'number' ? data.currentTier : 1;

    // Restore camera
    if (data.camera) {
      game.camera.x = data.camera.x ?? game.camera.x;
      game.camera.y = data.camera.y ?? game.camera.y;
      game.camera.zoom = data.camera.zoom ?? game.camera.zoom;
      game.camera.targetX = game.camera.x;
      game.camera.targetY = game.camera.y;
      game.camera.targetZoom = game.camera.zoom;
    }

    // Restore buildings
    if (Array.isArray(data.buildings)) {
      for (const bd of data.buildings) {
        if (bd && typeof bd.gridX === 'number' && typeof bd.gridY === 'number' && bd.type) {
          if (grid.canPlace(bd.gridX, bd.gridY)) {
            const building = grid.placeBuilding(bd.gridX, bd.gridY, bd.type);
            const lvl = typeof bd.level === 'number' ? bd.level : 1;
            building.level = lvl;
            building.height = building.baseHeight + building.level * 20;
            if (typeof bd.variant === 'number') building.variant = bd.variant; // — "Buttons" Boris
            // Skip bounce animation on load
            building.animScale = 1;
            building.animating = false;
          }
        }
      }
    }

    // Restore decorations
    if (Array.isArray(data.decorations)) {
      for (const dd of data.decorations) {
        if (dd && typeof dd.gridX === 'number' && typeof dd.gridY === 'number' && dd.type) {
          if (grid.canPlace(dd.gridX, dd.gridY)) {
            const deco = grid.placeDecoration(dd.gridX, dd.gridY, dd.type);
            deco.animScale = 1;
            deco.animating = false;
          }
        }
      }
    }

    // Restore triggered milestones
    if (Array.isArray(data.triggeredMilestones)) {
      for (const m of game.milestones.milestones) {
        m.triggered = data.triggeredMilestones.includes(m.id);
      }
    }

    // Restore milestone spending tracker
    if (typeof data.totalCoinsSpent === 'number') {
      game.milestones.totalCoinsSpent = data.totalCoinsSpent;
    }

    // Recompute derived systems
    game.autoRoads.recompute();
    game.utilities.recompute();

    // Reset autosave timer so we don't immediately overwrite
    this.autosaveTimer = 0;
  }

  // ── Delete ──

  deleteSave(slotIndex) {
    try {
      localStorage.removeItem(SAVE_KEY_PREFIX + slotIndex);
      return true;
    } catch (_err) {
      return false;
    }
  }

  // ── Slot info ──

  getSaveInfo(slotIndex) {
    try {
      const raw = localStorage.getItem(SAVE_KEY_PREFIX + slotIndex);
      if (!raw) return null;

      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;

      const buildingCount = Array.isArray(data.buildings) ? data.buildings.length : 0;

      return {
        name: data.slotName || (slotIndex === 0 ? 'Autosave' : `Save ${slotIndex}`),
        date: data.date || 0,
        buildingCount,
        coins: typeof data.coins === 'number' ? data.coins : 0,
      };
    } catch (_err) {
      return null;
    }
  }

  getSlotList() {
    const slots = [];
    for (let i = 0; i < SLOT_COUNT; i++) {
      slots.push({ slot: i, info: this.getSaveInfo(i) });
    }
    return slots;
  }

  // Check if autosave exists (for title screen "Continue" button)
  hasAutosave() {
    return this.getSaveInfo(0) !== null;
  }

  destroy() {
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }
}
