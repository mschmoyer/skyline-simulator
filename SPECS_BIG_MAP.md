# SPEC: Bigger Map + Camera System

**Author:** "Pixel" Pete, Game Designer
**Status:** P0 -- MUST BUILD
**Date:** 2026-03-01

---

## THE MAP IS TOO SMALL AND IT IS KILLING ME

8x8 is 64 tiles. We have 8 building types, 4+ decoration types, and special landmark buildings. A full 8x8 grid fills up in about 3 minutes. The game ENDS just as the city is getting interesting. That is a crime against game feel.

We need a BIGGER canvas. We need Randy to scroll around his city and discover parts he forgot about. We need the skyline to stretch across the horizon. We need the map to feel like a WORLD, not a postage stamp.

This spec covers two tightly coupled features:
1. **Bigger default grid** (20x20)
2. **Camera system** (pan + zoom) to navigate it

---

## 1. Grid Size Change

### Old Size: 8x8 (64 tiles)
### NEW SIZE: 20x20 (400 tiles) -- THAT IS OVER 6X MORE CITY

Why 20x20 specifically:
- 16x16 (256 tiles) was considered but still feels cramped once you have all tiers unlocked
- 24x24 (576 tiles) was considered but creates performance concerns with 576 buildings rendering + weather particles
- 20x20 (400 tiles) is the sweet spot: huge enough to feel expansive, small enough to run smooth
- 400 tiles gives room for building clusters, road networks, parks, and empty "future development" zones
- The existing progressive unlock from GAME_DESIGN.md (8 -> 10 -> 12) is SCRAPPED. We go straight to 20x20.

### Code Change

In `src/core/game.js`, line 36:

```javascript
// OLD
this.grid = new Grid(8, 8);

// NEW
this.grid = new Grid(20, 20);
```

That is literally the only change for grid size. The `Grid` class already accepts width/height parameters. The renderer already loops over `grid.width` and `grid.height`. BEAUTIFUL ARCHITECTURE. Thank you past engineers.

### Milestone Updates

The city milestone thresholds in `GAME_DESIGN.md` Section 4 need updating:

| Old Trigger | New Trigger | Event |
|-------------|-------------|-------|
| 32 buildings (half of 64) | 100 buildings (quarter of 400) | "Metropolis!" |
| 64 buildings (full 8x8) | 200 buildings (half of 400) | "MEGA CITY!" |
| -- | 400 buildings (full 20x20) | "LEGENDARY CITY!" (NEW milestone!) |

The "LEGENDARY CITY!" milestone at 400 buildings gets the most EPIC celebration we have ever created. FULL SCREEN fireworks. Every building sparkles. A fleet of blimps. A DRAGON flies across the sky. (Okay maybe not a dragon. But CLOSE.)

---

## 2. Camera System

With a 20x20 grid, the isometric view is way too large to fit on screen at default zoom. We need a camera.

### Camera State

Add a `Camera` class or camera properties to the `Game` class:

```javascript
// Camera state
this.camera = {
  x: 0,          // World-space offset X (pixels)
  y: 0,          // World-space offset Y (pixels)
  zoom: 1.0,     // Zoom multiplier (0.5 = zoomed out, 2.0 = zoomed in)
  targetX: 0,    // Smooth interpolation target
  targetY: 0,
  targetZoom: 1.0,

  // Constraints
  minZoom: 0.4,
  maxZoom: 2.0,
  defaultZoom: 0.7,  // Default zoom for 20x20 to fit nicely
};
```

### Initial Camera Position

On game start, the camera should be centered on the middle of the grid with `defaultZoom` (0.7) so the player can see most of the map. This gives an overview feel -- "here is your empty world, now BUILD."

```javascript
// Center camera on grid center at startup
const centerGrid = { x: grid.width / 2, y: grid.height / 2 };
const centerScreen = renderer.gridToScreen(centerGrid.x, centerGrid.y);
camera.x = -centerScreen.x + canvas.width / 2;
camera.y = -centerScreen.y + canvas.height / 2;
```

