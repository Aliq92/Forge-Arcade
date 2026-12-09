import { PRIMARY, MOON, STEP, circularSpeed, launchState, integrate, impulse, elements, segmentDistance } from './orbit-physics.mjs';

export const CHAPTERS = [
  { name: 'Orbital Fundamentals', difficulty: 'Beginner' },
  { name: 'Precision Navigation', difficulty: 'Intermediate' },
  { name: 'Orbital Mastery', difficulty: 'Advanced' },
];

const orbit = (perigee, apogee, tolerance, hold, burns = 0) =>
  ({ kind: 'orbit', perigee, apogee, tolerance, hold, burns });
const gate = (x, y, radius) => ({ kind: 'gate', x, y, radius });
const flyby = (radius, delta) => ({ kind: 'flyby', radius, delta });
const maneuver = (altitude, speed, budget, count, delta = 0.5, startAngle = 0) =>
  ({ altitude, speed, angle: 0, budget, count, delta, startAngle });
const DEBRIS = [
  { orbit: 1490, phase: 0.12, rate: 0.0025, radius: 84 },
  { orbit: 1760, phase: 1.15, rate: 0.0031, radius: 78 },
  { orbit: 1580, phase: 2.68, rate: 0.0018, radius: 92 },
];

export const MISSIONS = [
  { id: 'stable-orbit', name: 'Stable Orbit', altitude: 300, speed: 8.3,
    objective: 'Hold a near-circular orbit for 340 simulated seconds.',
    hint: 'A level launch at roughly 8.8 km/s balances the pull of Forge.',
    goals: [orbit(300, 300, 130, 340)] },
  { id: 'perfect-apogee', name: 'Perfect Apogee', altitude: 250, speed: 9.1,
    objective: 'Coast to an actual apogee of 800 ± 65 km.',
    hint: 'Launch level and a little faster than circular speed. Watch the amber marker move as you tune speed.',
    goals: [{ kind: 'apsis', point: 'apogee', target: 800, tolerance: 65 }] },
  { id: 'perfect-perigee', name: 'Perfect Perigee', altitude: 720, speed: 7.4,
    objective: 'Coast to an actual perigee of 230 ± 55 km.',
    hint: 'A level launch below circular speed makes this starting point your high point.',
    goals: [{ kind: 'apsis', point: 'perigee', target: 230, tolerance: 55 }] },
  { id: 'circularization', name: 'Circularization', ...maneuver(650, 7.92, 0.75, 1),
    objective: 'Use one retrograde burn to circularize at 650 km.',
    hint: 'Pause to plan. Try a burn of about −0.14 km/s at the starting perigee.',
    goals: [orbit(650, 650, 80, 100, 1)] },
  { id: 'escape-velocity', name: 'Escape Velocity', altitude: 280, speed: 11.8,
    objective: 'Cross 3,200 km altitude outbound with positive orbital energy.',
    hint: 'Try a level launch at 13 km/s. An open cyan path is a good sign.',
    goals: [{ kind: 'escape', altitude: 3200 }] },
  { id: 'target-orbit', name: 'Target Orbit', altitude: 520, speed: 8.25,
    objective: 'Match the violet path with a 290 km perigee and 840 km apogee, each within 60 km.',
    hint: 'Try 8.3 km/s and tilt about 10° outwards. Aim to align both apsis markers with the violet trail.',
    orientation: -1.48,
    goals: [{ ...orbit(290, 840, 60, 175), orientation: -1.48, alignment: 0.3 }] },
  { id: 'orbital-transfer', name: 'Orbital Transfer', ...maneuver(250, circularSpeed(1250), 1.65, 2, 0.75),
    objective: 'Raise both apsides from 250 to 750 ± 95 km in two burns.',
    hint: 'Boost about +0.72 km/s here. At apogee, pause and boost another +0.66 km/s.',
    goals: [orbit(250, 750, 95, 30, 1), orbit(750, 750, 95, 80, 2)] },
  { id: 'return-journey', name: 'Return Journey', ...maneuver(900, circularSpeed(1900), 1.6, 2, -0.7),
    objective: 'Lower both apsides to 330 ± 85 km in two burns.',
    hint: 'Brake about −0.67 km/s here. At perigee, brake about −0.73 km/s to circularize.',
    goals: [orbit(330, 900, 85, 30, 1), orbit(330, 330, 85, 80, 2)] },
  { id: 'gravity-assist', name: 'Gravity Assist', altitude: 340, speed: 9.3, angle: 0, moon: true,
    objective: 'Pass the moon within 480 km, gain at least 0.85 km/s of lunar deflection, then reach the outbound gate.',
    hint: 'Tune your launch so the predicted path skims the moon before crossing the gate.',
    goals: [flyby(480, 0.85), gate(-3044, 318, 205)] },
  { id: 'cosmic-checkpoints', name: 'Cosmic Checkpoints', altitude: 370, speed: 8.7,
    objective: 'Cross three survey rings in order.',
    hint: 'Adjust your speed to thread all three numbered rings in a single coast.',
    goals: [gate(435, 1298, 110), gate(-1040, 889, 110), gate(-1309, -395, 120)] },
  { id: 'asteroid-passage', name: 'Asteroid Passage', altitude: 300, speed: 9.15, angle: 5, debris: DEBRIS,
    objective: 'Cross three survey rings while avoiding the moving belt.',
    hint: 'Asteroids always start at the same positions. Tune the cyan path until the impact warning clears.',
    goals: [gate(343, 1614, 105), gate(-884, 1575, 110), gate(-1710, 343, 125)] },
  { id: 'fuel-efficiency', name: 'Fuel Efficiency', ...maneuver(450, circularSpeed(1450), 0.45, 1, 0.3),
    objective: 'Raise apogee to 740 ± 60 km while keeping perigee at 450 ± 60 km, with only 0.45 km/s of Δv.',
    hint: 'Try one carefully measured boost of about +0.37 km/s before coasting.',
    goals: [orbit(450, 740, 60, 155, 1)] },
  { id: 'satellite-deployment', name: 'Satellite Deployment', ...maneuver(600, 7.55, 0.7, 1, 0.35),
    objective: 'Circularize at 600 ± 70 km, release a satellite, and verify 200 seconds of stable payload orbit.',
    hint: 'A small boost of about +0.36 km/s now should put both apsides in the payload window.',
    goals: [orbit(600, 600, 70, 45, 1), { kind: 'deploy' }, orbit(600, 600, 85, 200, 1)] },
  { id: 'binary-gravity', name: 'Binary Gravity', altitude: 410, speed: 9.5, moon: true,
    objective: 'Cross two handoff gates in the overlapping gravity fields, then return through the inner gate.',
    hint: 'The violet circles show the relay sector. Thread the numbered gates without hitting either body.',
    goals: [gate(-2152, 1737, 150), { ...gate(-2735, 1134, 165), lunarShare: 0.52 }, gate(-1060, -1695, 180)] },
  { id: 'apogee-master', name: 'APOGEE MASTER', ...maneuver(330, circularSpeed(1330), 1.05, 1, 0.5), moon: true,
    objective: 'Shape the departure orbit with one burn, skim the moon, then cross the final two gates.',
    hint: 'Plan the first burn while paused. The departure target is a Forge-relative estimate, which the moon will change.',
    goals: [orbit(330, 1080, 65, 1, 1), flyby(520, 0.7), gate(-2814, 317, 150), gate(-3005, 208, 120)] },
].map((mission, index) => ({ angle: 0, timeLimit: 1800, chapter: Math.floor(index / 5), ...mission }));

