// Procedural low-poly 3D ship models for every enemy archetype.
// Parts are merged into one hull mesh + one additive glow mesh per type and
// cached, so hundreds of enemies stay cheap to draw.
import * as THREE from '../../vendor/three.module.js';

const srgb = (hex) => new THREE.Color(hex).convertSRGBToLinear();

class ModelBuilder {
  constructor() {
    this.hull = [];
    this.glow = [];
  }

  add(geo, color, opts = {}, isGlow = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.deleteAttribute('uv1');
    g.deleteAttribute('uv2');
    if (opts.scale) g.scale(opts.scale[0], opts.scale[1], opts.scale[2]);
    if (opts.rot) {
      if (opts.rot[0]) g.rotateX(opts.rot[0]);
      if (opts.rot[1]) g.rotateY(opts.rot[1]);
      if (opts.rot[2]) g.rotateZ(opts.rot[2]);
    }
    if (opts.pos) g.translate(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (!g.attributes.normal) g.computeVertexNormals();

    const count = g.attributes.position.count;
    const cols = new Float32Array(count * 3);
    const c = srgb(color);
    const m = opts.bright || 1;
    for (let i = 0; i < count; i++) {
      cols[i * 3] = c.r * m;
      cols[i * 3 + 1] = c.g * m;
      cols[i * 3 + 2] = c.b * m;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    (isGlow ? this.glow : this.hull).push(g);
  }

  _merge(parts) {
    if (!parts.length) return null;
    let total = 0;
    for (const g of parts) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    let o = 0;
    for (const g of parts) {
      pos.set(g.attributes.position.array, o);
      nor.set(g.attributes.normal.array, o);
      col.set(g.attributes.color.array, o);
      o += g.attributes.position.array.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  build() {
    const hull = this._merge(this.hull);
    const glow = this._merge(this.glow);
    const edges = hull ? new THREE.EdgesGeometry(hull, 32) : null;
    return { hull, glow, edges };
  }
}

// ---------------------------------------------------------------- palettes
const P = {
  chaser: { hull: 0x46546f, accent: 0xff3b6b, glass: 0x8ff4ff, metal: 0x1e283a },
  speeder: { hull: 0x62452a, accent: 0xff9a3d, glass: 0xffd7a8, metal: 0x2a1c0f },
  splitter: { hull: 0x46325f, accent: 0xb25cff, glass: 0xe2b6ff, metal: 0x201532 },
  shard: { hull: 0x553a72, accent: 0xd08cff, glass: 0xf0d0ff, metal: 0x261538 },
  sniper: { hull: 0x33505f, accent: 0x35d6ff, glass: 0xbdf4ff, metal: 0x152730 },
  tank: { hull: 0x3d5442, accent: 0x5cff9d, glass: 0xd2ffe4, metal: 0x18281c },
  player: { hull: 0xb6c8de, accent: 0x5ce8ff, glass: 0xa8f6ff, metal: 0x33465e },
};

function mirrored(builder, geoFn, color, opts, isGlow = false) {
  for (const s of [-1, 1]) {
    const o = { ...opts };
    o.pos = [opts.pos[0] * s, opts.pos[1], opts.pos[2]];
    if (opts.rot) o.rot = [opts.rot[0], opts.rot[1] * s, opts.rot[2] * s];
    if (opts.scale) o.scale = [opts.scale[0], opts.scale[1], opts.scale[2]];
    builder.add(geoFn(), color, o, isGlow);
  }
}

// ---------------------------------------------------------------- chaser
function buildChaser() {
  const b = new ModelBuilder();
  const c = P.chaser;
  b.add(new THREE.CylinderGeometry(0.85, 2.15, 8, 4), c.hull, { rot: [Math.PI / 2, 0, 0] });
  b.add(new THREE.ConeGeometry(0.85, 2.8, 4), c.accent, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 5.3] });
  b.add(new THREE.SphereGeometry(0.78, 8, 6), c.glass, { pos: [0, 0.62, 1.3], scale: [0.85, 0.55, 1.9] }, true);
  mirrored(b, () => new THREE.BoxGeometry(3.3, 0.22, 1.7), c.hull, { pos: [2.1, -0.05, -1.1], rot: [0, 0.4, 0.12] });
  mirrored(b, () => new THREE.BoxGeometry(3.1, 0.07, 0.2), c.accent, { pos: [2.0, 0.08, -0.42], rot: [0, 0.4, 0] }, true);
  mirrored(b, () => new THREE.BoxGeometry(0.14, 1.15, 1.5), c.accent, { pos: [3.55, 0.35, -1.35], rot: [0, 0, 0.2] });
  mirrored(b, () => new THREE.SphereGeometry(0.16, 6, 5), c.glass, { pos: [3.72, 0.5, -1.2], bright: 2.6 }, true);
  mirrored(b, () => new THREE.CylinderGeometry(0.52, 0.66, 1.9, 8), c.metal, { pos: [1.0, -0.18, -3.9], rot: [Math.PI / 2, 0, 0] });
  mirrored(b, () => new THREE.CylinderGeometry(0.36, 0.36, 0.18, 8), c.accent, { pos: [1.0, -0.18, -4.9], rot: [Math.PI / 2, 0, 0], bright: 2.4 }, true);
  mirrored(b, () => new THREE.BoxGeometry(0.12, 1.25, 1.7), c.hull, { pos: [0.8, 0.45, -3.1], rot: [0, 0, 0.22] });
  return b.build();
}

// ---------------------------------------------------------------- speeder
function buildSpeeder() {
  const b = new ModelBuilder();
  const c = P.speeder;
  b.add(new THREE.ConeGeometry(1.0, 7.4, 6), c.hull, { rot: [Math.PI / 2, 0, 0] });
  b.add(new THREE.ConeGeometry(0.42, 1.4, 6), c.accent, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 4.1] });
  b.add(new THREE.CylinderGeometry(1.05, 1.05, 1.2, 6), c.metal, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, -3.5] });
  b.add(new THREE.SphereGeometry(0.62, 8, 6), c.glass, { pos: [0, 0.52, 0.9], scale: [0.8, 0.5, 1.7] }, true);
  mirrored(b, () => new THREE.BoxGeometry(4.4, 0.14, 1.0), c.hull, { pos: [2.0, 0, 0.35], rot: [0, -0.55, 0.08] });
  mirrored(b, () => new THREE.BoxGeometry(0.5, 0.38, 2.3), c.accent, { pos: [3.85, -0.02, 0.1], rot: [0, -0.55, 0] });
  mirrored(b, () => new THREE.SphereGeometry(0.15, 6, 5), c.glass, { pos: [3.9, 0.16, 1.1], bright: 2.6 }, true);
  mirrored(b, () => new THREE.BoxGeometry(0.12, 1.35, 1.5), c.hull, { pos: [1.05, 0.65, -2.25], rot: [0, 0, 0.24] });
  mirrored(b, () => new THREE.BoxGeometry(0.1, 0.16, 1.3), c.accent, { pos: [1.05, 1.28, -2.25], rot: [0, 0, 0.24], bright: 2 }, true);
  mirrored(b, () => new THREE.CylinderGeometry(0.4, 0.5, 0.8, 8), c.accent, { pos: [0.55, 0, -4.1], rot: [Math.PI / 2, 0, 0], bright: 2.2 }, true);
  return b.build();
}