### Camera Transform in Renderer

The renderer's `gridToScreen()` method currently uses raw `offsetX`/`offsetY`. These need to incorporate the camera:

```javascript
gridToScreen(gridX, gridY) {
  const x = (gridX - gridY) * (this.tileWidth / 2);
  const y = (gridX + gridY) * (this.tileHeight / 2);

  // Apply camera transform
  const cam = this.game.camera;
  const screenX = (x + cam.x) * cam.zoom + this.game.canvas.width / 2;
  const screenY = (y + cam.y) * cam.zoom + this.game.canvas.height / 2;

  return { x: screenX, y: screenY };
}
```

**IMPORTANT:** The old `this.offsetX = canvas.width / 2` and `this.offsetY = canvas.height / 3` lines in `render()` should be REMOVED. The camera replaces this centering logic entirely.

### Inverse Transform (Screen to Grid)

`InputHandler.screenToGrid()` must also be updated to account for camera:

```javascript
screenToGrid(screenX, screenY) {
  const cam = this.game.camera;

  // Reverse camera transform
  const worldX = (screenX - this.game.canvas.width / 2) / cam.zoom - cam.x;
  const worldY = (screenY - this.game.canvas.height / 2) / cam.zoom - cam.y;

  // Reverse isometric projection
  const tileW = this.game.renderer.tileWidth;
  const tileH = this.game.renderer.tileHeight;

  // Offset by half tile height for hit-zone centering
  const relY = worldY - tileH / 2;

  const gridX = Math.floor((worldX / tileW + relY / tileH) / 2);
  const gridY = Math.floor((relY / tileH - worldX / tileW) / 2);

  return { gridX, gridY };
}
```

---

## 3. Camera Controls

### Mouse/Trackpad Controls

| Input | Action |
|-------|--------|
| **Click-drag (middle mouse or right-click drag)** | Pan the camera |
| **Scroll wheel** | Zoom in/out |
| **Pinch gesture (trackpad)** | Zoom in/out |

**Note:** Left-click is already used for building placement/upgrade. Camera pan must use a different button. Options:
- Option A: Right-click drag to pan (conflict: right-click usually opens context menu)
- Option B: Middle-mouse drag to pan (not all mice have middle button)
- Option C: Left-click drag on empty space pans, left-click on tiles places/upgrades
- **RECOMMENDED: Option C.** If the user clicks and drags, it is a pan. If they click without dragging (mouse-down and mouse-up on the same tile), it is a place/upgrade action. This is the most natural for a 4-year-old who does not have a middle mouse button.

#### Pan Implementation (Option C)

```javascript
// In InputHandler
onMouseDown(e) {
  this.dragStart = { x: e.clientX, y: e.clientY };
  this.isDragging = false;
  this.dragStartCameraX = this.game.camera.x;
  this.dragStartCameraY = this.game.camera.y;
}

onMouseMove(e) {
  if (this.dragStart) {
    const dx = e.clientX - this.dragStart.x;
    const dy = e.clientY - this.dragStart.y;

    // If moved more than 5px, it is a drag, not a click
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      this.isDragging = true;
      this.game.camera.x = this.dragStartCameraX + dx / this.game.camera.zoom;
      this.game.camera.y = this.dragStartCameraY + dy / this.game.camera.zoom;
    }
  }

  // Update hovered cell (for highlight)
  this.hoveredCell = this.screenToGrid(e.clientX, e.clientY);
}

onMouseUp(e) {
  if (!this.isDragging) {
    // It was a click, not a drag -- handle as place/upgrade
    this.onClick(e);
  }
  this.dragStart = null;
  this.isDragging = false;
}
```

#### Zoom Implementation

