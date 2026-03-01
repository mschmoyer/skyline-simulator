# SPEC: Auto-Generated Roads

**Author:** "Pixel" Pete, Game Designer
**Status:** P0 -- MUST BUILD
**Date:** 2026-03-01

---

## OH MAN, THIS IS THE ONE

Okay engineers, listen up. Right now when you build a city in Skyline Simulator, it looks like a bunch of buildings just... plopped on a field. No roads, no sidewalks, no connective tissue. It looks like a CHESS BOARD, not a CITY. That is about to change.

Auto-roads make the city FEEL ALIVE. The player never places them. They never think about them. They just build, and the city fills itself in with roads that connect everything organically. THE CITY BUILDS ITSELF. That is the fantasy. That is the GAME FEEL.

---

## 1. Core Mechanic: Auto-Road Generation

### Rule

Every time a building is placed, removed, or the grid state changes, run the road generation algorithm on ALL empty tiles:

```
For each empty tile (x, y):
  Count how many of the 4 cardinal neighbors (N, S, E, W) contain a building
  If adjacentBuildingCount >= 2:
    Place an auto-road on this tile
  Else:
    Remove any auto-road on this tile (if one exists)
```

**Roads are NOT player-placed.** They are computed state. The player never interacts with roads directly. Roads cannot be clicked, upgraded, or demolished. They exist purely as visual and mechanical connectors.

### When to Recalculate

- After ANY building is placed
- After ANY building is demolished
- On game load (recompute from scratch)
- Do NOT recalculate every frame. Only on grid mutation events.

### Data Model

Auto-roads are NOT stored in `grid.cells[][]`. They live in a separate layer:

```javascript
// In Grid class
this.autoRoads = Array.from({ length: height }, () =>
  Array.from({ length: width }, () => null)
);
```

Each auto-road entry is an object:

```javascript
{
  type: 'straight_ns' | 'straight_ew' | 'corner_ne' | 'corner_nw' | 'corner_se' | 'corner_sw' | 't_north' | 't_south' | 't_east' | 't_west' | 'crossroads',
  gridX: number,
  gridY: number
}
```

**IMPORTANT:** Auto-roads should NOT block building placement. A player can place a building on a tile that currently has an auto-road -- the road simply disappears and gets recomputed.

---

## 2. Road Type Selection Algorithm

Once we determine a tile gets a road, we need to pick WHICH road tile to draw. This depends on which neighboring tiles have buildings (or other roads).

### Adjacency Detection

For road-type selection, we care about which cardinal directions have a "connectable" neighbor. A neighbor is connectable if it contains a **building** OR another **auto-road**.

```
N = tile at (x, y-1) has building or auto-road
S = tile at (x, y+1) has building or auto-road
E = tile at (x+1, y) has building or auto-road
W = tile at (x-1, y) has building or auto-road
```

### Road Type Lookup Table

```
N  S  E  W  -->  Road Type
-  -  -  -       (impossible, won't have road with 0 neighbors)
1  0  0  0       (impossible, need 2+ buildings to trigger)
0  1  0  0       (impossible)
0  0  1  0       (impossible)
0  0  0  1       (impossible)

1  1  0  0  -->  straight_ns    (north-south road)
0  0  1  1  -->  straight_ew    (east-west road)

1  0  1  0  -->  corner_ne      (curves from north to east)
1  0  0  1  -->  corner_nw      (curves from north to west)
0  1  1  0  -->  corner_se      (curves from south to east)
0  1  0  1  -->  corner_sw      (curves from south to west)

1  1  1  0  -->  t_east         (T facing east, open to east)
1  1  0  1  -->  t_west         (T facing west, open to west)
1  0  1  1  -->  t_north        (T facing north, open to north)
0  1  1  1  -->  t_south        (T facing south, open to south)

1  1  1  1  -->  crossroads     (4-way intersection)
```

### ASCII Diagrams -- Isometric Road Tiles

Remember: in our isometric projection, "north" in grid space points to the upper-right of the screen, and "east" points to the lower-right.

#### straight_ns (North-South, runs upper-right to lower-left on screen)

```
        /\
       /  \
      / || \
     / |  | \
    /  |  |  \
   / | |  | | \
  /  | |  | |  \
 /   | |  | |   \
 \   | |  | |   /
  \  | |  | |  /
   \   |  |   /
    \  |  |  /
     \ || /
      \  /
       \/
```

