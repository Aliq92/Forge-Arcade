# ELEMENTERRA Fix #30

The reconstruction lives at `games/particle-lab/`, the existing Forge Arcade URL. The local Git branch `checkpoint/elementerra-fix30` points to baseline commit `9f08fb3`. The implementation stays in the working tree.

## Baseline inspection

Fix #23 supplied a material grid, thermal diffusion, editing tools, twelve challenges, and version 2 saves. Fix #28 retained that foundation under the ELEMENTERRA name and added the textured renderer, presentation settings, and motion effects. On small viewports the starting palette was collapsed. Materials were spread across four groups, and tools such as Heat, Inspect, Fill, and Step competed with Draw and Erase. Challenges relied on edit budgets, timeouts, sequential unlocking, and hints with exact grid coordinates. A diagonal gap between otherwise adjoining stone cells could leak water through a ramp.

## Reconstruction

- Sand, Water, Stone, Wood, Fire, Lava, and Ice have permanently visible buttons with named icons and color swatches. Metal, Oil, Steam, and Smoke remain available in the expandable Sandbox palette. The previous registry contained no glass.
- Draw, Line, Rectangle, Erase, and Brush size sit alongside the playfield. More tools contains Fill, Heat, Cool, Inspect, Step, and Undo. Material descriptions and interaction icons update with selection. The reaction guide and keyboard controls are expandable.
- The engine reads horizontal and vertical contacts from the same pre-reaction grid. Water puts out ordinary flames, water–lava contact creates steam and stone, heat melts ice and ignites wood, and steam gradually cools back into water. Burning wood stays in place as it burns through. Materials transform in their existing cells, with bounded heat diffusion and no new material cells created by those phase changes. Diagonal motion respects sealed corners.
- The renderer retains the Fix #28 grain, surface shading, motion lighting, and bounded reaction effects. Cooler lava darkens, water and ice have clearer color separation, and challenge targets use labeled outlines keyed to the material. The completion panel leaves the final playfield visible.
- Creative Sandbox has six editable starting scenes. Empty Canvas, Water Playground, Volcano, Frozen Lake, Burning Forest, and Sand Mountain all support unrestricted editing. The five-step tutorial uses live simulation and restores the player's original sandbox when finished or skipped.
- Pointer strokes interpolate across the grid, use pointer capture, and cancel on resize. Rendering quality continues to affect presentation only. The simulation runs at a fixed 30 Hz at 1×, independently of the browser's rendering rate.

## Reconstructed challenges

Every challenge starts paused, has a contextual hint and a simulation-backed completion meter, and supports unlimited retries. All twelve can be selected immediately. Fixture protection prevents erasing supplied puzzle materials while allowing players to erase their own additions.

| Tier | Challenge | Demonstrated solution |
| --- | --- | --- |
| Beginner | Sand Mountain | Draw sand above the tray and let it fall in. |
| Beginner | Fill the Pool | Draw water over the open pool. |
| Beginner | Build a Dam | Close the marked right opening with a stone line reaching the floor. |
| Beginner | Melt the Ice | Draw a band of fire directly below the ice. Collect meltwater in the bowl. |
| Intermediate | Firefighter | Draw water across the top of the flames. Leave the surviving wood in place. |
| Intermediate | Lava Cooler | Pour water over the lava and wait for steam and cooled stone. |
| Intermediate | River Builder | Draw a descending stone line from beneath the spring into the pool. |
| Intermediate | Protect the Forest | Close the marked firebreak from canopy to ground with stone. |
| Advanced | Sand and Water | Draw sand above the left tray and water above the right. |
| Advanced | Steam Journey | Use a large Heat brush on the water at the base of the shaft. |
| Advanced | Frozen Reservoir | Apply fire under and around the ice above the spillway. |
| Advanced | Master of Matter | Close the basin wall with stone, then melt the ice with fire so meltwater hits the lava. |

## Compatibility

Version 2 Sandbox storage, JSON import and export, and the presentation settings use their existing formats and keys. The current game can read existing scenes and saved thermal state. The updated reaction rules apply after the player resumes a loaded scene.