export const SANDBOX = { name: 'Orbital Sandbox', altitude: 350, speed: 8.6, angle: 0, delta: 0.5 };

export function worldFor(mission, settings) {
  const sandbox = mission === SANDBOX;
  return { bodies: [{ ...PRIMARY, mu: PRIMARY.mu * (sandbox ? settings.gravity ?? 1 : 1) },
    ...((sandbox ? settings.moon : mission.moon) ? [MOON] : [])],
    debris: (sandbox ? settings.debris : mission.debris) ? DEBRIS : [] };
}

export function createRun(mission, settings, world) {
  const craft = launchState(settings.altitude, settings.speed, settings.angle, mission.startAngle);
  return { craft, time: 0, stage: 0, held: 0, spent: 0, burns: 0, status: 'flight', world,
    radial: elements(craft, world.bodies[0].mu).radial, observed: {}, moonClosest: null,
    moonImpulse: { x: 0, y: 0 }, checkpointDistance: null, payload: false, carrier: null };
}

export function burn(run, mission, delta) {
  if (run.status !== 'flight' || run.payload || !Number.isFinite(delta) || Math.abs(delta) < 0.01 ||
      (mission !== SANDBOX && (run.burns >= (mission.count || 0) || run.spent + Math.abs(delta) > mission.budget + 1e-8))) return false;
  const craft = impulse(run.craft, delta);
  if (!craft) return false;
  run.craft = craft;
  run.burns++;
  run.spent += Math.abs(delta);
  return true;
}

