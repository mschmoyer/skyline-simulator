// ============================================================
// MILESTONE MANAGER — Toast notifications for achievements
// Small corner toasts for normal milestones, fireworks for big ones
// ============================================================

import { FireworkSystem } from '../rendering/fireworks.js';

// Big milestones that deserve fireworks
const BIG_MILESTONE_IDS = new Set([
  'metropolis', 'ecstatic', 'full_grid', 'fifty_buildings',
]);

export class MilestoneManager {
  constructor(game) {
    this.game = game;
    this.fireworks = new FireworkSystem(game);
    this.totalCoinsSpent = 0;

    // Toast queue — DOM-based bottom-right notifications
    this._toastContainer = null;
    this._createToastContainer();

    // Meaningful milestones only
    this.milestones = [
      {
        id: 'ten_buildings',
        name: '10 Buildings!',
        triggered: false,
        check: (game) => game.grid.buildings.length >= 10,
      },
      {
        id: 'twenty_five_buildings',
        name: '25 Buildings!',
        triggered: false,
        check: (game) => game.grid.buildings.length >= 25,
      },
      {
        id: 'fifty_buildings',
        name: '50 Buildings!',
        triggered: false,
        check: (game) => game.grid.buildings.length >= 50,
      },
      {
        id: 'full_grid',
        name: 'Full Grid!',
        triggered: false,
        check: (game) => {
          const total = game.grid.width * game.grid.height;
          return game.grid.buildings.length >= total;
        },
      },
      {
        id: 'growing_town',
        name: 'Growing Town!',
        triggered: false,
        check: (game) => game.population && game.population.totalPopulation >= 50,
      },
      {
        id: 'bustling_city',
        name: 'Bustling City!',
        triggered: false,
        check: (game) => game.population && game.population.totalPopulation >= 200,
      },
      {
        id: 'metropolis',
        name: 'Metropolis!',
        triggered: false,
        check: (game) => game.population && game.population.totalPopulation >= 500,
      },
      {
        id: 'happy_city',
        name: 'Happy City!',
        triggered: false,
        check: (game) => game.happiness && game.happiness.happiness >= 80,
      },
      {
        id: 'ecstatic',
        name: 'ECSTATIC!',
        triggered: false,
        check: (game) => game.happiness && game.happiness.happiness >= 100,
      },
    ];

    this._lastBuildingCount = 0;
  }

  _createToastContainer() {
    this._toastContainer = document.createElement('div');
    this._toastContainer.style.cssText = `
      position: fixed; bottom: 120px; right: 20px;
      display: flex; flex-direction: column-reverse; gap: 8px;
      z-index: 10000; pointer-events: none;
    `;
    document.body.appendChild(this._toastContainer);
  }

  _showToast(text) {
    const toast = document.createElement('div');
    toast.style.cssText = `
      background: rgba(20, 20, 20, 0.85);
      color: #ffdd44; font-family: monospace; font-size: 14px;
      padding: 10px 16px; border-radius: 8px;
      border: 1px solid rgba(255, 221, 68, 0.3);
      box-shadow: 0 4px 12px rgba(0,0,0,0.4);
      backdrop-filter: blur(4px);
      transform: translateX(120%);
      transition: transform 0.3s ease-out, opacity 0.4s ease-out;
      opacity: 1; white-space: nowrap;
    `;
    toast.textContent = text;
    this._toastContainer.appendChild(toast);

    // Slide in
    requestAnimationFrame(() => {
      toast.style.transform = 'translateX(0)';
    });

    // Fade out after 3.5s
    const DISPLAY_MS = 3500;
    const FADE_MS = 400;
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(40px)';
      setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, FADE_MS);
    }, DISPLAY_MS);
  }

  trackSpending(amount) {
    this.totalCoinsSpent += amount;
  }

  checkMilestones(game) {
    this._lastBuildingCount = game.grid.buildings.length;

    for (const milestone of this.milestones) {
      if (!milestone.triggered && milestone.check(game)) {
        milestone.triggered = true;
        this._celebrate(milestone, game);
      }
    }
  }

  _celebrate(milestone, game) {
    // Big milestones get the full fanfare + fireworks
    if (BIG_MILESTONE_IDS.has(milestone.id)) {
      game.audio.play('milestone');
      this.fireworks.fireworkShow(game.canvas.width, game.canvas.height);
    } else {
      // Small milestones get a subtle ding
      game.audio.play('toast');
    }

    // All milestones get a toast
    this._showToast(milestone.name);
  }

  update(dt) {
    this.fireworks.update(dt);
  }

  render(ctx) {
    // Only render fireworks on canvas — toasts are DOM-based
    this.fireworks.render(ctx);
  }
}
