import { BUILDING_CONFIGS } from '../core/building.js';
import { DECORATION_CONFIGS } from '../core/decoration.js';
import { TIERS } from '../core/game.js';

// All building types in display order — Sam
const ALL_BUILDING_TYPES = ['house', 'shop', 'office', 'apartment', 'powerPlant', 'waterTower', 'lighthouse', 'ferrisWheel', 'hotel', 'tower', 'castle', 'rocketLaunchpad', 'skyscraper', 'megatower'];

// All decoration types — "Ship It" Sam
const ALL_DECORATION_TYPES = ['park', 'fountain', 'road', 'pond'];

// Emoji map for building types
const BUILDING_EMOJIS = {
  house: '\u{1F3E0}',
  shop: '\u{1F6D2}',
  office: '\u{1F3E2}',
  apartment: '\u{1F3E8}',
  hotel: '\u{2B50}',
  tower: '\u{1F3D7}\u{FE0F}',
  skyscraper: '\u{1F3EC}',
  megatower: '\u{1F451}',
  powerPlant: '\u{26A1}',    // — "Buttons" Boris
  waterTower: '\u{1F4A7}',   // — "Buttons" Boris
  lighthouse: '\u{1F3EF}',  // — Mia (Japanese castle closest to lighthouse tower)
  ferrisWheel: '\u{1F3A1}', // — "Ship It" Sam
  castle: '\u{1F3F0}',      // — "Ship It" Sam
  rocketLaunchpad: '\u{1F680}', // — "Ship It" Sam
};

// Emoji map for decoration types — Sam
const DECORATION_EMOJIS = {
  park: '\u{1F333}',
  fountain: '\u{26F2}',
  road: '\u{1F6E4}\u{FE0F}',
  pond: '\u{1F4A7}',
};

// Tooltip descriptions per type — "Ship It" Sam
const TYPE_DESCRIPTIONS = {
  house: 'Cozy home for citizens',
  shop: 'Earns income from shoppers',
  office: 'Business hub for workers',
  apartment: 'Dense housing, more residents',
  hotel: 'Luxury lodging for visitors',
  tower: 'Tall landmark building',
  skyscraper: 'Massive income generator',
  megatower: 'The ultimate structure',
  park: 'Boosts nearby happiness',
  fountain: 'Decorative income bonus',
  road: 'Connect your buildings',
  pond: 'Peaceful water feature',
  powerPlant: 'Powers nearby buildings',
  waterTower: 'Water for nearby buildings',
  lighthouse: 'Rotating beam of light',
  ferrisWheel: 'Colorful spinning wheel',
  castle: 'Majestic fortified castle',
  rocketLaunchpad: 'Launches rockets to space!',
};

export class UIManager {
  constructor(game) {
    this.game = game;
    this.overlay = document.getElementById('ui-overlay');
    this.buttons = {};       // type -> button element
    this.buttonBar = null;
    this._createTooltip();
    this.createUI();
  }

  // Shared tooltip div — repositioned on hover — "Ship It" Sam
  _createTooltip() {
    this.tooltip = document.createElement('div');
    this.tooltip.style.cssText = `
      position: fixed; display: none; z-index: 9999;
      background: rgba(20, 20, 20, 0.95); color: #fff;
      font-family: monospace; font-size: 12px;
      padding: 8px 12px; border-radius: 8px;
      pointer-events: none; white-space: nowrap;
      box-shadow: 0 4px 12px rgba(0,0,0,0.5);
      border: 1px solid rgba(255,255,255,0.15);
    `;
    // Arrow pointing down
    this.tooltipArrow = document.createElement('div');
    this.tooltipArrow.style.cssText = `
      position: absolute; bottom: -6px; left: 50%; transform: translateX(-50%);
      width: 0; height: 0;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-top: 6px solid rgba(20, 20, 20, 0.95);
    `;
    this.tooltip.appendChild(this.tooltipArrow);
    document.body.appendChild(this.tooltip);
  }

