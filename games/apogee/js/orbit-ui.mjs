import { PRIMARY, STEP, elements, impulse, launchState, predict } from './orbit-physics.mjs';
import { CHAPTERS, MISSIONS, SANDBOX, worldFor, createRun, tick, burn, deploy, lunarShare } from './orbit-missions.mjs';
import { makePlot } from './orbit-render.mjs';

const byId = id => document.getElementById(id);
const mode = byId('orbitMode');
const board = byId('orbitBoard');
const flightPanel = byId('orbitFlight');
const report = byId('orbitReport');
const plotCanvas = byId('orbitCanvas');
const plot = makePlot(plotCanvas);
const celebration = byId('orbitConfetti');
const confettiCtx = celebration.getContext('2d');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const storageKey = 'apogee_orbital_navigation';
let writableSave = true;
const records = loadRecords();
const drafts = new Map();
const sandbox = { ...SANDBOX, gravity: 1, rate: 60, moon: false, debris: false };
const controls = new Map();
let mission = null;
let currentId = '';
let settings;
let world;
let run;
let paused = false;
let guides = true;
let forecast;
let dirty = true;
let accumulator = 0;
let previous = 0;
let hudTime = 0;
let animation = 0;
let confetti = null;

const fields = [
  { key: 'speed', name: 'Launch speed', units: 'km/s', min: 0, max: 18, step: 0.01, digits: 2 },
  { key: 'angle', name: 'Launch angle', units: '°', min: -90, max: 90, step: 1, digits: 0 },
  { key: 'altitude', name: 'Launch altitude', units: 'km', min: 120, max: 1800, step: 10, digits: 0 },
  { key: 'gravity', name: 'Forge gravity', units: '×', min: 0.5, max: 2, step: 0.05, digits: 2 },
  { key: 'delta', name: 'Prograde burn', units: 'km/s', min: -2, max: 2, step: 0.01, digits: 2 },
  { key: 'rate', name: 'Simulation rate', units: 'sim s/s', min: 15, max: 180, step: 15, digits: 0 },
];

function loadRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (data?.version !== 1) {
      if (data?.version > 1) {
        writableSave = false;
        byId('orbitStorage').textContent = 'A newer navigation save is present. Mission patches last for this session.';
      }
      return {};
    }
    return Object.fromEntries(MISSIONS.flatMap(({ id }) => {
      const entry = data.records?.[id];
      return Number.isFinite(entry?.time) && entry.time > 0 && Number.isFinite(entry.delta) && entry.delta >= 0 ?
        [[id, { time: entry.time, delta: entry.delta }]] : [];
    }));
  } catch {
    return {};
  }
}

function saveRecords() {
  if (!writableSave) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ version: 1, records }));
  } catch {
    byId('orbitStorage').textContent = 'Storage unavailable. Mission patches last for this session.';
  }
}

function available(item) {
  return item.chapter === 0 || !!records[item.id] ||
    MISSIONS.filter(m => m.chapter === item.chapter - 1 && records[m.id]).length >= 3;
}

function boardView() {
  stopLoop();
  run = null;
  forecast = null;
  flightPanel.classList.add('hidden');
  board.classList.remove('hidden');
  byId('orbitCount').textContent = Object.keys(records).length + ' / ' + MISSIONS.length + ' mission patches';
  byId('orbitList').innerHTML = CHAPTERS.map((chapter, index) => {
    const cards = MISSIONS.filter(m => m.chapter === index).map(m => {
      const record = records[m.id];
      const open = available(m);
      const state = record ? 'Completed · Best ' + record.time + ' s · ' + record.delta.toFixed(2) + ' km/s Δv' :
        (open ? 'Available' : 'Clear 3 missions in ' + CHAPTERS[index - 1].name);
      return '<button class="orbit-card" data-mission="' + m.id + '" data-complete="' + !!record +
        '" ' + (open ? '' : 'disabled ') + (m.id === currentId ? 'aria-current="true"' : '') +
        '><strong>' + m.name + '</strong><small>' + state + '</small></button>';
    }).join('');
    return '<section class="orbit-chapter"><h2>' + chapter.name + '<small>' + chapter.difficulty +
      '</small></h2><div class="orbit-cards">' + cards + '</div></section>';
  }).join('');
  (board.querySelector('[aria-current="true"]') || byId('orbitGarage')).focus();
}

