// GPU particle bursts, shockwave rings and explosion flashes.
import * as THREE from '../../vendor/three.module.js';
import { assets } from '../core/assets.js';

const VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 pcolor;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = pcolor;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (420.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d) * 2.0;
    float a = smoothstep(1.0, 0.0, r);
    a *= a;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;

export class Effects {
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.cap = quality === 'low' ? 1400 : quality === 'medium' ? 2200 : 3400;
    this.pos = new Float32Array(this.cap * 3);
    this.col = new Float32Array(this.cap * 3);
    this.size = new Float32Array(this.cap);
    this.alpha = new Float32Array(this.cap);
    this.vel = new Float32Array(this.cap * 3);
    this.life = new Float32Array(this.cap);
    this.maxLife = new Float32Array(this.cap);
    this.baseSize = new Float32Array(this.cap);
    this.drag = new Float32Array(this.cap);
    this.cursor = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, this.cap);
    this.geo = geo;
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.points.frustumCulled = false;
    scene.add(this.points);

    this._buildShockPool();
    this._buildFlashPool();
    this.tmpColor = new THREE.Color();
  }

  _buildShockPool() {
    this.shocks = [];
    const geo = new THREE.RingGeometry(0.86, 1, 72);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x66e0ff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      this.scene.add(m);
      this.shocks.push({ mesh: m, life: 0, maxLife: 1, from: 1, to: 20 });
    }
    this.shockCursor = 0;
  }

  _buildFlashPool() {
    this.flashes = [];
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.SpriteMaterial({
        map: assets().glow,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      this.scene.add(s);
      this.flashes.push({ sprite: s, life: 0, maxLife: 0.35, from: 2, to: 20 });
    }
    this.flashCursor = 0;
  }

  burst(position, color, count = 14, speed = 30, size = 2.2, life = 0.7, drag = 2.2) {
    this.tmpColor.set(color);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.cap;
      const i3 = idx * 3;
      const dir = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      const sp = speed * (0.25 + Math.random() * 0.9);
      this.pos[i3] = position.x;
      this.pos[i3 + 1] = position.y;
      this.pos[i3 + 2] = position.z;
      this.vel[i3] = dir.x * sp;
      this.vel[i3 + 1] = dir.y * sp;
      this.vel[i3 + 2] = dir.z * sp;
      const tint = 0.65 + Math.random() * 0.5;
      this.col[i3] = this.tmpColor.r * tint;
      this.col[i3 + 1] = this.tmpColor.g * tint;
      this.col[i3 + 2] = this.tmpColor.b * tint;
      this.baseSize[idx] = size * (0.6 + Math.random() * 0.9);
      this.size[idx] = this.baseSize[idx];
      this.maxLife[idx] = life * (0.7 + Math.random() * 0.6);
      this.life[idx] = this.maxLife[idx];
      this.alpha[idx] = 1;
      this.drag[idx] = drag;
    }
  }

  shock(position, color = 0x66e0ff, from = 2, to = 30, life = 0.5) {
    const s = this.shocks[this.shockCursor];
    this.shockCursor = (this.shockCursor + 1) % this.shocks.length;
    s.mesh.position.copy(position);
    s.mesh.material.color.set(color);
    s.mesh.material.opacity = 0.85;
    s.mesh.visible = true;
    s.mesh.scale.setScalar(from);
    s.life = life;
    s.maxLife = life;
    s.from = from;
    s.to = to;
    s.faceCamera = true;
  }

  flash(position, color = 0xffffff, from = 4, to = 26, life = 0.28) {
    const f = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashes.length;
    f.sprite.position.copy(position);
    f.sprite.material.color.set(color);
    f.sprite.material.opacity = 1;
    f.sprite.visible = true;
    f.sprite.scale.setScalar(from);
    f.life = life;
    f.maxLife = life;
    f.from = from;
    f.to = to;
  }

  explosion(position, color, scale = 1, camera = null) {
    this.burst(position, color, Math.floor(26 * scale), 32 * Math.sqrt(scale), 2.8 * scale, 0.75 * scale);
    this.burst(position, 0xffffff, Math.floor(8 * scale), 55 * Math.sqrt(scale), 1.4 * scale, 0.35, 3.2);
    this.shock(position, color, 2 * scale, 11 * scale, 0.45);
    this.flash(position, color, 5 * scale, 16 * scale, 0.22);
  }

  clear() {
    for (let i = 0; i < this.cap; i++) {
      this.life[i] = 0;
      this.alpha[i] = 0;
    }
    this.geo.attributes.alpha.needsUpdate = true;
    for (const s of this.shocks) {
      s.life = 0;
      if (s.mesh) s.mesh.visible = false;
    }
    for (const f of this.flashes) {
      f.life = 0;
      if (f.sprite) f.sprite.visible = false;
    }
  }

  update(dt, camera) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d;
      this.vel[i3 + 1] *= d;
      this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = k;
      this.size[i] = this.baseSize[i] * (0.35 + 0.65 * k);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;

    for (const s of this.shocks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      const k = 1 - Math.max(0, s.life / s.maxLife);
      s.mesh.scale.setScalar(s.from + (s.to - s.from) * Math.sqrt(k));
      s.mesh.material.opacity = 0.9 * (1 - k);
      if (camera) s.mesh.quaternion.copy(camera.quaternion);
      if (s.life <= 0) s.mesh.visible = false;
    }
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const k = 1 - Math.max(0, f.life / f.maxLife);
      f.sprite.scale.setScalar(f.from + (f.to - f.from) * Math.sqrt(k));
      f.sprite.material.opacity = 0.65 * (1 - k);
      if (f.life <= 0) f.sprite.visible = false;
    }
  }
}