  _showTooltip(btn, type, isBuilding) {
    const config = isBuilding ? BUILDING_CONFIGS[type] : DECORATION_CONFIGS[type];
    if (!config) return;

    const isLocked = btn.dataset.locked === 'true';
    const desc = TYPE_DESCRIPTIONS[type] || '';
    let html;
    if (isLocked) {
      const threshold = this.game.getUnlockThreshold(type);
      html = `<strong style="color:#ff8844">\u{1F512} ${config.name}</strong><br><span style="color:#999">Unlock at ${threshold} coins earned</span>`;
    } else {
      html = `<strong>${config.name}</strong> \u2014 $${config.cost}<br><span style="color:#aaa">${desc}</span>`;
    }

    // Set content (keep arrow as last child)
    this.tooltip.innerHTML = html;
    this.tooltip.appendChild(this.tooltipArrow);
    this.tooltip.style.display = 'block';

    // Position above button
    const rect = btn.getBoundingClientRect();
    const ttRect = this.tooltip.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - ttRect.width / 2;
    const top = rect.top - ttRect.height - 8;

    // Clamp to viewport
    if (left < 4) left = 4;
    if (left + ttRect.width > window.innerWidth - 4) left = window.innerWidth - 4 - ttRect.width;

    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }

  _hideTooltip() {
    this.tooltip.style.display = 'none';
  }

  // Create a compact icon button — "Ship It" Sam
  _createCompactButton(type, emoji, cost, color, isBuilding) {
    const btn = document.createElement('button');
    btn.dataset.type = type;
    btn.dataset.isBuilding = isBuilding ? '1' : '0';
    btn.style.cssText = `
      width: 50px; height: 50px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 4px 2px; font-family: monospace;
      background: ${color}22; color: ${color}; border: 2px solid ${color};
      border-radius: 8px; cursor: pointer; transition: all 0.15s;
      line-height: 1.1; gap: 1px;
    `;

    // Emoji span
    const emojiSpan = document.createElement('span');
    emojiSpan.style.cssText = 'font-size: 20px; line-height: 1;';
    emojiSpan.textContent = emoji;
    btn.appendChild(emojiSpan);

    // Cost span
    const costSpan = document.createElement('span');
    costSpan.style.cssText = 'font-size: 11px; line-height: 1; color: inherit;';
    costSpan.textContent = `$${cost}`;
    btn.appendChild(costSpan);

    // Store refs for refresh
    btn._emojiSpan = emojiSpan;
    btn._costSpan = costSpan;

    // Hover: tooltip + brighten
    btn.addEventListener('mouseenter', () => {
      this._showTooltip(btn, type, isBuilding);
      if (btn.dataset.locked !== 'true') {
        btn.style.background = `${color}55`;
      }
    });
    btn.addEventListener('mouseleave', () => {
      this._hideTooltip();
      if (btn.dataset.locked !== 'true') {
        const sel = isBuilding ? this.game.selectedBuildingType : this.game.selectedDecorationType;
        btn.style.background = sel === type ? `${color}44` : `${color}22`;
      }
    });

    return btn;
  }

