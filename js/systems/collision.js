// Pure collider math for infinite-map landmarks (no three.js imports).
// Conventions: positions/velocities are {x,y,z}; descriptors use plain arrays
// and match js/systems/chunks.js:
//   sphere: { shape:'sphere', center:[x,y,z], radius }
//   box:    { shape:'box', center:[x,y,z], half:[hx,hy,hz] }

import { segmentSphereHit } from '../core/mathx.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Push a moving sphere out of one collider and remove its inward velocity.
 * Returns true when a collision was resolved.
 */
export function resolveSphereWithCollider(pos, vel, radius, collider, restitution = 0.05) {
  if (!collider) return false;
  if (collider.shape === 'sphere') {
    const [cx, cy, cz] = collider.center;
    let dx = pos.x - cx;
    let dy = pos.y - cy;
    let dz = pos.z - cz;
    const min = collider.radius + radius;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= min * min) return false;
    let d = Math.sqrt(d2);
    if (d < 1e-6) {
      dx = 0;
      dy = 1;
      dz = 0;
      d = 1;
    }
    const nx = dx / d;
    const ny = dy / d;
    const nz = dz / d;
    const pen = min - d;
    pos.x += nx * pen;
    pos.y += ny * pen;
    pos.z += nz * pen;
    const vn = vel.x * nx + vel.y * ny + vel.z * nz;
    if (vn < 0) {
      const j = -(1 + restitution) * vn;
      vel.x += nx * j;
      vel.y += ny * j;
      vel.z += nz * j;
    }
    return true;
  }

  if (collider.shape === 'box') {
    const [cx, cy, cz] = collider.center;
    const [hx, hy, hz] = collider.half;
    const minX = cx - hx;
    const maxX = cx + hx;
    const minY = cy - hy;
    const maxY = cy + hy;
    const minZ = cz - hz;
    const maxZ = cz + hz;
    const qx = clamp(pos.x, minX, maxX);
    const qy = clamp(pos.y, minY, maxY);
    const qz = clamp(pos.z, minZ, maxZ);
    const dx = pos.x - qx;
    const dy = pos.y - qy;
    const dz = pos.z - qz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= radius * radius) return false;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const nz = dz / d;
      const pen = radius - d;
      pos.x += nx * pen;
      pos.y += ny * pen;
      pos.z += nz * pen;
      const vn = vel.x * nx + vel.y * ny + vel.z * nz;
      if (vn < 0) {
        const j = -(1 + restitution) * vn;
        vel.x += nx * j;
        vel.y += ny * j;
        vel.z += nz * j;
      }
      return true;
    }
    // Center is inside the box: exit through the nearest face.
    const dxMin = pos.x - minX;
    const dxMax = maxX - pos.x;
    const dyMin = pos.y - minY;
    const dyMax = maxY - pos.y;
    const dzMin = pos.z - minZ;
    const dzMax = maxZ - pos.z;
    const faces = [
      [dxMin, -1, 0, 0],
      [dxMax, 1, 0, 0],
      [dyMin, 0, -1, 0],
      [dyMax, 0, 1, 0],
      [dzMin, 0, 0, -1],
      [dzMax, 0, 0, 1],
    ];
    let best = faces[0];
    for (let i = 1; i < faces.length; i++) if (faces[i][0] < best[0]) best = faces[i];
    const [faceDist, nx, ny, nz] = best;
    const pen = faceDist + radius;
    pos.x += nx * pen;
    pos.y += ny * pen;
    pos.z += nz * pen;
    const vn = vel.x * nx + vel.y * ny + vel.z * nz;
    if (vn < 0) {
      const j = -(1 + restitution) * vn;
      vel.x += nx * j;
      vel.y += ny * j;
      vel.z += nz * j;
    }
    return true;
  }
  return false;
}

/** Slab test for a swept segment against an AABB. Returns t in [0,1] or null. */
export function segmentAABBHit(ax, ay, az, bx, by, bz, cx, cy, cz, hx, hy, hz, padding = 0) {
  const p = [ax, ay, az];
  const d = [bx - ax, by - ay, bz - az];
  const mn = [cx - hx - padding, cy - hy - padding, cz - hz - padding];
  const mx = [cx + hx + padding, cy + hy + padding, cz + hz + padding];
  let tmin = 0;
  let tmax = 1;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (p[i] < mn[i] || p[i] > mx[i]) return null;
      continue;
    }
    let t1 = (mn[i] - p[i]) / d[i];
    let t2 = (mx[i] - p[i]) / d[i];
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  return tmin >= 0 && tmin <= 1 ? tmin : null;
}

/** Swept segment against one sphere/box collider. Returns t in [0,1] or null. */
export function segmentColliderHit(prev, next, collider, padding = 0) {
  if (!collider) return null;
  if (collider.shape === 'sphere') {
    return segmentSphereHit(
      prev.x, prev.y, prev.z,
      next.x, next.y, next.z,
      collider.center[0], collider.center[1], collider.center[2],
      collider.radius + padding
    );
  }
  if (collider.shape === 'box') {
    const [cx, cy, cz] = collider.center;
    const [hx, hy, hz] = collider.half;
    return segmentAABBHit(
      prev.x, prev.y, prev.z,
      next.x, next.y, next.z,
      cx, cy, cz, hx, hy, hz, padding
    );
  }
  return null;
}
