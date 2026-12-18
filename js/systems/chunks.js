// Deterministic infinite-space chunk content. Pure data: no three.js imports.
// Each 3D cell generates at most one major landmark (planet, asteroid field,
// beacon) from a fixed seed. The (0,0,0) cell stays clear so the player never
// starts inside a landmark. Collision volumes are generated with the visuals.

import { mulberry32 } from '../core/mathx.js';

export const CHUNK_CELL_SIZE = 4000;
export const CHUNK_SEED = 0x51a7c0de;

/** Stable 3D integer hash for a chunk cell. */
export function hash3(seed, x, y, z) {
  let h = seed >>> 0;
  h = Math.imul(h ^ (x | 0), 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (y | 0), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (z | 0), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * @returns {{key:string,cx:number,cy:number,cz:number,type:string,center:number[],
 *            planet?:object,asteroids?:object,beacon?:object,
 *            colliders:Array<{shape:'sphere',center:number[],radius:number}|{shape:'box',center:number[],half:number[]}>}}
 */
export function generateChunk(seed, cx, cy, cz, cellSize = CHUNK_CELL_SIZE) {
  const key = `${cx},${cy},${cz}`;
  const center = [cx * cellSize, cy * cellSize, cz * cellSize];
  if (cx === 0 && cy === 0 && cz === 0) {
    // A deterministic starter planet 1.8 km ahead: visible immediately, far
    // enough that the player never spawns inside it, and a landmark to test
    // collision against.
    const pos = [0, 0, -1800];
    const radius = 220;
    return {
      key,
      cx,
      cy,
      cz,
      type: 'planet',
      center: pos,
      planet: { center: pos.slice(), radius, ring: true, hue: 0.08 },
      colliders: [{ shape: 'sphere', center: pos.slice(), radius }],
    };
  }
  const rng = mulberry32(hash3(seed, cx, cy, cz));
  const jitter = (amount) => (rng() * 2 - 1) * amount;
  const roll = rng();

  if (roll < 0.18) {
    const radius = 130 + rng() * 190;
    const pos = [
      center[0] + jitter(cellSize * 0.34),
      center[1] + jitter(cellSize * 0.28),
      center[2] + jitter(cellSize * 0.34),
    ];
    return {
      key,
      cx,
      cy,
      cz,
      type: 'planet',
      center: pos,
      planet: {
        center: pos.slice(),
        radius,
        ring: rng() < 0.4,
        hue: rng(),
      },
      colliders: [{ shape: 'sphere', center: pos.slice(), radius }],
    };
  }

  if (roll < 0.63) {
    const fieldCenter = [
      center[0] + jitter(cellSize * 0.3),
      center[1] + jitter(cellSize * 0.22),
      center[2] + jitter(cellSize * 0.3),
    ];
    const count = 8 + Math.floor(rng() * 12);
    const items = [];
    const colliders = [];
    for (let i = 0; i < count; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = 220 + rng() * 520;
      const radius = 10 + rng() * 32;
      const pos = [
        fieldCenter[0] + Math.cos(angle) * dist,
        fieldCenter[1] + jitter(120),
        fieldCenter[2] + Math.sin(angle) * dist,
      ];
      items.push({
        center: pos,
        radius,
        rot: [rng() * Math.PI, rng() * Math.PI, rng() * Math.PI],
        tint: rng(),
      });
      colliders.push({ shape: 'sphere', center: pos.slice(), radius });
    }
    return {
      key,
      cx,
      cy,
      cz,
      type: 'asteroids',
      center: fieldCenter,
      asteroids: { center: fieldCenter, items },
      colliders,
    };
  }

  if (roll < 0.83) {
    const half = [18 + rng() * 22, 12 + rng() * 12, 18 + rng() * 22];
    const pos = [
      center[0] + jitter(cellSize * 0.32),
      center[1] + jitter(cellSize * 0.24),
      center[2] + jitter(cellSize * 0.32),
    ];
    return {
      key,
      cx,
      cy,
      cz,
      type: 'beacon',
      center: pos,
      beacon: {
        center: pos.slice(),
        half,
        hue: rng(),
      },
      colliders: [{ shape: 'box', center: pos.slice(), half }],
    };
  }

  return { key, cx, cy, cz, type: 'empty', center, colliders: [] };
}
