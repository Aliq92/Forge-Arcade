# APOGEE Fix #31

Open **Orbital Navigation** from the garage. The new mode contains three chapters, 15 missions, and a free-flight sandbox. Clear any three missions in a chapter to open the next one. Completed missions stay replayable.

## Control diagnosis and repair

The baseline was Forge Arcade commit `8a203c85140df8a0a04dd0efe413fa18838bdefa`. Its APOGEE HTML, CSS, and eleven scripts contained zero range inputs. The existing 12 Flight Trials use an altitude-based stage-timing and lateral-steering model. The checkout therefore had no slider thumb, numeric value, parameter binding, or orbital forecast to debug. A local Chromium check at 320 × 568 confirmed working garage touch scrolling and career launch. Inspection also found that the global flight pointer handler intercepted events from any non-button target during flight.

APOGEE now scopes career flight gestures to its flight canvas and tracks the pointer through release and cancellation. Normal menu scrolling and browser zoom are available. The orbital console uses native range inputs with paired numeric fields and a single settings value per control. Valid input updates the settings continuously. Committed entries snap to step and clamp to bounds. The tracks have visible fill and focus outlines, and each range has a 44 px touch target. Setup controls lock after launch. Mission retry restores the mission defaults, while sandbox reset keeps the player's setup. Returning through the navigation menu retains draft settings during the page session.

| Control | Scope | Range and step |
| --- | --- | --- |
| Launch speed | Adjustable launches and sandbox | 0–18 km/s, step 0.01 |
| Launch angle | Adjustable launches and sandbox | −90° to +90°, step 1° |
| Launch altitude | Sandbox setup | 120–1,800 km, step 10 |
| Forge gravity multiplier | Sandbox setup | 0.50×–2.00×, step 0.05 |
| Prograde burn | Maneuver missions and in-flight sandbox | −2.00 to +2.00 km/s, step 0.01, subject to the mission's Δv allowance |
| Simulation rate | All orbital flights | 15–180 simulation seconds per real second, step 15 |

## Physics and feedback

Orbital Navigation adds a planar, fixed-step velocity Verlet model, using km, km/s and one simulated second per integration step. Live flight and forecasts share the integrator, gravitational field, and swept collision checks, including collisions with moving asteroids. A bounded accumulator keeps simulation time separate from rendering. The Rocket Flight career and Flight Trials retain their existing model.

The plot shows a cyan coast forecast, violet targets and numbered checkpoints, amber apogee and blue perigee markers, velocity direction, lunar gravity share, and timed collision warnings. The forecast caches up to 1,800 seconds of coast and updates for changes to launch conditions, gravity, hazards, burns or satellite release. Plans repaint on demand. During coast the forecast trims passed points and refreshes as the remaining path runs short.

Each mission shows its starting conditions, controls, objective checks and optional hint. Time, altitude, apsides, checkpoint distance, lunar deflection, payload state and fuel usage come from the run. A first clear grants one persistent patch and may unlock the next chapter. Best results use simulated time with maneuver Δv as the tiebreaker. Orbital records use a versioned local save key alongside the existing career and flight-trial saves. Sandbox flights award no patches.

The completion dialog shows elapsed simulated time, maneuver Δv, final altitude, verified objectives, and reward. Next Challenge and Retry are available from the report. Confetti runs once per successful flight, lasts 1.65 seconds, and scales up to 2.3 seconds for a chapter unlock or APOGEE MASTER. It uses a capped particle count, ignores pointer input, clears on navigation or retry, and respects reduced-motion preferences.

## Verified solutions

Use the mission's starting altitude. Angles are degrees from prograde, positive outward. Speed and burns are in km/s. `T+` refers to simulated seconds on the plot. Maneuver missions launch paused. Apply a departure burn before pressing Resume. For the timed second burns, slow the simulation rate or pause near the displayed time, then resume after the burn.

