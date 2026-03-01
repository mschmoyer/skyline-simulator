/**
 * TitleScreen — DOM-based title screen with animated skyline, menu buttons,
 * and gamepad navigation. Lives inside #ui-overlay. — Mia
 */

const MENU_ITEMS = ['newGame', 'loadGame', 'controls', 'settings'];

const MENU_LABELS = {
  newGame: 'New Game',
  loadGame: 'Load Game',
  controls: 'Controls',
  settings: 'Settings',
};

// Pixel-art building silhouette data: [x%, width%, height%]
const SKYLINE_BUILDINGS = [
  [2, 5, 22], [8, 4, 35], [13, 6, 28], [20, 3, 45],
  [24, 5, 30], [30, 4, 55], [35, 6, 25], [42, 3, 40],
  [46, 5, 60], [52, 4, 32], [57, 7, 38], [65, 3, 50],
  [69, 5, 27], [75, 4, 42], [80, 6, 35], [87, 3, 48],
  [91, 5, 30], [97, 3, 20],
];

// Window pattern constants
const WINDOW_SIZE = 3;
const WINDOW_GAP = 5;
const WINDOW_MARGIN = 2;

// Star field constants
const STAR_COUNT = 60;
const STAR_TWINKLE_SPEED = 2;

// Parallax scroll speed (pixels per second)
const PARALLAX_SPEED = 12;

// Gamepad polling interval (ms)
const GAMEPAD_POLL_MS = 16;
const GAMEPAD_NAV_COOLDOWN_MS = 200;

export class TitleScreen {
  constructor(overlay) {
    this.overlay = overlay;
    this.container = null;
    this.menuButtons = {};
    this.selectedIndex = 0;
    this._onSelect = null;
    this._gamepadPollId = null;
    this._lastNavTime = 0;
    this._animId = null;
    this._keyHandler = null;
  }

  /**
   * Show the title screen. Returns a promise that resolves with the
   * selected menu action: 'newGame' | 'loadGame' | 'controls' | 'settings'
   */
  show() {
    return new Promise((resolve) => {
      this._onSelect = resolve;
      this._build();
      this._startGamepadPoll();
      this._bindKeyboard();
    });
  }

  hide() {
    this._stopGamepadPoll();
    this._unbindKeyboard();
    if (this._animId) {
      cancelAnimationFrame(this._animId);
      this._animId = null;
    }
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
  }

  // ── Build DOM ──────────────────────────────────────────────────

