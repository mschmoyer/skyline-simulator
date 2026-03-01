/**
 * AchievementSystem — persistent achievements with categories,
 * pop-up banners, bonus coin rewards, and a gallery UI. — Mia
 */

const STORAGE_KEY = 'skyline_achievements';

// Bonus coin reward per achievement
const ACHIEVEMENT_REWARD = 25;

// Banner display duration (seconds)
const BANNER_SLIDE_IN = 0.5;
const BANNER_DISPLAY = 3;
const BANNER_FADE_OUT = 0.8;

// Category colors for gallery display
const CATEGORY_COLORS = {
  builder: '#44bb66',
  height: '#6688ee',
  coin: '#ffcc33',
  discovery: '#cc66ff',
};

const CATEGORY_LABELS = {
  builder: 'Builder',
  height: 'Height',
  coin: 'Coin Master',
  discovery: 'Discovery',
};

// All achievements
const ACHIEVEMENTS = [
  // Builder category
  { id: 'first_building', name: 'First Steps', desc: 'Place your first building', category: 'builder',
    check: (g) => g.grid.buildings.length >= 1 },
  { id: 'five_buildings', name: 'Small Town', desc: 'Place 5 buildings', category: 'builder',
    check: (g) => g.grid.buildings.length >= 5 },
  { id: 'twenty_buildings', name: 'Growing City', desc: 'Place 20 buildings', category: 'builder',
    check: (g) => g.grid.buildings.length >= 20 },
  { id: 'fifty_buildings', name: 'Metropolis Maker', desc: 'Place 50 buildings', category: 'builder',
    check: (g) => g.grid.buildings.length >= 50 },
  { id: 'all_types', name: 'Diverse City', desc: 'Place every building type', category: 'builder',
    check: (g) => {
      const types = new Set(g.grid.buildings.map(b => b.type));
      return types.size >= 8;
    }},

  // Height category
  { id: 'level_3', name: 'Going Up!', desc: 'Upgrade a building to level 3', category: 'height',
    check: (g) => g.grid.buildings.some(b => b.level >= 3) },
  { id: 'level_5', name: 'High Rise', desc: 'Upgrade a building to level 5', category: 'height',
    check: (g) => g.grid.buildings.some(b => b.level >= 5) },
  { id: 'level_10', name: 'Touching Clouds', desc: 'Upgrade a building to level 10', category: 'height',
    check: (g) => g.grid.buildings.some(b => b.level >= 10) },
  { id: 'level_15', name: 'Sky Piercer', desc: 'Upgrade a building to level 15', category: 'height',
    check: (g) => g.grid.buildings.some(b => b.level >= 15) },

  // Coin category
  { id: 'earn_100', name: 'Pocket Change', desc: 'Earn 100 total coins', category: 'coin',
    check: (g) => g.totalCoinsEarned >= 100 },
  { id: 'earn_500', name: 'Savings Account', desc: 'Earn 500 total coins', category: 'coin',
    check: (g) => g.totalCoinsEarned >= 500 },
  { id: 'earn_2000', name: 'Money Bags', desc: 'Earn 2,000 total coins', category: 'coin',
    check: (g) => g.totalCoinsEarned >= 2000 },
  { id: 'earn_10000', name: 'City Tycoon', desc: 'Earn 10,000 total coins', category: 'coin',
    check: (g) => g.totalCoinsEarned >= 10000 },

  // Discovery category
  { id: 'night_builder', name: 'Night Owl', desc: 'Place a building at night', category: 'discovery',
    check: (g) => {
      const t = g.dayNightCycle.getTimeOfDay();
      return (t < 0.2 || t > 0.8) && g.grid.buildings.length >= 1 && g.milestones._builtDuringNight;
    }},
  { id: 'park_lover', name: 'Nature Lover', desc: 'Place 3 parks', category: 'discovery',
    check: (g) => g.grid.decorations.filter(d => d.type === 'park').length >= 3 },
  { id: 'tier_max', name: 'Top Tier', desc: 'Reach the maximum tier', category: 'discovery',
    check: (g) => g.currentTier >= 4 },
  { id: 'happy_city', name: 'Happy Citizens', desc: 'Reach 80% happiness', category: 'discovery',
    check: (g) => g.happiness && g.happiness.happiness >= 80 },
];

export class AchievementSystem {
  constructor(game) {
    this.game = game;
    this.unlocked = new Set();
    this._loadState();

    // Banner state for pop-up notifications
    this.banner = {
      active: false,
      achievement: null,
      timer: 0,
      phase: 'idle',
      slideY: 0,
      alpha: 1,
    };
  }

