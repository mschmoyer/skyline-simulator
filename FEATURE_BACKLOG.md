# Skyline Simulator - Feature Backlog

**Priority Key:**
- **P0** = Must have for fun. The game is not fun without this.
- **P1** = Should have. Makes the game significantly better.
- **P2** = Nice to have. Polish and delight.

**Status Key:**
- DONE = Implemented and working
- IN PROGRESS = Partially implemented
- TODO = Not started

---

## P0 -- Must Have for Fun

### P0-009: Auto-Generated Roads
**Status:** DONE
**Description:** Roads automatically appear on empty tiles adjacent to 2+ buildings. No manual placement. The city builds its own road network organically as the player places buildings. Roads use context-sensitive tile selection (straight, corner, T-junction, crossroads) based on which neighbors have buildings. Roads provide a small income bonus (+1 per adjacent road, capped at +2 per building). Phase 2 adds tiny pixel cars driving along the road network. THIS MAKES THE CITY FEEL ALIVE.
**Design Ref:** SPECS_AUTO_ROADS.md
**Tasks:**
- [ ] Add `autoRoads[][]` layer to Grid class (separate from cells)
- [ ] Implement `recalculateRoads()` method with adjacency detection
- [ ] Implement road type selection lookup table (11 road types based on NSEW neighbors)
- [ ] Call `recalculateRoads()` after every `placeBuilding()` and `placeDecoration()` call
- [ ] Add `drawAutoRoad(roadData)` to Renderer (11 isometric road tile variants)
- [ ] Render roads after grass tiles, before building shadows
- [ ] Ensure `canPlace()` ignores auto-roads (buildings can be placed over them)
- [ ] Add road adjacency income bonus (+1 per adjacent road, cap +2) in `calculateIncome()`
- [ ] Night-mode road rendering (streetlights at intersections, brighter lane markings)
- [ ] Remove or deprecate manual "road" decoration type (auto-roads replace it)
- [ ] Phase 2: RoadCarManager (tiny cars drive along roads, max 6 active, 4 colors)
- [ ] Phase 2: Car pathfinding (follow connected roads, random at intersections)

### P0-010: Bigger Map (16x16) + Camera System
**Status:** DONE
**Description:** Expand the grid from 8x8 (64 tiles) to 20x20 (400 tiles). Add a full camera system with pan (mouse drag, WASD, gamepad right stick, touch drag) and zoom (scroll wheel, pinch, Q/E keys, gamepad L2/R2). Mini-map in the corner showing the whole city. Zoom-level detail scaling for performance. The 8x8 grid fills up too fast -- 20x20 gives room for a REAL city with neighborhoods, road networks, and districts.
**Design Ref:** SPECS_BIG_MAP.md
**Tasks:**
- [ ] Add camera state object to Game (x, y, zoom, constraints)
- [ ] Update `Renderer.gridToScreen()` to apply camera transform
- [ ] Update `InputHandler.screenToGrid()` for inverse camera transform
- [ ] Change grid from 8x8 to 20x20
- [ ] Implement mouse drag-to-pan (click = place, drag = pan, 5px threshold)
- [ ] Implement scroll-wheel zoom (zoom toward cursor)
- [ ] Implement touch drag-to-pan and pinch-to-zoom
- [ ] Add WASD keyboard panning with smooth acceleration
- [ ] Add Q/E keyboard zoom
- [ ] Update GamepadHandler: right stick for camera pan
- [ ] Update GamepadHandler: L2/R2 for zoom
- [ ] Set initial camera centered on grid at 0.7 zoom
- [ ] Add camera bounds clamping
- [ ] Implement rendering culling (skip off-screen tiles)
- [ ] Add zoom-level detail scaling (hide windows/details when zoomed out)
- [ ] Implement mini-map in bottom-left corner (160x80px)
- [ ] Mini-map click-to-navigate
- [ ] Update milestone thresholds for 400-tile grid (Metropolis at 100, Mega City at 200, Legendary City at 400)
- [ ] Save/restore camera position and zoom

### P0-001: Additional Building Types
**Status:** DONE
**Description:** Add Shop, Apartment, Hotel, Skyscraper, and Mega Tower building types beyond the current House/Office/Tower. Each with unique colors, heights, and income values. Randy needs VARIETY to keep building.
**Design Ref:** GAME_DESIGN.md Section 3
**Tasks:**
- [ ] Add Shop building config (cost: 15, income: 3, max level: 8)
- [ ] Add Apartment building config (cost: 30, income: 4, max level: 10)
- [ ] Add Hotel building config (cost: 40, income: 7, max level: 12)
- [ ] Add Skyscraper building config (cost: 100, income: 15, max level: 20)
- [ ] Add Mega Tower building config (cost: 200, income: 25, max level: 25)
- [ ] Assign unique color palettes to each building type
- [ ] Update UI building selection panel to show all types