  _build() {
    this.container = document.createElement('div');
    this.container.id = 'title-screen';
    this.container.style.cssText = `
      position: absolute; inset: 0; z-index: 1000;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      font-family: 'Courier New', monospace;
      overflow: hidden;
    `;

    // Gradient sky background
    const sky = document.createElement('div');
    sky.style.cssText = `
      position: absolute; inset: 0;
      background: linear-gradient(180deg,
        #0a0a2e 0%, #1a1a4e 30%, #2a2a6e 50%,
        #3a2a5e 65%, #6a3a4e 80%, #aa5533 92%, #dd7733 100%);
    `;
    this.container.appendChild(sky);

    // Canvas for animated skyline + stars
    this._skylineCanvas = document.createElement('canvas');
    this._skylineCanvas.style.cssText = `
      position: absolute; bottom: 0; left: 0;
      width: 100%; height: 40%;
      image-rendering: pixelated;
      image-rendering: crisp-edges;
    `;
    this.container.appendChild(this._skylineCanvas);

    // Title
    const titleWrap = document.createElement('div');
    titleWrap.style.cssText = `
      position: relative; z-index: 2;
      text-align: center; margin-bottom: 40px;
    `;

    const title = document.createElement('h1');
    title.textContent = 'SKYLINE SIMULATOR';
    title.style.cssText = `
      font-size: clamp(28px, 6vw, 64px);
      font-weight: bold;
      color: #ffdd44;
      text-shadow:
        3px 3px 0 #aa6600,
        0 0 20px rgba(255, 221, 68, 0.4),
        0 0 40px rgba(255, 221, 68, 0.2);
      letter-spacing: 4px;
      margin: 0;
      animation: titlePulse 3s ease-in-out infinite;
    `;
    titleWrap.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = 'Build Your Dream City!';
    subtitle.style.cssText = `
      font-size: clamp(12px, 2vw, 20px);
      color: #aaccff;
      margin-top: 8px;
      text-shadow: 1px 1px 4px #000;
      letter-spacing: 2px;
    `;
    titleWrap.appendChild(subtitle);
    this.container.appendChild(titleWrap);

    // Menu buttons
    const menuWrap = document.createElement('div');
    menuWrap.style.cssText = `
      position: relative; z-index: 2;
      display: flex; flex-direction: column;
      gap: 12px; align-items: center;
    `;

    MENU_ITEMS.forEach((key, i) => {
      const btn = document.createElement('button');
      btn.textContent = MENU_LABELS[key];
      btn.dataset.action = key;
      btn.style.cssText = `
        width: clamp(200px, 40vw, 320px);
        padding: 14px 24px;
        font-family: 'Courier New', monospace;
        font-size: clamp(16px, 2.5vw, 22px);
        font-weight: bold;
        color: #fff;
        background: rgba(30, 30, 60, 0.8);
        border: 3px solid #5588cc;
        border-radius: 12px;
        cursor: pointer;
        transition: all 0.15s;
        text-shadow: 1px 1px 2px #000;
        backdrop-filter: blur(4px);
        outline: none;
      `;

      btn.addEventListener('mouseenter', () => {
        this.selectedIndex = i;
        this._refreshSelection();
      });

      btn.addEventListener('click', () => {
        this._selectAction(key);
      });

      this.menuButtons[key] = btn;
      menuWrap.appendChild(btn);
    });

    this.container.appendChild(menuWrap);

    // CSS animation keyframes
    const style = document.createElement('style');
    style.textContent = `
      @keyframes titlePulse {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.02); }
      }
    `;
    this.container.appendChild(style);

    this.overlay.appendChild(this.container);

    // Initialize and start skyline animation
    this._initSkylineCanvas();
    this._refreshSelection();
  }

  // ── Animated skyline canvas ────────────────────────────────────

