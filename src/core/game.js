import { Renderer } from '../rendering/renderer.js';
import { ParticleSystem } from '../rendering/particles.js';
import { Grid } from './grid.js';
import { Camera } from './camera.js';
import { InputHandler } from './input.js';
import { AudioManager } from '../audio/audioManager.js';
import { UIManager } from '../ui/uiManager.js';
import { DayNightCycle } from './dayNightCycle.js';
import { BUILDING_CONFIGS } from './building.js';
import { DECORATION_CONFIGS } from './decoration.js';
import { MilestoneManager } from './milestones.js';
import { GiftBoxManager } from './giftBox.js';
import { WeatherSystem } from '../rendering/weather.js';
import { VehicleSystem } from '../rendering/vehicles.js';
import { AutoRoadSystem } from './autoRoads.js';
import { PopulationSystem } from './population.js'; // — "Juice" Jenny
import { UtilitySystem } from './utilities.js';    // — "Buttons" Boris — power plants & water towers
import { HappinessSystem } from './happiness.js';  // — "Juice" Jenny — happiness makes cities SPARKLE!
import { SaveManager } from './saveManager.js';    // — "Ship It" Sam — persistent save/load
import { PauseMenu } from '../ui/pauseMenu.js';   // — "Ship It" Sam — in-game pause overlay
import { AchievementSystem } from './achievements.js'; // — Mia — persistent achievements with gallery
import { StatsDashboard } from '../ui/statsDashboard.js'; // — "Ship It" Sam — city stats panel
import { Tutorial } from '../ui/tutorial.js'; // — "Juice" Jenny — visual onboarding
import { NotificationFeed } from '../ui/notificationFeed.js'; // — "Juice" Jenny — city news ticker

// Tier definitions: threshold is totalCoinsEarned needed
// Tuned for a longer progression curve — reaching tier 4 should feel like a real achievement
const TIERS = [
  { tier: 1, threshold: 0,    types: ['house', 'shop'] },
  { tier: 2, threshold: 250,  types: ['office', 'apartment', 'powerPlant', 'waterTower', 'lighthouse', 'ferrisWheel'] },
  { tier: 3, threshold: 1500, types: ['hotel', 'tower', 'castle', 'rocketLaunchpad'] },
  { tier: 4, threshold: 5000, types: ['skyscraper', 'megatower'] },
];

