// Visual effects helper for sparkles, shadows, roof details, and flash overlays.
// Everything is pixel-art style: solid color blocks, no smooth gradients.

export class Effects {

  // Draw a sun-tracking isometric shadow on the ground beneath a building
  // sunAngle: 0-1 across the sky (0=east horizon, 0.5=overhead, 1=west horizon)
  // sunElevation: 0-1 height (0=horizon, 1=zenith)
  static drawShadow(ctx, x, y, tw, th, height, sunAngle, sunElevation) {
    // No shadows when sun info is missing (night)
    if (sunAngle === undefined || sunElevation < 0.01) return;

    // Shadow length inversely proportional to sun elevation
    // At horizon: long shadows; at noon: short shadows
    const lengthFactor = 0.8 * (1 - sunElevation) + 0.15;
    const shadowStretch = height * lengthFactor;

    // Shadow direction: sun at left (angle~0) casts shadow right, and vice versa
    // Map sunAngle 0-1 to a directional offset in isometric space
    // dx: positive = shadow goes right, negative = left
    const dx = (0.5 - sunAngle) * -1; // sun left -> shadow right
    const dy = 0.15 + (1 - sunElevation) * 0.1; // always slightly forward/down

    // Alpha fades when sun is near horizon (weaker light)
    const alpha = Math.min(0.3, sunElevation * 0.4);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#000000';

    // Project shadow as parallelogram from building base
    const offX = shadowStretch * dx;
    const offY = shadowStretch * dy;

    ctx.beginPath();
    ctx.moveTo(x, y + th);                           // bottom of base diamond
    ctx.lineTo(x + tw / 2, y + th / 2);             // right of base diamond
    ctx.lineTo(x + tw / 2 + offX, y + th / 2 + offY); // projected right corner
    ctx.lineTo(x + offX, y + th + offY);             // projected bottom corner
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Draw sparkles around a building
  static drawSparkles(ctx, screenX, screenY, sparkles) {
    for (const s of sparkles) {
      const alpha = s.life / s.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;

      const sx = Math.floor(screenX + s.x);
      const sy = Math.floor(screenY + s.y);
      const sz = s.size;

      // Draw a tiny pixel-art star/cross shape
      ctx.fillRect(sx, sy - sz, sz, sz * 3);          // vertical bar
      ctx.fillRect(sx - sz, sy, sz * 3, sz);          // horizontal bar
      // corner dots for sparkle shape
      if (sz >= 3) {
        ctx.fillRect(sx - 1, sy - sz - 1, 1, 1);
        ctx.fillRect(sx + sz, sy - 1, 1, 1);
        ctx.fillRect(sx - 1, sy + sz, 1, 1);
        ctx.fillRect(sx - sz - 1, sy - 1, 1, 1);
      }

      ctx.restore();
    }
  }

  // Draw an upgrade flash overlay on all three faces of the building
  static drawFlashOverlay(ctx, x, y, tw, th, height, flashTimer) {
    // Flash is brightest at the start (0.3) and fades out to 0
    const alpha = Math.min(1, flashTimer * 3.3);
    ctx.save();
    ctx.globalAlpha = alpha * 0.7;
    ctx.fillStyle = '#ffffff';

    // Top face
    ctx.beginPath();
    ctx.moveTo(x, y - height);
    ctx.lineTo(x + tw / 2, y + th / 2 - height);
    ctx.lineTo(x, y + th - height);
    ctx.lineTo(x - tw / 2, y + th / 2 - height);
    ctx.closePath();
    ctx.fill();

    // Right face
    ctx.beginPath();
    ctx.moveTo(x + tw / 2, y + th / 2 - height);
    ctx.lineTo(x + tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x, y + th - height);
    ctx.closePath();
    ctx.fill();

    // Left face
    ctx.beginPath();
    ctx.moveTo(x - tw / 2, y + th / 2 - height);
    ctx.lineTo(x - tw / 2, y + th / 2);
    ctx.lineTo(x, y + th);
    ctx.lineTo(x, y + th - height);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // Draw roof details: antenna/spire on tall buildings, water tank on medium ones
  static drawRoofDetails(ctx, x, y, tw, th, height, level, type) {
    // Water tank on medium buildings (level 3-5)
    if (level >= 3 && level <= 5) {
      Effects.drawWaterTank(ctx, x, y, height);
    }

    // Antenna/spire on tall buildings (level 6+)
    if (level >= 6) {
      Effects.drawAntenna(ctx, x, y, height, level);
    }

    // Small flag on houses level 3+
    if (type === 'house' && level >= 3) {
      Effects.drawFlag(ctx, x, y, height, level);
    }
  }

  static drawWaterTank(ctx, x, y, height) {
    const tankX = Math.floor(x - 6);
    const tankY = Math.floor(y - height - 4);
    // Tank legs
    ctx.fillStyle = '#666666';
    ctx.fillRect(tankX, tankY + 6, 2, 4);
    ctx.fillRect(tankX + 8, tankY + 6, 2, 4);
    // Tank body
    ctx.fillStyle = '#8899aa';
    ctx.fillRect(tankX - 1, tankY, 12, 7);
    // Tank highlight
    ctx.fillStyle = '#aabbcc';
    ctx.fillRect(tankX, tankY + 1, 10, 2);
  }

  static drawAntenna(ctx, x, y, height, level) {
    const antennaHeight = 8 + level * 2;
    const baseY = Math.floor(y - height);
    // Pole
    ctx.fillStyle = '#aaaaaa';
    ctx.fillRect(Math.floor(x) - 1, baseY - antennaHeight, 2, antennaHeight);
    // Blinking light at top (toggles based on time)
    const blink = Math.floor(Date.now() / 500) % 2 === 0;
    ctx.fillStyle = blink ? '#ff0000' : '#880000';
    ctx.fillRect(Math.floor(x) - 2, baseY - antennaHeight - 2, 4, 3);
    // Cross bars
    if (level >= 8) {
      ctx.fillStyle = '#999999';
      ctx.fillRect(Math.floor(x) - 4, baseY - antennaHeight + 4, 8, 1);
      ctx.fillRect(Math.floor(x) - 3, baseY - antennaHeight + 8, 6, 1);
    }
  }

  static drawFlag(ctx, x, y, height, level) {
    const baseY = Math.floor(y - height);
    const poleX = Math.floor(x + 8);
    // Pole
    ctx.fillStyle = '#cccccc';
    ctx.fillRect(poleX, baseY - 10, 1, 10);
    // Flag - colorful!
    const flagColors = ['#ff4444', '#44ff44', '#4444ff', '#ffff44', '#ff44ff'];
    ctx.fillStyle = flagColors[level % flagColors.length];
    ctx.fillRect(poleX + 1, baseY - 10, 6, 4);
  }
}
