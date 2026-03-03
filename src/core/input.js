import { GamepadHandler } from './gamepad.js';

/**
 * InputHandler - mouse, touch, and scroll input with camera pan/zoom support.
 * Right-click-drag or middle-mouse-drag to pan, scroll wheel to zoom.
 * Touch: two-finger drag to pan, pinch to zoom.
 * -- "Lint" Linda
 */
export class InputHandler {
  constructor(game) {
    this.game = game;
    this.mouseX = 0;
    this.mouseY = 0;
    this.hoveredCell = null;

    // Camera drag state -- "Lint" Linda
    this._dragging = false;
    this._dragStartX = 0;
    this._dragStartY = 0;
    this._dragButton = -1; // which mouse button initiated the drag

    // Long-press demolish state — "Buttons" Boris
    this._longPressActive = false;
    this._longPressGridX = -1;
    this._longPressGridY = -1;
    this._suppressClick = false; // suppress click after long-press

    // Drag-to-place state — "Ship It" Sam
    this._dragPlacing = false;
    this._lastDragCellX = -1;
    this._lastDragCellY = -1;

    // Touch pan/zoom state -- "Lint" Linda
    this._touches = [];
    this._lastPinchDist = 0;
    this._lastTouchCenter = null;

    // Gamepad support (PS5 DualSense and other standard gamepads)
    this.gamepad = new GamepadHandler(game);

    const canvas = this.game.canvas;
    canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
    canvas.addEventListener('click', (e) => this.onClick(e));
    canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    canvas.addEventListener('mouseup', (e) => this.onMouseUp(e));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Touch events -- "Lint" Linda
    canvas.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
    canvas.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
    canvas.addEventListener('touchend', (e) => this.onTouchEnd(e));
  }

  /**
   * Convert screen coordinates to grid coordinates, properly inverting the
   * camera transform. This is the part everyone always gets wrong, so I did
   * it correctly the first time. -- "Lint" Linda
   */
  screenToGrid(screenX, screenY) {
    const renderer = this.game.renderer;
    const camera = this.game.camera;
    const canvas = this.game.canvas;

    // Step 1: Invert camera transform (screen -> world)
    let worldX = screenX;
    let worldY = screenY;

    if (camera) {
      // Undo: translate(canvas.width/2, canvas.height/3) -> scale(zoom) -> translate(-cw/2 + cam.x, -ch/3 + cam.y)
      worldX = (screenX - canvas.width / 2) / camera.zoom - camera.x + canvas.width / 2;
      worldY = (screenY - canvas.height / 3) / camera.zoom - camera.y + canvas.height / 3;
    }

    // Step 2: Reverse the isometric projection
    // Use canvas dimensions directly instead of renderer offsets to avoid stale values
    const relX = worldX - canvas.width / 2;
    const relY = worldY - canvas.height / 3 - renderer.tileHeight / 2;

    const tileW = renderer.tileWidth;
    const tileH = renderer.tileHeight;

    let gridX = Math.floor(relX / tileW + relY / tileH);
    let gridY = Math.floor(relY / tileH - relX / tileW);

    // Reverse the rotation transform — "Juice" Jenny
    const rot = camera ? camera.rotation : 0;
    if (rot === 1) {
      const gs = this.game.grid.width - 1;
      const ox = gridX, oy = gridY;
      gridX = oy;
      gridY = gs - ox;
    } else if (rot === 2) {
      const gs = this.game.grid.width - 1;
      gridX = gs - gridX;
      gridY = gs - gridY;
    } else if (rot === 3) {
      const gs = this.game.grid.width - 1;
      const ox = gridX, oy = gridY;
      gridX = gs - oy;
      gridY = ox;
    }

    return { gridX, gridY };
  }

  // ── Mouse events ──

  onMouseMove(e) {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;

    if (this._dragging) {
      const dx = e.clientX - this._dragStartX;
      const dy = e.clientY - this._dragStartY;
      this._dragStartX = e.clientX;
      this._dragStartY = e.clientY;
      if (this.game.camera) {
        this.game.camera.pan(-dx, -dy);
      }
      return; // don't update hover while dragging
    }

    this.hoveredCell = this.screenToGrid(e.clientX, e.clientY);

    // Drag-to-place: place on each new tile entered — "Ship It" Sam
    if (this._dragPlacing && this.hoveredCell) {
      const { gridX, gridY } = this.hoveredCell;
      if (gridX !== this._lastDragCellX || gridY !== this._lastDragCellY) {
        this._lastDragCellX = gridX;
        this._lastDragCellY = gridY;
        if (this.game.placementMode === 'building' && this.game.selectedBuildingType) {
          this.game.placeBuilding(gridX, gridY, this.game.selectedBuildingType);
        } else if (this.game.placementMode === 'decoration' && this.game.selectedDecorationType) {
          this.game.placeDecoration(gridX, gridY, this.game.selectedDecorationType);
        }
      }
    }
  }

