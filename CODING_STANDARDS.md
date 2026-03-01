# Skyline Simulator - Coding Standards

This document defines the coding conventions and architectural rules for the Skyline Simulator project. All contributors should follow these standards.

## Architecture

### File Organization

- **One class per file.** Every game class lives in its own file. The file name should match the class name in camelCase (e.g., `AudioManager` class in `audioManager.js`).
- **Directory structure:**
  - `src/core/` -- Game logic: Game, Grid, Building, InputHandler
  - `src/rendering/` -- Canvas drawing: Renderer and any future visual helpers
  - `src/audio/` -- Sound: AudioManager
  - `src/ui/` -- DOM-based UI: UIManager and any future panels/modals
  - `src/main.js` -- Entry point, wiring only (no logic)

### Module System

- Use **ES modules** (`import`/`export`) exclusively. No CommonJS (`require`/`module.exports`).
- Always include the `.js` extension in import paths (required by Vite for proper resolution).
- Avoid circular imports. If two modules need each other, refactor the shared dependency out.

## Naming Conventions

| Kind | Convention | Example |
|------|-----------|---------|
| Classes | PascalCase | `AudioManager`, `Building` |
| Methods, variables | camelCase | `placeBuilding`, `gridX` |
| Constants | UPPER_SNAKE_CASE | `TILE_WIDTH`, `MAX_LEVEL` |
| File names | camelCase | `audioManager.js`, `uiManager.js` |
| CSS classes (if used) | kebab-case | `ui-overlay`, `coin-display` |

## Constants and Magic Numbers

- **No magic numbers in logic.** Extract numeric literals into named constants at the top of the file or in a shared config object.
- Constants that are shared across files should be placed in a dedicated config or constants file (e.g., `src/core/constants.js`).
- Configuration objects (like `BUILDING_CONFIGS`) should be exported so other modules can reference them.

```js
// Good
const INCOME_INTERVAL_SECONDS = 3;
const GRID_SIZE = 8;

// Bad
this.incomeTimer = 3;
new Grid(8, 8);
```

## Game State Management

- **All game state mutations must go through the `Game` class.** No subsystem should directly modify game-level state (e.g., `coins`).
- The `Game` class owns the authoritative state. Other classes may read state but should call `Game` methods to change it.
- Building state changes (level, height) should also route through `Game` methods rather than being mutated directly by external code.

```js
// Good -- mutation through Game method
game.placeBuilding(x, y, 'house');

// Bad -- direct mutation from outside Game
game.coins -= 10;
game.grid.cells[y][x] = new Building(x, y, 'house');
```

## Rendering

### Canvas Rendering

- Rendering methods should be **pure drawing functions**: they read state and draw to the canvas, but never mutate game state.
- The `Renderer` class handles all canvas drawing. Individual classes should not draw themselves.
- Avoid creating new objects (arrays, objects, closures) inside the render loop. Pre-allocate and reuse where possible.
- Use `Math.floor()` for pixel coordinates to avoid sub-pixel blurring on the canvas.

### UI / DOM

- All interactive UI (buttons, labels, panels) should be **DOM-based**, rendered into the `#ui-overlay` div.
- The canvas is exclusively for game-world rendering (grid, buildings, effects).
- Use inline styles sparingly and only for dynamic values. For static styles, prefer CSS classes defined in `index.html` or a stylesheet.

## Audio

- **All audio must go through `AudioManager`.** Never create `AudioContext`, `OscillatorNode`, or other Web Audio API objects outside of `audioManager.js`.
- Sound definitions live in `AudioManager.createSounds()`.
- To play a sound from any system, call `this.game.audio.play('soundName')`.

## Input Handling

- All input event listeners are registered in `InputHandler`.
- `InputHandler` translates raw browser events into game actions by calling `Game` methods.
- Touch and mouse input should be handled uniformly where possible.

## Performance Guidelines

- **No allocations in the render/update hot path.** Avoid `new`, array literals `[]`, object literals `{}`, and closures inside `update(dt)` or `render()` methods.
- Cache computed values when they do not change every frame (e.g., grid-to-screen positions for static tiles).
- Use `requestAnimationFrame` for the game loop (already in place).
- Profile before optimizing -- do not add complexity without measured need.

## Error Handling

- Validate inputs at system boundaries (e.g., grid coordinates in `Grid.canPlace()`).
- Fail gracefully: return `false` or `null` rather than throwing on expected failures (e.g., insufficient coins, invalid placement).
- Use `console.warn()` for recoverable issues during development. Remove or gate behind a debug flag before release.

## Code Style

- Run `npm run lint` before submitting code. Fix all errors; warnings should be addressed when reasonable.
- Use `const` by default. Use `let` only when reassignment is needed. Never use `var`.
- Use template literals instead of string concatenation.
- Use strict equality (`===` / `!==`), never loose equality.
- Keep functions short and focused. If a method exceeds ~40 lines, consider extracting helpers.
- Add a brief comment for non-obvious logic, but avoid commenting the obvious.

## Adding New Features

When adding a new system or feature:

1. Create a new class in the appropriate `src/` subdirectory.
2. Wire it into `Game` (instantiate in constructor, call `update`/`render` as needed).
3. Export the class and import it in `Game`.
4. Add any new constants to the top of the file or to a shared constants module.
5. If it needs sound, define the sound in `AudioManager.createSounds()` and call `this.game.audio.play()`.
6. If it needs UI, build DOM elements in the constructor and append to `#ui-overlay`.
