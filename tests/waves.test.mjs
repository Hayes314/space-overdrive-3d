import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, DIFFICULTIES } from '../js/config.js';
import { WaveDirector, enemyHpScale, enemyDamageScale } from '../js/systems/waves.js';

function run(d, seconds, step = 0.1) {
  const events = [];
  for (let t = 0; t < seconds; t += step) events.push(...d.update(step));
  return events;
}

test('first wave starts at 1 and has a spawn event quickly', () => {
  const d = new WaveDirector(DIFFICULTIES.normal);
  assert.equal(d.wave, 1);
  const ev = run(d, 2, 0.1);
  assert.ok(ev.some((e) => e.type === 'spawn'));
});

test('wave advances after the configured duration', () => {
  const d = new WaveDirector(DIFFICULTIES.normal);
  const ev = run(d, CONFIG.waves.duration + 1, 0.2);
  assert.ok(ev.some((e) => e.type === 'wave' && e.wave === 2));
  assert.equal(d.wave, 2);
});

test('boss spawns on every 5th wave', () => {
  const d = new WaveDirector(DIFFICULTIES.normal);
  const events = [];
  // walk to wave 5
  for (let i = 0; i < 2000; i++) {
    events.push(...d.update(0.2));
    if (d.wave === 5) break;
  }
  assert.equal(d.wave, 5);
  const bossEvents = events.filter((e) => e.type === 'boss');
  assert.equal(bossEvents.length, 1);
  assert.equal(bossEvents[0].wave, 5);
  // no duplicate boss on the same wave
  const more = run(d, 10, 0.2);
  assert.equal(more.filter((e) => e.type === 'boss').length, 0);
});

test('spawn interval tightens as waves rise', () => {
  const d = new WaveDirector(DIFFICULTIES.normal);
  const early = d.spawnInterval;
  d.wave = 20;
  const late = d.spawnInterval;
  assert.ok(late < early, `${late} !< ${early}`);
  assert.ok(late >= 0.19);
});

test('harder difficulty spawns faster and has tougher enemies', () => {
  const n = new WaveDirector(DIFFICULTIES.normal);
  const o = new WaveDirector(DIFFICULTIES.overdrive);
  assert.ok(o.spawnInterval < n.spawnInterval);
  assert.ok(enemyHpScale(10, DIFFICULTIES.overdrive) > enemyHpScale(10, DIFFICULTIES.normal));
  assert.ok(enemyDamageScale(10, DIFFICULTIES.overdrive) > enemyDamageScale(10, DIFFICULTIES.normal));
});

test('enemy hp grows without exploding too fast', () => {
  const n = DIFFICULTIES.normal;
  assert.ok(enemyHpScale(1, n) > 0.9 && enemyHpScale(1, n) < 1.1);
  const mid = enemyHpScale(25, n);
  assert.ok(mid > 2 && mid < 5, `hp scale at wave 25 = ${mid}`);
  const late = enemyHpScale(60, n);
  assert.ok(late > mid);
});