  _loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach(id => this.unlocked.add(id));
        }
      }
    } catch (_e) {
      // Corrupt state — start fresh
    }
  }

  _saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.unlocked]));
    } catch (_e) {
      // Storage full
    }
  }

  update(dt) {
    // Check all achievements
    for (const ach of ACHIEVEMENTS) {
      if (this.unlocked.has(ach.id)) continue;
      try {
        if (ach.check(this.game)) {
          this._unlock(ach);
        }
      } catch (_e) {
        // Guard against missing systems
      }
    }

    // Update banner animation
    this._updateBanner(dt);
  }

  _unlock(achievement) {
    this.unlocked.add(achievement.id);
    this._saveState();

    // Bonus coins
    this.game.coins += ACHIEVEMENT_REWARD;
    this.game.totalCoinsEarned += ACHIEVEMENT_REWARD;

    // Show banner
    this.banner.active = true;
    this.banner.achievement = achievement;
    this.banner.timer = 0;
    this.banner.phase = 'slide-in';
    this.banner.slideY = -70;
    this.banner.alpha = 1;

    // Sound
    if (this.game.audio) {
      this.game.audio.play('milestone');
    }

    // Particle
    if (this.game.particles) {
      this.game.particles.spawn(
        this.game.canvas.width / 2,
        60,
        `+$${ACHIEVEMENT_REWARD}`
      );
    }
  }

  _updateBanner(dt) {
    if (!this.banner.active) return;
    this.banner.timer += dt;

    switch (this.banner.phase) {
      case 'slide-in': {
        const p = Math.min(1, this.banner.timer / BANNER_SLIDE_IN);
        const ease = 1 - Math.pow(1 - p, 3);
        this.banner.slideY = -70 + 80 * ease;
        if (this.banner.timer >= BANNER_SLIDE_IN) {
          this.banner.phase = 'display';
          this.banner.timer = 0;
          this.banner.slideY = 10;
        }
        break;
      }
      case 'display':
        if (this.banner.timer >= BANNER_DISPLAY) {
          this.banner.phase = 'fade-out';
          this.banner.timer = 0;
        }
        break;
      case 'fade-out': {
        const p = Math.min(1, this.banner.timer / BANNER_FADE_OUT);
        this.banner.alpha = 1 - p;
        this.banner.slideY = 10 - p * 30;
        if (this.banner.timer >= BANNER_FADE_OUT) {
          this.banner.active = false;
          this.banner.phase = 'idle';
        }
        break;
      }
    }
  }

  render(ctx) {
    if (!this.banner.active || !this.banner.achievement) return;

    const ach = this.banner.achievement;
    const catColor = CATEGORY_COLORS[ach.category] || '#888';
    const cx = ctx.canvas.width / 2;
    const y = this.banner.slideY;
    const panelW = Math.min(360, ctx.canvas.width * 0.7);
    const panelH = 56;

    ctx.save();
    ctx.globalAlpha = this.banner.alpha;

    // Panel background
    ctx.fillStyle = 'rgba(10, 10, 30, 0.9)';
    ctx.fillRect(cx - panelW / 2, y, panelW, panelH);

    // Category color accent bar on left
    ctx.fillStyle = catColor;
    ctx.fillRect(cx - panelW / 2, y, 4, panelH);

    // Border
    ctx.strokeStyle = catColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - panelW / 2, y, panelW, panelH);

    // Trophy icon area
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffcc33';
    ctx.fillText('\u{2605}', cx - panelW / 2 + 14, y + panelH / 2);

    // Achievement name
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#fff';
    ctx.fillText(ach.name, cx - panelW / 2 + 38, y + 18);

    // Description
    ctx.font = '12px monospace';
    ctx.fillStyle = '#aaa';
    ctx.fillText(ach.desc, cx - panelW / 2 + 38, y + 38);

    // Reward text
    ctx.textAlign = 'right';
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = '#ffcc33';
    ctx.fillText(`+$${ACHIEVEMENT_REWARD}`, cx + panelW / 2 - 10, y + panelH / 2);

    ctx.restore();
  }

  // ── Gallery data for UI ──────────────────────────────────────

  getGalleryData() {
    const categories = {};
    for (const cat of Object.keys(CATEGORY_LABELS)) {
      categories[cat] = {
        label: CATEGORY_LABELS[cat],
        color: CATEGORY_COLORS[cat],
        achievements: [],
      };
    }

    for (const ach of ACHIEVEMENTS) {
      const unlocked = this.unlocked.has(ach.id);
      categories[ach.category].achievements.push({
        id: ach.id,
        name: unlocked ? ach.name : '???',
        desc: unlocked ? ach.desc : 'Keep playing to discover!',
        unlocked,
      });
    }

    return {
      categories,
      totalUnlocked: this.unlocked.size,
      totalCount: ACHIEVEMENTS.length,
    };
  }
}