```javascript
// In InputHandler constructor
this.game.canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

onWheel(e) {
  e.preventDefault();
  const cam = this.game.camera;
  const zoomDelta = -e.deltaY * 0.001;

  // Zoom toward mouse position
  const mouseWorldBefore = this.screenToWorld(e.clientX, e.clientY);

  cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom + zoomDelta));

  // Adjust camera position so the world point under the mouse stays under the mouse
  const mouseWorldAfter = this.screenToWorld(e.clientX, e.clientY);
  cam.x += (mouseWorldAfter.x - mouseWorldBefore.x);
  cam.y += (mouseWorldAfter.y - mouseWorldBefore.y);
}
```

### Keyboard Controls (WASD)

| Key | Action |
|-----|--------|
| W / Arrow Up | Pan camera up |
| A / Arrow Left | Pan camera left |
| S / Arrow Down | Pan camera down |
| D / Arrow Right | Pan camera right |
| Q or - | Zoom out |
| E or + | Zoom in |
| Home or 0 | Reset camera to default position/zoom |

Pan speed: 400 pixels per second (adjusted by zoom level).

```javascript
// In InputHandler or a new KeyboardHandler
const PAN_SPEED = 400;

updateKeyboard(dt) {
  const cam = this.game.camera;
  const speed = PAN_SPEED / cam.zoom; // Faster when zoomed out

  if (this.keys['w'] || this.keys['ArrowUp'])    cam.y += speed * dt;
  if (this.keys['s'] || this.keys['ArrowDown'])   cam.y -= speed * dt;
  if (this.keys['a'] || this.keys['ArrowLeft'])   cam.x += speed * dt;
  if (this.keys['d'] || this.keys['ArrowRight'])  cam.x -= speed * dt;

  if (this.keys['q'] || this.keys['-']) cam.zoom = Math.max(cam.minZoom, cam.zoom - 0.5 * dt);
  if (this.keys['e'] || this.keys['=']) cam.zoom = Math.min(cam.maxZoom, cam.zoom + 0.5 * dt);
}
```

### Gamepad Controls

| Input | Action |
|-------|--------|
| **Right stick** | Pan camera |
| **L2 (axis)** | Zoom out (proportional to trigger depth) |
| **R2 (axis)** | Zoom in (proportional to trigger depth) |

This keeps left stick for cursor movement and right stick for camera -- standard dual-stick controls.

```javascript
// In GamepadHandler._processGamepad()
// Right stick (axes 2 and 3) for camera pan
const rx = gp.axes[2] || 0;
const ry = gp.axes[3] || 0;
const camDeadzone = 0.15;
const camSpeed = 300 / this.game.camera.zoom;

if (Math.abs(rx) > camDeadzone || Math.abs(ry) > camDeadzone) {
  this.game.camera.x -= rx * camSpeed * dt;
  this.game.camera.y -= ry * camSpeed * dt;
}

// L2/R2 for zoom (axes or buttons depending on mapping)
const l2 = gp.buttons[6] ? gp.buttons[6].value : 0;
const r2 = gp.buttons[7] ? gp.buttons[7].value : 0;

if (r2 > 0.1) {
  this.game.camera.zoom = Math.min(this.game.camera.maxZoom, this.game.camera.zoom + r2 * 1.0 * dt);
}
if (l2 > 0.1) {
  this.game.camera.zoom = Math.max(this.game.camera.minZoom, this.game.camera.zoom - l2 * 1.0 * dt);
}
```

### Touch Controls (Mobile)

| Gesture | Action |
|---------|--------|
| **Single-finger drag** | Pan camera (same drag threshold as mouse) |
| **Two-finger pinch** | Zoom in/out |
| **Single tap** | Place/upgrade building |

Touch pan and pinch-zoom implementation:

