/**
 * GamepadHandler - PS5 DualSense controller support via the Gamepad API.
 * Designed for a 4-year-old: dead simple controls.
 *
 * DualSense button mapping (standard layout):
 *   0 = X (Cross)       - Place / Upgrade
 *   1 = Circle           - Cancel / Deselect
 *   2 = Square            - Cycle game speed (1x/2x/3x)
 *   3 = Triangle          - Cycle building type forward
 *   4 = L1                - Cycle building type backward
 *   5 = R1                - Cycle building type forward
 *   6 = L2                - Zoom out camera
 *   7 = R2                - Zoom in camera
 *   8 = Share             (unused)
 *   9 = Options           - Toggle music on/off
 *  10 = L3                (unused)
 *  11 = R3                (unused)
 *  12 = D-pad Up
 *  13 = D-pad Down
 *  14 = D-pad Left
 *  15 = D-pad Right
 *  16 = PS button         - Toggle Zen mode (hide all UI)
 *  17 = Touchpad click    (unused)
 *
 * Axes:
 *   0 = Left stick horizontal (-1 left, +1 right)
 *   1 = Left stick vertical   (-1 up,   +1 down)
 *   2 = Right stick horizontal (-1 left, +1 right) - Pan camera
 *   3 = Right stick vertical   (-1 up,   +1 down)  - Pan camera
 */

import { BUILDING_CONFIGS } from './building.js';

export class GamepadHandler {
  constructor(game) {
    this.game = game;

    // Cursor position on the grid (integers)
    this.cursorX = Math.floor(game.grid.width / 2);
    this.cursorY = Math.floor(game.grid.height / 2);
    this.cursorActive = false; // becomes true when a gamepad is used

    // Connected gamepads (index -> Gamepad reference is stale, we re-query each frame)
    this.connectedIndices = new Set();

    // Previous frame button states for edge-detection (pressed this frame only)
    this.prevButtons = {};

    // Stick / d-pad repeat movement
    this.moveRepeatDelay = 0.28; // seconds before first repeat
    this.moveRepeatRate = 0.12;  // seconds between repeats
    this.moveTimer = 0;
    this.moveHeld = false;
    this.lastMoveDir = null; // {dx, dy}

    // Building types now driven by unlock tiers — Sam
    this.buildingTypes = null; // populated dynamically from game.getUnlockedBuildings()

    // Visual cursor animation
    this.cursorAnimTime = 0;

    // Notification state
    this.notification = null;
    this.notificationTimer = 0;

    // Zen mode — hides all UI for clean screenshots
    this.zenMode = false;

    // Income rumble tracking
    this._lastCoins = game.coins;

    // Listen for connect / disconnect
    window.addEventListener('gamepadconnected', (e) => this._onConnected(e));
    window.addEventListener('gamepaddisconnected', (e) => this._onDisconnected(e));
  }

  // ───────── Connection events ─────────

  _onConnected(e) {
    this.connectedIndices.add(e.gamepad.index);
    this.prevButtons[e.gamepad.index] = new Array(18).fill(false);
    this.cursorActive = true;

    // Ensure a building type is selected so the kid can place immediately
    if (!this.game.selectedBuildingType) {
      this.game.selectedBuildingType = 'house';
    }

    this._showNotification('\uD83C\uDFAE Controller Connected!');
    console.log(`Gamepad connected: ${e.gamepad.id}`);
  }

  _onDisconnected(e) {
    this.connectedIndices.delete(e.gamepad.index);
    delete this.prevButtons[e.gamepad.index];

    if (this.connectedIndices.size === 0) {
      this._showNotification('\uD83C\uDFAE Controller Disconnected');
    }
    console.log(`Gamepad disconnected: ${e.gamepad.id}`);
  }

  // ───────── Notification banner ─────────

  _showNotification(text) {
    this.notification = text;
    this.notificationTimer = 2.5; // seconds to display
  }

  // ───────── Haptic feedback helpers ─────────