### P0-002: Building Visual Stages
**Status:** TODO
**Description:** Buildings should visually transform as they level up, not just get taller. Each building has 6 visual stages (Tiny, Small, Medium, Tall, Skyscraper, MEGA) with distinct sprite appearances. This is THE core satisfaction of the game -- watching buildings GROW and CHANGE.
**Design Ref:** GAME_DESIGN.md Section 2
**Tasks:**
- [ ] Define stage breakpoints per building type
- [ ] Add stage-specific rendering logic (different shapes/details per stage)
- [ ] Add stage transition animation (sparkle burst + special sound)
- [ ] Add per-stage visual details (chimney smoke, flags, satellite dishes, etc.)

### P0-003: Generous Coin Economy
**Status:** DONE
**Description:** The economy must feel generous. A 4-year-old should NEVER feel stuck or unable to build. Coins should visibly float up from buildings. If the player hits 0 coins and has no income, a gift box should drop after 5 seconds.
**Design Ref:** GAME_DESIGN.md Section 2
**Tasks:**
- [ ] Implement visible coin float-up animation from each building on income tick
- [ ] Tune income tick rate (every 3 seconds)
- [ ] Implement "gift box" safety net (25 coins when stuck for 5 seconds)
- [ ] Add coin counter animation (numbers roll up, not snap)
- [ ] Show cost preview when hovering building placement

### P0-004: Building Placement Animation
**Status:** DONE
**Description:** When a building is placed, it should POP out of the ground with a fun squash-and-stretch animation and a dust cloud. The current simple scale animation needs more juice.
**Tasks:**
- [ ] Add squash-and-stretch keyframes to placement animation
- [ ] Add dust particle burst at base of building on placement
- [ ] Add screen shake (very subtle, optional) on larger buildings
- [ ] Ensure the "pop" feels instant and satisfying

### P0-005: Upgrade Animation
**Status:** DONE (flash + sparkle effects on upgrade)
**Description:** When a building is upgraded (tapped), it should visually stretch upward with a springy overshoot animation. The building grows, overshoots slightly, then settles into its new height.
**Tasks:**
- [ ] Implement spring-physics upgrade animation
- [ ] Add upward-moving glow/sparkle effect during upgrade
- [ ] Add ascending "whooop" sound pitch-matched to level
- [ ] New windows should "pop" in as the building grows

### P0-006: UI Building Selection Panel
**Status:** DONE
**Description:** The building selection panel needs to be large, colorful, and dead-simple for a 4-year-old. Big icons. Clear costs. Easy to tap. Show which buildings are locked/unlocked.
**Tasks:**
- [ ] Redesign building buttons to be at least 80x80px
- [ ] Add building preview icon on each button
- [ ] Show coin cost clearly on each button
- [ ] Grey out buildings the player cannot afford
- [ ] Lock icon on buildings not yet unlocked
- [ ] Animate button press (scale down on press, bounce on release)
- [ ] Show selected building with highlight border

### P0-007: Milestone Celebrations
**Status:** DONE
**Description:** When Randy hits milestones (first building, first skyscraper, full grid, etc.), BIG celebrations happen. Fireworks, banners, confetti, sounds. This is the primary reward feedback.
**Design Ref:** GAME_DESIGN.md Section 4
**Tasks:**
- [ ] Implement milestone tracking system
- [ ] Create fireworks particle effect
- [ ] Create confetti particle effect
- [ ] Create banner/popup system for milestone announcements
- [ ] Implement height milestones (level 5, 10, 15, 20, 25 triggers)
- [ ] Implement city milestones (5, 10, 20, 100, 200, 400 buildings -- updated for 20x20 grid)
- [ ] Implement coin milestones (100, 500, 2000, 10000)

### P0-008: Tier Unlock System
**Status:** DONE
**Description:** Buildings unlock in tiers as the player earns total coins. Tier 1 (House, Shop) available from start. Tier 2 (Office, Apartment) at 100 coins. Tier 3 (Hotel, Tower) at 500 coins. Tier 4 (Skyscraper, Mega Tower) at 2000 coins.
**Design Ref:** GAME_DESIGN.md Section 3
**Tasks:**
- [ ] Track total coins earned (separate from current coin balance)
- [ ] Define unlock thresholds per tier
- [ ] Show unlock notification when new tier becomes available
- [ ] Update building selection UI to reflect unlocked tiers
- [ ] Play celebration when new buildings unlock

