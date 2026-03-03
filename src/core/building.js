// Zone colors for visual indicators — "Juice" Jenny
export const ZONE_COLORS = {
  residential: { r: 80, g: 200, b: 80, label: 'Residential' },
  commercial:  { r: 80, g: 140, b: 255, label: 'Commercial' },
  industrial:  { r: 255, g: 160, b: 60, label: 'Industrial' },
};

export const BUILDING_CONFIGS = {
  house: {
    name: 'House',
    cost: 10,
    baseHeight: 30,
    maxLevel: 5,
    baseIncome: 1,
    upkeep: 0,           // starter buildings: no upkeep to teach the loop
    colors: ['#4a9eff', '#3a8eef', '#2a7edf'],
    zone: 'residential',
    populationCapacity: 4, // residents per level
  },
  shop: {
    name: 'Shop',
    cost: 15,
    baseHeight: 25,
    maxLevel: 8,
    baseIncome: 2,
    upkeep: 0,           // starter buildings: no upkeep
    colors: ['#ff6b6b', '#ee5a5a', '#dd4a4a'],
    zone: 'commercial',
    shoppingCapacity: 3,  // shoppers served per level
    goodsDemand: 2,       // goods consumed per level
  },
  office: {
    name: 'Office',
    cost: 35,
    baseHeight: 50,
    maxLevel: 8,
    baseIncome: 3,
    upkeep: 1,           // tier 2+: small maintenance cost
    colors: ['#88cc88', '#78bc78', '#68ac68'],
    zone: 'industrial',
    jobCapacity: 5,       // jobs provided per level
    goodsOutput: 3,       // goods produced per level
  },
  apartment: {
    name: 'Apartment',
    cost: 40,
    baseHeight: 40,
    maxLevel: 10,
    baseIncome: 2,
    upkeep: 1,
    colors: ['#ffcc44', '#eebb33', '#ddaa22'],
    zone: 'residential',
    populationCapacity: 8, // residents per level
  },
  hotel: {
    name: 'Hotel',
    cost: 60,
    baseHeight: 55,
    maxLevel: 12,
    baseIncome: 4,
    upkeep: 2,
    colors: ['#bb77ff', '#aa66ee', '#9955dd'],
    zone: 'commercial',
    shoppingCapacity: 6,  // shoppers served per level
    goodsDemand: 4,       // goods consumed per level
  },
  tower: {
    name: 'Tower',
    cost: 75,
    baseHeight: 70,
    maxLevel: 12,
    baseIncome: 5,
    upkeep: 2,
    colors: ['#ff8844', '#ee7733', '#dd6622'],
    zone: 'industrial',
    jobCapacity: 8,       // jobs provided per level
    goodsOutput: 5,       // goods produced per level
  },
  skyscraper: {
    name: 'Skyscraper',
    cost: 150,
    baseHeight: 90,
    maxLevel: 20,
    baseIncome: 8,
    upkeep: 3,
    colors: ['#88ddff', '#77ccee', '#66bbdd'],
    zone: 'industrial',
    jobCapacity: 12,      // jobs provided per level
    goodsOutput: 8,       // goods produced per level
  },
  megatower: {
    name: 'Megatower',
    cost: 300,
    baseHeight: 120,
    maxLevel: 25,
    baseIncome: 12,
    upkeep: 5,
    colors: ['#ffdd44', '#eedd88', '#ffeeaa'],
    zone: 'industrial',
    jobCapacity: 20,      // jobs provided per level
    goodsOutput: 12,      // goods produced per level
  },
  powerPlant: {
    name: 'Power Plant',
    cost: 50,
    baseHeight: 45,
    maxLevel: 6,
    baseIncome: 1,
    upkeep: 1,
    colors: ['#ffaa00', '#ee9900', '#dd8800'],
    zone: 'utility',
    utilityType: 'power',
    utilityRadius: 4,
    utilityBonus: 2,
  },
  waterTower: {
    name: 'Water Tower',
    cost: 40,
    baseHeight: 50,
    maxLevel: 6,
    baseIncome: 1,
    upkeep: 1,
    colors: ['#4499ff', '#3388ee', '#2277dd'],
    zone: 'utility',
    utilityType: 'water',
    utilityRadius: 4,
    utilityBonus: 2,
  },
  // ── Landmark buildings — "Ship It" Sam ──
  lighthouse: {
    name: 'Lighthouse',
    cost: 80,
    baseHeight: 65,
    maxLevel: 3,
    baseIncome: 0,
    upkeep: 1,
    colors: ['#ffffff', '#dddddd', '#cccccc'],
    zone: 'landmark',
    happinessBonus: 3,
  },
  ferrisWheel: {
    name: 'Ferris Wheel',
    cost: 120,
    baseHeight: 55,
    maxLevel: 3,
    baseIncome: 0,
    upkeep: 2,
    colors: ['#ff4488', '#dd3377', '#cc2266'],
    zone: 'landmark',
    happinessBonus: 5,
  },
  castle: {
    name: 'Castle',
    cost: 200,
    baseHeight: 60,
    maxLevel: 3,
    baseIncome: 0,
    upkeep: 3,
    colors: ['#aaaaaa', '#888888', '#777777'],
    zone: 'landmark',
    happinessBonus: 8,
  },
  rocketLaunchpad: {
    name: 'Rocket Launchpad',
    cost: 250,
    baseHeight: 50,
    maxLevel: 3,
    baseIncome: 0,
    upkeep: 4,
    colors: ['#888888', '#666666', '#555555'],
    zone: 'landmark',
    happinessBonus: 10,
  },
};

