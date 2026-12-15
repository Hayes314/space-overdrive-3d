// Pure math helpers — no three.js dependency (unit-testable in Node).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (t) => t * t * (3 - 2 * t);

export function randRange(min, max, rng = Math.random) {
  return min + (max - min) * rng();
}

export function pick(list, rng = Math.random) {
  return list[Math.floor(rng() * list.length) % list.length];
}

/** Deterministic PRNG for reproducible tests / seeded runs. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Swept sphere test: does segment A->B hit the sphere at C with radius r?
 * Returns the hit parameter t in [0,1], or null. Used for fast bullets so they
 * cannot tunnel through enemies at high frame deltas.
 */
export function segmentSphereHit(ax, ay, az, bx, by, bz, cx, cy, cz, r) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const fx = ax - cx;
  const fy = ay - cy;
  const fz = az - cz;
  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - r * r;
  if (c <= 0) return 0; // already inside
  if (a < 1e-9) return null;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t1 = (-b - sq) / (2 * a);
  const t2 = (-b + sq) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

/** Closest point parameter on segment AB to point P (0..1). */
export function closestOnSegment(ax, ay, az, bx, by, bz, px, py, pz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = dx * dx + dy * dy + dz * dz;
  if (len < 1e-9) return 0;
  const t = ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / len;
  return clamp(t, 0, 1);
}

/**
 * Convert a world-space target into the player's yaw-relative radar frame.
 *   x = right, y = up, z = forward  (three.js: forward is -Z at yaw 0)
 * Radar rendering maps x -> screen right, z -> screen up (via -z), y -> altitude.
 */
export function radarLocal(px, py, pz, yaw, tx, ty, tz) {
  const rx = tx - px;
  const ry = ty - py;
  const rz = tz - pz;
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  return {
    x: rx * c - rz * s,
    y: ry,
    z: -rx * s - rz * c,
  };
}

/**
 * General 3D radar projection using the player's orthonormal basis.
 * x = right, y = up, z = forward. Works at any pitch/roll (no yaw-only frame).
 */
export function radarLocalBasis(px, py, pz, right, up, forward, tx, ty, tz) {
  const rx = tx - px;
  const ry = ty - py;
  const rz = tz - pz;
  return {
    x: rx * right.x + ry * right.y + rz * right.z,
    y: rx * up.x + ry * up.y + rz * up.z,
    z: rx * forward.x + ry * forward.y + rz * forward.z,
  };
}

/** Wrap an angle to (-PI, PI]. */
export function wrapAngle(a) {
  const TAU = Math.PI * 2;
  a = a % TAU;
  if (a <= -Math.PI) a += TAU;
  if (a > Math.PI) a -= TAU;
  return a;
}

/** Formatting helper: 12345 -> "12,345" */
export function fmt(n) {
  return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
