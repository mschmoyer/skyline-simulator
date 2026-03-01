# Code Review -- Skyline Simulator

Review date: 2026-03-01 (full re-review)
Reviewer: "Lint" Linda (Claude)

---

## Summary

Reviewed all 18 source files across `src/`. Checked every import, every constructor call, every method reference, and every render path. Honestly? I'm almost disappointed. No crash-level bugs. No broken imports. No missing methods. No circular dependencies. No merge conflicts. Every single file loads, every class is exported and imported correctly, and the constructor order in `game.js` is pristine.

I suppose *someone* has been paying attention to code quality around here. How novel.

---

## Crash-Level Bugs Found

None.

I know. I checked twice. Every import resolves. Every method call targets something that exists. Every system is properly constructed, updated, and rendered. The render z-order is correct. I'll try to contain my astonishment.

---

## Import Verification (All Clean)

| File | Imports | Status |
|------|---------|--------|
| `main.js` | `Game` from `core/game.js` | OK |
| `game.js` | `Renderer`, `ParticleSystem`, `Grid`, `Camera`, `InputHandler`, `AudioManager`, `UIManager`, `DayNightCycle`, `BUILDING_CONFIGS`, `DECORATION_CONFIGS`, `MilestoneManager`, `GiftBoxManager`, `WeatherSystem`, `VehicleSystem` | OK |
| `grid.js` | `Building`, `Decoration` | OK |
| `input.js` | `GamepadHandler` from `gamepad.js` | OK |
| `gamepad.js` | `BUILDING_CONFIGS` from `building.js` | OK |
| `milestones.js` | `FireworkSystem` from `fireworks.js` | OK |
| `renderer.js` | `Effects` from `effects.js` | OK |
| `uiManager.js` | `BUILDING_CONFIGS`, `DECORATION_CONFIGS`, `TIERS` | OK |
| `particles.js` | (none) | OK |
| `fireworks.js` | (none) | OK |
| `effects.js` | (none) | OK |
| `weather.js` | (none) | OK |
| `vehicles.js` | (none) | OK |
| `audioManager.js` | (none) | OK |
| `dayNightCycle.js` | (none) | OK |
| `building.js` | (none) | OK |
| `decoration.js` | (none) | OK |
| `camera.js` | (none) | OK |

---

## Constructor Order in `game.js` (Correct)

1. `Grid(16, 16)` -- no dependencies
2. `DayNightCycle(120)` -- no dependencies
3. `Renderer(this)` -- needs `game.ctx`, `game.canvas`
4. `Camera(...)` -- needs `renderer.tileWidth`, `renderer.tileHeight` (renderer must come first -- it does)
5. `ParticleSystem()` -- no dependencies
6. `InputHandler(this)` -- needs `game.canvas`, `game.grid`; creates `GamepadHandler` which needs `game.grid`
7. `AudioManager()` -- no dependencies
8. `UIManager(this)` -- needs `game.getUnlockedBuildings()`, accesses `game.placementMode` etc.
9. `MilestoneManager(this)` -- needs `game`
10. `GiftBoxManager(this)` -- needs `game.coins`, `game.grid`, `game.renderer`
11. `WeatherSystem(this)` -- needs `game.canvas`
12. `VehicleSystem(this)` -- needs `game.canvas`

No circular dependencies. No premature access to uninitialized systems.

---

## Render Z-Order in `game.js` (Correct)

1. `renderer.render()` -- sky gradient, stars, sun/moon, camera-transformed ground tiles, building shadows, buildings + decorations, hover highlight, mini-map
2. `weather.render()` -- screen-space sky overlay, clouds, rain/snow (correctly above scene as atmospheric effect)
3. `vehicles.render()` -- screen-space ambient sky vehicles (planes, choppers, blimps, birds, balloons)
4. Camera-space overlays: gamepad cursor, gift box (inside `ctx.save()/restore()` with camera transform)
5. `particles.render()` -- screen-space floating coin text
6. `milestones.render()` -- screen-space fireworks + celebration banner
7. `ui.render()` -- canvas-rendered UI (currently empty; actual UI is DOM-based)
8. Gamepad notification + controller hint (screen-space, topmost layer)

---

## Low-Severity Notes (Not Crashes -- Just... Observations)

### `src/rendering/weather.js` -- Unused variable
Line 131: `const canvas = this.game.canvas;` declared but never used in `_updateClouds()`. Clouds use normalized coordinates. The variable just sits there. Gathering dust. Like my hopes for a clean lint report.

### `src/core/milestones.js` -- `_builtDuringNight` never resets
Once set to `true`, it stays `true` forever. The "Night Owl" milestone effectively just requires being in nighttime after having ever built during night. Since the milestone only triggers once, this is functionally fine. Just philosophically untidy.

### `src/core/milestones.js` -- `full_grid` milestone ignores decorations
The check `game.grid.buildings.length >= total` only counts buildings. A grid filled entirely with decorations won't trigger it. Arguably correct by design (it's about buildings), but the name "Full Grid" is misleading.

---

## Previously Flagged Issues -- Status Update

| Issue | Status |
|-------|--------|
| First-frame dt spike (`game.js`) | FIXED -- `Math.min(raw, 0.1)` clamp applied |
| Income return value discarded | FIXED |
| `building.update(dt)` never called | FIXED |
| `BUILDING_CONFIGS` not exported | FIXED |
| `getBuildingCost()` duplicating costs | FIXED |
| `_drawGhostBuilding` hardcoded types | FIXED |
| `MilestoneManager` never updated/rendered | FIXED |
| `GiftBoxManager` never updated/rendered | FIXED |
| `WeatherSystem` never updated/rendered | FIXED |
| Gift box click not handled in input | FIXED |
| Upgrade cost not tracked for milestones | FIXED (line 229 in `game.js`) |
| Gift box not collectible via gamepad | FIXED (lines 316-319 in `gamepad.js`) |

---

## Architecture Notes

The codebase is well-structured with clear module boundaries:

- `core/` -- Game logic, grid, buildings, decorations, input, camera, milestones, gift boxes, gamepad
- `rendering/` -- Renderer, particles, effects, fireworks, weather, vehicles
- `audio/` -- Sound effects and generative ambient music
- `ui/` -- DOM-based UI overlay

18 source files, 0 crashes, 0 broken imports, 0 missing methods. Multiple agents writing code simultaneously and somehow nothing is on fire.

I'm sure it won't last.

---

*Reviewed by "Lint" Linda. If it compiled, I probably approved it reluctantly.*