### P0-011: Zoning System
**Status:** DONE
**Description:** Every building belongs to a zone: Residential (House, Apartment), Commercial (Shop, Hotel), or Industrial (Office, Tower, Skyscraper, Megatower, Power Plant, Water Tower). Zone balance (having a mix of all three) provides a global income multiplier from 1.0x (all one zone) to 1.5x (perfectly balanced). Zones are indicated visually by colored ground tints, base glows, and mini-map colors. NO extra steps for the player -- the zone is automatic based on building type. This system encourages variety and rewards exploration of different building types.
**Design Ref:** SPECS_GAMEPLAY_V2.md Section 2
**Tasks:**
- [ ] Add `zone` property to all entries in `BUILDING_CONFIGS` (residential, commercial, industrial)
- [ ] Create `ZoneManager` class in `src/core/zoneManager.js` with zone counting and spread calculation
- [ ] Wire `ZoneManager` into Game constructor, call `recalculate()` on building placement
- [ ] Apply `zoneBalanceMultiplier` in `Grid.calculateIncome()`
- [ ] Add zone tint overlay on ground tiles in `Renderer.drawGroundTile()`
- [ ] Add zone glow ellipse at building bases in `Renderer.drawBuilding()`
- [ ] Update mini-map to render building dots in zone colors instead of building colors
- [ ] Add zone balance bar UI element (tri-color proportional bar) in `UIManager`
- [ ] Add zone color left-border indicators on building buttons
- [ ] Add sparkle animation on zone bar when well-balanced
- [ ] Add "Balanced City!" milestone in `milestones.js`

### P0-012: Population System
**Status:** DONE
**Description:** Residential buildings generate population (House: 2/level, Apartment: 5/level). Population is a global city stat displayed in the HUD. Commercial and Industrial buildings have a "population demand" -- when the city has enough people, those buildings get a flat income bonus (+2 to +8 depending on building type). Population is allocated smallest-demand-first for generous distribution. Tiny pixel citizens walk along roads, spawning from homes and walking toward workplaces. Max 20 visible citizens, count scales with population. Citizens NEVER disappear or die -- they just walk around being adorable. This system connects Residential buildings to the rest of the economy and makes the city feel ALIVE.
**Design Ref:** SPECS_GAMEPLAY_V2.md Section 3
**Tasks:**
- [ ] Add `popPerLevel`, `popDemand`, `maxPopBonus` to `BUILDING_CONFIGS`
- [ ] Add `getPopulation()` method to Building class
- [ ] Create `PopulationManager` class in `src/core/populationManager.js`
- [ ] Wire `PopulationManager` into Game, recalculate on build/upgrade
- [ ] Apply population bonus in `Grid.calculateIncome()`
- [ ] Add population counter to HUD in `UIManager`
- [ ] Create `CitizenSystem` class in `src/rendering/citizens.js` (object pool of 20)
- [ ] Implement citizen spawning from residential buildings
- [ ] Implement citizen pathfinding along auto-road tiles
- [ ] Implement citizen rendering (3x5 pixel sprites, 4 colors, walk animation)
- [ ] Citizen count scales with population (1 citizen per 5 pop, max 20)
- [ ] Add "50 Citizens!" and "100 Citizens!" milestones

### P0-013: Happiness System
**Status:** DONE
**Description:** City-wide happiness score from 50 (content) to 100 (ecstatic). Happiness NEVER goes below 50 -- there is no unhappiness, only happiness and MORE happiness. Sources: parks (+5), fountains (+5), ponds (+3), zone balance (+10), population satisfaction (+10), utility coverage (+10), city size (+5/+5), tall buildings (+2 each, max +10). Happiness provides a global income multiplier: 1.0x at 50, up to 2.0x at 100 (DOUBLE INCOME!). Visual indicators: smiley face meter in HUD, hearts floating from buildings at high happiness, golden shimmer at max. Recalculated once per second for performance.
**Design Ref:** SPECS_GAMEPLAY_V2.md Section 4
**Tasks:**
- [ ] Create `HappinessManager` class in `src/core/happinessManager.js`
- [ ] Implement happiness calculation from all sources (decorations, zones, pop, utilities, city size, tall buildings)
- [ ] Implement happiness-to-multiplier conversion (1.0x at 50, 2.0x at 100)
- [ ] Wire into Game constructor, call `update(dt)` each frame (internal 1s recalc timer)
- [ ] Apply happiness multiplier in `Grid.calculateIncome()`
- [ ] Add happiness meter to HUD (smiley face icon + percentage + multiplier)
- [ ] Add visual effects at happiness > 80 (tiny pink hearts floating from residential buildings)
- [ ] Add golden shimmer overlay at happiness 100
- [ ] Add sound triggers: chime at 75, ascending notes at 90, jingle at 100
- [ ] Add "Happy City!" (80) and "ECSTATIC!" (100) milestones

