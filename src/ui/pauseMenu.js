// PauseMenu — in-game pause overlay with save/load, settings, exit — "Ship It" Sam

const PAUSE_ITEMS = ['resume', 'achievements', 'speed', 'saveGame', 'loadGame', 'controls', 'settings', 'exitTitle'];

const PAUSE_LABELS = {
  resume: 'Resume',
  achievements: '\u{1F3C6} Achievements',
  speed: '\u{23E9} Speed: 1x',
  saveGame: 'Save Game',
  loadGame: 'Load Game',
  controls: 'Controls',
  settings: 'Settings',
  exitTitle: 'Exit to Title',
};

const GAMEPAD_POLL_MS = 16;
const GAMEPAD_NAV_COOLDOWN_MS = 200;

export class PauseMenu {
  constructor(game) {
    this.game = game;
    this.overlay = document.getElementById('ui-overlay');
    this.container = null;
    this.paused = false;
    this.selectedIndex = 0;
    this._gamepadPollId = null;
    this._lastNavTime = 0;
    this._keyHandler = null;
    this._subOverlay = null; // for save/load/controls/settings sub-screens
  }

  toggle() {
    if (this._subOverlay) return; // sub-screen open, ignore toggle
    if (this.paused) {
      this.hide();
    } else {
      this.show();
    }
  }

  show() {
    if (this.paused) return;
    this.paused = true;
    this.selectedIndex = 0;
    this._build();
    // Sync speed label to current game speed — Mia
    const speedBtn = this.menuButtons['speed'];
    if (speedBtn) speedBtn.textContent = `\u{23E9} Speed: ${this.game.gameSpeed}x`;
    this._bindKeyboard();
    this._startGamepadPoll();
  }

  hide() {
    if (!this.paused) return;
    this.paused = false;
    this._unbindKeyboard();
    this._stopGamepadPoll();
    this._removeSubOverlay();
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
  }

  _build() {
    if (this.container) return;

    this.container = document.createElement('div');
    this.container.id = 'pause-menu';
    this.container.style.cssText = `
      position: absolute; inset: 0; z-index: 2000;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      background: rgba(0, 0, 0, 0.65);
      backdrop-filter: blur(6px);
      font-family: 'Courier New', monospace;
    `;

    // Title
    const title = document.createElement('h2');
    title.textContent = 'PAUSED';
    title.style.cssText = `
      color: #ffdd44; font-size: clamp(24px, 5vw, 48px);
      text-shadow: 2px 2px 0 #aa6600, 0 0 16px rgba(255,221,68,0.3);
      letter-spacing: 4px; margin: 0 0 28px 0;
    `;
    this.container.appendChild(title);

    // Menu buttons
    const menuWrap = document.createElement('div');
    menuWrap.style.cssText = `
      display: flex; flex-direction: column;
      gap: 10px; align-items: center;
    `;

    this.menuButtons = {};
    PAUSE_ITEMS.forEach((key, i) => {
      const btn = document.createElement('button');
      btn.textContent = PAUSE_LABELS[key];
      btn.dataset.action = key;
      btn.style.cssText = `
        width: clamp(200px, 40vw, 300px);
        padding: 12px 20px;
        font-family: 'Courier New', monospace;
        font-size: clamp(14px, 2.2vw, 20px);
        font-weight: bold; color: #fff;
        background: rgba(30, 30, 60, 0.85);
        border: 2px solid #5588cc;
        border-radius: 10px; cursor: pointer;
        transition: all 0.15s;
        text-shadow: 1px 1px 2px #000;
        outline: none;
      `;

      btn.addEventListener('mouseenter', () => {
        this.selectedIndex = i;
        this._refreshSelection();
      });

      btn.addEventListener('click', () => this._selectAction(key));

      this.menuButtons[key] = btn;
      menuWrap.appendChild(btn);
    });

    this.container.appendChild(menuWrap);
    this.overlay.appendChild(this.container);
    this._refreshSelection();
  }