export function deploy(run, mission) {
  if (run.status !== 'flight' || mission.goals?.[run.stage]?.kind !== 'deploy') return false;
  run.carrier = run.craft;
  run.craft = impulse(run.craft, 0.025);
  run.payload = true;
  run.held = 0;
  run.stage++;
  return true;
}

export function lunarShare(craft, world) {
  const [primary, moon] = world.bodies;
  if (!moon) return 0;
  const main = primary.mu / Math.max(primary.radius, Math.hypot(craft.x, craft.y)) ** 2;
  const secondary = moon.mu / Math.max(moon.radius, Math.hypot(craft.x - moon.x, craft.y - moon.y)) ** 2;
  return secondary / (secondary + main);
}

function track(run, goal, before, stats) {
  switch (goal.kind) {
    case 'orbit': {
      const aligned = goal.orientation === undefined || (stats.periPoint &&
        (stats.periPoint.x * Math.cos(goal.orientation) + stats.periPoint.y * Math.sin(goal.orientation)) /
        Math.hypot(stats.periPoint.x, stats.periPoint.y) >= Math.cos(goal.alignment));
      const match = stats.perigee > 0 && stats.apogee !== null && aligned && run.burns >= goal.burns &&
        Math.abs(stats.perigee - goal.perigee) <= goal.tolerance && Math.abs(stats.apogee - goal.apogee) <= goal.tolerance;
      run.held = match ? run.held + STEP : 0;
      return run.held >= goal.hold;
    }
    case 'apsis':
      return run.observed[goal.point] !== undefined && Math.abs(run.observed[goal.point] - goal.target) <= goal.tolerance;
    case 'escape':
      return stats.altitude >= goal.altitude && stats.radial > 0 && stats.energy > 0;
    case 'gate':
      run.checkpointDistance = segmentDistance(before, run.craft, goal);
      return run.checkpointDistance <= goal.radius && (!goal.lunarShare || lunarShare(run.craft, run.world) >= goal.lunarShare);
    case 'flyby':
      return run.moonClosest !== null && run.moonClosest <= goal.radius &&
        Math.hypot(run.moonImpulse.x, run.moonImpulse.y) >= goal.delta &&
        Math.hypot(run.craft.x - MOON.x, run.craft.y - MOON.y) > goal.radius;
    default:
      return false;
  }
}

export function tick(run, mission) {
  if (run.status !== 'flight') return;
  const before = run.craft;
  const next = integrate(before, run.time, run.world);
  if (run.carrier) {
    const carrier = integrate(run.carrier, run.time, run.world);
    run.carrier = carrier.failure || carrier.outside ? null : carrier.craft;
  }
  run.time += STEP;
  run.craft = next.craft;
  if (next.failure || next.outside) {
    run.status = next.outside && mission === SANDBOX ? 'ended' : 'failed';
    run.reason = next.failure || 'Craft left flight range';
    return;
  }
  const stats = elements(run.craft, run.world.bodies[0].mu);
  if (run.time > 3 && run.radial > 0 && stats.radial <= 0) run.observed.apogee = stats.altitude;
  if (run.time > 3 && run.radial < 0 && stats.radial >= 0) run.observed.perigee = stats.altitude;
  run.radial = stats.radial;
  const goal = mission.goals?.[run.stage];
  if (!goal) return;
  if (goal.kind === 'flyby' && next.moonDelta) {
    const distance = segmentDistance(before, run.craft, MOON);
    run.moonClosest = Math.min(run.moonClosest ?? distance, distance);
    if (distance <= goal.radius) {
      run.moonImpulse.x += next.moonDelta.x;
      run.moonImpulse.y += next.moonDelta.y;
    }
  }
  if (track(run, goal, before, stats)) {
    run.stage++;
    if (run.stage === mission.goals.length) {
      run.status = 'complete';
    } else {
      run.held = 0;
      run.checkpointDistance = null;
    }
  }
  if (run.status === 'flight' && run.time >= mission.timeLimit) {
    run.status = 'failed';
    run.reason = 'Flight time limit reached';
  }
}