function setHidden(id, hidden) {
  byId(id).classList.toggle('hidden', hidden);
}

function invalidate() {
  forecast = null;
  dirty = true;
}

function openFlight(item, reset = false) {
  mission = item;
  if (item !== SANDBOX) currentId = item.id;
  const changed = flightPanel.classList.contains('hidden');
  if (item === SANDBOX) settings = sandbox;
  else {
    if (reset || !drafts.has(item.id)) drafts.set(item.id, { ...item, rate: 60 });
    settings = drafts.get(item.id);
  }
  world = worldFor(item, settings);
  run = null;
  paused = false;
  accumulator = 0;
  hudTime = 0;
  invalidate();
  stopConfetti();
  hideReport();
  flightPanel.classList.remove('hidden');
  board.classList.add('hidden');
  byId('orbitName').textContent = mission.name;
  byId('orbitDifficulty').textContent = item === SANDBOX ? 'Free flight' : CHAPTERS[item.chapter].difficulty;
  byId('orbitObjective').textContent = mission.objective || 'Plan, launch and experiment with orbital flight.';
  byId('orbitHint').textContent = mission.hint || 'Try 8.6 km/s and a level launch for a nearly circular orbit at default gravity.';
  byId('orbitBrief').open = false;
  document.querySelectorAll('.orbit-sandbox-option').forEach(el => el.classList.toggle('hidden', item !== SANDBOX));
  byId('orbitMoon').checked = !!settings.moon;
  byId('orbitDebris').checked = !!settings.debris;
  byId('orbitControls').parentElement.scrollTop = 0;
  buildControls();
  refreshActions();
  plot.resize();
  render(0, true);
  if (!animation) animation = requestAnimationFrame(frame);
  if (changed) byId('orbitName').focus();
  else byId('orbitLaunch').focus();
}

function buildControls() {
  const container = byId('orbitControls');
  container.replaceChildren();
  controls.clear();
  for (const config of fields) {
    const { key, name, min, max, step, units } = config;
    if (key === 'delta' && !mission.count && mission !== SANDBOX) continue;
    if (['altitude', 'gravity'].includes(key) && mission !== SANDBOX) continue;
    if (['speed', 'angle'].includes(key) && mission.count) continue;
    const row = document.createElement('div');
    row.className = 'orbit-parameter';
    row.innerHTML = '<div class="orbit-parameter-top"><label for="orbit-' + key + '">' + name +
      '</label><span><input class="orbit-number" id="orbit-number-' + key + '" type="number" aria-label="' + name + ' in ' + units +
      '"> ' + units + '</span></div><div class="orbit-range-line"><small aria-hidden="true">' + min +
      '</small><input class="orbit-range" id="orbit-' + key + '" type="range"><small aria-hidden="true">' + max + '</small></div>';
    const slider = row.querySelector('.orbit-range');
    const number = row.querySelector('.orbit-number');
    for (const input of [slider, number]) Object.assign(input, { min, max, step });
    controls.set(key, { row, slider, number, config });
    slider.addEventListener('input', () => sync(config, slider.valueAsNumber, false));
    number.addEventListener('input', () => {
      const value = number.valueAsNumber;
      if (Number.isFinite(value) && value >= min && value <= max) sync(config, value, true);
    });
    number.addEventListener('change', () => sync(config, number.valueAsNumber, false));
    number.addEventListener('blur', () => sync(config, number.valueAsNumber, false));
    container.append(row);
    sync(config, settings[key], false);
  }
}

