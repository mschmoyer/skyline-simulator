// ============================================================
// FIREWORKS SYSTEM - by "Juice" Jenny, Engineer #2
// OH. MY. GOD. FIREWORKS!!!
// Every particle is a tiny kiss from the sparkle fairy.
// This system launches rockets that EXPLODE into 30-50
// shimmering, gravity-kissed, trail-leaving sparkle babies.
// I literally cannot contain my excitement about this file.
// ============================================================

export class FireworkSystem {
  constructor(game) {
    this.game = game || null; // Game ref for audio — "Pixel" Pete
    this.rockets = [];      // Rising rockets (launch phase)
    this.sparkles = [];     // Exploded sparkle particles
    this.pendingLaunches = []; // Scheduled firework launches
    this.time = 0;

    // THE PALETTE. Every color is chosen for MAXIMUM JOY.
    this.colors = [
      '#ff4455',  // Candy red
      '#ffcc00',  // Brilliant gold
      '#00eeff',  // Electric cyan
      '#ff66cc',  // Hot pink
      '#44ff88',  // Mint green
      '#ff8833',  // Tangerine
      '#aa77ff',  // Lavender pop
      '#ffff55',  // Sunshine yellow
    ];
  }

  // Launch a single firework from a position near the bottom
  launchFirework(x, canvasHeight) {
    const color = this.colors[Math.floor(Math.random() * this.colors.length)];
    // Target Y is somewhere in the upper 30-60% of the screen
    const targetY = canvasHeight * (0.15 + Math.random() * 0.3);

    this.rockets.push({
      x: x,
      y: canvasHeight + 10,
      targetY: targetY,
      speed: 350 + Math.random() * 200,
      color: color,
      trail: [],
      life: 1.0,
    });
  }

  // THE BIG SHOW. 5-8 fireworks staggered over ~2 seconds.
  // This is what happens when you achieve GREATNESS.
  fireworkShow(canvasWidth, canvasHeight) {
    const count = 5 + Math.floor(Math.random() * 4); // 5-8 fireworks
    for (let i = 0; i < count; i++) {
      const delay = i * (2.0 / count) + Math.random() * 0.15;
      const x = canvasWidth * (0.15 + Math.random() * 0.7);
      this.pendingLaunches.push({
        delay: delay,
        x: x,
        canvasHeight: canvasHeight,
      });
    }
  }

  // Explode a rocket into 30-50 beautiful sparkle children
  _explode(rocket) {
    const count = 30 + Math.floor(Math.random() * 21); // 30-50 sparkles
    const baseHue = rocket.color;

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
      const speed = 60 + Math.random() * 140;
      // Mix in some variation colors for extra razzle-dazzle
      const useAltColor = Math.random() < 0.3;
      const color = useAltColor
        ? this.colors[Math.floor(Math.random() * this.colors.length)]
        : baseHue;

      this.sparkles.push({
        x: rocket.x,
        y: rocket.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: color,
        life: 1.0,
        maxLife: 0.8 + Math.random() * 0.8,
        size: 2 + Math.random() * 3,
        gravity: 80 + Math.random() * 40,
        trail: [],
        sparklePhase: Math.random() * Math.PI * 2, // for twinkle effect
      });
    }

