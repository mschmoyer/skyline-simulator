/**
 * Prestige system — reset the map for permanent income bonuses.
 * Gives Randy a reason to rebuild: each prestige adds +10% income. — "Juice" Jenny
 */

const STORAGE_KEY = 'skyline_prestige_level';
const INCOME_BONUS_PER_LEVEL = 0.10; // +10% per prestige

export class PrestigeSystem {
  constructor(game) {
    this.game = game;
    this.level = 0;
    this._buttonEl = null;
    this._badgeEl = null;

    // Restore saved prestige level
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      this.level = parseInt(saved, 10) || 0;
    }

    this._createBadge();
  }

  /** Income multiplier from prestige level (1.0, 1.1, 1.2, ...) */
  getIncomeMultiplier() {
    return 1 + this.level * INCOME_BONUS_PER_LEVEL;
  }

  /**
   * Show the "New City" button when all challenges are done.
   * Called by ChallengeSystem when it completes.
   */
  showPrestigeButton() {
    if (this._buttonEl) return; // already showing

    this._buttonEl = document.createElement('button');
    this._buttonEl.textContent = '\u{2B50} New City!';
    this._buttonEl.style.cssText = `
      position: fixed; top: 80px; left: 50%; transform: translateX(-50%);
      background: linear-gradient(135deg, #ffd700, #ff8c00); color: #222;
      font-family: monospace; font-size: 16px; font-weight: bold;
      padding: 10px 24px; border: 2px solid #fff; border-radius: 20px;
      cursor: pointer; z-index: 200; pointer-events: auto;
      box-shadow: 0 4px 16px rgba(255, 215, 0, 0.5);
      animation: prestige-pulse 1.5s ease-in-out infinite;
    `;

    // Add pulse animation
    const style = document.createElement('style');
    style.textContent = `
      @keyframes prestige-pulse {
        0%, 100% { transform: translateX(-50%) scale(1); }
        50% { transform: translateX(-50%) scale(1.08); }
      }
    `;
    document.head.appendChild(style);

    this._buttonEl.addEventListener('click', () => this._doPrestige());
    document.getElementById('ui-overlay').appendChild(this._buttonEl);
  }

  _doPrestige() {
    this.level++;
    localStorage.setItem(STORAGE_KEY, String(this.level));

    // Play celebration
    this.game.audio.play('tierUnlock');
    if (this.game.notifications) {
      this.game.notifications.push(
        `\u{2B50} Prestige ${this.level}! +${this.level * 10}% income forever!`,
        '#ffd700'
      );
    }

    // Remove the button
    if (this._buttonEl && this._buttonEl.parentNode) {
      this._buttonEl.parentNode.removeChild(this._buttonEl);
      this._buttonEl = null;
    }

    // Update badge
    this._updateBadge();

    // Reset the map
    this.game.resetForPrestige();
  }

  _createBadge() {
    if (this.level <= 0) return;
    this._badgeEl = document.createElement('div');
    this._badgeEl.style.cssText = `
      position: fixed; top: 8px; left: 170px;
      background: linear-gradient(135deg, #ffd700, #ff8c00);
      color: #222; font-family: monospace; font-size: 12px; font-weight: bold;
      padding: 2px 8px; border-radius: 10px; z-index: 100;
      pointer-events: none; border: 1px solid rgba(255,255,255,0.3);
    `;
    this._updateBadge();
    document.getElementById('ui-overlay').appendChild(this._badgeEl);
  }

  _updateBadge() {
    if (this.level <= 0) {
      if (this._badgeEl && this._badgeEl.parentNode) {
        this._badgeEl.parentNode.removeChild(this._badgeEl);
        this._badgeEl = null;
      }
      return;
    }
    if (!this._badgeEl) {
      this._createBadge();
      return;
    }
    this._badgeEl.textContent = `\u{2B50}${this.level}`;
  }
}