function sync(config, raw, keepDraft) {
  const { key, min, max, step, digits } = config;
  const value = Number(Math.min(max, Math.max(min,
    min + Math.round(((Number.isFinite(raw) ? raw : settings[key]) - min) / step) * step)).toFixed(digits));
  const { slider, number } = controls.get(key);
  const changed = settings[key] !== value;
  settings[key] = value;
  slider.value = value;
  slider.style.setProperty('--fill', ((value - min) / (max - min) * 100) + '%');
  slider.setAttribute('aria-valuetext', value.toFixed(digits) + ' ' + config.units);
  if (!keepDraft) number.value = value.toFixed(digits);
  if (!changed) return;
  if (key === 'gravity') world = worldFor(mission, settings);
  if (key !== 'rate') invalidate();
  if (key === 'speed' || key === 'angle' || key === 'altitude') refreshBrief();
  if (key === 'delta' && run) refreshBurn();
}

function flushNumbers() {
  for (const { number, config } of controls.values()) {
    if (!number.disabled) sync(config, number.valueAsNumber, false);
  }
}

function mayBurn() {
  if (!run || run.status !== 'flight' || run.payload) return false;
  if (mission === SANDBOX) return true;
  return run.burns < (mission.count || 0) && run.spent < (mission.budget || 0) - 0.005;
}

function refreshActions() {
  const flightOpen = run?.status === 'flight';
  const canBurn = mayBurn();
  for (const [key, { slider, number }] of controls) {
    slider.disabled = number.disabled = key === 'delta' ?
      (run ? !canBurn : mission === SANDBOX) : key !== 'rate' && !!run;
  }
  setHidden('orbitLaunch', !!run);
  setHidden('orbitPause', !flightOpen);
  setHidden('orbitBurn', !canBurn);
  setHidden('orbitDeploy', !flightOpen || mission.goals?.[run.stage]?.kind !== 'deploy');
  byId('orbitPause').textContent = paused ? 'Resume' : 'Pause';
  refreshBurn();
  byId('orbitRetry').textContent = mission === SANDBOX ? 'Reset' : 'Retry';
  byId('orbitMoon').disabled = !!run;
  byId('orbitDebris').disabled = !!run;
  refreshBrief();
}

function refreshBurn() {
  const canBurn = mayBurn();
  const disabled = !canBurn || Math.abs(settings.delta) < .01 ||
    (mission !== SANDBOX && run.spent + Math.abs(settings.delta) > mission.budget + 1e-8) ||
    !impulse(run.craft, settings.delta);
  const button = byId('orbitBurn');
  if (button.disabled !== disabled) button.disabled = disabled;
}

function refreshBrief() {
  const speed = mission.count ? mission.speed : settings.speed;
  byId('orbitStart').textContent = 'Start at ' + settings.altitude + ' km above Forge, ' + speed.toFixed(2) +
    ' km/s, ' + settings.angle + '°. ' + (mission.count ? mission.count + ' burn' + (mission.count === 1 ? '' : 's') +
      ' with ' + mission.budget.toFixed(2) + ' km/s Δv. Launch starts paused for planning.' :
      mission === SANDBOX ? 'Set up gravity and hazards before launch. Reset to reuse your settings.' :
        'Set launch speed and angle before coasting. You have 1,800 simulation seconds.');
}

function launch() {
  flushNumbers();
  run = createRun(mission, settings, world);
  paused = !!mission.count;
  accumulator = 0;
  invalidate();
  refreshActions();
  render(0, true);
  byId(paused && !byId('orbitBurn').disabled ? 'orbitBurn' : 'orbitPause').focus();
}

function distance(value) {
  return value === null || value === undefined ? '—' : Math.round(value) + ' km';
}