export { TIERS };

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.lastTime = 0;
    this.running = false;

    // Game state
    this.coins = 50;
    this.totalCoinsEarned = 0; // cumulative, never decreases
    this.currentTier = 1;

    this.grid = new Grid(32, 32);
    this.selectedBuildingType = null;
    this.selectedDecorationType = null; // — "Ship It" Sam
    this.placementMode = 'building'; // 'building' or 'decoration' — Sam

    // Tool mode: 'build', 'bulldoze', 'inspect' — "Juice" Jenny
    this.currentTool = 'build';

    // Demolish long-press state — "Buttons" Boris
    this.demolishTarget = null;    // { gridX, gridY } of building being held
    this.demolishTimer = 0;        // seconds held so far
    this.demolishDuration = 3;     // seconds required to demolish

    // Failed placement visual feedback — "Buttons" Boris
    this.failEffect = null;        // { gridX, gridY, timer } or null

    // Canvas inspect bubble — "Buttons" Boris
    this.inspectBubble = null;     // { gridX, gridY } or null

    // Systems
    this.dayNightCycle = new DayNightCycle(120); // Full day in 120s — Sam
    this.renderer = new Renderer(this);
    // Camera for pan/zoom on the larger grid -- "Lint" Linda
    this.camera = new Camera(this.grid.width, this.grid.height, this.renderer.tileWidth, this.renderer.tileHeight);
    this.camera.centerOnGrid(this.grid.width / 2, this.grid.height / 2);
    this.particles = new ParticleSystem();
    this.input = new InputHandler(this);
    this.audio = new AudioManager();
    this.ui = new UIManager(this);
    this.milestones = new MilestoneManager(this); // Juice Jenny's milestone celebrations!
    this.giftBox = new GiftBoxManager(this);  // "Buttons" Boris — gift drops for broke players
    this.weather = new WeatherSystem(this);   // "Buttons" Boris — weather effects overlay
    this.vehicles = new VehicleSystem(this);  // "Buttons" Boris — ambient sky vehicles
    this.autoRoads = new AutoRoadSystem(this.grid); // "Ship It" Sam — auto-generated roads
    this.grid.autoRoadSystem = this.autoRoads; // back-ref for income bonus
    this._setupStarterRoads();
    this.population = new PopulationSystem(this); // — "Juice" Jenny — tiny sparkly citizens!
    this.grid.populationSystem = this.population; // back-ref for Thriving City bonus
    this.utilities = new UtilitySystem(this.grid); // — "Buttons" Boris — utility coverage
    this.grid.utilitySystem = this.utilities;       // back-ref for income bonus
    this.happiness = new HappinessSystem(this);     // — "Juice" Jenny — happiness SPARKLES!
    this.grid.happinessSystem = this.happiness;     // back-ref for income multiplier
    this.saveManager = new SaveManager(this);       // — "Ship It" Sam — persistent save/load
    this.pauseMenu = new PauseMenu(this);           // — "Ship It" Sam — in-game pause overlay
    this.achievements = new AchievementSystem(this); // — Mia — persistent achievements with gallery
    this.statsDashboard = new StatsDashboard(this); // — "Ship It" Sam — city stats panel
    this.tutorial = new Tutorial(this); // — "Juice" Jenny — visual onboarding
    this.notifications = new NotificationFeed(); // — "Juice" Jenny — city news ticker

    // Escape key toggles pause — Sam
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.running) {
        e.preventDefault();
        this.pauseMenu.toggle();
      }
      // Tool switching: 1=Build, 2=Bulldoze, 3=Inspect — "Juice" Jenny
      if (e.key === '1') this.setTool('build');
      if (e.key === '2') this.setTool('bulldoze');
      if (e.key === '3') this.setTool('inspect');
    });

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // City block grid starter roads — "Ship It" Sam
  _setupStarterRoads() {
    const w = this.grid.width;
    const h = this.grid.height;
    const positions = [];
    const seen = new Set();

    // Cover center 65% of map, leaving edges open for expansion
    const margin = Math.floor(w * 0.175);
    const startX = margin;
    const endX = w - margin - 1;
    const startY = margin;
    const endY = h - margin - 1;

    // Street spacing — creates ~4x4 block pattern on 32x32
    const spacing = 7;

    // Center avenues
    const cx = Math.floor(w / 2);
    const cy = Math.floor(h / 2);

    // Horizontal street Y positions (center + spaced lines)
    const hStreets = [cy];
    for (let off = spacing; cy - off >= startY; off += spacing) {
      hStreets.push(cy - off);
    }
    for (let off = spacing; cy + off <= endY; off += spacing) {
      hStreets.push(cy + off);
    }

    // Vertical street X positions (center + spaced lines)
    const vStreets = [cx];
    for (let off = spacing; cx - off >= startX; off += spacing) {
      vStreets.push(cx - off);
    }
    for (let off = spacing; cx + off <= endX; off += spacing) {
      vStreets.push(cx + off);
    }

    const addRoad = (x, y) => {
      const key = `${x},${y}`;
      if (seen.has(key)) return;
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      if (this.grid.isWater(x, y)) return;
      seen.add(key);
      positions.push({ x, y });
    };

    // Lay horizontal streets
    for (const sy of hStreets) {
      for (let x = startX; x <= endX; x++) {
        addRoad(x, sy);
      }
    }

    // Lay vertical streets
    for (const sx of vStreets) {
      for (let y = startY; y <= endY; y++) {
        addRoad(sx, y);
      }
    }

    this.autoRoads.setStarterRoads(positions);
    this.autoRoads.recompute();
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  start() {
    this.running = true;
    this.audio.init();
    requestAnimationFrame((t) => this.loop(t));
  }

  loop(time) {
    if (!this.running) return;
    const raw = (time - this.lastTime) / 1000;
    // Clamp to 100ms to avoid first-frame spike (lastTime starts at 0)
    const dt = Math.min(raw, 0.1);
    this.lastTime = time;

    // Skip game updates when paused — "Ship It" Sam
    if (!this.pauseMenu.paused) {
      this.update(dt);
    }
    this.render();

    requestAnimationFrame((t) => this.loop(t));
  }

  update(dt) {
    // Tick the sky clock — Sam
    this.dayNightCycle.update(dt);

    const income = this.grid.update(dt);
    if (income > 0) {
      this.coins += income;
      this.totalCoinsEarned += income;
      // Spawn a floating coin particle near the top-left coin display
      this.particles.spawn(120, 60, `+$${income}`);

      // Check for tier unlocks — Sam
      this._checkTierUnlocks();
    }
    this.particles.update(dt);
    this.ui.update(dt);

    // Check milestones and update fireworks/banner — Juice Jenny
    this.milestones.checkMilestones(this);
    this.milestones.update(dt);

    // Weather, vehicles, and gift box systems — "Buttons" Boris
    this.weather.update(dt);
    this.vehicles.update(dt);
    this.giftBox.update(dt);

    // Update auto-road cars — "Ship It" Sam
    this.autoRoads.update(dt);

    // Update population system — tiny sparkly citizens! — "Juice" Jenny
    this.population.update(dt);

    // Update happiness system — SPARKLE city vibes! — "Juice" Jenny
    this.happiness.update(dt);

    // Notification feed: check happiness and income thresholds (throttled) — "Juice" Jenny
    if (this.notifications) {
      this._notifTimer = (this._notifTimer || 0) + dt;
      if (this._notifTimer >= 1) {
        this._notifTimer = 0;
        this.notifications.checkHappiness(this.happiness.happiness);
        this.notifications.checkIncome(this.grid.calculateIncome());
      }
    }

    // Autosave timer — "Ship It" Sam
    this.saveManager.update(dt);

    // Demolish long-press timer — "Buttons" Boris
    this.updateDemolish(dt);

    // Fail effect timer decay — "Buttons" Boris
    if (this.failEffect) {
      this.failEffect.timer -= dt;
      if (this.failEffect.timer <= 0) this.failEffect = null;
    }

    // Check and display achievements — Mia
    this.achievements.update(dt);

    // City stats dashboard — "Ship It" Sam
    this.statsDashboard.update(dt);

    // Smooth camera interpolation -- "Lint" Linda
    this.camera.update(dt);

    // City ambient soundscape — "Beats" Benny
    this.audio._ambientUpdateTimer = (this.audio._ambientUpdateTimer || 0) + dt;
    if (this.audio._ambientUpdateTimer >= 2.0) {
      this.audio._ambientUpdateTimer = 0;
      const timeOfDay = this.dayNightCycle.getTimeOfDay();
      const isNight = timeOfDay < 0.2 || timeOfDay > 0.8;
      this.audio.updateCityAmbient(this.grid.buildings.length, isNight);
    }

    // Poll gamepad state every frame (Gamepad API requires polling)
    this.input.updateGamepad(dt);
  }

  render() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // renderer.render() handles its own camera save/restore internally
    this.renderer.render();

    // Weather behind buildings/UI but after sky — "Buttons" Boris
    this.weather.render(this.ctx);

    // Ambient vehicles — planes, choppers, blimps, birds, balloons — "Buttons" Boris
    this.vehicles.render(this.ctx, this.canvas);

    // ── World-space overlays that need camera transform ── "Lint" Linda
    this.ctx.save();
    this.renderer.applyCameraTransform(this.ctx);

    // Gamepad cursor overlay (drawn on top of tiles/buildings but below UI)
    this.input.gamepad.renderCursor(this.ctx, this.renderer);

    // Tiny sparkly citizens walking the roads — "Juice" Jenny
    this.population.render(this.ctx);

    // Floating hearts from happy residential buildings — "Juice" Jenny
    this.happiness.render(this.ctx);

    // Gift box on top of buildings — "Buttons" Boris
    this.giftBox.render(this.ctx);

    this.ctx.restore();
    // ── End world-space overlays ──

    this.particles.render(this.ctx);

    // Golden shimmer overlay at max happiness — "Juice" Jenny
    this.happiness.renderShimmer(this.ctx);

    // Fireworks & milestone banner rendered above particles, below gamepad UI — Juice Jenny
    this.milestones.render(this.ctx);

    this.ui.render(this.ctx);

    // Achievement pop-up banners — Mia
    this.achievements.render(this.ctx);

    // Gamepad notifications and controller hints (drawn on top of everything)
    this.input.gamepad.renderNotification(this.ctx, this.canvas);
    this.input.gamepad.renderControllerHint(this.ctx, this.canvas);
  }

  // Returns array of building type strings the player has unlocked — Sam
  getUnlockedBuildings() {
    const unlocked = [];
    for (const tierDef of TIERS) {
      if (this.totalCoinsEarned >= tierDef.threshold || tierDef.tier === 1) {
        unlocked.push(...tierDef.types);
      }
    }
    return unlocked;
  }

  // Returns threshold needed to unlock a given building type, or 0 if tier 1
  getUnlockThreshold(type) {
    for (const tierDef of TIERS) {
      if (tierDef.types.includes(type)) {
        return tierDef.threshold;
      }
    }
    return 0;
  }

  _checkTierUnlocks() {
    let newTier = 1;
    for (const tierDef of TIERS) {
      if (this.totalCoinsEarned >= tierDef.threshold) {
        newTier = tierDef.tier;
      }
    }
    if (newTier > this.currentTier) {
      this.currentTier = newTier;
      this.audio.play('tierUnlock', { tier: newTier });
      // Tell UI to flash newly unlocked buttons
      if (this.ui.onTierUnlock) {
        this.ui.onTierUnlock(newTier);
      }
      if (this.notifications) this.notifications.notifyTierUnlock(newTier);
    }
  }

  // Get screen X for a grid position — used for spatial audio panning
  _getScreenX(gridX, gridY) {
    if (!this.renderer) return this.canvas.width * 0.5;
    const screen = this.renderer.gridToScreen(gridX, gridY);
    return screen.x;
  }

  placeBuilding(gridX, gridY, type) {
    if (this.grid.canPlace(gridX, gridY)) {
      const cost = this.getBuildingCost(type);
      if (this.coins >= cost) {
        this.coins -= cost;
        this.milestones.trackSpending(cost); // Track for Big Spender milestone — Jenny
        this.grid.placeBuilding(gridX, gridY, type);
        this.autoRoads.recompute(); // — "Ship It" Sam
        this.utilities.recompute(); // — "Buttons" Boris
        this.audio.playAt('place', this._getScreenX(gridX, gridY), this.canvas.width);
        if (this.tutorial) this.tutorial.notifyAction('placeBuilding');
        const config = BUILDING_CONFIGS[type];
        if (this.notifications && config) this.notifications.notifyPlacement(config.name);
        return true;
      }
    }
    return false;
  }

  // Place decoration on grid — "Ship It" Sam
  placeDecoration(gridX, gridY, type) {
    if (this.grid.canPlace(gridX, gridY)) {
      const config = DECORATION_CONFIGS[type];
      const cost = config ? config.cost : 5;
      if (this.coins >= cost) {
        this.coins -= cost;
        this.milestones.trackSpending(cost);
        this.grid.placeDecoration(gridX, gridY, type);
        this.autoRoads.recompute(); // — "Ship It" Sam
        this.audio.playAt('place', this._getScreenX(gridX, gridY), this.canvas.width);
        return true;
      }
    }
    return false;
  }

  // Trigger failed-placement feedback: red X, bonk sound, camera shake — "Buttons" Boris
  showFailEffect(gridX, gridY) {
    this.failEffect = { gridX, gridY, timer: 0.5 };
    this.audio.playAt('bonk', this._getScreenX(gridX, gridY), this.canvas.width);
    this.camera.shake(2, 0.2);
  }

  upgradeBuilding(gridX, gridY) {
    const building = this.grid.getBuilding(gridX, gridY);
    if (building && building.level < building.maxLevel) {
      const cost = this.getUpgradeCost(building);
      if (this.coins >= cost) {
        this.coins -= cost;
        this.milestones.trackSpending(cost); // Track for Big Spender milestone — Jenny
        building.totalInvested += cost; // Track for demolish refund — "Buttons" Boris
        building.level++;
        building.height = building.baseHeight + building.level * 20;
        building.triggerUpgradeFlash();
        this.utilities.recompute(); // — "Buttons" Boris
        this.audio.playAt('upgrade', this._getScreenX(gridX, gridY), this.canvas.width, { level: building.level });
        if (this.tutorial) this.tutorial.notifyAction('upgradeBuilding');
        const config = BUILDING_CONFIGS[building.type];
        if (this.notifications && config) this.notifications.notifyUpgrade(config.name, building.level);
        return true;
      }
    }
    return false;
  }

  // Set active tool and notify UI — "Juice" Jenny
  setTool(tool) {
    if (tool !== this.currentTool) {
      this.audio.play('toolSwitch');
    }
    this.currentTool = tool;
    // Dismiss inspect bubble when switching away — "Buttons" Boris
    if (tool !== 'inspect') this.inspectBubble = null;
    if (this.ui && this.ui.onToolChange) {
      this.ui.onToolChange(tool);
    }
  }

  // Instant bulldoze for bulldoze tool — "Juice" Jenny
  bulldozeAt(gridX, gridY) {
    const building = this.grid.getBuilding(gridX, gridY);
    if (building) {
      this.audio.playAt('bulldoze', this._getScreenX(gridX, gridY), this.canvas.width);
      this._finishDemolish(gridX, gridY, building);
      return true;
    }
    // Try removing a decoration
    const deco = this.grid.getDecoration(gridX, gridY);
    if (deco) {
      const refund = Math.floor(deco.cost * 0.5);
      this.coins += refund;
      if (refund > 0) this.particles.spawn(120, 60, `+$${refund}`);
      this.grid.removeDecoration(gridX, gridY);
      this.autoRoads.recompute();
      this.audio.playAt('bulldoze', this._getScreenX(gridX, gridY), this.canvas.width);
      return true;
    }
    return false;
  }

  // ── Demolish long-press system — "Buttons" Boris ──

  // Start a demolish attempt on an existing building
  startDemolish(gridX, gridY) {
    const building = this.grid.getBuilding(gridX, gridY);
    if (!building) return;
    this.demolishTarget = { gridX, gridY };
    this.demolishTimer = 0;
  }

  // Cancel demolish (released early)
  cancelDemolish() {
    this.demolishTarget = null;
    this.demolishTimer = 0;
  }

  // Called each frame while demolish is in progress
  updateDemolish(dt) {
    if (!this.demolishTarget) return;
    const { gridX, gridY } = this.demolishTarget;
    const building = this.grid.getBuilding(gridX, gridY);
    if (!building) {
      this.cancelDemolish();
      return;
    }
    this.demolishTimer += dt;
    if (this.demolishTimer >= this.demolishDuration) {
      this._finishDemolish(gridX, gridY, building);
    }
  }

  // Complete demolish: refund, remove, effects
  _finishDemolish(gridX, gridY, building) {
    const refund = Math.floor(building.totalInvested * 0.5);
    this.coins += refund;
    this.particles.spawn(120, 60, `+$${refund}`);

    // Spawn crumble debris particles at building screen location
    const screen = this.renderer.gridToScreen(gridX, gridY);
    const debris = ['.', '..', '*', '~'];
    for (let i = 0; i < 6; i++) {
      this.particles.spawn(
        screen.x + (Math.random() - 0.5) * 30,
        screen.y - building.height * 0.5 + (Math.random() - 0.5) * 20,
        debris[i % 4]
      );
    }

    const config = BUILDING_CONFIGS[building.type];
    if (this.notifications && config) this.notifications.notifyDemolish(config.name, refund);

    this.grid.removeBuilding(gridX, gridY);
    this.autoRoads.recompute();
    this.utilities.recompute();
    this.audio.playAt('demolish', this._getScreenX(gridX, gridY), this.canvas.width);
    this.cancelDemolish();
  }

  // Current demolish progress 0-1 (for rendering countdown ring)
  getDemolishProgress() {
    if (!this.demolishTarget) return 0;
    return Math.min(this.demolishTimer / this.demolishDuration, 1);
  }

  getBuildingCost(type) {
    const config = BUILDING_CONFIGS[type];
    return config ? config.cost : 10;
  }

  getUpgradeCost(building) {
    // Quadratic scaling: early upgrades are cheap, late upgrades require real investment
    // Level 1->2: 20, 2->3: 35, 3->4: 55, 4->5: 80, 5->6: 110, ...
    // Level 10->11: 275, 15->16: 480, 20->21: 735, 24->25: 975
    return Math.floor(building.level * building.level * 2.5 + building.level * 10 + 5);
  }

  // Reset all state to a fresh game — "Ship It" Sam
  newGame() {
    this.coins = 50;
    this.totalCoinsEarned = 0;
    this.currentTier = 1;
    this.selectedBuildingType = null;
    this.selectedDecorationType = null;
    this.placementMode = 'building';
    this.currentTool = 'build';

    // Clear grid
    const grid = this.grid;
    grid.buildings.length = 0;
    grid.decorations.length = 0;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        grid.cells[y][x] = null;
      }
    }
    grid.incomeTimer = 0;

    // Reset milestones
    for (const m of this.milestones.milestones) {
      m.triggered = false;
    }
    this.milestones.totalCoinsSpent = 0;

    // Reset camera to center
    this.camera.centerOnGrid(grid.width / 2, grid.height / 2);

    // Recompute derived systems with starter roads
    this._setupStarterRoads();
    this.utilities.recompute();

    // Rebuild UI
    if (this.ui.onTierUnlock) {
      this.ui.onTierUnlock(1);
    }
  }

  // Load a saved game from a slot — "Ship It" Sam
  loadGame(slotIndex) {
    return this.saveManager.load(slotIndex);
  }
}