Legacy version 2 challenge results appear by name under **Previous challenge achievements** and are preserved in their original storage slot. Version 3 progress saves those legacy achievements alongside the revised course results. The original challenges and rewritten objectives have separate completion records. Particle Lab's pre-v2 experiment data remains in its existing slot. The current material grid cannot import those earlier experiment formats.

## Files changed

- `materials.js` and `renderer.js` update physics, drawing primitives, and presentation.
- `challenges.js` defines the twelve challenges, verification recipes, and six starting scenes.
- `experiment.js` handles the versioned progression change and existing sandbox storage.
- `index.html`, `lab.css`, and `lab.js` update the responsive interface, pointer tools, and tutorial.
- `tests/physics.test.cjs`, `tests/challenges.test.cjs`, `tests/storage.test.cjs`, and `tests/browser.cjs` cover physics, solutions, migration, and browser play.
- `VERIFICATION-FIX30.md` records the implementation and verification.

## Reproducing verification

Run the Node suites and static build from the repository root.

```sh
for test in games/particle-lab/tests/*.test.cjs; do node "$test" || exit; done
node build.mjs
git diff --check
```

The browser suite uses Playwright and serves the checkout over loopback. It defaults to Chromium, which exercises touch gestures at the smaller viewports. Set `ELEMENTERRA_CHROMIUM` to an installed Chromium executable if needed. Set `ELEMENTERRA_BROWSER=webkit` or `ELEMENTERRA_BROWSER=firefox` to run the mouse and responsive checks on those engines. Set `ELEMENTERRA_QA_DIR` to keep reports from multiple runs.

```sh
node games/particle-lab/tests/browser.cjs
```

## Performance

Measured browser frame callbacks and simulation tick time in headless Chromium at 1440 × 1000 and 1× speed. Each revision used the same pointer edits. Each row averages two three-second samples after warming up. Tick time includes simulation-side render bookkeeping. The empty grid uses less CPU time per tick. The dense hot scene uses more CPU time per tick with the new contact rules and maintained a 60 FPS callback cadence in this environment.

| Starting scene | Occupied cells | Fix #28 FPS | Fix #30 FPS | Fix #28 mean ms/tick | Fix #30 mean ms/tick |
| --- | ---: | ---: | ---: | ---: | ---: |
| Empty | 0 | 60.0 | 60.0 | 0.228 | 0.152 |
| Flowing water and stone | 2,518 | 60.0 | 60.0 | 0.528 | 0.547 |
| Water and lava stress test | 3,612 | 60.0 | 60.0 | 0.695 | 0.878 |

Headless Linux WebKit averaged 60.0 frame callbacks per second and 1.475 ms per simulation tick over two standalone three-second runs of the same 3,612-cell stress scene. These measurements were taken with the other browser suite idle.

## Verification results and limits

- The production build and all 21 Node tests passed. The suites cover material motion, sealed corners, heat transfer, phase changes, combustion, determinism, challenge retries, and save compatibility.
- Chromium completed all twelve challenges through the visible controls using real pointer gestures, checked hint text and completion meters, retried each challenge, and confirmed the twelve new wins after reload.
- Browser checks covered 320 × 568, 360 × 640, 393 × 852, 412 × 915, 667 × 375, 768 × 1024, and 1920 × 1080. They exercised mouse and touch drawing, fast strokes, erasing, line and rectangle construction, rotation, viewport height changes, and horizontal overflow checks.
- Chromium verified all five tutorial steps, returning to the original sandbox after completion or exit, loading version 2 Sandbox data, settings, preserved challenge achievements, and navigation from the Arcade to ELEMENTERRA.
- A follow-up run passed the same seven viewport sizes and twelve challenges in headless Linux WebKit, using mouse input. The Chromium rerun also passed, including touch gestures. Both runs reported zero uncaught page errors. The test harness now waits for asynchronous import validation before checking the result.
- Browser address bar expansion and collapse were represented by viewport height changes. Native browser chrome, iOS Safari, and physical mobile performance remain unverified. Firefox failed during startup in the managed environment before opening the game.
- Local screenshots and JSON evidence are under `test-results/elementerra/` at the repository root. They include matching desktop before and after captures, all seven sandbox viewports, challenge and tutorial screenshots, and the performance and browser results.