    // BONUS: Add a few extra-bright "core" particles that are white/gold
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 30 + Math.random() * 60;
      this.sparkles.push({
        x: rocket.x,
        y: rocket.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: '#ffffff',
        life: 1.0,
        maxLife: 0.4 + Math.random() * 0.3,
        size: 3 + Math.random() * 2,
        gravity: 50,
        trail: [],
        sparklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  update(dt) {
    this.time += dt;

    // Process pending launches
    for (let i = this.pendingLaunches.length - 1; i >= 0; i--) {
      this.pendingLaunches[i].delay -= dt;
      if (this.pendingLaunches[i].delay <= 0) {
        const p = this.pendingLaunches[i];
        this.launchFirework(p.x, p.canvasHeight);
        this.pendingLaunches.splice(i, 1);
      }
    }

    // Update rockets (launch phase - rising up!)
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.y -= r.speed * dt;

      // Leave a trail of sparkly breadcrumbs
      r.trail.push({ x: r.x, y: r.y, life: 0.3 });
      if (r.trail.length > 8) r.trail.shift();
      for (const t of r.trail) {
        t.life -= dt * 2;
      }
      r.trail = r.trail.filter(t => t.life > 0);

      // Add slight wobble because rockets aren't boring straight lines
      r.x += Math.sin(this.time * 15 + i) * 0.8;

      // BOOM TIME - has it reached its target?
      if (r.y <= r.targetY) {
        this._explode(r);
        // Play firework burst sound with spatial panning — "Pixel" Pete
        if (this.game && this.game.audio && this.game.canvas) {
          this.game.audio.playAt('firework', r.x, this.game.canvas.width);
        }
        this.rockets.splice(i, 1);
      }
    }

    // Update sparkles (the GOOD stuff)
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const s = this.sparkles[i];

      // Save previous position for trail
      s.trail.push({ x: s.x, y: s.y, life: 0.25 });
      if (s.trail.length > 5) s.trail.shift();
      for (const t of s.trail) {
        t.life -= dt * 2.5;
      }
      s.trail = s.trail.filter(t => t.life > 0);

      // Physics: velocity + gravity + drag
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += s.gravity * dt; // gravity pulls them down
      s.vx *= 0.98;           // air resistance (sparkles are delicate!)
      s.vy *= 0.98;

      s.life -= dt / s.maxLife;
      if (s.life <= 0) {
        this.sparkles.splice(i, 1);
      }
    }
  }

  render(ctx) {
    // Render rocket trails
    for (const r of this.rockets) {
      // Rocket body - a bright dot
      ctx.save();
      ctx.fillStyle = r.color;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 3, 0, Math.PI * 2);
      ctx.fill();

      // Rocket trail
      for (const t of r.trail) {
        ctx.globalAlpha = t.life;
        ctx.fillStyle = '#ffcc44';
        ctx.beginPath();
        ctx.arc(t.x + (Math.random() - 0.5) * 3, t.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Render sparkles - THIS IS WHERE THE MAGIC HAPPENS
    for (const s of this.sparkles) {
      const alpha = Math.max(0, s.life);

      // Draw trail segments (fading ghost positions)
      for (const t of s.trail) {
        ctx.save();
        ctx.globalAlpha = t.life * alpha * 0.5;
        ctx.fillStyle = s.color;
        const trailSize = s.size * 0.6;
        ctx.fillRect(
          Math.floor(t.x - trailSize / 2),
          Math.floor(t.y - trailSize / 2),
          trailSize,
          trailSize
        );
        ctx.restore();
      }

      // Draw main sparkle with GLOW
      ctx.save();
      ctx.globalAlpha = alpha;

      // Twinkle effect - size oscillates
      const twinkle = 0.7 + 0.3 * Math.sin(this.time * 12 + s.sparklePhase);
      const size = s.size * twinkle;

      // Glow layer (bigger, transparent)
      ctx.fillStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 8 * alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, size, 0, Math.PI * 2);
      ctx.fill();

      // Bright core
      ctx.shadowBlur = 0;
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, size * 0.4, 0, Math.PI * 2);
      ctx.fill();

      // Pixel-art cross sparkle for that extra crunch
      if (size >= 2 && alpha > 0.3) {
        ctx.globalAlpha = alpha * 0.6;
        ctx.fillStyle = s.color;
        const px = Math.floor(s.x);
        const py = Math.floor(s.y);
        ctx.fillRect(px - 1, py - Math.floor(size) - 1, 2, 1); // top
        ctx.fillRect(px - 1, py + Math.floor(size), 2, 1);      // bottom
        ctx.fillRect(px - Math.floor(size) - 1, py - 1, 1, 2);  // left
        ctx.fillRect(px + Math.floor(size), py - 1, 1, 2);       // right
      }

      ctx.restore();
    }
  }

  // Is there anything active?
  get active() {
    return this.rockets.length > 0 || this.sparkles.length > 0 || this.pendingLaunches.length > 0;
  }
}
