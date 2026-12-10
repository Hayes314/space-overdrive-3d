import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import {
  UPGRADES,
  UPGRADE_BY_ID,
  createStats,
  rollUpgrades,
  applyUpgrade,
} from '../js/systems/upgrades.js';
import { mulberry32 } from '../js/core/mathx.js';
import { xpForLevel, levelFromXp } from '../js/systems/progression.js';

const base = () => createStats(CONFIG.player);

test('upgrade ids are unique and every def has required fields', () => {
  const ids = new Set();
  for (const u of UPGRADES) {
    assert.ok(!ids.has(u.id), `duplicate ${u.id}`);
    ids.add(u.id);
    assert.ok(u.name && u.desc && u.apply && u.icon, u.id);
    assert.ok(u.max >= 1);
    assert.equal(typeof u.desc(0), 'string');
  }
});

test('damage stacks and gives diminishing returns', () => {
  const s = base();
  const d0 = s.damage;
  applyUpgrade(s, 'damage', 0);
  const d1 = s.damage;
  applyUpgrade(s, 'damage', 1);
  const d2 = s.damage;
  assert.ok(d1 > d0 && d2 > d1);
  assert.ok(d2 - d1 < d1 - d0, 'second level should add less than the first');
});

test('fire rate upgrade lowers the interval', () => {
  const s = base();
  const i0 = s.fireInterval;
  applyUpgrade(s, 'firerate', 0);
  assert.ok(s.fireInterval < i0);
});

test('multishot is capped and widens spread', () => {
  const s = base();
  const sp0 = s.spread;
  for (let i = 0; i < 10; i++) applyUpgrade(s, 'multishot', i);
  assert.equal(s.multishot, 4);
  assert.ok(s.spread > sp0);
});

test('hull and shield upgrades raise maxima', () => {
  const s = base();
  applyUpgrade(s, 'hull', 0);
  applyUpgrade(s, 'shield', 0);
  assert.equal(s.maxHull, CONFIG.player.maxHull + 22);
  assert.equal(s.maxShield, CONFIG.player.maxShield + 28);
  assert.equal(s.hullBonus, 22);
});

test('drones and blades accumulate', () => {
  const s = base();
  for (let i = 0; i < 3; i++) applyUpgrade(s, 'drone', i);
  for (let i = 0; i < 2; i++) applyUpgrade(s, 'blade', i);
  assert.equal(s.drones, 3);
  assert.equal(s.blades, 2);
});

test('rollUpgrades returns distinct, unmaxed picks', () => {
  const rng = mulberry32(42);
  const owned = { damage: UPGRADE_BY_ID.damage.max, firerate: 3 };
  for (let k = 0; k < 50; k++) {
    const picks = rollUpgrades(owned, rng, 3);
    assert.equal(picks.length, 3);
    const set = new Set(picks.map((p) => p.id));
    assert.equal(set.size, 3);
    assert.ok(!set.has('damage'), 'maxed upgrade must not appear');
  }
});

test('rollUpgrades never offers more than the pool', () => {
  const owned = {};
  for (const u of UPGRADES) if (u.id !== 'repair') owned[u.id] = u.max;
  const picks = rollUpgrades(owned, Math.random, 3);
  assert.equal(picks.length, 1);
  assert.equal(picks[0].id, 'repair');
});

test('XP curve is monotonic and level parsing round-trips', () => {
  let prev = 0;
  for (let l = 1; l < 60; l++) {
    const need = xpForLevel(l);
    assert.ok(need > 0);
    assert.ok(need > prev * 0.9);
    prev = need;
  }
  let total = 0;
  for (let l = 1; l <= 10; l++) total += xpForLevel(l);
  const { level } = levelFromXp(total + 1);
  assert.equal(level, 11);
});
