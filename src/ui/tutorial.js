// Visual onboarding tutorial — animated hand icons, no text — "Juice" Jenny

const STORAGE_KEY = 'skyline_tutorial_done';

// Tutorial steps: each step has a target resolver and a completion condition
const STEPS = [
  { id: 'selectBuilding', label: 'select' },
  { id: 'placeBuilding',  label: 'place' },
  { id: 'upgradeBuilding', label: 'upgrade' },
];

export class Tutorial {
  constructor(game) {
    this.game = game;
    this.currentStep = 0;
    this.active = false;
    this.hand = null;
    this._animFrame = 0;

    // Check if tutorial already completed
    if (localStorage.getItem(STORAGE_KEY) === 'true') return;

    this.active = true;
    this._createOverlay();
    this._showStep();
  }

  _createOverlay() {
    this.overlay = document.createElement('div');
    this.overlay.style.cssText = `
      position: fixed; top: 0; left: 0; width: 100%; height: 100%;
      z-index: 9990; pointer-events: none;
    `;

    // Hand cursor element
    this.hand = document.createElement('div');
    this.hand.style.cssText = `
      position: absolute; font-size: 40px; line-height: 1;
      transition: left 0.4s ease, top 0.4s ease;
      filter: drop-shadow(0 2px 6px rgba(0,0,0,0.5));
      pointer-events: none;
    `;
    this.hand.textContent = '\u{1F449}';
    this.overlay.appendChild(this.hand);

    // Skip button
    const skip = document.createElement('button');
    skip.textContent = '\u2715';
    skip.style.cssText = `
      position: absolute; top: 12px; right: 60px;
      background: rgba(0,0,0,0.6); color: #999;
      border: 1px solid #555; border-radius: 50%;
      width: 28px; height: 28px; font-size: 14px;
      cursor: pointer; pointer-events: auto;
      display: flex; align-items: center; justify-content: center;
      backdrop-filter: blur(4px); transition: all 0.15s;
    `;
    skip.addEventListener('mouseenter', () => {
      skip.style.color = '#fff';
      skip.style.borderColor = '#aaa';
    });
    skip.addEventListener('mouseleave', () => {
      skip.style.color = '#999';
      skip.style.borderColor = '#555';
    });
    skip.addEventListener('click', () => this._complete());
    this.overlay.appendChild(skip);

    document.body.appendChild(this.overlay);
  }

  _showStep() {
    if (!this.active || this.currentStep >= STEPS.length) {
      this._complete();
      return;
    }
    this._animateHand();
  }

  _animateHand() {
    if (!this.active || !this.hand) return;

    const step = STEPS[this.currentStep];
    const target = this._getTargetPosition(step.id);

    if (target) {
      this.hand.style.left = `${Math.floor(target.x)}px`;
      this.hand.style.top = `${Math.floor(target.y)}px`;
      this.hand.style.display = '';
      // Pulse animation via scale
      const pulse = 1 + Math.sin(Date.now() * 0.005) * 0.15;
      this.hand.style.transform = `scale(${pulse})`;
    } else {
      this.hand.style.display = 'none';
    }

    this._animFrame = requestAnimationFrame(() => this._animateHand());
  }

  _getTargetPosition(stepId) {
    if (stepId === 'selectBuilding') {
      // Point at the first building button (house)
      const btn = this.game.ui.buttons['house'];
      if (!btn) return null;
      const rect = btn.getBoundingClientRect();
      return { x: rect.left - 44, y: rect.top + rect.height / 2 - 20 };
    }

    if (stepId === 'placeBuilding') {
      // Point at center of grid
      const cx = Math.floor(this.game.grid.width / 2);
      const cy = Math.floor(this.game.grid.height / 2);
      const screen = this.game.renderer.gridToScreen(cx, cy);
      const camera = this.game.camera;
      const canvas = this.game.canvas;
      let sx = screen.x;
      let sy = screen.y;
      if (camera) {
        sx = (sx + camera.x - canvas.width / 2) * camera.zoom + canvas.width / 2;
        sy = (sy + camera.y - canvas.height / 3) * camera.zoom + canvas.height / 3;
      }
      return { x: sx - 44, y: sy - 20 };
    }

    if (stepId === 'upgradeBuilding') {
      // Point at the first placed building
      const buildings = this.game.grid.buildings;
      if (buildings.length === 0) return null;
      const b = buildings[0];
      const screen = this.game.renderer.gridToScreen(b.gridX, b.gridY);
      const camera = this.game.camera;
      const canvas = this.game.canvas;
      let sx = screen.x;
      let sy = screen.y;
      if (camera) {
        sx = (sx + camera.x - canvas.width / 2) * camera.zoom + canvas.width / 2;
        sy = (sy + camera.y - canvas.height / 3) * camera.zoom + canvas.height / 3;
      }
      return { x: sx - 44, y: sy - b.height - 20 };
    }

    return null;
  }

  // Called by Game systems when relevant actions happen
  notifyAction(action) {
    if (!this.active) return;

    const step = STEPS[this.currentStep];
    if (!step) return;

    if (step.id === 'selectBuilding' && action === 'selectBuilding') {
      this._advanceStep();
    } else if (step.id === 'placeBuilding' && action === 'placeBuilding') {
      this._advanceStep();
    } else if (step.id === 'upgradeBuilding' && action === 'upgradeBuilding') {
      this._advanceStep();
    }
  }

  _advanceStep() {
    this.currentStep++;
    if (this.currentStep >= STEPS.length) {
      this._complete();
    } else {
      this._showStep();
    }
  }

  _complete() {
    this.active = false;
    localStorage.setItem(STORAGE_KEY, 'true');
    if (this._animFrame) {
      cancelAnimationFrame(this._animFrame);
      this._animFrame = 0;
    }
    if (this.overlay && this.overlay.parentNode) {
      this.overlay.parentNode.removeChild(this.overlay);
    }
  }
}
