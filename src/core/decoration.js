// Decorations — parks, fountains, roads, ponds. No levels, no income (except fountain adjacency). — "Ship It" Sam

export const DECORATION_CONFIGS = {
  park: {
    name: 'Park',
    cost: 5,
    colors: ['#33aa33', '#228822', '#44cc44'],
    description: 'Green space with tiny trees',
    populationUnlock: 20,
  },
  fountain: {
    name: 'Fountain',
    cost: 15,
    colors: ['#4488ff', '#3366dd', '#66aaff'],
    description: '+1 income to adjacent buildings',
    adjacencyBonus: 1,
    populationUnlock: 50,
  },
  road: {
    name: 'Road',
    cost: 3,
    colors: ['#777777', '#666666', '#888888'],
    description: 'A paved path',
    populationUnlock: 0,
  },
  pond: {
    name: 'Pond',
    cost: 10,
    colors: ['#2266bb', '#1155aa', '#3377cc'],
    description: 'Peaceful water feature',
    populationUnlock: 35,
  },
};

export class Decoration {
  constructor(gridX, gridY, type) {
    this.gridX = gridX;
    this.gridY = gridY;
    this.type = type;
    this.isDecoration = true; // quick type check vs buildings

    const config = DECORATION_CONFIGS[type];
    this.name = config.name;
    this.cost = config.cost;
    this.colors = config.colors;
    this.adjacencyBonus = config.adjacencyBonus || 0;

    // Placement bounce
    this.animScale = 0;
    this.animating = true;
    this.bounceTime = 0;

    // Animation time
    this.totalTime = 0;
  }

  update(dt) {
    this.totalTime += dt;

    if (this.animating) {
      this.bounceTime += dt * 3.5;
      if (this.bounceTime >= 1) {
        this.animScale = 1;
        this.animating = false;
      } else {
        const t = this.bounceTime;
        this.animScale = 1 - Math.pow(2, -8 * t) * Math.cos(t * Math.PI * 3.5);
      }
    }
  }
}
