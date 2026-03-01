// City Stats Dashboard — "Ship It" Sam
// DOM overlay panel toggled by S key or button.
// Kid-friendly: big numbers, bright colors, simple bar visuals.

import { BUILDING_CONFIGS } from '../core/building.js';

// Emoji map for building types (duplicated from uiManager for decoupling)
const BUILDING_EMOJIS = {
  house: '\u{1F3E0}',
  shop: '\u{1F6D2}',
  office: '\u{1F3E2}',
  apartment: '\u{1F3E8}',
  hotel: '\u{2B50}',
  tower: '\u{1F3D7}\u{FE0F}',
  skyscraper: '\u{1F3EC}',
  megatower: '\u{1F451}',
  powerPlant: '\u{26A1}',
  waterTower: '\u{1F4A7}',
  lighthouse: '\u{1F3EF}',
  ferrisWheel: '\u{1F3A1}',
  castle: '\u{1F3F0}',
  rocketLaunchpad: '\u{1F680}',
};

const ZONE_COLORS = {
  residential: '#50c850',
  commercial: '#508cff',
  industrial: '#ffa03c',
  utility: '#ffaa00',
  landmark: '#cccccc',
};

const UPDATE_INTERVAL = 0.5; // refresh stats twice per second

export class StatsDashboard {
  constructor(game) {
    this.game = game;
    this.visible = false;
    this.updateTimer = 0;
    this.panel = null;
    this._sections = {};
    this._createPanel();
    this._bindKeys();
  }