function progressText(stats) {
  if (!mission.goals) {
    if (!run) return 'Set the launch controls to preview your coast.';
    return (paused ? 'Paused · ' : '') + 'PE ' + distance(stats.perigee) + ' · AP ' +
      (stats.apogee === null ? 'open path' : distance(stats.apogee)) + ' · Δv ' + run.spent.toFixed(2) + ' km/s';
  }
  if (run?.status === 'complete') return 'All objectives verified.';
  const stage = run?.stage || 0;
  const goal = mission.goals[stage];
  const prefix = mission.goals.length > 1 ? (stage + 1) + '/' + mission.goals.length + ' · ' : '';
  const hold = run?.held || 0;
  let alignment = '';
  if (goal.orientation !== undefined) {
    const point = stats.periPoint;
    const error = point && Math.abs(Math.atan2(
      point.y * Math.cos(goal.orientation) - point.x * Math.sin(goal.orientation),
      point.x * Math.cos(goal.orientation) + point.y * Math.sin(goal.orientation)));
    alignment = ' · Alignment error ' + (point ? Math.round(error * 180 / Math.PI) + '°' : '—') +
      ' / ' + Math.round(goal.alignment * 180 / Math.PI) + '°';
  }
  switch (goal.kind) {
    case 'orbit':
      return prefix + 'PE ' + distance(stats.perigee) + ' / ' + goal.perigee + ' · AP ' + distance(stats.apogee) +
        ' / ' + goal.apogee + ' · ±' + goal.tolerance + ' km · Hold ' + hold + '/' + goal.hold + ' s' +
        alignment +
        (mission.count ? ' · Δv ' + (run?.spent || 0).toFixed(2) + '/' + mission.budget.toFixed(2) : '');
    case 'apsis':
      return 'Target ' + goal.target + ' ± ' + goal.tolerance + ' km · Estimate ' + distance(stats[goal.point]) +
        ' · Observed ' + distance(run?.observed[goal.point]);
    case 'escape':
      return 'Altitude ' + distance(stats.altitude) + ' / ' + goal.altitude + ' km · Energy ' + stats.energy.toFixed(1) + ' km²/s²';
    case 'gate':
      return prefix + 'Gate distance ' + distance(run?.checkpointDistance ?? Math.hypot(goal.x - settings.altitude - PRIMARY.radius, goal.y)) +
        ' · Within ' + goal.radius + ' km' + (goal.lunarShare ?
          ' · Lunar share ' + Math.round((run ? lunarShare(run.craft, world) : 0) * 100) + '% / ' + Math.round(goal.lunarShare * 100) + '%' : '');
    case 'flyby':
      return prefix + 'Closest approach ' + distance(run?.moonClosest) + ' / ' + goal.radius + ' km · Deflection ' +
        (run ? Math.hypot(run.moonImpulse.x, run.moonImpulse.y) : 0).toFixed(2) + ' / ' + goal.delta.toFixed(2) + ' km/s';
    case 'deploy':
      return prefix + 'Orbit verified. Deploy the satellite to begin the payload check.';
  }
}

function render(now, force = false) {
  if (!mission || flightPanel.classList.contains('hidden')) return;
  const moving = run?.status === 'flight' && !paused;
  const repaint = force || dirty;
  if (!moving && !repaint) return;
  const craft = run?.craft || launchState(settings.altitude, settings.speed, settings.angle, mission.startAngle);
  const previewBurn = run ? paused && mayBurn() && !byId('orbitBurn').disabled :
    !!mission.count && Math.abs(settings.delta) >= .01 && Math.abs(settings.delta) <= mission.budget;
  const previewCraft = previewBurn ? impulse(craft, settings.delta) || craft : craft;
  const time = run?.time || 0;
  if ((!run || run.status === 'flight') && (!forecast || time - forecast.time > 1250)) {
    forecast = { time, ...predict(previewCraft, world, time) };
  }
  const previewStats = elements(previewCraft, world.bodies[0].mu);
  plot.paint({ mission, world, craft, run, stats: previewStats, guides, forecast, previewCraft });
  if (repaint || now - hudTime >= 100) {
    hudTime = now;
    const stats = previewBurn ? elements(craft, world.bodies[0].mu) : previewStats;
    byId('orbitTelemetry').textContent = (run?.payload ? 'Satellite · ' : '') + distance(stats.altitude) + ' · ' +
      Math.hypot(craft.vx, craft.vy).toFixed(2) + ' km/s · T+' + time + ' s' +
      (world.bodies.length > 1 ? ' · Moon ' + Math.round(lunarShare(craft, world) * 100) + '%' : '');
    byId('orbitProgress').textContent = progressText(previewBurn ? previewStats : stats) +
      (previewBurn ? ' · Burn preview' : paused ? ' · Paused' : '');
    const warning = forecast?.end && forecast.end.time - (time - forecast.time);
    setHidden('orbitWarning', !warning || warning < 0 || (!!run && run.status !== 'flight'));
    if (warning > 0) byId('orbitWarning').textContent = forecast.end.message + ' · T+' + (forecast.time + forecast.end.time) + ' s';
  }
  dirty = false;
}