Road surface is grey (#666666). Lane markings are dashed yellow lines running along the north-south axis. Curbs are darker grey (#444444) lines along the edges.

#### straight_ew (East-West, runs upper-left to lower-right on screen)

```
        /\
       /  \
      / -- \
     / ---- \
    / ------ \
   / -------- \
  / ---------- \
 / ------------ \
 \ ------------ /
  \ ---------- /
   \ -------- /
    \ ------ /
     \ ---- /
      \ -- /
       \  /
        \/
```

Same surface but lane markings run along the east-west axis.

#### corner_ne (Curves from N to E)

```
        /\
       /  \
      / |  \
     / |    \
    /  |     \
   / | ------\
  /  |--------\
 /   |---------\
 \   ----------/
  \  --------- /
   \ --------/
    \ ------/
     \    /
      \  /
       \/
```

#### crossroads (4-way intersection)

```
        /\
       /||\
      / || \
     / |  | \
    /==|  |==\
   /===|  |===\
  /====    ====\
 /=====  ======\
 \=====  ======/
  \====    ====/
   \===|  |===/
    \==|  |==/
     \ |  | /
      \ || /
       \||/
        \/
```

The `||` represents north-south lane markings, the `==` represents east-west lane markings, and the center is an open intersection.

---

## 3. Visual Design

### Road Surface

- **Base color:** #666666 (medium grey)
- **Asphalt texture:** Slight noise/variation. Use 2-3 grey values (#606060, #666666, #6C6C6C) in a subtle dither pattern across the tile.
- **Curbs:** 1-2px darker grey (#444444) lines along the road edges where road meets grass.

### Lane Markings

- **Center line:** Dashed yellow (#CCCC44), 1px wide, 4px dash / 4px gap.
- **Edge lines:** Solid white (#CCCCCC), 1px wide, along curb edges. Optional -- only add if it reads well at this scale.

### Isometric Alignment

Lane markings must follow the isometric axes, NOT screen-horizontal/vertical:
- North-South roads: markings run from upper-right to lower-left.
- East-West roads: markings run from upper-left to lower-right.
- Corners: markings curve. Simplest approach: just draw the two incoming lane marks and let them meet in the center of the tile.
- Intersections: draw a crossing pattern. The center square of the intersection has no markings.

### Night Mode

- Road surface gets slightly darker (#555555).
- Lane markings get slightly brighter (higher contrast at night).
- Add tiny warm-white dots at corners of intersections and T-junctions to simulate streetlights. These glow at night (4px warm yellow circles with 8px glow radius).

---

## 4. Tiny Pixel Cars (Phase 2 -- stretch goal for initial implementation)

OH YES. Once roads exist, TINY CARS should drive along them. This is pure game feel. Pure vibes. A 4-year-old will STARE at these little guys.

### Car Behavior

- Cars spawn at road tiles on the edge of the map (or at random road tiles if no edge roads).
- Cars follow the road network, choosing random directions at intersections.
- Cars move at 1 tile per 2 seconds (slow, visible, easy to watch).
- Max 6 cars active at once (performance).
- Cars despawn when they reach a dead-end or the edge of the map.

### Car Visuals

- 8x4 pixel rectangles in isometric perspective.
- 4 colors: red (#EE4444), blue (#4488DD), yellow (#DDCC44, taxi!), green (#44BB66).
- Orientation rotates to match road direction: cars face the direction they are traveling.
- Cars are drawn ABOVE the road tile but BELOW buildings.

### Car Rendering (Isometric)

Cars need 4 directional sprites (or rotated rectangles):
- Facing N (upper-right on screen): narrow diamond shape
- Facing S (lower-left on screen): narrow diamond shape
- Facing E (lower-right on screen): wide diamond shape
- Facing W (upper-left on screen): wide diamond shape

### Sound

- Very faint, distant "vroom" sound when a car passes. Not per-car -- just occasional ambient car sound if any cars are active. Reuse `sfx_car_drive` from the design doc.

---

## 5. Income Bonus

Roads provide a small economic bonus to encourage organic city building:

```
For each building adjacent to 1+ auto-road tiles:
  incomeBonus += 1 coin per income tick
```

Cap at +2 per building (so being surrounded by roads on all 4 sides does not give +4, just +2).

This is computed in `Grid.calculateIncome()` alongside the existing fountain adjacency bonus.

### Why This Matters

This subtly rewards players for building clusters of buildings (which creates roads between them). It makes the economic feedback loop STRONGER. Build more buildings close together --> roads appear --> income goes up --> build MORE buildings. THE LOOP TIGHTENS. I love it.

---

## 6. Implementation Plan

### Phase 1: Core Auto-Roads (MUST SHIP)

1. Add `autoRoads[][]` layer to `Grid` class
2. Add `recalculateRoads()` method to `Grid` class
3. Call `recalculateRoads()` after every `placeBuilding()` and `placeDecoration()` call
4. Add road type selection logic (the lookup table above)
5. Add `drawAutoRoad(roadData)` to `Renderer` class
6. Draw roads in the ground tile pass (after grass, before building shadows)
7. Ensure `canPlace()` ignores auto-roads (player can build over them)
8. Add road adjacency income bonus to `calculateIncome()`

### Phase 2: Cars (NICE TO HAVE)

9. Add `RoadCarManager` class
10. Pathfinding along road network (simple: follow connected roads, random at intersections)
11. Car spawn/despawn logic
12. Car rendering in isometric view
13. Ambient car sound

### Phase 3: Polish

14. Night-mode road rendering (streetlights, brighter lane markings)
15. Rain-mode roads (wet sheen, reflections)
16. Snow-mode roads (snow accumulation on road edges, tire tracks)

---

## 7. Integration Points

### Files to Modify

| File | Changes |
|------|---------|
| `src/core/grid.js` | Add `autoRoads` array, `recalculateRoads()`, road adjacency income bonus in `calculateIncome()` |
| `src/core/game.js` | Call `grid.recalculateRoads()` after `placeBuilding()` and `placeDecoration()` |
| `src/rendering/renderer.js` | Add `drawAutoRoad()` method, call it in ground tile loop |
| `src/core/input.js` | No changes needed -- roads are non-interactive |

### New Files (Phase 2)

| File | Purpose |
|------|---------|
| `src/core/roadCars.js` | `RoadCarManager` class for tiny driving cars |

### Interaction with Existing Systems

- **Decorations (manual roads):** The existing manual `road` decoration type from `decoration.js` should be REMOVED or repurposed. Auto-roads replace manual road placement entirely. If we keep manual roads, they should act as "connectable" tiles for auto-road adjacency (so auto-roads connect to manually placed roads).
- **Day/Night Cycle:** Roads need night-mode rendering (streetlights). Read `dayNightCycle.getAmbientLight()` in the road renderer.
- **Weather:** Roads should look wet during rain (slight blue-ish tint to road surface). Snow should accumulate on road edges.
- **Save/Load:** Auto-roads do NOT need to be saved. They are recomputed from building positions on load.
- **Gamepad:** No gamepad changes needed. Roads are passive.

---

## 8. Edge Cases

1. **Single building on the map:** No roads appear. Need 2+ buildings with an empty tile between them.
2. **Two buildings directly adjacent (no gap):** No road between them -- there is no empty tile.
3. **Diagonal buildings:** No road appears. We only check cardinal (N/S/E/W) neighbors.
4. **Building placed on a road tile:** Road disappears, building takes the cell. Roads recompute.
5. **All tiles filled with buildings:** No roads anywhere (no empty tiles). This is fine.
6. **Very large empty areas between building clusters:** Roads only appear on tiles with 2+ adjacent buildings. Large empty areas stay as grass. This is intentional -- roads only form in the "city" areas.

---

## 9. Example: How a City Grows

### Step 1: Player places first building at (3,3)
```
. . . . . . . .
. . . . . . . .
. . . . . . . .
. . . B . . . .    B = Building
. . . . . . . .
. . . . . . . .
. . . . . . . .
. . . . . . . .
```
No roads. One building has no adjacent partner.

### Step 2: Player places second building at (3,5)
```
. . . . . . . .
. . . . . . . .
. . . . . . . .
. . . B . . . .
. . . . . . . .
. . . B . . . .
. . . . . . . .
. . . . . . . .
```
Still no roads. The tile at (3,4) has only 2 adjacent buildings (N and S) -- wait, that IS 2! A road appears!

```
. . . . . . . .
. . . . . . . .
. . . . . . . .
. . . B . . . .
. . . R . . . .    R = Auto-road (straight_ns)
. . . B . . . .
. . . . . . . .
. . . . . . . .
```

### Step 3: Player places third building at (4,4)
```
. . . . . . . .
. . . . . . . .
. . . . . . . .
. . . B . . . .
. . . R B . . .    Tile (3,4) now has N=building, S=building, E=building
. . . B . . . .    so it becomes a T-junction (t_east)!
. . . . . . . .
. . . . . . . .
```

### Step 4: Player places buildings at (2,4) and (4,3)
```
. . . . . . . .
. . . . . . . .
. . . . . . . .
. . . B R B . .    (3,3)=B, (4,3)=B, (3,4) becomes crossroads!
. . B + B . . .    + = crossroads at (3,4), R = straight_ew at (3,3)-(4,3) gap
. . . B . . . .
. . . . . . . .
. . . . . . . .
```

Wait, let me re-examine. After placing at (2,4) and (4,3):
- Tile (3,4): N=(3,3)=B, S=(3,5)=B, E=(4,4)=B, W=(2,4)=B --> crossroads!
- Tile (3,3) between (3,3) and (4,3): hmm, (3,3) already has a building. The road would be at an empty tile.

The point is: AS THE CITY GROWS, THE ROAD NETWORK EVOLVES. It is organic. It is beautiful. It is GAME FEEL.

---

## 10. Performance Considerations

- Road recalculation is O(width * height). For a 20x20 grid, that is 400 tiles. Trivial. No optimization needed.
- Road rendering is the same cost as ground tile rendering (one diamond per tile). No concern.
- Cars (Phase 2): cap at 6 active cars. Each car is one tiny rectangle. No concern.
- Do NOT recalculate roads every frame. Only on grid mutation.

---

## FINAL NOTE

This feature is going to make Skyline Simulator feel like a REAL city builder. Right now the buildings are floating in a void of grass. After this, they will be CONNECTED. The city will breathe. Streets will form. Cars will drive. Randy is going to look at this and say "LOOK, ROADS!" and I am going to CRY because that is the purest form of game design validation there is.

LET'S BUILD THIS.

-- Pixel Pete