  _initSkylineCanvas() {
    const canvas = this._skylineCanvas;
    // Use a fixed pixel resolution for the pixel-art look
    canvas.width = 320;
    canvas.height = 128;
    this._scrollOffset = 0;

    // Pre-generate star positions
    this._stars = [];
    for (let i = 0; i < STAR_COUNT; i++) {
      this._stars.push({
        x: Math.random() * 320,
        y: Math.random() * 80,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this._lastFrameTime = performance.now();
    this._animateSkyline();
  }

  _animateSkyline() {
    const now = performance.now();
    const dt = (now - this._lastFrameTime) / 1000;
    this._lastFrameTime = now;

    this._scrollOffset += PARALLAX_SPEED * dt;
    if (this._scrollOffset >= 320) this._scrollOffset -= 320;

    const ctx = this._skylineCanvas.getContext('2d');
    const W = 320;
    const H = 128;

    ctx.clearRect(0, 0, W, H);

    // Draw twinkling stars
    for (const star of this._stars) {
      const alpha = 0.3 + 0.7 * Math.abs(Math.sin(star.phase + now / 1000 * STAR_TWINKLE_SPEED));
      ctx.fillStyle = `rgba(255, 255, 220, ${alpha})`;
      ctx.fillRect(Math.floor(star.x), Math.floor(star.y), 1, 1);
    }

    // Draw skyline buildings (two passes for seamless scroll)
    this._drawSkylinePass(ctx, W, H, -this._scrollOffset);
    this._drawSkylinePass(ctx, W, H, -this._scrollOffset + W);

    this._animId = requestAnimationFrame(() => this._animateSkyline());
  }

  _drawSkylinePass(ctx, W, H, offsetX) {
    const groundY = H - 4;

    // Ground line
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(Math.floor(offsetX), groundY, W, H - groundY);

    for (const [xPct, wPct, hPct] of SKYLINE_BUILDINGS) {
      const bx = Math.floor(offsetX + (xPct / 100) * W);
      const bw = Math.floor((wPct / 100) * W);
      const bh = Math.floor((hPct / 100) * (H * 0.7));
      const by = groundY - bh;

      // Building body
      ctx.fillStyle = '#1a1a3e';
      ctx.fillRect(bx, by, bw, bh);

      // Building outline highlight
      ctx.fillStyle = '#2a2a5e';
      ctx.fillRect(bx, by, bw, 1);
      ctx.fillRect(bx, by, 1, bh);

      // Lit windows
      for (let wy = by + WINDOW_MARGIN + 1; wy < groundY - WINDOW_GAP; wy += WINDOW_GAP) {
        for (let wx = bx + WINDOW_MARGIN; wx < bx + bw - WINDOW_MARGIN; wx += WINDOW_GAP) {
          // Some windows are lit, some dark — deterministic based on position
          const lit = ((wx * 7 + wy * 13) % 5) > 1;
          ctx.fillStyle = lit ? '#ffdd66' : '#111122';
          ctx.fillRect(wx, wy, WINDOW_SIZE, WINDOW_SIZE);
        }
      }
    }
  }

  // ── Selection highlight ────────────────────────────────────────

  _refreshSelection() {
    MENU_ITEMS.forEach((key, i) => {
      const btn = this.menuButtons[key];
      const selected = i === this.selectedIndex;
      btn.style.background = selected
        ? 'rgba(60, 80, 140, 0.9)'
        : 'rgba(30, 30, 60, 0.8)';
      btn.style.borderColor = selected ? '#ffdd44' : '#5588cc';
      btn.style.transform = selected ? 'scale(1.05)' : 'scale(1)';
      btn.style.boxShadow = selected
        ? '0 0 16px rgba(255, 221, 68, 0.4)'
        : 'none';
    });
  }

  _selectAction(action) {
    if (this._onSelect) {
      const cb = this._onSelect;
      this._onSelect = null;
      cb(action);
    }
  }

  // ── Keyboard navigation ────────────────────────────────────────

  _bindKeyboard() {
    this._keyHandler = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        this.selectedIndex = (this.selectedIndex - 1 + MENU_ITEMS.length) % MENU_ITEMS.length;
        this._refreshSelection();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        this.selectedIndex = (this.selectedIndex + 1) % MENU_ITEMS.length;
        this._refreshSelection();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this._selectAction(MENU_ITEMS[this.selectedIndex]);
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

  // ── Gamepad navigation (DualSense / standard) ──────────────────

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

      // D-pad up (button 12) or left stick up
      const up = gp.buttons[12]?.pressed || gp.axes[1] < -0.5;
      // D-pad down (button 13) or left stick down
      const down = gp.buttons[13]?.pressed || gp.axes[1] > 0.5;
      // Cross / A button (button 0)
      const confirm = gp.buttons[0]?.pressed;

      if (up) {
        this.selectedIndex = (this.selectedIndex - 1 + MENU_ITEMS.length) % MENU_ITEMS.length;
        this._refreshSelection();
        this._lastNavTime = now;
      } else if (down) {
        this.selectedIndex = (this.selectedIndex + 1) % MENU_ITEMS.length;
        this._refreshSelection();
        this._lastNavTime = now;
      } else if (confirm) {
        this._selectAction(MENU_ITEMS[this.selectedIndex]);
        this._lastNavTime = now;
      }
    }
  }

  // ── Sub-screens (Controls, Settings) ───────────────────────────

  showControlsOverlay() {
    return this._showOverlay('Controls', `
      <div style="text-align:left; line-height:2; font-size:clamp(13px, 2vw, 18px);">
        <div style="color:#ffdd44; font-size:1.1em; margin-bottom:8px;">Keyboard</div>
        <div>Click grid cell — Place building</div>
        <div>Click building — Upgrade</div>
        <div>Right-drag / Middle-drag — Pan camera</div>
        <div>Scroll wheel — Zoom in/out</div>
        <div style="color:#ffdd44; font-size:1.1em; margin-top:16px; margin-bottom:8px;">Gamepad (DualSense)</div>
        <div>Left Stick / D-Pad — Move cursor</div>
        <div>Cross (X) — Place / Upgrade</div>
        <div>L1 / R1 — Cycle building type</div>
        <div>L2 / R2 — Zoom in/out</div>
        <div>Right Stick — Pan camera</div>
      </div>
    `);
  }

  showSettingsOverlay(audioManager) {
    const musicOn = audioManager ? audioManager.musicEnabled : true;
    const sfxOn = audioManager ? audioManager.sfxEnabled : true;

    return this._showOverlay('Settings', `
      <div style="display:flex; flex-direction:column; gap:16px; align-items:center;">
        <button id="ts-music-toggle" style="${this._toggleBtnStyle(musicOn)}">
          Music: ${musicOn ? 'ON' : 'OFF'}
        </button>
        <button id="ts-sfx-toggle" style="${this._toggleBtnStyle(sfxOn)}">
          SFX: ${sfxOn ? 'ON' : 'OFF'}
        </button>
      </div>
    `, (panel) => {
      const musicBtn = panel.querySelector('#ts-music-toggle');
      const sfxBtn = panel.querySelector('#ts-sfx-toggle');

      if (musicBtn && audioManager) {
        musicBtn.addEventListener('click', () => {
          const on = audioManager.toggleMusic();
          musicBtn.textContent = `Music: ${on ? 'ON' : 'OFF'}`;
          musicBtn.style.cssText = this._toggleBtnStyle(on);
        });
      }
      if (sfxBtn && audioManager) {
        sfxBtn.addEventListener('click', () => {
          const on = audioManager.toggleSFX();
          sfxBtn.textContent = `SFX: ${on ? 'ON' : 'OFF'}`;
          sfxBtn.style.cssText = this._toggleBtnStyle(on);
        });
      }
    });
  }

  _toggleBtnStyle(on) {
    return `
      width: 200px; padding: 12px 20px;
      font-family: 'Courier New', monospace;
      font-size: 18px; font-weight: bold;
      color: ${on ? '#ffdd44' : '#666'};
      background: rgba(30, 30, 60, 0.9);
      border: 2px solid ${on ? '#ffdd44' : '#444'};
      border-radius: 8px; cursor: pointer;
      transition: all 0.15s;
    `;
  }

  showLoadGameOverlay() {
    // Read save slots directly from localStorage (SaveManager not yet created)
    const slots = [];
    for (let i = 0; i < 6; i++) {
      try {
        const raw = localStorage.getItem('skyline_save_' + i);
        if (!raw) continue;
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') continue;
        slots.push({
          id: i,
          name: data.slotName || (i === 0 ? 'Autosave' : `Save ${i}`),
          date: data.date || 0,
          coins: typeof data.coins === 'number' ? data.coins : 0,
          buildingCount: Array.isArray(data.buildings) ? data.buildings.length : 0,
        });
      } catch (_e) {
        // Skip corrupt slots
      }
    }

    let html;
    if (slots.length === 0) {
      html = `<div style="color:#888; font-size:18px; text-align:center;">No saved games found.</div>`;
    } else {
      html = '<div style="display:flex; flex-direction:column; gap:10px; max-height:300px; overflow-y:auto;">';
      for (const slot of slots) {
        const date = slot.date ? new Date(slot.date).toLocaleDateString() : '???';
        const coins = slot.coins ?? '?';
        const buildings = slot.buildingCount ?? '?';
        html += `
          <button class="ts-save-slot" data-slot="${slot.id}" style="
            padding: 12px 16px; text-align: left;
            font-family: 'Courier New', monospace; font-size: 14px;
            color: #ddd; background: rgba(30, 30, 60, 0.9);
            border: 2px solid #5588cc; border-radius: 8px;
            cursor: pointer; transition: all 0.15s;
          ">
            <div style="font-size:16px; font-weight:bold; color:#ffdd44;">${slot.name}</div>
            <div style="color:#aaa; margin-top:4px;">${date} | Coins: ${coins} | Buildings: ${buildings}</div>
          </button>
        `;
      }
      html += '</div>';
    }

    return new Promise((resolve) => {
      this._showOverlay('Load Game', html, (panel) => {
        const slotBtns = panel.querySelectorAll('.ts-save-slot');
        for (const btn of slotBtns) {
          btn.addEventListener('mouseenter', () => {
            btn.style.borderColor = '#ffdd44';
            btn.style.background = 'rgba(60, 80, 140, 0.9)';
          });
          btn.addEventListener('mouseleave', () => {
            btn.style.borderColor = '#5588cc';
            btn.style.background = 'rgba(30, 30, 60, 0.9)';
          });
          btn.addEventListener('click', () => {
            resolve(btn.dataset.slot);
          });
        }
      }).then(() => {
        // Overlay closed without selecting a slot
        resolve(null);
      });
    });
  }

  /**
   * Generic overlay panel with title, content HTML, and a Back button.
   * Returns a promise that resolves when the panel is closed.
   */
  _showOverlay(title, contentHTML, onMount) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.style.cssText = `
        position: absolute; inset: 0; z-index: 1100;
        background: rgba(0, 0, 0, 0.7);
        display: flex; align-items: center; justify-content: center;
        backdrop-filter: blur(4px);
      `;

      const panel = document.createElement('div');
      panel.style.cssText = `
        background: rgba(20, 20, 50, 0.95);
        border: 2px solid #5588cc;
        border-radius: 16px; padding: 28px 32px;
        max-width: 90vw; max-height: 80vh;
        overflow-y: auto; color: #eee;
        font-family: 'Courier New', monospace;
        min-width: 280px;
      `;

      const heading = document.createElement('h2');
      heading.textContent = title;
      heading.style.cssText = `
        color: #ffdd44; font-size: clamp(18px, 3vw, 28px);
        text-align: center; margin: 0 0 20px 0;
        text-shadow: 2px 2px 0 #aa6600;
      `;
      panel.appendChild(heading);

      const content = document.createElement('div');
      content.innerHTML = contentHTML;
      panel.appendChild(content);

      const backBtn = document.createElement('button');
      backBtn.textContent = 'Back';
      backBtn.style.cssText = `
        display: block; margin: 24px auto 0;
        padding: 10px 32px; font-family: 'Courier New', monospace;
        font-size: 16px; font-weight: bold;
        color: #fff; background: rgba(80, 60, 40, 0.8);
        border: 2px solid #aa8844; border-radius: 8px;
        cursor: pointer; transition: all 0.15s;
      `;
      backBtn.addEventListener('mouseenter', () => {
        backBtn.style.background = 'rgba(120, 90, 60, 0.9)';
      });
      backBtn.addEventListener('mouseleave', () => {
        backBtn.style.background = 'rgba(80, 60, 40, 0.8)';
      });
      backBtn.addEventListener('click', () => {
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        resolve();
      });
      panel.appendChild(backBtn);

      backdrop.appendChild(panel);

      // Close on backdrop click (outside panel)
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          resolve();
        }
      });

      // ESC to close
      const escHandler = (e) => {
        if (e.key === 'Escape') {
          window.removeEventListener('keydown', escHandler);
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          resolve();
        }
      };
      window.addEventListener('keydown', escHandler);

      this.container.appendChild(backdrop);

      if (onMount) onMount(panel);
    });
  }
}
