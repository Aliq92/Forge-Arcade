# FROSTLINE

Build a settlement in a frozen valley, make the heating network reliable, and help its inhabitants survive the winter. FROSTLINE runs as a native Forge Arcade game at `games/frostline/index.html`.

## Play locally

From the Arcade root, start a static HTTP server.

```sh
python3 -m http.server 3000
```

Open `http://localhost:3000/` and choose FROSTLINE, or use `http://localhost:3000/games/frostline/`. The settlement opens paused. Select trees, rocks, deposits or buildings to inspect them. Drag to pan. Scroll or pinch to zoom. On a keyboard, move the camera with W A S D, use the arrow keys to move the tile cursor and press Enter to select it. Space pauses or resumes.

Select **Build**, choose a structure, select a clear grid footprint and confirm it. **People** controls construction and maintenance crews. **Thermal** displays measured heat and temperatures. **Settlements** opens Campaign, Endless Winter, three independent Sandbox slots and the nine-step Field Training tutorial.

## Simulation

- `data.mjs`, `campaign.mjs` and `world.mjs` define resources, 20 structures, 15 technologies, 15 scenarios, tutorials, expeditions and the reproducible 26 × 24 terrain.
- `simulation.mjs` advances in 1/160-day steps independent of rendering. One in-game day takes 52 real seconds at 1× speed. Available workers constrain all concurrent assignments. Staff, condition, weather and temperatures determine production. Housing, food, rest, health and treatment govern population welfare.
- `thermal.mjs` caches the adjacency graph and shortest routes until construction, demolition or broken links change topology. Sources have a finite fuel budget and rated heat output. Network delivery counts against every edge along the path, delivers less heat after transit losses and can use a second route around a saturated edge. Campfires have local delivery instead of a pipe connection. The model applies heat loss and supplied heat over time, with housing preferred during shortages.
- `renderer.mjs` draws a cached isometric snowfield, depth-sorted local props, buildings, weather, heat lines and placement previews. It culls terrain decorations outside the viewport and caps snow particles at 140. The DOM owns the HUD, inspectors, settings and inputs in `index.html`, `style.css` and `main.mjs`.
- `audio.mjs` synthesizes wind, fire, machinery, construction sounds and music through Web Audio. `storage.mjs` validates versioned local saves and persists Campaign, Endless Winter, Sandbox slots, Field Training and the profile separately. Time advances during active gameplay. Restart and replacement prompts protect established settlements.
- The Arcade adds a registry script, a cover-art entry and original SVG and WebP covers. Existing game runtimes are untouched.

## Verified campaign solutions

Offsets are relative to the campfire's starting tile. An offset of `(+1, 0)` is one tile down-right on the default map, and `(0, +1)` is one tile down-left. The regression suite executes every route below using the simulation's placement, assignment, research, repair and expedition APIs. It also checks starting resources and unlocks, live objective progress, completion, restart and persistent progression in each scenario.

| Scenario | Demonstrated approach |
| --- | --- |
| 01 First Flame | Assign two workers to the pine stand at `(-3, 0)`. Leave the fire lit until dawn. |
| 02 A Place to Sleep | Assign a builder and construct a shelter at `(0, 1)`. |
| 03 Winter Supplies | Build a Woodcutter’s Lodge at `(-2, 0)` and a Hunting Lodge at `(-2, 1)`. Assign two workers to each. |
| 04 Keeping Warm | Build a generator at `(2, 0)`. Connect the south shelter through `(1, 0)` and `(1, 1)`, and the western shelter through `(1, -1)`, `(0, -1)` and `(-1, -1)`. |
| 05 The First Blizzard | Assign three gatherers at `(-3, 0)` and keep the existing heaters fueled through the storm. |
| 06 Black Gold | Assign three miners and a researcher. Start Efficient Campfires. |
| 07 A Connected Village | Close the network gap with a junction at `(1, 0)`. |
| 08 Frozen Harvest | Connect the greenhouse through `(2, 1)` and assign three growers. |
| 09 Rescue Mission | Build a third shelter at `(-1, 1)`, then dispatch the survivor-camp expedition. |
| 10 Beyond the Forest | Free one woodcutter, build a Salvage Yard at `(3, 1)`, assign two salvage workers and two miners. Explore the mining station, then the hidden coal seam. |
| 11 Broken Network | Repair the damaged pipe at `(1, 0)`. |
| 12 Fuel Crisis | Assign three miners and set the generator to coal. |
| 13 The Great Whiteout | Place pipes at `(0, 2)` and `(-1, 2)` to heat the cabin. Assign a third hunter. |
| 14 A City in the Snow | Place relays at `(1, 0)` and `(-1, -1)`. Assign three growers and three hunters. |
| 15 The Last Winter | Close the network gap with a relay at `(0, 2)`. Assign three workers each to the greenhouse, Hunting Lodge and mine. |

## Verification commands

```sh
node --no-experimental-webstorage --test tests/*.test.mjs
node build.mjs
CHROMIUM_PATH=/usr/bin/chromium node tests/frostline.browser.cjs
```

The browser suite uses the repository's Playwright testing convention, with no browser dependency at runtime. Serve the Arcade first. `ARCADE_TEST_URL` selects an alternate server and `ARCADE_ARTIFACTS` controls where screenshots and timings are written.

The simulation models an aggregate workforce and abstract heat units. Terrain and weather are seeded. Production sites remain available throughout a run. Physical-device touch, GPU performance and speakers are outside the headless browser measurements. Saves are scoped to the browser and origin.

## Delivery verification

The local static build and all 240 Arcade Node tests passed, including 21 FROSTLINE checks. Chromium 156 reported zero runtime errors at 320 × 568, 360 × 640, 393 × 852, 412 × 915, 667 × 375, 768 × 1024 and 1920 × 1080. Browser interaction checks covered the Arcade launch and return, mouse and keyboard selection, native emulated touch, pinch and drag, orientation changes, placement, inspector scrolling, campaign progress, speeds, all three modes and independent saves.

Headless Chromium frame samples measured 56.3 FPS for Endless Winter at 1440 × 900, 50.6 FPS for the late campaign whiteout at 1440 × 900, and 60.0 FPS for the whiteout after resizing to 393 × 852. The 95th-percentile frame intervals were 33.4 ms, 33.4 ms and 16.8 ms respectively. The desktop whiteout sample moved from 2.60 MB to 2.92 MB of JavaScript heap after forced collection across a 300-frame window. A separate 100-structure, 44-edge simulation advanced 50 in-game days in 2.8 seconds on this environment and kept all temperatures finite. A 28-second Chromium run at 4× repeatedly opened the thermal overlay in a 100-structure settlement. It saved 100 structures with no invalid temperatures or runtime errors. Post-collection heap samples stayed between 3.48 MB and 3.67 MB.

### Files

- Added `games/frostline/` with the game document, stylesheet, runtime modules and this guide.
- Added `frostline-register.js`, `assets/thumbnails/frostline.svg` and `assets/thumbnails/pixel/frostline.webp`.
- Updated root `index.html`, `card-thumbnails.js` and `artwork/card-prompts.json` for the native launch card.
- Added `tests/frostline.test.mjs` and `tests/frostline.browser.cjs`. Updated the registry counts in the gallery, thumbnail and Domino Disaster integration tests to include the new entry. Existing game files are unchanged.
