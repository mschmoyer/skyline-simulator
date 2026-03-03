/**
 * City Challenges — sequential mini-objectives that guide the player.
 * Each challenge has a goal condition and a coin reward. — "Juice" Jenny
 */

const STORAGE_KEY = 'skyline_challenge_idx';

const CHALLENGE_LIST = [
  { id: 'build3houses',   text: 'Build 3 houses',              check: (g) => countType(g, 'house') >= 3,         reward: 50,  progress: (g) => ({ cur: countType(g, 'house'), max: 3 }) },
  { id: 'placepark',      text: 'Place a park',                 check: (g) => countDeco(g, 'park') >= 1,          reward: 30,  progress: (g) => ({ cur: countDeco(g, 'park'), max: 1 }) },
  { id: 'upgrade3',       text: 'Upgrade to Lv 3',             check: (g) => maxLevel(g) >= 3,                   reward: 100, progress: (g) => ({ cur: maxLevel(g), max: 3 }) },
  { id: 'build2shops',    text: 'Build 2 shops',                check: (g) => countType(g, 'shop') >= 2,          reward: 60,  progress: (g) => ({ cur: countType(g, 'shop'), max: 2 }) },
  { id: 'pop50',          text: 'Reach population 50',          check: (g) => getPop(g) >= 50,                    reward: 200, progress: (g) => ({ cur: Math.min(getPop(g), 50), max: 50 }) },
  { id: 'buildoffice',    text: 'Build an office',              check: (g) => countType(g, 'office') >= 1,        reward: 80,  progress: (g) => ({ cur: countType(g, 'office'), max: 1 }) },
  { id: 'upgrade5',       text: 'Upgrade to Lv 5',             check: (g) => maxLevel(g) >= 5,                   reward: 150, progress: (g) => ({ cur: maxLevel(g), max: 5 }) },
  { id: 'placefountain',  text: 'Place a fountain',             check: (g) => countDeco(g, 'fountain') >= 1,      reward: 40,  progress: (g) => ({ cur: countDeco(g, 'fountain'), max: 1 }) },
  { id: 'build10',        text: 'Build 10 buildings',           check: (g) => g.grid.buildings.length >= 10,      reward: 200, progress: (g) => ({ cur: g.grid.buildings.length, max: 10 }) },
  { id: 'pop200',         text: 'Reach population 200',         check: (g) => getPop(g) >= 200,                   reward: 500, progress: (g) => ({ cur: Math.min(getPop(g), 200), max: 200 }) },
  { id: 'upgrade10',      text: 'Upgrade to Lv 10',            check: (g) => maxLevel(g) >= 10,                  reward: 300, progress: (g) => ({ cur: maxLevel(g), max: 10 }) },
  { id: 'build20',        text: 'Build 20 buildings',           check: (g) => g.grid.buildings.length >= 20,      reward: 400, progress: (g) => ({ cur: g.grid.buildings.length, max: 20 }) },
];

// Helper functions for challenge conditions
function countType(game, type) {
  let n = 0;
  for (const b of game.grid.buildings) { if (b.type === type) n++; }
  return n;
}

function countDeco(game, type) {
  let n = 0;
  for (const d of game.grid.decorations) { if (d.type === type) n++; }
  return n;
}

function maxLevel(game) {
  let m = 0;
  for (const b of game.grid.buildings) { if (b.level > m) m = b.level; }
  return m;
}

function getPop(game) {
  return game.population ? game.population.totalPopulation : 0;
}

export class ChallengeSystem {
  constructor(game) {
    this.game = game;
    this.challenges = CHALLENGE_LIST;
    this.currentIndex = 0;
    this.completed = false; // all challenges done
    this._flashTimer = 0;

    // Restore progress
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved !== null) {
      const idx = parseInt(saved, 10);
      if (idx >= 0 && idx <= this.challenges.length) {
        this.currentIndex = idx;
      }
    }
    if (this.currentIndex >= this.challenges.length) {
      this.completed = true;
    }

