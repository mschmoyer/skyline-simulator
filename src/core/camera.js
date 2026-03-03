/**
 * Camera - Handles pan and zoom for navigating the expanded grid.
 * Smooth lerp transitions because we're not savages who snap cameras. -- "Lint" Linda
 */
export class Camera {
  constructor(gridWidth, gridHeight, tileWidth, tileHeight) {
    // Current position (world-space pixel offset)
    this.x = 0;
    this.y = 0;

    // Target position for smooth lerp
    this.targetX = 0;
    this.targetY = 0;

    // Zoom — start fully zoomed in, allow even closer
    this.zoom = 1.5;
    this.targetZoom = 1.5;
    this.minZoom = 0.25;
    this.maxZoom = 3.5;
    this.zoomStep = 0.15;

    // Lerp speed (0..1 range per frame, higher = snappier)
    this.lerpSpeed = 8;

    // Grid dimensions for clamping
    this.gridWidth = gridWidth;
    this.gridHeight = gridHeight;
    this.tileWidth = tileWidth;
    this.tileHeight = tileHeight;

    // Compute a generous bounding box for how far the camera can wander.
    // The isometric grid spans roughly:
    //   x: -(gridHeight * tileWidth/2) .. +(gridWidth * tileWidth/2)
    //   y: 0 .. (gridWidth + gridHeight) * tileHeight/2
    // We add padding so you can see the edges comfortably.
    const padding = 200;
    this.maxPanX = (gridWidth + gridHeight) * (tileWidth / 2) + padding;
    this.maxPanY = (gridWidth + gridHeight) * (tileHeight / 2) + padding;

    // Isometric view rotation (0-3, 90-degree increments) — "Juice" Jenny
    this.rotation = 0;
    this.targetRotation = 0;
    this.rotationAngle = 0;       // smooth interpolated angle (radians, 0/PI_2/PI/3PI_2)
    this.targetRotationAngle = 0;
  }

  /**
   * Pan the camera by a screen-space delta (e.g., from mouse drag).
   * Delta is divided by zoom so dragging feels consistent at any zoom level.
   */
  pan(dx, dy) {
    this.targetX -= dx / this.zoom;
    this.targetY -= dy / this.zoom;
    this._clampTarget();
  }

  /**
   * Jump the camera to an absolute world position (used by mini-map clicks).
   */
  jumpTo(worldX, worldY) {
    this.targetX = worldX;
    this.targetY = worldY;
    this._clampTarget();
  }

  /**
   * Center the camera on a specific grid cell.
   */
  centerOnGrid(gridX, gridY) {
    // Convert grid to local iso coords (before screen centering)
    const worldX = (gridX - gridY) * (this.tileWidth / 2);
    const worldY = (gridX + gridY) * (this.tileHeight / 2);
    this.targetX = -worldX;
    this.targetY = -worldY;
    // Snap immediately for initial positioning
    this.x = this.targetX;
    this.y = this.targetY;
  }

  // Rotate view 90 degrees counter-clockwise — "Juice" Jenny
  rotateLeft() {
    this.targetRotation = (this.targetRotation + 3) % 4; // +3 = -1 mod 4
    this.targetRotationAngle = this.targetRotation * Math.PI / 2;
  }

  // Rotate view 90 degrees clockwise — "Juice" Jenny
  rotateRight() {
    this.targetRotation = (this.targetRotation + 1) % 4;
    this.targetRotationAngle = this.targetRotation * Math.PI / 2;
  }

  zoomIn() {
    this.targetZoom = Math.min(this.maxZoom, this.targetZoom + this.zoomStep);
  }

  zoomOut() {
    this.targetZoom = Math.max(this.minZoom, this.targetZoom - this.zoomStep);
  }

  setZoom(level) {
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, level));
  }

  /**
   * Zoom toward/away from a specific screen point (for scroll-wheel zoom).
   * This keeps the point under the cursor stable.
   */
  zoomAtPoint(delta, screenX, screenY, canvasWidth, canvasHeight) {
    const oldZoom = this.targetZoom;
    const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, oldZoom + delta));
    if (newZoom === oldZoom) return;

    // World point under cursor before zoom change
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 3;
    const worldX = (screenX - cx) / oldZoom - this.targetX;
    const worldY = (screenY - cy) / oldZoom - this.targetY;

    // After zoom change, adjust camera so that same world point stays under cursor
    this.targetX = (screenX - cx) / newZoom - worldX;
    this.targetY = (screenY - cy) / newZoom - worldY;

    this.targetZoom = newZoom;
    this._clampTarget();
  }

  /**
   * Smoothly interpolate current values toward targets. Call once per frame.
   */
  update(dt) {
    const t = 1 - Math.exp(-this.lerpSpeed * dt);
    this.x += (this.targetX - this.x) * t;
    this.y += (this.targetY - this.y) * t;
    this.zoom += (this.targetZoom - this.zoom) * t;

    // Smooth rotation lerp — "Juice" Jenny
    const angleDiff = this.targetRotationAngle - this.rotationAngle;
    if (Math.abs(angleDiff) > 0.001) {
      // Handle wrapping: shortest path around the circle
      let delta = angleDiff;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      this.rotationAngle += delta * Math.min(1, t * 2);
      // Snap when close enough
      if (Math.abs(this.targetRotationAngle - this.rotationAngle) < 0.01) {
        this.rotationAngle = this.targetRotationAngle;
        this.rotation = this.targetRotation;
      }
    } else {
      this.rotation = this.targetRotation;
    }

    // Camera shake decay — "Buttons" Boris
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      if (this.shakeTimer <= 0) {
        this.shakeOffsetX = 0;
        this.shakeOffsetY = 0;
        this.shakeTimer = 0;
      } else {
        const intensity = this.shakeTimer / this.shakeDuration;
        this.shakeOffsetX = Math.sin(Date.now() * 0.05) * this.shakeAmp * intensity;
        this.shakeOffsetY = Math.cos(Date.now() * 0.07) * this.shakeAmp * intensity;
      }
    }
  }

  // Brief screen shake for tactile feedback — "Buttons" Boris
  shake(amplitude = 2, duration = 0.2) {
    this.shakeAmp = amplitude;
    this.shakeDuration = duration;
    this.shakeTimer = duration;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
  }

  // Get current shake offset for rendering — "Buttons" Boris
  getShakeOffset() {
    return { x: this.shakeOffsetX || 0, y: this.shakeOffsetY || 0 };
  }

  _clampTarget() {
    this.targetX = Math.max(-this.maxPanX, Math.min(this.maxPanX, this.targetX));
    this.targetY = Math.max(-this.maxPanY, Math.min(this.maxPanY, this.targetY));
  }
}