// Building synergy pairs — adjacent complementary buildings boost income — "Ship It" Sam
// Key = building type, value = array of { neighbor types, bonus multiplier }
export const BUILDING_SYNERGIES = {
  shop:       [{ neighbors: ['house', 'apartment'], bonus: 0.20 }],
  office:     [{ neighbors: ['hotel'], bonus: 0.15 }],
  hotel:      [{ neighbors: ['office', 'shop'], bonus: 0.15 }],
  apartment:  [{ neighbors: ['shop'], bonus: 0.10 }],
  tower:      [{ neighbors: ['office', 'hotel'], bonus: 0.10 }],
  skyscraper: [{ neighbors: ['office', 'hotel', 'tower'], bonus: 0.10 }],
  megatower:  [{ neighbors: ['skyscraper', 'tower'], bonus: 0.10 }],
};

export class Building {
  constructor(gridX, gridY, type) {
    this.gridX = gridX;
    this.gridY = gridY;
    this.type = type;
    this.level = 1;

    const config = BUILDING_CONFIGS[type];
    this.name = config.name;
    this.baseHeight = config.baseHeight;
    this.height = config.baseHeight;
    this.maxLevel = config.maxLevel;
    this.baseIncome = config.baseIncome;
    this.colors = config.colors;

    // Visual variant (0, 1, or 2) — randomized at placement for organic variety — "Buttons" Boris
    this.variant = Math.floor(Math.random() * 3);

    // Track total coins invested (for demolish refund) — "Buttons" Boris
    this.totalInvested = config.cost;

    // Bounce animation on place
    this.animScale = 0;
    this.animating = true;
    this.bounceTime = 0;

    // Upgrade flash
    this.flashTimer = 0;
    this.flashing = false;

    // Idle sway
    this.swayOffset = 0;
    this.swayPhase = Math.random() * Math.PI * 2; // random start phase so buildings don't sway in sync

    // Window twinkle state - each window has its own toggle timer
    this.windowSeed = Math.random() * 1000;
    this.windowToggleTimer = 0;
    this.windowFlipGeneration = 0; // increments to cause re-evaluation of which windows are lit

    // Sparkle effect
    this.sparkles = [];
    this.sparkleTimer = 0;

    // Total time alive (for various oscillations)
    this.totalTime = 0;
  }

  getIncome() {
    return this.baseIncome * this.level;
  }

  triggerUpgradeFlash() {
    this.flashing = true;
    this.flashTimer = 0.3; // flash lasts 0.3 seconds
  }

  spawnSparkle() {
    // Sparkle position is relative to building center, random around the building
    const spreadX = 20 + this.level * 3;
    const spreadY = this.height + 10;
    this.sparkles.push({
      x: (Math.random() - 0.5) * spreadX * 2,
      y: -Math.random() * spreadY,
      life: 0.6 + Math.random() * 0.4,
      maxLife: 0.6 + Math.random() * 0.4,
      size: Math.random() > 0.5 ? 3 : 2,
      color: ['#ffff00', '#ffcc00', '#ff88ff', '#88ffff', '#ffffff'][Math.floor(Math.random() * 5)],
    });
  }

  update(dt) {
    this.totalTime += dt;

    // -- Bounce animation (elastic ease) --
    if (this.animating) {
      this.bounceTime += dt * 3.5;
      // Elastic ease out: overshoot then settle
      if (this.bounceTime >= 1) {
        this.animScale = 1;
        this.animating = false;
      } else {
        const t = this.bounceTime;
        // Custom elastic: goes to ~1.25 then bounces back to 1
        this.animScale = 1 - Math.pow(2, -8 * t) * Math.cos(t * Math.PI * 3.5);
      }
    }

    // -- Upgrade flash --
    if (this.flashing) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashing = false;
        this.flashTimer = 0;
      }
    }

    // -- Idle sway --
    this.swayOffset = Math.sin(this.totalTime * 1.2 + this.swayPhase) * 1.5;

    // -- Window twinkle: flip generation every 2-4 seconds --
    this.windowToggleTimer += dt;
    if (this.windowToggleTimer > 2.5) {
      this.windowToggleTimer = 0;
      this.windowFlipGeneration++;
    }

    // -- Sparkles --
    // Higher level buildings sparkle more
    this.sparkleTimer += dt;
    const sparkleInterval = Math.max(0.15, 0.8 - this.level * 0.06);
    if (this.sparkleTimer >= sparkleInterval) {
      this.sparkleTimer = 0;
      if (this.level >= 2 || Math.random() < 0.3) {
        this.spawnSparkle();
      }
    }

    // Update existing sparkles
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const s = this.sparkles[i];
      s.life -= dt;
      s.y -= dt * 15; // float upward
      if (s.life <= 0) {
        this.sparkles.splice(i, 1);
      }
    }
  }
}