  _refreshSelection() {
    PAUSE_ITEMS.forEach((key, i) => {
      const btn = this.menuButtons[key];
      if (!btn) return;
      const selected = i === this.selectedIndex;
      btn.style.background = selected ? 'rgba(60, 80, 140, 0.9)' : 'rgba(30, 30, 60, 0.85)';
      btn.style.borderColor = selected ? '#ffdd44' : '#5588cc';
      btn.style.transform = selected ? 'scale(1.05)' : 'scale(1)';
      btn.style.boxShadow = selected ? '0 0 14px rgba(255,221,68,0.4)' : 'none';
    });
  }

  _selectAction(action) {
    // Soft blip on every menu selection — "Beats" Benny
    if (this.game.audio) {
      this.game.audio.play('menuSelect');
    }
    switch (action) {
      case 'resume':
        this.hide();
        break;
      case 'achievements':
        this.hide();
        if (this.game.achievementGallery) {
          this.game.achievementGallery.toggle();
        }
        break;
      case 'speed': {
        const speeds = [1, 2, 3];
        const curIdx = speeds.indexOf(this.game.gameSpeed);
        const nextSpeed = speeds[(curIdx + 1) % speeds.length];
        this.game.setGameSpeed(nextSpeed);
        // Update button label
        const speedBtn = this.menuButtons['speed'];
        if (speedBtn) speedBtn.textContent = `\u{23E9} Speed: ${nextSpeed}x`;
        break;
      }
      case 'saveGame':
        this._showSaveScreen();
        break;
      case 'loadGame':
        this._showLoadScreen();
        break;
      case 'controls':
        this._showControlsScreen();
        break;
      case 'settings':
        this._showSettingsScreen();
        break;
      case 'exitTitle':
        this._exitToTitle();
        break;
    }
  }

  // ── Sub-screens ──────────────────────────────────────────────

