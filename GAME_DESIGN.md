# Skyline Simulator - Game Design Document

**Target Audience:** 4-year-old child (Randy) who LOVES skyscrapers
**Platform:** Web (canvas-based), with future PS5 DualSense support
**Core Fantasy:** "I built that giant city! Look how tall my buildings are!"

---

## 1. Core Loop

The game follows a simple, satisfying loop designed for a young child:

```
PLACE a building on the grid
    --> WATCH it pop up with a fun bounce animation
        --> EARN coins over time (coins rain down from buildings)
            --> TAP a building to make it GROW TALLER
                --> Keep growing until you have HUGE SKYSCRAPERS
                    --> Unlock NEW building types
                        --> Fill the whole grid with a GIANT CITY!
```

**Key Design Principle:** Every single action should feel rewarding. No waiting, no frustration. Coins come fast. Buildings grow big. Colors are bright. Sounds are happy.

**Session Flow:**
1. Randy opens the game and sees a grassy field with gentle music
2. He taps a building button (big, colorful, easy to hit)
3. He taps the grass and -- POP! -- a little house appears with a fun sound
4. Coins start floating up from the house (1 coin every 2 seconds, visible)
5. His coin counter goes up with a satisfying "cha-ching"
6. He taps the house and it GROWS taller with a stretching sound
7. He keeps tapping -- the house becomes a tall building, then a SKYSCRAPER
8. Fireworks go off! "FIRST SKYSCRAPER!" banner appears!
9. New building types unlock. He fills the grid. The city grows.
10. Day turns to night, windows light up. He is mesmerized.

---

## 2. Progression System

### Building Growth Stages

Every building type goes through visual stages as it levels up. Each stage has a distinct look so Randy can SEE the progress:

| Level Range | Stage Name | Visual Description |
|-------------|------------|-------------------|
| 1-2 | **Tiny** | Small, 1-2 story structure. Cute and squat. |
| 3-4 | **Small** | 3-4 stories. Starting to look like a real building. |
| 5-6 | **Medium** | 5-8 stories. Now it is a proper building with many windows. |
| 7-8 | **Tall** | 10-15 stories. Stands out on the skyline. Antenna or rooftop details. |
| 9-10 | **Skyscraper** | 20+ stories. Dominates the skyline. Glass panels shimmer. |
| 11-12 | **MEGA** | Massive. Reaches into the clouds. Rooftop beacon light. |

### Height Formula

```
displayHeight = baseHeight + (level * 20) + (stageBonusHeight)

Stage bonus:
  Tiny:       +0
  Small:      +5
  Medium:     +15
  Tall:       +30
  Skyscraper: +50
  MEGA:       +80
```

### Upgrade Behavior
- Tapping a building upgrades it (no menus, no confirmation -- just tap and grow!)
- Each upgrade plays a "whoooosh" growing sound
- The building visually stretches upward with a springy animation
- Windows multiply as the building grows
- At each stage transition, a special "stage up!" animation plays (sparkles + sound)

### Coin Economy

**Starting coins:** 50
**Income tick:** Every 3 seconds, all buildings generate income simultaneously. Coins visually float up from each building.

| Action | Coin Change |
|--------|-------------|
| Place House | -10 |
| Place Shop | -15 |
| Place Office | -25 |
| Place Apartment | -30 |
| Place Hotel | -40 |
| Place Tower | -50 |
| Place Skyscraper | -100 |
| Place Mega Tower | -200 |
| Upgrade (any) | -(level * 10 + 5) |
| Income tick (per building) | +(baseIncome * level) |
| Milestone bonus | +50 to +500 |

**Design note:** The economy should feel GENEROUS. A 4-year-old should never feel stuck. If the player has 0 coins and no buildings, a "gift box" drops from the sky with 25 coins after 5 seconds of inactivity.

---

## 3. Building Types

### Tier 1 -- Starter Buildings (Available from start)

