// Endless-space landmarks: deterministic planets, asteroid fields and beacons
// in 3D chunks. Every landmark has a collision volume generated with it.
import * as THREE from '../../vendor/three.module.js';
import { assets } from '../core/assets.js';
import {
  CHUNK_CELL_SIZE,
  CHUNK_SEED,
  generateChunk,
} from '../systems/chunks.js';
import {
  resolveSphereWithCollider,
  segmentColliderHit,
} from '../systems/collision.js';

const NEAR_RADIUS = 1900; // covers max player-bolt range plus margin
const tmpColor = new THREE.Color();

export class InfiniteField {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.quality = game.quality || 'medium';
    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    this.active = false;
    this.seed = CHUNK_SEED;
    this.cellSize = CHUNK_CELL_SIZE;
    this.loadRadius = 1;
    this.maxGenPerFrame = this.quality === 'low' ? 1 : this.quality === 'medium' ? 2 : 3;

    this.chunks = new Map();
    this.queue = [];
    this.queued = new Set();
    this.desired = new Set();
    this.nearColliders = [];
    this.worldOffset = new THREE.Vector3();
    this._abs = new THREE.Vector3();
    this._dummy = new THREE.Object3D();

    this._buildShared();
  }

  _buildShared() {
    const low = this.quality === 'low';
    this.sphereGeo = new THREE.SphereGeometry(1, low ? 20 : 32, low ? 14 : 20);
    this.ringGeo = new THREE.RingGeometry(1.35, 2.05, 64);
    this.asteroidGeo = new THREE.IcosahedronGeometry(1, 0);
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.ringTorusGeo = new THREE.TorusGeometry(1.25, 0.045, 6, 40);

    this.planetMats = [
      0x9aa8ff, 0xffa6d8, 0x9cf5ff, 0xffd39b, 0xa8ffcf, 0xd0b0ff,
    ].map((color) =>
      new THREE.MeshStandardMaterial({
        map: assets().planet,
        color,
        roughness: 0.9,
        metalness: 0,
        emissive: color,
        emissiveIntensity: 0.055,
      })
    );
    this.planetRingMat = new THREE.MeshBasicMaterial({
      color: 0xa898ff,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.planetHaloMat = new THREE.SpriteMaterial({
      map: assets().glow,
      color: 0x8f6dff,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    this.asteroidMat = new THREE.MeshStandardMaterial({
      color: 0x9b9eb9,
      roughness: 0.96,
      metalness: 0.02,
      flatShading: true,
    });
    this.beaconMat = new THREE.MeshStandardMaterial({
      color: 0x4b6c8e,
      roughness: 0.55,
      metalness: 0.45,
      emissive: 0x0b2a3d,
      emissiveIntensity: 0.5,
    });
    this.beaconCoreMat = new THREE.MeshBasicMaterial({ color: 0x6ff2ff });
    this.beaconRingMat = new THREE.MeshBasicMaterial({
      color: 0x6ff2ff,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.beaconHaloMat = new THREE.SpriteMaterial({
      map: assets().glow,
      color: 0x5ce8ff,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  setMode(on) {
    this.active = !!on;
    this.group.visible = this.active;
    if (!this.active) this.clear();
  }

  clear() {
    for (const chunk of this.chunks.values()) {
      if (chunk.group) this.group.remove(chunk.group);
    }
    this.chunks.clear();
    this.queue.length = 0;
    this.queued.clear();
    this.desired.clear();
    this.nearColliders = [];
  }

  /** Shift all loaded chunk/collider coordinates when the world origin rebases. */
  rebase(shift) {
    for (const chunk of this.chunks.values()) {
      if (chunk.group) chunk.group.position.sub(shift);
      for (const c of chunk.colliders) {
        c.center[0] -= shift.x;
        c.center[1] -= shift.y;
        c.center[2] -= shift.z;
      }
    }
  }

  _wantedCells(playerPos, out) {
    out.clear();
    const R = this.loadRadius;
    const cx = Math.round(playerPos.x / this.cellSize);
    const cy = Math.round(playerPos.y / this.cellSize);
    const cz = Math.round(playerPos.z / this.cellSize);
    const max2 = (R + 0.5) * (R + 0.5);
    for (let dx = -R; dx <= R; dx++) {
      for (let dy = -R; dy <= R; dy++) {
        for (let dz = -R; dz <= R; dz++) {
          if (dx * dx + dy * dy + dz * dz > max2) continue;
          out.add(`${cx + dx},${cy + dy},${cz + dz}`);
        }
      }
    }
  }

  _generateCell(key, cx, cy, cz) {
    const desc = generateChunk(this.seed, cx, cy, cz, this.cellSize);
    if (desc.type === 'empty') {
      this.chunks.set(key, { key, cx, cy, cz, type: 'empty', group: null, colliders: [] });
      return;
    }
    const group = new THREE.Group();
    const colliders = desc.colliders.map((c) => {
      const center = [
        c.center[0] - this.worldOffset.x,
        c.center[1] - this.worldOffset.y,
        c.center[2] - this.worldOffset.z,
      ];
      if (c.shape === 'sphere') return { shape: 'sphere', center, radius: c.radius };
      return { shape: 'box', center, half: c.half.slice() };
    });
    if (desc.type === 'planet') this._buildPlanet(group, desc);
    else if (desc.type === 'asteroids') this._buildAsteroids(group, desc, colliders);
    else if (desc.type === 'beacon') this._buildBeacon(group, desc);
    this.group.add(group);
    this.chunks.set(key, { key, cx, cy, cz, type: desc.type, group, colliders });
  }

  _local(point) {
    return [
      point[0] - this.worldOffset.x,
      point[1] - this.worldOffset.y,
      point[2] - this.worldOffset.z,
    ];
  }

  _buildPlanet(group, desc) {
    const p = desc.planet;
    const [x, y, z] = this._local(p.center);
    const mat = this.planetMats[Math.floor(p.hue * this.planetMats.length) % this.planetMats.length];
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(p.radius);
    mesh.rotation.y = p.hue * Math.PI * 2;
    group.add(mesh);

    if (p.ring) {
      const ring = new THREE.Mesh(this.ringGeo, this.planetRingMat);
      ring.position.set(x, y, z);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = 0.28;
      ring.scale.setScalar(p.radius);
      group.add(ring);
    }
    const halo = new THREE.Sprite(this.planetHaloMat);
    halo.position.set(x, y, z);
    halo.scale.setScalar(p.radius * 4.2);
    group.add(halo);
  }

  _buildAsteroids(group, desc, colliders) {
    const items = desc.asteroids.items;
    const inst = new THREE.InstancedMesh(this.asteroidGeo, this.asteroidMat, items.length);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const [x, y, z] = this._local(it.center);
      this._dummy.position.set(x, y, z);
      this._dummy.rotation.set(it.rot[0], it.rot[1], it.rot[2]);
      this._dummy.scale.setScalar(it.radius);
      this._dummy.updateMatrix();
      inst.setMatrixAt(i, this._dummy.matrix);
      tmpColor.setHSL(0.58 + it.tint * 0.08, 0.18, 0.38 + it.tint * 0.22);
      inst.setColorAt(i, tmpColor);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    void colliders;
  }

  _buildBeacon(group, desc) {
    const b = desc.beacon;
    const [x, y, z] = this._local(b.center);
    const body = new THREE.Mesh(this.boxGeo, this.beaconMat);
    body.position.set(x, y, z);
    body.scale.set(b.half[0] * 2, b.half[1] * 2, b.half[2] * 2);
    group.add(body);

    const core = new THREE.Mesh(this.boxGeo, this.beaconCoreMat);
    core.position.set(x, y, z);
    core.scale.set(b.half[0] * 0.56, b.half[1] * 0.56, b.half[2] * 0.56);
    group.add(core);

    const ring = new THREE.Mesh(this.ringTorusGeo, this.beaconRingMat);
    ring.position.set(x, y, z);
    ring.rotation.x = Math.PI / 2;
    ring.scale.setScalar(Math.max(b.half[0], b.half[2]) * 1.5);
    group.add(ring);

    const halo = new THREE.Sprite(this.beaconHaloMat);
    halo.position.set(x, y, z);
    halo.scale.setScalar(Math.max(b.half[0], b.half[2]) * 5);
    group.add(halo);
  }

  _processQueue(playerPos) {
    let processed = 0;
    while (this.queue.length && processed < this.maxGenPerFrame) {
      const key = this.queue.shift();
      this.queued.delete(key);
      if (!this.desired.has(key)) continue;
      if (this.chunks.has(key)) continue;
      const [cx, cy, cz] = key.split(',').map(Number);
      this._generateCell(key, cx, cy, cz);
      processed++;
    }
    this._recomputeNear(playerPos);
  }

  _recomputeNear(playerPos) {
    const near = [];
    const r2 = NEAR_RADIUS * NEAR_RADIUS;
    for (const chunk of this.chunks.values()) {
      for (const c of chunk.colliders) {
        if (c.shape === 'sphere') {
          const dx = c.center[0] - playerPos.x;
          const dy = c.center[1] - playerPos.y;
          const dz = c.center[2] - playerPos.z;
          const reach = NEAR_RADIUS + c.radius;
          if (dx * dx + dy * dy + dz * dz <= reach * reach) near.push(c);
        } else {
          const dx = Math.max(Math.abs(c.center[0] - playerPos.x) - c.half[0], 0);
          const dy = Math.max(Math.abs(c.center[1] - playerPos.y) - c.half[1], 0);
          const dz = Math.max(Math.abs(c.center[2] - playerPos.z) - c.half[2], 0);
          if (dx * dx + dy * dy + dz * dz <= r2) near.push(c);
        }
      }
    }
    this.nearColliders = near;
  }

  update(dt, playerPos, worldOffset) {
    if (!this.active) return;
    this.worldOffset.copy(worldOffset);
    this._abs.copy(playerPos).add(worldOffset);
    this._wantedCells(this._abs, this.desired);

    for (const key of [...this.chunks.keys()]) {
      if (!this.desired.has(key)) {
        const chunk = this.chunks.get(key);
        if (chunk.group) this.group.remove(chunk.group);
        this.chunks.delete(key);
      }
    }
    for (const key of this.desired) {
      if (this.chunks.has(key) || this.queued.has(key)) continue;
      this.queue.push(key);
      this.queued.add(key);
    }
    this._processQueue(playerPos);
  }

  /** Generate every cell around the player immediately (used when entering the map). */
  warm(playerPos, worldOffset) {
    if (!this.active) return;
    this.worldOffset.copy(worldOffset);
    this._abs.copy(playerPos).add(worldOffset);
    this._wantedCells(this._abs, this.desired);
    for (const key of this.desired) {
      if (this.chunks.has(key)) continue;
      const [cx, cy, cz] = key.split(',').map(Number);
      this._generateCell(key, cx, cy, cz);
    }
    this.queue.length = 0;
    this.queued.clear();
    this._recomputeNear(playerPos);
  }

  resolveSphere(pos, vel, radius) {
    let hit = false;
    for (const c of this.nearColliders) {
      if (resolveSphereWithCollider(pos, vel, radius, c)) hit = true;
    }
    return hit;
  }

  segmentHit(prev, next, padding = 0.6) {
    let best = null;
    let bestT = Infinity;
    for (const c of this.nearColliders) {
      const t = segmentColliderHit(prev, next, c, padding);
      if (t !== null && t < bestT) {
        bestT = t;
        best = c;
      }
    }
    return best ? { t: bestT, collider: best } : null;
  }
}
