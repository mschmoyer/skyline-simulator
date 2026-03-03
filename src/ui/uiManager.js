import { BUILDING_CONFIGS, ZONE_COLORS } from '../core/building.js';
import { DECORATION_CONFIGS } from '../core/decoration.js';
import { TIERS } from '../core/game.js';

// Building types grouped by RCI zone for palette display
const ZONE_GROUPS = [
  { zone: 'residential', color: '#50c850', label: 'R', types: ['house', 'apartment'] },
  { zone: 'commercial',  color: '#508cff', label: 'C', types: ['shop', 'hotel'] },
  { zone: 'industrial',  color: '#ffa03c', label: 'I', types: ['office', 'tower', 'skyscraper', 'megatower'] },
  { zone: 'utility',     color: '#cccccc', label: 'U', types: ['powerPlant', 'waterTower'] },
  { zone: 'landmark',    color: '#ff88cc', label: 'L', types: ['lighthouse', 'ferrisWheel', 'castle', 'rocketLaunchpad'] },
];
const ALL_BUILDING_TYPES = ZONE_GROUPS.flatMap(g => g.types);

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
      width: 52px; height: 52px; flex-shrink: 0;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      padding: 2px; font-family: monospace;
      background: ${color}22; color: ${color}; border: 2px solid ${color};
      border-radius: 10px; cursor: pointer; transition: all 0.15s;
      line-height: 1.1; gap: 1px;
    `;

    const emojiSpan = document.createElement('span');
    emojiSpan.style.cssText = 'font-size: 22px; line-height: 1;';
    emojiSpan.textContent = emoji;
    btn.appendChild(emojiSpan);

    const costSpan = document.createElement('span');
    costSpan.style.cssText = 'font-size: 11px; line-height: 1; color: inherit; font-weight: bold;';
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

    // RCI demand bars and city stats row
    this._rciRow = document.createElement('div');
    this._rciRow.style.cssText = `
      display: flex; gap: 8px; margin-top: 4px;
      font-family: monospace; font-size: 12px; align-items: center;
    `;
    this._rciLabels = {};
    this._rciBars = {};
    const RCI_DEFS = [
      { key: 'pop', label: 'Pop', color: '#50c850' },
      { key: 'jobs', label: 'Jobs', color: '#ffa03c' },
      { key: 'shops', label: 'Shops', color: '#508cff' },
    ];
    for (const def of RCI_DEFS) {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex; flex-direction:column; gap:1px; min-width:52px;';
      const lbl = document.createElement('div');
      lbl.style.cssText = `color:${def.color}; font-size:11px; text-shadow:1px 1px #000;`;
      lbl.textContent = `${def.label}: 0`;
      const barBg = document.createElement('div');
      barBg.style.cssText = 'width:52px; height:5px; background:rgba(255,255,255,0.1); border-radius:3px; overflow:hidden;';
      const barFill = document.createElement('div');
      barFill.style.cssText = `width:0%; height:100%; background:${def.color}; border-radius:3px; transition:width 0.3s;`;
      barBg.appendChild(barFill);
      wrap.appendChild(lbl);
      wrap.appendChild(barBg);
      this._rciLabels[def.key] = lbl;
      this._rciBars[def.key] = barFill;
      this._rciRow.appendChild(wrap);
    }
    this.statusBar.appendChild(this._rciRow);

    // Speed control display — "Ship It" Sam
    this._speedDisplay = document.createElement('span');
    this._speedDisplay.textContent = '\u25B6';
    this._speedDisplay.style.cssText = `
      color: #adf; font-size: 14px; cursor: pointer;
      margin-left: 10px; text-shadow: 1px 1px #000;
      user-select: none;
    `;
    this._speedDisplay.title = 'Game Speed ([ / ])';
    this._speedDisplay.addEventListener('click', () => {
      const next = this.game.gameSpeed >= 3 ? 1 : this.game.gameSpeed + 1;
      this.game.setGameSpeed(next);
    });
    this.statusBar.appendChild(this._speedDisplay);

    this._displayedPop = 0;

    // Bottom toolbar — tools on left, palette on right
    this.bottomPanel = document.createElement('div');
    this.bottomPanel.style.cssText = `
      position: absolute; bottom: 16px; left: 50%;
      transform: translateX(-50%);
      max-width: 94vw;
      background: rgba(0, 0, 0, 0.6); padding: 8px 12px;
      border-radius: 14px; backdrop-filter: blur(4px);
      border: 1px solid rgba(255, 255, 255, 0.1);
      display: flex; flex-direction: column; gap: 6px;
    `;

    // Top row: tool mode buttons (horizontal)
    this._createToolSelector();

    // Bottom row: scrollable palette bar — buildings + decorations merged
    this.buttonBar = document.createElement('div');
    this.buttonBar.style.cssText = `
      display: flex; gap: 6px; overflow-x: auto; overflow-y: hidden;
      padding: 4px 2px; scroll-behavior: smooth;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.2) transparent;
    `;

    // Create building buttons grouped by zone
    this._zoneSeparators = [];
    for (const group of ZONE_GROUPS) {
      // Zone separator pip
      const sep = document.createElement('div');
      sep.style.cssText = `
        width: 3px; height: 40px; flex-shrink: 0;
        background: ${group.color}44; border-radius: 2px;
        margin: 6px 1px;
      `;
      sep.title = group.label;
      this._zoneSeparators.push({ el: sep, types: group.types });
      this.buttonBar.appendChild(sep);

      for (const type of group.types) {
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
      }
    }

    // Create decoration buttons (merged into same bar)
    this.decoButtons = {};
    ALL_DECORATION_TYPES.forEach((type) => {
      const config = DECORATION_CONFIGS[type];
      const color = config.colors[0];
      const emoji = DECORATION_EMOJIS[type] || '';

      const btn = this._createCompactButton(type, emoji, config.cost, color, false);

      btn.addEventListener('click', () => {
        if (btn.dataset.locked === 'true') return;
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

    // Shortcut buttons row (Stats, Photo) inside status bar — Mia
    this._createShortcutButtons();

    // Compass indicator for camera rotation — Mia
    this._createCompass();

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

    // Hide zone separators when all types in a group are locked
    if (this._zoneSeparators) {
      for (const sep of this._zoneSeparators) {
        const anyVisible = sep.types.some(t => unlocked.includes(t));
        sep.el.style.display = anyVisible ? 'block' : 'none';
      }
    }

    // Decoration button states — gated by population thresholds
    const pop = this.game.simulation ? this.game.simulation.totalPopulation : 0;
    ALL_DECORATION_TYPES.forEach((type) => {
      const btn = this.decoButtons[type];
      const config = DECORATION_CONFIGS[type];
      const color = config.colors[0];
      const popNeeded = config.populationUnlock || 0;
      const locked = pop < popNeeded;
      const isSelected = this.game.selectedDecorationType === type;
      btn.dataset.locked = locked ? 'true' : 'false';
      btn.style.display = 'flex';
      btn.style.opacity = locked ? '0.35' : '1';
      btn.style.background = locked ? '#33333344' : (isSelected ? `${color}44` : `${color}22`);
      btn.style.borderColor = locked ? '#555' : (isSelected ? '#fff' : color);
      btn.style.borderWidth = isSelected && !locked ? '3px' : '2px';
      btn.style.transform = isSelected && !locked ? 'scale(1.08)' : 'scale(1)';
      btn.style.boxShadow = isSelected && !locked ? `0 0 10px ${color}88` : 'none';
      btn._costSpan.textContent = locked ? `Pop ${popNeeded}` : `$${config.cost}`;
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

    // RCI demand bars
    this._updateRCIBars();

    // Context-sensitive hints — "Ship It" Sam
    this._updateHints(dt);

    // Compass rotation sync — Mia
    this._updateCompass();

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

  _updateRCIBars() {
    const sim = this.game.simulation;
    if (!sim) return;

    const totalPop = sim.totalPopulation;
    const totalJobs = sim.totalJobs;
    const totalShopping = sim.totalShopping;
    const totalGoods = sim.totalGoods;

    // Update labels
    this._rciLabels.pop.textContent = `Pop: ${totalPop}`;
    this._rciLabels.jobs.textContent = `Jobs: ${totalJobs}`;
    this._rciLabels.shops.textContent = `Shops: ${totalShopping}`;

    // Bar fill: pop vs demand, workers vs jobs, goods vs shopping
    const popDemand = totalJobs + totalShopping;
    const popPct = popDemand > 0 ? Math.min(100, (totalPop / popDemand) * 100) : (totalPop > 0 ? 100 : 0);
    const jobPct = totalJobs > 0 ? Math.min(100, (totalPop / totalJobs) * 100) : 0;
    const shopPct = totalShopping > 0 ? Math.min(100, (totalGoods / totalShopping) * 100) : 0;

    this._rciBars.pop.style.width = `${popPct}%`;
    this._rciBars.jobs.style.width = `${jobPct}%`;
    this._rciBars.shops.style.width = `${shopPct}%`;

    // Pulse bars when demand exceeds supply
    const pulse = Math.sin(Date.now() * 0.006) > 0 ? '1' : '0.5';
    this._rciBars.pop.style.opacity = (popDemand > 0 && totalPop < popDemand) ? pulse : '1';
    this._rciBars.jobs.style.opacity = (totalJobs > 0 && totalPop < totalJobs) ? pulse : '1';
    this._rciBars.shops.style.opacity = (totalShopping > 0 && totalGoods < totalShopping) ? pulse : '1';
  }

  // Check if a given RCI resource is undersupplied
  _getRCINeed(key) {
    const sim = this.game.simulation;
    if (!sim) return false;
    const { totalPopulation, totalJobs, totalShopping } = sim;
    if (key === 'pop') return totalPopulation < totalJobs + totalShopping;
    if (key === 'jobs') return totalJobs < totalPopulation * 0.5;
    if (key === 'shops') return totalShopping < totalPopulation * 0.3;
    return false;
  }

  _getContextHints() {
    const grid = this.game.grid;
    const hints = [];

    if (grid.buildings.length === 0) {
      hints.push('Tap the grid to build!');
      return hints;
    }

    if (grid.buildings.length < 3) {
      hints.push('Buildings grow on their own!');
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

  // ─── Shortcut buttons (Stats, Photo) inside status bar — Mia ──

  _createShortcutButtons() {
    this._flashAlpha = 0;
    this._photoMode = false;

    const row = document.createElement('div');
    row.style.cssText = `
      display: flex; gap: 6px; margin-top: 6px;
    `;

    const makeBtn = (emoji, title, onClick) => {
      const btn = document.createElement('button');
      btn.title = title;
      btn.textContent = emoji;
      btn.style.cssText = `
        width: 36px; height: 36px;
        display: flex; align-items: center; justify-content: center;
        font-size: 18px; font-family: monospace;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.15);
        border-radius: 8px; cursor: pointer;
        transition: all 0.15s; color: #ccc;
      `;
      btn.addEventListener('mouseenter', () => {
        btn.style.background = 'rgba(255, 255, 255, 0.15)';
        btn.style.borderColor = '#ffdd44';
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.background = 'rgba(255, 255, 255, 0.06)';
        btn.style.borderColor = 'rgba(255, 255, 255, 0.15)';
      });
      btn.addEventListener('click', onClick);
      return btn;
    };

    row.appendChild(makeBtn('\u{1F4CA}', 'City Stats (S)', () => {
      if (this.game.statsDashboard) this.game.statsDashboard.toggle();
    }));

    row.appendChild(makeBtn('\u{1F4F7}', 'Take a photo of your city!', () => {
      this._takePhoto();
    }));

    row.appendChild(makeBtn('\u{1F3C6}', 'Achievements (A)', () => {
      if (this.game.achievementGallery) this.game.achievementGallery.toggle();
    }));

    this.statusBar.appendChild(row);
  }

  // ─── Compass indicator for camera rotation — Mia ─────────────

  _createCompass() {
    const SIZE = 48;
    const HALF = SIZE / 2;

    // Wrapper: [rotate-left] [compass] [rotate-right]
    this._compassWrap = document.createElement('div');
    this._compassWrap.style.cssText = `
      position: absolute; top: 70px; right: 12px;
      display: flex; align-items: center; gap: 4px;
    `;

    // Rotate left button
    const rotLeft = this._makeRotateBtn('\u21BA', 'Rotate left (Q)', () => {
      const cam = this.game.camera;
      if (cam && cam.rotateLeft) { cam.rotateLeft(); this.game.audio.play('viewRotate'); }
    });
    this._compassWrap.appendChild(rotLeft);

    this._compass = document.createElement('div');
    this._compass.style.cssText = `
      width: ${SIZE}px; height: ${SIZE}px;
      pointer-events: none;
    `;

    // Rotatable inner ring
    this._compassRing = document.createElement('div');
    this._compassRing.style.cssText = `
      width: 100%; height: 100%;
      position: relative;
      transition: transform 0.3s ease-out;
    `;

    // Cardinal labels
    const CARDINALS = [
      { label: 'N', angle: 0,   color: '#ff6644' },
      { label: 'E', angle: 90,  color: '#aaa' },
      { label: 'S', angle: 180, color: '#aaa' },
      { label: 'W', angle: 270, color: '#aaa' },
    ];

    for (const c of CARDINALS) {
      const lbl = document.createElement('div');
      const rad = (c.angle - 90) * Math.PI / 180;
      const r = HALF - 6;
      const lx = HALF + Math.cos(rad) * r;
      const ly = HALF + Math.sin(rad) * r;
      lbl.textContent = c.label;
      lbl.style.cssText = `
        position: absolute;
        left: ${Math.floor(lx)}px; top: ${Math.floor(ly)}px;
        transform: translate(-50%, -50%);
        font-family: monospace; font-size: 11px; font-weight: bold;
        color: ${c.color}; text-shadow: 0 1px 3px rgba(0,0,0,0.8);
      `;
      this._compassRing.appendChild(lbl);
    }

    // Center dot
    const dot = document.createElement('div');
    dot.style.cssText = `
      position: absolute;
      left: ${HALF - 3}px; top: ${HALF - 3}px;
      width: 6px; height: 6px;
      background: rgba(255, 255, 255, 0.3);
      border-radius: 50%;
    `;
    this._compassRing.appendChild(dot);

    this._compass.appendChild(this._compassRing);
    this._compassWrap.appendChild(this._compass);

    // Rotate right button
    const rotRight = this._makeRotateBtn('\u21BB', 'Rotate right (E)', () => {
      const cam = this.game.camera;
      if (cam && cam.rotateRight) { cam.rotateRight(); this.game.audio.play('viewRotate'); }
    });
    this._compassWrap.appendChild(rotRight);

    this.overlay.appendChild(this._compassWrap);
  }

  _makeRotateBtn(symbol, title, onClick) {
    const btn = document.createElement('button');
    btn.textContent = symbol;
    btn.title = title;
    btn.style.cssText = `
      width: 32px; height: 32px;
      display: flex; align-items: center; justify-content: center;
      font-size: 18px; font-family: monospace;
      background: rgba(0, 0, 0, 0.4);
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 50%; cursor: pointer;
      transition: all 0.15s; color: #ccc;
      backdrop-filter: blur(4px);
    `;
    btn.addEventListener('mouseenter', () => {
      btn.style.background = 'rgba(255, 255, 255, 0.15)';
      btn.style.borderColor = '#ffdd44';
      btn.style.color = '#fff';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.background = 'rgba(0, 0, 0, 0.4)';
      btn.style.borderColor = 'rgba(255, 255, 255, 0.15)';
      btn.style.color = '#ccc';
    });
    btn.addEventListener('click', onClick);
    return btn;
  }

  _updateCompass() {
    if (!this._compassRing) return;
    const rotation = this.game.camera ? (this.game.camera.rotation || 0) : 0;
    this._compassRing.style.transform = `rotate(${-rotation}deg)`;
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

    // Top row: horizontal tool buttons
    this._toolSection = document.createElement('div');
    this._toolSection.style.cssText = `
      display: flex; flex-direction: row; align-items: center; gap: 6px;
    `;

    this._toolCol = document.createElement('div');
    this._toolCol.style.cssText = `
      display: flex; flex-direction: row; gap: 6px; align-items: center;
    `;

    this._toolButtons = {};
    this._toolColors = {};

    for (const tool of TOOLS) {
      this._toolColors[tool.id] = tool.color;

      const btn = document.createElement('button');
      btn.dataset.tool = tool.id;
      btn.title = `${tool.label} (${tool.key})`;
      btn.style.cssText = `
        width: 52px; height: 52px;
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 1px; font-family: monospace;
        background: ${tool.color}22; color: ${tool.color};
        border: 2px solid ${tool.color}; border-radius: 10px;
        cursor: pointer; transition: all 0.15s;
      `;

      const iconSpan = document.createElement('span');
      iconSpan.style.cssText = 'font-size: 22px; line-height: 1;';
      iconSpan.textContent = tool.icon;
      btn.appendChild(iconSpan);

      const labelSpan = document.createElement('span');
      labelSpan.textContent = tool.label;
      labelSpan.style.cssText = 'font-size: 10px; font-weight: bold; line-height: 1;';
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

    // RCI capacity info
    let popInfo = '';
    if (config.populationCapacity > 0) {
      popInfo = `<div style="color:#88ddff">Residents: ${config.populationCapacity * building.level}</div>`;
    } else if (config.shoppingCapacity > 0) {
      popInfo = `<div style="color:#ff6b6b">Shopping: ${config.shoppingCapacity * building.level} | Goods: -${config.goodsDemand * building.level}</div>`;
    } else if (config.jobCapacity > 0) {
      popInfo = `<div style="color:#88cc88">Jobs: ${config.jobCapacity * building.level} | Goods: +${config.goodsOutput * building.level}</div>`;
    }

    const refund = Math.floor(building.totalInvested * 0.5);

    // Upkeep info — "Pixel" Pete
    const buildingUpkeep = (config.upkeep || 0) * building.level;
    const upkeepLine = buildingUpkeep > 0
      ? `<div style="color:#ff8844">Upkeep: -$${buildingUpkeep}/tick</div>`
      : '';

    // Satisfaction score and factors from simulation
    let satisfactionInfo = '';
    const sat = building.satisfaction !== undefined ? building.satisfaction : -1;
    if (sat >= 0 && (config.zone === 'residential' || config.zone === 'commercial' || config.zone === 'industrial')) {
      const pct = Math.floor(sat * 100);
      const barColor = sat >= 0.7 ? '#50c850' : sat >= 0.4 ? '#ffa03c' : '#ff5544';
      satisfactionInfo += `<div style="margin-top:4px">
        <span style="font-size:11px;color:#aaa">Satisfaction:</span>
        <div style="display:inline-block;width:60px;height:6px;background:rgba(255,255,255,0.1);border-radius:3px;vertical-align:middle;margin-left:4px;overflow:hidden">
          <div style="width:${pct}%;height:100%;background:${barColor};border-radius:3px"></div>
        </div>
        <span style="font-size:11px;color:${barColor};margin-left:4px">${pct}%</span>
      </div>`;
    }
    if (config.zone === 'residential') {
      if (this._getRCINeed('jobs')) satisfactionInfo += '<div style="color:#ffa03c;font-size:11px">Needs more jobs nearby</div>';
      if (this._getRCINeed('shops')) satisfactionInfo += '<div style="color:#508cff;font-size:11px">Needs more shops nearby</div>';
    } else if (config.zone === 'commercial') {
      if (this._getRCINeed('pop')) satisfactionInfo += '<div style="color:#50c850;font-size:11px">Needs more residents</div>';
    } else if (config.zone === 'industrial') {
      if (this._getRCINeed('pop')) satisfactionInfo += '<div style="color:#50c850;font-size:11px">Needs more workers</div>';
    }

    // Income line — residential doesn't earn directly
    const incomeLine = config.zone === 'residential'
      ? ''
      : `<div style="color:#ffdd44">Income: $${income}/tick</div>`;

    this._inspectContent.innerHTML = `
      <div style="font-size:16px; font-weight:bold; margin-bottom:4px">
        ${BUILDING_EMOJIS[building.type] || ''} ${config.name}
      </div>
      <div>Level ${building.level} / ${building.maxLevel}</div>
      ${incomeLine}
      ${upkeepLine}
      <div>Zone: <span style="color:${zoneColor}">${zoneLabel}</span></div>
      ${popInfo}
      ${satisfactionInfo}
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
    let utilIcons = '';
    if (this.game.utilities) {
      const cov = this.game.utilities.getCoverage(gridX, gridY);
      if (cov.hasPower) utilIcons += ' \u{26A1}';
      if (cov.hasWater) utilIcons += ' \u{1F4A7}';
    }
    const zoneDef = config.zone ? ZONE_COLORS[config.zone] : null;
    const zoneDot = zoneDef ? `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:rgb(${zoneDef.r},${zoneDef.g},${zoneDef.b});vertical-align:middle;margin-left:4px"></span>` : '';
    // Satisfaction mini-bar from simulation
    let satLine = '';
    const sat = building.satisfaction;
    if (sat !== undefined && sat >= 0) {
      const pct = Math.floor(sat * 100);
      const barCol = sat >= 0.7 ? '#50c850' : sat >= 0.4 ? '#ffa03c' : '#ff5544';
      satLine = `<div style="margin-top:4px;font-size:11px;color:#aaa">Happy: <span style="color:${barCol}">${pct}%</span></div>`;
    }
    const levelInfo = building.level >= building.maxLevel
      ? '<div style="color:#ffdd44;margin-top:2px;font-size:11px">MAX LEVEL</div>'
      : `<div style="color:#aaa;margin-top:2px;font-size:11px">Lv ${building.level}/${building.maxLevel}</div>`;
    this._bubbleContent.innerHTML = `<div style="font-size:28px;line-height:1.2">${emoji}</div><div style="font-size:12px;margin:2px 0">${stars}${zoneDot}</div><div style="color:#ffdd44;font-size:13px">\u{1F4B0} ${income}/tick${utilIcons}</div>${satLine}${levelInfo}`;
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
