// "Buttons" Boris — Ambient Vehicle System
// INPUT COMBO: ↑→↓← A B A B SELECT START — UNLEASH THE SKY FLEET!
// Airplanes, helicopters, blimps, birds, and hot air balloons
// make Randy's city feel ALIVE. A 4-year-old's dream flyover!

export class VehicleSystem {
  constructor(game) {
    this.game = game;
    this.vehicles = [];
    this.maxVehicles = 4;

    // Spawn timers — each type has its own cooldown. COMBO TIMING!
    this.spawnTimers = {
      airplane:      this._randomRange(5, 15),   // first one comes quick to delight
      helicopter:    this._randomRange(10, 25),
      blimp:         this._randomRange(40, 80),
      birds:         this._randomRange(5, 12),
      hotAirBalloon: this._randomRange(20, 40),
    };

    // Color palettes for variety
    this.planeColors = ['#cc3333', '#3366cc', '#33aa55', '#cc8833', '#8833aa', '#cc3388'];
    this.balloonColors = [
      ['#cc3333', '#ffcc33', '#cc3333'], // red-yellow-red
      ['#3366cc', '#ffffff', '#3366cc'], // blue-white-blue
      ['#33aa55', '#ffee55', '#33aa55'], // green-yellow-green
      ['#cc3388', '#ff88cc', '#cc3388'], // pink-lightpink-pink
      ['#ff8833', '#ffdd55', '#ff8833'], // orange-yellow-orange
    ];
  }

