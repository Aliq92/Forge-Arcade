import { PRIMARY, MOON, debrisPosition } from './orbit-physics.mjs';

const TAU = Math.PI * 2;
const stars = Array.from({ length: 100 }, (_, i) => ({
  x: ((i * 1739 + 134) % 1009) / 1009,
  y: ((i * 6029 + 561) % 991) / 991,
  radius: i % 9 === 0 ? 1.35 : 0.65,
  alpha: 0.18 + (i % 7) * 0.084,
}));

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

export function makePlot(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let width = 0;
  let height = 0;
  let ratio = 1;
  let backdrop;
  let backdropKey = '';

  function resize() {
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    const nextRatio = Math.min(devicePixelRatio || 1, 2);
    if (width === nextWidth && height === nextHeight && ratio === nextRatio) return;
    width = nextWidth;
    height = nextHeight;
    ratio = nextRatio;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    backdropKey = '';
  }

  function paint({ mission, world, craft, run, stats, guides, forecast, previewCraft }) {
    if (!width || !height) return;
    const moon = world.bodies.includes(MOON);
    const focus = moon ? -980 : 0;
    const span = moon ? 5600 : mission.id ? 4200 : 6300;
    const extent = (distance, base) => Math.max(base, Math.ceil(distance * 2.35 / 500) * 500);
    const spanX = extent(run ? Math.abs(craft.x - focus) : 0, span);
    const spanY = extent(run ? Math.abs(craft.y) : 0, moon ? 4450 : span);
    const scale = Math.min(width / spanX, height / spanY);
    const x = px => width * 0.5 + (px - focus) * scale;
    const y = py => height * 0.51 - py * scale;
    const key = [width, height, ratio, focus, scale].join('/');
    if (key !== backdropKey) {
      backdropKey = key;
      backdrop = document.createElement('canvas');
      backdrop.width = canvas.width;
      backdrop.height = canvas.height;
      const sky = backdrop.getContext('2d', { alpha: false });
      sky.scale(ratio, ratio);
      const gradient = sky.createRadialGradient(x(0), y(0), 5, x(0), y(0), Math.max(width, height) * 0.8);
      gradient.addColorStop(0, '#142541');
      gradient.addColorStop(1, '#060a16');
      sky.fillStyle = gradient;
      sky.fillRect(0, 0, width, height);
      sky.fillStyle = '#d6ecff';
      for (const star of stars) {
        sky.globalAlpha = star.alpha;
        circle(sky, star.x * width, star.y * height, star.radius);
        sky.fill();
      }
      sky.globalAlpha = 1;
      for (const body of world.bodies) {
        const cx = x(body.x), cy = y(body.y), radius = body.radius * scale;
        const glow = sky.createRadialGradient(cx, cy, radius * .90, cx, cy, radius + 11);
        glow.addColorStop(0, body === MOON ? '#aa8eef96' : '#5fa4ffaf');
        glow.addColorStop(1, '#62a4ff00');
        sky.fillStyle = glow;
        circle(sky, cx, cy, radius + 11);
        sky.fill();
        const face = sky.createRadialGradient(cx - radius * .34, cy - radius * .38, 0, cx, cy, radius);
        face.addColorStop(0, body === MOON ? '#c3ade5' : '#5a92cb');
        face.addColorStop(.72, body === MOON ? '#685780' : '#213e63');
        face.addColorStop(1, '#121c31');
        sky.fillStyle = face;
        circle(sky, cx, cy, radius);
        sky.fill();
        sky.strokeStyle = body === MOON ? '#9c8eb2' : '#5381ab';
        sky.stroke();
      }
    }
    ctx.drawImage(backdrop, 0, 0, width, height);
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.textBaseline = 'middle';
    const time = run?.time || 0;
    const goal = mission.goals?.[run?.stage || 0];

    if (guides && moon) {
      ctx.strokeStyle = '#9b81cf79';
      ctx.setLineDash([2, 5]);
      circle(ctx, x(MOON.x), y(MOON.y), (goal?.kind === 'flyby' ? goal.radius : 495) * scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (guides && goal?.kind === 'orbit') {
      const rp = goal.perigee + PRIMARY.radius;
      const ra = goal.apogee + PRIMARY.radius;
      const eccentricity = (ra - rp) / (ra + rp);
      const angle = goal.orientation ?? (mission.id === 'return-journey' ? Math.PI : 0);
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const a = i / 100 * TAU;
        const radius = rp * (1 + eccentricity) / (1 + eccentricity * Math.cos(a));
        ctx.lineTo(x(radius * Math.cos(a + angle)), y(radius * Math.sin(a + angle)));
      }
      ctx.strokeStyle = '#ba9dff';
      ctx.stroke();
    }
    if (guides && goal?.kind === 'apsis') {
      circle(ctx, x(0), y(0), (PRIMARY.radius + goal.target) * scale);
      ctx.strokeStyle = '#ba9dff';
      ctx.stroke();
    }
    if (guides && forecast) {
      const index = Math.floor((time - forecast.time) / 6) + 1;
      ctx.beginPath();
      ctx.moveTo(x(previewCraft.x), y(previewCraft.y));
      for (let i = index; i < forecast.points.length; i++) ctx.lineTo(x(forecast.points[i].x), y(forecast.points[i].y));
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#71f8e0';
      ctx.stroke();
      ctx.setLineDash([]);
      if (forecast.end?.collision) {
        const px = x(forecast.end.point.x), py = y(forecast.end.point.y);
        ctx.strokeStyle = '#ff8190';
        ctx.beginPath();
        ctx.moveTo(px - 4, py - 4); ctx.lineTo(px + 4, py + 4);
        ctx.moveTo(px + 4, py - 4); ctx.lineTo(px - 4, py + 4);
        ctx.stroke();
      }
    }
    if (guides) {
      for (const [point, label, color] of [[stats.apoPoint, 'AP', '#ffd286'], [stats.periPoint, 'PE', '#a9d2ff']]) {
        if (!point) continue;
        const px = x(point.x), py = y(point.y);
        if (px < 14 || px > width - 14 || py < 14 || py > height - 14) continue;
        ctx.fillStyle = color;
        circle(ctx, px, py, 3);
        ctx.fill();
        ctx.fillText(label, px, py - 9);
      }
    }
    let gateNumber = 0;
    for (const [index, checkpoint] of (mission.goals || []).entries()) {
      if (checkpoint.kind !== 'gate') continue;
      gateNumber++;
      const px = x(checkpoint.x), py = y(checkpoint.y);
      circle(ctx, px, py, Math.max(4, checkpoint.radius * scale));
      ctx.strokeStyle = index < run?.stage ? '#7be6aa' : '#c6acff';
      ctx.globalAlpha = index <= (run?.stage || 0) ? 1 : 0.68;
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(String(gateNumber), px, py - Math.max(8, checkpoint.radius * scale + 7));
      ctx.globalAlpha = 1;
    }
    for (const asteroid of world.debris) {
      const point = debrisPosition(asteroid, time);
      if (guides) {
        circle(ctx, x(0), y(0), asteroid.orbit * scale);
        ctx.setLineDash([1, 5]);
        ctx.strokeStyle = '#ecaa715a';
        ctx.stroke();
        ctx.setLineDash([]);
      }
      circle(ctx, x(point.x), y(point.y), Math.max(3, asteroid.radius * scale));
      ctx.fillStyle = '#e09a63';
      ctx.fill();
      ctx.strokeStyle = '#ffe1a4';
      ctx.stroke();
    }
    if (moon) {
      ctx.fillStyle = '#f2ddff';
      ctx.fillText('Relay Moon', x(MOON.x), y(MOON.y) + MOON.radius * scale + 12);
    }
    const px = x(craft.x), py = y(craft.y);
    const direction = Math.atan2(-previewCraft.vy, previewCraft.vx);
    if (run?.carrier) {
      ctx.fillStyle = '#b5c7df';
      circle(ctx, x(run.carrier.x), y(run.carrier.y), 3);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(direction);
    if (guides) {
      ctx.strokeStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(9, 0); ctx.lineTo(23, 0);
      ctx.lineTo(18, -4); ctx.moveTo(23, 0); ctx.lineTo(18, 4);
      ctx.stroke();
    }
    ctx.fillStyle = run?.payload ? '#ffd685' : '#fbffff';
    ctx.beginPath();
    ctx.moveTo(7, 0); ctx.lineTo(-5, -4); ctx.lineTo(-3, 0); ctx.lineTo(-5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  return { resize, paint };
}
