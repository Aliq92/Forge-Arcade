import assert from 'node:assert/strict';
import test from 'node:test';
import { PRIMARY, STEP, FORECAST, launchState, integrate, predict, elements, circularSpeed } from '../js/orbit-physics.mjs';
import { MISSIONS, SANDBOX, worldFor, createRun, tick, burn, deploy } from '../js/orbit-missions.mjs';

const solutions = [
  [8.77, 0], [9.70, 0], [6.96, 0], [null, 0, [[0, -0.14]]], [13, 0],
  [8.30, 10], [null, 0, [[0, 0.72], [577, 0.66]]], [null, 0, [[0, -0.67], [645, -0.73]]],
  [9.80, -8], [8.54, 0], [9.40, 7], [null, 0, [[0, 0.37]]],
  [null, 0, [[0, 0.36]]], [9.90, 0], [null, 0, [[0, 0.91]]],
];

for (const [index, mission] of MISSIONS.entries()) {
  test(mission.name, () => {
    const [speed, angle, burns] = solutions[index];
    const settings = { ...mission, speed: speed ?? mission.speed, angle };
    const world = worldFor(mission, settings);
    const run = createRun(mission, settings, world);
    assert.equal(elements(run.craft).altitude, mission.altitude);
    while (run.status === 'flight') {
      const maneuver = burns?.find(([time]) => time === run.time);
      if (maneuver) assert.ok(burn(run, mission, maneuver[1]));
      if (mission.goals[run.stage].kind === 'deploy') assert.ok(deploy(run, mission));
      const stage = run.stage;
      tick(run, mission);
      assert.ok(run.stage >= stage && run.stage <= stage + 1);
      assert.ok(Object.values(run.craft).every(Number.isFinite));
      assert.ok(run.time <= mission.timeLimit + STEP);
    }
    assert.equal(run.status, 'complete');
    assert.equal(run.stage, mission.goals.length);
    assert.equal(run.burns, burns?.length || 0);
    assert.ok(!burn(run, mission, .01));
    const failure = createRun(mission, { ...settings, speed: mission.count ? mission.speed : 0 }, world);
    while (failure.status === 'flight') tick(failure, mission);
    assert.equal(failure.status, 'failed');
    const retry = createRun(mission, settings, world);
    assert.equal(retry.stage + retry.spent + retry.burns + retry.time, 0);
  });
}

test('a circular orbit conserves energy and radius across thousands of fixed steps', () => {
  const world = { bodies: [PRIMARY], debris: [] };
  let craft = launchState(300, circularSpeed(1300), 0);
  const initial = elements(craft);
  for (let time = 0; time < 20000; time += STEP) {
    const step = integrate(craft, time, world);
    assert.equal(step.failure, undefined);
    craft = step.craft;
  }
  const final = elements(craft);
  assert.ok(Math.abs(final.energy - initial.energy) < 0.00001);
  assert.ok(Math.abs(final.altitude - 300) < 0.05);
});

test('forecast and gameplay agree at all sampled points and first collision', () => {
  const samples = [
    { altitude: 350, speed: 8.6, angle: 0, gravity: 1 },
    { altitude: 120, speed: 18, angle: -90, gravity: 2 },
    { altitude: 1800, speed: 18, angle: 90, gravity: .5, moon: true, debris: true },
    { altitude: 120, speed: 0, angle: 0, gravity: 2 },
    { altitude: 300, speed: 9.15, angle: 5, gravity: 1, debris: true },
    { altitude: 340, speed: 9.8, angle: -8, gravity: 1, moon: true },
  ];
  for (const settings of samples) {
    const world = worldFor(SANDBOX, settings);
    const run = createRun(SANDBOX, settings, world);
    const forecast = predict(run.craft, world);
    const end = forecast.end?.time || FORECAST;
    for (let time = 1; time <= end; time++) {
      tick(run, SANDBOX);
      if (time % 6 === 0) assert.deepEqual(run.craft, forecast.points[time / 6]);
    }
    if (forecast.end) {
      assert.deepEqual(run.craft, forecast.end.point);
      assert.equal(run.status, forecast.end.collision ? 'failed' : 'ended');
    }
  }
});