  _showSubOverlay(title, contentHTML, onMount) {
    this._removeSubOverlay();

    const backdrop = document.createElement('div');
    backdrop.style.cssText = `
      position: absolute; inset: 0; z-index: 2100;
      background: rgba(0, 0, 0, 0.5);
      display: flex; align-items: center; justify-content: center;
    `;

    const panel = document.createElement('div');
    panel.style.cssText = `
      background: rgba(20, 20, 50, 0.95);
      border: 2px solid #5588cc;
      border-radius: 16px; padding: 24px 28px;
      max-width: 90vw; max-height: 80vh;
      overflow-y: auto; color: #eee;
      font-family: 'Courier New', monospace;
      min-width: 280px;
    `;

    const heading = document.createElement('h2');
    heading.textContent = title;
    heading.style.cssText = `
      color: #ffdd44; font-size: clamp(18px, 3vw, 26px);
      text-align: center; margin: 0 0 16px 0;
      text-shadow: 2px 2px 0 #aa6600;
    `;
    panel.appendChild(heading);

    const content = document.createElement('div');
    content.innerHTML = contentHTML;
    panel.appendChild(content);

    const backBtn = document.createElement('button');
    backBtn.textContent = 'Back';
    backBtn.style.cssText = `
      display: block; margin: 20px auto 0;
      padding: 10px 28px; font-family: 'Courier New', monospace;
      font-size: 15px; font-weight: bold;
      color: #fff; background: rgba(80, 60, 40, 0.8);
      border: 2px solid #aa8844; border-radius: 8px;
      cursor: pointer; transition: all 0.15s;
    `;
    backBtn.addEventListener('click', () => this._removeSubOverlay());
    panel.appendChild(backBtn);

    backdrop.appendChild(panel);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this._removeSubOverlay();
    });

    this._subOverlay = backdrop;
    this.container.appendChild(backdrop);

    if (onMount) onMount(panel);
  }

  _removeSubOverlay() {
    if (this._subOverlay && this._subOverlay.parentNode) {
      this._subOverlay.parentNode.removeChild(this._subOverlay);
    }
    this._subOverlay = null;
  }

  _showSaveScreen() {
    const sm = this.game.saveManager;
    const slots = sm.getSlotList();

    let html = '<div style="display:flex; flex-direction:column; gap:8px;">';
    for (const { slot, info } of slots) {
      if (slot === 0) continue; // autosave slot — not manually writable
      const label = info
        ? `${info.name} — ${new Date(info.date).toLocaleDateString()} | $${info.coins} | ${info.buildingCount} bldgs`
        : `Slot ${slot} — Empty`;
      html += `
        <button class="pm-save-slot" data-slot="${slot}" style="
          padding: 10px 14px; text-align: left;
          font-family: 'Courier New', monospace; font-size: 13px;
          color: #ddd; background: rgba(30, 30, 60, 0.9);
          border: 2px solid #5588cc; border-radius: 8px;
          cursor: pointer; transition: all 0.15s;
        ">${label}</button>
      `;
    }
    html += '</div>';

    this._showSubOverlay('Save Game', html, (panel) => {
      for (const btn of panel.querySelectorAll('.pm-save-slot')) {
        btn.addEventListener('mouseenter', () => {
          btn.style.borderColor = '#ffdd44';
          btn.style.background = 'rgba(60, 80, 140, 0.9)';
        });
        btn.addEventListener('mouseleave', () => {
          btn.style.borderColor = '#5588cc';
          btn.style.background = 'rgba(30, 30, 60, 0.9)';
        });
        btn.addEventListener('click', () => {
          const slotIdx = Number(btn.dataset.slot);
          sm.save(slotIdx);
          btn.textContent = 'Saved!';
          btn.style.borderColor = '#44dd44';
          setTimeout(() => this._removeSubOverlay(), 600);
        });
      }
    });
  }

  _showLoadScreen() {
    const sm = this.game.saveManager;
    const slots = sm.getSlotList();
    const filled = slots.filter(s => s.info !== null);

    let html;
    if (filled.length === 0) {
      html = '<div style="color:#888; font-size:16px; text-align:center;">No saved games found.</div>';
    } else {
      html = '<div style="display:flex; flex-direction:column; gap:8px;">';
      for (const { slot, info } of filled) {
        const date = info.date ? new Date(info.date).toLocaleDateString() : '???';
        html += `
          <button class="pm-load-slot" data-slot="${slot}" style="
            padding: 10px 14px; text-align: left;
            font-family: 'Courier New', monospace; font-size: 13px;
            color: #ddd; background: rgba(30, 30, 60, 0.9);
            border: 2px solid #5588cc; border-radius: 8px;
            cursor: pointer; transition: all 0.15s;
          ">
            <div style="font-weight:bold; color:#ffdd44;">${info.name}</div>
            <div style="color:#aaa; margin-top:3px;">${date} | $${info.coins} | ${info.buildingCount} bldgs</div>
          </button>
        `;
      }
      html += '</div>';
    }

    this._showSubOverlay('Load Game', html, (panel) => {
      for (const btn of panel.querySelectorAll('.pm-load-slot')) {
        btn.addEventListener('mouseenter', () => {
          btn.style.borderColor = '#ffdd44';
          btn.style.background = 'rgba(60, 80, 140, 0.9)';
        });
        btn.addEventListener('mouseleave', () => {
          btn.style.borderColor = '#5588cc';
          btn.style.background = 'rgba(30, 30, 60, 0.9)';
        });
        btn.addEventListener('click', () => {
          const slotIdx = Number(btn.dataset.slot);
          this.game.loadGame(slotIdx);
          this._removeSubOverlay();
          this.hide();
        });
      }
    });
  }

  _showControlsScreen() {
    this._showSubOverlay('Controls', `
      <div style="text-align:left; line-height:2; font-size:clamp(12px, 1.8vw, 16px);">
        <div style="color:#ffdd44; margin-bottom:6px;">Mouse / Keyboard</div>
        <div>Click — Place / Upgrade</div>
        <div>Right-drag — Pan camera</div>
        <div>Scroll — Zoom</div>
        <div>Escape — Pause</div>
        <div style="color:#ffdd44; margin-top:12px; margin-bottom:6px;">Gamepad</div>
        <div>D-Pad / Left Stick — Cursor</div>
        <div>Cross (X) — Place / Upgrade</div>
        <div>L1 / R1 — Cycle type</div>
        <div>Options — Pause</div>
      </div>
    `);
  }

  _showSettingsScreen() {
    const audio = this.game.audio;
    const musicOn = audio ? audio.musicEnabled : true;
    const sfxOn = audio ? audio.sfxEnabled : true;

    this._showSubOverlay('Settings', `
      <div style="display:flex; flex-direction:column; gap:12px; align-items:center;">
        <button id="pm-music" style="${this._toggleStyle(musicOn)}">Music: ${musicOn ? 'ON' : 'OFF'}</button>
        <button id="pm-sfx" style="${this._toggleStyle(sfxOn)}">SFX: ${sfxOn ? 'ON' : 'OFF'}</button>
      </div>
    `, (panel) => {
      const mBtn = panel.querySelector('#pm-music');
      const sBtn = panel.querySelector('#pm-sfx');
      if (mBtn && audio) {
        mBtn.addEventListener('click', () => {
          const on = audio.toggleMusic();
          mBtn.textContent = `Music: ${on ? 'ON' : 'OFF'}`;
          mBtn.style.cssText = this._toggleStyle(on);
        });
      }
      if (sBtn && audio) {
        sBtn.addEventListener('click', () => {
          const on = audio.toggleSFX();
          sBtn.textContent = `SFX: ${on ? 'ON' : 'OFF'}`;
          sBtn.style.cssText = this._toggleStyle(on);
        });
      }
    });
  }

  _toggleStyle(on) {
    return `
      width: 180px; padding: 10px 16px;
      font-family: 'Courier New', monospace;
      font-size: 16px; font-weight: bold;
      color: ${on ? '#ffdd44' : '#666'};
      background: rgba(30, 30, 60, 0.9);
      border: 2px solid ${on ? '#ffdd44' : '#444'};
      border-radius: 8px; cursor: pointer;
      transition: all 0.15s;
    `;
  }

  _exitToTitle() {
    // Save before leaving
    this.game.saveManager.save(0);
    this.hide();
    // Reload page to return to title screen
    window.location.reload();
  }

  // ── Keyboard ─────────────────────────────────────────────────

  _bindKeyboard() {
    this._keyHandler = (e) => {
      if (this._subOverlay) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this._removeSubOverlay();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        this.hide();
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        this.selectedIndex = (this.selectedIndex - 1 + PAUSE_ITEMS.length) % PAUSE_ITEMS.length;
        this._refreshSelection();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        this.selectedIndex = (this.selectedIndex + 1) % PAUSE_ITEMS.length;
        this._refreshSelection();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this._selectAction(PAUSE_ITEMS[this.selectedIndex]);
      }
    };
    window.addEventListener('keydown', this._keyHandler);
  }

  _unbindKeyboard() {
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
  }

  // ── Gamepad ──────────────────────────────────────────────────

  _startGamepadPoll() {
    this._gamepadPollId = setInterval(() => this._pollGamepad(), GAMEPAD_POLL_MS);
  }

  _stopGamepadPoll() {
    if (this._gamepadPollId !== null) {
      clearInterval(this._gamepadPollId);
      this._gamepadPollId = null;
    }
  }

  _pollGamepad() {
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of gamepads) {
      if (!gp) continue;
      const now = performance.now();
      if (now - this._lastNavTime < GAMEPAD_NAV_COOLDOWN_MS) return;

      const up = gp.buttons[12]?.pressed || gp.axes[1] < -0.5;
      const down = gp.buttons[13]?.pressed || gp.axes[1] > 0.5;
      const confirm = gp.buttons[0]?.pressed;
      const back = gp.buttons[1]?.pressed; // Circle = back

      if (this._subOverlay) {
        if (back) {
          this._removeSubOverlay();
          this._lastNavTime = now;
        }
        return;
      }

      if (up) {
        this.selectedIndex = (this.selectedIndex - 1 + PAUSE_ITEMS.length) % PAUSE_ITEMS.length;
        this._refreshSelection();
        this._lastNavTime = now;
      } else if (down) {
        this.selectedIndex = (this.selectedIndex + 1) % PAUSE_ITEMS.length;
        this._refreshSelection();
        this._lastNavTime = now;
      } else if (confirm) {
        this._selectAction(PAUSE_ITEMS[this.selectedIndex]);
        this._lastNavTime = now;
      } else if (back) {
        this.hide();
        this._lastNavTime = now;
      }
    }
  }
}