  _bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 's' || e.key === 'S') {
        // Don't toggle if user is typing in an input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        e.preventDefault();
        this.toggle();
      }
    });
  }

  toggle() {
    this.visible = !this.visible;
    this.panel.style.display = this.visible ? 'flex' : 'none';
    this.game.audio.play(this.visible ? 'dashboardOpen' : 'dashboardClose');
    if (this.visible) {
      this._refresh();
    }
  }

  _createPanel() {
    const overlay = document.getElementById('ui-overlay');

    // Backdrop (click-outside-to-close)
    this.backdrop = document.createElement('div');
    this.backdrop.style.cssText = `
      position: fixed; inset: 0; z-index: 999;
      background: rgba(0, 0, 0, 0.4);
      display: none;
    `;
    this.backdrop.addEventListener('click', () => this.toggle());
    overlay.appendChild(this.backdrop);

    // Main panel
    this.panel = document.createElement('div');
    this.panel.style.cssText = `
      position: fixed; top: 50%; left: 50%;
      transform: translate(-50%, -50%);
      z-index: 1000;
      width: 420px; max-width: 92vw; max-height: 80vh;
      background: rgba(15, 15, 25, 0.92);
      border: 2px solid rgba(255, 255, 255, 0.2);
      border-radius: 16px;
      padding: 20px 24px;
      font-family: monospace;
      color: #eee;
      overflow-y: auto;
      display: none;
      flex-direction: column;
      gap: 14px;
      backdrop-filter: blur(8px);
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
    `;
    overlay.appendChild(this.panel);

    // Title row
    const titleRow = document.createElement('div');
    titleRow.style.cssText = 'display: flex; align-items: center; justify-content: space-between;';

    const title = document.createElement('div');
    title.style.cssText = 'font-size: 20px; font-weight: bold; color: #ffdd44;';
    title.textContent = '\u{1F3D9}\u{FE0F} City Stats';
    titleRow.appendChild(title);

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '\u2715';
    closeBtn.style.cssText = `
      background: none; border: 1px solid #666; color: #aaa;
      font-size: 18px; width: 32px; height: 32px;
      border-radius: 8px; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
    `;
    closeBtn.addEventListener('click', () => this.toggle());
    titleRow.appendChild(closeBtn);

    this.panel.appendChild(titleRow);

    // Section containers
    this._sections.buildings = this._createSection('\u{1F3D7}\u{FE0F} Buildings');
    this._sections.zones = this._createSection('\u{1F3E8} Zone Balance');
    this._sections.population = this._createSection('\u{1F465} Population');
    this._sections.happiness = this._createSection('\u{1F60A} Happiness');
    this._sections.income = this._createSection('\u{1F4B0} Income');
    this._sections.utilities = this._createSection('\u{26A1} Utilities');
  }

  _createSection(label) {
    const section = document.createElement('div');

    const header = document.createElement('div');
    header.style.cssText = 'font-size: 14px; font-weight: bold; color: #aaa; margin-bottom: 6px;';
    header.textContent = label;
    section.appendChild(header);

    const body = document.createElement('div');
    body.style.cssText = 'font-size: 13px;';
    section.appendChild(body);

    this.panel.appendChild(section);
    return { section, body };
  }

  update(dt) {
    if (!this.visible) return;
    this.updateTimer += dt;
    if (this.updateTimer >= UPDATE_INTERVAL) {
      this.updateTimer = 0;
      this._refresh();
    }
  }

  _refresh() {
    this.backdrop.style.display = this.visible ? 'block' : 'none';
    this._refreshBuildings();
    this._refreshZones();
    this._refreshPopulation();
    this._refreshHappiness();
    this._refreshIncome();
    this._refreshUtilities();
  }

  // ── Buildings section ──

  _refreshBuildings() {
    const body = this._sections.buildings.body;
    const grid = this.game.grid;

    // Count buildings by type
    const counts = {};
    for (const b of grid.buildings) {
      counts[b.type] = (counts[b.type] || 0) + 1;
    }

    if (grid.buildings.length === 0) {
      body.innerHTML = '<span style="color:#666">No buildings yet</span>';
      return;
    }

    let html = '<div style="display:flex; flex-wrap:wrap; gap:8px;">';
    for (const [type, count] of Object.entries(counts)) {
      const emoji = BUILDING_EMOJIS[type] || '';
      html += `<div style="
        background: rgba(255,255,255,0.06);
        border-radius: 8px; padding: 4px 8px;
        display: flex; align-items: center; gap: 4px;
        font-size: 14px;
      ">
        <span style="font-size:18px">${emoji}</span>
        <span style="font-weight:bold; color:#fff">${count}</span>
      </div>`;
    }
    html += '</div>';
    html += `<div style="color:#888; margin-top:4px; font-size:12px">Total: ${grid.buildings.length}</div>`;
    body.innerHTML = html;
  }

  // ── Zone Balance section ──

  _refreshZones() {
    const body = this._sections.zones.body;
    const grid = this.game.grid;

    const counts = { residential: 0, commercial: 0, industrial: 0 };
    for (const b of grid.buildings) {
      const config = BUILDING_CONFIGS[b.type];
      if (config && config.zone && counts[config.zone] !== undefined) {
        counts[config.zone]++;
      }
    }
    const total = counts.residential + counts.commercial + counts.industrial;

    if (total === 0) {
      body.innerHTML = '<span style="color:#666">Place buildings to see zone balance</span>';
      return;
    }

    const zoneMultiplier = grid.calculateZoneBalance();
    let html = '';

    for (const [zone, count] of Object.entries(counts)) {
      const pct = Math.round((count / total) * 100);
      const color = ZONE_COLORS[zone];
      const label = zone.charAt(0).toUpperCase() + zone.slice(1);
      html += `<div style="margin-bottom: 6px;">
        <div style="display:flex; justify-content:space-between; margin-bottom:2px;">
          <span style="color:${color}">${label}</span>
          <span style="color:#fff; font-weight:bold">${count} (${pct}%)</span>
        </div>
        <div style="height:10px; background:rgba(255,255,255,0.08); border-radius:5px; overflow:hidden">
          <div style="height:100%; width:${pct}%; background:${color}; border-radius:5px; transition:width 0.3s"></div>
        </div>
      </div>`;
    }

    html += `<div style="color:#ffdd44; font-weight:bold; font-size:12px; margin-top:4px">
      Zone Multiplier: ${zoneMultiplier.toFixed(2)}x
    </div>`;
    body.innerHTML = html;
  }

  // ── Population section ──

  _refreshPopulation() {
    const body = this._sections.population.body;
    const pop = this.game.population;

    const supply = pop.totalPopulation;
    const demand = pop.totalDemand;
    const max = Math.max(supply, demand, 1);
    const supplyPct = Math.round((supply / max) * 100);
    const demandPct = Math.round((demand / max) * 100);
    const satisfied = Math.round(pop.satisfactionRatio * 100);

    let html = `
      <div style="display:flex; justify-content:space-between; margin-bottom:4px">
        <span style="color:#88ddff">Supply: <b>${supply}</b></span>
        <span style="color:#ff8888">Demand: <b>${demand}</b></span>
      </div>
      <div style="display:flex; gap:4px; height:14px; margin-bottom:6px">
        <div style="flex:1; background:rgba(255,255,255,0.08); border-radius:5px; overflow:hidden; position:relative">
          <div style="height:100%; width:${supplyPct}%; background:#88ddff; border-radius:5px; transition:width 0.3s"></div>
        </div>
        <div style="flex:1; background:rgba(255,255,255,0.08); border-radius:5px; overflow:hidden; position:relative">
          <div style="height:100%; width:${demandPct}%; background:#ff8888; border-radius:5px; transition:width 0.3s"></div>
        </div>
      </div>
      <div style="font-size:12px; color:${satisfied >= 80 ? '#88ff44' : '#ffaa44'}">
        Satisfaction: <b>${satisfied}%</b> ${satisfied >= 80 ? '\u{2728} Thriving!' : ''}
      </div>
    `;
    body.innerHTML = html;
  }

  // ── Happiness section ──

  _refreshHappiness() {
    const body = this._sections.happiness.body;
    const hs = this.game.happiness;
    const grid = this.game.grid;

    const hVal = Math.floor(hs.happiness);
    const smiley = hs.getSmiley();

    // Bar
    let barColor = '#aabb88';
    if (hVal >= 96) barColor = '#ffdd00';
    else if (hVal >= 81) barColor = '#88ff44';
    else if (hVal >= 66) barColor = '#bbdd44';

    let html = `
      <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px">
        <span style="font-size:24px">${smiley}</span>
        <div style="flex:1">
          <div style="display:flex; justify-content:space-between; margin-bottom:2px">
            <span style="font-weight:bold; color:${barColor}; font-size:16px">${hVal}%</span>
            <span style="color:#aaa; font-size:12px">${hs.getLabel()}</span>
          </div>
          <div style="height:12px; background:rgba(255,255,255,0.08); border-radius:6px; overflow:hidden">
            <div style="height:100%; width:${hVal}%; background:${barColor}; border-radius:6px; transition:width 0.3s"></div>
          </div>
        </div>
      </div>
      <div style="color:#aaa; font-size:11px; line-height:1.6">Income Multiplier: <b style="color:#ffdd44">${hs.multiplier.toFixed(1)}x</b></div>
    `;

    // Source breakdown
    const sources = [];
    // Parks/fountains/ponds
    let parkCount = 0;
    let fountainCount = 0;
    let pondCount = 0;
    for (const d of grid.decorations) {
      if (d.type === 'park') parkCount++;
      else if (d.type === 'fountain') fountainCount++;
      else if (d.type === 'pond') pondCount++;
    }
    if (parkCount > 0) sources.push({ label: `\u{1F333} Parks x${parkCount}`, value: parkCount * 5 });
    if (fountainCount > 0) sources.push({ label: `\u{26F2} Fountains x${fountainCount}`, value: fountainCount * 5 });
    if (pondCount > 0) sources.push({ label: `\u{1F4A7} Ponds x${pondCount}`, value: pondCount * 3 });

    // Landmark buildings
    let landmarkBonus = 0;
    for (const b of grid.buildings) {
      const config = BUILDING_CONFIGS[b.type];
      if (config && config.happinessBonus) {
        landmarkBonus += config.happinessBonus;
      }
    }
    if (landmarkBonus > 0) sources.push({ label: '\u{1F3F0} Landmarks', value: landmarkBonus });

    // Zone balance
    const zoneSpread = hs._getZoneSpread();
    if (zoneSpread > 0.3) sources.push({ label: '\u{1F3E8} Zone Balance', value: 10 });

    // Population satisfaction
    if (this.game.population && this.game.population.satisfactionRatio > 0.7) {
      sources.push({ label: '\u{1F465} Pop Satisfaction', value: 10 });
    }

    // Utility coverage
    if (this.game.utilities) {
      const coveredCount = hs._getUtilityCoveredCount();
      const totalBuildings = grid.buildings.length;
      if (totalBuildings > 0 && coveredCount / totalBuildings > 0.5) {
        sources.push({ label: '\u{26A1} Utility Coverage', value: 10 });
      }
    }

    // City size
    if (grid.buildings.length > 10) sources.push({ label: '\u{1F3D7}\u{FE0F} 10+ Buildings', value: 5 });
    if (grid.buildings.length > 25) sources.push({ label: '\u{1F3D7}\u{FE0F} 25+ Buildings', value: 5 });

    if (sources.length > 0) {
      html += '<div style="margin-top:6px; font-size:11px; color:#888">';
      for (const s of sources) {
        html += `<div style="display:flex; justify-content:space-between">
          <span>${s.label}</span>
          <span style="color:#88ff44">+${s.value}</span>
        </div>`;
      }
      html += '</div>';
    }

    body.innerHTML = html;
  }

  // ── Income section ──

  _refreshIncome() {
    const body = this._sections.income.body;
    const grid = this.game.grid;

    const rawIncome = grid.calculateIncome();
    const interval = grid.incomeInterval;

    // Per-type breakdown
    const incomeByType = {};
    for (const b of grid.buildings) {
      const inc = b.getIncome();
      if (inc > 0) {
        incomeByType[b.type] = (incomeByType[b.type] || 0) + inc;
      }
    }

    const grossIncome = grid._lastGrossIncome || 0;
    const upkeep = grid._lastUpkeep || 0;

    let html = `<div style="font-size:16px; font-weight:bold; color:#ffdd44; margin-bottom:6px">
      Net: $${rawIncome} every ${interval}s
    </div>`;
    if (upkeep > 0) {
      html += `<div style="font-size:12px; color:#aaa; margin-bottom:6px">
        Gross: <span style="color:#88ddff">+$${grossIncome}</span> &nbsp;
        Upkeep: <span style="color:#ff8844">-$${upkeep}</span>
      </div>`;
    }

    if (Object.keys(incomeByType).length > 0) {
      html += '<div style="font-size:11px; color:#aaa">';
      const sorted = Object.entries(incomeByType).sort((a, b) => b[1] - a[1]);
      for (const [type, inc] of sorted) {
        const emoji = BUILDING_EMOJIS[type] || '';
        const config = BUILDING_CONFIGS[type];
        const name = config ? config.name : type;
        html += `<div style="display:flex; justify-content:space-between">
          <span>${emoji} ${name}</span>
          <span style="color:#88ddff">+$${inc}</span>
        </div>`;
      }
      html += '</div>';
    } else {
      html += '<span style="color:#666">No income yet</span>';
    }

    body.innerHTML = html;
  }

  // ── Utilities section ──

  _refreshUtilities() {
    const body = this._sections.utilities.body;
    const grid = this.game.grid;
    const utilities = this.game.utilities;

    const totalBuildings = grid.buildings.filter(b => {
      const config = BUILDING_CONFIGS[b.type];
      return config && config.zone !== 'utility';
    }).length;

    if (totalBuildings === 0) {
      body.innerHTML = '<span style="color:#666">No buildings to cover</span>';
      return;
    }

    let poweredCount = 0;
    let wateredCount = 0;
    for (const [, data] of utilities.coverage) {
      if (data.hasPower) poweredCount++;
      if (data.hasWater) wateredCount++;
    }

    const powerPct = Math.round((poweredCount / totalBuildings) * 100);
    const waterPct = Math.round((wateredCount / totalBuildings) * 100);

    const html = `
      <div style="margin-bottom:6px">
        <div style="display:flex; justify-content:space-between; margin-bottom:2px">
          <span>\u{26A1} Power</span>
          <span style="color:#ffaa00; font-weight:bold">${poweredCount}/${totalBuildings} (${powerPct}%)</span>
        </div>
        <div style="height:10px; background:rgba(255,255,255,0.08); border-radius:5px; overflow:hidden">
          <div style="height:100%; width:${powerPct}%; background:#ffaa00; border-radius:5px; transition:width 0.3s"></div>
        </div>
      </div>
      <div>
        <div style="display:flex; justify-content:space-between; margin-bottom:2px">
          <span>\u{1F4A7} Water</span>
          <span style="color:#4499ff; font-weight:bold">${wateredCount}/${totalBuildings} (${waterPct}%)</span>
        </div>
        <div style="height:10px; background:rgba(255,255,255,0.08); border-radius:5px; overflow:hidden">
          <div style="height:100%; width:${waterPct}%; background:#4499ff; border-radius:5px; transition:width 0.3s"></div>
        </div>
      </div>
      <div style="color:#888; font-size:11px; margin-top:4px">
        Bonus: +$${utilities.getTotalBonus()} per tick
      </div>
    `;
    body.innerHTML = html;
  }
}