### P0-014: Utility Buildings (Power Plant and Water Tower)
**Status:** DONE
**Description:** Two new building types that provide area-of-effect income boosts. Power Plant (cost: 35, amber color) and Water Tower (cost: 30, blue color) each boost all buildings within 3 tiles (Manhattan distance) by +2 income. Buildings in range of BOTH get +5 (synergy bonus!). Upgrading utilities increases range (+0.5 tiles per level, up to 7.5 at max). Utilities are visualized with glowing connection lines (yellow for power, blue for water) that pulse and flow. During placement, a range preview highlights affected tiles. Both unlock in Tier 2 (100 coins earned). Utilities are BOOSTERS, not requirements -- buildings work fine without them but work BETTER with them. Utility coverage > 50% contributes +10 to city happiness.
**Design Ref:** SPECS_GAMEPLAY_V2.md Section 5
**Tasks:**
- [ ] Add `powerplant` and `watertower` to `BUILDING_CONFIGS` with utility-specific properties (`isUtility`, `utilityType`, `baseRange`, `rangePerLevel`, `utilityBoost`)
- [ ] Add `getUtilityRange()` method to Building class
- [ ] Create `UtilityManager` class in `src/core/utilityManager.js` with coverage sets and line segment cache
- [ ] Wire `UtilityManager` into Game, recalculate on build/upgrade
- [ ] Apply utility bonus in `Grid.calculateIncome()` (per-building lookup from coverage map)
- [ ] Implement synergy bonus (+5 instead of +2+2) when building has both power and water
- [ ] Add Power Plant and Water Tower to Tier 2 in `TIERS` array
- [ ] Add Power Plant and Water Tower buttons to UI building panel
- [ ] Render utility connection lines in `Renderer` (yellow dashed for power, blue flowing for water)
- [ ] Render utility range preview during placement hover (colored tile overlay)
- [ ] Render Power Plant visuals (smokestacks with white steam puffs, solar panels at higher levels)
- [ ] Render Water Tower visuals (cylindrical tank on stilts, dripping water animation)
- [ ] Add dual-glow effect on buildings receiving both power and water (alternating yellow/blue)
- [ ] Add `getCoverage()` method for happiness system integration
- [ ] Add "Powered Up!" (first utility) and "Full Power!" (100% coverage) milestones
- [ ] Add `sfx_utility_place` sound (electric hum / water rush)

---

## P1 -- Should Have

### P1-001: Day/Night Cycle
**Status:** DONE
**Description:** A smooth 3-minute day/night cycle. Dawn, morning, midday, afternoon, sunset, dusk, night, late night. Sky gradient changes. Building windows light up at night. Moon and stars appear.
**Design Ref:** GAME_DESIGN.md Section 5
**Tasks:**
- [ ] Implement time-of-day system (0.0 to 1.0 cycling)
- [ ] Create sky gradient interpolation for each phase
- [ ] Sun sprite that arcs across the sky during day
- [ ] Moon sprite visible at night
- [ ] Stars that appear during dusk and fade at dawn
- [ ] Star twinkle animation
- [ ] Occasional shooting star at night
- [ ] Building windows toggle between lit/dark at night
- [ ] Window flicker animation (random on/off)
- [ ] Street-level lights at building bases at night
- [ ] Transition sounds (rooster at dawn, crickets at dusk)

### P1-002: Weather System
**Status:** DONE
**Description:** Weather changes every 1-2 minutes with smooth transitions. Sunny, Cloudy, Rain, Snow, Rainbow (after rain), and Fog.
**Design Ref:** GAME_DESIGN.md Section 6
**Tasks:**
- [ ] Implement weather state machine with timed transitions
- [ ] Sunny: cloud drifting, bright colors
- [ ] Cloudy: more clouds, muted colors
- [ ] Rain: falling raindrop particles, puddles on ground, gentle thunder
- [ ] Snow: falling snowflake particles, snow accumulation on roofs
- [ ] Rainbow: appears after rain, arcs across sky, 20 second duration
- [ ] Fog: semi-transparent layers drifting between buildings
- [ ] Weather transition crossfade (10 seconds)
- [ ] Weather-appropriate ambient sounds

### P1-003: Decorations
**Status:** DONE (park, fountain, road, pond implemented)
**Description:** Non-income decorative tiles: Parks, Fountains, Playgrounds, Gardens, Ponds, Statues, Helipads, Sports Fields. Some provide income bonuses to adjacent buildings. NOTE: Manual road placement is removed -- auto-roads (P0-009) replace it.
**Design Ref:** GAME_DESIGN.md Section 7
**Tasks:**
- [ ] Add decoration category to building selection panel
- [ ] Implement Park (animated trees, +1 adjacent income)
- [ ] Implement Fountain (water animation, +1 adjacent income)
- [ ] Implement Pond (swimming duck animation, quack on tap)
- [ ] Implement remaining decorations
- [ ] Implement adjacency bonus system

### P1-004: Achievement System
**Status:** DONE
**Description:** Pop-up achievements that celebrate the player. Big colorful banners with triumphant sounds. Bonus coins for each achievement.
**Design Ref:** GAME_DESIGN.md Section 8
**Tasks:**
- [ ] Implement achievement tracking and storage
- [ ] Create achievement pop-up banner UI
- [ ] Implement Builder achievements (first building, 5, 15, 30, full grid)
- [ ] Implement Height achievements (level 5, 10, 15, 20, 25)
- [ ] Implement Coin achievements (50, 500, 2000, 10000)
- [ ] Implement Fun/Discovery achievements
- [ ] Achievement notification sound
- [ ] Bonus coin rewards for each achievement
- [ ] Achievement gallery/collection screen