  onMouseDown(e) {
    // Right-click (button 2) or middle-click (button 1) starts camera drag
    if (e.button === 1 || e.button === 2) {
      this._dragging = true;
      this._dragButton = e.button;
      this._dragStartX = e.clientX;
      this._dragStartY = e.clientY;
      e.preventDefault();
      return;
    }

    // Left-click on existing building starts demolish long-press (build tool only) — "Buttons" Boris
    if (e.button === 0 && this.game.currentTool === 'build') {
      const { gridX, gridY } = this.screenToGrid(e.clientX, e.clientY);
      const building = this.game.grid.getBuilding(gridX, gridY);
      if (building) {
        this._longPressActive = true;
        this._longPressGridX = gridX;
        this._longPressGridY = gridY;
        this.game.startDemolish(gridX, gridY);
      } else if (this.game.placementMode === 'building' && this.game.selectedBuildingType) {
        // Empty tile with building selected — start drag-to-place — "Ship It" Sam
        this._dragPlacing = true;
        this._lastDragCellX = gridX;
        this._lastDragCellY = gridY;
        this.game.placeBuilding(gridX, gridY, this.game.selectedBuildingType);
      } else if (this.game.placementMode === 'decoration' && this.game.selectedDecorationType) {
        this._dragPlacing = true;
        this._lastDragCellX = gridX;
        this._lastDragCellY = gridY;
        this.game.placeDecoration(gridX, gridY, this.game.selectedDecorationType);
      }
    }
  }

  onMouseUp(e) {
    if (this._dragging && e.button === this._dragButton) {
      this._dragging = false;
      this._dragButton = -1;
    }

    // Stop drag-to-place — "Ship It" Sam
    if (e.button === 0 && this._dragPlacing) {
      this._dragPlacing = false;
      this._suppressClick = true;
    }

    // Release long-press — cancel demolish if not complete — "Buttons" Boris
    if (e.button === 0 && this._longPressActive) {
      this._longPressActive = false;
      // Only suppress click if user held long enough to see demolish feedback
      if (this.game.demolishTimer > 0.2) {
        this._suppressClick = true;
      }
      this.game.cancelDemolish();
    }
  }

  onWheel(e) {
    e.preventDefault();
    if (!this.game.camera) return;

    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    this.game.camera.zoomAtPoint(delta, e.clientX, e.clientY,
      this.game.canvas.width, this.game.canvas.height);
  }

  onClick(e) {
    // Don't process click if we just finished dragging
    if (this._dragging) return;

    // Don't process click after a long-press demolish attempt — "Buttons" Boris
    if (this._suppressClick) {
      this._suppressClick = false;
      return;
    }

    // Check mini-map click first -- "Lint" Linda
    const miniMapTarget = this.game.renderer.miniMapScreenToWorld(e.clientX, e.clientY);
    if (miniMapTarget && this.game.camera) {
      this.game.camera.jumpTo(miniMapTarget.worldX, miniMapTarget.worldY);
      return;
    }

    const { gridX, gridY } = this.screenToGrid(e.clientX, e.clientY);

    // Check for gift box click first -- "Buttons" Boris
    if (this.game.giftBox && this.game.giftBox.tryCollect(gridX, gridY)) {
      return; // collected the gift, skip normal click handling
    }

    // Dispatch based on active tool — "Juice" Jenny
    const tool = this.game.currentTool;

    if (tool === 'bulldoze') {
      this.game.bulldozeAt(gridX, gridY);
      return;
    }

    if (tool === 'inspect') {
      const inspected = this.game.grid.getBuilding(gridX, gridY);
      if (inspected) {
        this.game.audio.playAt('inspect', this.game._getScreenX(gridX, gridY), this.game.canvas.width);
        // Check if tapping the upgrade button area on an already-open bubble
        if (this.game.inspectBubble &&
            this.game.inspectBubble.gridX === gridX &&
            this.game.inspectBubble.gridY === gridY) {
          // Try upgrade instead of re-opening
          this.game.upgradeBuilding(gridX, gridY);
          // Refresh bubble (level may have changed)
          this.game.inspectBubble = { gridX, gridY };
          return;
        }
        this.game.inspectBubble = { gridX, gridY };
      } else {
        // Tap empty tile = dismiss bubble
        this.game.inspectBubble = null;
      }
      return;
    }

    // 'build' tool — original behavior
    const cell = this.game.grid.getCell(gridX, gridY);
    const building = cell && !cell.isDecoration ? cell : null;

    if (building) {
      // Click existing building = show info bubble with upgrade button — "Juice" Jenny
      if (this.game.ui && this.game.ui.showBuildingBubble) {
        this.game.ui.showBuildingBubble(gridX, gridY);
      }
    } else if (this.game.placementMode === 'decoration' && this.game.selectedDecorationType) {
      // Place decoration -- "Ship It" Sam
      const ok = this.game.placeDecoration(gridX, gridY, this.game.selectedDecorationType);
      if (!ok) this.game.showFailEffect(gridX, gridY);
    } else if (this.game.placementMode === 'building' && this.game.selectedBuildingType) {
      // Place new building
      const ok = this.game.placeBuilding(gridX, gridY, this.game.selectedBuildingType);
      if (!ok) this.game.showFailEffect(gridX, gridY);
    }
  }

