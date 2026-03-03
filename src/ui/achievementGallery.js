// Achievement Gallery — DOM overlay showing all achievements — Mia
// Toggled via pause menu button or 'A' key.
// Kid-friendly: big emoji icons, bright category colors, progress bar.

const CATEGORY_EMOJIS = {
  builder: '\u{1F3D7}\u{FE0F}',
  height: '\u{2B06}\u{FE0F}',
  coin: '\u{1F4B0}',
  discovery: '\u{1F50D}',
};

const ACHIEVEMENT_REWARD = 25;

export class AchievementGallery {
  constructor(game) {
    this.game = game;
    this.visible = false;
    this.panel = null;
    this.backdrop = null;
    this._contentBody = null;
    this._createPanel();
    this._bindKeys();
  }

  _bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'a' || e.key === 'A') {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        e.preventDefault();
        this.toggle();
      }
    });
  }

  toggle() {
    this.visible = !this.visible;
    this.panel.style.display = this.visible ? 'flex' : 'none';
    this.backdrop.style.display = this.visible ? 'block' : 'none';
    this.game.audio.play(this.visible ? 'dashboardOpen' : 'dashboardClose');
    if (this.visible) {
      this._refresh();
    }
  }

  _createPanel() {
    const overlay = document.getElementById('ui-overlay');

    // Backdrop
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
      width: 460px; max-width: 92vw; max-height: 80vh;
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
    title.textContent = '\u{1F3C6} Achievements';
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

    // Progress bar area
    this._progressContainer = document.createElement('div');
    this.panel.appendChild(this._progressContainer);

    // Content body for categories
    this._contentBody = document.createElement('div');
    this._contentBody.style.cssText = 'display: flex; flex-direction: column; gap: 16px;';
    this.panel.appendChild(this._contentBody);
  }

  _refresh() {
    const data = this.game.achievements.getGalleryData();
    this._renderProgress(data);
    this._renderCategories(data);
  }

  _renderProgress(data) {
    const { totalUnlocked, totalCount } = data;
    const pct = Math.round((totalUnlocked / totalCount) * 100);

    this._progressContainer.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
        <span style="font-size: 14px; color: #aaa;">Progress</span>
        <span style="font-size: 16px; font-weight: bold; color: #ffdd44;">
          ${totalUnlocked} / ${totalCount}
        </span>
      </div>
      <div style="height: 14px; background: rgba(255,255,255,0.08); border-radius: 7px; overflow: hidden;">
        <div style="
          height: 100%; width: ${pct}%;
          background: linear-gradient(90deg, #ffaa33, #ffdd44);
          border-radius: 7px;
          transition: width 0.3s;
        "></div>
      </div>
      <div style="text-align: center; font-size: 11px; color: #888; margin-top: 4px;">
        +$${ACHIEVEMENT_REWARD} coins per achievement
      </div>
    `;
  }

  _renderCategories(data) {
    const { categories } = data;
    this._contentBody.innerHTML = '';

    for (const [catKey, cat] of Object.entries(categories)) {
      const section = document.createElement('div');

      // Category header
      const emoji = CATEGORY_EMOJIS[catKey] || '';
      const header = document.createElement('div');
      header.style.cssText = `
        font-size: 14px; font-weight: bold;
        color: ${cat.color}; margin-bottom: 8px;
        display: flex; align-items: center; gap: 6px;
      `;
      header.textContent = `${emoji} ${cat.label}`;
      section.appendChild(header);

      // Achievement grid
      const grid = document.createElement('div');
      grid.style.cssText = `
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
        gap: 8px;
      `;

      for (const ach of cat.achievements) {
        const card = this._createCard(ach, cat.color);
        grid.appendChild(card);
      }

      section.appendChild(grid);
      this._contentBody.appendChild(section);
    }
  }

  _createCard(ach, catColor) {
    const card = document.createElement('div');
    const locked = !ach.unlocked;

    card.style.cssText = `
      background: ${locked ? 'rgba(40, 40, 50, 0.6)' : 'rgba(255, 255, 255, 0.06)'};
      border: 2px solid ${locked ? '#333' : catColor};
      border-radius: 10px;
      padding: 10px 12px;
      opacity: ${locked ? '0.5' : '1'};
      transition: all 0.15s;
    `;

    // Name
    const name = document.createElement('div');
    name.style.cssText = `
      font-size: 14px; font-weight: bold;
      color: ${locked ? '#666' : '#fff'};
      margin-bottom: 4px;
    `;
    name.textContent = ach.name;
    card.appendChild(name);

    // Description
    const desc = document.createElement('div');
    desc.style.cssText = `
      font-size: 11px;
      color: ${locked ? '#555' : '#aaa'};
      line-height: 1.4;
    `;
    desc.textContent = ach.desc;
    card.appendChild(desc);

    // Reward badge
    if (!locked) {
      const reward = document.createElement('div');
      reward.style.cssText = `
        font-size: 11px; font-weight: bold;
        color: #ffcc33; margin-top: 6px;
      `;
      reward.textContent = `+$${ACHIEVEMENT_REWARD}`;
      card.appendChild(reward);
    }

    return card;
  }
}