### P1-005: Sound Effects (Full Set)
**Status:** DONE (synthesized sounds via Web Audio API)
**Description:** Implement all sound effects listed in the design doc using Web Audio API synthesis or loaded audio files.
**Design Ref:** GAME_DESIGN.md Section 11
**Tasks:**
- [ ] Create synthesized placement sounds per building type
- [ ] Create upgrade "whooop" sound with pitch scaling
- [ ] Create coin earn "cha-ching" sound
- [ ] Create weather ambient sounds (rain, snow, wind)
- [ ] Create day/night transition sounds
- [ ] Create fireworks sounds
- [ ] Create achievement fanfare
- [ ] Create UI interaction sounds
- [ ] Create decoration ambient sounds (fountain, park, duck quack)
- [ ] Volume mixing and balance pass

### P1-006: Background Music
**Status:** TODO
**Description:** Looping background music that changes with time of day. Cheerful during the day, calm and dreamy at night. Rain and snow get their own ambient overlays.
**Design Ref:** GAME_DESIGN.md Section 11
**Tasks:**
- [ ] Create or source day theme (cheerful, bouncy, 90 sec loop)
- [ ] Create or source night theme (calm, dreamy, 90 sec loop)
- [ ] Create or source rain ambient overlay
- [ ] Create or source snow ambient overlay
- [ ] Implement crossfade between day/night themes
- [ ] Volume control in pause menu

### P1-007: Special/Landmark Buildings
**Status:** TODO
**Description:** Unique one-of-a-kind buildings unlocked through achievements and milestones. Castle, Rocket Launchpad, Lighthouse, Ferris Wheel, Stadium, Space Needle, Rainbow Bridge, Treehouse, Ice Cream Shop, Volcano Island.
**Design Ref:** GAME_DESIGN.md Section 9
**Tasks:**
- [ ] Implement special building unlock conditions
- [ ] Castle: turrets, drawbridge, torch animation
- [ ] Rocket Launchpad: periodic launch animation (THE feature Randy will love most)
- [ ] Lighthouse: rotating beam
- [ ] Ferris Wheel: rotating animation with colored gondolas
- [ ] Stadium: crowd sounds, floodlights
- [ ] Space Needle: observation deck glow, UFO visitors
- [ ] Rainbow Bridge: shimmering color cycle
- [ ] Treehouse: birds circling, rope ladder
- [ ] Ice Cream Shop: giant cone, customer line
- [ ] Volcano Island: smoke puffs, lava glow, occasional eruption

### P1-008: Auto-Save System
**Status:** DONE
**Description:** Automatically save the game to localStorage every 30 seconds. Load on startup. A 4-year-old should never lose their city.
**Tasks:**
- [ ] Serialize game state (grid, buildings, coins, achievements, weather, camera position)
- [ ] Save to localStorage on interval (30 seconds)
- [ ] Save on page visibility change (tab switch, minimize)
- [ ] Load saved state on game startup
- [ ] Handle corrupt/missing save data gracefully

### P1-009: Airplane/Vehicle Flyby Animations
**Status:** DONE (ambient vehicles: planes, helicopters, blimps, birds, balloons)
**Description:** At various milestones, vehicles fly across the screen. Airplane with banner, helicopter, blimp saying "RANDY'S CITY", cars driving along roads.
**Design Ref:** GAME_DESIGN.md Section 4
**Tasks:**
- [ ] Implement airplane flyby animation (left to right across sky)
- [ ] Implement helicopter flyby
- [ ] Implement blimp with text banner
- [ ] Implement road car system (tiny cars drive on connected auto-road tiles)
- [ ] Tie vehicle appearances to appropriate milestones

---

## P0 -- UI Simplification (New)

### P0-015: Simplified Building Toolbar
**Status:** TODO
**Description:** Replace the tabbed Buildings/Decorations panel with a SINGLE horizontal scrollable bar. Show only unlocked items (no locked padlocks). Mix buildings and decorations in one row. Increase button size from 50x50px to 70x70px. Increase cost text to 14px+. When new buildings unlock at tier thresholds, animate them sliding into the bar with a sparkle effect. Remove the tab concept entirely. A 4-year-old cannot read or understand tabs — showing only what they can USE removes decision paralysis.
**Tasks:**
- [ ] Remove Buildings/Decorations tab system
- [ ] Merge building and decoration buttons into a single scrollable row
- [ ] Show only unlocked items (hide locked buildings entirely)
- [ ] Increase button size to 70x70px minimum
- [ ] Increase emoji size to 28px+, cost text to 14px+
- [ ] Add slide-in animation when new buildings unlock at tier thresholds
- [ ] Add sparkle effect on newly unlocked buttons
- [ ] Test on mobile touch targets (minimum 48px accessible)

