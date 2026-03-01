// "Buttons" Boris — Gift Box Drop System
// INPUT COMBO: ← ← idle idle idle idle idle idle → GIFT!
// When the player's broke and hasn't done anything for 8 seconds, drop a present.

export class GiftBoxManager {
  constructor(game) {
    this.game = game;
    this.inactivityTimer = 0;
    this.giftBox = null; // only 1 at a time — like a single-button arcade cabinet
    this.lastBuildingCount = 0;
    this.lastCoinCount = game.coins;
  }

  update(dt) {
    // Track activity: did coins change or buildings get placed/upgraded?
    const currentBuildings = this.game.grid.buildings.length;
    const currentCoins = this.game.coins;
    const totalLevels = this.game.grid.buildings.reduce((sum, b) => sum + b.level, 0);

    if (currentBuildings !== this.lastBuildingCount ||
        currentCoins !== this.lastCoinCount) {
      // Player did something — reset the inactivity combo counter
      this.inactivityTimer = 0;
      this.lastBuildingCount = currentBuildings;
      this.lastCoinCount = currentCoins;
    } else {
      this.inactivityTimer += dt;
    }

    // Update existing gift box
    if (this.giftBox) {
      this._updateGiftBox(dt);
      return;
    }

    // Check if we should drop a gift: player broke + idle for 5s — "Ship It" Sam
    if (this.game.coins < 10 && this.inactivityTimer >= 5) {
      this._spawnGiftBox();
      this.inactivityTimer = 0; // reset so we don't spam
    }
  }