// ---------------------------------------------------------------- splitter
function buildSplitter() {
  const b = new ModelBuilder();
  const c = P.splitter;
  b.add(new THREE.IcosahedronGeometry(3.5, 1), c.hull, { scale: [1.12, 0.85, 1.2] });
  b.add(new THREE.SphereGeometry(1.7, 10, 8), c.glass, { pos: [0, 0, 0.6], scale: [1, 0.85, 0.9] }, true);
  for (const [x, y] of [[3.3, 0], [-3.3, 0], [0, 2.7], [0, -2.7]]) {
    b.add(new THREE.IcosahedronGeometry(1.15, 0), c.accent, { pos: [x, y, -0.2] }, true);
    b.add(new THREE.ConeGeometry(0.55, 1.7, 4), c.accent, {
      pos: [x * 1.22, y * 1.22, -0.2],
      rot: [0, 0, x === 0 ? (y > 0 ? 0 : Math.PI) : x > 0 ? -Math.PI / 2 : Math.PI / 2],
    });
  }
  b.add(new THREE.TorusGeometry(4.7, 0.12, 5, 32), c.accent, { pos: [0, 0, -0.4], bright: 1.7 }, true);
  b.add(new THREE.TorusGeometry(3.1, 0.08, 4, 28), c.glass, { pos: [0, 0, 0.4], bright: 1.3 }, true);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.add(new THREE.BoxGeometry(0.7, 0.7, 1.6), c.metal, { pos: [Math.cos(a) * 2.2, Math.sin(a) * 2.2, -2.4] });
  }
  return b.build();
}