  createUI() {
    // Coin display
    this.coinDisplay = document.createElement('div');
    this.coinDisplay.style.cssText = `
      position: absolute; top: 20px; left: 20px;
      color: #ffdd44; font-size: 24px; font-family: monospace;
      text-shadow: 2px 2px #000;
      background: rgba(0, 0, 0, 0.5); padding: 8px 14px;
      border-radius: 8px; backdrop-filter: blur(4px);
    `;
    this.overlay.appendChild(this.coinDisplay);

    // Bottom panel container — holds tabs + button rows — "Ship It" Sam
    this.bottomPanel = document.createElement('div');
    this.bottomPanel.style.cssText = `
      position: absolute; bottom: 20px; left: 50%;
      transform: translateX(-50%);
      max-width: 90vw;
      background: rgba(0, 0, 0, 0.6); padding: 8px 12px 10px;
      border-radius: 12px; backdrop-filter: blur(4px);
      border: 1px solid rgba(255, 255, 255, 0.1);
    `;

    // Tab row — toggle between Buildings and Decorations — Sam
    this.tabRow = document.createElement('div');
    this.tabRow.style.cssText = `
      display: flex; gap: 6px; margin-bottom: 6px; justify-content: center;
    `;
    this._createTab('Buildings', 'building');
    this._createTab('Decorations', 'decoration');
    this.bottomPanel.appendChild(this.tabRow);

    // Building buttons row
    this.buttonBar = document.createElement('div');
    this.buttonBar.style.cssText = `
      display: flex; gap: 6px; flex-wrap: wrap; justify-content: center;
      overflow-x: auto;
    `;

    ALL_BUILDING_TYPES.forEach((type) => {
      const config = BUILDING_CONFIGS[type];
      const color = config.colors[0];
      const emoji = BUILDING_EMOJIS[type] || '';
      const cost = config.cost;

      const btn = this._createCompactButton(type, emoji, cost, color, true);

      btn.addEventListener('click', () => {
        if (btn.dataset.locked === 'true') return;
        this.game.selectedBuildingType = type;
        this.game.selectedDecorationType = null;
        this.game.placementMode = 'building';
        this._refreshButtonStates();
      });

      this.buttons[type] = btn;
      this.buttonBar.appendChild(btn);
    });

    this.bottomPanel.appendChild(this.buttonBar);

    // Decoration buttons row — Sam
    this.decoBar = document.createElement('div');
    this.decoBar.style.cssText = `
      display: none; gap: 6px; flex-wrap: wrap; justify-content: center;
      overflow-x: auto;
    `;
    this.decoButtons = {};

    ALL_DECORATION_TYPES.forEach((type) => {
      const config = DECORATION_CONFIGS[type];
      const color = config.colors[0];
      const emoji = DECORATION_EMOJIS[type] || '';

      const btn = this._createCompactButton(type, emoji, config.cost, color, false);

      btn.addEventListener('click', () => {
        this.game.selectedDecorationType = type;
        this.game.selectedBuildingType = null;
        this.game.placementMode = 'decoration';
        this._refreshButtonStates();
      });

      this.decoButtons[type] = btn;
      this.decoBar.appendChild(btn);
    });

    this.bottomPanel.appendChild(this.decoBar);
    this.overlay.appendChild(this.bottomPanel);

    // Time-of-day indicator — top center, clean and simple — Sam
    this.timeDisplay = document.createElement('div');
    this.timeDisplay.style.cssText = `
      position: absolute; top: 20px; left: 50%;
      transform: translateX(-50%);
      color: #eee; font-size: 18px; font-family: monospace;
      text-shadow: 2px 2px 4px #000;
      pointer-events: none;
      background: rgba(0, 0, 0, 0.5); padding: 6px 14px;
      border-radius: 8px; backdrop-filter: blur(4px);
    `;
    this.overlay.appendChild(this.timeDisplay);

    // Population display — under coins — "Juice" Jenny
    this.popDisplay = document.createElement('div');
    this.popDisplay.style.cssText = `
      position: absolute; top: 62px; left: 20px;
      color: #88ddff; font-size: 14px; font-family: monospace;
      text-shadow: 1px 1px #000;
      background: rgba(0, 0, 0, 0.5); padding: 5px 10px;
      border-radius: 8px; backdrop-filter: blur(4px);
    `;
    this.overlay.appendChild(this.popDisplay);
    this._displayedPop = 0; // for animated counter — Jenny

    // Happiness display — smiley face meter — "Juice" Jenny
    this.happinessDisplay = document.createElement('div');
    this.happinessDisplay.style.cssText = `
      position: absolute; top: 96px; left: 20px;
      color: #ffcc44; font-size: 14px; font-family: monospace;
      text-shadow: 1px 1px #000;
      background: rgba(0, 0, 0, 0.5); padding: 5px 10px;
      border-radius: 8px; backdrop-filter: blur(4px);
    `;
    this.overlay.appendChild(this.happinessDisplay);

    // Tier display — under happiness — Sam
    this.tierDisplay = document.createElement('div');
    this.tierDisplay.style.cssText = `
      position: absolute; top: 130px; left: 20px;
      color: #aaa; font-size: 14px; font-family: monospace;
      text-shadow: 1px 1px #000;
      background: rgba(0, 0, 0, 0.5); padding: 5px 10px;
      border-radius: 8px; backdrop-filter: blur(4px);
    `;
    this.overlay.appendChild(this.tierDisplay);

    // Audio control panel — "Beats" Benny
    this._createAudioControls();

    // Instructions
    const instructions = document.createElement('div');
    instructions.style.cssText = `
      position: absolute; top: 20px; right: 20px;
      color: #ccc; font-size: 14px; font-family: monospace;
      text-align: right; line-height: 1.6;
      background: rgba(0, 0, 0, 0.5); padding: 8px 14px;
      border-radius: 8px; backdrop-filter: blur(4px);
    `;
    instructions.innerHTML = 'Select a building below<br>Click grid to place<br>Click building to upgrade!';
    this.overlay.appendChild(instructions);

    // Photo mode button — Mia
    this._createPhotoButton();

    // Wire up tier unlock callback
    this.game.ui = this; // ensure reference
    this.onTierUnlock = (newTier) => {
      // Flash newly unlocked buttons
      const tierDef = TIERS.find(t => t.tier === newTier);
      if (!tierDef) return;
      tierDef.types.forEach((type) => {
        const btn = this.buttons[type];
        if (btn) {
          btn.style.transition = 'none';
          btn.style.boxShadow = '0 0 20px #fff, 0 0 40px #ffdd44';
          btn.style.transform = 'scale(1.15)';
          setTimeout(() => {
            btn.style.transition = 'all 0.6s';
            btn.style.boxShadow = 'none';
            btn.style.transform = 'scale(1)';
          }, 800);
        }
      });
    };

    // Default selection: first unlocked building — "Ship It" Sam
    // Always have something selected — no deselect state
    this.game.selectedBuildingType = 'house';
    this.game.placementMode = 'building';

    // Initial state
    this._refreshButtonStates();
  }

