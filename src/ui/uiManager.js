import { BUILDING_CONFIGS, ZONE_COLORS } from '../core/building.js';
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
      const upkeepNote = isBuilding && config.upkeep > 0 ? `<br><span style="color:#ff8844">Upkeep: $${config.upkeep}/tick</span>` : '';
      html = `<strong>${config.name}</strong> \u2014 $${config.cost}${upkeepNote}<br><span style="color:#aaa">${desc}</span>`;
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
      width: 70px; height: 70px; flex-shrink: 0;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 4px 2px; font-family: monospace;
      background: ${color}22; color: ${color}; border: 2px solid ${color};
      border-radius: 12px; cursor: pointer; transition: all 0.15s;
      line-height: 1.1; gap: 2px;
    `;

    const emojiSpan = document.createElement('span');
    emojiSpan.style.cssText = 'font-size: 28px; line-height: 1;';
    emojiSpan.textContent = emoji;
    btn.appendChild(emojiSpan);

    const costSpan = document.createElement('span');
    costSpan.style.cssText = 'font-size: 14px; line-height: 1; color: inherit; font-weight: bold;';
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
    // Status bar (top-left) — unified coin, pop, happiness, tier
    this.statusBar = document.createElement('div');
    this.statusBar.style.cssText = `
      position: absolute; top: 16px; left: 16px;
      display: flex; flex-direction: column; gap: 4px;
      background: rgba(0, 0, 0, 0.55); padding: 10px 14px;
      border-radius: 10px; backdrop-filter: blur(4px);
      border: 1px solid rgba(255, 255, 255, 0.08);
    `;

    this.coinDisplay = document.createElement('div');
    this.coinDisplay.style.cssText = `
      color: #ffdd44; font-size: 28px; font-family: monospace;
      text-shadow: 2px 2px #000; font-weight: bold;
    `;
    this.statusBar.appendChild(this.coinDisplay);

    // Compact stats row: pop + happiness + tier icons — click to open stats dashboard — "Ship It" Sam
    this._statsRow = document.createElement('div');
    this._statsRow.style.cssText = `
      display: flex; gap: 10px; margin-top: 4px;
      cursor: pointer; font-family: monospace; font-size: 15px;
    `;
    this._statsRow.title = 'City Stats (S)';
    this._statsRow.addEventListener('click', () => {
      if (this.game.statsDashboard) this.game.statsDashboard.toggle();
    });
    this._popIcon = document.createElement('span');
    this._popIcon.style.cssText = 'color: #88ddff; text-shadow: 1px 1px #000;';
    this._happyIcon = document.createElement('span');
    this._happyIcon.style.cssText = 'color: #ffcc44; text-shadow: 1px 1px #000;';
    this._tierIcon = document.createElement('span');
    this._tierIcon.style.cssText = 'color: #aaa; text-shadow: 1px 1px #000;';
    this._statsRow.appendChild(this._popIcon);
    this._statsRow.appendChild(this._happyIcon);
    this._statsRow.appendChild(this._tierIcon);
    this.statusBar.appendChild(this._statsRow);

    this._displayedPop = 0;

    // Bottom toolbar — tools on left, palette on right
    this.bottomPanel = document.createElement('div');
    this.bottomPanel.style.cssText = `
      position: absolute; bottom: 16px; left: 50%;
      transform: translateX(-50%);
      max-width: 94vw;
      background: rgba(0, 0, 0, 0.6); padding: 10px 14px 12px;
      border-radius: 14px; backdrop-filter: blur(4px);
      border: 1px solid rgba(255, 255, 255, 0.1);
      display: flex; flex-direction: row; align-items: stretch; gap: 10px;
    `;

    // Left side: tool mode buttons (vertical stack)
    this._createToolSelector();

    // Single scrollable palette bar — buildings + decorations merged — "Buttons" Boris
    this.buttonBar = document.createElement('div');
    this.buttonBar.style.cssText = `
      display: flex; gap: 8px; overflow-x: auto; overflow-y: hidden;
      padding: 4px 2px; scroll-behavior: smooth;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.2) transparent;
    `;

    // Create building buttons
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
        if (this.game.tutorial) this.game.tutorial.notifyAction('selectBuilding');
        this._refreshButtonStates();
      });

      this.buttons[type] = btn;
      this.buttonBar.appendChild(btn);
    });

    // Create decoration buttons (merged into same bar)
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
      this.buttonBar.appendChild(btn);
    });

    this.bottomPanel.appendChild(this.buttonBar);
    this.overlay.appendChild(this.bottomPanel);

    this.overlay.appendChild(this.statusBar);

    // Context-sensitive hint display (top-right) — "Ship It" Sam
    this._hintDisplay = document.createElement('div');
    this._hintDisplay.style.cssText = `
      position: absolute; top: 20px; right: 20px;
      color: #ccc; font-size: 14px; font-family: monospace;
      text-align: right;
      background: rgba(0, 0, 0, 0.5); padding: 8px 14px;
      border-radius: 8px; backdrop-filter: blur(4px);
      transition: opacity 0.5s;
      pointer-events: none;
    `;
    this.overlay.appendChild(this._hintDisplay);
    this._hintTimer = 0;
    this._hintIndex = 0;

    // Photo mode button — Mia
    this._createPhotoButton();

    // City Stats button — "Ship It" Sam
    this._createStatsButton();

    // Inspect popup element
    this._createInspectPopup();

    // Wire up tier unlock callback
    this.game.ui = this;

    // Tool change callback — show/hide palette, keep tool selector visible
    this.onToolChange = (tool) => {
      this._refreshToolButtons();
      this._refreshPaletteVisibility();
      if (tool !== 'inspect' && this._inspectPopup) {
        this._inspectPopup.style.display = 'none';
      }
    };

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

  // Audio controls moved to pause menu Settings — "Ship It" Sam

  // Refresh button states — hide locked, highlight selected — "Buttons" Boris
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
        btn.style.display = 'flex';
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
        btn.style.display = 'none';
      }
    });

    // Decoration button states — always visible (decorations are never locked)
    ALL_DECORATION_TYPES.forEach((type) => {
      const btn = this.decoButtons[type];
      const config = DECORATION_CONFIGS[type];
      const color = config.colors[0];
      const isSelected = this.game.selectedDecorationType === type;
      btn.style.display = 'flex';
      btn.style.background = isSelected ? `${color}44` : `${color}22`;
      btn.style.borderColor = isSelected ? '#fff' : color;
      btn.style.borderWidth = isSelected ? '3px' : '2px';
      btn.style.transform = isSelected ? 'scale(1.08)' : 'scale(1)';
      btn.style.boxShadow = isSelected ? `0 0 10px ${color}88` : 'none';
    });

    this._refreshPaletteVisibility();
  }

  update(dt) {
    // Update coin display with income rate and upkeep — "Ship It" Sam / "Pixel" Pete
    const incomeRate = this.game.grid.calculateIncome();
    const interval = this.game.grid.incomeInterval;
    const upkeep = this.game.grid._lastUpkeep || 0;
    let rateText = '';
    if (incomeRate > 0 && upkeep > 0) {
      rateText = `  +$${incomeRate}/${interval}s (-$${upkeep})`;
    } else if (incomeRate > 0) {
      rateText = `  +$${incomeRate}/${interval}s`;
    }
    this.coinDisplay.textContent = `\u{1F4B0} ${this.game.coins}${rateText}`;

    // Compact stats row: pop, happiness, tier icons — "Ship It" Sam
    if (this.game.population && this._popIcon) {
      const pop = this.game.population.totalPopulation;
      if (this._displayedPop < pop) {
        this._displayedPop = Math.min(pop, this._displayedPop + Math.max(1, Math.floor((pop - this._displayedPop) * 0.15)));
      } else if (this._displayedPop > pop) {
        this._displayedPop = pop;
      }
      this._popIcon.textContent = `\u{1F465} ${this._displayedPop}`;
    }
    if (this.game.happiness && this._happyIcon) {
      const hs = this.game.happiness;
      this._happyIcon.textContent = `${hs.getSmiley()} ${Math.floor(hs.happiness)}%`;
    }
    if (this._tierIcon) {
      this._tierIcon.textContent = `\u{1F3C6} T${this.game.currentTier}`;
    }

    // Context-sensitive hints — "Ship It" Sam
    this._updateHints(dt);

    // Refresh lock states each frame (cheap check)
    this._refreshButtonStates();
  }

  _updateHints(dt) {
    this._hintTimer += dt;
    if (this._hintTimer < 5) return;
    this._hintTimer = 0;

    const hints = this._getContextHints();
    if (hints.length === 0) {
      this._hintDisplay.style.opacity = '0';
      return;
    }

    this._hintIndex = (this._hintIndex + 1) % hints.length;
    this._hintDisplay.textContent = hints[this._hintIndex];
    this._hintDisplay.style.opacity = '1';
  }

  _getContextHints() {
    const grid = this.game.grid;
    const hints = [];

    if (grid.buildings.length === 0) {
      hints.push('Tap the grid to build!');
      return hints;
    }

    if (grid.buildings.length < 3) {
      hints.push('Tap a building to upgrade!');
    }

    // Check for type variety
    const typeCounts = {};
    for (const b of grid.buildings) {
      typeCounts[b.type] = (typeCounts[b.type] || 0) + 1;
    }
    const maxSame = Math.max(...Object.values(typeCounts));
    if (maxSame >= 3 && Object.keys(typeCounts).length < 3) {
      hints.push('Try a different building type!');
    }

    if (!grid.buildings.some(b => b.type === 'powerPlant' || b.type === 'waterTower')) {
      hints.push('Utilities power up nearby buildings!');
    }

    if (grid.decorations.length === 0 && grid.buildings.length >= 3) {
      hints.push('Parks boost happiness!');
    }

    if (hints.length === 0) {
      hints.push('Press S for city stats');
    }

    return hints;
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

  // ─── City Stats button — "Ship It" Sam ──────────────────────

  _createStatsButton() {
    const btn = document.createElement('button');
    btn.title = 'City Stats (S)';
    btn.textContent = '\u{1F4CA} Stats';
    btn.style.cssText = `
      position: absolute; bottom: 140px; right: 20px;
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
    btn.addEventListener('click', () => {
      if (this.game.statsDashboard) {
        this.game.statsDashboard.toggle();
      }
    });
    this.overlay.appendChild(btn);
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

  // ─── Tool mode selector (left side of bottom toolbar) ──────────

  _createToolSelector() {
    const TOOLS = [
      { id: 'build',    label: 'Build',   icon: '\u{1F3D7}\u{FE0F}', key: '1', color: '#44cc88' },
      { id: 'bulldoze', label: 'Remove',  icon: '\u{1F6A7}',         key: '2', color: '#ff5544' },
      { id: 'inspect',  label: 'Inspect', icon: '\u{1F50D}',         key: '3', color: '#55aaff' },
    ];

    // Left section with tool column + vertical divider
    this._toolSection = document.createElement('div');
    this._toolSection.style.cssText = `
      display: flex; flex-direction: row; align-items: stretch; gap: 10px;
    `;

    this._toolCol = document.createElement('div');
    this._toolCol.style.cssText = `
      display: flex; flex-direction: column; gap: 6px; justify-content: center;
    `;

    this._toolButtons = {};
    this._toolColors = {};

    for (const tool of TOOLS) {
      this._toolColors[tool.id] = tool.color;

      const btn = document.createElement('button');
      btn.dataset.tool = tool.id;
      btn.title = `${tool.label} (${tool.key})`;
      btn.style.cssText = `
        width: 70px; height: 70px;
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 2px; font-family: monospace;
        background: ${tool.color}22; color: ${tool.color};
        border: 2px solid ${tool.color}; border-radius: 12px;
        cursor: pointer; transition: all 0.15s;
      `;

      const iconSpan = document.createElement('span');
      iconSpan.style.cssText = 'font-size: 28px; line-height: 1;';
      iconSpan.textContent = tool.icon;
      btn.appendChild(iconSpan);

      const labelSpan = document.createElement('span');
      labelSpan.textContent = tool.label;
      labelSpan.style.cssText = 'font-size: 11px; font-weight: bold; line-height: 1;';
      btn.appendChild(labelSpan);

      btn.addEventListener('click', () => {
        if (this.game.setTool) {
          this.game.setTool(tool.id);
        } else {
          this.game.currentTool = tool.id;
          if (this.onToolChange) this.onToolChange(tool.id);
        }
      });

      btn.addEventListener('mouseenter', () => {
        if (this.game.currentTool !== tool.id) {
          btn.style.background = `${tool.color}44`;
        }
      });
      btn.addEventListener('mouseleave', () => {
        if (this.game.currentTool !== tool.id) {
          btn.style.background = `${tool.color}22`;
        }
      });

      this._toolButtons[tool.id] = btn;
      this._toolCol.appendChild(btn);
    }

    this._toolSection.appendChild(this._toolCol);

    // Vertical divider between tools and palette
    const divider = document.createElement('div');
    divider.style.cssText = `
      width: 1px; background: rgba(255, 255, 255, 0.15);
      align-self: stretch;
    `;
    this._toolSection.appendChild(divider);

    this.bottomPanel.appendChild(this._toolSection);
  }

  _refreshToolButtons() {
    if (!this._toolButtons) return;
    const TOOL_COLORS = { build: '#44cc88', bulldoze: '#ff5544', inspect: '#55aaff' };
    for (const [id, btn] of Object.entries(this._toolButtons)) {
      const active = this.game.currentTool === id;
      const color = this._toolColors ? this._toolColors[id] : TOOL_COLORS[id];
      btn.style.borderColor = active ? '#fff' : color;
      btn.style.background = active ? `${color}44` : `${color}22`;
      btn.style.borderWidth = active ? '3px' : '2px';
      btn.style.transform = active ? 'scale(1.05)' : 'scale(1)';
      btn.style.boxShadow = active ? `0 0 12px ${color}66` : 'none';
    }
  }

  _refreshPaletteVisibility() {
    const isBuildMode = this.game.currentTool === 'build';
    this.buttonBar.style.display = isBuildMode ? 'flex' : 'none';
  }

  // ─── Inspect popup — "Juice" Jenny ─────────────────────────────

  _createInspectPopup() {
    this._inspectPopup = document.createElement('div');
    this._inspectPopup.style.cssText = `
      position: fixed; display: none; z-index: 9998;
      background: rgba(15, 15, 25, 0.95); color: #eee;
      font-family: monospace; font-size: 13px;
      padding: 12px 16px; border-radius: 10px;
      box-shadow: 0 6px 20px rgba(0,0,0,0.6);
      border: 1px solid rgba(100, 180, 255, 0.3);
      pointer-events: auto; max-width: 260px;
      line-height: 1.5;
    `;

    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.textContent = '\u2715';
    closeBtn.style.cssText = `
      position: absolute; top: 4px; right: 8px;
      background: none; border: none; color: #888;
      font-size: 16px; cursor: pointer; padding: 2px 4px;
    `;
    closeBtn.addEventListener('click', () => {
      this._inspectPopup.style.display = 'none';
    });
    this._inspectPopup.appendChild(closeBtn);

    this._inspectContent = document.createElement('div');
    this._inspectPopup.appendChild(this._inspectContent);

    document.body.appendChild(this._inspectPopup);
  }

  showInspectPopup(gridX, gridY) {
    const building = this.game.grid.getBuilding(gridX, gridY);
    if (!building) {
      this._inspectPopup.style.display = 'none';
      return;
    }

    const config = BUILDING_CONFIGS[building.type];
    if (!config) return;

    const income = building.getIncome();
    const zoneDef = config.zone ? ZONE_COLORS[config.zone] : null;
    const zoneLabel = zoneDef ? zoneDef.label : 'None';
    const zoneColor = zoneDef ? `rgb(${zoneDef.r},${zoneDef.g},${zoneDef.b})` : '#aaa';

    // Utility coverage
    let utilInfo = '';
    if (this.game.utilities) {
      const cov = this.game.utilities.getCoverage(gridX, gridY);
      utilInfo = `<div style="margin-top:4px">
        <span style="color:${cov.hasPower ? '#ffcc00' : '#555'}">\u{26A1} ${cov.hasPower ? 'Powered' : 'No Power'}</span>
        &nbsp;
        <span style="color:${cov.hasWater ? '#44aaff' : '#555'}">\u{1F4A7} ${cov.hasWater ? 'Water' : 'No Water'}</span>
      </div>`;
    }

    // Population info
    let popInfo = '';
    if (config.populationSupply > 0) {
      popInfo = `<div style="color:#88ddff">Pop: +${config.populationSupply * building.level} supply</div>`;
    } else if (config.populationDemand > 0) {
      popInfo = `<div style="color:#ff8888">Pop: -${config.populationDemand * building.level} demand</div>`;
    }

    const refund = Math.floor(building.totalInvested * 0.5);

    // Upkeep info — "Pixel" Pete
    const buildingUpkeep = (config.upkeep || 0) * building.level;
    const upkeepLine = buildingUpkeep > 0
      ? `<div style="color:#ff8844">Upkeep: -$${buildingUpkeep}/tick</div>`
      : '';

    this._inspectContent.innerHTML = `
      <div style="font-size:16px; font-weight:bold; margin-bottom:4px">
        ${BUILDING_EMOJIS[building.type] || ''} ${config.name}
      </div>
      <div>Level ${building.level} / ${building.maxLevel}</div>
      <div style="color:#ffdd44">Income: $${income}/tick</div>
      ${upkeepLine}
      <div>Zone: <span style="color:${zoneColor}">${zoneLabel}</span></div>
      ${popInfo}
      ${utilInfo}
      <div style="color:#aaa; margin-top:4px; font-size:11px">Invested: $${building.totalInvested} | Refund: $${refund}</div>
    `;

    this._inspectPopup.style.display = 'block';

    // Position near the building on screen
    const screen = this.game.renderer.gridToScreen(gridX, gridY);
    const camera = this.game.camera;
    const canvas = this.game.canvas;

    // Apply camera transform to get actual screen position
    let sx = screen.x;
    let sy = screen.y;
    if (camera) {
      sx = (sx + camera.x - canvas.width / 2) * camera.zoom + canvas.width / 2;
      sy = (sy + camera.y - canvas.height / 3) * camera.zoom + canvas.height / 3;
    }

    // Position popup above the building
    const popRect = this._inspectPopup.getBoundingClientRect();
    let left = sx - popRect.width / 2;
    let top = sy - building.height - popRect.height - 20;

    // Clamp to viewport
    if (left < 8) left = 8;
    if (left + popRect.width > window.innerWidth - 8) left = window.innerWidth - 8 - popRect.width;
    if (top < 8) top = sy + 20; // flip below if too high

    this._inspectPopup.style.left = `${Math.floor(left)}px`;
    this._inspectPopup.style.top = `${Math.floor(top)}px`;
  }

  // ─── Building info bubble (build mode tap) — "Juice" Jenny ─────
  _createBuildingBubble() {
    this._bubble = document.createElement('div');
    this._bubble.style.cssText = 'position:fixed;display:none;z-index:9997;background:rgba(10,10,30,0.92);color:#eee;font-family:monospace;font-size:14px;padding:10px 14px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,0.6);border:2px solid rgba(255,220,80,0.4);pointer-events:auto;text-align:center;transition:opacity 0.2s,transform 0.2s;';
    this._bubbleContent = document.createElement('div');
    this._bubble.appendChild(this._bubbleContent);
    document.body.appendChild(this._bubble);
    document.addEventListener('mousedown', (e) => {
      if (this._bubble.style.display !== 'none' && !this._bubble.contains(e.target)) this._dismissBubble();
    });
  }

  showBuildingBubble(gridX, gridY) {
    if (!this._bubble) this._createBuildingBubble();
    const building = this.game.grid.getBuilding(gridX, gridY);
    if (!building) { this._dismissBubble(); return; }
    const config = BUILDING_CONFIGS[building.type];
    if (!config) return;
    const emoji = BUILDING_EMOJIS[building.type] || '';
    const stars = '\u{2B50}'.repeat(Math.min(building.level, 10));
    const income = building.getIncome();
    const canUpgrade = building.level < building.maxLevel;
    const upgradeCost = canUpgrade ? this.game.getUpgradeCost(building) : 0;
    const canAfford = this.game.coins >= upgradeCost;
    let utilIcons = '';
    if (this.game.utilities) {
      const cov = this.game.utilities.getCoverage(gridX, gridY);
      if (cov.hasPower) utilIcons += ' \u{26A1}';
      if (cov.hasWater) utilIcons += ' \u{1F4A7}';
    }
    const zoneDef = config.zone ? ZONE_COLORS[config.zone] : null;
    const zoneDot = zoneDef ? `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:rgb(${zoneDef.r},${zoneDef.g},${zoneDef.b});vertical-align:middle;margin-left:4px"></span>` : '';
    let upgradeBtn = '';
    if (canUpgrade) {
      const btnColor = canAfford ? '#44cc44' : '#666';
      const btnBorder = canAfford ? '#66ee66' : '#444';
      upgradeBtn = `<button id="bubble-upgrade-btn" style="margin-top:8px;padding:8px 18px;font-size:18px;font-family:monospace;font-weight:bold;background:${btnColor}33;color:${btnColor};border:2px solid ${btnBorder};border-radius:8px;cursor:${canAfford ? 'pointer' : 'not-allowed'};transition:all 0.15s;display:block;width:100%">\u{2B06}\u{FE0F} $${upgradeCost}</button>`;
    } else {
      upgradeBtn = '<div style="color:#ffdd44;margin-top:6px">MAX</div>';
    }
    this._bubbleContent.innerHTML = `<div style="font-size:28px;line-height:1.2">${emoji}</div><div style="font-size:12px;margin:2px 0">${stars}${zoneDot}</div><div style="color:#ffdd44;font-size:13px">\u{1F4B0} ${income}/tick${utilIcons}</div>${upgradeBtn}`;
    const btn = this._bubbleContent.querySelector('#bubble-upgrade-btn');
    if (btn && canAfford && canUpgrade) {
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); this.game.upgradeBuilding(gridX, gridY); this.showBuildingBubble(gridX, gridY); });
      btn.addEventListener('mouseenter', () => { btn.style.background = '#44cc4455'; });
      btn.addEventListener('mouseleave', () => { btn.style.background = '#44cc4433'; });
    }
    this._bubble.style.display = 'block';
    this._bubble.style.opacity = '1';
    this._bubble.style.transform = 'scale(1)';
    const screen = this.game.renderer.gridToScreen(gridX, gridY);
    const camera = this.game.camera;
    const canvas = this.game.canvas;
    let bsx = screen.x;
    let bsy = screen.y;
    if (camera) {
      bsx = (bsx + camera.x - canvas.width / 2) * camera.zoom + canvas.width / 2;
      bsy = (bsy + camera.y - canvas.height / 3) * camera.zoom + canvas.height / 3;
    }
    const bRect = this._bubble.getBoundingClientRect();
    let bLeft = bsx - bRect.width / 2;
    let bTop = bsy - building.height - bRect.height - 16;
    if (bLeft < 8) bLeft = 8;
    if (bLeft + bRect.width > window.innerWidth - 8) bLeft = window.innerWidth - 8 - bRect.width;
    if (bTop < 8) bTop = bsy + 20;
    this._bubble.style.left = `${Math.floor(bLeft)}px`;
    this._bubble.style.top = `${Math.floor(bTop)}px`;
  }

  _dismissBubble() {
    if (!this._bubble) return;
    this._bubble.style.opacity = '0';
    this._bubble.style.transform = 'scale(0.9)';
    setTimeout(() => { if (this._bubble) this._bubble.style.display = 'none'; }, 200);
  }
}
