// City notification feed — small sliding notifications from the right — "Juice" Jenny

const MAX_VISIBLE = 3;
const DISPLAY_DURATION = 3000; // ms
const FADE_DURATION = 400; // ms

export class NotificationFeed {
  constructor() {
    this._items = [];
    this._container = document.createElement('div');
    this._container.style.cssText = `
      position: fixed; top: 80px; right: 16px;
      display: flex; flex-direction: column; gap: 6px;
      z-index: 9950; pointer-events: none;
      max-width: 260px;
    `;
    document.body.appendChild(this._container);

    // Track last income milestone to avoid spamming
    this._lastIncomeMilestone = 0;
    // Track last happiness bracket
    this._lastHappinessBracket = -1;
  }

  // Push a notification with optional icon prefix
  push(text, color = '#ddd') {
    const el = document.createElement('div');
    el.style.cssText = `
      padding: 6px 12px; font-family: monospace; font-size: 12px;
      color: ${color}; background: rgba(10, 10, 25, 0.85);
      border-radius: 8px; border-left: 3px solid ${color};
      backdrop-filter: blur(4px);
      box-shadow: 0 2px 8px rgba(0,0,0,0.4);
      transform: translateX(120%); opacity: 0;
      transition: transform 0.3s ease-out, opacity 0.3s ease-out;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    `;
    el.textContent = text;
    this._container.appendChild(el);

    // Slide in
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      });
    });

    const item = { el, addedAt: Date.now() };
    this._items.push(item);

    // Remove oldest if over max
    while (this._items.length > MAX_VISIBLE) {
      this._dismiss(this._items[0]);
    }

    // Auto-dismiss after duration
    setTimeout(() => this._dismiss(item), DISPLAY_DURATION);
  }

  _dismiss(item) {
    const idx = this._items.indexOf(item);
    if (idx === -1) return;
    this._items.splice(idx, 1);

    item.el.style.transform = 'translateX(120%)';
    item.el.style.opacity = '0';
    setTimeout(() => {
      if (item.el.parentNode) item.el.parentNode.removeChild(item.el);
    }, FADE_DURATION);
  }

  // ─── Convenience methods for game events ───

  notifyUpgrade(buildingName, level) {
    this.push(`${buildingName} upgraded to Lv.${level}!`, '#88ddff');
  }

  notifyTierUnlock(tier) {
    this.push(`New tier unlocked: Tier ${tier}!`, '#ffdd44');
  }

  notifyPlacement(buildingName, gridX, gridY) {
    this.push(`\u{1F477} ${buildingName} under construction at (${gridX},${gridY})`, '#88ff88');
  }

  notifyDemolish(buildingName, refund) {
    this.push(`${buildingName} demolished (+$${refund})`, '#ff8866');
  }

  // Called periodically — only fires when crossing a bracket
  checkHappiness(happiness) {
    const bracket = Math.floor(happiness / 10) * 10;
    if (bracket !== this._lastHappinessBracket && this._lastHappinessBracket >= 0) {
      if (bracket > this._lastHappinessBracket) {
        this.push(`Happiness rose to ${bracket}%!`, '#ffcc44');
      }
    }
    this._lastHappinessBracket = bracket;
  }

  // Called periodically — only fires at thresholds
  checkIncome(incomePerTick) {
    const thresholds = [5, 10, 20, 50, 100, 200, 500];
    for (let i = thresholds.length - 1; i >= 0; i--) {
      if (incomePerTick >= thresholds[i] && this._lastIncomeMilestone < thresholds[i]) {
        this._lastIncomeMilestone = thresholds[i];
        this.push(`Earning $${thresholds[i]}/tick!`, '#ffdd44');
        break;
      }
    }
  }
}