```javascript
onTouchStart(e) {
  if (e.touches.length === 1) {
    // Single finger: potential pan or tap
    this.touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    this.isTouchDragging = false;
  } else if (e.touches.length === 2) {
    // Two fingers: pinch zoom
    this.pinchStartDist = this._touchDistance(e.touches[0], e.touches[1]);
    this.pinchStartZoom = this.game.camera.zoom;
  }
}

onTouchMove(e) {
  e.preventDefault();
  if (e.touches.length === 1 && this.touchStart) {
    const dx = e.touches[0].clientX - this.touchStart.x;
    const dy = e.touches[0].clientY - this.touchStart.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      this.isTouchDragging = true;
      this.game.camera.x += dx / this.game.camera.zoom;
      this.game.camera.y += dy / this.game.camera.zoom;
      this.touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  } else if (e.touches.length === 2 && this.pinchStartDist) {
    const dist = this._touchDistance(e.touches[0], e.touches[1]);
    const scale = dist / this.pinchStartDist;
    this.game.camera.zoom = Math.max(
      this.game.camera.minZoom,
      Math.min(this.game.camera.maxZoom, this.pinchStartZoom * scale)
    );
  }
}

onTouchEnd(e) {
  if (!this.isTouchDragging && e.changedTouches.length === 1) {
    // It was a tap, not a drag
    const touch = e.changedTouches[0];
    this.onClick({ clientX: touch.clientX, clientY: touch.clientY });
  }
  this.touchStart = null;
  this.isTouchDragging = false;
  this.pinchStartDist = null;
}

_touchDistance(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}
```

---

## 4. Camera Smoothing

The camera should NOT snap instantly. All camera movement should use smooth interpolation for that buttery GAME FEEL.

```javascript
// In Game.update(dt)
updateCamera(dt) {
  const cam = this.camera;
  const lerp = 1 - Math.pow(0.001, dt); // Smooth ~60fps interpolation

  // For keyboard/gamepad driven movement, targetX/Y are updated directly.
  // For mouse drag, x/y are updated directly (no smoothing on drag -- feels laggy).

  // Smooth zoom always
  cam.zoom += (cam.targetZoom - cam.zoom) * lerp;
}
```

Actually, for drag-based panning, do NOT smooth. Direct 1:1 movement feels best for drag. Only smooth for keyboard/gamepad panning and zoom changes.

---

## 5. Camera Bounds

The camera should be constrained so the player cannot pan infinitely into the void.

```javascript
clampCamera() {
  const cam = this.camera;
  const grid = this.grid;
  const renderer = this.renderer;

  // Calculate the world-space bounding box of the grid
  const topLeft = renderer.gridToWorldSpace(0, 0);
  const topRight = renderer.gridToWorldSpace(grid.width, 0);
  const bottomLeft = renderer.gridToWorldSpace(0, grid.height);
  const bottomRight = renderer.gridToWorldSpace(grid.width, grid.height);

  // Add generous padding (2 tiles worth) so the edges don't feel claustrophobic
  const padding = renderer.tileWidth * 2;

  const worldMinX = Math.min(topLeft.x, bottomLeft.x) - padding;
  const worldMaxX = Math.max(topRight.x, bottomRight.x) + padding;
  const worldMinY = Math.min(topLeft.y, topRight.y) - padding;
  const worldMaxY = Math.max(bottomLeft.y, bottomRight.y) + padding;

  // Clamp camera so at least part of the grid is always visible
  const halfScreenW = this.canvas.width / (2 * cam.zoom);
  const halfScreenH = this.canvas.height / (2 * cam.zoom);

  cam.x = Math.max(-(worldMaxX - halfScreenW), Math.min(-(worldMinX + halfScreenW), cam.x));
  cam.y = Math.max(-(worldMaxY - halfScreenH), Math.min(-(worldMinY + halfScreenH), cam.y));
}
```

---

## 6. Mini-Map

A small mini-map in the corner shows the entire grid at once, so the player always knows where they are. THIS IS ESSENTIAL for a 20x20 grid.

### Position and Size