  _randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  update(dt) {
    const canvas = this.game.canvas;

    // Update spawn timers
    for (const type of Object.keys(this.spawnTimers)) {
      this.spawnTimers[type] -= dt;
      if (this.spawnTimers[type] <= 0 && this.vehicles.length < this.maxVehicles) {
        this._spawn(type, canvas);
      }
    }

    // Update all active vehicles
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      v.x += v.speedX * dt;
      v.y += v.speedY * dt;

      // Type-specific update
      switch (v.type) {
        case 'helicopter':
          v.rotorAngle += dt * 20; // fast spin
          break;
        case 'birds':
          v.bobTime += dt;
          // Each bird bobs independently
          for (const bird of v.flock) {
            bird.bobOffset = Math.sin(v.bobTime * bird.bobSpeed + bird.bobPhase) * 4;
          }
          break;
        case 'hotAirBalloon':
          v.swayTime += dt;
          v.swayOffset = Math.sin(v.swayTime * 0.5) * 8;
          break;
        case 'airplane':
          // Update contrail
          v.contrailTimer += dt;
          if (v.contrailTimer > 0.05) {
            v.contrailTimer = 0;
            v.contrail.push({ x: v.x, y: v.y, life: 1.0 });
            if (v.contrail.length > 30) v.contrail.shift();
          }
          for (const c of v.contrail) {
            c.life -= dt * 0.8;
          }
          v.contrail = v.contrail.filter(c => c.life > 0);
          break;
        case 'blimp':
          v.bobTime += dt;
          v.bobOffset = Math.sin(v.bobTime * 0.3) * 3;
          break;
      }

      // Remove if off-screen (with margin)
      const margin = 200;
      if (v.direction === 1 && v.x > canvas.width + margin) {
        this.vehicles.splice(i, 1);
      } else if (v.direction === -1 && v.x < -margin) {
        this.vehicles.splice(i, 1);
      } else if (v.type === 'hotAirBalloon' && v.y < -margin) {
        this.vehicles.splice(i, 1);
      }
    }
  }

  _spawn(type, canvas) {
    const direction = Math.random() < 0.5 ? 1 : -1; // 1 = left-to-right, -1 = right-to-left
    const startX = direction === 1 ? -100 : canvas.width + 100;

    switch (type) {
      case 'airplane':
        this.vehicles.push({
          type: 'airplane',
          x: startX,
          y: 30 + Math.random() * (canvas.height * 0.15),
          speedX: direction * (120 + Math.random() * 80),
          speedY: 0,
          direction,
          color: this.planeColors[Math.floor(Math.random() * this.planeColors.length)],
          contrail: [],
          contrailTimer: 0,
        });
        this.spawnTimers.airplane = this._randomRange(30, 60);
        break;

      case 'helicopter':
        this.vehicles.push({
          type: 'helicopter',
          x: startX,
          y: 50 + Math.random() * (canvas.height * 0.2),
          speedX: direction * (40 + Math.random() * 30),
          speedY: 0,
          direction,
          color: '#556677',
          rotorAngle: 0,
        });
        this.spawnTimers.helicopter = this._randomRange(45, 90);
        break;

      case 'blimp':
        this.vehicles.push({
          type: 'blimp',
          x: startX,
          y: 40 + Math.random() * (canvas.height * 0.1),
          speedX: direction * (15 + Math.random() * 10),
          speedY: 0,
          direction,
          color: '#8888cc',
          bobTime: 0,
          bobOffset: 0,
        });
        this.spawnTimers.blimp = this._randomRange(120, 180);
        break;

      case 'birds': {
        // Generate a flock of 3-5 birds
        const flockSize = 3 + Math.floor(Math.random() * 3);
        const flock = [];
        for (let i = 0; i < flockSize; i++) {
          flock.push({
            offsetX: i * (12 + Math.random() * 8) * (Math.random() < 0.5 ? 1 : -1),
            offsetY: i * (6 + Math.random() * 6) * (Math.random() < 0.5 ? 1 : -1),
            bobSpeed: 2 + Math.random() * 2,
            bobPhase: Math.random() * Math.PI * 2,
            bobOffset: 0,
            wingPhase: Math.random() * Math.PI * 2,
          });
        }
        this.vehicles.push({
          type: 'birds',
          x: startX,
          y: 30 + Math.random() * (canvas.height * 0.25),
          speedX: direction * (50 + Math.random() * 40),
          speedY: 0,
          direction,
          flock,
          bobTime: 0,
        });
        this.spawnTimers.birds = this._randomRange(20, 40);
        break;
      }

      case 'hotAirBalloon': {
        const palette = this.balloonColors[Math.floor(Math.random() * this.balloonColors.length)];
        this.vehicles.push({
          type: 'hotAirBalloon',
          x: startX,
          y: canvas.height * 0.35 + Math.random() * (canvas.height * 0.15),
          speedX: direction * (12 + Math.random() * 15),
          speedY: -(5 + Math.random() * 8), // drifts upward
          direction,
          colors: palette,
          swayTime: Math.random() * Math.PI * 2,
          swayOffset: 0,
        });
        this.spawnTimers.hotAirBalloon = this._randomRange(60, 120);
        break;
      }
    }
  }

  render(ctx, canvas) {
    ctx.save();

    for (const v of this.vehicles) {
      switch (v.type) {
        case 'airplane':
          this._renderAirplane(ctx, v);
          break;
        case 'helicopter':
          this._renderHelicopter(ctx, v);
          break;
        case 'blimp':
          this._renderBlimp(ctx, v);
          break;
        case 'birds':
          this._renderBirds(ctx, v);
          break;
        case 'hotAirBalloon':
          this._renderHotAirBalloon(ctx, v);
          break;
      }
    }

    ctx.restore();
  }

  // ── AIRPLANE ──────────────────────────────────────────────
  // Pixel-art plane: fuselage + wings + tail. Contrail behind it.
  // ↑↑ → → A A — FIGHTER JET COMBO!
  _renderAirplane(ctx, v) {
    const x = Math.floor(v.x);
    const y = Math.floor(v.y);
    const dir = v.direction;

    // Contrail first (behind the plane)
    for (const c of v.contrail) {
      ctx.globalAlpha = c.life * 0.4;
      ctx.fillStyle = '#ffffff';
      const cx = Math.floor(c.x);
      const cy = Math.floor(c.y);
      ctx.fillRect(cx - 1, cy, 3, 2);
    }
    ctx.globalAlpha = 1;

    // Fuselage — horizontal bar
    ctx.fillStyle = v.color;
    ctx.fillRect(x - 10 * dir, y - 1, 20, 3);

    // Wings — wider bar across middle
    ctx.fillStyle = v.color;
    ctx.fillRect(x - 3 * dir, y - 5, 6, 11);

    // Tail fin — small vertical piece at the back
    const tailX = x - 10 * dir;
    ctx.fillStyle = v.color;
    ctx.fillRect(tailX, y - 5, 3, 5);

    // Cockpit — bright pixel at front
    ctx.fillStyle = '#aaddff';
    ctx.fillRect(x + 9 * dir, y - 1, 2 * dir, 2);

    // Wing tips — slightly darker
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 2 * dir, y - 5, 2, 1);
    ctx.fillRect(x - 2 * dir, y + 5, 2, 1);
  }

  // ── HELICOPTER ────────────────────────────────────────────
  // Pixel-art chopper: body + skids + spinning rotor
  // ←↓→↑ B B — CHOPPER INBOUND!
  _renderHelicopter(ctx, v) {
    const x = Math.floor(v.x);
    const y = Math.floor(v.y);
    const dir = v.direction;

    // Body — rounded rectangle-ish
    ctx.fillStyle = v.color;
    ctx.fillRect(x - 8, y - 4, 16, 8);

    // Tail boom
    ctx.fillRect(x - 16 * dir, y - 2, 10, 4);

    // Tail rotor (small vertical)
    ctx.fillStyle = '#889999';
    ctx.fillRect(x - 17 * dir, y - 5, 2, 6);

    // Cockpit window
    ctx.fillStyle = '#88ccff';
    ctx.fillRect(x + 5 * dir, y - 3, 4, 5);

    // Skids
    ctx.fillStyle = '#445566';
    ctx.fillRect(x - 6, y + 5, 12, 1);
    ctx.fillRect(x - 7, y + 4, 1, 2);
    ctx.fillRect(x + 6, y + 4, 1, 2);

    // Main rotor — alternates position to simulate spinning
    ctx.fillStyle = '#aabbcc';
    const rotorPhase = Math.floor(v.rotorAngle) % 3;
    if (rotorPhase === 0) {
      // Horizontal
      ctx.fillRect(x - 16, y - 6, 32, 1);
    } else if (rotorPhase === 1) {
      // Angled one way
      ctx.fillRect(x - 12, y - 7, 24, 1);
      ctx.fillRect(x - 8, y - 6, 16, 1);
    } else {
      // Angled other way
      ctx.fillRect(x - 14, y - 5, 28, 1);
    }

    // Rotor hub
    ctx.fillStyle = '#334455';
    ctx.fillRect(x - 1, y - 6, 2, 2);
  }

  // ── BLIMP ─────────────────────────────────────────────────
  // Big slow oval with "RANDY'S CITY" text on the side.
  // A+B+SELECT — BLIMP MODE ACTIVATED!
  _renderBlimp(ctx, v) {
    const x = Math.floor(v.x);
    const y = Math.floor(v.y + v.bobOffset);

    // Main envelope — big oval made of rectangles (pixel art style)
    ctx.fillStyle = v.color;
    // Build oval shape row by row
    const rows = [
      { w: 24, h: 2, yo: -10 },
      { w: 36, h: 2, yo: -8 },
      { w: 44, h: 2, yo: -6 },
      { w: 48, h: 2, yo: -4 },
      { w: 50, h: 4, yo: -2 },
      { w: 50, h: 4, yo: 2 },
      { w: 48, h: 2, yo: 6 },
      { w: 44, h: 2, yo: 8 },
      { w: 36, h: 2, yo: 10 },
      { w: 24, h: 2, yo: 12 },
    ];
    for (const row of rows) {
      ctx.fillRect(x - row.w / 2, y + row.yo, row.w, row.h);
    }

    // Highlight stripe
    ctx.fillStyle = '#aaaaee';
    ctx.fillRect(x - 24, y - 1, 48, 3);

    // "RANDY'S CITY" text on the side — pixel font, tiny!
    ctx.fillStyle = '#ffffff';
    ctx.font = '6px monospace';
    ctx.textAlign = 'center';
    ctx.fillText("RANDY'S CITY", x, y + 2);

    // Gondola underneath
    ctx.fillStyle = '#445566';
    ctx.fillRect(x - 8, y + 14, 16, 5);

    // Cables connecting gondola to envelope
    ctx.fillStyle = '#667788';
    ctx.fillRect(x - 6, y + 12, 1, 3);
    ctx.fillRect(x + 5, y + 12, 1, 3);

    // Tail fins
    const tailDir = v.direction;
    const tailX = x - 25 * tailDir;
    ctx.fillStyle = '#7777bb';
    ctx.fillRect(tailX, y - 12, 6, 4);
    ctx.fillRect(tailX, y + 8, 6, 4);
    ctx.fillRect(tailX, y - 2, 6, 4);
  }

  // ── BIRDS ─────────────────────────────────────────────────
  // Tiny V-shaped birds in a loose flock, bobbing as they fly.
  // ↑↑↑↑ — BIRD FLOCK FORMATION!
  _renderBirds(ctx, v) {
    const baseX = Math.floor(v.x);
    const baseY = Math.floor(v.y);

    ctx.fillStyle = '#222233';
    // At night, birds are lighter silhouettes
    const ambient = this.game.dayNightCycle ? this.game.dayNightCycle.getAmbientLight() : 1;
    if (ambient < 0.4) {
      ctx.fillStyle = '#8899aa';
    }

    for (const bird of v.flock) {
      const bx = baseX + bird.offsetX;
      const by = baseY + bird.offsetY + bird.bobOffset;

      // Wing animation — flap using sin
      const wingAngle = Math.sin(v.bobTime * 6 + bird.wingPhase);
      const wingDip = Math.floor(wingAngle * 2);

      // V-shape: two small angled lines
      // Left wing
      ctx.fillRect(Math.floor(bx - 3), Math.floor(by + wingDip), 2, 1);
      ctx.fillRect(Math.floor(bx - 2), Math.floor(by + wingDip * 0.5), 1, 1);
      // Body
      ctx.fillRect(Math.floor(bx - 1), Math.floor(by), 2, 1);
      // Right wing
      ctx.fillRect(Math.floor(bx + 1), Math.floor(by + wingDip * 0.5), 1, 1);
      ctx.fillRect(Math.floor(bx + 2), Math.floor(by + wingDip), 2, 1);
    }
  }

  // ── HOT AIR BALLOON ───────────────────────────────────────
  // Colorful striped balloon drifting upward. Pure visual joy.
  // ↑ SELECT ↑ SELECT — BALLOON LAUNCH!
  _renderHotAirBalloon(ctx, v) {
    const x = Math.floor(v.x + v.swayOffset);
    const y = Math.floor(v.y);
    const colors = v.colors;

    // Balloon envelope — built row by row with alternating stripes
    const envelopeRows = [
      { w: 6,  yo: -20 },
      { w: 12, yo: -18 },
      { w: 16, yo: -16 },
      { w: 20, yo: -14 },
      { w: 22, yo: -12 },
      { w: 24, yo: -10 },
      { w: 24, yo: -8 },
      { w: 22, yo: -6 },
      { w: 20, yo: -4 },
      { w: 16, yo: -2 },
      { w: 10, yo: 0 },
    ];

    for (let i = 0; i < envelopeRows.length; i++) {
      const row = envelopeRows[i];
      const colorIdx = Math.floor(i / 4) % colors.length;
      ctx.fillStyle = colors[colorIdx];
      ctx.fillRect(x - row.w / 2, y + row.yo, row.w, 2);
    }

    // Ropes
    ctx.fillStyle = '#886644';
    ctx.fillRect(x - 4, y + 1, 1, 8);
    ctx.fillRect(x + 3, y + 1, 1, 8);

    // Basket
    ctx.fillStyle = '#8B6914';
    ctx.fillRect(x - 5, y + 9, 10, 6);

    // Basket rim
    ctx.fillStyle = '#A07818';
    ctx.fillRect(x - 6, y + 8, 12, 2);

    // Tiny flame above basket
    ctx.fillStyle = '#ff8833';
    ctx.fillRect(x - 1, y - 1, 2, 2);
    ctx.fillStyle = '#ffcc44';
    ctx.fillRect(x, y - 2, 1, 1);
  }
}