  _spawnGiftBox() {
    // Find a random empty tile — scanning the grid like checking arcade buttons
    const emptyTiles = [];
    const grid = this.game.grid;
    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (grid.canPlace(x, y)) {
          emptyTiles.push({ x, y });
        }
      }
    }
    if (emptyTiles.length === 0) return; // grid is full, no room for presents

    const tile = emptyTiles[Math.floor(Math.random() * emptyTiles.length)];
    const screen = this.game.renderer.gridToScreen(tile.x, tile.y);

    this.giftBox = {
      gridX: tile.x,
      gridY: tile.y,
      screenX: screen.x,
      screenY: screen.y + 16, // center of tile
      // Animation state
      state: 'falling', // falling -> landing -> idle -> collected
      fallY: -60, // starts above screen
      targetY: screen.y + 16,
      fallSpeed: 0,
      // Bounce
      bounceVel: 0,
      bounceY: 0,
      bounceCount: 0,
      // Parachute
      parachuteOpen: true,
      // Sparkle particles
      sparkles: [],
      sparkleTimer: 0,
      // Idle bob
      bobTimer: 0,
      // Collection
      collectTimer: 0,
      coinReward: 25 + Math.floor(Math.random() * 26), // 25-50 coins
    };
  }

  _updateGiftBox(dt) {
    const box = this.giftBox;
    if (!box) return;

    if (box.state === 'falling') {
      // Gentle fall with parachute — like an arcade prize descending
      box.fallSpeed += 120 * dt; // gravity
      if (box.parachuteOpen) {
        box.fallSpeed = Math.min(box.fallSpeed, 80); // parachute drag
      }
      box.fallY += box.fallSpeed * dt;

      if (box.fallY >= box.targetY) {
        box.fallY = box.targetY;
        box.state = 'landing';
        box.bounceVel = -120; // initial bounce up
        box.parachuteOpen = false;
      }
    } else if (box.state === 'landing') {
      // Bounce! Like a button spring
      box.bounceVel += 400 * dt; // gravity pulls back down
      box.bounceY += box.bounceVel * dt;
      if (box.bounceY >= 0) {
        box.bounceY = 0;
        box.bounceCount++;
        if (box.bounceCount >= 3) {
          box.state = 'idle';
          box.bounceY = 0;
        } else {
          box.bounceVel = -120 * Math.pow(0.5, box.bounceCount); // each bounce smaller
        }
      }
    } else if (box.state === 'idle') {
      // Gentle bob to attract attention
      box.bobTimer += dt;
    } else if (box.state === 'collected') {
      box.collectTimer += dt;
      if (box.collectTimer > 0.8) {
        this.giftBox = null; // done!
        return;
      }
    }

    // Sparkle particles around the box (when not collected)
    if (box.state !== 'collected') {
      box.sparkleTimer += dt;
      if (box.sparkleTimer > 0.15) {
        box.sparkleTimer = 0;
        const angle = Math.random() * Math.PI * 2;
        const dist = 10 + Math.random() * 15;
        box.sparkles.push({
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist - 10,
          life: 1.0,
          size: 1 + Math.random() * 2,
          speed: -20 - Math.random() * 15,
        });
      }
    }

    // Update sparkles
    for (let i = box.sparkles.length - 1; i >= 0; i--) {
      const s = box.sparkles[i];
      s.life -= dt * 1.5;
      s.y += s.speed * dt;
      if (s.life <= 0) box.sparkles.splice(i, 1);
    }
  }

  // Called from input handler or game when player clicks on the gift box tile
  tryCollect(gridX, gridY) {
    const box = this.giftBox;
    if (!box) return false;
    if (box.state !== 'idle' && box.state !== 'landing') return false;
    if (box.gridX !== gridX || box.gridY !== gridY) return false;

    // COMBO BREAKER! Collect the gift!
    box.state = 'collected';
    box.collectTimer = 0;
    this.game.coins += box.coinReward;
    this.game.particles.spawn(box.screenX, box.fallY - 20, `+$${box.coinReward}`);
    this.game.audio.play('coin');

    // Burst of sparkles on collection
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const dist = 5;
      box.sparkles.push({
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 10,
        life: 1.0,
        size: 2 + Math.random() * 2,
        speed: -40 - Math.random() * 30,
      });
    }

    return true;
  }

  render(ctx) {
    const box = this.giftBox;
    if (!box) return;

    const drawX = box.screenX;
    let drawY;

    if (box.state === 'falling') {
      drawY = box.fallY;
    } else {
      const bob = box.state === 'idle' ? Math.sin(box.bobTimer * 3) * 3 : 0;
      drawY = box.targetY + box.bounceY + bob;
    }

    ctx.save();

    // === Parachute (during fall) ===
    if (box.parachuteOpen && box.state === 'falling') {
      ctx.beginPath();
      // Canopy — semicircle above the box
      ctx.arc(drawX, drawY - 40, 18, Math.PI, 0);
      ctx.fillStyle = 'rgba(255, 100, 100, 0.7)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(200, 60, 60, 0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Strings
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(180, 180, 180, 0.6)';
      ctx.lineWidth = 1;
      ctx.moveTo(drawX - 16, drawY - 40);
      ctx.lineTo(drawX - 5, drawY - 15);
      ctx.moveTo(drawX + 16, drawY - 40);
      ctx.lineTo(drawX + 5, drawY - 15);
      ctx.moveTo(drawX, drawY - 40);
      ctx.lineTo(drawX, drawY - 15);
      ctx.stroke();
    }

    // === Collection explosion ===
    if (box.state === 'collected') {
      const progress = box.collectTimer / 0.8;
      const scale = 1 + progress * 2;
      const alpha = 1 - progress;

      ctx.save(); // preserve camera transform -- "Lint" Linda
      ctx.globalAlpha = alpha;
      ctx.translate(drawX, drawY - 10);
      ctx.scale(scale, scale);

      // Expanding ring
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 215, 0, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.restore(); // restore camera transform instead of blowing it away -- "Lint" Linda
    } else {
      // === Gift Box Body ===
      const boxW = 20;
      const boxH = 16;
      const bx = drawX - boxW / 2;
      const by = drawY - boxH - 4;

      // Box body — warm red
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(bx, by, boxW, boxH);

      // Box darker bottom edge
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(bx, by + boxH - 3, boxW, 3);

      // Ribbon vertical
      ctx.fillStyle = '#f1c40f';
      ctx.fillRect(drawX - 2, by, 4, boxH);

      // Ribbon horizontal
      ctx.fillRect(bx, by + boxH / 2 - 2, boxW, 4);

      // Bow on top — two loops
      ctx.fillStyle = '#f39c12';
      // Left loop
      ctx.beginPath();
      ctx.ellipse(drawX - 6, by - 3, 6, 4, -0.3, 0, Math.PI * 2);
      ctx.fill();
      // Right loop
      ctx.beginPath();
      ctx.ellipse(drawX + 6, by - 3, 6, 4, 0.3, 0, Math.PI * 2);
      ctx.fill();
      // Center knot
      ctx.beginPath();
      ctx.arc(drawX, by - 2, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#e67e22';
      ctx.fill();

      // Subtle shadow under the box
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath();
      ctx.ellipse(drawX, drawY, 14, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // === Sparkles ===
    for (const s of box.sparkles) {
      const sx = drawX + s.x;
      const sy = (box.state === 'falling' ? box.fallY : drawY) + s.y;
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      // 4-point star sparkle
      const sz = s.size;
      ctx.moveTo(sx, sy - sz);
      ctx.lineTo(sx + sz * 0.3, sy - sz * 0.3);
      ctx.lineTo(sx + sz, sy);
      ctx.lineTo(sx + sz * 0.3, sy + sz * 0.3);
      ctx.lineTo(sx, sy + sz);
      ctx.lineTo(sx - sz * 0.3, sy + sz * 0.3);
      ctx.lineTo(sx - sz, sy);
      ctx.lineTo(sx - sz * 0.3, sy - sz * 0.3);
      ctx.closePath();
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }
}