  // Create a tab button — "Ship It" Sam
  _createTab(label, mode) {
    const tab = document.createElement('button');
    tab.textContent = label;
    tab.dataset.mode = mode;
    tab.style.cssText = `
      padding: 5px 14px; font-size: 13px; font-family: monospace;
      border-radius: 6px; cursor: pointer; transition: all 0.2s;
      border: 1px solid #555; color: #aaa; background: rgba(40,40,40,0.8);
    `;
    tab.addEventListener('click', () => {
      this.game.placementMode = mode;
      if (mode === 'building') {
        this.buttonBar.style.display = 'flex';
        this.decoBar.style.display = 'none';
        this.game.selectedDecorationType = null;
        // Always have something selected
        if (!this.game.selectedBuildingType) {
          const unlocked = this.game.getUnlockedBuildings();
          if (unlocked.length) this.game.selectedBuildingType = unlocked[0];
        }
      } else {
        this.buttonBar.style.display = 'none';
        this.decoBar.style.display = 'flex';
        this.game.selectedBuildingType = null;
        // Always have something selected
        if (!this.game.selectedDecorationType) {
          this.game.selectedDecorationType = ALL_DECORATION_TYPES[0];
        }
      }
      this._refreshTabStyles();
      this._refreshButtonStates();
    });
    if (!this.tabs) this.tabs = {};
    this.tabs[mode] = tab;
    this.tabRow.appendChild(tab);
  }

  _refreshTabStyles() {
    for (const [mode, tab] of Object.entries(this.tabs)) {
      const active = this.game.placementMode === mode;
      tab.style.background = active ? 'rgba(255,255,255,0.15)' : 'rgba(40,40,40,0.8)';
      tab.style.color = active ? '#fff' : '#aaa';
      tab.style.borderColor = active ? '#888' : '#555';
    }
  }

  // ─── Audio toggle controls — "Beats" Benny ─────────────────────
  _createAudioControls() {
    const panel = document.createElement('div');
    panel.style.cssText = `
      position: absolute; top: 164px; left: 20px;
      display: flex; flex-direction: column; gap: 4px;
    `;

    const btnStyle = `
      padding: 4px 10px; font-size: 12px; font-family: monospace;
      background: rgba(0, 0, 0, 0.5); color: #aaa;
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 8px; cursor: pointer; backdrop-filter: blur(4px);
      transition: all 0.15s; text-align: left; white-space: nowrap;
    `;

    // Music toggle
    this.musicBtn = document.createElement('button');
    this.musicBtn.style.cssText = btnStyle;
    this.musicBtn.textContent = '\u{1F3B5} Music: ON';
    this.musicBtn.addEventListener('mouseenter', () => {
      this.musicBtn.style.background = 'rgba(255,255,255,0.12)';
    });
    this.musicBtn.addEventListener('mouseleave', () => {
      this.musicBtn.style.background = 'rgba(0,0,0,0.5)';
    });
    this.musicBtn.addEventListener('click', () => {
      const audio = this.game.audio;
      if (!audio) return;
      const enabled = audio.toggleMusic();
      this.musicBtn.textContent = enabled ? '\u{1F3B5} Music: ON' : '\u{1F3B5} Music: OFF';
      this.musicBtn.style.color = enabled ? '#aaa' : '#555';
    });
    panel.appendChild(this.musicBtn);

    // SFX toggle
    this.sfxBtn = document.createElement('button');
    this.sfxBtn.style.cssText = btnStyle;
    this.sfxBtn.textContent = '\u{1F50A} SFX: ON';
    this.sfxBtn.addEventListener('mouseenter', () => {
      this.sfxBtn.style.background = 'rgba(255,255,255,0.12)';
    });
    this.sfxBtn.addEventListener('mouseleave', () => {
      this.sfxBtn.style.background = 'rgba(0,0,0,0.5)';
    });
    this.sfxBtn.addEventListener('click', () => {
      const audio = this.game.audio;
      if (!audio) return;
      const enabled = audio.toggleSFX();
      this.sfxBtn.textContent = enabled ? '\u{1F50A} SFX: ON' : '\u{1F50A} SFX: OFF';
      this.sfxBtn.style.color = enabled ? '#aaa' : '#555';
    });
    panel.appendChild(this.sfxBtn);

    this.overlay.appendChild(panel);
  }