function frame(now) {
  const elapsed = previous ? Math.min((now - previous) / 1000, 0.1) : 0;
  previous = now;
  if (run?.status === 'flight' && !paused) {
    accumulator += elapsed * settings.rate;
    const stage = run.stage;
    while (accumulator >= STEP && run.status === 'flight') {
      tick(run, mission);
      accumulator -= STEP;
    }
    if (run.stage !== stage) refreshActions();
    else if (mayBurn()) refreshBurn();
    if (run.status !== 'flight') finish(now);
  }
  render(now);
  paintConfetti(now);
  animation = requestAnimationFrame(frame);
}

function nextChallenge() {
  const index = MISSIONS.indexOf(mission);
  return MISSIONS.slice(index + 1).find(m => available(m) && !records[m.id]) ||
    MISSIONS.find(m => available(m) && !records[m.id]) ||
    MISSIONS.slice(index + 1).find(available);
}

function finish(now) {
  const complete = run.status === 'complete';
  let earned = false;
  let unlocked = false;
  if (complete) {
    const current = records[mission.id];
    earned = !current;
    const openBefore = MISSIONS.filter(available).length;
    if (earned || run.time < current.time || (run.time === current.time && run.spent < current.delta)) {
      records[mission.id] = { time: run.time, delta: run.spent };
      saveRecords();
    }
    unlocked = MISSIONS.filter(available).length > openBefore;
    startConfetti(now, unlocked || mission.id === 'apogee-master');
  }
  byId('orbitOutcome').textContent = complete ? 'MISSION COMPLETE' : (run.status === 'ended' ? 'FLIGHT ENDED' : 'TRY AGAIN');
  byId('orbitReward').textContent = earned ? (unlocked ? 'MISSION PATCH · NEW CHAPTER OPEN' : 'MISSION PATCH EARNED') : mission.name;
  const stats = elements(run.craft, world.bodies[0].mu);
  byId('orbitResult').textContent = (run.reason ? run.reason + '. ' : '') + mission.name + ' · ' + run.time + ' sim s · ' +
    run.spent.toFixed(2) + ' km/s maneuver Δv · Final altitude ' + distance(stats.altitude) +
    (mission.goals ? ' · ' + run.stage + '/' + mission.goals.length + ' objectives' : '');
  setHidden('orbitNext', !complete || !nextChallenge());
  for (const el of flightPanel.children) if (el !== report) el.inert = true;
  report.classList.remove('hidden');
  byId('orbitOutcome').focus();
  refreshActions();
  dirty = true;
}

function hideReport() {
  report.classList.add('hidden');
  for (const el of flightPanel.children) el.inert = false;
}

function startConfetti(now, milestone) {
  if (motion.matches) return;
  celebration.width = mode.clientWidth;
  celebration.height = mode.clientHeight;
  const palette = ['#62f5db', '#ffbd4a', '#c5a4ff', '#ff6f88', '#6bbcff'];
  confetti = { start: now, duration: milestone ? 2300 : 1650,
    pieces: Array.from({ length: milestone ? 94 : 58 }, (_, i) => ({
      x: Math.random(), y: Math.random(), drift: (Math.random() - .5) * 190,
      size: 4 + Math.random() * 6, color: palette[i % palette.length], spin: (Math.random() - .5) * 7,
    })),
  };
  celebration.classList.remove('hidden');
}

