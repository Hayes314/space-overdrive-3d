import test from 'node:test';
import assert from 'node:assert/strict';
import { generateChunk, hash3, CHUNK_SEED } from '../js/systems/chunks.js';
import {
  resolveSphereWithCollider,
  segmentAABBHit,
  segmentColliderHit,
} from '../js/systems/collision.js';

test('chunks are deterministic and landmarks have colliders', () => {
  const origin = generateChunk(CHUNK_SEED, 0, 0, 0);
  assert.equal(origin.type, 'planet');
  assert.ok(origin.colliders.length > 0);

  const a = generateChunk(CHUNK_SEED, 3, -2, 7);
  const b = generateChunk(CHUNK_SEED, 3, -2, 7);
  assert.deepEqual(a, b);
  if (a.type !== 'empty') {
    assert.ok(a.colliders.length > 0);
    for (const c of a.colliders) {
      assert.ok(c.shape === 'sphere' || c.shape === 'box');
      assert.ok(c.center.every(Number.isFinite));
    }
  }
});

test('chunk distribution produces planets, asteroid fields and beacons', () => {
  const types = new Set();
  let colliders = 0;
  for (let x = -6; x <= 6; x++) {
    for (let y = -3; y <= 3; y++) {
      for (let z = -6; z <= 6; z++) {
        const c = generateChunk(CHUNK_SEED, x, y, z);
        types.add(c.type);
        colliders += c.colliders.length;
      }
    }
  }
  assert.ok(types.has('planet'));
  assert.ok(types.has('asteroids'));
  assert.ok(types.has('beacon'));
  assert.ok(colliders > 100);
});

test('sphere collision resolves position and inward velocity', () => {
  const pos = { x: 3, y: 0, z: 0 };
  const vel = { x: -10, y: 0, z: 0 };
  const hit = resolveSphereWithCollider(pos, vel, 1, { shape: 'sphere', center: [0, 0, 0], radius: 4 }, 0);
  assert.equal(hit, true);
  assert.ok(pos.x >= 5 - 1e-6);
  assert.ok(vel.x <= 1e-6);
});

test('AABB collision resolves outside and inside positions', () => {
  const box = { shape: 'box', center: [0, 0, 0], half: [5, 5, 5] };
  const pos = { x: 5.5, y: 0, z: 0 };
  const vel = { x: -4, y: 0, z: 0 };
  resolveSphereWithCollider(pos, vel, 1, box, 0);
  assert.ok(pos.x >= 6 - 1e-6);
  assert.ok(vel.x >= -1e-6);

  const inside = { x: 0, y: 0, z: 0 };
  const v2 = { x: 1, y: 0, z: 0 };
  resolveSphereWithCollider(inside, v2, 1, box, 0);
  assert.ok(Math.abs(inside.x) > 5 || Math.abs(inside.y) > 5 || Math.abs(inside.z) > 5);
});

test('swept segment hits AABB and sphere colliders', () => {
  const box = { shape: 'box', center: [0, 0, 0], half: [2, 2, 2] };
  const t = segmentColliderHit({ x: -10, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, box);
  assert.ok(t !== null && Math.abs(t - 0.4) < 1e-6);
  assert.equal(segmentAABBHit(-10, 0, 0, 10, 0, 0, 0, 0, 0, 2, 2, 2), t);
  assert.equal(segmentColliderHit({ x: -10, y: 8, z: 0 }, { x: 10, y: 8, z: 0 }, box), null);

  const sphere = { shape: 'sphere', center: [0, 0, 0], radius: 3 };
  const ts = segmentColliderHit({ x: -10, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, sphere);
  assert.ok(ts !== null && Math.abs(ts - 0.35) < 1e-6);
});

test('hash3 is stable for negative coordinates', () => {
  assert.equal(hash3(CHUNK_SEED, -3, 7, -9), hash3(CHUNK_SEED, -3, 7, -9));
  assert.notEqual(hash3(CHUNK_SEED, -3, 7, -9), hash3(CHUNK_SEED, -3, 8, -9));
});
