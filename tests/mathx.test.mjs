import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segmentSphereHit, radarLocal, radarLocalBasis, wrapAngle, mulberry32, clamp } from '../js/core/mathx.js';

test('segmentSphereHit hits a sphere straight ahead', () => {
  const t = segmentSphereHit(0, 0, 0, 0, 0, -100, 0, 0, -50, 5);
  assert.ok(t !== null);
  assert.ok(t > 0.44 && t < 0.46, `t=${t}`);
});

test('segmentSphereHit misses when off axis', () => {
  const t = segmentSphereHit(0, 0, 0, 0, 0, -100, 30, 0, -50, 5);
  assert.equal(t, null);
});

test('segmentSphereHit returns 0 when starting inside', () => {
  assert.equal(segmentSphereHit(0, 0, 0, 0, 0, -100, 0, 0, -1, 5), 0);
});

test('segmentSphereHit catches fast bullets that tunnel', () => {
  // A 1100 u/s bolt at 60fps travels ~18 units per frame; sphere is 3 units.
  const t = segmentSphereHit(0, 0, 0, 0, 0, -18, 0, 0, -9, 3);
  assert.ok(t !== null);
});

test('radarLocal puts a target ahead on +z and to the right on +x', () => {
  const fwd = radarLocal(0, 0, 0, 0, 0, 0, -100);
  assert.ok(fwd.z > 99, `forward z=${fwd.z}`);
  assert.ok(Math.abs(fwd.x) < 1e-6);

  const right = radarLocal(0, 0, 0, 0, 100, 0, 0);
  assert.ok(right.x > 99, `right x=${right.x}`);

  const above = radarLocal(0, 0, 0, 0, 0, 40, 0);
  assert.equal(above.y, 40);
});

test('radarLocalBasis works for any camera orientation', () => {
  const right = { x: 1, y: 0, z: 0 };
  const up = { x: 0, y: 1, z: 0 };
  const forward = { x: 0, y: 0, z: -1 };
  const ahead = radarLocalBasis(0, 0, 0, right, up, forward, 0, 0, -100);
  assert.ok(ahead.z > 99);
  assert.ok(Math.abs(ahead.x) < 1e-9);
  const above = radarLocalBasis(0, 0, 0, right, up, forward, 0, 50, 0);
  assert.equal(above.y, 50);
  // same frame as radarLocal when upright
  const yaw = 0.7;
  const r = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const u = { x: 0, y: 1, z: 0 };
  const f = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
  const a = radarLocalBasis(1, 2, 3, r, u, f, 10, 20, -30);
  const b = radarLocal(1, 2, 3, yaw, 10, 20, -30);
  assert.ok(Math.abs(a.x - b.x) < 1e-9);
  assert.ok(Math.abs(a.y - b.y) < 1e-9);
  assert.ok(Math.abs(a.z - b.z) < 1e-9);
});

test('radarLocal rotates with yaw', () => {
  // yaw = 90deg: forward is -X; a target at -X should be forward in radar space.
  const l = radarLocal(0, 0, 0, Math.PI / 2, -100, 0, 0);
  assert.ok(l.z > 99, `z=${l.z}`);
  assert.ok(Math.abs(l.x) < 1e-6);
});

test('wrapAngle keeps angles in (-PI, PI]', () => {
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9);
  assert.ok(Math.abs(wrapAngle(-Math.PI * 3) - Math.PI) < 1e-9);
});

test('mulberry32 is deterministic', () => {
  const a = mulberry32(7);
  const b = mulberry32(7);
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});

test('clamp bounds values', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
});