  _vibrate(gamepad, durationMs, weakMag, strongMag) {
    if (!gamepad) return;
    const actuator = gamepad.vibrationActuator;
    if (actuator && actuator.playEffect) {
      actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: weakMag,
        strongMagnitude: strongMag,
      }).catch(() => { /* ignore unsupported */ });
    }
  }

  _hapticCursorMove(gamepad) {
    this._vibrate(gamepad, 40, 0.08, 0.04);
  }

  _hapticPlace(gamepad) {
    this._vibrate(gamepad, 120, 0.6, 0.8);
  }

  _hapticUpgrade(gamepad) {
    // Rising double-pulse
    this._vibrate(gamepad, 80, 0.3, 0.3);
    setTimeout(() => this._vibrate(gamepad, 100, 0.7, 0.9), 100);
  }

  _hapticCancel(gamepad) {
    this._vibrate(gamepad, 60, 0.15, 0.1);
  }

  _hapticIncome(gamepad) {
    this._vibrate(gamepad, 400, 0.12, 0.06);
  }

  // ───────── Polling (called every frame) ─────────

  update(dt) {
    // Advance cursor animation
    this.cursorAnimTime += dt;

    // Advance notification timer
    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) {
        this.notification = null;
      }
    }

    // Detect income collection for gentle rumble
    if (this.game.coins !== this._lastCoins) {
      const gained = this.game.coins - this._lastCoins;
      if (gained > 0) {
        // Income was collected - gentle rumble on first connected gamepad
        const gp = this._getFirstGamepad();
        if (gp) this._hapticIncome(gp);
      }
      this._lastCoins = this.game.coins;
    }

    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    if (!gamepads) return;

    for (const idx of this.connectedIndices) {
      const gp = gamepads[idx];
      if (!gp) continue;
      this._processGamepad(gp, dt);
    }
  }

  _getFirstGamepad() {
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const idx of this.connectedIndices) {
      if (gamepads[idx]) return gamepads[idx];
    }
    return null;
  }

  _processGamepad(gp, dt) {
    const prev = this.prevButtons[gp.index] || new Array(18).fill(false);
    const curr = gp.buttons.map(b => b.pressed);

    // Helper: true only on the frame the button transitions to pressed
    const justPressed = (i) => curr[i] && !prev[i];

    // ── Movement (left stick + d-pad) ──
    const deadzone = 0.35;
    let dx = 0;
    let dy = 0;

    // Left stick
    const lx = gp.axes[0] || 0;
    const ly = gp.axes[1] || 0;
    if (Math.abs(lx) > deadzone) dx = Math.sign(lx);
    if (Math.abs(ly) > deadzone) dy = Math.sign(ly);

    // D-pad overrides stick
    if (curr[12]) dy = -1; // Up
    if (curr[13]) dy = 1;  // Down
    if (curr[14]) dx = -1; // Left
    if (curr[15]) dx = 1;  // Right

    if (dx !== 0 || dy !== 0) {
      const dirKey = `${dx},${dy}`;
      if (!this.moveHeld || dirKey !== this.lastMoveDir) {
        // Fresh direction press
        this._moveCursor(dx, dy, gp);
        this.moveHeld = true;
        this.moveTimer = this.moveRepeatDelay;
        this.lastMoveDir = dirKey;
      } else {
        // Held down - repeat
        this.moveTimer -= dt;
        if (this.moveTimer <= 0) {
          this._moveCursor(dx, dy, gp);
          this.moveTimer = this.moveRepeatRate;
        }
      }
    } else {
      this.moveHeld = false;
      this.lastMoveDir = null;
      this.moveTimer = 0;
    }

    // ── X button (index 0): Place or Upgrade ──
    if (justPressed(0)) {
      this._actionPlace(gp);
    }

    // ── Circle (index 1): Cancel / Deselect ──
    if (justPressed(1)) {
      this.game.selectedBuildingType = null;
      this._hapticCancel(gp);
    }

    // ── Square (index 2): Cycle game speed — Mia ──
    if (justPressed(2)) {
      const speeds = [1, 2, 3];
      const curIdx = speeds.indexOf(this.game.gameSpeed);
      const nextSpeed = speeds[(curIdx + 1) % speeds.length];
      this.game.setGameSpeed(nextSpeed);
      this._showNotification(`\u{23E9} Speed ${nextSpeed}x`);
      this._hapticCursorMove(gp);
    }

    // ── Triangle (index 3): Cycle building type forward ──
    if (justPressed(3)) {
      this._cycleBuildingType(1);
      this._hapticCursorMove(gp);
    }

    // ── L1 (index 4): Cycle building type backward ──
    if (justPressed(4)) {
      this._cycleBuildingType(-1);
      this._hapticCursorMove(gp);
    }

    // ── R1 (index 5): Cycle building type forward ──
    if (justPressed(5)) {
      this._cycleBuildingType(1);
      this._hapticCursorMove(gp);
    }

    // ── Options (index 9): Toggle pause menu — "Ship It" Sam ──
    if (justPressed(9)) {
      if (this.game.pauseMenu) {
        this.game.pauseMenu.toggle();
      }
    }

    // ── L3 (index 10): Rotate view left — "Juice" Jenny ──
    if (justPressed(10) && this.game.camera) {
      this.game.camera.rotateLeft();
      this.game.audio.play('viewRotate');
      this._hapticCursorMove(gp);
    }

    // ── R3 (index 11): Rotate view right — "Juice" Jenny ──
    if (justPressed(11) && this.game.camera) {
      this.game.camera.rotateRight();
      this.game.audio.play('viewRotate');
      this._hapticCursorMove(gp);
    }

    // ── PS button (index 16): Toggle Zen mode ──
    if (justPressed(16)) {
      this._toggleZenMode();
    }

    // ── Right stick: pan camera ── "Lint" Linda
    const camera = this.game.camera;
    if (camera) {
      const rx = gp.axes[2] || 0;
      const ry = gp.axes[3] || 0;
      const camDeadzone = 0.2;
      const panSpeed = 400; // pixels per second
      if (Math.abs(rx) > camDeadzone || Math.abs(ry) > camDeadzone) {
        const panX = (Math.abs(rx) > camDeadzone ? rx : 0) * panSpeed * dt;
        const panY = (Math.abs(ry) > camDeadzone ? ry : 0) * panSpeed * dt;
        camera.pan(panX, panY);
      }

      // ── L2 (index 6): Zoom out / R2 (index 7): Zoom in ── "Lint" Linda
      const l2 = gp.buttons[6] ? gp.buttons[6].value : 0;
      const r2 = gp.buttons[7] ? gp.buttons[7].value : 0;
      if (l2 > 0.1) {
        camera.setZoom(camera.targetZoom - l2 * dt * 0.8);
      }
      if (r2 > 0.1) {
        camera.setZoom(camera.targetZoom + r2 * dt * 0.8);
      }
    }

    // Save current as previous
    this.prevButtons[gp.index] = curr;
  }

  // ───────── Actions ─────────

  _moveCursor(dx, dy, gp) {
    const newX = Math.max(0, Math.min(this.game.grid.width - 1, this.cursorX + dx));
    const newY = Math.max(0, Math.min(this.game.grid.height - 1, this.cursorY + dy));

    if (newX !== this.cursorX || newY !== this.cursorY) {
      this.cursorX = newX;
      this.cursorY = newY;
      this.cursorActive = true;
      this._hapticCursorMove(gp);

      // Sync with input handler so the renderer hover highlight works too
      this.game.input.hoveredCell = { gridX: this.cursorX, gridY: this.cursorY };
    }
  }

  _actionPlace(gp) {
    const gx = this.cursorX;
    const gy = this.cursorY;

    // Check for gift box first — X button collects it! — "Buttons" Boris
    if (this.game.giftBox && this.game.giftBox.tryCollect(gx, gy)) {
      this._hapticPlace(gp);
      return;
    }

    const existing = this.game.grid.getBuilding(gx, gy);

    if (existing) {
      const ok = this.game.upgradeBuilding(gx, gy);
      if (ok) {
        this._hapticUpgrade(gp);
      } else {
        this.game.audio.play('error');
      }
    } else if (this.game.selectedBuildingType) {
      const ok = this.game.placeBuilding(gx, gy, this.game.selectedBuildingType);
      if (ok) {
        this._hapticPlace(gp);
      } else {
        this.game.audio.play('error');
      }
    } else {
      // No building type selected - auto-select house for the kid
      this.game.selectedBuildingType = 'house';
      const ok = this.game.placeBuilding(gx, gy, 'house');
      if (ok) {
        this._hapticPlace(gp);
      }
    }
  }

  _cycleBuildingType(direction) {
    const types = this.game.getUnlockedBuildings();
    const current = this.game.selectedBuildingType;
    let idx = types.indexOf(current);
    if (idx === -1) {
      idx = 0;
    } else {
      idx = (idx + direction + types.length) % types.length;
    }
    this.game.selectedBuildingType = types[idx];

    // Update UI buttons to reflect the change
    this._syncUIButtons();
  }

  _syncUIButtons() {
    // Delegate to UIManager — it knows about locks and configs — Sam
    if (this.game.ui && this.game.ui._refreshButtonStates) {
      this.game.ui._refreshButtonStates();
    }
  }

  _toggleZenMode() {
    this.zenMode = !this.zenMode;
    const overlay = document.getElementById('ui-overlay');
    if (overlay) {
      overlay.style.display = this.zenMode ? 'none' : 'block';
    }
    this.cursorActive = !this.zenMode;
    this._showNotification(this.zenMode ? '\u{1F3DE}\u{FE0F} Zen Mode' : '\u{1F3AE} Controls ON');
  }

  _toggleMusic() {
    const audio = this.game.audio;
    if (!audio.initialized) {
      // Force audio init on gamepad button press
      audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
      audio.initialized = true;
      audio._buildRoutingGraph();
    }
    if (audio.musicPlaying) {
      audio.stopMusic();
      this._showNotification('\uD83D\uDD07 Music OFF');
    } else {
      audio.startMusic();
      this._showNotification('\uD83C\uDFB5 Music ON');
    }
  }

  // ───────── Rendering (called from renderer) ─────────

  renderCursor(ctx, renderer) {
    if (!this.cursorActive) return;

    const gx = this.cursorX;
    const gy = this.cursorY;
    if (gx < 0 || gx >= this.game.grid.width || gy < 0 || gy >= this.game.grid.height) return;

    const { x, y } = renderer.gridToScreen(gx, gy);
    const tw = renderer.tileWidth;
    const th = renderer.tileHeight;

    // Pulsing / bouncing animation
    const pulse = Math.sin(this.cursorAnimTime * 4) * 0.5 + 0.5; // 0..1
    const bounce = Math.sin(this.cursorAnimTime * 3) * 2; // -2..2 pixels

    // ── Selection diamond highlight ──
    const alpha = 0.4 + pulse * 0.4; // 0.4 .. 0.8
    const lineWidth = 2 + pulse * 2;  // 2 .. 4

    ctx.save();

    // Filled highlight
    ctx.beginPath();
    ctx.moveTo(x, y + bounce);
    ctx.lineTo(x + tw / 2, y + th / 2 + bounce);
    ctx.lineTo(x, y + th + bounce);
    ctx.lineTo(x - tw / 2, y + th / 2 + bounce);
    ctx.closePath();

    const building = this.game.grid.getBuilding(gx, gy);
    if (building) {
      // Existing building - yellow upgrade glow
      ctx.fillStyle = `rgba(255, 220, 60, ${alpha * 0.35})`;
    } else if (this.game.selectedBuildingType) {
      // Empty tile with type selected - green placement glow
      ctx.fillStyle = `rgba(80, 255, 80, ${alpha * 0.35})`;
    } else {
      // Empty tile, nothing selected - white
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.2})`;
    }
    ctx.fill();

    // Bright border
    ctx.beginPath();
    ctx.moveTo(x, y + bounce);
    ctx.lineTo(x + tw / 2, y + th / 2 + bounce);
    ctx.lineTo(x, y + th + bounce);
    ctx.lineTo(x - tw / 2, y + th / 2 + bounce);
    ctx.closePath();

    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    // ── Ghost building preview ──
    if (!building && this.game.selectedBuildingType) {
      this._drawGhostBuilding(ctx, x, y + bounce, tw, th);
    }

    // ── Corner markers for extra visibility ──
    const markerSize = 4 + pulse * 2;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.7 + pulse * 0.3})`;
    // Top
    ctx.fillRect(x - markerSize / 2, y + bounce - markerSize / 2, markerSize, markerSize);
    // Right
    ctx.fillRect(x + tw / 2 - markerSize / 2, y + th / 2 + bounce - markerSize / 2, markerSize, markerSize);
    // Bottom
    ctx.fillRect(x - markerSize / 2, y + th + bounce - markerSize / 2, markerSize, markerSize);
    // Left
    ctx.fillRect(x - tw / 2 - markerSize / 2, y + th / 2 + bounce - markerSize / 2, markerSize, markerSize);

    ctx.restore();
  }

  _drawGhostBuilding(ctx, x, y, tw, th) {
    const type = this.game.selectedBuildingType;
    const config = BUILDING_CONFIGS[type] || BUILDING_CONFIGS.house;
    const height = config.baseHeight;
    const colors = config.colors;
    const ghostAlpha = 0.35;

    ctx.save();
    ctx.globalAlpha = ghostAlpha;

    // Top face
    ctx.beginPath();
    ctx.moveTo(x, y - height);
    ctx.lineTo(x + tw / 2, y + th / 2 - height);
    ctx.lineTo(x, y + th - height);
    ctx.lineTo(x - tw / 2, y + th / 2 - height);
    ctx.closePath();
    ctx.fillStyle = colors[0];
    ctx.fill();

    // Right face
    ctx.beginPath();
    ctx.moveTo(x + tw / 2, y + th / 2 - height);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x, y + th - height);
    ctx.closePath();
    ctx.fillStyle = colors[1];
    ctx.fill();

    // Left face
    ctx.beginPath();
    ctx.moveTo(x - tw / 2, y + th / 2 - height);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x, y + th - height);
    ctx.closePath();
    ctx.fillStyle = colors[2];
    ctx.fill();

    ctx.restore();
  }

  // ── Notification rendering ──

  renderNotification(ctx, canvas) {
    if (!this.notification || this.notificationTimer <= 0) return;

    const fadeIn = Math.min(1, (2.5 - this.notificationTimer) / 0.3);
    const fadeOut = Math.min(1, this.notificationTimer / 0.5);
    const alpha = Math.min(fadeIn, fadeOut);

    ctx.save();
    ctx.globalAlpha = alpha;

    const text = this.notification;
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';

    const textWidth = ctx.measureText(text).width;
    const boxW = textWidth + 40;
    const boxH = 44;
    const boxX = canvas.width / 2 - boxW / 2;
    const boxY = 70;

    // Background pill
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 12);
    ctx.fill();

    // Border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 12);
    ctx.stroke();

    // Text
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, canvas.width / 2, boxY + 29);

    ctx.restore();
  }

  // ── Controller hint overlay at bottom ──

  renderControllerHint(ctx, canvas) {
    if (!this.cursorActive || this.connectedIndices.size === 0) return;

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cccccc';

    const hint = '\u2715 Place  \u25A1 Speed  \u25CB Cancel  \u25B3 Cycle  L1/R1 Switch  R-Stick Pan  L2/R2 Zoom  PS Zen';
    ctx.fillText(hint, canvas.width / 2, canvas.height - 55);
    ctx.restore();
  }
}
