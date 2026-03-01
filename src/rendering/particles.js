export class ParticleSystem {
  constructor() {
    this.particles = [];
  }

  /**
   * Spawn a floating coin text particle.
   * @param {number} x - Screen x position
   * @param {number} y - Screen y position
   * @param {string} text - Text to display (e.g. "+$12")
   */
  spawn(x, y, text) {
    this.particles.push({
      x,
      y,
      text,
      life: 1.0,       // 1.0 = full life, 0.0 = dead
      speed: 40,        // pixels per second upward
      maxLife: 1.0,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.y -= p.speed * dt;
      p.life -= dt / p.maxLife;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  render(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffdd44';
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      ctx.fillText(p.text, p.x, p.y);
      ctx.restore();
    }
  }
}