function stopConfetti() {
  if (!confetti) return;
  confetti = null;
  celebration.classList.add('hidden');
  celebration.width = celebration.height = 1;
}

function paintConfetti(now) {
  if (!confetti) return;
  const t = (now - confetti.start) / confetti.duration;
  if (t >= 1 || motion.matches) return stopConfetti();
  const { width, height } = celebration;
  confettiCtx.clearRect(0, 0, width, height);
  confettiCtx.globalAlpha = Math.min(1, (1 - t) * 3);
  for (const p of confetti.pieces) {
    confettiCtx.save();
    confettiCtx.translate(p.x * width + p.drift * t, (p.y * 1.1 - .22 + t * .74) * height);
    confettiCtx.rotate(p.spin * t);
    confettiCtx.fillStyle = p.color;
    confettiCtx.fillRect(0, 0, p.size, p.size * .58);
    confettiCtx.restore();
  }
}

function stopLoop() {
  cancelAnimationFrame(animation);
  animation = 0;
  previous = 0;
  stopConfetti();
}

byId('orbitBtn').addEventListener('click', () => {
  document.body.classList.add('orbit-active');
  mode.classList.remove('hidden');
  boardView();
});
byId('orbitGarage').addEventListener('click', () => {
  stopLoop();
  mode.classList.add('hidden');
  document.body.classList.remove('orbit-active');
  byId('orbitBtn').focus();
});
byId('orbitSandbox').addEventListener('click', () => openFlight(SANDBOX));
byId('orbitList').addEventListener('click', event => {
  const item = MISSIONS.find(m => m.id === event.target.closest('[data-mission]')?.dataset.mission);
  if (item && available(item)) openFlight(item);
});
byId('orbitLaunch').addEventListener('click', launch);
byId('orbitBack').addEventListener('click', boardView);
byId('orbitReportBack').addEventListener('click', boardView);
byId('orbitReportRetry').addEventListener('click', () => openFlight(mission, true));
byId('orbitRetry').addEventListener('click', () => openFlight(mission, true));
byId('orbitNext').addEventListener('click', () => {
  const next = nextChallenge();
  if (next) openFlight(next, true);
});
byId('orbitPause').addEventListener('click', togglePause);
byId('orbitBurn').addEventListener('click', () => {
  flushNumbers();
  if (burn(run, mission, settings.delta)) {
    invalidate();
    refreshActions();
    render(performance.now(), true);
    if (byId('orbitBurn').classList.contains('hidden')) byId('orbitPause').focus();
  }
});
byId('orbitDeploy').addEventListener('click', () => {
  if (deploy(run, mission)) {
    invalidate();
    refreshActions();
    render(performance.now(), true);
    byId('orbitPause').focus();
  }
});
for (const [id, setting] of [['orbitMoon', 'moon'], ['orbitDebris', 'debris']]) {
  byId(id).addEventListener('change', event => {
    settings[setting] = event.target.checked;
    world = worldFor(mission, settings);
    invalidate();
    render(performance.now(), true);
  });
}
byId('orbitGuides').addEventListener('change', event => {
  guides = event.target.checked;
  render(performance.now(), true);
});
function togglePause() {
  if (run?.status !== 'flight') return;
  paused = !paused;
  invalidate();
  refreshActions();
  render(performance.now(), true);
}
new ResizeObserver(() => {
  plot.resize();
  render(performance.now(), true);
}).observe(plotCanvas);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && animation && run?.status === 'flight' && !paused) togglePause();
});
report.addEventListener('keydown', event => {
  if (event.key !== 'Tab') return;
  const buttons = [...report.querySelectorAll('button:not(.hidden)')];
  const first = buttons[0], last = buttons.at(-1);
  if (event.shiftKey && (document.activeElement === first || document.activeElement === byId('orbitOutcome'))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

byId('orbitBtn').disabled = false;
