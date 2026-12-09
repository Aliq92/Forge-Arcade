// Distances are km, velocities km/s, and time is simulation seconds.
export const PRIMARY = { name: 'Forge', x: 0, y: 0, radius: 1000, mu: 100000 };
export const MOON = { name: 'Relay Moon', x: -2350, y: 950, radius: 145, mu: 5500 };
export const STEP = 1;
export const FORECAST = 1800;
export const LIMIT = 5200;
export const circularSpeed = (radius, mu = PRIMARY.mu) => Math.sqrt(mu / radius);

export function launchState(altitude, speed, angle, startAngle = 0) {
  const radius = PRIMARY.radius + altitude;
  const heading = startAngle + Math.PI / 2 - angle * Math.PI / 180;
  return { x: radius * Math.cos(startAngle), y: radius * Math.sin(startAngle),
    vx: speed * Math.cos(heading), vy: speed * Math.sin(heading) };
}

export function elements({ x, y, vx, vy }, mu = PRIMARY.mu) {
  const radius = Math.max(1, Math.hypot(x, y));
  const speedSquared = vx * vx + vy * vy;
  const dot = x * vx + y * vy;
  const energy = speedSquared / 2 - mu / radius;
  const ex = ((speedSquared - mu / radius) * x - dot * vx) / mu;
  const ey = ((speedSquared - mu / radius) * y - dot * vy) / mu;
  const eccentricity = Math.hypot(ex, ey);
  const momentum = x * vy - y * vx;
  const periRadius = momentum * momentum / (mu * (1 + eccentricity));
  const apoRadius = energy < -1e-8 ? -mu / (2 * energy) * (1 + eccentricity) : null;
  return { altitude: radius - PRIMARY.radius, radial: dot / radius, energy, eccentricity,
    perigee: periRadius - PRIMARY.radius, apogee: apoRadius === null ? null : apoRadius - PRIMARY.radius,
    periPoint: eccentricity > 0.003 ? { x: ex / eccentricity * periRadius, y: ey / eccentricity * periRadius } : null,
    apoPoint: apoRadius !== null && eccentricity > 0.003 ? { x: -ex / eccentricity * apoRadius, y: -ey / eccentricity * apoRadius } : null };
}

function acceleration(body, x, y) {
  const dx = body.x - x;
  const dy = body.y - y;
  const radius = Math.max(body.radius, Math.hypot(dx, dy));
  const scale = body.mu / (radius * radius * radius);
  return { x: dx * scale, y: dy * scale };
}

function gravity(bodies, x, y) {
  let ax = 0;
  let ay = 0;
  for (const body of bodies) {
    const a = acceleration(body, x, y);
    ax += a.x;
    ay += a.y;
  }
  return { x: ax, y: ay };
}

export function debrisPosition(debris, time) {
  const phase = debris.phase + debris.rate * time;
  return { x: debris.orbit * Math.cos(phase), y: debris.orbit * Math.sin(phase) };
}

// Sweep in the frame of each collider so a fast intersection cannot skip a tick.
export function segmentDistance(a, b, center = { x: 0, y: 0 }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((center.x - a.x) * dx + (center.y - a.y) * dy) / lengthSquared)) : 0;
  return Math.hypot(a.x + dx * t - center.x, a.y + dy * t - center.y);
}

export function integrate(from, time, world) {
  const a = gravity(world.bodies, from.x, from.y);
  const x = from.x + (from.vx + a.x * STEP / 2) * STEP;
  const y = from.y + (from.vy + a.y * STEP / 2) * STEP;
  const b = gravity(world.bodies, x, y);
  const craft = { x, y, vx: from.vx + (a.x + b.x) * STEP / 2, vy: from.vy + (a.y + b.y) * STEP / 2 };
  if (!Object.values(craft).every(Number.isFinite)) return { craft: from, failure: 'Invalid flight state' };
  for (const body of world.bodies) {
    if (segmentDistance(from, craft, body) <= body.radius) return { craft, failure: 'Impact with ' + body.name };
  }
  for (const debris of world.debris) {
    const start = debrisPosition(debris, time);
    const end = debrisPosition(debris, time + STEP);
    if (segmentDistance({ x: from.x - start.x, y: from.y - start.y },
      { x: x - end.x, y: y - end.y }) <= debris.radius) return { craft, failure: 'Asteroid impact' };
  }
  const moon = world.bodies[1];
  const moonA = moon ? acceleration(moon, from.x, from.y) : null;
  const moonB = moon ? acceleration(moon, x, y) : null;
  return { craft, outside: Math.hypot(x, y) > LIMIT,
    moonDelta: moon ? { x: (moonA.x + moonB.x) * STEP / 2, y: (moonA.y + moonB.y) * STEP / 2 } : null };
}

export function impulse(craft, delta) {
  const speed = Math.hypot(craft.vx, craft.vy);
  if (speed < 0.01) return null;
  return { ...craft, vx: craft.vx * (1 + delta / speed), vy: craft.vy * (1 + delta / speed) };
}

export function predict(initial, world, startTime = 0) {
  const points = [initial];
  let craft = initial;
  let end = null;
  for (let elapsed = 0; elapsed < FORECAST; elapsed += STEP) {
    const next = integrate(craft, startTime + elapsed, world);
    craft = next.craft;
    if (elapsed % 6 === 5 || next.failure || next.outside) points.push(craft);
    if (next.failure || next.outside) {
      end = { point: craft, message: next.failure || 'Path leaves flight range', time: elapsed + STEP, collision: !!next.failure };
      break;
    }
  }
  return { points, end };
}