### P0-016: Building Inspector Info Bubble
**Status:** TODO
**Description:** Replace the current "tap building = instant upgrade" pattern with a tap-to-inspect bubble. Single tap shows a kid-friendly info bubble above the building: large building emoji, level shown as stars (not numbers), income shown as coin icons, upgrade cost with a big green UP arrow button. Tapping the arrow upgrades. Tapping elsewhere dismisses. All visual — no text reading required. This also surfaces utility coverage, zone info, and happiness contribution in context. Supersedes P2-005 (Tooltip/Info Panel) with a 4-year-old-friendly redesign.
**Tasks:**
- [ ] Change tap-on-building behavior from instant upgrade to showing info bubble
- [ ] Create DOM-based info bubble component in #ui-overlay
- [ ] Position bubble above building using gridToScreen coordinates + camera transform
- [ ] Show: building emoji (large), stars for level, coin icons for income, upgrade cost
- [ ] Big green UP arrow button triggers upgrade
- [ ] Show utility coverage icons (lightning/water) if applicable
- [ ] Show zone color indicator
- [ ] Tap elsewhere to dismiss
- [ ] Fade + shrink dismiss animation
- [ ] Mobile-friendly touch targets

### P0-017: City Stats Dashboard
**Status:** TODO
**Description:** Add a "My City" button (house emoji) that opens a full-screen overlay with visual city stats. Happiness shown as an animated smiley face. Population as people icons (1 per 10 people). Zone balance as three colored proportional blocks. Income as a visual coin pile. Utility coverage as lightning bolt and water drop fill bars. Tier as a trophy icon. All visual, no text labels needed. Teaches cause-and-effect to kids and gives parents something to look at.
**Tasks:**
- [ ] Add "My City" button to top-right corner of HUD
- [ ] Create full-screen overlay component
- [ ] Animated happiness smiley face (size/expression changes with happiness)
- [ ] Population icon row (1 person icon per 10 population)
- [ ] Zone balance proportional bar (three colored blocks)
- [ ] Income coin pile visualization
- [ ] Utility coverage fill bars (lightning bolt, water drop)
- [ ] Tier trophy icon (visual progression)
- [ ] Close button (big X)
- [ ] Smooth open/close animations

### P0-018: Bulldoze Mode Tool
**Status:** TODO
**Description:** Add an explicit bulldoze mode toggle button (wrecking ball emoji) to the toolbar. When active: cursor overlay turns red, tapping building/decoration shows 2-second countdown ring, cancel button appears to exit mode. Show refund amount on countdown ring. Also adds missing decoration removal support (currently only buildings can be removed). Fixes a gap in the current demolish system which is completely hidden behind long-press.
**Tasks:**
- [ ] Add bulldoze toggle button to toolbar
- [ ] Bulldoze mode cursor overlay (red tint)
- [ ] 2-second countdown ring on tap (shorter than current 3s since explicitly in bulldoze mode)
- [ ] Show refund amount during countdown
- [ ] Cancel button to exit bulldoze mode
- [ ] Add Grid.removeDecoration() method
- [ ] Add Game.demolishDecoration() method with refund
- [ ] Recompute autoRoads after decoration removal
- [ ] Crumble animation + dust particles for decorations
- [ ] Auto-exit bulldoze mode after 10 seconds of inactivity

### P0-019: Simplified HUD
**Status:** TODO
**Description:** Consolidate the cluttered top-left HUD. Make coin counter bigger (28px+). Combine population + happiness + tier into a compact row of 3 icons that expand to City Stats Dashboard on tap. Move audio toggles into pause menu. Replace static instructions with context-sensitive hints that auto-rotate and fade. Remove standalone time-of-day display (the visual day/night cycle communicates time).
**Tasks:**
- [ ] Enlarge coin counter to 28px+ font
- [ ] Compact city health indicator (3 icons: people, smiley, trophy)
- [ ] Tap compact indicator to open City Stats Dashboard
- [ ] Move audio toggle buttons to pause menu
- [ ] Remove static instructions panel
- [ ] Add context-sensitive hint system (auto-rotating tips based on game state)
- [ ] Remove top-center time-of-day text display
- [ ] Ensure all HUD elements work at different screen sizes

---

## P2 -- Nice to Have

### P2-001: PS5 DualSense Support
**Status:** DONE
**Description:** Gamepad support with DualSense haptic feedback and adaptive triggers via the Gamepad API.
**Design Ref:** GAME_DESIGN.md Section 10
**Tasks:**
- [ ] Basic gamepad navigation (left stick / d-pad moves cursor)
- [ ] X button for place/upgrade
- [ ] L1/R1 for cycling building types
- [ ] Haptic feedback patterns for all events
- [ ] Adaptive trigger resistance based on building cost/level
- [ ] Controller speaker audio for personal sounds