  _refreshButtonStates() {
    const unlocked = this.game.getUnlockedBuildings();

    ALL_BUILDING_TYPES.forEach((type) => {
      const btn = this.buttons[type];
      const config = BUILDING_CONFIGS[type];
      const color = config.colors[0];
      const emoji = BUILDING_EMOJIS[type] || '';
      const isUnlocked = unlocked.includes(type);
      const isSelected = this.game.selectedBuildingType === type;

      if (isUnlocked) {
        delete btn.dataset.locked;
        btn._emojiSpan.textContent = emoji;
        btn._costSpan.textContent = `$${config.cost}`;
        btn.style.color = color;
        btn.style.borderColor = isSelected ? '#fff' : color;
        btn.style.background = isSelected ? `${color}44` : `${color}22`;
        btn.style.borderWidth = isSelected ? '3px' : '2px';
        btn.style.transform = isSelected ? 'scale(1.08)' : 'scale(1)';
        btn.style.boxShadow = isSelected ? `0 0 10px ${color}88` : 'none';
        btn.style.opacity = '1';
        btn.style.cursor = 'pointer';
      } else {
        btn.dataset.locked = 'true';
        btn._emojiSpan.textContent = '\u{1F512}';
        btn._costSpan.textContent = '\u{1F512}';
        btn.style.color = '#666';
        btn.style.borderColor = '#444';
        btn.style.background = 'rgba(30,30,30,0.6)';
        btn.style.borderWidth = '2px';
        btn.style.transform = 'scale(1)';
        btn.style.boxShadow = 'none';
        btn.style.opacity = '0.5';
        btn.style.cursor = 'not-allowed';
      }
    });

    // Decoration button states — Sam
    ALL_DECORATION_TYPES.forEach((type) => {
      const btn = this.decoButtons[type];
      const config = DECORATION_CONFIGS[type];
      const color = config.colors[0];
      const isSelected = this.game.selectedDecorationType === type;
      btn.style.background = isSelected ? `${color}44` : `${color}22`;
      btn.style.borderColor = isSelected ? '#fff' : color;
      btn.style.borderWidth = isSelected ? '3px' : '2px';
      btn.style.transform = isSelected ? 'scale(1.08)' : 'scale(1)';
      btn.style.boxShadow = isSelected ? `0 0 10px ${color}88` : 'none';
    });

    // Refresh tab styles
    this._refreshTabStyles();
  }