#### House
- **Description:** A cute little blue house with a pointed roof and a chimney. Smoke puffs out of the chimney at higher levels.
- **Cost:** 10 coins
- **Base Income:** 2 coins/tick
- **Max Level:** 10
- **Base Height:** 30px
- **Colors:** Blues (#4a9eff, #3a8eef, #2a7edf)
- **Special:** At level 5+, chimney smoke appears. At level 8+, a little flag waves on the roof.

#### Shop
- **Description:** A cheerful storefront with a striped awning. The awning color gets fancier at higher levels.
- **Cost:** 15 coins
- **Base Income:** 3 coins/tick
- **Max Level:** 8
- **Base Height:** 25px
- **Colors:** Reds/Pinks (#ff6b6b, #ee5a5a, #dd4a4a)
- **Special:** At level 4+, an "OPEN" sign blinks. At level 6+, a little neon sign appears on top.

### Tier 2 -- Unlocked at 100 Total Coins Earned

#### Office
- **Description:** A professional green-glass office building. Gets sleeker and more modern at higher levels.
- **Cost:** 25 coins
- **Base Income:** 5 coins/tick
- **Max Level:** 12
- **Base Height:** 50px
- **Colors:** Greens (#88cc88, #78bc78, #68ac68)
- **Special:** At level 6+, a satellite dish appears on the roof. At level 10+, a helipad.

#### Apartment
- **Description:** A cozy apartment block with balconies. Balconies get flower boxes at higher levels.
- **Cost:** 30 coins
- **Base Income:** 4 coins/tick
- **Max Level:** 10
- **Base Height:** 40px
- **Colors:** Warm Yellows (#ffcc44, #eebb33, #ddaa22)
- **Special:** At level 5+, tiny laundry lines appear between balconies. At level 8+, a rooftop garden.

### Tier 3 -- Unlocked at 500 Total Coins Earned

#### Hotel
- **Description:** A fancy hotel with a grand entrance. A doorman stands at the front at higher levels.
- **Cost:** 40 coins
- **Base Income:** 7 coins/tick
- **Max Level:** 12
- **Base Height:** 55px
- **Colors:** Purples (#bb77ff, #aa66ee, #9955dd)
- **Special:** At level 5+, a pool appears on the roof. At level 10+, a penthouse suite with a blinking light.

#### Tower
- **Description:** A bold orange skyscraper that grows into a commanding tower. The pride of any skyline.
- **Cost:** 50 coins
- **Base Income:** 10 coins/tick
- **Max Level:** 15
- **Base Height:** 70px
- **Colors:** Oranges (#ff8844, #ee7733, #dd6622)
- **Special:** At level 8+, a clock face appears. At level 12+, a rotating beacon light on top.

### Tier 4 -- Unlocked at 2000 Total Coins Earned

#### Skyscraper
- **Description:** A gleaming glass-and-steel skyscraper. This is THE building Randy wants to see. It grows absolutely massive.
- **Cost:** 100 coins
- **Base Income:** 15 coins/tick
- **Max Level:** 20
- **Base Height:** 90px
- **Colors:** Silver/Cyan (#88ddff, #77ccee, #66bbdd)
- **Special:** At level 5+, window reflections shimmer. At level 10+, clouds drift past it. At level 15+, the top disappears into clouds. At level 20, a GIANT star sits on top and pulses with light.

#### Mega Tower
- **Description:** The ultimate building. A massive futuristic tower that absolutely dominates the skyline. It glows, it pulses, it has a laser light show at max level.
- **Cost:** 200 coins
- **Base Income:** 25 coins/tick
- **Max Level:** 25
- **Base Height:** 120px
- **Colors:** Gold/White (#ffdd44, #eedd88, #ffeeaa)
- **Special:** At level 5+, energy rings pulse up the tower. At level 10+, holographic billboards appear. At level 15+, flying cars orbit around it. At level 20+, a beam of light shoots from the top into the sky. At level 25, the entire building shimmers with rainbow colors.

---

## 4. Visual Milestones

When the player's city reaches certain thresholds, spectacular visual events trigger to celebrate progress.

### Height Milestones (tallest building)

| Trigger | Event Name | Description |
|---------|-----------|-------------|
| First building placed | **"Welcome to Your City!"** | A rainbow arcs across the sky. Confetti falls. |
| Any building reaches level 5 | **"Growing Up!"** | A flock of birds flies across the screen. |
| Any building reaches level 10 | **"Skyscraper!"** | Fireworks burst behind the building. A banner reads "SKYSCRAPER!" |
| Any building reaches level 15 | **"Sky High!"** | An airplane flies by trailing a banner that says "WOW!" |
| Any building reaches level 20 | **"Above the Clouds!"** | Clouds roll in at mid-height. The building top pokes through. Sun rays beam down. |
| Any building reaches level 25 | **"MEGA TOWER!"** | A full fireworks show. Stars shoot across the sky. The screen shakes gently. Everything flashes gold for a moment. |

### City Milestones (total buildings placed)

| Trigger | Event Name | Description |
|---------|-----------|-------------|
| 5 buildings placed | **"Little Town"** | A small car drives along the bottom of the screen. |
| 10 buildings placed | **"Growing City"** | Birds start nesting on rooftops. Ambient city sounds increase. |
| 20 buildings placed | **"Big City!"** | A blimp floats across the sky with "RANDY'S CITY" on it. |
| 32 buildings (half grid) | **"Metropolis!"** | A helicopter flies over the city. Police/fire sirens in the distance. |
| 64 buildings (full grid) | **"MEGA CITY!"** | A MASSIVE celebration. Fireworks everywhere. A parade of tiny cars at the bottom. Confetti. The screen says "YOU BUILT A MEGA CITY!" |

### Coin Milestones

| Trigger | Event Name | Description |
|---------|-----------|-------------|
| 100 coins earned total | **"Piggy Bank"** | A piggy bank bounces across the screen. Unlocks Tier 2 buildings. |
| 500 coins earned total | **"Money Bags"** | Gold coins rain from the sky for 3 seconds. Unlocks Tier 3 buildings. |
| 2000 coins earned total | **"Tycoon!"** | A crown appears above the coin counter. Unlocks Tier 4 buildings. |
| 10000 coins earned total | **"Billionaire!"** | Everything turns to gold briefly. A trophy appears. |

---

## 5. Day/Night Cycle

The game features a smooth day/night cycle that takes approximately **3 real minutes** per full cycle (short enough for a young child's attention span).

### Time Phases

| Phase | Duration | Sky Colors | Description |
|-------|----------|-----------|-------------|
| **Dawn** | 20 sec | Deep blue --> pink/orange | Stars fade. Sky turns pink. Sun peeks over horizon. |
| **Morning** | 25 sec | Orange --> light blue | Sun rises. Bright and cheerful. Birds chirp. |
| **Midday** | 30 sec | Bright blue with white clouds | Full sunshine. Clouds drift slowly. Everything is vivid. |
| **Afternoon** | 25 sec | Blue --> warm golden | Sun moves across the sky. Long shadows. Warm tones. |
| **Sunset** | 20 sec | Gold --> orange --> purple | Beautiful sunset. Sky turns brilliant orange then purple. |
| **Dusk** | 15 sec | Purple --> dark blue | Stars begin appearing one by one. |
| **Night** | 30 sec | Dark blue/indigo with stars | Windows light up (warm yellow glow). Moon visible. Stars twinkle. |
| **Late Night** | 15 sec | Dark indigo --> deep blue | Shooting star occasionally. Very peaceful. |

### Night-Specific Visual Effects
- All building windows randomly toggle between lit (warm yellow #ffee88) and dark (#334455)
- Some windows flicker occasionally (someone turning lights on/off)
- Street-level lights appear at the base of each building (small warm circles)
- Moon moves slowly across the sky
- Stars twinkle (slight size oscillation)
- Occasional shooting star streaks across the sky
- Buildings with level 10+ have rooftop beacon lights that pulse red

### Day-Specific Visual Effects
- Sun moves in an arc across the sky
- Clouds drift from left to right
- Building windows show sky reflections (light blue tint)
- Small shadows extend from buildings (direction changes with sun position)
- Birds fly by occasionally

---

## 6. Weather Effects

Weather changes randomly every 1-2 minutes. Transitions are smooth (10-second crossfade).

### Weather Types

#### Sunny (Default)
- Clear sky with drifting white clouds
- Bright colors, full saturation
- Sun rays occasionally beam through clouds
- Frequency: 40% of the time

#### Cloudy
- Overcast sky, more clouds, slightly muted colors
- Clouds are lower and darker grey
- Slightly dimmer lighting
- Frequency: 25% of the time

#### Rain
- Rain drops fall diagonally across the screen (pixel art style -- simple vertical lines)
- Puddles appear on ground tiles (small reflective spots)
- Buildings get a slight sheen (wet look -- slightly brighter highlight)
- Sky is grey-blue
- Thunder and lightning: occasionally the screen flashes white briefly, followed by a low rumble sound
- **Important:** Rain should feel COZY, not scary. Gentle rain sounds. No harsh lightning.
- Frequency: 20% of the time

#### Snow
- Snowflakes drift down gently (small white pixels, varying sizes 1-3px)
- Snow accumulates on building rooftops (thin white line on top edges)
- Ground tiles get a white dusting over time
- Sky is light grey-white
- Everything feels quieter, more peaceful
- Buildings get a warm glow from windows (extra cozy)
- Frequency: 10% of the time

#### Rainbow (Special)
- Only appears after rain clears
- A beautiful pixel art rainbow arcs across the sky behind the buildings
- Lasts for 20 seconds
- All buildings sparkle briefly
- Frequency: After every rain period

#### Fog (Rare)
- Low-lying fog drifts between buildings
- Only the tops of tall buildings are visible
- Creates a mysterious, cool "city in the clouds" feeling
- Very atmospheric
- Frequency: 5% of the time

---

## 7. Decorations

Decorations are placed on grid tiles like buildings but do not generate income. They make the city look nicer and some provide bonuses to adjacent buildings.

### Decoration Types

| Decoration | Cost | Description | Bonus |
|-----------|------|-------------|-------|
| **Park** | 5 coins | A green space with pixel trees and a tiny bench | Adjacent buildings +1 income |
| **Fountain** | 10 coins | An animated water fountain with sparkling water drops | Adjacent buildings +1 income. Water sound effect. |
| **Road** | 3 coins | A grey road tile. Tiny cars drive on roads if 3+ are connected in a line. | No income bonus, but triggers car animations. |
| **Parking Lot** | 5 coins | A flat grey lot with tiny parked cars | No bonus. Purely decorative. |
| **Playground** | 8 coins | Swings, a slide, and a sandbox. Tiny animated kids playing. | Adjacent Houses +2 income. |
| **Garden** | 7 coins | Flower beds with colorful pixel flowers that sway gently | Adjacent Apartments +2 income. |
| **Pond** | 12 coins | A small blue pond with a pixel duck swimming in circles | Adjacent buildings +2 income. Duck quacks when tapped! |
| **Statue** | 20 coins | A heroic statue on a pedestal. The statue is a tiny pixel person with arms raised. | All buildings on the grid +1 income. |
| **Helipad** | 15 coins | A rooftop-style helipad. A tiny helicopter lands and takes off periodically. | No income bonus. Helicopter animation is the reward. |
| **Sports Field** | 10 coins | A tiny soccer/football field with pixel players running around | Adjacent buildings +1 income. |

---

## 8. Achievement System

Achievements pop up as big, colorful banners across the screen with a triumphant sound. They are designed to make Randy feel like a CHAMPION.

### Achievement Categories

#### Builder Achievements
| Achievement | Trigger | Reward |
|------------|---------|--------|
| **"My First Building!"** | Place your first building | 10 bonus coins + confetti |
| **"Little Town"** | Place 5 buildings | 25 bonus coins + bird flock |
| **"City Builder!"** | Place 15 buildings | 50 bonus coins + airplane flyby |
| **"Big City Boss!"** | Place 30 buildings | 100 bonus coins + blimp |
| **"MEGA CITY MASTER!"** | Fill the entire grid | 500 bonus coins + fireworks show |

#### Height Achievements
| Achievement | Trigger | Reward |
|------------|---------|--------|
| **"Reaching for the Sky!"** | Upgrade any building to level 5 | 15 bonus coins |
| **"First Skyscraper!"** | Upgrade any building to level 10 | 50 bonus coins + fireworks |
| **"Cloud Toucher!"** | Upgrade any building to level 15 | 100 bonus coins |
| **"SPACE TOWER!"** | Upgrade any building to level 20 | 200 bonus coins + rocket launch |
| **"To the Moon!"** | Upgrade any building to level 25 | 500 bonus coins + moon landing animation |

#### Coin Achievements
| Achievement | Trigger | Reward |
|------------|---------|--------|
| **"Penny Saver"** | Earn 50 total coins | Piggy bank icon next to coin counter |
| **"Coin Collector!"** | Earn 500 total coins | Gold coin counter |
| **"Money Mountain!"** | Earn 2000 total coins | Diamond coin counter |
| **"BILLIONAIRE!"** | Earn 10000 total coins | Crown icon + rainbow coin counter |

#### Fun/Discovery Achievements
| Achievement | Trigger | Reward |
|------------|---------|--------|
| **"Night Owl"** | Play through a full night cycle | 20 bonus coins + owl appears on a rooftop |
| **"Rainbow Chaser"** | See a rainbow | 15 bonus coins |
| **"Snow Day!"** | Play during snow weather | 20 bonus coins + snowman on a park tile |
| **"Rainy Day Fun"** | Place a building during rain | 10 bonus coins + umbrella animation |
| **"Duck Friend"** | Tap a pond 5 times | 10 bonus coins + extra ducks appear |
| **"Car Spotter"** | Create a road of 5+ tiles | 15 bonus coins + bus drives by |
| **"Variety Pack"** | Place one of every building type | 100 bonus coins + special jingle |
| **"Tap Tap Tap!"** | Tap 100 times total | 20 bonus coins + silly sound effect |
| **"Speed Builder"** | Place 3 buildings in 10 seconds | 25 bonus coins |
| **"Patient Builder"** | Wait for 1 minute without placing anything | 30 bonus coins + "gift box" drops |

---

## 9. Special/Landmark Buildings

Special buildings are unlocked through achievements or milestones. They are unique -- only one of each can exist on the grid. They are visually spectacular.

| Building | Unlock Condition | Cost | Description |
|----------|-----------------|------|-------------|
| **Castle** | Place 10 buildings | 75 coins | A pixel art castle with turrets, a drawbridge, and a waving flag. At night, torches light up along the walls. |
| **Rocket Launchpad** | Upgrade any building to level 15 | 150 coins | A rocket sits on a launchpad. Every 30 seconds, it launches with fire and smoke, arcs across the sky, and returns. Randy will LOVE this. |
| **Lighthouse** | Place a building on every edge tile | 50 coins | A lighthouse on any tile. Its beam rotates 360 degrees, sweeping across the city at night. During fog, it is especially visible. |
| **Ferris Wheel** | Earn 1000 total coins | 100 coins | An animated ferris wheel that slowly rotates. Colorful gondolas. Lights up in rainbow colors at night. |
| **Stadium** | Place 20 buildings | 120 coins | A large sports stadium. Crowd cheering sounds play periodically. At night, massive floodlights illuminate it. |
| **Space Needle** | Build a level 20 tower | 200 coins | A futuristic needle tower inspired by the Seattle Space Needle. The observation deck glows. UFOs occasionally fly around it. |
| **Rainbow Bridge** | See 3 rainbows | 80 coins | A decorative bridge that shimmers with rainbow colors. Connects two tiles visually. |
| **Treehouse** | Place 5 parks | 30 coins | A giant tree with a treehouse in it. A tiny rope ladder hangs down. Birds circle it. |
| **Ice Cream Shop** | Play during snow | 25 coins | A cute ice cream shop with a giant ice cream cone on the roof. Tiny customers line up outside. |
| **Volcano Island** | Fill half the grid | 175 coins | A tiny volcano that occasionally puffs smoke. At night, lava glows. Completely silly and fun. |

---

## 10. PS5 DualSense Features

Designed for a 4-year-old: simple inputs, satisfying physical feedback.

### Controls

| Input | Action | Notes |
|-------|--------|-------|
| **Left Stick** | Move cursor/highlight across grid | Slow, generous movement speed. Cursor snaps to grid tiles. |
| **X Button** | Place building / Upgrade building | Single button for primary action. No double-tap or hold required. |
| **L1 / R1** | Cycle through building types | Bumpers switch the selected building. Big icon shows current selection. |
| **Triangle** | Open building catalog (visual grid of all buildings) | Big colorful icons. Easy to browse. |
| **Circle** | Cancel / Back | Deselects current building. |
| **D-Pad** | Alternative grid navigation | Moves cursor one tile at a time. Good for precise placement. |
| **Touchpad Swipe** | Pan camera view | Gentle swipe to look around the city. |
| **Options** | Pause menu | Simple: Resume / Music On-Off / Sound On-Off |

**No complex combos. No hold buttons. No timing challenges. Just tap and things happen.**

### Haptic Feedback

| Event | Haptic Description |
|-------|-------------------|
| **Cursor moves to new tile** | Very light tick. Like stepping on grass. |
| **Place a building** | Medium thump that builds upward -- feels like a building popping out of the ground. |
| **Upgrade a building** | Ascending vibration -- starts low, buzzes upward, like a building stretching taller. |
| **Coins earned** | Light rapid taps -- like coins clinking into a pile. |
| **Milestone reached** | Big satisfying THUD followed by a rolling buzz -- feels like fireworks. |
| **Rain weather** | Constant very gentle patter -- soothing rain feeling in your hands. |
| **Thunder** | Single strong rumble that fades. Not too harsh for a 4-year-old! |
| **Snow weather** | Extremely subtle, almost silent vibration -- soft like snowflakes. |
| **Rocket launch** | Intense rumble building up, then WHOOSH upward vibration. |
| **Day-to-night transition** | Slow, gentle wave -- like the world settling down to sleep. |
| **Achievement unlocked** | Celebratory pattern: da-da-da-DAAAA (musical rhythm in haptics). |

### Adaptive Triggers

| Trigger | Effect | Description |
|---------|--------|-------------|
| **R2 -- "Build" trigger** | Resistance increases based on building cost | Cheap buildings: easy squeeze. Expensive buildings: more resistance. Gives a physical sense of "this is a BIG build." Release triggers placement. |
| **L2 -- "Upgrade" trigger** | Resistance increases with building level | Low level: easy. High level: feels hefty. Like pushing the building taller with your finger. |

### Speaker

The DualSense controller speaker should play:
- Coin jingle sounds (small, close, personal -- feels like YOUR coins)
- Building "pop" placement sounds
- Quiet ambient sounds matching current weather
- Achievement jingle (triumphant, personal)

---

## 11. Sound Design Needs

### Music

| Track | Description | Mood | Loop Length |
|-------|-------------|------|------------|
| **Main Theme (Day)** | Cheerful, bouncy, pixel-art-game style melody. Think Animal Crossing meets SimCity SNES. Ukulele, xylophone, light percussion. | Happy, energetic | 90 sec loop |
| **Main Theme (Night)** | Calm, dreamy version of the day theme. Music box, soft pads, gentle piano. Same melody but slower and softer. | Peaceful, sleepy | 90 sec loop |
| **Dawn/Dusk Transition** | A short transitional piece. Harp glissando leading into the next theme. | Magical, transitional | 10 sec |
| **Rain Ambience Theme** | Soft piano over gentle rain. Cozy and warm feeling. Like being inside looking at the rain. | Cozy, calm | 60 sec loop |
| **Snow Ambience Theme** | Celesta/music box with very soft strings. Light and delicate. | Magical, quiet | 60 sec loop |
| **Achievement Fanfare** | Short, triumphant jingle. Brass + xylophone. "You did it!" feeling. | Triumphant | 5 sec (one-shot) |
| **Milestone Celebration** | Longer celebration music. Full arrangement with drums, brass, confetti energy. | Epic celebration | 15 sec (one-shot) |
| **Building Menu** | Soft background hum when browsing buildings. Light, ambient, non-intrusive. | Browsing, casual | 30 sec loop |

### Sound Effects -- Building Actions

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_place_house** | Soft wooden "thunk" + a cheerful little "pop!" | 0.5 sec |
| **sfx_place_shop** | Cash register "ka-ching" + wooden thud | 0.5 sec |
| **sfx_place_office** | Glass/metal "clink" + solid thud | 0.5 sec |
| **sfx_place_apartment** | Warm "thump" + door closing sound | 0.5 sec |
| **sfx_place_hotel** | Elegant bell "ding" + deep thud | 0.5 sec |
| **sfx_place_tower** | Deep bass "boom" + rising whoosh | 0.8 sec |
| **sfx_place_skyscraper** | Dramatic rising tone + glass shimmer + deep boom | 1.0 sec |
| **sfx_place_mega_tower** | Epic bass drop + electrical hum + ascending choir "ahhh" | 1.5 sec |
| **sfx_upgrade** | Ascending "whooooop" sound -- pitch rises with each level | 0.6 sec |
| **sfx_upgrade_stage** | Special upgrade sound when hitting a new visual stage: sparkle + level-up chime | 1.0 sec |
| **sfx_demolish** | Gentle "crumble" sound. Not violent or scary. | 0.8 sec |
| **sfx_cannot_afford** | Gentle "bonk" or sad trombone -- lighthearted, not punishing | 0.5 sec |
| **sfx_cannot_place** | Soft "buzz" or "nuh-uh" sound | 0.3 sec |

### Sound Effects -- Economy

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_coin_earn** | Light, cheerful coin clink. "Cha-ching!" | 0.3 sec |
| **sfx_coin_rain** | Multiple coins cascading -- used for milestone bonuses | 1.5 sec |
| **sfx_income_tick** | Very subtle ambient "shimmer" when all buildings pay out | 0.5 sec |
| **sfx_gift_box** | Magical sparkle descending, then a "pop" when opened | 1.0 sec |

### Sound Effects -- Weather

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_rain_ambient** | Gentle, cozy rain pattering. Not harsh or stormy. | Loop |
| **sfx_rain_thunder_soft** | Distant, gentle rumble. NOT scary. Think "far away bowling." | 2.0 sec |
| **sfx_snow_ambient** | Very quiet, muffled silence with occasional soft wind | Loop |
| **sfx_wind_light** | Gentle breeze. Calming. | Loop |
| **sfx_rainbow_appear** | Magical ascending harp glissando + sparkle | 2.0 sec |
| **sfx_fog_ambient** | Low, mysterious hum. Quiet. | Loop |

### Sound Effects -- Day/Night

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_sunrise** | Rooster crow (cute pixel-y version) + birds chirping | 2.0 sec |
| **sfx_sunset** | Crickets beginning to chirp + gentle wind-down tone | 2.0 sec |
| **sfx_night_ambient** | Crickets, occasional owl hoot, very distant city hum | Loop |
| **sfx_day_ambient** | Birds chirping, distant traffic, cheerful ambience | Loop |
| **sfx_windows_light_up** | Rapid series of tiny "click" sounds as windows illuminate | 1.5 sec |

### Sound Effects -- Milestones and Achievements

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_fireworks_burst** | Pop-pop-pop followed by crackle. Fun, not startling. | 2.0 sec |
| **sfx_fireworks_whistle** | Ascending whistle before burst | 1.0 sec |
| **sfx_airplane_flyby** | Gentle "neeeeooowww" panning left to right | 3.0 sec |
| **sfx_helicopter** | Soft "wop-wop-wop" helicopter blade sound | 2.0 sec (loop) |
| **sfx_blimp** | Very low, gentle hum | 3.0 sec |
| **sfx_achievement_unlock** | Triumphant "da-da-da-DAAAA!" chime | 2.0 sec |
| **sfx_confetti** | Light "whoosh" + papery fluttering | 2.0 sec |
| **sfx_banner_appear** | Dramatic whoosh + stamp/thud as banner lands on screen | 1.0 sec |

### Sound Effects -- Decorations

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_fountain** | Gentle water trickling/splashing | Loop |
| **sfx_park_ambient** | Birds + rustling leaves | Loop |
| **sfx_car_drive** | Tiny "vroom" as a pixel car passes | 1.5 sec |
| **sfx_duck_quack** | Cute little "quack!" when tapping the pond | 0.5 sec |
| **sfx_playground** | Distant children laughing (very subtle) | Loop |
| **sfx_crowd_cheer** | Stadium crowd roar (for stadium building) | 2.0 sec |

### Sound Effects -- Special Buildings

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_rocket_launch** | Rumble building up + WHOOSH + crackling fire trail | 4.0 sec |
| **sfx_rocket_return** | Descending whistle + soft thud | 2.0 sec |
| **sfx_lighthouse_beam** | Gentle rotating hum + distant foghorn | 3.0 sec (loop) |
| **sfx_ferris_wheel** | Creaky, gentle mechanical rotation | Loop |
| **sfx_castle_trumpet** | Medieval trumpet fanfare | 2.0 sec |
| **sfx_volcano_rumble** | Low rumble + occasional hiss | Loop |

### Sound Effects -- UI

| Sound | Description | Duration |
|-------|-------------|----------|
| **sfx_ui_select** | Light "blip" when selecting a menu option | 0.2 sec |
| **sfx_ui_hover** | Very subtle "tick" when hovering over UI elements | 0.1 sec |
| **sfx_ui_open_menu** | Gentle "whoosh" opening sound | 0.3 sec |
| **sfx_ui_close_menu** | Reverse "whoosh" | 0.3 sec |
| **sfx_ui_tab_switch** | Light "click" when switching building categories | 0.2 sec |

---

## 12. Pixel Art Asset List

All sprites should be isometric pixel art style, consistent with a 64x32 tile grid. Bright, saturated colors. Clean, readable silhouettes.

### Ground Tiles

| Asset Name | Description | Size |
|-----------|-------------|------|
| **tile_grass_light** | Light green isometric grass tile (checkerboard pattern A) | 64x32 |
| **tile_grass_dark** | Dark green isometric grass tile (checkerboard pattern B) | 64x32 |
| **tile_road_straight** | Grey road tile, straight | 64x32 |
| **tile_road_corner** | Grey road tile, 90-degree turn | 64x32 |
| **tile_road_intersection** | Grey road tile, 4-way intersection | 64x32 |
| **tile_road_t_junction** | Grey road tile, T-junction | 64x32 |
| **tile_parking** | Grey parking lot with white lines and tiny cars | 64x32 |
| **tile_water** | Animated blue water tile (4 frames) | 64x32 x4 |
| **tile_sand** | Beach/sandbox tile, light tan | 64x32 |
| **tile_snow_ground** | Snow-covered grass tile (winter overlay) | 64x32 |
| **tile_wet_ground** | Rain-wet grass tile with puddle reflections (rain overlay) | 64x32 |

### Buildings -- All buildings need sprites for EACH visual stage

Naming convention: `bldg_[type]_stage[1-6]`
Each building sprite includes the isometric footprint (1 tile = 64x32 base).
Heights vary per stage. All buildings need LEFT FACE, RIGHT FACE, and TOP FACE drawn.

| Asset Set | Stages | Max Sprite Height | Description |
|-----------|--------|------------------|-------------|
| **bldg_house** | 6 stages | 30px to 180px | Blue house. Stage 1: tiny cottage. Stage 6: tall blue tower with chimney smoke. |
| **bldg_shop** | 5 stages | 25px to 140px | Red/pink shop. Stage 1: single storefront. Stage 5: multi-floor department store with neon sign. |
| **bldg_office** | 6 stages | 50px to 250px | Green glass office. Stage 1: small office. Stage 6: sleek corporate tower with helipad. |
| **bldg_apartment** | 5 stages | 40px to 200px | Yellow apartment. Stage 1: duplex. Stage 5: high-rise with balconies and rooftop garden. |
| **bldg_hotel** | 6 stages | 55px to 270px | Purple hotel. Stage 1: bed & breakfast. Stage 6: luxury skyscraper hotel with rooftop pool. |
| **bldg_tower** | 6 stages | 70px to 330px | Orange tower. Stage 1: watchtower. Stage 6: broadcasting tower with clock and beacon. |
| **bldg_skyscraper** | 6 stages | 90px to 420px | Cyan/silver skyscraper. Stage 1: modern office. Stage 6: massive glass tower disappearing into clouds with a pulsing star on top. |
| **bldg_mega_tower** | 6 stages | 120px to 550px | Gold mega tower. Stage 1: futuristic base. Stage 6: IMMENSE glowing tower with energy rings, holograms, and rainbow shimmer. |

**Per building stage sprite needs:**
- Static sprite (idle)
- Placement animation (4 frames: squash, stretch, settle, idle)
- Upgrade animation (6 frames: current height, stretch upward, overshoot, bounce back, settle, new idle)
- Night variant (windows lit up, warm glow)
- Rain variant (wet sheen overlay)
- Snow variant (snow on roof/ledges)

### Special/Landmark Building Sprites

| Asset Name | Size (base x height) | Description |
|-----------|----------------------|-------------|
| **bldg_castle** | 64x32 base, ~200px tall | Stone castle with 4 turrets, drawbridge, waving flags, torch flame animations (4 frames) |
| **bldg_rocket_pad** | 64x32 base, ~150px tall (rocket adds ~300px during launch) | Launchpad with rocket. Rocket launch animation (12 frames). Smoke/fire particle sprites. |
| **bldg_lighthouse** | 64x32 base, ~180px tall | Striped lighthouse with rotating beam (8 directional frames). Night glow. |
| **bldg_ferris_wheel** | 64x32 base, ~220px tall | Colorful ferris wheel. Rotation animation (16 frames). Night lights (rainbow). |
| **bldg_stadium** | 64x32 base, ~100px tall | Open-top stadium with tiny crowd (3 frames of crowd wave). Floodlights for night. |
| **bldg_space_needle** | 64x32 base, ~350px tall | Futuristic needle tower. Glowing observation deck. UFO animation (8 frames). |
| **bldg_rainbow_bridge** | 128x32 base (2 tiles), ~60px tall | Arched bridge with shimmering rainbow colors (8 color-cycle frames). |
| **bldg_treehouse** | 64x32 base, ~160px tall | Giant tree with wooden treehouse. Rope ladder. Birds circling (6 frames). |
| **bldg_ice_cream_shop** | 64x32 base, ~80px tall | Cute shop with giant ice cream cone on roof. Customer line (4 frames). |
| **bldg_volcano** | 64x32 base, ~140px tall | Cartoon volcano. Smoke puffs (6 frames). Night lava glow. Occasional eruption (8 frames). |

### Decoration Sprites

| Asset Name | Size | Description |
|-----------|------|-------------|
| **deco_park** | 64x32 | Green space with 2-3 pixel trees, a tiny bench, and a walking path |
| **deco_fountain** | 64x32 base, 40px tall | Stone fountain with animated water (4 frames: splash cycle) |
| **deco_playground** | 64x32 | Swing set, slide, sandbox with tiny animated children (4 frames) |
| **deco_garden** | 64x32 | Flower beds with swaying flowers (4 frames). Red, yellow, purple flowers. |
| **deco_pond** | 64x32 | Blue pond with animated duck swimming in circles (8 frames). Ripple animation. |
| **deco_statue** | 64x32 base, 50px tall | Stone statue of a person with arms raised on a pedestal. Subtle sparkle. |
| **deco_helipad** | 64x32 | Flat grey pad with "H" marking. Helicopter animation (8 frames: land, idle, takeoff). |
| **deco_sports_field** | 64x32 | Tiny green field with white lines and animated pixel players (6 frames). |

### Sky and Weather Sprites

| Asset Name | Size | Description |
|-----------|------|-------------|
| **sky_sun** | 32x32 | Bright yellow/orange pixel sun with simple ray animation (4 frames) |
| **sky_moon** | 24x24 | White/pale yellow crescent moon |
| **sky_star** | 3x3 to 5x5 | Twinkling star sprites (3 sizes, 2 frames each: bright/dim) |
| **sky_shooting_star** | 48x8 | Streak of light with sparkle trail (6 frames) |
| **sky_cloud_small** | 48x20 | Small fluffy white cloud |
| **sky_cloud_medium** | 80x30 | Medium white cloud |
| **sky_cloud_large** | 120x40 | Large cloud, also used for overcast weather |
| **sky_cloud_dark** | 80x30 | Dark grey rain cloud |
| **sky_rainbow** | 300x150 | Full rainbow arc, semi-transparent, vibrant colors |
| **weather_raindrop** | 2x8 | Single raindrop sprite, slight diagonal |
| **weather_snowflake_small** | 3x3 | Tiny white snowflake |
| **weather_snowflake_medium** | 5x5 | Medium snowflake with visible crystal shape |
| **weather_snowflake_large** | 7x7 | Large detailed snowflake |
| **weather_lightning** | 40x200 | Zigzag lightning bolt, bright white/yellow (2 frames: flash + afterimage) |
| **weather_fog_layer** | 400x60 | Semi-transparent white/grey fog strip, tileable horizontally |

### Effect/Particle Sprites

| Asset Name | Size | Description |
|-----------|------|-------------|
| **fx_firework_burst** | 64x64 | Firework explosion in multiple colors (6 frames per color, 5 colors: red, blue, gold, green, purple) |
| **fx_firework_trail** | 4x16 | Rising firework trail with sparks |
| **fx_confetti** | 4x4 each | Colorful confetti pieces (8 colors, 2 shapes each: square and ribbon) |
| **fx_sparkle** | 8x8 | Generic sparkle/twinkle (4 frames) |
| **fx_coin** | 12x12 | Gold coin with spin animation (6 frames). Must be readable at small size. |
| **fx_coin_float** | 12x12 | Coin floating upward (used for income animation, 4 frames: float + fade) |
| **fx_smoke_puff** | 16x16 | Grey smoke puff for chimney/volcano (4 frames: expand + fade) |
| **fx_building_pop** | 64x32 | Dust cloud when building is placed (4 frames: burst + settle) |
| **fx_upgrade_glow** | 64x varies | Upward-moving glow effect for upgrades (4 frames) |
| **fx_energy_ring** | 32x32 | Pulsing energy ring for mega tower (6 frames) |
| **fx_stage_up_sparkle** | 48x48 | Big sparkle burst for stage transitions (6 frames) |
| **fx_gift_box** | 24x24 | Wrapped present with bow. Opening animation (4 frames: drop, land, shake, open + coins burst) |
| **fx_crown** | 16x16 | Tiny gold crown for the "Tycoon" achievement |
| **fx_banner_bg** | 400x80 | Achievement/milestone banner background, festive border |

### Vehicle/Moving Object Sprites

| Asset Name | Size | Description |
|-----------|------|-------------|
| **vehicle_car_red** | 16x8 | Tiny red pixel car, side view (2 frames: driving) |
| **vehicle_car_blue** | 16x8 | Tiny blue pixel car |
| **vehicle_car_yellow** | 16x8 | Tiny yellow pixel car (taxi) |
| **vehicle_bus** | 24x10 | Small bus |
| **vehicle_airplane** | 64x20 | Side-view airplane with trailing banner attachment point |
| **vehicle_helicopter** | 32x20 | Helicopter with spinning blade (4 frames) |
| **vehicle_blimp** | 80x30 | Blimp with text area for "RANDY'S CITY" |
| **vehicle_ufo** | 20x12 | Silly cartoon UFO with blinking lights (4 frames) |
| **vehicle_rocket** | 16x40 | Rocket with fire trail (4 frames for fire animation) |
| **vehicle_flying_car** | 12x8 | Futuristic tiny flying car for mega tower orbit (2 frames) |

### UI Sprites

| Asset Name | Size | Description |
|-----------|------|-------------|
| **ui_coin_icon** | 24x24 | Gold coin icon for the HUD coin counter |
| **ui_building_button_bg** | 80x80 | Button background for building selection panel |
| **ui_building_button_bg_selected** | 80x80 | Highlighted/selected building button |
| **ui_building_button_bg_locked** | 80x80 | Greyed-out locked building button with lock icon |
| **ui_upgrade_arrow** | 24x24 | Green upward arrow icon for upgrade indicator |
| **ui_level_badge** | 20x20 | Small badge showing building level number |
| **ui_achievement_frame** | 400x100 | Decorative frame for achievement pop-ups |
| **ui_tooltip_bg** | Variable | 9-slice tooltip background for building info |
| **ui_progress_bar_bg** | 200x16 | Progress bar background (for upgrade progress, etc.) |
| **ui_progress_bar_fill** | 200x16 | Progress bar fill, gradient from green to gold |
| **ui_pause_icon** | 32x32 | Pause button icon |
| **ui_music_on** | 32x32 | Music on icon (note symbol) |
| **ui_music_off** | 32x32 | Music off icon (note with X) |
| **ui_sound_on** | 32x32 | Sound on icon (speaker) |
| **ui_sound_off** | 32x32 | Sound off icon (speaker with X) |

### Character/Creature Sprites

| Asset Name | Size | Description |
|-----------|------|-------------|
| **creature_bird** | 8x6 | Tiny flying bird (4 frames: flap cycle). Used for flocks. |
| **creature_owl** | 10x10 | Small owl sitting on rooftop (2 frames: blink). Night only. |
| **creature_duck** | 8x6 | Duck swimming in pond (4 frames: swim cycle) |
| **creature_snowman** | 12x16 | Tiny snowman for snow achievement. Scarf, carrot nose, coal eyes. |
| **creature_people_tiny** | 4x6 each | Tiny walking people for playground/stadium (4 frames: walk cycle, 4 colors) |

---

## Appendix: Technical Notes

### Grid Expansion
The current 8x8 grid may feel limiting once all building types are available. Consider:
- **Phase 1:** 8x8 grid (current)
- **Phase 2:** 10x10 grid (unlocked at "Big City!" milestone)
- **Phase 3:** 12x12 grid (unlocked at "MEGA CITY!" milestone)

### Performance Considerations
- Weather particles (rain, snow) should use object pooling
- Building sprites should be pre-rendered to off-screen canvases at each stage
- Day/night cycle uses interpolated sky gradients, not per-frame recalculation
- Fog uses semi-transparent layered strips, not per-pixel effects
- Cap active particle count at 200 for rain, 100 for snow

### Save System
- Auto-save to localStorage every 30 seconds
- Save data: grid state, coins, total coins earned, achievements unlocked, current weather seed
- No manual save/load needed (4-year-olds do not manage save files)

### Accessibility
- All important information conveyed through BOTH color AND shape
- Large tap/click targets (minimum 48x48px)
- No text-dependent gameplay (icons and visuals for everything)
- Sound is enhancing but not required
- No time pressure or fail states
- Cannot lose coins or buildings (no demolish by accident -- require holding for 3 seconds to demolish, with visual countdown)