| Chapter | Mission | Verified flight inputs | Observed result |
| --- | --- | --- | --- |
| I | Stable Orbit | Launch 8.77 at 0° | Held near 300 km for 340 s |
| I | Perfect Apogee | Launch 9.70 at 0° | Observed apogee 784 km at T+588 |
| I | Perfect Perigee | Launch 6.96 at 0° | Observed perigee 228 km at T+563 |
| I | Circularization | Burn −0.14 at T+0 | PE 646 km and AP 650 km at T+100 |
| I | Escape Velocity | Launch 13.00 at 0° | Crossed 3,200 km outbound with positive energy at T+489 |
| II | Target Orbit | Launch 8.30 at +10° | PE 308 km and AP 882 km, with alignment verified for 175 s |
| II | Orbital Transfer | Burn +0.72 at T+0 and +0.66 near T+577 | Raised both apsides to about 750 km by T+657 using 1.38 km/s Δv |
| II | Return Journey | Burn −0.67 at T+0 and −0.73 near T+645 | Lowered both apsides to about 331 km by T+725 using 1.40 km/s Δv |
| II | Gravity Assist | Launch 9.80 at −8° | Passed 319 km from the moon, accumulated 3.48 km/s of lunar deflection, and crossed the outbound gate at T+609 |
| II | Cosmic Checkpoints | Launch 8.54 at 0° | Cleared three rings in order by T+536 |
| III | Asteroid Passage | Launch 9.40 at +7° | Cleared three rings through the moving belt by T+633 |
| III | Fuel Efficiency | Burn +0.37 at T+0 | Held PE 450 km and AP 741 km by T+155, using 0.37 of the 0.45 km/s allowance |
| III | Satellite Deployment | Burn +0.36 at T+0, deploy once the payload button becomes available after T+45 | Verified 200 s of payload orbit after separation, finishing at T+248 in Chromium |
| III | Binary Gravity | Launch 9.90 at 0° | Crossed both handoff gates with the required lunar influence and returned via the inner gate at T+1290 |
| III | APOGEE MASTER | Burn +0.91 at T+0 | Met the departure orbit, passed 318 km from the moon, and cleared both exit gates by T+722 |

## Verification

- The orbital model tests cover every solution, failure and retry, 20,000 seconds of circular-orbit stability, and agreement between forecast and real integration with extreme inputs, secondary gravity and moving hazards.
- Chromium 156 completed all 15 missions via the game UI with deterministic frame scheduling. Each mission was failed and retried first. Checks covered objectives, launch and burn input, progression unlocks, replay, save reload, existing career and trial records, reduced motion, and confetti cleanup. A separate suite exercised the live browser clock.
- The existing browser suite passed all 12 Flight Trials and optional objectives on desktop, mobile emulation and wide desktop. It also exercised career launch and staging, audio, deep-space steering, impacts, pause and retry.
- Viewport and live input checks passed at 320 × 568, 360 × 640, 393 × 852, 412 × 915, 667 × 375, 768 × 1024 and 1920 × 1080. Tests exercised native touch drags and cancellation, panel swipes, mouse dragging, keyboard bounds, precision entry, launch lockout, sandbox reset and resizing between orientations. Representative screenshots were reviewed.
- `node build.mjs` generated the static production build. `git diff --check` passed. Browser tests completed without uncaught page errors.

### Live rendering sample

The final headless Chromium run measured 180 real-time frame intervals per viewport while the sandbox was coasting with guides, lunar gravity and moving asteroids enabled.

| Viewport | Average FPS | Median frame | 95th-percentile frame |
| --- | ---: | ---: | ---: |
| 393 × 852 at device scale 2 | 59.3 | 16.7 ms | 16.8 ms |
| 1920 × 1080 at device scale 1 | 59.3 | 16.7 ms | 16.7 ms |

## Files

| File | Change |
| --- | --- |
| `index.html`, `styles.css`, `orbit.css` | Garage entry point, mission board, plot, controls, completion report and responsive touch layout |
| `js/08-runtime.js`, `js/11-trials.js` | Scoped existing career input and guarded keyboard shortcuts while orbital controls are in use |
| `js/orbit-physics.mjs` | Shared fixed-step orbital integrator, collision sweep, apsides and forecast |
| `js/orbit-missions.mjs` | Fifteen missions, sandbox world, progress checks, burns and payload separation |
| `js/orbit-render.mjs` | Orbital chart, celestial bodies, hazards and visual guides |
| `js/orbit-ui.mjs` | Controls, mission selection, simulation loop, local records and celebration |
| `tests/orbit.test.mjs`, `tests/orbit_browser.py` | Repeatable model, UI, responsive and performance checks |
| `../../tests/apogee-integration.test.mjs` | Verifies the static APOGEE entry points without depending on the number of legacy scripts |
| `FIX-31.md` | Diagnosis, solutions and QA results |

The model is two-dimensional. The Relay Moon holds a fixed position while asteroids follow prescribed paths. Forge-relative apsides are instantaneous estimates in the moon's gravity field. The plot forecasts a bounded coast before any future manual maneuvers. Browser results come from headless Chromium with touch emulation. Physical Android and iOS hardware and other browser engines remain unverified.

All working changes are local and scoped to APOGEE and its integration test. No unrelated Forge Arcade game files changed. No push, merge, publication or deployment was performed.
