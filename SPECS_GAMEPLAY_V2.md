# Skyline Simulator -- Gameplay Systems V2

## Zoning, Population, Happiness, and Utilities

**Author:** "Pixel" Pete, Lead Game Designer
**Target Audience:** Randy, age 4, who LOVES skyscrapers
**Design Philosophy:** ALL POSITIVE. No failure states. No punishment. Every system BOOSTS -- nothing BLOCKS.

---

## Table of Contents

1. [Design Overview](#1-design-overview)
2. [Zoning System](#2-zoning-system)
3. [Population System](#3-population-system)
4. [Happiness System](#4-happiness-system)
5. [Utility Buildings](#5-utility-buildings)
6. [System Interactions](#6-system-interactions)
7. [UI Changes](#7-ui-changes)
8. [Implementation Plan](#8-implementation-plan)

---

## 1. Design Overview

### The Golden Rule for Randy

Every new system follows one absolute rule:

> **Systems BOOST income. They never BLOCK it. Buildings always work. Bonuses make them work BETTER.**

A building placed with zero population, zero happiness, and no utilities still earns its full base income. But a building in a well-zoned neighborhood, with happy citizens, powered by a nearby power plant and water tower? That building earns 2-3x its base income. The player is rewarded for good city design but NEVER punished for messy building.

### How the Systems Stack

```
FINAL INCOME = baseIncome * level
             * zoneBalanceMultiplier    (1.0x to 1.5x)
             * happinessMultiplier      (1.0x to 2.0x)
             + utilityFlatBonus         (+0 to +5 per building)
             + existingBonuses          (fountain adjacency, road adjacency)
```

All multipliers start at 1.0 (no effect). They only go UP.

---

## 2. Zoning System

### 2.1 Zone Categories

Every building belongs to exactly one zone. The zone is a NEW property on the building config, not a separate placement. When you place a House, it IS Residential. No extra steps for Randy.

| Zone | Color Code | Buildings | Emoji |
|------|-----------|-----------|-------|
| **Residential** | Green | House, Apartment | {house emoji}{apartment emoji} |
| **Commercial** | Blue | Shop, Hotel | {shop emoji}{hotel emoji} |
| **Industrial** | Orange | Office, Tower, Skyscraper, Megatower | {office emoji}{tower emoji} |

### 2.2 Visual Indicators

Zone identity should be INSTANTLY visible. Randy cannot read, so we use COLOR.

**Ground Tile Tinting:**
When a building is placed, the ground tile beneath it gets a subtle color wash matching its zone:
- Residential: soft green tint (`rgba(80, 200, 80, 0.15)` overlay on grass)
- Commercial: soft blue tint (`rgba(80, 140, 255, 0.15)`)
- Industrial: soft orange tint (`rgba(255, 160, 60, 0.15)`)

**Building Base Glow:**
A faint colored ring at the base of each building, matching its zone color. Pulses gently (sine wave, period ~3 seconds). This is the primary "at a glance" indicator.

```
Zone glow rendering (in renderer.js, drawBuilding method):
- Draw a small filled ellipse at (x, y + tileHeight/2) with zone color
- Alpha oscillates: 0.15 + 0.1 * sin(totalTime * 2)
- Radius: tileWidth * 0.35
```

**Mini-Map Zone Colors:**
On the mini-map, buildings render as their ZONE color instead of their building color. This gives Randy a bird's-eye view of zone distribution:
- Residential dots: green
- Commercial dots: blue
- Industrial dots: orange

### 2.3 Zone Balance Bonus

The game tracks the ratio of each zone. When the city has a BALANCED mix, ALL buildings get a multiplier.

**Balance Formula:**

```js
const counts = { residential: 0, commercial: 0, industrial: 0 };
// Count buildings per zone...

const total = residential + commercial + industrial;
if (total < 3) return 1.0; // Too few buildings, no bonus yet

// Ideal ratio: roughly 40% residential, 30% commercial, 30% industrial
// But we are GENEROUS. Any mix that is not 100% one zone gets a bonus.

// Calculate how "spread out" the zones are (0 = all one zone, 1 = perfectly even)
const maxCount = Math.max(residential, commercial, industrial);
const spread = 1 - (maxCount / total);
// spread ranges from 0.0 (all one zone) to 0.67 (perfectly balanced)

// Map spread to multiplier: 1.0x at worst, 1.5x at best
const zoneBalanceMultiplier = 1.0 + spread * 0.75;
// Roughly:
//   All one zone:     1.00x
//   Two zones mixed:  1.15x - 1.25x
//   Three zones:      1.25x - 1.50x
```

**Why this formula?** A 4-year-old will naturally place random buildings. ANY variety at all gives a bonus. Only someone placing 100% houses would get no bonus, which is unlikely once new types unlock. The system rewards exploration without punishing ignorance.

### 2.4 Zone Balance UI Indicator

A simple tri-color bar displayed below the coin counter shows the zone mix:

```
[=====GREEN=====|===BLUE===|===ORANGE===]
  Residential      Commercial  Industrial
```

- The bar is purely proportional -- each segment's width = that zone's percentage of total buildings
- When balanced (spread > 0.4), a small sparkle animates on the bar and it gets a gold border
- Tooltip (for parents): "Zone Balance: 1.35x income bonus!"
- If only one zone exists, the bar is one solid color with no sparkle

**Position:** Below the tier display, at `top: 85px; left: 20px;`
**Size:** 160px wide, 12px tall, rounded corners

---

## 3. Population System

### 3.1 How Population Works

Residential buildings generate POPULATION. Population is a global city stat that represents how many tiny citizens live in Randy's city.

| Building | Population per Level |
|----------|---------------------|
| House | 2 per level |
| Apartment | 5 per level |

```
Total Population = sum of (popPerLevel * level) for all residential buildings
```

A level 5 House contributes 10 population. A level 10 Apartment contributes 50. Population goes UP when you build or upgrade residential buildings. It NEVER goes down (no failure states).

### 3.2 Population Effects

Population creates a BOOST for Commercial and Industrial buildings. More people = more customers for shops and more workers for offices. But this is purely a bonus.

**Population Efficiency:**
Each Commercial and Industrial building has a "population demand" -- how many citizens it ideally wants. If the city has enough population, those buildings get a flat income bonus.

| Building | Pop Demand | Bonus When Satisfied |
|----------|-----------|---------------------|
| Shop | 5 | +2 income |
| Hotel | 10 | +3 income |
| Office | 8 | +2 income |
| Tower | 15 | +4 income |
| Skyscraper | 25 | +5 income |
| Megatower | 40 | +8 income |

**The population "pool" is shared.** If you have 30 population total, the first 5 goes to filling a Shop (bonus!), the next 10 to a Hotel (bonus!), and the remaining 15 to an Office and Tower (Office gets its 8, Tower gets 7 of its 15 needed). Partially filled is fine -- the bonus scales linearly:

```js
// For each commercial/industrial building:
const allocated = Math.min(building.popDemand, remainingPopPool);
remainingPopPool -= allocated;
const fillRatio = allocated / building.popDemand; // 0.0 to 1.0
const popBonus = Math.floor(building.maxPopBonus * fillRatio);
```

**IMPORTANT:** Buildings are sorted by pop demand (smallest first) when allocating population. This means cheaper buildings get filled first, which is more forgiving and means early-game shops will always feel the benefit of even a couple houses.

### 3.3 Tiny Citizens (Visual)

THIS IS THE BEST PART! Tiny pixel people walking around the city!

**Citizen Sprites:**
- Size: 3x5 pixels (TINY! They're dots with legs!)
- 4 colors: red, blue, green, yellow shirts (randomly assigned)
- Walk animation: 2 frames (legs together, legs apart), cycling every 0.3 seconds
- Movement speed: 15 pixels/second (slow, casual stroll)

**Citizen Behavior:**
- Citizens walk along auto-road tiles, similar to how road cars work
- They pick a random road tile, walk to an adjacent road tile, repeat
- They stop for 1-2 seconds at intersections (looking around!)
- Maximum active citizens on screen: `min(totalPopulation / 5, 20)`
  - With 10 population: 2 citizens walking
  - With 50 population: 10 citizens walking
  - With 100+ population: 20 citizens walking (cap for performance)
- Citizens only appear on tiles visible to the camera (culled off-screen)

**Citizen Spawning:**
- Citizens spawn at the base of residential buildings (their "home")
- They walk toward commercial/industrial buildings (their "work")
- When they reach a destination, they pause for 2 seconds, then walk back
- If no roads connect buildings, citizens still appear -- they walk on the grass tiles adjacent to buildings instead (NO FAILURE STATE)

**Rendering Order:**
Citizens render AFTER auto-roads, BEFORE building shadows (so they appear to walk on the ground but behind buildings in front of them). They follow the same back-to-front isometric sort as buildings.

### 3.4 Population UI Display

**Population Counter:**
Displayed next to the coin counter in the top-left HUD area:

```
Coins: 450  +$28/3s
Pop: 42 citizens
```

- Icon: tiny person silhouette (drawn in canvas, 8x12px)
- Text: `{population emoji} {count}`
- When population increases, the number does a brief scale-up bounce (1.0 -> 1.3 -> 1.0 over 0.3s)
- Color: white with slight green tint (#ccffcc)

**Position:** Below the zone balance bar, at `top: 105px; left: 20px;` (adjusting existing elements down slightly)

---

## 4. Happiness System

### 4.1 What is Happiness?

Happiness is a city-wide score from 0 to 100, displayed as a percentage. It represents how much the citizens LOVE Randy's city. Happiness starts at 50 (neutral -- citizens are fine) and goes UP based on good city design.

**CRITICAL: Happiness can never go below 50.** The minimum is "the citizens are doing okay." The maximum is "THE CITIZENS ARE ECSTATIC AND THROWING A PARTY!" There is NO unhappiness in this game. Only happiness and EXTRA happiness.

### 4.2 Happiness Sources

| Source | Happiness Contribution | Visual Feedback |
|--------|----------------------|-----------------|
| **Park** (decoration) | +5 per park | Trees sway faster when happy |
| **Fountain** (decoration) | +5 per fountain | Water sprays higher |
| **Pond** (decoration) | +3 per pond | More ripples, duck moves faster |
| **Zone Balance** (spread > 0.3) | +10 when balanced | Zone bar sparkles |
| **Population Satisfaction** (>70% of demand filled) | +10 | Citizens walk faster, wave |
| **Utility Coverage** (>50% of buildings boosted) | +10 | Power lines glow brighter |
| **Total Buildings** (>10) | +5 | City ambience sounds increase |
| **Total Buildings** (>25) | +5 | Birds appear more frequently |
| **Any building level 10+** | +2 per such building (max +10) | Sparkles on tall buildings |

```js
calculateHappiness() {
  let happiness = 50; // Base: citizens are content

  // Decorations
  happiness += this.grid.decorations.filter(d => d.type === 'park').length * 5;
  happiness += this.grid.decorations.filter(d => d.type === 'fountain').length * 5;
  happiness += this.grid.decorations.filter(d => d.type === 'pond').length * 3;

  // Zone balance
  if (this.getZoneSpread() > 0.3) happiness += 10;

  // Population satisfaction
  if (this.getPopulationFillRatio() > 0.7) happiness += 10;

  // Utility coverage
  if (this.getUtilityCoverage() > 0.5) happiness += 10;

  // City size
  const buildingCount = this.grid.buildings.length;
  if (buildingCount > 10) happiness += 5;
  if (buildingCount > 25) happiness += 5;

  // Tall buildings
  const tallBuildings = this.grid.buildings.filter(b => b.level >= 10).length;
  happiness += Math.min(tallBuildings * 2, 10);

  return Math.min(happiness, 100); // Cap at 100
}
```

### 4.3 Happiness Multiplier

Happiness directly multiplies ALL building income:

```js
const happinessMultiplier = 1.0 + (happiness - 50) / 100;
// happiness 50  -> 1.0x (no bonus)
// happiness 75  -> 1.25x
// happiness 100 -> 1.5x ... wait, let me push this higher.
```

Actually, let's make it more generous. Randy should FEEL the difference:

```js
const happinessMultiplier = 1.0 + (happiness - 50) / 50;
// happiness 50  -> 1.0x (no bonus)
// happiness 75  -> 1.5x
// happiness 100 -> 2.0x (DOUBLE INCOME!)
```

YES! A perfectly happy city DOUBLES income! That's the kind of reward a 4-year-old can FEEL.

### 4.4 Happiness Visual Indicators

**Happiness Meter (HUD):**
A small smiley face icon with a circular meter around it:

- 50-65: Neutral face, meter is grey-green. Label: "Content"
- 66-80: Smiling face, meter is yellow-green. Label: "Happy!"
- 81-95: Big grin, meter is bright green. Label: "Very Happy!"
- 96-100: Heart-eyes face, meter is gold with sparkles. Label: "ECSTATIC!"

**Position:** Next to the population counter, at `top: 105px; left: 180px;` (or inline after pop count)

**World Visual Effects at High Happiness (>80):**
- Tiny hearts occasionally float up from residential buildings (1-2 pixels, pink, slow float)
- Citizens walk a bit faster and occasionally do a little jump (2px up, 2px down)
- The ground tile colors become slightly more saturated
- More birds appear in the sky (via the vehicle system)

**World Visual Effects at Max Happiness (100):**
- A subtle golden shimmer overlays the entire city (very low alpha, pulsing)
- Citizens occasionally stop and wave (hold for 1 second, arm goes up)
- A special "Happy City!" jingle plays once when first reaching 100

### 4.5 Happiness Sound Design

| Threshold | Sound |
|-----------|-------|
| Happiness reaches 75 | Soft chime + birds chirping |
| Happiness reaches 90 | Musical ascending notes |
| Happiness reaches 100 | Celebratory jingle (3 seconds) |

---

## 5. Utility Buildings

### 5.1 Overview

Two new building types that provide AREA-OF-EFFECT bonuses to nearby buildings. They are placed like any other building but instead of generating income directly, they BOOST income of buildings within range.

**Key Principle:** Utilities are BOOSTERS, not REQUIREMENTS. A building without power or water works fine. A building WITH power and water works BETTER.

### 5.2 Power Plant

| Property | Value |
|----------|-------|
| **Name** | Power Plant |
| **Zone** | Industrial |
| **Cost** | 35 coins |
| **Base Income** | 1 coin/tick (very low -- its value is the boost) |
| **Max Level** | 10 |
| **Base Height** | 45px |
| **Colors** | `['#ffaa22', '#ee9911', '#dd8800']` (amber/electric) |
| **Pop Demand** | 10 |
| **Effect Range** | 3 tiles (Manhattan distance from the power plant) |
| **Boost** | +2 income to all buildings in range |
| **Upgrade Effect** | Each level increases range by 0.5 tiles (level 10 = 7.5 tile range) |

**Visual Design:**
- Stage 1 (Lv 1-3): Small generator building with a single smokestack. Tiny puffs of white "steam" (NOT smoke -- this is a CLEAN power plant, no pollution!)
- Stage 2 (Lv 4-6): Larger building with two smokestacks and solar panels on the roof
- Stage 3 (Lv 7-10): Full power station with a wind turbine on top that spins, solar panels gleaming, and a small satellite dish

**Power Line Visuals:**
When a Power Plant is placed, glowing lines extend from it to all buildings within range:
- Lines are drawn as thin dashed segments (`lineWidth: 1, setLineDash([4,4])`)
- Color: electric yellow (`#ffee44`) with a subtle pulse animation
- Alpha: 0.3 (subtle, not overwhelming)
- The lines connect the base of the Power Plant to the base of each boosted building
- Lines are drawn AFTER ground tiles, BEFORE buildings (so buildings render on top)
- Pulse animation: alpha oscillates `0.2 + 0.15 * sin(time * 3)` -- the "electricity" flows!

**Power Coverage Indicator:**
When PLACING a power plant (hovering with it selected), the range is shown as a highlighted area:
- All tiles within range get a yellow overlay (`rgba(255, 238, 68, 0.15)`)
- Buildings within range get a yellow outline pulse
- This preview disappears once placed

### 5.3 Water Tower

| Property | Value |
|----------|-------|
| **Name** | Water Tower |
| **Zone** | Industrial |
| **Cost** | 30 coins |
| **Base Income** | 1 coin/tick |
| **Max Level** | 10 |
| **Base Height** | 55px (tall and thin!) |
| **Colors** | `['#44aaff', '#3399ee', '#2288dd']` (water blue) |
| **Pop Demand** | 8 |
| **Effect Range** | 3 tiles (Manhattan distance) |
| **Boost** | +2 income to all buildings in range |
| **Upgrade Effect** | Each level increases range by 0.5 tiles (level 10 = 7.5 tile range) |

**Visual Design:**
- Stage 1 (Lv 1-3): Simple cylindrical water tank on stilts. A tiny water droplet drips from the bottom every few seconds.
- Stage 2 (Lv 4-6): Larger tank with a ladder on the side. Water occasionally sloshes (visible through a "window" on the tank).
- Stage 3 (Lv 7-10): Big water tower with a city logo (star shape) painted on it. Water cascades down the sides gently. A small fountain at the base.

**Water Pipe Visuals:**
When a Water Tower is placed, glowing blue lines extend to buildings within range:
- Lines are drawn as thin dashed segments
- Color: water blue (`#44aaff`) with a flowing animation
- The dash pattern "moves" along the line (offset increments over time) creating a "water flow" effect
- Alpha: 0.3
- Same rendering layer as power lines

**Water Coverage Indicator:**
Same as power plant but with blue overlay (`rgba(68, 170, 255, 0.15)`)

### 5.4 Utility Stacking

A building can benefit from BOTH a Power Plant and a Water Tower:
- In range of Power Plant only: +2 income
- In range of Water Tower only: +2 income
- In range of BOTH: +5 income (extra +1 synergy bonus!)

This encourages placing utilities near each other and creating "powered districts."

**Visual:** Buildings receiving BOTH utilities get a special dual-glow ring at their base:
- Alternating yellow and blue glow (cycles every 2 seconds)
- Slightly larger ring than single-utility glow

### 5.5 Utility Coverage Stat

A percentage tracking how many buildings are covered by at least one utility:

```js
getUtilityCoverage() {
  const totalBuildings = this.grid.buildings.filter(b =>
    b.type !== 'powerplant' && b.type !== 'watertower'
  ).length;
  if (totalBuildings === 0) return 0;

  let coveredCount = 0;
  for (const building of this.grid.buildings) {
    if (building.type === 'powerplant' || building.type === 'watertower') continue;
    if (this.isBuildingInUtilityRange(building)) coveredCount++;
  }
  return coveredCount / totalBuildings;
}
```

This stat feeds into the Happiness system (>50% coverage = +10 happiness).

---

## 6. System Interactions

### 6.1 The Full Income Formula

Here is the COMPLETE income calculation for a single building per tick, incorporating ALL systems:

```js
calculateBuildingIncome(building) {
  // 1. Base income (existing system)
  let income = building.baseIncome * building.level;

  // 2. Existing bonuses (fountain adjacency, road adjacency) -- unchanged
  // These are calculated in Grid.calculateIncome() as before

  // 3. Zone Balance Multiplier (NEW)
  income *= this.getZoneBalanceMultiplier();

  // 4. Happiness Multiplier (NEW)
  income *= this.getHappinessMultiplier();

  // 5. Population Bonus (NEW) -- flat addition for commercial/industrial
  if (building.zone !== 'residential') {
    income += this.getPopulationBonus(building);
  }

  // 6. Utility Bonus (NEW) -- flat addition for buildings in range
  income += this.getUtilityBonus(building);

  return Math.floor(income);
}
```

### 6.2 Interaction Matrix

How every system affects every other system:

| System | Affects Zoning? | Affects Population? | Affects Happiness? | Affects Utilities? | Affects Income? |
|--------|----------------|--------------------|--------------------|-------------------|-----------------|
| **Zoning** | -- | No | Yes (+10 if balanced) | No | Yes (1.0-1.5x multiplier) |
| **Population** | No | -- | Yes (+10 if >70% filled) | No | Yes (flat bonus to com/ind) |
| **Happiness** | No | No | -- | No | Yes (1.0-2.0x multiplier) |
| **Utilities** | No | No | Yes (+10 if >50% coverage) | -- | Yes (flat +2/+2/+5 bonus) |
| **Decorations** | No | No | Yes (+3 to +5 per deco) | No | Yes (existing adjacency) |

### 6.3 Feedback Loops (All Positive!)

The systems create VIRTUOUS CYCLES:

```
Place residential buildings
  -> Population increases
    -> Commercial/industrial get pop bonus (more income)
      -> More coins to build with
        -> Place more buildings
          -> Zone balance improves
            -> Zone multiplier increases (more income)
              -> Even MORE coins
                -> Place decorations
                  -> Happiness increases
                    -> Happiness multiplier increases (MORE INCOME!)
                      -> Place utility buildings
                        -> Utility bonus kicks in
                          -> Happiness goes up further (utility coverage)
                            -> THE CITY IS THRIVING!
```

Every action feeds into something positive. Randy cannot make a mistake. He can only make his city BETTER.

### 6.4 Early Game Flow

Here's what Randy experiences with the new systems:

1. **Place first House (Residential)** -- Population: 2. Zone bar appears (all green). No bonus yet (need variety).
2. **Place a Shop (Commercial)** -- Zone bar now shows green + blue. Zone balance bonus kicks in (~1.15x). "Your zones are balanced!" sparkle.
3. **Population display shows 2 citizens.** A tiny person walks from the house toward the shop. Shop gets +1 pop bonus.
4. **Place an Office (Industrial)** -- Three zones! Zone balance jumps to ~1.35x. "Great balance!" sparkle.
5. **Place a Park** -- Happiness goes from 50 to 55. Meter inches up. Trees sway.
6. **Unlock Power Plant (Tier 2, 100 coins)** -- Place it near buildings. Yellow lines extend to 3 nearby buildings. "+2" floats up from each.
7. **Place a Water Tower** -- Blue lines extend. Buildings near both get "+5". DUAL GLOW!
8. **Happiness hits 75** -- Chime plays! Income multiplier is now 1.5x. Hearts float from houses.
9. **Keep building...** Happiness hits 100. "HAPPY CITY!" jingle! Income is DOUBLED!

### 6.5 Performance Considerations

These new systems add per-frame calculations. Here's how we keep them fast:

- **Zone counts:** Cached. Only recalculated when a building is placed. Store `zoneCounts` on the Game object.
- **Population total:** Cached. Recalculated on build/upgrade only.
- **Happiness:** Recalculated once per second (not every frame). Cached as `this.happiness`.
- **Utility ranges:** Precomputed. When a utility is placed/upgraded, compute and cache the set of grid coordinates it covers. Store as a `Set` of `"x,y"` strings for O(1) lookup.
- **Utility bonus per building:** Looked up from the precomputed coverage sets. O(1) per building.
- **Citizen rendering:** Object pool of 20 citizen objects. No allocation during gameplay.
- **Power/water lines:** Only recomputed when a utility is placed or a building is placed/removed. Cached as line segment arrays.

---

## 7. UI Changes

### 7.1 HUD Layout (Top-Left Stack)

The top-left HUD area grows to include the new stats. Layout from top to bottom:

```
[20px from top]
  Coins: 1,234  +$45/3s                    (existing coinDisplay)

[50px from top]
  Tier 3 | Next: 2000 coins (1,450/2000)   (existing tierDisplay)

[80px from top]
  [====GREEN====|===BLUE===|==ORANGE==]     (NEW zoneBalanceBar)
  Balance: 1.35x

[108px from top]
  {person icon} Pop: 42 citizens            (NEW populationDisplay)

[130px from top]
  {smiley icon} Happy: 78% (1.56x)         (NEW happinessDisplay)

[155px from top]
  {music icon} Music: ON                    (existing, shifted down)
  {speaker icon} SFX: ON                    (existing, shifted down)
```

### 7.2 Building Button Changes

The bottom panel tabs need a third tab or the building buttons need zone color indicators:

**Option A (RECOMMENDED): Zone-colored building buttons**
Each building button gets a small colored dot or left-border matching its zone color:
- House button: green left border
- Shop button: blue left border
- Office button: orange left border
- etc.

This requires NO new tabs and keeps the UI simple for Randy. The zone color is subtle but visible to parents who want to optimize.

**Option B: Three zone tabs**
Replace the current "Buildings / Decorations" tabs with "Residential / Commercial / Industrial / Decorations". This is MORE complex UI and potentially confusing for a 4-year-old. NOT RECOMMENDED.

### 7.3 New Building Buttons

Two new buttons in the building bar for Power Plant and Water Tower:

| Building | Button Text | Color | Unlock |
|----------|------------|-------|--------|
| Power Plant | {lightning emoji} Power ($35) | #ffaa22 | Tier 2 (100 coins) |
| Water Tower | {droplet emoji} Water ($30) | #44aaff | Tier 2 (100 coins) |

These unlock alongside Office and Apartment in Tier 2, giving the player access to utility buildings early enough to make them useful.

### 7.4 Placement Preview Enhancements

When hovering with a Power Plant or Water Tower selected:
- Highlight all tiles within the utility's range with a soft colored overlay
- Show "+2" floating text on each building that would be boosted
- If another utility already covers a building, show "+5" instead (synergy)

When hovering with ANY building:
- Show the zone color tint that will appear on the ground tile
- Show the building's zone icon in the hover tooltip

### 7.5 Income Breakdown Tooltip

When the player clicks on the coin display, show a simple breakdown:

```
Income Breakdown:
  Base:       $28/tick
  Zone:       x1.35
  Happiness:  x1.56
  Pop Bonus:  +$8
  Utilities:  +$12
  Adjacency:  +$4
  ─────────────────
  Total:      $85/tick
```

This is OPTIONAL and mainly for parents/older players. Randy does not need it. It could be toggled by clicking the coin display.

---

## 8. Implementation Plan

### 8.1 File Changes Summary

#### Modified Files

| File | Changes |
|------|---------|
| `src/core/building.js` | Add `zone` and `popPerLevel` and `popDemand` and `maxPopBonus` to `BUILDING_CONFIGS`. Add Power Plant and Water Tower configs. Add `zone` property to Building constructor. |
| `src/core/game.js` | Add `population`, `happiness`, `zoneCounts` state. Add `calculatePopulation()`, `calculateHappiness()`, `getZoneBalanceMultiplier()`, `getPopulationBonus()`, `getUtilityBonus()` methods. Import new systems. Update `placeBuilding()` to recalculate zone counts and utility coverage. Add Power Plant and Water Tower to TIERS. |
| `src/core/grid.js` | Update `calculateIncome()` to call the new multiplier/bonus methods on Game. Add `getUtilitiesInRange(x, y)` helper. Add `getBuildingsInRange(x, y, range)` helper. |
| `src/rendering/renderer.js` | Add zone tint rendering on ground tiles. Add utility line rendering. Add citizen rendering. Add utility range preview during placement hover. Add zone glow at building bases. Update mini-map to use zone colors. |
| `src/ui/uiManager.js` | Add zone balance bar, population display, happiness display. Add zone color indicators on building buttons. Add Power Plant and Water Tower buttons. Shift audio controls down. Add income breakdown tooltip. |
| `src/core/milestones.js` | Add new milestones: "First Utility!", "Happy City!" (happiness 80), "Ecstatic!" (happiness 100), "Full Coverage" (100% utility coverage), "Balanced City" (zone spread > 0.5). |
| `src/audio/audioManager.js` | Add sounds: `sfx_utility_place` (electric hum + water splash), `sfx_happiness_up` (ascending chime), `sfx_zone_balanced` (pleasant ding), `sfx_citizen_ambient` (tiny footsteps). |

#### New Files

| File | Purpose |
|------|---------|
| `src/core/zoneManager.js` | ZoneManager class. Tracks zone counts, calculates zone balance multiplier, caches results. Recalculated on building placement. |
| `src/core/populationManager.js` | PopulationManager class. Tracks total population, allocates population to commercial/industrial buildings, calculates pop bonuses. Caches results. |
| `src/core/happinessManager.js` | HappinessManager class. Calculates happiness score from all sources, converts to multiplier. Recalculated once per second. |
| `src/core/utilityManager.js` | UtilityManager class. Tracks all utility buildings, precomputes coverage sets, calculates per-building utility bonuses. Provides data for line rendering. |
| `src/rendering/citizens.js` | CitizenSystem class. Manages the pool of tiny walking citizens. Handles spawning, pathfinding along roads, rendering. Similar architecture to VehicleSystem. |

### 8.2 Data Model Changes

#### BUILDING_CONFIGS additions (building.js)

```js
export const BUILDING_CONFIGS = {
  house: {
    name: 'House',
    cost: 10,
    baseHeight: 30,
    maxLevel: 5,
    baseIncome: 2,
    colors: ['#4a9eff', '#3a8eef', '#2a7edf'],
    zone: 'residential',       // NEW
    popPerLevel: 2,            // NEW: generates 2 population per level
    popDemand: 0,              // NEW: residential buildings don't consume population
    maxPopBonus: 0,            // NEW: no pop bonus (they generate pop)
  },
  shop: {
    name: 'Shop',
    cost: 15,
    baseHeight: 25,
    maxLevel: 8,
    baseIncome: 3,
    colors: ['#ff6b6b', '#ee5a5a', '#dd4a4a'],
    zone: 'commercial',        // NEW
    popPerLevel: 0,            // NEW
    popDemand: 5,              // NEW
    maxPopBonus: 2,            // NEW
  },
  office: {
    name: 'Office',
    cost: 25,
    baseHeight: 50,
    maxLevel: 8,
    baseIncome: 5,
    colors: ['#88cc88', '#78bc78', '#68ac68'],
    zone: 'industrial',        // NEW
    popPerLevel: 0,
    popDemand: 8,
    maxPopBonus: 2,
  },
  apartment: {
    name: 'Apartment',
    cost: 30,
    baseHeight: 40,
    maxLevel: 10,
    baseIncome: 4,
    colors: ['#ffcc44', '#eebb33', '#ddaa22'],
    zone: 'residential',       // NEW
    popPerLevel: 5,            // NEW: generates MORE pop than houses
    popDemand: 0,
    maxPopBonus: 0,
  },
  hotel: {
    name: 'Hotel',
    cost: 40,
    baseHeight: 55,
    maxLevel: 12,
    baseIncome: 7,
    colors: ['#bb77ff', '#aa66ee', '#9955dd'],
    zone: 'commercial',        // NEW
    popPerLevel: 0,
    popDemand: 10,
    maxPopBonus: 3,
  },
  tower: {
    name: 'Tower',
    cost: 50,
    baseHeight: 70,
    maxLevel: 12,
    baseIncome: 10,
    colors: ['#ff8844', '#ee7733', '#dd6622'],
    zone: 'industrial',        // NEW
    popPerLevel: 0,
    popDemand: 15,
    maxPopBonus: 4,
  },
  skyscraper: {
    name: 'Skyscraper',
    cost: 100,
    baseHeight: 90,
    maxLevel: 20,
    baseIncome: 15,
    colors: ['#88ddff', '#77ccee', '#66bbdd'],
    zone: 'industrial',        // NEW
    popPerLevel: 0,
    popDemand: 25,
    maxPopBonus: 5,
  },
  megatower: {
    name: 'Megatower',
    cost: 200,
    baseHeight: 120,
    maxLevel: 25,
    baseIncome: 25,
    colors: ['#ffdd44', '#eedd88', '#ffeeaa'],
    zone: 'industrial',        // NEW
    popPerLevel: 0,
    popDemand: 40,
    maxPopBonus: 8,
  },
  // ──── NEW UTILITY BUILDINGS ────
  powerplant: {
    name: 'Power Plant',
    cost: 35,
    baseHeight: 45,
    maxLevel: 10,
    baseIncome: 1,
    colors: ['#ffaa22', '#ee9911', '#dd8800'],
    zone: 'industrial',
    popPerLevel: 0,
    popDemand: 10,
    maxPopBonus: 2,
    isUtility: true,           // NEW: marks as utility building
    utilityType: 'power',      // NEW
    baseRange: 3,              // NEW: tiles (Manhattan distance)
    rangePerLevel: 0.5,        // NEW: extra range per level
    utilityBoost: 2,           // NEW: flat income added to buildings in range
  },
  watertower: {
    name: 'Water Tower',
    cost: 30,
    baseHeight: 55,
    maxLevel: 10,
    baseIncome: 1,
    colors: ['#44aaff', '#3399ee', '#2288dd'],
    zone: 'industrial',
    popPerLevel: 0,
    popDemand: 8,
    maxPopBonus: 2,
    isUtility: true,
    utilityType: 'water',
    baseRange: 3,
    rangePerLevel: 0.5,
    utilityBoost: 2,
  },
};
```

#### Building class additions (building.js)

```js
// In Building constructor, add:
this.zone = config.zone;
this.popPerLevel = config.popPerLevel || 0;
this.popDemand = config.popDemand || 0;
this.maxPopBonus = config.maxPopBonus || 0;
this.isUtility = config.isUtility || false;
this.utilityType = config.utilityType || null;
this.baseRange = config.baseRange || 0;
this.rangePerLevel = config.rangePerLevel || 0;
this.utilityBoost = config.utilityBoost || 0;

// New method:
getUtilityRange() {
  if (!this.isUtility) return 0;
  return this.baseRange + this.level * this.rangePerLevel;
}

getPopulation() {
  return this.popPerLevel * this.level;
}
```

#### TIERS update (game.js)

```js
const TIERS = [
  { tier: 1, threshold: 0,    types: ['house', 'shop'] },
  { tier: 2, threshold: 100,  types: ['office', 'apartment', 'powerplant', 'watertower'] },
  { tier: 3, threshold: 500,  types: ['hotel', 'tower'] },
  { tier: 4, threshold: 2000, types: ['skyscraper', 'megatower'] },
];
```

### 8.3 New Class Sketches

#### ZoneManager (`src/core/zoneManager.js`)

```js
export const ZONE_COLORS = {
  residential: { r: 80, g: 200, b: 80, hex: '#50c850' },
  commercial:  { r: 80, g: 140, b: 255, hex: '#508cff' },
  industrial:  { r: 255, g: 160, b: 60, hex: '#ffa03c' },
};

export class ZoneManager {
  constructor(game) {
    this.game = game;
    this.counts = { residential: 0, commercial: 0, industrial: 0 };
    this.spread = 0;
    this.multiplier = 1.0;
  }

  recalculate() {
    this.counts = { residential: 0, commercial: 0, industrial: 0 };
    for (const building of this.game.grid.buildings) {
      if (building.zone) {
        this.counts[building.zone]++;
      }
    }

    const total = this.counts.residential + this.counts.commercial + this.counts.industrial;
    if (total < 3) {
      this.spread = 0;
      this.multiplier = 1.0;
      return;
    }

    const maxCount = Math.max(this.counts.residential, this.counts.commercial, this.counts.industrial);
    this.spread = 1 - (maxCount / total);
    this.multiplier = 1.0 + this.spread * 0.75;
  }
}
```

#### PopulationManager (`src/core/populationManager.js`)

```js
export class PopulationManager {
  constructor(game) {
    this.game = game;
    this.totalPopulation = 0;
    this.buildingBonuses = new Map(); // building -> pop bonus amount
  }

  recalculate() {
    // Calculate total population from residential buildings
    this.totalPopulation = 0;
    for (const building of this.game.grid.buildings) {
      this.totalPopulation += building.getPopulation();
    }

    // Allocate population to commercial/industrial buildings
    // Sort by demand (smallest first) for generous allocation
    const consumers = this.game.grid.buildings
      .filter(b => b.popDemand > 0)
      .sort((a, b) => a.popDemand - b.popDemand);

    this.buildingBonuses.clear();
    let remaining = this.totalPopulation;

    for (const building of consumers) {
      const allocated = Math.min(building.popDemand, remaining);
      remaining -= allocated;
      const fillRatio = building.popDemand > 0 ? allocated / building.popDemand : 0;
      const bonus = Math.floor(building.maxPopBonus * fillRatio);
      this.buildingBonuses.set(building, bonus);
    }
  }

  getBonusFor(building) {
    return this.buildingBonuses.get(building) || 0;
  }

  getFillRatio() {
    const consumers = this.game.grid.buildings.filter(b => b.popDemand > 0);
    if (consumers.length === 0) return 1.0;
    const totalDemand = consumers.reduce((sum, b) => sum + b.popDemand, 0);
    if (totalDemand === 0) return 1.0;
    const totalAllocated = Math.min(this.totalPopulation, totalDemand);
    return totalAllocated / totalDemand;
  }
}
```

#### HappinessManager (`src/core/happinessManager.js`)

```js
export class HappinessManager {
  constructor(game) {
    this.game = game;
    this.happiness = 50;
    this.multiplier = 1.0;
    this.recalcTimer = 0;
    this.previousThreshold = 0; // for sound triggers
  }

  update(dt) {
    this.recalcTimer += dt;
    if (this.recalcTimer >= 1.0) {
      this.recalcTimer = 0;
      this.recalculate();
    }
  }

  recalculate() {
    let h = 50; // Base happiness

    // Decorations
    for (const deco of this.game.grid.decorations) {
      if (deco.type === 'park') h += 5;
      else if (deco.type === 'fountain') h += 5;
      else if (deco.type === 'pond') h += 3;
    }

    // Zone balance
    if (this.game.zones.spread > 0.3) h += 10;

    // Population satisfaction
    if (this.game.population.getFillRatio() > 0.7) h += 10;

    // Utility coverage
    if (this.game.utilities.getCoverage() > 0.5) h += 10;

    // City size
    const count = this.game.grid.buildings.length;
    if (count > 10) h += 5;
    if (count > 25) h += 5;

    // Tall buildings
    let tallCount = 0;
    for (const b of this.game.grid.buildings) {
      if (b.level >= 10) tallCount++;
    }
    h += Math.min(tallCount * 2, 10);

    this.happiness = Math.min(h, 100);
    this.multiplier = 1.0 + (this.happiness - 50) / 50;

    // Sound triggers
    this._checkThresholds();
  }

  _checkThresholds() {
    const thresholds = [75, 90, 100];
    for (const t of thresholds) {
      if (this.happiness >= t && this.previousThreshold < t) {
        if (t === 100) this.game.audio.play('happinessMax');
        else this.game.audio.play('happinessUp');
      }
    }
    this.previousThreshold = this.happiness;
  }
}
```

#### UtilityManager (`src/core/utilityManager.js`)

```js
export class UtilityManager {
  constructor(game) {
    this.game = game;
    // Coverage sets: keys are "x,y" strings, values are { power: bool, water: bool }
    this.coverage = new Map();
    // Line segments for rendering: [{ fromX, fromY, toX, toY, type }]
    this.lines = [];
  }

  recalculate() {
    this.coverage.clear();
    this.lines = [];

    const utilities = this.game.grid.buildings.filter(b => b.isUtility);

    for (const utility of utilities) {
      const range = utility.getUtilityRange();
      const ux = utility.gridX;
      const uy = utility.gridY;

      // Find all tiles within Manhattan distance
      const intRange = Math.ceil(range);
      for (let dy = -intRange; dy <= intRange; dy++) {
        for (let dx = -intRange; dx <= intRange; dx++) {
          const dist = Math.abs(dx) + Math.abs(dy);
          if (dist > range || dist === 0) continue;

          const tx = ux + dx;
          const ty = uy + dy;
          const key = `${tx},${ty}`;

          const building = this.game.grid.getBuilding(tx, ty);
          if (building && !building.isUtility) {
            // Add to coverage
            if (!this.coverage.has(key)) {
              this.coverage.set(key, { power: false, water: false });
            }
            const cov = this.coverage.get(key);
            if (utility.utilityType === 'power') cov.power = true;
            if (utility.utilityType === 'water') cov.water = true;

            // Add line segment for rendering
            this.lines.push({
              fromX: ux, fromY: uy,
              toX: tx, toY: ty,
              type: utility.utilityType,
            });
          }
        }
      }
    }
  }

  getBonusFor(building) {
    const key = `${building.gridX},${building.gridY}`;
    const cov = this.coverage.get(key);
    if (!cov) return 0;

    if (cov.power && cov.water) return 5; // Synergy bonus!
    if (cov.power) return 2;
    if (cov.water) return 2;
    return 0;
  }

  getCoverage() {
    const nonUtilBuildings = this.game.grid.buildings.filter(b => !b.isUtility);
    if (nonUtilBuildings.length === 0) return 0;

    let covered = 0;
    for (const b of nonUtilBuildings) {
      const key = `${b.gridX},${b.gridY}`;
      if (this.coverage.has(key)) covered++;
    }
    return covered / nonUtilBuildings.length;
  }

  // Returns tiles in range for placement preview
  getTilesInRange(gridX, gridY, range) {
    const tiles = [];
    const intRange = Math.ceil(range);
    for (let dy = -intRange; dy <= intRange; dy++) {
      for (let dx = -intRange; dx <= intRange; dx++) {
        if (Math.abs(dx) + Math.abs(dy) <= range && (dx !== 0 || dy !== 0)) {
          tiles.push({ x: gridX + dx, y: gridY + dy });
        }
      }
    }
    return tiles;
  }
}
```

#### CitizenSystem (`src/rendering/citizens.js`)

```js
const MAX_CITIZENS = 20;
const CITIZEN_SPEED = 15; // pixels per second
const CITIZEN_COLORS = ['#ff4444', '#4488ff', '#44cc44', '#ffcc00'];

export class CitizenSystem {
  constructor(game) {
    this.game = game;
    this.citizens = []; // Object pool
    this.spawnTimer = 0;

    // Pre-allocate citizen objects
    for (let i = 0; i < MAX_CITIZENS; i++) {
      this.citizens.push({
        active: false,
        gridX: 0,
        gridY: 0,
        targetX: 0,
        targetY: 0,
        progress: 0, // 0-1 interpolation between grid positions
        color: CITIZEN_COLORS[i % CITIZEN_COLORS.length],
        walkFrame: 0,
        walkTimer: 0,
        pauseTimer: 0, // > 0 means standing still
        direction: 1, // 1 or -1 for facing
      });
    }
  }

  update(dt) {
    const targetCount = Math.min(
      Math.floor(this.game.population.totalPopulation / 5),
      MAX_CITIZENS
    );

    // Spawn citizens up to target count
    this.spawnTimer += dt;
    if (this.spawnTimer > 1.0) {
      this.spawnTimer = 0;
      const activeCount = this.citizens.filter(c => c.active).length;
      if (activeCount < targetCount) {
        this._spawnCitizen();
      }
      // Despawn if we have too many
      if (activeCount > targetCount) {
        const citizen = this.citizens.find(c => c.active);
        if (citizen) citizen.active = false;
      }
    }

    // Update active citizens
    for (const citizen of this.citizens) {
      if (!citizen.active) continue;
      this._updateCitizen(citizen, dt);
    }
  }

  _spawnCitizen() {
    const citizen = this.citizens.find(c => !c.active);
    if (!citizen) return;

    // Find a residential building to spawn from
    const homes = this.game.grid.buildings.filter(b => b.zone === 'residential');
    if (homes.length === 0) return;

    const home = homes[Math.floor(Math.random() * homes.length)];
    citizen.active = true;
    citizen.gridX = home.gridX;
    citizen.gridY = home.gridY;
    citizen.progress = 0;
    citizen.pauseTimer = 0.5; // Brief pause before walking

    // Pick an adjacent tile to walk to
    this._pickTarget(citizen);
  }

  _pickTarget(citizen) {
    // Try to walk along roads first, then any adjacent empty-ish tile
    const offsets = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const shuffled = offsets.sort(() => Math.random() - 0.5);

    for (const [dx, dy] of shuffled) {
      const nx = citizen.gridX + dx;
      const ny = citizen.gridY + dy;
      if (nx >= 0 && nx < this.game.grid.width && ny >= 0 && ny < this.game.grid.height) {
        // Prefer road tiles, accept any tile
        const hasRoad = this.game.autoRoads && this.game.autoRoads.getRoad(nx, ny);
        const cell = this.game.grid.getCell(nx, ny);
        if (hasRoad || !cell) {
          citizen.targetX = nx;
          citizen.targetY = ny;
          citizen.direction = dx !== 0 ? dx : citizen.direction;
          return;
        }
      }
    }

    // Nowhere to go -- stay put and try again next tick
    citizen.targetX = citizen.gridX;
    citizen.targetY = citizen.gridY;
  }

  _updateCitizen(citizen, dt) {
    // Walk animation frame
    citizen.walkTimer += dt;
    if (citizen.walkTimer > 0.3) {
      citizen.walkTimer = 0;
      citizen.walkFrame = 1 - citizen.walkFrame;
    }

    // Pausing
    if (citizen.pauseTimer > 0) {
      citizen.pauseTimer -= dt;
      return;
    }

    // Move toward target
    citizen.progress += dt * 0.8; // ~1.25 seconds per tile
    if (citizen.progress >= 1.0) {
      citizen.gridX = citizen.targetX;
      citizen.gridY = citizen.targetY;
      citizen.progress = 0;
      citizen.pauseTimer = 0.3 + Math.random() * 0.7; // Brief pause

      // Pick next target
      this._pickTarget(citizen);
    }
  }

  render(ctx, renderer) {
    for (const citizen of this.citizens) {
      if (!citizen.active) continue;

      // Interpolate screen position
      const from = renderer.gridToScreen(citizen.gridX, citizen.gridY);
      const to = renderer.gridToScreen(citizen.targetX, citizen.targetY);
      const t = citizen.progress;

      const sx = from.x + (to.x - from.x) * t;
      const sy = from.y + (to.y - from.y) * t + renderer.tileHeight / 2;

      // Draw tiny citizen (3x5 pixel person)
      ctx.fillStyle = citizen.color;

      // Head (1x1)
      ctx.fillRect(Math.floor(sx), Math.floor(sy - 5), 1, 1);

      // Body (1x2)
      ctx.fillRect(Math.floor(sx), Math.floor(sy - 4), 1, 2);

      // Legs (walk animation)
      if (citizen.walkFrame === 0 || citizen.pauseTimer > 0) {
        // Legs together
        ctx.fillRect(Math.floor(sx), Math.floor(sy - 2), 1, 2);
      } else {
        // Legs apart
        ctx.fillRect(Math.floor(sx - 1), Math.floor(sy - 2), 1, 2);
        ctx.fillRect(Math.floor(sx + 1), Math.floor(sy - 2), 1, 2);
      }
    }
  }
}
```

### 8.4 Rendering Changes (renderer.js)

#### Zone Tint on Ground Tiles

In `drawGroundTile()`, after drawing the base grass tile, check if a building occupies this cell and overlay the zone color:

```js
// After existing grass fill:
const cell = this.game.grid.getCell(gridX, gridY);
if (cell && !cell.isDecoration && cell.zone) {
  const zoneColor = ZONE_COLORS[cell.zone];
  ctx.fillStyle = `rgba(${zoneColor.r}, ${zoneColor.g}, ${zoneColor.b}, 0.15)`;
  ctx.fill(); // Re-fill the same diamond path with the tint overlay
}
```

#### Utility Lines

New method `drawUtilityLines()` called after ground tiles, before building shadows:

```js
drawUtilityLines() {
  const { ctx } = this;
  const utilities = this.game.utilities;
  if (!utilities) return;

  const time = this.game.dayNightCycle ? this.game.dayNightCycle.totalTime || 0 : 0;

  for (const line of utilities.lines) {
    const from = this.gridToScreen(line.fromX, line.fromY);
    const to = this.gridToScreen(line.toX, line.toY);

    const color = line.type === 'power' ? '#ffee44' : '#44aaff';
    const alpha = 0.2 + 0.15 * Math.sin(time * 3);

    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;

    // Animated dash offset for "flow" effect
    const dashOffset = line.type === 'water' ? time * 10 : 0;
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = dashOffset;

    ctx.beginPath();
    ctx.moveTo(from.x, from.y + this.tileHeight / 2);
    ctx.lineTo(to.x, to.y + this.tileHeight / 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
}
```

#### Zone Glow at Building Base

In `drawBuilding()`, before drawing the building faces, add a zone glow ellipse:

```js
// Zone glow ring at base
if (building.zone) {
  const zoneColor = ZONE_COLORS[building.zone];
  const glowAlpha = 0.15 + 0.1 * Math.sin(building.totalTime * 2);
  ctx.beginPath();
  ctx.ellipse(x, y + th / 2, tw * 0.35, th * 0.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${zoneColor.r}, ${zoneColor.g}, ${zoneColor.b}, ${glowAlpha})`;
  ctx.fill();
}
```

### 8.5 Game.js Integration

The Game constructor gains four new manager instances:

```js
// In Game constructor, after existing systems:
this.zones = new ZoneManager(this);
this.population = new PopulationManager(this);
this.happiness = new HappinessManager(this);
this.utilities = new UtilityManager(this);
this.citizens = new CitizenSystem(this);
```

The `update()` method adds:

```js
// After existing updates:
this.happiness.update(dt);
this.citizens.update(dt);
```

The `placeBuilding()` method adds recalculation calls:

```js
placeBuilding(gridX, gridY, type) {
  if (this.grid.canPlace(gridX, gridY)) {
    const cost = this.getBuildingCost(type);
    if (this.coins >= cost) {
      this.coins -= cost;
      this.milestones.trackSpending(cost);
      this.grid.placeBuilding(gridX, gridY, type);
      this.autoRoads.recompute();

      // NEW: recalculate gameplay systems
      this.zones.recalculate();
      this.population.recalculate();
      this.utilities.recalculate();

      this.audio.play('place');
      return true;
    }
  }
  return false;
}
```

The `upgradeBuilding()` method also recalculates population and utilities (levels affect pop generation and utility range):

```js
upgradeBuilding(gridX, gridY) {
  // ... existing upgrade logic ...
  if (upgraded) {
    this.population.recalculate();
    this.utilities.recalculate();
  }
}
```

The `render()` method adds citizen rendering (in world-space, after auto-roads, before shadows):

```js
// In the camera-transformed section of render():
this.citizens.render(this.ctx, this.renderer);
```

### 8.6 Grid.calculateIncome() Update

The income calculation in Grid needs to incorporate the new multipliers:

```js
calculateIncome() {
  let income = 0;

  // Get multipliers from game systems
  const zoneMultiplier = this.game ? (this.game.zones?.multiplier || 1) : 1;
  const happinessMultiplier = this.game ? (this.game.happiness?.multiplier || 1) : 1;

  for (const building of this.buildings) {
    // Base income with multipliers
    let buildingIncome = building.getIncome();
    buildingIncome *= zoneMultiplier;
    buildingIncome *= happinessMultiplier;

    // Population bonus (flat)
    if (this.game && this.game.population) {
      buildingIncome += this.game.population.getBonusFor(building);
    }

    // Utility bonus (flat)
    if (this.game && this.game.utilities) {
      buildingIncome += this.game.utilities.getBonusFor(building);
    }

    income += Math.floor(buildingIncome);
  }

  // Existing: fountain adjacency bonus
  for (const deco of this.decorations) {
    if (deco.type === 'fountain' && deco.adjacencyBonus) {
      const adjacent = this.getAdjacentBuildings(deco.gridX, deco.gridY);
      income += adjacent.length * deco.adjacencyBonus;
    }
  }

  // Existing: road adjacency bonus
  if (this.autoRoadSystem) {
    for (const building of this.buildings) {
      const adjRoads = this.autoRoadSystem.countAdjacentRoads(building.gridX, building.gridY);
      income += Math.min(adjRoads, 2);
    }
  }

  return income;
}
```

**NOTE:** The Grid needs a back-reference to Game for the new multipliers. Add `this.game = game;` in Game constructor after creating the Grid, or pass it during Grid construction.

### 8.7 New Milestones

Add to `milestones.js`:

```js
{
  id: 'first_utility',
  name: 'Powered Up!',
  triggered: false,
  check: (game) => game.grid.buildings.some(b => b.isUtility),
},
{
  id: 'happy_city',
  name: 'Happy City!',
  triggered: false,
  check: (game) => game.happiness.happiness >= 80,
},
{
  id: 'ecstatic_city',
  name: 'ECSTATIC!',
  triggered: false,
  check: (game) => game.happiness.happiness >= 100,
},
{
  id: 'full_coverage',
  name: 'Full Power!',
  triggered: false,
  check: (game) => game.utilities.getCoverage() >= 1.0,
},
{
  id: 'balanced_zones',
  name: 'Balanced City!',
  triggered: false,
  check: (game) => game.zones.spread > 0.5,
},
{
  id: 'population_50',
  name: '50 Citizens!',
  triggered: false,
  check: (game) => game.population.totalPopulation >= 50,
},
{
  id: 'population_100',
  name: '100 Citizens!',
  triggered: false,
  check: (game) => game.population.totalPopulation >= 100,
},
```

### 8.8 Sound Design for New Systems

Add to `audioManager.js` in `createSounds()`:

| Sound Name | Description | Trigger |
|-----------|-------------|---------|
| `sfx_utility_place` | Electric buzz (power) or water rush (water) + standard thud | Placing a Power Plant or Water Tower |
| `sfx_happiness_up` | Ascending three-note chime (C-E-G) | Happiness crosses 75 or 90 threshold |
| `sfx_happiness_max` | Full celebratory jingle (C-E-G-C octave) with sparkle | Happiness reaches 100 |
| `sfx_zone_balanced` | Pleasant two-note ding (like a doorbell) | Zone spread crosses 0.4 |
| `sfx_pop_milestone` | Crowd cheer (short, 1 second) | Population crosses 50 or 100 |

### 8.9 Implementation Order

**Phase 1: Data Layer (no visuals yet)**
1. Add zone/population/utility properties to BUILDING_CONFIGS
2. Create ZoneManager, PopulationManager, UtilityManager classes
3. Wire them into Game constructor and placeBuilding/upgradeBuilding
4. Update Grid.calculateIncome() with new multipliers
5. Add Power Plant and Water Tower to TIERS
6. Verify income calculations with console logging

**Phase 2: UI Layer**
7. Add zone balance bar to HUD
8. Add population counter to HUD
9. Add happiness meter to HUD
10. Add Power Plant and Water Tower buttons to building panel
11. Add zone color indicators to building buttons
12. Shift existing audio controls down

**Phase 3: Visual Layer**
13. Add zone tint on ground tiles
14. Add zone glow at building bases
15. Draw utility connection lines (power: yellow, water: blue)
16. Add placement preview (range highlight for utilities)
17. Update mini-map to use zone colors
18. Render Power Plant visual (smokestacks, steam)
19. Render Water Tower visual (tank, dripping water)

**Phase 4: Citizens**
20. Create CitizenSystem class
21. Citizen spawning from residential buildings
22. Citizen pathfinding along roads
23. Citizen rendering (tiny walking sprites)
24. Cap citizen count for performance

**Phase 5: Happiness Visuals**
25. HappinessManager with recalculation timer
26. Happiness visual effects (hearts, shimmer, sway speed)
27. Happiness sound triggers
28. Utility dual-glow for buildings with both power and water

**Phase 6: Polish & Milestones**
29. Add new milestones (Powered Up, Happy City, etc.)
30. Add new sounds
31. Income breakdown tooltip
32. Performance optimization pass (caching, culling)

---

## Appendix A: Constants Reference

```js
// Zone colors (for ground tint, glow, mini-map)
const ZONE_COLORS = {
  residential: { r: 80, g: 200, b: 80 },
  commercial:  { r: 80, g: 140, b: 255 },
  industrial:  { r: 255, g: 160, b: 60 },
};

// Population per level
const POP_PER_LEVEL = { house: 2, apartment: 5 };

// Happiness constants
const BASE_HAPPINESS = 50;
const MAX_HAPPINESS = 100;
const HAPPINESS_RECALC_INTERVAL = 1.0; // seconds

// Utility constants
const UTILITY_BASE_RANGE = 3;        // tiles (Manhattan distance)
const UTILITY_RANGE_PER_LEVEL = 0.5; // extra tiles per level
const UTILITY_BOOST = 2;             // flat income bonus
const UTILITY_SYNERGY_BONUS = 1;     // extra when both power + water

// Citizen constants
const MAX_CITIZENS = 20;
const CITIZEN_SPEED = 15;            // pixels/second
const CITIZENS_PER_POP = 5;          // 1 visible citizen per 5 population
const CITIZEN_PAUSE_MIN = 0.3;       // seconds
const CITIZEN_PAUSE_MAX = 1.0;       // seconds
```

## Appendix B: Multiplier Examples

Here are some example cities and their income calculations to verify the design feels right:

**Tiny City (5 buildings, early game):**
- 2 Houses (Lv 3), 1 Shop (Lv 2), 1 Office (Lv 1), 1 Park
- Population: 2 * 3 + 2 * 3 = 12
- Zone spread: 0.4 -> multiplier 1.3x
- Happiness: 50 (base) + 5 (park) = 55 -> multiplier 1.1x
- Base income: (2*3 + 2*3 + 3*2 + 5*1) = 23
- With multipliers: 23 * 1.3 * 1.1 = 32.89 -> 32/tick
- Pop bonus: Shop gets +2 (filled), Office gets +2 (filled) = +4
- Total: ~36/tick (56% increase over raw base -- feels rewarding!)

**Medium City (15 buildings, mid game):**
- 4 Houses (Lv 5), 2 Apartments (Lv 4), 3 Shops (Lv 3), 2 Hotels (Lv 3), 2 Offices (Lv 4), 1 Tower (Lv 3), 1 Power Plant (Lv 3)
- Population: 4*10 + 2*20 = 80
- Zone spread: 0.46 -> multiplier 1.35x
- Happiness: 50 + 10 (balanced) + 10 (pop > 70%) + 5 (>10 buildings) = 75 -> multiplier 1.5x
- Base income: a lot! With all multipliers... easily 150+/tick
- The city FEELS prosperous

**Mega City (30+ buildings, late game):**
- Full zone balance, 100 happiness, utilities everywhere
- Zone: 1.5x, Happiness: 2.0x, plus utility bonuses
- Total multiplier on base income: 3.0x before flat bonuses
- Income is MASSIVE. Coins rain down. Randy is the KING OF THE CITY!