// ---------------------------------------------------------------- shard
function buildShard() {
  const b = new ModelBuilder();
  const c = P.shard;
  b.add(new THREE.OctahedronGeometry(1.7, 0), c.accent, { scale: [0.8, 0.8, 2.1] }, true);
  b.add(new THREE.OctahedronGeometry(0.85, 0), c.hull, { pos: [0, 0, 0.2], scale: [1, 1, 2.4] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.add(new THREE.ConeGeometry(0.22, 1.5, 4), c.hull, {
      pos: [Math.cos(a) * 1.25, Math.sin(a) * 1.25, -0.4],
      rot: [0, 0, a - Math.PI / 2],
    });
  }
  return b.build();
}

// ---------------------------------------------------------------- sniper
function buildSniper() {
  const b = new ModelBuilder();
  const c = P.sniper;
  b.add(new THREE.BoxGeometry(1.05, 0.95, 11), c.hull, { pos: [0, 0, -0.5] });
  b.add(new THREE.ConeGeometry(0.7, 2.6, 4), c.accent, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 6.2] });
  b.add(new THREE.CylinderGeometry(0.17, 0.24, 10.5, 8), c.metal, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 4.2] });
  b.add(new THREE.TorusGeometry(0.38, 0.06, 4, 16), c.accent, { pos: [0, 0, 9.4], bright: 2.2 }, true);
  b.add(new THREE.SphereGeometry(0.6, 8, 6), c.glass, { pos: [0, 0.55, 1.0], scale: [0.8, 0.5, 2.2] }, true);
  mirrored(b, () => new THREE.BoxGeometry(0.14, 2.1, 3.4), c.hull, { pos: [1.55, 0, -1.6], rot: [0, 0, 0.32] });
  mirrored(b, () => new THREE.BoxGeometry(0.1, 0.18, 2.4), c.accent, { pos: [2.15, 0.7, -1.7], rot: [0, 0, 0.32], bright: 2 }, true);
  mirrored(b, () => new THREE.SphereGeometry(0.16, 6, 5), c.glass, { pos: [2.2, 0.8, -0.5], bright: 2.4 }, true);
  b.add(new THREE.TorusGeometry(2.5, 0.1, 5, 28), c.accent, { pos: [0, 0, -2.4], bright: 1.4 }, true);
  b.add(new THREE.CylinderGeometry(0.55, 0.7, 1.6, 8), c.accent, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, -5.9], bright: 2 }, true);
  return b.build();
}

// ---------------------------------------------------------------- player fighter
function buildPlayer() {
  const b = new ModelBuilder();
  const c = P.player;
  b.add(new THREE.CylinderGeometry(0.85, 1.75, 9.5, 6), c.hull, { rot: [Math.PI / 2, 0, 0] });
  b.add(new THREE.ConeGeometry(0.85, 2.8, 6), c.accent, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 6.1], bright: 1.5 });
  b.add(new THREE.BoxGeometry(0.14, 0.12, 5.4), c.accent, { pos: [0, 0.82, 0.2], bright: 2.1 }, true);
  b.add(new THREE.SphereGeometry(0.8, 10, 8), c.glass, { pos: [0, 0.62, 1.7], scale: [0.8, 0.55, 1.9] }, true);
  mirrored(b, () => new THREE.BoxGeometry(5.4, 0.2, 2.2), c.hull, { pos: [2.75, -0.05, -0.9], rot: [0, 0.32, 0.08] });
  mirrored(b, () => new THREE.BoxGeometry(5.0, 0.06, 0.2), c.accent, { pos: [2.6, 0.08, -0.12], rot: [0, 0.32, 0], bright: 1.9 }, true);
  mirrored(b, () => new THREE.CylinderGeometry(0.14, 0.16, 4.2, 6), c.metal, { pos: [4.9, -0.05, 0.7], rot: [Math.PI / 2, 0, 0] });
  mirrored(b, () => new THREE.SphereGeometry(0.18, 6, 5), c.accent, { pos: [4.9, -0.05, 2.9], bright: 2.6 }, true);
  mirrored(b, () => new THREE.BoxGeometry(0.13, 1.6, 2.2), c.hull, { pos: [1.35, 0.8, -3.6], rot: [0, 0, 0.22] });
  mirrored(b, () => new THREE.BoxGeometry(0.1, 0.16, 1.7), c.accent, { pos: [1.35, 1.62, -3.6], rot: [0, 0, 0.22], bright: 2 }, true);
  mirrored(b, () => new THREE.CylinderGeometry(0.55, 0.68, 2.2, 8), c.metal, { pos: [1.05, -0.15, -4.8], rot: [Math.PI / 2, 0, 0] });
  mirrored(b, () => new THREE.CylinderGeometry(0.4, 0.4, 0.2, 8), c.accent, { pos: [1.05, -0.15, -5.95], rot: [Math.PI / 2, 0, 0], bright: 2.4 }, true);
  mirrored(b, () => new THREE.BoxGeometry(0.9, 0.7, 2.2), c.metal, { pos: [1.35, 0.15, -1.4] });
  return b.build();
}