### P2-003: Building Shadows
**Status:** DONE
**Description:** Buildings cast shadows on the ground that change direction based on sun position during the day cycle.
**Tasks:**
- [ ] Calculate shadow direction from sun position
- [ ] Render simple shadow projections on ground tiles
- [ ] Shadows grow longer at dawn/dusk
- [ ] No shadows at night (moonlight is ambient)

### P2-005: Tooltip/Info Panel for Buildings
**Status:** TODO
**Description:** When hovering/selecting a building, show a small info panel: building name, level, income, next upgrade cost.
**Tasks:**
- [ ] Design info panel layout (simple, icon-based for non-readers)
- [ ] Show on hover (desktop) or long-press (mobile)
- [ ] Display: building type icon, level number, coin income, upgrade cost
- [ ] Animate panel in/out

### P2-006: Cloud Layer That Tall Buildings Pierce
**Status:** TODO
**Description:** A semi-transparent cloud layer at a fixed height. Buildings taller than this height visually poke through the clouds. Creates a dramatic "above the clouds" effect.
**Tasks:**
- [ ] Render cloud layer at fixed Y position
- [ ] Buildings render both below and above the cloud layer
- [ ] Cloud layer drifts slowly
- [ ] Clouds part slightly around building tops
- [ ] Triggered when any building reaches level 15+

### P2-007: Particle Polish Pass
**Status:** TODO
**Description:** Add extra particle effects throughout the game for juice and polish.
**Tasks:**
- [ ] Chimney smoke particles (puff upward, fade)
- [ ] Fountain water splash particles
- [ ] Falling leaves in parks (autumn)
- [ ] Sparkle particles on high-level buildings
- [ ] Energy ring particles on Mega Tower
- [ ] Coin burst particles on income tick
- [ ] Dust motes in sunbeams

### P2-008: Sound Variety
**Status:** TODO
**Description:** Add variation to repeated sounds so they don't become monotonous.
**Tasks:**
- [ ] 3 variations per placement sound (random selection)
- [ ] Pitch variation on coin sounds (+/- 10%)
- [ ] Different firework burst sounds
- [ ] Layer multiple sounds for bigger events
- [ ] Spatial audio panning (sounds from left/right based on building position)

### P2-009: Demolish/Remove Buildings
**Status:** DONE
**Description:** Allow removing buildings. Requires a 3-second hold to prevent accidental deletion (very important for a 4-year-old who taps everything).
**Tasks:**
- [ ] Long-press (3 seconds) on building to demolish
- [ ] Visual countdown ring during hold
- [ ] "Are you sure?" is conveyed visually (building shakes, turns red)
- [ ] Release early to cancel
- [ ] Refund 50% of total invested coins
- [ ] Gentle crumble animation and sound

### P2-010: Seasonal Themes
**Status:** TODO
**Description:** The game could detect the real-world season and apply seasonal themes (spring flowers, summer sunshine, autumn leaves, winter snow).
**Tasks:**
- [ ] Detect current real-world month
- [ ] Spring: extra flowers, pastel sky colors
- [ ] Summer: brighter sun, longer days
- [ ] Autumn: orange/red trees, falling leaves
- [ ] Winter: snow on everything, cozy lights

### P2-011: Photo Mode
**Status:** DONE
**Description:** A button that takes a "screenshot" of the city and saves it. Kids love showing off their creations.
**Tasks:**
- [ ] "Camera" button in UI
- [ ] Hide UI elements for clean screenshot
- [ ] Save canvas as PNG to downloads
- [ ] Optional: add "RANDY'S CITY" watermark
- [ ] Camera shutter sound effect
- [ ] Brief flash animation

### P2-012: Building Variety Within Types
**Status:** TODO
**Description:** Each building type could have 2-3 visual variants (different window patterns, colors, shapes) randomly assigned on placement. Makes the city feel more organic and less repetitive.
**Tasks:**
- [ ] Design 2-3 variants per building type
- [ ] Randomly assign variant on placement
- [ ] Ensure variants are visually consistent within their type
- [ ] All variants follow the same stage progression

### P2-013: Tiny People/Life
**Status:** TODO
**Description:** Add tiny pixel people walking between buildings, sitting on park benches, swimming in hotel pools. Makes the city feel alive.
**Tasks:**
- [ ] Tiny walking people on road tiles
- [ ] People sitting on park benches
- [ ] People swimming in hotel roof pools
- [ ] Kids on playground equipment
- [ ] More people appear as city grows

---

## Feature Dependency Map