  update(dt) {
    // Update coin display with income rate
    const incomeRate = this.game.grid.calculateIncome();
    const interval = this.game.grid.incomeInterval;
    const rateText = incomeRate > 0 ? `  +$${incomeRate}/${interval}s` : '';
    this.coinDisplay.textContent = `\u{1F4B0} ${this.game.coins}${rateText}`;

    // Update time-of-day display — Sam
    const cycle = this.game.dayNightCycle;
    if (cycle && this.timeDisplay) {
      this.timeDisplay.textContent = `${cycle.getIcon()} ${cycle.getPeriodLabel()}`;
    }

    // Update population display — "Juice" Jenny
    if (this.game.population && this.popDisplay) {
      const pop = this.game.population.totalPopulation;
      // Animate the counter toward the real value
      if (this._displayedPop < pop) {
        this._displayedPop = Math.min(pop, this._displayedPop + Math.max(1, Math.floor((pop - this._displayedPop) * 0.15)));
      } else if (this._displayedPop > pop) {
        this._displayedPop = pop;
      }
      const zoneMultiplier = this.game.grid.calculateZoneBalance();
      const thriving = this.game.population.satisfactionRatio >= 0.8;
      let popText = `\u{1F465} ${this._displayedPop}`;
      if (thriving) popText += ' \u{2728}'; // sparkle for thriving!
      let zoneText = `Zone Balance: ${zoneMultiplier.toFixed(1)}x`;
      if (thriving) zoneText += ' | Thriving City +10%';
      this.popDisplay.textContent = `${popText}  |  ${zoneText}`;
    }

    // Update happiness display — "Juice" Jenny
    if (this.game.happiness && this.happinessDisplay) {
      const hs = this.game.happiness;
      const smiley = hs.getSmiley();
      const label = hs.getLabel();
      const mult = hs.multiplier.toFixed(1);
      this.happinessDisplay.textContent = `${smiley} ${Math.floor(hs.happiness)}% ${label} (${mult}x)`;
      // Color the display based on happiness level
      if (hs.happiness >= 96) {
        this.happinessDisplay.style.color = '#ffdd00';
      } else if (hs.happiness >= 81) {
        this.happinessDisplay.style.color = '#88ff44';
      } else if (hs.happiness >= 66) {
        this.happinessDisplay.style.color = '#bbdd44';
      } else {
        this.happinessDisplay.style.color = '#aabb88';
      }
    }

    // Update tier display and button states — Sam
    const nextTier = TIERS.find(t => t.tier === this.game.currentTier + 1);
    if (nextTier) {
      this.tierDisplay.textContent = `Tier ${this.game.currentTier} | Next: ${nextTier.threshold} coins (${this.game.totalCoinsEarned}/${nextTier.threshold})`;
    } else {
      this.tierDisplay.textContent = `Tier ${this.game.currentTier} | MAX`;
    }

    // Refresh lock states each frame (cheap check)
    this._refreshButtonStates();
  }

  render(ctx) {
    // Canvas-rendered UI elements can go here

    // Photo mode flash overlay — Mia
    if (this._flashAlpha > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${this._flashAlpha})`;
      ctx.fillRect(0, 0, this.game.canvas.width, this.game.canvas.height);
      ctx.restore();
      this._flashAlpha -= 0.04;
      if (this._flashAlpha < 0) this._flashAlpha = 0;
    }
  }

  // ─── Photo mode — Mia ────────────────────────────────────────

  _createPhotoButton() {
    this._flashAlpha = 0;
    this._photoMode = false;

    const btn = document.createElement('button');
    btn.title = 'Take a photo of your city!';
    btn.textContent = '\u{1F4F7} Photo';
    btn.style.cssText = `
      position: absolute; bottom: 100px; right: 20px;
      padding: 8px 16px; font-family: monospace;
      font-size: 14px; font-weight: bold;
      color: #eee; background: rgba(0, 0, 0, 0.5);
      border: 2px solid #88aacc; border-radius: 8px;
      cursor: pointer; backdrop-filter: blur(4px);
      transition: all 0.15s;
    `;
    btn.addEventListener('mouseenter', () => {
      btn.style.background = 'rgba(255,255,255,0.15)';
      btn.style.borderColor = '#ffdd44';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.background = 'rgba(0,0,0,0.5)';
      btn.style.borderColor = '#88aacc';
    });
    btn.addEventListener('click', () => this._takePhoto());

    this._photoBtn = btn;
    this.overlay.appendChild(btn);
  }

  _takePhoto() {
    if (this._photoMode) return;
    this._photoMode = true;

    // Hide all UI elements
    const uiChildren = Array.from(this.overlay.children);
    uiChildren.forEach(el => { el.style.display = 'none'; });

    // Let one frame render without UI, then capture
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const canvas = this.game.canvas;

        // Draw watermark on a temp canvas
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tctx = tempCanvas.getContext('2d');
        tctx.drawImage(canvas, 0, 0);

        // Watermark text
        const watermarkSize = Math.max(14, Math.floor(canvas.width / 60));
        tctx.font = `bold ${watermarkSize}px monospace`;
        tctx.textAlign = 'right';
        tctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        tctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        tctx.shadowBlur = 4;
        const margin = 16;
        tctx.fillText('Skyline Simulator', canvas.width - margin, canvas.height - margin);

        // Download as PNG
        const link = document.createElement('a');
        link.download = 'skyline-city.png';
        link.href = tempCanvas.toDataURL('image/png');
        link.click();

        // Flash effect
        this._flashAlpha = 0.8;

        // Play shutter sound — "Beats" Benny
        if (this.game.audio) {
          this.game.audio.play('shutter');
        }

        // Restore UI
        uiChildren.forEach(el => { el.style.display = ''; });
        this._photoMode = false;
      });
    });
  }
}