// ---------------------------------------------------------------- tank
function buildTank() {
  const b = new ModelBuilder();
  const c = P.tank;
  b.add(new THREE.BoxGeometry(7, 4, 10), c.hull);
  b.add(new THREE.BoxGeometry(7.6, 1.2, 6.5), c.metal, { pos: [0, 2.3, -0.5] });
  b.add(new THREE.BoxGeometry(8.2, 3.2, 3.2), c.hull, { pos: [0, -0.2, 5.4], rot: [0.18, 0, 0] });
  b.add(new THREE.BoxGeometry(6.5, 0.5, 1.1), c.accent, { pos: [0, 0.5, 6.98], bright: 1.6 }, true);
  mirrored(b, () => new THREE.BoxGeometry(2.4, 4.8, 8), c.metal, { pos: [4.5, -0.1, -0.6] });
  mirrored(b, () => new THREE.BoxGeometry(0.3, 0.5, 1.4), c.accent, { pos: [5.65, 0.3, -0.6], bright: 1.8 }, true);
  mirrored(b, () => new THREE.CylinderGeometry(1.1, 1.3, 1.3, 8), c.metal, { pos: [1.5, 2.9, 2.4] });
  mirrored(b, () => new THREE.CylinderGeometry(0.32, 0.32, 6.2, 8), c.hull, { rot: [Math.PI / 2, 0, 0], pos: [1.5, 3.1, 6.0] });
  mirrored(b, () => new THREE.CylinderGeometry(0.5, 0.62, 1.4, 8), c.accent, { rot: [Math.PI / 2, 0, 0], pos: [2.3, -0.2, -5.6], bright: 1.8 }, true);
  mirrored(b, () => new THREE.SphereGeometry(0.3, 6, 5), c.glass, { pos: [5.7, 1.6, 3.2], bright: 2 }, true);
  for (let i = 0; i < 3; i++) {
    b.add(new THREE.BoxGeometry(0.35, 0.2, 0.1), c.accent, { pos: [-1.1 + i * 1.1, 1.4, 7.05], bright: 2.2 }, true);
  }
  return b.build();
}

const BUILDERS = {
  player: buildPlayer,
  chaser: buildChaser,
  speeder: buildSpeeder,
  splitter: buildSplitter,
  shard: buildShard,
  sniper: buildSniper,
  tank: buildTank,
};

const CACHE = new Map();
const MATERIALS = new Map();
const GLOW_MAT = new THREE.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.9,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const EDGE_MATS = new Map();
const eliteMaterials = new Map();

export function shipModel(type) {
  let m = CACHE.get(type);
  if (!m) {
    const build = BUILDERS[type];
    if (!build) return null;
    m = build();
    CACHE.set(type, m);
  }
  return m;
}

export function hullMaterial(type, elite) {
  const key = `${type}:${elite ? 'e' : 'n'}`;
  let mat = MATERIALS.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.72,
      roughness: 0.38,
      emissive: elite ? 0x6a4806 : 0x0a1a2a,
      emissiveIntensity: elite ? 1.1 : 1.5,
      flatShading: true,
    });
    MATERIALS.set(key, mat);
  }
  return mat;
}

export function glowMaterial() {
  return GLOW_MAT;
}

export function edgeMaterial(type, color) {
  let mat = EDGE_MATS.get(type);
  if (!mat) {
    mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    EDGE_MATS.set(type, mat);
  }
  return mat;
}

export function eliteAuraMaterial() {
  let mat = eliteMaterials.get('aura');
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      wireframe: true,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
    });
    eliteMaterials.set('aura', mat);
  }
  return mat;
}