    this._createUI();
  }

  _createUI() {
    this._el = document.createElement('div');
    this._el.style.cssText = `
      position: fixed; top: 48px; left: 50%; transform: translateX(-50%);
      background: rgba(0,0,0,0.7); color: #fff; font-family: monospace;
      font-size: 12px; padding: 6px 14px 8px; border-radius: 16px;
      border: 1px solid rgba(255,255,255,0.15); pointer-events: none;
      backdrop-filter: blur(4px); z-index: 100; white-space: nowrap;
      transition: opacity 0.4s, transform 0.4s;
      min-width: 180px; text-align: center;
    `;

    // Top row: goal text + reward — Mia
    this._textRow = document.createElement('div');
    this._textRow.style.cssText = 'display: flex; justify-content: center; gap: 10px; align-items: center;';

    this._goalText = document.createElement('span');
    this._rewardText = document.createElement('span');
    this._rewardText.style.cssText = 'color: #ffcc33; font-weight: bold;';
    this._textRow.appendChild(this._goalText);
    this._textRow.appendChild(this._rewardText);
    this._el.appendChild(this._textRow);

    // Progress bar — Mia
    this._barWrap = document.createElement('div');
    this._barWrap.style.cssText = `
      height: 4px; background: rgba(255,255,255,0.1);
      border-radius: 2px; margin-top: 5px; overflow: hidden;
    `;
    this._barFill = document.createElement('div');
    this._barFill.style.cssText = `
      height: 100%; width: 0%; border-radius: 2px;
      background: linear-gradient(90deg, #44cc88, #88ff88);
      transition: width 0.4s ease-out;
    `;
    this._barWrap.appendChild(this._barFill);
    this._el.appendChild(this._barWrap);

    document.getElementById('ui-overlay').appendChild(this._el);
    this._updateUI();
  }

  _updateUI() {
    if (this.completed) {
      this._el.style.opacity = '0';
      return;
    }
    const ch = this.challenges[this.currentIndex];
    const p = ch.progress(this.game);
    this._goalText.textContent = `\u{1F3AF} ${ch.text}: ${p.cur}/${p.max}`;
    this._rewardText.textContent = `+$${ch.reward}`;
    const pct = Math.min(100, Math.round((p.cur / p.max) * 100));
    this._barFill.style.width = `${pct}%`;
    this._el.style.opacity = '1';
  }

  /**
   * Check if the current challenge is complete. Call after builds/upgrades/population changes.
   */
  check() {
    if (this.completed) return;
    const ch = this.challenges[this.currentIndex];
    if (!ch) return;

    if (ch.check(this.game)) {
      this._completeChallenge(ch);
    }
  }

  _completeChallenge(ch) {
    // Award coins
    this.game.coins += ch.reward;

    // Celebration
    this.game.audio.play('challengeComplete');
    if (this.game.notifications) {
      this.game.notifications.push(`\u{2705} ${ch.text} — +${ch.reward} coins!`, '#44ff88');
    }

    // Flash the UI element green and fill bar to 100% — Mia
    this._el.style.background = 'rgba(68, 255, 136, 0.8)';
    this._el.style.color = '#000';
    this._el.style.transform = 'translateX(-50%) scale(1.08)';
    this._barFill.style.width = '100%';
    this._barFill.style.background = 'linear-gradient(90deg, #44ff88, #ffdd44)';
    this._goalText.textContent = `\u{2705} ${ch.text}`;
    this._rewardText.textContent = `+$${ch.reward}`;
    this._flashTimer = 1.5;

    // Advance
    this.currentIndex++;
    localStorage.setItem(STORAGE_KEY, String(this.currentIndex));

    if (this.currentIndex >= this.challenges.length) {
      this.completed = true;
      setTimeout(() => {
        this._goalText.textContent = '\u{1F3C6} All challenges complete!';
        this._rewardText.textContent = '';
        this._barWrap.style.display = 'none';
      }, 1500);
      setTimeout(() => { this._el.style.opacity = '0'; }, 4000);
      // Show prestige button after a brief celebration — "Juice" Jenny
      if (this.game.prestige) {
        setTimeout(() => this.game.prestige.showPrestigeButton(), 2000);
      }
    } else {
      // Slide out, update, slide back in — Mia
      setTimeout(() => {
        this._el.style.opacity = '0';
        this._el.style.transform = 'translateX(-50%) scale(0.95)';
      }, 1200);
      setTimeout(() => {
        this._barFill.style.background = 'linear-gradient(90deg, #44cc88, #88ff88)';
        this._updateUI();
        this._el.style.transform = 'translateX(-50%) scale(1)';
      }, 1600);
    }
  }

  update(dt) {
    if (this._flashTimer > 0) {
      this._flashTimer -= dt;
      if (this._flashTimer <= 0) {
        this._el.style.background = 'rgba(0,0,0,0.7)';
        this._el.style.color = '#fff';
      }
    }

    // Live progress update — Mia
    if (!this.completed && this._flashTimer <= 0) {
      this._refreshProgress();
    }
  }

  _refreshProgress() {
    const ch = this.challenges[this.currentIndex];
    if (!ch || !ch.progress) return;
    const p = ch.progress(this.game);
    this._goalText.textContent = `\u{1F3AF} ${ch.text}: ${p.cur}/${p.max}`;
    const pct = Math.min(100, Math.round((p.cur / p.max) * 100));
    this._barFill.style.width = `${pct}%`;
  }
}