  // ── Touch events (two-finger pan, pinch zoom, single-tap place) ── "Lint" Linda

  onTouchStart(e) {
    e.preventDefault();
    this._touches = Array.from(e.touches);

    if (this._touches.length === 2) {
      // Start pinch/pan gesture
      this._lastPinchDist = this._getTouchDistance(this._touches[0], this._touches[1]);
      this._lastTouchCenter = this._getTouchCenter(this._touches[0], this._touches[1]);
    } else if (this._touches.length === 1) {
      // Single touch: start demolish long-press if on a building (build tool only) — "Buttons" Boris
      this._lastTouchCenter = null;
      if (this.game.currentTool === 'build') {
        const touch = this._touches[0];
        const { gridX, gridY } = this.screenToGrid(touch.clientX, touch.clientY);
        const building = this.game.grid.getBuilding(gridX, gridY);
        if (building) {
          this._longPressActive = true;
          this._longPressGridX = gridX;
          this._longPressGridY = gridY;
          this.game.startDemolish(gridX, gridY);
        } else if (this.game.placementMode === 'building' && this.game.selectedBuildingType) {
          // Touch drag-to-place — "Ship It" Sam
          this._dragPlacing = true;
          this._lastDragCellX = gridX;
          this._lastDragCellY = gridY;
          this.game.placeBuilding(gridX, gridY, this.game.selectedBuildingType);
        } else if (this.game.placementMode === 'decoration' && this.game.selectedDecorationType) {
          this._dragPlacing = true;
          this._lastDragCellX = gridX;
          this._lastDragCellY = gridY;
          this.game.placeDecoration(gridX, gridY, this.game.selectedDecorationType);
        }
      }
    }
  }

  onTouchMove(e) {
    e.preventDefault();
    const touches = Array.from(e.touches);

    if (touches.length === 2 && this.game.camera) {
      // Pinch zoom
      const dist = this._getTouchDistance(touches[0], touches[1]);
      if (this._lastPinchDist > 0) {
        const scale = dist / this._lastPinchDist;
        const center = this._getTouchCenter(touches[0], touches[1]);
        const zoomDelta = (scale - 1) * 0.5;
        this.game.camera.zoomAtPoint(zoomDelta, center.x, center.y,
          this.game.canvas.width, this.game.canvas.height);

        // Two-finger pan
        if (this._lastTouchCenter) {
          const dx = center.x - this._lastTouchCenter.x;
          const dy = center.y - this._lastTouchCenter.y;
          this.game.camera.pan(-dx, -dy);
        }
        this._lastTouchCenter = center;
      }
      this._lastPinchDist = dist;
    }

    // Touch drag-to-place on single-finger drag — "Ship It" Sam
    if (touches.length === 1 && this._dragPlacing) {
      const { gridX, gridY } = this.screenToGrid(touches[0].clientX, touches[0].clientY);
      if (gridX !== this._lastDragCellX || gridY !== this._lastDragCellY) {
        this._lastDragCellX = gridX;
        this._lastDragCellY = gridY;
        if (this.game.placementMode === 'building' && this.game.selectedBuildingType) {
          this.game.placeBuilding(gridX, gridY, this.game.selectedBuildingType);
        } else if (this.game.placementMode === 'decoration' && this.game.selectedDecorationType) {
          this.game.placeDecoration(gridX, gridY, this.game.selectedDecorationType);
        }
      }
    }

    this._touches = touches;
  }

  onTouchEnd(e) {
    // Stop touch drag-to-place — "Ship It" Sam
    if (this._dragPlacing) {
      this._dragPlacing = false;
      this._suppressClick = true;
    }

    // Cancel demolish long-press on touch release — "Buttons" Boris
    if (this._longPressActive) {
      this._longPressActive = false;
      if (this.game.demolishTimer > 0.2) {
        this._suppressClick = true;
      }
      this.game.cancelDemolish();
    }

    // Single tap with no pan gesture -> place/upgrade
    if (e.changedTouches.length === 1 && this._touches.length <= 1 && !this._lastTouchCenter) {
      const touch = e.changedTouches[0];
      this.onClick({ clientX: touch.clientX, clientY: touch.clientY });
    }
    this._touches = Array.from(e.touches);
    if (this._touches.length < 2) {
      this._lastPinchDist = 0;
      this._lastTouchCenter = null;
    }
  }

  _getTouchDistance(t1, t2) {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  _getTouchCenter(t1, t2) {
    return {
      x: (t1.clientX + t2.clientX) / 2,
      y: (t1.clientY + t2.clientY) / 2,
    };
  }

  // Called every frame from Game.update()
  updateGamepad(dt) {
    this.gamepad.update(dt);
  }
}