```
P0-009 (Auto-Roads)
  └── P1-009 (Vehicle Flybys) -- cars drive on auto-roads
  └── P0-012 (Population/Citizens) -- citizens walk along roads

P0-010 (Big Map + Camera)
  └── P0-009 (Auto-Roads) -- roads are more impactful on a bigger map
  └── All rendering features -- everything goes through the camera transform

P0-001 (Building Types)
  └── P0-006 (UI Panel) -- needs buttons for new types
  └── P0-008 (Tier Unlocks) -- needs types to exist before locking them
  └── P0-011 (Zoning) -- zones are defined per building type

P0-003 (Coin Economy)
  └── P0-008 (Tier Unlocks) -- needs total coins tracked
  └── P1-004 (Achievements) -- coin milestones need tracking

P0-002 (Visual Stages)
  └── P0-005 (Upgrade Animation) -- stage transitions need animations

P0-007 (Milestones)
  └── P1-009 (Vehicle Flybys) -- vehicles are milestone rewards
  └── P1-007 (Special Buildings) -- landmarks unlock via milestones

P0-011 (Zoning)
  └── P0-013 (Happiness) -- zone balance is a happiness source
  └── P0-001 (Building Types) -- zones require building type variety

P0-012 (Population)
  └── P0-011 (Zoning) -- population is generated by residential zone
  └── P0-009 (Auto-Roads) -- citizens walk on roads
  └── P0-013 (Happiness) -- pop satisfaction is a happiness source

P0-013 (Happiness)
  └── P0-011 (Zoning) -- zone balance feeds happiness
  └── P0-012 (Population) -- pop satisfaction feeds happiness
  └── P0-014 (Utilities) -- utility coverage feeds happiness
  └── P1-003 (Decorations) -- parks/fountains/ponds feed happiness

P0-014 (Utilities)
  └── P0-008 (Tier Unlocks) -- utilities unlock in Tier 2
  └── P0-013 (Happiness) -- utility coverage is a happiness source

P1-001 (Day/Night)
  └── P1-002 (Weather) -- weather interacts with time of day
  └── P2-003 (Shadows) -- shadows depend on sun position

P1-003 (Decorations)
  └── P0-009 (Auto-Roads) -- auto-roads replace manual roads
  └── P0-013 (Happiness) -- decorations are a major happiness source

P0-015 (Simplified Toolbar)
  └── P0-016 (Building Inspector) -- inspector changes tap behavior, toolbar changes layout
  └── P0-018 (Bulldoze Mode) -- bulldoze button lives in the new toolbar

P0-016 (Building Inspector)
  └── P0-017 (City Stats Dashboard) -- inspector links to dashboard for detailed stats

P0-017 (City Stats Dashboard)
  └── P0-019 (Simplified HUD) -- compact HUD icons tap through to dashboard
```

---

## Suggested Implementation Order

**Sprint 1 -- Foundation (CAMERA AND MAP FIRST):**
1. P0-010: Bigger Map + Camera System (everything renders through the camera, do this first)
2. P0-009: Auto-Generated Roads (Phase 1: core roads, no cars yet)
3. P0-001: Additional Building Types

**Sprint 2 -- Core Fun:**
4. P0-006: UI Building Selection Panel
5. P0-003: Generous Coin Economy
6. P0-004: Building Placement Animation (polish)
7. P0-005: Upgrade Animation

**Sprint 3 -- Progression and Reward:**
8. P0-008: Tier Unlock System
9. P0-002: Building Visual Stages
10. P0-007: Milestone Celebrations (with updated thresholds for 20x20)
11. P1-005: Sound Effects

**Sprint 4 -- Atmosphere:**
12. P1-001: Day/Night Cycle
13. P1-002: Weather System
14. P1-006: Background Music

**Sprint 5 -- Content Expansion:**
15. P1-003: Decorations (minus manual roads, which are now auto)
16. P1-004: Achievement System
17. P1-007: Special/Landmark Buildings
18. P1-009: Vehicle Flybys + Auto-Road Cars (Phase 2)

**Sprint 6 -- Gameplay Depth (V2 Systems):**
19. P0-011: Zoning System (data layer + zone balance multiplier + visuals)
20. P0-014: Utility Buildings (Power Plant + Water Tower + range boost + connection lines)
21. P0-012: Population System (population stat + demand allocation + tiny citizens)
22. P0-013: Happiness System (happiness score + multiplier + visual effects)

**Sprint 7 -- Polish and Platform:**
23. P1-008: Auto-Save System (now must also save zone/pop/happiness/utility state)
24. P2-006: Cloud Layer
25. P2-001: PS5 DualSense Support

**Sprint 8 -- UI Simplification (NEW — DO THIS NEXT):**
26. P0-015: Simplified Building Toolbar (foundation for all UI changes)
27. P0-016: Building Inspector Info Bubble (changes core tap interaction)
28. P0-018: Bulldoze Mode Tool (new toolbar tool + decoration removal)
29. P0-017: City Stats Dashboard (visual stats overlay)
30. P0-019: Simplified HUD (consolidate top-left, context hints)

**Sprint 9 -- Extra Polish:**
31. P2-007: Particle Polish
32. P2-011: Photo Mode
33. P2-013: Tiny People/Life (partially covered by P0-012 citizens -- extend with park bench sitting, pool swimming, etc.)
34. P2-012: Building Variety