- **Location:** Bottom-left corner of the screen
- **Size:** 160x80 pixels (fixed, does not scale with window)
- **Padding:** 12px from screen edges
- **Background:** Semi-transparent dark (#000000 at 60% opacity)
- **Border:** 1px white at 30% opacity

### What It Shows

- Every tile as a tiny 4x2 pixel diamond (isometric)
- Empty tiles: dark green
- Building tiles: colored dot matching building type color
- Auto-road tiles: grey dot
- Decoration tiles: bright green dot
- **Camera viewport rectangle:** White outline showing what the main view can currently see

### Interaction

- **Click on the mini-map:** Instantly move the camera to center on the clicked position.
- **Drag on the mini-map:** Drag the viewport rectangle around (scrub through the map fast).

### Rendering

The mini-map should be rendered to an off-screen canvas and only re-rendered when the grid changes (building placed/removed). The viewport rectangle updates every frame.

```javascript
// In a new MiniMap class or inside UIManager

renderMiniMap(ctx, canvas) {
  const mapW = 160;
  const mapH = 80;
  const mapX = 12;
  const mapY = canvas.height - mapH - 12;

  // Background
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  // Scale grid to fit mini-map
  const gridW = this.game.grid.width;
  const gridH = this.game.grid.height;
  const tileW = mapW / gridW;  // ~8px per tile
  const tileH = mapH / gridH;  // ~4px per tile

  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      const px = mapX + gx * tileW;
      const py = mapY + gy * tileH;

      const cell = this.game.grid.getCell(gx, gy);
      if (cell && !cell.isDecoration) {
        // Building: use its primary color
        ctx.fillStyle = cell.colors[0];
      } else if (cell && cell.isDecoration) {
        ctx.fillStyle = '#44cc44';
      } else if (this.game.grid.autoRoads && this.game.grid.autoRoads[gy][gx]) {
        ctx.fillStyle = '#888888';
      } else {
        ctx.fillStyle = '#1a3d12';
      }
      ctx.fillRect(px, py, tileW - 0.5, tileH - 0.5);
    }
  }

  // Viewport rectangle
  // (This requires converting screen bounds to grid coords and then to mini-map coords)
  // ... implementation details depend on final camera transform
}
```

---

## 7. Zoom-Level Visual Detail Scaling

At different zoom levels, we should adjust rendering detail for performance AND readability:

| Zoom Level | Detail Level |
|------------|-------------|
| 0.4 - 0.6 | **Overview:** No windows. No roof details. Buildings are solid colored blocks. Level text hidden. Great for seeing the whole city at once. |
| 0.6 - 0.9 | **Normal:** Current detail level. Windows, roof details, level indicators. This is the default play view. |
| 0.9 - 1.5 | **Close:** Full detail. All effects visible. Sparkles, smoke, car animations. |
| 1.5 - 2.0 | **Macro:** Full detail plus enhanced particle effects. Individual window panes visible. Pixel-perfect rendering. For admiring your city up close. |

This is a polish item but very important for performance on the 20x20 grid. At 0.4 zoom with 400 buildings, we do NOT want to render 400 * 20 windows.

```javascript
// In Renderer
getDetailLevel() {
  const zoom = this.game.camera.zoom;
  if (zoom < 0.6) return 'overview';
  if (zoom < 0.9) return 'normal';
  if (zoom < 1.5) return 'close';
  return 'macro';
}

drawBuilding(building) {
  const detail = this.getDetailLevel();

  // Always draw building faces
  // ...

  if (detail !== 'overview') {
    this.drawWindows(...);
    Effects.drawRoofDetails(...);
  }

  if (detail === 'close' || detail === 'macro') {
    // Extra particle effects, enhanced sparkles
  }

  if (detail !== 'overview') {
    // Level indicator text
    ctx.fillText(`Lv${building.level}`, ...);
  }
}
```

---

## 8. Auto-Center on Placement

When the player places a building, gently nudge the camera to keep the action visible. Do NOT aggressively snap -- just a gentle drift.

```javascript
onBuildingPlaced(gridX, gridY) {
  const screen = this.renderer.gridToScreen(gridX, gridY);
  const cam = this.camera;

  // Only nudge if the placed building is near the edge of the viewport
  const margin = 100; // pixels from screen edge
  const canvasW = this.canvas.width;
  const canvasH = this.canvas.height;

  if (screen.x < margin || screen.x > canvasW - margin ||
      screen.y < margin || screen.y > canvasH - margin) {
    // Gently nudge camera toward the building
    cam.targetX = cam.x + (canvasW / 2 - screen.x) * 0.3;
    cam.targetY = cam.y + (canvasH / 2 - screen.y) * 0.3;
  }
}
```

---

## 9. Implementation Plan

### Phase 1: Core (MUST SHIP)

1. Add `camera` state object to `Game` class
2. Update `Renderer.gridToScreen()` to apply camera transform
3. Update `InputHandler.screenToGrid()` for inverse camera transform
4. Implement mouse drag-to-pan (Option C: drag = pan, click = action)
5. Implement scroll-wheel zoom
6. Set initial camera to center on grid at 0.7 zoom
7. Add camera bounds clamping
8. Change grid size from 8x8 to 20x20
9. Update touch controls for pan and pinch-zoom

### Phase 2: Controls (SHOULD SHIP)

10. Add WASD keyboard panning
11. Add Q/E keyboard zoom
12. Update `GamepadHandler` with right-stick camera pan
13. Update `GamepadHandler` with L2/R2 zoom triggers
14. Add Home key to reset camera

### Phase 3: Polish (NICE TO HAVE)

15. Implement mini-map rendering
16. Implement mini-map click-to-navigate
17. Implement zoom-level detail scaling
18. Implement auto-center nudge on building placement
19. Camera smoothing for keyboard/gamepad input
20. Update milestone thresholds for larger grid

---

## 10. Files to Modify

| File | Changes |
|------|---------|
| `src/core/game.js` | Add camera state, change grid to 20x20, add `updateCamera()` call in update loop |
| `src/rendering/renderer.js` | Update `gridToScreen()` with camera transform, remove hardcoded offsets, add detail level scaling, add `gridToWorldSpace()` helper |
| `src/core/input.js` | Update `screenToGrid()` for camera, add drag-to-pan, add scroll zoom, update touch handling for pan/pinch, add WASD key handlers |
| `src/core/gamepad.js` | Add right-stick camera pan, L2/R2 zoom, update cursor bounds for 20x20 grid |
| `src/ui/uiManager.js` | Add mini-map rendering (or create new `src/ui/miniMap.js`) |
| `src/core/milestones.js` | Update milestone thresholds for 400-tile grid |

### New Files

| File | Purpose |
|------|---------|
| `src/ui/miniMap.js` (optional) | Mini-map renderer class, could also live inside `uiManager.js` |

---

## 11. Interaction with Other Systems

- **Auto-Roads (SPECS_AUTO_ROADS.md):** Roads render in world space, so camera transform applies automatically. No special handling needed. Mini-map should show road tiles as grey dots.
- **Weather particles:** Rain/snow particles are rendered in SCREEN space (they fill the viewport, not the world). No change needed. They should NOT move with the camera.
- **Day/Night sky:** Sky gradient is rendered in screen space. No change needed.
- **Fireworks/milestones:** Fireworks are rendered in screen space (centered on screen). No change needed.
- **UI panels:** All UI (building selection, coin counter, milestone banners) are rendered in screen space on top of everything. No change needed.
- **Gift box:** Gift box position is in grid space, so it should be transformed through the camera. It will move with the world, which is correct -- the player needs to navigate to it.
- **Save/Load:** Camera position and zoom should be saved and restored. Add `camera.x`, `camera.y`, `camera.zoom` to save data.

---

## 12. Performance Considerations

### Rendering Culling

With a 20x20 grid, many tiles will be off-screen at any given zoom level. We should skip rendering tiles that are not visible:

```javascript
// In Renderer.render()
for (let y = 0; y < grid.height; y++) {
  for (let x = 0; x < grid.width; x++) {
    const screen = this.gridToScreen(x, y);

    // Skip tiles that are completely off-screen
    // (generous margin for tall buildings that extend above their tile)
    const margin = 300; // pixels, accounts for tallest possible building
    if (screen.x < -margin || screen.x > canvas.width + margin ||
        screen.y < -margin || screen.y > canvas.height + margin) {
      continue;
    }

    this.drawGroundTile(x, y);
  }
}
```

This is the single most important optimization. At 0.4 zoom, a 20x20 grid would render ~100 tiles instead of ~400. At 1.0 zoom, even fewer are visible.

### Tile Size Scaling

The renderer should scale tile dimensions by zoom level. This means `tileWidth` and `tileHeight` are effectively `baseTileWidth * zoom` and `baseTileHeight * zoom`. This is already handled by the camera transform in `gridToScreen()`, but worth noting: we do NOT change the actual `tileWidth`/`tileHeight` values. The zoom is applied as a transform.

---

## 13. Edge Cases

1. **Window resize:** Camera should maintain its center point when the window resizes. The `resize()` handler already exists; just verify the camera offset still makes sense.
2. **Zoom at min/max:** Clamp strictly. Do not allow zoom below 0.4 or above 2.0.
3. **Gamepad cursor at grid edge:** The cursor should still clamp to `[0, grid.width-1]` and `[0, grid.height-1]`. If the cursor is near the edge of the screen while using gamepad, the camera should auto-pan to keep the cursor visible.
4. **Mini-map click while zoomed in:** Should work. Click position on mini-map maps to grid coords, camera centers there.
5. **Building placement while panning:** The drag threshold (5px for mouse, 10px for touch) prevents accidental placement during pan. This is critical.
6. **Very slow devices:** The culling optimization should keep frame rate stable. If needed, force `overview` detail level on slow devices.

---

## 14. Camera Feel

This is THE MOST IMPORTANT SECTION. The camera is something the player interacts with CONSTANTLY. If it feels bad, the WHOLE GAME feels bad.

### Pan Feel
- **Mouse drag:** 1:1 movement. No smoothing. No inertia. Immediate response. The world moves exactly with your mouse. This is NON-NEGOTIABLE.
- **Keyboard WASD:** Smooth acceleration. Starts slow, speeds up over 0.3 seconds to max speed. Decelerates when key is released over 0.2 seconds. Feels like gliding.
- **Gamepad right stick:** Proportional speed. Stick barely tilted = slow pan. Stick fully tilted = fast pan. No dead-start. Smooth.
- **Touch drag:** 1:1 movement. Same as mouse. No inertia after release (inertia feels bad in city builders -- you want CONTROL, not momentum).

### Zoom Feel
- **Scroll wheel:** Zoom toward mouse cursor (not toward screen center). This is the standard and expected behavior. Each scroll notch = ~10% zoom change.
- **Pinch:** Zoom toward the midpoint between the two fingers. Standard behavior.
- **Keyboard Q/E:** Smooth zoom at 50% per second. Zooms toward screen center.
- **Gamepad L2/R2:** Proportional zoom speed. Zooms toward the gamepad cursor position (if cursor is active) or screen center.

### Camera Transition Feel
- When clicking the mini-map to jump to a location: smooth 0.4-second ease-out transition. NOT instant. The camera should GLIDE there so the player maintains spatial awareness.

---

## FINAL NOTE

A bigger map is not just "more tiles." It is a TRANSFORMATION of the game's identity. An 8x8 grid is a toy. A 20x20 grid is a WORLD. When Randy scrolls across his city and sees districts he built earlier, clusters of skyscrapers he forgot about, little road networks connecting neighborhoods -- THAT is the moment this game goes from "cute" to "I MADE THIS." That sense of ownership over a sprawling creation is the ENTIRE POINT of a city builder.

The camera is the player's EYES. If the eyes feel good, the whole game feels good. Spend extra time on the camera feel. Test it on trackpad. Test it on mouse. Test it on gamepad. Test it with touch. It has to feel PERFECT on all of them.

LET'S GO BIG.

-- Pixel Pete
