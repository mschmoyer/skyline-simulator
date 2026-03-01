# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Skyline Simulator is an isometric pixel art city builder game for kids (target: 4-year-old). It's a vanilla JavaScript web app using HTML5 Canvas for rendering and Web Audio API for synthesized sounds — no frameworks, no audio files.

## Commands

```bash
npm run dev        # Vite dev server at http://localhost:5173
npm run build      # Production build → dist/
npm run preview    # Preview production build
npm run lint       # ESLint check on src/
npm run lint:fix   # ESLint auto-fix
```

No test suite is configured yet (Playwright is installed but unused).

## Architecture

### Game Loop

`main.js` creates a `Game` instance → `game.start()` → RAF loop calls `update(dt)` then `render()` at 60 FPS.

### System Orchestration

The `Game` class (`src/core/game.js`) is the central orchestrator. It owns all state (coins, tier, placement mode) and instantiates ~15 subsystems. All game state mutations must go through Game methods — subsystems read state but call Game methods to change it.

### Directory Layout

- `src/core/` — Game logic: Game, Grid, Building, InputHandler, Camera, DayNightCycle, etc.
- `src/rendering/` — Canvas drawing: Renderer (68KB, handles all isometric projection and layered drawing), effects, particles, weather, vehicles
- `src/audio/` — AudioManager (synthesized sounds via Web Audio API, no audio files)
- `src/ui/` — UIManager (DOM-based buttons/panels rendered into `#ui-overlay`)

### Rendering Pipeline (layer order)

Sky gradient → ground tiles (with zone tints) → auto-roads → building shadows → buildings/decorations (back-to-front isometric) → weather → vehicles → particles → milestones/fireworks → DOM UI overlay

### Key Patterns

- **One class per file**, filename matches class in camelCase (e.g., `AudioManager` → `audioManager.js`)
- **Rendering is pure** — draw functions read state but never mutate it; Renderer handles all canvas drawing
- **DOM for UI, Canvas for game world** — interactive UI lives in `#ui-overlay` div
- **All audio through AudioManager** — never create Web Audio objects elsewhere; call `this.game.audio.play('soundName')`
- **Configuration-driven** — building types defined in `BUILDING_CONFIGS`, decorations in `DECORATION_CONFIGS`, progression via `TIERS`

### Grid System

16×16 cell grid with terrain layer (land/water/riverbank via procedural river generation). Buildings placed on grid cells; income calculated per building with multipliers from zone, happiness, utilities, and roads.

### Adding New Systems

1. Create class in appropriate `src/` subdirectory
2. Wire into Game (instantiate in constructor, call update/render)
3. Add sounds in `AudioManager.createSounds()`, play via `this.game.audio.play()`
4. Build UI as DOM elements appended to `#ui-overlay`

## Coding Conventions

- ES modules only; always include `.js` extension in imports
- `const` by default, `let` for reassignment, never `var`
- Strict equality (`===`), single quotes, semicolons required
- No magic numbers (except -1, 0, 0.5, 1, 2) — extract to named constants
- No allocations (`new`, `[]`, `{}`, closures) in update/render hot paths
- `Math.floor()` for pixel coordinates to avoid sub-pixel blurring
- ~40 line max per method; brief comments only for non-obvious logic
- No circular imports
- Unused `_` prefix for intentionally ignored function args

## Design Documents

- `GAME_DESIGN.md` — comprehensive game design document
- `CODING_STANDARDS.md` — full coding conventions and architectural rules
- `SPECS_GAMEPLAY_V2.md` — zoning, population, happiness, utilities specs
- `SPECS_AUTO_ROADS.md` — auto-road generation algorithm
- `SPECS_BIG_MAP.md` — 20×20 grid expansion + camera system
- `FEATURE_BACKLOG.md` — prioritized feature list (P0/P1/P2)
